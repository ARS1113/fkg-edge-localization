(() => {
  const channel = "fkg-localization-v1";
  let catalog;
  let reportedError = false;

  function readCatalog() {
    return new Promise((resolve, reject) => {
      const url = chrome.runtime.getURL("catalog-reader.html");
      const origin = chrome.runtime.getURL("").replace(/\/$/u, "");
      const frame = document.createElement("iframe");
      frame.hidden = true;
      frame.src = url;
      const finish = (data) => {
        clearTimeout(timer);
        window.removeEventListener("message", onMessage);
        frame.remove();
        if (data?.ui) resolve(data);
        else reject(new Error(data?.error ?? "汉化目录未返回内容"));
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

  window.addEventListener("message", async (event) => {
    const message = event.data;
    if (event.source !== window || event.origin !== location.origin || message?.channel !== channel) return;
    if (message.type === "catalog-request") {
      try {
        catalog ??= readCatalog();
        const data = await catalog;
        if (!data?.ui) throw new Error(data?.error ?? "汉化目录未返回内容");
        window.postMessage({ ...data, channel, type: "catalog" }, location.origin);
      } catch (error) {
        if (!reportedError) console.error("[FKG 汉化] 无法加载语言文件", error);
        reportedError = true;
      }
    } else if (message.type === "translate" && typeof message.text === "string" && message.text.length <= 3500) {
      try {
        const text = await chrome.runtime.sendMessage(message);
        window.postMessage({ channel, type: "translation", id: message.id, text }, location.origin);
      } catch {
        window.postMessage({ channel, type: "translation", id: message.id }, location.origin);
      }
    }
  });
})();
