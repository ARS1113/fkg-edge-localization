import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  auditSpeakers, extractSpeakers, storyMetaFiles, checkSpeakerCategory,
  collectSpeakerTables, resolveCharacterSpeakerTarget,
} from "./story-speakers.mjs";

const require = createRequire(import.meta.url);
const localeSchema = require("../src/shared/locale-schema.js");
const storySchema = require("../src/shared/story-schema.js");

function auditStoryJsonSpeakers(root, onlyMissing = false) {
  const storiesDir = join(root, "stories");
  const errors = [];
  const warnings = [];
  const records = [];
  let mapped = 0;

  for (const sub of ["character", "main-and-event"]) {
    const dir = join(storiesDir, sub);
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir).filter(n => n.endsWith(".json")).sort()) {
      const rel = `stories/${sub}/${file}`;
      const doc = JSON.parse(readFileSync(join(dir, file), "utf8").replace(/^\uFEFF/u, ""));
      const fileSpeakers = doc.speakers ?? {};
      const usedFile = new Set();

      for (const [storyId, entry] of Object.entries(doc.stories ?? {})) {
        const localSpeakers = entry.speakers ?? {};
        const merged = storySchema.mergeSpeakers(fileSpeakers, localSpeakers);
        const counts = new Map();
        const usedLocal = new Set();
        const missing = [];

        for (const line of entry.lines ?? []) {
          const parsed = storySchema.extractLineZh(line);
          const sp = parsed.ok ? parsed.speaker : "";
          if (!sp || !sp.trim()) continue;
          counts.set(sp, (counts.get(sp) ?? 0) + 1);
          if (Object.hasOwn(localSpeakers, sp)) usedLocal.add(sp);
          else if (Object.hasOwn(fileSpeakers, sp)) usedFile.add(sp);
          else if (!/^[？?]+$/u.test(sp.trim()) && !Object.hasOwn(merged, sp)) {
            if (!missing.includes(sp)) missing.push(sp);
          }
        }
        if (Object.keys(merged).length > 0) mapped++;
        if (missing.length) errors.push(`${rel}#${storyId} 缺少说话人 ${JSON.stringify(missing)}`);
        for (const k of Object.keys(localSpeakers)) {
          if (!usedLocal.has(k)) warnings.push(`${rel}#${storyId} 未使用的局部说话人 ${JSON.stringify(k)}`);
        }
        records.push({
          file: `${rel}#${storyId}`,
          source: rel,
          counts: Object.fromEntries(counts),
          missing,
        });
      }

      for (const k of Object.keys(fileSpeakers)) {
        if (!usedFile.has(k)) warnings.push(`${rel} 未使用的说话人 ${JSON.stringify(k)}`);
      }
    }
  }

  const gaps = records.filter(row => row.missing.length);
  const summary = {
    mode: "stories-json",
    scanned: records.length,
    mapped,
    missingFiles: gaps.length,
    missingKeys: gaps.reduce((n, row) => n + row.missing.length, 0),
    distinctMissingNames: new Set(gaps.flatMap(row => row.missing)).size,
  };
  return {
    summary,
    records: onlyMissing ? gaps : records,
    warnings,
    errors,
  };
}

const args = process.argv.slice(2);
const root = fileURLToPath(new URL("../locales/zh-CN/",import.meta.url));
const characterFlag = args.indexOf("--character");
const useStoriesJson = args.includes("--stories-json");
const onlyMissing = args.includes("--missing");
const nonFlagArgs = args.filter(a => a !== "--missing" && a !== "--stories-json");

if (characterFlag >= 0) {
  const query = args[characterFlag + 1];
  if (!query || query.startsWith("--")) throw new Error("--character 须指定角色原名、中文名或档案名");
  const binArgs = args.filter((_, index) => index !== characterFlag && index !== characterFlag + 1);
  if (binArgs.includes("--missing") || binArgs.includes("--stories-json")) {
    throw new Error("--character 不能与 --missing 或 --stories-json 同时使用");
  }
  const characterDir = join(root, "characters");
  const profiles = readdirSync(characterDir).filter(name => name.endsWith(".json")).sort()
    .flatMap(name => {
      const data = JSON.parse(readFileSync(join(characterDir, name), "utf8").replace(/^\uFEFF/u, ""));
      return localeSchema.extractCharactersFromFile(data).map(record => ["characters/" + name, record]);
    });
  const target = resolveCharacterSpeakerTarget(query, profiles);
  const records = binArgs.map(file => ({ file, counts: Object.fromEntries(extractSpeakers(readFileSync(file))) }));
  console.log(JSON.stringify(binArgs.length ? { ...target, records } : target, null, 2));
} else if (nonFlagArgs.length) {
  if (onlyMissing || useStoriesJson) throw new Error("--missing / --stories-json 用于全库检查，请勿同时指定文件");
  // Explicit input is useful before translating a Japanese original outside the package.
  const records = nonFlagArgs.map(file => ({ file, counts: Object.fromEntries(extractSpeakers(readFileSync(file))) }));
  console.log(JSON.stringify(records,null,2));
} else {
  const hasLegacyBins = ["character story", "main and event story"].some(folder => existsSync(join(root, folder)));
  if (useStoriesJson || !hasLegacyBins) {
    const out = auditStoryJsonSpeakers(root, onlyMissing);
    console.log(JSON.stringify(out, null, 2));
    process.exitCode = Number(out.errors.length > 0);
  } else {
    const bins = new Map(), tables = new Map();
    for (const folder of ["character story","main and event story"]) {
      const dir = join(root, folder);
      if (!existsSync(dir)) continue;
      for (const bin of readdirSync(dir).sort()) {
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
    const selected = onlyMissing ? records.filter(row => row.missing.length) : records;
    console.log(JSON.stringify({ summary, records:selected, warnings, errors },null,2));
    process.exitCode = Number(errors.length > 0);
  }
}
