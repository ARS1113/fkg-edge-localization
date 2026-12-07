(() => {
  "use strict";
  const ns = window.__FKG_L10N__;

  function getMissionEntry(source) {
    const key = ns.api.compact(source.normalize("NFKC"));
    return ns.state.catalog.ui.missions.entries.get(key) ?? ns.state.catalog.ui.entries[source] ?? ns.state.catalog.ui.normalizedEntries.get(key);
  }

  function translateMissionText(source) {
    const key = ns.api.compact(source.normalize("NFKC"));
    const reset = /^(.+)\(月曜(\d+)時リセット\)$/u.exec(key);
    const body = reset?.[1] ?? key;
    const translated = getMissionEntry(reset ? body : ns.api.normalize(source)) ??
      ns.api.translatePattern(body, ns.state.catalog.ui.compiledMissionPatterns);
    const output = reset && translated ? ns.api.template("weeklyMissionReset", translated, reset[2]) : translated;
    return output && ns.api.sameTags(source, output) && ns.api.numbers(source) === ns.api.numbers(output) ? output : source;
  }

  function translateMissionRewardNameDetailed(source, requireItemEntry = false) {
    const unchanged = { output: source, localized: false };
    const key = ns.api.compact(source.normalize('NFKC'));
    if (requireItemEntry && !ns.state.entityReady) return unchanged;
    if (requireItemEntry && ns.api.otherEntityText.has(source) && !ns.api.isExplicitCharacterText(source) &&
        !Object.hasOwn(ns.state.catalog.ui.materialEntries,source) && !Object.hasOwn(ns.state.catalog.ui.giftEntries,source) &&
        !Object.hasOwn(ns.state.catalog.ui.gardenItemEntries,source)) return unchanged;
    const output = ns.state.catalog.ui.missions.rewards.get(key) ?? ns.api.getItemTranslation(source) ??
      ns.state.catalog.character.nameLabels.get(key) ?? ns.state.catalog.character.normalizedEntries.get(key) ??
      (requireItemEntry ? undefined : ns.state.catalog.ui.entries[source] ?? ns.state.catalog.ui.normalizedEntries.get(key));
    if (typeof output === "string" && ns.api.sameTags(source, output) && ns.api.numbers(source) === ns.api.numbers(output)) {
      return { output, localized: output !== source || ns.api.isChineseDisplay(output) };
    }
    return unchanged;
  }

  function translateMissionRewardName(source, requireItemEntry = false) {
    return translateMissionRewardNameDetailed(source, requireItemEntry).output;
  }

  function rewardNeedsExplicitName(game, item, reward) {
    const types = game.net?.constant?.Common;
    const category = Number(item?.ItemCategoryID?.toInt?.() ?? item?.ItemCategoryID ?? reward?.itemCategoryId);
    return !types || item?.isCharacter?.() || !Number.isFinite(category) ||
      category === types.ITEM_CATEGORY_ID_CHARACTER || category === types.ITEM_CATEGORY_ID_EQUIPMENT;
  }

  function translateGameRewardNameDetailed(game, value, itemId) {
    const source = ns.api.normalize(value);
    const master = game.masterdata?.MasterData?.Instance?.MasterItemList;
    if (itemId !== undefined) {
      return translateMissionRewardNameDetailed(source, rewardNeedsExplicitName(game, master?.Get?.(itemId)));
    }
    const list = master?.DataList;
    if (!Array.isArray(list) || !list.length) return translateMissionRewardNameDetailed(source, true);
    let index = ns.api.rewardItemNames.get(list);
    if (index?.length !== list.length) {
      const names = new Map();
      for (const item of list) {
        if (typeof item?.strName !== "string") continue;
        const name = ns.api.normalize(item.strName);
        names.set(name, names.get(name) === true || rewardNeedsExplicitName(game, item));
      }
      index = { length: list.length, names };
      ns.api.rewardItemNames.set(list, index);
    }
    return translateMissionRewardNameDetailed(source, index.names.get(source) !== false);
  }

  function translateGameRewardName(game, value, itemId) {
    return translateGameRewardNameDetailed(game, value, itemId).output;
  }

  function translateRewardLineDetailed(source, nameOfDetailed) {
    const line = ns.api.normalize(source);
    if (line === "----以下はプレゼントボックスに含まれません----") return { output: ns.api.template("rewardDirect"), localized: true };
    const points = /^本日のデイリークエストポイント\s*[:：]\s*([\d,]+)$/u.exec(line);
    if (points) return { output: ns.api.template("dailyQuestPoints", points[1]), localized: true };
    const reward = /^(.+?)\s+([x×XｘＸ]|[:：])\s*([\d,]+)$/u.exec(line);
    if (!reward) return { output: source, localized: false };
    const [, name, separator, amount] = reward;
    const named = name === "戦友数上限増加" ? { output: ns.api.template("friendSlot"), localized: true } : nameOfDetailed(name);
    const output = named.output + (/[:：]/u.test(separator) ? "：" : " × ") + amount;
    return { output, localized: output !== source || named.localized };
  }

  function translateRewardLine(source, nameOf) {
    return translateRewardLineDetailed(source, (name) => {
      const output = nameOf(name);
      return { output, localized: output !== name };
    }).output;
  }

  function translateRouletteWin(game, source) {
    const prize = /^おめでとうございます\n([^\n]+)\nが当選いたしました\n当選アイテムとGOGOルーレットプレイ報酬は\nプレゼントボックスからお受取りください$/u.exec(source);
    if (!prize) return undefined;
    const reward = translateRewardLine(prize[1], (name) => translateGameRewardName(game, name));
    return ns.api.template("rouletteWin", reward);
  }

  function translateClaimMessage(game, source) {
    const quest = /^『([\s\S]+?)』の達成\nおめでとうございます\n([\s\S]+)$/u.exec(source);
    if (quest) {
      const title = translateMissionText(quest[1]);
      if (quest[2] === "報酬はプレゼントボックスよりお受け取りください\n一部アイテムは直接追加されました") {
        return ns.api.template("missionComplete", title);
      }
      if (quest[2] === "本日のデイリークエストポイントは\n直接追加されました") {
        return ns.api.template("missionCompleteDaily", title);
      }
    }
    const character = /^『([\s\S]+?)』\nのクリア報酬として\n([^\n]+?)を(<font[^<>]*>[\d,]+<\/font>)個獲得しました\nプレゼントボックスよりお受け取りください$/iu.exec(source);
    if (character) {
      const [, title, name, amount] = character;
      const questTitle = ns.state.catalog.character.normalizedEntries.get(ns.api.compact(title.normalize("NFKC"))) ?? title;
      return ns.api.template("characterQuestReward", questTitle, translateGameRewardName(game, name), amount);
    }
    if (/^<TEXTFORMAT\b/u.test(source) && source.includes("戦友数の上限が") &&
        source.includes("その他の報酬はプレゼントボックスよりお受け取りください")) {
      return source.replace(/『([^<>]+?)』の達成/gu, (_, title) => ns.api.template("missionCompleteTitle", translateMissionText(title)))
        .replace("おめでとうございます", ns.api.template("congratulations"))
        .replace(/戦友数の上限が(\d+)枠追加されました/gu, ns.api.template("friendSlotAdded"))
        .replace("その他の報酬はプレゼントボックスよりお受け取りください", ns.api.template("remainingRewardsInBox"));
    }
    return undefined;
  }

  function translateHeaderBoost(source) {
    const labels = { ゴールド: ns.api.template("headerGold"), 団長経験値: ns.api.template("headerExp"), ラブメーターEXP: ns.api.template("headerLove") };
    const boost = /^獲得(ゴールド|団長経験値|ラブメーターEXP)\s*(\d+(?:\.\d+)?)\s*倍$/u.exec(ns.api.normalize(source).normalize("NFKC"));
    if (boost) return `${labels[boost[1]]}${boost[2]}倍`;
    if (source === "強化獲得EXPアップ") return ns.api.template("headerUpgradeExp");
    if (source === "強化大成功確率アップ") return ns.api.template("headerUpgradeSuccess");
    return source;
  }

  function installClaimText(game) {
    ns.patchProto(game.scenes?.Header, "onLayouterComplete", "claim-text:onLayouterComplete", (original) => function (...args) {
      const result = original.apply(this, args);
      // The 178x28 slot is rendered at half scale and anchored to its right edge.
      markScopedText(this.campaingText?.textCampaign, translateHeaderBoost, [356, 56, true]);
      return result;
    });

    ns.patchProto(game.scenes?.SceneDialogMessage, "onLayouterComplete", "claim-text:onLayouterComplete", (original) => function (...args) {
      const source = this.message;
      if (!ns.state.catalog || this.isListView || typeof source !== "string") return original.apply(this, args);
      const normalized = ns.api.normalize(source);
      const roulette = translateRouletteWin(game, normalized);
      const output = roulette ?? translateClaimMessage(game, normalized);
      if (!output || !ns.api.sameTags(source, output) || ns.api.numbers(source) !== ns.api.numbers(output)) {
        return original.apply(this, args);
      }

      const layout = this._layouter;
      const frame = layout?.getContainer?.("textFrame");
      const fitInFrame = this._isCenter && !this.isScroll;
      const bounds = !fitInFrame && frame?.width > 20 && frame?.height > 20
        ? [frame.width - 12, frame.height - 8, true] : undefined;
      if (!ns.api.tags(source).length) {
        const field = layout?.getText?.(game.consts?.components?.dialog_common?.message);
        markScopedText(field, (value) => [normalized, output].includes(ns.api.normalize(value)) ? output : value, bounds);
      }
      const previous = ns.state.activeRichReward;
      ns.state.activeRichReward = { source, output, bounds };
      try {
        return original.apply(this, args);
      } finally {
        ns.state.activeRichReward = previous;
      }
    });

    ns.patchProto(game.scenes?.SceneDialogRouletteGift, "initDialog", "claim-text:initDialog", (original) => function (...args) {
      const result = original.apply(this, args);
      this.giftSprites?.forEach((row, index) => {
        const field = row?.children?.[1];
        const itemId = this.masterRouletteItemsData?.[index]?.item_id;
        // The original odds column stays at x=530 in each row.
        markScopedText(field, (source) => translateRewardLine(source,
          (name) => translateGameRewardName(game, name, itemId)), [386, 38, true], undefined, undefined,
          (source) => translateRewardLineDetailed(source, (name) => translateGameRewardNameDetailed(game, name, itemId)).localized);
      });
      return result;
    });

    ns.patchProto(game.scenedata?.SceneRoulette?.RouletteRewardPlate, "displayItemPopup", "claim-text:displayItemPopup", (original) =>
      function (event, name, ...args) {
        const popup = this._itemPopup;
        if (!popup) return original.call(this, event, name, ...args);
        // The game compares the original reward name to close this tooltip.
        ns.api.rewardPopupTranslations.set(popup, (source) => translateGameRewardName(game, source));
        try {
          return original.call(this, event, name, ...args);
        } finally {
          ns.api.rewardPopupTranslations.delete(popup);
        }
      });
  }

  function markScopedText(field, translate, bounds, fontSize, minFontSize, isLocalized) {
    if (!field?.style) return;
    ns.ensureMeta(field).scope = { translate, bounds, fontSize, minFontSize, isLocalized };
    field.dirty = true;
  }

  function installMissionText(game) {
    const items = () => game.masterdata?.MasterData?.Instance?.MasterItemList;
    for (const type of [game.UIcomponent?.MissionListItem, game.UIcomponent?.StartDashQuestListItem]) {
      const rows = type?.prototype;
      if (typeof rows?.createTitle !== "function" || ns.hasPatch(rows, "installMissionText")) continue;
      const { createTitle, createCondition, createDataText, onMouseOverIcon } = rows;
      rows.createTitle = function (...args) {
        const result = createTitle.apply(this, args);
        // The title starts at (60, 10). Progress starts at x=560 and rewards start at y=64.
        const field = this._container?.children.at(-1);
        markScopedText(field, translateMissionText, [500, 50, false], 21);
        return result;
      };
      if (typeof createCondition === "function") rows.createCondition = function (...args) {
        const result = createCondition.apply(this, args);
        // Read the condition before the game's Japanese wrapping inserts extra breaks.
        const source = args[0]?.description;
        const field = this._container?.children.at(-1);
        if (source && field) markScopedText(field, (value) => {
          const output = translateMissionText(source);
          return output === source ? value : output;
        }, [256, 108 - field.y, false]);
        return result;
      };
      if (typeof createDataText === "function") rows.createDataText = function (...args) {
        const result = createDataText.apply(this, args);
        // Keep the right anchor of the countdown beside the six-icon reward row.
        markScopedText(this._container?.getChildByName("DATE"), translateMissionText, [90, 27, true], 16);
        return result;
      };
      if (typeof onMouseOverIcon === "function") rows.onMouseOverIcon = function (event, ...args) {
        const popup = this._missionselectlayer?.popupRewardIcon;
        const hasFriendSlot = this._masterMissionData?.addMaxFriendNum >= 1;
        const index = event?.selectIndex - Number(hasFriendSlot);
        const reward = this._rewardItemDataList?.[index];
        if (!popup || !(reward || (hasFriendSlot && index === -1))) {
          return onMouseOverIcon.call(this, event, ...args);
        }
        const item = reward && items()?.Get?.(reward.itemId);
        ns.api.rewardPopupTranslations.set(popup, (source) => {
          const label = /^報酬アイテム:([\s\S]+)\n報酬個数:([\d,]+)$/u.exec(source);
          if (!label) return source;
          const name = hasFriendSlot && index === -1 ? ns.api.template("friendSlot") :
            translateMissionRewardName(label[1], rewardNeedsExplicitName(game, item, reward));
          return ns.api.template("missionRewardTooltip", name, label[2]);
        });
        try {
          return onMouseOverIcon.call(this, event, ...args);
        } finally {
          ns.api.rewardPopupTranslations.delete(popup);
        }
      };
      ns.markPatched(rows, "installMissionText");
    }

    const rewardDialog = game.scenes?.SceneDialogMissionReward;
    ns.patchProto(rewardDialog, "onLayouterComplete", "mission-text:onLayouterComplete", (original) => function (...args) {
      const labels = game.consts?.components?.dialog_mission_reward;
      const layout = this._layouter;
      if (labels && layout) {
        markScopedText(layout.getText(labels.TitleText), translateMissionText, [740, 36, false]);
        markScopedText(layout.getText(labels.ConditionText), (source) => {
          const prefix = ns.api.template("conditionPrefix");
          return source.startsWith(prefix) ? prefix + translateMissionText(source.slice(prefix.length)) : source;
        }, [808, 36, false]);
      }
      const result = original.apply(this, args);
      const hasFriendSlot = this._masterMissionData?.addMaxFriendNum >= 1;
      const icons = this._listView?.IconList ?? [];
      icons.forEach(({ displayObject }, index) => {
        const field = displayObject?.children?.[1];
        const reward = this._rewardItemDataList?.[index - Number(hasFriendSlot)];
        const item = reward && items()?.Get?.(reward.itemId);
        const itemEntriesOnly = rewardNeedsExplicitName(game, item, reward);
        const translate = hasFriendSlot && index === 0 ? () => ns.api.template("friendSlot") :
          (source) => translateMissionRewardName(source, itemEntriesOnly);
        const isLocalized = hasFriendSlot && index === 0 ? () => true :
          (source) => translateMissionRewardNameDetailed(source, itemEntriesOnly).localized;
        markScopedText(field, translate, [290, 27, true], undefined, undefined, isLocalized);
      });
      return result;
    });

    ns.patchProto(game.scenedata?.SceneMission?.MissionSelectLayer, "CreateBackgroundMessageBoardText",
      "mission-text:CreateBackgroundMessageBoardText", (original) => function (...args) {
        const result = original.apply(this, args);
        markScopedText(this._backgroundMessageBoardText, translateMissionText, [480, 90, false]);
        return result;
      });
  }

  function installItemGetAll(game) {
    const type = game?.scenes?.SceneDialogItemGetAll;
    const rowType = game?.scenes?.OneLineMessageListParameter;
    const messageType = game?.scenedata?.OneLineMessage;
    if (!type || !rowType || !messageType || ns.hasPatch(type, 'claim-rows')) return;
    ns.markPatched(type, 'claim-rows');
    let activeDialog;
    let activeRow;
    ns.patchProto(type, "initialList", "claim-reward-rows", (original) =>
      function (...args) {
        const previous = activeDialog;
        activeDialog = this;
        try { return original.apply(this, args); }
        finally { activeDialog = previous; }
      });
    ns.patchProto(type, 'messageLenDivisinList', 'claim-reward-lines', (original) => function (...args) {
      const lines = original.apply(this, args);
      if (!ns.state.catalog || !Array.isArray(lines)) return lines;
      const translatedLines = new Set();
      ns.ensureMeta(this).rewardLines = translatedLines;
      return lines.map(line => {
        if (typeof line !== "string") return line;
        const { output, localized } = translateRewardLineDetailed(line, name => translateGameRewardNameDetailed(game, name));
        if (localized) {
          for (const translated of output.split("\n")) translatedLines.add(ns.api.normalize(translated));
        }
        return output;
      });
    });
    // The list can create or recycle visible rows after initialList has returned.
    ns.patchProto(game.ui?.layout?.ListView, "addBasicListParameter", "claim-reward-parameter", (original) =>
      function (parameter, ...args) {
        if (activeDialog && parameter instanceof rowType) {
          ns.ensureMeta(parameter).rewardLines = ns.getMeta(activeDialog).rewardLines;
        }
        return original.call(this, parameter, ...args);
      });
    ns.patchProto(rowType, "create", "claim-reward-row", (original) =>
      function (...args) {
        const rewardLines = ns.getMeta(this).rewardLines ?? ns.getMeta(activeDialog).rewardLines;
        if (!rewardLines) return original.apply(this, args);
        const previous = activeRow;
        activeRow = { source: this.text, rewardLines };
        try {
          const row = original.apply(this, args);
          if (row) ns.ensureMeta(row).rewardLines = rewardLines;
          return row;
        } finally {
          activeRow = previous;
        }
      });
    ns.patchProto(messageType, "onLoadCompleteLayout", "claim-reward-rich", (original) =>
      function (...args) {
        const source = this.message;
        const rewardLines = ns.getMeta(this).rewardLines ?? (activeRow?.source === source ? activeRow?.rewardLines : undefined);
        if (!rewardLines || !ns.state.catalog || !ns.state.fontReady || typeof source !== "string" ||
            ns.state.gachaTextMode(this) === "original") return original.apply(this, args);

        const lines = source.split("\n");
        const results = lines.map(line => translateRewardLineDetailed(line,
          name => translateGameRewardNameDetailed(game, name)));
        const output = results.map(entry => entry.output).join("\n");
        const localized = output !== source || results.some(entry => entry.localized) ||
          lines.some(line => rewardLines.has(ns.api.normalize(line)));
        if (!localized) return original.apply(this, args);

        const bounds = [730, 26, true];
        const previous = ns.state.activeRichReward;
        ns.state.activeRichReward = { source, output, bounds, localized };
        try {
          const result = original.apply(this, args);
          const name = game.consts?.components?.dialog_text_frame?.message;
          const label = name && this._layouter?.getText(name);
          if (label?.textStyles) ns.api.fitRenderedRichText(label, bounds);
          return result;
        } finally {
          ns.state.activeRichReward = previous;
        }
      });
  }
  function translatePlayLog(source) {
    return source.split("\n").map(ns.api.translateRichSource).join("\n");
  }

  function isPlayLogLocalized(source) {
    return ns.api.hasTemplateOutput(source) ||
      source.split("\n").some(line => ns.api.translateRichSourceDetailed(line).localized);
  }

  function installPlayLog(game) {
    const type = game?.scenedata?.SceneStage?.PlayLogWindow;
    ns.patchProto(type, "AddPlayLog", "stage:play-log", (original) => function (...args) {
      const field = this.logTextWindow;
      if (field && !ns.getMeta(field).scope) markScopedText(field, translatePlayLog, undefined, undefined, undefined, isPlayLogLocalized);
      return original.apply(this, args);
    });
  }

  Object.assign(ns.api, { getMissionEntry, installPlayLog, translateGameRewardNameDetailed, translateGameRewardName, translateRewardLineDetailed, translateRewardLine, installClaimText, markScopedText, installMissionText, installItemGetAll });
})();
