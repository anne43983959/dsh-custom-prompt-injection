#!/usr/bin/env python3
"""re_toolcheck.py - read-only inventory of optional reverse-engineering tools.

The skill bundles no third-party binaries, drivers, installers or tool payloads.
This script only checks PATH commands / importable Python modules against assets/tool_catalog.json.
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import platform
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


def version_line(command: str, args: list[str]) -> str | None:
    try:
        completed = subprocess.run([command, *args], capture_output=True, timeout=6, check=False)
        data = (completed.stdout or b"") + b"\n" + (completed.stderr or b"")
        text = data.decode("utf-8", errors="replace")
        for line in text.splitlines():
            cleaned = " ".join(line.split())
            if cleaned:
                return cleaned[:180]
    except (OSError, subprocess.SubprocessError):
        return None
    return None


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="backslashreplace")
    parser = argparse.ArgumentParser(description="Read-only inventory of optional RE tools; installs nothing and executes no target.")
    parser.add_argument("--catalog", help="override path to tool_catalog.json")
    parser.add_argument("--run-versions", action="store_true", help="run catalog version arguments for detected CLI tools (6 s timeout each)")
    parser.add_argument("--json", action="store_true", dest="as_json", help="emit JSON instead of a text table")
    parser.add_argument("--out", help="also write the full JSON inventory to this path")
    args = parser.parse_args()
    here = Path(__file__).resolve().parent
    catalog_path = Path(args.catalog).resolve() if args.catalog else here.parent / "assets" / "tool_catalog.json"
    catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
    report: dict[str, Any] = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "platform": {"system": platform.system(), "release": platform.release(), "machine": platform.machine(), "python": platform.python_version()},
        "catalog_schema": catalog.get("schema"),
        "tools": [],
    }
    for entry in catalog.get("tools", []):
        detect = entry.get("detect", {})
        found: list[dict[str, Any]] = []
        for command in detect.get("commands", []):
            path = shutil.which(command)
            if path:
                item: dict[str, Any] = {"command": command, "path": path}
                if args.run_versions and entry.get("version_args") is not None:
                    item["version"] = version_line(path, entry["version_args"])
                found.append(item)
        for module in detect.get("python_modules", []):
            if importlib.util.find_spec(module) is not None:
                found.append({"python_module": module})
        report["tools"].append({"name": entry["name"], "category": entry["category"], "role": entry.get("role", ""), "priority": entry.get("priority", "optional"), "available": bool(found), "found": found, "bundled_by_skill": False})
    if args.out:
        out = Path(args.out)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if args.as_json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        sys.stdout.reconfigure(encoding="utf-8")
        print(f"Environment: {report['platform']}")
        category = None
        for tool in report["tools"]:
            if tool["category"] != category:
                category = tool["category"]
                print(f"\n[{category}]")
            mark = "FOUND" if tool["available"] else "---- "
            detail = "; ".join(item.get("path") or item.get("python_module") or "" for item in tool["found"])
            versions = [str(item["version"]) for item in tool["found"] if item.get("version")]
            extra = (" | " + "; ".join(versions)) if versions else ""
            print(f"{mark} {tool['name']:<22} {detail}{extra}".rstrip())
        present = sum(tool["available"] for tool in report["tools"])
        print(f"\nDetected {present}/{len(report['tools'])} catalog entries. Absence is informational, not a failure. GUI-only tools require manual confirmation.")
        if args.out:
            print(f"Saved JSON inventory: {Path(args.out).resolve()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
