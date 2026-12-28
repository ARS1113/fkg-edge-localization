import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { lintStories } from "./lint-stories.mjs";
import { storyMetaFiles } from "./story-speakers.mjs";

const require = createRequire(import.meta.url);
const localeSchema = require("../src/shared/locale-schema.js");
const v2CharacterTopKeys = new Set(["schemaVersion", "samePersonId", "baseName", "variants"]);
const v2VoiceTopKeys = new Set(["schemaVersion", "samePersonId", "baseName", "variants"]);
const bundleVoiceTopKeys = new Set(["schemaVersion", "bundle", "voices"]);
const bundleCharTopKeys = new Set(["schemaVersion", "bundle", "characters"]);

const root = fileURLToPath(new URL("../locales/zh-CN/", import.meta.url));
const errors = [];
const warnings = [];
const exact = new Map();
const voiceResources = new Set();
const characterProfiles = new Map();
const aliases = new Map();
const normalized = value => value.normalize("NFKC").replace(/\s/gu, "");
const markup = value => (value.match(/<\/?[A-Za-z][^<>]*>/gu) ?? []).join("\n");
const numbers = value => (value.replace(/<\/?[A-Za-z][^<>]*>/gu, "").normalize("NFKC").match(/\d+(?:[.,]\d+)*/gu) ?? []).join("|");
const sortedNumbers = value => (value.replace(/<\/?[A-Za-z][^<>]*>/gu, "").normalize("NFKC").match(/\d+(?:[.,]\d+)*/gu) ?? []).sort().join("|");
const normalizeAbilityRow = row => (Array.isArray(row) && row.length === 3 && row[2] === null ? [row[0], row[1]] : row);
const placeholders = value => (value.match(/\{\d+\}/gu) ?? []).sort().join(",");
let files = 0;
let blocklist = [];
let menuInterfaceExceptions = null;
let menusData = null;
let interfaceEntries = null;

function duplicateJsonKeys(raw, file) {
  const tokens = raw.match(/"(?:\\[\s\S]|[^"\\])*"|[{}\[\]:,]|-?\d+(?:\.\d+)?(?:e[+-]?\d+)?|true|false|null/gi) ?? [];
  let i = 0;
  function value(path) {
    const token = tokens[i++];
    if (token === "{") {
      const keys = new Set();
      while (tokens[i] !== "}") {
        const key = JSON.parse(tokens[i++]);
        if (keys.has(key)) errors.push(file + "." + [...path,key].join(".") + " 重复 JSON 属性");
        keys.add(key);
        i++;
        value([...path,key]);
        if (tokens[i] === ",") i++;
      }
      i++;
    } else if (token === "[") {
      let index = 0;
      while (tokens[i] !== "]") {
        value([...path,index++]);
        if (tokens[i] === ",") i++;
      }
      i++;
    }
  }
  value([]);
}

function register(scope, source, target, file) {
  const key = scope + "\0" + source;
  if (exact.has(key)) errors.push(scope + " 重复原文 " + JSON.stringify(source) + " " + exact.get(key) + " / " + file);
  else exact.set(key,file);
  if (typeof target !== "string" || !target.trim()) {
    errors.push(scope + " 译文为空或无效 " + file);
    return;
  }
  if (placeholders(source) !== placeholders(target) || markup(source) !== markup(target) || numbers(source) !== numbers(target)) {
    const diagnostic = scope + " 数值、占位符或 HTML 标签存在差异 " + file + " " + JSON.stringify(source).slice(0,130);
    if (scope === "htmlEntries" || scope.startsWith("scope.")) errors.push(diagnostic);
    else warnings.push(diagnostic);
  }
  if (scope !== "entries" || source.length < 2 || markup(source)) return;
  const alias = normalized(source);
  if (!aliases.has(alias)) aliases.set(alias, new Set());
  aliases.get(alias).add(target);
}

function pattern(row, field, file) {
  if (!Array.isArray(row) || typeof row[0] !== "string" || typeof row[1] !== "string") {
    errors.push(field + " 正则条目无效 " + file);
    return;
  }
  try { new RegExp(row[0],"u"); }
  catch (error) {
    errors.push(field + " 正则无效 " + file + " " + error.message);
  }
  if (row[2] !== undefined && (!Array.isArray(row[2]) || !row[2].every(value => Number.isInteger(value) && value > 0))) {
    errors.push(field + " 字面捕获编号无效 " + file);
  }
  if (field === "patterns" || field === "htmlPatterns") {
    const key = field + "\0" + row[0];
    if (exact.has(key)) errors.push(field + " 重复正则 " + row[0] + " " + exact.get(key) + " / " + file);
    else exact.set(key,file);
  }
}

for (const retired of ["character story", "main and event story", "story-meta/story-paths.json", "story-meta/speakers",
  "ui and others/character-menu.json", "ui and others/equipment-menu.json", "ui and others/additional-menus.json", "ui and others/general-menus.json"]) {
  if (existsSync(join(root, retired))) {
    errors.push("禁止保留已退役的旧剧情资源: " + retired);
  }
}

const itemMaterialRecords = [];
for (const directory of ["ui and others","stages","items","equipment","garden","archive","story-meta","flower-memory","skills","characters","voice-subtitles"]) {
  const folder = join(root,directory);
  const jsonFiles = directory === "story-meta" ? storyMetaFiles(folder) : readdirSync(folder).filter(name => name.endsWith(".json")).sort();
  for (const file of jsonFiles) {
    const relative = directory + "/" + file;
    const bytes = readFileSync(join(root,relative),"utf8").replace(/^\uFEFF/u,"");
    let data;
    try {
      data = JSON.parse(bytes);
      duplicateJsonKeys(bytes,relative);
      if (!data || Array.isArray(data) || typeof data !== "object") throw new Error("需要 JSON 对象");
    } catch (error) {
      errors.push(relative + " " + error.message);
      continue;
    }
    files++;
    if (Object.hasOwn(data, "storySpeakers") || Object.hasOwn(data, "storySpeakerGroups")) {
      errors.push(relative + " 禁止保留已退役的旧 storySpeakers / storySpeakerGroups 映射（说话人请维护在 stories/ JSON 内）");
    }
    if (directory === "characters") {
      const parsedChars = localeSchema.extractCharacterEntriesFromFile(data, relative);
      if (!parsedChars.valid) {
        errors.push(relative + " 角色词库格式无效");
        continue;
      }
      if (parsedChars.kind !== "v2") {
        errors.push(relative + " 维护目录禁止新增或保留非 v2 角色文件（须使用 schemaVersion: 2 + variants[]）");
        continue;
      }
      const extraKeys = Object.keys(data).filter(k => !v2CharacterTopKeys.has(k));
      if (extraKeys.length) errors.push(relative + " v2 角色文件包含未允许顶层字段 " + extraKeys.join(", "));
      for (const item of parsedChars.entries) {
        const profile = item.record;
        const label = item.label;
        characterProfiles.set(label, profile);
        const scope = label + ".";
        for (const field of ["entries", "materialEntries", "equipmentLevelBases", "htmlEntries", "bookProfileEntries", "giftEntries", "gardenItemEntries", "bonusStageEntries", "loginBonusEntries", "skinNames"]) {
          for (const [source, target] of Object.entries(profile[field] ?? {})) register(scope + field, source, target, label);
        }
        for (const field of ["patterns", "itemPatterns", "htmlPatterns", "itemRichPatterns", "missionPatterns", "whalePatterns"]) {
          for (const row of profile[field] ?? []) pattern(row, scope + field, label);
        }
      }
      continue;
    }
    if (directory === "voice-subtitles") {
      const nonempty = value => typeof value === "string" && value.trim().length > 0;
      const parsedVoices = localeSchema.extractVoiceEntriesFromFile(data, relative);
      if (!parsedVoices.valid) {
        errors.push(relative + " 字幕词库格式无效");
        continue;
      }
      if (parsedVoices.kind !== "v2") {
        errors.push(relative + " 维护目录禁止新增或保留非 v2 字幕文件（须使用 schemaVersion: 2 + variants[]）");
        continue;
      }
      const extraKeys = Object.keys(data).filter(k => !v2VoiceTopKeys.has(k));
      if (extraKeys.length) errors.push(relative + " v2 字幕文件包含未允许顶层字段 " + extraKeys.join(", "));
      for (const item of parsedVoices.entries) {
        const key = item.resource;
        const validLine = [item.ja, item.zhCN, item.source].every(nonempty);
        if (!localeSchema.VOICE_RESOURCE_PATTERN.test(key) || !validLine) {
          errors.push(item.label + " 字幕条目无效 " + key);
        }
        if (voiceResources.has(key)) errors.push(item.label + " 语音资源重复 " + key);
        voiceResources.add(key);
      }
      continue;
    }
    if (data.normalizedBlocklist) blocklist = data.normalizedBlocklist;
    if (data.menuInterfaceExceptions) menuInterfaceExceptions = data.menuInterfaceExceptions;
    if (relative === "ui and others/interface.json") interfaceEntries = data.entries ?? {};
    if (relative === "ui and others/menus.json") {
      menusData = data;
      const expectedSections = ["character", "equipment", "additional", "general"];
      const actualSections = Object.keys(data);
      for (const sec of expectedSections) {
        if (!data[sec] || typeof data[sec] !== "object" || Array.isArray(data[sec])) {
          errors.push("ui and others/menus.json 缺少有效分区 " + sec);
        }
      }
      for (const sec of actualSections) {
        if (!expectedSections.includes(sec)) errors.push("ui and others/menus.json 包含未知顶层分区 " + sec);
      }
      const general = data.general ?? {};
      for (const [source, target] of Object.entries(general.entries ?? {})) register("entries", source, target, relative);
      for (const [area, terms] of Object.entries(general.scopedEntries ?? {})) {
        for (const [source, target] of Object.entries(terms ?? {})) register("scope." + area, source, target, relative);
      }
      for (const row of general.patterns ?? []) pattern(row, "patterns", relative);
      continue;
    }
    const scope = directory === "characters" ? relative + "." : "";
    for (const field of ["entries","materialEntries","equipmentLevelBases","htmlEntries","bookProfileEntries","giftEntries","gardenItemEntries","bonusStageEntries","loginBonusEntries","skinNames"]) {
      for (const [source,target] of Object.entries(data[field] ?? {})) register(scope + field,source,target,relative);
    }
    if (directory === "items" && data.materialEntries && typeof data.materialEntries === "object") {
      for (const [source, target] of Object.entries(data.materialEntries)) {
        itemMaterialRecords.push([relative, source, target]);
      }
    }
    if (data.equipmentLevelBases) {
      for (const base of Object.keys(data.equipmentLevelBases)) {
        if (Object.hasOwn(data.materialEntries ?? {}, base)) {
          errors.push(relative + " equipmentLevelBases 与 materialEntries 重复定义基础装备 " + JSON.stringify(base));
        }
        for (let lvl = 1; lvl <= 10; lvl++) {
          const enhanced = `${base}+${lvl}`;
          if (Object.hasOwn(data.materialEntries ?? {}, enhanced)) {
            errors.push(relative + " 重复收录可由 equipmentLevelBases 派生的强化装备 " + JSON.stringify(enhanced));
          }
        }
      }
    }
    if (data.equipmentSeriesBases) {
      const seriesParts = [["指輪", "戒指"], ["腕輪", "手镯"], ["首飾り", "项链"], ["耳飾り", "耳饰"]];
      const validPartNames = new Set(seriesParts.map(([p]) => p));
      for (const [baseJa, spec] of Object.entries(data.equipmentSeriesBases)) {
        const isStr = typeof spec === "string" && spec.trim().length > 0;
        const isTuple = Array.isArray(spec) && spec.length === 2 && typeof spec[0] === "string" && spec[0].trim().length > 0 &&
          Array.isArray(spec[1]) && spec[1].length > 0 && spec[1].every(p => validPartNames.has(p)) && new Set(spec[1]).size === spec[1].length;
        if (!baseJa.trim() || (!isStr && !isTuple)) {
          errors.push(relative + " equipmentSeriesBases 格式无效 " + JSON.stringify(baseJa));
          continue;
        }
        const baseZh = isStr ? spec : spec[0];
        const allowed = isTuple ? new Set(spec[1]) : null;
        for (const [partJa, partZh] of seriesParts) {
          if (allowed && !allowed.has(partJa)) continue;
          const fullJa = baseJa + partJa;
          const fullZh = baseZh + partZh;
          if (Object.hasOwn(data.materialEntries ?? {}, fullJa)) {
            errors.push(relative + " equipmentSeriesBases 与 materialEntries 重复定义系列装备 " + JSON.stringify(fullJa));
          }
          register(scope + "materialEntries", fullJa, fullZh, relative);
        }
      }
    }
    for (const [area,terms] of Object.entries(data.scopedEntries ?? {})) {
      for (const [source,target] of Object.entries(terms)) register("scope." + area,source,target,relative);
    }
    for (const [area, groups] of Object.entries(data.scopedEntryGroups ?? {})) {
      if (!Array.isArray(groups) || !groups.length) {
        errors.push("scopedEntryGroups 格式无效 " + relative + " " + area);
        continue;
      }
      for (const group of groups) {
        if (typeof group?.ja !== "string" || !group.ja.trim() || typeof group?.zh !== "string" || !group.zh.trim() ||
            !Array.isArray(group.values) || !group.values.length) {
          errors.push("scopedEntryGroups 分组格式无效 " + relative + " " + area);
          continue;
        }
        for (const raw of group.values) {
          const params = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : { n: raw };
          const fill = (tpl) => tpl.replace(/\{([A-Za-z0-9_]+)\}/gu, (m, name) =>
            Object.hasOwn(params, name) ? String(params[name]) : m);
          const source = fill(group.ja);
          const target = fill(group.zh);
          if (/\{[A-Za-z_][A-Za-z0-9_]*\}/u.test(source) || /\{[A-Za-z_][A-Za-z0-9_]*\}/u.test(target)) {
            errors.push("scopedEntryGroups 存在未替换命名占位符 " + relative + " " + area + " " + JSON.stringify(source));
            continue;
          }
          register("scope." + area, source, target, relative);
        }
      }
    }
    for (const [groupField, targetField, regScope, staticMap] of [
      ["entryGroups", "entries", scope + "entries", data.entries],
      ["conditionGroups", "leaderCard.conditions", "scope.leaderCard.conditions", data.leaderCard?.conditions],
    ]) {
      const groups = groupField === "conditionGroups" ? data.leaderCard?.conditionGroups : data[groupField];
      if (groups === undefined) continue;
      if (!Array.isArray(groups) || !groups.length) {
        errors.push(groupField + " 格式无效 " + relative);
        continue;
      }
      for (const group of groups) {
        if (typeof group?.ja !== "string" || !group.ja.trim() || typeof group?.zh !== "string" || !group.zh.trim() ||
            !Array.isArray(group.values) || !group.values.length) {
          errors.push(groupField + " 分组格式无效 " + relative);
          continue;
        }
        for (const raw of group.values) {
          const params = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : { n: raw };
          const fill = (tpl) => tpl.replace(/\{([A-Za-z0-9_]+)\}/gu, (m, name) =>
            Object.hasOwn(params, name) ? String(params[name]) : m);
          const source = fill(group.ja);
          const target = fill(group.zh);
          if (/\{[A-Za-z_][A-Za-z0-9_]*\}/u.test(source) || /\{[A-Za-z_][A-Za-z0-9_]*\}/u.test(target)) {
            errors.push(groupField + " 存在未替换命名占位符 " + relative + " " + JSON.stringify(source));
            continue;
          }
          if (Object.hasOwn(staticMap ?? {}, source)) {
            errors.push(relative + " " + groupField + " 与 " + targetField + " 重复定义 " + JSON.stringify(source));
          }
          register(regScope, source, target, relative);
        }
      }
    }
    for (const [source,target] of data.richEntries ?? []) register(scope + "richEntries",source,target,relative);
    for (const row of data.keywordDescriptions ?? []) {
      if (!Array.isArray(row) || row.length !== 4 || typeof row[0] !== "string" || !row[0].trim() ||
          typeof row[1] !== "string" || !row[1].trim() ||
          (typeof row[2] !== "number" || !Number.isFinite(row[2]) || row[2] <= 0) ||
          (row[3] !== "all" && row[3] !== "ui-rich")) {
        errors.push("keywordDescriptions 格式无效 " + relative + " " + JSON.stringify(row).slice(0, 80));
        continue;
      }
      const [source, richTarget, , kdScope] = row;
      const plainTarget = richTarget.replace(/[【】]/gu, "");
      if ((richTarget.match(/【/gu) || []).length !== (richTarget.match(/】/gu) || []).length) {
        errors.push("keywordDescriptions 【】括号未闭合 " + relative + " " + JSON.stringify(source).slice(0, 80));
      }
      register(scope + "entries", source, plainTarget, relative);
      register(scope + "richEntries", source, richTarget, relative);
      if (kdScope === "all") register("character.sharedEntries", source, plainTarget, relative);
    }
    for (const [source,target] of Object.entries(data.keywordCharacterEntries ?? {})) {
      register(scope + "entries", source, target, relative);
      register("character.sharedEntries", source, target, relative);
    }
    for (const field of ["flowerMemoryAbilities", "flowerMemoryAbilityFragments"]) {
      for (const [source, target] of Object.entries(data[field] ?? {})) {
        register("scope.flowerMemoryText", source, target, relative);
      }
    }
    for (const group of data.flowerMemoryAbilityGroups ?? []) {
      if (typeof group?.ja !== "string" || !group.ja.trim() || typeof group?.zh !== "string" || !group.zh.trim() ||
          !Array.isArray(group.values) || !group.values.length) {
        errors.push("flowerMemoryAbilityGroups 分组格式无效 " + relative);
        continue;
      }
      for (const raw of group.values) {
        const params = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : { n: raw };
        const fill = (tpl) => tpl.replace(/\{([A-Za-z0-9_]+)\}/gu, (m, name) =>
          Object.hasOwn(params, name) ? String(params[name]) : m);
        const source = fill(group.ja);
        const target = fill(group.zh);
        if (/\{[A-Za-z_][A-Za-z0-9_]*\}/u.test(source) || /\{[A-Za-z_][A-Za-z0-9_]*\}/u.test(target)) {
          errors.push("flowerMemoryAbilityGroups 存在未替换命名占位符 " + relative + " " + JSON.stringify(source));
          continue;
        }
        register("scope.flowerMemoryText", source, target, relative);
        if (source.includes("※") && !target.includes("※")) {
          errors.push("flowerMemoryAbilityGroups 缺失原文 ※ 附注分隔 " + relative + " " + JSON.stringify(source).slice(0, 80));
        }
      }
    }
    for (const [source,target] of Object.entries(data.characterEntries ?? {})) register("character.sharedEntries",source,target,relative);
    for (const [source,target] of Object.entries(data.battleSkills?.characterEntries ?? {})) register("character.sharedEntries",source,target,relative);
    for (const row of data.sharedAbilities ?? []) {
      if (!Array.isArray(row) || row.length < 2 || row.length > 3 || typeof row[0] !== "string" || !row[0].trim() ||
          typeof row[1] !== "string" || !row[1].trim() ||
          (row.length === 3 && (typeof row[2] !== "number" || !Number.isFinite(row[2]) || row[2] <= 0))) {
        errors.push("sharedAbilities 格式无效 " + relative + " " + JSON.stringify(row).slice(0, 60));
        continue;
      }
      const key = "character.sharedAbilities\0" + row[0];
      if (exact.has(key)) errors.push("character.sharedAbilities 重复原文 " + JSON.stringify(row[0]) + " " + exact.get(key) + " / " + relative);
      else exact.set(key, relative);
      if (placeholders(row[0]) !== placeholders(row[1]) || markup(row[0]) !== markup(row[1]) ||
          sortedNumbers(row[0]) !== sortedNumbers(row[1])) {
        warnings.push("character.sharedAbilities 数值、占位符或 HTML 标签存在差异 " + relative + " " + JSON.stringify(row[0]).slice(0, 130));
      }
    }
    for (const group of data.sharedAbilityGroups ?? []) {
      if (typeof group?.ja !== "string" || !group.ja.trim() || typeof group?.zh !== "string" || !group.zh.trim() ||
          !Array.isArray(group.values) || !group.values.length ||
          (group.width !== undefined && (typeof group.width !== "number" || !Number.isFinite(group.width) || group.width <= 0))) {
        errors.push("sharedAbilityGroups 分组格式无效 " + relative);
        continue;
      }
      for (const raw of group.values) {
        const params = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : { n: raw };
        const fill = (tpl) => tpl.replace(/\{([A-Za-z0-9_]+)\}/gu, (m, name) =>
          Object.hasOwn(params, name) ? String(params[name]) : m);
        const ja = fill(group.ja);
        const zh = fill(group.zh);
        if (/\{[A-Za-z_][A-Za-z0-9_]*\}/u.test(ja) || /\{[A-Za-z_][A-Za-z0-9_]*\}/u.test(zh)) {
          errors.push("sharedAbilityGroups 存在未替换命名占位符 " + relative + " " + JSON.stringify(ja));
          continue;
        }
        const key = "character.sharedAbilities\0" + ja;
        if (exact.has(key)) errors.push("character.sharedAbilities 重复原文 " + JSON.stringify(ja) + " " + exact.get(key) + " / " + relative);
        else exact.set(key, relative);
        if (placeholders(ja) !== placeholders(zh) || markup(ja) !== markup(zh) || sortedNumbers(ja) !== sortedNumbers(zh)) {
          warnings.push("character.sharedAbilityGroups 数值、占位符或 HTML 标签存在差异 " + relative + " " + JSON.stringify(ja).slice(0, 130));
        }
      }
    }
    if (relative === "skills/ability-keywords.json" && Object.hasOwn(data, "keywords")) {
      if (!data.keywords || Array.isArray(data.keywords) || typeof data.keywords !== "object") {
        errors.push("ability-keywords.json keywords 格式无效");
      } else {
        for (const [kw, list] of Object.entries(data.keywords)) {
          if (!kw.trim() || !Array.isArray(list) || !list.length ||
              list.some(w => typeof w !== "string" || !w.trim()) || new Set(list).size !== list.length) {
            errors.push("ability-keywords.json keywords 条目无效 " + JSON.stringify(kw));
          }
        }
      }
    }
    if (file === "stage-story-titles.json") {
      const bases = data.storyTitleBases;
      if (!Array.isArray(bases) || bases.some(key => typeof key !== "string" || !key.trim()) ||
          new Set(bases).size !== bases.length) errors.push(relative + " 剧情共用名称无效或重复");
      const rules = data.storyTitlePatterns;
      if (!Array.isArray(rules) || !rules.length) errors.push(relative + " 缺少剧情标题规则");
      else for (const row of rules) {
        pattern(row, "storyTitlePatterns", relative);
        if (typeof row?.[0] === "string" && (!row[0].startsWith("^") || !row[0].endsWith("$"))) {
          errors.push(relative + " 剧情标题规则须匹配完整原文 " + row[0]);
        }
      }
    }
    for (const field of ["patterns","itemPatterns","htmlPatterns","itemRichPatterns","missionPatterns","whalePatterns"]) {
      for (const row of data[field] ?? []) pattern(row,scope + field,relative);
    }
    for (const field of ["entries","names"]) {
      for (const [source,target] of Object.entries(data.presentSources?.[field] ?? {})) {
        register("scope.presentSources." + field,source,target,relative);
      }
    }
    for (const rows of [data.gacha?.patterns,data.battleSkills?.patterns,data.skinShop?.pricePatterns,
      data.presentSources?.patterns,data.presentSources?.datePatterns]) {
      for (const row of rows ?? []) pattern(row,"scoped pattern",relative);
    }
    for (const [name,template] of Object.entries(data.systemTemplates ?? {})) {
      if (typeof template !== "string" || !template.trim()) errors.push("模板无效 " + relative + " " + name);
    }
    if (file === "text-templates.json") {
      for (const deprecated of ["literalSlots", "dynamicArgumentSlots"]) {
        if (Object.hasOwn(data, deprecated)) {
          errors.push("text-templates.json 禁止继续使用已废弃字段 " + deprecated + "，请改用 templateArguments");
        }
      }
      const validArgTypes = new Set([
        "name", "name:item", "name:boss", "name:cruiser", "name:garden", "name:gardenTerm", "name:mission", "name:quest", "name:stage",
        "literal", "fixed", "fixed:country", "fixed:duration", "fixed:deadline", "count", "price", "rich", "rich:sugorokuList",
      ]);
      for (const [source, target] of Object.entries(data.sourceTemplates ?? {})) {
        if (placeholders(source) !== placeholders(target) || markup(source) !== markup(target) || numbers(source) !== numbers(target)) {
          errors.push("sourceTemplates 槽位、固定数字或标签不匹配 " + JSON.stringify(source).slice(0, 60));
        }
      }
      for (const [key, argTypes] of Object.entries(data.templateArguments ?? {})) {
        const knownKey = Object.hasOwn(data.textTemplates ?? {}, key) ||
          Object.hasOwn(data.itemDialogTemplates ?? {}, key) ||
          Object.hasOwn(data.sourceTemplates ?? {}, key) ||
          Object.hasOwn(data.dynamicTemplates ?? {}, key);
        if (!knownKey) errors.push("templateArguments 指向未知模板 " + key);
        if (!Array.isArray(argTypes) || !argTypes.length || argTypes.some(t => !validArgTypes.has(t))) {
          errors.push("templateArguments 包含未知参数类型 " + key);
        }
      }
    }
  }
}

// The runtime shares one exact index across all character versions and skins.
// Keep different source spellings separate, including punctuation, spaces and width.
const characterTranslations = new Map();
const sharedCharEntries = new Map();
const sharedAbilityRows = new Set();
const sharedKeywordEntries = new Map();
const battleSkillPatterns = [];
{
  const ccPath = join(root, "ui and others/character-common.json");
  const bstPath = join(root, "skills/battle-skill-templates.json");
  const asPath = join(root, "skills/ability-shared.json");
  const akPath = join(root, "skills/ability-keywords.json");
  const bstData = existsSync(bstPath) ? JSON.parse(readFileSync(bstPath, "utf8")) : {};
  for (const row of bstData.battleSkills?.patterns ?? []) {
    if (Array.isArray(row) && typeof row[0] === "string") {
      try { battleSkillPatterns.push(new RegExp(row[0], "u")); } catch {}
    }
  }
  const akData = existsSync(akPath) ? JSON.parse(readFileSync(akPath, "utf8")) : {};
  const akCharMap = Object.create(null);
  for (const row of akData.keywordDescriptions ?? []) {
    if (Array.isArray(row) && row[3] === "all" && typeof row[0] === "string" && typeof row[1] === "string") {
      akCharMap[row[0]] = row[1].replace(/[【】]/gu, "");
    }
  }
  for (const [source, translation] of Object.entries(akData.keywordCharacterEntries ?? {})) {
    akCharMap[source] = translation;
  }
  for (const [srcFile, map] of [
    ["ui and others/character-common.json", existsSync(ccPath) ? JSON.parse(readFileSync(ccPath, "utf8")).characterEntries : {}],
    ["skills/battle-skill-templates.json", bstData.battleSkills?.characterEntries],
    ["skills/ability-keywords.json", akCharMap],
  ]) {
    for (const [source, translation] of Object.entries(map ?? {})) {
      sharedCharEntries.set(source, { translation, srcFile });
      const variants = characterTranslations.get(source) ?? new Map();
      const filesForTranslation = variants.get(translation) ?? [];
      filesForTranslation.push(srcFile);
      variants.set(translation, filesForTranslation);
      characterTranslations.set(source, variants);
    }
  }
  if (existsSync(asPath)) {
    const asData = JSON.parse(readFileSync(asPath, "utf8"));
    for (const row of asData.sharedAbilities ?? []) {
      sharedAbilityRows.add(JSON.stringify(row));
    }
    for (const group of asData.sharedAbilityGroups ?? []) {
      if (typeof group?.ja !== "string" || typeof group?.zh !== "string" || !Array.isArray(group.values)) continue;
      for (const raw of group.values) {
        const params = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : { n: raw };
        const fill = (tpl) => tpl.replace(/\{([A-Za-z0-9_]+)\}/gu, (m, name) =>
          Object.hasOwn(params, name) ? String(params[name]) : m);
        const expandedRow = group.width !== undefined ? [fill(group.ja), fill(group.zh), group.width] : [fill(group.ja), fill(group.zh)];
        sharedAbilityRows.add(JSON.stringify(expandedRow));
      }
    }
  }
  for (const [kw, list] of Object.entries(akData.keywords ?? {})) {
    sharedKeywordEntries.set(kw, new Set(list));
  }
  const normalizedKeywordOwners = new Map();
  for (const [kw, list] of Object.entries(akData.keywords ?? {})) {
    const norm = kw.replace(/<\/?[A-Za-z][\w-]*>/gu, "").replace(/[【】|｜\s\u3000]/gu, "").normalize("NFKC");
    const sig = JSON.stringify(list);
    if (normalizedKeywordOwners.has(norm) && normalizedKeywordOwners.get(norm).sig !== sig) {
      errors.push("skills/ability-keywords.json 关键词归一化冲突 " + JSON.stringify(kw) + " 与 " + JSON.stringify(normalizedKeywordOwners.get(norm).kw));
    } else {
      normalizedKeywordOwners.set(norm, { kw, sig });
    }
  }
}
const protectedAbilityKeywords = [...new Set([...sharedKeywordEntries.values()].flatMap(set => [...set]))]
  .filter(w => /[：（）\s]/u.test(w));
function checkAbilityPunctuation(file, ja, zh) {
  if (typeof ja !== "string" || typeof zh !== "string") return;
  const jaLines = ja.split("\n");
  const zhLines = zh.split("\n");
  for (let i = 0; i < zhLines.length; i++) {
    let line = zhLines[i];
    for (const kw of protectedAbilityKeywords) {
      if (line.includes(kw)) line = line.split(kw).join("");
    }
    const refJa = jaLines.length === zhLines.length ? jaLines[i] : (i === zhLines.length - 1 ? ja : "");
    if (!refJa.trimEnd().endsWith("。") && line.trimEnd().endsWith("。")) {
      errors.push(file + " 能力译文行尾多出句号「。」（原文无句号） " + JSON.stringify(ja).slice(0, 80));
      return;
    }
    if (/\][ \t]+/u.test(line) || /[（）：]/u.test(line)) {
      errors.push(file + " 能力译文标点或标签空格未统一（应使用半角 () / : 且 ] 后无空格） " + JSON.stringify(ja).slice(0, 80));
      return;
    }
  }
}
const abilityKeyOf = s => s.replace(/<\/?[A-Za-z][\w-]*>/gu, "").replace(/[【】|｜\s\u3000]/gu, "").normalize("NFKC");
const keywordAliasToJa = new Map();
for (const [kw, set] of sharedKeywordEntries) {
  for (const alias of set) {
    const owners = keywordAliasToJa.get(alias) ?? [];
    owners.push(kw);
    keywordAliasToJa.set(alias, owners);
  }
}
const sharedAliasPairs = [...keywordAliasToJa.entries()].filter(([, owners]) => owners.length > 1);
const seenAbilityKeys = new Map();

function checkAbilityHighlights(file, ja, zh, width) {
  if (typeof ja !== "string" || typeof zh !== "string") return;
  const openCount = (zh.match(/【/gu) || []).length;
  const closeCount = (zh.match(/】/gu) || []).length;
  if (openCount !== closeCount) {
    errors.push(file + " 能力译文【】括号未闭合 " + JSON.stringify(ja).slice(0, 80));
  }
  if (/【[^】]*【/u.test(zh)) {
    errors.push(file + " 能力译文存在嵌套【】 " + JSON.stringify(ja).slice(0, 80));
  }
  const key = abilityKeyOf(ja);
  const sig = JSON.stringify([zh, width ?? null]);
  if (seenAbilityKeys.has(key) && seenAbilityKeys.get(key).sig !== sig) {
    errors.push(file + " 同一 abilityKey 对应不同译文或宽度（与 " + seenAbilityKeys.get(key).file + " 冲突） " + JSON.stringify(ja).slice(0, 80));
  } else if (!seenAbilityKeys.has(key)) {
    seenAbilityKeys.set(key, { sig, file });
  }
  const jaLines = ja.split("\n");
  const zhLines = zh.split("\n");
  const pairs = jaLines.length === zhLines.length ? jaLines.map((jl, i) => [jl, zhLines[i]]) : [[ja, zh]];
  for (const [jl, zl] of pairs) {
    const jaKws = [...jl.matchAll(/【([^】]+)】/gu)].map(m => m[1]);
    const remaining = [...zl.matchAll(/【([^】]+)】/gu)].map(m => m[1]);
    for (const k of jaKws) {
      const aliases = sharedKeywordEntries.get(k) ?? sharedKeywordEntries.get(abilityKeyOf(k));
      if (!aliases) continue;
      const idx = remaining.findIndex(b => aliases.has(b));
      if (idx === -1) {
        errors.push(file + " 能力译文缺失原文关键词【" + k + "】对应的已登记别名 " + JSON.stringify(jl).slice(0, 80));
      } else {
        remaining.splice(idx, 1);
      }
    }
    const distinctJa = [...new Set(jaKws)];
    for (const [alias, owners] of sharedAliasPairs) {
      if (owners.filter(k => distinctJa.includes(k)).length > 1) {
        warnings.push(file + " 同行存在共享别名歧义「" + alias + "」(" + owners.join("/") + ") " + JSON.stringify(jl).slice(0, 80));
      }
    }
  }
}

{
  const asPath = join(root, "skills/ability-shared.json");
  if (existsSync(asPath)) {
    const asData = JSON.parse(readFileSync(asPath, "utf8"));
    for (const row of asData.sharedAbilities ?? []) {
      checkAbilityPunctuation("skills/ability-shared.json", row[0], row[1]);
      checkAbilityHighlights("skills/ability-shared.json", row[0], row[1], row[2]);
    }
    for (const group of asData.sharedAbilityGroups ?? []) {
      if (typeof group?.ja !== "string" || typeof group?.zh !== "string" || !Array.isArray(group.values)) continue;
      for (const raw of group.values) {
        const params = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : { n: raw };
        const fill = (tpl) => tpl.replace(/\{([A-Za-z0-9_]+)\}/gu, (m, name) =>
          Object.hasOwn(params, name) ? String(params[name]) : m);
        const ja = fill(group.ja);
        const zh = fill(group.zh);
        checkAbilityPunctuation("skills/ability-shared.json", ja, zh);
        checkAbilityHighlights("skills/ability-shared.json", ja, zh, group.width);
      }
    }
  }
}
function parseCharacterDisplayName(profile) {
  if (typeof profile?.baseName !== "string" || !profile.baseName ||
      typeof profile.displayName !== "string" || !profile.displayName) {
    return null;
  }
  const variant = typeof profile.variant === "string" ? profile.variant : "";
  if (!variant) return { baseZh: profile.displayName, variantZh: "" };
  const open = profile.displayName.indexOf("(");
  if (open <= 0 || !profile.displayName.endsWith(")")) return null;
  const baseZh = profile.displayName.slice(0, open);
  const variantZh = profile.displayName.slice(open + 1, -1);
  if (!baseZh || !variantZh) return null;
  if (profile.skinNames && Object.hasOwn(profile.skinNames, variant) && profile.skinNames[variant] !== variantZh) {
    return null;
  }
  return { baseZh, variantZh };
}

// Greedy regex matches full character name including inner "の" (e.g. "生命樹 赤金のナーエの技花").
const derivedCharItemPattern = /^(.+)の(技花|装花|封印石|再封石)$/u;
const derivedCharItemZhSuffix = { "技花": "的技花", "装花": "的装花", "封印石": "封印石", "再封石": "再封石" };
const officialCharDisplayByJa = new Map();
for (const [, profile] of characterProfiles) {
  if (profile.skinNames || !Array.isArray(profile.masterCharacterIds) ||
      !profile.masterCharacterIds.some((id) => Number.isInteger(id) && id >= 100000 && id < 10000000)) continue;
  if (typeof profile.baseName !== "string" || !profile.baseName ||
      typeof profile.displayName !== "string" || !profile.displayName) continue;
  const canonicalJa = profile.variant ? `${profile.baseName}(${profile.variant})` : profile.baseName;
  officialCharDisplayByJa.set(canonicalJa, profile.displayName);
}
for (const [relative, source, target] of itemMaterialRecords) {
  const m = derivedCharItemPattern.exec(source);
  if (!m) continue;
  const displayName = officialCharDisplayByJa.get(m[1]);
  if (displayName && target === displayName + derivedCharItemZhSuffix[m[2]]) {
    errors.push(relative + " 重复收录可由正式角色档案自动派生的角色衍生道具 " + JSON.stringify(source));
  }
}

for (const [file, profile] of characterProfiles) {
  const parsedName = parseCharacterDisplayName(profile);
  if (Object.hasOwn(profile, "rarity")) {
    const list = Array.isArray(profile.rarity) ? profile.rarity : [profile.rarity];
    if (!list.length || list.some(r => !Number.isInteger(r) || r < 1 || r > 6) || new Set(list).size !== list.length) {
      errors.push(file + " rarity 格式无效，须为 1..6 整数或去重整数数组");
    } else if (!profile.variant && parsedName && profile.entries) {
      for (const r of list) {
        const starKey = `★${r}${profile.baseName}`;
        if (profile.entries[starKey] === `★${r}${parsedName.baseZh}`) {
          errors.push(file + " 重复收录可由 rarity 自动派生的原版星级名 " + JSON.stringify(starKey));
        }
      }
    }
  }
  if (profile.variant && parsedName && profile.entries) {
    const { variant } = profile;
    const { variantZh } = parsedName;
    for (const [k, dz] of [
      [variant, variantZh],
      [`(${variant})`, `(${variantZh})`],
      [`（${variant}）`, `（${variantZh}）`],
      [`[${variant}]`, `[${variantZh}]`],
      [`［${variant}］`, `［${variantZh}］`],
    ]) {
      if (profile.entries[k] === dz) {
        errors.push(file + " 重复收录可由 displayName 自动派生的衣装后缀 " + JSON.stringify(k));
      }
    }
  }
  for (const [source, translation] of Object.entries(profile.entries ?? {})) {
    if (typeof translation !== "string" || !translation.trim()) continue;
    if (sharedCharEntries.has(source) && sharedCharEntries.get(source).translation === translation) {
      errors.push(file + " 重复收录共享角色词条 " + JSON.stringify(source) + "（已在 " + sharedCharEntries.get(source).srcFile + " 定义）");
    }
    if (battleSkillPatterns.some(re => re.test(source))) {
      errors.push(file + " 重复收录可由技能模板生成的标准技能说明 " + JSON.stringify(source) + "（由 skills/battle-skill-templates.json 统一覆盖）");
    }
    const derivedItemMatch = derivedCharItemPattern.exec(source);
    if (derivedItemMatch) {
      const displayName = officialCharDisplayByJa.get(derivedItemMatch[1]);
      if (displayName && translation === displayName + derivedCharItemZhSuffix[derivedItemMatch[2]]) {
        errors.push(file + " 重复收录可由正式角色档案自动派生的角色衍生道具 " + JSON.stringify(source));
      }
    }
    const variants = characterTranslations.get(source) ?? new Map();
    const filesForTranslation = variants.get(translation) ?? [];
    filesForTranslation.push(file);
    variants.set(translation, filesForTranslation);
    characterTranslations.set(source, variants);
  }
  for (const row of profile.abilities ?? []) {
    if (sharedAbilityRows.has(JSON.stringify(normalizeAbilityRow(row)))) {
      errors.push(file + " 重复收录共享能力 " + JSON.stringify(row[0]) + "（已在 skills/ability-shared.json 定义）");
    }
    checkAbilityPunctuation(file, row[0], row[1]);
    checkAbilityHighlights(file, row[0], row[1], row[2]);
  }
  if (Object.hasOwn(profile, "keywords")) {
    const kws = profile.keywords;
    if (!kws || Array.isArray(kws) || typeof kws !== "object" || !Object.keys(kws).length) {
      errors.push(file + " keywords 为空或格式无效，无补充关键词时应省略");
    } else {
      for (const [kw, list] of Object.entries(kws)) {
        const shared = sharedKeywordEntries.get(kw);
        if (shared && Array.isArray(list) && list.every(w => shared.has(w))) {
          errors.push(file + " 重复收录共享关键词 " + JSON.stringify(kw) + "（已在 skills/ability-keywords.json 定义）");
        }
      }
    }
  }
}
for (const [source, variants] of characterTranslations) {
  if (variants.size < 2) continue;
  const details = [...variants].map(([translation, paths]) =>
    JSON.stringify(translation) + " (" + paths.join(", ") + ")");
  errors.push("角色 entries 同一原文译文冲突 " + JSON.stringify(source) + " → " + details.join(" / "));
}

// Battle names and synthesis outfit labels can read an individual profile directly.
for (const [file, skin] of characterProfiles) {
  if (!skin.skinNames || !skin.baseName) continue;
  const owners = [...characterProfiles].filter(([, p]) => !p.skinNames && p.baseName === skin.baseName);
  // Nazuna owns a wardrobe herself. Only ordinary skins have a separate character profile.
  if (owners.length && !skin.masterCharacterIds?.includes(107277271)) {
    for (const field of ["keywords", "abilities", "patterns"]) {
      if (!Object.hasOwn(skin, field)) continue;
      const value = skin[field];
      const valid = field === "keywords"
        ? value && typeof value === "object" && !Array.isArray(value)
        : Array.isArray(value);
      if (!valid || !Object.keys(value).length) {
        errors.push(file + " 皮肤 " + field + " 格式无效或为空，无独立内容时应省略");
        continue;
      }
      // Compare full rows, including alias order, layout width and literal capture indices.
      const rows = data => field === "keywords" ? Object.entries(data ?? {}) : data ?? [];
      const inherited = new Set(owners.flatMap(([, p]) => rows(p[field]).map(row => JSON.stringify(row))));
      for (const row of rows(value)) {
        if (inherited.has(JSON.stringify(row))) {
          errors.push(file + " 重复收录同角色 " + field + " " + JSON.stringify(row[0]));
        }
      }
    }
  }
  const labels = new Set([skin.baseName, skin.variant, ...(skin.names ?? []), ...Object.keys(skin.skinNames)]);
  for (const [source, line] of Object.entries(skin.entries ?? {})) {
    if (labels.has(source) || Object.keys(skin.skinNames).some(name => name && source.includes(name))) continue;
    const owner = owners.find(([, p]) => p.entries?.[source] === line);
    if (owner) errors.push(file + " 重复收录同角色 entries " + JSON.stringify(source) + "，已有定义 " + owner[0]);
  }
}

// Non-skin variants inherit shared non-identity entries from their own base profile.
const baseProfileByName = new Map();
for (const [file, profile] of characterProfiles) {
  if (!profile.variant && !profile.skinNames && profile.baseName) {
    baseProfileByName.set(profile.baseName, [file, profile]);
  }
}
for (const [file, profile] of characterProfiles) {
  if (!profile.variant || profile.skinNames || !profile.baseName) continue;
  const base = baseProfileByName.get(profile.baseName);
  if (!base) continue;
  const [baseFile, baseProfile] = base;
  for (const [source, line] of Object.entries(profile.entries ?? {})) {
    if (source === profile.baseName || source === profile.variant) continue;
    if (baseProfile.entries?.[source] === line) {
      errors.push(file + " 换装档案重复收录原版 entries " + JSON.stringify(source) + "，已有定义 " + baseFile);
    }
  }
}

// Resolve only direct definitions. Review notes and references cannot supply translations.
const loginDefinitions = new Map();
for (const [file, profile] of characterProfiles) {
  const entries = Object.entries(profile.loginBonusVoiceEntries ?? {});
  const normal = entries.filter(([key]) => key.startsWith("c/"));
  const ref = profile.loginBonusVoiceRef;
  for (const line of Object.values(profile.loginBonusEntries ?? {})) {
    if (!entries.some(([, translation]) => translation === line)) {
      errors.push(file + " 登录复核文案缺少本档案对应的语音定义，请检查资源归属");
    }
  }
  if (normal.length > 1 || (normal.length && ref !== undefined)) errors.push(file + " 普通登录语音重复定义或同时引用");
  if (ref !== undefined) {
    if (!profile.skinNames || !profile.baseName || typeof ref !== "string" || !/^c\/[1-9]\d*\/fkg_loginbonus$/u.test(ref)) {
      errors.push(file + " 普通登录语音引用无效");
    }
    if (profile.loginBonusReview?.some(row => row.association === "candidate-base-fallback")) {
      errors.push(file + " 待核对皮肤不能启用登录语音引用");
    }
  }
  for (const [key, line] of entries) {
    if (typeof line !== "string" || !line.trim()) errors.push(file + " 登录译文无效 " + key);
    const id = JSON.stringify([profile.baseName, key]);
    if (loginDefinitions.has(id) && loginDefinitions.get(id) !== line) errors.push(file + " 登录语音译文冲突 " + key);
    loginDefinitions.set(id, line);
  }
}
for (const [file, { baseName, loginBonusVoiceRef: ref }] of characterProfiles) {
  if (ref !== undefined && !loginDefinitions.has(JSON.stringify([baseName, ref]))) {
    errors.push(file + " 缺少同角色登录语音定义 " + ref);
  }
}

const masterIdAudit = localeSchema.auditCharacterMasterIds(
  [...characterProfiles.entries()].map(([label, record]) => ({ label, record }))
);
for (const dup of masterIdAudit.duplicates) {
  errors.push("角色 masterCharacterIds 重复 " + dup.id + " (" + dup.first + " / " + dup.second + ")");
}

const storyLint = lintStories({ repoRoot: fileURLToPath(new URL("../", import.meta.url)) });
errors.push(...storyLint.errors);
warnings.push(...storyLint.warnings);
const storiesJsonSummary = storyLint.summary;

const blocked = new Set(blocklist);
for (const [alias,values] of aliases) if (values.size > 1 && !blocked.has(alias)) {
  errors.push("未裁定的归一化冲突 " + JSON.stringify(alias));
}
for (const key of blocked) if ((aliases.get(key)?.size ?? 0) <= 1) warnings.push("已无歧义的归一化条目 " + JSON.stringify(key));

if (menusData && interfaceEntries) {
  const exc = menuInterfaceExceptions ?? {};
  const walkMenu = (obj, sec, pathParts) => {
    for (const [k, v] of Object.entries(obj ?? {})) {
      if (k === "entries" || k === "patterns" || k === "scopedEntries" || k === "sortTypes" || k === "filterTypes" || k === "partyPreparationNotices") continue;
      if (typeof v === "string") {
        if (Object.hasOwn(interfaceEntries, k) && interfaceEntries[k] !== v) {
          const allowed = exc[k];
          if (!Array.isArray(allowed) || !allowed.includes(v)) {
            errors.push(`ui and others/menus.json.${sec}.${pathParts.join(".")} 菜单译文与 interface.json 不一致 ${JSON.stringify(k)} (menu=${JSON.stringify(v)}, interface=${JSON.stringify(interfaceEntries[k])})，如属窄按钮特例请登记到 locale-policies.json menuInterfaceExceptions`);
          }
        }
      } else if (v && typeof v === "object" && !Array.isArray(v)) {
        walkMenu(v, sec, [...pathParts, k]);
      }
    }
  };
  for (const [sec, secObj] of Object.entries(menusData)) walkMenu(secObj, sec, []);
}

console.log(JSON.stringify({ files, storiesJson: storiesJsonSummary, blockedAliases:blocked.size, errors:errors.length, warnings:warnings.length }));
if (process.argv.includes("--warnings")) warnings.forEach(message => console.warn(message));
errors.forEach(message => console.error(message));
process.exitCode = Number(errors.length > 0);
