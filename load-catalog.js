(() => {
  "use strict";
  const channel = "fkg-localization-v1";
  const send = (message) => window.postMessage({ channel, ...message }, location.origin);
  let catalog;
  let reportedError = false;
  let retryAt = 0;
  let diagnostics = false;
  try {
    diagnostics = window.localStorage?.getItem("fkg-voice-diagnostics") === "1" ||
      window.sessionStorage?.getItem("fkg-voice-diagnostics") === "1";
  } catch {}
  const mark = phase => {
    if (diagnostics) performance.mark("fkg.catalog." + phase);
  };
  mark("listener-start");

  function readCatalog() {
    return new Promise((resolve, reject) => {
      const frame = document.createElement("iframe");
      const url = chrome.runtime.getURL("catalog-reader.html");
      const origin = chrome.runtime.getURL("").replace(/\/$/u, "");
      frame.hidden = true;
      if (diagnostics) frame.name = "fkg-catalog-diagnostics";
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
      mark("mount");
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
  let pending = false;
  window.addEventListener("message", async (event) => {
    const message = event.data;
    if (event.source !== window || event.origin !== location.origin || message?.channel !== channel ||
        message.type !== "catalog-request" || !document.documentElement || pending || Date.now() < retryAt) return;
    pending = true;
    mark("request-received");
    try {
      catalog ??= await readCatalog();
      mark("reply");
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
