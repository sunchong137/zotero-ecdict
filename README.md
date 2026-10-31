# EN-CN Translation for Scientific Literature ｜ Zotero英文文献词典
Zotero翻译插件 (中文翻译+英文释义)

Old fashion selectrion translator, no AI API needed. 
You can update the vocabulary following [MAINTAINER.md](MAINTAINER.md), or simply download the `.xpi` file and drag it to your Zotero plugins.

- Suitable for Zotero 7/8/9/10.
- Dictionary is inherited from [ECDICT](https://github.com/skywind3000/ECDICT) and updated by Chong Sun <sunchong137@gmail.com>
- Science vocab.
- Lookups stay on the computer.


## Install

1. Download `english-chinese-selection-2.0.0.xpi`.
2. In Zotero, open **Tools --> Plugins** (called **Add-ons** in some versions).
3. Drag the `.xpi` file into the window or click the gear icon and choose **Install Plugin From File…**.
4. Select the `.xpi` file and restart Zotero if prompted.

On first startup, the plugin extracts its bundled ECDICT database into the
current Zotero data directory. No separate dictionary download or file setup is
required.

## Use

Open a document in Zotero and select an English word or short passage. The
Chinese terminology and a concise English meaning appear at the bottom of
Zotero's selection popup. Definitions favor chemistry, physics, mathematics,
and biology, and include a link to the source article. Use **Copy translation**
to copy the Chinese result.![alt text](image.png)

When available, ECDICT's phonetic transcription is displayed above the English
meaning. ECDICT does not provide reliable pronunciation audio for most entries.

English meanings are limited to one short sentence (about 240 characters).
Surrounding whitespace, quotes, commas, periods, brackets, and similar English
or Chinese punctuation are removed automatically before lookup.

## Privacy and limits

No selected text is sent over the internet. The plugin reads the bundled ECDICT
database after extracting it into Zotero's data directory. It keeps up to 100
results in memory until Zotero stops. ECDICT is distributed under the MIT
License.

## Sharing

Upload the XPI from the Downloads folder to a GitHub Release. Users only need
that single file and can install it through Zotero's plugin manager.

## Adding vocabulary and rebuilding

See [MAINTAINER.md](MAINTAINER.md) for guided vocabulary entry, database update,
versioning, XPI rebuilding, validation, and release instructions.
The reusable `example_add_word_and_build.sh` demonstrates the entire workflow.

## Build from source

From inside this directory:

```sh
zip -9 -r ../english-chinese-selection-2.0.0.xpi manifest.json bootstrap.js ecdict.sqlite README.md LICENSE ECDICT-LICENSE
```

## License

MIT
