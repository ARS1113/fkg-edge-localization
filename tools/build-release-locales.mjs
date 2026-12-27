import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const localeSchema = require("../src/shared/locale-schema.js");
const storySchema = require("../src/shared/story-schema.js");

const DEFAULT_REPO = fileURLToPath(new URL("../", import.meta.url));
const DEFAULT_TARGET_BYTES = 512 * 1024;
const DEFAULT_SOFT_MAX_BYTES = 1024 * 1024;
const DEFAULT_HARD_MAX_BYTES = 2 * 1024 * 1024;

const COPY_JSON_FOLDERS = [
  "ui and others",
  "stages",
  "items",
  "equipment",
  "garden",
  "archive",
  "story-meta",
  "flower-memory",
  "skills",
];
const STORY_FOLDERS = ["character story", "main and event story"];

function sha256Buffer(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

function listJsonRecursive(dir, prefix = "") {
  const out = [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    if (err.code === "ENOENT") return out;
    throw err;
  }
  for (const entry of entries) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...listJsonRecursive(join(dir, entry.name), rel));
    else if (entry.isFile() && entry.name.endsWith(".json")) out.push(rel);
  }
  return out;
}

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, "utf8").replace(/^\uFEFF/u, ""));
}

function getGitHead(repoRoot) {
  try {
    return execFileSync("git", ["-C", repoRoot, "rev-parse", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "unknown";
  }
}

function packCharacters(records, targetBytes, hardMaxBytes) {
  const wrapperOverhead = Buffer.byteLength('{"schemaVersion":2,"bundle":"characters","characters":[]}', "utf8");
  const chunks = [];
  let current = [];
  let currentBytes = wrapperOverhead;

  for (const record of records) {
    const itemBytes = Buffer.byteLength(JSON.stringify(record), "utf8") + (current.length ? 1 : 0);
    if (current.length > 0 && currentBytes + itemBytes > targetBytes) {
      chunks.push(current);
      current = [record];
      currentBytes = wrapperOverhead + Buffer.byteLength(JSON.stringify(record), "utf8");
    } else {
      current.push(record);
      currentBytes += itemBytes;
    }
  }
  if (current.length > 0) chunks.push(current);

  return chunks.map((items, index) => {
    const name = `characters-${String(index + 1).padStart(3, "0")}.json`;
    const doc = { schemaVersion: 2, bundle: "characters", characters: items };
    const buf = Buffer.from(JSON.stringify(doc), "utf8");
    assert.ok(buf.length < hardMaxBytes, `角色分包超过硬上限 2 MiB: ${name} (${buf.length} B)`);
    return { name, buf, variants: items.length };
  });
}

function packVoiceSubtitles(voiceMap, targetBytes, hardMaxBytes) {
  const wrapperOverhead = Buffer.byteLength('{"schemaVersion":2,"bundle":"voice-subtitles","voices":{}}', "utf8");
  const sortedKeys = Object.keys(voiceMap).sort();
  const chunks = [];
  let current = Object.create(null);
  let currentCount = 0;
  let currentBytes = wrapperOverhead;

  for (const key of sortedKeys) {
    const val = voiceMap[key];
    const entryBytes = Buffer.byteLength(`${JSON.stringify(key)}:${JSON.stringify(val)}`, "utf8") + (currentCount ? 1 : 0);
    if (currentCount > 0 && currentBytes + entryBytes > targetBytes) {
      chunks.push({ voices: current, keys: currentCount });
      current = Object.create(null);
      current[key] = val;
      currentCount = 1;
      currentBytes = wrapperOverhead + Buffer.byteLength(`${JSON.stringify(key)}:${JSON.stringify(val)}`, "utf8");
    } else {
      current[key] = val;
      currentCount++;
      currentBytes += entryBytes;
    }
  }
  if (currentCount > 0) chunks.push({ voices: current, keys: currentCount });

  return chunks.map(({ voices, keys }, index) => {
    const name = `voices-${String(index + 1).padStart(3, "0")}.json`;
    const doc = { schemaVersion: 2, bundle: "voice-subtitles", voices };
    const buf = Buffer.from(JSON.stringify(doc), "utf8");
    assert.ok(buf.length < hardMaxBytes, `字幕分包超过硬上限 2 MiB: ${name} (${buf.length} B)`);
    return { name, buf, keys };
  });
}

export function buildReleaseLocales({
  repoRoot = DEFAULT_REPO,
  outDir,
  targetBytes = DEFAULT_TARGET_BYTES,
  softMaxBytes = DEFAULT_SOFT_MAX_BYTES,
  hardMaxBytes = DEFAULT_HARD_MAX_BYTES,
  allowV1 = false,
  includeStories = true,
  clean = true,
} = {}) {
  assert.ok(outDir, "必须指定输出目录 outDir");
  const absRepo = resolve(repoRoot);
  const absOut = resolve(outDir);
  const srcLocaleRoot = join(absRepo, "locales/zh-CN");
  assert.notEqual(absOut, join(absRepo, "locales"), "禁止直接覆盖维护词库目录 locales/");
  assert.notEqual(absOut, srcLocaleRoot, "禁止直接覆盖维护词库目录 locales/zh-CN/");

  if (clean) rmSync(absOut, { recursive: true, force: true });
  const dstLocaleRoot = join(absOut, "zh-CN");
  mkdirSync(dstLocaleRoot, { recursive: true });

  const fileEntries = [];
  let totalJsonBytes = 0;

  // 1. Copy non-character, non-voice JSON folders in compact format
  let otherJsonFiles = 0;
  for (const folder of COPY_JSON_FOLDERS) {
    const srcDir = join(srcLocaleRoot, folder);
    for (const rel of listJsonRecursive(srcDir)) {
      const parsed = readJson(join(srcDir, rel));
      const buf = Buffer.from(JSON.stringify(parsed), "utf8");
      assert.ok(buf.length < hardMaxBytes, `JSON 超过硬上限 2 MiB: zh-CN/${folder}/${rel} (${buf.length} B)`);
      const dstPath = join(dstLocaleRoot, folder, rel);
      mkdirSync(dirname(dstPath), { recursive: true });
      writeFileSync(dstPath, buf);
      totalJsonBytes += buf.length;
      otherJsonFiles++;
      fileEntries.push({ path: `zh-CN/${folder}/${rel}`, bytes: buf.length, sha256: sha256Buffer(buf) });
    }
  }

  // 2. Load and bundle characters/
  const charSrcDir = join(srcLocaleRoot, "characters");
  const charFilesMap = Object.create(null);
  for (const rel of listJsonRecursive(charSrcDir)) {
    const doc = readJson(join(charSrcDir, rel));
    const kind = localeSchema.detectCharacterFileKind(doc);
    assert.ok(kind !== "invalid", `角色 JSON 格式无效: characters/${rel}`);
    if (!allowV1) {
      assert.equal(kind, "v2", `正式发布构建禁止混入非 v2 角色文件: characters/${rel} (${kind})`);
    }
    charFilesMap[rel] = doc;
  }
  const characterRecords = localeSchema.extractCharactersFromFiles(charFilesMap);
  const masterIdAudit = localeSchema.auditCharacterMasterIds(characterRecords);
  assert.equal(masterIdAudit.duplicates.length, 0, `存在重复 masterCharacterIds: ${JSON.stringify(masterIdAudit.duplicates.slice(0, 5))}`);
  const charBundles = packCharacters(characterRecords, targetBytes, hardMaxBytes);
  const charBundleManifest = [];
  let characterBundleBytes = 0;
  mkdirSync(join(dstLocaleRoot, "characters"), { recursive: true });
  for (const bundle of charBundles) {
    assert.ok(bundle.buf.length <= softMaxBytes, `角色分包超过常规上限 1 MiB: ${bundle.name} (${bundle.buf.length} B)`);
    writeFileSync(join(dstLocaleRoot, "characters", bundle.name), bundle.buf);
    const relPath = `zh-CN/characters/${bundle.name}`;
    const digest = sha256Buffer(bundle.buf);
    totalJsonBytes += bundle.buf.length;
    characterBundleBytes += bundle.buf.length;
    charBundleManifest.push({ path: relPath, bytes: bundle.buf.length, sha256: digest, variants: bundle.variants });
    fileEntries.push({ path: relPath, bytes: bundle.buf.length, sha256: digest });
  }

  // 3. Load and bundle voice-subtitles/ (strip ja/source/characterVersion -> compact { [res]: zhCN })
  const voiceSrcDir = join(srcLocaleRoot, "voice-subtitles");
  const voiceFilesMap = Object.create(null);
  const seenVoiceKeys = new Set();
  for (const rel of listJsonRecursive(voiceSrcDir)) {
    const doc = readJson(join(voiceSrcDir, rel));
    const kind = localeSchema.detectVoiceFileKind(doc);
    assert.ok(kind !== "invalid", `语音字幕 JSON 格式无效: voice-subtitles/${rel}`);
    if (!allowV1) {
      assert.equal(kind, "v2", `正式发布构建禁止混入非 v2 字幕文件: voice-subtitles/${rel} (${kind})`);
    }
    const parsed = localeSchema.extractVoiceEntriesFromFile(doc, rel);
    for (const item of parsed.entries) {
      assert.ok(localeSchema.VOICE_RESOURCE_PATTERN.test(item.resource), `无效语音键: ${item.resource}`);
      assert.ok(!seenVoiceKeys.has(item.resource), `重复语音资源键: ${item.resource}`);
      seenVoiceKeys.add(item.resource);
    }
    voiceFilesMap[rel] = doc;
  }
  const voiceMap = localeSchema.extractVoiceMapFromFiles(voiceFilesMap);
  const voiceKeysCount = Object.keys(voiceMap).length;
  assert.equal(voiceKeysCount, seenVoiceKeys.size, "语音字幕汇总键数与源文件不一致");
  for (const [k, v] of Object.entries(voiceMap)) {
    assert.ok(typeof v === "string" && v.trim(), `语音字幕冲突或空译文: ${k}`);
  }
  const voiceBundles = packVoiceSubtitles(voiceMap, targetBytes, hardMaxBytes);
  const voiceBundleManifest = [];
  let voiceBundleBytes = 0;
  mkdirSync(join(dstLocaleRoot, "voice-subtitles"), { recursive: true });
  for (const bundle of voiceBundles) {
    assert.ok(bundle.buf.length <= softMaxBytes, `字幕分包超过常规上限 1 MiB: ${bundle.name} (${bundle.buf.length} B)`);
    writeFileSync(join(dstLocaleRoot, "voice-subtitles", bundle.name), bundle.buf);
    const relPath = `zh-CN/voice-subtitles/${bundle.name}`;
    const digest = sha256Buffer(bundle.buf);
    totalJsonBytes += bundle.buf.length;
    voiceBundleBytes += bundle.buf.length;
    voiceBundleManifest.push({ path: relPath, bytes: bundle.buf.length, sha256: digest, keys: bundle.keys });
    fileEntries.push({ path: relPath, bytes: bundle.buf.length, sha256: digest });
  }

  // 4. Pack stories/ maintenance JSON into compact runtime packs + numeric story-index.json
  //    (falls back to copying legacy .bin files only when includeLegacyStoryBins is true or stories/ has no JSONs)
  let storyBins = 0;
  const storyBundleManifest = [];
  let storyBundleBytes = 0;
  let storyIndexBytes = 0;
  let storiesCount = 0;
  let storyPathsCount = 0;
  if (includeStories) {
    const storySrcDir = join(srcLocaleRoot, "stories");
    const maintStoryFiles = listJsonRecursive(storySrcDir).filter((rel) => rel !== "story-index.json");
    if (maintStoryFiles.length > 0) {
      const storyFilesMap = Object.create(null);
      for (const rel of maintStoryFiles) {
        const doc = readJson(join(storySrcDir, rel));
        const check = storySchema.validateStoryFile(doc, rel);
        assert.equal(check.valid, true, `剧情维护 JSON 校验失败: stories/${rel}: ${check.errors.join("; ")}`);
        assert.equal(check.kind, "maintenance", `正式发布构建 stories/ 仅允许维护版 JSON: stories/${rel} (${check.kind})`);
        storyFilesMap[rel] = doc;
      }
      const packed = storySchema.packStories(storyFilesMap, {
        targetBytes,
        hardLimitBytes: hardMaxBytes,
        hashFn: (text) => sha256Buffer(Buffer.from(text, "utf8")),
      });
      const dstStoryDir = join(dstLocaleRoot, "stories");
      mkdirSync(dstStoryDir, { recursive: true });
      for (const packName of packed.index.packs) {
        const packDoc = packed.packs[packName];
        const buf = Buffer.from(JSON.stringify(packDoc), "utf8");
        const meta = packed.index.packMeta[packName];
        assert.equal(buf.length, meta.bytes, `剧情分包字节数与索引不一致: ${packName}`);
        assert.ok(buf.length < hardMaxBytes, `剧情分包超过硬上限 2 MiB: ${packName} (${buf.length} B)`);
        if (meta.stories > 1) {
          assert.ok(buf.length <= softMaxBytes, `剧情分包超过常规上限 1 MiB: ${packName} (${buf.length} B)`);
        }
        const digest = sha256Buffer(buf);
        assert.equal(digest, meta.sha256, `剧情分包哈希与索引不一致: ${packName}`);
        writeFileSync(join(dstStoryDir, packName), buf);
        const relPath = `zh-CN/stories/${packName}`;
        totalJsonBytes += buf.length;
        storyBundleBytes += buf.length;
        storyBundleManifest.push({ path: relPath, bytes: buf.length, sha256: digest, stories: meta.stories });
        fileEntries.push({ path: relPath, bytes: buf.length, sha256: digest });
      }
      const indexBuf = Buffer.from(JSON.stringify(packed.index), "utf8");
      assert.ok(indexBuf.length < hardMaxBytes, `剧情索引超过硬上限 2 MiB (${indexBuf.length} B)`);
      writeFileSync(join(dstStoryDir, "story-index.json"), indexBuf);
      const indexDigest = sha256Buffer(indexBuf);
      totalJsonBytes += indexBuf.length;
      storyIndexBytes = indexBuf.length;
      storiesCount = packed.index.counts.stories;
      storyPathsCount = packed.index.counts.paths;
      fileEntries.push({ path: "zh-CN/stories/story-index.json", bytes: indexBuf.length, sha256: indexDigest });
    } else {
      for (const folder of STORY_FOLDERS) {
        const srcDir = join(srcLocaleRoot, folder);
        let names;
        try {
          names = readdirSync(srcDir).filter((f) => /^[a-f0-9]{32}\.bin$/u.test(f)).sort();
        } catch (err) {
          if (err.code === "ENOENT") continue;
          throw err;
        }
        if (!names.length) continue;
        const dstDir = join(dstLocaleRoot, folder);
        mkdirSync(dstDir, { recursive: true });
        for (const name of names) {
          cpSync(join(srcDir, name), join(dstDir, name));
          storyBins++;
        }
      }
    }
  }

  // 5. Write catalog-manifest.json
  fileEntries.sort((a, b) => a.path.localeCompare(b.path));
  const pkgManifest = readJson(join(absRepo, "manifest.json"));
  const catalogManifest = {
    schemaVersion: localeSchema.SCHEMA_VERSION,
    buildVersion: pkgManifest.version,
    sourceCommit: getGitHead(absRepo),
    generatedAt: new Date().toISOString(),
    limits: { targetBytes, softMaxBytes, hardMaxBytes },
    counts: {
      jsonFiles: fileEntries.length,
      characterBundles: charBundleManifest.length,
      voiceBundles: voiceBundleManifest.length,
      storyBundles: storyBundleManifest.length,
      otherJsonFiles,
      storyBins,
      stories: storiesCount,
      storyPaths: storyPathsCount,
      characterVariants: characterRecords.length,
      uniqueMasterCharacterIds: masterIdAudit.uniqueCount,
      voiceKeys: voiceKeysCount,
    },
    totals: {
      jsonBytes: totalJsonBytes,
      characterBundleBytes,
      voiceBundleBytes,
      storyBundleBytes,
      storyIndexBytes,
    },
    bundles: {
      characters: charBundleManifest,
      "voice-subtitles": voiceBundleManifest,
      stories: storyBundleManifest,
    },
    files: fileEntries,
  };
  writeFileSync(join(absOut, "catalog-manifest.json"), JSON.stringify(catalogManifest, null, 2) + "\n", "utf8");
  return catalogManifest;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const getArg = (flag, fallback = null) => {
    const idx = args.indexOf(flag);
    return idx >= 0 ? args[idx + 1] : fallback;
  };
  const outDir = getArg("--out");
  if (!outDir) {
    console.error("Usage: node tools/build-release-locales.mjs --out <dir> [--no-stories] [--target-kb 512]");
    process.exit(2);
  }
  const targetKb = Number(getArg("--target-kb", "512"));
  const manifest = buildReleaseLocales({
    outDir,
    targetBytes: Math.round(targetKb * 1024),
    includeStories: !args.includes("--no-stories"),
  });
  console.log(JSON.stringify({
    outDir: resolve(outDir),
    buildVersion: manifest.buildVersion,
    sourceCommit: manifest.sourceCommit.slice(0, 7),
    counts: manifest.counts,
    totals: manifest.totals,
    bundles: manifest.bundles,
  }, null, 2));
}
