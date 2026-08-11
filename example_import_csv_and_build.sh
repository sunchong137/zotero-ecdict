#!/usr/bin/env bash
set -euo pipefail

# Edit these three values for your batch release.
CSV_FILE="example_vocabulary.csv"
NEW_PLUGIN_VERSION="2.0.1"
NEW_DATABASE_VERSION="2"

SCRIPT_DIR="$(cd -- "$(dirname -- "$0")" && pwd)"
cd "$SCRIPT_DIR"

echo "Checking $CSV_FILE before making changes..."
python3 import_vocab_csv.py "$CSV_FILE" --check
echo
echo "This will import the CSV, set plugin version $NEW_PLUGIN_VERSION,"
echo "set database version $NEW_DATABASE_VERSION, and build one XPI."
read -r -p "Continue? [y/N]: " REPLY
case "$REPLY" in
  y|Y|yes|YES) ;;
  *) echo "Cancelled."; exit 0 ;;
esac

# All vocabulary rows are inserted or updated in one database transaction.
python3 import_vocab_csv.py "$CSV_FILE"

python3 - "$NEW_PLUGIN_VERSION" <<'PY'
import json
import sys

path = "manifest.json"
with open(path, "r", encoding="utf-8") as stream:
    manifest = json.load(stream)
manifest["version"] = sys.argv[1]
with open(path, "w", encoding="utf-8") as stream:
    json.dump(manifest, stream, ensure_ascii=False, indent=2)
    stream.write("\n")
PY

python3 - "$NEW_DATABASE_VERSION" <<'PY'
import re
import sys

path = "bootstrap.js"
with open(path, "r", encoding="utf-8") as stream:
    source = stream.read()
source, replacements = re.subn(
    r"const ECDICT_DB_VERSION = \d+;",
    f"const ECDICT_DB_VERSION = {int(sys.argv[1])};",
    source,
    count=1,
)
if replacements != 1:
    raise SystemExit("Could not find ECDICT_DB_VERSION in bootstrap.js")
with open(path, "w", encoding="utf-8") as stream:
    stream.write(source)
PY

./build_xpi.sh
