(() => {
  "use strict";

  const channel = "fkg-localization-v1";
  const chineseFont = '"Noto Sans SC", "Microsoft YaHei", sans-serif';
  const japanese = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
  const send = (message) => window.postMessage({ channel, ...message }, location.origin);
  const normalize = (value) => value.replace(/\r\n/g, "\n").trim();
  const compact = (value) => value.replace(/\s/gu, "");
  const tags = (value) => value.match(/<\/?[A-Za-z][^<>]*>/gu) ?? [];
  const stripTags = (value) => value.replace(/<\/?[A-Za-z][^<>]*>/gu, "");
  const sameTags = (source, target) => tags(source).join("\n") === tags(target).join("\n");
  const numbers = (value) => (stripTags(value).normalize("NFKC")
    .match(/\d+(?:[.,]\d+)*/gu) ?? []).sort().join("|");
  const abilityKey = (value) => compact(stripTags(value).normalize("NFKC").replace(/[【】｛｝{}|]/gu, ""));
  const characterText = new Set();
  const otherEntityText = new Set();
  const battleSkillDescriptions = new Set();
  const characterNames = new Map();
  const untranslatedSkinText = new Set();
  const untranslatedSkinIds = new Set();
  const interfaceText = new Set();
  const requested = new Map();
  const waiting = new Map();
  const translated = new Map();
  const patched = new WeakSet();
  const literalText = new WeakSet();
  const fitting = new WeakSet();
  const fittedText = new WeakMap();
  const bookProfileText = new WeakSet();
  const graphicPreviewFields = new WeakMap();
  const detailWrapWidths = new WeakMap();
  const descriptionWrapWidths = new WeakMap();
  const equipmentFontSizes = new WeakMap();
  const wrapLocalizedAbility = new WeakSet();
  const texturePadding = new WeakMap();
  const paddingPatched = new WeakSet();
  const localizedStoryScripts = new WeakSet();
  const storyText = new WeakMap();
  const characterStatTitles = new WeakSet();
  const localizedPopupText = new WeakSet();
  const textFitBounds = new WeakMap();
  const whaleTextBounds = new WeakMap();
  const gardenItemText = new WeakSet();
  let catalog;
  let gameData;
  let revision = 0;
  let nextId = 1;
  let currentDialog = false;
  let gachaTextMode = () => undefined;
  let gachaScopeGame;
  let fontMetrics;
  let activeFontMetrics;
  let detailWrapWidth;

  function useChineseFont(style, scene = false) {
    const family = (Array.isArray(style.fontFamily) ? style.fontFamily.join(",") : style.fontFamily) ?? "";
    // The game's font-face named migmix1M is already the Bold file.
    const bold = scene || /migmix1M|TekitouPoem/i.test(family) ||
      style.fontWeight === "bold" || Number(style.fontWeight) >= 600;
    style.fontFamily = chineseFont;
    style.fontWeight = bold ? "700" : style.fontWeight;
    return style;
  }

  function installFontMetrics(metrics) {
    if (typeof metrics?.measureFont !== "function" || metrics === fontMetrics) return;
    const measure = metrics.measureFont;
    metrics.measureFont = function (fontString) {
      const match = activeFontMetrics && /^(.*?)([\d.]+)px (.+)$/u.exec(fontString);
      if (match && match[3] === activeFontMetrics.chineseFamily) {
        // Keep the original ascent and line height while Canvas measures
        // widths and draws glyphs using the Chinese font.
        const { prefix, family } = activeFontMetrics;
        return measure.call(this, `${prefix}${match[2]}px ${family}`);
      }
      return measure.call(this, fontString);
    };
    fontMetrics = metrics;
  }

  function withOriginalFontMetrics(originalStyle, chineseStyle, draw) {
    const previous = activeFontMetrics;
    const original = /^(.*?)[\d.]+px (.+)$/u.exec(originalStyle.toFontString?.() ?? "");
    const chinese = /[\d.]+px (.+)$/u.exec(chineseStyle.toFontString?.() ?? "");
    activeFontMetrics = original && chinese &&
      /migmix1M|TekitouPoem/i.test(original[2]) ?
      { prefix: original[1], family: original[2], chineseFamily: chinese[1] } : undefined;
    try {
      return draw();
    } finally {
      activeFontMetrics = previous;
    }
  }

  function collectCharacterText(game) {
    const data = game.masterdata?.MasterData?.Instance;
    const characters = data?.MasterCharacterList?.DataList;
    if (!characters?.length || characters === gameData) return;
    const related = new Map();
    for (const profile of catalog.characters) {
      const ids = Array.isArray(profile.masterCharacterIds) ? profile.masterCharacterIds.map(Number) : [];
      const targets = characters.filter((character) => ids.length ?
        ids.includes(Number(character.MasterCharacterID?.value)) :
        profile.names?.includes(normalize(character.Nickname ?? "")) ||
          (character.Nickname === profile.baseName && (character.dressName ?? "") === profile.variant));
      const books = new Set(targets.filter((character) => character.MasterCharacterBookID > 0)
        .map((character) => character.MasterCharacterBookID));
      for (const character of targets) related.set(character, profile);
      for (const character of characters) {
        if (!related.has(character) && books.has(character.MasterCharacterBookID) &&
            (character.dressName ?? "") === profile.variant) related.set(character, profile);
      }
    }
    const add = (value) => {
      if (typeof value !== "string" || !value.trim()) return;
      characterText.add(normalize(value));
      for (const line of value.split(/\r?\n/u)) {
        if (line.trim()) characterText.add(normalize(line));
      }
    };
    const get = (table, id) => id > 0 ? table?.Get?.(id) : undefined;
    collectUntranslatedSkins(data, related);
    otherEntityText.clear();
    battleSkillDescriptions.clear();
    characterText.clear();
    characterNames.clear();
    const skillIds = (character) => [character.BattleSkillID, character.BattleSkillID2, character.BattleSkillID3];
    const relatedSkillIds = new Set([...related.keys()].flatMap((character) =>
      skillIds(character).map(Number)).filter((id) => id > 0));
    for (const character of characters) {
      if (!related.has(character) && typeof character.Nickname === "string") {
        otherEntityText.add(normalize(character.Nickname));
      }
    }
    const unrelatedSkillIds = new Set(characters.filter((character) => !related.has(character)).flatMap((character) =>
      skillIds(character).map(Number)).filter((id) => id > 0 && !relatedSkillIds.has(id)));
    for (const id of unrelatedSkillIds) {
      const skill = get(data.MasterBattleSkillDataList, id);
      if (skill?.strName) otherEntityText.add(normalize(skill.strName));
      for (const value of [skill?.description?.(false), skill?.description?.(true)]) {
        if (typeof value === "string" && value.trim()) battleSkillDescriptions.add(normalize(value));
      }
    }
    for (const [character, profile] of related) {
      const label = character.getDressNameAndRealityText?.();
      if (label) characterNames.set(normalize(label), `★${character.Rarity}${profile.displayName}`);
      const item = get(data.MasterItemList, character.ItemID);
      add(item?.Description);
      const voice = game.resourcemanager?.VoiceType;
      const characterId = character.MasterCharacterID?.value;
      if (voice && characterId > 0) {
        for (const type of [voice.INTRODUCE, voice.FOREVER]) {
          add(data.MasterCharacterTextResourceList?.Get?.(characterId, type)?.text);
        }
      }
      for (const id of skillIds(character)) {
        const skill = get(data.MasterBattleSkillDataList, id);
        add(skill?.strName);
        add(skill?.description?.(false));
        add(skill?.description?.(true));
      }
      const leader = character.getLeaderSkillDescriptionData?.();
      for (const [key, value] of Object.entries(leader ?? {})) {
        if (/^description\d*$/i.test(key)) add(value);
      }
      for (const ability of character.GetAbilityList?.() ?? []) {
        for (const [key, value] of Object.entries(ability ?? {})) {
          if (/description/i.test(key)) add(value);
        }
      }
    }
    const bookIds = new Set([...related.keys()].map((character) => Number(character.MasterCharacterBookID)).filter((id) => id > 0));
    for (const item of data.MasterItemList?.DataList ?? []) {
      const exclusive = item.MasterEquipExclusiveValue?.some((id) => bookIds.has(Number(id)));
      if (!exclusive && !catalog.character.names.some((name) => item.Description?.includes(name) || item.strName?.includes(name))) {
        for (const value of [item.strName, item.Description, item.MasterEquipDescription]) {
          if (typeof value === "string" && value.trim()) otherEntityText.add(normalize(value));
        }
        continue;
      }
      add(item.strName);
      add(item.Description);
      add(item.MasterEquipDescription);
    }
    gameData = characters;
    revision++;
  }

  function skinTextKey(value) {
    return compact(value.normalize("NFKC").replace(/<br\s*\/?>/giu, ""));
  }

  function keepSkinText(value) {
    if (typeof value === "string" && value.trim()) untranslatedSkinText.add(skinTextKey(value));
  }

  function collectUntranslatedSkins(data, related) {
    untranslatedSkinText.clear();
    untranslatedSkinIds.clear();
    const known = new Set(catalog.characters.map(({ baseName }) => skinTextKey(baseName)));
    if (known.has("団長補佐ナズナ")) known.add("ナズナ");
    const items = data.MasterItemList;
    for (const skin of data.MasterSkinCharacterList?.DataList ?? []) {
      const owner = data.MasterCharacterList.Get?.(skin.CharacterID);
      if (owner && (related.has(owner) || known.has(skinTextKey(owner.Nickname ?? "")))) continue;
      untranslatedSkinIds.add(Number(skin.ID));
      const item = items?.Get?.(skin.ID);
      keepSkinText(item?.strName);
      keepSkinText(item?.Description);
    }
    const packIds = new Set((data.MasterPaymentItemPackList?.DataList ?? [])
      .filter(({ itemId }) => untranslatedSkinIds.has(Number(itemId))).map(({ packItemId }) => packItemId));
    const bonusGroups = new Set((data.MasterPaymentBonusList?.DataList ?? [])
      .filter(({ itemId }) => untranslatedSkinIds.has(Number(itemId))).map(({ groupId }) => groupId));
    for (const payment of data.MasterPaymentList?.DataList ?? []) {
      if (bonusGroups.size && bonusGroups.has(payment.getPlatformBonusGroup?.())) packIds.add(payment.MasterItemID);
    }
    for (const packId of packIds) {
      const name = items?.Get?.(packId)?.strName;
      if (isSkinPackTitle(name)) keepSkinText(name);
    }
  }

  function isSkinPackTitle(value) {
    return typeof value === "string" && /スキン|衣装|[４4]コマ劇場/u.test(value);
  }

  function requestTranslation(value) {
    if (requested.has(value) || requested.size >= 256 || value.length > 3500) return;
    const id = nextId++;
    requested.set(value, id);
    waiting.set(id, value);
    send({ type: "translate", id, text: value });
  }

  function watchInterfaceTemplates(templates) {
    if (!templates || patched.has(templates)) return;
    for (const [key, original] of Object.entries(templates)) {
      if (typeof original === "string") {
        interfaceText.add(normalize(original));
        continue;
      }
      if (typeof original !== "function") continue;
      templates[key] = function (...args) {
        const result = original.apply(this, args);
        if (typeof result === "string" && japanese.test(result) && interfaceText.size < 5000) {
          interfaceText.add(normalize(result));
        }
        return result;
      };
    }
    patched.add(templates);
  }

  function translateCapacityText(source) {
    const text = stripTags(source);
    if (!/(?:キャラクター所持枠|装備所持枠|所持枠\s*[0-9０-９])/u.test(text) &&
        !/華霊石(?:所持数|\s*[（(](?:有償|無償)[）)])\s*[0-9０-９]/u.test(text)) return source;
    const capacity = (label) => label === "キャラクター所持枠" ? "角色容量" : "装备容量";
    return source
      .replace(/華霊石を(.*?)消費して/gsu, "消耗$1华灵石，")
      .replace(/(キャラクター所持枠|装備所持枠)を\s*(.*?)\s*増加しますか？/gsu,
        (_, label, amount) => `将${capacity(label)}增加 ${amount} 格吗？`)
      .replace(/(キャラクター所持枠|装備所持枠)を増やしますか？/gu,
        (_, label) => `要扩充${capacity(label)}吗？`)
      .replace(/(キャラクター所持枠|装備所持枠)を増やしました/gu,
        (_, label) => `已扩充${capacity(label)}`)
      .replace(/(キャラクター所持枠|装備所持枠)が最大です。/gu,
        (_, label) => `${capacity(label)}已达上限。`)
      .replace(/これ以上(?:キャラクター所持枠|装備所持枠)を増やす事[はが]出来ません。/gu, "无法继续扩充。")
      .replace(/キャラクター所持枠/gu, "角色容量")
      .replace(/装備所持枠/gu, "装备容量")
      .replace(/所持枠/gu, "容量")
      .replace(/華霊石\s*[（(]有償[）)]/gu, "华灵石（付费）")
      .replace(/華霊石\s*[（(]無償[）)]/gu, "华灵石（免费）")
      .replace(/華霊石/gu, "华灵石")
      .replace(/所持数/gu, "持有数量");
  }

  function getItemTranslation(source) {
    if (untranslatedSkinText.has(skinTextKey(source))) return source;
    return catalog.ui.giftEntries?.[source] ?? catalog.ui.materialEntries?.[source] ??
      catalog.ui.normalizedItemEntries?.get(compact(source.normalize("NFKC"))) ??
      catalog.flowerMemory.names[source] ?? catalog.flowerMemory.normalizedNames.get(compact(source.normalize("NFKC")));
  }

  function getFlowerMemoryText(source) {
    return catalog.flowerMemory.text[source] ??
      catalog.flowerMemory.normalizedText.get(compact(source.normalize("NFKC")));
  }

  function getGachaEntry(source) {
    const entries = catalog.ui.gacha?.entries;
    return entries && Object.hasOwn(entries, source) ? entries[source] :
      catalog.ui.normalizedGachaEntries.get(compact(source.normalize("NFKC")));
  }

  function translateGachaText(source) {
    const entry = getGachaEntry(source);
    return entry && sameTags(source, entry) && numbers(source) === numbers(entry) ? entry :
      translatePattern(source, catalog.ui.compiledGachaPatterns);
  }

  function installGachaScope(game, mainType = window.game?.GameMain ?? game?.GameMain) {
    if (gachaScopeGame === game) return;
    const scenes = game?.scenes;
    const gacha = game?.scenedata?.SceneGacha;
    if (!scenes?.SceneGacha || !gacha?.tabOrderNum || !mainType?.getSharedInstance) return;
    const flow = [scenes.SceneGacha, scenes.SceneGachaLineup, scenes.SceneGachaAnyPickupLineup, scenes.SceneGachaAnyPickupTop,
      scenes.SceneGachaProduction, scenes.SceneGachaProductionAdd, scenes.SceneGachaFlowerMemory, scenes.SceneDialogGachaConfirm,
      scenes.ScenePotSelectGachaproduction, scenes.SceneDialogPotSelectNewCard, scenes.SceneDialogPotSelectChangeCard]
      .filter(Boolean);
    const dialogs = [scenes.SceneDialogBase, scenes.SceneDialogCommon].filter(Boolean);
    gachaTextMode = (field) => {
      const main = mainType.getSharedInstance();
      const stack = main?._sceneList;
      let index = main?._nowSceneIndex ?? -1;
      if (!stack || index < 0) return undefined;
      if (field) {
        const stage = main._pixiApp?.stage;
        const miniHeader = scenes.MiniHeader?._instance?.headerLayout;
        for (let node = field; node; node = node.parent) {
          // The loading overlay and sidebar attach directly to the stage.
          // The shared mobile header is reparented into the current scene.
          if (node === stage || node === miniHeader) return undefined;
          const owner = stack.findIndex((scene) => scene?._nowLayer === node);
          if (owner >= 0 && owner <= index) {
            index = owner;
            break;
          }
        }
      }
      for (let i = index; i >= 0; i--) {
        const scene = stack[i];
        if (!scene) continue;
        if (!flow.some((type) => scene instanceof type)) {
          if (dialogs.some((type) => scene instanceof type)) continue;
          return undefined;
        }
        const model = gacha.Gacha?.instance;
        const data = scene._gachaData ?? scene._selectGacha ?? model?.selectGachaData;
        const master = data?.masterGachaData;
        const tab = scene instanceof scenes.SceneGacha ? scenes.SceneGacha._selectTabOrderNum :
          master?.tabOrderNum ?? scenes.SceneGacha._selectTabOrderNum;
        const { seed, ticket } = gacha.tabOrderNum;
        if (tab !== seed && tab !== ticket) return "original";
        if (master?.tabOrderNum !== tab) return "local"; // The new pool is still loading.
        const deadline = typeof master.displayEndDate === "string" ? compact(master.displayEndDate) : "";
        const timed = (deadline && !/^(?:期限なし|無期限|常設|未定)$/u.test(deadline)) || /期間限定/u.test(master.name ?? "");
        return timed || model?.isPaymentGacha?.(master) ||
          master.isGachaTypeStepup?.() ? "original" : "local";
      }
      return undefined;
    };
    gachaScopeGame = game;
  }

  function translatePattern(source, rules) {
    for (const [pattern, replacement, literalCaptures] of rules) {
      const match = source.match(pattern);
      if (!match) continue;
      const result = replacement.replace(/\$(\d+)/gu, (_, index) => {
        const captureIndex = Number(index);
        const capture = match[captureIndex] ?? "";
        if (literalCaptures?.includes(captureIndex)) return capture;
        const key = normalize(capture);
        const knownCapture = (rules === catalog.ui.compiledGachaPatterns ? getGachaEntry(key) : undefined) ??
          getItemTranslation(key) ??
          (rules === catalog.ui.compiledItemRichPatterns ?
            catalog.ui.gardenItemEntries[key] ?? catalog.ui.entries[key] : undefined) ??
          (rules === catalog.ui.compiledWhalePatterns ?
            catalog.ui.entries[key] ?? catalog.ui.normalizedEntries.get(compact(key.normalize("NFKC"))) : undefined) ??
          catalog.character.normalizedEntries.get(compact(capture.normalize("NFKC")));
        return typeof knownCapture === "string" && numbers(capture) === numbers(knownCapture) &&
          sameTags(capture, knownCapture) ? knownCapture : capture;
      });
      if (sameTags(source, result) && numbers(source) === numbers(result)) return result;
    }
    return undefined;
  }

  function translateEnchantAbility(source) {
    const enchant = catalog.ui.enchant;
    if (!enchant?.sortedPrefixes || !/[:：%]|^(?:\[|自身が)|(?:挑発|隠密)\(小\)$|回ダメージ無効化$/u.test(source)) return undefined;
    const prefix = enchant.sortedPrefixes.find((key) => source.startsWith(key)) ?? "";
    const effect = source.slice(prefix.length).replace(/：/gu, ":");
    const value = /\d+(?:\.\d+)?(?:[～〜]\d+(?:\.\d+)?)?/u.exec(effect)?.[0];
    const key = value === undefined ? effect : effect.replace(value, "{n}");
    if (!Object.hasOwn(enchant.templates, key)) return undefined;
    return (enchant.prefixes[prefix] ?? "") + enchant.templates[key].replace("{n}", value?.replace(/[～〜]/u, "～") ?? "");
  }

  function translateExchangeDescription(source) {
    const terms = catalog.ui.exchangeTerms;
    if (!terms?.currencies || !terms.rewards) return undefined;
    const match = /^(.+?)と(?:(.+?)を)?交換できます([。]?)$/u.exec(source);
    if (!match || !Object.hasOwn(terms.currencies, match[1])) return undefined;
    const currency = terms.currencies[match[1]];
    const reward = match[2];
    if (reward === undefined) return "可用" + currency + "兑换" + match[3];
    const quantity = /^(.*?)\s*([×xX]\s*[\d,]+)$/u.exec(reward);
    const name = quantity?.[1] ?? reward;
    const translated = Object.hasOwn(terms.rewards, name) ? terms.rewards[name] : getItemTranslation(name);
    if (translated) return "可用" + currency + "兑换" + translated + (quantity?.[2] ?? "") + match[3];
  }

  function translateWorldSearchPoint(source) {
    const names = catalog.ui.worldSearch;
    if (!names?.places || !names.rewards) return undefined;
    if (Object.hasOwn(names.places, source)) return names.places[source];
    const match = /^(.+?)( Lv\.(?:\d+|MAX))?\(([^()]+)\)$/u.exec(source);
    if (!match) return undefined;
    const [, place, level = "", reward] = match;
    if (!Object.hasOwn(names.places, place) || !Object.hasOwn(names.rewards, reward)) return undefined;
    return `${names.places[place]}${level}（${names.rewards[reward]}）`;
  }

  function translateCharacterLabel(source) {
    const match = /^(?:([★☆])([1-9１-９])\s*)?(.+?)(\s*[×xXｘＸ]\s*[0-9０-９][0-9０-９,，]*)(個?)$/u.exec(source) ??
      /^([★☆])([1-9１-９])\s*(.+)$/u.exec(source);
    if (!match) return undefined;
    const [, star, rarity, name, quantity = "", unit] = match;
    const key = compact(name.normalize("NFKC"));
    const display = catalog.character.nameLabels.get(key);
    if (!display) return undefined;
    return (star ? `${star}${rarity} ` : "") + display + quantity + (unit ? " 个" : "");
  }

  const statLine = /^(攻撃力|防御力|移動力)([ 　]*(?:[:：][ 　]*)?(?:(?:[+＋−－-][ 　]*)?[0-9０-９][0-9０-９,，]*(?:[（(][+＋−－-][0-9０-９,，]+[）)])?)?)$/u;
  const timeUnits = { 日: "天", 時間: "小时", 時: "小时", 分: "分", 秒: "秒" };

  function translateEventCountdown(source) {
    const countdown = /^あと[ 　]*((?:[0-9０-９]+(?:日|時間|時|分|秒)[ 　]*)+)(?:([0-9０-９]{1,2}[/／][0-9０-９]{1,2})[ 　]*(メンテナンスまで|に勲章報酬リセット))?$/u.exec(source);
    if (!countdown) return undefined;
    const [, duration, date, end] = countdown;
    const remaining = duration.replace(/([0-9０-９]+)(日|時間|時|分|秒)[ 　]*/gu,
      (_, amount, unit) => amount + timeUnits[unit]);
    const notice = !date ? "" : end === "メンテナンスまで" ? `（${date}维护前）` : `（${date}重置勋章奖励）`;
    return "剩" + remaining + notice;
  }

  function transform(value, dialog, profile = false, garden = false, gachaMode = gachaTextMode()) {
    if (gachaMode === "original") return value;
    const source = normalize(value);
    // Layouts measure repeated kana before assigning the real label and its center anchor.
    if (/^あ+$/u.test(source)) return value;
    const correctCurrency = (result) => source.includes("華霊石") ?
      result.replace(/立花灵石|花灵石|华陵石|花石/gu, "华灵石") : result;
    const replaceBody = (result) => value.match(/^\s*/u)[0] + correctCurrency(result) + value.match(/\s*$/u)[0];
    if (gachaMode === "local") {
      const gacha = translateGachaText(source);
      if (gacha !== undefined) return replaceBody(gacha);
    }
    const countdown = translateEventCountdown(source);
    if (countdown !== undefined) return replaceBody(countdown);
    const entries = catalog.ui.entries;
    if (/^(?:クジラ艇(?:攻撃力|防御力))|を開発しますか？\n|の開発が完了しました$|を変更しました\n総合力/u.test(source)) {
      const whale = translatePattern(source, catalog.ui.compiledWhalePatterns);
      if (whale !== undefined) return replaceBody(whale);
    }
    const character = catalog.character;
    const gardenTranslation = garden ? catalog.ui.gardenItemEntries[source] ??
      catalog.ui.normalizedGardenEntries.get(compact(source.normalize("NFKC"))) : undefined;
    const itemTranslation = gardenTranslation ?? getItemTranslation(source) ?? getFlowerMemoryText(source) ?? translateWorldSearchPoint(source) ??
      translateEnchantAbility(source) ?? translateExchangeDescription(source);
    if (typeof itemTranslation === "string" && itemTranslation.trim() &&
        numbers(source) === numbers(itemTranslation) && sameTags(source, itemTranslation)) {
      return replaceBody(itemTranslation);
    }
    const quantity = /^(.*?)((?:\s*[×xXｘＸ]\s*)[0-9０-９][0-9０-９,，]*)(個?)$/u.exec(source);
    if (quantity) {
      const name = getItemTranslation(quantity[1]);
      if (name && numbers(quantity[1]) === numbers(name) && sameTags(quantity[1], name)) {
        return replaceBody(name + quantity[2] + (quantity[3] ? " 个" : ""));
      }
    }
    const ratedMemory = /^([★☆][3-6]\s*)(.+)$/u.exec(source);
    if (ratedMemory) {
      const name = catalog.flowerMemory.normalizedNames.get(compact(ratedMemory[2].normalize("NFKC")));
      if (name && numbers(ratedMemory[2]) === numbers(name)) return replaceBody(ratedMemory[1] + name);
    }
    if (otherEntityText.has(source) && !characterText.has(source) && !Object.hasOwn(character.entries, source)) return value;
    const getKnown = (key) => characterNames.get(key) ?? catalog.character.normalizedEntries.get(compact(key.normalize("NFKC"))) ??
      (Object.hasOwn(character.entries, key) ? character.entries[key] :
      Object.hasOwn(entries, key) ? entries[key] : catalog.ui.normalizedEntries.get(compact(key.normalize("NFKC"))));
    const known = (profile && Object.hasOwn(catalog.ui.bookProfileEntries, source) ?
      catalog.ui.bookProfileEntries[source] : undefined) ?? getKnown(source);
    const compactSource = source.includes("\n") ? compact(source) : source;
    const characterAlias = character.normalizedEntries.get(compactSource.normalize("NFKC"));
    const direct = typeof known === "string" &&
      (numbers(source) === numbers(known) ||
        known === characterAlias && numbers(compactSource) === numbers(known)) ? known : translated.get(source);
    if (typeof direct === "string" && sameTags(source, direct)) return replaceBody(direct);
    if (!tags(source).length) {
      const plainAbility = translateRichText(source);
      if (plainAbility !== source) return replaceBody(plainAbility);
    }
    const characterLabel = translateCharacterLabel(source);
    if (characterLabel && numbers(source) === numbers(characterLabel)) return replaceBody(characterLabel);
    if (source.includes("の報酬獲得上限") && source.includes("華霊石を")) {
      const limit = source
        .replace(/華霊石を/gu, "消耗")
        .replace(/消費して([^<>\n]+)の報酬獲得上限を /gu,
          (_, name) => `华灵石，将${getItemTranslation(name) ?? name}的奖励获取上限提高 `)
        .replace(/ 増加しますか？/gu, "，确定吗？")
        .replace(/([^<>\n]+)の報酬獲得上限/gu, (_, name) => `${getItemTranslation(name) ?? name}的奖励获取上限`)
        .replace(/華霊石所持数/gu, "华灵石持有数量");
      if (sameTags(source, limit) && numbers(source) === numbers(limit)) return replaceBody(limit);
    }
    const capacity = translateCapacityText(source);
    if (capacity !== source && sameTags(source, capacity) && numbers(source) === numbers(capacity)) {
      return replaceBody(capacity);
    }
    const skill = /^(.*?)\s*Lv\.?\s*([0-9０-９]+)$/u.exec(source);
    if (skill) {
      const title = skill[1] === "なし" ? entries["なし"] :
        character.normalizedEntries.get(compact(skill[1].normalize("NFKC")));
      if (title && sameTags(skill[1], title) && numbers(skill[1]) === numbers(title)) {
        return replaceBody(`${title} Lv.${skill[2]}`);
      }
    }

    const patterned = translatePattern(source, catalog.ui.compiledPatterns);
    if (patterned !== undefined) return replaceBody(patterned);
    const stat = statLine.exec(source);
    if (stat) return replaceBody((entries[stat[1]] ?? stat[1]) + stat[2]);
    if (battleSkillDescriptions.has(source) && !characterText.has(source)) return value;

    const condition = /^条件[ :：]+(.+)$/su.exec(source);
    if (condition) {
      const body = condition[1];
      const local = getKnown(body) ?? translated.get(body);
      if (typeof local === "string" && numbers(body) === numbers(local) && sameTags(body, local)) {
        return replaceBody("条件：" + local);
      }
      if (japanese.test(body)) requestTranslation(body);
      return replaceBody("条件：" + body);
    }

    const flower = /^花言葉\s*[:：]\s*(.*)$/su.exec(source);
    if (flower) {
      const body = flower[1];
      const local = getKnown(body);
      if (typeof local === "string" && numbers(body) === numbers(local) && sameTags(body, local)) {
        return replaceBody("花语：" + local);
      }
      if (japanese.test(body)) requestTranslation(source);
      return replaceBody("花语：" + body);
    }

    // These labels share a single text field. The trailing notes may be player text.
    if (/^(?:入団日[:：][^\n]*?\s+)?所属国家[:：]/u.test(source)) {
      return replaceBody(source.replace(
        /(^|[\s　])(入団日|所属国家|品種)[:：]([^\n　]*?)(?=\s+(?:所属国家|品種)[:：]|[\n　]|$)/gu,
        (_, space, label, field) => {
          const body = field.trim();
          const local = getKnown(body);
          return space + getKnown(label + "：") + field.replace(body, () =>
            typeof local === "string" && numbers(body) === numbers(local) ? local : body);
        },
      ));
    }

    const spans = value.split(/(<\/?[A-Za-z][^<>]*>|\r?\n)/u);
    const split = spans.map((span, index) => {
      if (index % 2 || !span.trim()) return span;
      const normalized = normalize(span);
      const item = getItemTranslation(normalized) ?? getFlowerMemoryText(normalized) ??
        translateEnchantAbility(normalized) ?? translateExchangeDescription(normalized);
      if (!item && otherEntityText.has(normalized) && !characterText.has(normalized) &&
          !Object.hasOwn(character.entries, normalized)) return span;
      const result = item ?? getKnown(normalized);
      return typeof result === "string" && sameTags(span, result) && numbers(span) === numbers(result) ?
        span.replace(normalized, () => result) : span;
    }).join("");
    if (split !== value && !japanese.test(split)) return correctCurrency(split);
    const characterField = characterText.has(source) ||
      characterText.has(normalize(source.replace(/<\/?[A-Za-z][^<>]*>/gu, "")));
    if (characterField || (dialog || interfaceText.has(source) || source.startsWith("TIPS:")) && japanese.test(source)) {
      requestTranslation(source);
    }
    return correctCurrency(split);
  }

  function installBookProfile(game) {
    const prototype = game.scenes?.WorkRoomBookProfileListParameter?.prototype;
    const listName = game.consts?.components?.workroom_book_profile_detail?.list;
    if (typeof prototype?.createBase !== "function" || patched.has(prototype)) return;
    const original = prototype.createBase;
    prototype.createBase = function (layout, ...args) {
      const row = original.call(this, layout, ...args);
      const profile = this.masterCharacterTextProfileData;
      const text = row?.children?.find((child) => child instanceof window.PIXI.Text && child.text === profile?.detail);
      if (!text) return row;
      if (profile.titleTypeId === 1) bookProfileText.add(text);
      const list = layout?.getListView?.(listName);
      const width = list?.getIconW() - 24;
      const height = list?.getIconH() - text.y - 8;
      if (width > 0 && height > 0) textFitBounds.set(text, [width, height]);
      text.dirty = true;
      return row;
    };
    patched.add(prototype);
  }

  function installGraphicPreview(prototype) {
    if (typeof prototype?.onLoadComplete !== "function" || patched.has(prototype)) return;
    const original = prototype.onLoadComplete;
    prototype.onLoadComplete = function (...args) {
      const result = original.apply(this, args);
      for (const name of ["chara_name", "text"]) {
        const field = this._layout?.getText?.(name);
        if (!field) continue;
        graphicPreviewFields.set(field, name);
        if (field._textField) {
          graphicPreviewFields.set(field._textField, name);
          field.Rendering();
        } else {
          field.dirty = true;
        }
      }
      return result;
    };
    patched.add(prototype);
  }

  function installMenuBuilder(factory, type, localizeDialog) {
    if (!factory || type == null) return;
    const builders = factory.addButtonFunctionMap;
    const build = builders?.[type];
    if (typeof build !== "function" || patched.has(build)) return;
    const localized = function (dialog) {
      if (gachaTextMode() === undefined) localizeDialog(dialog);
      return build.call(this, dialog);
    };
    patched.add(localized);
    builders[type] = localized;
  }

  function styleMenuText(style) {
    useChineseFont(style, true);
    // Pixi measures ascent and descent from the alphabetic baseline.
    style.textBaseline = "alphabetic";
    style.lineHeight = 0;
    style.trim = false;
    style.padding = Math.max(style.padding || 0, 6);
    return style;
  }

  function fitMenuText(text, style, width) {
    const metrics = window.PIXI?.TextMetrics;
    if (!metrics?.measureText || !(width > 0)) return Number(style.fontSize);
    const minimum = Math.min(Number(style.fontSize), 12);
    let measured = metrics.measureText(text, style, false);
    while (measured.width > width && Number(style.fontSize) > minimum) {
      style.fontSize = Math.max(minimum, Number(style.fontSize) - 1);
      measured = metrics.measureText(text, style, false);
    }
    return measured.height;
  }

  function menuCaption(textUtil, label, size = textUtil.sortButtonSize) {
    const style = styleMenuText(textUtil.getDefalutTextStyle(18));
    style.stroke = 0x000002;
    style.strokeThickness = 2;
    fitMenuText(label, style, size.x - 12);
    const caption = new window.PIXI.Text(label, style);
    textUtil.textCentering(caption, size);
    return caption;
  }

  function installListMenus(game, sortType, sortIds, labels, { filterType = sortType, filterIds } = {}) {
    const scene = game.scenedata?.SceneDialog;
    const pixi = window.PIXI;
    const textUtil = game.util?.PixiTextUtil;
    if (!labels || !scene || !pixi?.Text || !textUtil?.sortButtonSize) return;

    installMenuBuilder(scene.SortDialogFactory, scene.SORT_DIALOG_TYPE?.[sortType], (dialog) => {
      const addButton = dialog.addSortButton;
      dialog.addSortButton = function (texture, id, row, text) {
        const label = text ? labels.sortLabels?.[text.text] :
          labels.sort?.[sortIds?.[id]] ?? labels.sortTextures?.[texture];
        if (typeof label !== "string") return addButton.call(this, texture, id, row, text);
        return addButton.call(this, "sort/sort_off.png", id, row, menuCaption(textUtil, label));
      };
    });

    installMenuBuilder(scene.FilterDialogFactory, scene.FILTER_DIALOG_TYPE?.[filterType], (dialog) => {
      const addTitle = dialog.addFilterTitle;
      const addButton = dialog.addFilterButton;
      dialog.addFilterTitle = function (texture, group, text) {
        const label = labels.filterTitles[text];
        const result = addTitle.call(this, texture, group, typeof label === "string" ? label : text);
        if (typeof label === "string") {
          const title = this._filterContainer[group]?.children.find((child) => child instanceof pixi.Text);
          if (title) styleMenuText(title.style);
        }
        return result;
      };
      dialog.addFilterButton = function (texture, group, row, id, column, message) {
        // Each position has a stock blank skin with normal and selected states.
        const skin = /^(filter_(?:left|center|right)_)(.+)$/u.exec(texture);
        const imageLabel = message == null && skin ?
          labels.filterOptions?.[filterIds?.[id]] ?? labels.filterTextures[skin[2]] : undefined;
        const label = imageLabel ?? labels.filterLabels[message];
        if (typeof label !== "string") return addButton.call(this, texture, group, row, id, column, message);
        const result = addButton.call(this, imageLabel ? skin[1] + "off.png" : texture, group, row, id, column, label);
        const button = this._filterButtonLists[group][row].at(-1);
        const captions = button.nowLayer.children.filter((child) => child instanceof pixi.Text);
        const center = this.FILTER_BUTTON_H / 2;
        const heights = captions.map((caption) => {
          styleMenuText(caption.style);
          caption.y = center;
          // The game places each caption halfway across its usable button area.
          return fitMenuText(caption.text, caption.style, caption.x * 2 - 16);
        });
        if (captions.length === 2) {
          const [first, second] = captions;
          const gap = 2;
          first.y -= (heights[1] + gap) / 2;
          second.y += (heights[0] + gap) / 2;
        }
        return result;
      };
    });
  }

  function installGeneralMenus(game, labels) {
    if (!labels) return;
    const filterEnums = {
      GIFT: game.scenedata?.SceneWorkRoom?.GIFT_CHARA_FILTER,
      CHARACTER_BOOK: game.scenedata?.SceneKnight?.CHARA_FILTER,
    };
    for (const type of labels.sortTypes ?? []) installListMenus(game, type, null, labels, { filterType: null });
    for (const type of labels.filterTypes ?? []) {
      installListMenus(game, null, null, labels, { filterType: type, filterIds: filterEnums[type] });
    }
    const friend = game.scenes?.SceneFriend?.prototype;
    const textUtil = game.util?.PixiTextUtil;
    if (!window.PIXI?.Text || !textUtil?.sortButtonSize ||
        typeof friend?.createSortText !== "function" || patched.has(friend)) return;
    const create = friend.createSortText;
    friend.createSortText = function (text, size) {
      const label = labels.entries[text];
      if (typeof label !== "string") return create.call(this, text, size);
      const caption = create.call(this, label, size ?? textUtil.sortButtonSize);
      styleMenuText(caption.style);
      fitMenuText(label, caption.style, (size ?? textUtil.sortButtonSize).x - 12);
      return caption;
    };
    patched.add(friend);
  }

  function restoreMenuWrap(source, output, originalStyle, chineseStyle) {
    if (!source.includes("\n") || output.includes("\n") || tags(source).length || chineseStyle.wordWrap) return;
    const metrics = window.PIXI?.TextMetrics;
    if (!metrics?.measureText || !originalStyle.toFontString) return;
    const width = Math.ceil(metrics.measureText(source, originalStyle, false).maxLineWidth);
    if (!(width > 0) || metrics.measureText(output, chineseStyle, false).maxLineWidth <= width) return;
    chineseStyle.wordWrap = true;
    chineseStyle.breakWords = true;
    chineseStyle.wordWrapWidth = width;
  }

  function installFormationSort(game, labels) {
    const prototype = game.scenes?.SceneSortDialog?.prototype;
    const textUtil = game.util?.PixiTextUtil;
    if (!labels || !textUtil?.sortButtonSize || !window.PIXI?.Text ||
        typeof prototype?.addSortButton !== "function" || patched.has(prototype)) return;
    const original = prototype.addSortButton;
    prototype.addSortButton = function (texture, id, row, text) {
      const url = this._titleSprite?.texture?.baseTexture?.imageUrl;
      const title = /\/dialog\/title\/(automatic_organization|automatic_equipment)\.png(?:[?#]|$)/u.exec(url)?.[1];
      const label = labels[title]?.[texture];
      if (typeof label !== "string" || text) return original.call(this, texture, id, row, text);
      return original.call(this, "sort/sort_off.png", id, row, menuCaption(textUtil, label));
    };
    patched.add(prototype);
  }

  function protectText(field) {
    if (!field) return;
    const text = field._textField ?? field;
    if (!literalText.has(text)) text.dirty = true;
    literalText.add(field);
    literalText.add(text);
  }

  function fitFriendMetadata(row, layout) {
    const fields = [layout.BasicListParameter.TEXT_SUB_A, layout.BasicListParameter.TEXT_SUB_B]
      .map((id) => row?.getChildByName(id));
    const metrics = window.PIXI?.TextMetrics;
    if (!fields.every((field) => field?.style?.clone) || !metrics?.measureText) return;
    const [power, login] = fields;
    const rowWidth = row.texture?.orig?.width ?? row.width;
    const widths = [login.x - power.x - 8, rowWidth - login.x - 12];
    let size = Math.min(...fields.map((field) => Number(field.style.fontSize)));
    for (const [index, field] of fields.entries()) {
      if (!(widths[index] > 0)) continue;
      const style = useChineseFont(field.style.clone());
      const output = transform(field.text, false);
      fitMenuText(output, style, widths[index]);
      size = Math.min(size, Number(style.fontSize));
    }
    for (const { style } of fields) {
      if (style.fontSize === size) continue;
      if (style.lineHeight > 0) style.lineHeight += size - Number(style.fontSize);
      style.fontSize = size;
    }
  }

  function installPlayerText(game) {
    const { layouts, components } = game.consts ?? {};
    const layout = game.ui?.layout;
    const layouter = layout?.Layouter?.prototype;
    if (layouts && components && typeof layouter?.getText === "function" && !patched.has(layouter)) {
      const fieldsByLayout = new Map();
      const countdowns = new Map();
      for (const [name, height] of [["raid_boss_confirmation", 38], ["raid_boss_list_item", 30]]) {
        const id = components[name]?.EscapeTimeText;
        if (layouts[name] && id) countdowns.set(layouts[name], { id, bounds: [115, height, true] });
      }
      for (const [name, fields] of Object.entries({
        leader_card_profile: ["userName", "comment"],
        header: ["textPlayerName"],
        knight_organize: ["ConstTitle"],
        whale_party_organization: ["ConstTitle"],
        whale_cruiser_organize: ["mySetName"],
        event_karakuri_confirmation: ["ConstTitle"],
        event_raid_second: ["ConstTitle"],
        kiwami_dungeon_confirmation: ["constTitle"],
        decisive_battle_nidehoggle_party_confirm: ["PartyName"],
        party_select: ["MySetText", "FriendBgPanelText"],
        whale_encounter_party_select: ["helperName"],
        dialog_apply_for_comrades: ["NameText"],
        friend_search: ["myidtext"],
        dialog_login_migrationconfirmation: ["name"],
        raid_boss_participant_panel: ["UserName"],
        flower_pot_container: ["name"],
        karakuri_ranking_list_item: ["UserNameText"],
        kiwami_dungeon_ranking_list_item: ["userNameText"],
        rhythm_game_user_ranking_list: ["userNameText"],
        aprilfool_2024_ranking_list_item: ["NameText"],
      })) {
        if (!layouts[name]) continue;
        fieldsByLayout.set(layouts[name], new Set(fields.map((field) => components[name]?.[field]).filter(Boolean)));
      }
      for (const method of ["getText", "getAutoCenteringText"]) {
        const original = layouter[method];
        if (typeof original !== "function") continue;
        layouter[method] = function (id) {
          const field = original.call(this, id);
          if (fieldsByLayout.get(this._layoutName)?.has(id)) protectText(field);
          const countdown = countdowns.get(this._layoutName);
          if (field && countdown?.id === id && !textFitBounds.has(field)) {
            textFitBounds.set(field, countdown.bounds);
            field.dirty = true;
          }
          return field;
        };
      }
      patched.add(layouter);
    }

    const friend = layout?.FriendListParameter;
    const createRow = friend?.prototype?.createBase;
    if (typeof createRow === "function" && !patched.has(friend.prototype)) {
      friend.prototype.createBase = function (...args) {
        const row = createRow.apply(this, args);
        protectText(row?.getChildByName(layout.BasicListParameter.TEXT_MAIN));
        protectText(row?.getChildByName(friend.TEXT_FRIEND_NAME));
        fitFriendMetadata(row, layout);
        return row;
      };
      patched.add(friend.prototype);
    }

    const scenes = game.scenes;
    const partyMessage = (layoutName) => (view) => {
      const id = components?.[layoutName]?.OrganizedMessage;
      const field = id && view._layouter?.getText(id);
      if (view.type === "help" && field?.text === "「助っ人」編成中") {
        field.text = "正在编成助战队";
        if (field.style) styleMenuText(field.style);
      }
      return view.type === "pattern" ? [field] : [];
    };
    for (const [constructor, method, fields] of [
      [layout?.TextInputInline, "create", (view) => [view._inputText]],
      [game.scenedata?.SceneFriendGarden?.IdSearchInputFrame, "setupInputFrame", (view) => [view._inputText]],
      [scenes?.SceneDialogTextArea, "initializeInputTextSP", (view) => [view._inputText]],
      [scenes?.SceneKnightOrganizeEdit, "onLayouterComplete", partyMessage("knight_char_organized_v2")],
      [scenes?.SceneFlowerMemoryOrganizeEdit, "onLayouterComplete", partyMessage("knight_fm_organized_v2")],
    ]) {
      const prototype = constructor?.prototype;
      const original = prototype?.[method];
      if (typeof original !== "function" || patched.has(prototype)) continue;
      prototype[method] = function (...args) {
        const result = original.apply(this, args);
        for (const field of fields(this)) protectText(field);
        return result;
      };
      patched.add(prototype);
    }
  }

  function installPresetNames(game) {
    const textUtil = game.util?.PixiTextUtil;
    if (typeof textUtil?.getMysetSortButtonText === "function" && !patched.has(textUtil)) {
      const original = textUtil.getMysetSortButtonText;
      textUtil.getMysetSortButtonText = function (index, suffix, mode) {
        const copy = suffix === "のコピー";
        const caption = original.call(this, index, copy ? "" : suffix, mode);
        if (copy) {
          caption.text = "复制 " + caption.text;
          if (caption.text.length > 12) caption.style.fontSize = 16;
          styleMenuText(caption.style);
          this.textCentering(caption, this.sortButtonSize);
        }
        protectText(caption);
        return caption;
      };
      patched.add(textUtil);
    }

    const components = game.consts?.components;
    const whaleTitle = components?.whale_party_organization?.ConstTitle;
    if (!whaleTitle) return;
    for (const [constructor, method, nameField] of [
      [game.scenes?.SceneWhaleChara, "setMysetName", (scene) => scene._layouter?.getText(whaleTitle)],
      [game.scenes?.SceneWhaleCruiserOrganize, "updateList", (scene) => scene._mySetName],
      [game.scenes?.SceneWhalePartyConfirm, "setupMySetName", (scene) => scene._layouter?.getText(scene.MY_SET_NAME_TEXT_NAME)],
      [game.scenes?.SceneDialogMySetNameEdit, "onLayouterComplete", (scene) => scene._textInputInline?._inputText],
    ]) {
      const prototype = constructor?.prototype;
      const original = prototype?.[method];
      if (typeof original !== "function" || patched.has(prototype)) continue;
      prototype[method] = function (...args) {
        const field = nameField(this);
        protectText(field);
        const result = original.apply(this, args);
        if (!field) protectText(nameField(this));
        return result;
      };
      patched.add(prototype);
    }
  }

  function translateRichEntry(value, styles) {
    const source = abilityKey(value);
    const output = catalog.richEntries.get(source)?.[0];
    if (!output || numbers(source) !== numbers(output)) return undefined;

    // Keep the original generated keyword identifiers for the game's popups.
    const highlights = new Map();
    for (const [, tag, word] of value.matchAll(/<([A-Za-z][\w-]*)>([^<>]+)<\/\1>/gu)) {
      if (tag === "other" || !Object.hasOwn(styles ?? {}, tag)) continue;
      for (const translation of catalog.character.keywords?.[abilityKey(word)] ?? []) {
        highlights.set(translation, tag);
      }
    }
    return output.replace(/【([^】]+)】/gu, (_, word) => {
      const tag = highlights.get(word) ?? (Object.hasOwn(styles ?? {}, "other") ? "other" : null);
      return tag ? `<${tag}>${word}</${tag}>` : word;
    });
  }

  function translateRichText(value, styles) {
    const translated = translateRichEntry(value, styles);
    if (translated !== undefined) return translated;
    if (value.includes("\n")) {
      const lines = value.split("\n");
      const translatedLines = lines.map((line) => line.trim() ? translateRichEntry(line, styles) : line);
      if (translatedLines.every((line) => line !== undefined)) return translatedLines.join("\n");
    }
    const tagged = /^(\s*)<([A-Za-z][\w-]*)>([^<>]+)<\/\2>(\s*)$/u.exec(value);
    if (tagged && Object.hasOwn(styles ?? {}, tagged[2])) {
      const text = getFlowerMemoryText(normalize(tagged[3]));
      if (text && numbers(tagged[3]) === numbers(text)) {
        return tagged[1] + "<" + tagged[2] + ">" + text + "</" + tagged[2] + ">" + tagged[4];
      }
    }
    return value;
  }

  function installAbilityLayout(prototype) {
    if (typeof prototype?.addAbilityText !== "function" || patched.has(prototype)) return;
    const original = prototype.addAbilityText;
    prototype.addAbilityText = function (field, text, position, ...args) {
      const previous = detailWrapWidth;
      const width = this.abilityList?.viewPortWidth;
      if (width > position?.x + 16) detailWrapWidth = width - position.x - 16;
      try {
        return original.call(this, field, text, position, ...args);
      } finally {
        detailWrapWidth = previous;
      }
    };
    patched.add(prototype);
  }

  function installAbilityPopup(game) {
    const popup = game.scenedata?.SceneKnight?.KnightAbilityPopUp;
    const fieldName = game.consts?.components?.knight_ability_mouse_over?.Ability;
    if (!fieldName) return;
    patchMethod(popup, "showNew", (original) => function (character, ...args) {
      const field = this._layouter?.getSprite(fieldName);
      const width = field?.texture?.orig?.width;
      const height = field?.texture?.orig?.height;
      const source = character?.getLeaderSkillDescriptionData?.()?.description1;
      const localized = catalog && typeof source === "string" &&
        source.split("\n").some((line) => catalog.richEntries.has(abilityKey(line)));
      if (!localized || !(width > 46) || !(height > 20)) return original.call(this, character, ...args);
      const previous = detailWrapWidth;
      // The game places each text row 30 pixels from the panel's left edge.
      detailWrapWidth = width - 46;
      try {
        const result = original.call(this, character, ...args);
        const rows = new window.PIXI.Container();
        rows.addChild(...field.removeChildren());
        const bounds = rows.getLocalBounds();
        const usedHeight = bounds.height + Math.max(0, bounds.y);
        if (usedHeight > height - 8) rows.scale.set((height - 8) / usedHeight);
        if (bounds.y < 0) rows.y = -bounds.y * rows.scale.y;
        field.addChild(rows);
        return result;
      } finally {
        detailWrapWidth = previous;
      }
    });
  }

  function installAbilityWrapping(prototype) {
    if (typeof prototype?.wordWrap !== "function") return;
    const original = prototype.wordWrap;
    prototype.wordWrap = function (value) {
      if (!wrapLocalizedAbility.has(this)) return original.apply(this, arguments);
      const stack = [this.textStyles.default];
      const updateFont = () => {
        this.context.font = this.getFontString(stack[stack.length - 1]);
      };
      const limit = this._style.wordWrapWidth;
      let width = 0;
      let output = "";
      updateFont();
      for (const part of value.split(/(<\/?[A-Za-z][^<>]*>|\n)/gu)) {
        const tag = /^<(\/?)([\w-]+)>$/u.exec(part);
        if (tag) {
          if (!tag[1]) stack.push({ ...stack[stack.length - 1], ...this.textStyles[tag[2]] });
          else if (stack.length > 1) stack.pop();
          updateFont();
          output += part;
        } else if (part === "\n") {
          width = 0;
          output += part;
        } else {
          // Keep numbers with their units and punctuation with the adjacent text.
          const tokens = part.match(/[（「《【]*(?:\d+(?:[.,]\d+)*(?:[%％人次倍])?|[A-Za-z]+|\S)[，。、；：！？）」》】]*|[^\S\n]+/gu);
          for (const token of tokens ?? []) {
            const tokenWidth = this.context.measureText(token).width;
            if (width && width + tokenWidth > limit) {
              output += "\n";
              width = 0;
            }
            if (width || token.trim()) {
              output += token;
              width += tokenWidth;
            }
          }
        }
      }
      return output;
    };
  }

  function installDialog(prototype) {
    if (!prototype || patched.has(prototype)) return;
    const mark = (dialog) => {
      if (dialog._messageText) dialogText.add(dialog._messageText);
      if (dialog._titleText) dialogText.add(dialog._titleText);
    };
    for (const name of ["onLayouterComplete", "setMessageText", "setTitleText"]) {
      const original = prototype[name];
      if (typeof original !== "function") continue;
      prototype[name] = function (...args) {
        const previous = currentDialog;
        currentDialog = true;
        mark(this);
        try {
          return original.apply(this, args);
        } finally {
          mark(this);
          currentDialog = previous;
        }
      };
    }
    patched.add(prototype);
  }

  const dialogText = new WeakSet();
  function installTexturePadding(prototype) {
    if (!prototype || paddingPatched.has(prototype)) return;
    if (Object.hasOwn(prototype, "getDropShadowPadding")) {
      const original = prototype.getDropShadowPadding;
      prototype.getDropShadowPadding = function (...args) {
        return original.apply(this, args) + (texturePadding.get(this)?.rich ?? 0);
      };
    }
    if (Object.hasOwn(prototype, "internalUpdateFrame")) {
      const original = prototype.internalUpdateFrame;
      prototype.internalUpdateFrame = function (...args) {
        const result = original.apply(this, args);
        const padding = texturePadding.get(this);
        const texture = this._texture;
        if (!padding || !texture?.trim) return result;

        // FairyGUI recrops the padded texture to the logical control size.
        const frame = texture.frame;
        const { baseTexture, trim } = texture;
        frame.width = trim.width = Math.min(baseTexture.width - frame.x, frame.width + 2 * padding.extra);
        const glyphOverhang = Math.min(padding.overhang, Math.max(0, texture.orig.height - this._height));
        frame.height = trim.height = Math.min(baseTexture.height - frame.y,
          frame.height + 2 * padding.extra + glyphOverhang);
        trim.x = trim.y = -padding.total;
        texture.frame = frame;
        return result;
      };
    }
    paddingPatched.add(prototype);
  }

  function installAutoFit(prototype) {
    if (!prototype || patched.has(prototype) || typeof prototype.autoFitFontSize !== "function") return;
    const original = prototype.autoFitFontSize;
    prototype.autoFitFontSize = function (...args) {
      const field = this._textField;
      const source = this._text;
      if (field) fittedText.set(field, { owner: this, source, revision });
      if (!catalog || literalText.has(this) || !field?._style?.clone || typeof source !== "string" || !source.trim()) {
        return original.apply(this, args);
      }
      const output = catalog.ui.graphicPreview?.[graphicPreviewFields.get(this)] ??
        transform(source, currentDialog || dialogText.has(this), false, false, gachaTextMode(this) ?? null);
      if (source === output) return original.apply(this, args);

      // AutoCenteringText measures the child before assigning its anchor offsets.
      const originalStyle = field._style;
      const layoutStyle = useChineseFont(originalStyle.clone());
      fitting.add(field);
      field.style = layoutStyle;
      this._text = output;
      try {
        return withOriginalFontMetrics(originalStyle, layoutStyle, () => original.apply(this, args));
      } finally {
        // Keep the calculated font size, line height and wrap width for drawing.
        for (const key of ["fontSize", "lineHeight", "wordWrap", "wordWrapWidth", "breakWords"]) {
          originalStyle[key] = layoutStyle[key];
        }
        field.style = originalStyle;
        // The game may insert a line break to keep punctuation off a line start.
        const fitted = field.text;
        fittedText.set(field, { owner: this, source, output: fitted, revision });
        field.text = source;
        this._text = source;
        fitting.delete(field);
      }
    };
    patched.add(prototype);
  }

  function patchMethod(constructor, method, wrap) {
    const prototype = constructor?.prototype;
    const original = prototype?.[method];
    if (typeof original !== "function" || patched.has(prototype)) return;
    prototype[method] = wrap(original);
    patched.add(prototype);
  }

  function markStoryText(field, localized) {
    if (!field || storyText.get(field) === localized) return;
    storyText.set(field, localized);
    field.dirty = true;
  }

  function installStoryScripts(story) {
    patchMethod(story?.EventScriptManager, "parse", (original) => function (csv, ...args) {
      const loader = this._loader;
      const resource = loader?._urlLoader?.resources?.[loader._url];
      const responseUrl = resource?.xhr?.responseURL ?? "";
      const localized = loader?.csvString === csv &&
        /^chrome-extension:\/\/[^/]+\/locales\/zh-CN\/story\/[a-f0-9]{32}\.bin$/u.test(responseUrl);
      const previousAnswers = localized ? this._answerScripts.length : 0;
      const result = original.call(this, csv, ...args);
      if (localized) {
        // The log keeps the same MessageScriptData objects used by the typewriter.
        for (const script of [...this._scripts, ...this._answerScripts.slice(previousAnswers)]) {
          if (script instanceof story.MessageScript && script._data) localizedStoryScripts.add(script._data);
          if (script instanceof story.ChoiceScriptBase) localizedStoryScripts.add(script);
        }
      }
      return result;
    });

    const withStoryFields = (original) => function (script, ...args) {
      const localized = localizedStoryScripts.has(script);
      markStoryText(this._name, localized);
      markStoryText(this._message, localized);
      return original.call(this, script, ...args);
    };
    patchMethod(story?.EventSceneMessageWindow, "startMessage", withStoryFields);
    patchMethod(story?.EventSceneLogMessage, "setMessage", withStoryFields);

    patchMethod(story?.ChoiceScriptBase, "start", (original) => function (...args) {
      const result = original.apply(this, args);
      const localized = localizedStoryScripts.has(this);
      for (const button of this._choiceButtonList ?? []) {
        const field = button._choiceText;
        const width = field.width;
        markStoryText(field, localized);
        field.x += (width - field.width) / 2;
      }
      return result;
    });
  }

  function installMaterialStorage(game) {
    patchMethod(game?.scenedata?.SceneKnight?.RightSpaceEquipMaterial, "setItemDescriptionText", (original) => function (source) {
      const item = this.localData?.thisMasterItemData;
      // The character-material branch leaves the description empty for some categories.
      if (typeof source !== "string" || !source.trim()) {
        const data = game.masterdata?.MasterData?.Instance;
        const id = this.localData?.MasterItemID;
        const memoryMaterial = id == null ? undefined : data?.master_flower_memory_materials?.getByitemId?.(id);
        source = [item?.MasterEquipDescription, memoryMaterial?.description, item?.Description]
          .find((value) => typeof value === "string" && value.trim()) ?? "";
      }
      const field = this.getText("Description");
      const width = field?.style?.wordWrapWidth;
      if (!catalog || !(width > 0) || transform(source) === source) return original.call(this, source);
      // Fit the translated description without letting the game's Japanese wrapping
      // split the original string before the dictionary lookup.
      descriptionWrapWidths.set(field, width);
      field.visible = true;
      field.text = source;
      field.dirty = true;
    });
  }

  function installItemTextLayout(game) {
    const layouts = game?.consts?.layouts;
    const util = game?.util?.PixiTextUtil;
    const layouter = game?.ui?.layout?.Layouter;
    const itemRow = game?.scenedata?.SceneWorkRoom?.ItemListElement;
    const exchangeRow = game?.scenedata?.SceneExchange?.ExchangeListElement;
    if (!layouts?.workroom_item_list || typeof layouter?.prototype?.getText !== "function" || !itemRow || !exchangeRow ||
        typeof util?.calcWordWrap !== "function" || patched.has(util)) return;
    const boundsByLayout = new Map([
      [layouts.workroom_item_list, { item_name: [250, 54], comment: [279, 144] }],
      [layouts.workroom_refine, { ItemName: [250, 54], RefineItemComment: [240, 40], MaterialItemComment: [279, 144] }],
      [layouts.exchange_right_item, { Name: [300, 32], Description: [297, 164] }],
      [layouts.exchange_item_list, { Name: [283, 28], Description: [208, 46] }],
      [layouts.exchange_get_popup, { title: [240, 30], text: [516, 273] }],
      [layouts.fairy_item_list, { Name: [283, 28], Description: [208, 46] }],
      [layouts.dialog_item_confirm, { item_name: [360, 40] }],
      [layouts.dialog_equipment_enchant_select_use_item, { itemNameText: [868, 40], descriptionText: [620, 70] }],
      [layouts.fm_details, { fmNameText: [301, 23, true] }],
      [layouts.fm_right_details, { nameText: [280, 35, true] }],
      [layouts.fm_right_details_simple, { nameText: [280, 35, true] }],
      [layouts.fm_release_limit_info, { fmNameText: [566, 33, true] }],
      [layouts.fm_strength_info, { fmNameText: [239, 31, true] }],
      [layouts.workroom_book_profile, { characterNameText: [196, 32, true], dressNameText: [233, 30, true],
        kindNameText: [194, 29, true], flowersText: [428, 36, true] }],
      [layouts.knight_detail_ref, { Name: [240, 25, true], DressName: [240, 25, true],
        SkillsName: [150, 20, true], SkillsRate: [140, 20, true], SkillsDescription: [526, 57] }],
      [layouts.knight_skill_mouse_over, { SkillsName: [150, 25, true], SkillsRate: [140, 40, true], SkillsDescription: [525, 60] }],
      [layouts.knight_ability_mouse_over, { Ability0: [450, 60], Ability1: [450, 60], Ability2: [450, 60], Ability3: [450, 60],
        AbilityMini0: [450, 37], AbilityMini1: [450, 37], AbilityMini2: [450, 37], AbilityMini3: [450, 37] }],
      [layouts.dialog_skin_change, { DescriptionText: [602, 102] }],
      [layouts.dialog_skin_change_normal, { DescriptionText: [600, 102] }],
      [layouts.dialog_skin_change_single, { DescriptionText: [598, 79] }],
      [layouts.dialog_skin_exchange, { titleText: [240, 40], skinTitleText: [520, 64] }],
      [layouts.dialog_purchase_set_item_cofirm, { warning_message01: [800, 27, true],
        warning_message02: [707, 27, true], warning_message03: [727, 30, true] }],
      [layouts.garden_makeover_menu, { ItemNameLabel: [246, 31, true], ItemDescriptionLabel: [256, 103] }],
      [layouts.garden_purchase_item_list, { ItemNameText: [240, 40] }],
      [layouts.garden_purchase_list, { ItemNameText: [237, 27, true], ItemExperience: [299, 89] }],
    ].filter(([layout]) => layout !== undefined));
    const gardenLayouts = new Set([layouts.garden_makeover_menu, layouts.garden_purchase_item_list,
      layouts.garden_purchase_list].filter(Boolean));
    const setBounds = (field, bounds) => {
      if (textFitBounds.get(field) === bounds) return;
      if (bounds) textFitBounds.set(field, bounds);
      else textFitBounds.delete(field);
      field.dirty = true;
    };
    const getText = layouter.prototype.getText;
    layouter.prototype.getText = function (name, ...args) {
      const field = getText.call(this, name, ...args);
      if (this._layoutName === layouts.equip_evolution_material && name === "UseMaterialName") {
        const separator = this.children?.find((child) => child.text === "を");
        if (separator) separator.text = "×";
      }
      const fields = boundsByLayout.get(this._layoutName);
      if (field && fields && Object.hasOwn(fields, name)) {
        if (gardenLayouts.has(this._layoutName)) gardenItemText.add(field);
        setBounds(field, fields[name]);
      }
      return field;
    };

    patchMethod(exchangeRow, "insertLineFeedCode", (original) => function (source, ...args) {
      if (!catalog || typeof source !== "string" || !source.trim()) return original.call(this, source, ...args);
      const item = this.exchangeData?.exchangeItemMasterData;
      const category = item?.ItemCategoryID?.toInt?.();
      const description = (category === 30 || category === 100) && item.strName &&
          getItemTranslation(item.strName) && item.Description?.trim() ?
        source.replace(/と(?:キャラクター|装備品)を交換できます(?=[。]?$)/u, "と素材アイテムを交換できます") : source;
      return transform(description, false) !== description ? description : original.call(this, source, ...args);
    });
    const exchange = game.scenedata.SceneExchange;
    for (const [detail, bounds] of [
      [exchange.ExchangeCharaSideDetail, [295, 120]],
      [exchange.ExchangeEquipSideDetail, [294, 160]],
      [exchange.ExchangeFlowerMemoryEquipSideDetail, [294, 160]],
    ]) {
      patchMethod(detail, "show", (original) => function (...args) {
        const name = this.exchangeData?.exchangeItemMasterData?.strName;
        const field = this.getText?.("Description");
        if (field) setBounds(field, catalog && name && getItemTranslation(name) ? bounds : undefined);
        return original.apply(this, args);
      });
    }

    let creatingItemRow = false;
    patchMethod(itemRow, "createBase", (original) => function (...args) {
      const previous = creatingItemRow;
      creatingItemRow = true;
      try {
        const row = original.apply(this, args);
        const name = row?.getChildByName?.(game.ui.layout.BasicListParameter.TEXT_MAIN);
        const width = row?.texture?.orig?.width;
        if (name && width > 32) setBounds(name, [width - 32, 30]);
        return row;
      } finally {
        creatingItemRow = previous;
      }
    });
    const wrap = util.calcWordWrap;
    util.calcWordWrap = function (field, ...args) {
      if (field && creatingItemRow) setBounds(field, [140, 72]);
      const source = field?.text;
      if (catalog && field && textFitBounds.has(field) && typeof source === "string" &&
          source.trim() && transform(source, false, false, gardenItemText.has(field)) !== source) {
        // PIXI wraps the translation while the original string stays available for lookup.
        field.dirty = true;
        return;
      }
      return wrap.call(this, field, ...args);
    };
    patched.add(util);
  }

  function markWhaleText(field, bounds) {
    const text = field?._textField ?? field;
    if (!text?.style || whaleTextBounds.get(text) === bounds) return;
    whaleTextBounds.set(text, bounds);
    text.dirty = true;
  }

  function installWhaleTextLayout(game) {
    const layouts = game?.consts?.layouts;
    const layouter = game?.ui?.layout?.Layouter?.prototype;
    if (!catalog || !layouts?.dialog_whale_detail || typeof layouter?.getText !== "function" ||
        patchedWhaleLayout.has(layouter)) return;
    const byLayout = new Map(Object.entries({
      whale_top: { totalPowerWarningMessage: [421, 113] },
      whale_top_detail: { whaleName: [206, 27, true] },
      whale_world_map: { title: [232, 34, true], shipName_text: [181, 25, true],
        skill_text1: [209, 22, true], skill_text2: [209, 22, true], skill_text3: [209, 23, true],
        attribute_text: [31, 31, true] },
      dialog_whale_detail: { whaleName: [235, 35, true], attributeName: [26, 32, true],
        abilityName1: [232, 24, true], abilityName2: [217, 25, true], abilityName3: [217, 25, true],
        abilityName4: [217, 25, true], abilityRate1: [578, 22, true], abilityRate2: [218, 25, true],
        abilityRate3: [218, 25, true], abilityRate4: [218, 25, true], abilityMessage1: [580, 68],
        abilityMessage2: [449, 70], abilityMessage3: [449, 70], abilityMessage4: [447, 68],
        flowerDetailText: [550, 98] },
      whale_party_select: { dungeonName: [437, 32, true], stageName: [370, 31, true],
        mySetName: [225, 27, true], warningMessage: [303, 32, true], period: [240, 27, true] },
      whale_encounter_party_select: { dungeonName: [478, 31, true], stageName: [330, 31, true],
        mySetName: [225, 32, true], helperName: [300, 26, true], period: [231, 30, true] },
      whale_party_status_display: { WhaleNameText: [216, 26, true], MaterialText: [69, 27, true] },
      whale_cruiser_organize: { mySetName: [156, 26, true] },
      whale_party_organization: { ConstTitle: [156, 26, true] },
      whale_cruiser_development_details_base: { CruiserNameText: [266, 34, true] },
      whale_cruiser_development_details: { DetailedNote: [236, 68], SkillNameText: [195, 24, true],
        SkillExpText: [517, 76], RateText: [86, 24, true],
        PossessionItemNameText: [169, 26, true], CostText: [146, 25, true] },
      whale_cruiser_details_of_ability: { Ability0: [441, 26], Ability1: [441, 27], Ability2: [441, 27],
        Ability3: [441, 27], AbilityMini0: [441, 19], AbilityMini1: [441, 19],
        AbilityMini2: [441, 19], AbilityMini3: [441, 21] },
      whale_cruiser_organize_list_item: { skillName: [105, 21, true], skillRate: [62, 20, true],
        skillDescription: [211, 21, true], abilityDescription: [438, 33] },
      knight_right_whalecruiser: { Name: [295, 28, true], itemNum: [263, 26, true],
        itemCostNum: [170, 26, true], description: [239, 24, true] },
      knight_right_whalepartyedit: { Name: [191, 27, true], Name2Line: [191, 19, true],
        DressName: [191, 26, true], SkillName: [272, 39], Message: [232, 26, true] },
    }).filter(([layout]) => layouts[layout]).map(([layout, fields]) => [layouts[layout], fields]));
    const getText = layouter.getText;
    layouter.getText = function (name, ...args) {
      const field = getText.call(this, name, ...args);
      const bounds = byLayout.get(this._layoutName)?.[name];
      if (bounds) markWhaleText(field, bounds);
      return field;
    };
    patchedWhaleLayout.add(layouter);

    patchMethod(game.scenes?.SceneWhaleWorldMap, "updateListView", (original) => function (...args) {
      const result = original.apply(this, args);
      const caption = this._selectedDungeonData?.topBannerText;
      for (const banner of this.dungeonListView?.IconList ?? []) {
        if (caption) {
          const text = banner.children?.find((child) => child.text === caption);
          const width = banner.texture?.orig?.width;
          if (text && width > 60) markWhaleText(text, [width - 32, 24, true]);
        }
        const width = banner.bannerWidth || banner.bannerSize?.bannerWidth;
        if (!(width > 120)) continue;
        const title = banner.titleText;
        if (title) {
          const neighbors = [banner.staminaText, banner.totalPowText, banner._skipButton, banner._timeText]
            .filter((field) => field?.visible && field.x > title.x && Math.abs(field.y - title.y) < 18);
          const right = Math.min(width - 14, ...neighbors.map((field) => field.x -
            (field.anchor?.x ? field.width * field.anchor.x : 0)));
          const left = Math.max(0, title.x);
          const available = Math.max(38, title.anchor?.x === 0.5 ? 2 * Math.min(left - 8, right - left) : right - left - 8);
          markWhaleText(title, [available, 28, true]);
        }
        if (banner.stageCommentText) markWhaleText(banner.stageCommentText, [width - 38, 22, true]);
        if (banner.totalPowText) markWhaleText(banner.totalPowText, [144, 25, true]);
      }
      return result;
    });

    const listItem = game.UIcomponent?.WhaleCruiserOrganizeListItem;
    const stringUtil = game.util?.StringUtil;
    const highlight = stringUtil?.makeHTMLTextColor;
    let whaleSkillText = false;
    if (listItem && typeof highlight === "function") {
      stringUtil.makeHTMLTextColor = function (value, pattern, ...args) {
        if (!whaleSkillText || typeof value !== "string") return highlight.call(this, value, pattern, ...args);
        const output = translateWhaleText(value, false);
        const localPattern = /[+＋]?[0-9０-９]+(?:[.．][0-9０-９]+)?[％%]?|单体|全体|最大|每回合|[倍名个]/gu;
        return highlight.call(this, output, output === value ? pattern : localPattern, ...args);
      };
    }
    patchMethod(listItem, "onLayoutLoadComplete", (original) => function (...args) {
      const previous = whaleSkillText;
      whaleSkillText = true;
      let result;
      try {
        result = original.apply(this, args);
      } finally {
        whaleSkillText = previous;
      }
      const id = game.consts.components?.whale_cruiser_organize_list_item?.skillDescription;
      const child = id && this.getText(id)?.children.find((text) => text.textStyles);
      if (child) {
        markWhaleText(child, [211, 21, true]);
        fitShopConfirmation(child, 211, 23);
      }
      return result;
    });
  }

  const patchedWhaleLayout = new WeakSet();

  function translateWhaleText(value, rich) {
    const source = normalize(value);
    const entries = catalog.ui.entries;
    const candidates = [catalog.ui.whaleEntries?.[source],
      translatePattern(source, catalog.ui.compiledWhalePatterns), entries[source], translated.get(source)]
      .filter((text) => typeof text === "string" && numbers(text) === numbers(source) && sameTags(text, source));
    const known = candidates.find((text) => !japanese.test(text));
    if (known) return known.trim();
    const output = candidates[0]?.trim() ?? transform(value, false);
    if (!rich && japanese.test(output) && !tags(source).length && source.length <= 350) requestTranslation(source);
    return output;
  }

  function installRichItemMessages(util) {
    if (!catalog || typeof util?.convertHtml !== "function" || patched.has(util)) return;
    const convert = util.convertHtml;
    util.convertHtml = function (source, ...args) {
      const mode = gachaTextMode();
      const value = mode === "original" ? undefined :
        (mode === "local" && typeof source === "string" && source.includes("<") ? translateGachaText(normalize(source)) : undefined) ??
          translateRichItemMessage(source);
      const rich = convert.call(this, value ?? source, ...args);
      if (value !== undefined && rich?.styles) {
        for (const [key, style] of Object.entries(rich.styles)) {
          if (style) rich.styles[key] = useChineseFont(style.clone?.() ?? { ...style });
        }
      }
      return rich;
    };
    patched.add(util);
  }

  function translateRichItemMessage(source) {
    if (!catalog || typeof source !== "string" || !source.includes("<")) return undefined;
    return translatePattern(normalize(source), catalog.ui.compiledItemRichPatterns) ?? translateGardenConfirmation(source);
  }

  function translateGardenConfirmation(source) {
    if (typeof source !== "string" || !/<font color='#000000'>[^<\n]+を購入しますか？\n[^<]*所持数 /u.test(source)) {
      return undefined;
    }
    const name = (key) => catalog.ui.gardenItemEntries[key] ?? getItemTranslation(key) ?? catalog.ui.entries[key] ?? key;
    return source.replace(/(<font color='#(?:000000|ff0000)'>)([^<]*)(<\/font>)/giu, (_, start, body, end) =>
      start + body.split("\n").map((line) => {
        const purchase = /^(.+)を購入しますか？$/u.exec(line);
        if (purchase) return `购买「${name(purchase[1])}」？`;
        const price = /^必要(.+)数[：:]([\d,]+)$/u.exec(line);
        if (price) return `所需${name(price[1])} ${price[2]}`;
        const balance = /^(.+?)(?:\((有償|無償)\))?所持数 ([\d,]+) -> (-?[\d,]+)$/u.exec(line);
        if (balance) {
          const type = { 有償: "付费", 無償: "免费" }[balance[2]] ?? "";
          return `${type}${name(balance[1])} 持有量 ${balance[3]} → ${balance[4]}`;
        }
        return catalog.ui.entries[line] ?? line;
      }).join("\n") + end);
  }

  function splitRichMessageRows(text) {
    let style = "default";
    return text.split("\n").map((line) => {
      const initial = style;
      for (const [, closing, name] of line.matchAll(/<(\/?)(default|style_\d+)>/gu)) {
        style = closing ? "default" : name;
      }
      if (!stripTags(line).trim()) return "";
      const trimmed = line.replace(/^((?:<[^<>]+>)*)[ \u3000]+/u, "$1");
      return (initial === "default" ? "" : `<${initial}>`) + trimmed + (style === "default" ? "" : `</${style}>`);
    }).filter(Boolean);
  }

  const confirmationGap = 8;

  // The inner paper ends above the button row. Its edges are part of the PC backdrop texture.
  const confirmationPaper = { left: 168, right: 967, top: 156, bottom: 432 };
  const miniConfirmationPaper = { left: 170, right: 967, top: 181, bottom: 338 };

  function exchangePaperBounds(frame, compact) {
    const top = frame.y + (compact ? 57 : 56);
    return { left: frame.x + 34, right: frame.right - 34, top, bottom: top + 276 };
  }

  function confirmationBounds(field, layer = field) {
    const bounds = field.getLocalBounds().clone();
    const texture = field.anchor && field.texture;
    if (texture?.trim) {
      const { orig, trim } = texture;
      const x = trim.x - field.anchor.x * orig.width;
      const y = trim.y - field.anchor.y * orig.height;
      bounds.enlarge(new window.PIXI.Rectangle(x, y, trim.width, trim.height));
    }
    if (layer === field) return bounds;
    const start = layer.toLocal({ x: bounds.x, y: bounds.y }, field);
    const end = layer.toLocal({ x: bounds.right, y: bounds.bottom }, field);
    return new window.PIXI.Rectangle(Math.min(start.x, end.x), Math.min(start.y, end.y),
      Math.abs(end.x - start.x), Math.abs(end.y - start.y));
  }

  function confirmationButtonBounds(button, layer, width, height) {
    if (!button?.visible || !button.parent) return undefined;
    const bounds = confirmationBounds(button, layer);
    const sprite = button.getButtonSprite?.();
    if (sprite?.parent) bounds.enlarge(confirmationBounds(sprite, layer));
    const parameter = button._componentParameter;
    const start = layer.toLocal({ x: 0, y: 0 }, button);
    const end = layer.toLocal({ x: parameter?.textureW || width, y: parameter?.textureH || height }, button);
    bounds.enlarge(new window.PIXI.Rectangle(start.x, start.y, end.x - start.x, end.y - start.y));
    // The native button can move its image down four pixels when pressed.
    bounds.height += 4;
    return bounds;
  }

  function confirmationFooterTop(buttons, layer, fallback, panelTop = -Infinity) {
    let top = fallback;
    for (const button of buttons) {
      const bounds = confirmationButtonBounds(button, layer, 150, 50);
      if (bounds && bounds.y > panelTop) top = Math.min(top, bounds.y);
    }
    return top;
  }

  function placeConfirmationRows(rows, center, top, bottom, width, layer) {
    if (!(bottom > top && width > 0) || !rows.length) return;
    const gap = 3;
    const capacity = bottom - top - gap * (rows.length - 1);
    const bounds = rows.map((field) => confirmationBounds(field));
    const scaledHeight = (row) => row.height * Math.min(1, width / row.width);
    let height = bounds.reduce((sum, row) => sum + scaledHeight(row), 0);
    for (const [index, field] of rows.entries()) {
      const row = bounds[index];
      if ((!field.textStyles && !field.style?.wordWrap) || width <= 16 || row.width <= width * 1.18 ||
          capacity - height + scaledHeight(row) < row.height) continue;
      const wrapWidths = field.textStyles ? detailWrapWidths : descriptionWrapWidths;
      const previousWidth = wrapWidths.get(field);
      const previousStyleWidth = field.style.wordWrapWidth;
      field.style.wordWrapWidth = width - 8;
      wrapWidths.set(field, width - 8);
      field.dirty = true;
      const wrapped = confirmationBounds(field);
      const wrappedHeight = height - scaledHeight(row) + scaledHeight(wrapped);
      const oldScale = Math.min(1, width / row.width) * Math.min(1, capacity / height);
      const newScale = Math.min(1, width / wrapped.width) * Math.min(1, capacity / wrappedHeight);
      if (wrappedHeight <= capacity || (newScale > oldScale * 1.1 && capacity / wrappedHeight >= 0.72)) {
        bounds[index] = wrapped;
        height = wrappedHeight;
      } else {
        if (previousWidth === undefined) wrapWidths.delete(field);
        else wrapWidths.set(field, previousWidth);
        field.style.wordWrapWidth = previousStyleWidth;
        field.dirty = true;
      }
    }
    const verticalScale = Math.min(1, capacity / height);
    if (!(verticalScale > 0)) return;
    let y = top + (bottom - top - height * verticalScale - gap * (rows.length - 1)) / 2;
    for (const [index, field] of rows.entries()) {
      const row = bounds[index];
      const scale = Math.min(1, width / row.width) * verticalScale;
      field.scale.set(scale);
      const position = { x: center - (row.x + row.width / 2) * scale, y: y - row.y * scale };
      const local = layer && field.parent !== layer ? field.parent.toLocal(position, layer) : position;
      field.position.set(local.x, local.y);
      y += row.height * scale + gap;
    }
  }

  function confirmationDigitCount(sources, limit = 0) {
    return Math.max(String(limit).length, ...sources.flatMap((source) =>
      (stripTags(source).match(/[\d０-９]+(?:[,，][\d０-９]{3})*/gu) ?? []).map((number) => number.length)));
  }

  function reserveConfirmationText(source, digits) {
    return source.replace(/<[^<>]+>|[\d０-９]+(?:[,，][\d０-９]{3})*/gu, (part) =>
      part.startsWith("<") ? part : "8".repeat(Math.max(digits, part.length)));
  }

  function prepareConfirmationRow(field) {
    field.anchor.set(0);
    field.style.align = "left";
    field.style.wordWrap = false;
    detailWrapWidths.delete(field);
    descriptionWrapWidths.delete(field);
    if (!localizedPopupText.has(field)) {
      localizedPopupText.add(field);
      field.dirty = true;
    }
  }

  function planConfirmationRows(rows, center, top, bottom, width, digits, layer) {
    if (!rows.length || !(bottom > top && width > 0)) return () => {};
    const gap = 3;
    const available = bottom - top - gap * (rows.length - 1);
    if (available <= 0) return () => {};
    const reserved = rows.map((field) => {
      prepareConfirmationRow(field);
      const source = field.text;
      field.text = reserveConfirmationText(source, digits);
      const bounds = confirmationBounds(field);
      field.text = source;
      return { bounds, scale: Math.min(1, width / bounds.width) };
    });
    const height = reserved.reduce((sum, { bounds, scale }) => sum + bounds.height * scale, 0);
    const verticalScale = Math.min(1, available / height);
    let y = top + (available - height * verticalScale) / 2;
    const slots = reserved.map(({ bounds, scale: widthScale }) => {
      const scale = widthScale * verticalScale;
      const slot = { x: center - (bounds.x + bounds.width / 2) * scale, y: y - bounds.y * scale,
        top: y, bottom: y + bounds.height * scale, scale };
      y = slot.bottom + gap;
      return slot;
    });
    const left = center - width / 2;
    const right = center + width / 2;

    // Subsequent source values use the original anchor. Fit an unexpected wider value inside its row.
    return (fields) => {
      for (const [index, field] of fields.entries()) {
        const slot = slots[index];
        if (!slot) continue;
        prepareConfirmationRow(field);
        const bounds = confirmationBounds(field);
        const scale = Math.min(slot.scale,
          bounds.x < 0 ? (slot.x - left) / -bounds.x : Infinity,
          bounds.right > 0 ? (right - slot.x) / bounds.right : Infinity,
          bounds.y < 0 ? (slot.y - slot.top) / -bounds.y : Infinity,
          bounds.bottom > 0 ? (slot.bottom - slot.y) / bounds.bottom : Infinity);
        if (!(scale > 0)) continue;
        const position = layer && field.parent !== layer ? field.parent.toLocal(slot, layer) : slot;
        field.scale.set(scale);
        field.position.set(position.x, position.y);
      }
    };
  }

  function installExchangeConfirmations(game, pixi) {
    const scenes = game?.scenes;
    const util = game?.util?.StringUtil;
    const RichText = window.MultiStyleText ?? game?.util?.MultiStyleText;
    if (!scenes || !util?.convertHtml || !RichText || !pixi?.Container) return;
    const fairyNotes = new WeakMap();
    const layouts = new WeakMap();
    const refresh = (dialog, batch) => {
      const field = dialog._messageText;
      const frame = dialog._nowSize?.location;
      const layer = dialog._layouter;
      let source = dialog._message;
      const fairyNote = fairyNotes.get(dialog);
      if (fairyNote && typeof source === "string" && !source.includes(fairyNote)) {
        source = source.replace("交換しますか？", "交換しますか？" + fairyNote)
          .replace("</P></TEXTFORMAT>", "</FONT></P></TEXTFORMAT>");
      }
      if (!field || !frame || !layer || !translateRichItemMessage(source) || !/交換しますか？/u.test(source)) return;
      const input = dialog._textInputBG;
      const list = dialog.listView;
      const max = dialog.upMaxButton;
      if (batch ? !list || !max : !input) return;

      const compact = dialog.isCompactSize?.();
      const paper = batch ? null : exchangePaperBounds(frame, compact);
      const width = paper ? paper.right - paper.left - 2 * confirmationGap : frame.width - 56;
      const charge = dialog.chargeMonyeText;
      const style = (dialog._baseTextStyle ?? field.style).clone();
      style.fontSize = charge ? 18 : 20;
      style.lineHeight = style.fontSize + 3;
      style.textBaseline = "alphabetic";
      style.align = "center";
      style.wordWrap = false;
      const rich = util.convertHtml(source, style);
      const lines = splitRichMessageRows(rich.text);
      const existing = layouts.get(dialog);
      if (existing?.field === field && existing.lineCount === lines.length) {
        const values = existing.joined ? [lines.slice(0, 2).join("，"), ...lines.slice(2)] : lines;
        for (const [index, row] of existing.rows.entries()) row.text = values[index];
        existing.overlay.position.set(-field.x, -field.y);
        field.text = " ";
        for (const update of existing.update) update();
        return;
      }

      const digits = confirmationDigitCount(lines, dialog._maxCount ?? 0);
      const makeRow = (line, styles = rich.styles) => {
        const row = new RichText(line, styles);
        localizedPopupText.add(row);
        return row;
      };
      const rows = lines.map((line, index) => {
        const styles = index === 2 && lines.length === 4 ? Object.fromEntries(Object.entries(rich.styles)
          .map(([key, style]) => [key, Object.assign(style.clone(), { fontSize: 15, lineHeight: 18 })])) : rich.styles;
        return makeRow(line, styles);
      });
      if (rows.length < 2) {
        for (const row of rows) row.destroy();
        return;
      }
      let headingLength = 2;
      if (charge && rows.length === 3 && compact) {
        const text = `${lines[0]}，${lines[1]}`;
        const joined = makeRow(reserveConfirmationText(text, digits));
        if (confirmationBounds(joined).width <= width) {
          joined.text = text;
          for (const row of rows.splice(0, 2, joined)) row.destroy();
          headingLength = 1;
        } else {
          joined.destroy();
        }
      }

      // The item's icon stays attached to the game's message field.
      let overlay = field.getChildByName("fkg-exchange-confirmation-text");
      if (!overlay) {
        overlay = new pixi.Container();
        overlay.name = "fkg-exchange-confirmation-text";
        field.addChild(overlay);
      }
      for (const row of overlay.removeChildren()) row.destroy({ texture: true, baseTexture: true });
      for (const row of rows) overlay.addChild(row);
      overlay.position.set(-field.x, -field.y);
      field.text = " ";

      const update = [];
      layouts.set(dialog, { field, overlay, rows, lineCount: lines.length, joined: headingLength === 1, update });
      const place = (fields, x, top, bottom, availableWidth) => {
        const apply = planConfirmationRows(fields, x, top, bottom, availableWidth,
          Math.max(digits, confirmationDigitCount(fields.map((field) => field.text))));
        update.push(() => apply(fields));
        apply(fields);
      };

      const center = frame.x + frame.width / 2;
      if (batch) {
        // Keep the text and the batch quantity button in separate columns.
        max.x = frame.x + frame.width - 188;
        const button = confirmationButtonBounds(max, layer, 158, 50);
        const left = frame.x + 32;
        const right = (button?.x ?? max.x) - confirmationGap;
        place(rows, (left + right) / 2, field.y + 7, list.y - confirmationGap, right - left);
        return;
      }

      const iconSprite = field.children.find((child) => child !== overlay && child.visible);
      const icon = iconSprite && confirmationBounds(iconSprite, layer);
      const inputBounds = confirmationBounds(input, layer);
      const amountSize = dialog.NUM_CHANGE_BTN_W ?? (compact ? 46 : 64);
      const controlBounds = [dialog._DownMinButton, dialog._Down1Button, dialog._Up1Button, dialog._UpMaxButton]
        .map((button) => confirmationButtonBounds(button, layer, amountSize, amountSize)).filter(Boolean);
      const quantityTop = Math.min(inputBounds.y, ...controlBounds.map((bounds) => bounds.y));
      const quantityBottom = Math.max(inputBounds.bottom, ...controlBounds.map((bounds) => bounds.bottom));
      const heading = rows.slice(0, headingLength);
      const balance = rows.at(-1);
      const note = rows.length > 3 ? rows[2] : undefined;
      const title = dialog._titleSprite;
      const titleBottom = Math.max(frame.y + 32, title?.parent ? confirmationBounds(title, layer).bottom : 0);
      const headingTop = Math.max(paper.top, titleBottom + 4, field.y - 12);
      const headingBottom = Math.min(icon?.y ?? Infinity, quantityTop, headingTop + (note ? 116 : 96)) - confirmationGap;
      const noteWithHeading = note && headingBottom - headingTop >= 84;
      if (noteWithHeading) heading.push(note);
      place(heading, center, headingTop, headingBottom, width);

      const summary = note && !noteWithHeading ? [note, balance] : [balance];
      const caution = dialog.cationText;
      const footerTop = confirmationFooterTop(dialog._buttonList ?? [], layer,
        frame.y + frame.height - (dialog.BUTTONS_ADJUST_Y ?? 50) - 50, frame.y + frame.height / 2);
      if (charge && caution) summary.push(charge, caution);
      const upperTop = Math.max(icon?.bottom ?? 0, headingBottom) + confirmationGap;
      const upperBottom = Math.min(quantityTop, paper.bottom) - confirmationGap;
      const lowerTop = Math.max(quantityBottom, icon?.bottom ?? 0) + confirmationGap;
      const lowerBottom = Math.min(footerTop, paper.bottom) - confirmationGap;
      const lowerHeight = lowerBottom - lowerTop;
      const upperHeight = upperBottom - upperTop;
      if (charge && caution && icon && lowerHeight < upperHeight && upperHeight > 24) {
        // The 64-pixel quantity buttons leave little room below them in the taller exchange layout.
        const left = center - width / 2;
        const right = center + width / 2;
        const leftEdge = icon.x - confirmationGap;
        const rightEdge = icon.right + confirmationGap;
        place([balance], (left + leftEdge) / 2, icon.y, icon.bottom, leftEdge - left);
        place([charge], (rightEdge + right) / 2, icon.y, icon.bottom, right - rightEdge);
        place([caution], center, upperTop, upperBottom, width);
      } else if (charge && caution && lowerHeight >= 88) {
        const bottom = Math.min(lowerBottom, lowerTop + 126);
        const divider = lowerTop + (bottom - lowerTop) * 0.64;
        const column = width / 2 - confirmationGap;
        place([balance], center - width / 4, lowerTop, divider, column);
        place([charge], center + width / 4, lowerTop, divider, column);
        place([caution], center, divider + 3, bottom, width);
      } else if (upperHeight >= lowerHeight) {
        place(summary, center, upperTop, upperBottom, width);
      } else {
        place(summary, center, lowerTop, Math.min(lowerBottom, lowerTop + 120), width);
      }
    };

    for (const [constructor, batch] of [
      [scenes.SceneNumberChangeDialogItemExchange, false],
      [scenes.SceneNumberChangeDialogItemExchangeChargeMoney, false],
      [scenes.SceneNumberChangeDialogItemFairy, false],
      [scenes.SceneNumberChangeDialogItemExchangeBatch, true],
    ]) {
      const prototype = constructor?.prototype;
      if (!prototype || patched.has(prototype) || typeof prototype.onLayouterComplete !== "function") continue;
      const ready = new WeakSet();
      const onLayouterComplete = prototype.onLayouterComplete;
      prototype.onLayouterComplete = function (...args) {
        const note = /交換しますか？(<FONT[^<>]*><br>※ナーエお迎えチケット[^<]+<\/FONT>)/u.exec(this._message ?? "");
        if (note) fairyNotes.set(this, note[1]);
        const result = onLayouterComplete.apply(this, args);
        if (this.constructor === constructor) {
          layouts.delete(this);
          ready.add(this);
          refresh(this, batch);
          if (batch) {
            for (const row of this.inputNumberFormList ?? []) {
              const cost = row.children.find((field) => field instanceof pixi.Text && field.text.startsWith("必要数\n"));
              if (cost) placeConfirmationRows([cost], cost.x, 0, 48, 52);
              const name = row.children.find((field) => field instanceof pixi.Text && field.text === row.exchangeData?.name);
              if (name) {
                const left = cost ? confirmationBounds(cost, row).right + confirmationGap : 74;
                fitShopConfirmation(name, name.x - left, 43);
              }
            }
          }
        }
        return result;
      };
      const updateMessage = prototype.updateMessage;
      if (typeof updateMessage === "function") {
        prototype.updateMessage = function (...args) {
          const result = updateMessage.apply(this, args);
          if (ready.has(this)) refresh(this, batch);
          return result;
        };
      }
      patched.add(prototype);
    }
  }

  function fitShopConfirmation(field, width, height) {
    if (!field || !(width > 0 && height > 0)) return;
    const bounds = confirmationBounds(field);
    const scale = Math.min(1, width / bounds.width, height / bounds.height);
    if (scale > 0) field.scale.set(scale);
  }

  function installShopConfirmations(game) {
    const scenes = game?.scenes;
    const components = game?.consts?.components;
    if (!scenes || !components) return;

    patchMethod(scenes.SceneDialogMessage, "onLayouterComplete", (original) => function (...args) {
      const result = original.apply(this, args);
      if (catalog && translateGardenConfirmation(this.message)) {
        const layer = this._layouter;
        const frame = layer.getContainer("textFrame");
        const message = layer.getChildByName(components.dialog_common.message);
        if (frame && message) {
          const area = confirmationBounds(frame, layer);
          const panel = this._layoutParameter?.location;
          const fallback = panel ? panel.y + panel.height - 100 : area.bottom + confirmationGap;
          const footer = confirmationFooterTop(this._userSelectionButtons ?? [], layer, fallback, area.y);
          const close = confirmationButtonBounds(layer.getChildByName("close"), layer, 64, 64);
          const paper = (panel?.height ?? area.height) < 350 ? miniConfirmationPaper : confirmationPaper;
          const left = Math.max(area.x, paper.left) + confirmationGap;
          const right = Math.min(area.right, paper.right) - confirmationGap;
          const top = Math.max(area.y, paper.top, close && close.x < right ? close.bottom : 0) + confirmationGap;
          const bottom = Math.min(area.bottom, footer, paper.bottom) - confirmationGap;
          localizedPopupText.add(message);
          message.dirty = true;
          placeConfirmationRows([message], (left + right) / 2, top, bottom, right - left);
        }
      }
      return result;
    });

    patchMethod(scenes.SceneDialogPurchasedSetItemConfirm, "onLayouterComplete", (original) => function (...args) {
      const result = original.apply(this, args);
      const ids = components.dialog_purchase_set_item_cofirm;
      if (!ids) return result;
      const layer = this._layouter;
      const label = layer.getText(ids.confirmText);
      const icons = layer.getContainer(ids.ItemContainer);
      const warnings = [ids.warning_message01, ids.warning_message02, ids.warning_message03]
        .map((id) => layer.getText(id)).filter(Boolean);
      if (label && icons && warnings.length) {
        const footer = confirmationFooterTop([layer.getButton(ids.yesButton), layer.getButton(ids.noButton)], layer, 460);
        const bottom = Math.min(footer, confirmationPaper.bottom) - confirmationGap;
        const body = label.children.at(-1);
        if (body) {
          localizedPopupText.add(body);
          body.dirty = true;
          placeConfirmationRows([body], 0, Math.max(0, confirmationPaper.top - label.y),
            Math.min(icons.y, warnings[0].y) - label.y - confirmationGap, 780);
        }
        const start = Math.max(warnings[0].y, icons.y + (icons.children.length ? 50 + confirmationGap : 0));
        placeConfirmationRows(warnings, label.x, start, bottom, 780);
      }
      return result;
    });

    const unlock = scenes.SceneDialogUnlockItem;
    const unlockFields = components.dialog_unlock_item;
    const updateUnlockText = unlock?.prototype?.updateText;
    const unlockLayouts = new WeakMap();
    const unlockGeometry = (layer) => {
      const quantities = [unlockFields.MaxMin1Button, unlockFields.Min1Button, unlockFields.Plus1Button, unlockFields.MaxPlus1Button,
        unlockFields.MaxMin2Button, unlockFields.Min2Button, unlockFields.Plus2Button, unlockFields.MaxPlus2Button]
        .map((id) => confirmationButtonBounds(layer.getButton(id), layer, 46, 46)).filter(Boolean);
      const footer = confirmationFooterTop([layer.getButton(unlockFields.YesButton), layer.getButton(unlockFields.CancelButton)],
        layer, 460);
      return { first: Math.min(218, ...quantities.map((button) => button.y)),
        last: Math.max(339, ...quantities.map((button) => button.bottom)), bottom: Math.min(footer, confirmationPaper.bottom) };
    };
    if (unlockFields && !patched.has(unlock?.prototype) && typeof updateUnlockText === "function") {
      unlock.prototype.updateText = function (...args) {
        const result = updateUnlockText.apply(this, args);
        const layer = this._layouter;
        const ticket = layer.getText(unlockFields.TicketText)?.children.at(-1);
        const currency = [unlockFields.UsePointItemText, unlockFields.UsePointItem1Text, unlockFields.UsePointItem2Text]
          .map((id) => layer.getText(id)?.children.at(-1)).filter(Boolean);
        const warning = layer.getText(unlockFields.WarningText);
        const ticketNotes = [ticket, warning].filter(Boolean);
        let layout = unlockLayouts.get(this);
        if (layout?.layer !== layer) {
          const { last, bottom } = unlockGeometry(layer);
          const digits = confirmationDigitCount([...ticketNotes, ...currency].map((field) => field.text));
          const top = last + confirmationGap;
          const end = bottom - confirmationGap;
          layout = { layer,
            tickets: planConfirmationRows(ticketNotes, 370, top, end, 335, digits, layer),
            currency: planConfirmationRows(currency, 797, top, end, 325, digits, layer) };
          unlockLayouts.set(this, layout);
        }
        layout.tickets(ticketNotes);
        layout.currency(currency);
        return result;
      };
    }
    patchMethod(unlock, "onLayouterComplete", (original) => function (...args) {
      unlockLayouts.delete(this);
      const result = original.apply(this, args);
      const layer = this._layouter;
      const label = unlockFields && layer.getText(unlockFields.text1);
      const body = label?.children.at(-1);
      if (body) {
        const { first } = unlockGeometry(layer);
        localizedPopupText.add(body);
        body.dirty = true;
        placeConfirmationRows([body], 0, confirmationPaper.top - label.y, first - label.y - confirmationGap, 760);
      }
      return result;
    });

    patchMethod(scenes.sceneDialogYesNoClose, "onLayouterComplete", (original) => function (...args) {
      const source = this._message;
      const isUnlock = typeof source === "string" && /を消費して\n「[^\n]+」\nを解放しますか？$/u.test(source);
      const result = original.apply(this, args);
      const ids = components.dialog_yes_no_close;
      if (isUnlock && ids && this.confirmText) {
        const layer = this._layouter;
        const footer = confirmationFooterTop([layer.getButton(ids.yes), layer.getButton(ids.no)], layer, 395);
        const body = this.confirmText;
        placeConfirmationRows([body], 568, 212 + confirmationGap, Math.min(367, footer) - confirmationGap,
          Math.min(780, body.style.wordWrapWidth - 12));
      }
      return result;
    });

    patchMethod(scenes.SceneDialogSkinExchange, "onLayouterCompleteAndImageComplete", (original) => function (...args) {
      const result = original.apply(this, args);
      const ids = components.dialog_skin_exchange;
      const layer = this._layouter;
      const status = this.ItemNumText;
      if (ids && status?.visible) {
        const footer = confirmationFooterTop([ids.buttonBack, ids.buttonChange, ids.buttonSkinChange]
          .map((id) => layer.getButton(id)), layer, 552);
        placeConfirmationRows([status], 775, 466, Math.min(529, footer) - confirmationGap, 520);
      }
      return result;
    });
  }

  function installItemPackTitles(game) {
    const convert = game?.util?.StringUtil;
    if (!catalog || typeof convert?.convertHtml !== "function") return;
    const pack = game.scenedata?.SceneShopItemPack?.ItemPackBaseListParameter;
    patchMethod(pack, "setText", (original) => function (...args) {
      const source = this._masterPaymentItempackSchedule?.name;
      if (isSkinPackTitle(source) && [...this.getNormalIconDataList(), ...this.getBonusIconDataList()]
        .some(({ itemId }) => untranslatedSkinIds.has(Number(itemId)))) keepSkinText(source);

      const result = original.apply(this, args);
      const title = this._nameText?.children.at(-1);
      if (typeof source !== "string" || !title || !this._layout) return result;

      const output = transform(source, false);
      const label = convert.convertHtml(output, this._nameText.style);
      title.text = label.text;
      title.styles = label.styles;
      if (untranslatedSkinText.has(skinTextKey(source))) literalText.add(title);
      if (output !== source) localizedPopupText.add(title);
      title.dirty = true;
      // The template's title box extends to y=97, but the first item icons start at y=87.
      placeConfirmationRows([title], 149, 38, 83, 258, this._layout);
      return result;
    });

    patchMethod(game.scenes?.SceneDialogItempackDetails, "setCaption", (original) => function (schedule, layer, ...args) {
      const result = original.call(this, schedule, layer, ...args);
      const source = schedule?.name;
      const caption = layer?.children.at(-1)?.children.at(-1);
      if (typeof source !== "string" || !caption?.style) return result;
      const title = stripTags(transform(source, false)).replace(/\s*\n\s*/gu, "");
      caption.text = `${title} 详情`;
      literalText.add(caption);
      useChineseFont(caption.style);
      caption.dirty = true;
      placeConfirmationRows([caption], 0, -10, 25, 600);
      return result;
    });
  }

  function installFlowerMemoryBook(game) {
    patchMethod(game?.scenes?.SceneWorkRoomFlowerMemoryDetail, "updateTextScrollView", (original) => function (...args) {
      const field = this._flavorText;
      const width = this._flavorTextContainer?.width;
      if (field && width > 24 && descriptionWrapWidths.get(field) !== width - 20) {
        descriptionWrapWidths.set(field, width - 20);
        field.dirty = true;
      }
      return original.apply(this, args);
    });
  }

  function installExchangeSourceText(game) {
    const scene = game?.scenes?.SceneExchange;
    const labelName = game?.consts?.components?.exchange_lineup_base?.Text2;
    if (!labelName) return;
    const nativeText = new WeakMap();
    const bounds = [401, 29, true];
    patchMethod(scene, "updateExchangeItemSource", (original) => function (...args) {
      const layout = this._layouter;
      const label = layout?.children.find((field) => field.name === labelName && !field.textStyles);
      if (!catalog || !label) return original.apply(this, args);

      if (nativeText.has(label)) {
        label.text = nativeText.get(label);
        nativeText.delete(label);
        textFitBounds.delete(label);
      }
      let source = this.changeTextExchangeItem();
      if (typeof source === "string" && game.system?.Platform?.gamePlatform?.isFreeChargeMoneyPriorityUse) {
        source = source.replace("有償", "無償");
      }
      const known = typeof source === "string" && catalog.ui.entries[normalize(source)];
      const previous = new Set(layout.children);
      const result = original.apply(this, args);
      if (!known || /[<>\n]/u.test(known)) return result;
      const rich = layout.children.find((field) => field.name === labelName && !previous.has(field));
      if (!rich) return result; // The original scene may intentionally hide the hint.
      layout.removeChild(rich);
      rich.destroy();
      nativeText.set(label, label.text);
      textFitBounds.set(label, bounds);
      label.text = source;
      label.dirty = true;
      return result;
    });
  }

  function fitTextInBounds(output, style, bounds, minimumFontSize = 12) {
    const [width, height, singleLine] = bounds;
    const metrics = window.PIXI?.TextMetrics;
    style.wordWrap = !singleLine;
    style.breakWords = !singleLine;
    style.wordWrapWidth = width - 4;
    if (!metrics?.measureText) return;
    const fontSize = Number(style.fontSize);
    if (!(fontSize > 0)) return;
    const lineHeight = Number(style.lineHeight) || Math.ceil(fontSize * 1.2);
    const fits = () => {
      const measured = metrics.measureText(output, style, !singleLine);
      return measured.height <= height - 2 && measured.maxLineWidth <= width - 2;
    };
    if (fits()) return;
    const minimumSize = Math.min(fontSize, minimumFontSize);
    for (let size = fontSize; size >= minimumSize; size--) {
      style.fontSize = size;
      style.lineHeight = Math.min(Math.round(lineHeight * size / fontSize), Math.ceil(size * 1.28));
      if (fits()) break;
    }
  }

  function installWorldSearchPopups(game) {
    const popup = game?.scenedata?.CommonMiniPopup;
    const create = popup?.create;
    if (typeof create !== "function" || patched.has(popup)) return;
    if (!game.consts?.layouts) return;
    const layouts = new Set(Object.entries(game.consts.layouts)
      .filter(([name]) => /^(?:dialog_)?world_search_/u.test(name)).map(([, id]) => id));
    popup.create = function (parent, ...args) {
      const instance = create.call(this, parent, ...args);
      if (!layouts.has(parent?._layoutName)) return instance;

      const setContent = instance.setContent;
      instance.setContent = function (source, ...options) {
        let output = source;
        if (catalog && typeof source === "string") {
          const item = /^([^\n]+?)(?:[ \u3000]{2}所持数[:：]\s*([\d,]+))?\r?\n([\s\S]*)$/u.exec(source);
          const itemName = item && getItemTranslation(item[1]);
          if (typeof itemName === "string" && numbers(item[1]) === numbers(itemName) && sameTags(item[1], itemName)) {
            const amount = item[2] === undefined ? "" : `  持有数量：${item[2]}`;
            output = itemName + amount + "\n" + transform(item[3], false);
          } else if (!/\n探索力[:：]/u.test(source)) {
            output = transform(source, false);
          } else {
            // Keep the character caption as supplied by the game.
            output = source.replace(/\n探索力[:：]([\d,]+)(?: \(国家ボーナス \+([\d,]+)\))?[ \u3000]*$/u,
              (_, power, bonus) => `\n探索力：${power}${bonus === undefined ? "" : `（国家加成 +${bonus}）`}`);
          }
        }
        if (this.content) {
          localizedPopupText.delete(this.content);
          if (output !== source) localizedPopupText.add(this.content);
        }
        return setContent.call(this, output, ...options);
      };
      return instance;
    };
    patched.add(popup);
  }

  function translateNavigationHelp(source) {
    // Several menus insert Japanese line breaks before opening the balloon.
    const key = compact(source);
    const known = catalog.ui.navigationHelpEntries.get(key);
    if (known !== undefined) return known;
    for (const [prefix, suffix, template] of catalog.ui.navigationHelpTemplates) {
      if (!key.startsWith(prefix) || !key.endsWith(suffix) || key.length <= prefix.length + suffix.length) continue;
      const name = key.slice(prefix.length, key.length - suffix.length);
      if (name === "{0}") return template.replace("「{0}」", "兑换道具");
      const translated = getItemTranslation(name) ?? catalog.ui.normalizedEntries.get(compact(name.normalize("NFKC")));
      const label = typeof translated === "string" && numbers(name) === numbers(translated) &&
        sameTags(name, translated) ? translated : name;
      return template.replace("{0}", () => label);
    }
    return undefined;
  }

  function installNavigationHelp(game) {
    const balloon = game?.UIcomponent?.Navigation?.NavigationBalloon;
    const bounds = [280, 67, false]; // Text area of the native navi_balloon layout.
    patchMethod(balloon, "startAnimation", (original) => function (source, ...args) {
      const field = this.balloonText;
      const output = catalog && typeof source === "string" && field ? translateNavigationHelp(source) : undefined;
      if (field && localizedPopupText.delete(field)) {
        textFitBounds.delete(field);
        field.dirty = true;
      }
      if (output !== undefined) {
        localizedPopupText.add(field);
        textFitBounds.set(field, bounds);
        field.dirty = true;
      }
      return original.call(this, output ?? source, ...args);
    });
  }

  function installEquipmentStatusPanel(game) {
    patchMethod(game?.scenedata?.SceneKnight?.EquipmentStatusPanel, "update", (original) => function (...args) {
      for (const field of [
        this._attackDifferenceCaptionText, this._attackDifferenceSignText, this._attackDifferenceValueText,
        this._defenceDifferenceCaptionText, this._defenceDifferenceSignText, this._defenceDifferenceValueText,
      ]) protectText(field);

      const result = original.apply(this, args);
      if (!this.equipmentData) return result;
      const description = this._equipmentDescriptionText;
      const icon = this._layouter?.getSprite("CharacterIcon");
      if (description && icon?.x > description.x + 12) {
        descriptionWrapWidths.set(description, icon.x - description.x - 12);
        description.dirty = true;
      }
      return result;
    });
  }

  function installCharacterRoleDialog(game) {
    patchMethod(game?.scenes?.SceneDialogCharacterRoleConfig, "initLayout", (original) => function (...args) {
      const result = original.apply(this, args);
      const layouter = this._layouter;
      const caption = layouter?.children?.find((child) =>
        child.text === "キャラクターの特徴を表すタイプを変更できます");
      const close = layouter?.getButton("closeButton");
      if (caption?.anchor && close && caption.parent === close.parent) {
        // Use the centered close button as the panel's horizontal reference.
        caption.anchor.x = 0.5;
        caption.x = close.x + (0.5 - (close.anchor?.x ?? 0)) * close.width;
      }
      return result;
    });
  }

  const characterStats = [["Offense", "攻撃力"], ["Defense", "防御力"], ["Speed", "移動力"]];

  function alignCharacterStatTitles(layouter, pixi) {
    const hp = layouter.getText("HitPointTitle");
    const hpValue = layouter.getText("HitPoint");
    const separator = /[:：]$/u.exec(hp?.text)?.[0];
    if (!separator || !hpValue) return;
    // The sale layout has its colon centered at x=733 and its HP value at x=744.
    const separatorX = hpValue.x - 11;
    const titles = [hp, ...characterStats.map(([id]) => layouter.getText(`${id}Title`))];
    for (const title of titles) {
      if (!title || characterStatTitles.has(title) || !/\s*[:：]$/u.test(title.text)) continue;
      const colon = new pixi.Text(separator, hp.style);
      colon.anchor.x = 0.5;
      colon.x = separatorX - title.x;
      protectText(colon);
      if (title !== hp) characterStatTitles.add(title);
      title.text = title.text.replace(/\s*[:：]$/u, "");
      title.addChild(colon);
    }
  }

  const saleLabelArea = { x: 11, y: 192, width: 55, height: 64 };
  let localizedSaleTexture;
  function createSaleTexture(texture, pixi) {
    const { frame, baseTexture, trim, rotate } = texture;
    if (!baseTexture?.source || baseTexture.resolution !== 1 || trim || rotate ||
        frame.width !== 316 || frame.height !== 490) return;
    // The sale panel bakes the Japanese labels into CharSale, with the colons in a separate column.
    // Restore each label area from the blank pixels above and below it, including transparency.
    const { x, y, width, height } = saleLabelArea;
    const canvas = document.createElement("canvas");
    canvas.width = frame.width;
    canvas.height = frame.height;
    const context = canvas.getContext("2d");
    context.drawImage(baseTexture.source, frame.x, frame.y, frame.width, frame.height,
      0, 0, frame.width, frame.height);
    const paper = context.getImageData(x, y, width, height);
    const stride = width * 4;
    for (const [start, end] of [[0, 20], [22, 42], [43, 63]]) {
      for (let y = start + 1; y < end; y++) {
        const fraction = (y - start) / (end - start);
        for (let x = 0; x < stride; x++) {
          const above = paper.data[start * stride + x];
          const below = paper.data[end * stride + x];
          paper.data[y * stride + x] = above + (below - above) * fraction;
        }
      }
    }
    context.putImageData(paper, x, y);
    return pixi.Texture.fromCanvas(canvas);
  }

  function localizeSaleStatTitles(layouter, background, pixi) {
    if (!background.parent) return;
    const rows = characterStats.map(([id, text]) => [layouter.getText(id), text]);
    if (rows.some(([field]) => !field)) return;
    if (!localizedSaleTexture?.baseTexture?.source) localizedSaleTexture = createSaleTexture(background.texture, pixi);
    if (!localizedSaleTexture) return;
    background.texture = localizedSaleTexture;
    for (const [field, text] of rows) {
      const title = new pixi.Text(text, field.style.clone());
      characterStatTitles.add(title);
      title.position.set(12, field.y - background.y);
      background.addChild(title);
    }
  }

  function installCharacterStatTitles(game, pixi) {
    if (!pixi?.Text || !pixi.Texture) return;
    patchMethod(game?.scenedata?.SceneKnight?.RightSpace, "onLayouterComplete", (original) => {
      const salePanels = new WeakSet();
      return function (...args) {
        const result = original.apply(this, args);
        const layouter = this.layouter;
        if (!layouter) return result;
        const name = layouter.getLayoutName();
        if (name === game.consts.layouts.knight_right_charinfo) {
          alignCharacterStatTitles(layouter, pixi);
        } else if (name === game.consts.layouts.knight_right_charsale) {
          const background = layouter.getSprite("CharSale");
          const asset = layouter.nameIDtoTexturePathDictionary.CharSale;
          if (background && asset === "5e0feca7fb973f6b0f2f0f6a2a186688.png" && !salePanels.has(background)) {
            salePanels.add(background);
            const localizeTitles = () => localizeSaleStatTitles(layouter, background, pixi);
            if (layouter.isSpriteLoadComplete) localizeTitles();
            else layouter.eventSpriteSheetComplete.addListenerOnce(this, localizeTitles);
          }
        }
        return result;
      };
    });
  }

  function installRewardListLayout(game, pixi) {
    if (!pixi?.Text || !pixi?.TextStyle || !pixi?.Sprite) return;
    patchMethod(game?.scenes?.SceneDialogMissionGetALL, "setMessageText", (original) => {
      return function (message) {
        if (typeof message !== "string") return original.apply(this, arguments);
        const width = this.TEXT_WIDTH;
        if (!(width > 0)) return original.apply(this, arguments);
        // This dialog originally draws every reward in one PIXI.Text. Keep its
        // 22px type and 30px rows, but measure/fit each translated row separately.
        const fontSize = game.ui?.parts?.FontSize?.big2 ?? 22;
        const rowHeight = 30;
        const container = new pixi.Sprite();
        const lines = message.split(/\r\n|\r|\n/u);
        for (const [index, line] of lines.entries()) {
          if (!line) continue;
          const field = new pixi.Text(line, new pixi.TextStyle({
            fontFamily: game.ui?.parts?.FONT_NAME ?? "migmix1M",
            fontSize, lineHeight: rowHeight, align: "center",
            fill: game.consts?.ConstColor?.TEXT_DEFAULT ?? 0x2b1901,
            textBaseline: "top", wordWrap: false,
          }));
          field.updateText();
          const padding = texturePadding.get(field)?.total ?? 0;
          const logicalHeight = Math.max(1, field.height - 2 * padding);
          const scale = Math.min(1, width / Math.max(1, field.width), rowHeight / logicalHeight);
          field.scale.set(scale);
          field.anchor.x = 0.5;
          field.x = width / 2;
          field.y = index * rowHeight - padding * scale;
          container.addChild(field);
        }
        const previous = this._messageText;
        const parent = previous?.parent;
        const childIndex = parent?.getChildIndex?.(previous);
        parent?.removeChild(previous);
        if (parent) {
          if (childIndex >= 0 && parent.addChildAt) parent.addChildAt(container, childIndex);
          else parent.addChild(container);
        }
        previous?.destroy({ children: true });
        this._messageText = container;
        this.textHeight = lines.length * rowHeight;
      };
    });
  }

  function installCapacityLayout(game) {
    const prototype = game?.scenes?.SceneNumberChangeDialogPossessionChargeMoney?.prototype;
    if (!prototype || patched.has(prototype)) return;
    const layouts = new WeakMap();
    const layout = (view, initial) => {
      const fields = [view._messageText, view.chargeMonyeText, view.cationText];
      const button = view._Down1Button;
      const frame = view._nowSize?.location;
      const layer = button?.parent;
      if (!layer || !frame || fields.some((field) => !field?.style || field.parent !== layer)) return;
      const paper = exchangePaperBounds(frame, false);
      const control = confirmationButtonBounds(button, layer, 64, 64);
      const bottom = Math.min(control?.y ?? paper.bottom, paper.bottom) - confirmationGap;
      for (const field of fields) {
        useChineseFont(field.style, true);
        field.style.lineHeight = Number(field.style.fontSize) + 4;
        field.dirty = true;
      }
      let apply = layouts.get(view);
      if (initial) {
        const limit = (view.currentAmount ?? 0) + (view._maxCount ?? 0) * (view.addCount ?? 0);
        const digits = confirmationDigitCount(fields.map((field) => field.text), limit);
        apply = planConfirmationRows(fields, (paper.left + paper.right) / 2, paper.top + confirmationGap, bottom,
          paper.right - paper.left - 2 * confirmationGap, digits);
        layouts.set(view, apply);
      }
      apply?.(fields);
    };
    for (const method of ["onLayouterComplete", "setMessageText"]) {
      const original = prototype[method];
      if (typeof original !== "function") continue;
      prototype[method] = function (...args) {
        const result = original.apply(this, args);
        layout(this, method === "onLayouterComplete");
        return result;
      };
    }
    patched.add(prototype);
  }

  function installText(prototype, rich = false) {
    if (!prototype || patched.has(prototype) || typeof prototype.updateText !== "function") return;
    const original = prototype.updateText;
    const localizedRichText = new WeakSet();
    if (rich && typeof prototype.getFontString === "function") {
      const getFontString = prototype.getFontString;
      prototype.getFontString = function (style) {
        if (!localizedRichText.has(this)) return getFontString.call(this, style);
        const bold = /migmix1M|TekitouPoem/i.test(this._style.fontFamily) ||
          Number(this._style.fontWeight) >= 600;
        return getFontString.call(this, useChineseFont(style.clone?.() ?? { ...style }, bold));
      };
      installAbilityWrapping(prototype);
    }
    const rendered = new WeakMap();
    prototype.updateText = function (...args) {
      const previous = rendered.get(this);
      const gachaMode = gachaTextMode(this);
      if (gachaMode === "original") {
        if (previous?.local) this.dirty = true;
        rendered.delete(this);
        texturePadding.delete(this);
        return original.apply(this, args);
      }
      const scene = storyText.get(this);
      const whaleBounds = whaleTextBounds.get(this);
      const literal = literalText.has(this) &&
        !(whaleBounds && /^クジラ艇搭乗員[ 　]*[0-9０-９]+$/u.test(this._text));
      if ((!catalog && scene === undefined) || (literal && !whaleBounds) || fitting.has(this) || typeof this._text !== "string") {
        return original.apply(this, args);
      }

      const source = this._text;
      const style = this._style;
      if (rich && detailWrapWidth > 0) detailWrapWidths.set(this, detailWrapWidth);
      const dialog = currentDialog || dialogText.has(this);
      if (!source.trim()) {
        texturePadding.delete(this);
        return original.apply(this, args);
      }
      const styleId = style?.styleID;
      if (args[0] && previous && previous.source === source && previous.revision === revision &&
          previous.dialog === dialog && previous.gachaMode === gachaMode &&
          previous.style === style && previous.styleId === styleId && !this.dirty) {
        return;
      }
      let fitted = fittedText.get(this);
      if (fitted?.source === source && fitted.revision !== revision && fitted.owner._text === source) {
        fitted.owner.Rendering();
        fitted = fittedText.get(this);
      }
      const ability = rich && scene === undefined ? translateRichText(source, this.textStyles) : source;
      const bounds = whaleBounds ?? textFitBounds.get(this);
      let output = scene !== undefined || literal ? source : ability !== source ? ability :
        whaleBounds ? translateWhaleText(source, rich) :
        fitted?.source === source && fitted.output !== undefined ? fitted.output :
          catalog.ui.graphicPreview?.[graphicPreviewFields.get(this)] ??
            transform(source, dialog, bookProfileText.has(this), gardenItemText.has(this), gachaMode ?? null);
      if (bounds && !output.trim()) output = source;
      const local = output !== source || scene === true || characterStatTitles.has(this) || localizedPopupText.has(this) ||
        (source.trimStart().startsWith("防御力") && statLine.test(normalize(source)));
      if (previous?.output !== output || previous?.local !== local || previous?.style !== style ||
          previous?.styleId !== styleId) this.dirty = true;
      rendered.set(this, { source, output, local, revision, dialog, gachaMode, style, styleId });

      if ((!local && !whaleBounds) || !style?.clone) {
        texturePadding.delete(this);
        return original.apply(this, args);
      }
      const chineseStyle = local ? useChineseFont(style.clone(), scene) : style.clone();
      if (scene === undefined && !rich && !fitted) restoreMenuWrap(source, output, style, chineseStyle);
      const descriptionWidth = descriptionWrapWidths.get(this);
      if (descriptionWidth !== undefined) {
        chineseStyle.wordWrap = true;
        chineseStyle.breakWords = true;
        chineseStyle.wordWrapWidth = descriptionWidth;
      }
      if (bounds && !rich) {
        withOriginalFontMetrics(style, chineseStyle, () => fitTextInBounds(output, chineseStyle, bounds, whaleBounds ? 8 : 12));
      }
      const fixedWidth = rich && (detailWrapWidths.get(this) ??
        catalog.richEntries.get(abilityKey(source))?.[1]);
      if (fixedWidth) {
        chineseStyle.wordWrap = true;
        chineseStyle.breakWords = true;
        chineseStyle.wordWrapWidth = style.wordWrapWidth > 0 ? Math.min(style.wordWrapWidth, fixedWidth) : fixedWidth;
        wrapLocalizedAbility.add(this);
      }
      const minimum = Math.max(6, Math.ceil(Number(style.fontSize) / 4) || 0);
      if (rich && typeof this.getDropShadowPadding === "function") {
        // Rich text sizes its canvas from shadow padding even without shadows.
        texturePadding.set(this, { rich: minimum });
      } else {
        const originalPadding = style.trim ? 0 : Number(style.padding) || 0;
        chineseStyle.trim = false;
        chineseStyle.padding = Math.max(originalPadding, minimum);
        texturePadding.set(this, {
          total: chineseStyle.padding,
          extra: chineseStyle.padding - originalPadding,
          overhang: Math.ceil(Number(style.fontSize) / 2) || 6,
        });
      }
      if (rich) localizedRichText.add(this);
      this._text = output;
      this._style = chineseStyle;
      try {
        return withOriginalFontMetrics(style, chineseStyle, () => original.apply(this, args));
      } finally {
        this._text = source;
        this._style = style;
        this.localStyleID = styleId;
        if (rich) localizedRichText.delete(this);
        wrapLocalizedAbility.delete(this);
      }
    };
    patched.add(prototype);
  }

  window.addEventListener("message", (event) => {
    const message = event.data;
    if (event.source !== window || event.origin !== location.origin || message?.channel !== channel) return;
    if (message.type === "catalog" && !catalog) {
      const { ui, characters, characterMenu, equipmentMenu, additionalMenus, generalMenus } = message;
      if (!ui?.entries || !Array.isArray(characters)) return;
      ui.bookProfileEntries ??= {};
      ui.gardenItemEntries ??= {};
      ui.normalizedEntries = new Map();
      for (const [key, value] of Object.entries(ui.entries)) {
        if (tags(key).length || key.length < 2) continue;
        const normalized = compact(key.normalize("NFKC"));
        if (!ui.normalizedEntries.has(normalized)) ui.normalizedEntries.set(normalized, value);
        else if (ui.normalizedEntries.get(normalized) !== value) ui.normalizedEntries.set(normalized, undefined);
      }
      const compile = (rules) => (rules ?? []).map(([pattern, replacement, literalCaptures]) =>
        [new RegExp(pattern, "u"), replacement, literalCaptures]);
      ui.compiledPatterns = compile(ui.patterns);
      ui.compiledItemRichPatterns = compile(ui.itemRichPatterns);
      ui.compiledWhalePatterns = compile(ui.whalePatterns);
      ui.compiledGachaPatterns = compile(ui.gacha?.patterns);
      ui.normalizedGachaEntries = new Map(Object.entries(ui.gacha?.entries ?? {})
        .filter(([key]) => !tags(key).length).map(([key, value]) => [compact(key.normalize("NFKC")), value]));
      ui.navigationHelpEntries = new Map();
      ui.navigationHelpTemplates = [];
      for (const [source, value] of Object.entries(ui.navigationHelp ?? {})) {
        if (!sameTags(source, value) || numbers(source) !== numbers(value)) continue;
        const [prefix, suffix] = compact(source).split("{0}");
        if (suffix === undefined) ui.navigationHelpEntries.set(prefix, value);
        else if (value.includes("{0}")) ui.navigationHelpTemplates.push([prefix, suffix, value]);
      }
      ui.normalizedItemEntries = new Map();
      for (const [key, value] of Object.entries({ ...ui.materialEntries, ...ui.giftEntries })) {
        const normalized = compact(key.normalize("NFKC"));
        if (!ui.normalizedItemEntries.has(normalized)) ui.normalizedItemEntries.set(normalized, value);
        else if (ui.normalizedItemEntries.get(normalized) !== value) ui.normalizedItemEntries.set(normalized, undefined);
      }
      if (ui.enchant?.prefixes && ui.enchant.templates) {
        ui.enchant.sortedPrefixes = Object.keys(ui.enchant.prefixes).sort((a, b) => b.length - a.length);
      }
      const character = { entries: Object.create(null), normalizedEntries: new Map(), nameLabels: new Map(),
        keywords: Object.create(null), names: [] };
      const abilities = new Map();
      const addUnambiguous = (map, key, value) => {
        if (!map.has(key)) map.set(key, value);
        else if (JSON.stringify(map.get(key)) !== JSON.stringify(value)) map.set(key, undefined);
      };
      ui.normalizedGardenEntries = new Map();
      for (const [key, value] of Object.entries(ui.gardenItemEntries)) {
        if (!tags(key).length) addUnambiguous(ui.normalizedGardenEntries, compact(key.normalize("NFKC")), value);
      }
      const memory = message.flowerMemory;
      const flowerMemory = { names: memory?.names ?? {}, text: memory?.text ?? {},
        normalizedNames: new Map(), normalizedText: new Map() };
      for (const [entries, index] of [[flowerMemory.names, flowerMemory.normalizedNames],
        [flowerMemory.text, flowerMemory.normalizedText]]) {
        for (const [key, value] of Object.entries(entries)) {
          if (!tags(key).length) addUnambiguous(index, compact(key.normalize("NFKC")), value);
        }
      }
      const exact = new Map();
      for (const profile of characters) {
        profile.names = Array.isArray(profile.names) ? profile.names.filter((name) => typeof name === "string" && name) : [];
        character.names.push(...profile.names);
        for (const name of profile.names) addUnambiguous(character.nameLabels, compact(name.normalize("NFKC")), profile.displayName);
        for (const [key, value] of Object.entries(profile.entries ?? {})) {
          if (typeof value !== "string" || !value.trim()) continue;
          addUnambiguous(exact, key, value);
          addUnambiguous(character.normalizedEntries, compact(key.normalize("NFKC")), value);
        }
        for (const [key, words] of Object.entries(profile.keywords ?? {})) {
          if (!Array.isArray(words)) continue;
          character.keywords[key] = [...new Set([...(character.keywords[key] ?? []),
            ...words.filter((word) => typeof word === "string")])];
        }
        for (const row of Array.isArray(profile.abilities) ? profile.abilities : []) {
          if (!Array.isArray(row) || typeof row[0] !== "string" || typeof row[1] !== "string") continue;
          addUnambiguous(abilities, abilityKey(row[0]), [row[1], row[2]]);
        }
      }
      for (const [key, value] of exact) if (value !== undefined) character.entries[key] = value;
      const richEntries = new Map((ui.richEntries ?? []).map(([key, value, width]) => [abilityKey(key), [value, width]]));
      for (const [key, row] of abilities) if (row) richEntries.set(key, row);
      catalog = { ui, characters, character, characterMenu, equipmentMenu, additionalMenus, generalMenus, flowerMemory,
        richEntries };
      revision++;
    } else if (message.type === "translation" && waiting.has(message.id)) {
      const source = waiting.get(message.id);
      waiting.delete(message.id);
      if (typeof message.text === "string" && message.text.trim() && source !== message.text &&
          sameTags(source, message.text) && numbers(source) === numbers(message.text)) {
        translated.set(source, message.text);
        revision++;
      }
    }
  });

  const startup = setInterval(() => {
    if (!catalog) send({ type: "catalog-request" });
    const game = typeof root === "undefined" ? window.root : root;
    installGachaScope(game);
    installFontMetrics(window.PIXI?.TextMetrics);
    installText(window.PIXI?.Text?.prototype);
    installStoryScripts(game?.scenedata?.SceneEventScript);
    installCharacterStatTitles(game, window.PIXI);
    installCharacterRoleDialog(game);
    installEquipmentStatusPanel(game);
    installMaterialStorage(game);
    installItemTextLayout(game);
    installWhaleTextLayout(game);
    installRichItemMessages(game?.util?.StringUtil);
    installExchangeConfirmations(game, window.PIXI);
    installShopConfirmations(game);
    installItemPackTitles(game);
    installFlowerMemoryBook(game);
    installExchangeSourceText(game);
    installWorldSearchPopups(game);
    installNavigationHelp(game);
    installTexturePadding(window.fgui?.UITextField?.prototype);
    for (const constructor of [window.MultiStyleText, game?.util?.MultiStyleText]) {
      if (Object.hasOwn(constructor?.prototype ?? {}, "updateText")) {
        installTexturePadding(constructor.prototype);
        installText(constructor.prototype, true);
      }
    }
    installDialog(game?.scenes?.SceneDialogCommon?.prototype);
    installCapacityLayout(game);
    installRewardListLayout(game, window.PIXI);
    installAutoFit(game?.ui?.parts?.AutoCenteringText?.prototype);
    if (game) installBookProfile(game);
    installGraphicPreview(game?.scenedata?.SceneOption?.GraphicOption?.prototype);
    installAbilityLayout(game?.scenedata?.SceneKnight?.KnightDetail?.prototype);
    if (game) installAbilityPopup(game);
    watchInterfaceTemplates(game?.TEXT);
    if (catalog && game) {
      const knight = game.scenedata?.SceneKnight;
      installListMenus(game, "CHARACTER", knight?.CHARA_SORT, catalog.characterMenu);
      installListMenus(game, "EQUIPMENT", knight?.EQUIP_SORT, catalog.equipmentMenu);
      const menus = catalog.additionalMenus;
      installListMenus(game, "KINIGHT_FLOWER_MEMORY", knight?.FLOWER_MEMORY_SORTTYPE, menus?.flowerMemory, {
        filterType: "KNIGHT_FLOWER_MEMORY",
      });
      installListMenus(game, "CHARACTER_QUEST", knight?.CHARA_QUEST_SORT_KEY, menus?.characterQuest, {
        filterIds: knight?.CHARA_QUEST_FILTER,
      });
      installListMenus(game, "EQUIPMENT_MATERIAL", knight?.EQUIP_STORAGE_SORT, menus?.storage);
      installListMenus(game, "EQUIPMENT_MATERIAL_SELL", knight?.EQUIP_STORAGE_SORT, menus?.storage);
      installListMenus(game, "EQUIPMENT_SYNTHESIS_MATERIAL_SELECT", knight?.EQUIP_STORAGE_SORT, menus?.storage);
      installListMenus(game, "WHALE_CRUISER", game.scenedata?.SceneWhaleChara?.WHALE_CRUISER_SORT_KEY, menus?.whaleCruiser);
      installListMenus(game, "KARAKURI_CHARACTER", knight?.CHARA_SORT, catalog.characterMenu, { filterType: "CHARACTER" });
      installFormationSort(game, menus?.formation);
      installPresetNames(game);
      installPlayerText(game);
      installGeneralMenus(game, catalog.generalMenus);
      try {
        collectCharacterText(game);
      } catch (error) {
        console.warn("[FKG 汉化] 无法读取角色文字", error);
      }
    }
  }, 250);
  window.addEventListener("pagehide", (event) => {
    if (!event.persisted) clearInterval(startup);
  });
})();
