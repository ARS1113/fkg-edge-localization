(() => {
  "use strict";
  const ns = window.__FKG_L10N__;

  const convertedTextByStyle = new WeakMap();
  const pendingRichText = new Set();

  function rememberConvertedFont(result, inputStyle) {
    const text = result?.text;
    if (typeof text !== "string" || !text.trim()) return;

    // Some PIXI callers copy the text back into the control that supplied the style.
    if (inputStyle && typeof inputStyle === "object") {
      let texts = convertedTextByStyle.get(inputStyle);
      if (!texts) convertedTextByStyle.set(inputStyle, texts = new Set());
      if (texts.size >= 32) texts.delete(texts.values().next().value);
      texts.add(text);
    }
    if (!result.hasHtmlTag) return;

    // A few rich-text callers supply a different style set within the same call stack.
    if (!pendingRichText.size) queueMicrotask(() => pendingRichText.clear());
    pendingRichText.add(text);
  }

  function usesConvertedFont(style, text) {
    return convertedTextByStyle.get(style)?.has(text) ?? false;
  }

  function wasRichTextConverted(text) {
    return pendingRichText.has(text);
  }

  function translateRichEntry(value, styles, keepHighlights) {
    const source = ns.api.abilityKey(value);
    const output = ns.state.catalog.richEntries.get(source)?.[0];
    if (!output || ns.api.numbers(source) !== ns.api.numbers(output)) return undefined;
    if (keepHighlights) return output;

    // Keep the original generated keyword identifiers for the game's popups.
    const highlights = new Map();
    for (const [, tag, word] of value.matchAll(/<([A-Za-z][\w-]*)>([^<>]+)<\/\1>/gu)) {
      if (tag === "other" || !Object.hasOwn(styles ?? {}, tag)) continue;
      for (const translation of ns.state.catalog.character.keywords?.[ns.api.abilityKey(word)] ?? []) {
        highlights.set(translation, tag);
      }
    }
    return output.replace(/【([^】]+)】/gu, (_, word) => {
      const tag = highlights.get(word) ?? (Object.hasOwn(styles ?? {}, "other") ? "other" : null);
      return tag ? `<${tag}>${word}</${tag}>` : word;
    });
  }

  function translateKeywordHelp(value, styles) {
    const catalog = ns.state.catalog;
    const output = catalog.keywordHelp?.get(ns.api.abilityKey(value));
    if (!output || ns.api.numbers(value) !== ns.api.numbers(output)) return undefined;
    const tags = new Map();
    for (const [, tag, word] of value.matchAll(/<(id\d+)>([^<>]+)<\/\1>/gu)) {
      if (!Object.hasOwn(styles, tag)) continue;
      const aliases = catalog.character.keywords[ns.api.abilityKey(word)] ?? [];
      for (const label of [...aliases, catalog.ui.entries[word], catalog.character.entries[word], word]) {
        if (label && output.includes(label)) tags.set(label, tag);
      }
    }
    const labels = [...tags.keys()].sort((a, b) => b.length - a.length).map(label =>
      label.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"));
    const pattern = new RegExp([...labels, "【[^】]+】", "\\d+(?:\\.\\d+)?(?:%|倍|次|名|人)?", "敌方全体", "敌方单体", "自身"].join("|"), "gu");
    return output.replace(pattern, token => {
      const word = token.replace(/[【】]/gu, "");
      const tag = tags.get(word) ?? (Object.hasOwn(styles, "other") ? "other" : undefined);
      return tag ? `<${tag}>${word}</${tag}>` : word;
    });
  }

  function translateRichText(value, styles, keepHighlights = false) {
    if (styles && !keepHighlights && /<(?:id\d+|other)>/u.test(value)) {
      const help = translateKeywordHelp(value, styles);
      if (help !== undefined) return help;
    }
    const translated = translateRichEntry(value, styles, keepHighlights);
    if (translated !== undefined) return translated;
    if (value.includes("\n")) {
      const lines = value.split("\n");
      const translatedLines = lines.map((line) => line.trim() ? translateRichEntry(line, styles, keepHighlights) : line);
      if (translatedLines.every((line) => line !== undefined)) return translatedLines.join("\n");
    }
    const tagged = /^(\s*)<([A-Za-z][\w-]*)>([^<>]+)<\/\2>(\s*)$/u.exec(value);
    if (tagged && Object.hasOwn(styles ?? {}, tagged[2])) {
      const text = ns.api.getFlowerMemoryText(ns.api.normalize(tagged[3]));
      if (text && ns.api.numbers(tagged[3]) === ns.api.numbers(text)) {
        return tagged[1] + "<" + tagged[2] + ">" + text + "</" + tagged[2] + ">" + tagged[4];
      }
    }
    return value;
  }

  function translatePartyAbilityText(value) {
    if (!ns.state.catalog || !ns.state.fontReady || typeof value !== "string" ||
        ns.state.gachaTextMode() === "original") return undefined;
    const source = ns.api.normalize(value);
    if (!source || ns.api.untranslatedSkinText.has(ns.api.skinTextKey(source)) ||
        (ns.api.otherEntityText.has(source) && !ns.api.characterText.has(source))) return undefined;

    const rich = translateRichText(source, undefined, true);
    if (rich !== source) return rich;
    const output = ns.api.getFlowerMemoryText(source) ?? ns.api.translateEnchantAbility(source);
    if (!output || output === source || !ns.api.sameTags(source, output) ||
        ns.api.numbers(source) !== ns.api.numbers(output)) return undefined;
    // These dictionaries use plain text. Mark their numeric highlights for the ability renderer.
    return output.replace(/[+＋]?[0-9０-９]+(?:[.．][0-9０-９]+)?[%％]?/gu, "【$&】");
  }

  function preserveRichTagMetrics(label) {
    for (const [key, tag] of Object.entries(label.styles)) {
      // MultiStyleText reads public tag properties when drawing each span.
      label.styles[key] = { ...tag, fill: tag.fill, fontFamily: tag.fontFamily, fontSize: tag.fontSize,
        fontWeight: tag.fontWeight, lineHeight: tag.lineHeight };
    }
    return label;
  }

  function installRichItemMessages(util) {
    ns.patchMethod(util, "makeHTMLTextColor", "rich-highlight", (original) => function (source, pattern, ...args) {
      const active = ns.state.activeSkill;
      if (!active || !ns.state.catalog || ns.state.gachaTextMode() === 'original' || typeof source !== 'string') return original.call(this, source, pattern, ...args);
      if (active.kind === "ability") {
        if (!active.translation || source !== active.source) return original.call(this, source, pattern, ...args);
        const marked = active.translation;
        active.output = marked.replace(/[【】]/gu, "");
        active.html = original.call(this, marked, /(?<=【)[^】]+(?=】)/gu, ...args).replace(/[【】]/gu, "");
        return active.html;
      }
      const output = ns.api.translateBattleSkillDescription(source) ?? (active.whale ? ns.api.translateWhaleText(source) : source);
      if (output === source) return original.call(this, source, pattern, ...args);
      active.output = output;
      return original.call(this, output, /[+＋]?[0-9０-９]+(?:[.．][0-9０-９]+)?(?:[％%]|倍)?|敌方单体|敌方全体|单体|全体|最大|每回合|[倍名个次]/gu, ...args);
    });
    ns.patchMethod(util, "convertHtml", "rich-html", (original) => function (source, style, ...args) {
      const mode = ns.state.gachaTextMode();
      const activeReward = ns.state.activeRichReward;
      const reward = ns.state.fontReady !== false && activeReward && typeof source === "string" &&
        ns.api.normalize(activeReward.source) === ns.api.normalize(source) ? activeReward : undefined;
      const activeArchive = ns.state.archiveBody;
      const archive = activeArchive && !activeArchive.used && activeArchive.source === source ? activeArchive.output : undefined;
      if (archive !== undefined) activeArchive.used = true;
      const active = ns.state.activeSkill;
      const skill = active?.kind === "ability" && active.html !== source ? undefined : active?.output;
      if (skill) active.output = undefined;
      const battleScope = ns.state.battleRich;
      const localizedBattle = mode === "original" || !ns.state.catalog ? undefined : battleScope?.translate(source);
      const battle = typeof localizedBattle === "string" && ns.api.sameTags(source, localizedBattle) &&
        ns.api.numbers(source) === ns.api.numbers(localizedBattle) ? localizedBattle : undefined;
      const gachaOutput = mode === "local" && typeof source === "string" ? ns.api.translateGachaText(ns.api.normalize(source)) : undefined;
      const richResult = mode === "original" || archive !== undefined || battle !== undefined ||
        reward?.output !== undefined || gachaOutput !== undefined || skill ?
        undefined : translateRichSourceDetailed(source);
      const output = mode === "original" ? source :
        archive ?? battle ?? reward?.output ?? gachaOutput ?? (skill ? source : richResult.output);
      const localized = battle !== undefined || output !== source || Boolean(skill) ||
        Boolean(richResult?.localized) || (gachaOutput !== undefined && ns.api.isChineseDisplay(gachaOutput)) ||
        ns.api.hasTemplateOutput(source) || reward?.localized === true;
      const fitted = skill && style?.clone ? ns.api.useChineseFont(style.clone()) : style;
      if (skill && fitted !== style) ns.api.fitTextInBounds(skill, fitted, active.bounds, 8);
      const rich = original.call(this, output, fitted, ...args);
      if (mode !== 'original' && localized && rich?.styles && ns.state.fontReady !== false) {
        if (output !== source && typeof source === "string" &&
            source.startsWith('<FONT SIZE="20"></FONT><TEXTFORMAT ') &&
            source.includes("個 売却しますか？<br><br><br><br><br>")) {
          // Noto's taller empty lines push the PC material balance into the separate gold rows.
          rich.text = rich.text.replace(/\n{5}(?!\n)/u, "\n\n\n");
        }
        const originalStyle = rich.styles.default;
        for (const [key, tagStyle] of Object.entries(rich.styles)) {
          if (tagStyle) rich.styles[key] = ns.api.useChineseFont(tagStyle.clone?.() ?? { ...tagStyle });
        }
        if (battle !== undefined && battleScope.preserveLeadingSpace && originalStyle) {
          // The native battle cell places its icon over the initial default-style spaces.
          const indent = /^<default>( +)<\/default>/u.exec(rich.text);
          if (indent) {
            rich.styles.battleIndent = originalStyle;
            rich.text = "<battleIndent>" + indent[1] + "</battleIndent>" + rich.text.slice(indent[0].length);
          }
        }
        preserveRichTagMetrics(rich);
        if (reward?.bounds) ns.api.fitRichRewardText(rich, reward.bounds);
        if (skill) active.localized = true;
      }
      if (mode !== 'original' && localized) rememberConvertedFont(rich, style);
      return rich;
    });
  }

  function translateRichItemMessage(source) {
    if (!ns.state.catalog || typeof source !== "string" || !source.includes("<")) return undefined;
    return ns.api.translatePattern(ns.api.normalize(source), ns.state.catalog.ui.compiledItemRichPatterns) ?? ns.api.translateGardenConfirmation(source);
  }

  function translateRichSourceDetailed(source) {
    const unchanged = { output: source, localized: false };
    if (!ns.state.catalog || typeof source !== "string" || ns.state.gachaTextMode() === "original") return unchanged;
    const clean = ns.api.normalize(source);
    if (ns.api.otherEntityText.has(clean) && !ns.api.characterText.has(clean) ||
        ns.api.battleSkillDescriptions.has(clean) || ns.api.untranslatedSkinText.has(ns.api.skinTextKey(clean))) return unchanged;
    const rich = ns.state.catalog.ui.htmlEntries?.[clean] ?? ns.api.translatePattern(clean, ns.state.catalog.ui.compiledHtmlPatterns) ??
      translateRichItemMessage(source);
    if (typeof rich === "string" && ns.api.numbers(source) === ns.api.numbers(rich) && ns.api.sameTags(source, rich)) {
      return { output: rich, localized: rich !== source || ns.api.isChineseDisplay(ns.api.stripTags(rich)) };
    }
    if (ns.api.tags(source).length || ns.api.isTemplateOutput(source)) return unchanged;
    return ns.api.transformDetailed(source, false);
  }

  function translateRichSource(source) {
    return translateRichSourceDetailed(source).output;
  }
  Object.assign(ns.api, { translateRichText, preserveRichTagMetrics, installRichItemMessages, translateRichItemMessage, translateRichSourceDetailed, translateRichSource,
    usesConvertedFont, wasRichTextConverted, translatePartyAbilityText });
})();
