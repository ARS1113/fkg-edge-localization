(() => {
  "use strict";
  const ns = window.__FKG_L10N__;

  function installGraphicPreview(prototype) {
    if (typeof prototype?.onLoadComplete !== "function" || ns.hasPatch(prototype, "installGraphicPreview")) return;
    const original = prototype.onLoadComplete;
    prototype.onLoadComplete = function (...args) {
      const result = original.apply(this, args);
      for (const name of ["chara_name", "text"]) {
        const field = this._layout?.getText?.(name);
        if (!field) continue;
        ns.ensureMeta(field).graphicPreview = name;
        if (field._textField) {
          ns.ensureMeta(field._textField).graphicPreview = name;
          field.Rendering();
        } else {
          field.dirty = true;
        }
      }
      return result;
    };
    ns.markPatched(prototype, "installGraphicPreview");
  }

  function installFairyTextMetrics(type) {
    const usesChineseFont = field => ns.state.fontReady &&
      (field.font === ns.api.chineseFont || field.font === ns.api.chineseFont.slice(1, -1));

    ns.patchProto(type, "applyStyle", "fairy-text:baseline", (original) => function (...args) {
      const result = original.apply(this, args);
      const style = this.$textField?.style;
      if (style && usesChineseFont(this)) {
        // renderNow updates minHeight and auto-size after applyStyle has finished.
        style.lineHeight = this.fontSize + 4 + style.strokeThickness;
        style.textBaseline = "middle";
      }
      return result;
    });

    ns.patchProto(type, "renderNow", "fairy-text:font-metrics", (original) => function (...args) {
      const style = this.$style;
      if (!usesChineseFont(this) || this.$bitmapFont || !style?.clone) return original.apply(this, args);
      const originalStyle = style.clone();
      originalStyle.fontFamily = "migmix1M";
      return ns.api.withOriginalFontMetrics(originalStyle, style, () => original.apply(this, args));
    });
  }

  function installTexturePadding(prototype) {
    if (!prototype || ns.hasPatch(prototype, "paddingPatched")) return;
    if (Object.hasOwn(prototype, "getDropShadowPadding")) {
      const original = prototype.getDropShadowPadding;
      prototype.getDropShadowPadding = function (...args) {
        return original.apply(this, args) + (ns.getMeta(this).padding?.rich ?? 0);
      };
    }
    if (Object.hasOwn(prototype, "internalUpdateFrame")) {
      const original = prototype.internalUpdateFrame;
      prototype.internalUpdateFrame = function (...args) {
        const result = original.apply(this, args);
        const padding = ns.getMeta(this).padding;
        const texture = this._texture;
        if (!padding || !texture?.trim) return result;

        // FairyGUI recrops the padded texture to the logical control size.
        const frame = texture.frame;
        const { baseTexture, trim } = texture;
        frame.width = trim.width = Math.min(baseTexture.width - frame.x, frame.width + 2 * padding.extra);
        const glyphOverhang = Math.min(padding.overhang, Math.max(0, texture.orig.height - this._height));
        frame.height = trim.height = Math.min(baseTexture.height - frame.y,
          frame.height + 2 * padding.extra + glyphOverhang);
        trim.x = trim.y = -padding.total;
        texture.frame = frame;
        return result;
      };
    }
    ns.markPatched(prototype, "paddingPatched");
  }

  // MouseOverText attaches to the scene only after measuring the popup. Match
  // the live popup and the complete native item string, never a gacha label.
  function gachaItemText(owner, source) {
    const game = ns.state.gachaScopeGame;
    if (game?.ui?.layout?.MouseOverText?._mouseOverText !== owner) return;
    const name = source.split(/\r?\n/u, 1)[0];
    const master = game.masterdata?.MasterData?.Instance;
    const item = master?.MasterItemList?.DataList?.find(row => row.strName === name &&
      (source === name || (row.Description && source === name + "\r\n(" + row.Description + ")")));
    if (!item || ns.api.untranslatedExclusiveEquipment(item)) return;
    // Character rewards share the item tooltip but use the character catalog.
    // Do not substitute a character name inside a pool title or promotion.
    // Enhancement materials also have character rows, but no character profile.
    let title = ns.api.getItemTranslation(name);
    if (!title) {
      const character = master.MasterCharacterList?.DataList?.find(row =>
        row.ItemID === item.iMasterItemID && row.Fullname === name);
      if (character) title = ns.api.getCharacterProfile(character)?.displayName;
    }
    if (!title || title === name || !ns.api.sameTags(name, title) || ns.api.numbers(name) !== ns.api.numbers(title)) return;
    if (source === name) return title;
    const body = item.Description;
    const zh = ns.api.getItemTranslation(body);
    const description = zh && ns.api.sameTags(body, zh) && ns.api.numbers(body) === ns.api.numbers(zh) ? zh : body;
    return title + "\r\n(" + description + ")";
  }

  function installAutoFit(prototype, anchors) {
    if (!prototype || ns.hasPatch(prototype, "installAutoFit") || typeof prototype.autoFitFontSize !== "function") return;
    const original = prototype.autoFitFontSize;
    prototype.autoFitFontSize = function (...args) {
      const field = this._textField;
      const source = this._text;
      if (field) ns.ensureMeta(field).fitted = { owner: this, source, revision: ns.state.revision };
      if ((ns.getMeta(this).literal !== undefined)) ns.api.protectText(this);
      const gachaMode = ns.state.gachaTextMode(this);
      if (!ns.state.catalog || !ns.state.fontReady ||
          (ns.getMeta(field).literal !== undefined) || !field?._style?.clone || typeof source !== "string" || !source.trim()) {
        return original.apply(this, args);
      }
      const itemText = gachaMode === "original" ? gachaItemText(this, source) : undefined;
      if (gachaMode === "original" && !itemText) return original.apply(this, args);
      const meta = ns.getMeta(this);
      const preview = ns.state.catalog?.ui.graphicPreview?.[meta.graphicPreview];
      const scope = meta.scope;
      const scopedOutput = scope?.translate(source);
      const result = itemText ? { output: itemText, localized: true } :
        preview !== undefined ? { output: preview, localized: true } : scope ?
        { output: scopedOutput, localized: scopedOutput !== source || scope.isLocalized?.(source, scopedOutput) } :
        ns.api.transformDetailed(source, false, false, false, gachaMode ?? null);
      const output = result.output;
      if (!result.localized && !ns.api.hasTemplateOutput(source)) return original.apply(this, args);

      // AutoCenteringText measures the child before assigning its anchor offsets.
      const originalStyle = field._style;
      const layoutStyle = ns.api.useChineseFont(originalStyle.clone());
      ns.ensureMeta(field).fitting = true;
      field.style = layoutStyle;
      this._text = output;
      try {
        return ns.api.withOriginalFontMetrics(originalStyle, layoutStyle, () => original.apply(this, args));
      } finally {
        // Keep the calculated font size, line height and wrap width for drawing.
        for (const key of ["fontSize", "lineHeight", "wordWrap", "wordWrapWidth", "breakWords"]) {
          originalStyle[key] = layoutStyle[key];
        }
        field.style = originalStyle;
        // The game may insert a line break to keep punctuation off a line start.
        const fitted = field.text;
        ns.ensureMeta(field).fitted = { owner: this, source, output: fitted, revision: ns.state.revision, gachaItem: Boolean(itemText) };
        field.text = source;
        this._text = source;
        ns.clearMeta(field, "fitting");
      }
    };
    ns.patchMethod(prototype, "Rendering", "auto-center:painted-bounds", (original) => function (...args) {
      const field = this._textField;
      const meta = field && ns.getMeta(field);
      if (meta?.autoCenterScale) {
        field.scale.set(...meta.autoCenterScale);
        delete meta.autoCenterScale;
      }
      const result = original.apply(this, args);
      if (!anchors || meta?.fitted?.output === undefined || !field.scale || !(this.width > 0) || !(this.height > 0)) return result;

      field.updateText(false);
      const size = field.texture?.orig;
      if (!size?.width || !size.height) return result;
      const factor = Math.min(1, this.width / field.width, this.height / field.height);
      if (factor >= 1) return result;
      meta.autoCenterScale = [field.scale.x, field.scale.y];
      field.scale.set(field.scale.x * factor, field.scale.y * factor);
      const anchor = this.textBoxAnchor;
      const x = this.width - field.width;
      const y = this.height - field.height;
      field.x = anchor === anchors.TOP_RIGHT || anchor === anchors.BOTTOM_RIGHT ? x :
        anchor === anchors.TOP_LEFT || anchor === anchors.BOTTOM_LEFT || anchor === anchors.CENTER_LEFT ? 0 : x / 2;
      field.y = anchor === anchors.TOP_LEFT || anchor === anchors.TOP_RIGHT ? 0 :
        anchor === anchors.BOTTOM_LEFT || anchor === anchors.BOTTOM_RIGHT ? y : y / 2;
      return result;
    });
    ns.markPatched(prototype, "installAutoFit");
  }

  function setLeadingSpaceOffset(field, meta, offset = 0) {
    const previous = meta.leadingSpaceOffset ?? 0;
    if (offset === previous) return;
    field.pivot.x += previous - offset;
    meta.leadingSpaceOffset = offset;
  }

  function installText(prototype, rich = false) {
    if (!prototype || ns.hasPatch(prototype, "installText") || typeof prototype.updateText !== "function") return;
    const original = prototype.updateText;

    if (rich) {
      ns.patchSetter(prototype, "styles", "converted-rich-font", (setStyles) => function (styles) {
        const source = this._text;
        const result = setStyles.call(this, styles);
        if (ns.api.wasRichTextConverted(source) && this._style?.fontFamily !== ns.api.chineseFont) {
          ns.ensureMeta(this).convertedRichText = source;
        }
        return result;
      });
    }

    if (rich && typeof prototype.getFontString === "function") {
      const getFontString = prototype.getFontString;
      prototype.getFontString = function (style) {
        if (!(ns.getMeta(this).localizedRich !== undefined)) return getFontString.call(this, style);
        const bold = /migmix1M|TekitouPoem/i.test(this._style.fontFamily) ||
          Number(this._style.fontWeight) >= 600;
        return getFontString.call(this, ns.api.useChineseFont(ns.api.cloneTextStyle(style), bold));
      };
      ns.api.installAbilityWrapping(prototype);
    }

    prototype.updateText = function (...args) {
      if (rich && ns.state.activeSkill?.kind === "ability" && ns.state.activeSkill.original) ns.api.protectText(this);
      const meta = ns.ensureMeta(this);
      const previous = meta.rendered;
      const gachaMode = ns.state.gachaTextMode(this);
      const whaleBounds = meta.whaleBounds;
      const literal = (meta.literal !== undefined);
      const scene = meta.story;
      const source = this._text;
      const skillField = meta.skill;
      const skill = !literal && scene === undefined && typeof source === "string" ?
        ns.api.translateBattleSkillField(source, skillField) : undefined;
      const itemPopup = meta.fitted?.gachaItem && meta.fitted.source === source &&
        meta.fitted.owner === ns.state.gachaScopeGame?.ui?.layout?.MouseOverText?._mouseOverText;
      if ((gachaMode === "original" && !itemPopup) ||
          (skillField?.nativeName && (skill === undefined || skill === source)) ||
          (meta.skill && !ns.state.entityReady)
          || (meta.equipmentItem && ns.api.untranslatedExclusiveEquipment(meta.equipmentItem))
          || (meta.entity === 'character' && !ns.api.isExplicitCharacterText(source)) || (literal && !whaleBounds && !meta.localizedPopup)) {
        if (previous?.local) this.dirty = true;
        delete meta.rendered;
        delete meta.padding;
        setLeadingSpaceOffset(this, meta);
        return original.apply(this, args);
      }
      if ((!ns.state.catalog && scene === undefined) || (meta.fitting !== undefined) || typeof source !== "string") {
        setLeadingSpaceOffset(this, meta);
        return original.apply(this, args);
      }

      const style = this._style;
      if (rich && ns.state.detailWrapWidth > 0) meta.richWrapWidth = ns.state.detailWrapWidth;
      if (!source.trim()) {
        delete meta.padding;
        setLeadingSpaceOffset(this, meta);
        return original.apply(this, args);
      }
      const styleId = style?.styleID;
      const scope = meta.scope;
      if (args[0] && previous && previous.source === source && previous.revision === ns.state.revision &&
          previous.gachaMode === gachaMode && previous.fontReady === ns.state.fontReady &&
          previous.style === style && previous.styleId === styleId && !this.dirty) {
        return;
      }
      let fitted = meta.fitted;
      if (fitted?.source === source && fitted.revision !== ns.state.revision && fitted.owner._text === source) {
        fitted.owner.Rendering();
        fitted = meta.fitted;
      }
      const ability = rich && !literal && scene === undefined ? ns.api.translateRichText(source, this.textStyles) : source;
      const skinText = meta.skin;
      const skin = skinText?.source === source ? skinText.translate(ns.state.catalog?.ui.skinShop, source) : undefined;
      const bounds = scope?.bounds ?? (skill !== undefined ? skillField.bounds : whaleBounds) ?? meta.bounds;
      const exactTemplate = ns.api.isTemplateOutput(source);
      const template = exactTemplate || ns.api.hasTemplateOutput(source);
      const fittedOutput = fitted?.source === source ? fitted.output : undefined;
      let output;
      let matchedLocal = false;
      if (literal || scene !== undefined) {
        output = source;
      } else if (exactTemplate) {
        output = fittedOutput ?? source;
      } else if (ability !== source) {
        output = ability;
        matchedLocal = true;
      } else if (scope) {
        output = fittedOutput ?? scope.translate(source);
        matchedLocal = output !== source || Boolean(scope.isLocalized?.(source, output));
      } else if (meta.menuCaption === source) {
        output = source;
        matchedLocal = true;
      } else if (skill !== undefined) {
        output = skill;
        matchedLocal = output !== source;
      } else if (skin !== undefined) {
        output = skin;
        matchedLocal = output !== source;
      } else if (whaleBounds) {
        const whaleResult = ns.api.translateWhaleTextDetailed(source);
        output = whaleResult.output;
        matchedLocal = whaleResult.localized;
      } else if (fittedOutput !== undefined) {
        output = fittedOutput;
        matchedLocal = true;
      } else if (ns.state.catalog?.ui.graphicPreview?.[meta.graphicPreview] !== undefined) {
        output = ns.state.catalog.ui.graphicPreview[meta.graphicPreview];
        matchedLocal = true;
      } else {
        const transformed = ns.api.transformDetailed(source, false, (meta.bookProfile !== undefined), meta.garden === true, gachaMode ?? null);
        output = transformed.output;
        matchedLocal = transformed.localized;
      }
      if (typeof output !== 'string' || (bounds && !output.trim())) {
        output = source;
        matchedLocal = false;
      }
      const convertedFont = scene === undefined && !literal &&
        ((rich && this.textStyles?.default?.fontFamily === ns.api.chineseFont) ||
          ns.api.usesConvertedFont(style, source) || meta.convertedRichText === source);
      const local = ns.state.fontReady !== false && (convertedFont || template || matchedLocal ||
        output !== source || scene === true || meta.localizedPopup === true);
      if (previous?.output !== output || previous?.local !== local || previous?.style !== style ||
          previous?.styleId !== styleId) this.dirty = true;
      meta.rendered = { source, output, local, revision: ns.state.revision, gachaMode, fontReady: ns.state.fontReady, style, styleId };

      if (meta.titleScale && this.scale) {
        this.scale.x = meta.titleScale[0];
        this.scale.y = meta.titleScale[1];
        delete meta.titleScale;
      }
      // convertHtml already localized the body. The native icon overlaps the first
      // three spaces, so measure and draw these runs before enabling localizedRich.
      const indentStyle = rich && this.textStyles?.battleIndent;
      if (indentStyle || !local || !style?.clone || ns.state.fontReady === false) {
        delete meta.padding;
        setLeadingSpaceOffset(this, meta);
        if (indentStyle && window.PIXI?.TextStyle) {
          // The battle converter already localized the spans. Keep the native baseline when drawing them.
          return ns.api.withOriginalFontMetrics(new window.PIXI.TextStyle(indentStyle), style, () => original.apply(this, args));
        }
        return original.apply(this, args);
      }
      if (meta.clampedTitle && output !== source && this._width > 0 && this.scale) {
        // PIXI keeps an assigned width when the texture changes, stretching the new glyphs.
        this._width = 0;
        this.scale.x = Math.sign(this.scale.x || 1) * Math.abs(this.scale.y);
      }
      const chineseStyle = local ? ns.api.useChineseFont(style.clone(), scene) : style.clone();
      if (meta.baseFontSize > 0) chineseStyle.fontSize = meta.baseFontSize;
      if (scope?.fontSize) {
        chineseStyle.fontSize = scope.fontSize;
        chineseStyle.lineHeight = scope.fontSize + 3;
      }
      if (scene === undefined && !rich && !fitted) ns.api.restoreMenuWrap(source, output, style, chineseStyle);
      const descriptionWidth = meta.confirmationWrapWidth ?? meta.wrapWidth;
      if (descriptionWidth !== undefined) {
        chineseStyle.wordWrap = true;
        chineseStyle.breakWords = true;
        chineseStyle.wordWrapWidth = descriptionWidth;
      }
      const metrics = window.PIXI?.TextMetrics;
      if (local && meta.equipmentItem && descriptionWidth > 0 && metrics?.measureText && !rich) {
        output = output.split("\n").map((line) => {
          const width = metrics.measureText(line, chineseStyle, false).maxLineWidth;
          if (width <= descriptionWidth - (chineseStyle.strokeThickness || 0)) return line;
          // Break at effect clauses, keeping the value with its label and percent sign.
          return line.replace(/^(.*?)(?: {2}(?=HP:\+)|(?=发动\[)|(?=攻击力和防御力提升))/u, "$1\n");
        }).join("\n");
      }
      if (skillField?.nativeName && metrics?.measureText) {
        // Native layout already sized this field. Only intervene on a measured collision.
        const width = skillField.availableWidth?.() ?? skillField.bounds[0];
        const minimum = whaleBounds ? 1 : 8;
        if (!skillField.title && width > 0) {
          while (chineseStyle.fontSize > minimum) {
            const measured = metrics.measureText(output, chineseStyle, false);
            if ((measured.width ?? measured.maxLineWidth) <= width) break;
            chineseStyle.fontSize--;
          }
        }
      } else if (bounds && !rich) {
        const minimumSize = scope?.minFontSize ?? (skillField?.title ? 11 : whaleBounds ? 8 : 12);
        ns.api.withOriginalFontMetrics(style, chineseStyle, () => ns.api.fitTextInBounds(output, chineseStyle, bounds, minimumSize));
      }
      const fixedWidth = rich && (meta.richWrapWidth ??
        ns.state.catalog?.richEntries.get(ns.api.abilityKey(source))?.[1]);
      if (fixedWidth) {
        chineseStyle.wordWrap = true;
        chineseStyle.breakWords = true;
        chineseStyle.wordWrapWidth = meta.confirmationWrapWidth ??
          (style.wordWrapWidth > 0 ? Math.min(style.wordWrapWidth, fixedWidth) : fixedWidth);
        meta.wrapAbility = true;
      }
      if (rich && meta.confirmationWrapWidth !== undefined) meta.wrapAbility = true;
      if (rich && meta.confirmationLineHeight > 0) {
        const sample = this.textStyles?.default ?? chineseStyle;
        const fontString = typeof this.getFontString === "function" ? this.getFontString(sample) : chineseStyle.toFontString();
        const font = window.PIXI?.TextMetrics?.measureFont(fontString);
        if (font?.fontSize) {
          // MultiStyleText adds (this.style.lineHeight - this.style.fontSize) to each line's ascent.
          chineseStyle.lineHeight = chineseStyle.fontSize + meta.confirmationLineHeight - font.fontSize;
        }
      }
      const minimum = Math.max(6, Math.ceil(Number(style.fontSize) / 4) || 0);
      if (rich && typeof this.getDropShadowPadding === "function") {
        // Rich text sizes its canvas from shadow padding even without shadows.
        meta.padding = { rich: minimum };
      } else if (style.trim) {
        // SkillNamePanel centers the visible glyphs using a (0.5, 0.5) anchor.
        delete meta.padding;
        chineseStyle.trim = true;
        chineseStyle.padding = Math.max(Number(style.padding) || 0, minimum);
      } else {
        const originalPadding = Number(style.padding) || 0;
        chineseStyle.trim = false;
        chineseStyle.padding = Math.max(originalPadding, minimum);
        meta.padding = {
          total: chineseStyle.padding,
          extra: chineseStyle.padding - originalPadding,
          overhang: Math.ceil(Number(style.fontSize) / 2) || 6,
        };
      }
      if (meta.centerToSource && metrics?.measureText) {
        const originalWidth = metrics.measureText(source.trimEnd(), style, false).maxLineWidth;
        const localizedWidth = metrics.measureText(output.trimEnd(), chineseStyle, false).maxLineWidth;
        setLeadingSpaceOffset(this, meta, (originalWidth - localizedWidth) / 2);
      } else if (meta.preserveLeadingSpace) {
        const indent = /^ +/u.exec(source)?.[0];
        const translatedIndent = /^ +/u.exec(output)?.[0] ?? "";
        const originalWidth = indent && metrics?.measureText(indent, style, false)?.maxLineWidth;
        const translatedWidth = translatedIndent ? metrics?.measureText(translatedIndent, chineseStyle, false)?.maxLineWidth : 0;
        // The icon has its own position. Restore the text's original inset in local coordinates.
        setLeadingSpaceOffset(this, meta, Number.isFinite(originalWidth - translatedWidth) ? originalWidth - translatedWidth : 0);
      }
      if (rich) meta.localizedRich = true;
      this._text = output;
      this._style = chineseStyle;
      try {
        const result = ns.api.withOriginalFontMetrics(style, chineseStyle, () => original.apply(this, args));
        if (meta.clampedTitle && !rich && bounds?.[0] > 0 && this.scale) {
          const renderedWidth = this.texture?.orig?.width ?? 0;
          if (renderedWidth > bounds[0]) {
            const factor = bounds[0] / renderedWidth;
            meta.titleScale = [this.scale.x, this.scale.y];
            this.scale.x *= factor;
            this.scale.y *= factor;
          }
        }
        return result;
      } finally {
        this._text = source;
        this._style = style;
        this.localStyleID = styleId;
        if (rich) delete meta.localizedRich;
        delete meta.wrapAbility;
      }
    };
    ns.markPatched(prototype, "installText");
  }
  function fitRenderedRichText(label, bounds) {
    label.dirty = true;
    label.updateText(false);
    const size = label.texture?.orig;
    if (size?.width > 0 && size.height > 0) {
      const pad = Math.min(ns.getMeta(label).padding?.rich ?? 0, Math.max(0, (size.height - 8) / 2));
      const logicalHeight = Math.max(1, size.height - 2 * pad);
      label.scale.set(Math.min(1, (bounds[0] - 1) / size.width, bounds[1] / logicalHeight));
    }
  }

  Object.assign(ns.api, { installGraphicPreview, installTexturePadding, installAutoFit, installText, fitRenderedRichText, installFairyTextMetrics });
})();
