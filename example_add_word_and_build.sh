#!/usr/bin/env bash
set -euo pipefail

# ---------------------------------------------------------------------------
# Edit these values for the vocabulary entry and release you want to create.
# ---------------------------------------------------------------------------
WORD="carbenium"
PHONETIC=""
DOMAIN="chemistry"
CHINESE="三配位碳正离子"
DEFINITION="a subclass of carbocation in which the carbon atom is trivalent"
EXCHANGE=""

# Increase both values for a release that must update existing installations.
NEW_PLUGIN_VERSION="1.0.0"
NEW_DATABASE_VERSION="2"

# ---------------------------------------------------------------------------
# Normally nothing below this line needs to be changed.
# ---------------------------------------------------------------------------
SCRIPT_DIR="$(cd -- "$(dirname -- "$0")" && pwd)"
cd "$SCRIPT_DIR"

echo "This example will:"
echo "  1. Add or replace '$WORD' in the bundled ECDICT database"
echo "  2. Set the plugin version to $NEW_PLUGIN_VERSION"
echo "  3. Set ECDICT_DB_VERSION to $NEW_DATABASE_VERSION"
echo "  4. Build a new self-contained XPI"
echo
read -r -p "Continue? [y/N]: " REPLY
case "$REPLY" in
  y|Y|yes|YES) ;;
  *) echo "Cancelled."; exit 0 ;;
esac

# Add the vocabulary entry to the source database embedded in future XPIs.
python3 add_vocab.py \
  --source \
  --word "$WORD" \
  --phonetic "$PHONETIC" \
  --domain "$DOMAIN" \
  --chinese "$CHINESE" \
  --definition "$DEFINITION" \
  --exchange "$EXCHANGE" \
  --yes

# Verify the saved database row without entering the SQLite interface.
python3 - "$WORD" <<'PY'
import sqlite3
import sys

word = sys.argv[1]
connection = sqlite3.connect("ecdict.sqlite")
row = connection.execute(
    "SELECT word, phonetic, definition, translation FROM entries WHERE word = ?",
    (word,),
).fetchone()
connection.close()
if not row:
    raise SystemExit(f"Entry was not saved: {word}")
print("\nVerified database entry:")
print(f"  Word:          {row[0]}")
print(f"  Pronunciation: {row[1] or '—'}")
print(f"  English:       {row[2] or '—'}")
print(f"  Chinese:       {row[3] or '—'}")
PY

# Update manifest.json while preserving valid formatted JSON.
python3 - "$NEW_PLUGIN_VERSION" <<'PY'
import json
import sys

path = "manifest.json"
version = sys.argv[1]
with open(path, "r", encoding="utf-8") as stream:
    manifest = json.load(stream)
manifest["version"] = version
with open(path, "w", encoding="utf-8") as stream:
    json.dump(manifest, stream, ensure_ascii=False, indent=2)
    stream.write("\n")
print(f"Updated manifest version to {version}")
PY

# Increase the extraction version so existing users receive the new database.
python3 - "$NEW_DATABASE_VERSION" <<'PY'
import re
import sys

path = "bootstrap.js"
version = sys.argv[1]
with open(path, "r", encoding="utf-8") as stream:
    source = stream.read()
updated, count = re.subn(
    r"const ECDICT_DB_VERSION = \d+;",
    f"const ECDICT_DB_VERSION = {version};",
    source,
    count=1,
)
if count != 1:
    raise SystemExit("Could not locate ECDICT_DB_VERSION in bootstrap.js")
with open(path, "w", encoding="utf-8") as stream:
    stream.write(updated)
print(f"Updated ECDICT_DB_VERSION to {version}")
PY

# Validate and package the plugin. The filename comes from manifest.json.
./build_xpi.sh

echo
echo "Finished. Test the new XPI in Zotero before sharing it."
