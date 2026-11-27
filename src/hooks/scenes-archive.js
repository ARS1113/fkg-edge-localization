(() => {
  "use strict";
  const ns = window.__FKG_L10N__;

  function archiveEntry(scope, source) {
    const entries = ns.state.catalog?.ui.scopedEntries?.[scope];
    if (typeof source !== "string" || !Object.hasOwn(entries ?? {}, source)) return undefined;
    const output = entries[source];
    if (typeof output === "string" && output !== source && ns.api.sameTags(source, output) &&
        ns.api.numbers(source) === ns.api.numbers(output)) return output;
  }

  function withArchiveBody(source, render) {
    const output = archiveEntry("archiveBody", source);
    if (!output) return render();
    const previous = ns.state.archiveBody;
    ns.state.archiveBody = { source, output, used: false };
    try {
      return render();
    } finally {
      ns.state.archiveBody = previous;
    }
  }

  function installArchiveBody(game) {
    const scenes = game?.scenes;
    const util = game?.util?.StringUtil;
    ns.patchProto(scenes?.SceneWorkRoomGlossary, "setDescriptionText", "archive:glossary", (original) => function (...args) {
      return withArchiveBody(this._selectBannerData?.text, () => original.apply(this, args));
    });
    ns.patchProto(scenes?.SceneWorkRoomDReportInternal, "createText", "archive:report", (original) => function (...args) {
      return withArchiveBody(this.masterAlbumReportData?.text, () => original.apply(this, args));
    });
    const episode = game?.ui?.layout?.ScenarioSynopsisesDialogListParameter;
    ns.patchProto(episode, "create", "archive:episode", (original) => function (...args) {
      return withArchiveBody(this._synopsisesString, () => original.apply(this, args));
    });
    ns.patchMethod(util, "replaceColorCode", "archive:color-code", (original) => function (source, ...args) {
      const converted = original.call(this, source, ...args);
      const active = ns.state.archiveBody;
      if (active?.source === source) {
        active.source = converted;
        active.output = original.call(this, active.output, ...args);
      }
      return converted;
    });

    ns.patchProto(scenes?.SceneDungeonSynopsis, "initialize", "archive:synopsis", (original) => function (...args) {
      const message = this._layouter?.getText?.(game.consts?.components?.synopsis?.message);
      const source = this._synopsisMessage;
      const output = archiveEntry("archiveSynopsis", source);
      if (output) {
        const width = message?.style?.wordWrapWidth;
        ns.api.markScopedText(message, (value) => value === source ? output : value,
          width > 0 ? [width, 238] : undefined);
      }
      return original.apply(this, args);
    });
  }

  function installArchiveCards(game) {
    const scenes = game?.scenes;
    const parameter = scenes?.CharacterMessageCardParameter;
    let renderVertical = false;
    const playerToken = "%user%";
    const marker = "\uE020\uE021\uE022";
    for (const method of ["setChristmasParameter", "setValentineParameter", "setTanabataParameter"]) {
      ns.patchProto(parameter, method, "archive:card-parameter", (original) => function (card, ...args) {
        ns.clearMeta(this, "localizedArchiveCard");
        const source = card?.message;
        const output = card?.messageType === scenes.MessageType?.TEXT && archiveEntry("archiveCard", source);
        const playerName = game.userdata?.UserData?.Instance?.UserName;
        if (!output || source.split(playerToken).length !== output.split(playerToken).length ||
            output.includes(marker) || (source.includes(playerToken) && typeof playerName !== "string")) {
          return original.call(this, card, ...args);
        }
        const copy = Object.create(card, { message: { value: output.replace(playerToken, marker) } });
        const result = original.call(this, copy, ...args);
        if (output.includes(playerToken)) {
          const insertName = (value) => value.replace(marker, () => playerName);
          if (method === "setTanabataParameter") this._verticalMessage = this._verticalMessage.map(insertName);
          else {
            this._message = insertName(this._message);
            this._rightText = insertName(this._rightText);
          }
        }
        ns.ensureMeta(this).localizedArchiveCard = true;
        return result;
      });
    }

    const scene = scenes?.SceneCharacterMessageCard;
    ns.patchProto(scene, "setText", "archive:horizontal-card", (original) => function (field, ...args) {
      const result = original.call(this, field, ...args);
      if (!field?.style) return result;
      const meta = ns.ensureMeta(field);
      if (ns.getMeta(this._characterMessageCardParameter).localizedArchiveCard) {
        // The final string can contain a player name. Its characters are already ready for display.
        ns.api.markScopedText(field, (value) => value);
        meta.archiveCard = true;
        meta.localizedPopup = true;
        meta.wrapWidth = field.style.wordWrapWidth || 385;
      } else if (meta.archiveCard) {
        for (const key of ["archiveCard", "scope", "localizedPopup", "wrapWidth"]) delete meta[key];
        field.dirty = true;
      }
      return result;
    });
    ns.patchProto(scene, "setMessageForVerticalText", "archive:vertical-card", (original) => function (...args) {
      const previous = renderVertical;
      renderVertical = ns.getMeta(this._characterMessageCardParameter).localizedArchiveCard === true;
      try {
        return original.apply(this, args);
      } finally {
        renderVertical = previous;
      }
    });
    const vertical = game?.display?.PixiCustomize?.VerticalText;
    ns.patchProto(vertical, "redraw", "archive:vertical-font", (original) => function (...args) {
      if (renderVertical) ns.ensureMeta(this).localizedArchiveCard = true;
      const style = this._style;
      if (!ns.state.fontReady || !ns.getMeta(this).localizedArchiveCard || typeof style?.font !== "string") {
        return original.apply(this, args);
      }
      const font = style.font.replace(/(\d+px\s+)(.+)$/u, `$1${ns.api.chineseFont}, $2`);
      this._style = { ...style, font };
      try {
        return original.apply(this, args);
      } finally {
        this._style = style;
      }
    });
  }

  function installArchive(game) {
    installArchiveBody(game);
    installArchiveCards(game);
  }
  ns.api.installArchive = installArchive;
})();
