const localeRoot = "locales/zh-CN";
const storyFolders = new Set(["character story", "main and event story"]);
const folders = ["ui", "skills", "characters", "voice-subtitles", ...storyFolders];

async function readFolder(root, name) {
  const directoryName = name === "ui" ? "ui and others" : name;
  const path = `${localeRoot}/${directoryName}`;
  const directory = await new Promise((resolve, reject) => root.getDirectory(path, {}, resolve, reject));
  const reader = directory.createReader();
  const files = [];
  for (;;) {
    const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
    if (!batch.length) break;
    files.push(...batch.filter((entry) => entry.isFile));
  }
  if (storyFolders.has(name)) {
    return files.map(({ name }) => name).filter((name) => /^[a-f0-9]{32}\.bin$/u.test(name));
  }
  const json = Object.create(null);
  await Promise.all(files.map(async (entry) => {
    if (entry.name.endsWith(".json")) {
      try {
        const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
        const value = JSON.parse((await file.text()).replace(/^\uFEFF/u, ""));
        if (!value || Array.isArray(value) || typeof value !== "object") throw new Error("需要 JSON 对象");
        json[entry.name] = value;
      } catch (error) {
        console.warn(`[FKG 汉化] 略过 ${path}/${entry.name}`, error);
      }
    }
  }));
  return { json };
}

async function readCatalog() {
  const root = await new Promise((resolve, reject) => {
    chrome.runtime.getPackageDirectoryEntry((directory) => {
      if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
      else resolve(directory);
    });
  });
  return Object.fromEntries(await Promise.all(folders.map(async (name) => {
    try {
      return [name, await readFolder(root, name)];
    } catch (error) {
      if (error.name !== "NotFoundError") throw error;
      return [name, storyFolders.has(name) ? [] : { json: {} }];
    }
  })));
}

const gameOrigin = "https://dugrqaqinbtcq.cloudfront.net";
if (window.parent !== window) {
  const diagnostic = window.name === "fkg-catalog-diagnostics";
  const readStarted = diagnostic ? performance.now() : 0;
  let readMs;
  let workerStarted;
  readCatalog().then((folders) => {
    if (diagnostic) {
      workerStarted = performance.now();
      readMs = workerStarted - readStarted;
    }
    return chrome.runtime.sendMessage({ type: "localization-folders", folders, diagnostic });
  }).then((data) => {
    if (diagnostic && data?.ui) Object.assign(data.catalogTiming ??= {}, {
      readMs, workerRoundTripMs: performance.now() - workerStarted,
    });
    window.parent.postMessage({ type: "localization-folders", data }, gameOrigin);
  }, (error) => {
    window.parent.postMessage({ type: "localization-folders", data: { error: String(error) } }, gameOrigin);
  });
}
