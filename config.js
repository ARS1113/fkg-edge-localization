(() => {
  "use strict";

  window.__FKG_L10N__.config = Object.freeze({
    // 语音文字框（首页和图鉴语音鉴赏）：true 开启，false 关闭。
    // 关闭后仍可播放原语音，其他汉化照常生效。
    // 保存后，在 Edge 扩展页面重新加载此插件，再刷新游戏页面。
    voiceSubtitles: true,

    // 以下两项分别控制背景和文字，数值范围均为 0–100。0 为完全透明，100 为完全不透明。
    // 字幕框白色背景的不透明度，默认 50%。填 0 可只显示字幕文字。
    voiceSubtitleBoxOpacity: 50,
    // 字幕文字的不透明度，默认 100%。填 0 会隐藏文字。
    voiceSubtitleTextOpacity: 100,
  });
})();
