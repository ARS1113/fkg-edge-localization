(() => {
  "use strict";
  const ns = window.__FKG_L10N__;

  function staticTextResult(value) {
    const ui = ns.state.catalog?.ui;
    if (!ui || typeof value !== "string" || ns.state.gachaTextMode() === "original") return { output: value, localized: false };
    const source = ns.api.normalize(value);
    const output = ui.staticTextTemplates?.[source] ?? ui.entries[source];
    if (typeof output === "string" && ns.api.sameTags(source, output) &&
        ns.api.numbers(source) === ns.api.numbers(output)) {
      return { output, localized: output !== value || ns.api.isChineseDisplay(output) };
    }
    return { output: value, localized: ns.api.hasTemplateOutput(value) };
  }

  function setFont(element) {
    if (element && ns.state.fontReady) element.style.fontFamily = ns.api.chineseFont;
  }

  function installDomDialogs(game) {
    const dialog = game?.UIcomponent?.dialog?.HtmlDialog;
    ns.patchMethod(dialog, "open", "dom-dialog:message", (original) => function (source, ...args) {
      const overlay = this._overlayElement;
      const transformed = typeof source === "string" ? ns.api.transformDetailed(source) : { output: source, localized: false };
      const output = transformed.output;
      const localized = transformed.localized || ns.api.hasTemplateOutput(source);
      const result = original.call(this, output, ...args);
      if (!overlay && localized) setFont(this._overlayElement?.querySelector("font"));
      return result;
    });

    ns.patchProto(game?.scenes?.SceneModalWindow, "createInfotmationElement", "dom-dialog:title", (original) =>
      function (url, title, ...args) {
        const { output, localized } = staticTextResult(title);
        const section = original.call(this, url, output, ...args);
        if (localized) setFont(section?.querySelector("#titleTag h3"));
        return section;
      });

    ns.patchProto(game?.scenedata?.SceneTextInputForm?.HTMLForm, "open", "dom-dialog:submit", (original) =>
      function (...args) {
        const result = original.apply(this, args);
        const button = this._okButton;
        if (button?.type === "button" && button.value === "OK") {
          button.value = ns.api.template("domFormConfirm") ?? button.value;
          if (button.value !== "OK") setFont(button);
        }
        return result;
      });

    ns.patchProto(game?.ui?.parts?.DomTextInput, "setInputText", "dom-dialog:input-caption", (original) =>
      function (...args) {
        const caption = args[6];
        const { output, localized } = staticTextResult(caption);
        const result = original.apply(this, args);
        const span = this.spanElement;
        const text = span?.firstChild;
        if (localized && text?.nodeType === 3 && text.nodeValue === caption) {
          text.nodeValue = output;
          setFont(span);
        }
        return result;
      });
  }

  Object.assign(ns.api, { installDomDialogs });
})();
