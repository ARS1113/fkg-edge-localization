const localeRoot = "locales/zh-CN";
const storyFolders = new Set(["character story", "main and event story"]);
const folders = ["ui", "stages", "items", "equipment", "garden", "archive", "story-meta", "flower-memory", "skills", "characters", "voice-subtitles", ...storyFolders];

async function readFolder(root, name) {
  const directoryName = name === "ui" ? "ui and others" : name;
  const path = `${localeRoot}/${directoryName}`;
  const directory = await new Promise((resolve, reject) => root.getDirectory(path, {}, resolve, reject));
  const files = [];
  const directories = [{directory, prefix:""}];
  for (const {directory: current, prefix} of directories) {
    const reader = current.createReader();
    for (;;) {
      const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
      if (!batch.length) break;
      for (const entry of batch) {
        const relative = prefix + entry.name;
        if (entry.isFile) files.push({entry,relative});
        else if (entry.isDirectory && name === "story-meta" && (prefix || entry.name === "speakers")) {
          directories.push({directory:entry,prefix:relative+"/"});
        }
      }
    }
  }
  if (storyFolders.has(name)) {
    return files.map(({ relative }) => relative).filter((name) => /^[a-f0-9]{32}\.bin$/u.test(name));
  }
  const json = Object.create(null);
  const queue = files.values();
  async function readFiles() {
    for (const {entry,relative} of queue) {
      if (!relative.endsWith(".json")) continue;
      try {
        const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
        const value = JSON.parse((await file.text()).replace(/^\uFEFF/u, ""));
        if (!value || Array.isArray(value) || typeof value !== "object") throw new Error("需要 JSON 对象");
        json[relative] = value;
      } catch (error) {
        console.warn(`[FKG 汉化] 略过 ${path}/${relative}`, error);
      }
    }
  }
  await Promise.all(Array.from({length: name === "story-meta" ? Math.min(32,files.length) : files.length},readFiles));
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
  readCatalog().then((folders) => chrome.runtime.sendMessage({
    type: "localization-folders", folders,
  })).then((data) => {
    window.parent.postMessage({ type: "localization-folders", data }, gameOrigin);
  }, (error) => {
    window.parent.postMessage({ type: "localization-folders", data: { error: String(error) } }, gameOrigin);
  });
}
