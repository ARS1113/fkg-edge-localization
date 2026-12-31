(() => {
  "use strict";
  const ns = window.__FKG_L10N__;

  const layoutBounds = {
    workroom_item_list: { item_name: [250, 54], comment: [279, 144] },
    workroom_refine: { ItemName: [250, 54], RefineItemComment: [240, 40], MaterialItemComment: [279, 144] },
    exchange_right_item: { Name: [300, 32], Description: [297, 164] },
    exchange_item_list: { Name: [283, 28], Description: [208, 46] },
    exchange_get_popup: { title: [240, 30], text: [516, 273] },
    fairy_item_list: { Name: [283, 28], Description: [208, 46] },
    dialog_item_confirm: { item_name: [360, 40] },
    dialog_equipment_enchant_select_use_item: { itemNameText: [868, 40], descriptionText: [620, 70] },
    fm_details: { fmNameText: [301, 23, true] },
    fm_right_details: { nameText: [280, 35, true] },
    fm_right_details_simple: { nameText: [280, 35, true] },
    fm_release_limit_info: { fmNameText: [566, 33, true] },
    fm_strength_info: { fmNameText: [239, 31, true] },
    workroom_book_profile: { characterNameText: [196, 32, true], dressNameText: [233, 30, true],
        kindNameText: [194, 29, true], flowersText: [428, 36, true] },
    knight_detail_ref: { Name: [240, 25, true], DressName: [240, 25, true],
        SkillsRate: [140, 20, true] },
    knight_skill_mouse_over: { SkillsRate: [140, 20, true] },
    knight_party_detail_ability_item: { AbilityDetailText: [590, 50] },
    knight_detail_ref_window: { DetailWindowText: [500, 240] },
    knight_right_equipsynthesis: { Description: [295, 80] },
    equip_evolution_item: { EquipName: [708, 25, true], EquipText: [708, 80] },
    garden_insect_detail: { name: [196, 32, true], type: [132, 37, true], area: [194, 29, true], informationText: [549, 150] },
    garden_insect_popup: { NameText: [100, 20, true], DummyText: [100, 20, true] },
    mini_game_kedama_game_select_character: { skillNameText: [370, 37, true], skillDescriptionText: [428, 90], skillCostText: [206, 36, true] },
    dialog_event_election_reward: { MessageText: [988, 102], EventItemName: [386, 40, true] },
    dialog_high_and_low_result: { message2: [864, 143] },
    dialog_full_skip_synopsis: { MESSAGE: [620, 115] },
    dialog_swan_boat_eventpage_tipster_mini: {
      TEXT_PERSONAL_1: [391, 51], TEXT_PERSONAL_2: [391, 51], TEXT_PERSONAL_3: [384, 51],
    },
    knight_ability_mouse_over: { Ability0: [450, 60], Ability1: [450, 60], Ability2: [450, 60], Ability3: [450, 60],
        AbilityMini0: [450, 37], AbilityMini1: [450, 37], AbilityMini2: [450, 37], AbilityMini3: [450, 37] },
    dialog_skin_change: { DescriptionText: [602, 102] },
    dialog_skin_change_normal: { DescriptionText: [600, 102] },
    dialog_skin_change_single: { DescriptionText: [598, 79] },
    dialog_skin_exchange: { titleText: [240, 40], skinTitleText: [520, 64] },
    shop_skin_frame_big: { characterNameText: [284, 32, true], skinNameText: [284, 32, true],
        itemNumText: [284, 48] },
    shop_item_pack_list: { endDateText: [278, 28, true] },
    dialog_purchase_set_item_cofirm: { warning_message01: [800, 27, true],
        warning_message02: [707, 27, true], warning_message03: [727, 30, true] },
    garden_makeover_menu: { ItemNameLabel: [246, 31, true], ItemDescriptionLabel: [256, 103] },
    garden_purchase_item_list: { ItemNameText: [240, 40] },
    garden_purchase_list: { ItemNameText: [237, 27, true], ItemExperience: [299, 89] },
    party_select: { DungeonText: [480, 35, true], StageText: [340, 35, true] },
    event_karakuri_confirmation: { StageDetailText: [238, 28, true] },
};

  const whaleLayoutBounds = {
      whale_top: { totalPowerWarningMessage: [421, 113] },
      whale_top_detail: { whaleName: [206, 27, true] },
      whale_world_map: { title: [232, 34, true], shipName_text: [181, 25, true],
        skill_text1: [209, 22, true], skill_text2: [209, 22, true], skill_text3: [209, 23, true],
        attribute_text: [31, 31, true] },
      dialog_whale_detail: { whaleName: [235, 35, true], attributeName: [26, 32, true],
        abilityName1: [232, 24, true], abilityName2: [217, 25, true], abilityName3: [217, 25, true],
        abilityName4: [217, 25, true], abilityRate1: [578, 22, true], abilityRate2: [218, 25, true],
        abilityRate3: [218, 25, true], abilityRate4: [218, 25, true], abilityMessage1: [580, 68],
        abilityMessage2: [449, 70], abilityMessage3: [449, 70], abilityMessage4: [447, 68],
        flowerDetailText: [550, 98] },
      whale_party_select: { dungeonName: [437, 32, true], stageName: [370, 31, true],
        mySetName: [225, 27, true], warningMessage: [303, 32, true], period: [240, 27, true] },
      whale_encounter_party_select: { dungeonName: [478, 31, true], stageName: [330, 31, true],
        mySetName: [225, 32, true], helperName: [300, 26, true], period: [231, 30, true] },
      whale_party_status_display: { WhaleNameText: [216, 26, true], MaterialText: [69, 27, true] },
      whale_cruiser_organize: { mySetName: [156, 26, true] },
      whale_party_organization: { ConstTitle: [156, 26, true] },
      whale_cruiser_development_details_base: { CruiserNameText: [266, 34, true] },
      whale_cruiser_development_details: { DetailedNote: [236, 68], SkillNameText: [195, 24, true],
        SkillExpText: [517, 76], RateText: [86, 24, true],
        PossessionItemNameText: [169, 26, true], CostText: [146, 25, true] },
      whale_cruiser_details_of_ability: { Ability0: [441, 26], Ability1: [441, 27], Ability2: [441, 27],
        Ability3: [441, 27], AbilityMini0: [441, 19], AbilityMini1: [441, 19],
        AbilityMini2: [441, 19], AbilityMini3: [441, 21] },
      whale_cruiser_organize_list_item: { skillName: [105, 21, true], skillRate: [62, 20, true],
        skillDescription: [211, 21, true], abilityDescription: [438, 33] },
      knight_right_whalecruiser: { Name: [295, 28, true], itemNum: [263, 26, true],
        itemCostNum: [170, 26, true], description: [239, 24, true] },
      knight_right_whalepartyedit: { Name: [191, 27, true], Name2Line: [191, 19, true],
        DressName: [191, 26, true], SkillName: [272, 39], Message: [232, 26, true] },
};

  const literalLayoutFields = {
        leader_card_profile: ["userName", "comment"],
        leader_card_customtitle: ["title", "explanation", "progress"],
        leader_card_historyicon: ["title", "detail"],
        header: ["textPlayerName"],
        knight_organize: ["ConstTitle"],
        event_karakuri_confirmation: ["ConstTitle"],
        event_raid_second: ["ConstTitle"],
        kiwami_dungeon_confirmation: ["constTitle"],
        decisive_battle_nidehoggle_party_confirm: ["PartyName"],
        party_select: ["MySetText", "FriendBgPanelText"],
        mizwolum_party_confirmation: ["MySetText"],
        frasberg_party_confirmation: ["MySetText"],
        whale_party_organization: ["ConstTitle"],
        whale_cruiser_organize: ["mySetName"],
        whale_party_select: ["mySetName"],
        whale_encounter_party_select: ["mySetName", "helperName"],
        dialog_apply_for_comrades: ["NameText"],
        friend_search: ["myidtext"],
        dialog_login_nameconfirmation: ["name"],
        dialog_login_fileselect_confirm: ["name"],
        dialog_login_migrationconfirmation: ["name"],
        dialog_text_customizer: ["InputField"],
        dialog_tweet_garden_snapshot: ["message"],
        raid_boss_list_item: ["FinderNameText"],
        raid_boss_list_history_item: ["FinderNameText"],
        raid_boss_participant_panel: ["UserName"],
        flower_pot_container: ["name"],
        gigantic_pest_ranking_list_item: ["name"],
        karakuri_ranking_list_item: ["UserNameText"],
        kiwami_dungeon_ranking_list_item: ["userNameText"],
        rhythm_game_user_ranking_list: ["userNameText"],
        aprilfool_2024_ranking_list_item: ["NameText"],
};

  function installLayouter(game) {
    const type = game?.ui?.layout?.Layouter;
    const { layouts, components } = game?.consts ?? {};
    if (!type || !layouts || !components || ns.hasPatch(type, "layout-index")) return;
    const byLayout = new Map();
    function register(layout, field, spec) {
      const layoutId = layouts[layout];
      if (layoutId === undefined) return;
      let fields = byLayout.get(layoutId);
      if (!fields) byLayout.set(layoutId, fields = new Map());
      const fieldId = components[layout]?.[field] ?? field;
      const merged = { ...fields.get(fieldId), ...spec };
      fields.set(fieldId, merged);
      fields.set(field, merged);
    }
    for (const [layout, fields] of Object.entries(layoutBounds)) {
      for (const [field, bounds] of Object.entries(fields)) {
        register(layout, field, { bounds, garden: layout.startsWith("garden_") });
      }
    }
    const navigationCharacterSelect = {
      translate: (source) => ns.state.catalog?.ui.scopedEntries?.navigationCharacterSelect?.[source] ?? ns.api.transform(source),
      isLocalized: (source) => ns.state.catalog?.ui.scopedEntries?.navigationCharacterSelect?.[source] !== undefined ||
        ns.api.transformDetailed(source).localized,
    };
    for (const field of ["characterNameText", "skinNameText"]) {
      register("navigation_character_select_list", field, { scope: navigationCharacterSelect });
    }
    const equipmentNextLevel = { translate(source) {
      const remaining = /^あと([0-9]+(?:,[0-9]{3})*)$/u.exec(source);
      return remaining ? ns.api.template("equipmentNextLevelExp", remaining[1]) ?? source : source;
    } };
    for (const layout of ["knight_right_equipinfo", "knight_right_equipsale", "knight_right_equipsynthesis",
      "knight_right_equipstoragematerial", "exchange_right_equipment"]) {
      register(layout, "NextLevelExp", { bounds: [100, 24, true], scope: equipmentNextLevel });
    }
    register("equip_evolution_item", "EquipText", { scope: {
      translate(source) {
        const output = ns.api.transform(source);
        return output.includes("[自身]追加攻击属性：") ? output.trimEnd() : output;
      },
    } });
    for (const [key, original, translated] of [
      ["EquipAtk", "攻撃力", "攻击力"], ["EquipDef", "防御力", "防御力"],
    ]) {
      register("equip_evolution_item", key, { bounds: [150, 25, true], scope: {
        translate: (source) => source.replace(new RegExp(`^${original}(?=:[0-9]+$)`, "u"), translated),
        isLocalized: (source) => source.startsWith(original + ":"),
      } });
    }
    register("knight_equip_evolution", "MaterialName", { bounds: [268, 25, true], scope: {
      translate(source) {
        const material = /^([☆★])([2-6]水影の秘石(?:の欠片)?)所持数$/u.exec(source);
        if (!material) return source;
        const japanese = "★" + material[2];
        const name = ns.api.getItemTranslation(japanese) ?? ns.api.transform(japanese);
        const quantity = ns.state.catalog?.ui?.entries?.["所持数"];
        return name !== japanese && quantity ? material[1] + name.slice(1) + quantity : source;
      },
    } });
    for (const [layout, fields] of Object.entries(whaleLayoutBounds)) {
      for (const [field, bounds] of Object.entries(fields)) register(layout, field, { bounds, whaleBounds: bounds });
    }
    for (const [layout, fields] of Object.entries(literalLayoutFields)) {
      for (const field of fields) register(layout, field, { literal: true });
    }
    for (const [layout, bounds] of [["raid_boss_confirmation", [115, 38, true]], ["raid_boss_list_item", [115, 30, true]]]) {
      register(layout, "EscapeTimeText", { bounds });
    }
    const raidBossName = { translate: ns.api.translateRaidBossName };
    for (const [layout, bounds] of Object.entries({
      raid_boss_list_item: [300, 32, true],
      raid_boss_list_history_item: [300, 32, true],
      raid_boss_confirmation: [320, 39, true],
      event_raidboss_layer: [320, 40, true],
      event_raid_second: [380, 40, true],
    })) {
      register(layout, "BossNameText", { scope: raidBossName, bounds });
    }
    for (const [layout, fields] of Object.entries({
      knight_detail_ref: { SkillsName: [150, 24, true], SkillsDescription: [526, 57] },
      knight_skill_mouse_over: { SkillsName: [150, 24, true], SkillsDescription: [525, 60] },
      knight_party_detail_skill_equip_item: { SkillNameText: [590, 15, true], SkillDescription: [590, 20, true] },
      whale_cruiser_organize_list_item: { skillName: [108, 21, true], skillDescription: [212, 24] },
    })) {
      for (const [field, bounds] of Object.entries(fields)) {
        register(layout, field, {
          bounds,
          skill: { bounds, description: /description$/iu.test(field),
            nativeName: /name(?:text)?$/iu.test(field),
            title: field === "SkillsName" && (layout === "knight_detail_ref" || layout === "knight_skill_mouse_over"),
            whale: layout.startsWith("whale_") },
          ...(layout.startsWith("whale_") && { whaleBounds: bounds }),
        });
      }
    }
    for (const [layout, fields] of Object.entries({
      knight_detail_ref: ['Name','DressName'],
      workroom_book_profile: ['characterNameText','dressNameText'],
      knight_right_whalepartyedit: ['Name','Name2Line','DressName'],
    })) {
      for (const field of fields) register(layout, field, { entity: 'character' });
    }
    const stageHint = {
      translate: (source) => {
        const key = ns.api.normalize(source);
        const output = ns.state.catalog?.ui.scopedEntries?.stageHint?.[key];
        return output ? source.replace(key, () => output) : ns.api.transform(source);
      },
    };
    for (const [layout, bounds] of [["dialog_stage_clear_hint", [550, 40, true]], ["event_karakuri_confirmation", [240, 40]]]) {
      for (const field of ["abilityName1", "abilityName2", "abilityName3"]) register(layout, field, { bounds, scope: stageHint });
    }
    for (const [layout, fields] of Object.entries({
      garden_insect_detail: { name: "insectBookName", type: "insectBook", area: "insectBookArea",
        informationText: "insectBookDescription" },
      garden_insect_popup: { NameText: "insectBookName", DummyText: "insectBookName" },
      mini_game_kedama_game_select_character: { characterNameText: "kedamaCast" },
    })) {
      for (const [field, key] of Object.entries(fields)) {
        register(layout, field, { scope: {
          minFontSize: layout === "garden_insect_popup" ? 8 : undefined,
          translate: (source) => ns.state.catalog?.ui.scopedEntries?.[key]?.[source] ?? ns.api.transform(source),
        } });
      }
    }
    const miniGameQuestNations = new Set([
      "ブロッサムヒル", "ロータスレイク", "バナナオーシャン",
      "ベルガモットバレー", "ウィンターローズ", "リリィウッド",
    ]);
    const translateMiniGameQuest = (source) => {
      if (!ns.state.catalog || typeof source !== "string") return source;
      const ui = ns.state.catalog.ui;
      const scoped = ui.scopedEntries;
      const key = ns.api.normalize(source.replace(/<br\s*\/?>/giu, "\n"));
      const exact = scoped?.miniGameQuestTitles?.[key] ?? scoped?.miniGameQuestConditions?.[key];
      if (typeof exact === "string") return exact;
      const score = /^SCORE[ \u3000]*([0-9,]+)を獲得しよう$/u.exec(key);
      if (score) return `获得 ${score[1]} 分`;
      const nadeshiko = /^ナデシコ見参！！を([0-9,]+)回タイムアップまで\nプレイしよう$/u.exec(key);
      if (nadeshiko) return `游玩「石竹参上！」直至时间结束 ${nadeshiko[1]} 次`;
      const difficulty = /^(初級|中級|上級|最上級|極限級)を?([0-9,]+)回クリアしよう$/u.exec(key);
      if (difficulty) {
        const level = scoped?.miniGameDifficulty?.[difficulty[1]];
        if (level) return `通关${level} ${difficulty[2]} 次`;
      }
      const nation = /^([^<>\r\n]+?)(到達|まで走りぬこう)$/u.exec(key);
      if (nation && miniGameQuestNations.has(nation[1])) {
        const place = ui.entries?.[nation[1]];
        if (typeof place === "string") return (nation[2] === "到達" ? "抵达" : "一路奔跑抵达") + place;
      }
      return ns.api.transform(source);
    };
    const miniGameQuestScope = {
      translate: translateMiniGameQuest,
      isLocalized: (source) => translateMiniGameQuest(source) !== source,
    };
    for (const field of ["titleText", "conditionalText"]) {
      register("mini_game_quest_list_item", field, { scope: miniGameQuestScope });
    }
    const glossaryTitle = {
      translate: (source) => {
        const key = ns.api.normalize(source);
        const output = ns.state.catalog?.ui.entries[key];
        return output ? source.replace(key, () => output) : ns.api.transform(source);
      },
    };
    register("workroom_glossary_list", "titleText", { scope: glossaryTitle });
    register("workroom_glossary", "nameText", { scope: glossaryTitle });
    const sideLayouts = new Set(["gacha_right_char_preview", "garden_char_select_side_detail_normal",
      "knight_right_charapartyedit", "knight_right_charapartyedit_v2", "knight_right_charinfo",
      "knight_right_charinfo_simple", "knight_right_charsale", "knight_right_charsynthesis",
      "knight_right_karakuripartyedit", "knight_right_kiwami_dungeon_party_edit", "knight_right_sublimation",
      "knight_right_whalepartyedit", "work_room_gift_right_charainfo"].map(name => layouts[name]).filter(Boolean));
    for (const method of ["getText", "getAutoCenteringText"]) {
      ns.patchProto(type, method, "layout-fields", (original) => function (key, ...args) {
        const field = original.call(this, key, ...args);
        const layout = this._layoutName;
        if (layout === layouts.equip_evolution_material && key === "UseMaterialName") {
          const separator = this.children?.find(child => child.text === "を");
          if (separator) separator.text = "×";
        }
        if (!field || typeof field !== "object") return field;
        if (key === "SkillName" && sideLayouts.has(layout) && !byLayout.get(layout)?.has(key)) {
          const component = Object.values(type._layoutJSON?.[layout] ?? {}).find(entry => entry.name === key);
          if (component?.w > 0 && component.h > 0) {
            const bounds = [component.w, component.h];
            const fields = byLayout.get(layout) ?? new Map();
            fields.set(key, { bounds, skill: { bounds } });
            byLayout.set(layout, fields);
          }
        }
        const spec = byLayout.get(layout)?.get(key);
        if (layout === layouts.knight_detail_ref_window && spec && this.description?.multiStyleText) {
          ns.ensureMeta(this.description.multiStyleText).nativeWrap = spec.bounds;
          ns.patchSetter(Object.getPrototypeOf(this), "detailText", "detail-window:wrap", (setDescription) => function (value) {
            if (value?.multiStyleText) ns.ensureMeta(value.multiStyleText).nativeWrap = spec.bounds;
            return setDescription.call(this, value);
          });
        }
        if (spec && ns.getMeta(field).layoutSpec !== spec) {
          if (spec.literal) ns.api.protectText(field);
          const meta = Object.assign(ns.ensureMeta(field), spec, { layoutSpec: spec });
          if (spec.skill?.nativeName && (spec.skill.title || spec.whaleBounds)) {
            const entries = Object.values(type._layoutJSON?.[layout] ?? {});
            const label = entries.find(entry => entry.name === key);
            const rate = entries.find(entry => entry.name === (spec.skill.title ? "SkillsRate" : "skillRate"));
            if (rate?.x > label?.x) {
              const width = rate.x - label.x;
              meta.skill = { ...spec.skill, availableWidth: () => width };
            }
          }
          field.dirty = true;
        }
        return field;
      });
    }
    ns.markPatched(type, "layout-index");
  }
  function installWrapBounds(game) {
    const ui = game?.ui?.layout;
    const knight = game?.scenedata?.SceneKnight;
    const list = ui?.BasicListParameter;
    const lineHeight = field => Number(field.style?.lineHeight) || Number(field.style?.fontSize) + 4;
    for (const [type, method, boundsFor] of [
      [ui?.NewsListParameter, "createBase", (field, row) =>
        field.name === "title" && field.text === row.textSubB ? [440, 2 * lineHeight(field) + 4] : undefined],
      [ui?.PresentListParameter, "create", (field, row) => {
        if (field.name !== list?.TEXT_SUB_A || field.text !== row.textSubA) return;
        const width = field.style.wordWrapWidth;
        const maxHeight = 2 * lineHeight(field) + 4;
        if (ns.api.translatePresentSource(field.text) === field.text) return [width, maxHeight];
        const height = row.TEXT_POS_Y - field.y - 2;
        const bounds = [width, height > 0 ? Math.min(height, maxHeight) : maxHeight];
        ns.api.markScopedText(field, ns.api.translatePresentSource, bounds, undefined, 8);
        return bounds;
      }],
      [game?.scenedata?.SceneEventPage?.SwanBoatRaceLayer, "createTipsterIconMouseOverPopupExplanationText", (field, row) =>
        field === row._tipsterIconMouseOverPopupExplanationText ?
          [350, Math.max(40, (row._tipsterIconMouseOverPopup?.texture?.orig?.height || 110) - field.y - 4)] : undefined],
      [knight?.RightSpaceGachaCharaInfo, "setCharacterAbilityDescriptionText", (field, row) =>
        ns.state.gachaTextMode(row.layouter ?? field) !== "original" && field === row.getText("AbilityDescription") ?
          [295, 200] : undefined],
    ]) {
      ns.patchProto(type, method, "layout:wrap-bounds", (original) => function (...args) {
        const previous = ns.state.wrapBounds;
        ns.state.wrapBounds = field => boundsFor(field, this);
        try { return original.apply(this, args); }
        finally { ns.state.wrapBounds = previous; }
      });
    }
    ns.patchProto(ui?.PresentListParameter, "create", "present-dates", (original) => function (...args) {
      const row = original.apply(this, args);
      const field = row?.getChildByName?.(list?.TEXT_SUB_B);
      if (field && ns.api.translatePresentDate(field.text) !== field.text) {
        const width = game.system?.Platform?.isPCHTML5 ? this.WORDWRAPWIDTH_PC : this.WORDWRAPWIDTH_SP;
        const bounds = width > 0 ? [width, lineHeight(field) + 4, true] : undefined;
        ns.api.markScopedText(field, ns.api.translatePresentDate, bounds);
      }
      return row;
    });
    const mapLayer = game?.scenedata?.SceneTrueWorldMap?.AbstractTrueWorldMapLayer;
    ns.patchProto(mapLayer, "addCenterAlignedText", "world-map-label", (original) => function (source, style, area) {
      const label = original.call(this, source, style, area);
      const entries = ns.state.catalog?.ui.entries;
      if (!entries || !Object.hasOwn(entries, source)) return label;
      const output = entries[source];
      if (output === source ||
          !ns.api.sameTags(source, output) || ns.api.numbers(source) !== ns.api.numbers(output)) return label;
      ns.api.markScopedText(label, value => value.replace(source, () => output), undefined, undefined, undefined, () => true);
      if (area?.width > 0 && ns.state.fontReady) ns.api.fitRenderedRichText(label, [area.width, Infinity]);
      return label;
    });
    const masterCharacter = game?.masterdata?.MasterCharacterData;
    // Only scope the rendered sidebar rows. getInformationDisp also supplies the search index.
    function translateSidebarRow(source) {
      const catalog = ns.state.catalog;
      const row = /^(所属国家：|タイプ：|品種：|戦闘スキル：)([^<>\r\n]+)$/u.exec(source);
      if (!catalog || !row) return source;
      const [, label, body] = row;
      const entries = catalog.ui.entries;
      const value = (Object.hasOwn(entries, body) ? entries[body] : undefined) ??
        (label === "品種：" ? catalog.character.entries[body] : undefined);
      return (entries[label] ?? label) + (value && ns.api.numbers(body) === ns.api.numbers(value) ? value : body);
    }
    ns.patchProto(masterCharacter, "getInformationDispList", "layout:character-information", (original) => function (width, ...args) {
      const rows = original.call(this, width, ...args);
      if (!(width > 0)) return rows;
      for (const row of rows ?? []) {
        if (typeof row.text !== "string" || ns.state.gachaTextMode(row) === "original") continue;
        const bounds = [width, 35, true];
        if (translateSidebarRow(row.text) !== row.text) {
          ns.api.markScopedText(row, translateSidebarRow, bounds);
        } else if (ns.api.transform(row.text) !== row.text) {
          ns.ensureMeta(row).bounds = bounds;
          row.dirty = true;
        } else continue;
        row.x = (width - row.width) / 2;
      }
      return rows;
    });
  }

  Object.assign(ns.api, { installLayouter, installWrapBounds });
})();
