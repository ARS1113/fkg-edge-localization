(() => {
  "use strict";
  const ns = window.__FKG_L10N__;

  function formatBookMaterialText(source, key, output) {
    if (!key || !output || !ns.api.sameTags(key, output) || ns.api.numbers(key) !== ns.api.numbers(output)) return source;
    return source.match(/^\s*/u)[0] + output + source.match(/\s*$/u)[0];
  }

  function installBookProfile(game) {
    const scene = game.scenes?.SceneWorkRoomBookProfile;
    ns.patchProto(scene, "setStatus", "book-material:name", (original) => function (...args) {
      const field = this._layouter.getText("characterNameText");
      const master = this._targetBookCharacter?.Master;
      if (field) {
        const meta = ns.ensureMeta(field);
        if (master?.IsMaterial?.()) {
          delete meta.entity;
          meta.scope = {
            translate(source) {
              const key = ns.api.normalize(source);
              const item = game.masterdata.MasterData.Instance.MasterItemList.Get(master.ItemID);
              const canonical = ns.api.normalize(item?.strName ?? key);
              const output = ns.api.getItemTranslation(canonical) ??
                ns.api.getItemTranslation(key) ?? ns.state.catalog?.character.entries[key];
              return formatBookMaterialText(source, key, output);
            },
          };
        } else {
          meta.entity = "character";
          delete meta.scope;
        }
        field.dirty = true;
      }
      return original.apply(this, args);
    });
    const materialIntroduction = {
      translate(source) {
        const key = ns.api.normalize(source);
        const entries = ns.state.catalog?.ui.scopedEntries?.bookMaterialIntroduction;
        const output = entries && Object.hasOwn(entries, key) ? entries[key] : undefined;
        return formatBookMaterialText(source, key, output);
      },
    };
    ns.patchProto(scene, "setIntroductionText", "book-material:introduction", (original) => function (...args) {
      const field = this._layouter.getAutoCenteringText("introductionText");
      const material = this._targetBookCharacter?.Master?.IsMaterial?.();
      for (const node of [field, field?._textField]) {
        if (!node) continue;
        if (material) ns.ensureMeta(node).scope = materialIntroduction;
        else if (ns.getMeta(node).scope === materialIntroduction) ns.clearMeta(node, "scope");
      }
      return original.apply(this, args);
    });

    const prototype = game.scenes?.WorkRoomBookProfileListParameter?.prototype;
    const listName = game.consts?.components?.workroom_book_profile_detail?.list;
    if (typeof prototype?.createBase !== "function" || ns.hasPatch(prototype, "installBookProfile")) return;
    const original = prototype.createBase;
    prototype.createBase = function (layout, ...args) {
      const row = original.call(this, layout, ...args);
      const profile = this.masterCharacterTextProfileData;
      const text = row?.children?.find((child) => child instanceof window.PIXI.Text && child.text === profile?.detail);
      if (!text) return row;
      if (profile.titleTypeId === 1) ns.ensureMeta(text).bookProfile = true;
      const list = layout?.getListView?.(listName);
      const width = list?.getIconW() - 24;
      const height = list?.getIconH() - text.y - 8;
      if (width > 0 && height > 0) ns.ensureMeta(text).bounds = [width, height];
      text.dirty = true;
      return row;
    };
    ns.markPatched(prototype, "installBookProfile");
  }

  function installMaterialStorage(game) {
    const knight = game?.scenedata?.SceneKnight;
    const nameField = game?.consts?.components?.knight_detail_ref?.Name;
    const titleScope = {
      translate(source) {
        const name = ns.api.normalize(source);
        const translated = ns.api.getItemTranslation(name);
        if (translated && ns.api.sameTags(name, translated) && ns.api.numbers(name) === ns.api.numbers(translated)) {
          return source.match(/^\s*/u)[0] + translated + source.match(/\s*$/u)[0];
        }
        return ns.api.isExplicitCharacterText(source) ? ns.api.transform(source) : source;
      },
    };
    const prepareDetailTitle = (detail, material) => {
      const field = detail.getText(nameField);
      if (!field) return;
      const meta = ns.ensureMeta(field);
      if (material) {
        delete meta.entity;
        meta.scope = titleScope;
      } else {
        meta.entity = "character";
        if (meta.scope === titleScope) delete meta.scope;
      }
      meta.clampedTitle = true;
      const baseFontSize = Number.parseFloat(detail.txtSingleLineNameFontSize) || Number.parseFloat(field.style?.fontSize);
      if (baseFontSize > 0) meta.baseFontSize = baseFontSize;
      field.dirty = true;
    };
    if (nameField) {
      ns.patchProto(knight?.KnightDetailMaterial, "setCharacterNameText", "material-detail:title", (original) => function (...args) {
        // Install the material lookup before the shared name setter measures the title.
        prepareDetailTitle(this, true);
        return original.apply(this, args);
      });
      ns.patchProto(knight?.KnightDetailStatus, "setCharacterNameText", "character-detail:title", (original) => function (...args) {
        // Restore character entity protection when a shared Layouter switches back from a material detail.
        prepareDetailTitle(this, false);
        return original.apply(this, args);
      });
    }
    ns.patchProto(knight?.RightSpaceEquipMaterial, "setItemDescriptionText", "material-storage:setItemDescriptionText", (original) => function (source) {
      const item = this.localData?.thisMasterItemData;
      // The character-material branch leaves the description empty for some categories.
      if (typeof source !== "string" || !source.trim()) {
        const data = game.masterdata?.MasterData?.Instance;
        const id = this.localData?.MasterItemID;
        const memoryMaterial = id == null ? undefined : data?.master_flower_memory_materials?.getByitemId?.(id);
        source = [item?.MasterEquipDescription, memoryMaterial?.description, item?.Description]
          .find((value) => typeof value === "string" && value.trim()) ?? "";
      }
      const field = this.getText("Description");
      const width = field?.style?.wordWrapWidth;
      if (!ns.state.catalog || !(width > 0) || ns.api.transform(source) === source) return original.call(this, source);
      // Fit the translated description without letting the game's Japanese wrapping
      // split the original string before the dictionary lookup.
      ns.ensureMeta(field).wrapWidth = width;
      field.visible = true;
      field.text = source;
      field.dirty = true;
    });
  }

  function installItemTextLayout(game) {
    const util = game?.util?.PixiTextUtil;
    const itemRow = game?.scenedata?.SceneWorkRoom?.ItemListElement;
    const exchangeRow = game?.scenedata?.SceneExchange?.ExchangeListElement;
    if (!itemRow || !exchangeRow ||
        typeof util?.calcWordWrap !== "function" || ns.hasPatch(util, "installItemTextLayout")) return;


    const setBounds = (field, bounds) => {
      if (ns.getMeta(field).bounds === bounds) return;
      if (bounds) ns.ensureMeta(field).bounds = bounds;
      else ns.clearMeta(field, "bounds");
      field.dirty = true;
    };
    ns.patchProto(exchangeRow, "insertLineFeedCode", "item-text-layout:insertLineFeedCode", (original) => function (source, ...args) {
      if (!ns.state.catalog || typeof source !== "string" || !source.trim()) return original.call(this, source, ...args);
      const item = this.exchangeData?.exchangeItemMasterData;
      const category = item?.ItemCategoryID?.toInt?.();
      const description = (category === 30 || category === 100) && item.strName &&
          ns.api.getItemTranslation(item.strName) && item.Description?.trim() ?
        source.replace(/と(?:キャラクター|装備品)を交換できます(?=[。]?$)/u, "と素材アイテムを交換できます") : source;
      return ns.api.transform(description, false) !== description ? description : original.call(this, source, ...args);
    });
    const exchange = game.scenedata.SceneExchange;
    ns.patchProto(exchange.ExchangeItemInfo, "show", "exchange-item-details:show", (original) => function (...args) {
      const field = this._description;
      if (field) {
        const item = exchange.Exchange.instance.selectData;
        const translate = (source) => {
          const name = item?.name;
          if (!name || ns.api.transform(name, false, false, false, null) === name) return source;
          // The game may have wrapped the Japanese text before the Chinese font finished loading.
          const raw = item.itemDescription && game.util.StringUtil.conversionString(item.itemDescription);
          const description = raw && ns.api.compact(source) === ns.api.compact(raw) ? raw : source;
          const key = ns.api.normalize(description);
          const scoped = ns.state.catalog?.ui.scopedEntries?.exchangeItemDetails?.[key];
          if (scoped !== undefined) return scoped;
          const translated = ns.api.transform(description, false);
          return translated === description ? source : translated;
        };
        ns.ensureMeta(field).scope = { translate };
        field.dirty = true;
      }
      return original.apply(this, args);
    });
    for (const [detail, bounds] of [
      [exchange.ExchangeCharaSideDetail, [295, 120]],
      [exchange.ExchangeEquipSideDetail, [294, 160]],
      [exchange.ExchangeFlowerMemoryEquipSideDetail, [294, 160]],
    ]) {
      ns.patchProto(detail, "show", "item-text-layout:show", (original) => function (...args) {
        const name = this.exchangeData?.exchangeItemMasterData?.strName;
        const field = this.getText?.("Description");
        if (field) setBounds(field, ns.state.catalog && name && ns.api.getItemTranslation(name) ? bounds : undefined);
        return original.apply(this, args);
      });
    }

    let creatingItemRow = false;
    ns.patchProto(itemRow, "createBase", "item-text-layout:createBase", (original) => function (...args) {
      const previous = creatingItemRow;
      creatingItemRow = true;
      try {
        const row = original.apply(this, args);
        const name = row?.getChildByName?.(game.ui.layout.BasicListParameter.TEXT_MAIN);
        const width = row?.texture?.orig?.width;
        if (name && width > 32) setBounds(name, [width - 32, 30]);
        return row;
      } finally {
        creatingItemRow = previous;
      }
    });
    const wrap = util.calcWordWrap;
    util.calcWordWrap = function (field, ...args) {
      if (field && creatingItemRow) setBounds(field, [140, 72]);
      const source = field?.text;
      const active = ns.state.activeSkill;
      if (active?.kind === "ability" && field === active.field && source === active.source) {
        if (!active.translation) return wrap.call(this, field, ...args);
        field.dirty = true;
        return;
      }
      const meta = ns.getMeta(field);
      const mode = ns.state.gachaTextMode(field);
      if (!ns.state.catalog || !ns.state.fontReady || meta.literal !== undefined || mode === "original" ||
          typeof source !== "string" || !source.trim()) return wrap.call(this, field, ...args);
      const scopedBounds = ns.state.wrapBounds?.(field);
      const bounds = meta.nativeWrap ?? scopedBounds ?? meta.bounds;
      if (bounds?.[0] > 0 && bounds[1] > 0) {
        const scope = ns.getMeta(field).scope;
        let localized = ns.api.hasTemplateOutput(source);
        if (!localized) {
          if (field.textStyles) localized = ns.api.translateRichText(source, field.textStyles) !== source;
          else if (scope) {
            const output = scope.translate(source);
            localized = output !== source || Boolean(scope.isLocalized?.(source, output));
          } else {
            localized = ns.api.transformDetailed(source, false, meta.bookProfile !== undefined, meta.garden === true, mode ?? null).localized;
          }
        }
        if (localized) {
          if (field.textStyles) ns.ensureMeta(field).richWrapWidth = bounds[0] - 4;
          else ns.ensureMeta(field).bounds = bounds;
          field.dirty = true;
          return;
        }
      }
      if (typeof source === "string" && !(ns.getMeta(field).literal !== undefined) &&
          ns.api.translateBattleSkillField(source, ns.getMeta(field).skill) !== undefined) {
        field.dirty = true;
        return;
      }
      return wrap.call(this, field, ...args);
    };
    ns.markPatched(util, "installItemTextLayout");
  }

  function setSkinShopText(field, translate) {
    if (!field) return;
    ns.ensureMeta(field).skin = { source: field.text, translate };
    field.dirty = true;
  }

  function translateSkinShopPrice(source) {
    if (ns.state.catalog) return ns.api.translatePattern(ns.api.normalize(source), ns.state.catalog.ui.compiledSkinPrices);
  }

  function installSkinShop(game) {
    const fields = game?.consts?.components?.shop_skin_frame_big;
    if (!fields) return;
    ns.patchProto(game.scenedata?.SkinFrame, "onLoadCompleteLayout", "skin-shop:onLoadCompleteLayout", (original) => function (...args) {
      const result = original.apply(this, args);
      const layout = this._layout;
      if (!layout) return result;
      const ownerField = layout.getText(fields.characterNameText);
      const dressField = layout.getText(fields.skinNameText);
      const owner = ownerField?.text;
      const id = Number(this.masterSkinData?.ID);
      const knownOwner = typeof owner === "string" && (
        ns.state.catalog.characters.some(({ baseName }) => baseName === owner) ||
        ns.state.catalog.character.skinNames?.has(ns.api.skinTextKey(owner))
      );
      const preserve = (_, source) => !ns.state.skinReady || ns.api.untranslatedSkinIds.has(id) ||
        !knownOwner ? source : undefined;
      setSkinShopText(ownerField, preserve);
      setSkinShopText(dressField, (_, source) => {
        if (preserve(_, source) !== undefined) return source;
        return ns.api.translateCharacterSkinName(owner, source);
      });
      setSkinShopText(layout.getText(fields.itemNumText), (_, source) => translateSkinShopPrice(source));
      const deadline = layout.getChildByName("limitedTimeText");
      if (deadline) {
        ns.ensureMeta(deadline).bounds = [272, 38, true];
        deadline.dirty = true;
      }
      return result;
    });

    const iconBase = game.scenedata?.SceneCharacterDetail?.SkinChangeIconBase;
    const iconFields = game.consts?.components?.skin_change_icon_base;
    if (iconBase && iconFields) {
      ns.patchProto(iconBase, "onLayouterCompleteAndImageComplete", "skin-change:text", (original) => function (...args) {
        const result = original.apply(this, args);
        const field = this._base?.getChildByName?.(iconFields.textArea) ?? this._layouter?.getText?.(iconFields.textArea);
        if (!field || !this._dressName) return result;
        const skinId = this._skinData?.getSkinIds?.()?.[0];
        const masterSkin = skinId !== undefined ? this._skinData?.getSkinCharaData?.(skinId)?.masterSkinCharacterData : undefined;
        const owner = masterSkin ? game.masterdata?.MasterData?.Instance?.MasterCharacterList?.Get?.(masterSkin.CharacterID) : undefined;
        const ownerName = owner?.Nickname ?? "";
        const maxWidth = this._baseSprite?.width ? Math.max(160, Math.round(this._baseSprite.width - 24)) : 260;
        ns.ensureMeta(field).bounds = [maxWidth, 44, true];
        setSkinShopText(field, (_, source) => {
          if (!ns.state.skinReady || !masterSkin || ns.api.untranslatedSkinIds.has(Number(masterSkin.ID))) return source;
          return ns.api.translateCharacterSkinName(ownerName, source);
        });
        return result;
      });
    }
  }

  function installItemPackTitles(game) {
    const convert = game?.util?.StringUtil;
    if (!ns.state.catalog || typeof convert?.convertHtml !== "function") return;
    const pack = game.scenedata?.SceneShopItemPack?.ItemPackBaseListParameter;
    ns.patchProto(pack, "setText", "item-pack-titles:setText", (original) => function (...args) {
      const schedule = this._masterPaymentItempackSchedule;
      const source = schedule?.name;
      const localizedPackTitle = ns.state.catalog.ui.skinShop?.packIds?.includes(Number(schedule?.packItemId));
      if (!localizedPackTitle && ns.api.isSkinPackTitle(source) && [...this.getNormalIconDataList(), ...this.getBonusIconDataList()]
        .some(({ itemId }) => ns.api.untranslatedSkinIds.has(Number(itemId)))) ns.api.keepSkinText(source);

      const result = original.apply(this, args);
      const title = this._nameText?.children.at(-1);
      if (typeof source !== "string" || !title || !this._layout) return result;

      const transformed = ns.state.skinReady || !ns.api.isSkinPackTitle(source) ?
        ns.api.transformDetailed(source, false) : { output: source, localized: false };
      const output = transformed.output;
      const localized = transformed.localized || ns.api.hasTemplateOutput(source);
      const curated = output !== source && localizedPackTitle;
      const heading = curated ? output.replace(/<br\s*\/?>/giu, "\n")
        .replace(/(联动纪念！)(?=\S)|(任命权礼包)(?=「)/u, "$1$2\n") : output;
      const styled = curated || (localized && ns.state.fontReady);
      const style = styled ? ns.api.useChineseFont(this._nameText.style.clone()) : this._nameText.style;
      if (curated) style.lineHeight = Number(style.fontSize) + 2;
      const label = convert.convertHtml(heading, style);
      if (styled) ns.api.preserveRichTagMetrics(label);
      title.text = label.text;
      title.styles = label.styles;
      if (ns.api.untranslatedSkinText.has(ns.api.skinTextKey(source))) ns.ensureMeta(title).literal = true;
      if (localized) ns.ensureMeta(title).localizedPopup = true;
      if (styled) {
        ns.ensureMeta(title).confirmationLineHeight = curated
          ? Number(style.fontSize) + 2
          : (Number(this._nameText.style.lineHeight) || (Number(this._nameText.style.fontSize) + 4));
      }
      title.dirty = true;
      // The template's title box extends to y=97, but the first item icons start at y=87.
      ns.api.placeConfirmationRows([title], 149, 38, 83, 258, this._layout, false);
      return result;
    });

    ns.patchProto(game.scenes?.SceneDialogItempackDetails, "setCaption", "item-pack-titles:setCaption", (original) => function (schedule, layer, ...args) {
      const result = original.call(this, schedule, layer, ...args);
      const source = schedule?.name;
      const caption = layer?.children.at(-1)?.children.at(-1);
      if (typeof source !== "string" || !caption?.style) return result;
      const output = ns.api.transform(source, false);
      const title = ns.api.stripTags(output).replace(/\s*\n\s*/gu, "") + " 详情";
      setSkinShopText(caption, () => title);
      ns.ensureMeta(caption).localizedPopup = true;
      ns.api.placeConfirmationRows([caption], 0, -10, 25, 600, undefined, false);
      return result;
    });
  }

  function installFlowerMemoryBook(game) {
    ns.patchProto(game?.scenes?.SceneWorkRoomFlowerMemoryDetail, "updateTextScrollView", "flower-memory-book:updateTextScrollView", (original) => function (...args) {
      const field = this._flavorText;
      const width = this._flavorTextContainer?.width;
      if (field && width > 24 && ns.getMeta(field).wrapWidth !== width - 20) {
        ns.ensureMeta(field).wrapWidth = width - 20;
        field.dirty = true;
      }
      return original.apply(this, args);
    });
  }

  function installExchangeSourceText(game) {
    const scene = game?.scenes?.SceneExchange;
    const labelName = game?.consts?.components?.exchange_lineup_base?.Text2;
    if (!labelName) return;
    const nativeText = new WeakMap();
    const bounds = [401, 29, true];
    const sourceScope = {
      translate: (text) => ns.api.translateExchangeSource(text) ?? ns.api.transform(text),
      isLocalized: (text) => typeof ns.api.translateExchangeSource(text) === "string" || ns.api.transformDetailed(text).localized,
    };
    ns.patchProto(scene, "updateExchangeItemSource", "exchange-source-text:updateExchangeItemSource", (original) => function (...args) {
      const layout = this._layouter;
      const label = layout?.children.find((field) => field.name === labelName && !field.textStyles);
      if (!ns.state.catalog || !label) return original.apply(this, args);

      if (nativeText.has(label)) {
        label.text = nativeText.get(label);
        nativeText.delete(label);
        ns.clearMeta(label, "bounds");
        if (ns.getMeta(label).scope === sourceScope) ns.clearMeta(label, "scope");
      }
      let source = this.changeTextExchangeItem();
      if (typeof source === "string" && game.system?.Platform?.gamePlatform?.isFreeChargeMoneyPriorityUse) {
        source = source.replace("有償", "無償");
      }
      const known = typeof source === "string" && ns.api.translateExchangeSource(source);
      const previous = new Set(layout.children);
      const result = original.apply(this, args);
      if (!known || /[<>\n]/u.test(known)) return result;
      const rich = layout.children.find((field) => field.name === labelName && !previous.has(field));
      if (!rich) return result; // The original scene may intentionally hide the hint.
      layout.removeChild(rich);
      rich.destroy();
      nativeText.set(label, label.text);
      const meta = ns.ensureMeta(label);
      meta.bounds = bounds;
      meta.scope = sourceScope;
      label.text = source;
      label.dirty = true;
      return result;
    });
  }
  Object.assign(ns.api, { installBookProfile, installMaterialStorage, installItemTextLayout, setSkinShopText, translateSkinShopPrice, installSkinShop, installItemPackTitles, installFlowerMemoryBook, installExchangeSourceText });
})();
