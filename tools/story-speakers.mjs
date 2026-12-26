import { inflateSync } from "node:zlib";
import { readdirSync } from "node:fs";
import { sep } from "node:path";

const speakerGroupKey = /^[a-z0-9][a-z0-9_-]*$/u;
const characterBucketFile = /^speakers\/character\/(?:\d{2}|special)\.json$/u;

export function storyMetaFiles(directory) {
  return readdirSync(directory,{recursive:true}).filter(file => file.endsWith(".json"))
    .map(file => file.split(sep).join("/")).sort();
}

export function checkSpeakerCategory(file,data,bins) {
  const hasSingle = Object.hasOwn(data,"storySpeakers");
  const hasGroups = Object.hasOwn(data,"storySpeakerGroups");
  const match = /^speakers\/(character|main|event|side|collab)\/.+\.json$/u.exec(file);
  if (!match) {
    if (file.includes("/") || hasSingle || hasGroups) throw new Error("说话人表须按类型放入 speakers/ 子目录");
    return;
  }
  if (hasSingle && hasGroups) {
    throw new Error("同一文件禁止同时声明 storySpeakers 和 storySpeakerGroups");
  }
  if ((!hasSingle && !hasGroups) || Object.keys(data).length !== 1) {
    throw new Error("分类文件只应包含 storySpeakers 或 storySpeakerGroups，其他译文保留在 story-meta 根目录");
  }
  const category = match[1];
  if (category === "character") {
    if (!characterBucketFile.test(file)) {
      throw new Error("角色剧情说话人表须按原版基础 ID 前两位命名（如 speakers/character/14.json 或 special.json）");
    }
    if (!hasGroups) {
      throw new Error("角色剧情说话人表须使用 storySpeakerGroups 多组格式");
    }
  }
  const folder = category === "character" ? "character story" : "main and event story";
  const checkFiles = (group, label) => {
    if (Array.isArray(group?.files)) {
      for (const bin of group.files) {
        if (bins.has(bin) && bins.get(bin) !== folder) throw new Error("说话人分类与 BIN 目录不符 " + label + " " + bin);
      }
    }
  };
  if (hasSingle) {
    checkFiles(data.storySpeakers, file);
    return;
  }
  const groups = data.storySpeakerGroups;
  if (!groups || Array.isArray(groups) || typeof groups !== "object" || !Object.keys(groups).length) {
    throw new Error("storySpeakerGroups 须为非空对象");
  }
  for (const [key, group] of Object.entries(groups)) {
    if (!speakerGroupKey.test(key)) throw new Error("说话人分组名无效 " + JSON.stringify(key));
    if (!group || Array.isArray(group) || typeof group !== "object") {
      throw new Error("说话人分组格式无效 " + JSON.stringify(key));
    }
    checkFiles(group, file + "#" + key);
  }
}

export function collectSpeakerTables(source, data, tables) {
  if (Object.hasOwn(data, "storySpeakers")) {
    tables.set(source, data.storySpeakers);
  } else if (Object.hasOwn(data, "storySpeakerGroups") && data.storySpeakerGroups &&
      !Array.isArray(data.storySpeakerGroups) && typeof data.storySpeakerGroups === "object") {
    for (const [key, group] of Object.entries(data.storySpeakerGroups)) {
      tables.set(source + "#" + key, group);
    }
  }
}

// Resolve a character's speaker bucket strictly from its original (variant === "") profile.
export function resolveCharacterSpeakerTarget(query, profiles) {
  if (typeof query !== "string" || !query.trim()) throw new Error("角色查询条件不能为空");
  const normalized = query.trim();
  const list = [...profiles];
  let matchedBase = list.find(([, p]) => p.baseName === normalized)?.[1]?.baseName;
  if (!matchedBase) {
    const bySlug = list.find(([file]) => file.replace(/^.*\//u, "").replace(/\.json$/u, "") === normalized);
    matchedBase = bySlug?.[1]?.baseName;
  }
  if (!matchedBase) {
    const byDisplay = list.find(([, p]) => p.displayName === normalized);
    matchedBase = byDisplay?.[1]?.baseName;
  }
  if (!matchedBase) throw new Error("未找到对应角色档案 " + normalized);
  const original = list.find(([, p]) => p.baseName === matchedBase && p.variant === "" && !p.skinNames) ??
    list.find(([, p]) => p.baseName === matchedBase && p.variant === "");
  if (!original) throw new Error("未找到角色原版档案（variant === \"\"） " + matchedBase);
  const [file, profile] = original;
  const group = file.replace(/^.*\//u, "").replace(/\.json$/u, "");
  const regularIds = (profile.masterCharacterIds ?? []).map(Number)
    .filter(id => Number.isInteger(id) && id >= 100000 && id < 200000)
    .sort((a, b) => a - b);
  const baseId = regularIds[0] ?? null;
  const bucket = baseId !== null ? String(baseId).slice(0, 2) : "special";
  return {
    baseName: matchedBase,
    displayName: profile.displayName ?? matchedBase,
    baseId,
    targetFile: "story-meta/speakers/character/" + bucket + ".json",
    group,
  };
}

// EventScriptManager.parse -> Util.ParseCSV(..., true) -> MessageScriptData.parse.
// Keep spaces in the actual key. Never infer speakers from animation JSON.
export function extractSpeakers(bytes) {
  const text = new TextDecoder("utf-8", { fatal: true }).decode(inflateSync(bytes))
    .replace(/\t/g, "").replace(/\r\n?/g, "\n")
    .replace(/,'\{[\s\S]*?\}'/g, value => value.replace(/[\n@]/g, ""))
    .replace(/@/g, "\n");
  if (!text.trim()) throw new Error("空剧情脚本");
  const names = new Map();
  for (const line of text.split("\n")) {
    if (!/^'?mess'?(?:,|$)/.test(line)) continue;
    // Commas in single-quoted fields belong to the field, including in names.
    let quoted = false;
    const commas = [];
    for (let i = line.length - 1; i >= 0; i--) {
      if (line[i] === "'") quoted = !quoted;
      if (!quoted && line[i] === ",") commas.push(i);
    }
    if (quoted || commas.length < 2) throw new Error("mess 字段或引号不完整");
    const name = line.slice(commas.at(-1) + 1, commas.at(-2)).replace(/'/g, "");
    if (name.trim()) names.set(name, (names.get(name) ?? 0) + 1);
  }
  return names;
}

export function auditSpeakers(bins, tables, readBin) {
  const errors = [], warnings = [], records = [];
  const owners = new Map();
  const used = new Map();
  for (const [source, table] of tables) {
    const names = table?.names;
    if (!names || typeof names !== "object" || Array.isArray(names) || !Object.keys(names).length ||
        Object.entries(names).some(([key,value]) => !key.trim() || typeof value !== "string" || !value.trim())) {
      errors.push(source + " 说话人原名及显示名须为非空字符串");
      continue;
    }
    if (!Array.isArray(table.files) || !table.files.length) {
      errors.push(source + " 说话人映射缺少 BIN 文件列表");
      continue;
    }
    used.set(source, new Set());
    for (const bin of table.files) {
      if (!bins.has(bin)) errors.push(source + " 说话人映射缺少本地 BIN " + JSON.stringify(bin));
      else if (owners.has(bin)) errors.push(source + " 重复说话人映射 " + bin + " / " + owners.get(bin));
      else owners.set(bin,source);
    }
  }
  for (const [bin,folder] of bins) {
    const file = folder + "/" + bin;
    const source = owners.get(bin);
    const names = tables.get(source)?.names;
    let counts;
    try {
      counts = extractSpeakers(readBin(file));
    } catch (error) {
      errors.push(file + " 剧情解析失败 " + error.message);
      continue;
    }
    const missing = [];
    for (const key of counts.keys()) {
      if (names && Object.hasOwn(names,key)) used.get(source).add(key);
      else if (!/^[？?]+$/u.test(key.trim())) missing.push(key);
    }
    if (missing.length) {
      errors.push(file + " " + (source ?? "未登记说话人映射") + " 缺少说话人 " + JSON.stringify(missing));
    }
    records.push({ file, source, counts: Object.fromEntries(counts), missing });
  }
  // A table may cover a whole event. Only warn when no file in the group uses a key.
  for (const [source,keys] of used) {
    for (const key of Object.keys(tables.get(source).names)) {
      if (!keys.has(key)) warnings.push(source + " 未使用的说话人 " + JSON.stringify(key));
    }
  }
  const gaps = records.filter(row => row.missing.length);
  return { errors, warnings, records, summary: {
    scanned: records.length, mapped: owners.size, missingFiles: gaps.length,
    missingKeys: gaps.reduce((n,row) => n + row.missing.length, 0),
    distinctMissingNames: new Set(gaps.flatMap(row => row.missing)).size,
  }};
}
