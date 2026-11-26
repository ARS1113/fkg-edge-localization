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
      const localized = ns.state.catalog && typeof source === "string" &&
        source.split("\n").some((line) => ns.state.catalog.richEntries.has(ns.api.abilityKey(line)));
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

  function resizeSkillName(game, field, baseY) {
    const style = field?.style;
    const source = field?.text;
    if (!style || typeof source !== "string" || !Number.isFinite(baseY)) return;

    const meta = ns.ensureMeta(field);
    const skill = meta.skill ??= { bounds: [150, 24, true], title: true };
    const output = ns.state.fontReady && ns.state.gachaTextMode(field) !== "original" ?
      ns.api.translateBattleSkillField(source, skill) : undefined;
    const localized = output !== undefined && output !== source;
    const length = Math.ceil(game.util.Util.GetCharLengthHalfCharacter(localized ? output : source) / 2);
    const baseSize = 15;
    const minSize = 11;
    let size = baseSize - Math.max(0, length - 10);
    if (meta.skillNameScale !== undefined) {
      field.scale.x = meta.skillNameScale;
      delete meta.skillNameScale;
    }
    if (localized) {
      size = Math.max(minSize, size);
      const fitStyle = ns.api.useChineseFont(style.clone());
      fitStyle.fontSize = size;
      const [width] = skill.bounds;
      const maxLineWidth = ns.api.withOriginalFontMetrics(style, fitStyle, () => {
        ns.api.fitTextInBounds(output, fitStyle, skill.bounds, minSize);
        return window.PIXI?.TextMetrics?.measureText(output, fitStyle, false).maxLineWidth;
      });
      size = fitStyle.fontSize;
      if (field.scale && maxLineWidth > width - 2) {
        meta.skillNameScale = field.scale.x;
        field.scale.x *= (width - 2) / maxLineWidth;
      }
    }
    style.fontSize = size;
    field.y = baseY + baseSize - size;
  }

  function installSkillNameLayout(game) {
    if (typeof game?.util?.Util?.GetCharLengthHalfCharacter !== "function") return;
    const knight = game.scenedata?.SceneKnight;
    const components = game.consts?.components;
    ns.patchProto(knight?.KnightDetail, "setResizeSkillName", "skill-name:detail", (original) => function (name, ...args) {
      const result = original.call(this, name, ...args);
      if (name === components?.knight_detail_ref?.SkillsName) {
        resizeSkillName(game, this.getText(name), this._skillNamePositionY);
      }
      return result;
    });
    ns.patchProto(knight?.KnightSkillPopUp, "setText", "skill-name:popup", (original) => function (name, ...args) {
      // The popup's original method sizes the old name, then assigns the new one.
      const result = original.call(this, name, ...args);
      if (name === components?.knight_skill_mouse_over?.SkillsName) {
        resizeSkillName(game, this._layouter?.getText(name), this._skillNamePositionY);
      }
      return result;
    });
  }

  function installBattleSkillText(game) {
    installSkillNameLayout(game);
    const panel = game?.scenedata?.SceneBattle?.SkillNamePanel;
    ns.patchSetter(panel?.prototype, "skillName", "battle-skill-title", (original) => function (value) {
      const field = this._textNode;
      if (field && this._panel?.height > 0 && !ns.getMeta(field).skill) {
        const width = panel.SKILL_PANEL_DEFAULT_SIZE - panel.TEXT_WIDTH_ADJUSTMENT;
        ns.ensureMeta(field).skill = { bounds: [width, this._panel.height, true] };
      }
      return original.call(this, value);
    });
    const knight = game?.scenedata?.SceneKnight;
    const whale = game?.UIcomponent?.WhaleCruiserOrganizeListItem;
    for (const [type, method, fieldName, bounds, isWhale] of [
      [knight?.KnightPartyDetailSkillEquipListItem, "onLoadCompleteLayout", "SkillDescription", [590, 20, true], false],
      [knight?.KnightPartyDetailAbilityListItemBase, "onLoadCompleteLayout", "AbilityDetailText", [590, 50], false],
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
            if (child) {
              const meta = ns.ensureMeta(child);
              meta.localizedPopup = true;
              if (!bounds[2]) meta.richWrapWidth = bounds[0] - 4;
              child.dirty = true;
              child.updateText(false);
              const size = child.texture.orig;
              if (size.width > 0 && size.height > 0) child.scale.set(Math.min(1, (bounds[0] - 1) / size.width, bounds[1] / size.height));
            }
          }
          return result;
        } finally {
          ns.state.activeSkill = previous;
        }
      });
    }
  }

  function installEquipmentStatusPanel(game) {
    ns.patchProto(game?.scenedata?.SceneKnight?.EquipmentStatusPanel, "update", "equipment-status-panel:update", (original) => function (...args) {
      for (const field of [
        this._attackDifferenceCaptionText, this._attackDifferenceSignText, this._attackDifferenceValueText,
        this._defenceDifferenceCaptionText, this._defenceDifferenceSignText, this._defenceDifferenceValueText,
      ]) ns.api.protectText(field);

      const result = original.apply(this, args);
      if (!this.equipmentData) return result;
      const description = this._equipmentDescriptionText;
      const icon = this._layouter?.getSprite("CharacterIcon");
      if (description && icon?.x > description.x + 12) {
        ns.ensureMeta(description).wrapWidth = icon.x - description.x - 12;
        description.dirty = true;
      }
      return result;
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
