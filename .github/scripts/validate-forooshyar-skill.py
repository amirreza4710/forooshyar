#!/usr/bin/env python3
"""Validate the repository-local Forooshyar Plus agent Skill.

This check is intentionally deterministic and dependency-free. It guards the
Skill package's structure, front matter, internal references, and accidental
local paths or credentials without executing application code.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SKILLS_DIR = ROOT / ".agents" / "skills"
SKILL_ROOT = SKILLS_DIR / "forooshyar-plus"
SKILL_FILE = SKILL_ROOT / "SKILL.md"
REQUIRED_REFERENCES = {
    "agent-guide.md",
    "domain-reference.md",
    "api-reference.md",
}
# Active outer agent/skill docs scanned for secrets and local paths.
# Historical logs (PROJECT_STATE.md, PROJECT_STATUS.md, AGENT_HANDOFF.md,
# HANDOVER_SYSTEM_TRANSFER.md) are intentionally excluded.
ACTIVE_AGENT_DOCS = [
    ROOT / "CLAUDE.md",
    ROOT / "CODEX.md",
    ROOT / "GEMINI.md",
    ROOT / "AGENTS.md",
    ROOT / "README.md",
    ROOT / "docs" / "08_AI" / "FOROOSHYAR_PLUS_AGENT_SKILL.md",
    ROOT / ".github" / "copilot-instructions.md",
]

# These patterns target credential/path shapes, not ordinary words such as
# "password" or "token" that are valid parts of security documentation.
SECRET_PATTERNS = [
    ("GitHub personal access token", re.compile(r"\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{20,}\b")),
    ("GitHub fine-grained token", re.compile(r"\bgithub_pat_[A-Za-z0-9_]{20,}\b")),
    ("OpenAI-style API key", re.compile(r"\bsk-[A-Za-z0-9]{20,}\b")),
    ("AWS access key", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("private key material", re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----")),
]
LOCAL_PATH_PATTERNS = [
    ("Unix home path", re.compile(r"(?<![A-Za-z0-9_])/home/[A-Za-z0-9._~/-]+")),
    ("macOS home path", re.compile(r"(?<![A-Za-z0-9_/:])/Users/[A-Za-z0-9._~/-]+")),
    ("Windows absolute path", re.compile(r"\b[A-Za-z]:\\(?:[^\s`\\]+\\?)+")),
    ("Windows forward-slash path", re.compile(r"(?<![A-Za-z0-9_/:])[A-Za-z]:/(?:[^\s`/)\]>]+/?)+")),
    ("file URI", re.compile(r"\bfile://[^\s)`>]+", re.IGNORECASE)),
]


def fail(errors: list[str], message: str) -> None:
    errors.append(message)
    print(f"❌ {message}")


def check_front_matter(errors: list[str], text: str) -> None:
    if not text.startswith("---\n"):
        fail(errors, "SKILL.md must start with YAML front matter.")
        return

    end = text.find("\n---\n", 4)
    if end == -1:
        fail(errors, "SKILL.md front matter must close with a second '---' delimiter.")
        return

    front_matter = text[4:end]
    fields: dict[str, str] = {}
    for line in front_matter.splitlines():
        match = re.match(r"^([A-Za-z][A-Za-z0-9_-]*):\s*(.*?)\s*$", line)
        if match:
            fields[match.group(1)] = match.group(2).strip("'\"")

    for field in ("name", "description"):
        if not fields.get(field):
            fail(errors, f"SKILL.md front matter is missing a non-empty '{field}' field.")

    if fields.get("name") and fields["name"] != SKILL_ROOT.name:
        fail(errors, f"Skill name '{fields['name']}' does not match directory '{SKILL_ROOT.name}'.")


def check_markdown_links(errors: list[str], files: list[Path]) -> None:
    # Validate relative Markdown links while allowing normal external URLs and
    # fragment-only links. Reference mentions written as paths are checked below.
    link_pattern = re.compile(r"!?\[[^\]]*\]\(([^)\s]+)(?:\s+['\"][^)]*['\"])?\)")
    for path in files:
        text = path.read_text(encoding="utf-8")
        for target in link_pattern.findall(text):
            if target.startswith(("http://", "https://", "mailto:", "#")):
                continue
            target_path = (path.parent / target.split("#", 1)[0]).resolve()
            if not target_path.is_file():
                fail(errors, f"Broken relative Markdown link in {path.relative_to(ROOT)}: {target}")


def check_reference_mentions(errors: list[str], text: str) -> None:
    mentioned = set(re.findall(r"references/([A-Za-z0-9._-]+\.md)", text))
    missing_mentions = REQUIRED_REFERENCES - mentioned
    if missing_mentions:
        fail(errors, "SKILL.md does not mention required references: " + ", ".join(sorted(missing_mentions)))


def check_sensitive_content(errors: list[str], files: list[Path]) -> None:
    for path in files:
        text = path.read_text(encoding="utf-8")
        relative = path.relative_to(ROOT)
        for label, pattern in SECRET_PATTERNS + LOCAL_PATH_PATTERNS:
            match = pattern.search(text)
            if match:
                fail(errors, f"{label} detected in {relative} near: {match.group(0)[:80]!r}")


def main() -> int:
    errors: list[str] = []

    if not SKILL_ROOT.is_dir():
        fail(errors, f"Skill directory is missing: {SKILL_ROOT.relative_to(ROOT)}")
        return 1
    if not SKILL_FILE.is_file():
        fail(errors, "Required Skill entrypoint is missing: .agents/skills/forooshyar-plus/SKILL.md")
        return 1

    reference_dir = SKILL_ROOT / "references"
    if not reference_dir.is_dir():
        fail(errors, "Required Skill references directory is missing.")
        return 1

    actual_references = {path.name for path in reference_dir.glob("*.md")}
    for name in sorted(REQUIRED_REFERENCES - actual_references):
        fail(errors, f"Required reference is missing: .agents/skills/forooshyar-plus/references/{name}")

    skill_files = [SKILL_FILE, *sorted(reference_dir.glob("*.md"))]
    sensitive_scan_files = list(
        dict.fromkeys(
            [
                *skill_files,
                *[path for path in ACTIVE_AGENT_DOCS if path.is_file()],
                *sorted(SKILLS_DIR.rglob("*.md")),
            ]
        )
    )
    skill_text = SKILL_FILE.read_text(encoding="utf-8")
    check_front_matter(errors, skill_text)
    check_reference_mentions(errors, skill_text)
    check_markdown_links(errors, skill_files)
    check_sensitive_content(errors, sensitive_scan_files)

    if errors:
        print(f"❌ Forooshyar Plus Skill validation failed with {len(errors)} error(s).")
        return 1

    print(
        f"✅ Forooshyar Plus Skill is valid "
        f"({len(skill_files)} Skill files and {len(sensitive_scan_files)} active Markdown files checked)."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
