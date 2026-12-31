(() => {
  "use strict";
  const ns = window.__FKG_L10N__;
  const translatedEquipmentBooks = new Set();
  const whaleSkillNames = new Set();
  const exclusivePresentSources = new Set();

  function presentItemSource(item) {
    return item.strName + "\n" + (item.Description || item.ItemCategoryID?.description || "");
  }
  let characterProfiles = new WeakMap();
  let temporaryMaster;

  function getCharacterProfile(master) {
    if (!master || typeof master !== "object") return undefined;
    const profile = characterProfiles.get(master);
    if (profile || !temporaryMaster) return profile;
    // MasterCharacterList.Get clones TEMP_MASTERCHARACTER_ID (Salvia) on each call.
    if (master.MasterCharacterID?.value === temporaryMaster.MasterCharacterID.value &&
        master.samePersonId === temporaryMaster.samePersonId &&
        master.MasterCharacterBookID === temporaryMaster.MasterCharacterBookID &&
        master.Fullname === temporaryMaster.Fullname) return characterProfiles.get(temporaryMaster);
  }

  // The PC master parser maps a blank owner field to [NaN]. Only positive
  // book IDs identify owners. Shared equipment needs just one localized owner.
  function equipmentOwnership(item) {
    let status = "ordinary";
    for (const value of item?.MasterEquipExclusiveValue ?? []) {
      const id = Number(value);
      if (!Number.isSafeInteger(id) || id <= 0) continue;
      if (translatedEquipmentBooks.has(id)) return "localized";
      status = "exclusive";
    }
    return status;
  }

  function untranslatedExclusiveEquipment(item) {
    return ns.state.entityReady && equipmentOwnership(item) === "exclusive";
  }

  function isEquipmentItem(item, game) {
    if (!item || typeof item !== "object") return false;
    const equipCategory = game?.net?.constant?.Common?.ITEM_CATEGORY_ID_EQUIPMENT;
    const category = Number(item.ItemCategoryID?.toInt?.() ?? item.ItemCategoryID);
    if (Number.isFinite(equipCategory) && category === equipCategory) return true;
    if (Array.isArray(item.MasterEquipExclusiveValue) && item.MasterEquipExclusiveValue.length > 0) return true;
    if (typeof item.MasterEquipDescription === "string" && item.MasterEquipDescription.trim()) return true;
    return false;
  }

  function collectCharacterText(game) {
    const data = game.masterdata?.MasterData?.Instance;
    const characters = data?.MasterCharacterList?.DataList;
    if (!Array.isArray(characters)) return;
    const related = new Map();
    for (const profile of ns.state.catalog.characters) {
      const ids = Array.isArray(profile.masterCharacterIds) ? profile.masterCharacterIds.map(Number) : [];
      const targets = characters.filter((character) => ids.length ?
        ids.includes(Number(character.MasterCharacterID?.value)) :
        profile.names?.includes(ns.api.normalize(character.Nickname ?? "")) ||
          (character.Nickname === profile.baseName && (character.dressName ?? "") === profile.variant));
      const books = new Set(targets.filter((character) => character.MasterCharacterBookID > 0)
        .map((character) => character.MasterCharacterBookID));
      for (const character of targets) related.set(character, profile);
      for (const character of characters) {
        if (!related.has(character) && books.has(character.MasterCharacterBookID) &&
            (character.dressName ?? "") === profile.variant) related.set(character, profile);
      }
    }
    characterProfiles = new WeakMap();
    const tempId = game.consts?.ConstBattle?.TEMP_MASTERCHARACTER_ID;
    temporaryMaster = Number.isSafeInteger(tempId)
      ? characters.find(row => row.MasterCharacterID?.value === tempId) : undefined;
    for (const [character, profile] of related) characterProfiles.set(character, profile);
    const add = (value) => {
      if (typeof value !== "string" || !value.trim()) return;
      ns.api.characterText.add(ns.api.normalize(value));
      for (const line of value.split(/\r?\n/u)) {
        if (line.trim()) ns.api.characterText.add(ns.api.normalize(line));
      }
    };
    const get = (table, id) => id > 0 ? table?.Get?.(id) : undefined;
    collectUntranslatedSkins(data, related);
    ns.api.otherEntityText.clear();
    ns.api.battleSkillDescriptions.clear();
    ns.api.characterText.clear();
    ns.api.characterAbilityKeys.clear();
    ns.api.characterNames.clear();
    const skillIds = (character) => [character.BattleSkillID, character.BattleSkillID2, character.BattleSkillID3];
    const relatedSkillIds = new Set([...related.keys()].flatMap((character) =>
      skillIds(character).map(Number)).filter((id) => id > 0));
    // The five main whales also appear in MasterCharacterList. Resolve their
    // skills by owner and reject titles shared with any non-whale character.
    whaleSkillNames.clear();
    const otherSkillNames = new Set();
    for (const character of characters) {
      const id = Number(character.MasterCharacterID?.value);
      const mainWhale = id >= 700000 && id <= 700004 && character.Nickname?.endsWith("型クジラ艇");
      for (const skillId of skillIds(character)) {
        const name = get(data.MasterBattleSkillDataList, skillId)?.strName;
        if (name) (mainWhale ? whaleSkillNames : otherSkillNames).add(ns.api.normalize(name));
      }
    }
    for (const name of otherSkillNames) whaleSkillNames.delete(name);
    const isCuratedMaterial = (value) => ns.api.isCuratedMaterial(value);
    const isCuratedItemName = (value) => ns.api.isCuratedItemName(value);
    for (const character of characters) {
      if (!related.has(character) && typeof character.Nickname === "string") {
        const nickname = ns.api.normalize(character.Nickname);
        if (!isCuratedMaterial(nickname)) {
          ns.api.otherEntityText.add(nickname);
        }
      }
    }
    const unrelatedSkillIds = new Set(characters.filter((character) => !related.has(character)).flatMap((character) =>
      skillIds(character).map(Number)).filter((id) => id > 0 && !relatedSkillIds.has(id)));
    for (const id of unrelatedSkillIds) {
      const skill = get(data.MasterBattleSkillDataList, id);
      if (skill?.strName) ns.api.otherEntityText.add(ns.api.normalize(skill.strName));
      for (const value of [skill?.description?.(false), skill?.description?.(true)]) {
        if (typeof value === "string" && value.trim()) ns.api.battleSkillDescriptions.add(ns.api.normalize(value));
      }
    }
    for (const [character, profile] of related) {
      const label = character.getDressNameAndRealityText?.();
      if (label) ns.api.characterNames.set(ns.api.normalize(label), `★${character.Rarity}${profile.displayName}`);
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
        if (/^description\d*$/i.test(key)) {
          add(value);
          if (typeof value === "string" && value.trim()) ns.api.characterAbilityKeys.add(ns.api.abilityKey(value));
        }
      }
      for (const ability of character.GetAbilityList?.() ?? []) {
        for (const [key, value] of Object.entries(ability ?? {})) {
          if (/description/i.test(key)) {
            add(value);
            if (typeof value === "string" && value.trim()) ns.api.characterAbilityKeys.add(ns.api.abilityKey(value));
          }
        }
      }
    }
    translatedEquipmentBooks.clear();
    exclusivePresentSources.clear();
    ns.api.localizedEquipmentNames.clear();
    for (const character of related.keys()) {
      if (character.MasterCharacterBookID > 0) translatedEquipmentBooks.add(Number(character.MasterCharacterBookID));
    }
    for (const item of data.MasterItemList?.DataList ?? []) {
      const ownership = equipmentOwnership(item);
      const equipment = ownership !== "ordinary" || isEquipmentItem(item, game);
      if (ownership === "exclusive" && item.strName) exclusivePresentSources.add(presentItemSource(item));
      if (ownership === "exclusive" ||
          (ownership === "ordinary" && !ns.state.catalog.character.names.some((name) => item.Description?.includes(name) || item.strName?.includes(name)))) {
        const curatedName = ownership === "ordinary" && isCuratedItemName(item.strName);
        if (curatedName && equipment && typeof item.strName === "string" && item.strName.trim()) {
          ns.api.localizedEquipmentNames.add(ns.api.normalize(item.strName));
        }
        for (const value of [curatedName ? undefined : item.strName, item.Description, item.MasterEquipDescription]) {
          if (typeof value === "string" && value.trim()) ns.api.otherEntityText.add(ns.api.normalize(value));
        }
        if (ownership === "exclusive" && item.MasterEquipDescription) {
          ns.api.otherEntityText.add(ns.api.normalize(item.MasterEquipDescription.replace(/※/gu, "\n※")));
        }
        continue;
      }
      if (equipment && typeof item.strName === "string" && item.strName.trim()) {
        ns.api.localizedEquipmentNames.add(ns.api.normalize(item.strName));
      }
      add(item.strName);
      add(item.Description);
      add(item.MasterEquipDescription);
      if (ownership === "localized" && item.MasterEquipDescription?.includes("※")) {
        add(item.MasterEquipDescription.replace(/※/gu, "\n※"));
      }
    }
    const catalog = ns.state.catalog;
    const help = new Map();
    for (const { key, description } of data.masterKeywordsTable?.list ?? []) {
      if (!description || !Object.hasOwn(catalog.character.keywords, key)) continue;
      const translated = catalog.character.entries[description] ?? catalog.ui.entries[description];
      if (!translated) continue;
      const normalized = ns.api.abilityKey(description);
      if (help.has(normalized) && help.get(normalized) !== translated) help.set(normalized, undefined);
      else help.set(normalized, translated);
    }
    catalog.keywordHelp = help;
    ns.state.gameData = characters;
    ns.state.revision++;
  }

  function skinTextKey(value) {
    return ns.api.compact(value.normalize("NFKC").replace(/<br\s*\/?>/giu, ""));
  }

  function keepSkinText(value) {
    if (typeof value === "string" && value.trim()) ns.api.untranslatedSkinText.add(skinTextKey(value));
  }

  function collectUntranslatedSkins(data, related) {
    ns.api.untranslatedSkinText.clear();
    ns.api.untranslatedSkinIds.clear();
    const known = new Set(ns.state.catalog.characters.map(({ baseName }) => skinTextKey(baseName)));
    if (known.has("団長補佐ナズナ")) known.add("ナズナ");
    const items = data.MasterItemList;
    const navigatorSkinIds = new Set(ns.state.catalog.ui.skinShop?.navigatorSkinIds ?? []);
    for (const skin of data.MasterSkinCharacterList?.DataList ?? []) {
      const id = Number(skin.ID);
      const item = items?.Get?.(id);
      if (navigatorSkinIds.has(id) && Object.hasOwn(ns.state.catalog.ui.materialEntries ?? {}, item?.strName)) continue;
      const owner = data.MasterCharacterList.Get?.(skin.CharacterID);
      if (owner && (related.has(owner) || known.has(skinTextKey(owner.Nickname ?? "")))) continue;
      ns.api.untranslatedSkinIds.add(id);
      keepSkinText(item?.strName);
      keepSkinText(item?.Description);
    }
    const packIds = new Set((data.MasterPaymentItemPackList?.DataList ?? [])
      .filter(({ itemId }) => ns.api.untranslatedSkinIds.has(Number(itemId))).map(({ packItemId }) => packItemId));
    const bonusGroups = new Set((data.MasterPaymentBonusList?.DataList ?? [])
      .filter(({ itemId }) => ns.api.untranslatedSkinIds.has(Number(itemId))).map(({ groupId }) => groupId));
    for (const payment of data.MasterPaymentList?.DataList ?? []) {
      if (bonusGroups.size && bonusGroups.has(payment.getPlatformBonusGroup?.())) packIds.add(payment.MasterItemID);
    }
    for (const packId of packIds) {
      const name = items?.Get?.(packId)?.strName;
      if (!ns.state.catalog.ui.skinShop?.packIds?.includes(Number(packId)) && isSkinPackTitle(name)) keepSkinText(name);
    }
  }

  function isSkinPackTitle(value) {
    return typeof value === "string" && /スキン|衣装|[４4]コマ劇場/u.test(value);
  }

  function installMasterData(game) {
    const type = game?.masterdata?.MasterData;
    for (const method of ["SetMasterData", "setLoginMasterData"]) {
      ns.patchProto(type, method, "refresh-entity-index", (original) => function (...args) {
        if (method === "SetMasterData") {
          ns.state.gameData = undefined;
          ns.state.masterSnapshot = undefined;
          ns.state.entityReady = false;
          ns.state.skinReady = false;
          for (const value of [ns.api.otherEntityText, ns.api.characterText, ns.api.characterAbilityKeys, ns.api.characterNames, ns.api.localizedEquipmentNames,
            ns.api.battleSkillDescriptions, ns.api.untranslatedSkinIds, ns.api.untranslatedSkinText]) value.clear();
          characterProfiles = new WeakMap();
          temporaryMaster = undefined;
          ns.state.revision++;
        }
        try { return original.apply(this, args); }
        finally { refreshMasterData(game); }
      });
    }
  }

  function refreshMasterData(game) {
    if (!ns.state.catalog) return;
    const data = game?.masterdata?.MasterData?.Instance;
    if (!data) return;
    const tables = ["MasterCharacterList", "MasterCharacterTextResourceList", "MasterBattleSkillDataList", "MasterItemList"];
    if (!tables.every(name => data[name]) || !Array.isArray(data.MasterCharacterList.DataList)) return;
    const snapshot = [data, ...tables.map(name => data[name]), data.MasterSkinCharacterList,
      data.MasterPaymentList, data.MasterPaymentItemPackList, data.MasterPaymentBonusList, data.masterKeywordsTable];
    const old = ns.state.masterSnapshot;
    if (old && snapshot.every((value, index) => old[index] === value)) return;
    try {
      collectCharacterText(game);
      ns.state.masterSnapshot = snapshot;
      ns.state.entityReady = true;
      ns.state.skinReady = Boolean(data.MasterSkinCharacterList && data.MasterPaymentList && data.MasterPaymentItemPackList && data.MasterPaymentBonusList);
      ns.invalidateVisibleText();
    } catch (error) {
      console.warn("[FKG 汉化] 无法读取实体索引", error);
    }
  }
  function isExplicitCharacterText(source) {
    if (!ns.state.entityReady || typeof source !== 'string') return false;
    const text = ns.api.normalize(source);
    const character = ns.state.catalog.character;
    const key = ns.api.compact(text.normalize('NFKC'));
    return ns.api.characterNames.has(text) || ns.api.characterText.has(text) || ns.api.localizedEquipmentNames.has(text) ||
      Object.hasOwn(character.entries,text) || character.normalizedEntries.get(key) !== undefined ||
      character.nameLabels.get(key) !== undefined;
  }

  Object.assign(ns.api, { isExplicitCharacterText, getCharacterProfile, skinTextKey, keepSkinText, isSkinPackTitle, installMasterData, refreshMasterData,
    equipmentOwnership, untranslatedExclusiveEquipment, whaleSkillNames, exclusivePresentSources, presentItemSource });
})();
