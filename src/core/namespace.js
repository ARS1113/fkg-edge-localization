(() => {
  "use strict";
  if (!window.__FKG_L10N__) Object.defineProperty(window, "__FKG_L10N__", {
    value: { api: Object.create(null), state: Object.create(null) },
  });
})();

(() => {
  "use strict";
  const ns = window.__FKG_L10N__;

  const channel = "fkg-localization-v1";

  const chineseFont = '"Noto Sans SC", "Microsoft YaHei", sans-serif';

  const japanese = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;

  const send = (message) => window.postMessage({ channel, ...message }, location.origin);

  const normalize = (value) => value.replace(/\r\n/g, "\n").trim();

  const compact = (value) => value.replace(/\s/gu, "");

  const tags = (value) => value.match(/<\/?[A-Za-z][^<>]*>/gu) ?? [];

  const stripTags = (value) => value.replace(/<\/?[A-Za-z][^<>]*>/gu, "");

  const sameTags = (source, target) => tags(source).join("\n") === tags(target).join("\n");

  const numbers = (value) => (stripTags(value).normalize("NFKC")
    .match(/\d+(?:[.,]\d+)*/gu) ?? []).sort().join("|");

  const abilityKey = (value) => compact(stripTags(value).normalize("NFKC").replace(/[【】｛｝{}|]/gu, ""));
  Object.assign(ns.api, { channel, chineseFont, japanese, send, normalize, compact, tags, stripTags, sameTags, numbers, abilityKey });
})();
