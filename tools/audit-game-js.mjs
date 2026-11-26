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
const amount = /\['MAX_USE_ITEM_AMOUNT_TO_OPEN_SUMMON_DUNGEON'\]\s*=\s*(0x[\da-f]+|\d+)\b/iu.exec(js);
const summon = new RegExp(escape(table) + "\\['NUMBER_CHANGE_STAGE_OPEN_SUMMMON_DUNGEON_CAUTION_MESSAGE'\\]=" +
  "(" + stringPattern + ")\\+[^;]*?\\['MAX_USE_ITEM_AMOUNT_TO_OPEN_SUMMON_DUNGEON'\\]\\+(" + stringPattern + ");").exec(js);
if (amount && summon) literals.set("NUMBER_CHANGE_STAGE_OPEN_SUMMMON_DUNGEON_CAUTION_MESSAGE",
  decode(summon[1]) + Number(amount[1]) + decode(summon[2]));
const markup = value => (value.match(/<\/?[A-Za-z][^<>]*>/gu) ?? []).join("\n");
const slots = value => (value.match(/\{\d+\}/gu) ?? []).sort().join(",");
const numbers = value => (value.replace(/<\/?[A-Za-z][^<>]*>|\{\d+\}/gu,"").normalize("NFKC").match(/\d+(?:[.,]\d+)*/gu) ?? []).join("|");
const incompatible = Object.entries(locales.textTemplates).flatMap(([name,target]) => {
  const source = literals.get(name);
  if (source === undefined) return [[name,"缺少原文"]];
  const problems = [markup(source) !== markup(target) && "HTML",slots(source) !== slots(target) && "占位符",numbers(source) !== numbers(target) && "数值"].filter(Boolean);
  return problems.length ? [[name,problems.join("、")]] : [];
});
const withoutStatic = [...literals].filter(([name,value]) => (markup(value) || slots(value)) && !Object.hasOwn(locales.textTemplates,name)).map(([name])=>name);
const withoutDynamic = [...functions].filter(name=>!Object.hasOwn(locales.dynamicTemplates,name));
const interfaces = Object.fromEntries(["convertHtml","makeHTMLTextColor","CommonMiniPopup","OneLineMessageListParameter",
  "FilterDialogFactory","SortDialogFactory","createInputForm","SetMasterData","setLoginMasterData"].map(name =>
  [name,(js.match(new RegExp("\\['" + name + "'\\]","gu")) ?? []).length]));
console.log(JSON.stringify({
  sha256:createHash("sha256").update(bytes).digest("hex"),
  bytes:bytes.length, staticTextKeys:literals.size, textFunctions:functions.size,
  supportedStatic:Object.keys(locales.textTemplates).length - incompatible.length,
  supportedDynamic:Object.keys(locales.dynamicTemplates).filter(name=>functions.has(name)).length,
  staticHtmlOrTemplateKeysWithoutOverride:withoutStatic.length, dynamicKeysWithoutOverride:withoutDynamic.length,
  incompatible, interfaces,
},null,2));
if (process.argv.includes("--missing")) {
  console.log("未单列静态键", withoutStatic.join(" "));
  console.log("未单列动态键", withoutDynamic.join(" "));
}
process.exitCode = Number(incompatible.length > 0);
