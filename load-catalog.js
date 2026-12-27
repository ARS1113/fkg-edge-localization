(() => {
  "use strict";
  const channel = "fkg-localization-v1";
  const send = (message) => window.postMessage({ channel, ...message }, location.origin);
  let catalog;
  let reportedError = false;
  let retryAt = 0;

  function readCatalog() {
    return new Promise((resolve, reject) => {
      const frame = document.createElement("iframe");
      const url = chrome.runtime.getURL("catalog-reader.html");
      const origin = chrome.runtime.getURL("").replace(/\/$/u, "");
      frame.hidden = true;
      frame.src = url;
      const finish = (data) => {
        clearTimeout(timer);
        window.removeEventListener("message", onMessage);
        frame.remove();
        if (data?.ui) resolve(data);
        else reject(new Error(data?.error ?? "汉化目录未返回结果"));
      };
      const onMessage = (event) => {
        if (event.source === frame.contentWindow && event.origin === origin &&
            event.data?.type === "localization-folders") finish(event.data.data);
      };
      const timer = setTimeout(() => finish({ error: "读取汉化目录超时" }), 15000);
      window.addEventListener("message", onMessage);
      document.documentElement.append(frame);
    });
  }

  async function loadFont() {
    const url = chrome.runtime.getURL("fonts/NotoSansSC.ttf");
    const font = new FontFace("Noto Sans SC", "url(" + url + ")", { weight: "100 900", style: "normal" });
    document.fonts.add(await font.load());
  }

  const font = loadFont().then(() => "loaded", (error) => {
    console.warn("[FKG 汉化] 无法加载随包字体", error);
    return "fallback";
  });
  font.then(status => send({ type: "font-ready", status }));
  const safeStoryPack = /^(?:stories-\d{3}|(?:character|main-and-event)\/[a-z0-9][a-z0-9_-]*)\.json$/u;

  async function handleStoryPackRequest(message) {
    const requestId = typeof message.requestId === "string" ? message.requestId : "";
    const pack = typeof message.pack === "string" ? message.pack : "";
    if (!requestId || requestId.length > 128) return;
    if (!safeStoryPack.test(pack)) {
      send({ type: "story-pack-response", requestId, pack, error: "非法剧情分包路径" });
      return;
    }
    try {
      const response = await fetch(chrome.runtime.getURL("locales/zh-CN/stories/" + pack));
      if (!response.ok) throw new Error("HTTP " + response.status);
      const rawText = await response.text();
      const bytes = typeof TextEncoder !== "undefined" ? new TextEncoder().encode(rawText).length : rawText.length;
      const data = JSON.parse(rawText.replace(/^\uFEFF/u, ""));
      if (!data || Array.isArray(data) || typeof data !== "object") throw new Error("剧情分包必须是 JSON 对象");
      send({ type: "story-pack-response", requestId, pack, data, bytes });
    } catch (error) {
      send({ type: "story-pack-response", requestId, pack, error: String(error) });
    }
  }

  let pending = false;
  window.addEventListener("message", async (event) => {
    const message = event.data;
    if (event.source !== window || event.origin !== location.origin || message?.channel !== channel) return;
    if (message.type === "story-pack-request") {
      handleStoryPackRequest(message);
      return;
    }
    if (message.type !== "catalog-request" || !document.documentElement || pending || Date.now() < retryAt) return;
    pending = true;
    try {
      catalog ??= await readCatalog();
      send({ ...catalog, type: "catalog" });
      send({ type: "font-ready", status: await font });
    } catch (error) {
      if (!reportedError) console.error("[FKG 汉化] 无法读取汉化文件", error);
      reportedError = true;
      retryAt = Date.now() + 1500;
    } finally {
      pending = false;
    }
  });
})();
