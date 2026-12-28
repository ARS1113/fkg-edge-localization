(() => {
  "use strict";
  const ns = window.__FKG_L10N__;

  function installAbilityLayout(prototype) {
    if (typeof prototype?.addAbilityText !== "function" || ns.hasPatch(prototype, "installAbilityLayout")) return;
    const original = prototype.addAbilityText;
    prototype.addAbilityText = function (field, text, position, ...args) {
      const previous = ns.state.detailWrapWidth;
      const width = this.abilityList?.viewPortWidth;
      if (width > position?.x + 16) ns.state.detailWrapWidth = width - position.x - 16;
      try {
        return original.call(this, field, text, position, ...args);
      } finally {
        ns.state.detailWrapWidth = previous;
      }
    };
    ns.markPatched(prototype, "installAbilityLayout");
  }

  function installAbilityPopup(game) {
    const popup = game.scenedata?.SceneKnight?.KnightAbilityPopUp;
    const fieldName = game.consts?.components?.knight_ability_mouse_over?.Ability;
    if (!fieldName) return;
    ns.patchProto(popup, "showNew", "ability-popup:showNew", (original) => function (character, ...args) {
      const field = this._layouter?.getSprite(fieldName);
      const width = field?.texture?.orig?.width;
      const height = field?.texture?.orig?.height;
      const source = character?.getLeaderSkillDescriptionData?.()?.description1;
      const sourceKey = typeof source === "string" ? ns.api.abilityKey(source) : "";
      const localized = ns.state.catalog && sourceKey &&
        (ns.state.catalog.richEntries.has(sourceKey) ||
          (ns.state.entityReady && ns.api.characterAbilityKeys.has(sourceKey) &&
            source.split("\n").some((line) => ns.state.catalog.richEntries.has(ns.api.abilityKey(line)))));
      if (!localized || !(width > 46) || !(height > 20)) return original.call(this, character, ...args);
      const previous = ns.state.detailWrapWidth;
      // The game places each text row 30 pixels from the panel's left edge.
      ns.state.detailWrapWidth = width - 46;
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
        ns.state.detailWrapWidth = previous;
      }
    });
  }

  function installAbilityWrapping(prototype) {
    if (typeof prototype?.wordWrap !== "function") return;
    const original = prototype.wordWrap;
    prototype.wordWrap = function (value) {
      if (!(ns.getMeta(this).wrapAbility !== undefined)) return original.apply(this, arguments);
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

  function installPartyPreparationNotices(game) {
    const layout = game?.ui?.layout?.Layouter;
    const components = game?.consts?.components?.party_select;
    const util = game?.util?.StringUtil;
    if (!components || typeof util?.convertHtml !== "function") return;
    ns.patchProto(game.scenes?.SceneWorldMapPartyConfirm, "stateLoad", "party-preparation-notices:stateLoad", (original) => function (...args) {
      const result = original.apply(this, args);
      const copy = ns.state.catalog?.generalMenus?.partyPreparationNotices;
      const rows = layout?._layoutJSON?.[this._layouter?._layoutName];
      if (!copy || !rows) return result;
      const fields = Object.values(rows);
      const find = (key) => fields.find(({ name }) => name === components[key]);
      const slot = find("RestrictionsCountry");
      const partyTop = Math.min(find("PartyBg1")?.y ?? Infinity, find("PartyBg2")?.y ?? Infinity);
      if (!slot || !Number.isFinite(partyTop)) return result;

      const notices = [];
      const primary = this.restrictionsCountryDisplayText;
      if (primary?.parent) {
        const dungeon = this.selectedMasterDungeonData;
        if (this.isRestrictionsCountryDungeon()) {
          const name = dungeon.restrictionsCountry.GetName();
          const color = this.getRestrictionsCountryColor().toString(16);
          notices.push([primary, util.substitute(copy.country, color, ns.state.catalog.ui.entries[name] ?? name)]);
        } else if (this.isFlowerWorldPowerDungeon()) {
          const power = game.consts.ConstWorldFlowerPower;
          const type = dungeon.worldFlowerPowerType;
          const name = power.WORLD_FLOWER_POWER_TEXT(type);
          const color = power.GET_WORLD_FLOWER_POWER_COLOR(type).toString(16);
          if (name) notices.push([primary, util.substitute(copy.worldPower, color, ns.state.catalog.ui.entries[name] ?? name)]);
        }
      }
      const organization = this.organizationRestrictionDisplayText;
      if (organization?.parent && organization.text) {
        notices.push([organization, this._isRestrictionStartEnable ? copy.restricted : copy.blocked]);
      }
      if (!notices.length) return result;

      const gap = 6;
      const top = slot.y - 4;
      const height = partyTop - top - 4;
      const width = Math.floor((slot.w + 8 - gap * (notices.length - 1)) / notices.length);
      if (height <= 8 || width <= 8) return result;
      for (const [index, [text, html]] of notices.entries()) {
        const panel = text.parent;
        const icon = panel.children.find((child) => child !== text && child.anchor);
        const multiline = html.includes("\n");
        const style = ns.api.useChineseFont(this.restrictionsCountryText.style.clone());
        style.fontSize = multiline ? 14 : 16;
        style.lineHeight = multiline ? 13 : 18;
        style.textBaseline = "alphabetic";
        style.wordWrap = false;
        const label = ns.api.preserveRichTagMetrics(util.convertHtml(html, style));
        text.styles = label.styles;
        text.text = label.text;
        ns.ensureMeta(text).localizedPopup = true;
        text.dirty = true;

        const pad = 4;
        const verticalPad = multiline ? 2 : pad;
        const iconSize = icon ? Math.min(28, height - 2 * verticalPad) : 0;
        const textX = pad + (iconSize ? iconSize + pad : 0);
        const bounds = text.getLocalBounds();
        const scale = Math.min(1, (width - textX - pad) / bounds.width, (height - 2 * verticalPad) / bounds.height);
        if (!(scale > 0)) continue;
        const panelWidth = Math.min(width, Math.ceil(textX + bounds.width * scale + pad));
        const panelHeight = Math.min(height, Math.ceil(Math.max(iconSize, bounds.height * scale) + 2 * verticalPad));
        text.scale.set(scale);
        text.position.set(textX - bounds.x * scale, (panelHeight - bounds.height * scale) / 2 - bounds.y * scale);
        if (icon) {
          icon.width = icon.height = iconSize;
          icon.position.set(pad + iconSize, panelHeight / 2);
        }
        panel.clear().beginFill(0, 0.6).drawRect(0, 0, panelWidth, panelHeight).endFill();
        panel.position.set(slot.x - 4 + index * (width + gap), top + (height - panelHeight) / 2);
      }
      return result;
    });
  }

  function restoreSkillName(field) {
    if (!field) return;
    const meta = ns.getMeta(field);
    const saved = meta.nativeSkillName;
    if (!saved) return;
    field.style.fontSize = saved.size;
    field.y = saved.y;
    if (field.scale) field.scale.x = saved.scale;
    delete meta.nativeSkillName;
  }

  function resizeSkillName(game, field, baseY) {
    const style = field?.style;
    const source = field?.text;
    if (!style || typeof source !== "string" || !Number.isFinite(baseY)) return;
    const meta = ns.ensureMeta(field);
    meta.skillNameBaseY ??= baseY;
    const skill = meta.skill ??= { bounds: [150, 24, true], title: true, nativeName: true };
    const output = ns.state.fontReady && ns.state.gachaTextMode(field) !== "original" ?
      ns.api.translateBattleSkillField(source, skill) : undefined;
    if (output === undefined || output === source) return;

    meta.nativeSkillName = { size: style.fontSize, y: field.y, scale: field.scale?.x };
    const length = Math.ceil(game.util.Util.GetCharLengthHalfCharacter(output) / 2);
    const size = Math.max(11, 15 - Math.max(0, length - 10));
    const fitStyle = ns.api.useChineseFont(style.clone());
    fitStyle.fontSize = size;
    const width = skill.availableWidth?.() ?? skill.bounds[0];
    const metrics = window.PIXI?.TextMetrics;
    if (metrics?.measureText) {
      const measure = () => metrics.measureText(output, fitStyle, false).maxLineWidth;
      while (fitStyle.fontSize > 11 && measure() > width) fitStyle.fontSize--;
      const measured = measure();
      if (field.scale && measured > width) field.scale.x *= width / measured;
    }
    style.fontSize = fitStyle.fontSize;
    field.y = meta.skillNameBaseY + 15 - fitStyle.fontSize;
  }

  function installSkillNameLayout(game) {
    if (typeof game?.util?.Util?.GetCharLengthHalfCharacter !== "function") return;
    const knight = game.scenedata?.SceneKnight;
    const components = game.consts?.components;
    ns.patchProto(knight?.KnightDetail, "setResizeSkillName", "skill-name:detail", (original) => function (name, ...args) {
      if (name === components?.knight_detail_ref?.SkillsName) {
        const field = this.getText(name);
        restoreSkillName(field);
        // A new preview controller can inherit an already resized title from the previous one.
        const base = field && ns.getMeta(field).skillNameBaseY;
        if (this._skillNamePositionY === -1 && Number.isFinite(base)) {
          field.y = base;
          field.style.fontSize = 15;
        }
      }
      const result = original.call(this, name, ...args);
      if (name === components?.knight_detail_ref?.SkillsName) {
        resizeSkillName(game, this.getText(name), this._skillNamePositionY);
      }
      return result;
    });
    ns.patchProto(knight?.KnightSkillPopUp, "setText", "skill-name:popup", (original) => function (name, ...args) {
      if (name === components?.knight_skill_mouse_over?.SkillsName) restoreSkillName(this._layouter?.getText(name));
      const result = original.call(this, name, ...args);
      if (name === components?.knight_skill_mouse_over?.SkillsName) {
        resizeSkillName(game, this._layouter?.getText(name), this._skillNamePositionY);
      }
      return result;
    });
  }

  function fitLocalizedAbility(label, bounds, literal = false) {
    if (!label?.textStyles) return;
    const meta = ns.ensureMeta(label);
    meta.localizedPopup = true;
    if (literal) meta.literal = true;
    if (!bounds[2]) meta.richWrapWidth = bounds[0] - 4;
    ns.api.fitRenderedRichText(label, bounds);
  }

  function keepOriginalPartyCharacter(row) {
    const master = row._userCharacterData?.Master;
    if (typeof master?.Nickname !== "string") return false;
    const name = ns.api.normalize(master.Nickname);
    if (!ns.api.otherEntityText.has(name) || ns.api.characterText.has(name)) return false;
    const label = master.getDressNameAndRealityText?.();
    return typeof label !== "string" || !ns.api.characterNames.has(ns.api.normalize(label));
  }

  function localizeEquipmentSetRow(row, bounds, title = false) {
    const label = row?.multiStyleText;
    const source = row?.originalText;
    if (!label?.textStyles || typeof source !== "string" || !ns.state.fontReady ||
        ns.state.gachaTextMode() === "original") return false;
    const [, body, count] = /^(.*?)(?:[ \u3000]+\((\d+)個\))?$/u.exec(source.trim()) ?? [];
    const entries = ns.state.catalog?.ui.scopedEntries;
    let translated = entries?.[title ? "equipmentSetTitles" : "equipmentSetEffects"]?.[body];
    if (!translated) return false;

    // Keep the native keyword tag so its color and help link survive localization.
    for (const [, tag, keyword] of label.text.matchAll(/<(id\d+)>([^<>]+)<\/\1>/gu)) {
      const aliases = ns.api.resolveKeywordAliases(keyword);
      const word = [keyword === "無効化" ? "无效化" : ns.api.transform(keyword), ...aliases]
        .find(candidate => candidate && translated.includes(candidate));
      if (word) translated = translated.replace(word, () => `<${tag}>${word}</${tag}>`);
    }
    translated = translated.replace(/【([^】]+)】/gu, "<other>$1</other>");
    const requirement = count && ns.api.template("equipmentSetRequirement", count);
    if (requirement) translated += " " + requirement;
    label.styles = Object.fromEntries(Object.entries(label.textStyles).map(([key, style]) =>
      [key, ns.api.useChineseFont({ ...style })]));
    label.text = source.match(/^[ \u3000]*/u)[0] + translated;
    fitLocalizedAbility(label, bounds, true);
    return true;
  }

  function installPartyAbilityRows(game) {
    const knight = game?.scenedata?.SceneKnight;
    const ability = knight?.KnightPartyDetailAbilityListItemBase;
    const detailField = game?.consts?.components?.knight_party_detail_ability_item?.AbilityDetailText;
    const bounds = [590, 50];
    ns.patchProto(ability, "createAbilityIconList", "party-ability-original", (original) => function (...args) {
      if (!keepOriginalPartyCharacter(this)) return original.apply(this, args);

      // The character tab measures its CharacterDetailText rows during construction.
      const previous = ns.state.activeSkill;
      ns.state.activeSkill = { kind: "ability", original: true };
      try { return original.apply(this, args); }
      finally { ns.state.activeSkill = previous; }
    });
    for (const method of ["getMultiStyleText", "setText"]) {
      ns.patchProto(ability, method, "party-ability", (original) => function (...args) {
        const inPlace = method === "setText";
        const sourceIndex = inPlace ? 1 : 0;
        const source = args[sourceIndex];
        const characterRow = knight.KnightPartyDetailAbilityListItem && this instanceof knight.KnightPartyDetailAbilityListItem;
        const protectedCharacter = characterRow && keepOriginalPartyCharacter(this);
        const translation = !protectedCharacter && ns.api.translatePartyAbilityText(source);
        const field = (translation || protectedCharacter) && this._layouter?.getText(inPlace ? args[0] : detailField);
        if (!field) return original.apply(this, args);

        // setText repeatedly shrinks a source of three lines or more. The translated
        // label can wrap inside its own bounds without entering that loop.
        if (inPlace && translation) args[sourceIndex] = source.replace(/\r?\n/gu, " ");
        const previous = ns.state.activeSkill;
        const active = { kind: "ability", source: args[sourceIndex], translation, bounds, field };
        ns.state.activeSkill = active;
        try {
          const result = original.apply(this, args);
          const label = inPlace ? field.children?.find(child => child.textStyles) : result;
          if (active.localized) fitLocalizedAbility(label, bounds, true);
          else if (protectedCharacter) ns.api.protectText(label);
          return result;
        } finally {
          ns.state.activeSkill = previous;
        }
      });
    }

    const setComponents = game?.consts?.components?.equip_set_effect_popup_v2;
    ns.patchProto(game?.scenedata?.EquipSetEffectPopup2, "spriteSheetComplete", "equipment-set-effect", (original) => function (...args) {
      const result = original.apply(this, args);
      const row = this._frame?.children?.find(child => child.multiStyleText);
      const count = this._layouter?.getSprite(setComponents?.SuffixText1);
      const suffix = this._layouter?.getSprite(setComponents?.SuffixText2);
      if (localizeEquipmentSetRow(row, [290, 28, true], true) && count && suffix) {
        count.x = row.x + row.multiStyleText.width + 5;
        suffix.x = count.x + count.width;
      }
      const details = this._layouter?.getSprite(setComponents?.AbilityFrame);
      for (const detail of details?.children ?? []) {
        localizeEquipmentSetRow(detail, [390, 28, true]);
      }
      return result;
    });

    const setEffect = game?.scenedata?.EquipSetEffectPopup2v2;
    ns.patchProto(setEffect, "spriteSheetComplete", "party-set-effect", (original) => function (...args) {
      const result = original.apply(this, args);
      const row = this._frame?.children?.find(child => child.multiStyleText);
      if (!row) return result;
      const count = this._layouter?.getText(setComponents?.SuffixText1);
      const suffix = this._layouter?.getText(setComponents?.SuffixText2);
      const x = (this._frame.x || 0) + (row.x || 0);
      const available = (this.parent?.texture?.orig?.width ?? bounds[0]) - x -
        (count?.width ?? 0) - (suffix?.width ?? 0) - 12;
      if (localizeEquipmentSetRow(row, [Math.max(40, available), bounds[1], true])) {
        if (count && suffix) {
          count.x = x + row.multiStyleText.width + 6;
          suffix.x = count.x + count.width;
        }
        return result;
      }
      const translation = ns.api.translatePartyAbilityText(row?.originalText);
      if (!translation) return result;

      const label = row.multiStyleText;
      label.styles = {
        ...Object.fromEntries(Object.entries(label.textStyles).map(([key, style]) =>
          [key, ns.api.useChineseFont({ ...style })])),
        setEffect: ns.api.useChineseFont({ ...label.textStyles.default, fill: "#00FF00" }),
      };
      label.text = row.originalText.match(/^[ \u3000]*/u)[0] +
        translation.replace(/【([^】]+)】/gu, "<setEffect>$1</setEffect>");
      fitLocalizedAbility(label, [Math.max(40, available), this.parent?.texture?.orig?.height ?? bounds[1]], true);
      if (count && suffix) {
        count.x = x + label.width + 6;
        suffix.x = count.x + count.width;
      }
      return result;
    });
  }

  function installBattleSkillText(game) {
    installSkillNameLayout(game);
    installPartyAbilityRows(game);
    const panel = game?.scenedata?.SceneBattle?.SkillNamePanel;
    ns.patchSetter(panel?.prototype, "skillName", "battle-skill-title", (original) => function (value) {
      const field = this._textNode;
      if (field && this._panel?.height > 0 && !ns.getMeta(field).skill) {
        ns.ensureMeta(field).skill = {
          nativeName: true,
          bounds: [panel.SKILL_PANEL_DEFAULT_SIZE - panel.TEXT_WIDTH_ADJUSTMENT, this._panel.height, true],
          availableWidth: () => this._panel.width - panel.TEXT_WIDTH_ADJUSTMENT,
        };
      }
      return original.call(this, value);
    });
    const knight = game?.scenedata?.SceneKnight;
    const whale = game?.UIcomponent?.WhaleCruiserOrganizeListItem;
    for (const [type, method, fieldName, bounds, isWhale] of [
      [knight?.KnightPartyDetailSkillEquipListItem, "onLoadCompleteLayout", "SkillDescription", [590, 20, true], false],
      [whale, "onLayoutLoadComplete", "skillDescription", [212, 24], true],
    ]) {
      ns.patchProto(type, method, "rich-battle-row", (original) => function (...args) {
        const previous = ns.state.activeSkill;
        const active = { bounds, whale: isWhale };
        ns.state.activeSkill = active;
        try {
          const result = original.apply(this, args);
          if (active.localized) {
            const field = (this._layouter ?? this).getText?.(fieldName);
            const child = field?.children?.find(text => text.textStyles);
            if (isWhale && child) {
              // Match the native single-line height and baseline against the rate label.
              ns.ensureMeta(child).confirmationLineHeight = Number(child.textStyles?.default?.fontSize) || 13;
              child.y = 4;
            }
            fitLocalizedAbility(child, bounds);
          }
          return result;
        } finally {
          ns.state.activeSkill = previous;
        }
      });
    }
  }

  function installEquipmentStatusPanel(game) {
    const knight = game?.scenedata?.SceneKnight;
    function setEquipmentItem(field, item) {
      if (!field || ns.getMeta(field).equipmentItem === item) return;
      ns.ensureMeta(field).equipmentItem = item;
      field.dirty = true;
    }
    ns.patchProto(knight?.EquipmentStatusPanel, "update", "equipment-status-panel:update", (original) => function (...args) {
      for (const field of [
        this._attackDifferenceCaptionText, this._attackDifferenceSignText, this._attackDifferenceValueText,
        this._defenceDifferenceCaptionText, this._defenceDifferenceSignText, this._defenceDifferenceValueText,
      ]) ns.api.protectText(field);

      const item = this.equipmentData?.thisMasterItemData;
      setEquipmentItem(this._equipmentDescriptionText, item);
      const description = this._equipmentDescriptionText;
      const icon = this._layouter?.getSprite("CharacterIcon");
      if (item && description && icon?.x > description.x + 12) {
        const meta = ns.ensureMeta(description);
        meta.wrapWidth = icon.x - description.x - 12;
        meta.scope = { translate: (source) => ns.api.transform(source)
          .replace(/队伍成员攻击力和防御力提升 ?(?=\d+%)/gu, "队伍成员攻防提升") };
        description.dirty = true;
      }
      return original.apply(this, args);
    });

    ns.patchProto(knight?.EquipmentDetailStatusPanel, "update", "equipment-tooltip:layout", (original) => function (...args) {
      setEquipmentItem(this._equipmentDescriptionText, this.equipmentData?.thisMasterItemData);
      return original.apply(this, args);
    });
    ns.patchMethod(game?.util?.PixiTextUtil, "calcWordWrap", "equipment-description:wrap", (original) => function (field, ...args) {
      const source = field?.text;
      const width = field?.style?.wordWrapWidth;
      const meta = ns.getMeta(field);
      const equipment = meta.equipmentItem || /^\s*\[自身\]攻撃属性追加：/u.test(source ?? "");
      if (equipment && width > 40 && !ns.api.untranslatedExclusiveEquipment(meta.equipmentItem) &&
          ns.api.transformDetailed(source).localized) {
        // The native helper inserts line breaks into the Japanese source.
        // Keep the source intact and wrap the translated description in PIXI.
        ns.ensureMeta(field).wrapWidth = Math.min(meta.wrapWidth ?? width, width);
        field.dirty = true;
        return;
      }
      return original.call(this, field, ...args);
    });

    ns.patchProto(knight?.RightSpace, "setEquipmentItemPopUpDescriptionText", "equipment-tooltip:layout", (original) => function (...args) {
      const field = this.getText("PopUpDescriptionText");
      const item = (this._baseUserEquipData ?? this.localData)?.thisMasterItemData;
      setEquipmentItem(field, item);
      const background = this.layouter?.getNineSlicePlane?.("PopUpDescription");
      if (field && background?.width > 0) {
        const width = background.x + background.width - field.x - 8;
        if (width > 40) ns.ensureMeta(field).wrapWidth = width;
      }
      return original.apply(this, args);
    });

    const previewFields = game?.consts?.components?.equip_evolution_item;
    if (previewFields) {
      for (const scene of [game.scenes?.SceneKnightEquipmentEvolutionConfirm, game.scenes?.SceneEquipmentEvolutionDialog]) {
        for (const [method, after] of [["setBase", false], ["setAfterEquipment", true]]) {
          ns.patchProto(scene, method, "equipment-evolution:preview", (original) => function (...args) {
            const panel = after ? this._afterFlame : this._beforeFlame;
            const field = panel?.getText(previewFields.EquipText);
            const meta = field && ns.ensureMeta(field);
            if (after && field?.style) {
              // The native preview increases lineHeight after every rebuild.
              meta.equipmentPreviewLineHeight ??= field.style.lineHeight;
              field.style.lineHeight = meta.equipmentPreviewLineHeight;
            }
            if (meta?.equipmentPowerIcon && meta.equipmentPowerIcon.parent === field) {
              field.removeChild(meta.equipmentPowerIcon);
              meta.equipmentPowerIcon.destroy();
              delete meta.equipmentPowerIcon;
            }
            const base = this._baseEquip?.thisMasterItemData;
            const items = game.masterdata?.MasterData?.Instance?.MasterItemList;
            const item = after ? items?.GetEquipItemData?.(base?.EvolveEquipmentId) : base;
            setEquipmentItem(field, item);
            setEquipmentItem(panel?.getText(previewFields.EquipName), item);
            const result = original.apply(this, args);
            // Native slice(0, indexOf("※")) drops the final character when
            // there is no footnote. Restore only a known, translatable field.
            const full = item?.MasterEquipDescription;
            if (field && full?.trim() && !full.includes("※") &&
                ns.state.entityReady && !ns.api.untranslatedExclusiveEquipment(item) &&
                ns.api.transform(full) !== full) {
              const truncated = full.slice(0, -1);
              const wfpMatch = /\r?\n[ \u3000]*\[自身\]攻撃属性追加：/u.exec(field.text);
              const head = wfpMatch ? field.text.slice(0, wfpMatch.index) : field.text;
              const tail = wfpMatch ? field.text.slice(wfpMatch.index) : "";
              if (head === truncated || (head && ns.api.compact(head) === ns.api.compact(truncated))) {
                field.text = full + tail;
              }
            }
            if (meta && after && item?.WorldFlowerPowerType > 0) {
              meta.equipmentPowerIcon = field.children?.[0];
              field.dirty = true;
            }
            return result;
          });
        }
      }
    }

    ns.patchMethod(knight?.KnightAbilityPopUp, "addAbilityText", "equipment-effect:character-detail", (original) =>
      function (container, ...args) {
        const height = original.call(this, container, ...args);
        const field = container?.children?.findLast((child) => child.text?.trimStart?.().startsWith("[自身]攻撃属性追加：") &&
          child.text.includes("\nHP+"));
        if (!field) return height;
        const width = ns.state.detailWrapWidth ?? (505 - field.x);
        if (width > 40) {
          const title = container.children.find((child) => child.text?.includes?.("━━━━━━━━　装備による効果　━━━━━━━━"));
          if (title) {
            ns.ensureMeta(title).centerToSource = true;
            title.dirty = true;
          }
          const originalHeight = field.height;
          const meta = ns.ensureMeta(field);
          meta.wrapWidth = width;
          // Keep the original inset of the first line under the heading.
          meta.scope = { translate: (source) => {
            const output = ns.api.transform(source);
            return output === source ? source : output.trimEnd().replace(/^ (?=\[自身\])/u, "\u2002");
          } };
          field.dirty = true;
          return height + field.height - originalHeight;
        }
        return height;
      });
  }

  function installCharacterRoleDialog(game) {
    ns.patchProto(game?.scenes?.SceneDialogCharacterRoleConfig, "initLayout", "character-role-dialog:initLayout", (original) => function (...args) {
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
      if (!title || (ns.getMeta(title).statTitle !== undefined) || !/\s*[:：]$/u.test(title.text)) continue;
      const colon = new pixi.Text(separator, hp.style);
      colon.anchor.x = 0.5;
      colon.x = separatorX - title.x;
      ns.api.protectText(colon);
      if (title !== hp) ns.ensureMeta(title).statTitle = true;
      title.text = title.text.replace(/\s*[:：]$/u, "");
      title.addChild(colon);
    }
  }

  function installCharacterStatTitles(game, pixi) {
    if (!pixi?.Text) return;
    ns.patchProto(game?.scenedata?.SceneKnight?.RightSpace, "onLayouterComplete", "character-stat-titles:onLayouterComplete", (original) => {
      return function (...args) {
        const result = original.apply(this, args);
        const layouter = this.layouter;
        if (!layouter) return result;
        const name = layouter.getLayoutName();
        if (name === game.consts.layouts.knight_right_charinfo) {
          alignCharacterStatTitles(layouter, pixi);

        }
        return result;
      };
    });
  }
  Object.assign(ns.api, { installAbilityLayout, installAbilityPopup, installAbilityWrapping, installPartyPreparationNotices, installBattleSkillText, installEquipmentStatusPanel, installCharacterRoleDialog, installCharacterStatTitles });
})();
