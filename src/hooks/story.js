(() => {
  "use strict";
  const ns = window.__FKG_L10N__;

  const PACK_CACHE_LIMIT = 4;
  const PACK_CACHE_MAX_BYTES = 2 * 1024 * 1024;
  const DEFAULT_PACK_TIMEOUT_MS = 3000;
  const legacyExtensionStoryPattern =
    /^chrome-extension:\/\/[^/]+\/locales\/zh-CN\/(character(?:%20| )story|main(?:%20| )and(?:%20| )event(?:%20| )story)\/([a-f0-9]{32}\.bin)$/u;

  const localizedChoices = new WeakSet();
  const storyMessageFiles = new WeakMap();
  const storyMessageSpeakers = new WeakMap();
  const loaderStates = new WeakMap();

  const packCache = new Map();
  let packCacheBytes = 0;
  let packCacheEpoch = 0;
  const inflightPacks = new Map();
  const pendingRequests = new Map();
  let requestSeq = 0;
  let bridgeInstalled = false;

  function getStorySchema() {
    return typeof FKGStorySchema !== "undefined" ? FKGStorySchema : window.FKGStorySchema;
  }

  function getActiveStoryIndex() {
    return ns.state.storyIndex ?? ns.state.catalog?.storyIndex ?? null;
  }

  function getLoaderState(loader) {
    let state = loaderStates.get(loader);
    if (!state) {
      state = { token: 0, destroyed: false, dispatched: false, patch: null, patchUrl: null };
      loaderStates.set(loader, state);
    }
    return state;
  }

  function getCachedStoryPack(pack) {
    if (!packCache.has(pack)) return null;
    const entry = packCache.get(pack);
    packCache.delete(pack);
    packCache.set(pack, entry);
    return entry.doc;
  }

  function estimatePackBytes(doc, reportedBytes) {
    if (Number.isInteger(reportedBytes) && reportedBytes > 0) return reportedBytes;
    const schema = getStorySchema();
    try {
      const serialized = JSON.stringify(doc);
      return schema?.utf8ByteLength ? schema.utf8ByteLength(serialized) : serialized.length;
    } catch {
      return 0;
    }
  }

  function putCachedStoryPack(pack, doc, reportedBytes) {
    const bytes = estimatePackBytes(doc, reportedBytes);
    const maxCount = Number.isInteger(ns.api.storyPackCacheLimit) && ns.api.storyPackCacheLimit > 0
      ? ns.api.storyPackCacheLimit
      : PACK_CACHE_LIMIT;
    const maxBytes = Number.isInteger(ns.api.storyPackCacheMaxBytes) && ns.api.storyPackCacheMaxBytes > 0
      ? ns.api.storyPackCacheMaxBytes
      : PACK_CACHE_MAX_BYTES;

    if (packCache.has(pack)) {
      packCacheBytes -= packCache.get(pack).bytes;
      packCache.delete(pack);
    }
    // Enforce both count and raw byte limits while always allowing 1 ultra-long pack to stay cached alone.
    while (packCache.size > 0 && (packCache.size >= maxCount || packCacheBytes + bytes > maxBytes)) {
      const oldestKey = packCache.keys().next().value;
      if (oldestKey === undefined) break;
      packCacheBytes -= packCache.get(oldestKey).bytes;
      packCache.delete(oldestKey);
    }
    packCache.set(pack, { doc, bytes });
    packCacheBytes += bytes;
  }

  function clearStoryPackCache() {
    packCacheEpoch++;
    packCache.clear();
    packCacheBytes = 0;
    inflightPacks.clear();
  }

  function getStoryPackCacheKeys() {
    return [...packCache.keys()];
  }

  function getStoryPackCacheBytes() {
    return packCacheBytes;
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
      if (message.pack !== pending.pack) return;
      clearTimeout(pending.timer);
      pendingRequests.delete(message.requestId);
      if (message.error || !message.data) {
        pending.resolve({ ok: false, data: null, bytes: 0, error: message.error ?? "空剧情分包响应" });
      } else {
        pending.resolve({ ok: true, data: message.data, bytes: message.bytes ?? 0, error: null });
      }
    });
  }

  function requestStoryPack(pack, timeoutMs) {
    const schema = getStorySchema();
    const storyIndex = getActiveStoryIndex();
    if (!schema?.isAllowedPackInIndex(storyIndex, pack)) {
      console.warn("[FKG 汉化] 拒绝请求未登记或非法的剧情分包", pack);
      return Promise.resolve(null);
    }
    const cached = getCachedStoryPack(pack);
    if (cached) return Promise.resolve(cached);
    if (inflightPacks.has(pack)) return inflightPacks.get(pack);

    ensurePackBridge();
    const epoch = packCacheEpoch;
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
        resolve({ ok: false, data: null, bytes: 0, error: "剧情分包加载超时(" + effectiveTimeout + "ms)" });
      }, effectiveTimeout);
      pendingRequests.set(requestId, { pack, resolve, timer });
      try {
        ns.api.send({ type: "story-pack-request", requestId, pack });
      } catch (error) {
        clearTimeout(timer);
        pendingRequests.delete(requestId);
        resolve({ ok: false, data: null, bytes: 0, error: String(error) });
      }
    }).then((response) => {
      if (inflightPacks.get(pack) === promise) inflightPacks.delete(pack);
      if (!response.ok) {
        console.warn("[FKG 汉化] 剧情分包加载失败，回退原版日文", { pack, reason: response.error });
        return null;
      }
      const kind = schema.detectStoryFileKind(response.data);
      if (kind !== "pack" && kind !== "maintenance") {
        console.warn("[FKG 汉化] 剧情分包格式无效，回退原版日文", { pack });
        return null;
      }
      if (epoch === packCacheEpoch) {
        putCachedStoryPack(pack, response.data, response.bytes);
      }
      return response.data;
    }, (error) => {
      if (inflightPacks.get(pack) === promise) inflightPacks.delete(pack);
      console.warn("[FKG 汉化] 剧情分包加载异常，回退原版日文", { pack, reason: String(error) });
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

    if (!mismatchReason && patch.fp) {
      const schema = getStorySchema();
      if (schema?.computeRuntimeFingerprint) {
        const liveFp = schema.computeRuntimeFingerprint(messScripts, choiceScripts, fullSkipScripts).short;
        if (liveFp[1] !== patch.fp[1]) {
          mismatchReason = `原文结构指纹不匹配 (expected=${patch.fp[1]}, actual=${liveFp[1]})`;
        } else if (liveFp[0] !== patch.fp[0]) {
          mismatchReason = `原文正文指纹不匹配 (expected=${patch.fp[0]}, actual=${liveFp[0]})`;
        }
      }
    }

    if (mismatchReason) {
      console.warn("[FKG 汉化] 剧情校验未通过，整段回退原版日文", {
        storyId: patch.storyId,
        reason: mismatchReason,
      });
      return false;
    }

    // Strict atomic injection: record original values and roll back completely on any error.
    const rollbackMess = [];
    const rollbackChoices = [];
    const rollbackFullSkips = [];
    try {
      for (let i = 0; i < messScripts.length; i++) {
        const data = messScripts[i]._data;
        rollbackMess.push([data, data._message]);
        data._message = patch.lines[i];
        storyMessageSpeakers.set(data, patch.speakers);
      }
      for (let i = 0; i < choiceScripts.length; i++) {
        const script = choiceScripts[i];
        const targetTexts = patch.choices[i];
        rollbackChoices.push([script, [...script._textList]]);
        for (let j = 0; j < targetTexts.length; j++) {
          script._textList[j] = targetTexts[j];
        }
        localizedChoices.add(script);
      }
      if (patch.fullSkip !== null) {
        if (typeof patch.fullSkip === "string") {
          const data = fullSkipScripts[0]._data;
          rollbackFullSkips.push([data, data._synopsis]);
          data._synopsis = patch.fullSkip;
        } else if (Array.isArray(patch.fullSkip)) {
          for (let i = 0; i < fullSkipScripts.length; i++) {
            const data = fullSkipScripts[i]._data;
            rollbackFullSkips.push([data, data._synopsis]);
            data._synopsis = patch.fullSkip[i];
          }
        }
      }
      return true;
    } catch (error) {
      for (let i = rollbackMess.length - 1; i >= 0; i--) {
        const [data, prevMsg] = rollbackMess[i];
        try { data._message = prevMsg; } catch { /* ignore read-only field during rollback */ }
        storyMessageSpeakers.delete(data);
      }
      for (let i = rollbackChoices.length - 1; i >= 0; i--) {
        const [script, prevList] = rollbackChoices[i];
        try {
          for (let j = 0; j < prevList.length; j++) script._textList[j] = prevList[j];
        } catch { /* ignore read-only list during rollback */ }
        localizedChoices.delete(script);
      }
      for (let i = rollbackFullSkips.length - 1; i >= 0; i--) {
        const [data, prevSynopsis] = rollbackFullSkips[i];
        try { data._synopsis = prevSynopsis; } catch { /* ignore read-only field during rollback */ }
      }
      console.warn("[FKG 汉化] 剧情注入发生异常，已原子回滚原版日文", {
        storyId: patch.storyId,
        reason: String(error),
      });
      return false;
    }
  }

  function installStoryScripts(story) {
    ensurePackBridge();

    ns.patchProto(story?.EventScriptLoader, "load", "story-scripts:loader-load", (original) => function (url, ...args) {
      const state = getLoaderState(this);
      state.token++;
      state.destroyed = false;
      state.dispatched = false;
      state.patch = null;
      state.patchUrl = null;

      // Parallel prefetch: start loading the local JSON pack while PIXI fetches the official CDN .bin.
      const schema = getStorySchema();
      const storyIndex = getActiveStoryIndex();
      const hit = schema && storyIndex ? schema.lookupStoryIndex(storyIndex, url) : null;
      if (hit && !getCachedStoryPack(hit.pack)) {
        requestStoryPack(hit.pack);
      }

      return original.call(this, url, ...args);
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
      if (state.destroyed || state.dispatched) return;

      const dispatchOnce = () => {
        if (state.destroyed || state.dispatched) return;
        state.dispatched = true;
        return original.call(this, urlLoader, ...args);
      };

      const responseUrl = urlLoader?.resources?.[this._url]?.xhr?.responseURL ?? "";
      if (legacyExtensionStoryPattern.test(responseUrl)) {
        state.patch = null;
        state.patchUrl = null;
        return dispatchOnce();
      }

      const schema = getStorySchema();
      const storyIndex = getActiveStoryIndex();
      const hit = schema && storyIndex ? schema.lookupStoryIndex(storyIndex, this._url) : null;
      if (!hit) {
        state.patch = null;
        state.patchUrl = null;
        return dispatchOnce();
      }

      const cachedDoc = getCachedStoryPack(hit.pack);
      if (cachedDoc) {
        const patch = schema.resolveStoryPatchFromDoc(cachedDoc, hit.storyId);
        if (!patch) {
          console.warn("[FKG 汉化] 剧情分包缺少目标剧情，回退原版日文", { pack: hit.pack, storyId: hit.storyId });
        }
        state.patch = patch;
        state.patchUrl = patch ? this._url : null;
        return dispatchOnce();
      }

      const myToken = state.token;
      const expectedUrl = this._url;
      requestStoryPack(hit.pack).then((doc) => {
        if (state.destroyed || state.dispatched || state.token !== myToken || this._url !== expectedUrl) return;
        const patch = doc ? schema.resolveStoryPatchFromDoc(doc, hit.storyId) : null;
        if (doc && !patch) {
          console.warn("[FKG 汉化] 剧情分包缺少目标剧情，回退原版日文", { pack: hit.pack, storyId: hit.storyId });
        }
        state.patch = patch;
        state.patchUrl = patch ? expectedUrl : null;
        dispatchOnce();
      }, (error) => {
        console.warn("[FKG 汉化] 剧情分包异步注入异常，回退原版日文", { pack: hit.pack, storyId: hit.storyId, reason: String(error) });
        if (state.destroyed || state.dispatched || state.token !== myToken || this._url !== expectedUrl) return;
        state.patch = null;
        state.patchUrl = null;
        dispatchOnce();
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
    getStoryPackCacheBytes,
  });
})();
