(() => {
  "use strict";
  const ns = window.__FKG_L10N__;
  const positions = {
    book: { x: 361, y: 478, width: 346, height: 105 },
    home: { right: 765, center: 568, y: 493, width: 340, height: 104 },
  };

  function resourceKey(url) {
    const match = /(?:^|\/)voice\/([cf])\/(\d+)\/([a-z0-9_]+)\.mp3(?:[?#].*)?$/u.exec(url);
    return match && match[1] + "/" + Number(match[2]) + "/" + match[3];
  }

  function installVoiceSubtitles(app, pixi, howl) {
    const manager = app?.resourcemanager?.VocieManagerForHowlerJs;
    const resources = app?.resourcemanager?.ResourceURL;
    const scenes = app?.scenes;
    const Home = scenes?.SceneMyPage;
    const Book = scenes?.SceneWorkRoomBookVoice;
    if (!Home || !Book || !pixi?.Graphics || !pixi?.Text || !resources?.hash ||
        typeof howl?.prototype?.init !== "function" || typeof manager?.prototype?.playHowl !== "function" ||
        ns.hasPatch(manager.prototype, "voice-subtitles")) return;

    let active;
    let loaded;
    let captions;
    const sceneVersions = new WeakMap();

    function currentScene() {
      return scenes.SceneIndex?.Instance?.CurrentScene;
    }

    function characterKey(scene) {
      if (scene instanceof Book) return scene._targetBookCharacter?.characterId;
      const character = scene.myPageCharacterUseBustup;
      return scene.isDeputyLeaderNazuna ? "nazuna" : character?.skinCharacterId;
    }

    function captionFor(url) {
      const dictionary = ns.state.catalog?.voiceSubtitles;
      if (dictionary !== loaded) {
        loaded = dictionary;
        captions = new Map();
        for (const [key, caption] of Object.entries(dictionary ?? {})) {
          const hashed = resourceKey(resources.hash("voice/" + key + ".mp3", ".mp3"));
          captions.set(key, caption);
          if (hashed) captions.set(hashed, caption);
        }
      }
      return captions?.get(resourceKey(url));
    }

    function clear() {
      if (!active) return;
      clearTimeout(active.hideTimer);
      active.panel.parent?.removeChild(active.panel);
      active.panel.destroy({ children: true });
      active = undefined;
    }

    function invalidate(scene) {
      sceneVersions.set(scene, (sceneVersions.get(scene) ?? 0) + 1);
      if (active?.scene === scene) clear();
    }

    function position(panel, scene) {
      const book = scene instanceof Book;
      panel.position.set(book ? positions.book.x :
        positions.home[scene.myPageCharacterUseBustupCenter ? "center" : "right"],
        book ? positions.book.y : positions.home.y);
    }

    function fitCaption(label, width, height) {
      label.scale.set(1);
      label.style.fontSize = 20;
      while (label.height > height - 12 && label.style.fontSize > 14) label.style.fontSize--;
      label.scale.set(Math.min(1, (height - 12) / label.height, (width - 24) / label.width));
    }

    function createPanel(scene, caption) {
      const { width, height } = scene instanceof Book ? positions.book : positions.home;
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

    let request;
    ns.patchProto(howl, "init", "voice-subtitles:init", (original) => function (options, ...args) {
      if (!request || options?.src?.[0] !== request.url) return original.call(this, options, ...args);
      const { manager: player, scene, version, character, url } = request;
      const playback = this;
      const listeners = {
        onplay(id) {
          if (sceneVersions.get(scene) !== version || currentScene() !== scene ||
              characterKey(scene) !== character || !scene.NowLayer || !player.soundList.includes(playback)) return;
          clear();
          const caption = captionFor(url);
          if (caption) active = { playback, id, scene, panel: createPanel(scene, caption) };
        },
        onend(id) {
          if (active?.playback !== playback || active.id !== id) return;
          clearTimeout(active.hideTimer);
          active.hideTimer = setTimeout(clear, 1000);
        },
      };
      const interrupt = (id) => {
        if (active?.playback === playback && (id == null || active.id === id)) clear();
      };
      for (const event of ["onstop", "onpause", "onplayerror", "onloaderror"]) listeners[event] = interrupt;

      // Autoplay can emit "play" during init if Howler already has the audio buffer.
      const scopedOptions = { ...options };
      for (const [event, listener] of Object.entries(listeners)) {
        scopedOptions[event] = function (...eventArgs) {
          listener(...eventArgs);
          return options[event]?.apply(this, eventArgs);
        };
      }
      return original.call(this, scopedOptions, ...args);
    });
    ns.patchProto(manager, "playHowl", "voice-subtitles:playHowl", (original) => function (url, ...args) {
      const scene = currentScene();
      if (!(scene instanceof Home || scene instanceof Book)) return original.call(this, url, ...args);
      const previous = request;
      request = { manager: this, scene, url, version: sceneVersions.get(scene), character: characterKey(scene) };
      try {
        return original.call(this, url, ...args);
      } finally {
        request = previous;
      }
    });
    ns.markPatched(manager.prototype, "voice-subtitles");

    ns.api.refreshVoiceSubtitleFont = () => {
      if (!active) return;
      const { width, height } = active.scene instanceof Book ? positions.book : positions.home;
      const label = active.panel.children[0];
      pixi.TextMetrics?.clearMetrics?.();
      label.dirty = true;
      fitCaption(label, width, height);
    };

    function clearBefore(type, method) {
      ns.patchProto(type, method, "voice-subtitles:" + method, (original) => function (...args) {
        invalidate(this);
        return original.apply(this, args);
      });
    }
    for (const type of [Home, Book]) {
      clearBefore(type, "onDeActivate");
      clearBefore(type, "destroy");
    }
    clearBefore(Book, "changeVoiceList");
    for (const method of ["buttonUiLeftAlignment", "buttonUiRightAlignment"]) {
      ns.patchProto(Home, method, "voice-subtitles:" + method, (original) => function (...args) {
        const result = original.apply(this, args);
        if (active?.scene === this) position(active.panel, this);
        return result;
      });
    }
    ns.patchProto(app.scenedata?.SceneMyPage?.MyPageCharacterUseBustup, "setCharacterId",
      "voice-subtitles:setCharacterId", (original) => function (...args) {
        const scene = currentScene();
        if (scene instanceof Home && scene.myPageCharacterUseBustup === this) invalidate(scene);
        return original.apply(this, args);
      });
    window.addEventListener("pagehide", () => {
      const scene = currentScene();
      if (scene) invalidate(scene);
    });
  }

  Object.assign(ns.api, { installVoiceSubtitles });
})();
