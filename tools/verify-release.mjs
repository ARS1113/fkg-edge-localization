import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { buildReleaseLocales } from "./build-release-locales.mjs";
import { lintStories } from "./lint-stories.mjs";

const require = createRequire(import.meta.url);
const storySchema = require("../src/shared/story-schema.js");

const repoRoot = fileURLToPath(new URL("../", import.meta.url));
const strictGit = process.argv.includes("--strict-git");
const errors = [];
const warnings = [];

const userPackageEntries = [
  "manifest.json",
  "background.js",
  "config.js",
  "load-catalog.js",
  "catalog-reader.html",
  "catalog-reader.js",
  "src",
  "fonts",
  "locales",
];

const requiredSharedLocales = [
  "locales/zh-CN/ui and others/character-common.json",
  "locales/zh-CN/skills/ability-shared.json",
  "locales/zh-CN/skills/ability-keywords.json",
  "locales/zh-CN/skills/battle-skill-templates.json",
  "locales/zh-CN/equipment/equipment-items.json",
  "locales/zh-CN/items/item-exchanges.json",
  "locales/zh-CN/stages/stage-whale.json",
];

const requiredRepoTools = [
  "src/shared/locale-schema.js",
  "src/shared/story-schema.js",
  "tools/lib/locale-loader.mjs",
  "tools/story-speakers.mjs",
  "tools/verify-story-speakers.mjs",
  "tools/verify-locale-schema.mjs",
  "tools/verify-story-schema.mjs",
  "tools/lint-stories.mjs",
  "tools/build-release-locales.mjs",
  "tools/verify-migration-baseline.mjs",
  "tools/verify.mjs",
  "tools/verify-release.mjs",
  "tools/fixtures/standard-battle-skills.json",
];

// Exercise runtime hooks (including battle icon spacing) before validating the package.
try {
  execFileSync(process.execPath, ["tools/verify.mjs"], { cwd: repoRoot, stdio: "pipe" });
} catch (error) {
  errors.push("运行时回归失败，请检查 node tools/verify.mjs\n" + (error.stderr?.toString() || error.message));
}

// 1. Validate manifest.json references and background.js imports
const manifest = JSON.parse(readFileSync(join(repoRoot, "manifest.json"), "utf8"));
const manifestFiles = new Set();
if (manifest.background?.service_worker) manifestFiles.add(manifest.background.service_worker);
for (const cs of manifest.content_scripts ?? []) {
  for (const f of cs.js ?? []) manifestFiles.add(f);
  for (const f of cs.css ?? []) manifestFiles.add(f);
}
if ((manifest.permissions ?? []).includes("declarativeNetRequest")) {
  errors.push("manifest.json 不应再申请已退役的 declarativeNetRequest 权限");
}
const warResources = new Set();
for (const war of manifest.web_accessible_resources ?? []) {
  for (const res of war.resources ?? []) {
    warResources.add(res);
    if (res.endsWith(".bin")) {
      errors.push("manifest.json web_accessible_resources 不应再保留旧 .bin 规则: " + res);
    }
    if (!res.includes("*")) manifestFiles.add(decodeURIComponent(res));
  }
}
for (const requiredWar of ["locales/zh-CN/stories/*.json", "locales/zh-CN/stories/*/*.json"]) {
  if (!warResources.has(requiredWar)) {
    errors.push("manifest.json web_accessible_resources 缺少剧情分包匹配规则: " + requiredWar);
  }
}
const bgSource = readFileSync(join(repoRoot, "background.js"), "utf8");
for (const m of bgSource.matchAll(/importScripts\(\s*["']([^"']+)["']\s*\)/gu)) {
  manifestFiles.add(m[1]);
}
for (const rel of manifestFiles) {
  const full = join(repoRoot, rel);
  if (!existsSync(full) || statSync(full).size === 0) {
    errors.push("缺失或空的清单引用文件: " + rel);
  }
}
for (const rel of [...requiredSharedLocales, ...requiredRepoTools]) {
  const full = join(repoRoot, rel);
  if (!existsSync(full) || statSync(full).size === 0) {
    errors.push("缺失关键资源/工具文件: " + rel);
  }
}

// 2. Validate bilingual story JSON corpus and ensure legacy .bin / story-paths / speakers are retired
const localeRoot = join(repoRoot, "locales/zh-CN");
for (const retiredRel of [
  "story-paths.js",
  "locales/zh-CN/character story",
  "locales/zh-CN/main and event story",
  "locales/zh-CN/story-meta",
]) {
  if (existsSync(join(repoRoot, retiredRel))) {
    errors.push("发现已退役的旧剧情文件或目录: " + retiredRel);
  }
}
const storyLint = lintStories({ repoRoot });
errors.push(...storyLint.errors);
warnings.push(...storyLint.warnings);

// 3. Stage an isolated user-package directory (excluding tools/, .git/, docs) and boot buildCatalog from it
const stagingDir = mkdtempSync(join(tmpdir(), "fkg-edge-release-check-"));
let archiveCatalogSummary = null;
let bundleSummary = null;
try {
  for (const entry of userPackageEntries) {
    const src = join(repoRoot, entry);
    if (!existsSync(src)) {
      errors.push("用户安装包缺少入口: " + entry);
      continue;
    }
    cpSync(src, join(stagingDir, entry), { recursive: true });
  }
  assert.equal(existsSync(join(stagingDir, "tools")), false, "用户安装包不应包含 tools/");

  const readStaged = rel => readFileSync(join(stagingDir, rel), "utf8").replace(/^\uFEFF/u, "");
  const stagedLocaleRoot = join(stagingDir, "locales/zh-CN");
  const listJsonRecursive = (dir, prefix = "") => {
    const out = [];
    for (const ent of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
      if (ent.isDirectory()) out.push(...listJsonRecursive(join(dir, ent.name), rel));
      else if (ent.name.endsWith(".json")) out.push(rel);
    }
    return out;
  };
  const folders = Object.fromEntries([
    ["ui", "ui and others"], ["stages", "stages"], ["items", "items"], ["equipment", "equipment"],
    ["garden", "garden"], ["archive", "archive"], ["flower-memory", "flower-memory"],
    ["skills", "skills"], ["characters", "characters"], ["voice-subtitles", "voice-subtitles"],
  ].map(([key, dir]) => [
    key,
    {
      json: Object.fromEntries(
        listJsonRecursive(join(stagedLocaleRoot, dir)).map(name => [
          name,
          JSON.parse(readFileSync(join(stagedLocaleRoot, dir, name), "utf8").replace(/^\uFEFF/u, "")),
        ])
      ),
    },
  ]));
  const stagedStoryIndexPath = join(stagedLocaleRoot, "stories/story-index.json");
  if (existsSync(stagedStoryIndexPath)) {
    folders.stories = {
      json: {
        "story-index.json": JSON.parse(readFileSync(stagedStoryIndexPath, "utf8").replace(/^\uFEFF/u, "")),
      },
    };
  }

  const bg = {
    console: { warn() {}, log() {} },
    importScripts(file) { vm.runInContext(readStaged(file), bg); },
    chrome: { runtime: { onMessage: { addListener() {} }, onInstalled: { addListener() {} }, onStartup: { addListener() {} } } },
  };
  vm.createContext(bg);
  vm.runInContext(readStaged("background.js"), bg);
  const catalog = bg.buildCatalog(folders);

  assert.ok(catalog.characters.length >= 960, "归档内角色档案数量异常");
  assert.ok(Object.keys(catalog.characterShared?.entries ?? {}).length >= 210, "归档内共享词条缺失");
  assert.ok((catalog.ui?.keywordDescriptions ?? []).length >= 41, "归档内关键词说明缺失");
  assert.ok(Object.keys(catalog.ui?.keywordCharacterEntries ?? {}).length >= 13, "归档内关键词角色词条缺失");
  assert.ok((catalog.ui?.scopedEntryGroups?.equipmentSetEffects ?? []).length >= 16, "归档内装备套装分组缺失");
  assert.ok((catalog.flowerMemory?.abilityGroups ?? []).length >= 160, "归档内花之记忆能力分组缺失");
  const expandedSharedAbilityCount = (catalog.characterShared?.abilities ?? []).length +
    (catalog.characterShared?.abilityGroups ?? []).reduce((n, g) => n + (g?.values?.length ?? 0), 0);
  assert.ok(expandedSharedAbilityCount >= 700, "归档内共享能力缺失");
  assert.ok((catalog.characterShared?.abilityGroups ?? []).length >= 140, "归档内共享能力分组缺失");
  assert.ok(Object.keys(catalog.characterShared?.keywords ?? {}).length >= 214, "归档内共享关键词缺失");
  assert.equal(Object.keys(catalog.ui?.equipmentLevelBases ?? {}).length, 12, "归档内装备强化基础名缺失");
  assert.equal((catalog.ui?.itemPatterns ?? []).length, 5, "归档内道具模式缺失");
  assert.ok((catalog.storyIndex?.counts?.stories ?? 0) >= 962, "归档内剧情索引数量异常");
  assert.ok((catalog.storyIndex?.counts?.paths ?? 0) >= 1068, "归档内剧情路径数量异常");

  archiveCatalogSummary = {
    characters: catalog.characters.length,
    sharedEntries: Object.keys(catalog.characterShared.entries).length,
    keywordDescriptions: catalog.ui.keywordDescriptions.length,
    keywordCharacterEntries: Object.keys(catalog.ui.keywordCharacterEntries).length,
    equipmentSetEffectGroups: catalog.ui.scopedEntryGroups.equipmentSetEffects.length,
    flowerMemoryAbilityGroups: catalog.flowerMemory.abilityGroups.length,
    sharedAbilities: catalog.characterShared.abilities.length,
    sharedAbilityGroups: catalog.characterShared.abilityGroups.length,
    expandedSharedAbilities: expandedSharedAbilityCount,
    sharedKeywords: Object.keys(catalog.characterShared.keywords).length,
    equipmentLevelBases: Object.keys(catalog.ui.equipmentLevelBases).length,
    itemPatterns: catalog.ui.itemPatterns.length,
    stories: catalog.storyIndex.counts.stories,
    storyPaths: catalog.storyIndex.counts.paths,
  };

  const findBinsRecursive = (dir) => {
    const found = [];
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, ent.name);
      if (ent.isDirectory()) found.push(...findBinsRecursive(full));
      else if (ent.name.endsWith(".bin")) found.push(full);
    }
    return found;
  };
  assert.deepEqual(findBinsRecursive(stagingDir), [], "用户安装包目录不应再包含 .bin 文件");

  // 4. Build isolated compact runtime bundles and verify manifest + 100% buildCatalog & story patch equivalence
  const bundleOutDir = join(stagingDir, "release-locales");
  const bundleManifest = buildReleaseLocales({
    repoRoot,
    outDir: bundleOutDir,
    includeStories: true,
  });
  const manifestDiskPath = join(bundleOutDir, "catalog-manifest.json");
  assert.ok(existsSync(manifestDiskPath), "缺少 catalog-manifest.json");
  assert.equal(bundleManifest.counts.storyBins, 0, "运行分包不应包含旧剧情 BIN");
  assert.ok(bundleManifest.counts.storyBundles >= 9, "剧情运行分包数量异常");
  assert.equal(bundleManifest.counts.stories, catalog.storyIndex.counts.stories, "分包剧情数与维护索引不一致");
  assert.equal(bundleManifest.counts.storyPaths, catalog.storyIndex.counts.paths, "分包剧情路径数与维护索引不一致");
  assert.deepEqual(findBinsRecursive(bundleOutDir), [], "运行分包输出目录不应出现 .bin 文件");
  for (const item of bundleManifest.files) {
    const absPath = join(bundleOutDir, item.path);
    assert.ok(existsSync(absPath), "分包清单文件不存在: " + item.path);
    const buf = readFileSync(absPath);
    assert.equal(buf.length, item.bytes, "分包文件大小与清单不一致: " + item.path);
    assert.equal(createHash("sha256").update(buf).digest("hex"), item.sha256, "分包文件哈希与清单不一致: " + item.path);
    assert.ok(buf.length < 2 * 1024 * 1024, "运行词库单文件超过 2 MiB 硬上限: " + item.path);
  }
  const bundledLocaleRoot = join(bundleOutDir, "zh-CN");
  const bundledFolders = Object.fromEntries([
    ["ui", "ui and others"], ["stages", "stages"], ["items", "items"], ["equipment", "equipment"],
    ["garden", "garden"], ["archive", "archive"], ["flower-memory", "flower-memory"],
    ["skills", "skills"], ["characters", "characters"], ["voice-subtitles", "voice-subtitles"],
  ].map(([key, dir]) => [
    key,
    {
      json: Object.fromEntries(
        listJsonRecursive(join(bundledLocaleRoot, dir)).map(name => [
          name,
          JSON.parse(readFileSync(join(bundledLocaleRoot, dir, name), "utf8").replace(/^\uFEFF/u, "")),
        ])
      ),
    },
  ]));
  const bundledStoryIndex = JSON.parse(readFileSync(join(bundledLocaleRoot, "stories/story-index.json"), "utf8"));
  bundledFolders.stories = { json: { "story-index.json": bundledStoryIndex } };
  const bundledCatalog = bg.buildCatalog(bundledFolders);
  const cloneWithoutStoryIndex = (c) => {
    const copy = JSON.parse(JSON.stringify(c));
    delete copy.storyIndex;
    return copy;
  };
  assert.deepEqual(cloneWithoutStoryIndex(bundledCatalog), cloneWithoutStoryIndex(catalog), "运行分包与维护词库的 buildCatalog 输出不一致");
  assert.equal(bundledCatalog.characters.some((c) => Object.hasOwn(c, "loginBonusEntries") || Object.hasOwn(c, "loginBonusReview")), false, "运行分包不应包含仅复核字段 loginBonusEntries/loginBonusReview");
  assert.equal(catalog.characters.some((c) => Object.hasOwn(c, "loginBonusEntries") || Object.hasOwn(c, "loginBonusReview")), false, "运行时 buildCatalog 不应包含仅复核字段 loginBonusEntries/loginBonusReview");
  assert.equal(bundledCatalog.storyIndex.mode, "pack", "运行分包剧情索引 mode 须为 pack");
  assert.equal(bundledCatalog.storyIndex.counts.stories, catalog.storyIndex.counts.stories, "运行分包与维护词库剧情总数不一致");
  assert.equal(bundledCatalog.storyIndex.counts.paths, catalog.storyIndex.counts.paths, "运行分包与维护词库剧情路径数不一致");

  // Verify 100% story-by-story runtime patch equivalence across all paths
  const maintDocCache = new Map();
  const packDocCache = new Map();
  const loadJsonCached = (cache, baseDir, rel) => {
    if (!cache.has(rel)) {
      cache.set(rel, JSON.parse(readFileSync(join(baseDir, rel), "utf8").replace(/^\uFEFF/u, "")));
    }
    return cache.get(rel);
  };
  for (const assetPath of Object.keys(catalog.storyIndex.byPath)) {
    const url = storySchema.GAME_PRODUCT_PREFIX + assetPath;
    const devHit = storySchema.lookupStoryIndex(catalog.storyIndex, url);
    const packHit = storySchema.lookupStoryIndex(bundledCatalog.storyIndex, url);
    assert.ok(devHit && packHit, "剧情索引缺失路径: " + assetPath);
    assert.equal(packHit.storyId, devHit.storyId, "剧情 ID 映射不一致: " + assetPath);
    const devDoc = loadJsonCached(maintDocCache, join(stagedLocaleRoot, "stories"), devHit.pack);
    const packDoc = loadJsonCached(packDocCache, join(bundledLocaleRoot, "stories"), packHit.pack);
    const devPatch = storySchema.resolveStoryPatchFromDoc(devDoc, devHit.storyId);
    const packPatch = storySchema.resolveStoryPatchFromDoc(packDoc, packHit.storyId);
    assert.deepEqual(packPatch, devPatch, "运行分包与维护版剧情补丁不一致: " + devHit.storyId);
  }

  bundleSummary = {
    counts: bundleManifest.counts,
    totals: bundleManifest.totals,
    characterBundles: bundleManifest.bundles.characters.map(({ path, bytes, variants }) => ({ path, bytes, variants })),
    voiceBundles: bundleManifest.bundles["voice-subtitles"].map(({ path, bytes, keys }) => ({ path, bytes, keys })),
    storyBundles: bundleManifest.bundles.stories.map(({ path, bytes, stories }) => ({ path, bytes, stories })),
  };
} finally {
  rmSync(stagingDir, { recursive: true, force: true });
}

// Check the complete package plus repository-side validation dependencies.
function* filesUnder(rel) {
  const full = join(repoRoot, rel);
  if (!existsSync(full) || !statSync(full).isDirectory()) {
    yield rel;
    return;
  }
  for (const entry of readdirSync(full, { withFileTypes: true })) {
    const child = rel + "/" + entry.name;
    if (entry.isDirectory()) yield* filesUnder(child);
    else yield child;
  }
}
const packageFiles = new Set(userPackageEntries.flatMap(entry => [...filesUnder(entry)]));
const mustTrack = new Set([...packageFiles, ...filesUnder("tools"), ...manifestFiles, ...requiredSharedLocales, ...requiredRepoTools]);
const gitIssues = strictGit ? errors : warnings;
let gitReport = null;
try {
  const tracked = new Set(
    execFileSync("git", ["ls-files", "-z"], { cwd: repoRoot, encoding: "utf8" })
      .split("\0")
      .filter(Boolean)
  );

  const untrackedRequired = [...mustTrack].filter(rel => !tracked.has(rel)).sort();
  gitReport = {
    packageFileCount: packageFiles.size,
    untrackedPackageCount: untrackedRequired.filter(file => packageFiles.has(file)).length,
    trackedRequiredCount: mustTrack.size - untrackedRequired.length,
    untrackedRequiredCount: untrackedRequired.length,
    untrackedRequired,
  };
  if (untrackedRequired.length) {
    gitIssues.push("安装包及工具中有 " + untrackedRequired.length + " 个文件未纳入 Git 跟踪，详见 gitReport.untrackedRequired");
  }
} catch (error) {
  gitIssues.push("无法读取 Git 跟踪状态: " + error.message);
}

console.log(JSON.stringify({
  version: manifest.version,
  manifestFileCount: manifestFiles.size,
  userPackageEntries,
  archiveCatalogSummary,
  bundleSummary,
  gitReport,
  errors: errors.length,
  warnings: warnings.length,
}, null, 2));
warnings.forEach(w => console.warn("WARN:", w));
errors.forEach(e => console.error("ERROR:", e));
if (errors.length) process.exit(1);
console.log(warnings.length ? "工作区安装包加载通过，Git 跟踪检查未通过。" : "OK: 工作区安装包加载、剧情资源和 Git 跟踪检查通过。");
