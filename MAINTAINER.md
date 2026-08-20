# Maintaining the Zotero ECDICT Plugin

## Files that matter

- `ecdict.sqlite` is the source database embedded in every shared XPI.
- `manifest.json` contains the plugin version.
- `bootstrap.js` contains the plugin code and database extraction version.
- `add_vocab.py` is the guided vocabulary editor.
- `import_vocab_csv.py` imports many entries in one database transaction.
- `build_xpi.sh` validates the project and creates a new XPI.

Close Zotero before editing a database that Zotero may have open.

## Add or update vocabulary

From this directory, run:

```sh
python3 add_vocab.py --source
```

For a complete Bash example that adds a word, verifies it, updates release
versions, and builds the XPI, see `example_add_word_and_build.sh`. Edit the
variables at the top, then run:

```sh
./example_add_word_and_build.sh
```

The script asks for:

1. English word or term
2. Phonetic transcription, without surrounding `/` characters
3. Scientific field
4. Chinese translation
5. Concise English definition
6. Optional morphology metadata

The field selection adds a prefix that helps the plugin prioritize technical
senses:

| Field | Prefix |
|---|---|
| Chemistry | `[化]` |
| Physics | `[物]` |
| Mathematics | `[数]` |
| Biology | `[生]` |
| Medicine | `[医]` |
| Computer Science | `[计]` |

### Import many words from CSV

Copy `example_vocabulary.csv`, then add or edit rows using these columns:

```text
word,phonetic,domain,chinese,definition,exchange
```

`word` and `chinese` are required. The other columns may be empty. Save the
file as UTF-8 CSV. Quoted CSV fields are supported, so definitions may contain
commas.

Validate a file without changing the database:

```sh
python3 import_vocab_csv.py your_words.csv --check
```

Import it into the bundled source database:

```sh
python3 import_vocab_csv.py your_words.csv
```

To import the CSV and rebuild one XPI, edit `CSV_FILE` at the top of
`example_import_csv_and_build.sh`, then run:

```sh
./example_import_csv_and_build.sh
```

The script asks before replacing an existing entry. To inspect the saved entry:

```sh
sqlite3 -readonly ecdict.sqlite \
  "SELECT word, phonetic, definition, translation FROM entries WHERE word = 'your term';"
```

### Edit only your installed copy

Running `python3 add_vocab.py` without `--source` edits the database extracted
into your local Zotero data directory. That is useful for a private entry, but
the change will not be included in a newly built XPI.

## Build an updated XPI

1. Add or update vocabulary in the source database using `--source`.
2. Keep `version` in `manifest.json` unchanged for routine dictionary updates.
   Increase it only when you want to publish a new plugin release.
3. Run:

```sh
./build_xpi.sh
```

The output is named from the manifest version, for example:

```text
english-chinese-selection-2.0.1.xpi
```

The build script:

- validates `manifest.json`;
- checks the Python vocabulary tool;
- runs SQLite `PRAGMA quick_check`;
- packages only the required distributable files;
- tests the completed ZIP/XPI archive; and
- prints its SHA-256 checksum.

To choose a different output path:

```sh
./build_xpi.sh /path/to/plugin.xpi
```

## Test before sharing

1. Install the new XPI through **Zotero → Tools → Plugins → Install Plugin From File**.
2. Restart Zotero if prompted.
3. Test a new vocabulary entry and several existing entries.
4. Confirm Chinese translation, phonetic transcription, and English meaning.
5. Upload the verified XPI to a GitHub Release.

The build script derives an internal database revision from the contents of
`ecdict.sqlite`. When vocabulary changes, Zotero automatically extracts the
new database even if the plugin version and XPI filename remain unchanged.
