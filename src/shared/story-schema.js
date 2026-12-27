(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === "object") {
    root.FKGStorySchema = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const SCHEMA_VERSION = 1;
  const STORY_ID_PATTERN = /^[a-f0-9]{32}$/u;
  const STORY_BIN_FILE_PATTERN = /^([a-f0-9]{32})\.bin$/u;
  const STORY_PATH_PATTERN = /^assets\/event\/(?:[a-zA-Z0-9_-]+\/)*[a-f0-9]{32}\.bin$/u;
  const STORY_URL_ASSET_PATTERN = /(?:^|\/)(assets\/event\/(?:[a-zA-Z0-9_-]+\/)*([a-f0-9]{32}\.bin))$/u;
  const STORY_SLUG_PATTERN = /^[a-z0-9][a-z0-9_-]*$/u;
  const PACK_REL_PATH_PATTERN = /^(?:stories-\d{3}|(?:character|main-and-event)\/[a-z0-9][a-z0-9_-]*)\.json$/u;
  const STORY_CATEGORIES = new Set(["character", "main-and-event"]);
  const SHARED_PATH_ROOTS = new Set(["assets/event/new/", "assets/event/story/"]);
  const DEFAULT_PACK_TARGET_BYTES = 512 * 1024;
  const PACK_HARD_LIMIT_BYTES = 2 * 1024 * 1024;

  function isPlainObject(value) {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
  }

  function isNonEmptyString(value) {
    return typeof value === "string" && value.trim().length > 0;
  }

  function isValidSamePersonId(value) {
    return value === undefined || value === null || (Number.isInteger(value) && value > 0);
  }

  function isSafePackPath(pack) {
    return typeof pack === "string" && PACK_REL_PATH_PATTERN.test(pack);
  }

  function sortedEntries(map) {
    if (!isPlainObject(map)) return [];
    return Object.keys(map).sort().map((key) => [key, map[key]]);
  }

  function validateSpeakerMap(map) {
    if (!isPlainObject(map)) return false;
    for (const [key, value] of Object.entries(map)) {
      if (!isNonEmptyString(key) || !isNonEmptyString(value)) return false;
    }
    return true;
  }

  function mergeSpeakers(baseSpeakers, localSpeakers) {
    const out = Object.create(null);
    if (isPlainObject(baseSpeakers)) {
      for (const [key, value] of Object.entries(baseSpeakers)) {
        if (isNonEmptyString(key) && isNonEmptyString(value)) out[key] = value;
      }
    }
    if (isPlainObject(localSpeakers)) {
      for (const [key, value] of Object.entries(localSpeakers)) {
        if (isNonEmptyString(key) && isNonEmptyString(value)) out[key] = value;
      }
    }
    return out;
  }

  function extractLineZh(item) {
    if (typeof item === "string") {
      return { ok: true, zh: item, ja: undefined };
    }
    if (isPlainObject(item) && typeof item.zh === "string" &&
        (item.ja === undefined || typeof item.ja === "string")) {
      return { ok: true, zh: item.zh, ja: item.ja };
    }
    return { ok: false, zh: "", ja: undefined };
  }

  function extractChoicesZh(choices) {
    if (choices === undefined || choices === null) {
      return { ok: true, choices: [] };
    }
    if (!Array.isArray(choices)) return { ok: false, choices: [] };
    const out = [];
    for (let i = 0; i < choices.length; i++) {
      const group = choices[i];
      if (!Array.isArray(group) || !group.length) return { ok: false, choices: [] };
      const texts = [];
      for (let j = 0; j < group.length; j++) {
        const extracted = extractLineZh(group[j]);
        if (!extracted.ok) return { ok: false, choices: [] };
        texts.push(extracted.zh);
      }
      out.push(texts);
    }
    return { ok: true, choices: out };
  }

  function extractFullSkipZh(fullSkip) {
    if (fullSkip === undefined || fullSkip === null) {
      return { ok: true, fullSkip: null };
    }
    if (typeof fullSkip === "string") {
      return { ok: true, fullSkip };
    }
    if (Array.isArray(fullSkip)) {
      if (!fullSkip.length) return { ok: true, fullSkip: null };
      const out = [];
      for (let i = 0; i < fullSkip.length; i++) {
        const res = extractFullSkipZh(fullSkip[i]);
        if (!res.ok || typeof res.fullSkip !== "string") return { ok: false, fullSkip: null };
        out.push(res.fullSkip);
      }
      return { ok: true, fullSkip: out };
    }
    if (isPlainObject(fullSkip)) {
      if (Object.hasOwn(fullSkip, "synopsis")) {
        const extracted = extractLineZh(fullSkip.synopsis);
        return extracted.ok ? { ok: true, fullSkip: extracted.zh } : { ok: false, fullSkip: null };
      }
      const extracted = extractLineZh(fullSkip);
      if (extracted.ok) return { ok: true, fullSkip: extracted.zh };
    }
    return { ok: false, fullSkip: null };
  }

  function detectStoryFileKind(doc) {
    if (!isPlainObject(doc)) return "invalid";
    if (doc.schemaVersion !== SCHEMA_VERSION) return "invalid";
    const hasKind = Object.hasOwn(doc, "kind");
    const hasBundle = Object.hasOwn(doc, "bundle");
    const hasCategory = Object.hasOwn(doc, "category");
    const hasSlug = Object.hasOwn(doc, "slug");

    if (hasKind) {
      if (doc.kind !== "story-index" || hasBundle || hasCategory || hasSlug) return "invalid";
      if (!isPlainObject(doc.byPath) || !isPlainObject(doc.byFile)) return "invalid";
      if (doc.packs !== undefined && !isPlainObject(doc.packs)) return "invalid";
      if (doc.counts !== undefined && !isPlainObject(doc.counts)) return "invalid";
      return "index";
    }
    if (hasBundle) {
      if (doc.bundle !== "stories" || hasCategory || hasSlug || !isPlainObject(doc.stories)) return "invalid";
      if (doc.speakers !== undefined && !isPlainObject(doc.speakers)) return "invalid";
      return "pack";
    }
    if (hasCategory || hasSlug) {
      if (!STORY_CATEGORIES.has(doc.category) || typeof doc.slug !== "string" || !STORY_SLUG_PATTERN.test(doc.slug)) {
        return "invalid";
      }
      if (!isValidSamePersonId(doc.samePersonId) || !isPlainObject(doc.stories)) return "invalid";
      if (doc.speakers !== undefined && !isPlainObject(doc.speakers)) return "invalid";
      return "maintenance";
    }
    return "invalid";
  }

  function validateStoryPathsForEntry(storyId, category, paths) {
    const errors = [];
    if (!Array.isArray(paths) || !paths.length) {
      errors.push(`剧情 ${storyId} 缺少有效 paths 列表`);
      return errors;
    }
    const selfFile = storyId + ".bin";
    const seen = new Set();
    let sharedRoot;
    for (const path of paths) {
      if (typeof path !== "string" || !STORY_PATH_PATTERN.test(path)) {
        errors.push(`非法剧情路径 ${storyId} ${JSON.stringify(path)}`);
        continue;
      }
      if (seen.has(path)) {
        errors.push(`同一剧情存在重复路径 ${storyId} ${path}`);
        continue;
      }
      seen.add(path);
      const remote = path.slice(path.lastIndexOf("/") + 1);
      if (remote === selfFile) continue;
      const root = path.slice(0, -remote.length);
      if (category !== "character" || !SHARED_PATH_ROOTS.has(root)) {
        errors.push(`仅初入手和个人剧情允许异名映射 ${path} / ${selfFile}`);
        continue;
      }
      sharedRoot = root;
    }
    if (sharedRoot) {
      if (paths.some((p) => typeof p === "string" && p.slice(0, p.lastIndexOf("/") + 1) !== sharedRoot)) {
        errors.push(`共享译件禁止混用剧情目录 ${selfFile}`);
      }
      if (!paths.includes(sharedRoot + selfFile)) {
        errors.push(`共享译件缺少自身路径 ${selfFile}`);
      }
    }
    return errors;
  }

  function validateStoryFile(doc, relPath = "") {
    const kind = detectStoryFileKind(doc);
    if (kind === "invalid") {
      return { valid: false, kind, errors: [(relPath || "story-file") + " 不符合剧情 JSON Schema v" + SCHEMA_VERSION] };
    }
    const errors = [];
    const label = relPath || kind;

    if (kind === "maintenance") {
      if (relPath) {
        const expected = `${doc.category}/${doc.slug}.json`;
        if (relPath !== expected) {
          errors.push(`${label} 路径与 category/slug 不匹配，期望 ${expected}`);
        }
      }
      if (doc.speakers !== undefined && !validateSpeakerMap(doc.speakers)) {
        errors.push(`${label} 文件级 speakers 映射无效`);
      }
      const storyIds = Object.keys(doc.stories);
      if (!storyIds.length) {
        errors.push(`${label} stories 不能为空`);
      }
      for (const storyId of storyIds) {
        if (!STORY_ID_PATTERN.test(storyId)) {
          errors.push(`${label} 无效剧情哈希键 ${JSON.stringify(storyId)}`);
          continue;
        }
        const entry = doc.stories[storyId];
        if (!isPlainObject(entry)) {
          errors.push(`${label}#${storyId} 剧情条目必须是对象`);
          continue;
        }
        errors.push(...validateStoryPathsForEntry(storyId, doc.category, entry.paths));
        if (!Array.isArray(entry.lines)) {
          errors.push(`${label}#${storyId} 缺少 lines 数组`);
        } else {
          for (let i = 0; i < entry.lines.length; i++) {
            if (!extractLineZh(entry.lines[i]).ok) {
              errors.push(`${label}#${storyId} lines[${i}] 格式无效`);
              break;
            }
          }
        }
        if (!extractChoicesZh(entry.choices).ok) {
          errors.push(`${label}#${storyId} choices 格式无效`);
        }
        if (!extractFullSkipZh(entry.fullSkip).ok) {
          errors.push(`${label}#${storyId} fullSkip 格式无效`);
        }
        if (entry.speakers !== undefined && !validateSpeakerMap(entry.speakers)) {
          errors.push(`${label}#${storyId} 局部 speakers 映射无效`);
        }
      }
    } else if (kind === "pack") {
      const speakerGroups = doc.speakers ?? {};
      for (const [groupId, map] of Object.entries(speakerGroups)) {
        if (!isNonEmptyString(groupId) || !validateSpeakerMap(map)) {
          errors.push(`${label} 分包 speakers.${groupId} 映射无效`);
        }
      }
      const storyIds = Object.keys(doc.stories);
      if (!storyIds.length) {
        errors.push(`${label} 分包 stories 不能为空`);
      }
      for (const storyId of storyIds) {
        if (!STORY_ID_PATTERN.test(storyId)) {
          errors.push(`${label} 无效剧情哈希键 ${JSON.stringify(storyId)}`);
          continue;
        }
        const entry = doc.stories[storyId];
        if (!isPlainObject(entry)) {
          errors.push(`${label}#${storyId} 分包条目必须是对象`);
          continue;
        }
        if (entry.s !== undefined && (typeof entry.s !== "string" || !Object.hasOwn(speakerGroups, entry.s))) {
          errors.push(`${label}#${storyId} 引用了不存在的说话人分组 ${JSON.stringify(entry.s)}`);
        }
        if (entry.speakers !== undefined && !validateSpeakerMap(entry.speakers)) {
          errors.push(`${label}#${storyId} 局部 speakers 映射无效`);
        }
        if (!Array.isArray(entry.lines)) {
          errors.push(`${label}#${storyId} 缺少 lines 数组`);
        } else {
          for (let i = 0; i < entry.lines.length; i++) {
            if (!extractLineZh(entry.lines[i]).ok) {
              errors.push(`${label}#${storyId} lines[${i}] 格式无效`);
              break;
            }
          }
        }
        if (!extractChoicesZh(entry.choices).ok) {
          errors.push(`${label}#${storyId} choices 格式无效`);
        }
        if (!extractFullSkipZh(entry.fullSkip).ok) {
          errors.push(`${label}#${storyId} fullSkip 格式无效`);
        }
      }
    } else if (kind === "index") {
      const hasPackMeta = isPlainObject(doc.packs) && Object.keys(doc.packs).length > 0;
      const checkRef = (tableName, key, ref) => {
        if (!Array.isArray(ref) || ref.length !== 2 || !isSafePackPath(ref[0]) || !STORY_ID_PATTERN.test(ref[1])) {
          errors.push(`${label} ${tableName}[${JSON.stringify(key)}] 引用无效`);
          return;
        }
        if (hasPackMeta && !Object.hasOwn(doc.packs, ref[0])) {
          errors.push(`${label} ${tableName}[${JSON.stringify(key)}] 指向未登记分包 ${ref[0]}`);
        }
      };
      for (const [assetPath, ref] of Object.entries(doc.byPath)) {
        if (!STORY_PATH_PATTERN.test(assetPath)) {
          errors.push(`${label} byPath 键非法 ${JSON.stringify(assetPath)}`);
          continue;
        }
        checkRef("byPath", assetPath, ref);
      }
      for (const [fileName, ref] of Object.entries(doc.byFile)) {
        if (!STORY_BIN_FILE_PATTERN.test(fileName)) {
          errors.push(`${label} byFile 键非法 ${JSON.stringify(fileName)}`);
          continue;
        }
        checkRef("byFile", fileName, ref);
      }
      if (hasPackMeta) {
        for (const [packName, meta] of Object.entries(doc.packs)) {
          if (!isSafePackPath(packName) || !isPlainObject(meta) ||
              !Number.isInteger(meta.bytes) || meta.bytes <= 0 ||
              !Number.isInteger(meta.stories) || meta.stories <= 0) {
            errors.push(`${label} packs[${JSON.stringify(packName)}] 元信息无效`);
          }
        }
      }
    }

    return { valid: errors.length === 0, kind, errors };
  }

  function resolveStoryPatchFromDoc(doc, storyId) {
    if (typeof storyId !== "string" || !STORY_ID_PATTERN.test(storyId)) return null;
    const kind = detectStoryFileKind(doc);
    if (kind !== "maintenance" && kind !== "pack") return null;
    if (!Object.hasOwn(doc.stories, storyId)) return null;
    const entry = doc.stories[storyId];
    if (!isPlainObject(entry) || !Array.isArray(entry.lines)) return null;

    const lines = [];
    for (let i = 0; i < entry.lines.length; i++) {
      const extracted = extractLineZh(entry.lines[i]);
      if (!extracted.ok) return null;
      lines.push(extracted.zh);
    }
    const choicesRes = extractChoicesZh(entry.choices);
    if (!choicesRes.ok) return null;
    const fullSkipRes = extractFullSkipZh(entry.fullSkip);
    if (!fullSkipRes.ok) return null;

    let baseSpeakers = null;
    if (kind === "maintenance") {
      baseSpeakers = doc.speakers;
    } else if (kind === "pack" && typeof entry.s === "string" && isPlainObject(doc.speakers)) {
      baseSpeakers = doc.speakers[entry.s];
    }
    const speakers = mergeSpeakers(baseSpeakers, entry.speakers);

    return {
      storyId,
      lines,
      choices: choicesRes.choices,
      fullSkip: fullSkipRes.fullSkip,
      speakers,
    };
  }

  function validateStoryCollection(filesMap) {
    const entries = sortedEntries(filesMap);
    if (!entries.length) {
      return { valid: true, mode: "empty", index: null, errors: [], warnings: [] };
    }

    // Release / prebuilt index mode takes priority when story-index.json is present.
    if (Object.hasOwn(filesMap, "story-index.json")) {
      const indexDoc = filesMap["story-index.json"];
      const check = validateStoryFile(indexDoc, "story-index.json");
      if (!check.valid) {
        return { valid: false, mode: "pack", index: null, errors: check.errors, warnings: [] };
      }
      const counts = isPlainObject(indexDoc.counts)
        ? indexDoc.counts
        : {
          stories: new Set(Object.values(indexDoc.byPath).map((r) => r[1])).size,
          paths: Object.keys(indexDoc.byPath).length,
          packs: isPlainObject(indexDoc.packs) ? Object.keys(indexDoc.packs).length : 0,
        };
      return {
        valid: true,
        mode: "pack",
        index: {
          schemaVersion: SCHEMA_VERSION,
          kind: "story-index",
          mode: "pack",
          counts,
          packs: indexDoc.packs ?? {},
          byPath: indexDoc.byPath,
          byFile: indexDoc.byFile,
        },
        errors: [],
        warnings: [],
      };
    }

    const errors = [];
    const warnings = [];
    const byPath = Object.create(null);
    const byFileCandidates = new Map();
    const storyOwners = new Map();
    const packFiles = new Set();

    for (const [relPath, doc] of entries) {
      if (!isSafePackPath(relPath)) {
        errors.push(`非法剧情文件相对路径 ${JSON.stringify(relPath)}`);
        continue;
      }
      const check = validateStoryFile(doc, relPath);
      if (check.kind !== "maintenance") {
        errors.push(`开发态 stories/ 目录仅允许维护版 JSON 或 story-index.json: ${relPath}`);
        continue;
      }
      if (!check.valid) {
        errors.push(...check.errors);
        continue;
      }
      packFiles.add(relPath);
      for (const [storyId, entry] of sortedEntries(doc.stories)) {
        if (storyOwners.has(storyId)) {
          errors.push(`重复剧情哈希 ${storyId}: ${storyOwners.get(storyId)} / ${relPath}`);
          continue;
        }
        storyOwners.set(storyId, relPath);
        const ref = [relPath, storyId];
        for (const assetPath of [...entry.paths].sort()) {
          if (Object.hasOwn(byPath, assetPath)) {
            errors.push(`重复剧情路径 ${assetPath}: ${byPath[assetPath][0]}#${byPath[assetPath][1]} / ${relPath}#${storyId}`);
            continue;
          }
          byPath[assetPath] = ref;
          const fileName = assetPath.slice(assetPath.lastIndexOf("/") + 1);
          if (!byFileCandidates.has(fileName)) {
            byFileCandidates.set(fileName, ref);
          } else {
            const prev = byFileCandidates.get(fileName);
            if (prev && (prev[0] !== ref[0] || prev[1] !== ref[1])) {
              byFileCandidates.set(fileName, null);
            }
          }
        }
      }
    }

    const byFile = Object.create(null);
    for (const [fileName, ref] of [...byFileCandidates.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      if (ref) byFile[fileName] = ref;
    }

    const storyCount = storyOwners.size;
    const pathCount = Object.keys(byPath).length;
    const index = storyCount > 0 ? {
      schemaVersion: SCHEMA_VERSION,
      kind: "story-index",
      mode: "maintenance",
      counts: {
        stories: storyCount,
        paths: pathCount,
        packs: packFiles.size,
      },
      packs: {},
      byPath,
      byFile,
    } : null;

    return { valid: errors.length === 0, mode: "maintenance", index, errors, warnings };
  }

  function buildStoryIndexFromFiles(filesMap, options = {}) {
    const res = validateStoryCollection(filesMap);
    if (options.strict && !res.valid) {
      throw new Error("剧情索引构建失败:\n" + res.errors.join("\n"));
    }
    return res.index;
  }

  function extractStoryLookupKeys(url) {
    if (typeof url !== "string" || !url) return null;
    const clean = url.split(/[?#]/u, 1)[0];
    const match = STORY_URL_ASSET_PATTERN.exec(clean);
    if (match) {
      return { assetPath: match[1], fileName: match[2] };
    }
    const lastSlash = clean.lastIndexOf("/");
    const tail = lastSlash >= 0 ? clean.slice(lastSlash + 1) : clean;
    if (STORY_BIN_FILE_PATTERN.test(tail)) {
      return { assetPath: null, fileName: tail };
    }
    return null;
  }

  function lookupStoryIndex(storyIndex, url) {
    if (!isPlainObject(storyIndex)) return null;
    const keys = extractStoryLookupKeys(url);
    if (!keys) return null;
    if (keys.assetPath && isPlainObject(storyIndex.byPath) && Object.hasOwn(storyIndex.byPath, keys.assetPath)) {
      const ref = storyIndex.byPath[keys.assetPath];
      if (Array.isArray(ref) && ref.length === 2 && isSafePackPath(ref[0]) && STORY_ID_PATTERN.test(ref[1])) {
        return { pack: ref[0], storyId: ref[1], matchedBy: "path" };
      }
    }
    if (keys.fileName && isPlainObject(storyIndex.byFile) && Object.hasOwn(storyIndex.byFile, keys.fileName)) {
      const ref = storyIndex.byFile[keys.fileName];
      if (Array.isArray(ref) && ref.length === 2 && isSafePackPath(ref[0]) && STORY_ID_PATTERN.test(ref[1])) {
        return { pack: ref[0], storyId: ref[1], matchedBy: "file" };
      }
    }
    return null;
  }

  function utf8ByteLength(text) {
    if (typeof Buffer !== "undefined" && typeof Buffer.byteLength === "function") {
      return Buffer.byteLength(text, "utf8");
    }
    return new TextEncoder().encode(text).length;
  }

  function canonicalSpeakerKey(map) {
    const keys = Object.keys(map).sort();
    const sorted = {};
    for (const k of keys) sorted[k] = map[k];
    return { key: JSON.stringify(sorted), map: sorted };
  }

  function packStories(maintenanceFilesMap, options = {}) {
    const targetBytes = Number.isInteger(options.targetBytes) && options.targetBytes > 0
      ? options.targetBytes
      : DEFAULT_PACK_TARGET_BYTES;
    const hardLimitBytes = Number.isInteger(options.hardLimitBytes) && options.hardLimitBytes > 0
      ? options.hardLimitBytes
      : PACK_HARD_LIMIT_BYTES;
    const hashFn = typeof options.hashFn === "function" ? options.hashFn : null;

    const validation = validateStoryCollection(maintenanceFilesMap);
    if (!validation.valid || validation.mode === "pack") {
      throw new Error("无法打包剧情分包: " + (validation.errors.join("; ") || "输入必须是维护版剧情文件"));
    }

    const items = [];
    for (const [relPath, doc] of sortedEntries(maintenanceFilesMap)) {
      const fileSpeakers = isPlainObject(doc.speakers) ? doc.speakers : {};
      for (const [storyId, entry] of sortedEntries(doc.stories)) {
        const lines = entry.lines.map((line) => extractLineZh(line).zh);
        const choices = extractChoicesZh(entry.choices).choices;
        const fullSkip = extractFullSkipZh(entry.fullSkip).fullSkip;
        const localSpeakers = isPlainObject(entry.speakers) && Object.keys(entry.speakers).length
          ? entry.speakers
          : null;
        items.push({
          relPath,
          storyId,
          paths: [...entry.paths].sort(),
          fileSpeakers,
          localSpeakers,
          lines,
          choices,
          fullSkip,
        });
      }
    }

    const packs = Object.create(null);
    const packMeta = Object.create(null);
    const byPath = Object.create(null);
    const byFileCandidates = new Map();

    let packNo = 1;
    let currentSpeakers = Object.create(null);
    let speakerKeyToGroup = new Map();
    let currentStories = Object.create(null);
    let currentStoryCount = 0;

    const makePackDoc = (speakers, stories) => ({
      schemaVersion: SCHEMA_VERSION,
      bundle: "stories",
      speakers,
      stories,
    });

    const flushPack = () => {
      if (!currentStoryCount) return;
      const packName = `stories-${String(packNo).padStart(3, "0")}.json`;
      const doc = makePackDoc(currentSpeakers, currentStories);
      const serialized = JSON.stringify(doc);
      const bytes = utf8ByteLength(serialized);
      if (bytes >= hardLimitBytes) {
        throw new Error(`剧情分包 ${packName} 体积 ${bytes} B 超过硬上限 ${hardLimitBytes} B`);
      }
      packs[packName] = doc;
      packMeta[packName] = {
        bytes,
        ...(hashFn ? { sha256: hashFn(serialized) } : {}),
        stories: currentStoryCount,
      };
      packNo++;
      currentSpeakers = Object.create(null);
      speakerKeyToGroup = new Map();
      currentStories = Object.create(null);
      currentStoryCount = 0;
    };

    const ensureSpeakerGroup = (speakersMap) => {
      const keys = Object.keys(speakersMap);
      if (!keys.length) return undefined;
      const { key, map } = canonicalSpeakerKey(speakersMap);
      if (speakerKeyToGroup.has(key)) return speakerKeyToGroup.get(key);
      const groupId = "g" + speakerKeyToGroup.size;
      speakerKeyToGroup.set(key, groupId);
      currentSpeakers[groupId] = map;
      return groupId;
    };

    const makeCompactStory = (item, groupId) => {
      const compact = {};
      if (groupId !== undefined) compact.s = groupId;
      if (item.localSpeakers) {
        const sortedLocal = {};
        for (const k of Object.keys(item.localSpeakers).sort()) sortedLocal[k] = item.localSpeakers[k];
        compact.speakers = sortedLocal;
      }
      compact.lines = item.lines;
      if (item.choices.length) compact.choices = item.choices;
      if (item.fullSkip !== null) compact.fullSkip = item.fullSkip;
      return compact;
    };

    for (const item of items) {
      const previewGroupId = Object.keys(item.fileSpeakers).length
        ? (speakerKeyToGroup.get(canonicalSpeakerKey(item.fileSpeakers).key) ?? ("g" + speakerKeyToGroup.size))
        : undefined;
      const candidateStory = makeCompactStory(item, previewGroupId);
      if (currentStoryCount > 0) {
        const addedSpeakersBytes = (previewGroupId && !Object.hasOwn(currentSpeakers, previewGroupId))
          ? utf8ByteLength(JSON.stringify(item.fileSpeakers)) + 16
          : 0;
        const projectedBytes = utf8ByteLength(JSON.stringify(makePackDoc(currentSpeakers, currentStories))) +
          utf8ByteLength(JSON.stringify(candidateStory)) + 48 + addedSpeakersBytes;
        if (projectedBytes > targetBytes) {
          flushPack();
        }
      }

      const groupId = ensureSpeakerGroup(item.fileSpeakers);
      currentStories[item.storyId] = makeCompactStory(item, groupId);
      currentStoryCount++;

      const packName = `stories-${String(packNo).padStart(3, "0")}.json`;
      const ref = [packName, item.storyId];
      for (const assetPath of item.paths) {
        byPath[assetPath] = ref;
        const fileName = assetPath.slice(assetPath.lastIndexOf("/") + 1);
        if (!byFileCandidates.has(fileName)) {
          byFileCandidates.set(fileName, ref);
        } else {
          const prev = byFileCandidates.get(fileName);
          if (prev && (prev[0] !== ref[0] || prev[1] !== ref[1])) {
            byFileCandidates.set(fileName, null);
          }
        }
      }
    }
    flushPack();

    const byFile = Object.create(null);
    for (const [fileName, ref] of [...byFileCandidates.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      if (ref) byFile[fileName] = ref;
    }

    const sortedByPath = Object.create(null);
    for (const k of Object.keys(byPath).sort()) sortedByPath[k] = byPath[k];

    const index = {
      schemaVersion: SCHEMA_VERSION,
      kind: "story-index",
      counts: {
        stories: items.length,
        paths: Object.keys(sortedByPath).length,
        packs: Object.keys(packs).length,
      },
      packs: packMeta,
      byPath: sortedByPath,
      byFile,
    };

    return { index, packs };
  }

  return {
    SCHEMA_VERSION,
    STORY_ID_PATTERN,
    STORY_BIN_FILE_PATTERN,
    STORY_PATH_PATTERN,
    STORY_SLUG_PATTERN,
    PACK_REL_PATH_PATTERN,
    STORY_CATEGORIES,
    SHARED_PATH_ROOTS,
    DEFAULT_PACK_TARGET_BYTES,
    PACK_HARD_LIMIT_BYTES,
    isSafePackPath,
    detectStoryFileKind,
    validateSpeakerMap,
    mergeSpeakers,
    extractLineZh,
    extractChoicesZh,
    extractFullSkipZh,
    validateStoryPathsForEntry,
    validateStoryFile,
    resolveStoryPatchFromDoc,
    validateStoryCollection,
    buildStoryIndexFromFiles,
    extractStoryLookupKeys,
    lookupStoryIndex,
    packStories,
  };
});
