import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { performance } from "node:perf_hooks";
import vm from "node:vm";
import { pathToFileURL } from "node:url";
import { storyMetaFiles } from "./story-speakers.mjs";

const require = createRequire(import.meta.url);
const localeSchema = require("../src/shared/locale-schema.js");

const root = new URL("../", import.meta.url);
const read = name => readFileSync(new URL(name, root), "utf8").replace(/^\uFEFF/u, "");
const parse = name => JSON.parse(read(name));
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
          : readdirSync(new URL(catalogRoot + dir + "/", root)).filter(name => name.endsWith(".json")).sort()
        ).map(name => [name, parse(catalogRoot + dir + "/" + name)])
      ),
    },
  ]));
  for (const dir of ["character story", "main and event story"]) {
    const dirUrl = new URL(catalogRoot + dir + "/", root);
    folders[dir] = existsSync(dirUrl)
      ? readdirSync(dirUrl).filter(name => name.endsWith(".bin")).sort()
      : [];
  }
  return folders;
}

function bootRuntime(folders, { extraCharacterPatterns = [] } = {}) {
  const noop = { addListener() {} };
  const bgCtx = vm.createContext({
    chrome: {
      runtime: {
        getURL: path => "chrome-extension://test/" + path.replace(/^\/+/, ""),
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
    importScripts: file => vm.runInContext(read(file), bgCtx, { filename: file }),
    console, URL,
  });
  vm.runInContext(read("background.js") + "\nglobalThis.__bg = { buildCatalog };", bgCtx, { filename: "background.js" });

  const t0 = performance.now();
  const catalog = bgCtx.__bg.buildCatalog(folders);
  if (extraCharacterPatterns.length) {
    catalog.ui.patterns.push(...extraCharacterPatterns);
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
  const manifest = parse("manifest.json");
  for (const file of manifest.content_scripts.filter(s => s.world === "MAIN").flatMap(s => s.js)) {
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
  return { ns, catalog, metrics: { buildMs, indexMs, payloadBytes } };
}

// Deterministic sample suite covering all 37 legacy character patterns (star+name+variant+qty & skill+Lv)
export function buildLegacyPatternSamples() {
  const samples = [];
  const starNames = [
    ["ジュズダマ", "薏苡", []],
    ["ジュズダマ", "薏苡", ["新春", "バレンタイン", "パラレルメサイア"]],
    ["ステラ", "百可花", []],
    ["ステラ", "百可花", ["憧れの煌めく新星", "4コマ劇場", "ジューンブライド", "パラレル学園", "生命樹の祝福", "見守る心の水着", "見守る心のウェイトレス"]],
    ["生命樹 青金のナーエ", "生命树 青金之纳艾", []],
    ["生命樹 青のナーエ", "生命树 青之纳艾", []],
    ["おめかし 紫のナーエ", "盛装打扮 紫之纳艾", []],
    ["まちあわせ 青のナーエ", "赴约等待 青之纳艾", []],
    ["おでかけ 赤のナーエ", "出门散步 红之纳艾", []],
    ["生命樹 紫金のナーエ", "生命树 紫金之纳艾", []],
    ["生命樹 紫のナーエ", "生命树 紫之纳艾", []],
    ["生命樹 赤金のナーエ", "生命树 赤金之纳艾", []],
    ["生命樹 赤のナーエ", "生命树 赤之纳艾", []],
    ["おむかえ 黄のナーエ", "前来迎接 黄之纳艾", []],
    ["生命樹 黄金のナーエ", "生命树 黄金之纳艾", []],
    ["生命樹 黄のナーエ", "生命树 黄之纳艾", []],
    ["団長補佐ナズナ", "团长辅佐荠菜", []],
    ["パディントン", "帕丁顿", []],
  ];
  const brackets = [["(", ")"], ["（", "）"], ["[", "]"], ["［", "］"]];
  for (const [base, , variants] of starNames) {
    if (!variants.length) {
      for (const star of ["★", "☆"]) {
        for (const rarity of ["6", "５"]) {
          samples.push(`${star}${rarity}${base}`);
          samples.push(`${star}${rarity} ${base}×2`);
          samples.push(`${star}${rarity}${base} x 10`);
        }
      }
    } else {
      for (const v of variants) {
        for (const [l, r] of brackets) {
          samples.push(`★6${base}${l}${v}${r}`);
          samples.push(`☆６ ${base}${l}${v}${r}×2`);
          samples.push(`★5${base} ${l}${v}${r} x 3`);
        }
      }
    }
  }
  const skills = [
    "拘束解除・一陽来復の扇",
    "拘束解除・禍津日ノ神籬",
    "拘束解除・乳海攪拌の指先",
    "拘束解除・尸解仙ノ背骨",
    "ギュッと吸込むお星様☆彡",
    "キラッと輝きお星さま☆彡",
    "ふわっと祝福のブーケリア☆彡",
    "ビット・イレイサー",
    "あわあわびっくりお星様☆彡",
    "ピカっと流れるお星さま☆彡",
    "パパっと笑顔でおもてなし☆彡",
    "フラワーカノン",
  ];
  for (const skill of skills) {
    for (const gap of ["", " ", "　"]) {
      for (const lv of ["Lv", "Lv."]) {
        for (const n of ["1", "５"]) {
          samples.push(`${skill}${gap}${lv}${gap}${n}`);
        }
      }
    }
  }
  return [...new Set(samples)];
}

const standardBattleSkillsFixture = parse("tools/fixtures/standard-battle-skills.json");

const knownIdentityExceptions = new Map([
  ["スイレン(別バージョン)", {
    candidates: ["睡莲(六月新娘·其他版本)", "睡莲(泳装·其他版本)"],
    reason: "睡莲拥有多个同名为「別バージョン」的独立皮肤，需依赖 MasterCharacterID 区分",
  }],
  ["スイレン[別バージョン]", {
    candidates: ["睡莲(六月新娘·其他版本)", "睡莲(泳装·其他版本)"],
    reason: "睡莲拥有多个同名为「別バージョン」的独立皮肤，需依赖 MasterCharacterID 区分",
  }],
  ["スイレン別バージョン", {
    candidates: ["睡莲(六月新娘·其他版本)", "睡莲(泳装·其他版本)"],
    reason: "睡莲拥有多个同名为「別バージョン」的独立皮肤，需依赖 MasterCharacterID 区分",
  }],
]);

// Whitelist-only safe format normalization: converts only half/fullwidth brackets, colons and spaces,
// strictly preserving numbers, decimal points, signs (+/-), percents, ranges, HTML tags, and semantic punctuation.
function safeFormatSignature(text) {
  return text
    .replaceAll("（", "(").replaceAll("）", ")")
    .replaceAll("［", "[").replaceAll("］", "]")
    .replaceAll("：", ":").replaceAll("　", " ");
}

function safeLayoutSignature(text) {
  return safeFormatSignature(text)
    .replace(/<br\s*\/?>/giu, "\n")
    .replace(/[ \t\r\n]+/gu, "");
}

function classifyNormalizedCollisions(pairs, compactFn, knownMap = null) {
  const groups = new Map();
  for (const [rawKey, target] of pairs) {
    if (typeof target !== "string" || !target.trim()) continue;
    const norm = compactFn(rawKey.normalize("NFKC"));
    let set = groups.get(norm);
    if (!set) groups.set(norm, set = new Set());
    set.add(target);
  }
  const formatOnly = [];
  const layoutOnly = [];
  const knownExceptions = [];
  const unknownSemantic = [];
  for (const [norm, set] of groups) {
    if (set.size <= 1) continue;
    const candidates = [...set].sort();
    const known = knownMap?.get(norm);
    if (known) {
      const expected = [...known.candidates].sort();
      if (JSON.stringify(candidates) === JSON.stringify(expected)) {
        knownExceptions.push({ key: norm, candidates, reason: known.reason });
        continue;
      }
      unknownSemantic.push({ key: norm, candidates, reason: "已知例外候选集发生变化", expected });
      continue;
    }
    const formatSigs = new Set(candidates.map(safeFormatSignature));
    if (formatSigs.size === 1) {
      formatOnly.push(norm);
      continue;
    }
    const layoutSigs = new Set(candidates.map(safeLayoutSignature));
    if (layoutSigs.size === 1) {
      layoutOnly.push({ key: norm, candidates });
      continue;
    }
    unknownSemantic.push({ key: norm, candidates });
  }
  return {
    totalKeys: groups.size,
    totalCollisions: formatOnly.length + layoutOnly.length + knownExceptions.length + unknownSemantic.length,
    classA_formatOnly: formatOnly.length,
    classB_layoutOnly: layoutOnly.length,
    classC_knownIdentityExceptions: knownExceptions.length,
    classD_unknownSemantic: unknownSemantic.length,
    layoutSamples: layoutOnly.slice(0, 5),
    unknownSamples: unknownSemantic.slice(0, 10),
  };
}

export function evaluateBaseline({ extraCharacterPatterns = [], extraSkillKeys = [] } = {}) {
  const folders = loadFolders();
  let diskEntryCount = 0;
  let diskNameCount = 0;
  const rawNamesByIndex = [];
  const rawEntryKeysByIndex = [];
  const rawCharEntries = localeSchema.extractCharacterEntriesFromFiles(folders.characters.json);
  for (const { record: rawProfile } of rawCharEntries) {
    diskEntryCount += Object.keys(rawProfile.entries ?? {}).length;
    diskNameCount += (rawProfile.names ?? []).length;
    rawNamesByIndex.push(new Set(rawProfile.names ?? []));
    rawEntryKeysByIndex.push(new Set(Object.keys(rawProfile.entries ?? {})));
  }
  const { ns, catalog, metrics } = bootRuntime(folders, { extraCharacterPatterns });
  const charProfiles = catalog.characters;

  // Collect all unique keys across character JSONs
  const uniqueCharEntries = new Set();
  const uniqueCharAbilities = new Set();
  const uniqueCharNames = new Set();
  const skillDescriptions = new Set();
  const battleSkillRules = (folders.skills.json["battle-skill-templates.json"]?.battleSkills?.patterns ?? [])
    .map(([p]) => new RegExp(p, "u"));

  let rawEntryCount = 0, rawAbilityCount = 0, rawKeywordCount = 0, rawNameCount = 0, rawPatternCount = 0;
  for (const p of charProfiles) {
    for (const k of Object.keys(p.entries ?? {})) {
      rawEntryCount++;
      uniqueCharEntries.add(k);
      if (battleSkillRules.some(r => r.test(k))) skillDescriptions.add(k);
    }
    for (const row of p.abilities ?? []) {
      rawAbilityCount++;
      if (typeof row?.[0] === "string") uniqueCharAbilities.add(row[0]);
    }
    rawKeywordCount += Object.keys(p.keywords ?? {}).length;
    for (const n of p.names ?? []) {
      rawNameCount++;
      uniqueCharNames.add(n);
    }
    rawPatternCount += (p.patterns ?? []).length;
  }
  const akFile = folders.skills.json["ability-keywords.json"] ?? {};
  const akDerivedCharEntries = Object.create(null);
  for (const row of akFile.keywordDescriptions ?? []) {
    if (Array.isArray(row) && row[3] === "all" && typeof row[0] === "string" && typeof row[1] === "string") {
      akDerivedCharEntries[row[0]] = row[1].replace(/[【】]/gu, "");
    }
  }
  for (const [k, v] of Object.entries(akFile.keywordCharacterEntries ?? {})) akDerivedCharEntries[k] = v;
  const sharedEntrySources = [
    folders.ui.json["character-common.json"]?.characterEntries,
    folders.skills.json["battle-skill-templates.json"]?.battleSkills?.characterEntries,
    akDerivedCharEntries,
  ];
  let sharedEntryCount = 0;
  for (const map of sharedEntrySources) {
    for (const k of Object.keys(map ?? {})) {
      sharedEntryCount++;
      uniqueCharEntries.add(k);
      if (battleSkillRules.some(r => r.test(k))) skillDescriptions.add(k);
    }
  }
  const sharedFile = folders.skills.json["ability-shared.json"] ?? {};
  const sharedAbilitiesList = [...(sharedFile.sharedAbilities ?? [])];
  for (const group of sharedFile.sharedAbilityGroups ?? []) {
    if (typeof group?.ja !== "string" || typeof group?.zh !== "string" || !Array.isArray(group.values)) continue;
    for (const raw of group.values) {
      const params = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : { n: raw };
      const fill = (tpl) => tpl.replace(/\{([A-Za-z0-9_]+)\}/gu, (m, name) =>
        Object.hasOwn(params, name) ? String(params[name]) : m);
      sharedAbilitiesList.push(group.width !== undefined ? [fill(group.ja), fill(group.zh), group.width] : [fill(group.ja), fill(group.zh)]);
    }
  }
  for (const row of sharedAbilitiesList) {
    if (typeof row?.[0] === "string") uniqueCharAbilities.add(row[0]);
  }
  const sharedKeywordCount = Object.keys(folders.skills.json["ability-keywords.json"]?.keywords ?? {}).length;
  for (const row of standardBattleSkillsFixture) {
    skillDescriptions.add(row.ja);
    uniqueCharEntries.add(row.ja);
  }
  for (const k of extraSkillKeys) {
    skillDescriptions.add(k);
    uniqueCharEntries.add(k);
  }

  const patternSamples = buildLegacyPatternSamples();

  // Untranslated protection sentinels
  const protectedSentinels = {
    characterName: "未収録花騎士テスト",
    exclusiveEquip: "未収録キャラ専用の耳飾り",
    exclusiveEquipQty: "未収録キャラ専用の耳飾り x 1",
    skillDesc: "未収録キャラ専用スキル説明2.4倍",
    presentSource: "未収録キャラのキャラクエスト達成報酬",
    leveledMemory: "未収録メモリー(レベル50 解放段階4) x 1",
  };

  // Phase A: entityReady = false
  ns.state.entityReady = false;
  const charEntriesNotReady = {};
  for (const k of [...uniqueCharEntries].sort()) charEntriesNotReady[k] = ns.api.transform(k);
  const patternOutNotReady = {};
  for (const s of patternSamples) patternOutNotReady[s] = ns.api.transform(s);
  const skillsNotReady = {};
  for (const k of [...skillDescriptions].sort()) skillsNotReady[k] = ns.api.transform(k);

  // Phase B: entityReady = true (populate characterText with collected keys, otherEntityText with sentinels)
  ns.state.entityReady = true;
  ns.api.characterText.clear();
  ns.api.otherEntityText.clear();
  ns.api.battleSkillDescriptions.clear();
  for (const k of uniqueCharEntries) ns.api.characterText.add(ns.api.normalize(k));
  ns.api.otherEntityText.add(protectedSentinels.characterName);
  ns.api.otherEntityText.add(protectedSentinels.exclusiveEquip);
  ns.api.battleSkillDescriptions.add(protectedSentinels.skillDesc);

  const charEntriesReady = {};
  const charProfileReady = {};
  for (const k of [...uniqueCharEntries].sort()) {
    charEntriesReady[k] = ns.api.transform(k);
    charProfileReady[k] = ns.api.transformDetailed(k, false, true).output;
  }
  const abilitiesPlain = {};
  const abilitiesRich = {};
  for (const k of [...uniqueCharAbilities].sort()) {
    abilitiesPlain[k] = ns.api.transform(k);
    abilitiesRich[k] = ns.api.translateRichText(k, undefined, true);
  }
  const namesOut = {};
  for (const n of [...uniqueCharNames].sort()) {
    namesOut[n] = [
      ns.api.transform(n),
      ns.api.transform("★6" + n),
      ns.api.transform("★6" + n + "×2"),
    ];
  }
  const patternOutReady = {};
  for (const s of patternSamples) patternOutReady[s] = ns.api.transform(s);
  const skillsReady = {};
  for (const k of [...skillDescriptions].sort()) {
    skillsReady[k] = {
      transform: ns.api.transform(k),
      skillDesc: ns.api.translateBattleSkillDescription(k) ?? null,
    };
  }
  const skillFieldChecks = {
    flowerCanon: ns.api.translateBattleSkillField("フラワーカノン", { description: false }) ?? null,
    flowerCanonLv5: ns.api.translateBattleSkillField("フラワーカノン Lv.5", { description: false }) ?? null,
    flowerCanonTransformLv5: ns.api.transform("フラワーカノン Lv.5"),
    stellaSkillLv5: ns.api.transform("キラッと輝きお星さま☆彡 Lv.5"),
    unlockLv10: ns.api.transform("レベル10以上"),
    unlockLv30: ns.api.transform("レベル30以上"),
    unlockEvolved: ns.api.transform("進化済み"),
    unlockBloomed: ns.api.transform("開花済み"),
  };

  // Present source & item & equipment & protected sentinel checks
  const presentChecks = {};
  for (const s of [
    "クコのキャラクエスト達成報酬",
    "クコ(イースター)のキャラクエスト達成報酬",
    protectedSentinels.presentSource,
    "「トライサンボン」発見者報酬",
    "花のお礼・18番目 達成報酬",
    "花への感謝 その18 達成報酬",
    "花への感謝　その18 達成報酬",
    "花への感謝18 達成報酬",
    "ログインボーナス694日目",
  ]) {
    presentChecks[s] = ns.api.translatePresentSource(s);
  }
  const sentinelChecks = {
    characterName: ns.api.transform(protectedSentinels.characterName),
    exclusiveEquip: ns.api.transform(protectedSentinels.exclusiveEquip),
    exclusiveEquipQty: ns.api.transform(protectedSentinels.exclusiveEquipQty),
    skillDesc: ns.api.transform(protectedSentinels.skillDesc),
    leveledMemory: ns.api.transform(protectedSentinels.leveledMemory),
    localizedExclusiveEquipQty: ns.api.transform("誠実なイースターの耳飾り x 1"),
    localizedLeveledMemory: ns.api.transform("歌声は風に乗って(レベル50 解放段階4) x 1"),
  };

  // Independent standard battle skill verification (131 fixture items + uncollected-only vs shared protection)
  const fixtureSkillChecks = {
    totalFixtureCount: standardBattleSkillsFixture.length,
    uniqueFixtureCount: new Set(standardBattleSkillsFixture.map(r => r.ja)).size,
    legacyDiffCount: standardBattleSkillsFixture.filter(r => typeof r.legacyZh === "string").length,
    preReadyNonVerbatim: 0,
    readyTransformMismatches: 0,
    readySkillDescMismatches: 0,
    numberMismatches: 0,
    tagMismatches: 0,
    uncollectedOnlyProtected: false,
    sharedSkillTranslated: false,
  };
  for (const row of standardBattleSkillsFixture) {
    if (skillsNotReady[row.ja] !== row.ja) fixtureSkillChecks.preReadyNonVerbatim++;
    const r = skillsReady[row.ja];
    if (r?.transform !== row.zh) fixtureSkillChecks.readyTransformMismatches++;
    if (r?.skillDesc !== row.zh) fixtureSkillChecks.readySkillDescMismatches++;
    if (ns.api.numbers(row.ja) !== ns.api.numbers(row.zh)) fixtureSkillChecks.numberMismatches++;
    if (!ns.api.sameTags(row.ja, row.zh)) fixtureSkillChecks.tagMismatches++;
  }
  {
    const uncollectedSkill = "敵単体に9.9倍のダメージを与える";
    const sharedSkill = "敵単体に2.4倍のダメージを与える";
    ns.api.battleSkillDescriptions.add(uncollectedSkill);
    ns.api.battleSkillDescriptions.add(sharedSkill);
    ns.api.characterText.add(sharedSkill);
    fixtureSkillChecks.uncollectedOnlyProtected =
      ns.api.transform(uncollectedSkill) === uncollectedSkill &&
      ns.api.translateBattleSkillDescription(uncollectedSkill) === undefined;
    fixtureSkillChecks.sharedSkillTranslated =
      ns.api.transform(sharedSkill) === "对敌方单体造成2.4倍伤害" &&
      ns.api.translateBattleSkillDescription(sharedSkill) === "对敌方单体造成2.4倍伤害";
    ns.api.battleSkillDescriptions.delete(uncollectedSkill);
    ns.api.battleSkillDescriptions.delete(sharedSkill);
  }

  // Keywords exact map (keys + alias arrays + order)
  const keywordsMap = Object.fromEntries(
    Object.entries(ns.state.catalog.character.keywords)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([k, arr]) => [k, [...arr]])
  );

  // 4-way Normalization Conflict Audit (A: format-only, B: layout-only, C: known identity exceptions, D: unknown semantic)
  const uiItemPairs = Object.entries({ ...ns.state.catalog.ui.materialEntries, ...ns.state.catalog.ui.giftEntries });
  const globalCharEntryPairs = [
    ...Object.entries(folders.ui.json["character-common.json"]?.characterEntries ?? {}),
    ...Object.entries(folders.skills.json["battle-skill-templates.json"]?.battleSkills?.characterEntries ?? {}),
  ];
  const derivedGlobalSuffixes = new Map();
  for (let idx = 0; idx < charProfiles.length; idx++) {
    const p = charProfiles[idx];
    const rawKeys = rawEntryKeysByIndex[idx] ?? new Set();
    const variant = typeof p.variant === "string" ? p.variant : "";
    const suffixKeys = variant
      ? new Set([variant, `(${variant})`, `（${variant}）`, `[${variant}]`, `［${variant}］`])
      : null;
    for (const [key, value] of Object.entries(p.entries ?? {})) {
      if (suffixKeys?.has(key) && !rawKeys.has(key)) {
        let vals = derivedGlobalSuffixes.get(key);
        if (!vals) derivedGlobalSuffixes.set(key, vals = new Set());
        vals.add(value);
      } else {
        globalCharEntryPairs.push([key, value]);
      }
    }
  }
  const existingGlobalKeys = new Map(globalCharEntryPairs);
  for (const [key, vals] of derivedGlobalSuffixes) {
    if (vals.size !== 1) continue;
    const [onlyVal] = vals;
    if (existingGlobalKeys.has(key) && existingGlobalKeys.get(key) !== onlyVal) continue;
    globalCharEntryPairs.push([key, onlyVal]);
  }
  const charEntryPairs = globalCharEntryPairs;
  const charNamePairs = charProfiles.flatMap(p => (p.names ?? []).map(n => [n, p.displayName]));
  const uiNormBlocked = new Set(ns.state.catalog.ui.normalizedBlocklist ?? []);
  const uiEntryPairs = Object.entries(ns.state.catalog.ui.entries)
    .filter(([k]) => !ns.api.tags(k).length && k.length >= 2 && !uiNormBlocked.has(ns.api.compact(k.normalize("NFKC"))));

  const conflictAudit = {
    uiNormalizedEntries: classifyNormalizedCollisions(uiEntryPairs, ns.api.compact),
    uiNormalizedItems: classifyNormalizedCollisions(uiItemPairs, ns.api.compact),
    characterNormalizedEntries: classifyNormalizedCollisions(charEntryPairs, ns.api.compact),
    characterNameLabels: classifyNormalizedCollisions(charNamePairs, ns.api.compact, knownIdentityExceptions),
    normalizedBlocklistCount: uiNormBlocked.size,
  };

  // Phase 4 Auto-Derived Alias Incremental Audit (owner uniqueness, sentinel safety, idempotency)
  const allBaseNames = new Set(charProfiles.map(p => p.baseName));
  let derivedAliasCount = 0;
  let derivedOwnerMismatches = 0;
  let derivedBaseNameOverlaps = 0;
  let idempotencyFailures = 0;
  for (let idx = 0; idx < charProfiles.length; idx++) {
    const p = charProfiles[idx];
    const rawSet = rawNamesByIndex[idx] ?? new Set();
    for (const name of p.names ?? []) {
      if (rawSet.has(name)) continue;
      derivedAliasCount++;
      const normKey = ns.api.compact(name.normalize("NFKC"));
      const mapped = ns.state.catalog.character.nameLabels.get(normKey);
      if (mapped !== p.displayName && !knownIdentityExceptions.has(normKey)) {
        derivedOwnerMismatches++;
      }
      if (p.variant && allBaseNames.has(name)) derivedBaseNameOverlaps++;
    }
    const snapNames = [...(p.names ?? [])];
    const snapEntries = { ...(p.entries ?? {}) };
    ns.api.expandCharacterProfile(p);
    if (JSON.stringify(p.names) !== JSON.stringify(snapNames) ||
        JSON.stringify(p.entries) !== JSON.stringify(snapEntries)) {
      idempotencyFailures++;
    }
  }
  const aliasAudit = {
    derivedAliasCount,
    derivedOwnerMismatches,
    derivedBaseNameOverlaps,
    idempotencyFailures,
    sentinelUntranslatedAfterExpand: ns.api.resolveCharacterName(protectedSentinels.characterName) === undefined,
  };

  // Benchmark 1,000 miss lookups
  const missInputs = Array.from({ length: 1000 }, (_, i) => `未収録ランダムテキスト番号${i}テスト`);
  const tm0 = performance.now();
  for (const s of missInputs) ns.api.transform(s);
  const miss1000Ms = +(performance.now() - tm0).toFixed(2);

  return {
    inventory: {
      characterFiles: charProfiles.length,
      diskEntryCount,
      rawEntryCount,
      sharedEntryCount,
      uniqueCharEntries: uniqueCharEntries.size,
      rawAbilityCount,
      sharedAbilityCount: sharedAbilitiesList.length,
      uniqueCharAbilities: uniqueCharAbilities.size,
      rawKeywordCount,
      sharedKeywordCount,
      uniqueKeywords: Object.keys(keywordsMap).length,
      diskNameCount,
      rawNameCount,
      uniqueCharNames: uniqueCharNames.size,
      rawPatternCount,
      uiPatternCount: catalog.ui.patterns.length,
      itemPatternCount: (catalog.ui.itemPatterns ?? []).length,
      equipmentLevelBaseCount: Object.keys(catalog.ui.equipmentLevelBases ?? {}).length,
      richEntriesCount: ns.state.catalog.richEntries.size,
      patternSamplesCount: patternSamples.length,
    },
    fixtureSkillChecks,
    conflictAudit,
    aliasAudit,
    performance: { ...metrics, miss1000Ms },
    outputs: {
      charEntriesNotReady,
      charEntriesReady,
      charProfileReady,
      abilitiesPlain,
      abilitiesRich,
      namesOut,
      patternOutNotReady,
      patternOutReady,
      skillsNotReady,
      skillsReady,
      skillFieldChecks,
      presentChecks,
      sentinelChecks,
      keywordsMap,
    },
  };
}

function diffRecords(baseObj, currObj, maxSamples = 15) {
  const keys = new Set([...Object.keys(baseObj), ...Object.keys(currObj)]);
  const changed = [];
  const added = [];
  for (const k of keys) {
    if (!Object.hasOwn(baseObj, k)) {
      added.push({ key: k, after: currObj[k] });
      continue;
    }
    const a = JSON.stringify(baseObj[k]);
    const b = JSON.stringify(currObj[k]);
    if (a !== b) {
      changed.push({ key: k, before: baseObj[k], after: currObj[k] });
    }
  }
  return {
    count: changed.length,
    addedCount: added.length,
    samples: changed.slice(0, maxSamples),
    addedSamples: added.slice(0, maxSamples),
  };
}

function digest(obj) {
  return createHash("sha256").update(JSON.stringify(obj)).digest("hex").slice(0, 12);
}

// Minimum corpus thresholds (updated in 3B after removing 1,923 verbatim-reconstructible multiline abilities).
const sections = {
  charEntriesNotReady: [20108, "uniqueCharEntries"],
  charEntriesReady: [20108, "uniqueCharEntries"],
  charProfileReady: [20108, "uniqueCharEntries"],
  abilitiesPlain: [3200, "uniqueCharAbilities"],
  abilitiesRich: [3200, "uniqueCharAbilities"],
  namesOut: [4243, "uniqueCharNames"],
  patternOutNotReady: [456, "patternSamplesCount"],
  patternOutReady: [456, "patternSamplesCount"],
  keywordsMap: [214, "uniqueKeywords"],
  skillFieldChecks: [8], presentChecks: [6], sentinelChecks: [7],
  skillsReady: [131], skillsNotReady: [131],
};

function checkCoverage({ outputs, inventory }) {
  const fixtureKeys = standardBattleSkillsFixture.map(row => row.ja).sort();
  for (const [name, [minimum, metric]] of Object.entries(sections)) {
    const values = outputs?.[name];
    assert.ok(values && typeof values === "object" && !Array.isArray(values), "缺少有效测试分区 " + name);
    const keys = Object.keys(values);
    assert.ok(keys.length >= minimum, name + " 样本不足，至少需要 " + minimum);
    if (metric) assert.equal(keys.length, inventory?.[metric], name + " 与 inventory 不符");
    if (name === "skillsReady" || name === "skillsNotReady") {
      assert.deepEqual(keys.sort(), fixtureKeys, name + " 技能原文集合与 fixture 不一致");
    }
  }
  for (const name of ["charEntriesNotReady", "charEntriesReady", "charProfileReady"]) {
    for (const key of fixtureKeys) assert.ok(Object.hasOwn(outputs[name], key), name + " 缺少 " + key);
  }
}

// Verify historical values before replacing only the explicitly approved differences.
// diffRecords still checks every key, including profile output and both readiness states.
function applyPhase0Expectations(outputs) {
  let changed = 0;
  for (const { ja, zh, legacyZh } of standardBattleSkillsFixture) {
    const old = legacyZh ?? zh;
    assert.deepEqual(outputs.skillsReady[ja], { transform: old, skillDesc: zh }, "历史技能不一致 " + ja);
    for (const name of ["skillsNotReady", "charEntriesNotReady", "charEntriesReady", "charProfileReady"]) {
      assert.equal(outputs[name][ja], old, name + " 历史译文不一致 " + ja);
    }
    if (old !== zh) changed++;
    outputs.skillsNotReady[ja] = outputs.charEntriesNotReady[ja] = ja;
    outputs.skillsReady[ja].transform = outputs.charEntriesReady[ja] = outputs.charProfileReady[ja] = zh;
  }
  assert.equal(changed, 34, "Phase 0 应有 34 条技能措辞变化");
  return changed;
}

function checkCurrent(current) {
  checkCoverage(current);
  const sc = current.fixtureSkillChecks;
  assert.equal(sc.totalFixtureCount, 131);
  assert.equal(sc.uniqueFixtureCount, 131);
  assert.equal(sc.legacyDiffCount, 34);
  assert.equal(sc.preReadyNonVerbatim, 0);
  assert.equal(sc.readyTransformMismatches, 0);
  assert.equal(sc.readySkillDescMismatches, 0);
  assert.equal(sc.numberMismatches, 0);
  assert.equal(sc.tagMismatches, 0);
  assert.equal(sc.uncollectedOnlyProtected, true);
  assert.equal(sc.sharedSkillTranslated, true);
  assert.equal(Object.keys(current.outputs.skillsReady).length, 131);
  assert.equal(Object.keys(current.outputs.skillsNotReady).length, 131);

  assert.equal(current.aliasAudit.derivedOwnerMismatches, 0);
  assert.equal(current.aliasAudit.derivedBaseNameOverlaps, 0);
  assert.equal(current.aliasAudit.idempotencyFailures, 0);
  assert.equal(current.aliasAudit.sentinelUntranslatedAfterExpand, true);
  for (const [name, audit] of Object.entries(current.conflictAudit)) {
    if (typeof audit === "object") assert.equal(audit.classD_unknownSemantic, 0,
      name + " 存在未分类语义冲突 " + JSON.stringify(audit.unknownSamples));
  }
  assert.equal(safeFormatSignature("攻击力：30%"), safeFormatSignature("攻击力:30%"));
  for (const pair of [["+20%", "-20%"], ["1.5", "15"], ["30%", "30"], ["<b>攻击</b>", "攻击"]]) {
    assert.notEqual(safeLayoutSignature(pair[0]), safeLayoutSignature(pair[1]));
  }

  assert.equal(current.outputs.sentinelChecks.characterName, "未収録花騎士テスト");
  assert.equal(current.outputs.sentinelChecks.exclusiveEquip, "未収録キャラ専用の耳飾り");
  assert.equal(current.outputs.sentinelChecks.exclusiveEquipQty, "未収録キャラ専用の耳飾り x 1");
  assert.equal(current.outputs.sentinelChecks.skillDesc, "未収録キャラ専用スキル説明2.4倍");
  assert.equal(current.outputs.sentinelChecks.localizedExclusiveEquipQty, "真诚复活节的耳饰 x 1");
  assert.equal(current.outputs.sentinelChecks.localizedLeveledMemory, "歌声乘风而去（等级50 解放阶段4） x 1");
  assert.equal(current.outputs.skillFieldChecks.flowerCanon, "花炮");
  assert.equal(current.outputs.skillFieldChecks.flowerCanonLv5, "花炮 Lv.5");
  assert.equal(current.outputs.skillFieldChecks.flowerCanonTransformLv5, "花炮 Lv.5");
  assert.equal(current.outputs.skillFieldChecks.stellaSkillLv5, "闪闪发光的小星星☆彡 Lv.5");
  assert.equal(current.outputs.skillFieldChecks.unlockLv10, "等级达到 10");
  assert.equal(current.outputs.skillFieldChecks.unlockLv30, "等级达到 30");
  assert.equal(current.outputs.presentChecks["クコのキャラクエスト達成報酬"], "枸杞的角色任务达成奖励");
  assert.equal(current.outputs.presentChecks["未収録キャラのキャラクエスト達成報酬"], "未収録キャラのキャラクエスト達成報酬");
  assert.equal(current.outputs.presentChecks["花への感謝 その18 達成報酬"], "花之谢意·第 18 项 达成奖励");
  assert.equal(current.outputs.presentChecks["花への感謝　その18 達成報酬"], "花之谢意·第 18 项 达成奖励");
  assert.equal(current.outputs.presentChecks["花への感謝18 達成報酬"], "花之谢意·第 18 项 达成奖励");
}

// CLI entrypoint
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const saveIdx = args.indexOf("--save");
  const compareIdx = args.indexOf("--compare");
  const extraPatternsIdx = args.indexOf("--extra-patterns");
  const allowSkillUnification = args.includes("--allow-skill-unification");

  for (const idx of [saveIdx, compareIdx, extraPatternsIdx]) {
    if (idx >= 0) assert.ok(args[idx + 1] && !args[idx + 1].startsWith("--"), args[idx] + " 缺少路径");
  }
  assert.ok(saveIdx < 0 || compareIdx < 0, "--save 和 --compare 不能同时使用");
  assert.ok(!allowSkillUnification || compareIdx >= 0, "技能统一模式需要 --compare 指定 Phase 0 基线");
  let extraCharacterPatterns = [];
  if (extraPatternsIdx !== -1 && args[extraPatternsIdx + 1]) {
    const raw = JSON.parse(readFileSync(args[extraPatternsIdx + 1], "utf8"));
    extraCharacterPatterns = raw.flatMap(entry => entry.patterns ?? []);
  }

  let baselineForCompare = null;
  if (compareIdx !== -1 && args[compareIdx + 1]) {
    baselineForCompare = JSON.parse(readFileSync(args[compareIdx + 1], "utf8"));
  }
  if (compareIdx >= 0) checkCoverage(baselineForCompare);
  const current = evaluateBaseline({ extraCharacterPatterns });
  checkCurrent(current);

  if (saveIdx !== -1 && args[saveIdx + 1]) {
    writeFileSync(args[saveIdx + 1], JSON.stringify(current));
    console.log("SAVED BASELINE:", args[saveIdx + 1]);
    console.log(JSON.stringify({
      inventory: current.inventory,
      conflictAudit: current.conflictAudit,
      performance: current.performance,
      digests: Object.fromEntries(Object.entries(current.outputs).map(([k, v]) => [k, digest(v)])),
    }, null, 2));
    process.exit(0);
  }

  if (baselineForCompare) {
    const baseline = baselineForCompare;
    const report = {};
    let totalDiffs = 0;
    let totalAdded = 0;
    const expectedSkillUnificationCount = allowSkillUnification ? applyPhase0Expectations(baseline.outputs) : 0;
    for (const section of Object.keys(baseline.outputs)) {
      const baseSec = baseline.outputs[section];
      const currSec = current.outputs[section];
      assert.ok(currSec, "未知基线分区 " + section);
      const d = diffRecords(baseSec, currSec);
      report[section] = d;
      totalDiffs += d.count;
      totalAdded += d.addedCount;
    }
    console.log(JSON.stringify({
      inventoryBefore: baseline.inventory,
      inventoryAfter: current.inventory,
      fixtureSkillChecks: current.fixtureSkillChecks,
      conflictAudit: current.conflictAudit,
      aliasAudit: current.aliasAudit,
      performanceBefore: baseline.performance,
      performanceAfter: current.performance,
      totalDiffs,
      totalAdded,
      ...(allowSkillUnification ? {
        skillUnification: {
          totalStandardSkillsVerified: standardBattleSkillsFixture.length,
          unifiedToTemplateWording: expectedSkillUnificationCount,
          templateMismatches: current.fixtureSkillChecks.readyTransformMismatches + current.fixtureSkillChecks.readySkillDescMismatches,
          preReadyMixedCount: current.fixtureSkillChecks.preReadyNonVerbatim,
        },
      } : {}),
      sectionsWithDiffs: Object.fromEntries(Object.entries(report).filter(([, d]) => d.count > 0)),
      sectionsWithAdditions: Object.fromEntries(Object.entries(report).filter(([, d]) => d.addedCount > 0)
        .map(([k, d]) => [k, { addedCount: d.addedCount, samples: d.addedSamples.slice(0, 5) }])),
    }, null, 2));
    if (totalDiffs > 0) process.exit(1);
    console.log("OK: 0 regressions vs Phase 0 baseline" + (allowSkillUnification ? ` (${standardBattleSkillsFixture.length} standard battle skills verified: 0 pre-ready mixing, ${expectedSkillUnificationCount} unified onto templates).` : "."));
    process.exit(0);
  }

  console.log("OK: Migration baseline self-test passed (131 skills, conflict & alias audits verified).");
  console.log(JSON.stringify({
    inventory: current.inventory,
    fixtureSkillChecks: current.fixtureSkillChecks,
    conflictAudit: current.conflictAudit,
    aliasAudit: current.aliasAudit,
    performance: current.performance,
    digests: Object.fromEntries(Object.entries(current.outputs).map(([k, v]) => [k, digest(v)])),
  }, null, 2));
}
