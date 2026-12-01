(() => {
  "use strict";
  const ns = window.__FKG_L10N__;

  const localizedStoryScripts = new WeakSet();

  const storyMessageFiles = new WeakMap();

  function markStoryText(field, localized) {
    if (!field || ns.getMeta(field).story === localized) return;
    ns.ensureMeta(field).story = localized;
    field.dirty = true;
  }

  function installStoryScripts(story) {
    ns.patchProto(story?.EventScriptManager, "parse", "story-scripts:parse", (original) => function (csv, ...args) {
      const loader = this._loader;
      const resource = loader?._urlLoader?.resources?.[loader._url];
      const responseUrl = resource?.xhr?.responseURL ?? "";
      const location = loader?.csvString === csv &&
        /^chrome-extension:\/\/[^/]+\/locales\/zh-CN\/(character(?:%20| )story|main(?:%20| )and(?:%20| )event(?:%20| )story)\/([a-f0-9]{32}\.bin)$/u.exec(responseUrl);
      const localized = Boolean(location);
      const previousAnswers = localized ? this._answerScripts.length : 0;
      const result = original.call(this, csv, ...args);
      if (localized) {
        // The log keeps the same MessageScriptData objects used by the typewriter.
        for (const script of [...this._scripts, ...this._answerScripts.slice(previousAnswers)]) {
          if (script instanceof story.MessageScript && script._data) {
            localizedStoryScripts.add(script._data);
            if (location[1].startsWith("main")) storyMessageFiles.set(script._data, location[2]);
          }
          if (script instanceof story.ChoiceScriptBase) localizedStoryScripts.add(script);
        }
      }
      return result;
    });

    const withStoryFields = (original) => function (script, ...args) {
      const localized = localizedStoryScripts.has(script);
      markStoryText(this._name, localized);
      markStoryText(this._message, localized);
      const result = original.call(this, script, ...args);
      // The script keeps the original name used by the stage commands.
      const names = ns.state.catalog?.storySpeakers?.[storyMessageFiles.get(script)];
      const name = this._name?.text;
      if (names && Object.hasOwn(names, name)) this._name.text = names[name];
      return result;
    };
    ns.patchProto(story?.EventSceneMessageWindow, "startMessage", "story-scripts:startMessage", withStoryFields);
    ns.patchProto(story?.EventSceneLogMessage, "setMessage", "story-scripts:setMessage", withStoryFields);

    ns.patchProto(story?.ChoiceScriptBase, "start", "story-scripts:start", (original) => function (...args) {
      const result = original.apply(this, args);
      const localized = localizedStoryScripts.has(this);
      for (const button of this._choiceButtonList ?? []) {
        const field = button._choiceText;
        const width = field.width;
        markStoryText(field, localized);
        field.x += (width - field.width) / 2;
      }
      return result;
    });
  }
  Object.assign(ns.api, { installStoryScripts });
})();
