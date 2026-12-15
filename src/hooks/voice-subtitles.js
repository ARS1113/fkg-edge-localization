(() => {
  "use strict";
  const ns = window.__FKG_L10N__;
  const positions = {
    book: { x: 361, y: 478, width: 346, height: 105, maxHeight: 155 },
    home: { right: 765, center: 568, y: 493, width: 340, height: 104 },
    revisedHome: { right: 730, center: 430, y: 424 },
  };
  const horizontalPadding = 16;
  const verticalPadding = 10;
  const minFontSize = 12;
  const lineHeightRatio = 1.18;

  function resourceKey(url) {
    const match = /(?:^|\/)voice\/([cf])\/(\d+)\/([a-z0-9_]+)\.mp3(?:[?#].*)?$/u.exec(url);
    return match && match[1] + "/" + Number(match[2]) + "/" + match[3];
  }

  function opacityToAlpha(percent, fallback) {
    return Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) / 100 : fallback;
  }

  const runtimes = new WeakMap();

  function createRuntime(app) {
    let pixi;
    let active;
    let pending;
    let loaded;
    let captions;
    let howlType;
    const sceneVersions = new WeakMap();
    const inactiveScenes = new WeakSet();
    const fallbackFontMetrics = new Set();

    const scenes = () => app.scenes;
    const currentScene = () => scenes()?.SceneIndex?.Instance?.CurrentScene;
    const isHome = scene => Boolean(scenes()?.SceneMyPage && scene instanceof scenes().SceneMyPage);
    const isBook = scene => Boolean(scenes()?.SceneWorkRoomBookVoice && scene instanceof scenes().SceneWorkRoomBookVoice);
    const sceneType = scene => isHome(scene) ? "home" : isBook(scene) ? "book" : "other";
    const versionOf = scene => sceneVersions.get(scene) ?? 0;

    function characterMatches(play) {
      const { scene, type, character, nazuna } = play;
      return type === "book" ? scene._targetBookCharacter?.characterId === character :
        scene.myPageCharacterUseBustup === character && Boolean(scene.isDeputyLeaderNazuna) === nazuna;
    }

    function canShow(play) {
      return play.type !== "other" && versionOf(play.scene) === play.version &&
        !inactiveScenes.has(play.scene) && currentScene() === play.scene && characterMatches(play) &&
        Boolean(play.scene.NowLayer && pixi?.Graphics && pixi?.Text) &&
        typeof pixi?.TextMetrics?.measureText === "function" && play.manager.soundList.includes(play.playback);
    }

    function owns(record, playback, id) {
      return record && record.playback === playback && (id == null || record.id === id);
    }

    function captionFor(resource) {
      const dictionary = ns.state.voiceSubtitles;
      if (dictionary !== loaded) {
        loaded = dictionary;
        captions = new Map();
        const resources = app.resourcemanager.ResourceURL;
        for (const [key, caption] of Object.entries(dictionary ?? {})) {
          const hashed = resourceKey(resources.hash("voice/" + key + ".mp3", ".mp3"));
          captions.set(key, caption);
          if (hashed) captions.set(hashed, caption);
        }
      }
      return captions?.get(resource);
    }

    function clear() {
      if (!active) return;
      clearTimeout(active.hideTimer);
      active.panel.parent?.removeChild(active.panel);
      active.panel.destroy({ children: true });
      active = undefined;
    }

    function invalidate(scene) {
      sceneVersions.set(scene, versionOf(scene) + 1);
      if (pending?.scene === scene) pending = undefined;
      if (active?.scene === scene) clear();
    }

    function position(panel, scene, actualHeight) {
      const book = isBook(scene);
      if (book) {
        const height = actualHeight ?? positions.book.height;
        panel.position.set(positions.book.x, positions.book.y - (height - positions.book.height) / 2);
        return;
      }
      const layout = app.consts?.layouts_version?.home === "45245a158149f18570823b7d49f84656"
        ? positions.revisedHome : positions.home;
      panel.position.set(layout[scene.myPageCharacterUseBustupCenter ? "center" : "right"], layout.y);
    }

    function drawBox(panel, width, height) {
      panel.clear?.();
      const backgroundAlpha = opacityToAlpha(ns.config?.voiceSubtitleBoxOpacity, 0.5);
      panel.beginFill(0xffffff, backgroundAlpha).drawRect(-width / 2, -height / 2, width, height).endFill();
    }

    function fitCaption(label, box) {
      const { width, height: baseHeight } = box;
      const maxHeight = box.maxHeight ?? baseHeight;
      const wrapWidth = width - horizontalPadding;
      const style = label.style.clone();
      style.wordWrapWidth = wrapWidth;
      // Match the texture dimensions used by the game's Text.updateText.
      const resolution = pixi.settings?.CUSTOM_TEXT_RESOLUTION_OVERRIDE ?? label.resolution;
      const dimension = value => Math.ceil((Math.max(1, value) + 2 * style.padding) * resolution) / resolution;
      const measureAt = (size, targetWrap = wrapWidth) => {
        style.fontSize = size;
        style.lineHeight = Math.round(size * lineHeightRatio);
        style.wordWrapWidth = targetWrap;
        if (!ns.state.fontReady) fallbackFontMetrics.add(style.toFontString());
        const measured = pixi.TextMetrics.measureText(label.text, style, style.wordWrap);
        return { measured, width: dimension(measured.width), height: dimension(measured.height) };
      };
      const apply = (size, targetWrap, scale, boxHeight, measured, measuredHeight) => {
        const lines = measured.lines?.length ?? Math.round(measuredHeight / Math.max(1, style.lineHeight));
        label.style.fontSize = size;
        label.style.lineHeight = Math.round(size * lineHeightRatio);
        label.style.wordWrapWidth = targetWrap;
        label.style.align = lines >= 4 ? "left" : "center";
        label.scale.set(scale);
        return boxHeight;
      };

      let result;
      for (let size = 20; size >= 14; size--) {
        result = measureAt(size);
        if (result.height <= baseHeight - verticalPadding) {
          return apply(size, wrapWidth, Math.min(1, wrapWidth / result.width), baseHeight, result.measured, result.height);
        }
      }

      if (maxHeight > baseHeight && result.height <= maxHeight - verticalPadding) {
        const expanded = Math.min(maxHeight, Math.max(baseHeight, Math.ceil(result.height + verticalPadding)));
        return apply(14, wrapWidth, Math.min(1, wrapWidth / result.width), expanded, result.measured, result.height);
      }

      for (let size = 13; size >= minFontSize; size--) {
        result = measureAt(size);
        if (result.height <= maxHeight - verticalPadding) {
          const boxHeight = maxHeight > baseHeight
            ? Math.min(maxHeight, Math.max(baseHeight, Math.ceil(result.height + verticalPadding)))
            : baseHeight;
          return apply(size, wrapWidth, Math.min(1, wrapWidth / result.width), boxHeight, result.measured, result.height);
        }
      }

      let targetWrap = wrapWidth;
      let scale = Math.min(1, (maxHeight - verticalPadding) / result.height, wrapWidth / result.width);
      if (scale < 1) {
        const widerWrap = Math.floor(wrapWidth / scale);
        const wider = measureAt(minFontSize, widerWrap);
        const widerScale = Math.min(1, (maxHeight - verticalPadding) / wider.height, wrapWidth / wider.width);
        if (widerScale > scale) {
          result = wider;
          targetWrap = widerWrap;
          scale = widerScale;
        }
      }
      return apply(minFontSize, targetWrap, scale, maxHeight, result.measured, result.height);
    }

    function createPanel(scene, caption) {
      const box = isBook(scene) ? positions.book : positions.home;
      const panel = new pixi.Graphics();
      panel.interactive = false;
      panel.interactiveChildren = false;
      const label = new pixi.Text(caption, ns.api.useChineseFont({
        fontSize: 20,
        lineHeight: Math.round(20 * lineHeightRatio),
        fontWeight: "700",
        fill: 0x000000,
        align: "center",
        breakWords: true,
        wordWrap: true,
        wordWrapWidth: box.width - horizontalPadding,
      }));
      label.alpha = opacityToAlpha(ns.config?.voiceSubtitleTextOpacity, 1);
      ns.api.protectText(label);
      label.anchor.set(0.5);
      const actualHeight = fitCaption(label, box);
      drawBox(panel, box.width, actualHeight);
      panel.addChild(label);
      position(panel, scene, actualHeight);
      scene.NowLayer.addChild(panel);
      return panel;
    }

    function deliver(play) {
      const caption = captionFor(play.resource);
      if (!caption) return;
      const { playback, id, scene } = play;
      active = { playback, id, scene, panel: createPanel(scene, caption) };
    }

    ns.api.onVoiceSubtitlesReady = () => {
      const play = pending;
      pending = undefined;
      if (play && canShow(play) && play.playback.playing(play.id)) deliver(play);
    };

    let request;
    function installHowl(howl) {
      if (howl === howlType || typeof howl?.prototype?.init !== "function") return;
      ns.patchProto(howl, "init", "voice-subtitles:init", original => function (options, ...args) {
        if (!request || options?.src?.[0] !== request.url) return original.call(this, options, ...args);
        const play = { ...request, playback: this };
        const listeners = {
          onplay(id) {
            play.id = id;
            if (!canShow(play)) return;
            clear();
            pending = undefined;
            if (ns.state.voiceSubtitles === undefined) pending = play;
            else deliver(play);
          },
          onend(id) {
            if (owns(pending, play.playback, id)) pending = undefined;
            if (!owns(active, play.playback, id)) return;
            clearTimeout(active.hideTimer);
            active.hideTimer = setTimeout(clear, 1000);
          },
        };
        for (const event of ["onstop", "onpause", "onplayerror", "onloaderror"]) {
          listeners[event] = id => {
            if (owns(pending, play.playback, id)) pending = undefined;
            if (owns(active, play.playback, id)) clear();
          };
        }
        const scopedOptions = { ...options };
        for (const [event, listener] of Object.entries(listeners)) {
          scopedOptions[event] = function (...eventArgs) {
            try { listener(...eventArgs); }
            catch { /* Preserve Howler and the original callback if subtitle rendering fails. */ }
            return options[event]?.apply(this, eventArgs);
          };
        }
        return original.call(this, scopedOptions, ...args);
      });
      howlType = howl;
    }

    function installManager(manager) {
      return ns.patchProto(manager, "playHowl", "voice-subtitles:playHowl", original => function (url, ...args) {
        const previous = request;
        request = undefined;
        try {
          const scene = currentScene();
          const type = sceneType(scene);
          if (type !== "other") {
            try { installHowl(window.Howl ?? howlType); }
            catch { /* The original voice must still play if Howl cannot be patched. */ }
            request = { manager: this, scene, type, url, resource: resourceKey(url),
              version: versionOf(scene),
              character: type === "book" ? scene._targetBookCharacter?.characterId : scene?.myPageCharacterUseBustup,
              nazuna: type === "home" && Boolean(scene.isDeputyLeaderNazuna) };
          }
        } catch {
          request = undefined;
        }
        try { return original.call(this, url, ...args); }
        finally { request = previous; }
      });
    }

    ns.api.refreshVoiceSubtitleFont = () => {
      for (const font of fallbackFontMetrics) pixi?.TextMetrics?.clearMetrics?.(font);
      fallbackFontMetrics.clear();
      if (!active) return;
      const box = isBook(active.scene) ? positions.book : positions.home;
      const label = active.panel.children[0];
      label.dirty = true;
      const actualHeight = fitCaption(label, box);
      drawBox(active.panel, box.width, actualHeight);
      position(active.panel, active.scene, actualHeight);
    };

    function before(type, method, callback) {
      ns.patchProto(type, method, "voice-subtitles:" + method, original => function (...args) {
        callback(this);
        return original.apply(this, args);
      });
    }

    function installScenes(Home, Book, Bustup, Nazuna) {
      const deactivate = scene => {
        inactiveScenes.add(scene);
        invalidate(scene);
      };
      for (const type of [Home, Book]) {
        before(type, "onActivate", scene => inactiveScenes.delete(scene));
        before(type, "onDeActivate", deactivate);
        before(type, "destroy", deactivate);
      }
      before(Book, "changeVoiceList", invalidate);
      for (const method of ["buttonUiLeftAlignment", "buttonUiRightAlignment"]) {
        ns.patchProto(Home, method, "voice-subtitles:" + method, original => function (...args) {
          const result = original.apply(this, args);
          if (active?.scene === this) position(active.panel, this);
          return result;
        });
      }
      const invalidateBustup = bustup => {
        const scene = currentScene();
        if (isHome(scene) && scene.myPageCharacterUseBustup === bustup) invalidate(scene);
      };
      before(Bustup, "setCharacterId", invalidateBustup);
      before(Bustup, "destroy", invalidateBustup);
      before(Nazuna, "destroy", invalidateBustup);
    }

    window.addEventListener("pagehide", () => {
      if (pending) invalidate(pending.scene);
      if (active) invalidate(active.scene);
    });

    let managerHooked = false;
    return (graphics, howl) => {
      pixi = graphics;
      const { SceneMyPage: Home, SceneWorkRoomBookVoice: Book } = scenes() ?? {};
      const { MyPageCharacterUseBustup: Bustup, MyPageNazuna: Nazuna } = app.scenedata?.SceneMyPage ?? {};
      const manager = app.resourcemanager?.VocieManagerForHowlerJs;
      // Isolate installation stages so later hooks can install independently.
      try {
        if (app.resourcemanager?.ResourceURL?.hash) managerHooked = installManager(manager) || managerHooked;
      } catch { /* Retry on the next installation pass. */ }
      let sceneHooksReady = true;
      try { installScenes(Home, Book, Bustup, Nazuna); }
      catch { sceneHooksReady = false; }
      try { installHowl(howl ?? window.Howl); }
      catch { /* The playback wrapper also attempts to install this hook. */ }
      return managerHooked && sceneHooksReady && Home && Book && Bustup && Nazuna && pixi?.Graphics && pixi?.Text &&
        typeof pixi?.TextMetrics?.measureText === "function" ? "manager-hooked" : "waiting";
    };
  }

  function installVoiceSubtitles(app, pixi, howl) {
    if (!app) return "waiting";
    if (app.system?.NativeSound?.instance != null) return "native";
    let install = runtimes.get(app);
    if (!install) runtimes.set(app, install = createRuntime(app));
    return install(pixi, howl);
  }

  ns.api.installVoiceSubtitles = installVoiceSubtitles;
})();
