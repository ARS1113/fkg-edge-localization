(() => {
  "use strict";
  const ns = window.__FKG_L10N__;
  const diagnostics = (() => {
    try {
      if (window.localStorage?.getItem("fkg-voice-diagnostics") !== "1" &&
          window.sessionStorage?.getItem("fkg-voice-diagnostics") !== "1") return;
    } catch { return; }
    const counts = Object.create(null);
    const events = [];
    const plays = [];
    ns.state.voiceDiagnostics = { counts, events, plays };
    return { counts, events, plays };
  })();
  let sequence = 0;

  function traceVoice(event, play, id, details) {
    if (!diagnostics) return;
    const { counts, events } = diagnostics;
    counts[event] = (counts[event] ?? 0) + 1;
    if (events.length === 2000) events.shift();
    events.push({ event, at: performance.now(), play: play?.number, scene: play?.type,
      version: play?.version, resource: play?.resource, id, ...details });
  }
  const positions = {
    book: { x: 361, y: 478, width: 346, height: 105 },
    home: { right: 765, center: 568, y: 493, width: 340, height: 104 },
  };

  function resourceKey(url) {
    const match = /(?:^|\/)voice\/([cf])\/(\d+)\/([a-z0-9_]+)\.mp3(?:[?#].*)?$/u.exec(url);
    return match && match[1] + "/" + Number(match[2]) + "/" + match[3];
  }

  const runtimes = new WeakMap();

  function createRuntime(app) {
    let pixi;
    let active;
    let pending;
    let loaded;
    let captions;
    let howlType;
    let lastError;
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

    function failure(play) {
      if (play.type === "other") return "outside-scene";
      if (versionOf(play.scene) !== play.version || inactiveScenes.has(play.scene) || currentScene() !== play.scene) return "scene-changed";
      if (!characterMatches(play)) return "character-changed";
      if (!play.scene.NowLayer || !pixi?.Graphics || !pixi?.Text ||
          typeof pixi?.TextMetrics?.measureText !== "function") return "layer-unavailable";
      if (!play.manager.soundList.includes(play.playback)) return "playback-removed";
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
      if (active.afterRender) active.renderer.off("postrender", active.afterRender);
      active.panel.parent?.removeChild(active.panel);
      active.panel.destroy({ children: true });
      active = undefined;
    }

    function invalidate(scene) {
      sceneVersions.set(scene, versionOf(scene) + 1);
      if (pending?.scene === scene) pending = undefined;
      if (active?.scene === scene) clear();
    }

    function position(panel, scene) {
      const book = isBook(scene);
      panel.position.set(book ? positions.book.x :
        positions.home[scene.myPageCharacterUseBustupCenter ? "center" : "right"],
        book ? positions.book.y : positions.home.y);
    }

    function fitCaption(label, width, height) {
      const started = diagnostics && performance.now();
      const style = label.style.clone();
      // Match the texture dimensions used by the game's Text.updateText.
      const resolution = pixi.settings?.CUSTOM_TEXT_RESOLUTION_OVERRIDE ?? label.resolution;
      const dimension = value => Math.ceil((Math.max(1, value) + 2 * style.padding) * resolution) / resolution;
      for (let size = 20; size >= 14; size--) {
        style.fontSize = size;
        if (!ns.state.fontReady) fallbackFontMetrics.add(style.toFontString());
        const measured = pixi.TextMetrics.measureText(label.text, style, style.wordWrap);
        const measuredHeight = dimension(measured.height);
        if (measuredHeight <= height - 12 || size === 14) {
          label.style.fontSize = size;
          label.scale.set(Math.min(1, (height - 12) / measuredHeight, (width - 24) / dimension(measured.width)));
          if (diagnostics) traceVoice("caption-fit", undefined, undefined, { attempts: 21 - size, size, fitMs: performance.now() - started });
          break;
        }
      }
    }

    function createPanel(scene, caption) {
      const { width, height } = isBook(scene) ? positions.book : positions.home;
      const panel = new pixi.Graphics();
      panel.interactive = false;
      panel.interactiveChildren = false;
      panel.beginFill(0xffffff, 0.5).drawRect(-width / 2, -height / 2, width, height).endFill();
      const label = new pixi.Text(caption, ns.api.useChineseFont({
        fontSize: 20,
        fontWeight: "700",
        fill: 0x000000,
        align: "center",
        breakWords: true,
        wordWrap: true,
        wordWrapWidth: width - 24,
      }));
      ns.api.protectText(label);
      label.anchor.set(0.5);
      fitCaption(label, width, height);
      panel.addChild(label);
      position(panel, scene);
      scene.NowLayer.addChild(panel);
      return panel;
    }

    function show(play, caption) {
      const { playback, id, scene } = play;
      const start = diagnostics && performance.now();
      const displayed = { playback, id, scene, panel: createPanel(scene, caption) };
      active = displayed;
      if (play.sample) play.sample.shown = true;
      if (diagnostics) {
        traceVoice("panel-mounted", play, id, { buildMs: performance.now() - start, length: caption.length });
        const renderer = window.game?.GameMain?.getSharedInstance?.()?.getRenderer?.();
        if (renderer?.once && renderer.off) {
          displayed.renderer = renderer;
          displayed.afterRender = () => {
            delete displayed.afterRender;
            if (active === displayed) traceVoice("first-render", play, id);
          };
          renderer.once("postrender", displayed.afterRender);
        }
      }
    }

    function deliver(play) {
      const caption = captionFor(play.resource);
      if (play.sample) play.sample.translated = Boolean(caption);
      if (caption) show(play, caption);
      else traceVoice("missing-translation", play, play.id);
    }

    ns.api.onVoiceSubtitlesReady = () => {
      if (diagnostics) {
        for (const sample of diagnostics.plays) {
          if (sample.translated === undefined) sample.translated = Boolean(captionFor(sample.resource));
        }
      }
      const play = pending;
      pending = undefined;
      if (!play) return;
      const caption = captionFor(play.resource);
      if (play.sample) play.sample.translated = Boolean(caption);
      const reason = failure(play);
      if (reason || !play.playback.playing(play.id)) {
        traceVoice(reason ?? "playback-ended", play, play.id);
      } else if (caption) show(play, caption);
      else traceVoice("missing-translation", play, play.id);
    };

    let request;
    function installHowl(howl) {
      if (howl === howlType || typeof howl?.prototype?.init !== "function") return;
      if (ns.patchProto(howl, "init", "voice-subtitles:init", original => function (options, ...args) {
        if (!request || options?.src?.[0] !== request.url) return original.call(this, options, ...args);
        const play = { ...request, playback: this };
        const listeners = {
          onplay(id) {
            play.id = id;
            traceVoice("onplay", play, id, { actualScene: sceneType(currentScene()) });
            if (play.type !== "other" && diagnostics) {
              const { plays } = diagnostics;
              if (plays.length === 1000) plays.shift();
              play.sample = { number: play.number, scene: play.type, resource: play.resource,
                translated: ns.state.voiceSubtitles === undefined ? undefined : Boolean(captionFor(play.resource)), shown: false };
              plays.push(play.sample);
            }
            const reason = failure(play);
            if (reason) {
              traceVoice(reason, play, id);
              return;
            }
            clear();
            pending = undefined;
            if (ns.state.voiceSubtitles === undefined) {
              pending = play;
              traceVoice("dictionary-pending", play, id);
            } else deliver(play);
          },
          onend(id) {
            traceVoice("onend", play, id);
            if (owns(pending, play.playback, id)) pending = undefined;
            if (!owns(active, play.playback, id)) return;
            clearTimeout(active.hideTimer);
            active.hideTimer = setTimeout(clear, 1000);
          },
        };
        for (const event of ["onstop", "onpause", "onplayerror", "onloaderror"]) {
          listeners[event] = id => {
            traceVoice(event, play, id);
            if (owns(pending, play.playback, id)) pending = undefined;
            if (owns(active, play.playback, id)) clear();
          };
        }
        const scopedOptions = { ...options };
        for (const [event, listener] of Object.entries(listeners)) {
          scopedOptions[event] = function (...eventArgs) {
            try { listener(...eventArgs); }
            catch (error) { traceVoice("listener-error", play, eventArgs[0], { step: event, error: String(error) }); }
            return options[event]?.apply(this, eventArgs);
          };
        }
        return original.call(this, scopedOptions, ...args);
      })) traceVoice("howl-hooked");
      howlType = howl;
    }

    function installManager(manager) {
      const patched = ns.patchProto(manager, "playHowl", "voice-subtitles:playHowl", original => function (url, ...args) {
        const previous = request;
        request = undefined;
        try {
          const scene = currentScene();
          const type = sceneType(scene);
          if (type !== "other" || diagnostics) {
            try { installHowl(window.Howl ?? howlType); }
            catch (error) { traceVoice("install-error", undefined, undefined, { step: "Howl.init", error: String(error) }); }
            request = { manager: this, scene, type, url, resource: resourceKey(url),
              number: diagnostics ? ++sequence : undefined, version: scene ? versionOf(scene) : 0,
              character: type === "book" ? scene._targetBookCharacter?.characterId : scene?.myPageCharacterUseBustup,
              nazuna: type === "home" && Boolean(scene.isDeputyLeaderNazuna) };
            traceVoice("playHowl", request);
          }
        } catch (error) {
          traceVoice("request-error", undefined, undefined, { error: String(error) });
          request = undefined;
        }
        try { return original.call(this, url, ...args); }
        finally { request = previous; }
      });
      if (patched) traceVoice("manager-hooked");
      return patched;
    }

    ns.api.refreshVoiceSubtitleFont = () => {
      for (const font of fallbackFontMetrics) pixi?.TextMetrics?.clearMetrics?.(font);
      fallbackFontMetrics.clear();
      if (!active) return;
      const { width, height } = isBook(active.scene) ? positions.book : positions.home;
      const label = active.panel.children[0];
      label.dirty = true;
      fitCaption(label, width, height);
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
      const steps = [
        ["manager-hook", () => {
          if (app.resourcemanager?.ResourceURL?.hash) managerHooked = installManager(manager) || managerHooked;
        }],
        ["scene-hooks", () => installScenes(Home, Book, Bustup, Nazuna)],
        ["Howl.init", () => installHowl(howl ?? window.Howl)],
      ];
      let failure;
      let sceneHooksReady = true;
      for (const [step, install] of steps) {
        try { install(); }
        catch (error) {
          if (step === "scene-hooks") sceneHooksReady = false;
          failure = step + ": " + String(error);
          if (lastError !== failure) traceVoice("install-error", undefined, undefined, { step, error: String(error) });
        }
      }
      lastError = failure;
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

  Object.assign(ns.api, { installVoiceSubtitles, traceVoice });
})();
