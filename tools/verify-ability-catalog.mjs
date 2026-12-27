import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import vm from "node:vm";
import { storyMetaFiles } from "./story-speakers.mjs";

const root = new URL("../", import.meta.url);
const read = (name) => readFileSync(new URL(name, root), "utf8").replace(/^\uFEFF/u, "");
const parse = (name) => JSON.parse(read(name));
const catalogRoot = "locales/zh-CN/";

function loadFolders() {
  const folders = Object.fromEntries([
    ["ui", "ui and others"], ["stages", "stages"], ["items", "items"], ["equipment", "equipment"],
    ["garden", "garden"], ["archive", "archive"], ["story-meta", "story-meta"], ["flower-memory", "flower-memory"],
    ["skills", "skills"], ["characters", "characters"], ["voice-subtitles", "voice-subtitles"],
  ].map(([key, dir]) => [
    key,
    {
      json: Object.fromEntries(
        (key === "story-meta"
          ? storyMetaFiles(new URL(catalogRoot + dir + "/", root))
          : readdirSync(new URL(catalogRoot + dir + "/", root)).filter((n) => n.endsWith(".json")).sort()
        ).map((n) => [n, parse(catalogRoot + dir + "/" + n)])
      ),
    },
  ]));
  for (const dir of ["character story", "main and event story"]) {
    const dirUrl = new URL(catalogRoot + dir + "/", root);
    folders[dir] = existsSync(dirUrl)
      ? readdirSync(dirUrl).filter((n) => n.endsWith(".bin")).sort()
      : [];
  }
  return folders;
}

function bootRuntime(folders) {
  const noop = { addListener() {} };
  const bgCtx = vm.createContext({
    chrome: {
      runtime: {
        getURL: (p) => "chrome-extension://test/" + p.replace(/^\/+/, ""),
        onMessage: noop, onInstalled: noop, onStartup: noop,
      },
      declarativeNetRequest: {
        getDynamicRules: async () => [],
        updateDynamicRules: async () => {},
        MAX_NUMBER_OF_DYNAMIC_AND_SESSION_RULES: 30000,
        MAX_NUMBER_OF_REGEX_RULES: 1000,
      },
    },
    importScripts: (file) => vm.runInContext(read(file), bgCtx, { filename: file }),
    console, URL,
  });
  vm.runInContext(read("background.js") + "\nglobalThis.__bg = { buildCatalog };", bgCtx, { filename: "background.js" });
  const t0 = performance.now();
  const catalog = bgCtx.__bg.buildCatalog(folders);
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
  const manifest = parse("manifest.json");
  for (const file of manifest.content_scripts.filter((s) => s.world === "MAIN").flatMap((s) => s.js)) {
    vm.runInContext(read(file), context, { filename: file });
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
  ns.state.fontReady = true;
  ns.state.entityReady = true;
  return { ns, catalog, metrics: { buildMs, indexMs, payloadBytes } };
}

function snapshot(ns, folders, metrics) {
  const cat = ns.state.catalog;
  const kwFile = folders.skills.json["ability-keywords.json"];
  const kwKeys = new Set([
    ...Object.keys(kwFile.entries ?? {}),
    ...Object.keys(kwFile.keywordCharacterEntries ?? {}),
    ...(kwFile.richEntries ?? []).map((r) => r[0]),
    ...(kwFile.keywordDescriptions ?? []).map((r) => r[0]),
  ]);

  const keywordUiEntries = {};
  const keywordCharEntries = {};
  const keywordRichEntries = {};
  for (const k of [...kwKeys].sort()) {
    if (Object.hasOwn(cat.ui.entries, k)) keywordUiEntries[k] = cat.ui.entries[k];
    if (Object.hasOwn(cat.character.entries, k)) keywordCharEntries[k] = cat.character.entries[k];
    const rich = cat.richEntries.get(ns.api.abilityKey(k));
    if (rich) keywordRichEntries[k] = rich;
  }

  // Equipment set titles & effects
  const equipmentSetTitles = { ...(cat.ui.scopedEntries?.equipmentSetTitles ?? {}) };
  const equipmentSetEffects = { ...(cat.ui.scopedEntries?.equipmentSetEffects ?? {}) };

  // Enchant samples
  const enchant = cat.ui.enchant ?? {};
  const enchantSamples = {};
  for (const prefix of Object.keys(enchant.prefixes ?? {}).sort()) {
    enchantSamples[`${prefix}攻撃力上昇:20%`] = ns.api.translateEnchantAbility(`${prefix}攻撃力上昇:20%`) ?? null;
  }
  for (const tpl of Object.keys(enchant.templates ?? {}).sort()) {
    const sample = `[自身]${tpl.replace("{n}", "15")}`;
    enchantSamples[sample] = ns.api.translateEnchantAbility(sample) ?? null;
  }

  // Battle status scopes (all 6)
  const battleScopes = {};
  for (const scope of ["battleAutoResult", "battleStatus", "battleStatusDetail", "battleStatusTrigger", "battleStat", "battleStageAbility"]) {
    battleScopes[scope] = { ...(cat.ui.scopedEntries?.[scope] ?? {}) };
  }

  // Flower memory text (all abilities + fragments + entries)
  const flowerMemoryText = { ...(cat.flowerMemory?.text ?? {}) };

  // Basic structural assertions
  assert.equal(Object.keys(equipmentSetTitles).length, 16, "equipmentSetTitles count");
  assert.equal(Object.keys(equipmentSetEffects).length, 48, "equipmentSetEffects count");
  const battleTotal = Object.values(battleScopes).reduce((acc, obj) => acc + Object.keys(obj).length, 0);
  assert.equal(battleTotal, 64, "battle-status total entries");

  // Validate numbers & placeholders in battleStatusDetail & battleStatusTrigger
  for (const scope of ["battleStatusDetail", "battleStatusTrigger"]) {
    for (const [ja, zh] of Object.entries(battleScopes[scope])) {
      assert.equal(ns.api.numbers(ja), ns.api.numbers(zh), `battle-status number mismatch: ${ja}`);
      for (const ph of ["{maxStack}", "{nowStack}", "{cName}"]) {
        assert.equal(ja.includes(ph), zh.includes(ph), `battle-status placeholder ${ph} mismatch: ${ja}`);
      }
      assert.equal((ja.match(/\|/g) || []).length, (zh.match(/\|/g) || []).length, `battle-status pipe count mismatch: ${ja}`);
    }
  }

  // E7: Cross-domain consistency audit between flowerMemory.text and character richEntries (by abilityKey)
  const crossDomainOverlaps = [];
  const crossDomainDrifts = [];
  for (const [ja, fmZh] of Object.entries(flowerMemoryText)) {
    const rich = cat.richEntries.get(ns.api.abilityKey(ja));
    if (!rich) continue;
    const charPlain = rich[0].replace(/[【】]/gu, "");
    const fmPlain = fmZh.replace(/[【】]/gu, "");
    crossDomainOverlaps.push(ja);
    if (charPlain !== fmPlain) crossDomainDrifts.push({ ja, fmPlain, charPlain });
  }
  assert.equal(
    crossDomainDrifts.length,
    0,
    `E7 cross-domain wording drift (${crossDomainDrifts.length}): ${JSON.stringify(crossDomainDrifts.slice(0, 3))}`
  );

  return {
    metrics,
    counts: {
      keywordUiEntries: Object.keys(keywordUiEntries).length,
      keywordCharEntries: Object.keys(keywordCharEntries).length,
      keywordRichEntries: Object.keys(keywordRichEntries).length,
      equipmentSetTitles: Object.keys(equipmentSetTitles).length,
      equipmentSetEffects: Object.keys(equipmentSetEffects).length,
      enchantSamples: Object.keys(enchantSamples).length,
      battleTotal,
      flowerMemoryText: Object.keys(flowerMemoryText).length,
      richEntriesTotal: cat.richEntries.size,
      crossDomainOverlaps: crossDomainOverlaps.length,
      crossDomainDrifts: crossDomainDrifts.length,
    },
    keywordUiEntries,
    keywordCharEntries,
    keywordRichEntries,
    equipmentSetTitles,
    equipmentSetEffects,
    enchantSamples,
    battleScopes,
    flowerMemoryText,
  };
}

function compareSnapshots(prev, curr, { allowWordingUpdates = false } = {}) {
  const report = {};
  for (const field of ["keywordUiEntries", "keywordCharEntries", "equipmentSetTitles", "equipmentSetEffects", "enchantSamples", "flowerMemoryText"]) {
    const missing = [];
    const changed = [];
    for (const [k, v] of Object.entries(prev[field])) {
      if (!Object.hasOwn(curr[field], k)) missing.push(k);
      else if (curr[field][k] !== v) changed.push({ k, prev: v, curr: curr[field][k] });
    }
    assert.equal(missing.length, 0, `${field} lost ${missing.length} keys: ${missing.slice(0, 3).join(", ")}`);
    if (!allowWordingUpdates) {
      assert.equal(changed.length, 0, `${field} unexpected diffs: ${changed.length}`);
    }
    report[field] = { total: Object.keys(prev[field]).length, missing: missing.length, changed: changed.length };
  }
  // keywordRichEntries: check key presence + width invariance
  let kwRichMissing = 0, kwRichWidthDiffs = 0, kwRichTextDiffs = 0;
  for (const [k, [oldText, oldW]] of Object.entries(prev.keywordRichEntries)) {
    const cur = curr.keywordRichEntries[k];
    if (!cur) { kwRichMissing++; continue; }
    if ((cur[1] ?? null) !== (oldW ?? null)) kwRichWidthDiffs++;
    if (cur[0] !== oldText) kwRichTextDiffs++;
  }
  assert.equal(kwRichMissing, 0, `keywordRichEntries lost ${kwRichMissing} keys`);
  assert.equal(kwRichWidthDiffs, 0, `keywordRichEntries width diffs: ${kwRichWidthDiffs}`);
  if (!allowWordingUpdates) assert.equal(kwRichTextDiffs, 0, `keywordRichEntries text diffs: ${kwRichTextDiffs}`);
  report.keywordRichEntries = { total: Object.keys(prev.keywordRichEntries).length, missing: kwRichMissing, widthDiffs: kwRichWidthDiffs, textDiffs: kwRichTextDiffs };

  // battleScopes
  let battleMissing = 0, battleChanged = 0;
  for (const [scope, entries] of Object.entries(prev.battleScopes)) {
    for (const [k, v] of Object.entries(entries)) {
      if (!Object.hasOwn(curr.battleScopes[scope] ?? {}, k)) battleMissing++;
      else if (curr.battleScopes[scope][k] !== v) battleChanged++;
    }
  }
  assert.equal(battleMissing, 0, `battleScopes lost ${battleMissing} keys`);
  if (!allowWordingUpdates) assert.equal(battleChanged, 0, `battleScopes changed ${battleChanged}`);
  report.battleScopes = { total: prev.counts.battleTotal, missing: battleMissing, changed: battleChanged };

  report.payloadBytesDelta = curr.metrics.payloadBytes - prev.metrics.payloadBytes;
  return report;
}

const args = process.argv.slice(2);
const writeIdx = args.indexOf("--write-baseline");
const compareIdx = args.indexOf("--compare");
const allowWordingUpdates = args.includes("--allow-wording-updates");

const folders = loadFolders();
const { ns, metrics } = bootRuntime(folders);
const snap = snapshot(ns, folders, metrics);

if (writeIdx !== -1 && args[writeIdx + 1]) {
  writeFileSync(args[writeIdx + 1], JSON.stringify(snap, null, 2) + "\n", "utf8");
  console.log("E0 baseline written to:", args[writeIdx + 1]);
}
if (compareIdx !== -1 && args[compareIdx + 1]) {
  const prev = JSON.parse(readFileSync(args[compareIdx + 1], "utf8"));
  const cmp = compareSnapshots(prev, snap, { allowWordingUpdates });
  console.log("Comparison:", JSON.stringify(cmp, null, 2));
}
console.log("Counts:", JSON.stringify(snap.counts, null, 2));
console.log("Metrics:", JSON.stringify(snap.metrics));
