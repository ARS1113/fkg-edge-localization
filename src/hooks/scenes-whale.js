(() => {
  "use strict";
  const ns = window.__FKG_L10N__;

  function markWhaleText(field, bounds) {
    const text = field?._textField ?? field;
    if (!text?.style || ns.getMeta(text).whaleBounds === bounds) return;
    ns.ensureMeta(text).whaleBounds = bounds;
    text.dirty = true;
  }

  function installWhaleTextLayout(game) {


    ns.patchProto(game.scenes?.SceneWhaleWorldMap, "updateListView", "whale-text-layout:updateListView", (original) => function (...args) {
      const result = original.apply(this, args);
      const caption = this._selectedDungeonData?.topBannerText;
      for (const banner of this.dungeonListView?.IconList ?? []) {
        if (caption) {
          const text = banner.children?.find((child) => child.text === caption);
          const width = banner.texture?.orig?.width;
          if (text && width > 60) markWhaleText(text, [width - 32, 24, true]);
        }
        const width = banner.bannerWidth || banner.bannerSize?.bannerWidth;
        if (!(width > 120)) continue;
        const title = banner.titleText;
        if (title) {
          const neighbors = [banner.staminaText, banner.totalPowText, banner._skipButton, banner._timeText]
            .filter((field) => field?.visible && field.x > title.x && Math.abs(field.y - title.y) < 18);
          const right = Math.min(width - 14, ...neighbors.map((field) => field.x -
            (field.anchor?.x ? field.width * field.anchor.x : 0)));
          const left = Math.max(0, title.x);
          const available = Math.max(38, title.anchor?.x === 0.5 ? 2 * Math.min(left - 8, right - left) : right - left - 8);
          markWhaleText(title, [available, 28, true]);
        }
        if (banner.stageCommentText) markWhaleText(banner.stageCommentText, [width - 38, 22, true]);
        if (banner.totalPowText) markWhaleText(banner.totalPowText, [144, 25, true]);
      }
      return result;
    });


  }

  function translateWhaleTextDetailed(value) {
    const source = ns.api.normalize(value);
    const entries = ns.state.catalog.ui.entries;
    const candidates = [ns.state.catalog.ui.whaleEntries?.[source],
      ns.api.translatePattern(source, ns.state.catalog.ui.compiledWhalePatterns), entries[source]]
      .filter((text) => typeof text === "string" && ns.api.numbers(text) === ns.api.numbers(source) && ns.api.sameTags(text, source));
    const known = candidates.find((text) => !ns.api.japanese.test(text));
    if (known) {
      const output = known.trim();
      return { output, localized: output !== value || ns.api.isChineseDisplay(output) };
    }
    if (candidates[0] !== undefined) {
      const output = candidates[0].trim();
      return { output, localized: output !== value || ns.api.isChineseDisplay(output) };
    }
    return ns.api.transformDetailed(value, false);
  }

  function translateWhaleText(value) {
    return translateWhaleTextDetailed(value).output;
  }
  Object.assign(ns.api, { installWhaleTextLayout, translateWhaleTextDetailed, translateWhaleText });
})();
