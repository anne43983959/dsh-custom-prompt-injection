#!/usr/bin/env python3
"""re_manifest.py - deterministic SHA-256 baselines and before/after diffs.

Part of the reverse-implementation-forensics skill toolkit.
Uses only the Python standard library. It never modifies the scanned tree.
"""
from __future__ import annotations

import argparse
import fnmatch
import hashlib
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable

SCHEMA = "re-manifest/1"


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as stream:
        while True:
            block = stream.read(1024 * 1024)
            if not block:
                break
            h.update(block)
    return h.hexdigest()


def is_excluded(rel: str, patterns: Iterable[str]) -> bool:
    name = rel.rsplit("/", 1)[-1]
    return any(fnmatch.fnmatchcase(rel, pattern) or fnmatch.fnmatchcase(name, pattern) for pattern in patterns)


def describe_file(path: Path, rel: str) -> dict[str, Any]:
    stat = path.stat()
    return {
        "type": "file",
        "size": stat.st_size,
        "sha256": sha256_file(path),
        "mtime_ns": stat.st_mtime_ns,
    }


def build_manifest(root: Path, excludes: list[str], skip: set[Path] | None = None) -> dict[str, Any]:
    root = root.resolve(strict=True)
    skip = skip or set()
    entries: dict[str, dict[str, Any]] = {}
    if root.is_file():
        if root not in skip:
            entries[root.name] = describe_file(root, root.name)
        root_kind = "file"
    elif root.is_dir():
        root_kind = "directory"

        def walk(directory: Path, prefix: str) -> None:
            with os.scandir(directory) as iterator:
                children = sorted(iterator, key=lambda item: item.name)
            for child in children:
                rel = f"{prefix}{child.name}"
                path = Path(child.path)
                if is_excluded(rel, excludes) or path.resolve() in skip:
                    continue
                if child.is_symlink():
                    target = os.readlink(path)
                    entries[rel] = {"type": "symlink", "target": target, "mtime_ns": child.stat(follow_symlinks=False).st_mtime_ns}
                elif child.is_dir(follow_symlinks=False):
                    entries[rel] = {"type": "dir"}
                    walk(path, rel + "/")
                elif child.is_file(follow_symlinks=False):
                    entries[rel] = describe_file(path, rel)
                else:
                    entries[rel] = {"type": "other", "mtime_ns": child.stat(follow_symlinks=False).st_mtime_ns}

        walk(root, "")
    else:
        raise ValueError(f"unsupported root: {root}")
    return {
        "schema": SCHEMA,
        "generated_at": utc_now(),
        "root_label": root.name,
        "root_kind": root_kind,
        "excludes": list(excludes),
        "entries": entries,
    }


def snapshot(root: Path, out: Path, excludes: list[str]) -> dict[str, Any]:
    resolved_out = out.resolve()
    if resolved_out.exists() and resolved_out.is_dir():
        raise ValueError("--out must be a file, not a directory")
    manifest = build_manifest(root, excludes, {resolved_out})
    resolved_out.parent.mkdir(parents=True, exist_ok=True)
    resolved_out.write_text(json.dumps(manifest, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return manifest


def diff_manifests(before: dict[str, Any], after: dict[str, Any]) -> dict[str, Any]:
    if before.get("schema") != SCHEMA or after.get("schema") != SCHEMA:
        raise ValueError("unsupported manifest schema")
    a = before.get("entries", {})
    b = after.get("entries", {})
    added = sorted(set(b) - set(a))
    removed = sorted(set(a) - set(b))
    modified: list[dict[str, Any]] = []
    metadata_only: list[str] = []
    for key in sorted(set(a) & set(b)):
        old, new = a[key], b[key]
        if old.get("type") != new.get("type"):
            modified.append({"path": key, "kind": "type_changed", "before": old, "after": new})
        elif old.get("type") == "file":
            if old.get("sha256") != new.get("sha256") or old.get("size") != new.get("size"):
                modified.append({"path": key, "kind": "content_changed", "before": old, "after": new})
            elif old.get("mtime_ns") != new.get("mtime_ns"):
                metadata_only.append(key)
        elif old.get("type") == "symlink" and old.get("target") != new.get("target"):
            modified.append({"path": key, "kind": "target_changed", "before": old, "after": new})
    unchanged = sum(1 for key in set(a) & set(b) if a[key] == b[key])
    return {
        "schema": "re-manifest-diff/1",
        "before_generated_at": before.get("generated_at"),
        "after_generated_at": after.get("generated_at"),
        "before_root": before.get("root_label"),
        "after_root": after.get("root_label"),
        "summary": {
            "added": len(added),
            "removed": len(removed),
            "modified": len(modified),
            "metadata_only": len(metadata_only),
            "unchanged": unchanged,
        },
        "added": added,
        "removed": removed,
        "modified": modified,
        "metadata_only": metadata_only,
    }


def render_markdown(result: dict[str, Any]) -> str:
    s = result["summary"]
    lines = [
        "# Artifact diff",
        "",
        f"- Before: {result.get('before_root')} @ {result.get('before_generated_at')}",
        f"- After: {result.get('after_root')} @ {result.get('after_generated_at')}",
        f"- Summary: added **{s['added']}**, removed **{s['removed']}**, modified **{s['modified']}**, metadata-only **{s['metadata_only']}**, unchanged **{s['unchanged']}**",
        "",
        "## Added",
        "",
    ]
    lines += [f"- {item}" for item in result["added"]] or ["- None"]
    lines += ["", "## Removed", ""] + ([f"- {item}" for item in result["removed"]] or ["- None"])
    lines += ["", "## Modified", ""]
    if result["modified"]:
        for item in result["modified"]:
            before, after = item["before"], item["after"]
            if item["kind"] == "content_changed":
                lines.append(f"- {item['path']}: size {before.get('size')} -> {after.get('size')}; SHA-256 {before.get('sha256')} -> {after.get('sha256')}")
            else:
                lines.append(f"- {item['path']}: {item['kind']}")
    else:
        lines.append("- None")
    lines += ["", "## Metadata-only changes (same bytes)", ""]
    lines += [f"- {item}" for item in result["metadata_only"]] or ["- None"]
    return "\n".join(lines) + "\n"


def cmd_snapshot(args: argparse.Namespace) -> int:
    manifest = snapshot(Path(args.root), Path(args.out), args.exclude or [])
    files = sum(1 for item in manifest["entries"].values() if item.get("type") == "file")
    print(f"manifest: {Path(args.out).resolve()} | entries={len(manifest['entries'])} files={files}")
    return 0


def cmd_diff(args: argparse.Namespace) -> int:
    before = json.loads(Path(args.before).read_text(encoding="utf-8"))
    after = json.loads(Path(args.after).read_text(encoding="utf-8"))
    result = diff_manifests(before, after)
    if args.format == "json":
        text = json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    else:
        text = render_markdown(result)
    if args.out:
        out = Path(args.out)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(text, encoding="utf-8")
        print(f"diff: {out.resolve()} | {json.dumps(result['summary'], ensure_ascii=False)}")
    else:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stdout.write(text)
    return 1 if args.fail_on_change and any(result["summary"][k] for k in ("added", "removed", "modified")) else 0


def parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="Create SHA-256 baselines and compare before/after trees without editing them.")
    sub = p.add_subparsers(dest="command", required=True)
    s = sub.add_parser("snapshot", help="hash a file or directory tree into a JSON manifest")
    s.add_argument("--root", required=True)
    s.add_argument("--out", required=True)
    s.add_argument("--exclude", action="append", default=[], help="basename or relative-path fnmatch pattern; repeatable")
    s.set_defaults(func=cmd_snapshot)
    d = sub.add_parser("diff", help="compare two manifests; exit 1 with --fail-on-change if bytes or presence changed")
    d.add_argument("--before", required=True)
    d.add_argument("--after", required=True)
    d.add_argument("--format", choices=["md", "json"], default="md")
    d.add_argument("--out")
    d.add_argument("--fail-on-change", action="store_true")
    d.set_defaults(func=cmd_diff)
    return p


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="backslashreplace")
    args = parser().parse_args()
    try:
        return args.func(args)
    except (OSError, ValueError, KeyError) as error:
        print(f"ERROR: {type(error).__name__}: {error}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
