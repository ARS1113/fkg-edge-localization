importScripts("src/shared/locale-schema.js");
importScripts("src/shared/story-schema.js");
const readerPage = "catalog-reader.html";
const coreUiFiles = ["layout.json", "interface.json", "menus.json"];
const dataFolders = ["stages", "items", "equipment", "garden", "archive", "story-meta", "flower-memory"];

function entriesOf(value) {
  return Object.entries(value ?? {}).filter(([, text]) => typeof text === "string" && text.trim());
}

function mergeEntries(target, value) {
  for (const [source, text] of entriesOf(value)) target[source] = text;
}

function rowsOf(value, field) {
  return (Array.isArray(value) ? value : []).filter((row) => {
    if (!Array.isArray(row) || typeof row[0] !== "string" || typeof row[1] !== "string") return false;
    if (["patterns", "itemPatterns", "itemRichPatterns", "whalePatterns", "missionPatterns", "storyTitlePatterns", "htmlPatterns"].includes(field)) {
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
  const [layout, common, menus] = coreUiFiles.map((name) => files[name] ?? {});
  const characterMenu = menus.character ?? {};
  const equipmentMenu = menus.equipment ?? {};
  const additionalMenus = menus.additional ?? {};
  const generalMenus = menus.general ?? {};
  const extraUi = Object.fromEntries(Object.entries(files).filter(([name]) => !coreUiFiles.includes(name)));
  const ui = { ...common, entries: Object.create(null), entryGroups: [], patterns: [], itemPatterns: [], richEntries: [], itemRichPatterns: [],
    systemTemplates: Object.create(null), textTemplates: Object.create(null), placeholderEntries: Object.create(null),
    htmlEntries: Object.create(null), htmlPatterns: [], scopedEntries: Object.create(null), scopedEntryGroups: Object.create(null),
    keywordDescriptions: [], keywordCharacterEntries: Object.create(null),
    bookProfileEntries: Object.create(null), graphicPreview: Object.create(null),
    materialEntries: Object.create(null), equipmentLevelBases: Object.create(null), equipmentSeriesBases: Object.create(null), giftEntries: Object.create(null), gardenItemEntries: Object.create(null) };
  const flowerMemory = { names: Object.create(null), text: Object.create(null), abilities: Object.create(null), abilityGroups: [] };
  // Send each table once. The page indexes its files after extension messaging.
  for (const file of [layout, common, ...valuesByName(folders.skills.json), generalMenus, ...valuesByName(extraUi)]) {
    for (const field of ["entries", "systemTemplates", "textTemplates", "placeholderEntries", "htmlEntries", "bookProfileEntries", "graphicPreview", "materialEntries", "equipmentLevelBases", "giftEntries", "gardenItemEntries"]) {
      mergeEntries(ui[field], file[field]);
    }
    for (const [source, spec] of Object.entries(file.equipmentSeriesBases ?? {})) {
      if (typeof spec === "string" && spec.trim()) ui.equipmentSeriesBases[source] = spec;
      else if (Array.isArray(spec) && typeof spec[0] === "string" && spec[0].trim() && Array.isArray(spec[1]) && spec[1].length) {
        ui.equipmentSeriesBases[source] = spec;
      }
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
    if (Array.isArray(file.entryGroups) && file.entryGroups.length) {
      ui.entryGroups.push(...file.entryGroups);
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
  }
  for (const [source, text] of Object.entries(ui.equipmentLevelBases)) {
    if (!Object.hasOwn(ui.materialEntries, source)) ui.materialEntries[source] = text;
  }
  const characters = FKGLocaleSchema.extractCharactersFromFiles(folders.characters?.json ?? {}, { stripReview: true });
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
  const stories = files["stage-story-titles.json"];
  // Only title sources and explicitly shared names may fill album templates.
  ui.storyTitleKeys = Object.entries(folders.stages?.json ?? {})
    .filter(([name]) => /^stage-(?:album-|main-|event-and-limited\.|substory\.|whale\.)/u.test(name))
    .flatMap(([, file]) => Object.keys(file.entries ?? {}));
  for (const file of Object.values(folders["story-meta"]?.json ?? {})) {
    ui.storyTitleKeys.push(...Object.keys(file.entries ?? {}));
  }
  if (Array.isArray(stories?.storyTitleBases)) {
    ui.storyTitleKeys.push(...stories.storyTitleBases.filter(key => typeof key === "string" && key.trim()));
  }
  ui.storyTitlePatterns = rowsOf(stories?.storyTitlePatterns, "storyTitlePatterns");
  const missions = files["missions.json"];
  ui.missions = { entries: Object.fromEntries(entriesOf(missions?.missionEntries)),
    rewards: Object.fromEntries(entriesOf(missions?.missionRewardEntries)),
    patterns: rowsOf(missions?.missionPatterns, "missionPatterns") };
  const voiceSubtitles = FKGLocaleSchema.extractVoiceMapFromFiles(folders["voice-subtitles"]?.json ?? {});
  const storyIndex = FKGStorySchema.buildStoryIndexFromFiles(folders.stories?.json ?? {});
  return { ui, characters, characterShared, characterMenu, equipmentMenu, additionalMenus, generalMenus, flowerMemory,
    voiceSubtitles, ...(storyIndex ? { storyIndex } : {}) };
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== "localization-folders" || !sender.tab || sender.url !== chrome.runtime.getURL(readerPage)) return;
  try {
    respond(buildCatalog(message.folders));
  } catch (error) {
    respond({ error: String(error) });
  }
  return true;
});
