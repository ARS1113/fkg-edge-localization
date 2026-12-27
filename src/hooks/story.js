(() => {
  "use strict";
  const ns = window.__FKG_L10N__;

  const PACK_CACHE_LIMIT = 4;
  const DEFAULT_PACK_TIMEOUT_MS = 3000;
  const legacyExtensionStoryPattern =
    /^chrome-extension:\/\/[^/]+\/locales\/zh-CN\/(character(?:%20| )story|main(?:%20| )and(?:%20| )event(?:%20| )story)\/([a-f0-9]{32}\.bin)$/u;

  const localizedChoices = new WeakSet();
  const storyMessageFiles = new WeakMap();
  const storyMessageSpeakers = new WeakMap();
  const loaderStates = new WeakMap();

  const packCache = new Map();
  const inflightPacks = new Map();
  const pendingRequests = new Map();
  let requestSeq = 0;
  let bridgeInstalled = false;

  function getStorySchema() {
    return typeof FKGStorySchema !== "undefined" ? FKGStorySchema : window.FKGStorySchema;
  }

  function getLoaderState(loader) {
    let state = loaderStates.get(loader);
    if (!state) {
      state = { token: 0, destroyed: false, patch: null, patchUrl: null };
      loaderStates.set(loader, state);
    }
    return state;
  }

  function getCachedStoryPack(pack) {
    if (!packCache.has(pack)) return null;
    const doc = packCache.get(pack);
    packCache.delete(pack);
    packCache.set(pack, doc);
    return doc;
  }

  function putCachedStoryPack(pack, doc) {
    if (packCache.has(pack)) {
      packCache.delete(pack);
    } else if (packCache.size >= PACK_CACHE_LIMIT) {
      const oldest = packCache.keys().next().value;
      if (oldest !== undefined) packCache.delete(oldest);
    }
    packCache.set(pack, doc);
  }

  function clearStoryPackCache() {
    packCache.clear();
  }

  function getStoryPackCacheKeys() {
    return [...packCache.keys()];
  }

  function ensurePackBridge() {
    if (bridgeInstalled || typeof window.addEventListener !== "function") return;
    bridgeInstalled = true;
    window.addEventListener("message", (event) => {
      const message = event.data;
      if (event.source !== window || event.origin !== location.origin ||
          message?.channel !== ns.api.channel || message.type !== "story-pack-response") return;
      const pending = pendingRequests.get(message.requestId);
      if (!pending) return;
      clearTimeout(pending.timer);
      pendingRequests.delete(message.requestId);
      if (message.error || !message.data) {
        pending.resolve({ ok: false, data: null, error: message.error ?? "空剧情分包响应" });
      } else {
        pending.resolve({ ok: true, data: message.data, error: null });
      }
    });
  }

  function requestStoryPack(pack, timeoutMs) {
    const schema = getStorySchema();
    if (!schema?.isSafePackPath(pack)) {
      console.warn("[FKG 汉化] 略过非法剧情分包路径", pack);
      return Promise.resolve(null);
    }
    const cached = getCachedStoryPack(pack);
    if (cached) return Promise.resolve(cached);
    if (inflightPacks.has(pack)) return inflightPacks.get(pack);

    ensurePackBridge();
    const effectiveTimeout = Number.isFinite(timeoutMs) && timeoutMs > 0
      ? timeoutMs
      : (Number.isFinite(ns.api.storyPackRequestTimeoutMs) && ns.api.storyPackRequestTimeoutMs > 0
        ? ns.api.storyPackRequestTimeoutMs
        : DEFAULT_PACK_TIMEOUT_MS);

    const promise = new Promise((resolve) => {
      const requestId = "story-pack-" + (++requestSeq);
      const timer = setTimeout(() => {
        if (!pendingRequests.has(requestId)) return;
        pendingRequests.delete(requestId);
        resolve({ ok: false, data: null, error: "剧情分包加载超时(" + effectiveTimeout + "ms)" });
      }, effectiveTimeout);
      pendingRequests.set(requestId, { resolve, timer });
      try {
        ns.api.send({ type: "story-pack-request", requestId, pack });
      } catch (error) {
        clearTimeout(timer);
        pendingRequests.delete(requestId);
        resolve({ ok: false, data: null, error: String(error) });
      }
    }).then((response) => {
      inflightPacks.delete(pack);
      if (!response.ok) {
        console.warn("[FKG 汉化] 剧情分包加载失败，回退原版日文", pack, response.error);
        return null;
      }
      const kind = schema.detectStoryFileKind(response.data);
      if (kind !== "pack" && kind !== "maintenance") {
        console.warn("[FKG 汉化] 剧情分包格式无效，回退原版日文", pack);
        return null;
      }
      putCachedStoryPack(pack, response.data);
      return response.data;
    }, (error) => {
      inflightPacks.delete(pack);
      console.warn("[FKG 汉化] 剧情分包加载异常，回退原版日文", pack, error);
      return null;
    });

    inflightPacks.set(pack, promise);
    return promise;
  }

  function markStoryText(field, localized) {
    if (!field || ns.getMeta(field).story === localized) return;
    ns.ensureMeta(field).story = localized;
    field.dirty = true;
  }

  function applyJsonStoryPatch(story, manager, previousAnswers, patch) {
    const scripts = [
      ...(Array.isArray(manager._scripts) ? manager._scripts : []),
      ...(Array.isArray(manager._answerScripts) ? manager._answerScripts.slice(previousAnswers) : []),
    ];
    scripts.sort((a, b) => (a?.scriptIndex ?? 0) - (b?.scriptIndex ?? 0));

    const messScripts = [];
    const choiceScripts = [];
    const fullSkipScripts = [];
    for (const script of scripts) {
      if (story.MessageScript && script instanceof story.MessageScript && script._data) {
        messScripts.push(script);
      } else if (story.ChoiceScriptBase && script instanceof story.ChoiceScriptBase && Array.isArray(script._textList)) {
        choiceScripts.push(script);
      } else if (story.FullSkipDialogScript && script instanceof story.FullSkipDialogScript && script._data) {
        fullSkipScripts.push(script);
      }
    }

    let mismatchReason = null;
    if (messScripts.length !== patch.lines.length) {
      mismatchReason = `台词行数不一致 (patch=${patch.lines.length}, script=${messScripts.length})`;
    } else if (choiceScripts.length !== patch.choices.length) {
      mismatchReason = `选项组数不一致 (patch=${patch.choices.length}, script=${choiceScripts.length})`;
    } else {
      for (let i = 0; i < choiceScripts.length; i++) {
        if (choiceScripts[i]._textList.length !== patch.choices[i].length) {
          mismatchReason = `第 ${i} 组选项数量不一致 (patch=${patch.choices[i].length}, script=${choiceScripts[i]._textList.length})`;
          break;
        }
      }
    }
    if (!mismatchReason && patch.fullSkip !== null) {
      const expectedFullSkipCount = Array.isArray(patch.fullSkip) ? patch.fullSkip.length : 1;
      if (fullSkipScripts.length < expectedFullSkipCount ||
          (Array.isArray(patch.fullSkip) && fullSkipScripts.length !== patch.fullSkip.length)) {
        mismatchReason = `全跳过梗概数量不一致 (patch=${expectedFullSkipCount}, script=${fullSkipScripts.length})`;
      }
    }

    if (mismatchReason) {
      console.warn("[FKG 汉化] 剧情结构不匹配，整段回退原版日文", {
        storyId: patch.storyId,
        reason: mismatchReason,
      });
      return false;
    }

    for (let i = 0; i < messScripts.length; i++) {
      const data = messScripts[i]._data;
      data._message = patch.lines[i];
      storyMessageSpeakers.set(data, patch.speakers);
    }
    for (let i = 0; i < choiceScripts.length; i++) {
      const targetTexts = patch.choices[i];
      for (let j = 0; j < targetTexts.length; j++) {
        choiceScripts[i]._textList[j] = targetTexts[j];
      }
      localizedChoices.add(choiceScripts[i]);
    }
    if (patch.fullSkip !== null) {
      if (typeof patch.fullSkip === "string") {
        fullSkipScripts[0]._data._synopsis = patch.fullSkip;
      } else if (Array.isArray(patch.fullSkip)) {
        for (let i = 0; i < fullSkipScripts.length; i++) {
          fullSkipScripts[i]._data._synopsis = patch.fullSkip[i];
        }
      }
    }
    return true;
  }

  function installStoryScripts(story) {
    ensurePackBridge();

    ns.patchProto(story?.EventScriptLoader, "load", "story-scripts:loader-load", (original) => function (...args) {
      const state = getLoaderState(this);
      state.token++;
      state.destroyed = false;
      state.patch = null;
      state.patchUrl = null;
      return original.apply(this, args);
    });

    ns.patchProto(story?.EventScriptLoader, "destroy", "story-scripts:loader-destroy", (original) => function (...args) {
      const state = loaderStates.get(this);
      if (state) {
        state.destroyed = true;
        state.token++;
        state.patch = null;
        state.patchUrl = null;
      }
      return original.apply(this, args);
    });

    ns.patchProto(story?.EventScriptLoader, "complete", "story-scripts:loader-complete", (original) => function (urlLoader, ...args) {
      const state = getLoaderState(this);
      if (state.destroyed) return;

      const responseUrl = urlLoader?.resources?.[this._url]?.xhr?.responseURL ?? "";
      if (legacyExtensionStoryPattern.test(responseUrl)) {
        state.patch = null;
        state.patchUrl = null;
        return original.call(this, urlLoader, ...args);
      }

      const schema = getStorySchema();
      const storyIndex = ns.state.storyIndex ?? ns.state.catalog?.storyIndex ?? null;
      const hit = schema && storyIndex ? schema.lookupStoryIndex(storyIndex, this._url) : null;
      if (!hit) {
        state.patch = null;
        state.patchUrl = null;
        return original.call(this, urlLoader, ...args);
      }

      const cachedDoc = getCachedStoryPack(hit.pack);
      if (cachedDoc) {
        const patch = schema.resolveStoryPatchFromDoc(cachedDoc, hit.storyId);
        if (!patch) {
          console.warn("[FKG 汉化] 剧情分包缺少目标剧情，回退原版日文", hit.pack, hit.storyId);
        }
        state.patch = patch;
        state.patchUrl = patch ? this._url : null;
        return original.call(this, urlLoader, ...args);
      }

      const myToken = state.token;
      const expectedUrl = this._url;
      requestStoryPack(hit.pack).then((doc) => {
        if (state.destroyed || state.token !== myToken || this._url !== expectedUrl) return;
        const patch = doc ? schema.resolveStoryPatchFromDoc(doc, hit.storyId) : null;
        if (doc && !patch) {
          console.warn("[FKG 汉化] 剧情分包缺少目标剧情，回退原版日文", hit.pack, hit.storyId);
        }
        state.patch = patch;
        state.patchUrl = patch ? expectedUrl : null;
        original.call(this, urlLoader, ...args);
      }, (error) => {
        console.warn("[FKG 汉化] 剧情分包异步注入异常，回退原版日文", hit.pack, hit.storyId, error);
        if (state.destroyed || state.token !== myToken || this._url !== expectedUrl) return;
        state.patch = null;
        state.patchUrl = null;
        original.call(this, urlLoader, ...args);
      });
    });

    ns.patchProto(story?.EventScriptManager, "parse", "story-scripts:parse", (original) => function (csv, ...args) {
      const loader = this._loader;
      const loaderState = loader ? loaderStates.get(loader) : null;
      const jsonPatch = (loaderState?.patch && loader?.csvString === csv && loaderState.patchUrl === loader._url)
        ? loaderState.patch
        : null;
      const resource = !jsonPatch ? loader?._urlLoader?.resources?.[loader._url] : null;
      const responseUrl = resource?.xhr?.responseURL ?? "";
      const location = !jsonPatch && loader?.csvString === csv && legacyExtensionStoryPattern.exec(responseUrl);
      const localized = Boolean(jsonPatch || location);
      const previousAnswers = localized ? (this._answerScripts?.length ?? 0) : 0;
      const result = original.call(this, csv, ...args);
      if (jsonPatch) {
        applyJsonStoryPatch(story, this, previousAnswers, jsonPatch);
      } else if (location) {
        // The log keeps the same MessageScriptData objects used by the typewriter.
        for (const script of [...this._scripts, ...this._answerScripts.slice(previousAnswers)]) {
          if (script instanceof story.MessageScript && script._data) {
            storyMessageFiles.set(script._data, location[2]);
          }
          if (script instanceof story.ChoiceScriptBase) localizedChoices.add(script);
        }
      }
      return result;
    });

    const withStoryFields = (original) => function (script, ...args) {
      const jsonSpeakers = storyMessageSpeakers.get(script);
      const legacyFile = jsonSpeakers === undefined ? storyMessageFiles.get(script) : undefined;
      const localized = jsonSpeakers !== undefined || legacyFile !== undefined;
      markStoryText(this._name, localized);
      markStoryText(this._message, localized);
      const result = original.call(this, script, ...args);
      // The script keeps the original name used by the stage commands.
      const names = jsonSpeakers ?? (legacyFile !== undefined ? ns.state.catalog?.storySpeakers?.[legacyFile] : undefined);
      const name = this._name?.text;
      if (names && Object.hasOwn(names, name)) this._name.text = names[name];
      return result;
    };
    ns.patchProto(story?.EventSceneMessageWindow, "startMessage", "story-scripts:startMessage", withStoryFields);
    ns.patchProto(story?.EventSceneLogMessage, "setMessage", "story-scripts:setMessage", withStoryFields);

    ns.patchProto(story?.ChoiceScriptBase, "start", "story-scripts:start", (original) => function (...args) {
      const result = original.apply(this, args);
      const localized = localizedChoices.has(this);
      for (const button of this._choiceButtonList ?? []) {
        const field = button._choiceText;
        const width = field.width;
        markStoryText(field, localized);
        field.x += (width - field.width) / 2;
      }
      return result;
    });
  }

  Object.assign(ns.api, {
    installStoryScripts,
    requestStoryPack,
    clearStoryPackCache,
    getStoryPackCacheKeys,
  });
})();
