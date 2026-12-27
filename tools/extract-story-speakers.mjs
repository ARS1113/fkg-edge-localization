import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  auditSpeakers, extractSpeakers, storyMetaFiles, checkSpeakerCategory,
  collectSpeakerTables, resolveCharacterSpeakerTarget,
} from "./story-speakers.mjs";

const require = createRequire(import.meta.url);
const localeSchema = require("../src/shared/locale-schema.js");

const args = process.argv.slice(2);
const root = fileURLToPath(new URL("../locales/zh-CN/",import.meta.url));
const characterFlag = args.indexOf("--character");
if (characterFlag >= 0) {
  const query = args[characterFlag + 1];
  if (!query || query.startsWith("--")) throw new Error("--character 须指定角色原名、中文名或档案名");
  const binArgs = args.filter((_, index) => index !== characterFlag && index !== characterFlag + 1);
  if (binArgs.includes("--missing")) throw new Error("--character 不能与 --missing 同时使用");
  const characterDir = join(root, "characters");
  const profiles = readdirSync(characterDir).filter(name => name.endsWith(".json")).sort()
    .flatMap(name => {
      const data = JSON.parse(readFileSync(join(characterDir, name), "utf8").replace(/^\uFEFF/u, ""));
      return localeSchema.extractCharactersFromFile(data).map(record => ["characters/" + name, record]);
    });
  const target = resolveCharacterSpeakerTarget(query, profiles);
  const records = binArgs.map(file => ({ file, counts: Object.fromEntries(extractSpeakers(readFileSync(file))) }));
  console.log(JSON.stringify(binArgs.length ? { ...target, records } : target, null, 2));
} else if (args.length && !args.includes("--missing")) {
  // Explicit input is useful before translating a Japanese original outside the package.
  const records = args.map(file => ({ file, counts: Object.fromEntries(extractSpeakers(readFileSync(file))) }));
  console.log(JSON.stringify(records,null,2));
} else {
  if (args.length > 1) throw new Error("--missing 用于全库检查，请勿同时指定文件");
  const bins = new Map(), tables = new Map();
  for (const folder of ["character story","main and event story"]) {
    for (const bin of readdirSync(join(root,folder)).sort()) {
      if (!/^[a-f0-9]{32}\.bin$/u.test(bin)) continue;
      if (bins.has(bin)) throw new Error("重复剧情文件名 " + bin);
      bins.set(bin,folder);
    }
  }
  for (const file of storyMetaFiles(join(root,"story-meta"))) {
    const source = "story-meta/" + file;
    const data = JSON.parse(readFileSync(join(root,source),"utf8").replace(/^\uFEFF/u,""));
    try { checkSpeakerCategory(file,data,bins); }
    catch (error) { throw new Error(source + " " + error.message); }
    collectSpeakerTables(source, data, tables);
  }
  const { summary, records, errors, warnings } = auditSpeakers(bins,tables,file => readFileSync(join(root,file)));
  const selected = args.includes("--missing") ? records.filter(row => row.missing.length) : records;
  console.log(JSON.stringify({ summary, records:selected, warnings, errors },null,2));
  process.exitCode = Number(errors.length > 0);
}
