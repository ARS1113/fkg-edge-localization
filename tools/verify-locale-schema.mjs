import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import vm from "node:vm";
import { buildReleaseLocales } from "./build-release-locales.mjs";

const require = createRequire(import.meta.url);
const schema = require("../src/shared/locale-schema.js");
const root = new URL("../", import.meta.url);
const read = (name) => readFileSync(new URL(name, root), "utf8").replace(/^\uFEFF/u, "");

// 1. Character schema detection and flattening across v1, v2 (with duplicate variant names), and bundle
const v1CharA = {
  baseName: "スイレン",
  variant: "",
  displayName: "睡莲",
  rarity: 6,
  masterCharacterIds: [121301, 121302],
  entries: { "スイレン": "睡莲", "独自台詞": "专属台词" },
};
const v1CharB1 = {
  baseName: "スイレン",
  variant: "別バージョン",
  displayName: "睡莲(其他版本)",
  masterCharacterIds: [121310000],
  skinNames: { "別バージョン": "其他版本" },
};
const v1CharB2 = {
  baseName: "スイレン",
  variant: "別バージョン",
  displayName: "睡莲(其他版本)",
  masterCharacterIds: [121314000],
  skinNames: { "別バージョン": "其他版本" },
};

const v2Char = {
  schemaVersion: 2,
  samePersonId: 123,
  baseName: "スイレン",
  variants: [
    {
      variant: "",
      displayName: "睡莲",
      rarity: 6,
      masterCharacterIds: [121301, 121302],
      entries: { "スイレン": "睡莲", "独自台詞": "专属台词" },
    },
    {
      variant: "別バージョン",
      displayName: "睡莲(其他版本)",
      masterCharacterIds: [121310000],
      skinNames: { "別バージョン": "其他版本" },
    },
    {
      variant: "別バージョン",
      displayName: "睡莲(其他版本)",
      masterCharacterIds: [121314000],
      skinNames: { "別バージョン": "其他版本" },
    },
  ],
};

const bundleChar = {
  schemaVersion: 2,
  bundle: "characters",
  characters: [v1CharA, v1CharB1, v1CharB2],
};

assert.equal(schema.detectCharacterFileKind(v1CharA), "v1");
assert.equal(schema.detectCharacterFileKind(v2Char), "v2");
assert.equal(schema.detectCharacterFileKind(bundleChar), "bundle");

// Invalid / mixed character schemas must be rejected
assert.equal(schema.detectCharacterFileKind({ ...v2Char, bundle: "characters" }), "invalid");
assert.equal(schema.detectCharacterFileKind({ ...bundleChar, variants: [] }), "invalid");
assert.equal(schema.detectCharacterFileKind({ schemaVersion: 99, baseName: "スイレン", variants: [] }), "invalid");
assert.equal(schema.detectCharacterFileKind({ schemaVersion: 2, samePersonId: -1, baseName: "スイレン", variants: [] }), "invalid");
assert.equal(schema.extractCharacterEntriesFromFile({ schemaVersion: 2, baseName: "スイレン", variants: [] }).valid, false);
assert.equal(schema.extractCharacterEntriesFromFile({
  schemaVersion: 2,
  baseName: "スイレン",
  variants: [{ baseName: "別キャラ", variant: "", displayName: "冲突" }],
}).valid, false);

// v2 optional samePersonId = null / omitted allowed (e.g. Nazuna / Nae / collab)
const v2NoSamePerson = {
  schemaVersion: 2,
  samePersonId: null,
  baseName: "団長補佐ナズナ",
  variants: [{ variant: "", displayName: "团长辅佐荠菜", masterCharacterIds: [107277271] }],
};
assert.equal(schema.detectCharacterFileKind(v2NoSamePerson), "v2");
assert.equal(schema.extractCharactersFromFile(v2NoSamePerson).length, 1);

const fromV1Chars = schema.extractCharactersFromFiles({
  "suiren-1.json": v1CharA,
  "suiren-2.json": v1CharB1,
  "suiren-3.json": v1CharB2,
});
const fromV2Chars = schema.extractCharactersFromFiles({ "suiren.json": v2Char });
const fromBundleChars = schema.extractCharactersFromFiles({ "characters-001.json": bundleChar });

assert.deepEqual(fromV2Chars, fromV1Chars);
assert.deepEqual(fromBundleChars, fromV1Chars);
assert.equal(fromV2Chars.length, 3);
assert.deepEqual(fromV2Chars.map((x) => x.masterCharacterIds[0]), [121301, 121310000, 121314000]);
assert.equal(Object.hasOwn(fromV2Chars[0], "schemaVersion"), false);
assert.equal(Object.hasOwn(fromV2Chars[0], "samePersonId"), false);

// Runtime character stripping drops loginBonusEntries/loginBonusReview while preserving runtime voice fields
const v2WithReview = {
  schemaVersion: 2,
  samePersonId: 123,
  baseName: "スイレン",
  variants: [
    {
      variant: "",
      displayName: "睡莲",
      rarity: 6,
      masterCharacterIds: [121301],
      entries: { "スイレン": "睡莲" },
      loginBonusVoiceEntries: { "c/121301/fkg_loginbonus": "欢迎回来" },
      loginBonusEntries: { "おかえりなさい": "欢迎回来" },
      loginBonusReview: [{ audioResource: "c/121301/fkg_loginbonus", association: "direct-audio" }],
    },
  ],
};
const strippedChars = schema.extractCharactersFromFiles({ "suiren.json": v2WithReview }, { stripReview: true });
assert.equal(strippedChars.length, 1);
assert.equal(Object.hasOwn(strippedChars[0], "loginBonusEntries"), false);
assert.equal(Object.hasOwn(strippedChars[0], "loginBonusReview"), false);
assert.deepEqual(strippedChars[0].loginBonusVoiceEntries, { "c/121301/fkg_loginbonus": "欢迎回来" });
const strippedCharFile = schema.stripCharacterFileForRuntime(v2WithReview);
assert.equal(strippedCharFile.bundle, "characters");
assert.equal(JSON.stringify(strippedCharFile).includes("loginBonusEntries"), false);
assert.equal(JSON.stringify(strippedCharFile).includes("loginBonusReview"), false);
assert.deepEqual(schema.extractCharactersFromFile(strippedCharFile), strippedChars);

// Duplicate masterCharacterIds detection
const dupAudit = schema.auditCharacterMasterIds([
  { label: "a.json", record: v1CharA },
  { label: "b.json", record: { ...v1CharB1, masterCharacterIds: [121302] } },
]);
assert.equal(dupAudit.duplicates.length, 1);
assert.equal(dupAudit.duplicates[0].id, 121302);

// 2. Voice subtitle schema detection, flattening, conflict handling, and stripping
const v1VoiceA = {
  characterVersion: "花桃",
  voices: {
    "c/131913/fkg_generalvoice001": { ja: "こんにちは", zhCN: "你好", source: "test-a" },
  },
};
const v1VoiceB = {
  characterVersion: "花桃［永远的誓（祝福）］",
  voices: {
    "f/131913/fkg_forever001": { ja: "ありがとう", zhCN: "谢谢", source: "test-b" },
  },
};
const v2Voice = {
  schemaVersion: 2,
  samePersonId: 77,
  baseName: "ハナモモ",
  variants: [v1VoiceA, v1VoiceB],
};
const bundleVoiceCompact = {
  schemaVersion: 2,
  bundle: "voice-subtitles",
  voices: {
    "c/131913/fkg_generalvoice001": "你好",
    "f/131913/fkg_forever001": "谢谢",
  },
};
const bundleVoiceObj = {
  schemaVersion: 2,
  bundle: "voice-subtitles",
  voices: {
    "c/131913/fkg_generalvoice001": { zhCN: "你好" },
    "f/131913/fkg_forever001": { zhCN: "谢谢" },
  },
};

assert.equal(schema.detectVoiceFileKind(v1VoiceA), "v1");
assert.equal(schema.detectVoiceFileKind(v2Voice), "v2");
assert.equal(schema.detectVoiceFileKind(bundleVoiceCompact), "bundle");
assert.equal(schema.detectVoiceFileKind({ ...v2Voice, voices: {} }), "invalid");
assert.equal(schema.detectVoiceFileKind({ ...bundleVoiceCompact, variants: [] }), "invalid");
assert.equal(schema.extractVoiceEntriesFromFile({ schemaVersion: 2, baseName: "ハナモモ", variants: [] }).valid, false);

const mapV1 = schema.extractVoiceMapFromFiles({ "hanamomo.json": v1VoiceA, "hanamomo-forever.json": v1VoiceB });
const mapV2 = schema.extractVoiceMapFromFiles({ "hanamomo.json": v2Voice });
const mapBundleCompact = schema.extractVoiceMapFromFiles({ "voices-001.json": bundleVoiceCompact });
const mapBundleObj = schema.extractVoiceMapFromFiles({ "voices-001.json": bundleVoiceObj });

assert.deepEqual({ ...mapV2 }, { ...mapV1 });
assert.deepEqual({ ...mapBundleCompact }, { ...mapV1 });
assert.deepEqual({ ...mapBundleObj }, { ...mapV1 });

// Voice conflict becomes undefined both directly and after stripVoiceSubtitlesFile + JSON roundtrip
const conflictV2 = {
  schemaVersion: 2,
  baseName: "ハナモモ",
  variants: [
    { characterVersion: "花桃A", voices: { "c/131913/fkg_generalvoice001": { ja: "a", zhCN: "译文A", source: "s" } } },
    { characterVersion: "花桃B", voices: { "c/131913/fkg_generalvoice001": { ja: "b", zhCN: "译文B", source: "s" } } },
  ],
};
assert.equal(schema.extractVoiceMapFromFiles({ "a.json": conflictV2 })["c/131913/fkg_generalvoice001"], undefined);
const strippedConflict = JSON.parse(JSON.stringify(schema.stripVoiceSubtitlesFile(conflictV2)));
assert.equal(strippedConflict.voices["c/131913/fkg_generalvoice001"], null);
assert.equal(
  schema.extractVoiceMapFromFiles({ "a.json": strippedConflict, "b.json": v1VoiceA })["c/131913/fkg_generalvoice001"],
  undefined
);

// stripVoiceSubtitlesFile drops ja/source/characterVersion while keeping zhCN
const stripped = schema.stripVoiceSubtitlesFile(v2Voice);
assert.equal(stripped.bundle, "voice-subtitles");
assert.equal(JSON.stringify(stripped).includes("test-a"), false);
assert.equal(JSON.stringify(stripped).includes("こんにちは"), false);
assert.deepEqual({ ...schema.extractVoiceMapFromFiles({ "h.json": stripped }) }, { ...mapV1 });

// 3. End-to-end background.js buildCatalog equivalence across v1, v2, and bundle
const bgCtx = vm.createContext({
  console,
  chrome: { runtime: { onMessage: { addListener() {} }, onInstalled: { addListener() {} }, onStartup: { addListener() {} } } },
  importScripts(file) { vm.runInContext(read(file), bgCtx, { filename: file }); },
});
vm.runInContext(read("background.js"), bgCtx, { filename: "background.js" });

const emptyFolders = {
  ui: { json: { "interface.json": { entries: {} } } },
  stages: { json: {} },
  items: { json: {} },
  equipment: { json: {} },
  garden: { json: {} },
  archive: { json: {} },
  "story-meta": { json: {} },
  "flower-memory": { json: {} },
  skills: { json: {} },
};

const catV1 = bgCtx.buildCatalog({
  ...emptyFolders,
  characters: { json: { "suiren-1.json": v1CharA, "suiren-2.json": v1CharB1, "suiren-3.json": v1CharB2 } },
  "voice-subtitles": { json: { "hanamomo.json": v1VoiceA, "hanamomo-forever.json": v1VoiceB } },
});
const catV2 = bgCtx.buildCatalog({
  ...emptyFolders,
  characters: { json: { "suiren.json": v2Char } },
  "voice-subtitles": { json: { "hanamomo.json": v2Voice } },
});
const catBundle = bgCtx.buildCatalog({
  ...emptyFolders,
  characters: { json: { "characters-001.json": bundleChar } },
  "voice-subtitles": { json: { "voices-001.json": bundleVoiceCompact } },
});

const clone = (v) => JSON.parse(JSON.stringify(v));
assert.deepEqual(clone(catV2.characters), clone(catV1.characters));
assert.deepEqual(clone(catBundle.characters), clone(catV1.characters));
assert.deepEqual(clone(catV2.voiceSubtitles), clone(catV1.voiceSubtitles));
assert.deepEqual(clone(catBundle.voiceSubtitles), clone(catV1.voiceSubtitles));

// 4. Release bundler strictly rejects unmigrated v1 files when allowV1 is false (default)
const tmpRepo = mkdtempSync(join(tmpdir(), "fkg-v1-reject-"));
try {
  mkdirSync(join(tmpRepo, "locales/zh-CN/characters"), { recursive: true });
  mkdirSync(join(tmpRepo, "locales/zh-CN/voice-subtitles"), { recursive: true });
  writeFileSync(join(tmpRepo, "manifest.json"), JSON.stringify({ version: "0.6.3" }));
  writeFileSync(join(tmpRepo, "locales/zh-CN/characters/legacy.json"), JSON.stringify(v1CharA));
  assert.throws(
    () => buildReleaseLocales({ repoRoot: tmpRepo, outDir: join(tmpRepo, "out"), includeStories: false }),
    /禁止混入非 v2 角色文件/
  );
  rmSync(join(tmpRepo, "locales/zh-CN/characters/legacy.json"));
  writeFileSync(join(tmpRepo, "locales/zh-CN/characters/suiren.json"), JSON.stringify(v2Char));
  writeFileSync(join(tmpRepo, "locales/zh-CN/voice-subtitles/legacy-voice.json"), JSON.stringify(v1VoiceA));
  assert.throws(
    () => buildReleaseLocales({ repoRoot: tmpRepo, outDir: join(tmpRepo, "out2"), includeStories: false }),
    /禁止混入非 v2 字幕文件/
  );
} finally {
  rmSync(tmpRepo, { recursive: true, force: true });
}

console.log("OK: locale-schema v1/v2/bundle 角色与语音字幕解析、冲突保护、v1 拦截及 buildCatalog 等价性测试通过");
