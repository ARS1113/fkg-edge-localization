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

  function translateWorldRewardText(source) {
    const key = ns.api.normalize(source);
    if (!key) return source;
    const { character } = ns.state.catalog;
    const output = ns.api.getItemTranslation(key) ?? character.entries[key] ?? ns.api.getFlowerMemoryText(key);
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
    const body = title === name ? description : translateWorldRewardText(description);
    if (isResult) return title === name && body === description ? source : title + "\n" + body;
    return ns.api.template("worldSearchOwnedReward", title, reward[2], body);
  }

  function installPopups(game) {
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
      if (output === undefined && worldLayouts.has(meta.ownerLayout)) {
        output = translateWorldSearchPopup(source, meta.ownerLayout === game.consts.layouts.dialog_world_search_result);
      }
      const richResult = output === undefined ? ns.api.translateRichSourceDetailed(source) : undefined;
      output ??= richResult.output;
      const normalizedSource = ns.api.normalize(source);
      const identicalLocalized = output === source && ns.api.isChineseDisplay(output) &&
        (Boolean(richResult?.localized) ||
          (meta.popupTranslator && Object.hasOwn(ns.state.catalog.ui.leaderCard?.titles ?? {}, normalizedSource)) ||
          (active && ns.api.getItemTranslation(normalizedSource) === normalizedSource));
      const localized = ns.state.fontReady && ns.state.gachaTextMode(this) !== "original" &&
        (template || Boolean(richResult?.localized) || identicalLocalized ||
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
