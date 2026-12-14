(() => {
  "use strict";
  const ns = window.__FKG_L10N__;

  function installGachaScope(game, mainType = window.game?.GameMain ?? game?.GameMain) {
    if (ns.state.gachaScopeGame === game) return;
    const scenes = game?.scenes;
    const gacha = game?.scenedata?.SceneGacha;
    if (!scenes?.SceneGacha || !gacha?.tabOrderNum || !mainType?.getSharedInstance) return;
    const lineups = [scenes.SceneGachaLineup, scenes.SceneGachaAnyPickupLineup].filter(Boolean);
    const flow = [scenes.SceneGacha, scenes.SceneGachaAnyPickupTop,
      scenes.SceneGachaProduction, scenes.SceneGachaProductionAdd, scenes.SceneGachaFlowerMemory, scenes.SceneDialogGachaConfirm,
      scenes.ScenePotSelectGachaproduction, scenes.SceneDialogPotSelectNewCard, scenes.SceneDialogPotSelectChangeCard]
      .filter(Boolean);
    const dialogs = [scenes.SceneDialogBase, scenes.SceneDialogCommon].filter(Boolean);
    ns.state.gachaTextMode = (field) => {
      if (field && ns.getMeta(field).gachaConfirmation) return "local";
      const main = mainType.getSharedInstance();
      const stack = main?._sceneList;
      let index = main?._nowSceneIndex ?? -1;
      if (!stack || index < 0) return undefined;
      if (field) {
        const stage = main._pixiApp?.stage;
        const miniHeader = scenes.MiniHeader?._instance?.headerLayout;
        for (let node = field; node; node = node.parent) {
          // The loading overlay and sidebar attach directly to the stage.
          // The shared mobile header is reparented into the current scene.
          if (node === stage || node === miniHeader) return undefined;
          const owner = stack.findIndex((scene) => scene?._nowLayer === node);
          if (owner >= 0 && owner <= index) {
            index = owner;
            break;
          }
        }
      }
      for (let i = index; i >= 0; i--) {
        const scene = stack[i];
        if (!scene) continue;
        // The shared roster is independent of the originating pool's payment and time restrictions.
        if (lineups.some((type) => scene instanceof type)) return "local";
        if (!flow.some((type) => scene instanceof type)) {
          if (dialogs.some((type) => scene instanceof type)) continue;
          return undefined;
        }
        const model = gacha.Gacha?.instance;
        const data = scene._gachaData ?? scene._selectGacha ?? model?.selectGachaData;
        const master = data?.masterGachaData;
        const tab = scene instanceof scenes.SceneGacha ? scenes.SceneGacha._selectTabOrderNum :
          master?.tabOrderNum ?? scenes.SceneGacha._selectTabOrderNum;
        const { seed, ticket } = gacha.tabOrderNum;
        if (tab !== seed && tab !== ticket) return "original";
        if (master?.tabOrderNum !== tab) return "local"; // The new pool is still loading.
        const deadline = typeof master.displayEndDate === "string" ? ns.api.compact(master.displayEndDate) : "";
        const timed = (deadline && !/^(?:期限なし|無期限|常設|未定)$/u.test(deadline)) || /期間限定/u.test(master.name ?? "");
        return timed || model?.isPaymentGacha?.(master) ||
          master.isGachaTypeStepup?.() ? "original" : "local";
      }
      return undefined;
    };
    ns.state.gachaScopeGame = game;
  }

  function protectText(field) {
    if (!field) return;
    const text = field._textField ?? field;
    if (!(ns.getMeta(text).literal !== undefined)) text.dirty = true;
    ns.ensureMeta(field).literal = true;
    ns.ensureMeta(text).literal = true;
  }

  function fitFriendMetadata(row, layout) {
    const fields = [layout.BasicListParameter.TEXT_SUB_A, layout.BasicListParameter.TEXT_SUB_B]
      .map((id) => row?.getChildByName(id));
    const metrics = window.PIXI?.TextMetrics;
    if (!fields.every((field) => field?.style?.clone) || !metrics?.measureText) return;
    const [power, login] = fields;
    const rowWidth = row.texture?.orig?.width ?? row.width;
    const widths = [login.x - power.x - 8, rowWidth - login.x - 12];
    let size = Math.min(...fields.map((field) => Number(field.style.fontSize)));
    for (const [index, field] of fields.entries()) {
      if (!(widths[index] > 0)) continue;
      const style = ns.api.useChineseFont(field.style.clone());
      const output = ns.api.transform(field.text, false);
      ns.api.fitMenuText(output, style, widths[index]);
      size = Math.min(size, Number(style.fontSize));
    }
    for (const { style } of fields) {
      if (style.fontSize === size) continue;
      if (style.lineHeight > 0) style.lineHeight += size - Number(style.fontSize);
      style.fontSize = size;
    }
  }

  function installPlayerText(game) {

    const { layouts, components } = game.consts ?? {};
    const layout = game.ui?.layout;
    const friend = layout?.FriendListParameter;
    const createRow = friend?.prototype?.createBase;
    if (typeof createRow === "function" && !ns.hasPatch(friend.prototype, "installPlayerText")) {
      friend.prototype.createBase = function (...args) {
        const row = createRow.apply(this, args);
        protectText(row?.getChildByName(layout.BasicListParameter.TEXT_MAIN));
        protectText(row?.getChildByName(friend.TEXT_FRIEND_NAME));
        const title = this.trophyId > 0 && row?.getChildByName(layout.BasicListParameter.TEXT_SUB_C);
        if (title?.text && title.style?.wordWrapWidth > 0) {
          protectText(title);
          const style = ns.api.styleMenuText(title.style);
          style.fontSize = game.ui.parts?.FontSize?.normal2 ?? 18;
          ns.api.fitTextInBounds(title.text, style, [style.wordWrapWidth, 25, true], 10);
        }
        fitFriendMetadata(row, layout);
        return row;
      };
      ns.markPatched(friend.prototype, "installPlayerText");
    }

    const scenes = game.scenes;
    ns.patchProto(layout?.PartyPatternSelectListParameter, "createText", "player-text:createText", (original) => function (...args) {
      const caption = original.apply(this, args);
      if (args[4] === "NAME") protectText(caption);
      return caption;
    });
    ns.patchProto(scenes?.SceneFriendGarden, "setupLeaderName", "player-text:setupLeaderName", (original) => function (...args) {
      const ribbon = this.ribbon;
      const first = ribbon?.children.length ?? 0;
      const result = original.apply(this, args);
      const caption = ribbon?.children[first];
      if (caption && typeof caption.text === "string") {
        protectText(caption);
        caption.x = (ribbon.texture.width - caption.width) / 2;
      }
      return result;
    });
    ns.patchProto(game.display?.PixiCustomize?.TextCustomizer, "onLayouterCompleteAndImageComplete", "player-text:onLayouterCompleteAndImageComplete", (original) => function (...args) {
      protectText(this._editText);
      return original.apply(this, args);
    });
    const partyMessage = (layoutName) => (view) => {
      const id = components?.[layoutName]?.OrganizedMessage;
      const field = id && view._layouter?.getText(id);
      if (field && (view.type === "nomal" || view.type === "help")) {
        const source = field.text;
        const name = /^「(.*)」編成中$/su.exec(source)?.[1];
        if (name !== undefined) {
          field.text = view.type === "help" ? ns.api.template("editHelperParty") : ns.api.template("editNamedParty", name);
          if (field.style) ns.api.styleMenuText(field.style);
          protectText(field);
        }
      }
      return view.type === "pattern" ? [field] : [];
    };
    for (const [constructor, method, fields] of [
      [layout?.TextInputInline, "create", (view) => [view._inputText]],
      [game.scenedata?.SceneFriendGarden?.IdSearchInputFrame, "setupInputFrame", (view) => [view._inputText]],
      [scenes?.SceneDialogTextArea, "initializeInputTextSP", (view) => [view._inputText]],
      [scenes?.SceneDialogNameEntry, "createNameArea", (view) => [view._nameText]],
      [scenes?.SceneDialogUserRename, "initializeInputTextSP", (view) => [view._inputText]],
      [scenes?.SceneKnightOrganizeEdit, "onLayouterComplete", partyMessage("knight_char_organized_v2")],
      [scenes?.SceneFlowerMemoryOrganizeEdit, "onLayouterComplete", partyMessage("knight_fm_organized_v2")],
    ]) {
      const prototype = constructor?.prototype;
      const original = prototype?.[method];
      if (typeof original !== "function" || ns.hasPatch(prototype, "installPlayerText")) continue;
      prototype[method] = function (...args) {
        const result = original.apply(this, args);
        for (const field of fields(this)) protectText(field);
        return result;
      };
      ns.markPatched(prototype, "installPlayerText");
    }
  }

  function installPresetNames(game) {
    const textUtil = game.util?.PixiTextUtil;
    if (typeof textUtil?.getMysetSortButtonText === "function" && !ns.hasPatch(textUtil, "installPresetNames")) {
      const original = textUtil.getMysetSortButtonText;
      textUtil.getMysetSortButtonText = function (index, suffix, mode) {
        const copy = suffix === "のコピー";
        const caption = original.call(this, index, copy ? "" : suffix, mode);
        if (copy) {
          const prefix = ns.api.template('copyPrefix');
          caption.text = prefix ? prefix + caption.text : caption.text + suffix;
          if (caption.text.length > 12) caption.style.fontSize = 16;
          ns.api.styleMenuText(caption.style);
          this.textCentering(caption, this.sortButtonSize);
        }
        protectText(caption);
        return caption;
      };
      ns.markPatched(textUtil, "installPresetNames");
    }
  }

  function installInputHints(game, fairyInput) {
    const translateHint = value => typeof value === "string" && ns.state.catalog?.ui.placeholderEntries?.[value];
    function applyHint(element, original) {
      if (!element || !ns.state.fontReady) return;
      const translated = translateHint(original);
      if (!translated) return;
      element.placeholder = translated;
      element.dataset.fkgHint = "true";
    }
    function clearHint(element) {
      if (element) delete element.dataset.fkgHint;
    }
    ns.patchSetter(fairyInput?.prototype, "promptText", "fairy-input-hint", (original) => function (value) {
      const translated = translateHint(value);
      const result = original.call(this, translated || value);
      const util = this.$util;
      const useFont = Boolean(translated && ns.state.fontReady);
      util?.$setProperty?.("data-fkg-hint", String(useFont));
      const element = util?.$input?.inputElement;
      if (element) {
        element.placeholder = translated || value || "";
        if (useFont) element.dataset.fkgHint = "true";
        else clearHint(element);
      }
      return result;
    });
    const input = game?.ui?.layout?.InputTextBox?.prototype;
    ns.patchSetter(input, "placeholder", "input-hint", (original) => function (value) {
      const result = original.call(this, value);
      const element = this._domTextInput?.inputText;
      clearHint(element);
      const meta = ns.ensureMeta(this);
      meta.placeholderOriginal = value;
      if (!meta.idSearch) applyHint(element, value);
      return result;
    });
    ns.patchSetter(game?.scenedata?.SceneFriendGarden?.IdSearchInputFrame?.prototype,
      "enabled", "id-search-original-value", (original) => function (value) {
        const box = this._inputText;
        if (box) {
          const meta = ns.ensureMeta(box);
          const element = box._domTextInput?.inputText;
          if (element?.dataset.fkgHint && typeof meta.placeholderOriginal === 'string') {
            element.placeholder = meta.placeholderOriginal;
          }
          meta.idSearch = true;
          clearHint(element);
        }
        return original.call(this, value);
      });
    ns.patchProto(game?.scenes?.SceneTextInputForm, 'createInputForm', 'form-hint', (original) =>
      function (...args) {
        const result = original.apply(this, args);
        const element = this._form?._textInputForm;
        applyHint(element, element?.placeholder);
        return result;
      });
  }
  Object.assign(ns.api, { installGachaScope, protectText, installPlayerText, installPresetNames, installInputHints });
})();
