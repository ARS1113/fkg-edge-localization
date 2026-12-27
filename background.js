const product = "https://dugrqaqinbtcq.cloudfront.net/product/ynnFQcGDLfaUcGhp/";
importScripts("story-paths.js");
importScripts("src/shared/locale-schema.js");
importScripts("src/shared/story-schema.js");
const storyFolders = ["character story", "main and event story"];
const storyFilename = /^[a-f0-9]{32}\.bin$/u;
const readerPage = "catalog-reader.html";
const coreUiFiles = ["layout.json", "interface.json", "character-menu.json", "equipment-menu.json", "additional-menus.json", "general-menus.json"];
const dataFolders = ["stages", "items", "equipment", "garden", "archive", "story-meta", "flower-memory"];
let pendingRedirects = Promise.resolve();

function entriesOf(value) {
  return Object.entries(value ?? {}).filter(([, text]) => typeof text === "string" && text.trim());
}

function mergeEntries(target, value) {
  for (const [source, text] of entriesOf(value)) target[source] = text;
}

function rowsOf(value, field) {
  return (Array.isArray(value) ? value : []).filter((row) => {
    if (!Array.isArray(row) || typeof row[0] !== "string" || typeof row[1] !== "string") return false;
    if (["patterns", "itemPatterns", "itemRichPatterns", "whalePatterns", "missionPatterns", "htmlPatterns"].includes(field)) {
      try {
        new RegExp(row[0], "u");
        if (row[2] !== undefined && !Array.isArray(row[2])) return false;
      } catch {
        console.warn("[FKG 汉化] 略过无效的匹配规则", row[0]);
        return false;
      }
    }
    return true;
  });
}

function valuesByName(files) {
  return Object.keys(files).sort().map((name) => files[name]);
}

function buildCatalog(folders) {
  const files = Object.assign(Object.create(null), folders.ui?.json, ...dataFolders.map((name) => folders[name]?.json));
  const [layout, common, characterMenu, equipmentMenu, additionalMenus, generalMenus] = coreUiFiles.map((name) => files[name] ?? {});
  const extraUi = Object.fromEntries(Object.entries(files).filter(([name]) => !coreUiFiles.includes(name)));
  const ui = { ...common, entries: Object.create(null), patterns: [], itemPatterns: [], richEntries: [], itemRichPatterns: [],
    systemTemplates: Object.create(null), textTemplates: Object.create(null), placeholderEntries: Object.create(null),
    htmlEntries: Object.create(null), htmlPatterns: [], scopedEntries: Object.create(null), scopedEntryGroups: Object.create(null),
    keywordDescriptions: [], keywordCharacterEntries: Object.create(null),
    bookProfileEntries: Object.create(null), graphicPreview: Object.create(null),
    materialEntries: Object.create(null), equipmentLevelBases: Object.create(null), giftEntries: Object.create(null), gardenItemEntries: Object.create(null) };
  const flowerMemory = { names: Object.create(null), text: Object.create(null), abilities: Object.create(null), abilityGroups: [] };
  // Send each table once. The page indexes its files after extension messaging.
  const storySpeakerGroups = [];
  for (const file of [layout, common, ...valuesByName(folders.skills.json), generalMenus, ...valuesByName(extraUi)]) {
    for (const field of ["entries", "systemTemplates", "textTemplates", "placeholderEntries", "htmlEntries", "bookProfileEntries", "graphicPreview", "materialEntries", "equipmentLevelBases", "giftEntries", "gardenItemEntries"]) {
      mergeEntries(ui[field], file[field]);
    }
    for (const field of ["patterns", "itemPatterns", "richEntries", "itemRichPatterns", "htmlPatterns"]) ui[field].push(...rowsOf(file[field], field));
    for (const [scope, entries] of Object.entries(file.scopedEntries ?? {})) {
      ui.scopedEntries[scope] ??= Object.create(null);
      mergeEntries(ui.scopedEntries[scope], entries);
    }
    for (const [scope, groups] of Object.entries(file.scopedEntryGroups ?? {})) {
      if (!Array.isArray(groups) || !groups.length) continue;
      ui.scopedEntryGroups[scope] ??= [];
      ui.scopedEntryGroups[scope].push(...groups);
    }
    if (Array.isArray(file.keywordDescriptions)) {
      ui.keywordDescriptions.push(...file.keywordDescriptions.filter((row) =>
        Array.isArray(row) && typeof row[0] === "string" && row[0].trim() && typeof row[1] === "string" && row[1].trim()));
    }
    mergeEntries(ui.keywordCharacterEntries, file.keywordCharacterEntries);
    mergeEntries(flowerMemory.names, file.flowerMemoryNames);
    for (const field of ["flowerMemoryEntries", "flowerMemoryAbilityFragments"]) {
      mergeEntries(flowerMemory.text, file[field]);
    }
    mergeEntries(flowerMemory.abilities, file.flowerMemoryAbilities);
    if (Array.isArray(file.flowerMemoryAbilityGroups)) {
      flowerMemory.abilityGroups.push(...file.flowerMemoryAbilityGroups);
    }
    const addSpeakerGroup = (group) => {
      const names = entriesOf(group?.names);
      if (!names.length || !Array.isArray(group?.files)) return;
      const groupFiles = group.files.filter(name => typeof name === "string" && storyFilename.test(name));
      if (groupFiles.length) storySpeakerGroups.push({ files: groupFiles, names: Object.fromEntries(names) });
    };
    const hasSingle = Object.hasOwn(file, "storySpeakers");
    const hasGroups = Object.hasOwn(file, "storySpeakerGroups");
    if (hasSingle && !hasGroups) {
      addSpeakerGroup(file.storySpeakers);
    } else if (hasGroups && !hasSingle && file.storySpeakerGroups && !Array.isArray(file.storySpeakerGroups) &&
        typeof file.storySpeakerGroups === "object") {
      for (const group of valuesByName(file.storySpeakerGroups)) addSpeakerGroup(group);
    }
  }
  for (const [source, text] of Object.entries(ui.equipmentLevelBases)) {
    if (!Object.hasOwn(ui.materialEntries, source)) ui.materialEntries[source] = text;
  }
  const characters = FKGLocaleSchema.extractCharactersFromFiles(folders.characters?.json ?? {});
  ui.patterns.push(...characters.flatMap((file) => rowsOf(file.patterns, "patterns")));
  ui.worldSearch = files["world-search.json"]?.worldSearch;
  ui.enchant = files["equipment-enchant.json"]?.enchant;
  ui.exchangeTerms = files["item-exchanges.json"]?.exchangeTerms;
  const gacha = files["gacha-seed-and-ticket.json"]?.gacha;
  ui.gacha = { entries: Object.fromEntries(entriesOf(gacha?.entries)), patterns: rowsOf(gacha?.patterns, "patterns") };
  const present = files["present-sources.json"]?.presentSources;
  ui.presentSources = {
    entries: Object.fromEntries(entriesOf(present?.entries)),
    names: Object.fromEntries(entriesOf(present?.names)),
    patterns: rowsOf(present?.patterns, "patterns"),
    datePatterns: rowsOf(present?.datePatterns, "patterns"),
  };
  const battleSkills = folders.skills.json["battle-skill-templates.json"]?.battleSkills;
  ui.battleSkills = { names: Object.fromEntries(entriesOf(battleSkills?.names)), patterns: rowsOf(battleSkills?.patterns, "patterns") };
  const characterShared = {
    entries: Object.create(null),
    keywords: Object.create(null),
    abilities: [],
    abilityGroups: [],
  };
  mergeEntries(characterShared.entries, files["character-common.json"]?.characterEntries);
  mergeEntries(characterShared.entries, battleSkills?.characterEntries);
  for (const [key, words] of Object.entries(folders.skills.json["ability-keywords.json"]?.keywords ?? {})) {
    if (!key.trim() || !Array.isArray(words)) continue;
    const list = words.filter((word) => typeof word === "string" && word.trim());
    if (list.length) characterShared.keywords[key] = [...new Set([...(characterShared.keywords[key] ?? []), ...list])];
  }
  const abilityShared = folders.skills.json["ability-shared.json"];
  for (const row of abilityShared?.sharedAbilities ?? []) {
    if (Array.isArray(row) && typeof row[0] === "string" && row[0].trim() && typeof row[1] === "string" && row[1].trim()) {
      characterShared.abilities.push(row);
    }
  }
  if (Array.isArray(abilityShared?.sharedAbilityGroups)) {
    characterShared.abilityGroups.push(...abilityShared.sharedAbilityGroups);
  }
  ui.navigationHelp = Object.fromEntries(entriesOf(files["navigation-help.json"]?.navigationHelp));
  ui.leaderCard = files["leader-card.json"]?.leaderCard;
  ui.skinShop = files["skin-and-packs.json"]?.skinShop;
  ui.whaleEntries = Object.fromEntries(entriesOf(files["whale-cruiser.json"]?.whaleEntries));
  ui.whalePatterns = rowsOf(files["whale-cruiser.json"]?.whalePatterns, "whalePatterns");
  ui.normalizedBlocklist = files['locale-policies.json']?.normalizedBlocklist ?? [];
  const templates = files["text-templates.json"];
  for (const field of ["itemDialogTemplates", "sourceTemplates", "dynamicTemplates", "templateArguments", "contextualTemplates", "templateArgEntries"]) ui[field] = templates?.[field];
  const missions = files["missions.json"];
  ui.missions = { entries: Object.fromEntries(entriesOf(missions?.missionEntries)),
    rewards: Object.fromEntries(entriesOf(missions?.missionRewardEntries)),
    patterns: rowsOf(missions?.missionPatterns, "missionPatterns") };
  const voiceSubtitles = FKGLocaleSchema.extractVoiceMapFromFiles(folders["voice-subtitles"]?.json ?? {});
  const storyIndex = FKGStorySchema.buildStoryIndexFromFiles(folders.stories?.json ?? {});
  return { ui, characters, characterShared, characterMenu, equipmentMenu, additionalMenus, generalMenus, flowerMemory, storySpeakerGroups,
    voiceSubtitles, ...(storyIndex ? { storyIndex } : {}) };
}

const maxRedirectRules = 5000;
const maxDynamicRules = 30000;
const maxRegexRules = 1000;
const storyRuleStart = 50000;
const storySuffixGuardId = storyRuleStart + maxRedirectRules;
const safeActions = new Set(["block", "allow", "allowAllRequests", "upgradeScheme"]);
const eventRoot = "assets/event/";
const resourceTypes = ["xmlhttprequest", "other"];

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

function buildStoryRules(folders) {
  const destinations = new Map();
  for (const directory of storyFolders) {
    for (const file of folders[directory] ?? []) {
      if (typeof file !== "string" || !storyFilename.test(file)) continue;
      if (destinations.has(file)) throw new Error("重复的剧情文件名 " + file);
      destinations.set(file, directory);
    }
  }
  const meta = folders["story-meta"]?.json ?? {};
  const pathIndex = Object.hasOwn(meta, "story-paths.json")
    ? meta["story-paths.json"]?.storyPaths
    : (folders.ui?.json?.["story-paths.json"] ?? {storyPaths: {}}).storyPaths;
  validateStoryPaths(pathIndex, destinations);
  const storyIndex = FKGStorySchema.buildStoryIndexFromFiles(folders.stories?.json ?? {});
  const jsonByPath = storyIndex?.byPath ?? null;
  const jsonCoveredFiles = jsonByPath
    ? new Set(Object.keys(jsonByPath).map(path => path.slice(path.lastIndexOf("/") + 1)))
    : null;
  const rules = [];
  for (const [file, directory] of [...destinations].sort(([a], [b]) => a.localeCompare(b))) {
    const paths = [...(pathIndex[file] ?? [])].sort();
    let filters;
    if (paths.length) {
      const remaining = jsonByPath ? paths.filter(path => !Object.hasOwn(jsonByPath, path)) : paths;
      filters = remaining.map(path => ({ urlFilter: "|" + product + path + "^" }));
    } else if (jsonCoveredFiles && jsonCoveredFiles.has(file)) {
      filters = [];
    } else {
      filters = [{ regexFilter: "^" + escapeRegex(product + eventRoot) + "(?:[^/?#]+/)*" + escapeRegex(file) + "(?:\\?[^#]*)?$" }];
    }
    for (const filter of filters) rules.push({
      id: storyRuleStart + rules.length,
      priority: 1,
      action: { type: "redirect", redirect: { extensionPath: "/locales/zh-CN/" + encodeURIComponent(directory) + "/" + file } },
      condition: { ...filter, isUrlFilterCaseSensitive: true, resourceTypes },
    });
  }
  if (rules.some(rule => rule.condition.urlFilter)) {
    // DNR's separator also accepts path punctuation. Keep redirects limited to exact
    // asset URLs and their query strings with one shared, higher priority rule.
    // The redirect itself checks the full hash. Avoid repeating a character class
    // 32 times here, which would exceed Chromium's compiled regex memory limit.
    rules.push({
      id: storySuffixGuardId,
      priority: 2,
      action: { type: "allow" },
      condition: {
        regexFilter: "^" + escapeRegex(product + eventRoot) + "(?:[a-zA-Z0-9_-]+/)*[a-f0-9]+\\.bin[^a-zA-Z0-9_.%?-]",
        isUrlFilterCaseSensitive: true,
        resourceTypes,
      },
    });
  }
  return rules;
}

function ruleKey(rule) {
  return JSON.stringify([
    rule.priority, rule.action.type, rule.action.redirect?.extensionPath,
    rule.condition.urlFilter, rule.condition.regexFilter,
    rule.condition.isUrlFilterCaseSensitive, [...(rule.condition.resourceTypes ?? [])].sort(),
  ]);
}

async function updateStoryRedirects(folders) {
  const dnr = chrome.declarativeNetRequest;
  const rules = buildStoryRules(folders);
  const existing = await dnr.getDynamicRules();
  const isStoryRule = rule => rule.id >= storyRuleStart && rule.id <= storySuffixGuardId;
  const current = new Map(existing.filter(isStoryRule).map(rule => [rule.id, rule]));
  const others = existing.filter(rule => !isStoryRule(rule));
  const expected = new Map(rules.map(rule => [rule.id, rule]));
  const dynamic = [...others, ...rules];
  const count = dynamic.length;
  const unsafe = dynamic.filter(rule => !safeActions.has(rule.action.type)).length;
  const regex = dynamic.filter(rule => rule.condition.regexFilter).length;
  const limits = { count, unsafe, regex, maxDynamicRules, maxRedirectRules, maxRegexRules };
  if (count > maxDynamicRules || unsafe > maxRedirectRules || regex > maxRegexRules) {
    throw new Error("剧情重定向配额不足 " + JSON.stringify(limits));
  }
  if (unsafe >= maxRedirectRules * 0.8) {
    console.warn("[FKG 汉化] 动态重定向规则已达到配额的 80%", limits);
  }
  const changed = (rule, byId) => !byId.has(rule.id) || ruleKey(rule) !== ruleKey(byId.get(rule.id));
  const removeRuleIds = [...current.values()].filter(rule => changed(rule, expected)).map(rule => rule.id);
  const addRules = rules.filter(rule => changed(rule, current));
  if (removeRuleIds.length || addRules.length) {
    try {
      await dnr.updateDynamicRules({ removeRuleIds, addRules });
    } catch (error) {
      throw new Error("剧情重定向注册失败 " + JSON.stringify(limits) + "\n" + String(error), { cause: error });
    }
  }
  const redirects = rules.filter(rule => rule.action.type === "redirect");
  return { count: redirects.length, regex: redirects.filter(rule => rule.condition.regexFilter).length };
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== "localization-folders" || !sender.tab || sender.url !== chrome.runtime.getURL(readerPage)) return;
  const { folders } = message;
  const update = pendingRedirects.then(() => updateStoryRedirects(folders));
  pendingRedirects = update.catch(error => console.warn("[FKG 汉化]", error));
  update.then(redirects => ({ redirects }), error => ({ error: String(error) }))
    .then(status => ({ ...buildCatalog(folders), storyRedirectStatus: status }))
    .then(respond, error => respond({ error: String(error) }));
  return true;
});
