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
      if (field && ns.clearMeta(field, "localizedPopup")) {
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
      const template = ns.api.isTemplateOutput(source);
      let output = template ? source : active ? active(source) : meta.popupTranslator?.(source);
      if (output === undefined && worldLayouts.has(meta.ownerLayout)) {
        const match = /^([^\n]+?)\n探索力[:：]([\d,]+)(?: \(国家ボーナス \+([\d,]+)\))?[ \u3000]*$/u.exec(source);
        if (match) output = match[3] === undefined ?
          ns.api.template("worldSearchPower", match[1], match[2]) : ns.api.template("worldSearchPowerBonus", ...match.slice(1));
      }
      output ??= ns.api.translateRichSource(source);
      const localized = ns.state.fontReady && ns.state.gachaTextMode(this) !== "original" &&
        (template || output !== source && ns.api.numbers(output) === ns.api.numbers(source) && ns.api.sameTags(source, output));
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
