(() => {
  "use strict";
  const ns = window.__FKG_L10N__;

  function translateNavigationHelp(source) {
    // Several menus insert Japanese line breaks before opening the balloon.
    const key = ns.api.compact(source);
    const known = ns.state.catalog.ui.navigationHelpEntries.get(key);
    if (known !== undefined) return known;
    for (const [prefix, suffix, template] of ns.state.catalog.ui.navigationHelpTemplates) {
      if (!key.startsWith(prefix) || !key.endsWith(suffix) || key.length <= prefix.length + suffix.length) continue;
      const name = key.slice(prefix.length, key.length - suffix.length);
      if (name === "{0}") return template.replace("「{0}」", "兑换道具");
      const translated = ns.api.getItemTranslation(name) ?? ns.state.catalog.ui.normalizedEntries.get(ns.api.compact(name.normalize("NFKC")));
      const label = typeof translated === "string" && ns.api.numbers(name) === ns.api.numbers(translated) &&
        ns.api.sameTags(name, translated) ? translated : name;
      return template.replace("{0}", () => label);
    }
    return undefined;
  }

  function installNavigationHelp(game) {
    const balloon = game?.UIcomponent?.Navigation?.NavigationBalloon;
    const bounds = [280, 67, false]; // Text area of the native navi_balloon layout.
    ns.patchProto(balloon, "startAnimation", "navigation-help:startAnimation", (original) => function (source, ...args) {
      const field = this.balloonText;
      const output = ns.state.catalog && typeof source === "string" && field ? translateNavigationHelp(source) : undefined;
      if (field && ns.getMeta(field).localizedPopup !== undefined) {
        ns.clearMeta(field, "localizedPopup");
        ns.clearMeta(field, "bounds");
        field.dirty = true;
      }
      if (output !== undefined) {
        ns.ensureMeta(field).localizedPopup = true;
        ns.ensureMeta(field).bounds = bounds;
        field.dirty = true;
      }
      return original.call(this, output ?? source, ...args);
    });
  }


  function safePopupTranslation(source, output) {
    return typeof output === "string" && ns.api.numbers(output) === ns.api.numbers(source) &&
      ns.api.sameTags(source, output) ? output : source;
  }

  function translateWorldRewardText(source, allowUiEntry = false) {
    const key = ns.api.normalize(source);
    if (!key) return source;
    const { character, ui } = ns.state.catalog;
    const output = ns.api.getItemTranslation(key) ?? character.entries[key] ??
      ns.api.getFlowerMemoryText(key) ?? ns.api.translateEquipmentDescription(key) ??
      (allowUiEntry && Object.hasOwn(ui.entries, key) ? ui.entries[key] : undefined);
    return source.replace(key, () => safePopupTranslation(key, output));
  }

  function translateWorldSearchPopup(source, isResult) {
    if (ns.api.tags(source).length) return undefined;
    const power = /^([^\r\n]+)\r?\n探索力[:：]([\d,]+)(?: \(国家ボーナス \+([\d,]+)\))?[ \u3000]*$/u.exec(source);
    if (power && !isResult) {
      const [, name, total, bonus] = power;
      const { character } = ns.state.catalog;
      const label = character.nameLabels.get(ns.api.compact(name.normalize("NFKC")));
      const title = safePopupTranslation(name, label);
      return bonus === undefined ? ns.api.template("worldSearchPower", title, total) :
        ns.api.template("worldSearchPowerBonus", title, total, bonus);
    }

    const reward = isResult ? /^([^\r\n]+)\r?\n([\s\S]*)$/u.exec(source) :
      /^([^\r\n]+?)[ \u3000]+所持数[:：][ \u3000]*([\d,]+)[ \u3000]*\r?\n([\s\S]*)$/u.exec(source);
    if (!reward) return undefined;
    const name = reward[1];
    const title = translateWorldRewardText(name);
    const description = reward[isResult ? 2 : 3];
    // A shared description is not enough to identify an otherwise untranslated item.
    const body = title === name ? description : translateWorldRewardText(description, true);
    if (isResult) return title === name && body === description ? source : title + "\n" + body;
    return ns.api.template("worldSearchOwnedReward", title, reward[2], body);
  }

  // World and pack popups already have translators. Override only protected equipment.
  function bindItemPopup(game, target, method, key, owner, getId, mode) {
    ns.patchMethod(target, method, key, original => function (...args) {
      const popup = owner(this);
      const id = Number(getId(this, ...args));
      const item = Number.isSafeInteger(id) && id > 0 && game.masterdata?.MasterData?.Instance?.MasterItemList?.Get?.(id);
      if (!popup || !item?.strName || !ns.state.entityReady) return original.apply(this, args);
      const keep = ns.api.untranslatedExclusiveEquipment(item);
      if (!keep && mode !== "mini") return original.apply(this, args);
      const translations = ns.api.rewardPopupTranslations;
      const previous = translations.get(popup);
      translations.set(popup, source => {
        if (!mode) return source;
        const name = item.strName;
        if (!source.startsWith(name)) return keep ? source : previous?.(source);
        const match = /^  所持数:([\d,]+)\n([\s\S]*)$/u.exec(source.slice(name.length));
        if (!match) return keep ? source : previous?.(source);
        const title = keep ? name :
          safePopupTranslation(name, ns.api.getItemTranslation(name) ?? ns.api.transform(name));
        const body = title === name ? match[2] : safePopupTranslation(match[2], ns.api.transform(match[2]));
        return ns.api.template("worldSearchOwnedReward", title, match[1], body);
      });
      try {
        return original.apply(this, args);
      } finally {
        if (previous) translations.set(popup, previous);
        else translations.delete(popup);
      }
    });
  }

  function installPopups(game) {
    // The present box passes only a name and description to setContent.
    // Keep the row ID for this dispatch only, even when a listener throws.
    ns.patchProto(game?.scenes?.ScenePresentBox, "onLayouterComplete", "present-popup:owner", original =>
      function (...args) {
        const result = original.apply(this, args);
        const scene = this;
        ns.patchMethod(this._listView?.eventIconMouseOver, "dispatch", "present-popup:dispatch", dispatch =>
          function (event, ...rest) {
            const popup = scene._itemPopup;
            if (!popup) return dispatch.call(this, event, ...rest);
            const meta = ns.ensureMeta(popup);
            const previous = meta.presentItemId;
            meta.presentItemId = event?.valueAny?.listParameter?.iconTextureMasterItemID;
            try {
              return dispatch.call(this, event, ...rest);
            } finally {
              meta.presentItemId = previous;
            }
          });
        return result;
      });
    const popupOf = scene => scene.itemPopup;
    bindItemPopup(game, game?.display?.ItemMiniPopup?.prototype, "onMouseOverEvent",
      "item-popup:owner", popupOf, (_, event) => event?.currentTarget?.name, "mini");
    bindItemPopup(game, game?.scenes?.SceneDialogWorldSearchResult?.prototype, "onMouseOverEvent",
      "world-result:owner", popupOf, (scene, event) =>
        scene.itemIconList?.[Number.parseInt(event?.currentTarget?.name)]?.loadedMasterItemId);
    bindItemPopup(game, game?.scenes?.SceneDialogItempackDetails?.prototype, "displayItemPopup",
      "itempack:owner", popupOf, (_, event, itemId) => itemId);
    ns.patchProto(game?.scenes?.SceneWorldSearchDialog, "setPopupEvent", "world-popup:owner", original =>
      function (...args) {
        const result = original.apply(this, args);
        bindItemPopup(game, this.itemList?.eventIconMouseOver, "dispatch", "world-popup:dispatch",
          () => this.itemPopup, (_, event) => event?.valueAny?.displayObject?.loadedMasterItemId, "owned");
        return result;
      });
    const type = game?.scenedata?.CommonMiniPopup;
    ns.patchMethod(type, "create", "popup-owner", (original) => function (parent, ...args) {
      const popup = original.call(this, parent, ...args);
      if (popup) ns.ensureMeta(popup).ownerLayout = parent?._layoutName;
      return popup;
    });
    const worldLayouts = new Set(Object.entries(game?.consts?.layouts ?? {})
      .filter(([name]) => /^(?:dialog_)?world_search_/u.test(name)).map(([, id]) => id));
    ns.patchProto(type, "setContent", "popup-content", (original) => function (source, ...args) {
      if (!ns.state.catalog || !this._isLayoutComplete || !this.content || typeof source !== "string") {
        return original.call(this, source, ...args);
      }
      const meta = ns.ensureMeta(this);
      const active = ns.api.rewardPopupTranslations.get(this);
      const field = this.content;
      const exactTemplate = ns.api.isTemplateOutput(source);
      const template = exactTemplate || ns.api.hasTemplateOutput(source);
      let output = exactTemplate ? source : active ? active(source) : meta.popupTranslator?.(source);
      if (meta.ownerLayout != null && meta.ownerLayout === game.consts?.layouts?.present_box &&
          ns.api.exclusivePresentSources.has(source)) {
        // Identical text can belong to both a translated and an unknown owner.
        const item = meta.presentItemId == null ? undefined :
          game.masterdata?.MasterData?.Instance?.MasterItemList?.Get?.(meta.presentItemId);
        if (!item || ns.api.presentItemSource(item) !== source || ns.api.untranslatedExclusiveEquipment(item)) {
          output = source;
        }
      }
      if (output === undefined && worldLayouts.has(meta.ownerLayout)) {
        output = translateWorldSearchPopup(source, meta.ownerLayout === game.consts.layouts.dialog_world_search_result);
      }
      const richResult = output === undefined ? ns.api.translateRichSourceDetailed(source) : undefined;
      output ??= richResult.output;
      const localized = ns.state.fontReady && ns.state.gachaTextMode(this) !== "original" &&
        (template || Boolean(richResult?.localized) ||
          (output !== source && ns.api.numbers(output) === ns.api.numbers(source) && ns.api.sameTags(source, output)));
      const label = ns.ensureMeta(field);
      if (label.localizedPopup !== (localized || undefined)) field.dirty = true;
      if (localized) label.localizedPopup = true;
      else delete label.localizedPopup;
      label.literal = true;

      const result = original.call(this, localized ? output : source, ...args);
      if (localized && this.window) {
        const fontSize = Number(field.style.fontSize);
        // The native popup can add line breaks in long phrases before assigning content.
        const lineCount = field.text.split("\n").length;
        const height = Math.max(86, this._defaultHeight + (lineCount - 2) * (fontSize + 1));
        this.window.width = Math.max(this.window.width, Math.ceil(field.x + field.width + 6));
        this.window.height = Math.max(this.window.height, lineCount > 2 ? height : this._defaultHeight, Math.ceil(field.y + field.height + 6));
      }
      return result;
    });
  }
  Object.assign(ns.api, { installNavigationHelp, installPopups });
})();
