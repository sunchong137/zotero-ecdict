#!/bin/zsh
set -e
SCRIPT_DIR=${0:A:h}
if command -v python3 >/dev/null 2>&1; then
  python3 "$SCRIPT_DIR/add_vocab.py" "$@"
else
  echo "Python 3 is required to run this tool."
  read "REPLY?Press Return to close."
  exit 1
fi
echo
read "REPLY?Press Return to close."
