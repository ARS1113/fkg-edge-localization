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

  const ABILITY_AUTO_HIGHLIGHT_PATTERNS = [
    { kind: "range", pattern: /[+＋]?[0-9]+(?:\.[0-9]+)?[%％]?～[0-9]+(?:\.[0-9]+)?(?:[%％]|倍|人|名|次|个|回合)?/gu },
    { kind: "target", pattern: /敌方全体|敌方单体|敌方[0-9]+名|随机[0-9]+名|敌人数|自身/gu },
    { kind: "number", pattern: /第[0-9]+回合|下一回合|[+＋]?[0-9]+(?:\.[0-9]+)?(?:[%％]|倍|人|名|次|个|回合)/gu },
    { kind: "attribute", pattern: /(?:[斩打突魔][・·])+[斩打突魔](?:属性)?|[斩打突魔]属性/gu },
    { kind: "attribute", pattern: /(?<=[:：])[斩打突魔](?=$|[\]）)，、\s])/gu },
  ];

  function parseMarkedText(marked) {
    const manualSpans = [];
    let plain = "";
    let last = 0;
    for (const match of marked.matchAll(/【([^】]+)】/gu)) {
      plain += marked.slice(last, match.index);
      const start = plain.length;
      plain += match[1];
      manualSpans.push({ start, end: plain.length, text: match[1] });
      last = match.index + match[0].length;
    }
    plain += marked.slice(last);
    return { plain, manualSpans };
  }

  function buildNativeKeywordInfo(source, styles) {
    const primary = new Map();
    const secondary = new Map();
    const entries = [];
    if (typeof source !== "string" || !styles || !ns.state.catalog?.character?.keywords) {
      return { resolve: () => null, entries };
    }

    const add = (map, word, tag) => {
      let set = map.get(word);
      if (!set) map.set(word, set = new Set());
      set.add(tag);
    };

    const seenTag = new Set();
    for (const [, tag, word] of source.matchAll(/<([A-Za-z][\w-]*)>([^<>]+)<\/\1>/gu)) {
      if (tag === "other" || !Object.hasOwn(styles, tag)) continue;
      const aliases = ns.api.resolveKeywordAliases(word);
      if (!aliases.length) continue;
      if (aliases[0]) add(primary, aliases[0], tag);
      for (let i = 1; i < aliases.length; i++) {
        if (aliases[i]) add(secondary, aliases[i], tag);
      }
      if (!seenTag.has(tag)) {
        seenTag.add(tag);
        entries.push({ tag, aliases });
      }
    }

    const resolve = (word) => {
      const p = primary.get(word);
      if (p) return p.size === 1 ? [...p][0] : null;
      const s = secondary.get(word);
      if (s) return s.size === 1 ? [...s][0] : null;
      return null;
    };

    return { resolve, entries };
  }

  function collectSegmentHighlightSpans(source, markedOutput, styles, { enableAuto = false, autoTag = "other" } = {}) {
    const { plain, manualSpans } = parseMarkedText(markedOutput);
    const kwInfo = buildNativeKeywordInfo(source, styles);
    const spans = [];
    const matchedKeywordTags = new Set();
    const occupied = (start, end) => spans.some((s) => start < s.end && end > s.start);

    // Priority 1a & 2: native keyword spans (from 【】) > existing manual 【】 spans
    for (const ms of manualSpans) {
      const kwTag = kwInfo.resolve(ms.text);
      if (kwTag) {
        spans.push({ start: ms.start, end: ms.end, kind: "keyword", tag: kwTag });
        matchedKeywordTags.add(kwTag);
      } else if (autoTag && Object.hasOwn(styles ?? {}, autoTag)) {
        spans.push({ start: ms.start, end: ms.end, kind: "manual", tag: autoTag });
      }
    }

    // Priority 1b: native <idN> keywords that the game auto-tagged without 【】 in JA MasterData
    for (const { tag, aliases } of kwInfo.entries) {
      if (matchedKeywordTags.has(tag)) continue;
      const sortedAliases = [...aliases].sort((a, b) => b.length - a.length);
      for (const alias of sortedAliases) {
        if (!alias || kwInfo.resolve(alias) !== tag) continue;
        let idx = 0;
        let hit = false;
        while ((idx = plain.indexOf(alias, idx)) !== -1) {
          const end = idx + alias.length;
          if (!occupied(idx, end)) {
            spans.push({ start: idx, end, kind: "keyword", tag });
            matchedKeywordTags.add(tag);
            hit = true;
          }
          idx = end;
        }
        if (hit) break;
      }
    }

    // Priority 3: per-logical-line auto-highlighting (matching game's COLOR_PATTERN & '-' skip)
    if (enableAuto && autoTag && Object.hasOwn(styles ?? {}, autoTag)) {
      const sourcePlain = typeof source === "string" ? source.replace(/<\/?[A-Za-z][\w-]*>/gu, "") : "";
      const sourceLines = sourcePlain.split("\n");
      const plainLines = plain.split("\n");
      let lineStart = 0;
      for (let i = 0; i < plainLines.length; i++) {
        const line = plainLines[i];
        const refSource = sourceLines.length === plainLines.length ? sourceLines[i] : (plainLines.length === 1 ? sourcePlain : "");
        if (!line.includes("-") && !refSource.includes("-")) {
          for (const { kind, pattern } of ABILITY_AUTO_HIGHLIGHT_PATTERNS) {
            pattern.lastIndex = 0;
            for (const match of line.matchAll(pattern)) {
              const start = lineStart + match.index;
              const end = start + match[0].length;
              if (end > start && !occupied(start, end)) {
                spans.push({ start, end, kind, tag: autoTag });
              }
            }
          }
        }
        lineStart += line.length + 1;
      }
    }

    spans.sort((a, b) => a.start - b.start);
    return { plain, spans };
  }

  function collectAbilityHighlightSpans(source, markedOutput, styles, options = {}) {
    const normMarked = typeof markedOutput === "string" ? markedOutput.replace(/\r\n?/gu, "\n") : "";
    const normSource = typeof source === "string" ? source.replace(/\r\n?/gu, "\n") : source;
    if (typeof normSource === "string") {
      const sourceLines = normSource.split("\n");
      const markedLines = normMarked.split("\n");
      if (sourceLines.length === markedLines.length && markedLines.length > 1) {
        const plainParts = [];
        const spans = [];
        let offset = 0;
        for (let i = 0; i < markedLines.length; i++) {
          const seg = collectSegmentHighlightSpans(sourceLines[i], markedLines[i], styles, options);
          plainParts.push(seg.plain);
          for (const s of seg.spans) {
            spans.push({ ...s, start: s.start + offset, end: s.end + offset });
          }
          offset += seg.plain.length + 1;
        }
        return { plain: plainParts.join("\n"), spans };
      }
    }
    return collectSegmentHighlightSpans(normSource, normMarked, styles, options);
  }

  function renderAbilityRichText(source, markedOutput, styles) {
    const hasOther = Object.hasOwn(styles ?? {}, "other");
    const { plain, spans } = collectAbilityHighlightSpans(source, markedOutput, styles, {
      enableAuto: hasOther,
      autoTag: hasOther ? "other" : null,
    });
    if (!spans.length) return plain;
    let out = "";
    let cursor = 0;
    for (const span of spans) {
      if (span.start < cursor) continue;
      out += plain.slice(cursor, span.start);
      out += span.tag ? `<${span.tag}>${plain.slice(span.start, span.end)}</${span.tag}>` : plain.slice(span.start, span.end);
      cursor = span.end;
    }
    return out + plain.slice(cursor);
  }

  function renderAbilityMarkedText(source, markedOutput) {
    const { plain, spans } = collectAbilityHighlightSpans(source, markedOutput, { other: {} }, {
      enableAuto: true,
      autoTag: "other",
    });
    if (!spans.length) return plain;
    let out = "";
    let cursor = 0;
    for (const span of spans) {
      if (span.start < cursor) continue;
      out += plain.slice(cursor, span.start);
      out += `【${plain.slice(span.start, span.end)}】`;
      cursor = span.end;
    }
    return out + plain.slice(cursor);
  }

  function translateRichEntry(value, styles, keepHighlights) {
    const source = ns.api.abilityKey(value);
    const output = ns.state.catalog.richEntries.get(source)?.[0];
    if (!output || ns.api.numbers(source) !== ns.api.numbers(output)) return undefined;
    if (keepHighlights) return output;

    return renderAbilityRichText(value, output, styles);
  }

  function translateKeywordHelp(value, styles) {
    const catalog = ns.state.catalog;
    const output = catalog.keywordHelp?.get(ns.api.abilityKey(value));
    if (!output || ns.api.numbers(value) !== ns.api.numbers(output)) return undefined;
    const tags = new Map();
    for (const [, tag, word] of value.matchAll(/<(id\d+)>([^<>]+)<\/\1>/gu)) {
      if (!Object.hasOwn(styles, tag)) continue;
      const aliases = ns.api.resolveKeywordAliases(word);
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
    if (value.includes("\n") && ns.state.entityReady && ns.api.characterAbilityKeys.has(ns.api.abilityKey(value))) {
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
    if (rich !== source) return renderAbilityMarkedText(source, rich);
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

  // Keep the native message for dialog layout and quantity changes. Translate
  // the slots before rendering: a product name can itself contain the particle を.
  // The cache is a fast path only; misses deterministically re-parse from the same
  // itemDialogTemplates source of truth so cache eviction never degrades output.
  const exchangeMessages = new Map();
  const itemDialogMatchers = new Map();

  function renderItemDialog(format, args, text, ui) {
    const { target, productSlot, names } = format;
    return target.replace(/\{(\d+)\}/gu, (slot, index) => {
      const value = args[index];
      if (!value || typeof value !== "string") return value ?? slot;
      if (index === "5" && value === text.EQUIPMENT_REFINE_EXCHANGE_WARNING_MATERIAL) {
        return ui.htmlEntries?.[value] ?? value;
      }
      // Item, material and currency names occupy even slots. Quantities, markup
      // and the two trailing balances always stay literal.
      if (names.includes(+index)) {
        const brPrefix = /^((?:<br\s*\/?>)+)([^<>\r\n]+)$/iu.exec(value);
        const lead = brPrefix ? brPrefix[1] : "";
        const rawName = brPrefix ? brPrefix[2] : value;
        if (!/[<>\r\n]/u.test(rawName)) {
          const translated = +index === productSlot
            ? ns.api.getItemTranslation(rawName) ?? ns.api.transform(rawName)
            : ui.templateArgEntries?.[rawName] ?? ns.api.getItemTranslation(rawName) ?? ns.api.transform(rawName);
          return lead + translated;
        }
      }
      return value;
    });
  }

  function compileItemDialogMatcher(key, jpSource, format, text, ui) {
    const normJp = ns.api.normalize(jpSource);
    const normTarget = ns.api.normalize(format.target);
    const slots = [];
    let brPlaceholder = null;
    let srcForCompile = normJp;
    let tgtForCompile = normTarget;
    if (format.productSlot === 2) {
      const brMatch = /(?:<br>){3,}/u.exec(normJp);
      if (brMatch && normTarget.includes(brMatch[0])) {
        brPlaceholder = "__FKG_BR_RUN__";
        srcForCompile = normJp.replace(brMatch[0], brPlaceholder);
        tgtForCompile = normTarget.replace(brMatch[0], brPlaceholder);
      }
    }
    const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&").replace(/[ \u3000]+/gu, "[ \\u3000]+");
    let pattern = "^";
    let last = 0;
    const tokenRe = /\{(\d+)\}|__FKG_BR_RUN__/gu;
    let m;
    while ((m = tokenRe.exec(srcForCompile)) !== null) {
      pattern += escapeRe(srcForCompile.slice(last, m.index));
      if (m[0] === "__FKG_BR_RUN__") {
        slots.push({ kind: "br" });
        pattern += "((?:<br>){1,9})";
      } else {
        const idx = Number(m[1]);
        slots.push({ kind: "slot", index: idx });
        if (key === "EQUIPMENT_REFINE_EXCHANGE_DIALOG_MESSAGE" && idx === 5) {
          pattern += "((?:<font\\b[^>]*>[^<>]*<\\/font>)?)";
        } else if (format.names.includes(idx)) {
          pattern += "((?:<br\\s*\\/?>)*[^<>\\r\\n]+?)";
        } else {
          pattern += "((?:<font\\b[^>]*>[ \\u3000]*-?[0-9０-９,，.\\s]+[ \\u3000]*<\\/font>|[ \\u3000]*-?[0-9０-９,，.]+))";
        }
      }
      last = m.index + m[0].length;
    }
    pattern += escapeRe(srcForCompile.slice(last)) + "$";
    const regex = new RegExp(pattern, "u");
    return (source) => {
      const match = regex.exec(source);
      if (!match) return undefined;
      const args = [];
      let brRun = "";
      for (let i = 0; i < slots.length; i++) {
        const item = slots[i];
        if (item.kind === "br") brRun = match[i + 1] ?? "";
        else args[item.index] = match[i + 1] ?? "";
      }
      const activeFormat = brPlaceholder
        ? { ...format, target: tgtForCompile.replace(brPlaceholder, () => brRun) }
        : format;
      const localized = renderItemDialog(activeFormat, args, text, ui);
      return ns.api.sameTags(source, localized) && ns.api.numbers(source) === ns.api.numbers(localized)
        ? localized : undefined;
    };
  }

  function translateItemDialogFallback(key) {
    for (const matcher of itemDialogMatchers.values()) {
      const result = matcher(key);
      if (result !== undefined) return result;
    }
    return undefined;
  }
  // These reissue goods omit the costume in the shop. Never infer it from
  // the short name alone, or change the ExchangeData used for transactions.
  let exchangeAlias;
  function installExchangeAliases(game) {
    const exchange = game?.scenedata?.SceneExchange?.Exchange;
    for (const [type, method, row] of [
      [exchange, "setNormalExchangeDialog", (_, args) => args[1]],
      [exchange, "confirmationDialog", (_, args) => args[0]?.[0]],
      [game?.scenes?.SceneNumberChangeDialogItemExchange, "updateMessage", dialog => dialog._exchangeData],
    ]) {
      ns.patchProto(type, method, "exchange:alias", original => function (...args) {
        const data = row(this, args);
        const flower = data?.exchangeItemId === 234201 ? "技花" : data?.exchangeItemId === 234202 ? "装花" : undefined;
        const master = flower && data.exchangeItemMasterData?.strName;
        const previous = exchangeAlias;
        exchangeAlias = flower && data.name === "ツツジの" + flower && master === "ツツジ(新人)の" + flower ?
          { name: data.name, master } : undefined;
        try {
          return original.apply(this, args);
        } finally {
          exchangeAlias = previous;
        }
      });
    }
  }

  function installExchangeMessages(util, text) {
    const ui = ns.state.catalog?.ui;
    if (!text || !ui) return;
    ns.patchMethod(util, "substitute", "exchange-message", original => {
      const formats = new Map();
      for (const [key, target] of Object.entries(ui.itemDialogTemplates ?? {})) {
        const source = text[key];
        if (!source || !ns.api.sameTags(source, target) || ns.api.numbers(source) !== ns.api.numbers(target)) continue;
        const productSlot = key.startsWith("EXCHANGE_MESSAGE_CONFIRM") ? 2 :
          key.startsWith("EXCHANGE_MESSAGE_EXCHANGE_COMPLETE") ? 0 : undefined;
        const names = key === "EQUIPMENT_REFINE_EXCHANGE_DIALOG_MESSAGE" ? [0, 2, 4, 6] :
          productSlot === 2 || key === "GIFT_REFINE_EXCHANGE_DIALOG_MESSAGE" ||
          key === "GIFT_REFINE_EXCHANGE_DIALOG_MESSAGE_HTML5" ? [0, 2, 4] : [0, 2];
        const register = (jp, cn) => {
          const entry = { target: cn, productSlot, names };
          formats.set(jp, entry);
          itemDialogMatchers.set(`${key}\u0000${ns.api.normalize(jp)}`, compileItemDialogMatcher(key, jp, entry, text, ui));
        };
        register(source, target);
        if (productSlot === 2) {
          const short = source.replace("<br />", "");
          const translated = target.replace("<br />", "");
          register(short, translated);
          if (key === "EXCHANGE_MESSAGE_CONFIRM2") {
            register(short.replace("<br><br><br>", ""), translated.replace("<br><br><br>", ""));
          }
        }
      }
      return function (source, ...args) {
        const format = typeof source === "string" && formats.get(source.trimStart());
        if (!format || ns.state.gachaTextMode() === "original") return original.call(this, source, ...args);
        const { productSlot } = format;
        if (productSlot !== undefined && exchangeAlias && args[productSlot] === exchangeAlias.name && ns.state.fontReady &&
            ns.api.transform(exchangeAlias.master) !== exchangeAlias.master) {
          // Give the display cache a distinct key even for identical short names.
          args[productSlot] = exchangeAlias.master;
        }
        const message = original.call(this, source, ...args);
        if (typeof message !== "string") return message;
        const localized = renderItemDialog(format, args, text, ui);
        if (ns.api.sameTags(message, localized) && ns.api.numbers(message) === ns.api.numbers(localized)) {
          // PC also removes the initial line break after substitution.
          const key1 = ns.api.normalize(message);
          const key2 = ns.api.normalize(message.replace("<br />", ""));
          exchangeMessages.delete(key1);
          exchangeMessages.set(key1, localized);
          exchangeMessages.delete(key2);
          exchangeMessages.set(key2, localized.replace("<br />", ""));
          while (exchangeMessages.size > 32) exchangeMessages.delete(exchangeMessages.keys().next().value);
        }
        return message;
      };
    });
  }

  function installRichItemMessages(util, text, game) {
    installExchangeAliases(game);
    installExchangeMessages(util, text);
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
      return original.call(this, output, /[+＋]?[0-9０-９]+(?:[.．][0-9０-９]+)?(?:[％%]|[倍名个次])?|敌方单体|敌方全体|单体|全体|最大|每回合/gu, ...args);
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
        Boolean(richResult?.localized) ||
        ns.api.hasTemplateOutput(source) || reward?.localized === true;
      const fitted = skill && style?.clone ? ns.api.useChineseFont(style.clone()) : style;
      if (skill && fitted !== style) ns.api.fitTextInBounds(skill, fitted, active.bounds, 8);
      const rich = original.call(this, output, fitted, ...args);
      if (mode !== 'original' && localized && rich?.styles && ns.state.fontReady !== false) {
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
    const key = ns.api.normalize(source);
    const cached = exchangeMessages.get(key);
    if (cached !== undefined) {
      exchangeMessages.delete(key);
      exchangeMessages.set(key, cached);
      return cached;
    }
    return translateItemDialogFallback(key) ??
      ns.api.translatePattern(key, ns.state.catalog.ui.compiledItemRichPatterns) ??
      ns.api.translateGardenConfirmation(source);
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
      return { output: rich, localized: rich !== source };
    }
    if (ns.api.tags(source).length || ns.api.isTemplateOutput(source)) return unchanged;
    return ns.api.transformDetailed(source, false);
  }

  function translateRichSource(source) {
    return translateRichSourceDetailed(source).output;
  }
  Object.assign(ns.api, { translateRichText, preserveRichTagMetrics, installRichItemMessages, translateRichItemMessage, translateRichSourceDetailed, translateRichSource,
    usesConvertedFont, wasRichTextConverted, translatePartyAbilityText,
    collectAbilityHighlightSpans, renderAbilityRichText, renderAbilityMarkedText });
})();
