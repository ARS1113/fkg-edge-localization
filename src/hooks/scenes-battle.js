(() => {
  "use strict";
  const ns = window.__FKG_L10N__;
  const effectSlots = Object.freeze({
    maxStack: String.raw`[0-9]+`,
    nowStack: String.raw`[0-9]+|スタック数`,
    cName: String.raw`(?:付与者：<font color='#(?:FFC000|ffffff)'>[^<>\r\n]*</font>)?`,
  });
  let detailEntries;
  let detailRules;

  function battleEntry(scope, source) {
    const entries = ns.state.catalog?.ui.scopedEntries?.[scope];
    return entries && Object.hasOwn(entries, source) ? entries[source] : undefined;
  }

  function translateBattleStatusLine(source) {
    if (typeof source !== "string") return;
    const buff = /^(<font color='#(?:00B0F0|FF5050)'>)([^<>]+)(<\/font>)$/u.exec(source);
    if (buff) {
      const name = battleEntry("battleStatus", buff[2]);
      if (name) return buff[1] + name + buff[3];
    }
    const remaining = /^残りターン ([0-9]+)$/u.exec(source);
    if (remaining) return "剩余回合 " + remaining[1];

    // The character panel colors the first bracketed heading before calling convertHtml.
    const trigger = /^(<font color='#e3e4e3'>)(<font color='#(?:00B0F0|FF5050)'>)([^<>]+)(<\/font>)([^<>]*)(<\/font>)$/u.exec(source);
    if (!trigger) return;
    const translated = battleEntry("battleStatusTrigger", "【" + trigger[3] + "】" + ns.api.normalize(trigger[5]));
    if (translated) {
      return translated.replace(/^【([^】]+)】/u, (_, name) => trigger[1] + trigger[2] + name + trigger[4]) + trigger[6];
    }
  }

  function translateBattleStatusDetail(source) {
    const entries = ns.state.catalog?.ui.scopedEntries?.battleStatusDetail;
    if (typeof source !== "string" || !entries) return;
    if (entries !== detailEntries) {
      detailEntries = entries;
      const escape = value => value.replace(/[.*+?^$(){}[\]\\|]/gu, "\\$&");
      const tokens = /\{(maxStack|nowStack|cName)\}|\|/gu;
      detailRules = Object.entries(entries).flatMap(([input, output]) => {
        const slots = value => (value.match(tokens) ?? []).sort().join(",");
        if (slots(input) !== slots(output) || !ns.api.sameTags(input, output) ||
            ns.api.numbers(input) !== ns.api.numbers(output)) return [];
        const seen = new Set();
        let cursor = 0;
        let pattern = "^";
        for (const token of input.matchAll(tokens)) {
          const [, slot] = token;
          pattern += escape(input.slice(cursor, token.index));
          if (!slot) pattern += "<br>";
          else if (seen.has(slot)) pattern += "\\k<" + slot + ">";
          else {
            pattern += "(?<" + slot + ">" + effectSlots[slot] + ")";
            seen.add(slot);
          }
          cursor = token.index + token[0].length;
        }
        return [[new RegExp(pattern + escape(input.slice(cursor)) + "$", "u"), output]];
      });
    }
    for (const [pattern, target] of detailRules) {
      const slots = pattern.exec(source)?.groups;
      if (!slots) continue;
      return target.replace(/\{(maxStack|nowStack|cName)\}|\|/gu, (_, slot) => {
        if (slot === "nowStack" && slots.nowStack === "スタック数") return "层数";
        if (slot === "cName") return slots.cName.replace(/^付与者：/u, "施加者：");
        return slot ? slots[slot] : "<br>";
      });
    }
  }

  function withBattleRich(translate, draw, preserveLeadingSpace = false) {
    const previous = ns.state.battleRich;
    ns.state.battleRich = { translate, preserveLeadingSpace };
    try { return draw(); }
    finally { ns.state.battleRich = previous; }
  }

  function translateBattleStat(source, index) {
    if (typeof source !== "string") return source;
    const scoped = battleEntry("battleStat", source);
    // The attribute prefix can also contain a name. Only use explicit labels there.
    const entries = ns.state.catalog.ui.entries;
    const entry = scoped ?? (index !== 8 && Object.hasOwn(entries, source) ? entries[source] : undefined);
    if (entry) return entry;
    const threshold = /^HP([0-9]+(?:\.[0-9]+)?)%(以上|以下)の敵へのダメージ$/u.exec(source);
    if (threshold) return "对 HP " + threshold[1] + "% " + (threshold[2] === "以上" ? "及以上" : "及以下") + "的敌人造成的伤害";
    return source
      .replace(/^% \(上限変更: ([0-9]+(?:\.[0-9]+)?)%\)$/u, "%（上限变更：$1%）")
      .replace(/^回 \(防御時超反撃\+([0-9]+)回\)$/u, "次（防御时超反击 +$1 次）");
  }

  function battleEnemyName(name, raid) {
    const leveled = ns.api.translateStageEnemy(name, raid);
    if (leveled !== name) return leveled;
    if (raid) return ns.api.translateRaidBossName(name);
    const output = battleEntry("stageEnemy", name) ?? battleEntry("insectBookName", name);
    return output && ns.api.sameTags(name, output) && ns.api.numbers(name) === ns.api.numbers(output) ?
      output : name;
  }

  function battleAllyName(name, master) {
    const catalog = ns.state.catalog;
    if (!catalog) return name;
    const id = Number(master?.MasterCharacterID?.value);
    const profile = ns.api.getCharacterProfile(master) ??
      (id && catalog.characters.find(item => item.masterCharacterIds?.includes(id)));
    if (id && !profile) return name;
    if (profile && !profile.names.includes(name) && profile.baseName !== name) return name;
    const output = profile?.entries?.[name] ?? catalog.character.nameLabels.get(ns.api.compact(name.normalize("NFKC")));
    return output && ns.api.sameTags(name, output) && ns.api.numbers(name) === ns.api.numbers(output) ?
      output : name;
  }

  function installBattleText(game) {
    const battle = game?.scenedata?.SceneBattle;
    const raidBattle = () => typeof game?.scenes?.SceneRaidBossBattle === "function" &&
      game.scenes.SceneIndex?.Instance?.CurrentScene instanceof game.scenes.SceneRaidBossBattle;

    ns.patchProto(game?.scenes?.SceneRaidBossPartySelection, "initialize", "raid-party:boss-name",
      (original) => function (...args) {
        const result = original.apply(this, args);
        const field = this._layouter?.getText(game.consts?.components?.party_select?.DungeonText);
        ns.api.markScopedText(field, ns.api.translateRaidBossName, [480, 35, true]);
        return result;
      });
    const infoPanel = battle?.BattleCharacterInfoPanel;
    for (const method of ["onLoadCompleteLayout", "setName"]) {
      ns.patchProto(infoPanel, method, "battle:enemy-name", (original) => function (...args) {
        const result = original.apply(this, args);
        const enemyAttribute = infoPanel.WEAK_ATTRIBUTE_NODE_PREFIX;
        if (enemyAttribute && this._attributeName?.startsWith(enemyAttribute)) {
          const field = this._layout?.getText(game.consts?.components?.battle_charinfo?.NameText);
          ns.api.markScopedText(field, source => battleEnemyName(source, raidBattle()), [180, 43, true]);
        }
        return result;
      });
    }

    ns.patchProto(game?.scenedata?.SceneResult?.BonusMissionCharacter, "onDownloadImageSprite",
      "battle-result:bonus-stage-dialogue", (original) => function (...args) {
        const result = original.apply(this, args);
        if (this._isNZN) return result;
        const id = Number(this._masterCharacteSkinId || this._voiceCharacterId);
        const wrap = game.util?.StringUtil?.SpecifyNumberOfCharactersNewLine;
        const columns = this.ONE_PER_LINE_WORDS_COUNT;
        ns.api.markScopedText(this._message, (source) => {
          const entries = ns.state.catalog?.characters.find(profile =>
            profile.masterCharacterIds?.includes(id))?.bonusStageEntries;
          if (!entries || !wrap || !(columns > 0)) return source;
          for (const [ja, zh] of Object.entries(entries)) {
            if (wrap(ja, columns) === source) return ja === zh ? source : wrap(zh, columns);
          }
          return source;
        });
        return result;
      });

    // Both tabs draw two spaces for the attribute icon. Only the stats tab appends HP.
    const heading = /^(  )([^<>\r\n]+?)( \[ボス\])?( HP:[0-9]+(?:\.[0-9]+)?%)?$/u;
    for (const [type, method] of [
      [battle?.StatusBattleDialog, "clickStatusButton"],
      [battle?.StatusEffectBattleDialog, "clickStatusEffectButton"],
    ]) {
      ns.patchProto(type, method, "battle-status:heading", (original) => function (...args) {
        const result = original.apply(this, args);
        const targets = this._dialogItem?._targetList ?? this.sceneBattle?.getBattleObjList?.() ?? [];
        const Enemy = game.scenedata?.SceneStage?.Enemy;
        let index = 0;
        for (const field of this._dialogItem?.children ?? []) {
          if (!field.style || typeof field.text !== "string") continue;
          const match = heading.exec(field.text);
          if (!match || Boolean(match[4]) !== (method === "clickStatusButton")) continue;
          const [, indent, name, boss, hp = ""] = match;
          const target = targets[index];
          if (targets.length && target?.GetName?.() !== name) continue;
          index++;
          const enemy = boss || (typeof Enemy === "function" && target instanceof Enemy) ||
            target?.parameter?.BossName === name || (!target && battleEnemyName(name, raidBattle()) !== name);
          const master = target?.parameter?.Master;
          const originalText = field.text;
          ns.ensureMeta(field).preserveLeadingSpace = true;
          ns.api.markScopedText(field, source => {
            if (source !== originalText) return source;
            const label = enemy ? battleEnemyName(name, raidBattle()) : battleAllyName(name, master);
            return indent + label + (boss ? " [首领]" : "") + hp;
          });
        }
        return result;
      });
    }
    ns.patchProto(battle?.StatusBattleDialogItem, "addAbilityText", "battle-status:ability-value", (original) => function (...args) {
      if (!ns.state.catalog || ns.state.gachaTextMode() === "original") return original.apply(this, args);
      let translated = false;
      // These arguments hold labels and affixes. The game formats the numeric value.
      for (const index of [4, 5, 6, 8]) {
        const input = args[index];
        const output = translateBattleStat(input, index);
        if (typeof output !== "string" || !ns.api.sameTags(input, output) ||
            ns.api.numbers(input) !== ns.api.numbers(output)) continue;
        if (output !== input) {
          args[index] = output;
          translated = true;
        } else if (ns.api.isChineseDisplay(output) &&
            (battleEntry("battleStat", input) !== undefined ||
              (index !== 8 && Object.hasOwn(ns.state.catalog.ui.entries, input)))) {
          translated = true;
        }
      }
      return translated ? withBattleRich(source => source, () => original.apply(this, args), true) : original.apply(this, args);
    });
    ns.patchProto(game?.scenes?.SceneDialogAutoStartResult, "setMessage", "battle-status:auto-result", (original) => function (...args) {
      const result = original.apply(this, args);
      const layout = this._layouter;
      const names = game.consts?.components?.dialog_auto_start_result;
      for (const key of ["CountDownMessage", "StaminaCautionMessage", "UserStaminaMessage", "BonusStageMessage", "RaidBossMessage"]) {
        const field = names?.[key] && layout?.getText(names[key]);
        const width = field?.style?.wordWrapWidth;
        if (width > 0) ns.api.markScopedText(field, source =>
          battleEntry("battleAutoResult", ns.api.normalize(source)) ?? source, [width, 44, true], undefined, undefined,
          (source, output) => ns.api.isChineseDisplay(output) && battleEntry("battleAutoResult", ns.api.normalize(source)) !== undefined);
      }
      return result;
    });
    ns.patchProto(game?.scenes?.SceneDialogAbilityList, "onLayouterComplete", "battle-status:stage-ability", (original) => function (...args) {
      const result = original.apply(this, args);
      for (const field of this._texts ?? []) {
        const width = field.style?.wordWrapWidth;
        if (width > 0) ns.api.markScopedText(field, source =>
          battleEntry("battleStageAbility", ns.api.normalize(source)) ?? source, [width, 74], undefined, undefined,
          (source, output) => ns.api.isChineseDisplay(output) && battleEntry("battleStageAbility", ns.api.normalize(source)) !== undefined);
      }
      return result;
    });

    for (const type of [battle?.StatusEffectDialogItem, game?.scenedata?.SceneKnight?.KnightStatusEffectPopUpItem]) {
      ns.patchProto(type, "createHtmlText", "battle-status:row", (original) => function (...args) {
        return withBattleRich(translateBattleStatusLine, () => original.apply(this, args));
      });
    }
    ns.patchProto(battle?.StatusEffectDetailDialog, "onLayouterComplete", "battle-status:detail", (original) => function (...args) {
      const source = this.message;
      const output = translateBattleStatusDetail(source);
      if (!output) return original.apply(this, args);
      const result = withBattleRich(input => input === source ? output : undefined, () => original.apply(this, args));

      const layout = this._layouter;
      const name = game.consts?.components?.battle_dialog_status_effect_detail?.descriptionMessage;
      const label = name && (layout?.children?.find(child => child.name === name) ?? layout?.getText(name));
      const frame = layout?.getContainer("textFrame");
      if (frame && ns.api.fitConfirmationText(label, [frame.width - 8, frame.height - 8], source, true)) {
        label.x = frame.x + (frame.width - label.width) / 2 + label.anchor.x * label.width;
        label.y = frame.y + (frame.height - label.height) / 2 + label.anchor.y * label.height;
      }
      return result;
    });
  }

  Object.assign(ns.api, { installBattleText });
})();
