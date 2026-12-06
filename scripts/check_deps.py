#!/usr/bin/env python3
"""依赖自检（由 wf-maker 生成，勿手改）。

检查 sources.json 里登记的技能路径、系统依赖和来源完整性。
不做联网查最新版；需要最新版时用 wf-maker 的 `wf.py deps`。

通过：退出码 0；缺依赖或版本不符：1；跑不动：2。
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import subprocess
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCES = ROOT / "sources.json"
STATE_DIR = Path.home() / ".config" / "wf-maker" / "state"
ROOTS = {
    "shared": Path.home() / ".agents" / "skills",
    "codex": Path.home() / ".codex" / "skills",
    "claude": Path.home() / ".claude" / "skills",
    "library": Path.home() / ".config" / "magpie" / "library" / "skills",
}
KNOWN = {
    "7z", "bash", "cargo", "choco", "cmd", "curl", "dsh", "dotnet", "git",
    "get-command", "go", "hana", "magpie", "node", "npm", "npx", "pip", "pipx",
    "powershell", "pwsh", "py", "python", "python3", "scoop", "sh", "tar",
    "test-path", "unzip", "uv",
    "where", "where.exe", "winget",
}
VERSION = re.compile(
    r"(?:^|[^0-9A-Za-z])(?:v)?(\d+(?:\.\d+){1,3}(?:[-+][0-9A-Za-z.-]+)?)",
    re.IGNORECASE,
)


def load():
    path = SOURCES
    if not path.is_file():
        raise SystemExit(f"找不到 {path}")
    return json.loads(path.read_text(encoding="utf-8"))


def manifest_digest(data):
    sources = []
    for entry in data.get("sources", []) or []:
        if not isinstance(entry, dict):
            continue
        source = entry.get("source", {}) or {}
        sources.append({
            "name": entry.get("name", ""),
            "mode": entry.get("mode", ""),
            "repo": source.get("repo", ""),
            "subpath": source.get("subpath", ""),
            "url": source.get("url", ""),
            "install": source.get("install", ""),
            "version": source.get("version", ""),
            "private": bool(source.get("private")),
            "root": source.get("root", ""),
            "rel": source.get("rel", ""),
        })
    system = []
    for item in data.get("system", []) or []:
        if not isinstance(item, dict):
            continue
        system.append({
            key: item.get(key, "")
            for key in ("name", "version", "url", "install", "check", "latest")
        })
    payload = json.dumps({"sources": sources, "system": system}, ensure_ascii=False, sort_keys=True)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def state_path():
    key = hashlib.sha256(str(ROOT.resolve()).encode("utf-8")).hexdigest()[:12]
    return STATE_DIR / f"{ROOT.name}-{key}.json"


def read_state():
    path = state_path()
    if not path.is_file():
        return {}
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return payload if isinstance(payload, dict) else {}


def write_state(data, current, blocking):
    payload = {
        "workflow": data.get("workflow") or ROOT.name,
        "manifest_digest": manifest_digest(data),
        "checked_at": datetime.now().isoformat(timespec="seconds"),
        "status": "ready" if not blocking else "incomplete",
        "missing": [row["name"] for row in current if row["status"] == "missing"],
    }
    try:
        path = state_path()
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    except OSError:
        pass
    return payload


def skill_version(path):
    doc = path / "SKILL.md"
    if not doc.is_file():
        return ""
    text = doc.read_text(encoding="utf-8", errors="replace")[:8000]
    match = re.search(r"(?m)^\s+version:\s*[\"']?([^\"'\n]+)", text)
    return match.group(1).strip() if match else ""


def resolve(entry):
    source = entry.get("source", {}) or {}
    if entry.get("mode") == "inline" and not entry.get("vendor"):
        return None
    if entry.get("mode") == "bundle":
        rel = str((entry.get("bundle") or {}).get("dir") or "")
        return ROOT / rel if rel else None
    if entry.get("vendor"):
        rel = str((entry.get("vendor") or {}).get("dir") or "")
        return ROOT / rel if rel else None
    root = ROOTS.get(str(source.get("root") or ""))
    rel = str(source.get("rel") or entry.get("name") or "")
    return root / rel if root and rel else None


def install_command(entry):
    source = entry.get("source", {}) or {}
    if source.get("install"):
        return str(source["install"])
    if source.get("kind") == "github" and source.get("repo"):
        if source.get("subpath"):
            return f"npx --yes skills add {source['repo']} --skill {entry.get('name', '')}"
        return f"npx --yes skills add {source['repo']}"
    if source.get("url"):
        return f"打开 {source['url']} 按说明安装"
    if source.get("kind") == "plugin":
        return f"安装插件 {source.get('provider', '')}"
    if source.get("private"):
        return "私有依赖，不随工作流分发"
    return "⚠ 未登记来源，其他人无法安装"


def source_gap(entry):
    source = entry.get("source", {}) or {}
    if source.get("private"):
        return ""
    if source.get("repo") or source.get("url") or source.get("install"):
        return ""
    if source.get("kind") == "plugin":
        return ""
    return f"{entry.get('name', '')} 只登记了本机路径，没有仓库、网址或安装命令。"


def looks_like_command(text):
    text = str(text or "").strip()
    if not text or text.startswith(("确认", "检查", "确保", "看 ", "打开", "人工", "手动", "需要")):
        return False
    first = text.split()[0].strip("\"'")
    if first.startswith("&"):
        first = first[1:].strip("\"'")
    if first.lower() in KNOWN:
        return True
    if shutil.which(first):
        return True
    return Path(first).is_file()


def run_command(command, timeout=15):
    if not looks_like_command(command):
        return None, ""
    lowered = command.lower()
    try:
        if "test-path" in lowered or "$env:" in lowered or lowered.endswith(".ps1"):
            shell = shutil.which("pwsh") or shutil.which("powershell") or "powershell"
            proc = subprocess.run(
                [shell, "-NoProfile", "-Command", command],
                capture_output=True, text=True, encoding="utf-8",
                errors="replace", timeout=timeout,
            )
        else:
            proc = subprocess.run(
                command, shell=True, capture_output=True, text=True,
                encoding="utf-8", errors="replace", timeout=timeout,
            )
        return proc.returncode, (proc.stdout + proc.stderr).strip()
    except (OSError, subprocess.TimeoutExpired) as exc:
        return None, str(exc)


def version_of(text):
    match = VERSION.search(str(text or ""))
    return match.group(1) if match else ""


def rows(data, no_run=False):
    result = []
    for entry in data.get("sources", []):
        if not isinstance(entry, dict):
            continue
        path = resolve(entry)
        installed = bool(path and path.exists())
        gap = source_gap(entry)
        status = "ok"
        if entry.get("mode") == "inline" and not entry.get("vendor"):
            status = "source-missing" if gap else "manual"
        elif entry.get("mode") == "inline" and (entry.get("source") or {}).get("kind") == "plugin":
            status = "manual"
        elif not installed:
            status = "missing"
        elif gap:
            status = "source-missing"
        result.append({
            "kind": "skill",
            "name": entry.get("name", ""),
            "status": status,
            "installed": installed,
            "version": skill_version(path) if installed and path.is_dir() else "",
            "source": gap or (entry.get("source") or {}).get("repo", "") or (entry.get("source") or {}).get("url", ""),
            "install": install_command(entry),
            "auto": looks_like_command(install_command(entry)),
        })
    for item in data.get("system") or []:
        if not isinstance(item, dict) or not item.get("name"):
            continue
        check = str(item.get("check") or "")
        code, output = (None, "") if no_run else run_command(check)
        present = None if code is None else code == 0
        status = "missing" if present is False else ("manual" if present is None else "ok")
        if not item.get("install") and not item.get("url") and not item.get("repo"):
            if status == "ok":
                status = "source-missing"
        result.append({
            "kind": "system",
            "name": item.get("name", ""),
            "status": status,
            "installed": present,
            "version": version_of(output) or str(item.get("version") or ""),
            "source": str(item.get("url") or item.get("repo") or ""),
            "install": str(item.get("install") or "⚠ 未登记安装方式"),
            "auto": looks_like_command(str(item.get("install") or "")),
        })
    return result


def ask(command):
    if not sys.stdin.isatty():
        print(f"跳过（非交互，加 --yes 才会执行）：{command}")
        return False
    try:
        answer = input(f"执行？{command} [y/N] ").strip().lower()
    except EOFError:
        return False
    return answer in {"y", "yes"}


def main():
    parser = argparse.ArgumentParser(description="工作流依赖自检")
    parser.add_argument("--json", action="store_true")
    parser.add_argument("--fix", action="store_true")
    parser.add_argument("--yes", action="store_true")
    parser.add_argument("--bootstrap", action="store_true", help="首次使用：全量探测并记下状态")
    parser.add_argument("--force", action="store_true", help="忽略已初始化状态，强制全量检查")
    parser.add_argument("--need", action="append", metavar="NAME", help="按需检查/补装，可重复")
    parser.add_argument("--portable", action="store_true", help="来源缺失也算失败")
    parser.add_argument("--no-run", action="store_true", help="只查路径，不执行 check 命令")
    parser.add_argument("--verbose", action="store_true", help="齐全时也展开明细")
    parser.add_argument("--quiet", action="store_true", help="齐全时不输出")
    args = parser.parse_args()
    try:
        data = load()
        smart = not args.need and not args.force and not args.portable and not args.verbose
        if smart:
            saved = read_state()
            if (
                saved
                and saved.get("manifest_digest") == manifest_digest(data)
                and saved.get("status") == "ready"
            ):
                if args.json:
                    print(json.dumps({
                        "workflow": data.get("workflow"),
                        "bootstrap": "skipped",
                        "state": saved,
                    }, ensure_ascii=False, indent=2))
                elif args.verbose and not args.quiet:
                    print(f"环境已就绪（{saved.get('checked_at', '上次')} 检查过）；这次不重复全量扫描。")
                return 0
        current = rows(data, no_run=args.no_run)
        if args.need:
            wanted = {name.lower() for name in args.need}
            selected = [row for row in current if row["name"].lower() in wanted]
            found = {row["name"].lower() for row in selected}
            if len(found) != len(wanted):
                missing = sorted(wanted - found)
                print(f"没有找到依赖：{', '.join(missing)}", file=sys.stderr)
                print("可用依赖：" + "、".join(row["name"] for row in current), file=sys.stderr)
                return 2
            for row in selected:
                if row["status"] in {"missing", "version-mismatch"} and row["auto"]:
                    if args.yes or ask(row["install"]):
                        print(f"安装 {row['name']}：{row['install']}")
                        run_command(row["install"], timeout=300)
            current = rows(data, no_run=args.no_run)
            selected = [row for row in current if row["name"].lower() in wanted]
            problems = [row for row in selected if row["status"] in {"missing", "version-mismatch"}]
            if not problems:
                full = rows(data, no_run=args.no_run)
                full_counts = {}
                for row in full:
                    full_counts[row["status"]] = full_counts.get(row["status"], 0) + 1
                operational = full_counts.get("missing", 0) + full_counts.get("version-mismatch", 0)
                write_state(data, full, operational)
            if args.json:
                print(json.dumps({
                    "workflow": data.get("workflow"),
                    "need": args.need,
                    "dependencies": selected,
                }, ensure_ascii=False, indent=2))
                return 1 if problems else 0
            for row in selected:
                state = {
                    "ok": "正常", "missing": "缺失", "manual": "人工确认",
                    "source-missing": "来源缺失", "version-mismatch": "版本不符",
                }.get(row["status"], row["status"])
                print(f"{row['name']}：{state}；安装方式：{row['install']}")
            return 1 if problems else 0
        if args.bootstrap and not args.fix:
            args.fix = True
        if not args.fix and not args.json and not args.portable and sys.stdin.isatty():
            missing = [row for row in current if row["status"] == "missing" and row["auto"]]
            if missing:
                print(f"发现 {len(missing)} 个缺失依赖：")
                for row in missing:
                    print(f"  - {row['name']}：{row['install']}")
                try:
                    answer = input("现在安装？[y/N] ").strip().lower()
                except EOFError:
                    answer = ""
                if answer in {"y", "yes"}:
                    args.fix = True
        if args.fix:
            for row in current:
                if row["status"] != "missing" or not row["auto"]:
                    continue
                if not args.yes and not ask(row["install"]):
                    continue
                print(f"安装 {row['name']}：{row['install']}")
                run_command(row["install"], timeout=300)
            current = rows(data, no_run=args.no_run)
        counts = {}
        for row in current:
            counts[row["status"]] = counts.get(row["status"], 0) + 1
        operational = counts.get("missing", 0) + counts.get("version-mismatch", 0)
        blocking = operational
        if args.portable:
            blocking += counts.get("source-missing", 0)
        if not args.portable:
            write_state(data, current, operational)
        if args.json:
            print(json.dumps({"dependencies": current, "counts": counts, "blocking": blocking}, ensure_ascii=False, indent=2))
            return 1 if blocking else 0
        show_sources = args.portable or args.verbose
        if not args.verbose and not blocking:
            if not args.quiet:
                print(f"依赖齐全（{len(current)} 项）。")
            return 0
        for row in current:
            state = {
                "ok": "正常", "missing": "缺失", "manual": "人工确认",
                "source-missing": "来源缺失", "version-mismatch": "版本不符",
            }.get(row["status"], row["status"])
            print(f"- {row['name']}: {state} | 来源 {row['source'] or '—'} | 安装 {row['install']}")
        if counts.get("missing"):
            print(f"下一步：先补装再开工，运行 `py -3 {Path(__file__).name} --fix`；默认逐项确认。")
        if counts.get("source-missing") and not show_sources:
            print(f"另有 {counts['source-missing']} 项来源未登记；分享前用 `--portable` 检查。")
        print(f"结论：{'未通过' if blocking else '通过'}（退出码 {1 if blocking else 0}：共 {len(current)} 项，阻断 {blocking}）")
        return 1 if blocking else 0
    except Exception as exc:
        print(f"结论：跑不动（退出码 2：{exc}）", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
