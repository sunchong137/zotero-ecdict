/* global Zotero */

var { FileUtils } = ChromeUtils.importESModule(
  "resource://gre/modules/FileUtils.sys.mjs"
);
var { NetUtil } = ChromeUtils.importESModule(
  "resource://gre/modules/NetUtil.sys.mjs"
);

const PLUGIN_ID = "english-chinese-selection@local";
const EVENT_TYPE = "renderTextSelectionPopup";
const PANEL_ID = "english-chinese-selection-panel";
const MAX_TEXT_LENGTH = 120;
const MAX_DEFINITION_LENGTH = 120;
const MAX_DEFINITION_DISPLAY_LENGTH = 480;
// Updated automatically by build_xpi.sh when ecdict.sqlite changes.
const ECDICT_DB_REVISION = "922fed5d5129";
const translationCache = new Map();
const definitionCache = new Map();
let ecdictDB = null;

function copyBundledFile(sourceURL, destinationPath) {
  return new Promise((resolve, reject) => {
    const channel = NetUtil.newChannel({
      uri: sourceURL,
      loadUsingSystemPrincipal: true,
      securityFlags: Ci.nsILoadInfo.SEC_ALLOW_CROSS_ORIGIN_SEC_CONTEXT_IS_NULL,
      contentPolicyType: Ci.nsIContentPolicy.TYPE_OTHER,
    });
    NetUtil.asyncFetch(channel, (inputStream, fetchStatus) => {
      if (!Components.isSuccessCode(fetchStatus)) {
        reject(new Components.Exception(
          "Unable to read bundled ECDICT database",
          fetchStatus
        ));
        return;
      }
      const outputStream = FileUtils.openSafeFileOutputStream(
        new FileUtils.File(destinationPath)
      );
      NetUtil.asyncCopy(inputStream, outputStream, (copyStatus) => {
        if (!Components.isSuccessCode(copyStatus)) {
          reject(new Components.Exception(
            "Unable to extract bundled ECDICT database",
            copyStatus
          ));
          return;
        }
        resolve();
      });
    });
  });
}

async function ensureECDICTDatabase(rootURI) {
  const storageDirectory = PathUtils.join(
    Zotero.DataDirectory.dir,
    "english-chinese-selection"
  );
  const databasePath = PathUtils.join(
    storageDirectory,
    `ecdict-${ECDICT_DB_REVISION}.sqlite`
  );
  if (await IOUtils.exists(databasePath)) return databasePath;

  await IOUtils.makeDirectory(storageDirectory, { ignoreExisting: true });
  const temporaryPath = databasePath + ".tmp";
  if (await IOUtils.exists(temporaryPath)) {
    await IOUtils.remove(temporaryPath);
  }
  await copyBundledFile(rootURI + "ecdict.sqlite", temporaryPath);
  await IOUtils.move(temporaryPath, databasePath, { noOverwrite: true });
  Zotero.debug(`${PLUGIN_ID}: installed local ECDICT database at ${databasePath}`);
  return databasePath;
}

function normalizeText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function cleanSelectedTerm(value) {
  return normalizeText(value)
    .replace(/^[\s"'“”‘’`.,;:!?()[\]{}<>，。；：！？、…—–-]+/u, "")
    .replace(/[\s"'“”‘’`.,;:!?()[\]{}<>，。；：！？、…—–-]+$/u, "")
    .trim();
}

function shortenDefinition(value) {
  const text = normalizeText(value);
  if (text.length <= MAX_DEFINITION_DISPLAY_LENGTH) return text;
  const shortened = text.slice(0, MAX_DEFINITION_DISPLAY_LENGTH + 1);
  const lastSpace = shortened.lastIndexOf(" ");
  return `${shortened.slice(0, lastSpace > 160 ? lastSpace : MAX_DEFINITION_DISPLAY_LENGTH)}…`;
}

function getSelectedText(params) {
  return cleanSelectedTerm(params && params.annotation && params.annotation.text);
}

async function translateToChinese(text) {
  if (translationCache.has(text)) {
    return translationCache.get(text);
  }
  const entry = await lookupECDICT(text);
  const sourceTranslation = entry.lemma.translation || entry.exact.translation;
  const sourceDefinition = `${entry.exact.definition}\n${entry.lemma.definition}`;
  const translated = extractChineseTerm(
    sourceTranslation,
    sourceDefinition
  );
  if (!translated) throw new Error("No local Chinese term found");

  const result = {
    translation: translated,
    subject: extractSubject(sourceTranslation, sourceDefinition),
  };
  translationCache.set(text, result);
  if (translationCache.size > 100) {
    translationCache.delete(translationCache.keys().next().value);
  }
  return result;
}

function normalizeLookupTerm(text) {
  const term = normalizeText(text);
  if (/^[A-Za-z]+s$/.test(term) && !/(ss|us|is)$/i.test(term)) {
    return term.slice(0, -1);
  }
  return term;
}

async function queryECDICT(term) {
  const row = await ecdictDB.rowQueryAsync(
    "SELECT word, phonetic, definition, translation, exchange FROM entries WHERE word = ?",
    [term]
  );
  if (!row) {
    return { word: term, phonetic: "", definition: "", translation: "", exchange: "" };
  }
  return {
    word: row.word,
    phonetic: String(row.phonetic || ""),
    definition: String(row.definition || "").replace(/\\n/g, "\n"),
    translation: String(row.translation || "").replace(/\\n/g, "\n"),
    exchange: String(row.exchange || ""),
  };
}

async function lookupECDICT(text) {
  const exactTerm = normalizeText(text).toLowerCase();
  const lemmaTerm = normalizeLookupTerm(exactTerm).toLowerCase();
  const exact = await queryECDICT(exactTerm);
  const lemma = lemmaTerm === exactTerm ? exact : await queryECDICT(lemmaTerm);
  if (!exact.translation && !exact.definition &&
      !lemma.translation && !lemma.definition) {
    throw new Error(`No ECDICT entry for ${exactTerm}`);
  }
  return { exact, lemma };
}

function extractChineseTerm(translation, definition) {
  const text = normalizeText(translation);
  const labeled = text.match(/\[(?:化|物|数|生|医|计)\]\s*([^,，;；\n]+)/);
  if (labeled) return labeled[1].trim();

  const candidates = text
    .replace(/(?:^|\s)[a-z]+\.\s*/gi, "")
    .split(/[,，;；\n]/)
    .map((value) => value.replace(/\[[^\]]+\]/g, "").trim())
    .filter(Boolean);
  const preferredScientific = candidates.find((candidate) =>
    /^(?:键|场|力|能|功|熵|值|矩阵|函数|方程|集合|概率|细胞|基因|蛋白质|酶|原子|分子|离子|化合物|有丝分裂|本征值|特征值|共价键)$/
      .test(candidate)
  );
  if (preferredScientific) return preferredScientific;
  const cues = normalizeText(definition).toLowerCase();
  const groups = [
    [/atom|molecul|electron|chemical|ionic|covalent|compound/, /[键化酸碱离分原]/],
    [/physics|force|energy|quantum|wave|magnetic|electric|thermal/, /[力能场波量光电热磁]/],
    [/mathemat|matrix|function|equation|number|probabil|geometry/, /[值数矩函方集概几]/],
    [/biolog|cell|gene|protein|enzyme|organism|chromosome/, /[细胞基因白酶生物核]/],
  ];
  for (const [englishCue, chineseCue] of groups) {
    if (englishCue.test(cues)) {
      const match = candidates.find((candidate) => chineseCue.test(candidate));
      if (match) return match;
    }
  }
  return candidates[0] || "";
}

function extractEnglishMeaning(definition) {
  const lines = String(definition || "")
    .split(/\n+/)
    .map((line) => line.replace(/^[a-z]+\.?\s+/i, "").trim())
    .filter(Boolean);
  const scientific =
    /atom|molecul|electron|chemical|physics|force|energy|quantum|wave|mathemat|matrix|function|equation|probabil|biolog|cell|gene|protein|enzyme|organism|chromosome/i;
  return shortenDefinition(lines.find((line) => scientific.test(line)) || lines[0] || "");
}

function extractSubject(translation, definition) {
  const markers = {
    "化": "Chemistry",
    "物": "Physics",
    "数": "Mathematics",
    "生": "Biology",
    "医": "Medicine",
    "计": "Computer Science",
  };
  const marker = String(translation || "").match(/\[([化物数生医计])\]/);
  if (marker) return markers[marker[1]];

  const text = normalizeText(definition).toLowerCase();
  const subjects = [
    ["Chemistry", /atom|molecul|electron|chemical|ionic|covalent|compound|reaction/],
    ["Physics", /physics|force|energy|quantum|wave|magnetic|electric|thermal/],
    ["Mathematics", /mathemat|matrix|function|equation|number|probabil|geometry/],
    ["Biology", /biolog|cell|gene|protein|enzyme|organism|chromosome/],
    ["Medicine", /medical|medicine|disease|clinical|patient|diagnos|therap/],
    ["Computer Science", /comput|software|algorithm|program|database|network/],
  ];
  const match = subjects.find(([, pattern]) => pattern.test(text));
  return match ? match[0] : "General";
}

async function getScientificMeaning(text) {
  const key = text.toLowerCase();
  if (definitionCache.has(key)) {
    return await definitionCache.get(key);
  }

  const lookup = (async () => {
    const entry = await lookupECDICT(text);
    return {
      title: "ECDICT",
      phonetic: entry.exact.phonetic || entry.lemma.phonetic,
      subject: extractSubject(
        entry.exact.translation || entry.lemma.translation,
        entry.exact.definition || entry.lemma.definition
      ),
      definition: extractEnglishMeaning(
        entry.exact.definition || entry.lemma.definition
      ),
    };
  })();
  definitionCache.set(key, lookup);
  if (definitionCache.size > 100) {
    definitionCache.delete(definitionCache.keys().next().value);
  }
  try {
    return await lookup;
  } catch (error) {
    definitionCache.delete(key);
    throw error;
  }
}

function makeElement(doc, name, styles) {
  const element = doc.createElement(name);
  Object.assign(element.style, styles || {});
  return element;
}

function widenSelectionPopup(panel) {
  // Zotero's popup wrapper can impose a fixed width on its children. Walk only
  // the small popup subtree (never body/html) and widen those wrappers too.
  let container = panel.parentElement;
  for (let level = 0; container && level < 3; level += 1) {
    if (container === panel.ownerDocument.body ||
        container === panel.ownerDocument.documentElement) break;
    container.style.setProperty("width", "480px", "important");
    container.style.setProperty("min-width", "480px", "important");
    container.style.setProperty("max-width", "calc(100vw - 24px)", "important");
    container = container.parentElement;
  }
}

function renderSelectionTranslation(event) {
  const { doc, params, append } = event;
  // A same-version reinstall can briefly leave Zotero's previous listener
  // registered. Never append a second copy to the same selection popup.
  if (doc.getElementById(PANEL_ID)) return;
  const text = getSelectedText(params);
  if (!text) return;

  const panel = makeElement(doc, "div", {
    boxSizing: "border-box",
    width: "460px",
    maxWidth: "calc(100vw - 32px)",
    minWidth: "320px",
    padding: "9px 10px",
    borderTop: "1px solid rgba(127, 127, 127, .28)",
    fontFamily: "system-ui, sans-serif",
    fontSize: "13px",
    lineHeight: "1.45",
    color: "inherit",
  });
  panel.id = PANEL_ID;

  const makeTitle = (label, extraStyles) => {
    const title = makeElement(doc, "div", Object.assign({
      marginBottom: "4px",
      fontSize: "11px",
      fontWeight: "600",
      opacity: ".65",
      textTransform: "uppercase",
      letterSpacing: ".04em",
    }, extraStyles || {}));
    title.textContent = label;
    return title;
  };

  const title = makeTitle("中文翻译");

  const output = makeElement(doc, "div", {
    overflowWrap: "anywhere",
    userSelect: "text",
  });
  output.textContent = text.length > MAX_TEXT_LENGTH
    ? `Please select no more than ${MAX_TEXT_LENGTH} characters.`
    : "Translating…";

  const definitionTitle = makeTitle("Scientific meaning", {
    marginTop: "10px",
    paddingTop: "8px",
    borderTop: "1px solid rgba(127, 127, 127, .22)",
  });

  const definitionOutput = makeElement(doc, "div", {
    overflowWrap: "anywhere",
    userSelect: "text",
  });
  definitionOutput.textContent = text.length > MAX_DEFINITION_LENGTH
    ? "Select a word or short technical phrase for an English definition."
    : "Looking up a technical definition…";

  const pronunciationOutput = makeElement(doc, "div", {
    display: "none",
    marginBottom: "4px",
    fontFamily: "system-ui, sans-serif",
    fontSize: "12px",
    opacity: ".75",
    userSelect: "text",
  });

  const sourceLink = makeElement(doc, "a", {
    display: "none",
    marginTop: "5px",
    fontSize: "11px",
    color: "inherit",
    opacity: ".72",
  });
  sourceLink.target = "_blank";
  sourceLink.rel = "noopener noreferrer";

  const copyButton = makeElement(doc, "button", {
    display: "none",
    marginTop: "7px",
    padding: "3px 8px",
    border: "1px solid rgba(127, 127, 127, .4)",
    borderRadius: "4px",
    background: "transparent",
    color: "inherit",
    cursor: "pointer",
    font: "inherit",
    fontSize: "11px",
  });
  copyButton.textContent = "Copy translation";

  panel.append(
    title,
    output,
    copyButton,
    definitionTitle,
    pronunciationOutput,
    definitionOutput,
    sourceLink
  );
  append(panel);
  widenSelectionPopup(panel);

  if (text.length <= MAX_TEXT_LENGTH) {
    translateToChinese(text).then((result) => {
      if (!output.isConnected) return;
      title.textContent = `中文翻译 · ${result.subject}`;
      output.textContent = result.translation;
      copyButton.style.display = "inline-block";
      copyButton.addEventListener("click", async () => {
        try {
          await doc.defaultView.navigator.clipboard.writeText(result.translation);
          copyButton.textContent = "Copied";
        } catch (error) {
          Zotero.debug(`${PLUGIN_ID}: clipboard error: ${error}`);
          copyButton.textContent = "Copy failed";
        }
      }, { once: true });
    }).catch((error) => {
      Zotero.debug(`${PLUGIN_ID}: translation error: ${error}`);
      if (output.isConnected) {
        output.textContent =
          "No local translation found. Select a single word or short term.";
      }
    });
  }

  if (text.length <= MAX_DEFINITION_LENGTH) {
    getScientificMeaning(text).then((meaning) => {
      if (!definitionOutput.isConnected) return;
      definitionTitle.textContent = `Scientific meaning · ${meaning.subject}`;
      definitionOutput.textContent = meaning.definition;
      if (meaning.phonetic) {
        pronunciationOutput.textContent = `/${meaning.phonetic}/`;
        pronunciationOutput.style.display = "block";
      }
      sourceLink.textContent = meaning.title;
      sourceLink.removeAttribute("href");
      sourceLink.style.display = "block";
    }).catch((error) => {
      Zotero.debug(`${PLUGIN_ID}: definition error: ${error}`);
      if (definitionOutput.isConnected) {
        definitionOutput.textContent =
          "No technical definition found. Try selecting a more specific term.";
      }
    });
  }
}

async function startup({ rootURI }) {
  const databasePath = await ensureECDICTDatabase(rootURI);
  ecdictDB = new Zotero.DBConnection(databasePath);
  await ecdictDB.test();
  Zotero.Reader.registerEventListener(EVENT_TYPE, renderSelectionTranslation, PLUGIN_ID);
  Zotero.debug(`${PLUGIN_ID}: started`);
}

async function shutdown() {
  Zotero.Reader.unregisterEventListener(EVENT_TYPE, renderSelectionTranslation);
  translationCache.clear();
  definitionCache.clear();
  if (ecdictDB) {
    await ecdictDB.closeDatabase(true);
    ecdictDB = null;
  }
}

function install() {}
function uninstall() {}
