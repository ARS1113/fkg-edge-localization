const localeRoot = "locales/zh-CN";
const storyFolders = new Set(["character story", "main and event story"]);
const folders = ["ui", "stages", "items", "equipment", "garden", "archive", "story-meta", "flower-memory", "skills", "characters", "voice-subtitles", "stories", ...storyFolders];
const maxReadConcurrency = 16;

let activeReads = 0;
const pendingReads = [];

function runLimitedRead(task) {
  return new Promise((resolve, reject) => {
    const start = () => {
      activeReads++;
      Promise.resolve().then(task).then(resolve, reject).finally(() => {
        activeReads--;
        const next = pendingReads.shift();
        if (next) next();
      });
    };
    if (activeReads < maxReadConcurrency) start();
    else pendingReads.push(start);
  });
}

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
        } else if (entry.isDirectory && name === "stories" && !prefix &&
            (entry.name === "character" || entry.name === "main-and-event")) {
          directories.push({directory:entry,prefix:relative+"/"});
        }
      }
    }
  }
  if (storyFolders.has(name)) {
    return files.map(({ relative }) => relative).filter((name) => /^[a-f0-9]{32}\.bin$/u.test(name));
  }
  const json = Object.create(null);
  let jsonFiles = files.filter(({ relative }) => relative.endsWith(".json"));
  if (name === "stories") {
    const indexEntry = jsonFiles.find(({ relative }) => relative === "story-index.json");
    if (indexEntry) {
      // Release / packed mode: load only the lightweight story-index.json at startup.
      jsonFiles = [indexEntry];
    } else {
      jsonFiles = jsonFiles.filter(({ relative }) =>
        /^(?:character|main-and-event)\/[a-z0-9][a-z0-9_-]*\.json$/u.test(relative));
    }
  }
  await Promise.all(jsonFiles.map(({ entry, relative }) => runLimitedRead(async () => {
    try {
      const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
      const value = JSON.parse((await file.text()).replace(/^\uFEFF/u, ""));
      if (!value || Array.isArray(value) || typeof value !== "object") throw new Error("需要 JSON 对象");
      if (name === "voice-subtitles" && globalThis.FKGLocaleSchema) {
        const stripped = globalThis.FKGLocaleSchema.stripVoiceSubtitlesFile(value);
        if (stripped) json[relative] = stripped;
      } else {
        json[relative] = value;
      }
    } catch (error) {
      console.warn(`[FKG 汉化] 略过 ${path}/${relative}`, error);
    }
  })));
  if (name === "stories" && globalThis.FKGStorySchema && !Object.hasOwn(json, "story-index.json")) {
    // Dev / maintenance mode: send only the lightweight index over IPC, never full story bodies.
    const index = globalThis.FKGStorySchema.buildStoryIndexFromFiles(json);
    return { json: index ? { "story-index.json": index } : {} };
  }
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
