(() => {
  "use strict";
  const ns = window.__FKG_L10N__;

  function translateGardenConfirmation(source) {
    if (typeof source !== "string" || !ns.state.catalog) return undefined;
    const black = /<font color='#000000'>([^<]*)<\/font>/iu.exec(source)?.[1];
    if (!black || !/^(?:[^\n]+を購入しますか？|要购买[^\n]+吗？|购买「[^\n]+」？)\n/u.test(black) ||
        !/(?:所持数 |持有量 )[\d,]+ (?:->|→) -?[\d,]+/u.test(source)) return undefined;
    const name = (key) => ns.api.untranslatedSkinText.has(ns.api.skinTextKey(key)) ? key :
      (ns.api.resolveEntityName(key, {
        kinds: ["garden", "item", "character", "ui"],
        gardenFirst: true,
        characterMode: "exactEntry",
        skipSkinBlock: true,
      }) ?? key);
    return source.replace(/(<font color='#(?:000000|ff0000)'>)([^<]*)(<\/font>)/giu, (_, start, body, end) =>
      start + body.split("\n").map((line) => {
        const purchase = /^(.+)を購入しますか？$/u.exec(line);
        if (purchase) return ns.api.template("gardenPurchase", name(purchase[1]));
        const price = /^必要(.+)数[：:]([\d,]+)$/u.exec(line);
        if (price) return ns.api.template("gardenPrice", name(price[1]), price[2]);
        const balance = /^(.+?)(?:\((有償|無償)\))?所持数 ([\d,]+) -> (-?[\d,]+)$/u.exec(line);
        if (balance) {
          const type = { 有償: ns.api.template("paid"), 無償: ns.api.template("free") }[balance[2]] ?? "";
          return ns.api.template("gardenBalance", type, name(balance[1]), balance[3], balance[4]);
        }
        return ns.state.catalog.ui.entries[line] ?? line;
      }).join("\n") + end);
  }

  function installExchangeConfirmations(game, pixi) {
    const scenes = game?.scenes;
    const util = game?.util?.StringUtil;
    const RichText = window.MultiStyleText ?? game?.util?.MultiStyleText;
    if (!scenes || !util?.convertHtml || !RichText || !pixi?.Container) return;
    const fairyNotes = new WeakMap();
    const layouts = new WeakMap();
    const monthlyLayouts = new WeakMap();
    const refresh = (dialog, batch) => {
      if (!ns.state.fontReady || ns.state.gachaTextMode(dialog) === "original") return;
      const field = dialog._messageText;
      const frame = dialog._nowSize?.location;
      const layer = dialog._layouter;
      let source = dialog._message;
      const fairyNote = fairyNotes.get(dialog);
      if (fairyNote && typeof source === "string" && !source.includes(fairyNote)) {
        source = source.replace("交換しますか？", "交換しますか？" + fairyNote)
          .replace("</P></TEXTFORMAT>", "</FONT></P></TEXTFORMAT>");
      }
      if (!field || !frame || !layer || !ns.api.translateRichItemMessage(source) || !/交換しますか？/u.test(source)) return;
      if (field.scale && (field.scale.x !== 1 || field.scale.y !== 1)) {
        field.scale.set(1);
        ns.clearMeta(field, "confirmationScale");
      }
      const input = dialog._textInputBG;
      const list = dialog.listView;
      const max = dialog.upMaxButton;
      if (batch ? !list || !max : !input) return;

      const compact = dialog.isCompactSize?.();
      const paper = batch ? null : ns.api.exchangePaperBounds(frame, compact);
      const width = paper ? paper.right - paper.left - 2 * ns.api.confirmationGap : frame.width - 56;
      const charge = dialog.chargeMonyeText;
      const style = (dialog._baseTextStyle ?? field.style).clone();
      style.fontSize = charge ? 18 : 20;
      style.lineHeight = style.fontSize + 3;
      style.textBaseline = "alphabetic";
      style.align = "center";
      style.wordWrap = false;
      const rich = util.convertHtml(source, style);
      const lines = ns.api.splitRichMessageRows(rich.text);
      const existing = layouts.get(dialog);
      if (existing?.field === field && existing.lineCount === lines.length) {
        const values = existing.joined ? [lines.slice(0, 2).join("，"), ...lines.slice(2)] : lines;
        for (const [index, row] of existing.rows.entries()) row.text = values[index];
        existing.overlay.position.set(-field.x, -field.y);
        field.text = " ";
        for (const update of existing.update) update();
        return;
      }

      const digits = ns.api.confirmationDigitCount(lines, dialog._maxCount ?? 0);
      const makeRow = (line, styles = rich.styles) => {
        const row = new RichText(line, styles);
        const rowMeta = ns.ensureMeta(row);
        rowMeta.localizedPopup = true;
        rowMeta.confirmationLineHeight = Number(styles?.default?.fontSize ?? style.fontSize) + 4;
        return row;
      };
      const rows = lines.map((line, index) => {
        const styles = index === 2 && lines.length === 4 ? Object.fromEntries(Object.entries(rich.styles)
          .map(([key, style]) => [key, Object.assign(style.clone(), { fontSize: 15, lineHeight: 18 })])) : rich.styles;
        return makeRow(line, styles);
      });
      if (rows.length < 2) {
        for (const row of rows) row.destroy();
        return;
      }
      let headingLength = 2;
      if (charge && rows.length === 3 && compact) {
        const text = `${lines[0]}，${lines[1]}`;
        const joined = makeRow(ns.api.reserveConfirmationText(text, digits));
        if (ns.api.confirmationBounds(joined).width <= width) {
          joined.text = text;
          for (const row of rows.splice(0, 2, joined)) row.destroy();
          headingLength = 1;
        } else {
          joined.destroy();
        }
      }

      // The item's icon stays attached to the game's message field.
      let overlay = field.getChildByName("fkg-exchange-confirmation-text");
      if (!overlay) {
        overlay = new pixi.Container();
        overlay.name = "fkg-exchange-confirmation-text";
        field.addChild(overlay);
      }
      for (const row of overlay.removeChildren()) row.destroy({ texture: true, baseTexture: true });
      for (const row of rows) overlay.addChild(row);
      overlay.position.set(-field.x, -field.y);
      field.text = " ";

      const update = [];
      layouts.set(dialog, { field, overlay, rows, lineCount: lines.length, joined: headingLength === 1, update });
      const place = (fields, x, top, bottom, availableWidth) => {
        const apply = ns.api.planConfirmationRows(fields, x, top, bottom, availableWidth,
          Math.max(digits, ns.api.confirmationDigitCount(fields.map((field) => field.text))));
        update.push(() => apply(fields));
        apply(fields);
      };

      const center = frame.x + frame.width / 2;
      if (batch) {
        // Keep the text and the batch quantity button in separate columns.
        max.x = frame.x + frame.width - 188;
        const button = ns.api.confirmationButtonBounds(max, layer, 158, 50);
        const left = frame.x + 32;
        const right = (button?.x ?? max.x) - ns.api.confirmationGap;
        place(rows, (left + right) / 2, field.y + 7, list.y - ns.api.confirmationGap, right - left);
        return;
      }

      const iconSprite = field.children.find((child) => child !== overlay && child.visible);
      const icon = iconSprite && ns.api.confirmationBounds(iconSprite, layer);
      const inputBounds = ns.api.confirmationBounds(input, layer);
      const amountSize = dialog.NUM_CHANGE_BTN_W ?? (compact ? 46 : 64);
      const controlBounds = [dialog._DownMinButton, dialog._Down1Button, dialog._Up1Button, dialog._UpMaxButton]
        .map((button) => ns.api.confirmationButtonBounds(button, layer, amountSize, amountSize)).filter(Boolean);
      const quantityTop = Math.min(inputBounds.y, ...controlBounds.map((bounds) => bounds.y));
      const quantityBottom = Math.max(inputBounds.bottom, ...controlBounds.map((bounds) => bounds.bottom));
      const heading = rows.slice(0, headingLength);
      const balance = rows.at(-1);
      const note = rows.length > 3 ? rows[2] : undefined;
      const title = dialog._titleSprite;
      const titleBottom = Math.max(frame.y + 32, title?.parent ? ns.api.confirmationBounds(title, layer).bottom : 0);
      const headingTop = Math.max(paper.top, titleBottom + 4, field.y - 12);
      const headingBottom = Math.min(icon?.y ?? Infinity, quantityTop, headingTop + (note ? 116 : 96)) - ns.api.confirmationGap;
      const noteWithHeading = note && headingBottom - headingTop >= 84;
      if (noteWithHeading) heading.push(note);
      place(heading, center, headingTop, headingBottom, width);

      const summary = note && !noteWithHeading ? [note, balance] : [balance];
      const caution = dialog.cationText;
      const footerTop = ns.api.confirmationFooterTop(dialog._buttonList ?? [], layer,
        frame.y + frame.height - (dialog.BUTTONS_ADJUST_Y ?? 50) - 50, frame.y + frame.height / 2);
      if (charge && caution) summary.push(charge, caution);
      const upperTop = Math.max(icon?.bottom ?? 0, headingBottom) + ns.api.confirmationGap;
      const upperBottom = Math.min(quantityTop, paper.bottom) - ns.api.confirmationGap;
      const lowerTop = Math.max(quantityBottom, icon?.bottom ?? 0) + ns.api.confirmationGap;
      const lowerBottom = Math.min(footerTop, paper.bottom) - ns.api.confirmationGap;
      const lowerHeight = lowerBottom - lowerTop;
      const upperHeight = upperBottom - upperTop;
      if (charge && caution && icon && lowerHeight < upperHeight && upperHeight > 24) {
        // The 64-pixel quantity buttons leave little room below them in the taller exchange layout.
        const left = center - width / 2;
        const right = center + width / 2;
        const leftEdge = icon.x - ns.api.confirmationGap;
        const rightEdge = icon.right + ns.api.confirmationGap;
        place([balance], (left + leftEdge) / 2, icon.y, icon.bottom, leftEdge - left);
        place([charge], (rightEdge + right) / 2, icon.y, icon.bottom, right - rightEdge);
        place([caution], center, upperTop, upperBottom, width);
      } else if (charge && caution && lowerHeight >= 88) {
        const bottom = Math.min(lowerBottom, lowerTop + 126);
        const divider = lowerTop + (bottom - lowerTop) * 0.64;
        const column = width / 2 - ns.api.confirmationGap;
        place([balance], center - width / 4, lowerTop, divider, column);
        place([charge], center + width / 4, lowerTop, divider, column);
        place([caution], center, divider + 3, bottom, width);
      } else if (upperHeight >= lowerHeight) {
        place(summary, center, upperTop, upperBottom, width);
      } else {
        place(summary, center, lowerTop, Math.min(lowerBottom, lowerTop + 120), width);
      }
    };

    for (const [constructor, batch] of [
      [scenes.SceneNumberChangeDialogItemExchange, false],
      [scenes.SceneNumberChangeDialogItemExchangeChargeMoney, false],
      [scenes.SceneNumberChangeDialogItemFairy, false],
      [scenes.SceneNumberChangeDialogItemExchangeBatch, true],
    ]) {
      const prototype = constructor?.prototype;
      if (!prototype || ns.hasPatch(prototype, "installExchangeConfirmations") || typeof prototype.onLayouterComplete !== "function") continue;
      const ready = new WeakSet();
      const onLayouterComplete = prototype.onLayouterComplete;
      prototype.onLayouterComplete = function (...args) {
        const note = /交換しますか？(<FONT[^<>]*><br>※ナーエお迎えチケット[^<]+<\/FONT>)/u.exec(this._message ?? "");
        if (note) fairyNotes.set(this, note[1]);
        const result = onLayouterComplete.apply(this, args);
        if (this.constructor === constructor) {
          layouts.delete(this);
          ready.add(this);
          refresh(this, batch);
          if (batch) {
            for (const row of this.inputNumberFormList ?? []) {
              const cost = row.children.find((field) => field instanceof pixi.Text && field.text.startsWith("必要数\n"));
              if (cost) ns.api.placeConfirmationRows([cost], cost.x, 0, 48, 52);
              const name = row.children.find((field) => field instanceof pixi.Text && field.text === row.exchangeData?.name);
              if (name) {
                const left = cost ? ns.api.confirmationBounds(cost, row).right + ns.api.confirmationGap : 74;
                ns.api.fitShopConfirmation(name, name.x - left, 43);
              }
            }
          }
        }
        return result;
      };
      const updateMessage = prototype.updateMessage;
      if (typeof updateMessage === "function") {
        prototype.updateMessage = function (...args) {
          const result = updateMessage.apply(this, args);
          const monthly = monthlyLayouts.get(this);
          if (monthly) monthly.placeFooter?.();
          else if (ready.has(this)) refresh(this, batch);
          return result;
        };
      }
      if (constructor === scenes.SceneNumberChangeDialogItemExchangeChargeMoney) {
        const parent = Object.getPrototypeOf(prototype);
        const setMessageText = Object.hasOwn(prototype, "setMessageText") ? prototype.setMessageText : undefined;
        prototype.setMessageText = function (source, ...args) {
          const match = typeof source === "string" &&
            /^補充する累積日数を選択してください\s+今月あと(\d+)回\s+華霊石所持数\s*([-\d,]+)\s*->\s*([-\d,]+)$/u
              .exec(ns.api.stripTags(source).trim());
          const result = (setMessageText ?? parent.setMessageText).call(this, source, ...args);
          if (!match || !this._messageText || !this.chargeMonyeText || !this.cationText || !this._textInputBG) return result;
          const [, remaining, before, after] = match;
          const layer = this._layouter;
          let monthly = monthlyLayouts.get(this);
          if (!monthly) {
            const paper = ns.api.exchangePaperBounds(this._nowSize.location, this.isCompactSize());
            const width = paper.right - paper.left - 2 * ns.api.confirmationGap;
            const center = (paper.left + paper.right) / 2;
            const input = ns.api.confirmationBounds(this._textInputBG, layer);
            const button = ns.api.confirmationButtonBounds(this._Down1Button, layer, this.NUM_CHANGE_BTN_W, this.NUM_CHANGE_BTN_W);
            const top = Math.min(input.y, button?.y ?? input.y);
            const bottom = Math.max(input.bottom, button?.bottom ?? input.bottom);
            const headline = new pixi.Text(ns.api.template("monthlyLoginSelect"), this._baseTextStyle.clone());
            const count = new pixi.Text("", this._baseTextStyle.clone());
            const balance = new RichText("", {});
            const charge = this.chargeMonyeText;
            const caution = this.cationText;
            headline.style.fontSize = 24;
            count.style.fontSize = 20;
            ns.api.styleMenuText(caution.style).fontSize = 15;
            ns.api.styleMenuText(charge.style).lineHeight = Number(charge.style.fontSize) + 4;
            if (this._inputText?.style) this._inputText.style.fontFamily = ns.api.chineseFont;
            for (const field of [headline, count, balance]) layer.addChild(field);
            ns.api.placeUtilityText(headline, paper.left, paper.top + 7, paper.right - paper.left, 33);
            monthly = { count, balance, center, width, top, bottom, paper, charge, caution };
            monthlyLayouts.set(this, monthly);
          }

          this._messageText.renderable = false;
          // Keyboard edits dispatch the count event before the game's message refresh.
          this.setChargeMoneyCount();
          monthly.count.text = ns.api.template("monthlyLoginRemaining", remaining);
          ns.api.placeUtilityText(monthly.count, monthly.paper.left, monthly.paper.top + 41,
            monthly.paper.right - monthly.paper.left, Math.min(30, monthly.top - monthly.paper.top - 46));

          const style = ns.api.styleMenuText(this._baseTextStyle.clone());
          style.fontSize = 19;
          style.lineHeight = 23;
          style.wordWrap = false;
          const display = util.convertHtml(ns.api.template("monthlyLoginBalance", before, after), style);
          monthly.balance.text = display.text;
          monthly.balance.styles = display.styles;
          if (!monthly.placeFooter) {
            const { balance, center, width, charge, caution } = monthly;
            const top = monthly.bottom + ns.api.confirmationGap;
            const bottom = monthly.paper.bottom - ns.api.confirmationGap;
            const warningTop = bottom - 28;
            const digits = ns.api.confirmationDigitCount([balance.text, charge.text]);
            const columnWidth = width / 2 - ns.api.confirmationGap;
            const balanceSlot = ns.api.planConfirmationRows([balance], center - width / 4, top, warningTop, columnWidth, digits, layer);
            const chargeSlot = ns.api.planConfirmationRows([charge], center + width / 4, top, warningTop, columnWidth, digits, layer);
            const cautionSlot = ns.api.planConfirmationRows([caution], center, warningTop, bottom, width, digits, layer);
            monthly.placeFooter = () => {
              balanceSlot([balance]);
              chargeSlot([charge]);
              cautionSlot([caution]);
            };
          }
          monthly.placeFooter();
          return result;
        };
      }
      ns.markPatched(prototype, "installExchangeConfirmations");
    }
  }

  function installUtilityScreens(game, pixi) {
    if (!pixi?.Text || !game?.consts?.components || !ns.api.template('dmmPrice')) return;
    const scenes = game.scenes;
    const payment = game.scenedata?.SceneShopPayment;
    ns.patchProto(payment?.CommodityListElement, "setTextStyle", "utility-screens:setTextStyle", (original) => function (data, ...args) {
      const result = original.call(this, data, ...args);
      const price = /^(?:価格[：:]|价格[：:])\s*([\d,.]+)\s+DMM\s*ポイント$/u.exec(this._price?.text ?? "");
      if (price) this._price.text = ns.api.template("dmmPrice", price[1]);
      if (this._count) this._count.text = ns.api.template("dmmItemQuantity", data.Amount + data.Amount2);
      if (this._breakdown) this._breakdown.visible = data.Amount > 0 && data.Amount2 > 0;
      const deadline = /^購入期限[：:]\s*(\d{4}\/\d{1,2}\/\d{1,2})\s+メンテナンスまで$/u.exec(this._deadLineText?.text ?? "");
      if (deadline) this._deadLineText.text = ns.api.template("dmmDeadline", deadline[1]);
      else if (/^購入期限[：:]\s*無期限$/u.test(this._deadLineText?.text ?? "")) this._deadLineText.text = ns.api.template("dmmUnlimited");
      const count = /^あと(\d+)回$/u.exec(this._deadCountText?.text ?? "");
      if (count) this._deadCountText.text = ns.api.template("dmmRemaining", count[1]);
      ns.api.placeUtilityText(this._count, 62, 118, 180, 30);
      ns.api.placeUtilityText(this._breakdown, 22, 149, 258, 25);
      ns.api.placeUtilityText(this._price, 17, 179, 268, 27);
      ns.api.placeUtilityText(this._deadCountText, 18, 204, 145, 20, "left");
      ns.api.placeUtilityText(this._deadLineText, 18, 222, 145, 35, "left");
      return result;
    });

    ns.patchProto(scenes?.SceneShopPayment, "setChargeMoney", "utility-screens:setChargeMoney", (original) => {
      const prototype = scenes.SceneShopPayment.prototype;
      const complete = prototype.onLayouterCompleteAndImageComplete;
      if (typeof complete === "function") {
        prototype.onLayouterCompleteAndImageComplete = function (...args) {
          const result = complete.apply(this, args);
          const expiration = this._expiration;
          const days = /^華霊石\(有償\)の利用期限は\s*購入から(\d+)日です$/u.exec(expiration?.text ?? "");
          if (days) expiration.text = ns.api.template("dmmExpiration", days[1]);
          ns.api.placeUtilityText(expiration, 371, 41, 201, 39, "left");
          return result;
        };
      }
      return function (...args) {
        const result = original.apply(this, args);
        ns.api.placeUtilityText(this._compensationChargeMoney, 111, 47, 92, 26, "right");
        ns.api.placeUtilityText(this._freeChargeMoney, 256, 47, 92, 26, "right");
        return result;
      };
    });

    ns.patchProto(scenes?.SceneDialogStaminaRecover, "onLayouterComplete", "utility-screens:onLayouterComplete", (original) => function (...args) {
      const result = original.apply(this, args);
      const layout = this._layouter;
      ns.api.placeUtilityText(layout.getText("staminaHalfHave"), 380, 318, 86, 26);
      ns.api.placeUtilityText(layout.getText("compensation"), 768, 318, 68, 25);
      ns.api.placeUtilityText(layout.getText("free"), 882, 318, 68, 25);
      ns.api.placeUtilityText(layout.getText("ChargesText"), 630, 346, 313, 23);
      return result;
    });

    ns.patchProto(scenes?.SceneDialogSearchSkipResult, "modelComplete", "utility-screens:modelComplete", (original) => function (...args) {
      const result = original.apply(this, args);
      if (!this._layouter?.visible || !ns.state.fontReady || ns.state.gachaTextMode(this) === "original") return result;
      const title = this._layouter.getText("titleText");
      const times = /^【(\d+)回】探索を行い、以下の報酬を獲得しました。$/u.exec(title?.text ?? "");
      if (times) title.text = ns.api.template("searchSkipRewards", times[1]);
      ns.api.placeUtilityText(title, 201, 124, 736, 36);
      ns.api.placeUtilityText(this._layouter.getText("getItemText"), 680, 249, 200, 42);
      for (const name of ["stamina", "gold", "seed"]) {
        const panel = this._layouter.getChildByName(name);
        const label = panel?.children.find((child) => child instanceof pixi.Text);
        const value = label?.children.find((child) => child instanceof pixi.Text);
        if (value) panel.addChild(value);
        ns.api.placeUtilityText(label, 90, 24, 144, 38, "left");
        const labelPad = Number(label?.style?.padding) || 0;
        const labelWidth = label ? Math.max(0, (label.width - 2 * labelPad * label.scale.x)) : 112;
        const valueLeft = Math.min(220, Math.round(90 + labelWidth));
        ns.api.placeUtilityText(value, valueLeft, 24, Math.max(80, 320 - valueLeft), 38, "left");
      }
      return result;
    });

    ns.patchProto(game.ui?.layout?.SearchSkipResultListItemParameter, "create", "utility-screens:create", (original) => function (...args) {
      const icon = original.apply(this, args);
      if (!ns.state.fontReady || ns.state.gachaTextMode() === "original") return icon;
      const count = icon?.children.find((child) => child instanceof pixi.Text && /^×\d+$/u.test(child.text));
      if (count) {
        const size = game.consts.ConstBook.DEFAULT_ICON_SIZE;
        ns.api.placeUtilityText(count, 0, count.y, size, 32);
      }
      return icon;
    });

    ns.patchProto(scenes?.SceneDialogRaidPointRecovery, "onLayouterComplete", "utility-screens:onLayouterComplete", (original) => function (...args) {
      const result = original.apply(this, args);
      const layout = this._layouter;
      const message = layout.getText("message");
      const cost = /^(?:華霊石|华灵石)を\s*([\d,]+)\s*個消費してレイドポイントを全回復しますか[？?]?$/u.exec(message?.text ?? "");
      if (cost) message.text = ns.api.template("raidFullRecovery", cost[1]);
      ns.api.placeUtilityText(message, 176, 156, 784, 38);
      for (const [key, top] of [["sum", 226], ["pay", 266], ["free", 296]]) {
        ns.api.placeUtilityText(layout.getText(`${key}_stone_before`), 535, top, 120, 35, "right");
        ns.api.placeUtilityText(layout.getText(`${key}_stone_after`), 700, top, 200, 35, "left");
      }
      const labels = new Map([
        ["華霊石所持数", [ns.api.template("flowerGemsBalance"), 360, 226, 167, 35, "left"]],
        ["華霊石(有償)", [ns.api.template("paidFlowerGemsLabel"), 378, 266, 149, 35, "left"]],
        ["華霊石(無償)", [ns.api.template("freeFlowerGemsLabel"), 378, 296, 149, 35, "left"]],
        ["回復するにはチェックボックスにチェックを入れてください", [ns.api.template("raidRecoveryCheckbox"), 416, 353, 278, 28]],
      ]);
      for (const field of layout.children) {
        if (!(field instanceof pixi.Text)) continue;
        const label = labels.get(field.text);
        if (label) {
          const [translation, ...bounds] = label;
          field.text = translation;
          ns.api.placeUtilityText(field, ...bounds);
        } else if (field.text === "->" && field.visible) {
          field.text = "→";
          ns.api.placeUtilityText(field, 665, field.y - 4, 35, 35);
        }
      }
      ns.api.placeUtilityText(layout.getText("warning_message"), 356, 330, 398, 24);
      return result;
    });
  }

  function installShopConfirmations(game) {
    const scenes = game?.scenes;
    const components = game?.consts?.components;
    if (!scenes || !components) return;

    ns.patchProto(scenes.SceneDialogMessage, "onLayouterComplete", "shop-confirmations:onLayouterComplete", (original) => function (...args) {
      const result = original.apply(this, args);
      const unownedSkin = game.TEXT?.SKIN_SHOP_UNOWNED_SKIN_EXCHANGE_MESSAGE;
      if (ns.state.catalog && (unownedSkin && this.message === unownedSkin || translateGardenConfirmation(this.message))) {
        const layer = this._layouter;
        const frame = layer.getContainer("textFrame");
        const message = layer.getChildByName(components.dialog_common.message);
        if (frame && message) {
          const area = ns.api.confirmationBounds(frame, layer);
          const panel = this._layoutParameter?.location;
          const fallback = panel ? panel.y + panel.height - 100 : area.bottom + ns.api.confirmationGap;
          const footer = ns.api.confirmationFooterTop(this._userSelectionButtons ?? [], layer, fallback, area.y);
          const close = ns.api.confirmationButtonBounds(layer.getChildByName("close"), layer, 64, 64);
          const paper = (panel?.height ?? area.height) < 350 ? ns.api.miniConfirmationPaper : ns.api.confirmationPaper;
          const left = Math.max(area.x, paper.left) + ns.api.confirmationGap;
          const right = Math.min(area.right, paper.right) - ns.api.confirmationGap;
          const top = Math.max(area.y, paper.top, close && close.x < right ? close.bottom : 0) + ns.api.confirmationGap;
          const bottom = Math.min(area.bottom, footer, paper.bottom) - ns.api.confirmationGap;
          ns.ensureMeta(message).localizedPopup = true;
          message.dirty = true;
          ns.api.placeConfirmationRows([message], (left + right) / 2, top, bottom, right - left);
        }
      }
      return result;
    });

    ns.patchProto(scenes.SceneDialogPurchasedSetItemConfirm, "onLayouterComplete", "shop-confirmations:onLayouterComplete", (original) => function (...args) {
      const result = original.apply(this, args);
      const ids = components.dialog_purchase_set_item_cofirm;
      if (!ids) return result;
      const layer = this._layouter;
      const label = layer.getText(ids.confirmText);
      const icons = layer.getContainer(ids.ItemContainer);
      const warnings = [ids.warning_message01, ids.warning_message02, ids.warning_message03]
        .map((id) => layer.getText(id)).filter(Boolean);
      if (label && icons && warnings.length) {
        const footer = ns.api.confirmationFooterTop([layer.getButton(ids.yesButton), layer.getButton(ids.noButton)], layer, 460);
        const bottom = Math.min(footer, ns.api.confirmationPaper.bottom) - ns.api.confirmationGap;
        const body = label.children.at(-1);
        if (body) {
          ns.ensureMeta(body).localizedPopup = true;
          body.dirty = true;
          ns.api.placeConfirmationRows([body], 0, Math.max(0, ns.api.confirmationPaper.top - label.y),
            Math.min(icons.y, warnings[0].y) - label.y - ns.api.confirmationGap, 780);
        }
        const start = Math.max(warnings[0].y, icons.y + (icons.children.length ? 50 + ns.api.confirmationGap : 0));
        ns.api.placeConfirmationRows(warnings, label.x, start, bottom, 780);
      }
      return result;
    });

    const unlock = scenes.SceneDialogUnlockItem;
    const unlockFields = components.dialog_unlock_item;
    const updateUnlockText = unlock?.prototype?.updateText;
    const unlockLayouts = new WeakMap();
    const unlockGeometry = (layer) => {
      const quantities = [unlockFields.MaxMin1Button, unlockFields.Min1Button, unlockFields.Plus1Button, unlockFields.MaxPlus1Button,
        unlockFields.MaxMin2Button, unlockFields.Min2Button, unlockFields.Plus2Button, unlockFields.MaxPlus2Button]
        .map((id) => ns.api.confirmationButtonBounds(layer.getButton(id), layer, 46, 46)).filter(Boolean);
      const footer = ns.api.confirmationFooterTop([layer.getButton(unlockFields.YesButton), layer.getButton(unlockFields.CancelButton)],
        layer, 460);
      return { first: Math.min(218, ...quantities.map((button) => button.y)),
        last: Math.max(339, ...quantities.map((button) => button.bottom)), bottom: Math.min(footer, ns.api.confirmationPaper.bottom) };
    };
    if (unlockFields && !ns.hasPatch(unlock?.prototype, "installShopConfirmations") && typeof updateUnlockText === "function") {
      ns.patchProto(unlock, 'updateText', 'shop-confirmation-quantity', () => function (...args) {
        const result = updateUnlockText.apply(this, args);
        const layer = this._layouter;
        const ticket = layer.getText(unlockFields.TicketText)?.children.at(-1);
        const currency = [unlockFields.UsePointItemText, unlockFields.UsePointItem1Text, unlockFields.UsePointItem2Text]
          .map((id) => layer.getText(id)?.children.at(-1)).filter(Boolean);
        const warning = layer.getText(unlockFields.WarningText);
        const ticketNotes = [ticket, warning].filter(Boolean);
        let layout = unlockLayouts.get(this);
        if (layout?.layer !== layer) {
          const { last, bottom } = unlockGeometry(layer);
          const digits = ns.api.confirmationDigitCount([...ticketNotes, ...currency].map((field) => field.text));
          const top = last + ns.api.confirmationGap;
          const end = bottom - ns.api.confirmationGap;
          layout = { layer,
            tickets: ns.api.planConfirmationRows(ticketNotes, 370, top, end, 335, digits, layer),
            currency: ns.api.planConfirmationRows(currency, 797, top, end, 325, digits, layer) };
          unlockLayouts.set(this, layout);
        }
        layout.tickets(ticketNotes);
        layout.currency(currency);
        return result;
      });
      ns.markPatched(unlock.prototype, 'installShopConfirmations');
    }
    ns.patchProto(unlock, "onLayouterComplete", "shop-confirmations:onLayouterComplete", (original) => function (...args) {
      unlockLayouts.delete(this);
      const result = original.apply(this, args);
      const layer = this._layouter;
      const label = unlockFields && layer.getText(unlockFields.text1);
      const body = label?.children.at(-1);
      if (body) {
        const { first } = unlockGeometry(layer);
        ns.ensureMeta(body).localizedPopup = true;
        body.dirty = true;
        ns.api.placeConfirmationRows([body], 0, ns.api.confirmationPaper.top - label.y, first - label.y - ns.api.confirmationGap, 760);
      }
      return result;
    });

    ns.patchProto(scenes.sceneDialogYesNoClose, "onLayouterComplete", "shop-confirmations:onLayouterComplete", (original) => function (...args) {
      const source = this._message;
      const isUnlock = typeof source === "string" && /を消費して\n「[^\n]+」\nを解放しますか？$/u.test(source);
      const result = original.apply(this, args);
      const ids = components.dialog_yes_no_close;
      if (isUnlock && ids && this.confirmText) {
        const layer = this._layouter;
        const footer = ns.api.confirmationFooterTop([layer.getButton(ids.yes), layer.getButton(ids.no)], layer, 395);
        const body = this.confirmText;
        ns.api.placeConfirmationRows([body], 568, 212 + ns.api.confirmationGap, Math.min(367, footer) - ns.api.confirmationGap,
          Math.min(780, body.style.wordWrapWidth - 12));
      }
      return result;
    });

    ns.patchProto(scenes.SceneDialogSkinExchange, "onLayouterCompleteAndImageComplete", "shop-confirmations:onLayouterCompleteAndImageComplete", (original) => function (...args) {
      const result = original.apply(this, args);
      const ids = components.dialog_skin_exchange;
      const layer = this._layouter;
      const status = this.ItemNumText;
      if (ids && status?.visible) {
        const owner = this.characterMaster?.Nickname;
        const message = owner && status.text?.startsWith(owner + " ") ? status.text.slice(owner.length) : undefined;
        ns.api.setSkinShopText(status, (shop, source) => {
          if (!ns.state.skinReady) return source;
          const phrase = shop?.status?.[message];
          if (!phrase) return ns.api.translateSkinShopPrice(source);
          const name = ns.state.catalog.character.entries[owner] ?? owner;
          return phrase.replace("{0}", () => name);
        });
        if (message?.includes("\n")) status.style.lineHeight = Math.ceil(Number(status.style.fontSize) * 1.27);
        const footer = ns.api.confirmationFooterTop([ids.buttonBack, ids.buttonChange, ids.buttonSkinChange]
          .map((id) => layer.getButton(id)), layer, 552);
        ns.api.placeConfirmationRows([status], 775, 466, Math.min(529, footer) - ns.api.confirmationGap, 520);
      }
      return result;
    });
  }

  function installRewardListLayout(game, pixi) {
    if (!pixi?.Text || !pixi?.TextStyle || !pixi?.Sprite) return;
    ns.patchProto(game?.scenes?.SceneDialogMissionGetALL, "setMessageText", "reward-list-layout:setMessageText", (original) => {
      return function (message) {
        if (typeof message !== "string") return original.apply(this, arguments);
        const width = this.TEXT_WIDTH;
        if (!(width > 0)) return original.apply(this, arguments);
        // This dialog originally draws every reward in one PIXI.Text. Keep its
        // 22px type and 30px rows, but measure/fit each translated row separately.
        const fontSize = game.ui?.parts?.FontSize?.big2 ?? 22;
        const rowHeight = 30;
        const container = new pixi.Sprite();
        const lines = message.split(/\r\n|\r|\n/u);
        for (const [index, line] of lines.entries()) {
          if (!line) continue;
          const field = new pixi.Text(line, new pixi.TextStyle({
            fontFamily: game.ui?.parts?.FONT_NAME ?? "migmix1M",
            fontSize, lineHeight: rowHeight, align: "center",
            fill: game.consts?.ConstColor?.TEXT_DEFAULT ?? 0x2b1901,
            textBaseline: "top", wordWrap: false,
          }));
          ns.api.markScopedText(field, (source) => ns.api.translateRewardLine(source,
            (name) => ns.api.translateGameRewardName(game, name)), [width - 12, rowHeight + 2, true], undefined, undefined,
            (source) => ns.api.translateRewardLineDetailed(source, (name) => ns.api.translateGameRewardNameDetailed(game, name)).localized);
          field.updateText();
          const padding = ns.getMeta(field).padding?.total ?? 0;
          const logicalHeight = Math.max(1, field.height - 2 * padding);
          const scale = Math.min(1, width / Math.max(1, field.width), rowHeight / logicalHeight);
          field.scale.set(scale);
          field.anchor.x = 0.5;
          field.x = width / 2;
          field.y = index * rowHeight - padding * scale;
          container.addChild(field);
        }
        const previous = this._messageText;
        const parent = previous?.parent;
        const childIndex = parent?.getChildIndex?.(previous);
        parent?.removeChild(previous);
        if (parent) {
          if (childIndex >= 0 && parent.addChildAt) parent.addChildAt(container, childIndex);
          else parent.addChild(container);
        }
        previous?.destroy({ children: true });
        this._messageText = container;
        this.textHeight = lines.length * rowHeight;
      };
    });
  }

  function installCapacityLayout(game) {
    const prototype = game?.scenes?.SceneNumberChangeDialogPossessionChargeMoney?.prototype;
    if (!prototype || ns.hasPatch(prototype, "installCapacityLayout")) return;
    const layouts = new WeakMap();
    const layout = (view, initial) => {
      if (!ns.state.fontReady || ns.state.gachaTextMode() === "original") return;
      const fields = [view._messageText, view.chargeMonyeText, view.cationText];
      const button = view._Down1Button;
      const frame = view._nowSize?.location;
      const layer = button?.parent;
      if (!layer || !frame || fields.some((field) => !field?.style || field.parent !== layer)) return;
      const paper = ns.api.exchangePaperBounds(frame, false);
      const control = ns.api.confirmationButtonBounds(button, layer, 64, 64);
      const bottom = Math.min(control?.y ?? paper.bottom, paper.bottom) - 4;
      // The capacity layout already separates the three groups with their own row gaps.
      const main = fields[0];
      if (main.textStyles) main.text = ns.api.splitRichMessageRows(main.text).join("\n");
      for (const field of fields) {
        ns.api.useChineseFont(field.style, true);
        const fontSize = Number(field.textStyles?.default?.fontSize ?? field.style.fontSize);
        const lineHeight = fontSize + 3;
        field.style.lineHeight = lineHeight;
        if (field.textStyles) ns.ensureMeta(field).confirmationLineHeight = lineHeight;
        field.dirty = true;
      }
      let apply = layouts.get(view);
      if (initial || !apply) {
        const limit = (view.currentAmount ?? 0) + (view._maxCount ?? 0) * (view.addCount ?? 0);
        const digits = ns.api.confirmationDigitCount(fields.map((field) => field.text), limit);
        apply = ns.api.planConfirmationRows(fields, (paper.left + paper.right) / 2, paper.top, bottom,
          paper.right - paper.left - 2 * ns.api.confirmationGap, digits);
        layouts.set(view, apply);
      }
      apply?.(fields);
    };
    for (const method of ["onLayouterComplete", "setMessageText"]) {
      const original = prototype[method];
      if (typeof original !== "function") continue;
      prototype[method] = function (...args) {
        const result = original.apply(this, args);
        layout(this, method === "onLayouterComplete");
        return result;
      };
    }
    ns.markPatched(prototype, "installCapacityLayout");
  }
  // NormalLoginBonusTask has already chosen the deputy and marriage override
  // when it creates the balloon. Mirror PlayVoiceTask without calling the
  // game's getSearchCharacterId, which mutates character-detail state.
  function loginVoiceKey(override, deputy) {
    if (!override || override === "fkg_loginbonus.mp3") return "";
    if (!deputy || typeof override !== "string") return null;
    if (/^[1-9]\d*$/.test(override)) return "c/" + override + "/fkg_loginbonus";
    const match = /(?:^|\/)voice\/f\/(\d+)\/(fkg_\1_loginbonus_forever)\.mp3(?:\?[^#]*)?$/u.exec(override);
    return match ? "f/" + Number(match[1]) + "/" + match[2] : null;
  }

  function loginVoiceTranslation(profile, key) {
    const voices = ns.state.catalog.loginVoices.get(profile.baseName);
    if (key) return voices?.get(key);
    const normal = Object.keys(profile.loginBonusVoiceEntries ?? {}).filter(k => k.startsWith("c/"));
    const ref = profile.loginBonusVoiceRef;
    if (ref !== undefined) {
      if (normal.length || typeof ref !== "string" || !/^c\/[1-9]\d*\/fkg_loginbonus$/u.test(ref)) return;
      return voices?.get(ref);
    }
    return normal.length === 1 ? voices?.get(normal[0]) : undefined;
  }

  function installConfirmationTextBounds(game) {
    const scenes = game?.scenes;
    const fieldType = game?.ui?.parts?.TextField;
    const util = game?.util?.StringUtil;
    const loginSpeakers = new WeakMap();
    const loginLineKey = source => source.normalize("NFKC").replace(/[\s、。,.!?…〜~♪「」]/gu, "");

    function clearLoginBalloonScope(balloon) {
      if (!balloon) return;
      loginSpeakers.delete(balloon);
      if (balloon.text) {
        ns.clearMeta(balloon.text, "scope");
        balloon.text.dirty = true;
      }
    }

    function scopeLoginBalloon(balloon) {
      const binding = loginSpeakers.get(balloon);
      if (!binding || !balloon.text?.style) return;
      const { skinId, voiceId, serif, voiceKey } = binding;
      ns.api.markScopedText(balloon.text, source => {
        if (!source) return source;
        // When the same balloon is later reused for a navigator or system notice
        // (e.g. next-week stamp sheet), hand off to regular UI translation.
        if (loginSpeakers.get(balloon) !== binding || (serif && loginLineKey(source) !== serif)) {
          return ns.api.transform(source);
        }
        // The live text identifies this balloon, never a translation in the review data.
        if (!serif || voiceKey === null) return source;
        const profiles = ns.state.catalog?.characters;
        const speaker = profiles?.find(p => p.masterCharacterIds?.includes(voiceId));
        if (!speaker) return source;
        if (skinId > 0 && skinId !== voiceId) {
          const skin = profiles.find(p => p.masterCharacterIds?.includes(skinId));
          if (skin && skin.baseName !== speaker.baseName) return source;
        }
        return loginVoiceTranslation(speaker, voiceKey) ?? source;
      });
    }

    ns.patchProto(game?.scenedata?.SceneLoginBonus?.NormalLoginBonusTask, "createTalkBalloon", "login-bonus:character",
      (original) => function (...args) {
        const result = original.apply(this, args);
        const data = this._loginBonusCharacterData;
        // LoginBonusCharacterData already resolves a missing characterId to the skin ID.
        const voiceId = Number(data?.characterId);
        if (this._talkBalloon) {
          clearLoginBalloonScope(this._talkBalloon);
          if (!Number.isSafeInteger(voiceId) || voiceId <= 0) return result;
          const raw = data.serifText ?? data._data?.serifText;
          const override = data.overrideLoginVoice ?? data._data?.overrideLoginVoice;
          const deputy = game.util?.LocalSaveData?.Instance?.loginBonusCharacter;
          loginSpeakers.set(this._talkBalloon, {
            skinId: Number(data._data?.characterSkinId), voiceId,
            serif: typeof raw === "string" ? loginLineKey(util?.conversionString?.(raw) ?? raw) : "",
            voiceKey: loginVoiceKey(override, deputy),
          });
          scopeLoginBalloon(this._talkBalloon);
        }
        return result;
      });
    ns.patchProto(game?.scenedata?.SceneLoginBonus?.TalkBalloonMessageChangeTask, "onInitialize", "login-bonus:balloon-change",
      (original) => function (...args) {
        clearLoginBalloonScope(this._balloon);
        return original.apply(this, args);
      });
    ns.patchProto(game?.ui?.layout?.TalkBalloon, "onLoadCompleteLayoute", "login-bonus:balloon",
      (original) => function (...args) {
        const result = original.apply(this, args);
        scopeLoginBalloon(this);
        return result;
      });

    function markGachaText(field, translate, bounds) {
      if (!field?.style) return;
      ns.ensureMeta(field).gachaConfirmation = true;
      ns.api.markScopedText(field, translate, bounds);
    }

    ns.patchProto(scenes?.sceneDialogYesNoClose, "onLayouterComplete", "gacha-confirmation:yes-no", (original) =>
      function (...args) {
        const result = original.apply(this, args);
        const message = game.TEXT?.DIALOG_GACHA_STONE_MISSING_GOTO_STONE_PAYMENT;
        if (typeof message === "string" && this._message === message) {
          markGachaText(this.confirmText, source => source === message ?
            ns.state.catalog?.ui.entries[source] ?? source : source);
        }
        const owner = this._closeDialogInstance;
        const characters = scenes.SceneGachaProduction && owner instanceof scenes.SceneGachaProduction ?
          owner.sceneDialogGachaRetry?.currentCharacterDatas : undefined;
        if (characters?.length === 1) {
          const [character] = characters;
          const { Rarity: rarity, Fullname: name } = character;
          const heading = `★${rarity} ${name} でガチャ結果を確定させますか?`;
          if (this._message === heading) {
            const field = this.confirmText;
            const width = field?.style?.wordWrapWidth;
            markGachaText(field, source => source === heading ? ns.api.template("gachaRetryConfirmation",
              rarity, ns.api.getCharacterProfile(character)?.displayName ?? name) ?? source : source,
            width > 0 ? [width, field.style.lineHeight, true] : undefined);
          }
        }
        return result;
      });

    ns.patchProto(scenes?.SceneDialogGachaConfirm, "onLayouterComplete", "gacha-confirmation:draw", (original) =>
      function (...args) {
        const result = original.apply(this, args);
        const layout = this._layouter;
        const ids = game.consts?.components?.dialog_gacha_confirm;
        if (!layout || !ids) return result;
        const title = this._title;
        const item = this._itemMasterData?.strName;
        const heading = layout.getText(ids.message);
        const headingWidth = heading?.style?.wordWrapWidth;
        markGachaText(heading, source => title && source === title + "を引きますか？" ?
          ns.api.template("gachaDrawConfirmation", title) ?? source : source,
        headingWidth > 0 ? [headingWidth, heading.style.lineHeight, true] : undefined);

        for (const key of ["sum_item", "pay_item", "free_item", "warning_message"]) {
          const field = layout.getText(ids[key]);
          const width = field?.style?.wordWrapWidth;
          const balanceWidth = key === "sum_item" ?
            layout.getText(ids.sum_stone_before)?.x - field?.x : width;
          markGachaText(field, source => {
            const ui = ns.state.catalog?.ui;
            const entries = ui?.entries;
            if (key === "warning_message") return source.split("\n").map(line => entries?.[line] ?? line).join("\n");
            if (key === "sum_item" && item && source === item + "所持数") {
              const name = ns.api.getItemTranslation(item) ?? entries?.[item] ?? item;
              return ns.api.template("gachaItemBalance", name) ?? source;
            }
            return ui?.scopedEntries?.gachaConfirmation?.[source] ?? entries?.[source] ?? source;
          }, key !== "warning_message" && balanceWidth > 0 ?
            [Math.min(width, balanceWidth), field.style.lineHeight, true] : undefined);
        }
        return result;
      });

    function fitCommon(dialog) {
      const frame = dialog._layouter?.getContainer?.("textFrame");
      const label = dialog._messageText;
      if (label?.getChildByName?.("fkg-exchange-confirmation-text")) return;
      const keepNativeRows = [
        scenes?.SceneNumberChangeDialogStageOpen,
        scenes?.SceneDialogNumberChangeRefineNormal,
        scenes?.SceneNumberChangeDialogCharaStorageSell,
        scenes?.SceneNumberChangeDialogEquipmentMaterialSale,
        scenes?.SceneDialogNumberChangeRaidPoint,
        scenes?.SceneDialogSynthesisMaterialSelect,
        scenes?.SceneDialogEquipmentSynthesisMaterialSelect,
        scenes?.SceneDialogFlowerMemorySynthesisMaterialSelect,
      ].some((type) => type && dialog instanceof type);
      const equipmentRefine = scenes?.SceneDialogNumberChangeRefineKizuna && dialog instanceof scenes.SceneDialogNumberChangeRefineKizuna;
      if (label?.textStyles && (keepNativeRows || equipmentRefine)) {
        // Equipment refining uses smaller text above the quantity input and +8 checkbox.
        ns.ensureMeta(label).confirmationLineHeight = equipmentRefine ? 18 : 24;
        label.dirty = true;
      }
      if (frame && label && ns.api.fitConfirmationText(label,
        [frame.width - 12, frame.y + frame.height - label.y - 8], dialog._message, true)) {
        label.x = frame.x + frame.width / 2 + (label.anchor.x - 0.5) * label.width;
      }
    }
    ns.patchProto(scenes?.SceneDialogMessage, "onLayouterComplete", "confirmation-text:message", (original) => function (...args) {
      const result = original.apply(this, args);
      if (this.isListView || this.isScroll || !this._isCenter) return result;
      const name = game.consts?.components?.dialog_common?.message;
      const layer = this._layouter;
      const label = name && layer?.getChildByName(name);
      const frame = layer?.getContainer?.("textFrame");
      if (frame && label && !ns.getMeta(label).localizedPopup) {
        ns.api.fitConfirmationText(label, [frame.width - 12, frame.height - 8], this.message, true);
      }
      return result;
    });
    ns.patchProto(scenes?.SceneDialogCommon, "onLayouterComplete", "confirmation-text:common", (original) => function (...args) {
      const result = original.apply(this, args);
      fitCommon(this);
      return result;
    });
    ns.patchProto(scenes?.SceneDialogCommon, "setMessageText", "confirmation-text:common-update", (original) =>
      function (source, ...args) {
        const field = this._messageText;
        if (ns.state.fontReady && fieldType?.AutoReplaceMultiStyleText && field?.parent && !field.textStyles && typeof source === "string" &&
            ns.api.tags(source).length && (ns.api.translateRichSourceDetailed(source).localized || ns.api.hasTemplateOutput(source))) {
          this._messageText = fieldType.AutoReplaceMultiStyleText(field, source);
        }
        const result = original.call(this, source, ...args);
        fitCommon(this);
        return result;
      });

    ns.patchProto(scenes?.SceneNumberChangeDialog, "addMessageDown", "confirmation-text:number-change", (original) =>
      function (source, ...args) {
        const before = this._messageUnderText;
        const result = original.call(this, source, ...args);
        let label = this._messageUnderText;
        if (!label || typeof source !== "string") return result;
        if (before && ns.state.fontReady && ns.api.tags(source).length &&
            (ns.api.translateRichSourceDetailed(source).localized || ns.api.hasTemplateOutput(source))) {
          if (!label.textStyles && label.parent && fieldType?.AutoReplaceMultiStyleText) label = this._messageUnderText = fieldType.AutoReplaceMultiStyleText(label, source);
          else if (label.textStyles) {
            const converted = util.convertHtml(source, label.style);
            label.text = converted.text;
            label.styles = converted.styles;
          }
        }
        const box = this._nowSize?.location;
        if (box && ns.api.fitConfirmationText(label, [box.width - 24, 42], source)) {
          label.anchor.x = 0.5;
          label.x = box.x + box.width / 2;
        }
        return result;
      });

    ns.patchProto(scenes?.SceneDialogEventAbandonedBoost, "updateText", "confirmation-text:boost", (original) => function (...args) {
      const result = original.apply(this, args);
      const name = game.consts?.components?.dialog_event_abandoned_boost?.MainText;
      const host = name && this._layouter?.getText(name);
      const label = host?.children?.find(child => child.textStyles);
      const width = host?.style?.wordWrapWidth;
      if (label && ns.api.fitConfirmationText(label, [Math.min(868, width), 70], label.text, true)) {
        label.x = (width - label.width) / 2;
      }
      return result;
    });
    ns.patchProto(scenes?.SceneDialogEventAbandonedDirectHarvest, "settingText", "confirmation-text:harvest", (original) =>
      function (source, style, host, label, ...args) {
        const result = original.call(this, source, style, host, label, ...args);
        const fields = game.consts?.components?.dialog_event_abandoned_direct_harvest;
        const bounds = host?.name === fields?.Text3 ? [780, 37] :
          host?.name === fields?.Text4 ? [842, 40] : [842, 30];
        const width = Math.min(host?.style?.wordWrapWidth || bounds[0], bounds[0]);
        if (ns.api.fitConfirmationText(label, [width, bounds[1]], source)) {
          label.x = (width - label.width) / 2;
        }
        return result;
      });
    ns.patchProto(scenes?.SceneDialogGiftRewardVoice, "initialize", "gift-reward-voice:initialize", (original) => function (...args) {
      const result = original.apply(this, args);
      const content = this._scrollView?.getContentLayer?.();
      const frame = this._layouter?.getContainer?.("textFrame");
      const maxWidth = frame?.width > 180 ? frame.width - 170 : 420;
      for (const field of content?.children ?? []) {
        if (typeof field?.text !== "string" || !field.text.startsWith("・")) continue;
        ns.api.markScopedText(field, (source) => {
          const label = ns.api.normalize(source.slice(1));
          const translated = ns.state.catalog?.ui.entries[label] ??
            ns.state.catalog?.ui.normalizedEntries.get(ns.api.compact(label.normalize("NFKC")));
          return typeof translated === "string" && ns.api.numbers(label) === ns.api.numbers(translated) ?
            "・" + translated : source;
        }, [maxWidth, 34, true]);
      }
      return result;
    });
    ns.patchProto(scenes?.SceneDialogHarvest, "setName", "harvest-dialog:setName", (original) => function (container, name, ...args) {
      const result = original.call(this, container, name, ...args);
      const field = container?.children?.[container.children.length - 1];
      if (!field || typeof field.text !== "string") return result;
      const isInsect = this._insectIconList?.includes(container);
      const iconSize = this.constructor?.ITEM_ICON_SIZE || 94;
      if (isInsect) {
        ns.api.markScopedText(field,
          (source) => ns.state.catalog?.ui.scopedEntries?.insectBookName?.[source] ?? ns.api.transform(source));
      }
      field.scale?.set?.(1, 1);
      field.updateText?.(false);
      const ratio = field.width > 0 ? Math.min(1, iconSize / field.width) : 1;
      field.scale?.set?.(ratio, ratio);
      return result;
    });

    const alignItemUseDescription = (dialog) => {
      const label = dialog?._description2;
      if (!label?.textStyles || !ns.state.fontReady || ns.state.gachaTextMode(dialog) === "original") return;
      ns.ensureMeta(label).confirmationLineHeight = 26;
      label.dirty = true;
      label.updateText?.(false);
      if (!ns.getMeta(label).rendered?.local) return;
      label.position.x = -label.width / 2;
      if (dialog._parameter?.secondaryKey === 0) {
        const comps = game.consts?.components?.dialog_item_use;
        const desc2 = comps && dialog._layouter?.getAutoCenteringText?.(comps.description2);
        const desc3 = comps && dialog._layouter?.getAutoCenteringText?.(comps.description3);
        const pad = ns.getMeta(label).padding?.rich ?? 0;
        const logicalHeight = Math.max(1, label.height - 2 * pad);
        const top = desc3 ? desc3.y + desc3.height : 239;
        const bottom = 316;
        if (desc2 && bottom > top) {
          label.position.y = top + (bottom - top - logicalHeight) / 2 - desc2.y - pad;
        }
      }
    };
    for (const method of ["getUseItem", "changeUseItem"]) {
      ns.patchProto(scenes?.SceneDialogItemUse, method, `item-use:${method}`, (original) => function (...args) {
        const result = original.apply(this, args);
        alignItemUseDescription(this);
        return result;
      });
    }

    const alignBonusConfirmPopup = (dialog) => {
      if (!ns.state.fontReady || ns.state.gachaTextMode(dialog) === "original") return;
      const layer = dialog?._layouter;
      const comps = game.consts?.components?.dialog_bonus_stage_confirm;
      if (!layer || !comps) return;
      const pairs = dialog._isGiganticPest
        ? [[comps.LeftTimeText, comps.LeftTime, 18]]
        : dialog._isCampaign
          ? [[comps.EventOnStaminaTitle, comps.EventOnStaminaNum, 18], [comps.EventLeftTimeText, comps.EventLeftTime, 14]]
          : [[comps.StaminaTitle, comps.StaminaNum, 18], [comps.LeftTimeText, comps.LeftTime, 14]];
      for (const [labelKey, valueKey, gap] of pairs) {
        const title = layer.getText?.(labelKey);
        const value = layer.getText?.(valueKey);
        if (!title || !value || !title.visible) continue;
        title.updateText?.(false);
        const pad = ns.getMeta(title).padding?.extra ?? 0;
        if (ns.getMeta(title).rendered?.local && title.width > 0) {
          title.x = value.x - (title.width - pad) - gap;
        }
      }
    };
    ns.patchProto(game?.scenedata?.SceneResult?.BonusMissionConfirmPopup, "messageSettings", "bonus-confirm:messageSettings", (original) => function (...args) {
      const result = original.apply(this, args);
      alignBonusConfirmPopup(this);
      return result;
    });

    ns.patchProto(scenes?.SceneDialogSynthesisMaterialSelect, "setStatusText", "synthesis-material:status", (original) => function (...args) {
      const result = original.apply(this, args);
      const layer = this._layoutParts;
      const comps = game.consts?.components?.dialog_synthesis_material_select;
      if (!layer || !comps || !ns.state.catalog || ns.state.gachaTextMode(this) === "original") return result;

      const master = this._base?.Master;
      const profile = ns.state.entityReady ? ns.api.getCharacterProfile(master) : undefined;
      const name1 = layer.getText?.(comps.Name1);
      const name2 = layer.getText?.(comps.Name2);
      if (profile) {
        if (name1) {
          ns.clearMeta(name1, "literal");
          ns.ensureMeta(name1).bounds = [200, 30, true];
          name1.dirty = true;
        }
        if (name2) {
          const dress = master?.dressName;
          const dressTr = dress ? (profile.entries?.[dress] ?? ns.state.catalog.character.entries?.[dress]) : undefined;
          if (dress && dressTr) {
            ns.clearMeta(name2, "literal");
            ns.api.markScopedText(name2, (source) => source === `「${dress}」` ? `「${dressTr}」` : source, [200, 30, true]);
          } else {
            ns.api.protectText(name2);
          }
        }
      } else {
        if (name1) ns.api.protectText(name1);
        if (name2) ns.api.protectText(name2);
      }

      const skill = layer.getText?.(comps.SkillLevel);
      if (skill) {
        // Original "スキルレベル　Lv." is 7 full-width cells before "Lv.", aligning with EquipmentSlot at x=652.
        ns.api.markScopedText(skill, (source) =>
          source.replace(/^スキルレベル[ \u3000]+Lv\.([ \u3000]*\d+\/\d+)$/u, "技能等级　　　Lv.$1"),
          [300, 30, true]);
      }
      return result;
    });
  }

  Object.assign(ns.api, { installConfirmationTextBounds, translateGardenConfirmation, installExchangeConfirmations, installUtilityScreens, installShopConfirmations, installRewardListLayout, installCapacityLayout });
})();
