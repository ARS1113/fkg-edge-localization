(() => {
  "use strict";
  const ns = window.__FKG_L10N__;

  function installLeaderCard(game) {
    const translations = ns.state.catalog.ui.leaderCard;
    const components = game.consts?.components;
    const textType = window.PIXI?.Text;
    if (!translations || !components || !textType) return;
    const scenes = game.scenedata?.SceneLeaderCard;
    const panel = scenes?.CustomTrophysContainer?.prototype;
    const trophyFields = components.leader_card_customtitle;
    if (!trophyFields || typeof panel?.setSideInfo !== "function" || ns.hasPatch(panel, "installLeaderCard")) return;
    const nativeSizes = new WeakMap();
    const fit = (field, output, bounds, fontSize) => {
      if (typeof output !== "string" || !field?.style?.clone) return;
      ns.api.protectText(field);
      const style = ns.api.styleMenuText(field.style.clone());
      if (!nativeSizes.has(field)) nativeSizes.set(field, fontSize ?? style.fontSize);
      style.fontSize = nativeSizes.get(field);
      ns.api.fitTextInBounds(output, style, bounds);
      field.style = style;
      field.text = output;
    };
    const localCharacter = (name) => ns.state.catalog.character.nameLabels.get(ns.api.compact(name.normalize("NFKC"))) ?? name;
    const titleText = (source, character) => {
      if (typeof source !== "string") return source;
      const title = translations.titles[ns.api.normalize(source)] ?? source;
      return title.replaceAll("[キャラ名]", () => character ?? "〔角色名〕");
    };
    ns.patchProto(game.masterdata?.MasterTrophysData, "getDisplayName", "leader-card:getDisplayName", (original) => function (name, ...args) {
      const native = original.call(this, name, ...args);
      const character = typeof name === "string" && name && name !== "[キャラ名]" ? localCharacter(name) : undefined;
      const output = titleText(this.name, character);
      if (typeof output !== "string") return native;
      const translated = output !== native ||
        (ns.api.isChineseDisplay(output) && Object.hasOwn(translations.titles, ns.api.normalize(this.name ?? "")));
      return translated ? ns.api.rememberTemplate(output) : output;
    });

    {
      const setSideInfo = panel.setSideInfo;
      panel.setSideInfo = function (trophy, ...args) {
        const oldCaption = this._title?.children?.[0];
        const result = setSideInfo.call(this, trophy, ...args);
        if (!trophy) return result;
        if (oldCaption && !oldCaption.parent) oldCaption.destroy();
        const title = this._title;
        const output = titleText(trophy.name);
        const caption = title?.children?.[0];
        if (caption && typeof output === "string") {
          const style = title.style.clone();
          style.fontSize = this._titleFontSize;
          style.align = "center";
          const display = new textType(output, style);
          fit(display, output, [175, 33]);
          display.anchor.set(0.5, 0);
          title.removeChild(caption);
          caption.destroy();
          title.addChild(display);
        }
        const explanation = this._explanation;
        const points = game.masterdata?.MasterData?.Instance?.MasterTrophysList?.GetGaugePoint(trophy.id);
        if (explanation && typeof trophy.description === "string" && points != null) {
          let condition = translations.conditions[ns.api.normalize(trophy.description)] ?? trophy.description;
          const master = game.masterdata.MasterData.Instance;
          if (condition.includes("該当キャラ") && master.MasterTrophysAcquisitionList?.IsLoveMeterUniqueTrophy(trophy.id)) {
            const acquisition = master.MasterTrophysAcquisitionList.GetTrophyID(trophy.id);
            const character = master.MasterCharacterList?.DataList.find((entry) => entry.samePersonId === acquisition?.samePersonId);
            const name = character?.Nickname ? localCharacter(character.Nickname) : ns.api.template("leaderCharacter");
            condition = condition.replaceAll("該当キャラ", () => name);
          }
          const progress = /達成状況\s*[:：]\s*([0-9０-９,，]+)\s*\/\s*([0-9０-９,，]+)\s*$/u.exec(explanation.text);
          const tail = progress ? ns.api.template("leaderProgress", progress[1], progress[2]) : "";
          const button = this._buttonDecision;
          const height = button?.visible && button.y > explanation.y ? Math.min(210, button.y - explanation.y - 8) : 210;
          fit(explanation, ns.api.template("leaderExplanation", points, condition, tail), [190, height]);
        }
        return result;
      };
      const setGauge = panel.setGauge;
      if (typeof setGauge === "function") panel.setGauge = function (...args) {
        const result = setGauge.apply(this, args);
        const field = this._layout?.getText(trophyFields.progress);
        if (this._leaderCardData?.isComrade || !field) return result;
        const source = field.text;
        const progress = /^次の報酬まで\s+([0-9０-９,，]+)\s*\/\s*([0-9０-９,，]+)$/u.exec(source);
        const points = /^獲得ポイント\s+([0-9０-９,，]+)$/u.exec(source);
        const output = progress ? ns.api.template("leaderNextReward", progress[1], progress[2]) : points ? ns.api.template("leaderPoints", points[1]) : source;
        fit(field, output, [300, 30, true]);
        return result;
      };
      const setupList = panel.setupList;
      if (typeof setupList === "function") panel.setupList = function (...args) {
        const result = setupList.apply(this, args);
        const popup = this._commonMiniPopup;
        if (popup) ns.ensureMeta(popup).popupTranslator = titleText;

        return result;
      };
      ns.markPatched(panel, "installLeaderCard");
    }

    const historyFields = components.leader_card_historyicon;
    if (historyFields) ns.patchProto(game.UIcomponent?.LeaderCardHistoryIcon, "setText", "leader-card:setText", (original) => function (...args) {
      const result = original.apply(this, args);
      const label = this._layouter?.getText(historyFields.title);
      const value = this._layouter?.getText(historyFields.detail);
      const source = this.txtTitle;
      const detail = this.txtDetail;
      if (!label || !value || typeof source !== "string" || typeof detail !== "string") return result;
      const login = /^ログイン日数\s*[（(]団長就任日\s*[:：]([\s\S]*)[）)]$/u.exec(source);
      const heading = login ? ns.api.template("leaderLoginDays", login[1]) : translations.history[source] ?? source;
      let output = detail === "未獲得" ? ns.api.template("leaderNotEarned") :
        detail.replace(/^([0-9０-９,，]+)\s*[（(]前回比\s*([+＋−－\-]?[0-9０-９,，]+)[）)]$/u, ns.api.template("leaderPrevious"));
      if (this.mCharacterID != null) {
        const character = game.masterdata?.MasterData?.Instance?.MasterCharacterList?.Get(this.mCharacterID);
        const name = character?.Fullname;
        if (name && detail.endsWith(" " + name)) output = detail.slice(0, -name.length) + localCharacter(name);
      }
      const width = Math.max(180, value.x - label.x - 18);
      fit(label, heading, [Math.floor(width / 2), 33, true]);
      fit(value, output, [Math.floor(width / 2), 33, true]);
      return result;
    });

    ns.patchProto(scenes?.ProfileContainer, "displayUpdate", "leader-card:displayUpdate", (original) => function (...args) {
      const result = original.apply(this, args);
      const field = this._trophyName;
      if (field?.text) fit(field, field.text, [345, 35, true], 22);
      return result;
    });
    ns.patchProto(game.scenes?.SceneDialogTrophyName, "updateTrophyNameText", "leader-card:updateTrophyNameText", (original) => function (...args) {
      const result = original.apply(this, args);
      const field = this._trophyNameText;
      if (field?.text) fit(field, field.text, [620, 37, true], 24);
      return result;
    });
    ns.patchProto(game.ui?.layout?.LoveMeterRewardListParameter, "create", "leader-card:create", (original) => function (...args) {
      const row = original.apply(this, args);
      const fitTitle = () => {
        const field = row?._trophyName;
        if (!field?.text) return;
        const master = game.masterdata?.MasterData?.Instance;
        const trophy = master?.MasterTrophysList?.GetID(row._masterTrophysAcquisition?.id);
        const character = master?.MasterCharacterList?.Get(row._selectCharacterData?.MasterCharacterID);
        const output = trophy?.getDisplayName?.(character?.Nickname) ?? field.text;
        fit(field, output, [240, 39], 20);
      };
      if (row?._trophyName) fitTitle();
      else row?._layouter?.eventComplete?.addListenerOnce(row, fitTitle);
      return row;
    });
  }
  Object.assign(ns.api, { installLeaderCard });
})();
