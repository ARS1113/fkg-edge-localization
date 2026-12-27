import assert from "node:assert/strict";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const repoRoot = fileURLToPath(new URL("../", import.meta.url));
const read = (rel) => readFileSync(join(repoRoot, rel), "utf8").replace(/^\uFEFF/u, "");
const parse = (rel) => JSON.parse(read(rel));

function loadFolders() {
  const localeRoot = join(repoRoot, "locales/zh-CN");
  const readDirJson = (sub) => {
    const dir = join(localeRoot, sub);
    const out = {};
    const walk = (d, prefix = "") => {
      for (const ent of readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
        if (ent.isDirectory()) walk(join(d, ent.name), rel);
        else if (ent.name.endsWith(".json")) out[rel] = JSON.parse(readFileSync(join(d, ent.name), "utf8").replace(/^\uFEFF/u, ""));
      }
    };
    walk(dir);
    return { json: out };
  };
  return {
    ui: readDirJson("ui and others"),
    stages: readDirJson("stages"),
    items: readDirJson("items"),
    equipment: readDirJson("equipment"),
    garden: readDirJson("garden"),
    archive: readDirJson("archive"),
    "story-meta": readDirJson("story-meta"),
    "flower-memory": readDirJson("flower-memory"),
    skills: readDirJson("skills"),
    characters: readDirJson("characters"),
    "voice-subtitles": readDirJson("voice-subtitles"),
  };
}

function bootRuntime(folders) {
  const bgCtx = vm.createContext({
    chrome: { runtime: { onMessage: { addListener() {} }, onInstalled: { addListener() {} }, onStartup: { addListener() {} } } },
    importScripts(file) { vm.runInContext(read(file), bgCtx, { filename: file }); },
    console, URL,
  });
  vm.runInContext(read("background.js") + "\nglobalThis.__bg = { buildCatalog };", bgCtx, { filename: "background.js" });
  const catalog = bgCtx.__bg.buildCatalog(folders);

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
  for (const handler of handlers.get("message") ?? []) {
    handler({
      source: windowRef,
      origin: context.location.origin,
      data: { channel: "fkg-localization-v1", type: "catalog", ...catalog },
    });
  }
  ns.state.fontReady = true;
  ns.state.entityReady = true;
  return { ns, catalog };
}

function buildTaggedSource(ja) {
  let idSeq = 1;
  const styles = { default: { fill: "#ffffff" }, other: { fill: "#00ff00" } };
  const tagged = ja.replace(/【([^】]+)】/gu, (_, word) => {
    const tag = `id${idSeq++}`;
    styles[tag] = { fill: "#00b0f0" };
    return `<${tag}>${word}</${tag}>`;
  });
  return { tagged, styles };
}

function renderAllModes(ns, ja, zh) {
  const { tagged, styles } = buildTaggedSource(ja);
  const plainJa = ja.replace(/[【】]/gu, "");
  const otherOnly = { default: { fill: "#ffffff" }, other: { fill: "#00ff00" } };
  return [
    ns.api.renderAbilityRichText(tagged, zh, styles),
    ns.api.renderAbilityRichText(plainJa, zh, otherOnly),
    ns.api.renderAbilityRichText(ja, zh, otherOnly),
    ns.api.renderAbilityRichText(ja, zh, undefined),
    ns.api.renderAbilityMarkedText(tagged, zh),
    ns.api.renderAbilityMarkedText(ja, zh),
  ];
}

function sameOutputs(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function auditRow(ns, keywordsMap, ja, zh) {
  if (!zh.includes("【")) return { cleaned: zh, totalMarks: 0, removableMarks: 0, keptMarks: 0, reasons: {} };

  const baseline = renderAllModes(ns, ja, zh);
  const jaLines = ja.split("\n");
  const zhLines = zh.split("\n");
  const lineAligned = jaLines.length === zhLines.length;

  // Collect all registered aliases of JA 【kw】 anywhere in ja
  const protectedAliases = new Set();
  for (const m of ja.matchAll(/【([^】]+)】/gu)) {
    const rawKw = m[1];
    protectedAliases.add(rawKw);
    const aliases = keywordsMap[rawKw] ?? keywordsMap[ns.api.abilityKey(rawKw)] ?? [];
    for (const a of aliases) protectedAliases.add(a);
  }

  // Locate every 【...】 token in zh
  const matches = [...zh.matchAll(/【([^【】]+)】/gu)];
  const removableIndices = [];
  const reasons = { keyword: 0, hyphenLine: 0, renderDiff: 0, removable: 0 };

  for (let idx = 0; idx < matches.length; idx++) {
    const m = matches[idx];
    const token = m[1];
    const start = m.index;
    const end = start + m[0].length;
    const lineIdx = zh.slice(0, start).split("\n").length - 1;
    const refJaLine = lineAligned ? jaLines[lineIdx] : ja;

    // Hard safety rule 1: never touch marks on a logical line containing '-'
    if (refJaLine.includes("-")) {
      reasons.hyphenLine++;
      continue;
    }
    // Hard safety rule 2: never touch marks whose text is a keyword alias of any JA 【kw】
    if (protectedAliases.has(token)) {
      reasons.keyword++;
      continue;
    }

    // Prove byte-for-byte render equivalence across all 6 modes
    const candidate = zh.slice(0, start) + token + zh.slice(end);
    if (sameOutputs(baseline, renderAllModes(ns, ja, candidate))) {
      removableIndices.push(idx);
      reasons.removable++;
    } else {
      reasons.renderDiff++;
    }
  }

  if (!removableIndices.length) {
    return { cleaned: zh, totalMarks: matches.length, removableMarks: 0, keptMarks: matches.length, reasons };
  }

  // Apply all removable indices simultaneously and re-prove joint render equivalence!
  const removeSet = new Set(removableIndices);
  let cleaned = "";
  let cursor = 0;
  for (let idx = 0; idx < matches.length; idx++) {
    const m = matches[idx];
    if (!removeSet.has(idx)) continue;
    cleaned += zh.slice(cursor, m.index) + m[1];
    cursor = m.index + m[0].length;
  }
  cleaned += zh.slice(cursor);

  const jointOutputs = renderAllModes(ns, ja, cleaned);
  if (!sameOutputs(baseline, jointOutputs)) {
    // Conservative fallback: if joint removal changed anything, keep original untouched
    return { cleaned: zh, totalMarks: matches.length, removableMarks: 0, keptMarks: matches.length, reasons: { ...reasons, jointAborted: 1 } };
  }

  return {
    cleaned,
    totalMarks: matches.length,
    removableMarks: removableIndices.length,
    keptMarks: matches.length - removableIndices.length,
    reasons,
  };
}

const applyMode = process.argv.includes("--apply");
const strictZero = process.argv.includes("--strict-clean");

const folders = loadFolders();
const { ns } = bootRuntime(folders);
const keywordsMap = ns.state.catalog.character.keywords;

const stats = {
  filesScanned: 0,
  filesModified: 0,
  rowsScanned: 0,
  rowsModified: 0,
  totalMarks: 0,
  removableMarks: 0,
  keptMarks: 0,
  keptKeyword: 0,
  keptHyphenLine: 0,
  keptRenderDiff: 0,
  jointAborted: 0,
};
const sampleKeptRenderDiff = [];
const sampleCleaned = [];

function processAbilityFile(relPath, fieldName) {
  const fullPath = join(repoRoot, relPath);
  const data = JSON.parse(readFileSync(fullPath, "utf8").replace(/^\uFEFF/u, ""));
  const rowContainers = fieldName === "abilities" && data?.schemaVersion === 2 && Array.isArray(data.variants)
    ? data.variants.map((v, i) => ({ rows: v?.abilities, label: `${relPath}#v${i}` }))
    : [{ rows: data[fieldName], label: relPath }];
  let scannedAny = false;
  let modified = false;
  for (const container of rowContainers) {
    const rows = container.rows;
    if (!Array.isArray(rows) || !rows.length) continue;
    scannedAny = true;
    for (const row of rows) {
      if (!Array.isArray(row) || typeof row[0] !== "string" || typeof row[1] !== "string") continue;
      stats.rowsScanned++;
      const res = auditRow(ns, keywordsMap, row[0], row[1]);
      stats.totalMarks += res.totalMarks;
      stats.removableMarks += res.removableMarks;
      stats.keptMarks += res.keptMarks;
      stats.keptKeyword += res.reasons.keyword ?? 0;
      stats.keptHyphenLine += res.reasons.hyphenLine ?? 0;
      stats.keptRenderDiff += res.reasons.renderDiff ?? 0;
      stats.jointAborted += res.reasons.jointAborted ?? 0;
      if (res.reasons.renderDiff && sampleKeptRenderDiff.length < 15) {
        sampleKeptRenderDiff.push({ file: container.label, zh: row[1].slice(0, 100) });
      }
      if (res.removableMarks > 0 && res.cleaned !== row[1]) {
        stats.rowsModified++;
        if (sampleCleaned.length < 10) {
          sampleCleaned.push({ file: container.label, before: row[1], after: res.cleaned });
        }
        row[1] = res.cleaned;
        modified = true;
      }
    }
  }
  if (scannedAny) stats.filesScanned++;
  if (fieldName === "sharedAbilities" && Array.isArray(data.sharedAbilityGroups)) {
    for (const group of data.sharedAbilityGroups) {
      if (typeof group?.ja !== "string" || typeof group?.zh !== "string" || !Array.isArray(group.values)) continue;
      for (const raw of group.values) {
        const params = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : { n: raw };
        const fill = (tpl) => tpl.replace(/\{([A-Za-z0-9_]+)\}/gu, (m, name) =>
          Object.hasOwn(params, name) ? String(params[name]) : m);
        stats.rowsScanned++;
        const res = auditRow(ns, keywordsMap, fill(group.ja), fill(group.zh));
        stats.totalMarks += res.totalMarks;
        stats.removableMarks += res.removableMarks;
        stats.keptMarks += res.keptMarks;
        stats.keptKeyword += res.reasons.keyword ?? 0;
        stats.keptHyphenLine += res.reasons.hyphenLine ?? 0;
        stats.keptRenderDiff += res.reasons.renderDiff ?? 0;
        stats.jointAborted += res.reasons.jointAborted ?? 0;
      }
    }
  }
  if (modified) {
    stats.filesModified++;
    if (applyMode) {
      writeFileSync(fullPath, JSON.stringify(data, null, 2) + "\n", "utf8");
    }
  }
}

processAbilityFile("locales/zh-CN/skills/ability-shared.json", "sharedAbilities");
const charDir = join(repoRoot, "locales/zh-CN/characters");
for (const file of readdirSync(charDir).filter((f) => f.endsWith(".json")).sort()) {
  processAbilityFile(`locales/zh-CN/characters/${file}`, "abilities");
}

console.log(JSON.stringify({ mode: applyMode ? "apply" : "audit", stats }, null, 2));
if (!applyMode && sampleCleaned.length) {
  console.log("\nSample removable cleanups:");
  for (const s of sampleCleaned.slice(0, 6)) {
    console.log("  FILE:", s.file);
    console.log("   OLD:", s.before);
    console.log("   NEW:", s.after);
  }
}
if (!applyMode && sampleKeptRenderDiff.length) {
  console.log("\nSample kept (non-keyword, needed for render equivalence):");
  for (const s of sampleKeptRenderDiff.slice(0, 8)) {
    console.log("  FILE:", s.file, "=>", s.zh);
  }
}
if (strictZero) {
  assert.equal(stats.removableMarks, 0, `仍有 ${stats.removableMarks} 处可安全清理的冗余手工【】标记`);
}
