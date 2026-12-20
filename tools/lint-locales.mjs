import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../locales/zh-CN/", import.meta.url));
const standaloneMenus = new Set(["character-menu.json", "equipment-menu.json", "additional-menus.json"]);
const errors = [];
const warnings = [];
const exact = new Map();
const voiceResources = new Set();
const aliases = new Map();
const normalized = value => value.normalize("NFKC").replace(/\s/gu, "");
const markup = value => (value.match(/<\/?[A-Za-z][^<>]*>/gu) ?? []).join("\n");
const numbers = value => (value.replace(/<\/?[A-Za-z][^<>]*>/gu, "").normalize("NFKC").match(/\d+(?:[.,]\d+)*/gu) ?? []).join("|");
const placeholders = value => (value.match(/\{\d+\}/gu) ?? []).sort().join(",");
let files = 0;
let storyCount = 0;
let blocklist = [];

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

const bins = new Set();
for (const directory of ["character story", "main and event story"]) {
  for (const file of readdirSync(join(root,directory))) {
    if (!/^[a-f0-9]{32}\.bin$/u.test(file)) continue;
    if (bins.has(file)) errors.push("重复剧情文件名 " + file);
    bins.add(file);
    storyCount++;
  }
}

for (const directory of ["ui and others","stages","items","equipment","garden","archive","story-meta","flower-memory","skills","characters","voice-subtitles"]) {
  for (const file of readdirSync(join(root,directory)).filter(name => name.endsWith(".json")).sort()) {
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
    if (directory === "voice-subtitles") {
      const nonempty = value => typeof value === "string" && value.trim().length > 0;
      if (!nonempty(data.characterVersion) || !data.voices || Array.isArray(data.voices) ||
          typeof data.voices !== "object") {
        errors.push(relative + " 字幕词库格式无效");
        continue;
      }
      for (const [key, line] of Object.entries(data.voices)) {
        if (!/^[cf]\/[1-9]\d*\/[a-z0-9_]+$/u.test(key) || !line ||
            ![line.ja, line.zhCN, line.source].every(nonempty)) errors.push(relative + " 字幕条目无效 " + key);
        if (voiceResources.has(key)) errors.push(relative + " 语音资源重复 " + key);
        voiceResources.add(key);
      }
      continue;
    }
    if (data.normalizedBlocklist) blocklist = data.normalizedBlocklist;
    const scope = directory === "characters" || standaloneMenus.has(file) ? relative + "." : "";
    for (const field of ["entries","materialEntries","htmlEntries","bookProfileEntries","giftEntries","gardenItemEntries","bonusStageEntries","loginBonusEntries","skinNames"]) {
      for (const [source,target] of Object.entries(data[field] ?? {})) register(scope + field,source,target,relative);
    }
    for (const [area,terms] of Object.entries(data.scopedEntries ?? {})) {
      for (const [source,target] of Object.entries(terms)) register("scope." + area,source,target,relative);
    }
    for (const [source,target] of data.richEntries ?? []) register(scope + "richEntries",source,target,relative);
    for (const field of ["patterns","htmlPatterns","itemRichPatterns","missionPatterns","whalePatterns"]) {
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
      const validArgTypes = new Set([
        "name", "name:item", "name:boss", "name:cruiser", "name:garden", "name:gardenTerm", "name:mission",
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

const blocked = new Set(blocklist);
for (const [alias,values] of aliases) if (values.size > 1 && !blocked.has(alias)) {
  errors.push("未裁定的归一化冲突 " + JSON.stringify(alias));
}
for (const key of blocked) if ((aliases.get(key)?.size ?? 0) <= 1) warnings.push("已无歧义的归一化条目 " + JSON.stringify(key));

console.log(JSON.stringify({ files, storyCount, blockedAliases:blocked.size, errors:errors.length, warnings:warnings.length }));
if (process.argv.includes("--warnings")) warnings.forEach(message => console.warn(message));
errors.forEach(message => console.error(message));
process.exitCode = Number(errors.length > 0);
