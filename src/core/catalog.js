(() => {
  "use strict";
  const ns = window.__FKG_L10N__;

  function installCatalog() {
    window.addEventListener("message", (event) => {
      const message = event.data;
      if (event.source !== window || event.origin !== location.origin || message?.channel !== ns.api.channel) return;
      if (message.type === "catalog" && !ns.state.catalog) {
        const { ui, characters, characterMenu, equipmentMenu, additionalMenus, generalMenus, voiceSubtitles } = message;
        if (!ui?.entries || !Array.isArray(characters)) return;
        ui.bookProfileEntries ??= {};
        ui.gardenItemEntries ??= {};
        ui.htmlEntries ??= {};
        ui.staticTextTemplates = Object.create(null);
        ui.normalizedEntries = new Map();
        const blocked = new Set(ui.normalizedBlocklist ?? []);
        for (const [key, value] of Object.entries(ui.entries)) {
          if (ns.api.tags(key).length || key.length < 2) continue;
          const normalized = ns.api.compact(key.normalize("NFKC"));
          if (blocked.has(normalized)) continue;
          if (!ui.normalizedEntries.has(normalized)) ui.normalizedEntries.set(normalized, value);
          else if (ui.normalizedEntries.get(normalized) !== value) ui.normalizedEntries.set(normalized, undefined);
        }
        const compile = (rules) => (rules ?? []).flatMap(([pattern, replacement, literalCaptures]) => {
          try { return [[new RegExp(pattern, 'u'), replacement, literalCaptures]]; }
          catch (error) {
            console.warn('[FKG 汉化] 已跳过不合法的正则', pattern, error);
            return [];
          }
        });
        ui.compiledPatterns = compile(ui.patterns);
        ui.compiledHtmlPatterns = compile(ui.htmlPatterns);
        ui.compiledItemRichPatterns = compile(ui.itemRichPatterns);
        ui.compiledWhalePatterns = compile(ui.whalePatterns);
        ui.compiledMissionPatterns = compile(ui.missions?.patterns);
        ui.missions ??= {};
        ui.missions.entries = new Map(Object.entries(ui.missions.entries ?? {})
          .map(([key, value]) => [ns.api.compact(key.normalize("NFKC")), value]));
        ui.missions.rewards = new Map(Object.entries(ui.missions.rewards ?? {})
          .map(([key, value]) => [ns.api.compact(key.normalize("NFKC")), value]));
        ui.compiledGachaPatterns = compile(ui.gacha?.patterns);
        ui.compiledPresentSourcePatterns = compile(ui.presentSources?.patterns);
        ui.compiledPresentDatePatterns = compile(ui.presentSources?.datePatterns);
        ui.compiledBattleSkillPatterns = compile(ui.battleSkills?.patterns);
        ui.compiledSkinPrices = compile(ui.skinShop?.pricePatterns);
        ui.normalizedGachaEntries = new Map(Object.entries(ui.gacha?.entries ?? {})
          .filter(([key]) => !ns.api.tags(key).length).map(([key, value]) => [ns.api.compact(key.normalize("NFKC")), value]));
        ui.navigationHelpEntries = new Map();
        ui.navigationHelpTemplates = [];
        for (const [source, value] of Object.entries(ui.navigationHelp ?? {})) {
          if (!ns.api.sameTags(source, value) || ns.api.numbers(source) !== ns.api.numbers(value)) continue;
          const [prefix, suffix] = ns.api.compact(source).split("{0}");
          if (suffix === undefined) ui.navigationHelpEntries.set(prefix, value);
          else if (value.includes("{0}")) ui.navigationHelpTemplates.push([prefix, suffix, value]);
        }
        ui.normalizedItemEntries = new Map();
        for (const [key, value] of Object.entries({ ...ui.materialEntries, ...ui.giftEntries })) {
          const normalized = ns.api.compact(key.normalize("NFKC"));
          if (!ui.normalizedItemEntries.has(normalized)) ui.normalizedItemEntries.set(normalized, value);
          else if (ui.normalizedItemEntries.get(normalized) !== value) ui.normalizedItemEntries.set(normalized, undefined);
        }
        if (ui.enchant?.prefixes && ui.enchant.templates) {
          ui.enchant.sortedPrefixes = Object.keys(ui.enchant.prefixes).sort((a, b) => b.length - a.length);
        }
        const character = { entries: Object.create(null), normalizedEntries: new Map(), nameLabels: new Map(),
          baseNameLabels: new Map(), keywords: Object.create(null), names: [], skinNames: new Map() };
        const abilities = new Map();
        const addUnambiguous = (map, key, value) => {
          if (!map.has(key)) map.set(key, value);
          else if (JSON.stringify(map.get(key)) !== JSON.stringify(value)) map.set(key, undefined);
        };
        ui.normalizedGardenEntries = new Map();
        for (const [key, value] of Object.entries(ui.gardenItemEntries)) {
          if (!ns.api.tags(key).length) addUnambiguous(ui.normalizedGardenEntries, ns.api.compact(key.normalize("NFKC")), value);
        }
        const memory = message.flowerMemory;
        const flowerMemory = { names: memory?.names ?? {}, text: memory?.text ?? {},
          normalizedNames: new Map(), normalizedText: new Map() };
        for (const [entries, index] of [[flowerMemory.names, flowerMemory.normalizedNames],
          [flowerMemory.text, flowerMemory.normalizedText]]) {
          for (const [key, value] of Object.entries(entries)) {
            if (!ns.api.tags(key).length) addUnambiguous(index, ns.api.compact(key.normalize("NFKC")), value);
          }
        }
        const exact = new Map();
        for (const profile of characters) {
          profile.names = Array.isArray(profile.names) ? profile.names.filter((name) => typeof name === "string" && name) : [];
          character.names.push(...profile.names);
          for (const name of profile.names) addUnambiguous(character.nameLabels, ns.api.compact(name.normalize("NFKC")), profile.displayName);
          for (const [key, value] of Object.entries(profile.entries ?? {})) {
            if (typeof value !== "string" || !value.trim()) continue;
            addUnambiguous(exact, key, value);
            addUnambiguous(character.normalizedEntries, ns.api.compact(key.normalize("NFKC")), value);
          }
          if (profile.skinNames && typeof profile.skinNames === "object" && typeof profile.baseName === "string") {
            const ownerKeys = [ns.api.skinTextKey(profile.baseName)];
            if (ownerKeys[0] === "団長補佐ナズナ") ownerKeys.push("ナズナ");
            for (const ownerKey of ownerKeys) {
              let map = character.skinNames.get(ownerKey);
              if (!map) {
                map = new Map();
                character.skinNames.set(ownerKey, map);
              }
              for (const [key, value] of Object.entries(profile.skinNames)) {
                if (typeof value !== "string" || !value.trim()) continue;
                map.set(key, value);
                map.set(ns.api.compact(key.normalize("NFKC")), value);
              }
            }
          }
          for (const [key, words] of Object.entries(profile.keywords ?? {})) {
            if (!Array.isArray(words)) continue;
            character.keywords[key] = [...new Set([...(character.keywords[key] ?? []),
              ...words.filter((word) => typeof word === "string")])];
          }
          for (const row of Array.isArray(profile.abilities) ? profile.abilities : []) {
            if (!Array.isArray(row) || typeof row[0] !== "string" || typeof row[1] !== "string") continue;
            addUnambiguous(abilities, ns.api.abilityKey(row[0]), [row[1], row[2]]);
          }
        }
        for (const profile of characters) {
          if (typeof profile.baseName === "string" && profile.baseName && !profile.variant && typeof profile.displayName === "string") {
            addUnambiguous(character.baseNameLabels, ns.api.compact(profile.baseName.normalize("NFKC")), profile.displayName);
          }
        }
        for (const profile of characters) {
          if (typeof profile.baseName === "string" && profile.baseName && typeof profile.displayName === "string") {
            const baseKey = ns.api.compact(profile.baseName.normalize("NFKC"));
            if (!character.baseNameLabels.has(baseKey)) {
              const baseDisplay = profile.displayName.replace(/\([^()]+\)$/u, "").trim();
              if (baseDisplay) addUnambiguous(character.baseNameLabels, baseKey, baseDisplay);
            }
          }
        }
        for (const [key, value] of exact) if (value !== undefined) character.entries[key] = value;
        const richEntries = new Map((ui.richEntries ?? []).map(([key, value, width]) => [ns.api.abilityKey(key), [value, width]]));
        for (const [key, row] of abilities) if (row) richEntries.set(key, row);
        const voiceWasPending = ns.state.voiceSubtitles === undefined;
        if (voiceWasPending) ns.state.voiceSubtitles = voiceSubtitles ?? {};
        ns.state.catalog = { ui, characters, character, characterMenu, equipmentMenu, additionalMenus, generalMenus, flowerMemory,
          voiceSubtitles: ns.state.voiceSubtitles,
          storySpeakers: message.storySpeakers,
          richEntries };
        ns.state.storyRedirectStatus = message.storyRedirectStatus;
        if (voiceWasPending) {
          try { ns.api.onVoiceSubtitlesReady?.(); }
          catch { /* Continue applying the catalog if the optional subtitle callback fails. */ }
        }
        ns.invalidateVisibleText();
        console.info('[FKG 汉化] 本地目录已加载', { characters: characters.length, story: ns.state.storyRedirectStatus });
      }
    });
  }

  function template(key, ...values) {
    return ns.state.catalog?.ui.systemTemplates?.[key]?.replace(/\{(\d+)\}/gu,
      (placeholder, index) => values[index] ?? placeholder);
  }

  const localizedTemplates = new Set();
  const localizedTemplateBlocks = new Set();

  function plainTemplateLines(value) {
    return ns.api.stripTags(value.replace(/<br\s*\/?>/giu, "\n"))
      .replace(/\r\n/g, "\n")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
  }

  function rememberTemplate(output, trackBlocks = true) {
    if (typeof output !== "string" || !output.trim()) return output;
    if (localizedTemplates.size >= 1024) localizedTemplates.delete(localizedTemplates.values().next().value);
    localizedTemplates.add(output);
    if (trackBlocks) {
      const plain = plainTemplateLines(output).join("\n");
      if (plain && /\p{Script=Han}/u.test(plain)) {
        if (localizedTemplateBlocks.size >= 1024) {
          localizedTemplateBlocks.delete(localizedTemplateBlocks.values().next().value);
        }
        localizedTemplateBlocks.add(plain);
      }
    }
    return output;
  }

  function isTemplateOutput(source) {
    return localizedTemplates.has(source);
  }

  function hasTemplateOutput(source) {
    if (typeof source !== "string" || !source.trim()) return false;
    if (localizedTemplates.has(source)) return true;
    if (!localizedTemplateBlocks.size) return false;
    const lines = plainTemplateLines(source);
    if (!lines.length) return false;
    const joined = lines.join("\n");
    if (localizedTemplateBlocks.has(joined)) return true;
    // Match concatenated or HTML-wrapped template outputs on complete line boundaries.
    for (let i = 0; i < lines.length; i++) {
      let block = lines[i];
      if (localizedTemplateBlocks.has(block)) return true;
      const maxEnd = Math.min(lines.length, i + 8);
      for (let j = i + 1; j < maxEnd; j++) {
        block += "\n" + lines[j];
        if (localizedTemplateBlocks.has(block)) return true;
      }
    }
    return false;
  }

  const templateContextStack = [];

  function withTemplateContext(contextId, fn) {
    if (!contextId) return fn();
    templateContextStack.push(contextId);
    try {
      return fn();
    } finally {
      templateContextStack.pop();
    }
  }

  function translateTemplateArg(value, lookup) {
    if (typeof value !== "string" || !value.trim()) return value;
    const { ui, character } = ns.state.catalog;
    const { compact, normalize, numbers, sameTags, getItemTranslation, skinTextKey, tags } = ns.api;
    const translate = (part) => {
      const key = normalize(part);
      if (!key || ns.api.untranslatedSkinText.has(skinTextKey(key))) return part;
      const explicit = lookup?.(key) ?? ui.templateArgEntries?.[key];
      if (typeof explicit === "string" && numbers(key) === numbers(explicit) && sameTags(key, explicit)) {
        return part.replace(key, () => explicit);
      }
      if (ns.api.otherEntityText.has(key) && !ns.api.characterText.has(key)) return part;
      const normalized = compact(key.normalize("NFKC"));
      const target = ui.gardenItemEntries[key] ?? ui.normalizedGardenEntries.get(normalized) ??
        getItemTranslation(key) ?? character.nameLabels.get(normalized) ?? character.entries[key];
      return typeof target === "string" && numbers(key) === numbers(target) && sameTags(key, target) ?
        part.replace(key, () => target) : part;
    };
    if (!tags(value).length) return translate(value);
    // Only inspect the contents of simple font wrappers returned by the game's templates.
    return value.replace(/(<font\b[^<>]*>)([^<>]+)(<\/font>)/giu,
      (_, start, text, end) => start + translate(text) + end);
  }

  function installTextTemplates(game) {
    const text = game?.TEXT;
    const ui = ns.state.catalog?.ui;
    if (!text || !ui) return;
    const { sameTags, numbers, normalize } = ns.api;
    const placeholders = value => (value.match(/\{\d+\}/gu) ?? []).sort().join(",");
    const fixedNumbers = value => numbers(value.replace(/\{\d+\}/gu, ""));
    const bySource = new Map();
    const byContext = new Map();
    const cruiserName = key => ui.whaleEntries?.[key] ?? ui.entries[key];
    const gardenItem = key => ui.gardenItemEntries[key] ??
      ui.normalizedGardenEntries.get(ns.api.compact(key.normalize("NFKC"))) ?? ns.api.getItemTranslation(key);
    const gardenTerm = key => gardenItem(key) ?? ui.entries[key];
    const translateBossOrLabel = value => {
      const boss = ns.api.translateRaidBossName(value);
      return boss !== value ? boss : value === "レイドボス" ? (ui.entries[value] ?? value) : value;
    };
    const translateDeadline = (value) => {
      const key = normalize(value);
      if (!key) return value;
      if (key === "無期限") return "无期限";
      const maint = /^((?:\d{4}\/)?\d{1,2}\/\d{1,2})\s*メンテナンスまで$/u.exec(key);
      if (maint) return "截至" + maint[1] + "维护前";
      const until = /^(\d{4}\/\d{1,2}\/\d{1,2}(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?)\s*まで$/u.exec(key);
      if (until) return until[1] + "截止";
      return ui.templateArgEntries?.[key] ?? value;
    };
    const resolveTemplateArg = (value, type) => {
      if (type === "literal" || type === "count" || type === "price") return value;
      if (typeof value !== "string" || !value.trim()) return value;
      switch (type) {
        case "fixed": {
          const key = normalize(value);
          const target = ui.templateArgEntries?.[key];
          return typeof target === "string" && numbers(key) === numbers(target) && sameTags(key, target)
            ? value.replace(key, () => target) : value;
        }
        case "fixed:country": {
          const key = normalize(value);
          const target = ui.entries?.[key];
          return typeof target === "string" && numbers(key) === numbers(target) && sameTags(key, target)
            ? value.replace(key, () => target) : value;
        }
        case "fixed:duration":
          return ns.api.translateDuration(value);
        case "fixed:deadline":
          return translateDeadline(value);
        case "name:item": {
          const key = normalize(value);
          if (!key || ns.api.untranslatedSkinText.has(ns.api.skinTextKey(key))) return value;
          const character = ns.state.catalog.character;
          const curated = ui.templateArgEntries?.[key] ?? ns.api.getItemTranslation(key);
          if (typeof curated === "string" && numbers(key) === numbers(curated) && sameTags(key, curated)) {
            return value.replace(key, () => curated);
          }
          if (ns.api.otherEntityText.has(key) && !ns.api.characterText.has(key) &&
              !Object.hasOwn(character.entries, key)) return value;
          const target = character.entries[key] ?? ui.entries[key];
          return typeof target === "string" && numbers(key) === numbers(target) && sameTags(key, target)
            ? value.replace(key, () => target) : value;
        }
        case "name:boss":
          return translateBossOrLabel(value);
        case "name:cruiser":
          return translateTemplateArg(value, cruiserName);
        case "name:garden":
          return translateTemplateArg(value, gardenItem);
        case "name:gardenTerm":
          return translateTemplateArg(value, gardenTerm);
        case "name:mission":
          return ns.api.getMissionEntry?.(value) ?? value;
        case "rich": {
          const exact = ui.htmlEntries?.[value];
          if (typeof exact === "string" && numbers(value) === numbers(exact) && sameTags(value, exact)) return exact;
          return translateTemplateArg(value);
        }
        case "rich:sugorokuList":
          return value.replace(/[^<>\r\n]+<br\/>/gu, line => ns.api.translatePattern(line, ui.compiledHtmlPatterns) ?? line);
        case "name":
        case undefined:
          return translateTemplateArg(value);
        default:
          return value;
      }
    };
    const argSpecs = ui.templateArguments ?? {};
    const legacyLiteralMap = ui.literalSlots ?? {};
    const getArgTypes = (id, source, defaultAllLiteral = false) => {
      if (Array.isArray(argSpecs[id])) return argSpecs[id];
      const legacy = legacyLiteralMap[id];
      if (Array.isArray(legacy) && legacy.length) {
        const types = [];
        for (const idx of legacy) types[idx] = "literal";
        return types;
      }
      if (defaultAllLiteral && typeof source === "string") {
        const types = [];
        for (const slot of source.match(/\{\d+\}/gu) ?? []) types[Number(slot.slice(1, -1))] = "literal";
        return types;
      }
      return [];
    };
    const templates = Object.entries(ui.textTemplates ?? {}).map(([id, target]) =>
      [id, text[id], target, getArgTypes(id, text[id], false)]);
    for (const [source, target] of Object.entries(ui.sourceTemplates ?? {})) {
      // Inline scene templates default to literal unless explicitly typed in templateArguments.
      templates.push([source, source, target, getArgTypes(source, source, true)]);
    }
    const sameArgTypes = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
    for (const [id, source, target, argTypes] of templates) {
      if (typeof source !== "string" || placeholders(source) !== placeholders(target) ||
          fixedNumbers(source) !== fixedNumbers(target) || !sameTags(source, target)) continue;
      const entry = { id, source, target, argTypes };
      byContext.set(id, entry);
      if (!bySource.has(source)) bySource.set(source, entry);
      else {
        const existing = bySource.get(source);
        if (existing?.target === target) {
          if (!sameArgTypes(existing.argTypes, argTypes)) {
            const len = Math.max(existing.argTypes.length, argTypes.length);
            const merged = [];
            for (let i = 0; i < len; i++) {
              const left = existing.argTypes[i];
              const right = argTypes[i];
              merged[i] = left === "literal" || right === "literal" ? "literal" : (left ?? right);
            }
            existing.argTypes = merged;
          }
        } else {
          // Ambiguous duplicate source requires an explicit caller context.
          bySource.set(source, undefined);
        }
      }
    }
    const exchangeProto = game?.scenedata?.SceneExchange?.ExchangeData?.prototype;
    const exchangeDesc = exchangeProto && Object.getOwnPropertyDescriptor(exchangeProto, "exchangeNumberOfTimesLimitedString");
    if (exchangeDesc?.get && !exchangeDesc.get.__fkgContextPatched) {
      const originalGet = exchangeDesc.get;
      const wrappedGet = function () { return withTemplateContext("EXCHANGE_FORMAT_COUNT", () => originalGet.call(this)); };
      wrappedGet.__fkgContextPatched = true;
      Object.defineProperty(exchangeProto, "exchangeNumberOfTimesLimitedString", { ...exchangeDesc, get: wrappedGet });
    }
    ns.patchMethod(game?.scenedata?.SceneEventPage?.BreedLayer?.prototype, "update", "breed-template-context", (original) => function (...args) {
      return withTemplateContext("BREED_NEXT_LEVEL_REWARD_COUNT", () => original.apply(this, args));
    });
    ns.patchMethod(game?.util?.StringUtil, "substitute", "text-template", (original) => function (source, ...args) {
      if (typeof source !== "string" || ns.state.gachaTextMode() === "original") {
        return original.call(this, source, ...args);
      }
      const key = bySource.has(source) ? source : source.trimStart();
      let entry = bySource.get(key);
      if (!entry && templateContextStack.length) {
        const activeId = templateContextStack[templateContextStack.length - 1];
        const ctxEntry = byContext.get(activeId);
        if (ctxEntry && (ctxEntry.source === source || ctxEntry.source === key)) entry = ctxEntry;
      }
      if (!entry) return original.call(this, source, ...args);
      const values = args.map((arg, index) => resolveTemplateArg(arg, entry.argTypes[index]));
      // Substitute in one pass so a literal name containing $ or {n} stays intact.
      const output = entry.target.replace(/\{(\d+)\}/gu, (slot, index) =>
        Number(index) < values.length ? values[index] : slot);
      return rememberTemplate(source.slice(0, source.length - key.length) + output, /\p{Script=Han}/u.test(entry.target));
    });
    for (const [id, spec] of Object.entries(ui.dynamicTemplates ?? {})) {
      if (!spec || typeof spec !== "object") continue;
      const argTypes = Array.isArray(argSpecs[id]) ? argSpecs[id] : undefined;
      if (typeof spec.template === "string") {
        const hasChinese = /\p{Script=Han}/u.test(spec.template);
        ns.patchMethod(text, id, "dynamic-text-template", (original) => function (...args) {
          if (ns.state.gachaTextMode() === "original") return original.apply(this, args);
          const source = original.apply(this, args);
          if (typeof source !== "string") return source;
          const values = args.map((arg, index) => resolveTemplateArg(arg, argTypes?.[index]));
          if (spec.template.includes("{4}") && values.length === 4 &&
              args[1] !== "" && args[2] !== "" && args[1] != null && args[2] != null &&
              Number.isFinite(Number(args[1])) && Number.isFinite(Number(args[2]))) {
            values.push(String(Number(args[2]) - Number(args[1])));
          }
          const output = spec.template.replace(/\{(\d+)\}/gu, (slot, index) =>
            Number(index) < values.length ? values[index] : slot);
          return output !== source && numbers(source) === numbers(output) && sameTags(source, output) ?
            rememberTemplate(output, hasChinese) : source;
        });
        continue;
      }
      const phrases = spec;
      const keys = Object.keys(phrases).sort((a, b) => b.length - a.length);
      if (!keys.length) continue;
      const escape = value => value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
      const pattern = new RegExp(keys.map(escape).join("|"), "gu");
      const isolatedSlots = new Set();
      const localizedSlots = new Set();
      if (argTypes) {
        argTypes.forEach((type, index) => {
          if (type === "literal") isolatedSlots.add(index);
          else if (type && type !== "count" && type !== "price") {
            isolatedSlots.add(index);
            localizedSlots.add(index);
          }
        });
      } else {
        for (const index of ui.literalSlots?.[id] ?? []) isolatedSlots.add(index);
        for (const index of ui.dynamicArgumentSlots?.[id] ?? []) {
          isolatedSlots.add(index);
          localizedSlots.add(index);
        }
      }
      const hasChineseReplacement = Object.values(phrases).some((value) => /\p{Script=Han}/u.test(value));
      ns.patchMethod(text, id, "dynamic-text-template", (original) => function (...args) {
        if (ns.state.gachaTextMode() === "original") return original.apply(this, args);
        const markers = new Map();
        const renderArgs = args.map((arg, index) => {
          if (typeof arg !== "string" || !arg || !isolatedSlots.has(index)) return arg;
          // Mask these interpolated names before replacing fixed sentence fragments.
          const token = "\uE000" + index + "\uE001";
          const localized = localizedSlots.has(index) ? resolveTemplateArg(arg, argTypes?.[index] ?? "name") : arg;
          markers.set(token, [arg, localized]);
          return token;
        });
        const masked = original.apply(this, renderArgs);
        if (typeof masked !== "string") return masked;
        const restore = (value, index) => value.replace(/\uE000\d+\uE001/gu,
          token => markers.get(token)?.[index] ?? token);
        const source = markers.size ? restore(masked, 0) : masked;
        const spans = [];
        for (const [index, arg] of args.entries()) {
          if (typeof arg !== "string" || !arg || isolatedSlots.has(index)) continue;
          for (let i = masked.indexOf(arg); i !== -1; i = masked.indexOf(arg, i + arg.length)) spans.push([i, i + arg.length]);
        }
        let offset = 0;
        const patched = masked.split(/(<\/?[A-Za-z][^<>]*>)/gu).map((part, index) => {
          const start = offset;
          offset += part.length;
          return index % 2 ? part : part.replace(pattern, (phrase, i) =>
            spans.some(([a, b]) => start + i < b && start + i + phrase.length > a) ? phrase : phrases[phrase]);
        }).join("");
        const output = markers.size ? restore(patched, 1) : patched;
        return output !== source && numbers(source) === numbers(output) && sameTags(source, output) ?
          rememberTemplate(output, hasChineseReplacement) : source;
      });
    }
    for (const [source, entry] of bySource) {
      const output = entry?.target;
      if (output && !placeholders(source)) {
        const key = normalize(source);
        if (ns.api.tags(key).length) ui.htmlEntries[key] ??= normalize(output);
        else ui.staticTextTemplates[key] = normalize(output);
      }
    }
  }

  function translateCharacterSkinName(ownerName, dressName) {
    if (!ns.state.catalog || typeof ownerName !== "string" || typeof dressName !== "string" || !dressName.trim()) return undefined;
    const map = ns.state.catalog.character.skinNames?.get(ns.api.skinTextKey(ownerName));
    if (!map) return undefined;
    return map.get(dressName) ?? map.get(ns.api.compact(dressName.normalize("NFKC")));
  }

  Object.assign(ns.api, { installCatalog, installTextTemplates, withTemplateContext, rememberTemplate, isTemplateOutput, hasTemplateOutput, template, translateCharacterSkinName });
})();
