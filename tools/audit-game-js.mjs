import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const sourcePath = process.argv[2];
if (!sourcePath) {
  console.error("用法：node tools/audit-game-js.mjs <index.js> [--missing]");
  process.exit(2);
}
const bytes = readFileSync(sourcePath);
const js = bytes.toString("utf8");
const locales = JSON.parse(readFileSync(fileURLToPath(new URL("../locales/zh-CN/ui and others/text-templates.json",import.meta.url)),"utf8"));
Object.assign(locales.textTemplates, locales.itemDialogTemplates);
const rootMatch = /([\w$]+)\[['"]RESULT_LVUP['"]\]\s*=\s*function/u.exec(js);
if (!rootMatch) throw new Error("未找到 root.TEXT 中的 RESULT_LVUP");
const table = rootMatch[1];
const escape = term => term.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
const stringPattern = "'(?:\\\\[\\s\\S]|[^'\\\\])*'";
const tableMember = escape(table) + "\\['([A-Z0-9_]+)'\\]";
const reference = new RegExp("^" + tableMember + "$", "u");
const operand = stringPattern + "|" + tableMember.replace("([A-Z0-9_]+)", "[A-Z0-9_]+");
const assignment = new RegExp(tableMember + "\\s*=\\s*(function\\b|((?:" + operand + ")(?:\\s*\\+\\s*(?:" + operand + "))*)\\s*;)", "gu");
const token = new RegExp(operand, "gu");
const functions = new Set();
const literals = new Map();
const expressions = new Map();
const decode = value => value.slice(1,-1).replace(/\\(x[\da-f]{2}|u[\da-f]{4}|[\s\S])/gi, (_,part) => {
  if (part.length > 1) return String.fromCharCode(parseInt(part.slice(1),16));
  return ({n:"\n",r:"\r",t:"\t","0":"\0"})[part] ?? part;
});
for (const [,name,value,expression] of js.matchAll(assignment)) {
  if (value === "function") functions.add(name);
  else expressions.set(name, expression.match(token));
}
// Resolve only literal strings and references to other values in the same table.
function resolve(name, path = new Set()) {
  if (literals.has(name)) return literals.get(name);
  const parts = expressions.get(name);
  if (!parts || path.has(name)) return undefined;
  path.add(name);
  const values = parts.map(part => part.startsWith("'") ? decode(part) : resolve(reference.exec(part)[1], path));
  path.delete(name);
  if (values.some(value => value === undefined)) return undefined;
  const value = values.join("");
  literals.set(name, value);
  return value;
}
for (const name of expressions.keys()) resolve(name);
const color = new RegExp(escape(table) + "\\['CHARACTER_QUEST_CONFIRM_ALL_CLEAR'\\]=" +
  "(" + stringPattern + ")\\+" + escape(table) + "\\['HTMLCOLOR'\\]\\((" + stringPattern + "),(" + stringPattern + ")\\);").exec(js);
if (color) literals.set("CHARACTER_QUEST_CONFIRM_ALL_CLEAR", decode(color[1]) +
  "<font color='" + decode(color[3]) + "'>" + decode(color[2]) + "</font>");
const cqFinish = new RegExp(escape(table) + "\\['CHARACTER_QUEST_FINISH_MESSAGE'\\]=" +
  "(" + stringPattern + ")\\+" + escape(table) + "\\['HTMLCOLOR'\\]\\((" + stringPattern + "),(" + stringPattern + ")\\)\\+(" + stringPattern + ");").exec(js);
if (cqFinish) literals.set("CHARACTER_QUEST_FINISH_MESSAGE", decode(cqFinish[1]) +
  "<font color='" + decode(cqFinish[3]) + "'>" + decode(cqFinish[2]) + "</font>" + decode(cqFinish[4]));
const amount = /\['MAX_USE_ITEM_AMOUNT_TO_OPEN_SUMMON_DUNGEON'\]\s*=\s*(0x[\da-f]+|\d+)\b/iu.exec(js);
const summon = new RegExp(escape(table) + "\\['NUMBER_CHANGE_STAGE_OPEN_SUMMMON_DUNGEON_CAUTION_MESSAGE'\\]=" +
  "(" + stringPattern + ")\\+[^;]*?\\['MAX_USE_ITEM_AMOUNT_TO_OPEN_SUMMON_DUNGEON'\\]\\+(" + stringPattern + ");").exec(js);
if (amount && summon) literals.set("NUMBER_CHANGE_STAGE_OPEN_SUMMMON_DUNGEON_CAUTION_MESSAGE",
  decode(summon[1]) + Number(amount[1]) + decode(summon[2]));
const KNOWN_ARG_TYPES = new Set([
  "name", "name:item", "name:boss", "name:cruiser", "name:garden", "name:gardenTerm", "name:mission", "name:quest", "name:stage",
  "literal",
  "fixed", "fixed:country", "fixed:duration", "fixed:deadline",
  "count",
  "price",
  "rich", "rich:sugorokuList",
]);
const markup = value => (value.match(/<\/?[A-Za-z][^<>]*>/gu) ?? []).join("\n");
const slotCounts = value => {
  const counts = new Map();
  for (const match of value.match(/\{\d+\}/gu) ?? []) counts.set(match, (counts.get(match) ?? 0) + 1);
  return counts;
};
const compareSlots = (source, target) => {
  const src = slotCounts(source), dst = slotCounts(target);
  const issues = [];
  for (const key of src.keys()) if (!dst.has(key)) { issues.push("缺槽"); break; }
  for (const key of dst.keys()) if (!src.has(key)) { issues.push("多槽"); break; }
  for (const [key, count] of src) if (dst.has(key) && dst.get(key) !== count) { issues.push("重复次数"); break; }
  return issues;
};
const slots = value => (value.match(/\{\d+\}/gu) ?? []).sort().join(",");
const numbers = value => (value.replace(/<\/?[A-Za-z][^<>]*>|\{\d+\}/gu,"").normalize("NFKC").match(/\d+(?:[.,]\d+)*/gu) ?? []).join("|");
const incompatible = [];
const allStatic = Object.entries(locales.textTemplates);
for (const [name,target] of allStatic) {
  const source = literals.get(name);
  if (source === undefined) { incompatible.push([name,"缺少原文"]); continue; }
  const problems = [
    markup(source) !== markup(target) && "标签",
    ...compareSlots(source, target),
    numbers(source) !== numbers(target) && "固定数字",
  ].filter(Boolean);
  if (problems.length) incompatible.push([name,problems.join("、")]);
}
for (const [source, target] of Object.entries(locales.sourceTemplates ?? {})) {
  const problems = [
    markup(source) !== markup(target) && "标签",
    ...compareSlots(source, target),
    numbers(source) !== numbers(target) && "固定数字",
  ].filter(Boolean);
  if (problems.length) incompatible.push(["sourceTemplates:" + source.slice(0, 32), problems.join("、")]);
}
for (const [name, spec] of Object.entries(locales.dynamicTemplates ?? {})) {
  if (!functions.has(name)) { incompatible.push([name, "缺少动态函数"]); continue; }
  if (spec && typeof spec.template === "string") {
    if (!spec.template.trim()) incompatible.push([name, "空模板"]);
  } else if (spec && typeof spec === "object") {
    for (const [src, dst] of Object.entries(spec)) {
      const problems = [
        markup(src) !== markup(dst) && "标签",
        numbers(src) !== numbers(dst) && "固定数字",
      ].filter(Boolean);
      if (problems.length) incompatible.push([name + ":" + src.slice(0, 20), problems.join("、")]);
    }
  } else {
    incompatible.push([name, "动态模板格式无效"]);
  }
}
const contextual = new Set(locales.contextualTemplates ?? []);
const staticBySource = new Map();
for (const [name, target] of Object.entries(locales.textTemplates)) {
  const source = literals.get(name);
  if (typeof source !== "string") continue;
  if (!staticBySource.has(source)) staticBySource.set(source, []);
  staticBySource.get(source).push([name, target]);
}
for (const [source, list] of staticBySource) {
  if (list.length < 2) continue;
  const targets = new Set(list.map(([, target]) => target));
  if (targets.size > 1) {
    for (const [name] of list) {
      if (!contextual.has(name)) incompatible.push([name, "同文多义缺少上下文声明"]);
    }
  }
}
for (const [key, argTypes] of Object.entries(locales.templateArguments ?? {})) {
  const isStatic = Object.hasOwn(locales.textTemplates, key);
  const isSource = Object.hasOwn(locales.sourceTemplates ?? {}, key);
  const isDynamic = Object.hasOwn(locales.dynamicTemplates ?? {}, key);
  if (!isStatic && !isSource && !isDynamic) { incompatible.push([key, "未知模板参数声明"]); continue; }
  if (!Array.isArray(argTypes) || !argTypes.length) { incompatible.push([key, "参数类型列表无效"]); continue; }
  const unknown = argTypes.filter(type => !KNOWN_ARG_TYPES.has(type));
  if (unknown.length) incompatible.push([key, "未知参数类型:" + unknown.join(",")]);
  if (isStatic || isSource) {
    const source = isStatic ? literals.get(key) : key;
    if (typeof source === "string") {
      const indices = [...slotCounts(source).keys()].map(s => Number(s.slice(1, -1)));
      const maxIndex = indices.length ? Math.max(...indices) : -1;
      if (argTypes.length !== maxIndex + 1) incompatible.push([key, "参数槽数量不匹配"]);
    }
  }
}
const withoutStatic = [...literals].filter(([name,value]) => (markup(value) || slots(value)) && !Object.hasOwn(locales.textTemplates,name)).map(([name])=>name);
const withoutDynamic = [...functions].filter(name=>!Object.hasOwn(locales.dynamicTemplates,name));
const interfaces = Object.fromEntries(["convertHtml","makeHTMLTextColor","CommonMiniPopup","ItemMiniPopup","OneLineMessageListParameter",
  "FilterDialogFactory","SortDialogFactory","createInputForm","SetMasterData","setLoginMasterData",
  "SceneEquipmentEvolutionDialog","SceneNumberChangeDialogItemExchange","setNormalExchangeDialog","MasterEquipExclusiveValue",
  "exchangeNumberOfTimesLimitedString","BreedLayer"].map(name =>
  [name,(js.match(new RegExp("\\['" + name + "'\\]","gu")) ?? []).length]));
console.log(JSON.stringify({
  sha256:createHash("sha256").update(bytes).digest("hex"),
  bytes:bytes.length, staticTextKeys:literals.size, textFunctions:functions.size,
  supportedStatic:Object.keys(locales.textTemplates).length - incompatible.filter(([k]) => Object.hasOwn(locales.textTemplates, k)).length,
  supportedSource:Object.keys(locales.sourceTemplates ?? {}).length,
  supportedDynamic:Object.keys(locales.dynamicTemplates).filter(name=>functions.has(name)).length,
  typedTemplates:Object.keys(locales.templateArguments ?? {}).length,
  contextualTemplates:contextual.size,
  staticHtmlOrTemplateKeysWithoutOverride:withoutStatic.length, dynamicKeysWithoutOverride:withoutDynamic.length,
  incompatible, interfaces,
},null,2));
if (process.argv.includes("--missing")) {
  console.log("未单列静态键", withoutStatic.join(" "));
  console.log("未单列动态键", withoutDynamic.join(" "));
}
process.exitCode = Number(incompatible.length > 0);
