#!/bin/zsh
set -euo pipefail

SCRIPT_DIR=${0:A:h}
cd "$SCRIPT_DIR"

VERSION=$(python3 -c 'import json; print(json.load(open("manifest.json"))["version"])')
OUTPUT=${1:-"$SCRIPT_DIR/english-chinese-selection-$VERSION.xpi"}
TEMP_DIR=$(mktemp -d /private/tmp/english-chinese-selection.XXXXXX)
TEMP_XPI="$TEMP_DIR/plugin.xpi"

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
shasum -a 256 "$OUTPUT"
