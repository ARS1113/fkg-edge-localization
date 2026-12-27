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
  const FINGERPRINT_VERSION = 1;
  const FINGERPRINT_SHORT_LEN = 16;
  const GAME_PRODUCT_PREFIX = "https://dugrqaqinbtcq.cloudfront.net/product/ynnFQcGDLfaUcGhp/";
  const STORY_ID_PATTERN = /^[a-f0-9]{32}$/u;
  const STORY_BIN_FILE_PATTERN = /^([a-f0-9]{32})\.bin$/u;
  const STORY_PATH_PATTERN = /^assets\/event\/(?:[a-zA-Z0-9_-]+\/)*[a-f0-9]{32}\.bin$/u;
  const RELATIVE_STORY_PATH_PATTERN = /^(?:\.?\/)?(assets\/event\/(?:[a-zA-Z0-9_-]+\/)*[a-f0-9]{32}\.bin)$/u;
  const STORY_SLUG_PATTERN = /^[a-z0-9][a-z0-9_-]*$/u;
  const PACK_REL_PATH_PATTERN = /^(?:stories-\d{3}|(?:character|main-and-event)\/[a-z0-9][a-z0-9_-]*)\.json$/u;
  const SHA256_FULL_PATTERN = /^[a-f0-9]{64}$/u;
  const SHA256_SHORT_PATTERN = /^[a-f0-9]{16}$/u;
  const STORY_CATEGORIES = new Set(["character", "main-and-event"]);
  const SHARED_PATH_ROOTS = new Set(["assets/event/new/", "assets/event/story/"]);
  const STORY_META_TYPES = new Set([
    "new",
    "date",
    "affection",
    "affection-saku",
    "blessing",
    "character-quest",
    "character-extra",
    "main",
    "event",
    "side",
    "collaboration",
  ]);
  const DEFAULT_PACK_TARGET_BYTES = 512 * 1024;
  const PACK_HARD_LIMIT_BYTES = 2 * 1024 * 1024;

  // Pure-JS synchronous SHA-256 (FIPS 180-4) over UTF-8 bytes so MAIN world,
  // Service Worker, Android WebView, and Node share identical fingerprints.
  const SHA256_K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const utf8Encoder = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;

  function toUtf8Bytes(str) {
    if (utf8Encoder) return utf8Encoder.encode(str);
    if (typeof Buffer !== "undefined") return Uint8Array.from(Buffer.from(str, "utf8"));
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        const next = str.charCodeAt(++i);
        c = 0x10000 + (((c & 0x3ff) << 10) | (next & 0x3ff));
        out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 0x3f), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      } else {
        out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return new Uint8Array(out);
  }

  function sha256Hex(input) {
    const data = input instanceof Uint8Array ? input : toUtf8Bytes(String(input));
    const bitLenHi = Math.floor((data.length * 8) / 0x100000000);
    const bitLenLo = (data.length * 8) >>> 0;
    const paddedLen = ((data.length + 9 + 63) >> 6) << 6;
    const buf = new Uint8Array(paddedLen);
    buf.set(data);
    buf[data.length] = 0x80;
    const view = new DataView(buf.buffer);
    view.setUint32(paddedLen - 8, bitLenHi, false);
    view.setUint32(paddedLen - 4, bitLenLo, false);

    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const w = new Uint32Array(64);

    for (let off = 0; off < paddedLen; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
        const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }

    const words = [h0, h1, h2, h3, h4, h5, h6, h7];
    let hex = "";
    for (let i = 0; i < 8; i++) hex += words[i].toString(16).padStart(8, "0");
    return hex;
  }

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

  function isAllowedPackInIndex(storyIndex, pack) {
    if (!isSafePackPath(pack) || !isPlainObject(storyIndex)) return false;
    return Array.isArray(storyIndex.packs) && storyIndex.packs.includes(pack);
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
      return { ok: true, zh: item, ja: undefined, speaker: undefined, voice: undefined, branch: undefined };
    }
    if (isPlainObject(item) && typeof item.zh === "string" &&
        (item.ja === undefined || typeof item.ja === "string") &&
        (item.speaker === undefined || (typeof item.speaker === "string" && item.speaker.length > 0)) &&
        (item.voice === undefined || isNonEmptyString(item.voice)) &&
        (item.branch === undefined || isNonEmptyString(item.branch))) {
      return {
        ok: true,
        zh: item.zh,
        ja: item.ja,
        speaker: item.speaker,
        voice: item.voice,
        branch: item.branch,
      };
    }
    return { ok: false, zh: "", ja: undefined, speaker: undefined, voice: undefined, branch: undefined };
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

  function extractFullSkipJaList(fullSkip) {
    if (fullSkip === undefined || fullSkip === null) return [];
    if (Array.isArray(fullSkip)) {
      const out = [];
      for (const item of fullSkip) {
        const sub = extractFullSkipJaList(item);
        if (!sub) return null;
        out.push(...sub);
      }
      return out;
    }
    if (isPlainObject(fullSkip)) {
      const target = Object.hasOwn(fullSkip, "synopsis") ? fullSkip.synopsis : fullSkip;
      if (isPlainObject(target) && typeof target.ja === "string") return [target.ja];
    }
    return null;
  }

  function computeSourceFingerprint({ lines, choices = [], fullSkips = [], mess }) {
    const textPayload = JSON.stringify({
      v: FINGERPRINT_VERSION,
      lines,
      choices,
      fullSkips,
    });
    const structurePayload = JSON.stringify({
      v: FINGERPRINT_VERSION,
      mess,
      choices: choices.map((group) => group.length),
      fullSkips: fullSkips.length,
    });
    const textSha256 = sha256Hex(textPayload);
    const structureSha256 = sha256Hex(structurePayload);
    return {
      version: FINGERPRINT_VERSION,
      textSha256,
      structureSha256,
      short: [
        textSha256.slice(0, FINGERPRINT_SHORT_LEN),
        structureSha256.slice(0, FINGERPRINT_SHORT_LEN),
      ],
    };
  }

  function computeMaintenanceFingerprint(entry) {
    if (!isPlainObject(entry) || !Array.isArray(entry.lines)) return null;
    const lines = [];
    const mess = [];
    for (let i = 0; i < entry.lines.length; i++) {
      const item = entry.lines[i];
      if (!isPlainObject(item) || typeof item.ja !== "string") return null;
      lines.push(item.ja);
      mess.push([
        typeof item.speaker === "string" ? item.speaker : "",
        typeof item.voice === "string" ? item.voice : "",
        typeof item.branch === "string" ? item.branch : "",
      ]);
    }
    const choices = [];
    if (Array.isArray(entry.choices)) {
      for (let i = 0; i < entry.choices.length; i++) {
        const group = entry.choices[i];
        if (!Array.isArray(group)) return null;
        const jaGroup = [];
        for (let j = 0; j < group.length; j++) {
          const opt = group[j];
          if (!isPlainObject(opt) || typeof opt.ja !== "string") return null;
          jaGroup.push(opt.ja);
        }
        choices.push(jaGroup);
      }
    }
    const fullSkips = extractFullSkipJaList(entry.fullSkip);
    if (fullSkips === null) return null;
    return computeSourceFingerprint({ lines, choices, fullSkips, mess });
  }

  function computeRuntimeFingerprint(messScripts, choiceScripts, fullSkipScripts) {
    const lines = [];
    const mess = [];
    for (let i = 0; i < messScripts.length; i++) {
      const script = messScripts[i];
      const data = script?._data;
      lines.push(String(data?._message ?? data?.message ?? ""));
      mess.push([
        String(data?._name ?? data?.name ?? ""),
        String(data?._voiceFile ?? data?.voiceFile ?? ""),
        script?.choiceElement ? String(script.choiceElement) : "",
      ]);
    }
    const choices = [];
    for (let i = 0; i < choiceScripts.length; i++) {
      const list = choiceScripts[i]?._textList ?? [];
      const row = [];
      for (let j = 0; j < list.length; j++) row.push(String(list[j] ?? ""));
      choices.push(row);
    }
    const fullSkips = [];
    for (let i = 0; i < fullSkipScripts.length; i++) {
      const data = fullSkipScripts[i]?._data;
      fullSkips.push(String(data?._synopsis ?? data?.synopsis ?? ""));
    }
    return computeSourceFingerprint({ lines, choices, fullSkips, mess });
  }

  function validateSourceFingerprint(fp) {
    return isPlainObject(fp) &&
      fp.version === FINGERPRINT_VERSION &&
      typeof fp.textSha256 === "string" && SHA256_FULL_PATTERN.test(fp.textSha256) &&
      typeof fp.structureSha256 === "string" && SHA256_FULL_PATTERN.test(fp.structureSha256);
  }

  function validateCompactFp(fp) {
    return Array.isArray(fp) && fp.length === 2 &&
      typeof fp[0] === "string" && SHA256_SHORT_PATTERN.test(fp[0]) &&
      typeof fp[1] === "string" && SHA256_SHORT_PATTERN.test(fp[1]);
  }

  function extractShortFp(entry) {
    if (!isPlainObject(entry)) return null;
    if (validateCompactFp(entry.fp)) return [entry.fp[0], entry.fp[1]];
    if (validateSourceFingerprint(entry.sourceFingerprint)) {
      return [
        entry.sourceFingerprint.textSha256.slice(0, FINGERPRINT_SHORT_LEN),
        entry.sourceFingerprint.structureSha256.slice(0, FINGERPRINT_SHORT_LEN),
      ];
    }
    return null;
  }

  function validateStoryMeta(meta) {
    if (!isPlainObject(meta)) return false;
    if (meta.type !== undefined && (typeof meta.type !== "string" || !STORY_META_TYPES.has(meta.type))) {
      return false;
    }
    return true;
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
      if (!Array.isArray(doc.packs) || !isPlainObject(doc.byPath)) return "invalid";
      if (doc.packMeta !== undefined && !isPlainObject(doc.packMeta)) return "invalid";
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
        if (entry.meta !== undefined && !validateStoryMeta(entry.meta)) {
          errors.push(`${label}#${storyId} meta 元数据无效`);
        }
        if (entry.sourceFingerprint !== undefined && !validateSourceFingerprint(entry.sourceFingerprint)) {
          errors.push(`${label}#${storyId} sourceFingerprint 格式无效`);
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
        if (entry.fp !== undefined && !validateCompactFp(entry.fp)) {
          errors.push(`${label}#${storyId} 分包 fp 指纹格式无效`);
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
      const seenPacks = new Set();
      for (let i = 0; i < doc.packs.length; i++) {
        const packName = doc.packs[i];
        if (!isSafePackPath(packName)) {
          errors.push(`${label} packs[${i}] 路径非法 ${JSON.stringify(packName)}`);
        } else if (seenPacks.has(packName)) {
          errors.push(`${label} packs 存在重复项 ${packName}`);
        } else {
          seenPacks.add(packName);
        }
      }
      const hasPackMeta = isPlainObject(doc.packMeta) && Object.keys(doc.packMeta).length > 0;
      if (hasPackMeta) {
        for (const [packName, meta] of Object.entries(doc.packMeta)) {
          if (!seenPacks.has(packName) || !isPlainObject(meta) ||
              !Number.isInteger(meta.bytes) || meta.bytes <= 0 ||
              !Number.isInteger(meta.stories) || meta.stories <= 0) {
            errors.push(`${label} packMeta[${JSON.stringify(packName)}] 元信息无效`);
          }
        }
      }
      for (const [assetPath, ref] of Object.entries(doc.byPath)) {
        if (!STORY_PATH_PATTERN.test(assetPath)) {
          errors.push(`${label} byPath 键非法 ${JSON.stringify(assetPath)}`);
          continue;
        }
        if (Number.isInteger(ref)) {
          if (ref < 0 || ref >= doc.packs.length) {
            errors.push(`${label} byPath[${JSON.stringify(assetPath)}] 分包索引越界 ${ref}`);
          }
        } else if (Array.isArray(ref) && ref.length === 2 && Number.isInteger(ref[0]) && STORY_ID_PATTERN.test(ref[1])) {
          if (ref[0] < 0 || ref[0] >= doc.packs.length) {
            errors.push(`${label} byPath[${JSON.stringify(assetPath)}] 分包索引越界 ${ref[0]}`);
          }
        } else {
          errors.push(`${label} byPath[${JSON.stringify(assetPath)}] 引用格式无效`);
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
      fp: extractShortFp(entry),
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

    if (Object.hasOwn(filesMap, "story-index.json")) {
      const indexDoc = filesMap["story-index.json"];
      const check = validateStoryFile(indexDoc, "story-index.json");
      if (!check.valid) {
        return { valid: false, mode: "index", index: null, errors: check.errors, warnings: [] };
      }
      const mode = indexDoc.packs.some((p) => p.includes("/")) ? "maintenance" : "pack";
      const counts = isPlainObject(indexDoc.counts)
        ? indexDoc.counts
        : {
          stories: new Set(Object.entries(indexDoc.byPath).map(([assetPath, ref]) =>
            Array.isArray(ref) ? ref[1] : assetPath.slice(-36, -4))).size,
          paths: Object.keys(indexDoc.byPath).length,
          packs: indexDoc.packs.length,
        };
      return {
        valid: true,
        mode,
        index: {
          schemaVersion: SCHEMA_VERSION,
          kind: "story-index",
          mode,
          counts,
          packs: [...indexDoc.packs],
          ...(isPlainObject(indexDoc.packMeta) && Object.keys(indexDoc.packMeta).length
            ? { packMeta: indexDoc.packMeta }
            : {}),
          byPath: indexDoc.byPath,
        },
        errors: [],
        warnings: [],
      };
    }

    const errors = [];
    const warnings = [];
    const packs = [];
    const packIndexMap = new Map();
    const byPath = Object.create(null);
    const storyOwners = new Map();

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
      let packIdx = packIndexMap.get(relPath);
      if (packIdx === undefined) {
        packIdx = packs.length;
        packs.push(relPath);
        packIndexMap.set(relPath, packIdx);
      }
      for (const [storyId, entry] of sortedEntries(doc.stories)) {
        if (storyOwners.has(storyId)) {
          errors.push(`重复剧情哈希 ${storyId}: ${storyOwners.get(storyId)} / ${relPath}`);
          continue;
        }
        storyOwners.set(storyId, relPath);
        const selfFile = storyId + ".bin";
        for (const assetPath of [...entry.paths].sort()) {
          if (Object.hasOwn(byPath, assetPath)) {
            const existing = byPath[assetPath];
            const ownerPack = packs[Array.isArray(existing) ? existing[0] : existing];
            const ownerId = Array.isArray(existing) ? existing[1] : assetPath.slice(-36, -4);
            errors.push(`重复剧情路径 ${assetPath}: ${ownerPack}#${ownerId} / ${relPath}#${storyId}`);
            continue;
          }
          const remoteFile = assetPath.slice(assetPath.lastIndexOf("/") + 1);
          byPath[assetPath] = remoteFile === selfFile ? packIdx : [packIdx, storyId];
        }
      }
    }

    const sortedByPath = Object.create(null);
    for (const key of Object.keys(byPath).sort()) sortedByPath[key] = byPath[key];

    const storyCount = storyOwners.size;
    const pathCount = Object.keys(sortedByPath).length;
    const index = storyCount > 0 ? {
      schemaVersion: SCHEMA_VERSION,
      kind: "story-index",
      mode: "maintenance",
      counts: {
        stories: storyCount,
        paths: pathCount,
        packs: packs.length,
      },
      packs,
      byPath: sortedByPath,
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

  function extractStoryAssetPath(url) {
    if (typeof url !== "string" || !url) return null;
    const clean = url.split(/[?#]/u, 1)[0];
    if (/^https?:\/\//iu.test(clean)) {
      if (!clean.startsWith(GAME_PRODUCT_PREFIX)) return null;
      const rel = clean.slice(GAME_PRODUCT_PREFIX.length);
      return STORY_PATH_PATTERN.test(rel) ? rel : null;
    }
    const relMatch = RELATIVE_STORY_PATH_PATTERN.exec(clean);
    return relMatch ? relMatch[1] : null;
  }

  function lookupStoryIndex(storyIndex, url) {
    if (!isPlainObject(storyIndex) || !Array.isArray(storyIndex.packs) || !isPlainObject(storyIndex.byPath)) {
      return null;
    }
    const assetPath = extractStoryAssetPath(url);
    if (!assetPath || !Object.hasOwn(storyIndex.byPath, assetPath)) return null;
    const ref = storyIndex.byPath[assetPath];
    let packIdx;
    let storyId;
    if (Number.isInteger(ref)) {
      packIdx = ref;
      storyId = assetPath.slice(-36, -4);
    } else if (Array.isArray(ref) && ref.length === 2 && Number.isInteger(ref[0]) && typeof ref[1] === "string") {
      packIdx = ref[0];
      storyId = ref[1];
    } else {
      return null;
    }
    const pack = storyIndex.packs[packIdx];
    if (!isSafePackPath(pack) || !STORY_ID_PATTERN.test(storyId)) return null;
    return { pack, storyId, assetPath };
  }

  function utf8ByteLength(text) {
    if (typeof Buffer !== "undefined" && typeof Buffer.byteLength === "function") {
      return Buffer.byteLength(text, "utf8");
    }
    return toUtf8Bytes(text).length;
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
    const hashFn = typeof options.hashFn === "function" ? options.hashFn : sha256Hex;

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
        const fp = extractShortFp(entry);
        items.push({
          relPath,
          storyId,
          paths: [...entry.paths].sort(),
          fileSpeakers,
          localSpeakers,
          fp,
          lines,
          choices,
          fullSkip,
        });
      }
    }

    const packs = Object.create(null);
    const packNames = [];
    const packMeta = Object.create(null);
    const byPath = Object.create(null);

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
      packNames.push(packName);
      packMeta[packName] = {
        bytes,
        sha256: hashFn(serialized),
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
      if (item.fp) compact.fp = item.fp;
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

      const packIdx = packNo - 1;
      const selfFile = item.storyId + ".bin";
      for (const assetPath of item.paths) {
        const remoteFile = assetPath.slice(assetPath.lastIndexOf("/") + 1);
        byPath[assetPath] = remoteFile === selfFile ? packIdx : [packIdx, item.storyId];
      }
    }
    flushPack();

    const sortedByPath = Object.create(null);
    for (const k of Object.keys(byPath).sort()) sortedByPath[k] = byPath[k];

    const index = {
      schemaVersion: SCHEMA_VERSION,
      kind: "story-index",
      counts: {
        stories: items.length,
        paths: Object.keys(sortedByPath).length,
        packs: packNames.length,
      },
      packs: packNames,
      packMeta,
      byPath: sortedByPath,
    };

    return { index, packs };
  }

  return {
    SCHEMA_VERSION,
    FINGERPRINT_VERSION,
    FINGERPRINT_SHORT_LEN,
    GAME_PRODUCT_PREFIX,
    STORY_ID_PATTERN,
    STORY_BIN_FILE_PATTERN,
    STORY_PATH_PATTERN,
    STORY_SLUG_PATTERN,
    PACK_REL_PATH_PATTERN,
    STORY_CATEGORIES,
    SHARED_PATH_ROOTS,
    STORY_META_TYPES,
    DEFAULT_PACK_TARGET_BYTES,
    PACK_HARD_LIMIT_BYTES,
    sha256Hex,
    utf8ByteLength,
    isSafePackPath,
    isAllowedPackInIndex,
    detectStoryFileKind,
    validateSpeakerMap,
    mergeSpeakers,
    extractLineZh,
    extractChoicesZh,
    extractFullSkipZh,
    computeSourceFingerprint,
    computeMaintenanceFingerprint,
    computeRuntimeFingerprint,
    validateSourceFingerprint,
    validateCompactFp,
    extractShortFp,
    validateStoryMeta,
    validateStoryPathsForEntry,
    validateStoryFile,
    resolveStoryPatchFromDoc,
    validateStoryCollection,
    buildStoryIndexFromFiles,
    extractStoryAssetPath,
    lookupStoryIndex,
    packStories,
  };
});
