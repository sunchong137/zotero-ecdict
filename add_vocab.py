#!/usr/bin/env python3
"""Add or update vocabulary in the Zotero ECDICT database."""

from __future__ import annotations

import argparse
import sqlite3
import sys
from pathlib import Path


SCRIPT_DIR = Path(__file__).resolve().parent
DEFAULT_INSTALLED_DB = Path.home() / "Zotero" / "english-chinese-selection" / "ecdict-v1.sqlite"
SOURCE_DB = SCRIPT_DIR / "ecdict.sqlite"
DOMAINS = {
    "1": ("Chemistry", "化"),
    "2": ("Physics", "物"),
    "3": ("Mathematics", "数"),
    "4": ("Biology", "生"),
    "5": ("Medicine", "医"),
    "6": ("Computer Science", "计"),
    "7": ("General", ""),
}


def prompt(label: str, default: str = "", required: bool = False) -> str:
    suffix = f" [{default}]" if default else ""
    while True:
        value = input(f"{label}{suffix}: ").strip()
        if value:
            return value
        if default:
            return default
        if not required:
            return ""
        print("A value is required.")


def choose_database(argument: str | None, source: bool) -> Path:
    if argument:
        return Path(argument).expanduser().resolve()
    if source:
        return SOURCE_DB
    if DEFAULT_INSTALLED_DB.exists():
        return DEFAULT_INSTALLED_DB
    print(f"Installed database not found at:\n  {DEFAULT_INSTALLED_DB}")
    if SOURCE_DB.exists():
        answer = input(f"Use the shareable source database instead? [y/N]: ").strip().lower()
        if answer in {"y", "yes"}:
            return SOURCE_DB
    raise SystemExit("Use --database /path/to/ecdict.sqlite to specify its location.")


def choose_domain(value: str | None) -> tuple[str, str]:
    if value:
        normalized = value.lower()
        if normalized in {"computing", "computer_science", "computer science", "cs"}:
            return "Computer Science", "计"
        for name, prefix in DOMAINS.values():
            if normalized in {name.lower(), prefix}:
                return name, prefix
        raise SystemExit(f"Unknown domain: {value}")
    print("\nScientific field:")
    for key, (name, _) in DOMAINS.items():
        print(f"  {key}. {name}")
    while True:
        choice = input("Choose 1–7 [7]: ").strip() or "7"
        if choice in DOMAINS:
            return DOMAINS[choice]
        print("Please choose a number from 1 to 7.")


def save_entry(database: Path, values: dict[str, str], assume_yes: bool) -> None:
    if not database.exists():
        raise SystemExit(f"Database not found: {database}")
    connection = sqlite3.connect(database, timeout=5)
    try:
        existing = connection.execute(
            "SELECT phonetic, definition, translation FROM entries WHERE word = ?",
            (values["word"],),
        ).fetchone()
        if existing and not assume_yes:
            print("\nAn entry already exists:")
            print(f"  Pronunciation: {existing[0] or '—'}")
            print(f"  English:       {existing[1] or '—'}")
            print(f"  Chinese:       {existing[2] or '—'}")
            answer = input("Replace it? [y/N]: ").strip().lower()
            if answer not in {"y", "yes"}:
                print("No changes made.")
                return
        connection.execute(
            """
            INSERT INTO entries (word, phonetic, definition, translation, exchange)
            VALUES (:word, :phonetic, :definition, :translation, :exchange)
            ON CONFLICT(word) DO UPDATE SET
                phonetic = excluded.phonetic,
                definition = excluded.definition,
                translation = excluded.translation,
                exchange = excluded.exchange
            """,
            values,
        )
        connection.commit()
    except sqlite3.OperationalError as error:
        raise SystemExit(
            f"Could not update the database: {error}\n"
            "Close Zotero and try again if the database is locked."
        ) from error
    finally:
        connection.close()
    print(f"\nSaved “{values['word']}” to:\n  {database}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", help="Path to an ECDICT SQLite database")
    parser.add_argument("--source", action="store_true", help="Edit the database bundled into shared XPIs")
    parser.add_argument("--word")
    parser.add_argument("--phonetic", default="")
    parser.add_argument("--domain", help="chemistry, physics, mathematics, biology, medicine, computer science, or general")
    parser.add_argument("--chinese")
    parser.add_argument("--definition", default="")
    parser.add_argument("--exchange", default="")
    parser.add_argument("--yes", action="store_true", help="Replace an existing entry without asking")
    args = parser.parse_args()

    database = choose_database(args.database, args.source)
    print("Close Zotero before saving vocabulary. Press Ctrl-C to cancel.\n")
    word = (args.word or prompt("English word or term", required=True)).strip().lower()
    phonetic = args.phonetic if (args.phonetic or args.yes) else prompt(
        "Pronunciation (optional, without / /)"
    )
    domain_name, domain_prefix = choose_domain(args.domain)
    chinese = args.chinese or prompt("Chinese translation", required=True)
    definition = args.definition if (args.definition or args.yes) else prompt(
        "Concise English meaning (optional)"
    )
    exchange = args.exchange if (args.exchange or args.yes) else prompt(
        "Morphology metadata (optional)"
    )
    translation = f"[{domain_prefix}] {chinese}" if domain_prefix else chinese

    print("\nEntry to save:")
    print(f"  Word:          {word}")
    print(f"  Pronunciation: {phonetic or '—'}")
    print(f"  Field:         {domain_name}")
    print(f"  Chinese:       {translation}")
    print(f"  English:       {definition or '—'}")
    if not args.yes:
        answer = input("Save this entry? [y/N]: ").strip().lower()
        if answer not in {"y", "yes"}:
            print("No changes made.")
            return

    save_entry(database, {
        "word": word,
        "phonetic": phonetic,
        "definition": definition,
        "translation": translation,
        "exchange": exchange,
    }, args.yes)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nCancelled.")
        sys.exit(130)
