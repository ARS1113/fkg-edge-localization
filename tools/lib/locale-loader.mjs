import { existsSync, readFileSync, readdirSync } from "node:fs";
import { performance } from "node:perf_hooks";
import vm from "node:vm";

export const REPO_ROOT_URL = new URL("../../", import.meta.url);
export const CATALOG_ROOT = "locales/zh-CN/";

export const LOCALE_FOLDER_PAIRS = [
  ["ui", "ui and others"],
  ["stages", "stages"],
  ["items", "items"],
  ["equipment", "equipment"],
  ["garden", "garden"],
  ["archive", "archive"],
  ["flower-memory", "flower-memory"],
  ["skills", "skills"],
  ["characters", "characters"],
  ["voice-subtitles", "voice-subtitles"],
];

export function readRepoText(rel) {
  return readFileSync(new URL(rel, REPO_ROOT_URL), "utf8").replace(/^\uFEFF/u, "");
}

export function parseRepoJson(rel) {
  return JSON.parse(readRepoText(rel));
}

export function loadLocaleFolders({ includeStoryIndex = false, includeLegacyBins = false } = {}) {
  const folders = Object.fromEntries(LOCALE_FOLDER_PAIRS.map(([key, dir]) => [
    key,
    {
      json: Object.fromEntries(
        readdirSync(new URL(CATALOG_ROOT + dir + "/", REPO_ROOT_URL))
          .filter((name) => name.endsWith(".json"))
          .sort()
          .map((name) => [name, parseRepoJson(CATALOG_ROOT + dir + "/" + name)])
      ),
    },
  ]));
  if (includeStoryIndex) {
    const indexRel = CATALOG_ROOT + "stories/story-index.json";
    if (existsSync(new URL(indexRel, REPO_ROOT_URL))) {
      folders.stories = { json: { "story-index.json": parseRepoJson(indexRel) } };
    }
  }
  if (includeLegacyBins) {
    for (const dir of ["character story", "main and event story"]) {
      const dirUrl = new URL(CATALOG_ROOT + dir + "/", REPO_ROOT_URL);
      folders[dir] = existsSync(dirUrl)
        ? readdirSync(dirUrl).filter((name) => name.endsWith(".bin")).sort()
        : [];
    }
  }
  return folders;
}

export function bootOfflineRuntime(folders, { extraCharacterPatterns = [], ready = false } = {}) {
  const noop = { addListener() {} };
  const bgCtx = vm.createContext({
    chrome: {
      runtime: {
        getURL: (p) => "chrome-extension://test/" + p.replace(/^\/+/, ""),
        onMessage: noop,
        onInstalled: noop,
        onStartup: noop,
      },
      declarativeNetRequest: {
        getDynamicRules: async () => [],
        updateDynamicRules: async () => {},
        MAX_NUMBER_OF_DYNAMIC_AND_SESSION_RULES: 30000,
        MAX_NUMBER_OF_REGEX_RULES: 1000,
      },
    },
    importScripts: (file) => vm.runInContext(readRepoText(file), bgCtx, { filename: file }),
    console,
    URL,
  });
  vm.runInContext(readRepoText("background.js") + "\nglobalThis.__bg = { buildCatalog };", bgCtx, { filename: "background.js" });
  const t0 = performance.now();
  const catalog = bgCtx.__bg.buildCatalog(folders);
  if (extraCharacterPatterns.length) {
    catalog.ui.patterns = [...catalog.ui.patterns, ...extraCharacterPatterns];
  }
  const buildMs = +(performance.now() - t0).toFixed(2);
  const payloadBytes = Buffer.byteLength(JSON.stringify(catalog));

  const handlers = new Map();
  const context = vm.createContext({
    console,
    location: { origin: "https://dugrqaqinbtcq.cloudfront.net" },
    document: { readyState: "complete" },
    queueMicrotask,
    setInterval() { return 1; },
    clearInterval() {},
    postMessage() {},
    addEventListener(name, cb) {
      if (!handlers.has(name)) handlers.set(name, []);
      handlers.get(name).push(cb);
    },
  });
  vm.runInContext("window=globalThis", context);
  const manifest = parseRepoJson("manifest.json");
  for (const file of manifest.content_scripts.filter((s) => s.world === "MAIN").flatMap((s) => s.js)) {
    vm.runInContext(readRepoText(file), context, { filename: file });
  }
  const ns = context.__FKG_L10N__;
  const windowRef = vm.runInContext("window", context);
  const t1 = performance.now();
  for (const handler of handlers.get("message") ?? []) {
    handler({
      source: windowRef,
      origin: context.location.origin,
      data: { channel: "fkg-localization-v1", type: "catalog", ...catalog },
    });
  }
  const indexMs = +(performance.now() - t1).toFixed(2);
  if (ready) {
    ns.state.fontReady = true;
    ns.state.entityReady = true;
  }
  return { ns, catalog, metrics: { buildMs, indexMs, payloadBytes } };
}
