(() => {
  "use strict";
  const ns = window.__FKG_L10N__;

  function splitRichMessageRows(text) {
    let openTag = "";
    return text.split("\n").map((line) => {
      const initial = openTag;
      for (const [, closing, name] of line.matchAll(/<(\/?)(default|style_\d+)>/gu)) {
        openTag = closing ? "" : name;
      }
      if (!ns.api.stripTags(line).trim()) return "";
      const trimmed = line.replace(/^((?:<[^<>]+>)*)[ \u3000]+/u, "$1");
      return (initial ? `<${initial}>` : "") + trimmed + (openTag ? `</${openTag}>` : "");
    }).filter(Boolean);
  }

  const confirmationGap = 8;

  const confirmationPaper = { left: 168, right: 967, top: 156, bottom: 432 };

  const miniConfirmationPaper = { left: 170, right: 967, top: 181, bottom: 338 };

  function exchangePaperBounds(frame, compact) {
    const top = frame.y + (compact ? 57 : 56);
    return { left: frame.x + 34, right: frame.right - 34, top, bottom: top + 276 };
  }

  function confirmationBounds(field, layer = field) {
    const bounds = field.getLocalBounds().clone();
    const texture = field.anchor && field.texture;
    if (texture?.trim) {
      const { orig, trim } = texture;
      const x = trim.x - field.anchor.x * orig.width;
      const y = trim.y - field.anchor.y * orig.height;
      bounds.enlarge(new window.PIXI.Rectangle(x, y, trim.width, trim.height));
    }
    if (layer === field) return bounds;
    const start = layer.toLocal({ x: bounds.x, y: bounds.y }, field);
    const end = layer.toLocal({ x: bounds.right, y: bounds.bottom }, field);
    return new window.PIXI.Rectangle(Math.min(start.x, end.x), Math.min(start.y, end.y),
      Math.abs(end.x - start.x), Math.abs(end.y - start.y));
  }

  function confirmationButtonBounds(button, layer, width, height) {
    if (!button?.visible || !button.parent) return undefined;
    const bounds = confirmationBounds(button, layer);
    const sprite = button.getButtonSprite?.();
    if (sprite?.parent) bounds.enlarge(confirmationBounds(sprite, layer));
    const parameter = button._componentParameter;
    const start = layer.toLocal({ x: 0, y: 0 }, button);
    const end = layer.toLocal({ x: parameter?.textureW || width, y: parameter?.textureH || height }, button);
    bounds.enlarge(new window.PIXI.Rectangle(start.x, start.y, end.x - start.x, end.y - start.y));
    // The native button can move its image down four pixels when pressed.
    bounds.height += 4;
    return bounds;
  }

  function confirmationFooterTop(buttons, layer, fallback, panelTop = -Infinity) {
    let top = fallback;
    for (const button of buttons) {
      const bounds = confirmationButtonBounds(button, layer, 150, 50);
      if (bounds && bounds.y > panelTop) top = Math.min(top, bounds.y);
    }
    return top;
  }

  function placeConfirmationRows(rows, center, top, bottom, width, layer, includePadding = true) {
    if (!(bottom > top && width > 0) || !rows.length) return;
    const gap = 3;
    const capacity = bottom - top - gap * (rows.length - 1);
    const measureBounds = includePadding ? (field) => confirmationBounds(field) : (field) => field.getLocalBounds().clone();
    const bounds = rows.map(measureBounds);
    const scaledHeight = (row) => row.height * Math.min(1, width / row.width);
    let height = bounds.reduce((sum, row) => sum + scaledHeight(row), 0);
    for (const [index, field] of rows.entries()) {
      const row = bounds[index];
      if ((!field.textStyles && !field.style?.wordWrap) || width <= 16 || row.width <= width * 1.18 ||
          capacity - height + scaledHeight(row) < row.height) continue;
      const meta = ns.ensureMeta(field);
      const wrapWidthKey = field.textStyles ? 'richWrapWidth' : 'wrapWidth';
      const previousWidth = meta[wrapWidthKey];
      const previousStyleWidth = field.style.wordWrapWidth;
      field.style.wordWrapWidth = width - 8;
      meta[wrapWidthKey] = width - 8;
      field.dirty = true;
      const wrapped = measureBounds(field);
      const wrappedHeight = height - scaledHeight(row) + scaledHeight(wrapped);
      const oldScale = Math.min(1, width / row.width) * Math.min(1, capacity / height);
      const newScale = Math.min(1, width / wrapped.width) * Math.min(1, capacity / wrappedHeight);
      if (wrappedHeight <= capacity || (newScale > oldScale * 1.1 && capacity / wrappedHeight >= 0.72)) {
        bounds[index] = wrapped;
        height = wrappedHeight;
      } else {
        if (previousWidth === undefined) delete meta[wrapWidthKey];
        else meta[wrapWidthKey] = previousWidth;
        field.style.wordWrapWidth = previousStyleWidth;
        field.dirty = true;
      }
    }
    const verticalScale = Math.min(1, capacity / height);
    if (!(verticalScale > 0)) return;
    let y = top + (bottom - top - height * verticalScale - gap * (rows.length - 1)) / 2;
    for (const [index, field] of rows.entries()) {
      const row = bounds[index];
      const scale = Math.min(1, width / row.width) * verticalScale;
      field.scale.set(scale);
      const position = { x: center - (row.x + row.width / 2) * scale, y: y - row.y * scale };
      const local = layer && field.parent !== layer ? field.parent.toLocal(position, layer) : position;
      field.position.set(local.x, local.y);
      y += row.height * scale + gap;
    }
  }

  function confirmationDigitCount(sources, limit = 0) {
    return Math.max(String(limit).length, ...sources.flatMap((source) =>
      (ns.api.stripTags(source).match(/[\d０-９]+(?:[,，][\d０-９]{3})*/gu) ?? []).map((number) => number.length)));
  }

  function reserveConfirmationText(source, digits) {
    return source.replace(/<[^<>]+>|[\d０-９]+(?:[,，][\d０-９]{3})*/gu, (part) =>
      part.startsWith("<") ? part : "8".repeat(Math.max(digits, part.length)));
  }

  function prepareConfirmationRow(field) {
    field.anchor.set(0);
    field.style.align = "left";
    field.style.wordWrap = false;
    ns.clearMeta(field, "richWrapWidth");
    ns.clearMeta(field, "wrapWidth");
    if (!(ns.getMeta(field).localizedPopup !== undefined)) {
      ns.ensureMeta(field).localizedPopup = true;
      field.dirty = true;
    }
  }

  function planConfirmationRows(rows, center, top, bottom, width, digits, layer) {
    if (!rows.length || !(bottom > top && width > 0)) return () => {};
    const gap = 3;
    const available = bottom - top - gap * (rows.length - 1);
    if (available <= 0) return () => {};
    const measureRowBounds = (field) => {
      const bounds = confirmationBounds(field);
      const pad = Math.min(ns.getMeta(field).padding?.rich ?? 0, Math.max(0, (bounds.height - 8) / 2));
      if (pad > 0) {
        bounds.y += pad;
        bounds.height -= 2 * pad;
      }
      return bounds;
    };
    const reserved = rows.map((field) => {
      prepareConfirmationRow(field);
      const source = field.text;
      field.text = reserveConfirmationText(source, digits);
      const bounds = measureRowBounds(field);
      field.text = source;
      return { bounds, scale: Math.min(1, width / bounds.width) };
    });
    const height = reserved.reduce((sum, { bounds, scale }) => sum + bounds.height * scale, 0);
    const verticalScale = Math.min(1, available / height);
    let y = top + (available - height * verticalScale) / 2;
    const slots = reserved.map(({ bounds, scale: widthScale }) => {
      const scale = widthScale * verticalScale;
      const slot = { x: center - (bounds.x + bounds.width / 2) * scale, y: y - bounds.y * scale,
        top: y, bottom: y + bounds.height * scale, scale };
      y = slot.bottom + gap;
      return slot;
    });
    const left = center - width / 2;
    const right = center + width / 2;

    // Subsequent source values use the original anchor. Fit an unexpected wider value inside its row.
    return (fields) => {
      for (const [index, field] of fields.entries()) {
        const slot = slots[index];
        if (!slot) continue;
        prepareConfirmationRow(field);
        const bounds = measureRowBounds(field);
        const scale = Math.min(slot.scale,
          bounds.x < 0 ? (slot.x - left) / -bounds.x : Infinity,
          bounds.right > 0 ? (right - slot.x) / bounds.right : Infinity,
          bounds.y < 0 ? (slot.y - slot.top) / -bounds.y : Infinity,
          bounds.bottom > 0 ? (slot.bottom - slot.y) / bounds.bottom : Infinity);
        if (!(scale > 0)) continue;
        const position = layer && field.parent !== layer ? field.parent.toLocal(slot, layer) : slot;
        field.scale.set(scale);
        field.position.set(position.x, position.y);
      }
    };
  }

  function fitShopConfirmation(field, width, height) {
    if (!field || !(width > 0 && height > 0)) return;
    const bounds = confirmationBounds(field);
    const pad = Math.min(Number(field.style?.padding) || 0, Math.max(0, (bounds.height - 8) / 2));
    const logicalHeight = Math.max(1, bounds.height - 2 * pad);
    const scale = Math.min(1, width / bounds.width, height / logicalHeight);
    if (scale > 0) field.scale.set(scale);
  }

  function placeUtilityText(field, left, top, width, height, align = "center") {
    if (!field?.style || !field.anchor || height <= 0) return;
    ns.api.styleMenuText(field.style);
    field.style.align = align;
    field.style.wordWrap = false;
    field.anchor.set(align === "right" ? 1 : align === "left" ? 0 : 0.5, 0.5);
    field.position.set(left + width * field.anchor.x, top + height / 2);
    fitShopConfirmation(field, width, height);
  }

  function fitConfirmationText(label, bounds, source, wrap = false) {
    if (!label || !label.scale || !(bounds?.[0] > 4) || !(bounds[1] > 4)) return false;
    const meta = ns.ensureMeta(label);
    if (meta.confirmationScale) {
      label.scale.set(...meta.confirmationScale);
      delete meta.confirmationScale;
    }
    if (meta.confirmationWrapWidth !== undefined) {
      delete meta.confirmationWrapWidth;
      label.dirty = true;
    }
    if (!ns.state.fontReady || ns.state.gachaTextMode(label) === "original" ||
        typeof source !== "string" || !source.trim()) return false;

    label.updateText(false);
    if (!ns.getMeta(label).rendered?.local && label.textStyles?.default?.fontFamily !== ns.api.chineseFont &&
        !ns.api.hasTemplateOutput(source) && !ns.api.translateRichSourceDetailed(source).localized) return false;

    const [width, height] = bounds;
    const size = label.texture?.orig;
    if (!size?.width || !size.height) return false;
    const [x, y] = [label.scale.x, label.scale.y];
    const widthLimit = (width - 4) / Math.abs(x);
    const heightLimit = (height - 4) / Math.abs(y);
    const scaleToFit = (textureSize) => Math.min(1, widthLimit / textureSize.width, heightLimit / textureSize.height);
    let factor = scaleToFit(size);
    if (wrap && size.width > widthLimit && widthLimit > 16) {
      // Measure the actual styled output at the native size before shrinking a paragraph.
      meta.confirmationWrapWidth = widthLimit - 12;
      label.dirty = true;
      label.updateText(false);
      const wrapped = scaleToFit(label.texture.orig);
      if (wrapped >= factor) factor = wrapped;
      else {
        delete meta.confirmationWrapWidth;
        label.dirty = true;
        label.updateText(false);
      }
    }
    if (factor < 1) {
      meta.confirmationScale = [x, y];
      label.scale.set(x * factor, y * factor);
    }
    return true;
  }

  function fitRichRewardText(rich, bounds) {
    const pixi = window.PIXI;
    if (!pixi?.TextStyle) return;
    const styles = Object.values(rich.styles).filter(Boolean);
    const size = Math.max(20, ...styles.map((style) => Number(style.fontSize) || 0));
    const measure = ns.api.useChineseFont(new pixi.TextStyle({
      fontSize: size, fontWeight: "700", lineHeight: size + 4,
    }), true);
    ns.api.fitTextInBounds(ns.api.stripTags(rich.text), measure, bounds);
    if (measure.fontSize === size) return;
    for (const style of styles) {
      if (Number(style.fontSize) > measure.fontSize) style.fontSize = measure.fontSize;
      if (Number(style.lineHeight) > measure.lineHeight) style.lineHeight = measure.lineHeight;
    }
  }
  Object.assign(ns.api, { splitRichMessageRows, confirmationGap, confirmationPaper, miniConfirmationPaper, exchangePaperBounds, confirmationBounds, confirmationButtonBounds, confirmationFooterTop, placeConfirmationRows, confirmationDigitCount, reserveConfirmationText, planConfirmationRows, fitShopConfirmation, placeUtilityText, fitRichRewardText, fitConfirmationText });
})();
