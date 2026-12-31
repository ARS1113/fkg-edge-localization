(() => {
  "use strict";
  const ns = window.__FKG_L10N__;

  let fontMetrics;

  let activeFontMetrics;

  function cloneTextStyle(style) {
    const TextStyle = window.PIXI?.TextStyle;
    if (TextStyle && style instanceof TextStyle) return style.clone();
    if (TextStyle && style && (Object.hasOwn(style, "_fontSize") || Object.hasOwn(style, "_fontFamily"))) {
      return new TextStyle(style);
    }
    return typeof style?.clone === "function" ? style.clone() : { ...style };
  }

  function useChineseFont(style, scene = false) {
    const family = (Array.isArray(style.fontFamily) ? style.fontFamily.join(",") : style.fontFamily) ?? "";
    // The game's font-face named migmix1M is already the Bold file.
    const bold = scene || /migmix1M|TekitouPoem/i.test(family) ||
      style.fontWeight === "bold" || Number(style.fontWeight) >= 600;
    style.fontFamily = ns.api.chineseFont;
    style.fontWeight = bold ? "700" : style.fontWeight;
    return style;
  }

  function installFontMetrics(metrics) {
    if (typeof metrics?.measureFont !== "function" || metrics === fontMetrics) return;
    const measure = metrics.measureFont;
    metrics.measureFont = function (fontString) {
      const match = activeFontMetrics && /^(.*?)([\d.]+)px (.+)$/u.exec(fontString);
      if (match && match[3] === activeFontMetrics.chineseFamily) {
        // Keep the original ascent and line height while Canvas measures
        // widths and draws glyphs using the Chinese font.
        const { prefix, family } = activeFontMetrics;
        return measure.call(this, `${prefix}${match[2]}px ${family}`);
      }
      return measure.call(this, fontString);
    };
    fontMetrics = metrics;
  }

  function withOriginalFontMetrics(originalStyle, chineseStyle, draw) {
    const previous = activeFontMetrics;
    const original = /^(.*?)[\d.]+px (.+)$/u.exec(originalStyle.toFontString?.() ?? "");
    const chinese = /[\d.]+px (.+)$/u.exec(chineseStyle.toFontString?.() ?? "");
    activeFontMetrics = original && chinese &&
      /migmix1M|TekitouPoem/i.test(original[2]) ?
      { prefix: original[1], family: original[2], chineseFamily: chinese[1] } : undefined;
    try {
      return draw();
    } finally {
      activeFontMetrics = previous;
    }
  }

  function restoreMenuWrap(source, output, originalStyle, chineseStyle) {
    if (!source.includes("\n") || output.includes("\n") || ns.api.tags(source).length || chineseStyle.wordWrap) return;
    const metrics = window.PIXI?.TextMetrics;
    if (!metrics?.measureText || !originalStyle.toFontString) return;
    const width = Math.ceil(metrics.measureText(source, originalStyle, false).maxLineWidth);
    if (!(width > 0) || metrics.measureText(output, chineseStyle, false).maxLineWidth <= width) return;
    chineseStyle.wordWrap = true;
    chineseStyle.breakWords = true;
    chineseStyle.wordWrapWidth = width;
  }

  function fitTextInBounds(output, style, bounds, minimumFontSize = 12) {
    const [width, height, singleLine] = bounds;
    const metrics = window.PIXI?.TextMetrics;
    style.wordWrap = !singleLine;
    style.breakWords = !singleLine;
    style.wordWrapWidth = width - 4;
    if (!metrics?.measureText) return;
    const fontSize = Number.parseFloat(style.fontSize);
    if (!(fontSize > 0)) return;
    if (typeof style.fontSize === "string") style.fontSize = fontSize;
    const lineHeight = Number(style.lineHeight);
    const stroke = Number(style.strokeThickness) || 0;
    const checkHeight = !singleLine || output.includes("\n");
    const fits = () => {
      const measured = metrics.measureText(output, style, !singleLine);
      return (!checkHeight || measured.height <= height - 2) && measured.maxLineWidth + stroke <= width - 2;
    };
    if (fits()) return;
    const minimumSize = Math.min(fontSize, minimumFontSize);
    for (let size = fontSize; size >= minimumSize; size--) {
      style.fontSize = size;
      if (lineHeight > 0) style.lineHeight = Math.min(Math.round(lineHeight * size / fontSize), Math.ceil(size * 1.28));
      if (fits()) break;
    }
  }
  Object.assign(ns.api, { cloneTextStyle, useChineseFont, installFontMetrics, withOriginalFontMetrics, restoreMenuWrap, fitTextInBounds });
})();
