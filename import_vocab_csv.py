#!/usr/bin/env python3
"""Import many vocabulary entries from a UTF-8 CSV into ECDICT."""

from __future__ import annotations

import argparse
import csv
import sqlite3
from pathlib import Path


SCRIPT_DIR = Path(__file__).resolve().parent
SOURCE_DB = SCRIPT_DIR / "ecdict.sqlite"
DOMAIN_PREFIXES = {
    "chemistry": "化",
    "physics": "物",
    "mathematics": "数",
    "math": "数",
    "biology": "生",
    "medicine": "医",
    "computer science": "计",
    "computer_science": "计",
    "cs": "计",
    "computing": "计",
    "general": "",
    "": "",
}
REQUIRED_COLUMNS = {"word", "chinese"}
OPTIONAL_COLUMNS = {"phonetic", "domain", "definition", "exchange"}


def read_rows(csv_path: Path) -> list[dict[str, str]]:
    with csv_path.open("r", encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        headings = {heading.strip().lower() for heading in (reader.fieldnames or [])}
        missing = REQUIRED_COLUMNS - headings
        if missing:
            raise SystemExit(f"CSV is missing required column(s): {', '.join(sorted(missing))}")

        entries: list[dict[str, str]] = []
        seen: dict[str, int] = {}
        for line_number, raw in enumerate(reader, start=2):
            row = {(key or "").strip().lower(): (value or "").strip() for key, value in raw.items()}
            word = row.get("word", "").lower()
            chinese = row.get("chinese", "")
            domain = row.get("domain", "").lower()
            if not word and not chinese and not any(row.values()):
                continue
            if not word or not chinese:
                raise SystemExit(f"CSV line {line_number}: word and chinese are required")
            if domain not in DOMAIN_PREFIXES:
                choices = ", ".join(sorted(name for name in DOMAIN_PREFIXES if name))
                raise SystemExit(f"CSV line {line_number}: unknown domain '{domain}' (use {choices})")
            if word in seen:
                raise SystemExit(
                    f"CSV line {line_number}: duplicate word '{word}' "
                    f"(first appears on line {seen[word]})"
                )
            seen[word] = line_number
            prefix = DOMAIN_PREFIXES[domain]
            entries.append({
                "word": word,
                "phonetic": row.get("phonetic", ""),
                "definition": row.get("definition", ""),
                "translation": f"[{prefix}] {chinese}" if prefix else chinese,
                "exchange": row.get("exchange", ""),
            })
    if not entries:
        raise SystemExit("CSV contains no vocabulary entries")
    return entries


def import_rows(database: Path, entries: list[dict[str, str]]) -> tuple[int, int]:
    if not database.exists():
        raise SystemExit(f"Database not found: {database}")
    connection = sqlite3.connect(database, timeout=10)
    try:
        existing = sum(
            connection.execute("SELECT 1 FROM entries WHERE word = ?", (entry["word"],)).fetchone()
            is not None
            for entry in entries
        )
        with connection:
            connection.executemany(
                """
                INSERT INTO entries (word, phonetic, definition, translation, exchange)
                VALUES (:word, :phonetic, :definition, :translation, :exchange)
                ON CONFLICT(word) DO UPDATE SET
                    phonetic = excluded.phonetic,
                    definition = excluded.definition,
                    translation = excluded.translation,
                    exchange = excluded.exchange
                """,
                entries,
            )
    except sqlite3.OperationalError as error:
        raise SystemExit(f"Could not update the database: {error}") from error
    finally:
        connection.close()
    return len(entries) - existing, existing


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv_file", type=Path, help="UTF-8 CSV containing word and chinese columns")
    parser.add_argument("--database", type=Path, default=SOURCE_DB, help="database to update")
    parser.add_argument("--check", action="store_true", help="validate without changing the database")
    args = parser.parse_args()

    csv_path = args.csv_file.expanduser().resolve()
    if not csv_path.exists():
        raise SystemExit(f"CSV not found: {csv_path}")
    entries = read_rows(csv_path)
    print(f"Validated {len(entries)} entries from {csv_path}")
    if args.check:
        print("Check only; database was not changed.")
        return
    added, updated = import_rows(args.database.expanduser().resolve(), entries)
    print(f"Imported {len(entries)} entries: {added} added, {updated} updated")
    print(f"Database: {args.database.expanduser().resolve()}")


if __name__ == "__main__":
    main()
