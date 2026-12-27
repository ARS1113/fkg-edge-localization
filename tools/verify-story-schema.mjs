import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";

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
const host = "https://dugrqaqinbtcq.cloudfront.net/product/ynnFQcGDLfaUcGhp/";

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
    [idA]: {
      paths: [`assets/event/dscene/${idA}.bin`],
      lines: [
        { ja: "第一行\n换行", zh: "第一行译文\n换行" },
        { ja: "第二行", zh: "第二行译文" },
      ],
      choices: [],
      fullSkip: null,
    },
    [idB]: {
      paths: [
        `assets/event/story/${idB}.bin`,
        `assets/event/story/${idAlias}.bin`,
      ],
      speakers: { "店員": "花店店员", "少女": "少女" },
      lines: [
        { ja: "分支前", zh: "分支前译文" },
        { ja: "分支内", zh: "分支内译文" },
        { ja: "分支后", zh: "分支后译文" },
      ],
      choices: [
        [{ ja: "選択肢1", zh: "选项一" }, { ja: "選択肢2", zh: "选项二" }],
      ],
      fullSkip: { ja: "あらすじ", zh: "剧情梗概" },
    },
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
    [idEvent]: {
      paths: [`assets/event/event_2026/${idEvent}.bin`],
      lines: [{ ja: "メリークリスマス", zh: "圣诞快乐" }],
    },
  },
};

// 1. Schema detection & validation
assert.equal(schema.detectStoryFileKind(maintChar), "maintenance");
assert.equal(schema.detectStoryFileKind(maintEvent), "maintenance");
assert.equal(schema.detectStoryFileKind({ schemaVersion: 2, category: "character", slug: "x", stories: {} }), "invalid");
assert.equal(schema.detectStoryFileKind({ ...maintChar, bundle: "stories" }), "invalid");
assert.equal(schema.validateStoryFile(maintChar, "character/heliotrope.json").valid, true);
assert.equal(schema.validateStoryFile(maintEvent, "main-and-event/2026-santa.json").valid, true);

// Reject mismatched relPath / category / slug
assert.equal(schema.validateStoryFile(maintChar, "main-and-event/heliotrope.json").valid, false);
assert.equal(schema.validateStoryFile(maintChar, "character/other.json").valid, false);

// Reject invalid alias rules (dscene alias, event alias, mixed roots, missing self)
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

// 2. Maintenance index building, duplicate detection, and lookup
const maintFiles = {
  "character/heliotrope.json": maintChar,
  "main-and-event/2026-santa.json": maintEvent,
};
const devIndex = schema.buildStoryIndexFromFiles(maintFiles, { strict: true });
assert.equal(devIndex.mode, "maintenance");
assert.deepEqual(devIndex.counts, { stories: 4, paths: 5, packs: 2 });
assert.deepEqual(
  schema.lookupStoryIndex(devIndex, `${host}assets/event/dscene/${idA}.bin?v=999`),
  { pack: "character/heliotrope.json", storyId: idA, matchedBy: "path" }
);
assert.deepEqual(
  schema.lookupStoryIndex(devIndex, `${host}assets/event/story/${idAlias}.bin`),
  { pack: "character/heliotrope.json", storyId: idB, matchedBy: "path" }
);
assert.deepEqual(
  schema.lookupStoryIndex(devIndex, `https://example.invalid/unknown/${idEvent}.bin`),
  { pack: "main-and-event/2026-santa.json", storyId: idEvent, matchedBy: "file" }
);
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

// 3. Packing & dev vs packed runtime patch equivalence
const sha256 = (text) => createHash("sha256").update(text).digest("hex");
const { index: packedIndex, packs } = schema.packStories(maintFiles, { targetBytes: 220, hashFn: sha256 });
assert.equal(schema.detectStoryFileKind(packedIndex), "index");
assert.equal(schema.validateStoryFile(packedIndex, "story-index.json").valid, true);
assert.ok(Object.keys(packs).length >= 2, "expected multiple packs with small targetBytes");
for (const [packName, packDoc] of Object.entries(packs)) {
  assert.equal(schema.detectStoryFileKind(packDoc), "pack");
  assert.equal(schema.validateStoryFile(packDoc, packName).valid, true);
  // Compact runtime packs must strip ja
  assert.equal(JSON.stringify(packDoc).includes("第一行\\n换行"), false);
  assert.equal(JSON.stringify(packDoc).includes("メリークリスマス"), false);
}
for (const [assetPath, [devPack, storyId]] of Object.entries(devIndex.byPath)) {
  const devPatch = schema.resolveStoryPatchFromDoc(maintFiles[devPack], storyId);
  const packedHit = schema.lookupStoryIndex(packedIndex, host + assetPath);
  assert.ok(packedHit, "packed index missing " + assetPath);
  const packedPatch = schema.resolveStoryPatchFromDoc(packs[packedHit.pack], packedHit.storyId);
  assert.deepEqual(packedPatch, devPatch, "dev vs packed patch mismatch for " + storyId);
}
// Verify local speaker override merged on top of file speakers
const patchB = schema.resolveStoryPatchFromDoc(maintChar, idB);
assert.equal(patchB.speakers["ヘリオトロープ"], "天芥菜");
assert.equal(patchB.speakers["店員"], "花店店员");
assert.equal(patchB.speakers["少女"], "少女");
assert.equal(patchB.fullSkip, "剧情梗概");

// 4. catalog-reader.js: packed mode reads ONLY story-index.json; dev mode strips story bodies over IPC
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

  // Packed mode: stories-001.json must NOT be read at startup
  const packedTree = makeDir("stories", [
    makeFile("story-index.json", packedIndex),
    ...Object.entries(packs).map(([k, v]) => makeFile(k, v)),
  ]);
  const packedRes = await reader.readFolder({ getDirectory(_p, _o, res) { res(packedTree); } }, "stories");
  assert.deepEqual(readLog, ["story-index.json"]);
  assert.deepEqual(Object.keys(packedRes.json), ["story-index.json"]);

  // Dev mode: returns collapsed story-index.json with zero story dialogue bodies in IPC payload
  readLog.length = 0;
  const devTree = makeDir("stories", [
    makeDir("character", [makeFile("heliotrope.json", maintChar)]),
    makeDir("main-and-event", [makeFile("2026-santa.json", maintEvent)]),
  ]);
  const devRes = await reader.readFolder({ getDirectory(_p, _o, res) { res(devTree); } }, "stories");
  assert.deepEqual(Object.keys(devRes.json), ["story-index.json"]);
  assert.equal(JSON.stringify(devRes.json).includes("第一行译文"), false);
  assert.equal(devRes.json["story-index.json"].counts.stories, 4);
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

  // Without stories/: both BINs get DNR rules
  const legacyRules = bgCtx.buildStoryRules(baseFolders).filter((r) => r.action.type === "redirect");
  assert.equal(legacyRules.length, 2);

  // With stories/ covering idA: idA DNR rule is suppressed, uncovered BIN keeps DNR rule
  const mixedFolders = { ...baseFolders, stories: { json: maintFiles } };
  const mixedRules = bgCtx.buildStoryRules(mixedFolders).filter((r) => r.action.type === "redirect");
  assert.equal(mixedRules.length, 1);
  assert.match(mixedRules[0].condition.urlFilter, /33333333333333333333333333333333\.bin/);

  const catDev = bgCtx.buildCatalog(mixedFolders);
  const catPacked = bgCtx.buildCatalog({ ...baseFolders, stories: { json: { "story-index.json": packedIndex } } });
  assert.equal(catDev.storyIndex.counts.stories, 4);
  assert.equal(catPacked.storyIndex.counts.stories, 4);
}

// 6. load-catalog.js: story-pack-request handler + path traversal guard
{
  const listeners = [];
  const posted = [];
  const fetched = [];
  const mockPacks = new Map([
    ["chrome-extension://ext/locales/zh-CN/stories/character/heliotrope.json", "\uFEFF" + JSON.stringify(maintChar)],
    ["chrome-extension://ext/locales/zh-CN/stories/stories-001.json", JSON.stringify(packs["stories-001.json"])],
  ]);

  const isoCtx = vm.createContext({
    console,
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
  assert.equal(byId.get("r2").data.bundle, "stories");
  assert.match(byId.get("r3").error, /非法剧情分包路径/);
  assert.match(byId.get("r4").error, /HTTP 404/);
  assert.equal(fetched.some((u) => u.includes("..")), false, "traversal path must never reach fetch");
}

// 7. End-to-end src/hooks/story.js tests: async injection, scriptIndex sorting, LRU cache,
//    dedup, destroy race, reload token race, timeout/error fallback, line/choice drift rollback, legacy BIN coexistence
{
  const handlers = new Map();
  let packResponder = null;
  let packRequestCount = 0;
  const warnings = [];

  const mainCtx = vm.createContext({
    console: { ...console, warn: (...args) => warnings.push(args), info() {} },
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

  // Boot catalog with storyIndex (using packed index + extra packs for LRU test)
  const extraIds = [
    "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1",
    "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa2",
    "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa3",
    "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa4",
    "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa5",
  ];
  const lruPacks = {};
  const lruByPath = { ...devIndex.byPath };
  const lruByFile = { ...devIndex.byFile };
  for (let i = 0; i < extraIds.length; i++) {
    const packName = `stories-01${i}.json`;
    const sid = extraIds[i];
    lruPacks[packName] = {
      schemaVersion: 1,
      bundle: "stories",
      speakers: { g0: { "花騎士": `花骑士${i}` } },
      stories: { [sid]: { s: "g0", lines: [`分包${i}译文`] } },
    };
    lruByPath[`assets/event/dscene/${sid}.bin`] = [packName, sid];
    lruByFile[`${sid}.bin`] = [packName, sid];
  }
  const testStoryIndex = {
    schemaVersion: 1,
    kind: "story-index",
    mode: "maintenance",
    counts: { stories: 9, paths: Object.keys(lruByPath).length, packs: 7 },
    packs: {},
    byPath: lruByPath,
    byFile: lruByFile,
  };
  sendToMain({
    type: "catalog",
    ui: { entries: {} },
    characters: [],
    storySpeakerGroups: [{ files: ["99999999999999999999999999999999.bin"], names: { "旧キャラ": "旧角色" } }],
    storyIndex: testStoryIndex,
  });
  assert.equal(ns.state.storyIndex.counts.stories, 9);

  // Mock FKG EventScript classes
  class MessageScriptData {
    constructor(name, message) { this._name = name; this._message = message; }
    get name() { return this._name; }
    get message() { return this._message; }
  }
  class MessageScript {
    constructor(scriptIndex, name, message) {
      this.scriptIndex = scriptIndex;
      this._data = new MessageScriptData(name, message);
    }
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
  const replyAsync = (req, delay = 5) => {
    setTimeout(() => {
      const data = packDataMap[req.pack];
      sendToMain({
        type: "story-pack-response",
        requestId: req.requestId,
        pack: req.pack,
        ...(data ? { data } : { error: "not found" }),
      });
    }, delay);
  };

  // 7a. Async fetch + scriptIndex-ordered branch & choice & fullSkip injection + speaker replacement
  packResponder = (req) => replyAsync(req, 5);
  {
    const loader = new EventScriptLoader();
    const url = `${host}assets/event/story/${idAlias}.bin?v=1`;
    loader._urlLoader.resources[url] = { data: "csv-branch", xhr: { responseURL: url } };
    const done = new Promise((resolve) => { loader.onComplete = resolve; });
    loader.load(url);
    loader.complete(loader._urlLoader);
    await done;
    assert.equal(loader.completeCount, 1);

    const mgr = new EventScriptManager();
    mgr._loader = loader;
    // Place answer branch mess at scriptIndex 2 while main scripts are at 0, 1 (choice), 3, 4 (fullSkip)
    mgr.parse("csv-branch", () => ({
      scripts: [
        new MessageScript(0, "ヘリオトロープ", "orig-0"),
        new ChoiceScriptBase(1, ["orig-c1", "orig-c2"]),
        new MessageScript(3, "少女", "orig-2"),
        new FullSkipDialogScript(4, "orig-skip"),
      ],
      answers: [
        new MessageScript(2, "店員", "orig-1-branch"),
      ],
    }));

    assert.equal(mgr._scripts[0]._data.message, "分支前译文");
    assert.equal(mgr._answerScripts[0]._data.message, "分支内译文");
    assert.equal(mgr._scripts[2]._data.message, "分支后译文");
    assert.deepEqual(mgr._scripts[1]._textList, ["选项一", "选项二"]);
    assert.equal(mgr._scripts[3]._data._synopsis, "剧情梗概");

    // Verify original _name stays Japanese while window & log display localized speaker + Noto Sans SC font mark
    assert.equal(mgr._scripts[0]._data.name, "ヘリオトロープ");
    assert.equal(mgr._answerScripts[0]._data.name, "店員");
    const win = new EventSceneMessageWindow();
    const log = new EventSceneLogMessage();
    win.startMessage(mgr._scripts[0]._data);
    log.setMessage(mgr._answerScripts[0]._data);
    assert.equal(win._name.text, "天芥菜");
    assert.equal(win._message.text, "分支前译文");
    assert.equal(ns.getMeta(win._name).story, true);
    assert.equal(ns.getMeta(win._message).story, true);
    assert.equal(log._name.text, "花店店员");
    assert.equal(log._message.text, "分支内译文");
    assert.equal(ns.getMeta(log._name).story, true);

    mgr._scripts[1].start();
    assert.equal(ns.getMeta(mgr._scripts[1]._choiceButtonList[0]._choiceText).story, true);
  }

  // 7b. Cache hit runs synchronously (0 additional story-pack-request)
  {
    const beforeReqs = packRequestCount;
    const loader = new EventScriptLoader();
    const url = `${host}assets/event/dscene/${idA}.bin`;
    loader._urlLoader.resources[url] = { data: "csv-a", xhr: { responseURL: url } };
    loader.load(url);
    loader.complete(loader._urlLoader);
    assert.equal(loader.completeCount, 1, "cached pack should complete synchronously");
    assert.equal(packRequestCount, beforeReqs, "cached pack must not re-fetch");
    const mgr = new EventScriptManager();
    mgr._loader = loader;
    mgr.parse("csv-a", () => ({
      scripts: [
        new MessageScript(0, "ヘリオトロープ", "ja0"),
        new MessageScript(1, "店員", "ja1"),
      ],
    }));
    assert.equal(mgr._scripts[0]._data.message, "第一行译文\n换行");
    assert.equal(mgr._scripts[1]._data.message, "第二行译文");
  }

  // 7c. Line count drift protection (rollback whole story cleanly to Japanese)
  {
    const loader = new EventScriptLoader();
    const url = `${host}assets/event/dscene/${idA}.bin`;
    loader._urlLoader.resources[url] = { data: "csv-drift", xhr: { responseURL: url } };
    loader.load(url);
    loader.complete(loader._urlLoader);
    const mgr = new EventScriptManager();
    mgr._loader = loader;
    mgr.parse("csv-drift", () => ({
      scripts: [new MessageScript(0, "ヘリオトロープ", "原版日文")],
    }));
    assert.equal(mgr._scripts[0]._data.message, "原版日文");
    const win = new EventSceneMessageWindow();
    win.startMessage(mgr._scripts[0]._data);
    assert.equal(win._name.text, "ヘリオトロープ");
    assert.equal(ns.getMeta(win._message).story, false);
  }

  // 7d. LRU cache eviction (max 4) & inflight deduplication
  {
    ns.api.clearStoryPackCache();
    const beforeReqs = packRequestCount;
    const [d1, d2] = await Promise.all([
      ns.api.requestStoryPack("stories-010.json"),
      ns.api.requestStoryPack("stories-010.json"),
    ]);
    assert.ok(d1 && d1 === d2);
    assert.equal(packRequestCount - beforeReqs, 1, "concurrent requests for same pack must deduplicate");

    await ns.api.requestStoryPack("stories-011.json");
    await ns.api.requestStoryPack("stories-012.json");
    await ns.api.requestStoryPack("stories-013.json");
    assert.deepEqual([...ns.api.getStoryPackCacheKeys()], [
      "stories-010.json", "stories-011.json", "stories-012.json", "stories-013.json",
    ]);
    // Touch stories-010.json so stories-011.json becomes LRU
    await ns.api.requestStoryPack("stories-010.json");
    await ns.api.requestStoryPack("stories-014.json");
    assert.deepEqual([...ns.api.getStoryPackCacheKeys()], [
      "stories-012.json", "stories-013.json", "stories-010.json", "stories-014.json",
    ]);
  }

  // 7e. destroy() during inflight pack fetch must NOT dispatch complete
  {
    ns.api.clearStoryPackCache();
    let release;
    packResponder = (req) => {
      release = () => sendToMain({
        type: "story-pack-response",
        requestId: req.requestId,
        pack: req.pack,
        data: maintEvent,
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

  // 7f. Reload race: loading url2 while url1 is inflight drops url1 response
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

    // Resolve url1 first (stale), then url2
    const req1 = pendingByPack.get("stories-010.json");
    const req2 = pendingByPack.get("stories-011.json");
    sendToMain({ type: "story-pack-response", requestId: req1.requestId, pack: req1.pack, data: lruPacks[req1.pack] });
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(loader.completeCount, 0, "stale url1 response must be ignored");

    const done2 = new Promise((resolve) => { loader.onComplete = resolve; });
    sendToMain({ type: "story-pack-response", requestId: req2.requestId, pack: req2.pack, data: lruPacks[req2.pack] });
    await done2;
    assert.equal(loader.completeCount, 1);
    const mgr = new EventScriptManager();
    mgr._loader = loader;
    mgr.parse("csv-2", () => ({ scripts: [new MessageScript(0, "花騎士", "orig")] }));
    assert.equal(mgr._scripts[0]._data.message, "分包1译文");
  }

  // 7g. Timeout & error fallback: never hangs, cleanly falls back to original Japanese
  {
    ns.api.clearStoryPackCache();
    ns.api.storyPackRequestTimeoutMs = 30;
    packResponder = () => { /* simulate no response -> timeout */ };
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

  // 7h. Legacy extension BIN redirect still works without JSON double-patching
  {
    const beforeReqs = packRequestCount;
    const loader = new EventScriptLoader();
    const url = `${host}assets/event/dscene/${idA}.bin`;
    loader._urlLoader.resources[url] = {
      data: "csv-legacy-bin",
      xhr: { responseURL: "chrome-extension://ext/locales/zh-CN/character%20story/99999999999999999999999999999999.bin" },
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

console.log("OK: story-schema 校验、分包等价、catalog-reader 零正文 IPC、DNR 共存优先、load-catalog 防穿越及 story.js 异步注入/LRU/竞态/超时/漂移回退全套测试通过");
