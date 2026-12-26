// Shared by the classic extension service worker and the offline locale checker.
function validateStoryPaths(index, destinations) {
  if (!index || typeof index !== "object" || Array.isArray(index)) {
    throw new Error("剧情路径索引 storyPaths 必须是对象");
  }
  const owners = new Map();
  const sharedRoots = new Set(["assets/event/new/", "assets/event/story/"]);
  for (const [file, paths] of Object.entries(index)) {
    if (!destinations.has(file)) throw new Error("剧情路径缺少本地 BIN " + file);
    if (!Array.isArray(paths) || !paths.length) throw new Error("剧情路径列表无效 " + file);
    let sharedRoot;
    for (const path of paths) {
      if (typeof path !== "string" || !/^assets\/event\/(?:[a-zA-Z0-9_-]+\/)*[a-f0-9]{32}\.bin$/u.test(path)) {
        throw new Error("非法剧情路径 " + file + " " + JSON.stringify(path));
      }
      if (owners.has(path)) throw new Error("重复剧情路径 " + path + " " + owners.get(path) + " / " + file);
      owners.set(path, file);
      const remote = path.split("/").at(-1);
      if (remote === file) continue;
      const root = path.slice(0, -remote.length);
      if (destinations.get(file) !== "character story" || !sharedRoots.has(root)) {
        throw new Error("仅初入手和个人剧情允许异名映射 " + path + " / " + file);
      }
      // An unregistered local BIN would also match this path via its filename regex.
      if (destinations.has(remote) && !Object.hasOwn(index, remote)) {
        throw new Error("剧情路径与未登记 BIN 自动匹配冲突 " + path + " / " + file);
      }
      sharedRoot = root;
    }
    if (sharedRoot) {
      if (paths.some(path => path.slice(0, path.lastIndexOf("/") + 1) !== sharedRoot)) {
        throw new Error("共享译件禁止混用剧情目录 " + file);
      }
      if (!paths.includes(sharedRoot + file)) throw new Error("共享译件缺少自身路径 " + file);
    }
  }
}

if (typeof module !== "undefined") module.exports = validateStoryPaths;
