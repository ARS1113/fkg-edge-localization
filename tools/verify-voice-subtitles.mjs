import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";

const timers = new Map();
let now = 0;
let timerId = 0;
const context = vm.createContext({
  setTimeout(callback, delay) {
    timers.set(++timerId, { callback, expires: now + delay });
    return timerId;
  },
  clearTimeout(id) { timers.delete(id); },
  addEventListener() {},
});
function advance(ms) {
  now += ms;
  for (const [id, { callback, expires }] of timers) {
    if (expires <= now) {
      timers.delete(id);
      callback();
    }
  }
}
vm.runInContext("window = globalThis", context);
for (const file of ["src/core/namespace.js", "config.js", "src/core/patcher.js", "src/core/state.js",
  "src/engine/font-layout.js", "src/hooks/player-protect.js", "src/hooks/voice-subtitles.js"]) {
  vm.runInContext(readFileSync(new URL("../" + file, import.meta.url), "utf8"), context);
}
const ns = context.__FKG_L10N__;

class Graphics {
  children = [];
  position = { set: (x, y) => { this.x = x; this.y = y; } };
  beginFill(color, alpha) { this.fill = [color, alpha]; return this; }
  drawRect(x, y, width, height) { this.frame = [x, y, width, height]; return this; }
  endFill() { return this; }
  addChild(panel) { panel.parent = this; this.children.push(panel); }
  removeChild(panel) { this.children.splice(this.children.indexOf(panel), 1); }
  destroy() { this.destroyed = true; }
}
class Text {
  anchor = { set() {} };
  scale = { set: (value) => { this.textScale = value; } };
  constructor(text, style) {
    this.text = text;
    this.style = { padding: 0, ...style,
      clone() { return { ...this }; },
      toFontString() { return this.fontWeight + " " + this.fontSize + "px " + this.fontFamily; },
    };
    this.resolution = 1;
  }

}
class Howl {
  constructor(options) { this.init(options); }
  init(options) {
    this.events = options;
    this.queuedStart = id => this.enqueue("play", id);
    this.playingIds = new Set();
  }
  playing(id) { return this.playingIds.has(id); }
  enqueue(event, id) {
    if (event === "play") this.playingIds.add(id);
    else if (id == null) this.playingIds.clear();
    else this.playingIds.delete(id);
    context.setTimeout(() => this.events["on" + event]?.call(this, id), 0);
  }
  emit(event, id) { this.enqueue(event, id); advance(0); }
}
class VoiceManager {
  soundList = [];
  completed = 0;
  playHowl(url) {
    const audio = new Howl({ src: [url], onend: () => this.completed++ });
    this.soundList.push(audio);
    return audio;
  }
}
class Bustup {
  skinCharacterId = 120069;
  setCharacterId(id) { this.skinCharacterId = id; }
  destroy() {}
}
class Nazuna { destroy() {} }
class Scene {
  NowLayer = new Graphics();
  destroy() {}
  onDeActivate() {}
  onActivate() {}
}
class Home extends Scene {
  myPageCharacterUseBustup = new Bustup();
  buttonUiRightAlignment() { this.myPageCharacterUseBustupCenter = true; }
  buttonUiLeftAlignment() { this.myPageCharacterUseBustupCenter = false; }
}
class Book extends Scene {
  _targetBookCharacter = { characterId: 120069 };
  changeVoiceList() {}
}

const sceneIndex = { CurrentScene: new Book() };
const game = {
  resourcemanager: {
    VocieManagerForHowlerJs: VoiceManager,
    ResourceURL: {
      hash(url) {
        return url.replace(/([^/]+)\.mp3$/u, (_, name) =>
          createHash("md5").update(name).digest("hex") + ".mp3");
      },
    },
  },
  scenes: { SceneMyPage: Home, SceneWorkRoomBookVoice: Book, SceneIndex: { Instance: sceneIndex } },
  scenedata: { SceneMyPage: { MyPageCharacterUseBustup: Bustup, MyPageNazuna: Nazuna } },
};
const voice = new VoiceManager();
const book = sceneIndex.CurrentScene;
const panel = () => sceneIndex.CurrentScene.NowLayer.children[0];
const text = () => panel()?.children[0].text;
const source = (id, voiceId) => game.resourcemanager.ResourceURL.hash("assets/voice/c/" + id + "/" + voiceId + ".mp3") + "?v=3";
const normal = source(120053, "fkg_mypagetalk001");
const magical = source(120069, "fkg_mypagetalk001");
const long = "long subtitle ".repeat(20);
const dictionary = {
  "c/120053/fkg_mypagetalk001": long,
  "c/120069/fkg_mypagetalk001": "magical sample",
  "f/120069/fkg_mypagetalk001": "blessing sample",
};
const clearedMetrics = [];
const pixi = { Graphics, Text, settings: { CUSTOM_TEXT_RESOLUTION_OVERRIDE: 2 }, TextMetrics: {
  clearMetrics: font => clearedMetrics.push(font),
  measureText(text, style) {
    return { width: style.wordWrapWidth, height: Math.ceil(text.length / 16) * style.fontSize - 0.2 };
  },
} };
const resourceManager = game.resourcemanager;
const originalHowlInit = Howl.prototype.init;
delete resourceManager.VocieManagerForHowlerJs;
assert.equal(ns.api.installVoiceSubtitles(game, pixi), "waiting");
resourceManager.VocieManagerForHowlerJs = VoiceManager;
assert.equal(ns.api.installVoiceSubtitles(game, pixi), "manager-hooked");
assert.equal(Howl.prototype.init, originalHowlInit);
context.Howl = Howl;
const unpublished = voice.playHowl(magical);
unpublished.emit("play", 99);
assert.equal(panel(), undefined);
ns.state.voiceSubtitles = dictionary;
ns.api.onVoiceSubtitlesReady();
assert.equal(text(), "magical sample");
ns.api.onVoiceSubtitlesReady();
unpublished.emit("end", 99);
advance(999);
assert.equal(text(), "magical sample");
advance(1);
assert.equal(panel(), undefined);
const installedHowlInit = Howl.prototype.init;
const installedManagerPlay = VoiceManager.prototype.playHowl;
assert.notEqual(installedHowlInit, originalHowlInit);
ns.api.installVoiceSubtitles(game, pixi, Howl);
assert.equal(Howl.prototype.init, installedHowlInit);
assert.equal(VoiceManager.prototype.playHowl, installedManagerPlay);

ns.state.voiceSubtitles = undefined;
const endedBeforeDictionary = voice.playHowl(magical);
endedBeforeDictionary.emit("play", 100);
endedBeforeDictionary.emit("end", 100);
ns.state.voiceSubtitles = dictionary;
ns.api.onVoiceSubtitlesReady();
assert.equal(panel(), undefined);

let sound = voice.playHowl(magical);
assert.equal(panel(), undefined);
assert.equal(typeof sound.queuedStart, "function");
sound.queuedStart(1);
assert.equal(panel(), undefined);
advance(0);
assert.equal(panel().x + panel().frame[0], 188);
assert.equal(panel().y, 478);
assert.equal(text(), "magical sample");
assert.deepEqual(panel().fill, [0xffffff, 0.5]);
assert.equal(panel().interactive, false);
assert.equal(panel().interactiveChildren, false);
const label = panel().children[0];
assert.equal(label.alpha, 1);
assert.equal(label.style.fill, 0);
assert.equal(label.style.fontFamily, ns.api.chineseFont);
assert.equal(label.style.fontWeight, "700");
assert.equal(ns.getMeta(label).literal, true);
label.dirty = false;
label.style.fontSize = 14;
ns.state.fontReady = true;
ns.api.refreshVoiceSubtitleFont();
assert(clearedMetrics.includes(label.style.toFontString()));
assert.equal(label.dirty, true);
assert.equal(label.style.fontSize, 20);
sound.emit("end", 1);
advance(999);
assert.equal(text(), "magical sample");
advance(1);
assert.equal(panel(), undefined);
assert.equal(voice.completed, 3);

sound = voice.playHowl(magical);
sound.emit("play", 2);
sound.emit("end", 2);
advance(900);
ns.state.fontReady = false;
const next = voice.playHowl(normal);
next.emit("play", 3);
sound.emit("stop", 2);
sound.emit("end", 2);
sound.emit("playerror", 2);
advance(200);
assert.equal(text(), long);
assert(panel().frame[3] > 105 && panel().frame[3] <= 200);
assert.equal(panel().x + panel().frame[0], 188);
assert.equal(panel().y + panel().frame[3] / 2, 478 + 105 / 2);
assert.equal(panel().children[0].style.align, "left");
assert(panel().children[0].textScale < 1);
next.emit("end", 4);
advance(1000);
assert.equal(text(), long);
voice.playHowl(source(120069, "unknown")).emit("play", 4);
assert.equal(panel(), undefined);
clearedMetrics.length = 0;
ns.state.fontReady = true;
ns.api.refreshVoiceSubtitleFont();
assert.deepEqual(clearedMetrics.map(font => Number(font.match(/ (\d+)px/)[1])), [20, 19, 18, 17, 16, 15, 14, 13, 12]);
ns.api.refreshVoiceSubtitleFont();
assert.equal(clearedMetrics.length, 9);

sound = voice.playHowl(magical);
sound.emit("loaderror", null);
assert.equal(panel(), undefined);
sound = voice.playHowl(magical);
sound.emit("play", 5);
sound.emit("stop", 5);
assert.equal(panel(), undefined);
sound = voice.playHowl(magical);
book.changeVoiceList();
sound.emit("play", 6);
assert.equal(panel(), undefined);

const home = new Home();
sceneIndex.CurrentScene = home;
sound = voice.playHowl(magical);
sound.emit("play", 70);
assert.deepEqual([panel().x, panel().y], [765, 493]);
home.buttonUiRightAlignment();
assert.deepEqual([panel().x, panel().y], [568, 493]);
home.buttonUiLeftAlignment();
sound.emit("stop", 70);
const defaultConfig = ns.config;
ns.config = { ...defaultConfig, voiceSubtitleBoxOpacity: 0, voiceSubtitleTextOpacity: 35 };
game.consts = { layouts_version: { home: "45245a158149f18570823b7d49f84656" } };
sound = voice.playHowl(magical);
home.myPageCharacterUseBustup.skinCharacterId = 420069;
sound.emit("play", 7);
assert.deepEqual([panel().x, panel().y], [730, 424]);
assert.deepEqual(panel().fill, [0xffffff, 0]);
assert.equal(panel().children[0].alpha, 0.35);
ns.config = defaultConfig;
const dimensions = panel().frame.slice();
home.buttonUiRightAlignment();
assert.deepEqual([panel().x, panel().y], [430, 424]);
assert.deepEqual(panel().frame, dimensions);
home.buttonUiLeftAlignment();
assert.deepEqual([panel().x, panel().y], [730, 424]);
home.myPageCharacterUseBustup.setCharacterId(120053);
assert.equal(panel(), undefined);
sound = voice.playHowl(normal);
sound.emit("play", 8);
assert.equal(panel().frame[3], 104);
assert.deepEqual([panel().x, panel().y], [730, 424]);
sound.emit("end", 8);
home.myPageCharacterUseBustup.destroy();
assert.equal(panel(), undefined);
home.myPageCharacterUseBustup = new Nazuna();
home.isDeputyLeaderNazuna = true;
sound = voice.playHowl("assets/voice/f/120069/fkg_mypagetalk001.mp3");
sound.emit("play", 81);
assert.equal(text(), "blessing sample");
sound.emit("end", 81);
home.myPageCharacterUseBustup.destroy();
assert.equal(panel(), undefined);
sound = voice.playHowl(normal);
home.onDeActivate();
sound.emit("play", 82);
assert.equal(panel(), undefined);
sceneIndex.CurrentScene = new Scene();
voice.playHowl(normal).emit("play", 9);
assert.equal(panel(), undefined);

console.log("Voice subtitle playback, scene changes and layout verified");
