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
for (const file of ["core/namespace.js", "core/patcher.js", "core/state.js", "engine/font-layout.js",
  "hooks/player-protect.js", "hooks/voice-subtitles.js"]) {
  vm.runInContext(readFileSync(new URL("../src/" + file, import.meta.url), "utf8"), context);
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
  constructor(text, style) { this.text = text; this.style = style; }
  get width() { return this.style.wordWrapWidth; }
  get height() { return Math.ceil(this.text.length / 16) * this.style.fontSize; }
}
class Howl {
  constructor(options) { this.init(options); }
  init(options) { this.events = options; this.queuedStart = options.onplay; }
  emit(event, ...args) { this.events["on" + event]?.call(this, ...args); }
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
}
class Scene {
  NowLayer = new Graphics();
  destroy() {}
  onDeActivate() {}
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
  scenedata: { SceneMyPage: { MyPageCharacterUseBustup: Bustup } },
};
const voice = new VoiceManager();
const book = sceneIndex.CurrentScene;
const panel = () => sceneIndex.CurrentScene.NowLayer.children[0];
const text = () => panel()?.children[0].text;
const source = (id, voiceId) => game.resourcemanager.ResourceURL.hash("assets/voice/c/" + id + "/" + voiceId + ".mp3") + "?v=3";
const normal = source(120053, "fkg_mypagetalk001");
const magical = source(120069, "fkg_mypagetalk001");
const long = "long subtitle ".repeat(16);
ns.state.catalog = { voiceSubtitles: {
  "c/120053/fkg_mypagetalk001": long,
  "c/120069/fkg_mypagetalk001": "magical sample",
} };
ns.api.installVoiceSubtitles(game, { Graphics, Text }, Howl);
ns.api.installVoiceSubtitles(game, { Graphics, Text }, Howl);

let sound = voice.playHowl(magical);
assert.equal(panel(), undefined);
assert.equal(typeof sound.queuedStart, "function");
sound.queuedStart(1);
assert.equal(panel().x + panel().frame[0], 188);
assert.equal(text(), "magical sample");
assert.deepEqual(panel().fill, [0xffffff, 0.5]);
assert.equal(panel().interactive, false);
assert.equal(panel().interactiveChildren, false);
const label = panel().children[0];
assert.equal(label.style.fill, 0);
assert.equal(label.style.fontFamily, ns.api.chineseFont);
assert.equal(label.style.fontWeight, "700");
assert.equal(ns.getMeta(label).literal, true);
label.dirty = false;
label.style.fontSize = 14;
ns.api.refreshVoiceSubtitleFont();
assert.equal(label.dirty, true);
assert.equal(label.style.fontSize, 20);
sound.emit("end", 1);
advance(999);
assert.equal(text(), "magical sample");
advance(1);
assert.equal(panel(), undefined);
assert.equal(voice.completed, 1);

sound = voice.playHowl(magical);
sound.emit("play", 2);
sound.emit("end", 2);
advance(900);
const next = voice.playHowl(normal);
next.emit("play", 3);
sound.emit("stop", 2);
advance(200);
assert.equal(text(), long);
assert(panel().children[0].textScale < 1);
next.emit("end", 4);
advance(1000);
assert.equal(text(), long);
voice.playHowl(source(120069, "unknown")).emit("play", 4);
assert.equal(panel(), undefined);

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
sound.emit("play", 7);
const right = panel().x;
const dimensions = panel().frame.slice();
home.buttonUiRightAlignment();
assert.notEqual(panel().x, right);
assert.deepEqual(panel().frame, dimensions);
home.buttonUiLeftAlignment();
assert.equal(panel().x, right);
home.myPageCharacterUseBustup.setCharacterId(120053);
assert.equal(panel(), undefined);
voice.playHowl(normal).emit("play", 8);
home.onDeActivate();
assert.equal(panel(), undefined);
sceneIndex.CurrentScene = new Scene();
voice.playHowl(normal).emit("play", 9);
assert.equal(panel(), undefined);

console.log("Voice subtitle playback, scene changes and layout verified");
