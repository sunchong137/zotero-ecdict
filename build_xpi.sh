#!/bin/zsh
set -euo pipefail

SCRIPT_DIR=${0:A:h}
cd "$SCRIPT_DIR"

VERSION=$(python3 -c 'import json; print(json.load(open("manifest.json"))["version"])')
OUTPUT=${1:-"$SCRIPT_DIR/english-chinese-selection-$VERSION.xpi"}
TEMP_DIR=$(mktemp -d /private/tmp/english-chinese-selection.XXXXXX)
TEMP_XPI="$TEMP_DIR/plugin.xpi"

# The database contents determine its internal Zotero cache revision. Routine
# vocabulary edits therefore do not require a new plugin version or filename.
DB_REVISION=$(shasum -a 256 ecdict.sqlite | awk '{print substr($1, 1, 12)}')
python3 - "$DB_REVISION" <<'PY'
import re
import sys

path = "bootstrap.js"
with open(path, "r", encoding="utf-8") as stream:
    source = stream.read()
source, replacements = re.subn(
    r'const ECDICT_DB_REVISION = "[^"]+";',
    f'const ECDICT_DB_REVISION = "{sys.argv[1]}";',
    source,
    count=1,
)
if replacements != 1:
    raise SystemExit("Could not update ECDICT_DB_REVISION in bootstrap.js")
with open(path, "w", encoding="utf-8") as stream:
    stream.write(source)
PY

python3 -m json.tool manifest.json >/dev/null
python3 -m py_compile add_vocab.py
sqlite3 -readonly ecdict.sqlite 'PRAGMA quick_check;' | grep -qx ok

(
  cd "$SCRIPT_DIR"
  zip -q -9 -X "$TEMP_XPI" \
    manifest.json \
    bootstrap.js \
    ecdict.sqlite \
    README.md \
    MAINTAINER.md \
    LICENSE \
    ECDICT-LICENSE
)

mv "$TEMP_XPI" "$OUTPUT"
rmdir "$TEMP_DIR"
unzip -t "$OUTPUT"
echo
echo "Built: $OUTPUT"
echo "Database revision: $DB_REVISION"
shasum -a 256 "$OUTPUT"
