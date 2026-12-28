(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === "object") {
    root.FKGLocaleSchema = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const SCHEMA_VERSION = 2;
  const VOICE_RESOURCE_PATTERN = /^[cf]\/[1-9]\d*\/[a-z0-9_]+$/u;
  const CHARACTER_REVIEW_FIELDS = new Set(["loginBonusEntries", "loginBonusReview"]);

  function isPlainObject(value) {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
  }

  function isNonEmptyString(value) {
    return typeof value === "string" && value.trim().length > 0;
  }

  function isValidSamePersonId(value) {
    return value === undefined || value === null || (Number.isInteger(value) && value > 0);
  }

  function sortedEntries(filesMap) {
    if (!isPlainObject(filesMap)) return [];
    return Object.keys(filesMap).sort().map((name) => [name, filesMap[name]]);
  }

  function detectCharacterFileKind(doc) {
    if (!isPlainObject(doc)) return "invalid";
    const hasBundle = Object.hasOwn(doc, "bundle");
    const hasCharacters = Object.hasOwn(doc, "characters");
    const hasVariants = Object.hasOwn(doc, "variants");
    const hasSchema = Object.hasOwn(doc, "schemaVersion");

    if (hasBundle || hasCharacters) {
      if (doc.bundle !== "characters" || !Array.isArray(doc.characters) || hasVariants || Object.hasOwn(doc, "baseName")) {
        return "invalid";
      }
      if (hasSchema && doc.schemaVersion !== SCHEMA_VERSION) return "invalid";
      return "bundle";
    }
    if (hasSchema || hasVariants) {
      if (doc.schemaVersion !== SCHEMA_VERSION || !Array.isArray(doc.variants) || !isNonEmptyString(doc.baseName)) {
        return "invalid";
      }
      if (!isValidSamePersonId(doc.samePersonId)) return "invalid";
      return "v2";
    }
    if (isNonEmptyString(doc.baseName) && typeof doc.variant === "string" && isNonEmptyString(doc.displayName)) {
      return "v1";
    }
    return "invalid";
  }

  function isValidCharacterRecord(record) {
    return isPlainObject(record) &&
      isNonEmptyString(record.baseName) &&
      typeof record.variant === "string" &&
      isNonEmptyString(record.displayName);
  }

  function stripWrapperMeta(record, stripReview = false) {
    const out = {};
    for (const key of Object.keys(record)) {
      if (key === "schemaVersion" || key === "samePersonId") continue;
      if (stripReview && CHARACTER_REVIEW_FIELDS.has(key)) continue;
      out[key] = record[key];
    }
    return out;
  }

  function stripCharacterForRuntime(record) {
    return isPlainObject(record) ? stripWrapperMeta(record, true) : record;
  }

  function stripCharacterFileForRuntime(doc) {
    const res = extractCharacterEntriesFromFile(doc);
    if (!res.valid) return null;
    return {
      schemaVersion: SCHEMA_VERSION,
      bundle: "characters",
      characters: res.entries.map((item) => stripCharacterForRuntime(item.record)),
    };
  }

  function extractCharacterEntriesFromFile(doc, fileName = "") {
    const kind = detectCharacterFileKind(doc);
    if (kind === "invalid") return { kind, entries: [], valid: false };
    const entries = [];
    if (kind === "v1") {
      entries.push({
        kind,
        fileName,
        label: fileName,
        variantIndex: null,
        samePersonId: doc.samePersonId ?? null,
        record: doc,
      });
    } else if (kind === "v2") {
      const baseName = doc.baseName;
      const samePersonId = doc.samePersonId ?? null;
      for (let i = 0; i < doc.variants.length; i++) {
        const raw = doc.variants[i];
        if (!isPlainObject(raw)) return { kind: "invalid", entries: [], valid: false };
        if (Object.hasOwn(raw, "baseName") && raw.baseName !== baseName) {
          return { kind: "invalid", entries: [], valid: false };
        }
        const record = Object.assign({ baseName }, stripWrapperMeta(raw));
        if (!isValidCharacterRecord(record)) return { kind: "invalid", entries: [], valid: false };
        entries.push({
          kind,
          fileName,
          label: fileName ? `${fileName}#v${i}` : `#v${i}`,
          variantIndex: i,
          samePersonId,
          record,
        });
      }
    } else if (kind === "bundle") {
      for (let i = 0; i < doc.characters.length; i++) {
        const raw = doc.characters[i];
        if (!isPlainObject(raw)) return { kind: "invalid", entries: [], valid: false };
        const record = stripWrapperMeta(raw);
        if (!isValidCharacterRecord(record)) return { kind: "invalid", entries: [], valid: false };
        entries.push({
          kind,
          fileName,
          label: fileName ? `${fileName}#${i}` : `#${i}`,
          variantIndex: i,
          samePersonId: raw.samePersonId ?? null,
          record,
        });
      }
    }
    return { kind, entries, valid: entries.length > 0 };
  }

  function extractCharactersFromFile(doc) {
    const res = extractCharacterEntriesFromFile(doc);
    return res.valid ? res.entries.map((item) => item.record) : [];
  }

  function extractCharactersFromFiles(filesMap, { stripReview = false } = {}) {
    const out = [];
    for (const [fileName, doc] of sortedEntries(filesMap)) {
      const res = extractCharacterEntriesFromFile(doc, fileName);
      if (!res.valid) continue;
      for (const item of res.entries) {
        out.push(stripReview ? stripCharacterForRuntime(item.record) : item.record);
      }
    }
    return out;
  }

  function extractCharacterEntriesFromFiles(filesMap) {
    const out = [];
    for (const [fileName, doc] of sortedEntries(filesMap)) {
      const res = extractCharacterEntriesFromFile(doc, fileName);
      if (!res.valid) continue;
      for (const item of res.entries) out.push(item);
    }
    return out;
  }

  function auditCharacterMasterIds(entries) {
    const seen = new Map();
    const duplicates = [];
    for (const item of entries) {
      const record = item.record ?? item;
      const label = item.label ?? record.displayName ?? "";
      for (const id of Array.isArray(record.masterCharacterIds) ? record.masterCharacterIds : []) {
        if (seen.has(id)) {
          duplicates.push({ id, first: seen.get(id), second: label });
        } else {
          seen.set(id, label);
        }
      }
    }
    return { uniqueCount: seen.size, duplicates };
  }

  function detectVoiceFileKind(doc) {
    if (!isPlainObject(doc)) return "invalid";
    const hasBundle = Object.hasOwn(doc, "bundle");
    const hasVariants = Object.hasOwn(doc, "variants");
    const hasSchema = Object.hasOwn(doc, "schemaVersion");
    const hasVoices = Object.hasOwn(doc, "voices");

    if (hasBundle) {
      if (doc.bundle !== "voice-subtitles" || !isPlainObject(doc.voices) || hasVariants) {
        return "invalid";
      }
      if (hasSchema && doc.schemaVersion !== SCHEMA_VERSION) return "invalid";
      return "bundle";
    }
    if (hasSchema || hasVariants) {
      if (doc.schemaVersion !== SCHEMA_VERSION || !Array.isArray(doc.variants) || !isNonEmptyString(doc.baseName) || hasVoices) {
        return "invalid";
      }
      if (!isValidSamePersonId(doc.samePersonId)) return "invalid";
      return "v2";
    }
    if (isPlainObject(doc.voices)) {
      return "v1";
    }
    return "invalid";
  }

  function extractVoiceEntriesFromFile(doc, fileName = "") {
    const kind = detectVoiceFileKind(doc);
    if (kind === "invalid") return { kind, entries: [], valid: false };
    const entries = [];
    if (kind === "v1") {
      const characterVersion = typeof doc.characterVersion === "string" ? doc.characterVersion : "";
      for (const [resource, line] of Object.entries(doc.voices)) {
        const isCompact = typeof line === "string" || line === null;
        const zhCN = isCompact ? line : (isPlainObject(line) ? line.zhCN : undefined);
        const ja = isPlainObject(line) ? line.ja : undefined;
        const source = isPlainObject(line) ? line.source : undefined;
        entries.push({
          kind,
          fileName,
          label: fileName,
          variantIndex: null,
          characterVersion,
          resource,
          zhCN,
          ja,
          source,
          isCompact,
        });
      }
      return { kind, entries, valid: true };
    }
    if (kind === "v2") {
      if (!doc.variants.length) return { kind: "invalid", entries: [], valid: false };
      for (let i = 0; i < doc.variants.length; i++) {
        const block = doc.variants[i];
        if (!isPlainObject(block) || !isNonEmptyString(block.characterVersion) || !isPlainObject(block.voices)) {
          return { kind: "invalid", entries: [], valid: false };
        }
        for (const [resource, line] of Object.entries(block.voices)) {
          const isCompact = typeof line === "string";
          const zhCN = isCompact ? line : (isPlainObject(line) ? line.zhCN : undefined);
          const ja = isPlainObject(line) ? line.ja : undefined;
          const source = isPlainObject(line) ? line.source : undefined;
          entries.push({
            kind,
            fileName,
            label: fileName ? `${fileName}#v${i}` : `#v${i}`,
            variantIndex: i,
            characterVersion: block.characterVersion,
            resource,
            zhCN,
            ja,
            source,
            isCompact,
          });
        }
      }
      return { kind, entries, valid: true };
    }
    if (kind === "bundle") {
      for (const [resource, line] of Object.entries(doc.voices)) {
        const isCompact = typeof line === "string" || line === null;
        const zhCN = isCompact ? line : (isPlainObject(line) ? line.zhCN : undefined);
        entries.push({
          kind,
          fileName,
          label: fileName,
          variantIndex: null,
          characterVersion: "",
          resource,
          zhCN,
          ja: undefined,
          source: undefined,
          isCompact,
        });
      }
      return { kind, entries, valid: true };
    }
    return { kind: "invalid", entries: [], valid: false };
  }

  function extractVoiceMapFromFiles(filesMap) {
    const voiceSubtitles = Object.create(null);
    for (const [fileName, doc] of sortedEntries(filesMap)) {
      const res = extractVoiceEntriesFromFile(doc, fileName);
      if (!res.valid) continue;
      for (const item of res.entries) {
        if (!VOICE_RESOURCE_PATTERN.test(item.resource)) continue;
        if (item.zhCN === null) {
          voiceSubtitles[item.resource] = undefined;
          continue;
        }
        if (!isNonEmptyString(item.zhCN)) continue;
        voiceSubtitles[item.resource] =
          Object.hasOwn(voiceSubtitles, item.resource) && voiceSubtitles[item.resource] !== item.zhCN
            ? undefined
            : item.zhCN;
      }
    }
    return voiceSubtitles;
  }

  function stripVoiceSubtitlesFile(doc) {
    const res = extractVoiceEntriesFromFile(doc);
    if (!res.valid) return null;
    const voices = Object.create(null);
    let count = 0;
    for (const item of res.entries) {
      if (!VOICE_RESOURCE_PATTERN.test(item.resource)) continue;
      if (item.zhCN === null) {
        voices[item.resource] = null;
        count++;
        continue;
      }
      if (!isNonEmptyString(item.zhCN)) continue;
      voices[item.resource] =
        Object.hasOwn(voices, item.resource) && voices[item.resource] !== item.zhCN
          ? null
          : item.zhCN;
      count++;
    }
    if (!count) return null;
    return { schemaVersion: SCHEMA_VERSION, bundle: "voice-subtitles", voices };
  }

  return {
    SCHEMA_VERSION,
    VOICE_RESOURCE_PATTERN,
    isValidSamePersonId,
    detectCharacterFileKind,
    isValidCharacterRecord,
    stripCharacterForRuntime,
    stripCharacterFileForRuntime,
    extractCharacterEntriesFromFile,
    extractCharactersFromFile,
    extractCharactersFromFiles,
    extractCharacterEntriesFromFiles,
    auditCharacterMasterIds,
    detectVoiceFileKind,
    extractVoiceEntriesFromFile,
    extractVoiceMapFromFiles,
    stripVoiceSubtitlesFile,
  };
});
