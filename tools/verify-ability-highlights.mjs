import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import { storyMetaFiles } from "./story-speakers.mjs";

const require = createRequire(import.meta.url);
const localeSchema = require("../src/shared/locale-schema.js");

const root = new URL("../", import.meta.url);
const read = (name) => readFileSync(new URL(name, root), "utf8").replace(/^\uFEFF/u, "");
const parse = (name) => JSON.parse(read(name));
const catalogRoot = "locales/zh-CN/";

// Game's original ConstAbility.COLOR_PATTERN from index.js
const GAME_COLOR_PATTERN = /敵数|自身|([斬打突魔](?:属性)*)|([x0-9次.]+ターン)|([0-9.]+～[0-9.]+)|([0-9敵全x.\n]+[倍人体回個%])/gu;

function loadFolders() {
  const folders = Object.fromEntries([
    ["ui", "ui and others"], ["stages", "stages"], ["items", "items"], ["equipment", "equipment"],
    ["garden", "garden"], ["archive", "archive"], ["story-meta", "story-meta"], ["flower-memory", "flower-memory"],
    ["skills", "skills"], ["characters", "characters"], ["voice-subtitles", "voice-subtitles"],
  ].map(([key, dir]) => [
    key,
    {
      json: Object.fromEntries(
        (key === "story-meta"
          ? storyMetaFiles(new URL(catalogRoot + dir + "/", root))
          : readdirSync(new URL(catalogRoot + dir + "/", root)).filter((n) => n.endsWith(".json")).sort()
        ).map((n) => [n, parse(catalogRoot + dir + "/" + n)])
      ),
    },
  ]));
  for (const dir of ["character story", "main and event story"]) {
    const dirUrl = new URL(catalogRoot + dir + "/", root);
    folders[dir] = existsSync(dirUrl)
      ? readdirSync(dirUrl).filter((n) => n.endsWith(".bin")).sort()
      : [];
  }
  return folders;
}

function bootRuntime(folders) {
  const noop = { addListener() {} };
  const bgCtx = vm.createContext({
    chrome: {
      runtime: {
        getURL: (p) => "chrome-extension://test/" + p.replace(/^\/+/, ""),
        onMessage: noop, onInstalled: noop, onStartup: noop,
      },
      declarativeNetRequest: {
        getDynamicRules: async () => [],
        updateDynamicRules: async () => {},
        MAX_NUMBER_OF_DYNAMIC_AND_SESSION_RULES: 30000,
        MAX_NUMBER_OF_REGEX_RULES: 1000,
      },
    },
    importScripts: (file) => vm.runInContext(read(file), bgCtx, { filename: file }),
    console, URL,
  });
  vm.runInContext(read("background.js") + "\nglobalThis.__bg = { buildCatalog };", bgCtx, { filename: "background.js" });
  const catalog = bgCtx.__bg.buildCatalog(folders);

  const handlers = new Map();
  const context = vm.createContext({
    console,
    location: { origin: "https://dugrqaqinbtcq.cloudfront.net" },
    document: { readyState: "complete" },
    queueMicrotask,
    setInterval() { return 1; },
    clearInterval() {},
    postMessage() {},
    addEventListener(name, cb) {
      if (!handlers.has(name)) handlers.set(name, []);
      handlers.get(name).push(cb);
    },
  });
  vm.runInContext("window=globalThis", context);
  const manifest = parse("manifest.json");
  for (const file of manifest.content_scripts.filter((s) => s.world === "MAIN").flatMap((s) => s.js)) {
    vm.runInContext(read(file), context, { filename: file });
  }
  const ns = context.__FKG_L10N__;
  const windowRef = vm.runInContext("window", context);
  for (const handler of handlers.get("message") ?? []) {
    handler({
      source: windowRef,
      origin: context.location.origin,
      data: { channel: "fkg-localization-v1", type: "catalog", ...catalog },
    });
  }
  ns.state.fontReady = true;
  ns.state.entityReady = true;
  return { ns, catalog };
}

function simulateNativeTagged(ja, kwIdMap) {
  const styles = { default: { fill: "#FFFFED" }, other: { fill: "#00FF00" } };
  const lines = ja.split("\n").map((line) => {
    // 1. Replace 【keyword】 with <idN>keyword</idN>
    let out = line.replace(/【([^】]+)】/gu, (m, word) => {
      const id = kwIdMap.get(word);
      if (!id) return word;
      const tag = `id${id}`;
      styles[tag] = { fill: "#55CCFF" };
      return `<${tag}>${word}</${tag}>`;
    });
    // 2. Per-line COLOR_PATTERN when line has no '-'
    if (!line.includes("-")) {
      // Only wrap outside existing <idN>...</idN>
      const parts = out.split(/(<id\d+>[^<>]*<\/id\d+>)/gu);
      out = parts.map((seg) => {
        if (/^<id\d+>/.test(seg)) return seg;
        return seg.replace(GAME_COLOR_PATTERN, (m) => `<other>${m}</other>`);
      }).join("");
    }
    return out;
  });
  return { tagged: lines.join("\n"), styles };
}

function parseRichTags(html) {
  const tags = [];
  let plain = "";
  let pos = 0;
  const re = /<([A-Za-z][\w-]*)>([^<>]*)<\/\1>/gu;
  let m;
  let last = 0;
  while ((m = re.exec(html)) !== null) {
    plain += html.slice(last, m.index);
    const start = plain.length;
    plain += m[2];
    tags.push({ tag: m[1], text: m[2], start, end: plain.length });
    last = m.index + m[0].length;
    pos = last;
  }
  plain += html.slice(last);
  const malformed = /<\/?[A-Za-z][\w-]*>/u.test(plain);
  return { plain, tags, malformed };
}

function collectAllAbilityRows(folders) {
  const rows = [];
  const sharedFile = folders.skills.json["ability-shared.json"] ?? {};
  for (const row of sharedFile.sharedAbilities ?? []) {
    rows.push({ src: "skills/ability-shared.json", ja: row[0], zh: row[1], width: row[2] ?? null });
  }
  for (const group of sharedFile.sharedAbilityGroups ?? []) {
    if (typeof group?.ja !== "string" || typeof group?.zh !== "string" || !Array.isArray(group.values)) continue;
    for (const raw of group.values) {
      const params = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : { n: raw };
      const fill = (tpl) => tpl.replace(/\{([A-Za-z0-9_]+)\}/gu, (m, name) =>
        Object.hasOwn(params, name) ? String(params[name]) : m);
      rows.push({ src: "skills/ability-shared.json", ja: fill(group.ja), zh: fill(group.zh), width: group.width ?? null });
    }
  }
  for (const item of localeSchema.extractCharacterEntriesFromFiles(folders.characters.json)) {
    for (const row of item.record.abilities ?? []) {
      rows.push({ src: `characters/${item.label}`, ja: row[0], zh: row[1], width: row[2] ?? null });
    }
  }
  return rows;
}

function runAudit(ns, folders, { strictKeywords = false, strictD1 = false } = {}) {
  const keywords = folders.skills.json["ability-keywords.json"]?.keywords ?? {};
  const kwIdMap = new Map();
  const idToKw = new Map();
  let nextId = 1;
  for (const key of Object.keys(keywords).sort()) {
    const id = nextId++;
    kwIdMap.set(key, id);
    idToKw.set(`id${id}`, key);
  }

  // Shared alias map for ambiguity reporting
  const aliasToJa = new Map();
  for (const [jaKw, aliases] of Object.entries(keywords)) {
    for (const a of aliases) {
      if (!aliasToJa.has(a)) aliasToJa.set(a, []);
      aliasToJa.get(a).push(jaKw);
    }
  }
  const sharedAliases = Object.fromEntries([...aliasToJa.entries()].filter(([, ks]) => ks.length > 1));

  const rows = collectAllAbilityRows(folders);
  const seenKeys = new Map();
  const baselineEntries = {};

  let unclosedBrackets = 0;
  let nestedBrackets = 0;
  let malformedTags = 0;
  let idempotencyFailures = 0;
  let rawContractMismatches = 0;
  let numberMismatches = 0;
  let abilityKeyCollisions = 0;
  let unmappedKeywordCount = 0;
  let unregisteredJaKeywordCount = 0;
  let sameLineAmbiguityCount = 0;
  let rowsWithOtherTag = 0;
  let totalOtherSpans = 0;
  let totalIdSpans = 0;
  let logicalLineMismatchCount = 0;
  let wholeBlockFallbackCount = 0;
  let lostNativeIdCount = 0;
  let extraNativeIdCount = 0;
  let misalignedIdAliasCount = 0;
  let crossLineKeywordBorrowCount = 0;
  const lostNativeIdSamples = [];
  const extraNativeIdSamples = [];
  const misalignedAliasSamples = [];
  const unmappedSamples = [];
  const sandwichLines = [];
  const renderBaselineEntries = {};

  for (const row of rows) {
    const { src, ja, zh, width } = row;
    const key = ns.api.abilityKey(ja);

    if (!seenKeys.has(key)) seenKeys.set(key, new Set());
    seenKeys.get(key).add(JSON.stringify([zh, width]));

    // Bracket syntax checks
    const openCount = (zh.match(/【/gu) || []).length;
    const closeCount = (zh.match(/】/gu) || []).length;
    if (openCount !== closeCount) unclosedBrackets++;
    if (/【[^】]*【/u.test(zh)) nestedBrackets++;

    // Raw contract check: translateRichText(ja, undefined, true) === zh
    const rawOut = ns.api.translateRichText(ja, undefined, true);
    if (rawOut !== zh) rawContractMismatches++;
    if (ns.api.numbers(ja) !== ns.api.numbers(zh)) numberMismatches++;

    // Per-logical-line keyword mapping & D2-a sandwich audit
    const jaLines = ja.split("\n");
    const zhLines = zh.split("\n");
    if (jaLines.length !== zhLines.length) logicalLineMismatchCount++;
    const pairs = jaLines.length === zhLines.length
      ? jaLines.map((jl, i) => [jl, zhLines[i], i])
      : [[ja, zh, -1]];

    for (const [jl, zl, li] of pairs) {
      const jaKws = [...jl.matchAll(/【([^】]+)】/gu)].map((m) => m[1]);
      const zhBrackets = [...zl.matchAll(/【([^】]+)】/gu)].map((m) => m[1]);
      const remaining = [...zhBrackets];
      for (const k of jaKws) {
        const aliases = ns.api.resolveKeywordAliases(k);
        if (!aliases.length) {
          unregisteredJaKeywordCount++;
          continue;
        }
        const idx = remaining.findIndex((b) => aliases.includes(b));
        if (idx === -1) {
          unmappedKeywordCount++;
          unmappedSamples.push({ src, line: li, kw: k, aliases, ja: jl, zh: zl });
        } else {
          remaining.splice(idx, 1);
        }
      }
      const distinctJa = [...new Set(jaKws)];
      for (const [, ks] of Object.entries(sharedAliases)) {
        if (ks.filter((k) => distinctJa.includes(k)).length > 1) {
          sameLineAmbiguityCount++;
        }
      }
      if (/至(?:回合|战斗|讨伐)结束[:：]/u.test(zl)) {
        sandwichLines.push({ src, line: li, ja: jl, zh: zl });
      }
    }

    // Deduplicated runtime rich-text simulation per unique abilityKey
    if (!Object.hasOwn(baselineEntries, key)) {
      const { tagged, styles } = simulateNativeTagged(ja, kwIdMap);
      const rendered = ns.api.translateRichText(tagged, styles, false);
      const parsed = parseRichTags(rendered);
      if (parsed.malformed) malformedTags++;

      // Idempotency: re-running translateRichText on already-rendered Chinese should not corrupt tags
      const secondPass = ns.api.translateRichText(rendered, styles, false);
      if (secondPass !== rendered) idempotencyFailures++;

      const idTags = parsed.tags.filter((t) => /^id\d+$/u.test(t.tag));
      const otherTags = parsed.tags.filter((t) => t.tag === "other");
      if (otherTags.length > 0) rowsWithOtherTag++;
      totalIdSpans += idTags.length;
      totalOtherSpans += otherTags.length;

      const partyOut = ns.api.translatePartyAbilityText(ja);

      // 4-dimensional runtime native <idN> audit: ID set, count, logical line, and wrapped ZH alias ownership
      const taggedLines = tagged.split("\n");
      const renderedLines = rendered.split("\n");
      const allTaggedIds = new Set([...tagged.matchAll(/<(id\d+)>/gu)].map((m) => m[1]));
      const stableKeywords = [];
      if (taggedLines.length !== renderedLines.length) {
        wholeBlockFallbackCount++;
      } else {
        for (let li = 0; li < taggedLines.length; li++) {
          const expCounts = new Map();
          for (const [, tag] of taggedLines[li].matchAll(/<(id\d+)>[^<>]*<\/\1>/gu)) {
            expCounts.set(tag, (expCounts.get(tag) ?? 0) + 1);
          }
          const actCounts = new Map();
          for (const [, tag, zhWord] of renderedLines[li].matchAll(/<(id\d+)>([^<>]*)<\/\1>/gu)) {
            actCounts.set(tag, (actCounts.get(tag) ?? 0) + 1);
            const kw = idToKw.get(tag);
            const validAliases = kw ? ns.api.resolveKeywordAliases(kw) : [];
            if (!kw || !validAliases.includes(zhWord)) {
              misalignedIdAliasCount++;
              if (misalignedAliasSamples.length < 15) {
                misalignedAliasSamples.push({ key, line: li, tag, kw, zhWord, validAliases });
              }
            }
            if (kw) stableKeywords.push({ keyword: kw, zh: zhWord, line: li });
          }
          for (const [tag, expN] of expCounts) {
            const actN = actCounts.get(tag) ?? 0;
            if (actN < expN) {
              lostNativeIdCount += expN - actN;
              if (lostNativeIdSamples.length < 15) {
                lostNativeIdSamples.push({ key, line: li, tag, kw: idToKw.get(tag), expN, actN, renderedLine: renderedLines[li] });
              }
            }
          }
          for (const [tag, actN] of actCounts) {
            const expN = expCounts.get(tag) ?? 0;
            if (actN > expN) {
              extraNativeIdCount += actN - expN;
              if (expN === 0 && allTaggedIds.has(tag)) crossLineKeywordBorrowCount += actN;
              if (extraNativeIdSamples.length < 15) {
                extraNativeIdSamples.push({ key, line: li, tag, kw: idToKw.get(tag), expN, actN, renderedLine: renderedLines[li] });
              }
            }
          }
        }
      }

      const sha = (s) => createHash("sha256").update(s).digest("hex").slice(0, 12);
      renderBaselineEntries[key] = {
        width,
        plainHash: sha(parsed.plain),
        partyHash: partyOut ? sha(partyOut) : null,
        keywords: stableKeywords,
        otherCount: otherTags.length,
      };

      baselineEntries[key] = {
        ja,
        rawZh: zh,
        width,
        plainText: parsed.plain,
        renderedRich: rendered,
        partyMarked: partyOut ?? null,
        idTags: idTags.map((t) => [t.tag, t.text, t.start, t.end]),
        otherTags: otherTags.map((t) => [t.text, t.start, t.end]),
      };
    }
  }

  for (const vals of seenKeys.values()) {
    if (vals.size > 1) abilityKeyCollisions++;
  }

  // Fixture verification
  const fixtures = parse("tools/fixtures/ability-highlights.json");
  const fixtureResults = [];
  for (const tc of fixtures.cases) {
    let rendered;
    if (tc.skipCatalogLookup) {
      // Inject temporary mock entry if runtime supports it, else verify after cleanup
      const mockKey = ns.api.abilityKey(tc.source);
      const had = ns.state.catalog.richEntries.has(mockKey);
      const prev = ns.state.catalog.richEntries.get(mockKey);
      ns.state.catalog.richEntries.set(mockKey, [tc.mockZh, undefined]);
      try {
        rendered = ns.api.translateRichText(tc.nativeTagged, tc.styles, false);
      } finally {
        if (had) ns.state.catalog.richEntries.set(mockKey, prev);
        else ns.state.catalog.richEntries.delete(mockKey);
      }
    } else {
      rendered = ns.api.translateRichText(tc.nativeTagged, tc.styles, false);
    }
    const parsed = parseRichTags(rendered);
    assert.equal(parsed.malformed, false, `Fixture ${tc.id} produced malformed tags: ${rendered}`);
    if (tc.expectedPlain) {
      assert.equal(parsed.plain, tc.expectedPlain, `Fixture ${tc.id} plain mismatch`);
    }
    for (const forb of tc.forbiddenTags ?? []) {
      assert.equal(
        parsed.tags.some((t) => t.tag === forb),
        false,
        `Fixture ${tc.id} emitted forbidden tag <${forb}>: ${rendered}`
      );
    }
    for (const expKw of tc.expectedKeywordTags ?? []) {
      if (tc.category === "ambiguity-guard" && !strictD1) continue;
      assert.equal(
        parsed.tags.some((t) => t.tag === expKw.tag && t.text === expKw.text),
        true,
        `Fixture ${tc.id} missing keyword tag <${expKw.tag}>${expKw.text}</${expKw.tag}> in: ${rendered}`
      );
    }
    if (strictD1) {
      const otherTexts = parsed.tags.filter((t) => t.tag === "other").map((t) => t.text);
      for (const tok of tc.expectedAutoHighlightTokensAfterD1 ?? []) {
        assert.equal(
          otherTexts.includes(tok),
          true,
          `Fixture ${tc.id} missing auto <other>${tok}</other> in: ${rendered}`
        );
      }
      for (const tok of tc.forbiddenAutoTokens ?? []) {
        assert.equal(
          otherTexts.includes(tok),
          false,
          `Fixture ${tc.id} wrongly auto-highlighted <other>${tok}</other> in: ${rendered}`
        );
      }
      if (tc.hyphenLineMustKeepPlain) {
        assert.equal(
          rendered.split("\n").includes(tc.hyphenLineMustKeepPlain),
          true,
          `Fixture ${tc.id} altered hyphen divider line: ${rendered}`
        );
      }
    }
    fixtureResults.push({ id: tc.id, plain: parsed.plain, rendered });
  }

  assert.equal(unclosedBrackets, 0, `Found ${unclosedBrackets} unclosed 【】`);
  assert.equal(nestedBrackets, 0, `Found ${nestedBrackets} nested 【】`);
  assert.equal(malformedTags, 0, `Found ${malformedTags} malformed HTML tags`);
  assert.equal(idempotencyFailures, 0, `Found ${idempotencyFailures} idempotency failures`);
  assert.equal(rawContractMismatches, 0, `Found ${rawContractMismatches} translateRichText(..., true) mismatches`);
  assert.equal(numberMismatches, 0, `Found ${numberMismatches} number mismatches`);
  assert.equal(abilityKeyCollisions, 0, `Found ${abilityKeyCollisions} abilityKey collisions`);
  if (strictKeywords) {
    assert.equal(unmappedKeywordCount, 0, `Found ${unmappedKeywordCount} unmapped keyword occurrences`);
    assert.equal(lostNativeIdCount, 0, `Found ${lostNativeIdCount} lost native <idN> tags: ${JSON.stringify(lostNativeIdSamples.slice(0, 3))}`);
    assert.equal(extraNativeIdCount, 0, `Found ${extraNativeIdCount} extra native <idN> tags: ${JSON.stringify(extraNativeIdSamples.slice(0, 3))}`);
    assert.equal(misalignedIdAliasCount, 0, `Found ${misalignedIdAliasCount} misaligned <idN> alias tags: ${JSON.stringify(misalignedAliasSamples.slice(0, 3))}`);
    assert.equal(crossLineKeywordBorrowCount, 0, `Found ${crossLineKeywordBorrowCount} cross-line <idN> borrows`);
    assert.equal(logicalLineMismatchCount, 0, `Found ${logicalLineMismatchCount} logical line count mismatches`);
  }

  return {
    summary: {
      totalAbilityRows: rows.length,
      uniqueAbilityKeys: Object.keys(baselineEntries).length,
      normalizedKeywordCount: ns.state.catalog.character.normalizedKeywords.size,
      unclosedBrackets,
      nestedBrackets,
      malformedTags,
      idempotencyFailures,
      rawContractMismatches,
      numberMismatches,
      abilityKeyCollisions,
      unmappedKeywordCount,
      unregisteredJaKeywordCount,
      lostNativeIdCount,
      extraNativeIdCount,
      misalignedIdAliasCount,
      crossLineKeywordBorrowCount,
      logicalLineMismatchCount,
      wholeBlockFallbackCount,
      sameLineAmbiguityCount,
      d2aSandwichLinesCount: sandwichLines.length,
      rowsWithOtherTag,
      totalIdSpans,
      totalOtherSpans,
      fixtureCount: fixtures.cases.length,
      sharedAliases,
    },
    unmappedSamples,
    lostNativeIdSamples,
    extraNativeIdSamples,
    misalignedAliasSamples,
    sandwichLines,
    fixtureResults,
    entries: baselineEntries,
    renderBaseline: {
      version: 1,
      uniqueAbilityKeys: Object.keys(renderBaselineEntries).length,
      entries: renderBaselineEntries,
    },
  };
}

function compareRenderBaselines(prev, curr) {
  const diffs = { missingKeys: [], extraKeys: [], widthDiffs: [], plainDiffs: [], partyDiffs: [], keywordDiffs: [], otherCountDiffs: [] };
  const prevEntries = prev.entries ?? {};
  const currEntries = curr.entries ?? {};
  for (const [key, oldRow] of Object.entries(prevEntries)) {
    const newRow = currEntries[key];
    if (!newRow) { diffs.missingKeys.push(key); continue; }
    if ((oldRow.width ?? null) !== (newRow.width ?? null)) diffs.widthDiffs.push(key);
    if (oldRow.plainHash !== newRow.plainHash) diffs.plainDiffs.push(key);
    if (oldRow.partyHash !== newRow.partyHash) diffs.partyDiffs.push(key);
    if (JSON.stringify(oldRow.keywords) !== JSON.stringify(newRow.keywords)) diffs.keywordDiffs.push(key);
    if (oldRow.otherCount !== newRow.otherCount) diffs.otherCountDiffs.push(key);
  }
  for (const key of Object.keys(currEntries)) {
    if (!Object.hasOwn(prevEntries, key)) diffs.extraKeys.push(key);
  }
  assert.equal(diffs.missingKeys.length, 0, `Render baseline missing keys: ${diffs.missingKeys.length}`);
  assert.equal(diffs.widthDiffs.length, 0, `Render baseline width diffs: ${diffs.widthDiffs.length}`);
  assert.equal(diffs.plainDiffs.length, 0, `Render baseline plainText diffs: ${diffs.plainDiffs.length}`);
  assert.equal(diffs.partyDiffs.length, 0, `Render baseline partyMarked diffs: ${diffs.partyDiffs.length}`);
  assert.equal(diffs.keywordDiffs.length, 0, `Render baseline keyword ownership diffs: ${diffs.keywordDiffs.length}`);
  assert.equal(diffs.otherCountDiffs.length, 0, `Render baseline otherCount diffs: ${diffs.otherCountDiffs.length}`);
  return diffs;
}

function compareBaselines(prev, curr, { allowD1Highlights = false, allowD2Approved = false } = {}) {
  const diffs = {
    missingKeys: [],
    rawZhDiffs: [],
    plainTextDiffs: [],
    widthDiffs: [],
    idTagDiffs: [],
    otherTagAddedKeys: 0,
    otherTagRemovedKeys: [],
  };
  for (const [key, oldRow] of Object.entries(prev.entries)) {
    const newRow = curr.entries[key];
    if (!newRow) {
      diffs.missingKeys.push(key);
      continue;
    }
    if (oldRow.width !== newRow.width) diffs.widthDiffs.push({ key, old: oldRow.width, new: newRow.width });
    if (oldRow.rawZh !== newRow.rawZh) diffs.rawZhDiffs.push({ key, old: oldRow.rawZh, new: newRow.rawZh });
    if (oldRow.plainText !== newRow.plainText) diffs.plainTextDiffs.push({ key, old: oldRow.plainText, new: newRow.plainText });
    if (JSON.stringify(oldRow.idTags) !== JSON.stringify(newRow.idTags)) {
      diffs.idTagDiffs.push({ key, old: oldRow.idTags, new: newRow.idTags });
    }
    const oldOther = oldRow.otherTags.map((t) => t[0]);
    const newOther = newRow.otherTags.map((t) => t[0]);
    if (newOther.length > oldOther.length) diffs.otherTagAddedKeys++;
    if (oldOther.some((t) => !newOther.includes(t))) {
      diffs.otherTagRemovedKeys.push({ key, oldOther, newOther });
    }
  }
  assert.equal(diffs.missingKeys.length, 0, `Missing baseline keys: ${diffs.missingKeys.length}`);
  assert.equal(diffs.widthDiffs.length, 0, `Layout width diffs: ${diffs.widthDiffs.length}`);
  if (!allowD2Approved) {
    assert.equal(diffs.plainTextDiffs.length, 0, `Unexpected plainText diffs: ${diffs.plainTextDiffs.length}`);
  }
  if (!allowD1Highlights && !allowD2Approved) {
    assert.equal(diffs.rawZhDiffs.length, 0, `Unexpected rawZh diffs: ${diffs.rawZhDiffs.length}`);
    assert.equal(diffs.idTagDiffs.length, 0, `Unexpected idTag diffs: ${diffs.idTagDiffs.length}`);
    assert.equal(diffs.otherTagRemovedKeys.length, 0, `Lost <other> tags on ${diffs.otherTagRemovedKeys.length} keys`);
  }
  return diffs;
}

const args = process.argv.slice(2);
const writeIdx = args.indexOf("--write-baseline");
const compareIdx = args.indexOf("--compare");
const writeRenderIdx = args.indexOf("--write-render-baseline");
const compareRenderIdx = args.indexOf("--compare-render-baseline");
const strictKeywords = args.includes("--strict-keywords");
const strictD1 = args.includes("--strict-d1");
const allowD1Highlights = args.includes("--allow-d1-highlights");
const allowD2Approved = args.includes("--allow-d2-approved");

const folders = loadFolders();
const { ns } = bootRuntime(folders);
const report = runAudit(ns, folders, { strictKeywords, strictD1 });

if (writeIdx !== -1 && args[writeIdx + 1]) {
  writeFileSync(args[writeIdx + 1], JSON.stringify(report, null, 2) + "\n", "utf8");
  console.log(`D0 baseline written to: ${args[writeIdx + 1]}`);
}

if (writeRenderIdx !== -1 && args[writeRenderIdx + 1]) {
  writeFileSync(args[writeRenderIdx + 1], JSON.stringify(report.renderBaseline, null, 2) + "\n", "utf8");
  console.log(`Render baseline written to: ${args[writeRenderIdx + 1]}`);
}

if (compareIdx !== -1 && args[compareIdx + 1]) {
  const prev = JSON.parse(readFileSync(args[compareIdx + 1], "utf8"));
  const diffs = compareBaselines(prev, report, { allowD1Highlights, allowD2Approved });
  console.log("Baseline comparison:", {
    missingKeys: diffs.missingKeys.length,
    rawZhDiffs: diffs.rawZhDiffs.length,
    plainTextDiffs: diffs.plainTextDiffs.length,
    widthDiffs: diffs.widthDiffs.length,
    idTagDiffs: diffs.idTagDiffs.length,
    otherTagAddedKeys: diffs.otherTagAddedKeys,
    otherTagRemovedKeys: diffs.otherTagRemovedKeys.length,
  });
}

if (compareRenderIdx !== -1 && args[compareRenderIdx + 1]) {
  const prev = JSON.parse(readFileSync(args[compareRenderIdx + 1], "utf8"));
  const diffs = compareRenderBaselines(prev, report.renderBaseline);
  console.log("Render baseline comparison:", {
    missingKeys: diffs.missingKeys.length,
    extraKeys: diffs.extraKeys.length,
    widthDiffs: diffs.widthDiffs.length,
    plainDiffs: diffs.plainDiffs.length,
    partyDiffs: diffs.partyDiffs.length,
    keywordDiffs: diffs.keywordDiffs.length,
    otherCountDiffs: diffs.otherCountDiffs.length,
  });
}

console.log("Summary:", JSON.stringify(report.summary, null, 2));
