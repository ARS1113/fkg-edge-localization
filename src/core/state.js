(() => {
  "use strict";
  const ns = window.__FKG_L10N__;

  const characterText = new Set();

  const characterAbilityKeys = new Set();

  const otherEntityText = new Set();

  const battleSkillDescriptions = new Set();

  const characterNames = new Map();

  const localizedEquipmentNames = new Set();

  const untranslatedSkinText = new Set();

  const untranslatedSkinIds = new Set();

  const rewardPopupTranslations = new WeakMap();

  const rewardItemNames = new WeakMap();

  const metadata = new WeakMap();
  const empty = Object.freeze({});
  ns.getMeta = (target) => metadata.get(target) ?? empty;
  ns.ensureMeta = (target) => {
    let meta = metadata.get(target);
    if (!meta) metadata.set(target, meta = {});
    return meta;
  };
  ns.clearMeta = (target, key) => { const meta = metadata.get(target); if (meta) delete meta[key]; };
  ns.invalidateVisibleText = () => {
    ns.state.revision++;
    const app = typeof root === "undefined" ? window.root : root;
    const mainType = window.game?.GameMain ?? app?.GameMain;
    const main = mainType?.getSharedInstance?.();
    const stage = main?._stage ?? main?.stage;
    if (!stage) return;
    const stack = [stage];
    while (stack.length) {
      const node = stack.pop();
      if (node.visible === false) continue;
      if (metadata.has(node) && typeof node.updateText === "function") node.dirty = true;
      if (node.children?.length) stack.push(...node.children);
    }
  };
  Object.assign(ns.state, { gachaTextMode: () => undefined, gachaScopeGame: undefined, activeRichReward: undefined, gameData: undefined, catalog: undefined, storyIndex: null, revision: 0, detailWrapWidth: undefined, entityReady: false, skinReady: false });
  Object.assign(ns.api, { characterText, characterAbilityKeys, otherEntityText, battleSkillDescriptions, characterNames, localizedEquipmentNames, untranslatedSkinText, untranslatedSkinIds, rewardPopupTranslations, rewardItemNames });
})();
