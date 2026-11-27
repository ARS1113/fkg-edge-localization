(() => {
  "use strict";
  const ns = window.__FKG_L10N__;
  const effectSlots = Object.freeze({
    maxStack: String.raw`[0-9]+`,
    nowStack: String.raw`[0-9]+|スタック数`,
    cName: String.raw`(?:付与者：<font color='#(?:FFC000|ffffff)'>[^<>\r\n]*</font>)?`,
  });
  let detailEntries;
  let detailRules;

  function battleEntry(scope, source) {
    const entries = ns.state.catalog?.ui.scopedEntries?.[scope];
    return entries && Object.hasOwn(entries, source) ? entries[source] : undefined;
  }

  function translateBattleStatusLine(source) {
    if (typeof source !== "string") return;
    const buff = /^(<font color='#(?:00B0F0|FF5050)'>)([^<>]+)(<\/font>)$/u.exec(source);
    if (buff) {
      const name = battleEntry("battleStatus", buff[2]);
      if (name) return buff[1] + name + buff[3];
    }
    const remaining = /^残りターン ([0-9]+)$/u.exec(source);
    if (remaining) return "剩余回合 " + remaining[1];

    // The character panel colors the first bracketed heading before calling convertHtml.
    const trigger = /^(<font color='#e3e4e3'>)(<font color='#(?:00B0F0|FF5050)'>)([^<>]+)(<\/font>)([^<>]*)(<\/font>)$/u.exec(source);
    if (!trigger) return;
    const translated = battleEntry("battleStatusTrigger", "【" + trigger[3] + "】" + ns.api.normalize(trigger[5]));
    if (translated) {
      return translated.replace(/^【([^】]+)】/u, (_, name) => trigger[1] + trigger[2] + name + trigger[4]) + trigger[6];
    }
  }

  function translateBattleStatusDetail(source) {
    const entries = ns.state.catalog?.ui.scopedEntries?.battleStatusDetail;
    if (typeof source !== "string" || !entries) return;
    if (entries !== detailEntries) {
      detailEntries = entries;
      const escape = value => value.replace(/[.*+?^$(){}[\]\\|]/gu, "\\$&");
      const tokens = /\{(maxStack|nowStack|cName)\}|\|/gu;
      detailRules = Object.entries(entries).flatMap(([input, output]) => {
        const slots = value => (value.match(tokens) ?? []).sort().join(",");
        if (slots(input) !== slots(output) || !ns.api.sameTags(input, output) ||
            ns.api.numbers(input) !== ns.api.numbers(output)) return [];
        const seen = new Set();
        let cursor = 0;
        let pattern = "^";
        for (const token of input.matchAll(tokens)) {
          const [, slot] = token;
          pattern += escape(input.slice(cursor, token.index));
          if (!slot) pattern += "<br>";
          else if (seen.has(slot)) pattern += "\\k<" + slot + ">";
          else {
            pattern += "(?<" + slot + ">" + effectSlots[slot] + ")";
            seen.add(slot);
          }
          cursor = token.index + token[0].length;
        }
        return [[new RegExp(pattern + escape(input.slice(cursor)) + "$", "u"), output]];
      });
    }
    for (const [pattern, target] of detailRules) {
      const slots = pattern.exec(source)?.groups;
      if (!slots) continue;
      return target.replace(/\{(maxStack|nowStack|cName)\}|\|/gu, (_, slot) => {
        if (slot === "nowStack" && slots.nowStack === "スタック数") return "层数";
        if (slot === "cName") return slots.cName.replace(/^付与者：/u, "施加者：");
        return slot ? slots[slot] : "<br>";
      });
    }
  }

  function withBattleRich(translate, draw) {
    const previous = ns.state.battleRich;
    ns.state.battleRich = translate;
    try { return draw(); }
    finally { ns.state.battleRich = previous; }
  }

  function installBattleText(game) {
    const battle = game?.scenedata?.SceneBattle;
    for (const type of [battle?.StatusEffectDialogItem, game?.scenedata?.SceneKnight?.KnightStatusEffectPopUpItem]) {
      ns.patchProto(type, "createHtmlText", "battle-status:row", (original) => function (...args) {
        return withBattleRich(translateBattleStatusLine, () => original.apply(this, args));
      });
    }
    ns.patchProto(battle?.StatusEffectDetailDialog, "onLayouterComplete", "battle-status:detail", (original) => function (...args) {
      const result = withBattleRich(translateBattleStatusDetail, () => original.apply(this, args));
      const source = this.message;
      if (!translateBattleStatusDetail(source)) return result;

      const layout = this._layouter;
      const name = game.consts?.components?.battle_dialog_status_effect_detail?.descriptionMessage;
      const label = name && (layout?.children?.find(child => child.name === name) ?? layout?.getText(name));
      const frame = layout?.getContainer("textFrame");
      if (frame && ns.api.fitConfirmationText(label, [frame.width - 8, frame.height - 8], source)) {
        label.x = frame.x + (frame.width - label.width) / 2 + label.anchor.x * label.width;
        label.y = frame.y + (frame.height - label.height) / 2 + label.anchor.y * label.height;
      }
      return result;
    });
  }

  Object.assign(ns.api, { installBattleText });
})();
