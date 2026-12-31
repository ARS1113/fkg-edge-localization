(() => {
  "use strict";
  const ns = window.__FKG_L10N__;

  const variantBracketPairs = [
    ["(", ")", "(", ")"],
    ["（", "）", "（", "）"],
    ["[", "]", "[", "]"],
    ["［", "］", "［", "］"],
  ];

  const characterDerivedItemSuffixes = [
    ["の技花", "的技花"],
    ["の装花", "的装花"],
    ["の封印石", "封印石"],
    ["の再封石", "再封石"],
  ];

  const equipmentSeriesParts = [
    ["指輪", "戒指"],
    ["腕輪", "手镯"],
    ["首飾り", "项链"],
    ["耳飾り", "耳饰"],
  ];

  // Only expand observed album labels. Never expose borrowed titles or role
  // fallbacks as general UI or character entries.
  function buildAlbumTitles(ui, character, memory, addUnambiguous) {
    const spec = ui.albumReuse;
    const titles = new Map();
    if (!spec) return titles;
    function expand(forms, ja, zh) {
      if (!zh) return;
      for (const form of forms) {
        const output = spec.forms[form]?.replace("{0}", () => zh);
        const source = form.replace("{0}", () => ja);
        if (output && ns.api.numbers(source) === ns.api.numbers(output) && ns.api.sameTags(source, output)) {
          addUnambiguous(titles, source, output);
        }
      }
    }
    for (const { forms, sources } of spec.characters) {
      for (const name of sources) {
        const parts = name.split("＆").map(part => character.nameLabels.get(part) ?? spec.characterFallbacks[part]);
        if (parts.every(Boolean)) expand(forms, name, parts.join("＆"));
      }
    }
    const prefixes = Object.entries(spec.prefixes);
    for (const { forms, sources } of spec.titles) {
      for (const ref of sources) {
        const [key, alias] = Array.isArray(ref) ? ref : [ref];
        const value = ui.entries[key] ?? ui.materialEntries[key] ?? memory.names[key] ??
          character.entries[key] ?? ui.scopedEntries?.insectBookName?.[key] ?? ui.leaderCard?.titles?.[key];
        if (typeof value !== "string") continue;
        const [ja, zh] = prefixes.find(([prefix]) => key.startsWith(prefix)) ?? ["", ""];
        if (!value.startsWith(zh)) continue;
        expand(forms, alias ?? key.slice(ja.length).trim(), value.slice(zh.length).trim());
      }
    }
    return titles;
  }

  function expandEquipmentSeriesBases(seriesBases, materialEntries) {
    if (!seriesBases || typeof seriesBases !== "object") return;
    for (const [baseJa, spec] of Object.entries(seriesBases)) {
      if (!baseJa) continue;
      const baseZh = typeof spec === "string" ? spec : Array.isArray(spec) && typeof spec[0] === "string" ? spec[0] : "";
      if (!baseZh.trim()) continue;
      const allowed = Array.isArray(spec) && Array.isArray(spec[1]) ? new Set(spec[1]) : null;
      for (let i = 0; i < equipmentSeriesParts.length; i++) {
        const [partJa, partZh] = equipmentSeriesParts[i];
        if (allowed && !allowed.has(partJa)) continue;
        const key = baseJa + partJa;
        if (!Object.hasOwn(materialEntries, key)) materialEntries[key] = baseZh + partZh;
      }
    }
  }

  function isOfficialCharacterProfile(profile) {
    if (!profile || profile.skinNames) return false;
    const ids = profile.masterCharacterIds;
    if (!Array.isArray(ids)) return false;
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      if (Number.isInteger(id) && id >= 100000 && id < 10000000) return true;
    }
    return false;
  }

  function expandCharacterDerivedItems(characters, materialEntries) {
    for (let i = 0; i < characters.length; i++) {
      const profile = characters[i];
      if (!isOfficialCharacterProfile(profile)) continue;
      const baseName = profile.baseName;
      const displayName = profile.displayName;
      if (typeof baseName !== "string" || !baseName || typeof displayName !== "string" || !displayName) continue;
      const variant = typeof profile.variant === "string" ? profile.variant : "";
      const canonicalJa = variant ? `${baseName}(${variant})` : baseName;
      for (let j = 0; j < characterDerivedItemSuffixes.length; j++) {
        const [sufJa, sufZh] = characterDerivedItemSuffixes[j];
        const key = canonicalJa + sufJa;
        if (!Object.hasOwn(materialEntries, key)) materialEntries[key] = displayName + sufZh;
      }
    }
  }

  function parseProfileDisplayName(profile) {
    if (typeof profile?.baseName !== "string" || !profile.baseName ||
        typeof profile.displayName !== "string" || !profile.displayName) {
      return null;
    }
    const variant = typeof profile.variant === "string" ? profile.variant : "";
    if (!variant) return { baseZh: profile.displayName, variantZh: "" };
    const open = profile.displayName.indexOf("(");
    if (open <= 0 || !profile.displayName.endsWith(")")) return null;
    const baseZh = profile.displayName.slice(0, open);
    const variantZh = profile.displayName.slice(open + 1, -1);
    if (!baseZh || !variantZh) return null;
    if (profile.skinNames && Object.hasOwn(profile.skinNames, variant) && profile.skinNames[variant] !== variantZh) {
      return null;
    }
    return { baseZh, variantZh };
  }

  function expandCharacterProfile(profile) {
    const rawNames = profile.names;
    const existingNames = Array.isArray(rawNames) && rawNames.length ? rawNames.filter((name) => typeof name === "string" && name) : null;
    const existingEntries = profile.entries && typeof profile.entries === "object" ? profile.entries : null;
    const parsed = parseProfileDisplayName(profile);
    if (!parsed) {
      profile.names = existingNames ?? [];
      return profile;
    }
    const { baseName, variant } = profile;
    const { baseZh, variantZh } = parsed;
    const merged = Object.create(null);
    let derivedNames;
    if (!variant) {
      derivedNames = [baseName];
      merged[baseName] = baseZh;
      const rawRarity = profile.rarity;
      if (rawRarity !== undefined) {
        const rarities = Array.isArray(rawRarity) ? rawRarity : [rawRarity];
        for (let i = 0; i < rarities.length; i++) {
          const r = rarities[i];
          if (!Number.isInteger(r) || r < 1 || r > 6) continue;
          merged[`★${r}${baseName}`] = `★${r}${baseZh}`;
        }
      }
    } else {
      derivedNames = [
        `${baseName}(${variant})`,
        `${baseName}（${variant}）`,
        `${baseName}[${variant}]`,
        `${baseName}［${variant}］`,
        `${baseName} ${variant}`,
        `${baseName}　${variant}`,
      ];
      merged[derivedNames[0]] = `${baseZh}(${variantZh})`;
      merged[derivedNames[1]] = `${baseZh}（${variantZh}）`;
      merged[derivedNames[2]] = `${baseZh}[${variantZh}]`;
      merged[derivedNames[3]] = `${baseZh}［${variantZh}］`;
      merged[derivedNames[5]] = `${baseZh}　${variantZh}`;
      merged[variant] = variantZh;
      merged[`(${variant})`] = `(${variantZh})`;
      merged[`（${variant}）`] = `（${variantZh}）`;
      merged[`[${variant}]`] = `[${variantZh}]`;
      merged[`［${variant}］`] = `［${variantZh}］`;
      const rawRarity = profile.rarity;
      if (rawRarity !== undefined) {
        const rarities = Array.isArray(rawRarity) ? rawRarity : [rawRarity];
        let applied = false;
        for (let i = 0; i < rarities.length; i++) {
          const r = rarities[i];
          if (!Number.isInteger(r) || r < 1 || r > 6) continue;
          if (!applied) {
            merged[derivedNames[4]] = `${baseZh} ${variantZh}`;
            applied = true;
          }
          const star = `★${r}`;
          merged[`${star}${derivedNames[0]}`] = `${star}${baseZh}(${variantZh})`;
          merged[`${star}${derivedNames[1]}`] = `${star}${baseZh}（${variantZh}）`;
          merged[`${star}${derivedNames[2]}`] = `${star}${baseZh}[${variantZh}]`;
          merged[`${star}${derivedNames[3]}`] = `${star}${baseZh}［${variantZh}］`;
          merged[`${star}${derivedNames[4]}`] = `${star}${baseZh} ${variantZh}`;
          merged[`${star}${derivedNames[5]}`] = `${star}${baseZh}　${variantZh}`;
        }
      }
    }
    profile.names = existingNames ? [...new Set([...derivedNames, ...existingNames])] : derivedNames;
    if (existingEntries) {
      for (const key in existingEntries) {
        if (Object.hasOwn(existingEntries, key)) merged[key] = existingEntries[key];
      }
    }
    profile.entries = merged;
    return profile;
  }

  function expandParameterizedEntries(groups, target) {
    const onEntry = typeof target === "function" ? target : (ja, zh) => {
      if (!Object.hasOwn(target, ja)) target[ja] = zh;
    };
    for (const group of Array.isArray(groups) ? groups : []) {
      if (typeof group?.ja !== "string" || typeof group?.zh !== "string" || !Array.isArray(group.values)) continue;
      for (const raw of group.values) {
        const params = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : { n: raw };
        const fill = (tpl) => tpl.replace(/\{([A-Za-z0-9_]+)\}/gu, (m, name) =>
          Object.hasOwn(params, name) ? String(params[name]) : m);
        const ja = fill(group.ja);
        const zh = fill(group.zh);
        if (ja && zh) onEntry(ja, zh, group);
      }
    }
  }

  function installCatalog() {
    window.addEventListener("message", (event) => {
      const message = event.data;
      if (event.source !== window || event.origin !== location.origin || message?.channel !== ns.api.channel) return;
      if (message.type === "catalog" && !ns.state.catalog) {
        const { ui, characters, characterShared, characterMenu, equipmentMenu, additionalMenus, generalMenus, voiceSubtitles } = message;
        if (!ui?.entries || !Array.isArray(characters)) return;
        ui.bookProfileEntries ??= {};
        ui.gardenItemEntries ??= {};
        ui.htmlEntries ??= {};
        ui.scopedEntries ??= Object.create(null);
        for (const [scope, groups] of Object.entries(ui.scopedEntryGroups ?? {})) {
          ui.scopedEntries[scope] ??= Object.create(null);
          expandParameterizedEntries(groups, ui.scopedEntries[scope]);
        }
        if (Array.isArray(ui.entryGroups) && ui.entryGroups.length) {
          expandParameterizedEntries(ui.entryGroups, ui.entries);
        }
        if (Array.isArray(ui.leaderCard?.conditionGroups) && ui.leaderCard.conditionGroups.length) {
          ui.leaderCard.conditions ??= Object.create(null);
          expandParameterizedEntries(ui.leaderCard.conditionGroups, ui.leaderCard.conditions);
        }
        const keywordDerivedCharEntries = Object.create(null);
        const keywordDerivedRich = [];
        for (const row of Array.isArray(ui.keywordDescriptions) ? ui.keywordDescriptions : []) {
          const [ja, richZh, width, scope] = row;
          if (typeof ja !== "string" || typeof richZh !== "string") continue;
          const plain = richZh.replace(/[【】]/gu, "");
          if (!Object.hasOwn(ui.entries, ja)) ui.entries[ja] = plain;
          keywordDerivedRich.push([ja, richZh, width]);
          if (scope === "all") keywordDerivedCharEntries[ja] = plain;
        }
        for (const [ja, zh] of Object.entries(ui.keywordCharacterEntries ?? {})) {
          if (typeof zh !== "string" || !zh.trim()) continue;
          if (!Object.hasOwn(ui.entries, ja)) ui.entries[ja] = zh;
          keywordDerivedCharEntries[ja] = zh;
        }
        const addUnambiguous = (map, key, value) => {
          if (!map.has(key)) { map.set(key, value); return; }
          const prev = map.get(key);
          if (prev === value || prev === undefined) return;
          if (Array.isArray(prev) && Array.isArray(value) && prev[0] === value[0] && (prev[1] ?? null) === (value[1] ?? null)) return;
          map.set(key, undefined);
        };
        ui.staticTextTemplates = Object.create(null);
        ui.normalizedEntries = new Map();
        const blocked = new Set(ui.normalizedBlocklist ?? []);
        for (const [key, value] of Object.entries(ui.entries)) {
          if (ns.api.tags(key).length || key.length < 2) continue;
          const normalized = ns.api.compact(key.normalize("NFKC"));
          if (!blocked.has(normalized)) addUnambiguous(ui.normalizedEntries, normalized, value);
        }
        const compile = (rules) => (rules ?? []).flatMap(([pattern, replacement, literalCaptures]) => {
          try { return [[new RegExp(pattern, 'u'), replacement, literalCaptures]]; }
          catch (error) {
            console.warn('[FKG 汉化] 已跳过不合法的正则', pattern, error);
            return [];
          }
        });
        ui.compiledPatterns = compile(ui.patterns);
        ui.compiledItemPatterns = compile(ui.itemPatterns);
        ui.compiledHtmlPatterns = compile(ui.htmlPatterns);
        ui.compiledItemRichPatterns = compile(ui.itemRichPatterns);
        ui.compiledWhalePatterns = compile(ui.whalePatterns);
        ui.compiledMissionPatterns = compile(ui.missions?.patterns);
        ui.compiledStoryTitlePatterns = compile(ui.storyTitlePatterns);
        ui.storyTitleKeys = new Set(Array.from(ui.storyTitleKeys ?? [], key => ns.api.compact(key.normalize("NFKC"))));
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
        ui.equipmentLevelBases ??= Object.create(null);
        ui.normalizedEquipmentLevelBases = new Map();
        for (const [key, value] of Object.entries(ui.equipmentLevelBases)) {
          if (typeof value !== "string" || !value.trim()) continue;
          if (!Object.hasOwn(ui.materialEntries, key)) ui.materialEntries[key] = value;
          addUnambiguous(ui.normalizedEquipmentLevelBases, ns.api.compact(key.normalize("NFKC")), value);
        }
        expandEquipmentSeriesBases(ui.equipmentSeriesBases, ui.materialEntries);
        expandCharacterDerivedItems(characters, ui.materialEntries);
        ui.normalizedItemEntries = new Map();
        for (const [key, value] of Object.entries({ ...ui.materialEntries, ...ui.giftEntries })) {
          addUnambiguous(ui.normalizedItemEntries, ns.api.compact(key.normalize("NFKC")), value);
        }
        if (ui.enchant?.prefixes && ui.enchant.templates) {
          ui.enchant.sortedPrefixes = Object.keys(ui.enchant.prefixes).sort((a, b) => b.length - a.length);
        }
        const character = { entries: Object.create(null), normalizedEntries: new Map(), nameLabels: new Map(),
          baseNameLabels: new Map(), keywords: Object.create(null), normalizedKeywords: new Map(), names: [], skinNames: new Map() };
        const abilities = new Map();
        ui.normalizedGardenEntries = new Map();
        for (const [key, value] of Object.entries(ui.gardenItemEntries)) {
          if (!ns.api.tags(key).length) addUnambiguous(ui.normalizedGardenEntries, ns.api.compact(key.normalize("NFKC")), value);
        }
        const memory = message.flowerMemory;
        const flowerMemoryText = Object.assign(Object.create(null), memory?.text);
        const flowerMemoryAbilities = Object.assign(Object.create(null), memory?.abilities);
        expandParameterizedEntries(memory?.abilityGroups, flowerMemoryAbilities);
        for (const [ja, zh] of Object.entries(flowerMemoryAbilities)) {
          if (typeof zh !== "string" || !zh.trim()) continue;
          if (!Object.hasOwn(flowerMemoryText, ja)) flowerMemoryText[ja] = zh;
          const jaNote = ja.indexOf("※");
          const zhNote = zh.indexOf("※");
          if (jaNote > 0 && zhNote > 0) {
            const jaLeft = ja.slice(0, jaNote).trimEnd();
            const zhLeft = zh.slice(0, zhNote).trimEnd();
            const jaRight = ja.slice(jaNote);
            const zhRight = zh.slice(zhNote);
            if (jaLeft && zhLeft && !Object.hasOwn(flowerMemoryText, jaLeft)) flowerMemoryText[jaLeft] = zhLeft;
            if (jaRight && zhRight && !Object.hasOwn(flowerMemoryText, jaRight)) flowerMemoryText[jaRight] = zhRight;
          }
        }
        const flowerMemory = { names: memory?.names ?? {}, text: flowerMemoryText,
          normalizedNames: new Map(), normalizedText: new Map() };
        for (const [entries, index] of [[flowerMemory.names, flowerMemory.normalizedNames],
          [flowerMemory.text, flowerMemory.normalizedText]]) {
          for (const [key, value] of Object.entries(entries)) {
            if (!ns.api.tags(key).length) addUnambiguous(index, ns.api.compact(key.normalize("NFKC")), value);
          }
        }
        const loginVoices = new Map();
        const exact = new Map();
        for (const [key, value] of Object.entries(keywordDerivedCharEntries)) {
          if (typeof value !== "string" || !value.trim()) continue;
          addUnambiguous(exact, key, value);
          addUnambiguous(character.normalizedEntries, ns.api.compact(key.normalize("NFKC")), value);
        }
        for (const [key, value] of Object.entries(characterShared?.entries ?? {})) {
          if (typeof value !== "string" || !value.trim()) continue;
          addUnambiguous(exact, key, value);
          addUnambiguous(character.normalizedEntries, ns.api.compact(key.normalize("NFKC")), value);
        }
        for (const [key, words] of Object.entries(characterShared?.keywords ?? {})) {
          if (!Array.isArray(words)) continue;
          character.keywords[key] = [...new Set([...(character.keywords[key] ?? []),
            ...words.filter((word) => typeof word === "string")])];
        }
        for (const row of Array.isArray(characterShared?.abilities) ? characterShared.abilities : []) {
          if (!Array.isArray(row) || typeof row[0] !== "string" || typeof row[1] !== "string") continue;
          addUnambiguous(abilities, ns.api.abilityKey(row[0]), [row[1], row[2]]);
        }
        expandParameterizedEntries(characterShared?.abilityGroups, (ja, zh, group) => {
          const width = typeof group.width === "number" && Number.isFinite(group.width) ? group.width : undefined;
          addUnambiguous(abilities, ns.api.abilityKey(ja), [zh, width]);
        });
        const derivedGlobalSuffixes = new Map();
        for (const profile of characters) {
          const rawEntries = profile.entries && typeof profile.entries === "object" ? profile.entries : null;
          expandCharacterProfile(profile);
          const variant = typeof profile.variant === "string" ? profile.variant : "";
          const suffixKeys = variant
            ? new Set([variant, `(${variant})`, `（${variant}）`, `[${variant}]`, `［${variant}］`])
            : null;
          // Index definitions only. References and review notes never create resources.
          if (profile.baseName && profile.loginBonusVoiceEntries) {
            const voices = loginVoices.get(profile.baseName) ?? new Map();
            for (const [key, line] of Object.entries(profile.loginBonusVoiceEntries)) {
              if (typeof line === "string" && line.trim()) addUnambiguous(voices, key, line);
            }
            loginVoices.set(profile.baseName, voices);
          }
          character.names.push(...profile.names);
          for (const name of profile.names) addUnambiguous(character.nameLabels, ns.api.compact(name.normalize("NFKC")), profile.displayName);
          for (const [key, value] of Object.entries(profile.entries ?? {})) {
            if (typeof value !== "string" || !value.trim()) continue;
            if (suffixKeys?.has(key) && (!rawEntries || !Object.hasOwn(rawEntries, key))) {
              let values = derivedGlobalSuffixes.get(key);
              if (!values) derivedGlobalSuffixes.set(key, values = new Set());
              values.add(value);
              continue;
            }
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
        for (const [key, values] of derivedGlobalSuffixes) {
          if (values.size !== 1) continue;
          const [onlyValue] = values;
          if (exact.has(key) && exact.get(key) !== onlyValue) continue;
          addUnambiguous(exact, key, onlyValue);
          addUnambiguous(character.normalizedEntries, ns.api.compact(key.normalize("NFKC")), onlyValue);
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
        for (const [key, words] of Object.entries(character.keywords)) {
          const norm = ns.api.abilityKey(key);
          if (!norm) continue;
          if (!character.normalizedKeywords.has(norm)) {
            character.normalizedKeywords.set(norm, words);
          } else {
            const prev = character.normalizedKeywords.get(norm);
            if (prev !== undefined && (prev.length !== words.length || prev.some((w, i) => w !== words[i]))) {
              character.normalizedKeywords.set(norm, undefined);
            }
          }
        }
        for (const [key, value] of exact) if (value !== undefined) character.entries[key] = value;
        ui.albumTitles = buildAlbumTitles(ui, character, flowerMemory, addUnambiguous);
        const richEntries = new Map([...(ui.richEntries ?? []), ...keywordDerivedRich].map(([key, value, width]) => [ns.api.abilityKey(key), [value, width]]));
        for (const [key, row] of abilities) if (row) richEntries.set(key, row);
        const voiceWasPending = ns.state.voiceSubtitles === undefined;
        if (voiceWasPending) ns.state.voiceSubtitles = voiceSubtitles ?? {};
        const storyIndex = message.storyIndex ?? null;
        ns.state.storyIndex = storyIndex;
        ns.api.clearStoryPackCache?.();
        ns.state.catalog = { ui, characters, character, loginVoices, characterMenu, equipmentMenu, additionalMenus, generalMenus, flowerMemory,
          voiceSubtitles: ns.state.voiceSubtitles,
          storyIndex,
          richEntries };
        if (voiceWasPending) {
          try { ns.api.onVoiceSubtitlesReady?.(); }
          catch { /* Continue applying the catalog if the optional subtitle callback fails. */ }
        }
        ns.invalidateVisibleText();
        console.info('[FKG 汉化] 本地目录已加载', { characters: characters.length, storyIndex: storyIndex?.counts ?? null });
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
    const { ui } = ns.state.catalog;
    const { normalize, numbers, sameTags, skinTextKey, tags } = ns.api;
    const translate = (part) => {
      const key = normalize(part);
      if (!key || ns.api.untranslatedSkinText.has(skinTextKey(key))) return part;
      const explicit = lookup?.(key) ?? ui.templateArgEntries?.[key];
      if (typeof explicit === "string" && numbers(key) === numbers(explicit) && sameTags(key, explicit)) {
        return part.replace(key, () => explicit);
      }
      if (ns.api.otherEntityText.has(key) && !ns.api.characterText.has(key) && !ns.api.localizedEquipmentNames.has(key)) return part;
      const target = ns.api.resolveEntityName(key, {
        kinds: ["garden", "item", "character"],
        gardenFirst: true,
        characterMode: "entry",
        skipSkinBlock: true,
      });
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
    const gardenItem = key => ns.api.resolveItemName(key, { gardenFirst: true, skipSkinBlock: true });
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
      const until = /^((?:\d{4}\/)?\d{1,2}\/\d{1,2}(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?)\s*まで$/u.exec(key);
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
          const curated = ns.api.resolveEntityName(key, { kinds: ["templateArg", "item"], skipSkinBlock: true });
          if (typeof curated === "string" && numbers(key) === numbers(curated) && sameTags(key, curated)) {
            return value.replace(key, () => curated);
          }
          if (ns.api.otherEntityText.has(key) && !ns.api.characterText.has(key) &&
              !ns.api.localizedEquipmentNames.has(key) && !Object.hasOwn(character.entries, key)) return value;
          const target = ns.api.resolveEntityName(key, { kinds: ["character", "ui"], characterMode: "exactEntry" });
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
          return ns.api.translateMissionText?.(value) ?? ns.api.getMissionEntry?.(value) ?? value;
        case "name:quest": {
          const key = normalize(value);
          if (!key) return value;
          const character = ns.state.catalog.character;
          const target = Object.hasOwn(character.entries, key) ? character.entries[key] :
            character.normalizedEntries.get(ns.api.compact(key.normalize("NFKC")));
          return typeof target === "string" && numbers(key) === numbers(target) && sameTags(key, target)
            ? value.replace(key, () => target) : value;
        }
        case "name:stage": {
          const key = normalize(value);
          if (!key) return value;
          const target = Object.hasOwn(ui.entries, key) ? ui.entries[key] :
            ui.normalizedEntries?.get(ns.api.compact(key.normalize("NFKC")));
          return typeof target === "string" && numbers(key) === numbers(target) && sameTags(key, target)
            ? value.replace(key, () => target) : value;
        }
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
    const getArgTypes = (id, source, defaultAllLiteral = false) => {
      if (Array.isArray(argSpecs[id])) return argSpecs[id];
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
          if (spec.template.includes("{4}") && values.length === 4) {
            const [fromIdx, subIdx] = Array.isArray(spec.remainingArgs) ? spec.remainingArgs : [2, 1];
            const fromVal = args[fromIdx];
            const subVal = args[subIdx];
            if (fromVal !== "" && subVal !== "" && fromVal != null && subVal != null &&
                Number.isFinite(Number(fromVal)) && Number.isFinite(Number(subVal))) {
              values.push(String(Number(fromVal) - Number(subVal)));
            }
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

  function resolveKeywordAliases(word) {
    const character = ns.state.catalog?.character;
    if (!character || typeof word !== "string" || !word) return [];
    if (Object.hasOwn(character.keywords, word)) return character.keywords[word];
    return character.normalizedKeywords?.get(ns.api.abilityKey(word)) ?? [];
  }

  Object.assign(ns.api, { expandCharacterProfile, installCatalog, installTextTemplates, withTemplateContext, rememberTemplate, isTemplateOutput, hasTemplateOutput, template, translateCharacterSkinName, resolveKeywordAliases });
})();
