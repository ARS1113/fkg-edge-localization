(() => {
  let session;
  let jobs = Promise.resolve();
  const options = { sourceLanguage: "ja", targetLanguage: "zh" };

  async function translate(text) {
    if (!session) {
      if (!window.Translator || await Translator.availability(options) !== "available") return null;
      session = await Translator.create(options);
    }
    // Preserve the game's rich-text tags and line breaks byte for byte.
    const spans = text.split(/(<\/?[A-Za-z][^<>]*>|\r?\n)/u);
    for (let index = 0; index < spans.length; index += 2) {
      if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(spans[index])) {
        const translated = await session.translate(spans[index]);
        if (/[<>]/u.test(translated)) return null;
        spans[index] = translated;
      }
    }
    return spans.join("");
  }

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id || message?.channel !== "fkg-localization-v1" ||
        message.type !== "translate" || typeof message.text !== "string" || message.text.length > 3500) return;
    const result = jobs.then(() => translate(message.text));
    jobs = result.catch(() => {});
    result.then(respond, () => respond(null));
    return true;
  });
})();
