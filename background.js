const channel = "fkg-localization-v1";
const gameUrl = /^https:\/\/dugrqaqinbtcq\.cloudfront\.net\/product\/ynnFQcGDLfaUcGhp\/index\.html(?:[?#]|$)/;
const storyRequest = "^https://dugrqaqinbtcq\\.cloudfront\\.net/product/ynnFQcGDLfaUcGhp/assets/event/";
const readerPage = "catalog-reader.html";
const coreUiFiles = ["layout.json", "interface.json", "character-menu.json", "equipment-menu.json", "additional-menus.json", "general-menus.json"];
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
    if (field === "patterns" || field === "itemRichPatterns" || field === "whalePatterns") {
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
  const files = folders.ui.json;
  const [layout, common, characterMenu, equipmentMenu, additionalMenus, generalMenus] = coreUiFiles.map((name) => files[name] ?? {});
  const extraUi = Object.fromEntries(Object.entries(files).filter(([name]) => !coreUiFiles.includes(name)));
  const ui = { ...common, entries: Object.create(null), patterns: [], richEntries: [], itemRichPatterns: [],
    bookProfileEntries: Object.create(null), graphicPreview: Object.create(null),
    materialEntries: Object.create(null), giftEntries: Object.create(null), gardenItemEntries: Object.create(null) };
  const flowerMemory = { names: Object.create(null), text: Object.create(null) };
  for (const file of [layout, common, ...valuesByName(folders.skills.json), generalMenus, ...valuesByName(extraUi)]) {
    for (const field of ["entries", "bookProfileEntries", "graphicPreview", "materialEntries", "giftEntries", "gardenItemEntries"]) {
      mergeEntries(ui[field], file[field]);
    }
    for (const field of ["patterns", "richEntries", "itemRichPatterns"]) ui[field].push(...rowsOf(file[field], field));
    mergeEntries(flowerMemory.names, file.flowerMemoryNames);
    for (const field of ["flowerMemoryEntries", "flowerMemoryAbilityFragments", "flowerMemoryAbilities"]) {
      mergeEntries(flowerMemory.text, file[field]);
    }
  }
  const characters = valuesByName(folders.characters.json).filter((file) =>
    typeof file.baseName === "string" && file.baseName.trim() &&
    typeof file.variant === "string" && typeof file.displayName === "string" && file.displayName.trim());
  ui.patterns.push(...characters.flatMap((file) => rowsOf(file.patterns, "patterns")));
  ui.worldSearch = files["world-search.json"]?.worldSearch;
  ui.enchant = files["equipment-enchant.json"]?.enchant;
  ui.exchangeTerms = files["item-exchanges.json"]?.exchangeTerms;
  const gacha = files["gacha-seed-and-ticket.json"]?.gacha;
  ui.gacha = { entries: Object.fromEntries(entriesOf(gacha?.entries)), patterns: rowsOf(gacha?.patterns, "patterns") };
  ui.navigationHelp = Object.fromEntries(entriesOf(files["navigation-help.json"]?.navigationHelp));
  ui.whaleEntries = Object.fromEntries(entriesOf(files["whale-cruiser.json"]?.whaleEntries));
  ui.whalePatterns = rowsOf(files["whale-cruiser.json"]?.whalePatterns, "whalePatterns");
  return { ui, characters, characterMenu, equipmentMenu, additionalMenus, generalMenus, flowerMemory };
}

async function updateStoryRedirects(files) {
  const dnr = chrome.declarativeNetRequest;
  const rules = [...files].sort().map((file, index) => ({
    id: index + 1,
    priority: 1,
    action: { type: "redirect", redirect: { extensionPath: `/locales/zh-CN/story/${file}` } },
    condition: {
      regexFilter: storyRequest + "(?:[^/?]+/)*" + file.replace(".", "\\.") + "([?].*)?$",
      isUrlFilterCaseSensitive: true,
      resourceTypes: ["xmlhttprequest", "other"],
    },
  }));
  const current = await dnr.getDynamicRules();
  if (current.length === rules.length && rules.every((rule) => current.some((old) =>
    old.id === rule.id && old.condition.regexFilter === rule.condition.regexFilter &&
    old.action.redirect?.extensionPath === rule.action.redirect.extensionPath))) return;
  await dnr.updateDynamicRules({ removeRuleIds: current.map(({ id }) => id), addRules: rules });
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type === "localization-folders" && sender.tab &&
      sender.url === chrome.runtime.getURL(readerPage)) {
    const { folders } = message;
    pendingRedirects = pendingRedirects.then(() => updateStoryRedirects(folders.story)).catch((error) =>
      console.warn("[FKG 汉化] 剧情补丁注册失败", error));
    pendingRedirects.then(() => buildCatalog(folders)).then(respond, (error) => respond({ error: String(error) }));
    return true;
  }
  if (message?.channel !== channel || message.type !== "translate" || !sender.tab ||
      !gameUrl.test(sender.url ?? "")) return;
  chrome.tabs.sendMessage(sender.tab.id, message, { frameId: 0 }).then(respond, () => respond(null));
  return true;
});
