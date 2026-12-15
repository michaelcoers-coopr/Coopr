#!/usr/bin/env python3
"""Validate a COOPR course research dossier against the schema and semantic rules.

Exit status 0 if every given file passes; non-zero if any file fails.
A structurally valid dossier does not establish factual accuracy, geographic
approval, or commercial-use rights.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path
from typing import Any, Iterable

SCHEMA_NAME = "course-dossier.schema.json"
DISCLAIMER = (
    "Structural validity does not establish factual accuracy, "
    "geographic approval, or commercial-use rights."
)
HIGHER_STATUS = frozenset({"primary_source_checked", "acquired_and_validated"})
PLACEHOLDER_STRINGS = frozenset(
    {
        "todo",
        "tbd",
        "fixme",
        "xxx",
        "placeholder",
        "replace_me",
        "replace-me",
        "changeme",
        "your_value_here",
        "insert here",
        "n/a?",
    }
)
PLACEHOLDER_NUMBERS = frozenset({9999, -9999, 99999, -99999, 12345, -12345})
ISO_DATE = re.compile(r"^(\d{4})-(\d{2})-(\d{2})$")
ISO_DATETIME = re.compile(
    r"^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-]\d{2}:\d{2})$"
)
DATE_KEY_HINT = re.compile(
    r"(date|retrieved|timestamp|published|acquired|collectionstart|collectionend)$",
    re.I,
)


class Issue:
    def __init__(self, path: str, message: str) -> None:
        self.path = path
        self.message = message

    def __str__(self) -> str:
        return f"{self.path}: {self.message}"


def load_json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise SystemExit(f"{path}: invalid JSON: {exc}") from exc


def load_schema(schema_path: Path) -> dict[str, Any]:
    return load_json(schema_path)


def format_jsonschema_error(err: Any) -> str:
    loc = ".".join(str(p) for p in err.absolute_path) or "$"
    return f"$.{loc}: schema: {err.message}"


def iter_nodes(obj: Any, path: str = "$") -> Iterable[tuple[str, Any]]:
    yield path, obj
    if isinstance(obj, dict):
        for key, val in obj.items():
            child = f"{path}.{key}"
            yield from iter_nodes(val, child)
    elif isinstance(obj, list):
        for i, val in enumerate(obj):
            yield from iter_nodes(val, f"{path}[{i}]")


def is_factual(obj: Any) -> bool:
    return isinstance(obj, dict) and "value" in obj and "sourceRefs" in obj


def calendar_ok(year: int, month: int, day: int) -> bool:
    if not (1 <= year <= 9999 and 1 <= month <= 12 and 1 <= day <= 31):
        return False
    lengths = [31, 29 if year % 4 == 0 and (year % 100 != 0 or year % 400 == 0) else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
    return day <= lengths[month - 1]


def looks_like_iso_date(text: str) -> bool:
    return bool(ISO_DATE.match(text) or ISO_DATETIME.match(text) or (len(text) >= 10 and ISO_DATE.match(text[:10]) and "T" in text))


def iso_date_valid(text: str) -> bool:
    m = ISO_DATETIME.match(text) or ISO_DATE.match(text)
    if not m:
        return False
    year, month, day = int(m.group(1)), int(m.group(2)), int(m.group(3))
    if not calendar_ok(year, month, day):
        return False
    if ISO_DATETIME.match(text):
        hour, minute, second = int(m.group(4)), int(m.group(5)), int(m.group(6))
        if not (0 <= hour <= 23 and 0 <= minute <= 59 and 0 <= second <= 60):
            return False
        zone = m.group(7)
        if zone != "Z" and not (int(zone[1:3]) <= 23 and int(zone[4:6]) <= 59):
            return False
    return True


def check_date_string(path: str, text: str, issues: list[Issue]) -> None:
    if not iso_date_valid(text):
        issues.append(Issue(path, f"date is not a valid ISO 8601 date or date-time: {text!r}"))



def check_field_date(path: str, key_name: str, value: Any, issues: list[Issue]) -> None:
    """Require ISO dates on date-named fields and on values that already look like dates."""
    if not isinstance(value, str) or not value.strip():
        return
    text = value.strip()
    date_key = bool(DATE_KEY_HINT.search(key_name))
    if date_key:
        # Date-named fields may be a plain ISO date/time, not prose.
        if not iso_date_valid(text):
            issues.append(Issue(path, f"date is not a valid ISO 8601 date or date-time: {text!r}"))
        return
    if looks_like_iso_date(text) and not iso_date_valid(text):
        issues.append(Issue(path, f"date is not a valid ISO 8601 date or date-time: {text!r}"))


def factual_fields(doc: Any) -> list[tuple[str, dict[str, Any]]]:
    fields: list[tuple[str, dict[str, Any]]] = []
    for path, obj in iter_nodes(doc):
        if path == "$" or path.startswith("$.sources"):
            # Source records are not factual-value objects.
            if path.startswith("$.sources"):
                continue
        if is_factual(obj):
            fields.append((path, obj))
    return fields


def semantic_check(doc: Any) -> list[Issue]:
    issues: list[Issue] = []
    if not isinstance(doc, dict):
        return [Issue("$", "dossier must be a JSON object")]

    if doc.get("disclaimer") != DISCLAIMER:
        issues.append(
            Issue(
                "$.disclaimer",
                "must be exactly: " + DISCLAIMER,
            )
        )

    sources = doc.get("sources")
    if not isinstance(sources, list):
        issues.append(Issue("$.sources", "sources must be an array"))
        return issues

    ids: list[str] = []
    by_id: dict[str, dict[str, Any]] = {}
    for i, src in enumerate(sources):
        path = f"$.sources[{i}]"
        if not isinstance(src, dict):
            issues.append(Issue(path, "source must be an object"))
            continue
        sid = src.get("id")
        if not isinstance(sid, str) or not sid:
            issues.append(Issue(path, "source is missing id"))
            continue
        if sid in by_id:
            issues.append(Issue(path, f"duplicate source id {sid!r}"))
        ids.append(sid)
        by_id[sid] = src
        kind = src.get("kind")
        if kind == "acquired_file":
            sha = src.get("sha256")
            if not isinstance(sha, str) or not re.fullmatch(r"[a-fA-F0-9]{64}", sha or ""):
                issues.append(Issue(f"{path}.sha256", "acquired_file requires a 64-character sha256"))
            if not src.get("localPath"):
                issues.append(Issue(f"{path}.localPath", "acquired_file requires localPath"))
        if kind == "ai_research_summary":
            if not src.get("tool"):
                issues.append(Issue(f"{path}.tool", "ai_research_summary requires tool"))
            if not src.get("date"):
                issues.append(Issue(f"{path}.date", "ai_research_summary requires date"))

        for key in ("retrieved", "date"):
            val = src.get(key)
            if isinstance(val, str) and val:
                check_date_string(f"{path}.{key}", val, issues)

    # Factual fields, including conflict values. Conflicts themselves have sourceRefs
    # but are not {value, sourceRefs} objects; check those refs separately.
    fields = factual_fields(doc)
    if not fields:
        issues.append(Issue("$", "no factual fields (value + sourceRefs) were found"))

    for path, field in fields:
        refs = field.get("sourceRefs")
        if not isinstance(refs, list) or len(refs) == 0:
            issues.append(Issue(f"{path}.sourceRefs", "factual field has no source"))
            continue
        for ref in refs:
            if not isinstance(ref, str) or not ref:
                issues.append(Issue(f"{path}.sourceRefs", f"invalid sourceRef {ref!r}"))
            elif ref not in by_id:
                issues.append(Issue(f"{path}.sourceRefs", f"sourceRef {ref!r} does not resolve"))
        status = field.get("verificationStatus")
        if status in HIGHER_STATUS:
            kinds = [by_id[r].get("kind") for r in refs if isinstance(r, str) and r in by_id]
            if kinds and all(k == "ai_research_summary" for k in kinds):
                issues.append(
                    Issue(
                        path,
                        "an ai_research_summary cannot be the sole source for a field "
                        f"marked {status}",
                    )
                )
            if status == "acquired_and_validated" and kinds and "acquired_file" not in kinds:
                issues.append(
                    Issue(
                        path,
                        "acquired_and_validated requires at least one acquired_file source",
                    )
                )

        key_name = path.rsplit(".", 1)[-1]
        value = field.get("value")
        check_placeholders(f"{path}.value", value, issues)
        check_field_date(f"{path}.value", key_name, value, issues)

    # Conflicts and missing items also carry sourceRefs that must resolve.
    for section in ("conflicts", "missing"):
        items = doc.get(section) or []
        if not isinstance(items, list):
            continue
        for i, item in enumerate(items):
            if not isinstance(item, dict):
                continue
            path = f"$.{section}[{i}].sourceRefs"
            refs = item.get("sourceRefs")
            if not isinstance(refs, list) or len(refs) == 0:
                issues.append(Issue(path, f"{section} entry has no source"))
                continue
            for ref in refs:
                if ref not in by_id:
                    issues.append(Issue(path, f"sourceRef {ref!r} does not resolve"))

    return issues


def check_placeholders(path: str, value: Any, issues: list[Issue]) -> None:
    if isinstance(value, bool):
        return
    if isinstance(value, (int, float)):
        if value in PLACEHOLDER_NUMBERS or value != value:  # NaN
            issues.append(Issue(path, f"numeric value looks like a placeholder: {value!r}"))
        return
    if isinstance(value, str):
        lowered = value.strip().lower()
        if lowered in PLACEHOLDER_STRINGS:
            issues.append(Issue(path, f"value looks like a placeholder: {value!r}"))
        return
    if isinstance(value, list):
        for i, item in enumerate(value):
            check_placeholders(f"{path}[{i}]", item, issues)
        return
    if isinstance(value, dict):
        for key, item in value.items():
            check_placeholders(f"{path}.{key}", item, issues)


def count_status(doc: Any) -> Counter[str]:
    counts: Counter[str] = Counter()
    for _, field in factual_fields(doc):
        status = field.get("verificationStatus")
        if isinstance(status, str):
            counts[status] += 1
    for i, item in enumerate(doc.get("conflicts") or []):
        if isinstance(item, dict) and isinstance(item.get("verificationStatus"), str):
            counts[item["verificationStatus"]] += 1
    return counts


def validate_one(path: Path, schema: dict[str, Any]) -> tuple[bool, list[str], Counter[str]]:
    try:
        from jsonschema import Draft202012Validator, FormatChecker
        from jsonschema.exceptions import SchemaError
    except ImportError:
        print(
            "error: the 'jsonschema' package is required (already expected to be installed).",
            file=sys.stderr,
        )
        sys.exit(2)

    messages: list[str] = []
    try:
        Draft202012Validator.check_schema(schema)
    except SchemaError as exc:
        raise SystemExit(f"internal schema is invalid: {exc}") from exc

    doc = load_json(path)
    validator = Draft202012Validator(schema, format_checker=FormatChecker())
    for err in sorted(validator.iter_errors(doc), key=lambda e: list(e.absolute_path)):
        messages.append(format_jsonschema_error(err))

    # If the document is not even an object, skip semantic checks beyond JSON Schema.
    if isinstance(doc, dict):
        for issue in semantic_check(doc):
            messages.append(str(issue))

    # Deduplicate while preserving order
    seen: set[str] = set()
    unique: list[str] = []
    for msg in messages:
        if msg not in seen:
            seen.add(msg)
            unique.append(msg)

    counts: Counter[str] = count_status(doc) if isinstance(doc, dict) else Counter()
    return len(unique) == 0, unique, counts


def default_schema_path() -> Path:
    return Path(__file__).resolve().parent / SCHEMA_NAME


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dossiers", nargs="+", type=Path, help="Dossier JSON files to validate")
    parser.add_argument(
        "--schema",
        type=Path,
        default=default_schema_path(),
        help=f"Schema path (default: {SCHEMA_NAME} next to this script)",
    )
    args = parser.parse_args(argv)

    if not args.schema.is_file():
        print(f"error: schema not found: {args.schema}", file=sys.stderr)
        return 2

    schema = load_schema(args.schema)
    overall_ok = True
    for dossier in args.dossiers:
        if not dossier.is_file():
            print(f"FAIL {dossier}: file not found")
            overall_ok = False
            continue
        ok, messages, counts = validate_one(dossier, schema)
        if ok:
            status_bits = ", ".join(f"{k}={counts[k]}" for k in sorted(counts)) or "no factual fields"
            print(f"PASS {dossier} ({status_bits}; {sum(counts.values())} factual/conflict statuses)")
        else:
            overall_ok = False
            print(f"FAIL {dossier} ({len(messages)} issue(s))")
            for msg in messages:
                print(f"  - {msg}")
    return 0 if overall_ok else 1


if __name__ == "__main__":
    sys.exit(main())
