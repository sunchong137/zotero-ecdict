#!/usr/bin/env bash
set -euo pipefail

# Edit this value to choose the CSV file.
CSV_FILE="example_vocabulary.csv"

SCRIPT_DIR="$(cd -- "$(dirname -- "$0")" && pwd)"
cd "$SCRIPT_DIR"

echo "Checking $CSV_FILE before making changes..."
python3 import_vocab_csv.py "$CSV_FILE" --check
echo
echo "This will import the CSV and rebuild the existing plugin XPI."
echo "The internal database revision is generated automatically."
read -r -p "Continue? [y/N]: " REPLY
case "$REPLY" in
  y|Y|yes|YES) ;;
  *) echo "Cancelled."; exit 0 ;;
esac

# All vocabulary rows are inserted or updated in one database transaction.
python3 import_vocab_csv.py "$CSV_FILE"

./build_xpi.sh
