(() => {
  "use strict";
  const ns = window.__FKG_L10N__;

  function installMenuBuilder(factory, type, localizeDialog) {
    if (!factory || type == null) return;
    const builders = factory.addButtonFunctionMap;
    const build = builders?.[type];
    if (typeof build !== "function" || ns.hasPatch(build, "installMenuBuilder")) return;
    const localized = function (dialog) {
      if (ns.state.gachaTextMode() === undefined) localizeDialog(dialog);
      return build.call(this, dialog);
    };
    ns.markPatched(localized, "installMenuBuilder");
    builders[type] = localized;
  }

  function styleMenuText(style) {
    ns.api.useChineseFont(style, true);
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

  function localizeCaption(field, width) {
    // Keep native metrics and the original TextStyle for the layout pass.
    const style = ns.api.useChineseFont(field.style.clone());
    if (width > 0) fitMenuText(field.text, style, width);
    if (style.fontSize !== field.style.fontSize) field.style.fontSize = style.fontSize;
    ns.ensureMeta(field).menuCaption = field.text;
    field.dirty = true;
  }

  function menuCaption(textUtil, label, size = textUtil.sortButtonSize) {
    const style = textUtil.getDefalutTextStyle(18);
    style.stroke = 0x000002;
    style.strokeThickness = 2;

    const caption = new window.PIXI.Text(label, style);
    textUtil.textCentering(caption, size);
    localizeCaption(caption, size.x);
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
        if (typeof label !== "string" || label === text?.text) {
          if (text && label === text.text) ns.api.protectText(text);
          return addButton.call(this, texture, id, row, text);
        }
        if (text) {
          text.text = label;
          localizeCaption(text, textUtil.sortButtonSize.x);
          return addButton.call(this, texture, id, row, text);
        }
        return addButton.call(this, "sort/sort_off.png", id, row, menuCaption(textUtil, label));
      };
    });

    installMenuBuilder(scene.FilterDialogFactory, scene.FILTER_DIALOG_TYPE?.[filterType], (dialog) => {
      const addTitle = dialog.addFilterTitle;
      const addButton = dialog.addFilterButton;
      dialog.addFilterTitle = function (texture, group, text) {
        const label = labels.filterTitles?.[text];
        const result = addTitle.call(this, texture, group, typeof label === "string" ? label : text);
        if (typeof label === "string") {
          const title = this._filterContainer[group]?.children.find((child) => child instanceof pixi.Text);
          if (title && label === text) ns.api.protectText(title);
          else if (title) localizeCaption(title);
        }
        return result;
      };
      dialog.addFilterButton = function (texture, group, row, id, column, message) {
        // Each position has a stock blank skin with normal and selected states.
        const skin = /^(filter_(?:left|center|right)_)(.+)$/u.exec(texture);
        const imageLabel = message == null && skin ?
          labels.filterOptions?.[filterIds?.[id]] ?? labels.filterTextures?.[skin[2]] : undefined;
        const label = imageLabel ?? labels.filterLabels?.[message];
        if (typeof label !== "string") return addButton.call(this, texture, group, row, id, column, message);
        const result = addButton.call(this, imageLabel ? skin[1] + "off.png" : texture, group, row, id, column, label);
        const button = this._filterButtonLists[group][row].at(-1);
        const captions = button.nowLayer.children.filter((child) => child instanceof pixi.Text);
        for (const caption of captions) {
          if (label === message) ns.api.protectText(caption);
          else localizeCaption(caption, caption.x * 2);
        }
        if (label !== message && captions.length === 2) {
          const [first, second] = captions;
          const top = first.style.fontSize / 2;
          const bottom = second.style.fontSize / 2;
          if (second.y - first.y < top + bottom || first.y < top || second.y + bottom > this.FILTER_BUTTON_H) {
            const center = this.FILTER_BUTTON_H / 2;
            first.y = center - bottom - 1;
            second.y = center + top + 1;
          }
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
        typeof friend?.createSortText !== "function" || ns.hasPatch(friend, "installGeneralMenus")) return;
    const create = friend.createSortText;
    friend.createSortText = function (text, size) {
      const label = labels.entries?.[text] ?? ns.state.catalog?.ui.entries[text];
      if (typeof label !== "string") return create.call(this, text, size);
      const caption = create.call(this, label, size ?? textUtil.sortButtonSize);
      if (label === text) ns.api.protectText(caption);
      else localizeCaption(caption, (size ?? textUtil.sortButtonSize).x);
      return caption;
    };
    ns.markPatched(friend, "installGeneralMenus");
  }

  function installFormationSort(game, labels) {
    const prototype = game.scenes?.SceneSortDialog?.prototype;
    const textUtil = game.util?.PixiTextUtil;
    if (!labels || !textUtil?.sortButtonSize || !window.PIXI?.Text ||
        typeof prototype?.addSortButton !== "function" || ns.hasPatch(prototype, "installFormationSort")) return;
    const original = prototype.addSortButton;
    prototype.addSortButton = function (texture, id, row, text) {
      const url = this._titleSprite?.texture?.baseTexture?.imageUrl;
      const title = /\/dialog\/title\/(automatic_organization|automatic_equipment)\.png(?:[?#]|$)/u.exec(url)?.[1];
      const label = labels[title]?.[texture];
      if (typeof label !== "string" || text) return original.call(this, texture, id, row, text);
      return original.call(this, "sort/sort_off.png", id, row, menuCaption(textUtil, label));
    };
    ns.markPatched(prototype, "installFormationSort");
  }
  Object.assign(ns.api, { styleMenuText, fitMenuText, installListMenus, installGeneralMenus, installFormationSort });
})();
