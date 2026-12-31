(() => {
  "use strict";
  const ns = window.__FKG_L10N__;

  const own = (obj, key) => (obj && Object.hasOwn(obj, key) ? obj[key] : undefined);
  const uiTerm = (key) => own(ns.state.catalog?.ui?.entries, key) ?? own(ns.state.catalog?.ui?.materialEntries, key);

  function translateCapacityText(source) {
    if (!ns.api.template("spendFlowerGems")) return source;
    if (!source.includes("所持枠") && !source.includes("華霊石")) return source;
    const text = ns.api.stripTags(source);
    if (!/(?:キャラクター所持枠|装備所持枠|所持枠\s*[0-9０-９])/u.test(text) &&
        !/華霊石(?:所持数|\s*[（(](?:有償|無償)[）)])\s*[0-9０-９]/u.test(text)) return source;
    const charCap = uiTerm("キャラクター所持枠") ?? "キャラクター所持枠";
    const equipCap = uiTerm("装備所持枠") ?? "装備所持枠";
    const capacity = (label) => label === "キャラクター所持枠" ? charCap : equipCap;
    return source
      .replace(/華霊石を(.*?)消費して/gsu, ns.api.template("spendFlowerGems"))
      .replace(/(キャラクター所持枠|装備所持枠)を\s*(.*?)\s*増加しますか？/gsu,
        (_, label, amount) => ns.api.template("expandCapacityAmount", capacity(label), amount))
      .replace(/(キャラクター所持枠|装備所持枠)を増やしますか？/gu,
        (_, label) => ns.api.template("expandCapacityQuestion", capacity(label)))
      .replace(/(キャラクター所持枠|装備所持枠)を増やしました/gu,
        (_, label) => ns.api.template("expandCapacityDone", capacity(label)))
      .replace(/(キャラクター所持枠|装備所持枠)が最大です。/gu,
        (_, label) => ns.api.template("capacityMaximum", capacity(label)))
      .replace(/これ以上(?:キャラクター所持枠|装備所持枠)を増やす事[はが]出来ません。/gu, ns.api.template("capacityCannotExpand"))
      .replace(/キャラクター所持枠/gu, charCap)
      .replace(/装備所持枠/gu, equipCap)
      .replace(/所持枠/gu, uiTerm("所持枠") ?? "所持枠")
      .replace(/華霊石\s*[（(]有償[）)]/gu, uiTerm("華霊石(有償)") ?? "華霊石(有償)")
      .replace(/華霊石\s*[（(]無償[）)]/gu, uiTerm("華霊石(無償)") ?? "華霊石(無償)")
      .replace(/華霊石/gu, uiTerm("華霊石") ?? "華霊石")
      .replace(/所持数/gu, uiTerm("所持数") ?? "所持数");
  }

  const notMatched = Object.freeze({ text: undefined, kind: undefined, source: undefined, matched: false });
  const BLOCKED = Symbol("blocked");

  function recordHit(metaOut, text, kind, src) {
    if (metaOut) {
      metaOut.text = text;
      metaOut.kind = kind;
      metaOut.source = src;
      metaOut.matched = true;
    }
    return text;
  }

  function recordBlocked(metaOut, source) {
    if (metaOut) {
      metaOut.text = source;
      metaOut.kind = "skin";
      metaOut.source = "untranslatedSkinText";
      metaOut.matched = false;
      metaOut.blocked = true;
    }
    return BLOCKED;
  }

  function runDetailed(lookupFn, source, options) {
    const out = { text: undefined, kind: undefined, source: undefined, matched: false };
    lookupFn(source, options, out);
    return out.matched || out.blocked ? out : notMatched;
  }

  function resolveEquipmentLevel(source, ui) {
    const bases = ui?.equipmentLevelBases;
    if (!bases || (!source.includes("+") && !source.includes("＋"))) return undefined;
    const match = /^(.+?)([+＋])([1-9]\d*|[１-９][０-９]*)$/u.exec(source);
    if (!match) return undefined;
    const lvl = Number(match[3].normalize("NFKC"));
    if (!Number.isInteger(lvl) || lvl < 1 || lvl > 10) return undefined;
    const base = match[1].trimEnd();
    const baseZh = own(bases, base) ?? ui.normalizedEquipmentLevelBases?.get(ns.api.compact(base.normalize("NFKC")));
    if (typeof baseZh !== "string") return undefined;
    return `${baseZh}+${lvl}`;
  }

  function resolveItemPattern(source, ui) {
    const rules = ui?.compiledItemPatterns;
    if (!rules?.length) return undefined;
    if (!source.includes("封印石") && !source.includes("交換チケット") && !source.includes("プレミアムガチャ")) return undefined;
    return translatePattern(source, rules);
  }

  function lookupGarden(source, _options, metaOut) {
    const ui = ns.state.catalog?.ui;
    if (!ui || typeof source !== "string" || !source) return undefined;
    const exact = own(ui.gardenItemEntries, source);
    if (exact !== undefined) return recordHit(metaOut, exact, "garden", "gardenItemEntries");
    const norm = ui.normalizedGardenEntries?.get(ns.api.compact(source.normalize("NFKC")));
    if (norm !== undefined) return recordHit(metaOut, norm, "garden", "normalizedGardenEntries");
    return undefined;
  }

  function resolveGardenName(source) {
    return lookupGarden(source, undefined, null);
  }

  function lookupItem(source, options, metaOut) {
    const catalog = ns.state.catalog;
    if (!catalog || typeof source !== "string" || !source) return undefined;
    if (!options?.skipSkinBlock && ns.api.untranslatedSkinText.has(ns.api.skinTextKey(source))) {
      return recordBlocked(metaOut, source);
    }
    const { ui, flowerMemory } = catalog;
    const compact = ns.api.compact(source.normalize("NFKC"));
    if (options?.materialOnly) {
      const mat = own(ui.materialEntries, source);
      if (mat !== undefined) return recordHit(metaOut, mat, "item", "materialEntries");
      const norm = ui.normalizedItemEntries?.get(compact);
      if (norm !== undefined) return recordHit(metaOut, norm, "item", "normalizedItemEntries");
      const equipLvl = resolveEquipmentLevel(source, ui);
      if (equipLvl !== undefined) return recordHit(metaOut, equipLvl, "equipment", "equipmentLevelBases");
      const itemPat = resolveItemPattern(source, ui);
      if (itemPat !== undefined) return recordHit(metaOut, itemPat, "item", "itemPatterns");
      return undefined;
    }
    if (options?.gardenFirst) {
      const garden = lookupGarden(source, undefined, metaOut);
      if (garden !== undefined) return garden;
    }
    const gift = own(ui.giftEntries, source);
    if (gift !== undefined) return recordHit(metaOut, gift, "item", "giftEntries");
    const mat = own(ui.materialEntries, source);
    if (mat !== undefined) return recordHit(metaOut, mat, "item", "materialEntries");
    const normItem = ui.normalizedItemEntries?.get(compact);
    if (normItem !== undefined) return recordHit(metaOut, normItem, "item", "normalizedItemEntries");
    const equipLvl = resolveEquipmentLevel(source, ui);
    if (equipLvl !== undefined) return recordHit(metaOut, equipLvl, "equipment", "equipmentLevelBases");
    const itemPat = resolveItemPattern(source, ui);
    if (itemPat !== undefined) return recordHit(metaOut, itemPat, "item", "itemPatterns");
    const fm = own(flowerMemory.names, source);
    if (fm !== undefined) return recordHit(metaOut, fm, "flowerMemory", "flowerMemory.names");
    const fmNorm = flowerMemory.normalizedNames.get(compact);
    if (fmNorm !== undefined) return recordHit(metaOut, fmNorm, "flowerMemory", "flowerMemory.normalizedNames");
    if (!options?.gardenFirst) {
      const garden = lookupGarden(source, undefined, metaOut);
      if (garden !== undefined) return garden;
    }
    return undefined;
  }

  function resolveItemName(source, options) {
    const res = lookupItem(source, options, null);
    return res === BLOCKED ? undefined : res;
  }

  function resolveItemNameDetailed(source, options) {
    return runDetailed(lookupItem, source, options);
  }

  function isCuratedMaterial(value) {
    if (typeof value !== "string") return false;
    const key = ns.api.normalize(value);
    return Boolean(key && resolveItemName(key, { materialOnly: true, skipSkinBlock: true }));
  }

  function isCuratedItemName(value) {
    if (typeof value !== "string") return false;
    const key = ns.api.normalize(value);
    return Boolean(key && resolveItemName(key));
  }

  function lookupCharacter(source, options, metaOut) {
    const character = ns.state.catalog?.character;
    if (!character || typeof source !== "string" || !source) return undefined;
    const mode = options?.mode ?? "label";
    if (mode === "exactEntry") {
      const exact = own(character.entries, source);
      return exact !== undefined ? recordHit(metaOut, exact, "character", "character.entries") : undefined;
    }
    const compact = ns.api.compact(source.normalize("NFKC"));
    if (mode === "exactLabel") {
      const label = character.nameLabels.get(compact);
      return label !== undefined ? recordHit(metaOut, label, "character", "character.nameLabels") : undefined;
    }
    if (mode === "base") {
      const base = character.baseNameLabels?.get(compact);
      if (base !== undefined) return recordHit(metaOut, base, "character", "character.baseNameLabels");
      const label = character.nameLabels.get(compact);
      return label !== undefined ? recordHit(metaOut, label, "character", "character.nameLabels") : undefined;
    }
    if (options?.includeRuntimeNames) {
      const runtime = ns.api.characterNames.get(source);
      if (runtime !== undefined) return recordHit(metaOut, runtime, "character", "characterNames");
    }
    const label = character.nameLabels.get(compact);
    if (label !== undefined) return recordHit(metaOut, label, "character", "character.nameLabels");
    if (options?.baseFallback) {
      const base = character.baseNameLabels?.get(compact);
      if (base !== undefined) return recordHit(metaOut, base, "character", "character.baseNameLabels");
    }
    if (mode === "entry") {
      const exact = own(character.entries, source);
      if (exact !== undefined) return recordHit(metaOut, exact, "character", "character.entries");
      if (options?.normalizedEntry) {
        const norm = character.normalizedEntries.get(compact);
        if (norm !== undefined) return recordHit(metaOut, norm, "character", "character.normalizedEntries");
      }
    }
    return undefined;
  }

  function resolveCharacterName(source, options) {
    return lookupCharacter(source, options, null);
  }

  function resolveCharacterNameDetailed(source, options) {
    return runDetailed(lookupCharacter, source, options);
  }

  function lookupEquipment(source, options, metaOut) {
    const catalog = ns.state.catalog;
    if (!catalog || typeof source !== "string" || !source) return undefined;
    if (!options?.skipSkinBlock && ns.api.untranslatedSkinText.has(ns.api.skinTextKey(source))) {
      return recordBlocked(metaOut, source);
    }
    const localizedEquip = ns.api.localizedEquipmentNames.has(source);
    if (!options?.skipItemLookup) {
      const item = lookupItem(source, { skipSkinBlock: true }, metaOut);
      if (item !== undefined && item !== BLOCKED) {
        if (metaOut && (localizedEquip || options?.asEquipment)) metaOut.kind = "equipment";
        return item;
      }
    }
    const allowCharacter = localizedEquip || (options?.characterFallback !== false &&
      !(ns.api.otherEntityText.has(source) && !ns.api.characterText.has(source)) &&
      (!ns.state.entityReady || ns.api.characterText.has(source)));
    if (!allowCharacter) return undefined;
    const { character } = catalog;
    const exact = own(character.entries, source);
    if (exact !== undefined) {
      return recordHit(metaOut, exact, "equipment", localizedEquip ? "localizedEquipmentNames" : "character.entries");
    }
    const norm = character.normalizedEntries.get(ns.api.compact(source.normalize("NFKC")));
    if (norm !== undefined) {
      return recordHit(metaOut, norm, "equipment", localizedEquip ? "localizedEquipmentNames" : "character.normalizedEntries");
    }
    return undefined;
  }

  function resolveEquipmentName(source, options) {
    const res = lookupEquipment(source, options, null);
    return res === BLOCKED ? undefined : res;
  }

  function resolveEquipmentNameDetailed(source, options) {
    return runDetailed(lookupEquipment, source, options);
  }

  function lookupBattleSkill(source, options, metaOut) {
    const catalog = ns.state.catalog;
    if (!catalog || typeof source !== "string" || !source) return undefined;
    const { ui, character } = catalog;
    const accept = (text, src) => (typeof text === "string" &&
      ns.api.sameTags(source, text) && ns.api.numbers(source) === ns.api.numbers(text)
      ? recordHit(metaOut, text, "battleSkill", src)
      : undefined);
    if (options?.allowNone && source === "なし") {
      const none = accept(own(ui.entries, "なし"), "ui.entries");
      if (none !== undefined) return none;
    }
    if (options?.whale || ns.api.whaleSkillNames?.has(source)) {
      const whale = accept(own(ui.whaleEntries, source), "ui.whaleEntries") ??
        accept(own(ui.entries, source), "ui.entries");
      if (whale !== undefined) return whale;
    } else if (!options?.skipOtherEntityCheck &&
        ns.api.otherEntityText.has(source) && !ns.api.characterText.has(source)) {
      return undefined;
    }
    const tableHit = accept(own(ui.battleSkills?.names, source), "battleSkills.names");
    if (tableHit !== undefined) return tableHit;
    const charHit = accept(own(character.entries, source), "character.entries");
    if (charHit !== undefined) return charHit;
    if (options?.allowNormalized) {
      const normHit = accept(character.normalizedEntries.get(ns.api.compact(source.normalize("NFKC"))), "character.normalizedEntries");
      if (normHit !== undefined) return normHit;
    }
    return undefined;
  }

  function resolveBattleSkillName(source, options) {
    return lookupBattleSkill(source, options, null);
  }

  function resolveBattleSkillNameDetailed(source, options) {
    return runDetailed(lookupBattleSkill, source, options);
  }

  const defaultEntityKinds = ["item", "equipment", "character", "battleSkill"];

  function lookupEntity(source, options, metaOut) {
    const catalog = ns.state.catalog;
    if (!catalog || typeof source !== "string" || !source) return undefined;
    const kinds = options?.kinds ?? defaultEntityKinds;
    for (let i = 0; i < kinds.length; i++) {
      let result;
      switch (kinds[i]) {
        case "garden":
          result = lookupGarden(source, undefined, metaOut);
          break;
        case "templateArg": {
          const text = own(catalog.ui.templateArgEntries, source);
          if (text !== undefined) result = recordHit(metaOut, text, "templateArg", "ui.templateArgEntries");
          break;
        }
        case "missionReward": {
          const text = catalog.ui.missions?.rewards?.get(ns.api.compact(source.normalize("NFKC")));
          if (text !== undefined) result = recordHit(metaOut, text, "missionReward", "missions.rewards");
          break;
        }
        case "item":
          result = lookupItem(source, options, metaOut);
          break;
        case "equipment":
          result = lookupEquipment(source, options, metaOut);
          break;
        case "character":
          result = lookupCharacter(source, {
            mode: options?.characterMode ?? "label",
            baseFallback: options?.baseFallback,
            includeRuntimeNames: options?.includeRuntimeNames,
            normalizedEntry: options?.normalizedEntry,
          }, metaOut);
          break;
        case "battleSkill":
          result = lookupBattleSkill(source, options, metaOut);
          break;
        case "ui": {
          const exact = own(catalog.ui.entries, source);
          if (exact !== undefined) result = recordHit(metaOut, exact, "ui", "ui.entries");
          else if (options?.normalizedUi) {
            const norm = catalog.ui.normalizedEntries.get(ns.api.compact(source.normalize("NFKC")));
            if (norm !== undefined) result = recordHit(metaOut, norm, "ui", "ui.normalizedEntries");
          }
          break;
        }
      }
      if (result !== undefined) return result;
    }
    return undefined;
  }

  function resolveEntityName(source, options) {
    const res = lookupEntity(source, options, null);
    return res === BLOCKED ? undefined : res;
  }

  function resolveEntityNameDetailed(source, options) {
    return runDetailed(lookupEntity, source, options);
  }

  function getItemTranslation(source) {
    if (!ns.state.catalog || typeof source !== 'string') return undefined;
    if (ns.api.untranslatedSkinText.has(ns.api.skinTextKey(source))) return source;
    return resolveItemName(source, { skipSkinBlock: true });
  }

  function getFlowerMemoryText(source) {
    return ns.state.catalog.flowerMemory.text[source] ??
      ns.state.catalog.flowerMemory.normalizedText.get(ns.api.compact(source.normalize("NFKC")));
  }

  const worldFlowerPowerNations = {
    "雪原の力": "ウィンターローズ",
    "常夏の力": "バナナオーシャン",
    "知徳の力": "ブロッサムヒル",
    "風谷の力": "ベルガモットバレー",
    "深い森の力": "リリィウッド",
    "湖畔の力": "ロータスレイク",
  };

  function translateEquipmentPower(value, getKnown, translate, character) {
    const lines = value.split(/\r?\n/u);
    const index = lines.findIndex((line) => /^\s*\[自身\]攻撃属性追加：/u.test(line));
    if (index < 0) return undefined;
    // Only accept exact source-verified structures from ConstWorldFlowerPower / KnightAbilityPopUp.
    const match = /^([ \u3000]*)(\[自身\]攻撃属性追加：(\S+?))((?:  HP:\+\d+%)?  (?:攻撃力:\+\d+%  防御力:\+\d+%|攻:\+\d+%  防:\+\d+%))?$/u.exec(lines[index]);
    if (!match) return value;
    const [, indent, title, power, stats = ""] = match;
    const nation = worldFlowerPowerNations[power];
    const header = nation && getKnown(title);
    if (!header) return value;

    const condition = lines[index + 1];
    const localizeStats = (text) => text.replace(/攻撃力|防御力/gu, (stat) => getKnown(stat) ?? stat);

    // Format 1: Character detail equipment effect block (3 lines, no inline stats).
    if (!stats && (indent === "" || indent === " ") &&
        condition?.trim() === `${nation}所属の花騎士が装備した時、` &&
        /^HP\+\d+%  攻撃力\+\d+%  防御力\+\d+%$/u.test(lines[index + 2] ?? "") &&
        lines.slice(index + 3).every((line) => !line.trim())) {
      const active = getKnown(power + "\n" + condition.trim())?.split("\n")[1];
      if (!active) return value;
      lines[index] = indent + header;
      lines[index + 1] = active;
      lines[index + 2] = localizeStats(lines[index + 2]);
      const output = lines.join("\n");
      return ns.api.sameTags(value, output) && ns.api.numbers(value) === ns.api.numbers(output) ? output : value;
    }

    // Format 2: Private equipment popup standalone header ("\u3000 [自身]攻撃属性追加：...").
    if (!stats && (indent === "" || indent === "\u3000 " || indent === "   ") &&
        index === 0 && lines.slice(1).every((line) => !line.trim())) {
      const inset = indent === "   " ? "\u2002\u2002\u2002" : indent;
      lines[0] = inset + header;
      const output = lines.join("\n");
      return ns.api.sameTags(value, output) && ns.api.numbers(value) === ns.api.numbers(output) ? output : value;
    }

    // Format 3: WORLD_FLOWER_POWER_CONDITIONS_AND_EQUIPSTATUS_TEXT (optional head/tail MasterEquipDescription).
    const expectedCondition = `[${nation}]の花騎士が装備したときのみ[${power}]が発動する`;
    if ((indent !== "" && indent !== "   ") || !stats || condition?.trim() !== expectedCondition) return value;
    const restricted = getKnown(expectedCondition);
    if (!restricted) return value;

    const isProtectedBlock = (block) => {
      const key = ns.api.normalize(block);
      if (!key) return false;
      if (getItemTranslation(key) ?? getFlowerMemoryText(key) ?? translateEnchantAbility(key)) return false;
      if (ns.api.otherEntityText.has(key) && !ns.api.characterText.has(key) &&
          !Object.hasOwn(character.entries, key)) return true;
      return /※[^\n]*(?:のみ装備可|には装備できません)/u.test(key) &&
        !Object.hasOwn(character.entries, key) &&
        translateEquipmentDescription(key, getKnown) === undefined;
    };
    const head = index > 0 ? lines.slice(0, index).join("\n") : "";
    const hasTrailing = lines.length > index + 2;
    const remainder = hasTrailing ? lines.slice(index + 2).join("\n") : "";
    const note = /^(\s*)(セット効果を持つ装備[^\n]*\n[^\n]*\nその効果はそのセット効果の条件を満たす装備者のみが受ける。)/u.exec(remainder);
    const tail = note ? remainder.slice(note[0].length) : remainder;
    // The full native description includes the owning character, even when
    // the power and battle lines are shared by equipment outside the catalog.
    if (isProtectedBlock(head) || isProtectedBlock(tail)) return value;

    const inset = indent === "   " ? "\u2002\u2002\u2002" : indent;
    lines[index] = inset + header + localizeStats(stats);
    lines[index + 1] = restricted;
    if (hasTrailing) {
      const translatedTail = translate(tail);
      const translatedNote = note ? note[1] + (getKnown(note[2]) ?? note[2]) : "";
      const separator = note && translatedTail && !translatedTail.startsWith("\n") ? "\n" : "";
      lines.splice(index + 2, lines.length, translatedNote + separator + translatedTail);
    }
    if (index > 0) lines.splice(0, index, translate(head));

    const output = lines.join("\n");
    return ns.api.sameTags(value, output) && ns.api.numbers(value) === ns.api.numbers(output) ? output : value;
  }

  function translateEquipmentEffectLine(rawLine) {
    const line = rawLine.trim();
    if (!line) return undefined;
    const hasBattlePrefix = line.startsWith("戦闘中、");
    const prefix = hasBattlePrefix ? "战斗中，" : "";
    const body = (hasBattlePrefix ? line.slice(4) : line).replace(/パーティー/gu, "パーティ");
    let m;
    if ((m = /^自身の属性と同じパーティメンバーの攻撃力と防御力が(\d+)%上昇$/u.exec(body))) {
      return `${prefix}与自身同属性的队伍成员攻击力和防御力提升${m[1]}%`;
    }
    if ((m = /^自身の属性と同じパーティメンバーの攻撃力が(\d+)%上昇$/u.exec(body))) {
      return `${prefix}与自身同属性的队伍成员攻击力提升${m[1]}%`;
    }
    if ((m = /^自身の攻撃力と防御力が(\d+)%上昇$/u.exec(body))) {
      return `${prefix}自身攻击力和防御力提升${m[1]}%`;
    }
    if ((m = /^自身がボスに対して与えるダメージが(\d+)%上昇$/u.exec(body))) {
      return `${prefix}自身对首领造成的伤害提升${m[1]}%`;
    }
    if ((m = /^自身のスキルダメージが(\d+)%上昇$/u.exec(body))) {
      return `${prefix}自身技能伤害提升${m[1]}%`;
    }
    if ((m = /^自身の攻撃力に、防御力の(\d+)%を追加する$/u.exec(body))) {
      return `${prefix}将自身防御力的${m[1]}%加到攻击力上`;
    }
    if ((m = /^自身の被回復量を(\d+)%上昇し、最大HPの(\d+)%までHPを維持可能$/u.exec(body))) {
      return `${prefix}自身受回复量+${m[1]}%，HP可维持至最大HP的${m[2]}%`;
    }
    if ((m = /^自身が被攻撃次ターン中、自身のスキル発動率:(\d+(?:\.\d+)?)倍$/u.exec(body))) {
      return `${prefix}自身受到攻击后的下一回合，自身技能发动率:${m[1]}倍`;
    }
    if ((m = /^自身の弱点属性の敵に対するダメージが(\d+)%上昇$/u.exec(body))) {
      return `${prefix}自身对弱点属性敌人造成的伤害提升${m[1]}%`;
    }
    return undefined;
  }

  function translateEquipmentRestrictionClause(rawClause) {
    const clause = rawClause.trim();
    if (!clause.startsWith("※")) return undefined;
    if (clause === "※装備合成の素材として選択不可") return "※不可作为装备合成材料";
    if (clause === "※防御力アップアビリティの効果も影響する") return "※计入防御力提升能力的效果";
    const resolveBase = (name) => resolveCharacterName(name, { mode: "base" });
    const resolveOwner = (name) => {
      const single = resolveCharacterName(name, { baseFallback: true });
      if (single) return single;
      if (name.includes("、")) {
        const parts = name.split("、").map((part) => part.trim());
        if (parts.every(Boolean)) {
          const resolved = parts.map((part) => resolveCharacterName(part, { baseFallback: true }));
          if (resolved.every(Boolean)) return resolved.join("、");
        }
      }
      return undefined;
    };
    let m;
    if ((m = /^※全ての衣装の(.+?)(?:に)?のみ装備可$/u.exec(clause))) {
      const target = resolveBase(m[1]);
      return target ? `※${target}的各服装版本均可装备` : undefined;
    }
    if ((m = /^※異なる衣装の(.+?)には装備できません$/u.exec(clause))) {
      const target = resolveBase(m[1]);
      return target ? `※其他版本的${target}无法装备` : undefined;
    }
    if ((m = /^※(.+?)(?:に)?のみ装備可$/u.exec(clause))) {
      const target = resolveOwner(m[1]);
      return target ? `※仅${target}可装备` : undefined;
    }
    return undefined;
  }

  function translateEquipmentDescription(source, getKnown) {
    if (!ns.state.catalog || typeof source !== "string" || !source.trim()) return undefined;
    if (!source.includes("※")) {
      if (!source.includes("自身の") && !source.includes("自身が")) return undefined;
      const lines = source.split(/\r?\n/u);
      let translatedAny = false;
      const out = [];
      for (const line of lines) {
        if (!line.trim()) {
          out.push(line);
          continue;
        }
        const local = translateEquipmentEffectLine(line);
        if (!local) return undefined;
        translatedAny = true;
        out.push(local);
      }
      if (!translatedAny) return undefined;
      const output = out.join("\n");
      return ns.api.sameTags(source, output) && ns.api.numbers(source) === ns.api.numbers(output) ? output : undefined;
    }
    if (!/※.*(?:装備可|装備できません|装備合成の素材として選択不可|防御力アップアビリティの効果も影響する)/u.test(source)) {
      return undefined;
    }
    const noteIndex = source.indexOf("※");
    const effectPart = source.slice(0, noteIndex).trimEnd();
    const notePart = source.slice(noteIndex);
    const clauses = notePart.split(/(?=※)/u);
    const translatedClauses = [];
    for (const clause of clauses) {
      const local = translateEquipmentRestrictionClause(clause);
      if (!local) return undefined;
      translatedClauses.push(local);
    }
    let translatedEffect = "";
    if (effectPart) {
      const effectLines = effectPart.split(/\r?\n/u);
      const outLines = [];
      for (const line of effectLines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const local = translateEquipmentEffectLine(trimmed) ?? translateEnchantAbility(trimmed) ??
          getKnown?.(trimmed);
        if (typeof local !== "string" || !local.trim()) return undefined;
        outLines.push(local);
      }
      translatedEffect = outLines.join("\n");
    }
    const output = translatedEffect ? `${translatedEffect}\n${translatedClauses.join("\n")}` : translatedClauses.join("\n");
    return ns.api.sameTags(source, output) && ns.api.numbers(source) === ns.api.numbers(output) ? output : undefined;
  }

  function getGachaEntry(source) {
    const entries = ns.state.catalog.ui.gacha?.entries;
    return (entries && Object.hasOwn(entries, source) ? entries[source] :
      ns.state.catalog.ui.normalizedGachaEntries.get(ns.api.compact(source.normalize("NFKC")))) ??
      getItemTranslation(source);
  }

  function translateGachaText(source) {
    if (!ns.state.catalog || typeof source !== 'string') return undefined;
    const entry = getGachaEntry(source);
    return entry && ns.api.sameTags(source, entry) && ns.api.numbers(source) === ns.api.numbers(entry) ? entry :
      translatePattern(source, ns.state.catalog.ui.compiledGachaPatterns);
  }

  function translateRaidBossName(source) {
    const ui = ns.state.catalog?.ui;
    if (!ui || typeof source !== "string") return source;
    const name = ns.api.normalize(source);
    const aliases = ui.scopedEntries?.raidBossAlias;
    const key = aliases && Object.hasOwn(aliases, name) ? aliases[name] : name;
    for (const names of [ui.scopedEntries?.raidBossName, ui.scopedEntries?.stageEnemy,
      ui.scopedEntries?.insectBookName, ui.presentSources?.names]) {
      if (!names || !Object.hasOwn(names, key)) continue;
      const output = names[key];
      if (ns.api.numbers(name) === ns.api.numbers(output) && ns.api.sameTags(name, output)) {
        return source.replace(name, () => output);
      }
    }
    return source;
  }

  function translateStageEnemy(source, raidBattle = false) {
    if (source.length < 4 || (source[0] !== "L" && source[0] !== "l")) return source;
    const scoped = ns.state.catalog?.ui.scopedEntries;
    const match = /^(Lv\.?[ 　]*(?:[0-9０-９]+|\?\?|？？)[ 　]*)([^<>\r\n]+)$/iu.exec(source);
    if (!match) return source;
    const name = match[2].trimEnd();
    const output = raidBattle ? translateRaidBossName(name) :
      (scoped?.stageEnemy && Object.hasOwn(scoped.stageEnemy, name) ? scoped.stageEnemy[name] :
      scoped?.insectBookName && Object.hasOwn(scoped.insectBookName, name) ? scoped.insectBookName[name] : undefined);
    return output && ns.api.numbers(name) === ns.api.numbers(output) && ns.api.sameTags(name, output) ?
      match[1] + match[2].replace(name, () => output) : source;
  }

  function translatePresentSource(value) {
    const ui = ns.state.catalog?.ui;
    if (!ui?.presentSources || typeof value !== "string") return value;
    const source = ns.api.normalize(value);
    const { entries, names } = ui.presentSources;
    const character = ns.state.catalog.character;
    const characterQuest = /のキャラクエスト達成報酬$/u.test(source);
    let missingCharacter = false;
    const translateName = key => {
      if (characterQuest) {
        const translated = resolveCharacterName(key, { baseFallback: true });
        if (!translated) missingCharacter = true;
        return translated;
      }
      if (/」[ 　]*(?:討伐戦[ 　]*参加報酬|発見者報酬)$/u.test(source)) return translateRaidBossName(key);
      if (Object.hasOwn(names, key)) return names[key];
      const compact = ns.api.compact(key.normalize("NFKC"));
      return ui.missions.entries.get(compact) ?? translatePattern(compact, ui.compiledMissionPatterns);
    };
    const output = Object.hasOwn(entries, source) ? entries[source] :
      translatePattern(source, ui.compiledPresentSourcePatterns, undefined, translateName);
    return !missingCharacter && output && ns.api.sameTags(value, output) && ns.api.numbers(value) === ns.api.numbers(output) ?
      value.replace(source, () => output) : value;
  }

  function translatePresentDate(value) {
    return typeof value === "string" ?
      translatePattern(value, ns.state.catalog?.ui.compiledPresentDatePatterns) ?? value : value;
  }

  function translatePattern(source, rules, format = (value) => value, translateCapture) {
    for (const [pattern, replacement, literalCaptures] of rules ?? []) {
      const match = source.match(pattern);
      if (!match) continue;
      const mission = rules === ns.state.catalog.ui.compiledMissionPatterns;
      let missingTerm = false;
      const result = format(replacement).replace(/\$(\d+)/gu, (_, index) => {
        const captureIndex = Number(index);
        const capture = match[captureIndex] ?? "";
        if (literalCaptures?.includes(captureIndex)) return capture;
        const key = ns.api.normalize(capture);
        if (mission) {
          const translated = ns.api.getMissionEntry(key);
          if (!translated) missingTerm = true;
          return translated ?? capture;
        }
        if (translateCapture) {
          const translated = translateCapture(key);
          if (translated && ns.api.sameTags(capture, translated) && ns.api.numbers(capture) === ns.api.numbers(translated)) {
            return translated;
          }
          if (rules === ns.state.catalog.ui.compiledStoryTitlePatterns) missingTerm = true;
          return capture;
        }
        const knownCapture = (rules === ns.state.catalog.ui.compiledGachaPatterns ? getGachaEntry(key) : undefined) ??
          ns.state.catalog.ui.templateArgEntries?.[key] ??
          getItemTranslation(key) ??
          (rules === ns.state.catalog.ui.compiledItemRichPatterns ?
            ns.state.catalog.ui.htmlEntries[key] ?? ns.state.catalog.ui.gardenItemEntries[key] ?? ns.state.catalog.ui.entries[key] : undefined) ??
          (rules === ns.state.catalog.ui.compiledWhalePatterns ?
            ns.state.catalog.ui.whaleEntries?.[key] ?? ns.state.catalog.ui.entries[key] ??
              ns.state.catalog.ui.normalizedEntries.get(ns.api.compact(key.normalize("NFKC"))) : undefined) ??
          ns.state.catalog.character.normalizedEntries.get(ns.api.compact(capture.normalize("NFKC")));
        return format(typeof knownCapture === "string" && ns.api.numbers(capture) === ns.api.numbers(knownCapture) &&
          ns.api.sameTags(capture, knownCapture) ? knownCapture : capture);
      });
      if (!missingTerm && ns.api.sameTags(source, result) && ns.api.numbers(source) === ns.api.numbers(result)) return result;
    }
    return undefined;
  }

  // Album rows contain full titles. Only recurse into known titles, never into
  // the general UI pipeline. Three layers cover part + group + chapter.
  function translateStoryTitle(source, depth = 0) {
    const ui = ns.state.catalog.ui;
    const composed = ui.albumTitles.get(source);
    if (composed) return composed;
    const key = ns.api.compact(source.normalize("NFKC"));
    if (ui.storyTitleKeys.has(key)) {
      const title = own(ui.entries, source) ?? ui.normalizedEntries.get(key) ?? getItemTranslation(source);
      if (title) return title;
    }
    // Some album parts omit 第 from the stage's 第一話 / 第二話 label.
    if (depth && /^[一二三四五六七八九十]+話/u.test(source) && ui.storyTitleKeys.has("第" + key)) {
      return ui.normalizedEntries.get("第" + key);
    }
    if (depth >= 3) return undefined;
    const trial = source.startsWith("【お試しCQ");
    return translatePattern(source, ui.compiledStoryTitlePatterns, undefined, body => {
      if (trial) return resolveCharacterName(body, { mode: "exactLabel" });
      return translateStoryTitle(body, depth + 1);
    });
  }

  function translateAlbumText(source) {
    if (source.length > 256 || /[\r\n<>]/u.test(source)) return undefined;
    if (!source.endsWith("　の読了")) {
      const composed = ns.state.catalog.ui.albumTitles.get(source);
      if (composed) return composed;
      if (!/(?:【[前中後]編】$|年末年始[)）]$|[章話]$|^特殊任務|^サイドストーリー『|^【お試しCQ|^メインストーリー第)/u.test(source)) return undefined;
      return translateStoryTitle(source);
    }
    // The game joins two fields with a space, which can also occur inside either field.
    const pair = source.slice(0, -"　の読了".length);
    for (let i = pair.indexOf(" "); i !== -1; i = pair.indexOf(" ", i + 1)) {
      const heading = pair.slice(0, i).trim();
      const body = pair.slice(i + 1).trim();
      // Some episodes repeat a flower memory's exact name as their group.
      const group = translateStoryTitle(heading) ??
        (ns.state.catalog.ui.albumTitles.has(body) && body.endsWith("　" + heading)
          ? own(ns.state.catalog.flowerMemory.names, heading) : undefined);
      if (!group) continue;
      const title = translateStoryTitle(body) ?? resolveCharacterName(body, { mode: "exactLabel" });
      if (title) return ns.api.template("storyReadCondition", group, title);
    }
    return undefined;
  }

  function translateBattleSkillDescription(value) {
    if (!ns.state.catalog || !ns.state.entityReady || typeof value !== 'string') return undefined;
    const source = ns.api.normalize(value);
    if (ns.api.battleSkillDescriptions.has(source) && !ns.api.characterText.has(source)) return undefined;
    const exact = ns.state.catalog.ui.scopedEntries?.battleSkill?.[source];
    if (exact !== undefined) return exact;
    const patterned = translatePattern(source, ns.state.catalog.ui.compiledBattleSkillPatterns);
    if (patterned !== undefined) return patterned;
    const character = ns.state.catalog.character;
    const custom = Object.hasOwn(character.entries, source) ? character.entries[source] :
      character.normalizedEntries.get(ns.api.compact(source.normalize("NFKC")));
    if (typeof custom === "string" && ns.api.sameTags(source, custom) && ns.api.numbers(source) === ns.api.numbers(custom)) {
      return custom;
    }
    return undefined;
  }

  function translateBattleSkillField(value, field) {
    if (!ns.state.catalog || !ns.state.entityReady || !field) return undefined;
    if (field.description) return translateBattleSkillDescription(value);
    const source = ns.api.normalize(value);
    const level = /^(.*?)\s*(Lv\.?\s*\d+(?:\s*[/／]\s*\d+\s*発動率\s*\d+(?:\.\d+)?[%％])?)$/u.exec(source);
    const name = level ? level[1] : source;
    let title = resolveBattleSkillName(name, { whale: Boolean(field.whale) });
    if (title === undefined) return undefined;
    // Keep English skill lettering verbatim. A combined label can still
    // localize the activation rate without changing the skill's spelling.
    if (/[A-Za-z]/u.test(name) && /^[A-Za-z0-9\s.!！?？,’'&・-]+$/u.test(name)) {
      if (!level) return value;
      title = name;
    }
    if (!level) return title;
    const status = translatePattern(level[2], ns.state.catalog.ui.compiledPatterns) ?? level[2].replace(/^Lv\.?\s*/u, "Lv.");
    return title + " " + status;
  }

  function translateEnchantAbility(source) {
    const enchant = ns.state.catalog.ui.enchant;
    if (!enchant?.sortedPrefixes || !/[:：%]|^(?:\[|自身が)|(?:挑発|隠密)\(小\)$|回ダメージ無効化$/u.test(source)) return undefined;
    const prefix = enchant.sortedPrefixes.find((key) => source.startsWith(key)) ?? "";
    const effect = source.slice(prefix.length).replace(/：/gu, ":");
    const value = /\d+(?:\.\d+)?(?:[～〜]\d+(?:\.\d+)?)?/u.exec(effect)?.[0];
    const key = value === undefined ? effect : effect.replace(value, "{n}");
    if (!Object.hasOwn(enchant.templates, key)) return undefined;
    const translated = (enchant.prefixes[prefix] ?? "") + enchant.templates[key].replace("{n}", value?.replace(/[～〜]/u, "～") ?? "");
    return ns.api.numbers(source) === ns.api.numbers(translated) ? translated : undefined;
  }

  function resolveExchangeCurrency(name) {
    const terms = ns.state.catalog?.ui.exchangeTerms;
    if (terms?.currencies && Object.hasOwn(terms.currencies, name)) return terms.currencies[name];
    const item = getItemTranslation(name);
    return typeof item === "string" && item !== name &&
      ns.api.numbers(name) === ns.api.numbers(item) && ns.api.sameTags(name, item) ? item : undefined;
  }

  function translateExchangeSource(source) {
    if (!ns.state.catalog || typeof source !== "string") return undefined;
    const key = ns.api.normalize(source);
    const exact = ns.state.catalog.ui.entries[key];
    if (typeof exact === "string") return exact;
    const match = /^緊急任務で([^<>\n]+?)を入手しよう[！!]?$/u.exec(key);
    if (!match) return undefined;
    const currency = resolveExchangeCurrency(match[1]);
    return currency ? `可在紧急任务获得${currency}` : undefined;
  }

  function translateExchangeDescription(source) {
    if (!source.includes("交換できます")) return undefined;
    const terms = ns.state.catalog.ui.exchangeTerms;
    if (!terms?.currencies || !terms.rewards) return undefined;
    const match = /^(期間限定で)?(.+?)と(?:(.+?)を)?交換できます([。]?)$/u.exec(source);
    if (!match) return undefined;
    const limited = match[1] ? (ns.api.template("exchangeLimitedPrefix") ?? "") : "";
    const currency = resolveExchangeCurrency(match[2]);
    if (!currency) return undefined;
    const reward = match[3];
    if (reward === undefined) return limited + ns.api.template("exchangeCanUse") + currency + ns.api.template("exchangeAction") + match[4];
    const quantity = /^(.*?)\s*([×xX]\s*[\d,]+)$/u.exec(reward);
    const name = quantity?.[1] ?? reward;
    const translated = Object.hasOwn(terms.rewards, name) ? terms.rewards[name] :
      (() => {
        const item = getItemTranslation(name);
        return typeof item === "string" && item !== name ? item : undefined;
      })();
    if (translated) return limited + ns.api.template("exchangeCanUse") + currency + ns.api.template("exchangeAction") + translated + (quantity?.[2] ?? "") + match[4];
  }

  function translateWorldSearchPoint(source) {
    const names = ns.state.catalog.ui.worldSearch;
    if (!names?.places || !names.rewards) return undefined;
    if (Object.hasOwn(names.places, source)) return names.places[source];
    if (!source.endsWith(")")) return undefined;
    const match = /^(.+?)( Lv\.(?:\d+|MAX))?\(([^()]+)\)$/u.exec(source);
    if (!match) return undefined;
    const [, place, level = "", reward] = match;
    if (!Object.hasOwn(names.places, place) || !Object.hasOwn(names.rewards, reward)) return undefined;
    return `${names.places[place]}${level}（${names.rewards[reward]}）`;
  }

  function translateCharacterLabel(source) {
    const c0 = source[0];
    if (c0 !== "★" && c0 !== "☆" && !source.includes("×") && !source.includes("x") &&
        !source.includes("X") && !source.includes("ｘ") && !source.includes("Ｘ")) return undefined;
    const match = /^(?:([★☆])([1-9１-９])\s*)?(.+?)(\s*[×xXｘＸ]\s*[0-9０-９][0-9０-９,，]*)(個?)$/u.exec(source) ??
      /^([★☆])([1-9１-９])\s*(.+)$/u.exec(source);
    if (!match) return undefined;
    const [, star, rarity, name, quantity = "", unit] = match;
    const display = resolveCharacterName(name, { mode: "exactLabel" });
    if (!display) return undefined;
    return (star ? `${star}${rarity} ` : "") + display + quantity + (unit ? ns.api.template("quantitySuffix") : "");
  }

  const statLine = /^(攻撃力|防御力|移動力)([ 　]*(?:[:：][ 　]*)?(?:(?:[+＋−－-][ 　]*)?[0-9０-９][0-9０-９,，]*(?:[（(][+＋−－-][0-9０-９,，]+[）)])?)?)$/u;

  const timeUnits = { 日: 'timeDay', 時間: 'timeHour', 時: 'timeHour', 分: 'timeMinute', 秒: 'timeSecond' };

  function translateDuration(duration) {
    return duration.replace(/([0-9０-９]+)[ 　]*(日|時間|時|分|秒)[ 　]*/gu,
      (_, amount, unit) => amount + (ns.api.template(timeUnits[unit]) ?? unit));
  }

  function translateEventCountdown(source) {
    if (!source.startsWith("あと")) return undefined;
    const countdown = /^あと[ 　]*((?:[0-9０-９]+[ 　]*(?:日|時間|時|分|秒)[ 　]*)+)(?:([0-9０-９]{1,2}[/／][0-9０-９]{1,2})[ 　]*(メンテナンスまで|に勲章報酬リセット))?$/u.exec(source);
    if (!countdown) return undefined;
    const [, duration, date, end] = countdown;
    const remaining = translateDuration(duration);
    const resetDate = end === "に勲章報酬リセット" && /^13\/0?1$/u.test(date.normalize("NFKC")) ? "1/1" : date;
    const notice = !date ? "" : end === "メンテナンスまで" ? ns.api.template("countdownMaintenance", date) : ns.api.template("countdownMedalReset", resetDate);
    const prefix = ns.api.template('countdownPrefix');
    return prefix ? prefix + remaining + notice : undefined;
  }

  function transformDetailed(value, _context, profile = false, garden = false, gachaMode = ns.state.gachaTextMode()) {
    const unchanged = { output: value, localized: false };
    const matched = (output) => ({ output, localized: output !== value });
    if (!ns.state.catalog || gachaMode === "original" || typeof value !== "string") return unchanged;
    if (ns.api.isTemplateOutput(value)) return unchanged;
    const source = ns.api.normalize(value);
    // Layouts measure repeated kana before assigning the real label and its center anchor.
    if (/^あ+$/u.test(source)) return unchanged;

    const withSourceSpacing = (result) => value.match(/^\s*/u)[0] + result + value.match(/\s*$/u)[0];
    const replaceBody = (result) => withSourceSpacing(result);
    if (gachaMode === "local") {
      const gacha = translateGachaText(source);
      if (gacha !== undefined) return matched(replaceBody(gacha));
    }
    const countdown = translateEventCountdown(source);
    if (countdown !== undefined) return matched(replaceBody(countdown));
    const stageEnemy = translateStageEnemy(source);
    if (stageEnemy !== source) return matched(replaceBody(stageEnemy));
    const entries = ns.state.catalog.ui.entries;
    if ((source.includes("クジラ艇") || source.includes("開発") || source.includes("総合力")) &&
        /^(?:クジラ艇(?:攻撃力|防御力))|を開発しますか？\n|の開発が完了しました$|を変更しました\n総合力/u.test(source)) {
      const whale = translatePattern(source, ns.state.catalog.ui.compiledWhalePatterns);
      if (whale !== undefined) return matched(withSourceSpacing(whale));
    }
    const character = ns.state.catalog.character;
    const gardenTranslation = garden ? resolveGardenName(source) : undefined;
    const itemTranslation = gardenTranslation ?? getItemTranslation(source) ?? getFlowerMemoryText(source) ?? translateWorldSearchPoint(source) ??
      translateEnchantAbility(source) ?? translateExchangeDescription(source);
    if (typeof itemTranslation === "string" && itemTranslation.trim() &&
        ns.api.numbers(source) === ns.api.numbers(itemTranslation) && ns.api.sameTags(source, itemTranslation)) {
      return matched(replaceBody(itemTranslation));
    }
    const quantity = (source.includes("×") || source.includes("x") || source.includes("X") ||
        source.includes("ｘ") || source.includes("Ｘ"))
      ? /^(.*?)((?:\s*[×xXｘＸ]\s*)[0-9０-９][0-9０-９,，]*)(個?)$/u.exec(source)
      : null;
    if (quantity) {
      const itemPart = quantity[1];
      const fmWithLevel = /^(.+?)\(レベル([0-9]+) 解放段階([0-9]+)\)$/u.exec(itemPart);
      if (fmWithLevel) {
        const fmName = ns.state.catalog.flowerMemory.names[fmWithLevel[1]] ??
          ns.state.catalog.flowerMemory.normalizedNames.get(ns.api.compact(fmWithLevel[1].normalize("NFKC")));
        if (fmName && ns.api.numbers(fmWithLevel[1]) === ns.api.numbers(fmName) && ns.api.sameTags(fmWithLevel[1], fmName)) {
          return matched(replaceBody(`${fmName}（等级${fmWithLevel[2]} 解放阶段${fmWithLevel[3]}）${quantity[2]}${quantity[3] ? ns.api.template("quantitySuffix") : ""}`));
        }
      }
      const name = getItemTranslation(itemPart) ?? resolveEquipmentName(itemPart, { skipItemLookup: true, characterFallback: true });
      if (name && ns.api.numbers(itemPart) === ns.api.numbers(name) && ns.api.sameTags(itemPart, name)) {
        return matched(replaceBody(name + quantity[2] + (quantity[3] ? ns.api.template("quantitySuffix") : "")));
      }
    }
    const ratedMemory = (source[0] === "★" || source[0] === "☆") ? /^([★☆][3-6]\s*)(.+)$/u.exec(source) : null;
    if (ratedMemory) {
      const name = ns.state.catalog.flowerMemory.normalizedNames.get(ns.api.compact(ratedMemory[2].normalize("NFKC")));
      if (name && ns.api.numbers(ratedMemory[2]) === ns.api.numbers(name)) return matched(replaceBody(ratedMemory[1] + name));
    }
    if (ns.api.otherEntityText.has(source) && !ns.api.characterText.has(source) && !Object.hasOwn(character.entries, source)) return unchanged;
    if (ns.api.battleSkillDescriptions.has(source) && !ns.api.characterText.has(source)) return unchanged;
    const getKnown = (key) => ns.state.catalog.ui.staticTextTemplates?.[key] ?? ns.api.characterNames.get(key) ??
      (Object.hasOwn(character.entries, key) ? character.entries[key] :
      ns.state.catalog.character.normalizedEntries.get(ns.api.compact(key.normalize('NFKC'))) ??
      (Object.hasOwn(entries, key) ? entries[key] : ns.state.catalog.ui.normalizedEntries.get(ns.api.compact(key.normalize("NFKC")))));
    if (source.includes("[自身]攻撃属性追加：")) {
      const equipment = translateEquipmentPower(value, getKnown,
        (part) => transform(part, _context, profile, garden, gachaMode), character);
      if (equipment !== undefined) return equipment === value ? unchanged : matched(equipment);
    }
    const known = (profile && Object.hasOwn(ns.state.catalog.ui.bookProfileEntries, source) ?
      ns.state.catalog.ui.bookProfileEntries[source] : undefined) ?? getKnown(source);
    const compactSource = source.includes("\n") ? ns.api.compact(source) : source;
    const characterAlias = character.normalizedEntries.get(compactSource.normalize("NFKC"));
    const direct = typeof known === "string" &&
      (ns.api.numbers(source) === ns.api.numbers(known) ||
        known === characterAlias && ns.api.numbers(compactSource) === ns.api.numbers(known)) ? known : undefined;
    if (typeof direct === "string" && ns.api.sameTags(source, direct)) {
      return matched(replaceBody(direct));
    }
    const album = translateAlbumText(source);
    if (album && ns.api.sameTags(source, album) && ns.api.numbers(source) === ns.api.numbers(album)) {
      return matched(replaceBody(album));
    }
    const equipmentDescription = translateEquipmentDescription(source, getKnown);
    if (equipmentDescription !== undefined) return matched(replaceBody(equipmentDescription));
    if (/※[^\n]*(?:のみ装備可|には装備できません)/u.test(source)) return unchanged;
    if (!ns.api.tags(source).length) {
      const plainAbility = ns.api.translateRichText(source);
      if (plainAbility !== source) return matched(replaceBody(plainAbility));
    }
    const characterLabel = translateCharacterLabel(source);
    if (characterLabel && ns.api.numbers(source) === ns.api.numbers(characterLabel)) return matched(replaceBody(characterLabel));
    if (source.includes("の報酬獲得上限") && source.includes("華霊石を")) {
      const limit = source
        .replace(/華霊石を/gu, ns.api.template("spendPrefix"))
        .replace(/消費して([^<>\n]+)の報酬獲得上限を /gu,
          (_, name) => ns.api.template("rewardLimitRaise", getItemTranslation(name) ?? name))
        .replace(/ 増加しますか？/gu, ns.api.template("confirmQuestion"))
        .replace(/([^<>\n]+)の報酬獲得上限/gu, (_, name) => ns.api.template("rewardLimitLabel", getItemTranslation(name) ?? name))
        .replace(/華霊石所持数/gu, uiTerm("華霊石所持数") ?? "華霊石所持数");
      if (ns.api.sameTags(source, limit) && ns.api.numbers(source) === ns.api.numbers(limit)) return matched(replaceBody(limit));
    }
    const capacity = translateCapacityText(source);
    if (capacity !== source && ns.api.sameTags(source, capacity) && ns.api.numbers(source) === ns.api.numbers(capacity)) {
      return matched(replaceBody(capacity));
    }
    const skill = source.includes("Lv") ? /^(.*?)\s*Lv\.?\s*([0-9０-９]+)$/u.exec(source) : null;
    if (skill) {
      const title = skill[1] === "なし" ? entries["なし"] :
        character.normalizedEntries.get(ns.api.compact(skill[1].normalize("NFKC")));
      if (title && ns.api.sameTags(skill[1], title) && ns.api.numbers(skill[1]) === ns.api.numbers(title)) {
        return matched(replaceBody(`${title} Lv.${skill[2]}`));
      }
    }

    const battleSkill = ns.state.entityReady && (source.includes("敵") || source.includes("味方"))
      ? translatePattern(source, ns.state.catalog.ui.compiledBattleSkillPatterns)
      : undefined;
    if (battleSkill !== undefined) return matched(replaceBody(battleSkill));
    const patterned = translatePattern(source, ns.state.catalog.ui.compiledPatterns);
    if (patterned !== undefined) return matched(withSourceSpacing(patterned));
    const stat = (source[0] === "攻" || source[0] === "防" || source[0] === "移") ? statLine.exec(source) : null;
    if (stat) return matched(replaceBody((entries[stat[1]] ?? stat[1]) + stat[2]));

    const condition = source.startsWith("条件") ? /^条件[ :：]+(.+)$/su.exec(source) : null;
    if (condition) {
      const body = condition[1];
      const local = getKnown(body);
      if (typeof local === "string" && ns.api.numbers(body) === ns.api.numbers(local) && ns.api.sameTags(body, local)) {
        return matched(replaceBody(ns.api.template("conditionPrefix") + local));
      }

      return matched(replaceBody(ns.api.template("conditionPrefix") + body));
    }

    const flower = source.startsWith("花言葉") ? /^花言葉\s*[:：]\s*(.*)$/su.exec(source) : null;
    if (flower) {
      const body = flower[1];
      const flowerPrefix = uiTerm("花言葉：") ?? "花言葉：";
      const local = getKnown(body);
      if (typeof local === "string" && ns.api.numbers(body) === ns.api.numbers(local) && ns.api.sameTags(body, local)) {
        return matched(replaceBody(flowerPrefix + local));
      }

      return matched(replaceBody(flowerPrefix + body));
    }

    // These labels share a single text field. The trailing notes may be player text.
    if ((source.startsWith("入団日") || source.startsWith("所属国家")) && /^(?:入団日[:：][^\n]*?\s+)?所属国家[:：]/u.test(source)) {
      return matched(replaceBody(source.replace(
        /(^|[\s　])(入団日|所属国家|品種)[:：]([^\n　]*?)(?=\s+(?:所属国家|品種)[:：]|[\n　]|$)/gu,
        (_, space, label, field) => {
          const body = field.trim();
          const local = getKnown(body);
          return space + getKnown(label + "：") + field.replace(body, () =>
            typeof local === "string" && ns.api.numbers(body) === ns.api.numbers(local) ? local : body);
        },
      )));
    }

    if (!ns.state.entityReady && source.includes("\n") &&
        (source.includes("敵") || source.includes("味方")) &&
        ns.state.catalog.ui.compiledBattleSkillPatterns.some(([pattern]) => pattern.test(source))) {
      return unchanged;
    }

    const translateLines = (segment) => {
      if (ns.api.isTemplateOutput(segment)) return segment;
      const spans = segment.split(/(<\/?[A-Za-z][^<>]*>|\r?\n)/u);
      return spans.map((span, index) => {
        if (index % 2 || !span.trim()) return span;
        const normalized = ns.api.normalize(span);
        const item = getItemTranslation(normalized) ?? getFlowerMemoryText(normalized) ??
          translateEnchantAbility(normalized) ?? translateExchangeDescription(normalized);
        if (!item && ns.api.otherEntityText.has(normalized) && !ns.api.characterText.has(normalized) &&
            !Object.hasOwn(character.entries, normalized)) return span;
        const result = item ?? getKnown(normalized) ?? (normalized !== source ? translateAlbumText(normalized) : undefined);
        if (typeof result === "string" && ns.api.sameTags(span, result) && ns.api.numbers(span) === ns.api.numbers(result)) {
          return span.replace(normalized, () => result);
        }
        return span;
      }).join("");
    };
    const split = /\r?\n\r?\n/u.test(value)
      ? value.split(/(\r?\n\r?\n)/u).map((part, index) => {
        if (index % 2 || !part.trim()) return part;
        if (ns.api.isTemplateOutput(part)) return part;
        const normalized = ns.api.normalize(part);
        const block = getKnown(normalized);
        if (typeof block === "string" && ns.api.sameTags(part, block) && ns.api.numbers(part) === ns.api.numbers(block)) {
          return part.replace(normalized, () => block);
        }
        return translateLines(part);
      }).join("")
      : translateLines(value);

    return { output: split, localized: split !== value };
  }

  function transform(value, _context, profile = false, garden = false, gachaMode = ns.state.gachaTextMode()) {
    return transformDetailed(value, _context, profile, garden, gachaMode).output;
  }
  Object.assign(ns.api, { resolveItemName, resolveItemNameDetailed, isCuratedItemName, isCuratedMaterial,
    resolveCharacterName, resolveCharacterNameDetailed, resolveEquipmentName, resolveEquipmentNameDetailed,
    resolveBattleSkillName, resolveBattleSkillNameDetailed, resolveEntityName, resolveEntityNameDetailed,
    getItemTranslation, getFlowerMemoryText, translateGachaText, translatePattern,
    translatePresentSource, translatePresentDate, translateRaidBossName, translateStageEnemy, translateAlbumText,
    translateExchangeSource,
    translateBattleSkillDescription, translateBattleSkillField, translateEquipmentDescription,
    translateEnchantAbility, translateDuration, statLine, transformDetailed, transform });
})();
