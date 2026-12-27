import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const storySchema = require("../src/shared/story-schema.js");

const DEFAULT_REPO = fileURLToPath(new URL("../", import.meta.url));
const ALLOWED_SUBDIRS = new Set(["character", "main-and-event"]);
const NO_SOURCE_EXCEPTIONS = new Set();
const KANA_RE = /[\u3040-\u309f\u30a0-\u30ff]/u;

function displayWidth(line) {
  let width = 0;
  for (const ch of line) {
    width += ch.codePointAt(0) <= 0x7f ? 0.5 : 1;
  }
  return width;
}

function checkDuplicateJsonKeys(raw, fileLabel, errors) {
  const tokens = raw.match(/"(?:\\[\s\S]|[^"\\])*"|[{}\[\]:,]|-?\d+(?:\.\d+)?(?:e[+-]?\d+)?|true|false|null/gi) ?? [];
  let i = 0;
  function walk(path) {
    const token = tokens[i++];
    if (token === "{") {
      const keys = new Set();
      while (i < tokens.length && tokens[i] !== "}") {
        const key = JSON.parse(tokens[i++]);
        if (keys.has(key)) errors.push(`${fileLabel}.${[...path, key].join(".")} 重复 JSON 属性`);
        keys.add(key);
        i++; // ':'
        walk([...path, key]);
        if (tokens[i] === ",") i++;
      }
      i++; // '}'
    } else if (token === "[") {
      let idx = 0;
      while (i < tokens.length && tokens[i] !== "]") {
        walk([...path, idx++]);
        if (tokens[i] === ",") i++;
      }
      i++; // ']'
    }
  }
  walk([]);
}

function readJsonChecked(fullPath, relLabel, errors) {
  const raw = readFileSync(fullPath, "utf8").replace(/^\uFEFF/u, "");
  checkDuplicateJsonKeys(raw, relLabel, errors);
  const data = JSON.parse(raw);
  if (!data || Array.isArray(data) || typeof data !== "object") {
    throw new Error("需要 JSON 对象");
  }
  return data;
}

export function lintStories({
  repoRoot = DEFAULT_REPO,
  syncIndex = false,
  strictStyle = false,
} = {}) {
  const absRepo = resolve(repoRoot);
  const localeRoot = join(absRepo, "locales/zh-CN");
  const storiesDir = join(localeRoot, "stories");
  const errors = [];
  const warnings = [];
  const styleAdvisories = [];

  if (!existsSync(storiesDir)) {
    return {
      ok: false,
      errors: ["缺少剧情维护目录 locales/zh-CN/stories/"],
      warnings,
      styleAdvisories,
      summary: { files: 0, stories: 0, paths: 0, lines: 0, choices: 0, packs: 0 },
    };
  }

  // 1. Scan directory strictly: reject stray files, .bin files, and unknown subdirectories
  const maintenanceFiles = [];
  let hasIndexFile = false;
  for (const ent of readdirSync(storiesDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (ent.isFile()) {
      if (ent.name === "story-index.json") {
        hasIndexFile = true;
      } else if (ent.name.endsWith(".bin")) {
        errors.push(`stories/ 目录禁止混入旧 .bin 文件: stories/${ent.name}`);
      } else {
        errors.push(`stories/ 根目录存在未允许的文件: stories/${ent.name}`);
      }
    } else if (ent.isDirectory()) {
      if (!ALLOWED_SUBDIRS.has(ent.name)) {
        errors.push(`stories/ 存在未允许的子目录: stories/${ent.name}`);
        continue;
      }
      const subDir = join(storiesDir, ent.name);
      for (const child of readdirSync(subDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        const rel = `${ent.name}/${child.name}`;
        if (child.isDirectory()) {
          errors.push(`stories/${ent.name}/ 须平铺，禁止嵌套子目录: stories/${rel}`);
        } else if (child.name.endsWith(".bin")) {
          errors.push(`stories/ 目录禁止混入旧 .bin 文件: stories/${rel}`);
        } else if (!child.name.endsWith(".json")) {
          errors.push(`stories/${ent.name}/ 存在非 JSON 文件: stories/${rel}`);
        } else {
          maintenanceFiles.push(rel);
        }
      }
    }
  }

  // Load character samePersonId reference from characters/*.json
  const charSamePerson = new Map();
  const charDir = join(localeRoot, "characters");
  if (existsSync(charDir)) {
    for (const f of readdirSync(charDir).filter((n) => n.endsWith(".json"))) {
      try {
        const doc = JSON.parse(readFileSync(join(charDir, f), "utf8").replace(/^\uFEFF/u, ""));
        if (doc.samePersonId !== undefined) charSamePerson.set(f.replace(/\.json$/u, ""), doc.samePersonId);
      } catch { /* characters lint handles malformed character files */ }
    }
  }

  const filesMap = Object.create(null);
  let totalStories = 0;
  let totalLines = 0;
  let totalChoices = 0;
  let totalChoiceOptions = 0;
  let fourLineCount = 0;
  let overWidthCount = 0;
  let badEllipsisCount = 0;

  // 2. Validate every maintenance file
  for (const rel of maintenanceFiles) {
    let doc;
    try {
      doc = readJsonChecked(join(storiesDir, rel), `stories/${rel}`, errors);
    } catch (error) {
      errors.push(`stories/${rel} 解析失败: ${error.message}`);
      continue;
    }
    const fileCheck = storySchema.validateStoryFile(doc, rel);
    if (!fileCheck.valid) {
      errors.push(...fileCheck.errors.map((e) => `stories/${e}`));
      continue;
    }
    if (fileCheck.kind !== "maintenance") {
      errors.push(`stories/${rel} 必须为维护版剧情 JSON（实际为 ${fileCheck.kind}）`);
      continue;
    }
    filesMap[rel] = doc;

    if (doc.category === "character" && charSamePerson.has(doc.slug)) {
      const expectedSpid = charSamePerson.get(doc.slug);
      if (expectedSpid && doc.samePersonId !== expectedSpid) {
        errors.push(`stories/${rel} samePersonId (${doc.samePersonId}) 与 characters/${doc.slug}.json (${expectedSpid}) 不一致`);
      }
    }

    const fileSpeakers = doc.speakers ?? {};
    const usedFileSpeakers = new Set();

    for (const [storyId, entry] of Object.entries(doc.stories)) {
      totalStories++;
      const storyLabel = `stories/${rel}#${storyId}`;

      // Fingerprint check
      const isNoSourceException = NO_SOURCE_EXCEPTIONS.has(storyId);
      if (!isNoSourceException) {
        if (!entry.sourceFingerprint) {
          errors.push(`${storyLabel} 缺少 sourceFingerprint 原文指纹`);
        } else {
          const recomputed = storySchema.computeMaintenanceFingerprint(entry);
          if (!recomputed) {
            errors.push(`${storyLabel} 存在缺失 ja 原文的条目，无法重算 sourceFingerprint`);
          } else {
            if (recomputed.textSha256 !== entry.sourceFingerprint.textSha256) {
              errors.push(`${storyLabel} sourceFingerprint.textSha256 与维护版原文不一致`);
            }
            if (recomputed.structureSha256 !== entry.sourceFingerprint.structureSha256) {
              errors.push(`${storyLabel} sourceFingerprint.structureSha256 与维护版结构不一致`);
            }
          }
        }
      }

      const localSpeakers = entry.speakers ?? {};
      const usedLocalSpeakers = new Set();
      const mergedSpeakers = storySchema.mergeSpeakers(fileSpeakers, localSpeakers);

      // Line checks
      for (let i = 0; i < entry.lines.length; i++) {
        totalLines++;
        const rawLine = entry.lines[i];
        const parsed = storySchema.extractLineZh(rawLine);
        if (!parsed.ok) {
          errors.push(`${storyLabel} lines[${i}] 格式无效`);
          continue;
        }
        const { zh, ja, speaker } = parsed;
        if (!zh.trim()) {
          errors.push(`${storyLabel} lines[${i}] 中文译文为空`);
        }
        if (zh.includes("\\n") || (typeof ja === "string" && ja.includes("\\n"))) {
          errors.push(`${storyLabel} lines[${i}] 残留字面转义 \\n`);
        }
        if (zh.includes("\r") || (typeof ja === "string" && ja.includes("\r"))) {
          errors.push(`${storyLabel} lines[${i}] 含非法 CR 回车符`);
        }
        if (KANA_RE.test(zh)) {
          errors.push(`${storyLabel} lines[${i}] 中文译文残留日文假名: ${JSON.stringify(zh.slice(0, 60))}`);
        }
        const subLines = zh.split("\n");
        if (subLines.length > 4) {
          errors.push(`${storyLabel} lines[${i}] 超过 4 行上限 (${subLines.length} 行)`);
        } else if (subLines.length === 4) {
          fourLineCount++;
        }
        for (const sl of subLines) {
          const w = displayWidth(sl);
          if (w > 31) {
            overWidthCount++;
            styleAdvisories.push(`${storyLabel} lines[${i}] 单行超 31 全角字 (${w}): ${sl.slice(0, 50)}`);
            break;
          }
        }
        if (zh.includes("……。") || zh.includes("…。")) {
          badEllipsisCount++;
          styleAdvisories.push(`${storyLabel} lines[${i}] 含不规范省略号句号`);
        }

        if (speaker && speaker.trim()) {
          if (Object.hasOwn(localSpeakers, speaker)) {
            usedLocalSpeakers.add(speaker);
          } else if (Object.hasOwn(fileSpeakers, speaker)) {
            usedFileSpeakers.add(speaker);
          } else if (!/^[？?]+$/u.test(speaker.trim()) && !Object.hasOwn(mergedSpeakers, speaker)) {
            errors.push(`${storyLabel} lines[${i}] 缺少说话人译名 ${JSON.stringify(speaker)}`);
          }
        }
      }

      for (const k of Object.keys(localSpeakers)) {
        if (!usedLocalSpeakers.has(k)) {
          warnings.push(`${storyLabel} 未使用的局部说话人 ${JSON.stringify(k)}`);
        }
      }

      // Choice checks
      const choicesRes = storySchema.extractChoicesZh(entry.choices);
      if (!choicesRes.ok) {
        errors.push(`${storyLabel} choices 格式无效`);
      } else {
        for (let gi = 0; gi < choicesRes.choices.length; gi++) {
          totalChoices++;
          const group = choicesRes.choices[gi];
          for (let oi = 0; oi < group.length; oi++) {
            totalChoiceOptions++;
            const optZh = group[oi];
            if (!optZh.trim()) errors.push(`${storyLabel} choices[${gi}][${oi}] 中文选项为空`);
            if (optZh.includes("\\n") || optZh.includes("\r")) {
              errors.push(`${storyLabel} choices[${gi}][${oi}] 含非法换行转义`);
            }
            if (KANA_RE.test(optZh)) {
              errors.push(`${storyLabel} choices[${gi}][${oi}] 选项残留日文假名: ${JSON.stringify(optZh)}`);
            }
          }
        }
      }
    }

    for (const k of Object.keys(fileSpeakers)) {
      if (!usedFileSpeakers.has(k)) {
        warnings.push(`stories/${rel} 未使用的文件级说话人 ${JSON.stringify(k)}`);
      }
    }
  }

  // 3. Global collection uniqueness + dev story-index.json consistency
  const collection = storySchema.validateStoryCollection(filesMap);
  if (!collection.valid) {
    errors.push(...collection.errors);
  }

  const expectedIndex = collection.index ? {
    schemaVersion: collection.index.schemaVersion,
    kind: collection.index.kind,
    counts: collection.index.counts,
    packs: collection.index.packs,
    byPath: collection.index.byPath,
  } : null;

  let indexSynced = false;
  const indexPath = join(storiesDir, "story-index.json");
  if (syncIndex && expectedIndex && errors.length === 0) {
    writeFileSync(indexPath, JSON.stringify(expectedIndex), "utf8");
    hasIndexFile = true;
    indexSynced = true;
  }

  if (!hasIndexFile) {
    errors.push("缺少开发态索引 locales/zh-CN/stories/story-index.json（可运行 node tools/lint-stories.mjs --sync-index 生成）");
  } else if (expectedIndex) {
    try {
      const diskIndex = readJsonChecked(indexPath, "stories/story-index.json", errors);
      const idxCheck = storySchema.validateStoryFile(diskIndex, "story-index.json");
      if (!idxCheck.valid) {
        errors.push(...idxCheck.errors);
      } else if (JSON.stringify(diskIndex) !== JSON.stringify(expectedIndex)) {
        errors.push("stories/story-index.json 与维护文件不同步（请运行 node tools/lint-stories.mjs --sync-index）");
      }
    } catch (error) {
      errors.push(`stories/story-index.json 解析失败: ${error.message}`);
    }
  }

  // 4. Verify runtime packed bundle equivalence across all stories
  let packedCount = 0;
  if (collection.valid && collection.index) {
    try {
      const packed = storySchema.packStories(filesMap);
      packedCount = packed.index.packs.length;
      for (const assetPath of Object.keys(collection.index.byPath)) {
        const url = storySchema.GAME_PRODUCT_PREFIX + assetPath;
        const devHit = storySchema.lookupStoryIndex(collection.index, url);
        const packedHit = storySchema.lookupStoryIndex(packed.index, url);
        if (!devHit || !packedHit || devHit.storyId !== packedHit.storyId) {
          errors.push(`维护索引与运行分包索引不一致: ${assetPath}`);
          break;
        }
        const devPatch = storySchema.resolveStoryPatchFromDoc(filesMap[devHit.pack], devHit.storyId);
        const packedPatch = storySchema.resolveStoryPatchFromDoc(packed.packs[packedHit.pack], packedHit.storyId);
        if (JSON.stringify(devPatch) !== JSON.stringify(packedPatch)) {
          errors.push(`维护版与运行分包补丁内容不一致: ${devHit.storyId}`);
          break;
        }
      }
    } catch (error) {
      errors.push(`运行分包打包校验失败: ${error.message}`);
    }
  }

  if (strictStyle && styleAdvisories.length) {
    warnings.push(...styleAdvisories);
  }

  return {
    ok: errors.length === 0,
    indexSynced,
    errors,
    warnings,
    styleAdvisories,
    summary: {
      files: maintenanceFiles.length,
      stories: totalStories,
      paths: collection.index?.counts?.paths ?? 0,
      lines: totalLines,
      choices: totalChoices,
      choiceOptions: totalChoiceOptions,
      runtimePacks: packedCount,
      fourLineAdvisories: fourLineCount,
      overWidthAdvisories: overWidthCount,
      badEllipsisAdvisories: badEllipsisCount,
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const result = lintStories({
    syncIndex: args.includes("--sync-index"),
    strictStyle: args.includes("--strict-style"),
  });
  console.log(JSON.stringify({
    ...result.summary,
    indexSynced: result.indexSynced,
    errors: result.errors.length,
    warnings: result.warnings.length,
  }));
  if (args.includes("--style")) {
    for (const msg of result.styleAdvisories) console.warn("STYLE:", msg);
  }
  if (args.includes("--warnings") || args.includes("--strict-style")) {
    for (const msg of result.warnings) console.warn("WARN:", msg);
  }
  for (const msg of result.errors) console.error("ERROR:", msg);
  process.exitCode = Number(!result.ok);
}
