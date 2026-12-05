(() => {
  "use strict";
  const ns = window.__FKG_L10N__;

  function translateCapacityText(source) {
    if (!ns.api.template('characterCapacity')) return source;
    const text = ns.api.stripTags(source);
    if (!/(?:キャラクター所持枠|装備所持枠|所持枠\s*[0-9０-９])/u.test(text) &&
        !/華霊石(?:所持数|\s*[（(](?:有償|無償)[）)])\s*[0-9０-９]/u.test(text)) return source;
    const capacity = (label) => label === "キャラクター所持枠" ? ns.api.template("characterCapacity") : ns.api.template("equipmentCapacity");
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
      .replace(/キャラクター所持枠/gu, ns.api.template("characterCapacity"))
      .replace(/装備所持枠/gu, ns.api.template("equipmentCapacity"))
      .replace(/所持枠/gu, ns.api.template("capacity"))
      .replace(/華霊石\s*[（(]有償[）)]/gu, ns.api.template("paidFlowerGems"))
      .replace(/華霊石\s*[（(]無償[）)]/gu, ns.api.template("freeFlowerGems"))
      .replace(/華霊石/gu, ns.api.template("flowerGems"))
      .replace(/所持数/gu, ns.api.template("ownedQuantity"));
  }

  function getItemTranslation(source) {
    if (!ns.state.catalog || typeof source !== 'string') return undefined;
    if (ns.api.untranslatedSkinText.has(ns.api.skinTextKey(source))) return source;
    return ns.state.catalog.ui.giftEntries?.[source] ?? ns.state.catalog.ui.materialEntries?.[source] ??
      ns.state.catalog.ui.normalizedItemEntries?.get(ns.api.compact(source.normalize("NFKC"))) ??
      ns.state.catalog.flowerMemory.names[source] ?? ns.state.catalog.flowerMemory.normalizedNames.get(ns.api.compact(source.normalize("NFKC")));
  }

  function getFlowerMemoryText(source) {
    return ns.state.catalog.flowerMemory.text[source] ??
      ns.state.catalog.flowerMemory.normalizedText.get(ns.api.compact(source.normalize("NFKC")));
  }

  function retainEquipmentPowerIconIndent(source, output) {
    // These three original spaces reserve 1.5 em for the world-power icon.
    return source !== output && source.startsWith("   [自身]攻撃属性追加：") ?
      output.replace(/^ {3}/u, "\u2002\u2002\u2002") : output;
  }

  function getGachaEntry(source) {
    const entries = ns.state.catalog.ui.gacha?.entries;
    return entries && Object.hasOwn(entries, source) ? entries[source] :
      ns.state.catalog.ui.normalizedGachaEntries.get(ns.api.compact(source.normalize("NFKC")));
  }

  function translateGachaText(source) {
    if (!ns.state.catalog || typeof source !== 'string') return undefined;
    const entry = getGachaEntry(source);
    return entry && ns.api.sameTags(source, entry) && ns.api.numbers(source) === ns.api.numbers(entry) ? entry :
      translatePattern(source, ns.state.catalog.ui.compiledGachaPatterns);
  }

  function translateStageEnemy(source) {
    const names = ns.state.catalog?.ui.scopedEntries?.stageEnemy;
    if (!names) return source;
    const match = /^(Lv\.?[ 　]*(?:[0-9０-９]+|\?\?|？？)[ 　]*)([^<>\r\n]+)$/iu.exec(source);
    if (!match) return source;
    const name = match[2].trimEnd();
    const output = Object.hasOwn(names, name) ? names[name] : undefined;
    return output && ns.api.numbers(name) === ns.api.numbers(output) && ns.api.sameTags(name, output) ?
      match[1] + match[2].replace(name, () => output) : source;
  }

  function translatePresentSource(value) {
    const ui = ns.state.catalog?.ui;
    if (!ui?.presentSources || typeof value !== "string") return value;
    const source = ns.api.normalize(value);
    const { entries, names } = ui.presentSources;
    const translateName = key => {
      if (Object.hasOwn(names, key)) return names[key];
      const compact = ns.api.compact(key.normalize("NFKC"));
      return ui.missions.entries.get(compact) ?? translatePattern(compact, ui.compiledMissionPatterns);
    };
    const output = Object.hasOwn(entries, source) ? entries[source] :
      translatePattern(source, ui.compiledPresentSourcePatterns, undefined, translateName);
    return output && ns.api.sameTags(value, output) && ns.api.numbers(value) === ns.api.numbers(output) ?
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
      let missingMissionTerm = false;
      const result = format(replacement).replace(/\$(\d+)/gu, (_, index) => {
        const captureIndex = Number(index);
        const capture = match[captureIndex] ?? "";
        if (literalCaptures?.includes(captureIndex)) return capture;
        const key = ns.api.normalize(capture);
        if (mission) {
          const translated = ns.api.getMissionEntry(key);
          if (!translated) missingMissionTerm = true;
          return translated ?? capture;
        }
        if (translateCapture) {
          const translated = translateCapture(key);
          return translated && ns.api.sameTags(capture, translated) && ns.api.numbers(capture) === ns.api.numbers(translated) ?
            translated : capture;
        }
        const knownCapture = (rules === ns.state.catalog.ui.compiledGachaPatterns ? getGachaEntry(key) : undefined) ??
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
      if (!missingMissionTerm && ns.api.sameTags(source, result) && ns.api.numbers(source) === ns.api.numbers(result)) return result;
    }
    return undefined;
  }

  function translateBattleSkillDescription(value) {
    if (!ns.state.catalog || !ns.state.entityReady || typeof value !== 'string') return undefined;
    const source = ns.api.normalize(value);
    if (ns.api.battleSkillDescriptions.has(source) && !ns.api.characterText.has(source)) return undefined;
    const exact = ns.state.catalog.ui.scopedEntries?.battleSkill?.[source];
    if (exact !== undefined) return exact;
    return translatePattern(ns.api.normalize(value), ns.state.catalog.ui.compiledBattleSkillPatterns);
  }

  function translateBattleSkillField(value, field) {
    if (!ns.state.catalog || !ns.state.entityReady || !field) return undefined;
    if (field.description) return translateBattleSkillDescription(value);
    const source = ns.api.normalize(value);
    const level = /^(.*?)\s*(Lv\.?\s*\d+(?:\s*[/／]\s*\d+\s*発動率\s*\d+(?:\.\d+)?[%％])?)$/u.exec(source);
    const name = level ? level[1] : source;
    if (ns.api.otherEntityText.has(name) && !ns.api.characterText.has(name)) return undefined;
    const title = ns.state.catalog.ui.battleSkills?.names[name] ?? ns.state.catalog.character.entries[name];
    if (typeof title !== "string" || !ns.api.sameTags(name, title) || ns.api.numbers(name) !== ns.api.numbers(title)) return undefined;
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
    return (enchant.prefixes[prefix] ?? "") + enchant.templates[key].replace("{n}", value?.replace(/[～〜]/u, "～") ?? "");
  }

  function translateExchangeDescription(source) {
    const terms = ns.state.catalog.ui.exchangeTerms;
    if (!terms?.currencies || !terms.rewards) return undefined;
    const match = /^(.+?)と(?:(.+?)を)?交換できます([。]?)$/u.exec(source);
    if (!match || !Object.hasOwn(terms.currencies, match[1])) return undefined;
    const currency = terms.currencies[match[1]];
    const reward = match[2];
    if (reward === undefined) return ns.api.template("exchangeCanUse") + currency + ns.api.template("exchangeAction") + match[3];
    const quantity = /^(.*?)\s*([×xX]\s*[\d,]+)$/u.exec(reward);
    const name = quantity?.[1] ?? reward;
    const translated = Object.hasOwn(terms.rewards, name) ? terms.rewards[name] : getItemTranslation(name);
    if (translated) return ns.api.template("exchangeCanUse") + currency + ns.api.template("exchangeAction") + translated + (quantity?.[2] ?? "") + match[3];
  }

  function translateWorldSearchPoint(source) {
    const names = ns.state.catalog.ui.worldSearch;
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
    const key = ns.api.compact(name.normalize("NFKC"));
    const display = ns.state.catalog.character.nameLabels.get(key);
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
    const countdown = /^あと[ 　]*((?:[0-9０-９]+[ 　]*(?:日|時間|時|分|秒)[ 　]*)+)(?:([0-9０-９]{1,2}[/／][0-9０-９]{1,2})[ 　]*(メンテナンスまで|に勲章報酬リセット))?$/u.exec(source);
    if (!countdown) return undefined;
    const [, duration, date, end] = countdown;
    const remaining = translateDuration(duration);
    const resetDate = end === "に勲章報酬リセット" && /^13\/0?1$/u.test(date.normalize("NFKC")) ? "1/1" : date;
    const notice = !date ? "" : end === "メンテナンスまで" ? ns.api.template("countdownMaintenance", date) : ns.api.template("countdownMedalReset", resetDate);
    const prefix = ns.api.template('countdownPrefix');
    return prefix ? prefix + remaining + notice : undefined;
  }

  function transform(value, _context, profile = false, garden = false, gachaMode = ns.state.gachaTextMode()) {
    if (!ns.state.catalog || gachaMode === "original") return value;
    const source = ns.api.normalize(value);
    // Layouts measure repeated kana before assigning the real label and its center anchor.
    if (/^あ+$/u.test(source)) return value;

    const withSourceSpacing = (result) => value.match(/^\s*/u)[0] + result + value.match(/\s*$/u)[0];
    const replaceBody = (result) => withSourceSpacing(result);
    if (gachaMode === "local") {
      const gacha = translateGachaText(source);
      if (gacha !== undefined) return replaceBody(gacha);
    }
    const countdown = translateEventCountdown(source);
    if (countdown !== undefined) return replaceBody(countdown);
    const stageEnemy = translateStageEnemy(source);
    if (stageEnemy !== source) return replaceBody(stageEnemy);
    const entries = ns.state.catalog.ui.entries;
    if (/^(?:クジラ艇(?:攻撃力|防御力))|を開発しますか？\n|の開発が完了しました$|を変更しました\n総合力/u.test(source)) {
      const whale = translatePattern(source, ns.state.catalog.ui.compiledWhalePatterns);
      if (whale !== undefined) return withSourceSpacing(whale);
    }
    const character = ns.state.catalog.character;
    const gardenTranslation = garden ? ns.state.catalog.ui.gardenItemEntries[source] ??
      ns.state.catalog.ui.normalizedGardenEntries.get(ns.api.compact(source.normalize("NFKC"))) : undefined;
    const itemTranslation = gardenTranslation ?? getItemTranslation(source) ?? getFlowerMemoryText(source) ?? translateWorldSearchPoint(source) ??
      translateEnchantAbility(source) ?? translateExchangeDescription(source);
    if (typeof itemTranslation === "string" && itemTranslation.trim() &&
        ns.api.numbers(source) === ns.api.numbers(itemTranslation) && ns.api.sameTags(source, itemTranslation)) {
      return replaceBody(itemTranslation);
    }
    const quantity = /^(.*?)((?:\s*[×xXｘＸ]\s*)[0-9０-９][0-9０-９,，]*)(個?)$/u.exec(source);
    if (quantity) {
      const name = getItemTranslation(quantity[1]);
      if (name && ns.api.numbers(quantity[1]) === ns.api.numbers(name) && ns.api.sameTags(quantity[1], name)) {
        return replaceBody(name + quantity[2] + (quantity[3] ? ns.api.template("quantitySuffix") : ""));
      }
    }
    const ratedMemory = /^([★☆][3-6]\s*)(.+)$/u.exec(source);
    if (ratedMemory) {
      const name = ns.state.catalog.flowerMemory.normalizedNames.get(ns.api.compact(ratedMemory[2].normalize("NFKC")));
      if (name && ns.api.numbers(ratedMemory[2]) === ns.api.numbers(name)) return replaceBody(ratedMemory[1] + name);
    }
    if (ns.api.otherEntityText.has(source) && !ns.api.characterText.has(source) && !Object.hasOwn(character.entries, source)) return value;
    const getKnown = (key) => ns.state.catalog.ui.staticTextTemplates?.[key] ?? ns.api.characterNames.get(key) ?? ns.state.catalog.character.normalizedEntries.get(ns.api.compact(key.normalize('NFKC'))) ??
      (Object.hasOwn(character.entries, key) ? character.entries[key] :
      Object.hasOwn(entries, key) ? entries[key] : ns.state.catalog.ui.normalizedEntries.get(ns.api.compact(key.normalize("NFKC"))));
    const setNote = source.indexOf("\n\nセット効果を持つ装備");
    if (setNote !== -1 && source.startsWith("[自身]攻撃属性追加：")) {
      const note = getKnown(source.slice(setNote + 2));
      if (note) return retainEquipmentPowerIconIndent(value,
        replaceBody(transform(source.slice(0, setNote), _context, profile, garden, gachaMode) + "\n\n" + note));
    }
    const worldStats = /^(\[自身\]攻撃属性追加：([^\n]+))\n([^\n]+)\n(HP[+]\d+%)  攻撃力([+]\d+%)  防御力([+]\d+%)$/u.exec(source);
    if (worldStats) {
      const [, title, power, condition, hp, offense, defense] = worldStats;
      const header = getKnown(title);
      const activation = getKnown(power + "\n" + condition)?.split("\n")[1];
      if (header && activation) {
        return replaceBody(`${header}\n${activation}\n${hp}  ${entries["攻撃力"]}${offense}  ${entries["防御力"] ?? "防御力"}${defense}`);
      }
    }
    const known = (profile && Object.hasOwn(ns.state.catalog.ui.bookProfileEntries, source) ?
      ns.state.catalog.ui.bookProfileEntries[source] : undefined) ?? getKnown(source);
    const compactSource = source.includes("\n") ? ns.api.compact(source) : source;
    const characterAlias = character.normalizedEntries.get(compactSource.normalize("NFKC"));
    const direct = typeof known === "string" &&
      (ns.api.numbers(source) === ns.api.numbers(known) ||
        known === characterAlias && ns.api.numbers(compactSource) === ns.api.numbers(known)) ? known : undefined;
    if (typeof direct === "string" && ns.api.sameTags(source, direct)) {
      return retainEquipmentPowerIconIndent(value, replaceBody(direct));
    }
    if (!ns.api.tags(source).length) {
      const plainAbility = ns.api.translateRichText(source);
      if (plainAbility !== source) return replaceBody(plainAbility);
    }
    const characterLabel = translateCharacterLabel(source);
    if (characterLabel && ns.api.numbers(source) === ns.api.numbers(characterLabel)) return replaceBody(characterLabel);
    if (source.includes("の報酬獲得上限") && source.includes("華霊石を")) {
      const limit = source
        .replace(/華霊石を/gu, ns.api.template("spendPrefix"))
        .replace(/消費して([^<>\n]+)の報酬獲得上限を /gu,
          (_, name) => ns.api.template("rewardLimitRaise", getItemTranslation(name) ?? name))
        .replace(/ 増加しますか？/gu, ns.api.template("confirmQuestion"))
        .replace(/([^<>\n]+)の報酬獲得上限/gu, (_, name) => ns.api.template("rewardLimitLabel", getItemTranslation(name) ?? name))
        .replace(/華霊石所持数/gu, ns.api.template("flowerGemsCount"));
      if (ns.api.sameTags(source, limit) && ns.api.numbers(source) === ns.api.numbers(limit)) return replaceBody(limit);
    }
    const capacity = translateCapacityText(source);
    if (capacity !== source && ns.api.sameTags(source, capacity) && ns.api.numbers(source) === ns.api.numbers(capacity)) {
      return replaceBody(capacity);
    }
    const skill = /^(.*?)\s*Lv\.?\s*([0-9０-９]+)$/u.exec(source);
    if (skill) {
      const title = skill[1] === "なし" ? entries["なし"] :
        character.normalizedEntries.get(ns.api.compact(skill[1].normalize("NFKC")));
      if (title && ns.api.sameTags(skill[1], title) && ns.api.numbers(skill[1]) === ns.api.numbers(title)) {
        return replaceBody(`${title} Lv.${skill[2]}`);
      }
    }

    const patterned = translatePattern(source, ns.state.catalog.ui.compiledPatterns);
    if (patterned !== undefined) return withSourceSpacing(patterned);
    const stat = statLine.exec(source);
    if (stat) return replaceBody((entries[stat[1]] ?? stat[1]) + stat[2]);
    if (ns.api.battleSkillDescriptions.has(source) && !ns.api.characterText.has(source)) return value;

    const condition = /^条件[ :：]+(.+)$/su.exec(source);
    if (condition) {
      const body = condition[1];
      const local = getKnown(body);
      if (typeof local === "string" && ns.api.numbers(body) === ns.api.numbers(local) && ns.api.sameTags(body, local)) {
        return replaceBody(ns.api.template("conditionPrefix") + local);
      }

      return replaceBody(ns.api.template("conditionPrefix") + body);
    }

    const flower = /^花言葉\s*[:：]\s*(.*)$/su.exec(source);
    if (flower) {
      const body = flower[1];
      const local = getKnown(body);
      if (typeof local === "string" && ns.api.numbers(body) === ns.api.numbers(local) && ns.api.sameTags(body, local)) {
        return replaceBody(ns.api.template("flowerLanguagePrefix") + local);
      }

      return replaceBody(ns.api.template("flowerLanguagePrefix") + body);
    }

    // These labels share a single text field. The trailing notes may be player text.
    if (/^(?:入団日[:：][^\n]*?\s+)?所属国家[:：]/u.test(source)) {
      return replaceBody(source.replace(
        /(^|[\s　])(入団日|所属国家|品種)[:：]([^\n　]*?)(?=\s+(?:所属国家|品種)[:：]|[\n　]|$)/gu,
        (_, space, label, field) => {
          const body = field.trim();
          const local = getKnown(body);
          return space + getKnown(label + "：") + field.replace(body, () =>
            typeof local === "string" && ns.api.numbers(body) === ns.api.numbers(local) ? local : body);
        },
      ));
    }

    const spans = value.split(/(<\/?[A-Za-z][^<>]*>|\r?\n)/u);
    const split = spans.map((span, index) => {
      if (index % 2 || !span.trim()) return span;
      const normalized = ns.api.normalize(span);
      const item = getItemTranslation(normalized) ?? getFlowerMemoryText(normalized) ??
        translateEnchantAbility(normalized) ?? translateExchangeDescription(normalized);
      if (!item && ns.api.otherEntityText.has(normalized) && !ns.api.characterText.has(normalized) &&
          !Object.hasOwn(character.entries, normalized)) return span;
      const result = item ?? getKnown(normalized);
      return typeof result === "string" && ns.api.sameTags(span, result) && ns.api.numbers(span) === ns.api.numbers(result) ?
        span.replace(normalized, () => result) : span;
    }).join("");

    return retainEquipmentPowerIconIndent(value, split);
  }
  Object.assign(ns.api, { getItemTranslation, getFlowerMemoryText, translateGachaText, translatePattern,
    translatePresentSource, translatePresentDate, translateStageEnemy, translateBattleSkillDescription, translateBattleSkillField,
    translateEnchantAbility, translateDuration, statLine, transform });
})();
