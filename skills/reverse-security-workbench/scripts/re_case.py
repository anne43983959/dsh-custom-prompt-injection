#!/usr/bin/env python3
"""re_case.py - append-only evidence, hypothesis and decision ledger for reverse work.

Standard library only. The ledger is hash-chained to make accidental edits visible;
it is not a cryptographic signature and does not replace independent verification.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

SCHEMA = "re-case/1"
LEDGER_SCHEMA = "re-ledger-record/1"
GENESIS = "0" * 64
ID_RE = re.compile(r"^[A-Za-z][A-Za-z0-9_.-]{1,63}$")
STATUS = {
    "question": ("open", "answered", "blocked", "superseded"),
    "observation": ("recorded", "superseded"),
    "hypothesis": ("proposed", "supported", "rejected", "inconclusive", "superseded"),
    "decision": ("accepted", "superseded"),
    "reference": ("info", "supported", "rejected", "superseded"),
    "change": ("planned", "implemented", "verified", "failed", "superseded"),
    "risk": ("open", "mitigated", "accepted", "closed", "superseded"),
}
DEFAULT_STATUS = {kind: values[0] for kind, values in STATUS.items()}


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def canonical(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def digest_record(record: dict[str, Any]) -> str:
    payload = {key: value for key, value in record.items() if key != "hash"}
    return hashlib.sha256(canonical(payload).encode("utf-8")).hexdigest()


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as stream:
        while True:
            block = stream.read(1024 * 1024)
            if not block:
                break
            h.update(block)
    return h.hexdigest()


def case_root(raw: str) -> Path:
    root = Path(raw).resolve()
    if not (root / "case.json").is_file() or not (root / "ledger.jsonl").is_file():
        raise ValueError("not an initialized case (run init first)")
    return root


def load_case(root: Path) -> dict[str, Any]:
    data = json.loads((root / "case.json").read_text(encoding="utf-8"))
    if data.get("schema") != SCHEMA:
        raise ValueError("unsupported case schema")
    return data


def load_ledger(root: Path) -> tuple[list[dict[str, Any]], list[str]]:
    records: list[dict[str, Any]] = []
    issues: list[str] = []
    previous = GENESIS
    for number, raw in enumerate((root / "ledger.jsonl").read_text(encoding="utf-8").splitlines(), start=1):
        if not raw.strip():
            continue
        try:
            record = json.loads(raw)
        except json.JSONDecodeError as error:
            issues.append(f"line {number}: invalid JSON: {error}")
            break
        stored = record.get("hash")
        if record.get("seq") != number:
            issues.append(f"line {number}: seq={record.get('seq')} expected {number}")
        if record.get("prev_hash") != previous:
            issues.append(f"line {number}: prev_hash does not match prior record")
        if stored != digest_record(record):
            issues.append(f"line {number}: record hash mismatch")
        previous = stored if isinstance(stored, str) else ""
        records.append(record)
    return records, issues


def parse_csv(values: list[str] | None) -> list[str]:
    if isinstance(values, str):
        values = [values]
    output: list[str] = []
    for value in values or []:
        for part in value.split(","):
            token = part.strip()
            if token and token not in output:
                output.append(token)
    return output


def append_record(root: Path, record: dict[str, Any]) -> None:
    with (root / "ledger.jsonl").open("a", encoding="utf-8", newline="\n") as stream:
        stream.write(json.dumps(record, ensure_ascii=False, sort_keys=True) + "\n")
        stream.flush()
        os.fsync(stream.fileno())


def cmd_init(args: argparse.Namespace) -> int:
    root = Path(args.root).resolve()
    if (root / "case.json").exists() or (root / "ledger.jsonl").exists():
        raise ValueError("case already initialized; refusing to overwrite")
    root.mkdir(parents=True, exist_ok=True)
    (root / "artifacts").mkdir(exist_ok=True)
    (root / "reports").mkdir(exist_ok=True)
    data = {
        "schema": SCHEMA,
        "title": args.title,
        "goal": args.goal,
        "scope": args.scope,
        "authorization_basis": args.authorization or "UNRECORDED - confirm before active analysis",
        "created_at": utc_now(),
        "targets": args.target or [],
        "write_model": "single writer; append-only ledger; never edit prior lines",
    }
    (root / "case.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (root / "ledger.jsonl").write_text("", encoding="utf-8")
    print(f"initialized: {root}")
    return 0


def cmd_record(args: argparse.Namespace) -> int:
    root = case_root(args.root)
    load_case(root)
    records, issues = load_ledger(root)
    if issues:
        raise ValueError("ledger verification failed: " + "; ".join(issues))
    if not ID_RE.fullmatch(args.id):
        raise ValueError("id must be 2-64 chars: letter, then letters/digits/._-")
    known = {r.get("id") for r in records}
    if args.id in known:
        raise ValueError(f"duplicate id {args.id}; append a new record and link it with --based-on/--supersedes")
    status = args.status or DEFAULT_STATUS[args.kind]
    if status not in STATUS[args.kind]:
        raise ValueError(f"status {status!r} not allowed for {args.kind}; choose from {STATUS[args.kind]}")
    statement = args.statement.strip()
    if not statement:
        raise ValueError("--statement must not be empty")
    basis = parse_csv(args.based_on)
    missing = [item for item in basis if item not in known]
    if missing:
        raise ValueError(f"unknown based-on id(s): {missing}")
    supersedes = parse_csv(args.supersedes)
    missing = [item for item in supersedes if item not in known]
    if missing:
        raise ValueError(f"unknown supersedes id(s): {missing}")
    if supersedes and len(supersedes) != 1:
        raise ValueError("--supersedes expects exactly one prior id")
    artifacts: list[dict[str, Any]] = []
    for raw in args.artifact or []:
        candidate = Path(raw)
        if candidate.is_absolute():
            raise ValueError(f"artifact must be relative to case root: {raw}")
        full = (root / candidate).resolve()
        try:
            rel = full.relative_to(root)
        except ValueError as error:
            raise ValueError(f"artifact escapes case root: {raw}") from error
        if not full.is_file():
            raise ValueError(f"artifact must be an existing file inside the case: {rel.as_posix()}")
        artifacts.append({"path": rel.as_posix(), "size": full.stat().st_size, "sha256": sha256_file(full)})
    if args.kind == "observation" and not (artifacts or args.source):
        raise ValueError("observations need --artifact (preferred) or --source describing where the observation came from")
    if args.kind == "change" and status == "verified" and not basis:
        raise ValueError("verified changes need --based-on pointing to the verification observation/decision")
    previous = records[-1]["hash"] if records else GENESIS
    record: dict[str, Any] = {
        "schema": LEDGER_SCHEMA,
        "seq": len(records) + 1,
        "id": args.id,
        "kind": args.kind,
        "status": status,
        "statement": statement,
        "recorded_at": utc_now(),
        "prev_hash": previous,
    }
    if args.confidence:
        record["confidence"] = args.confidence
    if basis:
        record["based_on"] = basis
    if supersedes:
        record["supersedes"] = supersedes[0]
    if args.source:
        record["source"] = args.source
    if args.command:
        record["command"] = args.command
    if args.tag:
        record["tags"] = parse_csv(args.tag)
    if args.note:
        record["note"] = args.note
    if artifacts:
        record["artifacts"] = artifacts
    record["hash"] = digest_record(record)
    append_record(root, record)
    print(json.dumps({"id": record["id"], "seq": record["seq"], "kind": record["kind"], "status": status, "hash": record["hash"]}, ensure_ascii=False))
    return 0


def verify_case(root: Path) -> tuple[list[dict[str, Any]], list[str]]:
    records, issues = load_ledger(root)
    checked: set[str] = set()
    for record in records:
        for artifact in record.get("artifacts", []):
            rel = artifact.get("path", "")
            if rel in checked:
                continue
            checked.add(rel)
            path = (root / rel).resolve()
            try:
                path.relative_to(root)
            except ValueError:
                issues.append(f"{record.get('id')}: artifact escapes root: {rel}")
                continue
            if not path.is_file():
                issues.append(f"{record.get('id')}: missing artifact: {rel}")
                continue
            if sha256_file(path) != artifact.get("sha256"):
                issues.append(f"{record.get('id')}: artifact changed after recording: {rel}")
    return records, issues


def cmd_verify(args: argparse.Namespace) -> int:
    root = case_root(args.root)
    records, issues = verify_case(root)
    print(json.dumps({"ok": not issues, "records": len(records), "issues": issues}, ensure_ascii=False, indent=2))
    return 0 if not issues else 1


def cmd_status(args: argparse.Namespace) -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    root = case_root(args.root)
    case = load_case(root)
    records, issues = load_ledger(root)
    counts: dict[str, dict[str, int]] = {}
    for record in records:
        counts.setdefault(record["kind"], {}).setdefault(record["status"], 0)
        counts[record["kind"]][record["status"]] += 1
    summary = {"title": case["title"], "goal": case["goal"], "scope": case["scope"], "records": len(records), "counts": counts, "ledger_issues": issues}
    if args.json:
        print(json.dumps(summary, ensure_ascii=False, indent=2))
        return 0 if not issues else 1
    print(f"# {case['title']}\nGoal: {case['goal']}\nScope: {case['scope']}\nRecords: {len(records)}")
    for kind in STATUS:
        if kind in counts:
            print(f"- {kind}: " + ", ".join(f"{key}={value}" for key, value in sorted(counts[kind].items())))
    print("Open items:")
    active = [r for r in records if (r["kind"] == "question" and r["status"] == "open") or (r["kind"] == "hypothesis" and r["status"] in {"proposed", "inconclusive"}) or (r["kind"] == "risk" and r["status"] == "open") or (r["kind"] == "change" and r["status"] in {"planned", "failed"})]
    for record in active:
        print(f"- [{record['id']}] {record['kind']}/{record['status']}: {record['statement']}")
    if not active:
        print("- none recorded")
    if issues:
        print("LEDGER ISSUES: " + "; ".join(issues))
    return 0 if not issues else 1


def cell(value: Any) -> str:
    return str(value if value is not None else "").replace("|", "\\|").replace("\n", " ")


def render_report(root: Path, case: dict[str, Any], records: list[dict[str, Any]]) -> str:
    lines = [f"# Mechanism dossier: {case['title']}", "", f"- Goal: {case['goal']}", f"- Scope: {case['scope']}", f"- Authorization basis: {case.get('authorization_basis', '')}", f"- Created: {case['created_at']}", f"- Generated: {utc_now()}", "- Status vocabulary is assigned by the investigation; this export does not upgrade a claim. Raw artifacts must be reviewed independently.", ""]
    groups = [
        ("Questions", "question"),
        ("Observations", "observation"),
        ("Hypotheses", "hypothesis"),
        ("Open-source / external references", "reference"),
        ("Decisions and changes", ("decision", "change")),
        ("Risks", "risk"),
    ]
    for title, kind in groups:
        kinds = (kind,) if isinstance(kind, str) else kind
        rows = [record for record in records if record.get("kind") in kinds]
        lines += [f"## {title}", ""]
        if not rows:
            lines += ["_None recorded._", ""]
            continue
        lines += ["| ID | Kind / status | Confidence | Statement | Basis / source | Artifacts / notes |", "|---|---|---|---|---|---|"]
        by_id = {r["id"]: r for r in records}
        for record in rows:
            basis = ", ".join(record.get("based_on", []))
            if record.get("supersedes"):
                basis += ("; " if basis else "") + "supersedes " + record["supersedes"]
            if record.get("source"):
                basis += ("; " if basis else "") + record["source"]
            artifacts = "; ".join(f"{a['path']} ({a['sha256'][:12]}…)" for a in record.get("artifacts", []))
            note = record.get("note", "")
            tail = " | ".join(x for x in (artifacts, note) if x)
            lines.append(f"| {cell(record['id'])} | {cell(record['kind'])} / {cell(record['status'])} | {cell(record.get('confidence', '—'))} | {cell(record['statement'])} | {cell(basis)} | {cell(tail)} |")
        lines.append("")
    lines += ["## Artifact hashes", "", "| Path | Bytes | SHA-256 |", "|---|---:|---|"]
    seen: dict[str, dict[str, Any]] = {}
    for record in records:
        for artifact in record.get("artifacts", []):
            seen.setdefault(artifact["path"], artifact)
    if seen:
        for rel, artifact in sorted(seen.items()):
            lines.append(f"| {cell(rel)} | {artifact['size']} | {artifact['sha256']} |")
    else:
        lines.append("| _None_ | | |")
    lines += ["", "## Integrity", "", f"- Records: {len(records)}", f"- Ledger chain head: {records[-1]['hash'] if records else '(empty)'}", ""]
    return "\n".join(lines)


def cmd_report(args: argparse.Namespace) -> int:
    root = case_root(args.root)
    case = load_case(root)
    records, issues = verify_case(root)
    if issues:
        raise ValueError("cannot export a dossier with integrity issues: " + "; ".join(issues))
    out = (root / (args.out or "reports/dossier.md")).resolve()
    try:
        out.relative_to(root)
    except ValueError as error:
        raise ValueError("report must stay inside the case root") from error
    out.parent.mkdir(parents=True, exist_ok=True)
    text = render_report(root, case, records)
    out.write_text(text, encoding="utf-8", newline="\n")
    print(f"report: {out} | records={len(records)}")
    return 0


def parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="Append-only evidence/hypothesis/decision ledger for reverse implementation work.")
    sub = p.add_subparsers(dest="command", required=True)
    i = sub.add_parser("init", help="initialize a new case directory")
    i.add_argument("--root", required=True)
    i.add_argument("--title", required=True)
    i.add_argument("--goal", required=True)
    i.add_argument("--scope", required=True, help="allowed targets, actions and explicit exclusions")
    i.add_argument("--authorization", help="user-stated authorization basis / owned or licensed software")
    i.add_argument("--target", action="append", help="target identifier/version (repeatable; do not put secrets here)")
    i.set_defaults(func=cmd_init)
    r = sub.add_parser("record", help="append one immutable record; new evidence gets a new id")
    r.add_argument("--root", required=True)
    r.add_argument("--id", required=True)
    r.add_argument("--kind", required=True, choices=list(STATUS))
    r.add_argument("--status")
    r.add_argument("--statement", required=True)
    r.add_argument("--confidence", choices=["high", "medium", "low"])
    r.add_argument("--based-on", action="append", help="comma-separated prior record ids")
    r.add_argument("--supersedes", help="one prior id this record replaces")
    r.add_argument("--source", help="where an observation/reference came from, e.g. run label or URL")
    r.add_argument("--command", help="exact command used for an observation")
    r.add_argument("--artifact", action="append", help="existing file relative to case root; repeatable; hashed at record time")
    r.add_argument("--tag", action="append", help="comma-separated tags")
    r.add_argument("--note")
    r.set_defaults(func=cmd_record)
    s = sub.add_parser("status", help="show counts and open items")
    s.add_argument("--root", required=True)
    s.add_argument("--json", action="store_true")
    s.set_defaults(func=cmd_status)
    v = sub.add_parser("verify", help="check ledger hash chain and recorded artifact hashes")
    v.add_argument("--root", required=True)
    v.set_defaults(func=cmd_verify)
    p_ex = sub.add_parser("report", help="export a Markdown dossier (does not modify ledger)")
    p_ex.add_argument("--root", required=True)
    p_ex.add_argument("--out", default="reports/dossier.md")
    p_ex.set_defaults(func=cmd_report)
    return p


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="backslashreplace")
    args = parser().parse_args()
    try:
        result = args.func(args)
        return int(result or 0)
    except (OSError, ValueError, json.JSONDecodeError) as error:
        print(f"ERROR: {type(error).__name__}: {error}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
