(() => {
  "use strict";
  const ns = window.__FKG_L10N__;

  function installAvailable() {
    const game = typeof root === "undefined" ? window.root : root;
    ns.api.installGachaScope(game);
    ns.api.installFontMetrics(window.PIXI?.TextMetrics);
    ns.api.installText(window.PIXI?.Text?.prototype);
    ns.api.installStoryScripts(game?.scenedata?.SceneEventScript);
    ns.api.installCharacterStatTitles(game, window.PIXI);
    ns.api.installCharacterRoleDialog(game);
    ns.api.installEquipmentStatusPanel(game);
    ns.api.installMaterialStorage(game);
    ns.api.installItemTextLayout(game);
    ns.api.installPartyPreparationNotices(game);
    if (game) ns.api.installWhaleTextLayout(game);
    ns.api.installBattleSkillText(game);
    ns.api.installBattleText(game);
    ns.api.installRichItemMessages(game?.util?.StringUtil, game?.TEXT);
    ns.api.installExchangeConfirmations(game, window.PIXI);
    ns.api.installSkinShop(game);
    ns.api.installShopConfirmations(game);
    ns.api.installConfirmationTextBounds(game);
    ns.api.installUtilityScreens(game, window.PIXI);
    ns.api.installItemPackTitles(game);
    ns.api.installFlowerMemoryBook(game);
    ns.api.installExchangeSourceText(game);
    ns.api.installArchive(game);
    ns.api.installPopups(game);
    ns.api.installInputHints(game, window.fgui?.GTextInput);
    ns.api.installDomDialogs(game);
    ns.api.installLayouter(game);
    ns.api.installWrapBounds(game);
    ns.api.installTextTemplates(game);
    ns.api.installItemGetAll(game);
    ns.api.installPlayLog(game);
    ns.api.installMasterData(game);
    if (game) {
      ns.api.installMissionText(game);
      ns.api.installClaimText(game);
    }
    ns.api.installNavigationHelp(game);
    ns.api.installFairyTextMetrics(window.fgui?.GTextField);
    ns.api.installTexturePadding(window.fgui?.UITextField?.prototype);
    for (const constructor of [window.MultiStyleText, game?.util?.MultiStyleText]) {
      if (Object.hasOwn(constructor?.prototype ?? {}, "updateText")) {
        ns.api.installTexturePadding(constructor.prototype);
        ns.api.installText(constructor.prototype, true);
      }
    }
    ns.api.installCapacityLayout(game);
    ns.api.installRewardListLayout(game, window.PIXI);
    ns.api.installAutoFit(game?.ui?.parts?.AutoCenteringText?.prototype, game?.ui?.parts?.ANCHOR);
    if (game) ns.api.installBookProfile(game);
    ns.api.installGraphicPreview(game?.scenedata?.SceneOption?.GraphicOption?.prototype);
    ns.api.installAbilityLayout(game?.scenedata?.SceneKnight?.KnightDetail?.prototype);
    if (game) ns.api.installAbilityPopup(game);
    if (ns.state.catalog && game) {
      const knight = game.scenedata?.SceneKnight;
      ns.api.installListMenus(game, "CHARACTER", knight?.CHARA_SORT, ns.state.catalog.characterMenu);
      ns.api.installListMenus(game, "EQUIPMENT", knight?.EQUIP_SORT, ns.state.catalog.equipmentMenu);
      const menus = ns.state.catalog.additionalMenus;
      ns.api.installListMenus(game, "KINIGHT_FLOWER_MEMORY", knight?.FLOWER_MEMORY_SORTTYPE, menus?.flowerMemory, {
        filterType: "KNIGHT_FLOWER_MEMORY",
      });
      ns.api.installListMenus(game, "CHARACTER_QUEST", knight?.CHARA_QUEST_SORT_KEY, menus?.characterQuest, {
        filterIds: knight?.CHARA_QUEST_FILTER,
      });
      ns.api.installListMenus(game, "EQUIPMENT_MATERIAL", knight?.EQUIP_STORAGE_SORT, menus?.storage);
      ns.api.installListMenus(game, "EQUIPMENT_MATERIAL_SELL", knight?.EQUIP_STORAGE_SORT, menus?.storage);
      ns.api.installListMenus(game, "EQUIPMENT_SYNTHESIS_MATERIAL_SELECT", knight?.EQUIP_STORAGE_SORT, menus?.storage);
      ns.api.installListMenus(game, "WHALE_CRUISER", game.scenedata?.SceneWhaleChara?.WHALE_CRUISER_SORT_KEY, menus?.whaleCruiser);
      ns.api.installListMenus(game, "KARAKURI_CHARACTER", knight?.CHARA_SORT, ns.state.catalog.characterMenu, { filterType: "CHARACTER" });
      ns.api.installFormationSort(game, menus?.formation);
      ns.api.installPresetNames(game);
      ns.api.installPlayerText(game);
      ns.api.installLeaderCard(game);
      ns.api.installGeneralMenus(game, ns.state.catalog.generalMenus);
      ns.api.refreshMasterData(game);
    }
  }

  function start() {
    ns.state.fontReady = false;
    ns.api.installCatalog();
    window.addEventListener('message', (event) => {
      if (event.source === window && event.origin === location.origin &&
          event.data?.channel === ns.api.channel && event.data.type === 'font-ready' &&
          event.data.status === 'loaded' && !ns.state.fontReady) {
        ns.state.fontReady = true;
        ns.state.fontStatus = event.data.status;
        ns.api.traceVoice("font-ready");
        ns.invalidateVisibleText();
        ns.api.refreshVoiceSubtitleFont?.();
        console.info('[FKG 汉化] 字体', ns.state.fontStatus);
      }
    });
    let timer;
    let attempts = 0;
    let gameReady = false;
    let lastInstallError;
    let voiceStatus;
    let observingCatalogFrame = false;
    function tick() {
      attempts++;
      const app = typeof root === "undefined" ? window.root : root;
      try {
        const status = ns.api.installVoiceSubtitles(app, window.PIXI, window.Howl);
        if (voiceStatus !== status) ns.api.traceVoice("voice-install-state", undefined, undefined, { status });
        voiceStatus = status;
      } catch (error) {
        ns.api.traceVoice("install-error", undefined, undefined, { step: "bootstrap-voice", error: String(error) });
        voiceStatus = "waiting";
      }
      if (!ns.state.catalog) {
        ns.api.traceVoice("catalog-request");
        ns.api.send({ type: "catalog-request" });
      }
      let installed = false;
      try {
        installAvailable();
        installed = true;
      } catch (error) {
        if (lastInstallError !== String(error)) {
          lastInstallError = String(error);
          ns.api.traceVoice("install-error", undefined, undefined, { step: "general-modules", error: String(error) });
          console.warn('[FKG 汉化] 游戏接口安装失败', error);
        }
      }
      gameReady = Boolean(installed && app?.masterdata?.MasterData?.prototype?.SetMasterData &&
        app?.ui?.layout?.Layouter?.prototype?.getText && app?.util?.StringUtil?.convertHtml &&
        app?.scenes?.SceneDialogMessage && window.PIXI?.Text && (window.MultiStyleText || app?.util?.MultiStyleText));
      if (gameReady && !ns.state.gameReady) ns.api.traceVoice("game-ready");
      ns.state.gameReady = gameReady;
      ns.state.voiceInstallStatus = voiceStatus;
      if (ns.state.voiceDiagnostics && ns.state.catalog && !observingCatalogFrame) {
        const renderer = window.game?.GameMain?.getSharedInstance?.()?.getRenderer?.();
        if (renderer?.once) {
          observingCatalogFrame = true;
          renderer.once("postrender", () => ns.api.traceVoice("first-render-with-catalog"));
        }
      }
      const ready = gameReady && (voiceStatus === "manager-hooked" || voiceStatus === "native") &&
        ns.state.catalog && document.readyState === "complete";
      if (ready || attempts >= 180) {
        if (!ready) ns.api.traceVoice("polling-limit", undefined, undefined, { voiceStatus, gameReady, catalog: Boolean(ns.state.catalog) });
        if (timer !== undefined) clearInterval(timer);
        timer = undefined;
        ns.state.polling = false;
      }
    }
    timer = setInterval(tick, 250);
    ns.state.polling = true;
    window.addEventListener("load", tick, { once: true });
    window.addEventListener("message", (event) => {
      if (event.source === window && event.origin === location.origin &&
          event.data?.channel === ns.api.channel && event.data.type === "catalog") tick();
    });
    window.addEventListener("pagehide", (event) => {
      if (!event.persisted) {
        clearInterval(timer);
        ns.state.polling = false;
      }
    });
    tick();
  }
  Object.assign(ns.api, { start });
})();
