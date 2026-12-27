import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import vm from "node:vm";
import { buildReleaseLocales } from "./build-release-locales.mjs";
import { lintStories } from "./lint-stories.mjs";

const require = createRequire(import.meta.url);
const schema = require("../src/shared/story-schema.js");

const root = new URL("../", import.meta.url);
const read = (name) => readFileSync(new URL(name, root), "utf8").replace(/^\uFEFF/u, "");
const parse = (name) => JSON.parse(read(name));

const idA = "05753d8ff1bc6fe27cffb7efc15a7157";
const idB = "281b47633728d11e930c1dc41936ddd6";
const idAlias = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const idEvent = "11111111111111111111111111111111";
const idPlain = "22222222222222222222222222222222";
const idLegacyOnly = "99999999999999999999999999999999";
const host = "https://dugrqaqinbtcq.cloudfront.net/product/ynnFQcGDLfaUcGhp/";

// 0. Pure-JS synchronous SHA-256 matches Node crypto across ASCII, empty, UTF-8 CJK, and multi-block payloads
for (const sample of [
  "",
  "abc",
  "荷車を借りていくか？\nそう店主から言われるほど、今日の買い物は大荷物だった。",
  "日本語と中文混在テキスト🌸".repeat(80),
]) {
  assert.equal(
    schema.sha256Hex(sample),
    createHash("sha256").update(sample, "utf8").digest("hex"),
    "sha256Hex mismatch"
  );
}

const storyAEntry = {
  meta: { dir: "dscene", type: "affection", sourceStatus: "verified" },
  paths: [`assets/event/dscene/${idA}.bin`],
  lines: [
    { speaker: "ヘリオトロープ", voice: "140901/v001", ja: "第一行\n换行", zh: "第一行译文\n换行" },
    { speaker: "店員", ja: "第二行", zh: "第二行译文" },
  ],
  choices: [],
  fullSkip: null,
};
const fpA = schema.computeMaintenanceFingerprint(storyAEntry);
storyAEntry.sourceFingerprint = { version: 1, textSha256: fpA.textSha256, structureSha256: fpA.structureSha256 };

const storyBEntry = {
  meta: { dir: "story", type: "character-quest", sourceStatus: "verified" },
  paths: [
    `assets/event/story/${idB}.bin`,
    `assets/event/story/${idAlias}.bin`,
  ],
  speakers: { "店員": "花店店员", "少女": "少女" },
  lines: [
    { speaker: "ヘリオトロープ", ja: "分支前", zh: "分支前译文" },
    { speaker: "店員", branch: "a_001", ja: "分支内", zh: "分支内译文" },
    { speaker: "少女", ja: "分支后", zh: "分支后译文" },
  ],
  choices: [
    [{ ja: "選択肢1", zh: "选项一" }, { ja: "選択肢2", zh: "选项二" }],
  ],
  fullSkip: { ja: "あらすじ", zh: "剧情梗概" },
};
const fpB = schema.computeMaintenanceFingerprint(storyBEntry);
storyBEntry.sourceFingerprint = { version: 1, textSha256: fpB.textSha256, structureSha256: fpB.structureSha256 };

const storyEventEntry = {
  meta: { dir: "event_2026", type: "event", sourceStatus: "verified" },
  paths: [`assets/event/event_2026/${idEvent}.bin`],
  lines: [{ speaker: "サンタ", ja: "メリークリスマス", zh: "圣诞快乐" }],
};
const fpEvent = schema.computeMaintenanceFingerprint(storyEventEntry);
storyEventEntry.sourceFingerprint = { version: 1, textSha256: fpEvent.textSha256, structureSha256: fpEvent.structureSha256 };

const maintChar = {
  schemaVersion: 1,
  category: "character",
  slug: "heliotrope",
  samePersonId: 286,
  speakers: {
    "ヘリオトロープ": "天芥菜",
    "店員": "店员",
  },
  stories: {
    [idA]: storyAEntry,
    [idB]: storyBEntry,
    [idPlain]: {
      paths: [`assets/event/new/${idPlain}.bin`],
      lines: ["仅中文兼容台词"],
    },
  },
};

const maintEvent = {
  schemaVersion: 1,
  category: "main-and-event",
  slug: "2026-santa",
  speakers: {
    "サンタ": "圣诞老人",
  },
  stories: {
    [idEvent]: storyEventEntry,
  },
};

// 1. Schema detection & validation
assert.equal(schema.detectStoryFileKind(maintChar), "maintenance");
assert.equal(schema.detectStoryFileKind(maintEvent), "maintenance");
assert.equal(schema.detectStoryFileKind({ schemaVersion: 2, category: "character", slug: "x", stories: {} }), "invalid");
assert.equal(schema.detectStoryFileKind({ ...maintChar, bundle: "stories" }), "invalid");
assert.equal(schema.validateStoryFile(maintChar, "character/heliotrope.json").valid, true);
assert.equal(schema.validateStoryFile(maintEvent, "main-and-event/2026-santa.json").valid, true);

// Reject invalid meta.type and invalid sourceFingerprint
assert.equal(schema.validateStoryFile({
  ...maintEvent,
  stories: { [idEvent]: { ...storyEventEntry, meta: { type: "unknown-type" } } },
}, "main-and-event/2026-santa.json").valid, false);
assert.equal(schema.validateStoryFile({
  ...maintEvent,
  stories: { [idEvent]: { ...storyEventEntry, sourceFingerprint: { version: 1, textSha256: "bad", structureSha256: "bad" } } },
}, "main-and-event/2026-santa.json").valid, false);

// Reject mismatched relPath / category / slug and invalid alias rules
assert.equal(schema.validateStoryFile(maintChar, "main-and-event/heliotrope.json").valid, false);
assert.equal(schema.validateStoryFile(maintChar, "character/other.json").valid, false);
assert.equal(schema.validateStoryPathsForEntry(idA, "character", [
  `assets/event/dscene/${idA}.bin`,
  `assets/event/dscene/${idAlias}.bin`,
]).length > 0, true);
assert.equal(schema.validateStoryPathsForEntry(idEvent, "main-and-event", [
  `assets/event/story/${idEvent}.bin`,
  `assets/event/story/${idAlias}.bin`,
]).length > 0, true);
assert.equal(schema.validateStoryPathsForEntry(idB, "character", [
  `assets/event/story/${idB}.bin`,
  `assets/event/new/${idAlias}.bin`,
]).length > 0, true);
assert.equal(schema.validateStoryPathsForEntry(idB, "character", [
  `assets/event/story/${idAlias}.bin`,
]).length > 0, true);
assert.equal(schema.validateStoryPathsForEntry(idA, "character", [
  `assets/event/dscene/${idA}.bin/extra`,
]).length > 0, true);

// 2. Compact numeric index building, strict exact path matching (no loose byFile fallback), and spoofing rejection
const maintFiles = {
  "character/heliotrope.json": maintChar,
  "main-and-event/2026-santa.json": maintEvent,
};
const devIndex = schema.buildStoryIndexFromFiles(maintFiles, { strict: true });
assert.equal(devIndex.mode, "maintenance");
assert.deepEqual(devIndex.counts, { stories: 4, paths: 5, packs: 2 });
assert.deepEqual(devIndex.packs, ["character/heliotrope.json", "main-and-event/2026-santa.json"]);
assert.equal(typeof devIndex.byPath[`assets/event/dscene/${idA}.bin`], "number");
assert.deepEqual(devIndex.byPath[`assets/event/story/${idAlias}.bin`], [0, idB]);
assert.equal(Object.hasOwn(devIndex, "byFile"), false);

assert.deepEqual(
  schema.lookupStoryIndex(devIndex, `${host}assets/event/dscene/${idA}.bin?v=999`),
  { pack: "character/heliotrope.json", storyId: idA, assetPath: `assets/event/dscene/${idA}.bin` }
);
assert.deepEqual(
  schema.lookupStoryIndex(devIndex, `${host}assets/event/story/${idAlias}.bin#frag`),
  { pack: "character/heliotrope.json", storyId: idB, assetPath: `assets/event/story/${idAlias}.bin` }
);
assert.deepEqual(
  schema.lookupStoryIndex(devIndex, `assets/event/event_2026/${idEvent}.bin?v=1`),
  { pack: "main-and-event/2026-santa.json", storyId: idEvent, assetPath: `assets/event/event_2026/${idEvent}.bin` }
);
// Strict path protections: cross-directory same filename, foreign host, query spoofing, trailing suffix must all return null
assert.equal(schema.lookupStoryIndex(devIndex, `${host}assets/event/new/${idA}.bin`), null);
assert.equal(schema.lookupStoryIndex(devIndex, `https://evil.example/product/ynnFQcGDLfaUcGhp/assets/event/dscene/${idA}.bin`), null);
assert.equal(schema.lookupStoryIndex(devIndex, `${host}assets/event/other/unregistered.bin?file=assets/event/dscene/${idA}.bin`), null);
assert.equal(schema.lookupStoryIndex(devIndex, `${host}assets/event/dscene/${idA}.bin/extra`), null);
assert.equal(schema.lookupStoryIndex(devIndex, `${host}assets/event/dscene/ffffffffffffffffffffffffffffffff.bin`), null);

// Duplicate path across two files must fail validation
const dupCollection = schema.validateStoryCollection({
  "character/heliotrope.json": maintChar,
  "character/other.json": {
    schemaVersion: 1,
    category: "character",
    slug: "other",
    stories: {
      "33333333333333333333333333333333": {
        paths: [`assets/event/story/${idAlias}.bin`, "assets/event/story/33333333333333333333333333333333.bin"],
        lines: ["冲突"],
      },
    },
  },
});
assert.equal(dupCollection.valid, false);
assert.match(dupCollection.errors.join("\n"), /重复剧情路径/);

// 3. Packing & dev vs packed runtime patch equivalence (including fp preservation & metadata stripping)
const { index: packedIndex, packs } = schema.packStories(maintFiles, { targetBytes: 260 });
assert.equal(schema.detectStoryFileKind(packedIndex), "index");
assert.equal(schema.validateStoryFile(packedIndex, "story-index.json").valid, true);
assert.ok(packedIndex.packs.length >= 2, "expected multiple packs with small targetBytes");
for (const [packName, packDoc] of Object.entries(packs)) {
  assert.equal(schema.detectStoryFileKind(packDoc), "pack");
  assert.equal(schema.validateStoryFile(packDoc, packName).valid, true);
  const raw = JSON.stringify(packDoc);
  // Compact runtime packs must strip ja, speaker/voice/branch metadata, and story meta
  assert.equal(raw.includes("第一行\\n换行"), false);
  assert.equal(raw.includes("メリークリスマス"), false);
  assert.equal(raw.includes("140901/v001"), false);
  assert.equal(raw.includes("sourceStatus"), false);
}
for (const assetPath of Object.keys(devIndex.byPath)) {
  const devHit = schema.lookupStoryIndex(devIndex, host + assetPath);
  const packedHit = schema.lookupStoryIndex(packedIndex, host + assetPath);
  assert.ok(devHit && packedHit, "missing hit for " + assetPath);
  const devPatch = schema.resolveStoryPatchFromDoc(maintFiles[devHit.pack], devHit.storyId);
  const packedPatch = schema.resolveStoryPatchFromDoc(packs[packedHit.pack], packedHit.storyId);
  assert.deepEqual(packedPatch, devPatch, "dev vs packed patch mismatch for " + devHit.storyId);
}
const patchB = schema.resolveStoryPatchFromDoc(maintChar, idB);
assert.equal(patchB.speakers["ヘリオトロープ"], "天芥菜");
assert.equal(patchB.speakers["店員"], "花店店员");
assert.equal(patchB.speakers["少女"], "少女");
assert.equal(patchB.fullSkip, "剧情梗概");
assert.deepEqual(patchB.fp, fpB.short);

// 4. catalog-reader.js: reads ONLY story-index.json in both packed and dev-index modes; collapses maintenance fallback
{
  const reader = vm.createContext({ window: {}, console });
  reader.window.parent = reader.window;
  vm.runInContext(read("src/shared/locale-schema.js"), reader, { filename: "src/shared/locale-schema.js" });
  vm.runInContext(read("src/shared/story-schema.js"), reader, { filename: "src/shared/story-schema.js" });
  vm.runInContext(read("catalog-reader.js"), reader, { filename: "catalog-reader.js" });

  const readLog = [];
  const makeDir = (name, children) => ({
    name,
    isDirectory: true,
    createReader() {
      let done = false;
      return {
        readEntries(resolve) {
          if (done) resolve([]);
          else { done = true; resolve(children); }
        },
      };
    },
  });
  const makeFile = (name, value) => ({
    name,
    isFile: true,
    file(resolve) {
      readLog.push(name);
      resolve({ text: async () => JSON.stringify(value) });
    },
  });

  // Dev-index mode: when story-index.json exists alongside character/*.json, ONLY story-index.json is read!
  const devWithIndexTree = makeDir("stories", [
    makeFile("story-index.json", devIndex),
    makeDir("character", [makeFile("heliotrope.json", maintChar)]),
    makeDir("main-and-event", [makeFile("2026-santa.json", maintEvent)]),
  ]);
  const devIdxRes = await reader.readFolder({ getDirectory(_p, _o, res) { res(devWithIndexTree); } }, "stories");
  assert.deepEqual(readLog, ["story-index.json"]);
  assert.deepEqual(Object.keys(devIdxRes.json), ["story-index.json"]);

  // Packed mode: stories-001.json must NOT be read at startup
  readLog.length = 0;
  const packedTree = makeDir("stories", [
    makeFile("story-index.json", packedIndex),
    ...Object.entries(packs).map(([k, v]) => makeFile(k, v)),
  ]);
  const packedRes = await reader.readFolder({ getDirectory(_p, _o, res) { res(packedTree); } }, "stories");
  assert.deepEqual(readLog, ["story-index.json"]);
  assert.deepEqual(Object.keys(packedRes.json), ["story-index.json"]);

  // Fallback without story-index.json: collapses to lightweight index without story bodies
  readLog.length = 0;
  const devFallbackTree = makeDir("stories", [
    makeDir("character", [makeFile("heliotrope.json", maintChar)]),
    makeDir("main-and-event", [makeFile("2026-santa.json", maintEvent)]),
  ]);
  const devFallbackRes = await reader.readFolder({ getDirectory(_p, _o, res) { res(devFallbackTree); } }, "stories");
  assert.deepEqual(Object.keys(devFallbackRes.json), ["story-index.json"]);
  assert.equal(JSON.stringify(devFallbackRes.json).includes("第一行译文"), false);
  assert.equal(devFallbackRes.json["story-index.json"].counts.stories, 4);
}

// 5. background.js: buildCatalog equivalence + DNR coexistence (JSON overrides legacy BIN)
{
  const bgCtx = vm.createContext({
    console,
    chrome: { runtime: { onMessage: { addListener() {} } }, declarativeNetRequest: {} },
    importScripts(file) { vm.runInContext(read(file), bgCtx, { filename: file }); },
  });
  vm.runInContext(read("background.js"), bgCtx, { filename: "background.js" });

  const baseFolders = {
    ui: { json: { "interface.json": { entries: {} } } },
    stages: { json: {} },
    items: { json: {} },
    equipment: { json: {} },
    garden: { json: {} },
    archive: { json: {} },
    "story-meta": {
      json: {
        "story-paths.json": {
          storyPaths: {
            [`${idA}.bin`]: [`assets/event/dscene/${idA}.bin`],
            "33333333333333333333333333333333.bin": ["assets/event/dscene/33333333333333333333333333333333.bin"],
          },
        },
      },
    },
    "flower-memory": { json: {} },
    skills: { json: {} },
    characters: { json: {} },
    "voice-subtitles": { json: {} },
    "character story": [`${idA}.bin`, "33333333333333333333333333333333.bin"],
    "main and event story": [],
  };

  const legacyRules = bgCtx.buildStoryRules(baseFolders).filter((r) => r.action.type === "redirect");
  assert.equal(legacyRules.length, 2);

  const mixedFolders = { ...baseFolders, stories: { json: maintFiles } };
  const mixedRules = bgCtx.buildStoryRules(mixedFolders).filter((r) => r.action.type === "redirect");
  assert.equal(mixedRules.length, 1);
  assert.match(mixedRules[0].condition.urlFilter, /33333333333333333333333333333333\.bin/);

  const catDev = bgCtx.buildCatalog(mixedFolders);
  const catPacked = bgCtx.buildCatalog({ ...baseFolders, stories: { json: { "story-index.json": packedIndex } } });
  assert.equal(catDev.storyIndex.counts.stories, 4);
  assert.equal(catPacked.storyIndex.counts.stories, 4);
}

// 6. load-catalog.js: story-pack-request handler + bytes reporting + path traversal guard
{
  const listeners = [];
  const posted = [];
  const fetched = [];
  const rawChar = "\uFEFF" + JSON.stringify(maintChar);
  const mockPacks = new Map([
    ["chrome-extension://ext/locales/zh-CN/stories/character/heliotrope.json", rawChar],
    ["chrome-extension://ext/locales/zh-CN/stories/stories-001.json", JSON.stringify(packs["stories-001.json"])],
  ]);

  const isoCtx = vm.createContext({
    console,
    TextEncoder,
    location: { origin: "https://dugrqaqinbtcq.cloudfront.net" },
    document: { fonts: { add() {} }, documentElement: { append() {} } },
    FontFace: class { async load() { return this; } },
    setTimeout,
    clearTimeout,
    chrome: { runtime: { getURL: (p) => "chrome-extension://ext/" + p } },
    fetch: async (url) => {
      fetched.push(url);
      if (!mockPacks.has(url)) return { ok: false, status: 404, text: async () => "" };
      return { ok: true, status: 200, text: async () => mockPacks.get(url) };
    },
    addEventListener(type, fn) { if (type === "message") listeners.push(fn); },
    removeEventListener() {},
    postMessage(msg) { posted.push(msg); },
  });
  vm.runInContext("window = globalThis;", isoCtx);
  vm.runInContext(read("load-catalog.js"), isoCtx, { filename: "load-catalog.js" });

  const dispatchMsg = (data) => {
    for (const fn of listeners) {
      fn({ source: isoCtx.window, origin: isoCtx.location.origin, data: { channel: "fkg-localization-v1", ...data } });
    }
  };

  dispatchMsg({ type: "story-pack-request", requestId: "r1", pack: "character/heliotrope.json" });
  dispatchMsg({ type: "story-pack-request", requestId: "r2", pack: "stories-001.json" });
  dispatchMsg({ type: "story-pack-request", requestId: "r3", pack: "../characters/anemone.json" });
  dispatchMsg({ type: "story-pack-request", requestId: "r4", pack: "stories-999.json" });
  await new Promise((r) => setTimeout(r, 20));

  const byId = new Map(posted.filter((m) => m.type === "story-pack-response").map((m) => [m.requestId, m]));
  assert.equal(byId.get("r1").data.slug, "heliotrope");
  assert.equal(byId.get("r1").bytes, Buffer.byteLength(rawChar, "utf8"));
  assert.equal(byId.get("r2").data.bundle, "stories");
  assert.match(byId.get("r3").error, /非法剧情分包路径/);
  assert.match(byId.get("r4").error, /HTTP 404/);
  assert.equal(fetched.some((u) => u.includes("..")), false, "traversal path must never reach fetch");
}

// 7. End-to-end src/hooks/story.js tests
{
  const handlers = new Map();
  let packResponder = null;
  let packRequestCount = 0;
  const warnings = [];

  const mainCtx = vm.createContext({
    console: { ...console, warn: (...args) => warnings.push(args), info() {} },
    TextEncoder,
    location: { origin: "https://dugrqaqinbtcq.cloudfront.net" },
    document: { readyState: "complete" },
    queueMicrotask,
    setTimeout,
    clearTimeout,
    setInterval() { return 1; },
    clearInterval() {},
    addEventListener(name, cb) {
      if (!handlers.has(name)) handlers.set(name, []);
      handlers.get(name).push(cb);
    },
    postMessage(data) {
      if (data?.channel === "fkg-localization-v1" && data.type === "story-pack-request") {
        packRequestCount++;
        packResponder?.(data);
      }
    },
  });
  vm.runInContext("window = globalThis;", mainCtx);
  const manifest = parse("manifest.json");
  for (const file of manifest.content_scripts.filter((s) => s.world === "MAIN").flatMap((s) => s.js)) {
    vm.runInContext(read(file), mainCtx, { filename: file });
  }
  const ns = mainCtx.__FKG_L10N__;
  const sendToMain = (payload) => {
    for (const fn of handlers.get("message") ?? []) {
      fn({
        source: mainCtx.window,
        origin: mainCtx.location.origin,
        data: { channel: "fkg-localization-v1", ...payload },
      });
    }
  };

  const extraIds = [
    "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1",
    "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa2",
    "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa3",
    "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa4",
    "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa5",
  ];
  const lruPacks = {};
  const allPacksList = [...devIndex.packs];
  const lruByPath = { ...devIndex.byPath };
  for (let i = 0; i < extraIds.length; i++) {
    const packName = `stories-01${i}.json`;
    const packIdx = allPacksList.length;
    allPacksList.push(packName);
    const sid = extraIds[i];
    const fp = schema.computeSourceFingerprint({
      lines: [`orig-${i}`],
      choices: [],
      fullSkips: [],
      mess: [["花騎士", "", ""]],
    }).short;
    lruPacks[packName] = {
      schemaVersion: 1,
      bundle: "stories",
      speakers: { g0: { "花騎士": `花骑士${i}` } },
      stories: { [sid]: { s: "g0", fp, lines: [`分包${i}译文`] } },
    };
    lruByPath[`assets/event/dscene/${sid}.bin`] = packIdx;
  }
  const testStoryIndex = {
    schemaVersion: 1,
    kind: "story-index",
    mode: "maintenance",
    counts: { stories: 9, paths: Object.keys(lruByPath).length, packs: allPacksList.length },
    packs: allPacksList,
    byPath: lruByPath,
  };
  sendToMain({
    type: "catalog",
    ui: { entries: {} },
    characters: [],
    storySpeakerGroups: [{ files: [`${idLegacyOnly}.bin`], names: { "旧キャラ": "旧角色" } }],
    storyIndex: testStoryIndex,
  });
  assert.equal(ns.state.storyIndex.counts.stories, 9);

  class MessageScriptData {
    constructor(name, message, voiceFile = "") {
      this._name = name;
      this._message = message;
      this._voiceFile = voiceFile;
    }
    get name() { return this._name; }
    get message() { return this._message; }
    get voiceFile() { return this._voiceFile; }
  }
  class MessageScript {
    constructor(scriptIndex, name, message, voiceFile = "", choiceElement = null) {
      this.scriptIndex = scriptIndex;
      this.choiceElement = choiceElement;
      this._data = new MessageScriptData(name, message, voiceFile);
    }
  }
  class WaitScript {
    constructor(scriptIndex) { this.scriptIndex = scriptIndex; }
  }
  class ChoiceScriptBase {
    constructor(scriptIndex, textList) {
      this.scriptIndex = scriptIndex;
      this._textList = [...textList];
      this._choiceButtonList = this._textList.map((t) => ({ _choiceText: { text: t, width: 40, x: 10 } }));
    }
    start() {
      this._choiceButtonList = this._textList.map((t) => ({ _choiceText: { text: t, width: 60, x: 10 } }));
    }
  }
  class FullSkipDialogScript {
    constructor(scriptIndex, synopsis) {
      this.scriptIndex = scriptIndex;
      this._data = { _synopsis: synopsis };
    }
  }
  class EventScriptLoader {
    constructor() {
      this._urlLoader = { resources: {} };
      this._csvString = null;
      this.completeCount = 0;
      this.onComplete = null;
    }
    load(url) { this._url = url; }
    get csvString() { return this._csvString; }
    complete(urlLoader) {
      this._csvString = urlLoader.resources[this._url].data;
      this.completeCount++;
      this.onComplete?.();
    }
    destroy() {
      this._urlLoader = null;
      this._csvString = null;
    }
  }
  class EventScriptManager {
    constructor() { this._scripts = []; this._answerScripts = []; }
    parse(csv, buildScripts) {
      const built = buildScripts(csv);
      this._scripts = built.scripts;
      this._answerScripts.push(...(built.answers ?? []));
      return csv;
    }
  }
  class EventSceneMessageWindow {
    constructor() { this._name = {}; this._message = {}; }
    startMessage(data) { this._name.text = data.name; this._message.text = data.message; }
  }
  class EventSceneLogMessage extends EventSceneMessageWindow {
    setMessage(data) { this._name.text = data.name; this._message.text = data.message; }
  }

  const storyNs = {
    EventScriptLoader,
    EventScriptManager,
    MessageScript,
    ChoiceScriptBase,
    FullSkipDialogScript,
    EventSceneMessageWindow,
    EventSceneLogMessage,
  };
  ns.api.installStoryScripts(storyNs);

  const packDataMap = {
    "character/heliotrope.json": maintChar,
    "main-and-event/2026-santa.json": maintEvent,
    ...lruPacks,
  };
  const replyAsync = (req, delay = 5, customBytes = undefined) => {
    setTimeout(() => {
      const data = packDataMap[req.pack];
      const bytes = customBytes ?? (data ? Buffer.byteLength(JSON.stringify(data), "utf8") : 0);
      sendToMain({
        type: "story-pack-response",
        requestId: req.requestId,
        pack: req.pack,
        ...(data ? { data, bytes } : { error: "not found" }),
      });
    }, delay);
  };

  // 7a. Parallel prefetch during load() + exact dual-fingerprint match + branch/choice/fullSkip + extra stage commands tolerated
  packResponder = (req) => replyAsync(req, 5);
  {
    const beforeReqs = packRequestCount;
    const loader = new EventScriptLoader();
    const url = `${host}assets/event/story/${idAlias}.bin?v=1`;
    loader._urlLoader.resources[url] = { data: "csv-branch", xhr: { responseURL: url } };
    loader.load(url);
    // Prefetch must already have started during load() before complete()!
    assert.equal(packRequestCount - beforeReqs, 1, "load() must start parallel pack prefetch immediately");
    const done = new Promise((resolve) => { loader.onComplete = resolve; });
    loader.complete(loader._urlLoader);
    await done;
    assert.equal(packRequestCount - beforeReqs, 1, "complete() must share the inflight prefetch without duplicating requests");
    assert.equal(loader.completeCount, 1);

    // Calling complete() a second time for same load token must be ignored by one-shot dispatch lock
    loader.complete(loader._urlLoader);
    assert.equal(loader.completeCount, 1, "one-shot dispatch lock must prevent duplicate complete");

    const mgr = new EventScriptManager();
    mgr._loader = loader;
    // Include an extra WaitScript stage command to verify visual commands do not break structureSha256!
    mgr.parse("csv-branch", () => ({
      scripts: [
        new MessageScript(0, "ヘリオトロープ", "分支前"),
        new WaitScript(1),
        new ChoiceScriptBase(2, ["選択肢1", "選択肢2"]),
        new MessageScript(4, "少女", "分支后"),
        new FullSkipDialogScript(5, "あらすじ"),
      ],
      answers: [
        new MessageScript(3, "店員", "分支内", "", "a_001"),
      ],
    }));

    assert.equal(mgr._scripts[0]._data.message, "分支前译文");
    assert.equal(mgr._answerScripts[0]._data.message, "分支内译文");
    assert.equal(mgr._scripts[3]._data.message, "分支后译文");
    assert.deepEqual(mgr._scripts[2]._textList, ["选项一", "选项二"]);
    assert.equal(mgr._scripts[4]._data._synopsis, "剧情梗概");

    const win = new EventSceneMessageWindow();
    const log = new EventSceneLogMessage();
    win.startMessage(mgr._scripts[0]._data);
    log.setMessage(mgr._answerScripts[0]._data);
    assert.equal(win._name.text, "天芥菜");
    assert.equal(log._name.text, "花店店员");
    assert.equal(ns.getMeta(win._message).story, true);
    assert.equal(ns.getMeta(log._message).story, true);
  }

  // 7b. Same-line-count drift ("insert one, delete one" or silent text edit) MUST be caught by sourceFingerprint!
  {
    const loader = new EventScriptLoader();
    const url = `${host}assets/event/dscene/${idA}.bin`;
    loader._urlLoader.resources[url] = { data: "csv-a-edited", xhr: { responseURL: url } };
    loader.load(url);
    loader.complete(loader._urlLoader);
    assert.equal(loader.completeCount, 1, "cached pack completes synchronously");

    // Case 1: Same line count (2) & same speakers/voices, but line 2 Japanese text silently changed by official update
    const mgrTextDrift = new EventScriptManager();
    mgrTextDrift._loader = loader;
    mgrTextDrift.parse("csv-a-edited", () => ({
      scripts: [
        new MessageScript(0, "ヘリオトロープ", "第一行\n换行", "140901/v001"),
        new MessageScript(1, "店員", "公式修正後の第二行"),
      ],
    }));
    assert.equal(mgrTextDrift._scripts[0]._data.message, "第一行\n换行", "text fingerprint mismatch must roll back whole story");
    assert.equal(mgrTextDrift._scripts[1]._data.message, "公式修正後の第二行");

    // Case 2: Same line count (2) & same text, but speaker/voice shifted (insert/delete structure shift)
    const mgrStructDrift = new EventScriptManager();
    mgrStructDrift._loader = loader;
    mgrStructDrift.parse("csv-a-edited", () => ({
      scripts: [
        new MessageScript(0, "店員", "第一行\n换行", "140901/v001"),
        new MessageScript(1, "ヘリオトロープ", "第二行"),
      ],
    }));
    assert.equal(mgrStructDrift._scripts[0]._data.message, "第一行\n换行", "structure fingerprint mismatch must roll back whole story");

    // Case 3: Exact match succeeds cleanly
    const mgrExact = new EventScriptManager();
    mgrExact._loader = loader;
    mgrExact.parse("csv-a-edited", () => ({
      scripts: [
        new MessageScript(0, "ヘリオトロープ", "第一行\n换行", "140901/v001"),
        new MessageScript(1, "店員", "第二行"),
      ],
    }));
    assert.equal(mgrExact._scripts[0]._data.message, "第一行译文\n换行");
    assert.equal(mgrExact._scripts[1]._data.message, "第二行译文");
  }

  // 7c. Atomic injection rollback: if line 2 _data is frozen/read-only, line 1 mutation & speaker map MUST be rolled back!
  {
    const loader = new EventScriptLoader();
    const url = `${host}assets/event/dscene/${idA}.bin`;
    loader._urlLoader.resources[url] = { data: "csv-atomic", xhr: { responseURL: url } };
    loader.load(url);
    loader.complete(loader._urlLoader);
    const mgr = new EventScriptManager();
    mgr._loader = loader;
    mgr.parse("csv-atomic", () => {
      const s0 = new MessageScript(0, "ヘリオトロープ", "第一行\n换行", "140901/v001");
      const s1 = new MessageScript(1, "店員", "第二行");
      Object.freeze(s1._data); // triggers TypeError in strict mode on second assignment
      return { scripts: [s0, s1] };
    });
    assert.equal(mgr._scripts[0]._data.message, "第一行\n换行", "atomic rollback must restore line 0");
    assert.equal(mgr._scripts[1]._data.message, "第二行");
    const win = new EventSceneMessageWindow();
    win.startMessage(mgr._scripts[0]._data);
    assert.equal(win._name.text, "ヘリオトロープ", "atomic rollback must clear speaker mapping");
    assert.equal(ns.getMeta(win._message).story, false);
  }

  // 7d. Pack whitelist enforcement: valid-regex pack NOT in storyIndex.packs must be rejected without IPC
  {
    const beforeReqs = packRequestCount;
    const denied = await ns.api.requestStoryPack("stories-999.json");
    assert.equal(denied, null);
    assert.equal(packRequestCount, beforeReqs, "unlisted pack must never trigger story-pack-request");
  }

  // 7e. Dual-limit LRU cache (count limit 4 + raw byte limit) & inflight dedup
  {
    ns.api.clearStoryPackCache();
    const beforeReqs = packRequestCount;
    const [d1, d2] = await Promise.all([
      ns.api.requestStoryPack("stories-010.json"),
      ns.api.requestStoryPack("stories-010.json"),
    ]);
    assert.ok(d1 && d1 === d2);
    assert.equal(packRequestCount - beforeReqs, 1, "concurrent requests must deduplicate");

    await ns.api.requestStoryPack("stories-011.json");
    await ns.api.requestStoryPack("stories-012.json");
    await ns.api.requestStoryPack("stories-013.json");
    assert.deepEqual([...ns.api.getStoryPackCacheKeys()], [
      "stories-010.json", "stories-011.json", "stories-012.json", "stories-013.json",
    ]);
    await ns.api.requestStoryPack("stories-010.json");
    await ns.api.requestStoryPack("stories-014.json");
    assert.deepEqual([...ns.api.getStoryPackCacheKeys()], [
      "stories-012.json", "stories-013.json", "stories-010.json", "stories-014.json",
    ]);

    // Test byte-limit eviction (set maxBytes = 1200, feed 800-byte packs -> only 1 fits!)
    ns.api.clearStoryPackCache();
    ns.api.storyPackCacheMaxBytes = 1200;
    packResponder = (req) => replyAsync(req, 2, 800);
    await ns.api.requestStoryPack("stories-010.json");
    assert.deepEqual([...ns.api.getStoryPackCacheKeys()], ["stories-010.json"]);
    assert.equal(ns.api.getStoryPackCacheBytes(), 800);
    await ns.api.requestStoryPack("stories-011.json");
    assert.deepEqual([...ns.api.getStoryPackCacheKeys()], ["stories-011.json"]);
    assert.equal(ns.api.getStoryPackCacheBytes(), 800);
    // Ultra-long single pack (> maxBytes) is still allowed to stay cached alone
    packResponder = (req) => replyAsync(req, 2, 1600);
    await ns.api.requestStoryPack("stories-012.json");
    assert.deepEqual([...ns.api.getStoryPackCacheKeys()], ["stories-012.json"]);
    assert.equal(ns.api.getStoryPackCacheBytes(), 1600);
    ns.api.storyPackCacheMaxBytes = undefined;
  }

  // 7f. destroy() during inflight pack fetch must NOT dispatch complete
  {
    ns.api.clearStoryPackCache();
    let release;
    packResponder = (req) => {
      release = () => sendToMain({
        type: "story-pack-response",
        requestId: req.requestId,
        pack: req.pack,
        data: maintEvent,
        bytes: 500,
      });
    };
    const loader = new EventScriptLoader();
    const url = `${host}assets/event/event_2026/${idEvent}.bin`;
    loader._urlLoader.resources[url] = { data: "csv-ev", xhr: { responseURL: url } };
    loader.load(url);
    loader.complete(loader._urlLoader);
    assert.equal(loader.completeCount, 0);
    loader.destroy();
    release();
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(loader.completeCount, 0, "destroyed loader must never dispatch eventComplete");
  }

  // 7g. Reload race: loading url2 while url1 is inflight drops url1 response
  {
    ns.api.clearStoryPackCache();
    const pendingByPack = new Map();
    packResponder = (req) => { pendingByPack.set(req.pack, req); };
    const loader = new EventScriptLoader();
    const url1 = `${host}assets/event/dscene/${extraIds[0]}.bin`;
    const url2 = `${host}assets/event/dscene/${extraIds[1]}.bin`;
    loader._urlLoader.resources[url1] = { data: "csv-1", xhr: { responseURL: url1 } };
    loader._urlLoader.resources[url2] = { data: "csv-2", xhr: { responseURL: url2 } };

    loader.load(url1);
    loader.complete(loader._urlLoader);
    loader.load(url2);
    loader.complete(loader._urlLoader);

    const req1 = pendingByPack.get("stories-010.json");
    const req2 = pendingByPack.get("stories-011.json");
    sendToMain({ type: "story-pack-response", requestId: req1.requestId, pack: req1.pack, data: lruPacks[req1.pack], bytes: 300 });
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(loader.completeCount, 0, "stale url1 response must be ignored");

    const done2 = new Promise((resolve) => { loader.onComplete = resolve; });
    sendToMain({ type: "story-pack-response", requestId: req2.requestId, pack: req2.pack, data: lruPacks[req2.pack], bytes: 300 });
    await done2;
    assert.equal(loader.completeCount, 1);
    const mgr = new EventScriptManager();
    mgr._loader = loader;
    mgr.parse("csv-2", () => ({ scripts: [new MessageScript(0, "花騎士", "orig-1")] }));
    assert.equal(mgr._scripts[0]._data.message, "分包1译文");
  }

  // 7h. Timeout fallback: never hangs, cleanly falls back to original Japanese
  {
    ns.api.clearStoryPackCache();
    ns.api.storyPackRequestTimeoutMs = 30;
    packResponder = () => { /* timeout */ };
    const loader = new EventScriptLoader();
    const url = `${host}assets/event/dscene/${extraIds[2]}.bin`;
    loader._urlLoader.resources[url] = { data: "csv-timeout", xhr: { responseURL: url } };
    const done = new Promise((resolve) => { loader.onComplete = resolve; });
    loader.load(url);
    loader.complete(loader._urlLoader);
    await done;
    assert.equal(loader.completeCount, 1, "timeout must still dispatch eventComplete");
    const mgr = new EventScriptManager();
    mgr._loader = loader;
    mgr.parse("csv-timeout", () => ({ scripts: [new MessageScript(0, "花騎士", "日文原文")] }));
    assert.equal(mgr._scripts[0]._data.message, "日文原文");
    ns.api.storyPackRequestTimeoutMs = undefined;
  }

  // 7i. Legacy extension BIN redirect still works without JSON double-patching
  {
    const beforeReqs = packRequestCount;
    const loader = new EventScriptLoader();
    const url = `${host}assets/event/dscene/${idLegacyOnly}.bin`;
    loader._urlLoader.resources[url] = {
      data: "csv-legacy-bin",
      xhr: { responseURL: `chrome-extension://ext/locales/zh-CN/character%20story/${idLegacyOnly}.bin` },
    };
    loader.load(url);
    loader.complete(loader._urlLoader);
    assert.equal(loader.completeCount, 1);
    assert.equal(packRequestCount, beforeReqs);
    const mgr = new EventScriptManager();
    mgr._loader = loader;
    mgr.parse("csv-legacy-bin", () => ({ scripts: [new MessageScript(0, "旧キャラ", "已汉化BIN正文")] }));
    const win = new EventSceneMessageWindow();
    win.startMessage(mgr._scripts[0]._data);
    assert.equal(win._name.text, "旧角色");
    assert.equal(win._message.text, "已汉化BIN正文");
    assert.equal(ns.getMeta(win._message).story, true);
  }
}

// 8. S3 regression tests: lintStories() & buildReleaseLocales({ includeStories: true }) on isolated fixture repo
{
  const tmpRepo = mkdtempSync(join(tmpdir(), "fkg-story-s3-test-"));
  try {
    const locRoot = join(tmpRepo, "locales/zh-CN");
    for (const dir of [
      "ui and others", "stages", "items", "equipment", "garden", "archive",
      "story-meta", "flower-memory", "skills", "characters", "voice-subtitles",
      "stories/character", "stories/main-and-event",
    ]) {
      mkdirSync(join(locRoot, dir), { recursive: true });
    }
    writeFileSync(join(tmpRepo, "manifest.json"), JSON.stringify({ version: "0.7.0-test" }), "utf8");
    writeFileSync(join(locRoot, "ui and others/interface.json"), JSON.stringify({ entries: { "テスト": "测试" } }), "utf8");
    writeFileSync(join(locRoot, "characters/heliotrope.json"), JSON.stringify({
      schemaVersion: 2,
      samePersonId: 286,
      baseName: "ヘリオトロープ",
      variants: [{ variant: "", displayName: "天芥菜", masterCharacterIds: [140901], entries: {} }],
    }), "utf8");

    const cleanChar = {
      schemaVersion: 1,
      category: "character",
      slug: "heliotrope",
      samePersonId: 286,
      speakers: { "ヘリオトロープ": "天芥菜", "店員": "店员" },
      stories: { [idA]: storyAEntry, [idB]: storyBEntry },
    };
    const cleanEvent = {
      schemaVersion: 1,
      category: "main-and-event",
      slug: "2026-santa",
      speakers: { "サンタ": "圣诞老人" },
      stories: { [idEvent]: storyEventEntry },
    };
    writeFileSync(join(locRoot, "stories/character/heliotrope.json"), JSON.stringify(cleanChar, null, 2), "utf8");
    writeFileSync(join(locRoot, "stories/main-and-event/2026-santa.json"), JSON.stringify(cleanEvent, null, 2), "utf8");

    // 8a. Missing story-index.json must fail until --sync-index creates it
    const missingIdx = lintStories({ repoRoot: tmpRepo });
    assert.equal(missingIdx.ok, false);
    assert.match(missingIdx.errors.join("\n"), /缺少开发态索引/);

    const synced = lintStories({ repoRoot: tmpRepo, syncIndex: true });
    assert.equal(synced.ok, true, "syncIndex should succeed: " + synced.errors.join("; "));
    assert.equal(synced.indexSynced, true);
    assert.equal(synced.warnings.length, 0);
    assert.equal(synced.summary.stories, 3);
    assert.equal(synced.summary.paths, 4);

    // 8b. Reject stray .bin inside stories/
    const strayBin = join(locRoot, "stories/character/deadbeefdeadbeefdeadbeefdeadbeef.bin");
    writeFileSync(strayBin, "fake", "utf8");
    const withBin = lintStories({ repoRoot: tmpRepo });
    assert.equal(withBin.ok, false);
    assert.match(withBin.errors.join("\n"), /禁止混入旧 \.bin/);
    rmSync(strayBin);

    // 8c. Reject tampered Japanese source (sourceFingerprint drift) & missing speaker
    const tamperedEvent = JSON.parse(JSON.stringify(cleanEvent));
    tamperedEvent.stories[idEvent].lines[0].ja = "改ざんされた原文";
    tamperedEvent.stories[idEvent].lines[0].speaker = "未登録キャラ";
    writeFileSync(join(locRoot, "stories/main-and-event/2026-santa.json"), JSON.stringify(tamperedEvent, null, 2), "utf8");
    const withTamper = lintStories({ repoRoot: tmpRepo });
    assert.equal(withTamper.ok, false);
    assert.match(withTamper.errors.join("\n"), /sourceFingerprint\.textSha256/);
    assert.match(withTamper.errors.join("\n"), /缺少说话人译名/);
    writeFileSync(join(locRoot, "stories/main-and-event/2026-santa.json"), JSON.stringify(cleanEvent, null, 2), "utf8");

    // 8d. Out-of-sync story-index.json must fail cleanly
    writeFileSync(join(locRoot, "stories/story-index.json"), JSON.stringify({
      schemaVersion: 1, kind: "story-index", counts: { stories: 0, paths: 0, packs: 0 }, packs: [], byPath: {},
    }), "utf8");
    const staleIdx = lintStories({ repoRoot: tmpRepo });
    assert.equal(staleIdx.ok, false);
    assert.match(staleIdx.errors.join("\n"), /不同步/);
    assert.equal(lintStories({ repoRoot: tmpRepo, syncIndex: true }).ok, true);

    // 8e. buildReleaseLocales({ includeStories: true }) packs compact story bundles & records hashes with 0 .bin files
    const outDir = join(tmpRepo, "out-release");
    const built = buildReleaseLocales({ repoRoot: tmpRepo, outDir, includeStories: true, targetBytes: 300 });
    assert.equal(built.counts.storyBins, 0);
    assert.equal(built.counts.stories, 3);
    assert.equal(built.counts.storyPaths, 4);
    assert.ok(built.counts.storyBundles >= 2);
    assert.ok(existsSync(join(outDir, "zh-CN/stories/story-index.json")));
    for (const item of built.files) {
      const buf = readFileSync(join(outDir, item.path));
      assert.equal(buf.length, item.bytes);
      assert.equal(createHash("sha256").update(buf).digest("hex"), item.sha256);
    }
    const builtIdx = JSON.parse(readFileSync(join(outDir, "zh-CN/stories/story-index.json"), "utf8"));
    const hitA = schema.lookupStoryIndex(builtIdx, `${host}assets/event/dscene/${idA}.bin`);
    assert.ok(hitA);
    const packDocA = JSON.parse(readFileSync(join(outDir, "zh-CN/stories", hitA.pack), "utf8"));
    assert.deepEqual(
      schema.resolveStoryPatchFromDoc(packDocA, idA),
      schema.resolveStoryPatchFromDoc(cleanChar, idA)
    );
  } finally {
    rmSync(tmpRepo, { recursive: true, force: true });
  }
}

console.log("OK: S1.5/S3 同步 SHA-256、双指纹漂移拦截、紧凑数字索引、严格路径保护、load() 并行预取、原子回滚、双限 LRU、分包白名单、lintStories 与 buildReleaseLocales 剧情分包全套测试通过");
