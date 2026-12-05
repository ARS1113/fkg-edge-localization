import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const read = name => readFileSync(new URL(name,root),"utf8").replace(/^\uFEFF/u,"");
const parse = name => JSON.parse(read(name));
const catalogRoot = "locales/zh-CN/";
const folders = Object.fromEntries([["ui","ui and others"],["skills","skills"],["characters","characters"],["voice-subtitles","voice-subtitles"]].map(([key,dir]) => [
  key,{json:Object.fromEntries(readdirSync(new URL(catalogRoot+dir+"/",root)).filter(name=>name.endsWith(".json")).map(name=>[name,parse(catalogRoot+dir+"/"+name)]))},
]));
for (const dir of ["character story","main and event story"]) {
  folders[dir] = readdirSync(new URL(catalogRoot+dir+"/",root)).filter(name=>name.endsWith(".bin"));
}
const baseline = parse("tools/baseline-inventory.json");
// This migrated story was revised to use the approved forest name.
const revisedForestStory = {
  path: "locales/zh-CN/character story/b564d19a22c825f0aea6049a7cb7d067.bin",
  size: 2252,
  sha256: "4f5cdc575416486912392d484832d147b1e972630bda55d82217470c0110dd57",
};
for (const file of baseline.files.filter(file=>file.path.endsWith(".bin"))) {
  const bytes = readFileSync(new URL(file.path,root));
  const expected = file.path === revisedForestStory.path ? revisedForestStory : file;
  assert.equal(bytes.length,expected.size,file.path);
  assert.equal(createHash("sha256").update(bytes).digest("hex"),expected.sha256,file.path);
}
assert.equal(baseline.files.filter(file=>file.path.endsWith(".json")).length,87);
assert.equal(baseline.files.filter(file=>file.path.endsWith(".bin")).length,241);

let rules = [];
let failUpdate = false;
let writes = 0;
const dnr = {
  getDynamicRules: async () => rules,
  updateDynamicRules: async ({removeRuleIds,addRules}) => {
    writes++;
    if (failUpdate) throw new Error("simulated Edge update rejection");
    rules = [...rules.filter(rule=>!removeRuleIds.includes(rule.id)), ...addRules];
  },
};
const warnings = [];
const background = vm.createContext({console:{...console,warn:(...args)=>warnings.push(args)},chrome:{runtime:{onMessage:{addListener(){}}},declarativeNetRequest:dnr}});
vm.runInContext(read("background.js"),background,{filename:"background.js"});
const catalog = background.buildCatalog(folders);
for (const {voices} of Object.values(folders["voice-subtitles"].json)) {
  for (const [key, line] of Object.entries(voices)) assert.equal(catalog.voiceSubtitles[key], line.zhCN);
}
assert.equal(catalog.characters.length,55);
assert.equal(catalog.ui.entries["無効化"],"禁用");
assert.equal(catalog.ui.scopedEntries.battleSkill["無効化"],"伤害免疫");
assert.equal(catalog.ui.entries["余剰回復率"], "溢出回复率");
assert.equal(catalog.ui.scopedEntries.battleStat["余剰回復率"], "溢出回复率");
assert.equal(catalog.ui.scopedEntries.battleSkill["迎撃"], "迎击");
assert.equal(catalog.ui.entries["ガッツ"], "毅力");
assert.equal(catalog.ui.scopedEntries.battleStat["特殊回避"], "特殊回避");
assert.equal(catalog.generalMenus.filterLabels["交換所"], "交换所");
assert.equal(catalog.ui.entries["好感度・咲実装"], "好感度·咲上线");
assert.equal(catalog.generalMenus.filterLabels["4コマ劇場"], "4格剧场");
for (const kind of ["命", "攻", "守"]) {
  const source = `霊獣 ${kind}のアンプルゥ`;
  const target = `灵兽 ${kind}之安瓿`;
  assert.equal(catalog.ui.entries[source], target);
  assert.equal(catalog.ui.materialEntries[source], target);
  assert.equal(catalog.ui.materialEntries[source+"・上"], target+"·上");
}
for (const chapter of ["序章", ...Array.from({length: 10}, (_, index) => `第${index+1}章`)]) {
  const source = `アクアシャドウ像 ${chapter}`;
  const target = `水影雕像·${chapter}`;
  assert.equal(catalog.ui.missions.rewards[source], target);
  assert.equal(catalog.ui.materialEntries[source], target);
}
assert.equal(catalog.ui.normalizedBlocklist.length,25);
const legacy = background.buildStoryRules(folders).find(rule=>rule.action.type==="redirect");
const baseUrlFilter = legacy.condition.urlFilter.slice(0,-1);
rules = [
  {...legacy,condition:{...legacy.condition,urlFilter:baseUrlFilter+"|"}},
  {...legacy,id:legacy.id+1,condition:{...legacy.condition,urlFilter:baseUrlFilter+"?"}},
];
const redirectRules = () => rules.filter(rule=>rule.action.type==="redirect");
const storyFileCount = folders["character story"].length + folders["main and event story"].length;
assert.deepEqual({...await background.updateStoryRedirects(folders)},{count:storyFileCount,regex:0});
assert.equal(redirectRules().length,storyFileCount);
assert.equal(rules.length,storyFileCount+1);
assert.equal(rules.filter(rule=>rule.action.type==="allow"&&rule.condition.regexFilter).length,1);
assert(!redirectRules().some(rule=>rule.condition.regexFilter || !rule.condition.urlFilter.endsWith("^")));
await background.updateStoryRedirects(folders);
assert.equal(writes,1);
const host = "https://dugrqaqinbtcq.cloudfront.net/product/ynnFQcGDLfaUcGhp/";
const applies = (rule,url) => {
  const {regexFilter,urlFilter} = rule.condition;
  if (regexFilter) return new RegExp(regexFilter).test(url);
  const text = urlFilter.slice(1,-1);
  if (!url.startsWith(text)) return false;
  const next = url.charAt(text.length);
  return next === "" || !/[a-zA-Z0-9_.%\-]/u.test(next);
};
const redirected = url => {
  const matched = rules.filter(rule=>applies(rule,url)).sort((a,b)=>b.priority-a.priority);
  return matched[0]?.action.type==="redirect" ? matched[0] : undefined;
};
const named = "58f78ad40a234c0bfa88d955219f995e.bin";
const storyPath = "assets/event/story/"+named;
for (const suffix of ["","?v=sample"]) assert(redirected(host+storyPath+suffix));
for (const url of [host+storyPath+".bak",host+storyPath+"1",host+storyPath+"/extra",host+storyPath+";v=sample",
  host+storyPath+"%2Fextra",host+"assets/event/story/other.bin?name="+named,host+"assets/event/story/prefix"+named,
  host.replace(".net/",".org/")+storyPath,host.replace("ynnFQcGDLfaUcGhp","other")+storyPath]) {
  assert(!redirected(url),url);
}
assert.equal(folders["main and event story"].length,10);
for (const file of folders["main and event story"]) {
  const path = "assets/event/story/"+file;
  const localRules = redirectRules().filter(rule=>rule.action.redirect.extensionPath.endsWith("/"+file));
  assert.equal(localRules.length,1,file);
  assert.equal(localRules[0].condition.urlFilter,"|"+host+path+"^");
  for (const suffix of ["","?v=sample"]) {
    assert.equal(redirected(host+path+suffix)?.action.redirect.extensionPath,
      "/locales/zh-CN/main%20and%20event%20story/"+file);
  }
}
const firstGetPaths = Object.entries(folders.ui.json["story-paths.json"].storyPaths)
  .flatMap(([file, paths]) => paths.filter(path => path.startsWith("assets/event/new/")).map(path => [file, path]));
assert(firstGetPaths.length > 0);
for (const [file, path] of firstGetPaths) {
  assert(folders["character story"].includes(file),file);
  for (const suffix of ["","?v=sample"]) {
    assert.equal(redirected(host+path+suffix)?.action.redirect.extensionPath,
      "/locales/zh-CN/character%20story/"+file);
  }
  assert(!redirected(host+path+"/extra"),path);
}
const added = "1234567890abcdef1234567890abcdef.bin";
const additional = {...folders,"character story":[...folders["character story"],added]};
const previous = rules;
failUpdate = true;
await assert.rejects(background.updateStoryRedirects(additional),/注册失败/);
assert.equal(rules,previous);
failUpdate = false;
await background.updateStoryRedirects(additional);
for (const section of ["","chapter/new/"]) assert(rules.some(rule=>applies(rule,host+"assets/event/"+section+added+"?v=1")));
await background.updateStoryRedirects(folders);
assert(!rules.some(rule=>applies(rule,host+"assets/event/"+added)));
const quotaFolders = {...folders,"character story":Array.from({length:1001},(_,i)=>i.toString(16).padStart(32,"0")+".bin")};
const beforeQuota = rules;
await assert.rejects(background.updateStoryRedirects(quotaFolders),/配额不足/);
assert.equal(rules,beforeQuota);

const thresholdRules = rules;
const outsideRedirects = Array.from({length:4000-storyFileCount},(_,id)=>({
  id:id+1,priority:1,action:{type:"redirect",redirect:{extensionPath:"/example"}},
  condition:{urlFilter:"|https://example.test/"+id+"|"},
}));
rules = [...thresholdRules,...outsideRedirects.slice(1)];
await background.updateStoryRedirects(folders);
assert.equal(warnings.length,0);
rules = [...thresholdRules,...outsideRedirects];
await background.updateStoryRedirects(folders);
assert.equal(warnings.length,1);
assert.equal(warnings[0][1].unsafe,4000);
assert.equal(warnings[0][1].count,4001);
rules = thresholdRules;

let periodic;
let stopped = false;
const handlers = new Map();
const context = vm.createContext({
  console,location:{origin:new URL(host).origin},document:{readyState:"complete"},
  queueMicrotask,
  setInterval(callback) { periodic=callback; return 1; },
  clearInterval() { stopped=true; },
  postMessage() {},
  addEventListener(name,callback) {
    if (!handlers.has(name)) handlers.set(name,[]);
    handlers.get(name).push(callback);
  },
});
vm.runInContext("window=globalThis",context);
const manifest = parse("manifest.json");
for (const file of manifest.content_scripts.filter(script=>script.world==="MAIN").flatMap(script=>script.js)) {
  vm.runInContext(read(file),context,{filename:file});
}
const ns = context.__FKG_L10N__;
const windowRef = vm.runInContext("window",context);
const message = (type,data={}) => {
  for (const handler of handlers.get("message")) handler({source:windowRef,origin:context.location.origin,data:{channel:"fkg-localization-v1",type,...data}});
};
const richSource = "<font color='red'>報酬</font>";
const richTarget = "<font color='red'>奖励</font>";
catalog.ui.htmlEntries[richSource] = richTarget;
ns.state.voiceSubtitles = catalog.voiceSubtitles;
message("catalog",catalog);
const firstCatalog = ns.state.catalog;
assert.equal(firstCatalog.voiceSubtitles, ns.state.voiceSubtitles);
message("catalog",{ ...catalog, voiceSubtitles: {} });
assert.equal(ns.state.catalog, firstCatalog);
assert.equal(ns.state.voiceSubtitles, catalog.voiceSubtitles);
message("font-ready",{status:"fallback"});
assert.equal(ns.state.fontReady,false);
message("font-ready",{status:"loaded"});
assert.equal(ns.state.fontReady,true);
assert.equal(ns.api.chineseFont,'"Noto Sans SC"');
for (const file of readdirSync(new URL("src/",root),{recursive:true}).filter(path=>/\.(?:js|css|html)$/iu.test(path))) {
  const content = read("src/"+file.replaceAll("\\","/"));
  assert.doesNotMatch(content,/Microsoft YaHei|微软雅黑/iu,file);
  for (const line of content.split(/\r?\n/u).filter(line=>line.includes("Noto Sans SC"))) {
    assert.match(line,/"Noto Sans SC"(?=['"]?;)/u,file);
  }
}
assert.match(read("src/hooks/input-hint.css"),/font-family: "Noto Sans SC";/u);
assert.equal(ns.api.transform("無効化"),"禁用");
assert.equal(ns.api.transform("力の指輪+10"), "力量戒指+10");
assert.equal(ns.api.transform("Re:護姫の腕輪EX ×2個"), "Re:护姬手镯 EX ×2 个");
assert.equal(ns.api.transform("戦闘中、自身の防御時のダメージ軽減率が8%上昇　\n※他アビリティとの組み合わせで軽減率は最大+20%まで上昇可能"),
  "战斗中，自身防御时的伤害减免率提升 8%。\n※与其他能力叠加时，减免率最多提升 +20%。");
assert.equal(ns.api.transform("攻撃力+208  防御力+39"), "攻击力 +208  防御力 +39");
assert.equal(ns.api.transform("攻撃力+421  防御力+252"), "攻击力 +421  防御力 +252");
assert.equal(ns.api.transform("尊き赤の首飾り"), "尊贵赤红项链");
assert.equal(ns.api.transform("陽光と深緑の耳飾り"), "阳光与深绿耳饰");
assert.equal(ns.api.transform("戦闘中、自身を含む斬属性の3人の防御発動率が2％上昇"),
  "战斗中，包括自身在内的 3 名斩属性队员的防御发动率提升 2%。");
assert.equal(ns.api.transform("戦闘中、自身を含む3人のボスに対して与えるダメージが2%上昇"),
  "战斗中，包括自身在内的 3 名队员对首领造成的伤害提升 2%。");
assert.equal(ns.api.transform("天然キノコの指輪"), "野生蘑菇戒指");
assert.equal(ns.api.transform("雪解と芽吹の指輪(深い森)"), "雪融萌芽戒指（幽林）");
assert.equal(ns.api.transform("ほっぺの絆創膏"), "贴在脸颊上的创可贴");
assert.equal(ns.api.transform("[自身]100%の確率で迎撃4倍\n[自身]攻撃力上昇：10%"),
  "［自身］有 100% 的概率发动 4 倍迎击。\n［自身］攻击力提升 10%。");
assert.equal(ns.api.transform("[自身]ターン経過に応じ、攻撃力上昇:5%(10ターンで最大)"),
  "［自身］攻击力每回合提升 5%，10 回合达到上限。");
assert.equal(ns.api.transform("舞い散る桜の指輪(深い森)"), "纷飞樱花戒指（幽林）");
assert.equal(ns.api.transform("[自身]100%の確率で迎撃5倍\n[自身]攻撃力上昇:30%"),
  "［自身］有 100% 的概率发动 5 倍迎击。\n［自身］攻击力提升 30%。");
assert.equal(ns.api.transform("   [自身]攻撃属性追加：雪原の力  攻:+1%  防:+1%\n[ウィンターローズ]の花騎士が装備したときのみ[雪原の力]が発動する\n"),
  "\u2002\u2002\u2002［自身］追加攻击属性：雪原之力  攻:+1%  防:+1%\n仅由冬之蔷薇的花骑士装备时，才会发动「雪原之力」\n");
assert.equal(ns.api.transform("[自身]攻撃属性追加：深い森の力\nリリィウッド所属の花騎士が装備した時、\nHP+0%  攻撃力+2%  防御力+3%\n"),
  "［自身］追加攻击属性：深林之力\n由百合树的花骑士装备时，\nHP+0%  攻击力+2%  防御力+3%\n");
const equipmentSetNote = "セット効果を持つ装備はその属性と装備者の所属国家との一致の際に1として\nカウントされ、それぞれ10、15、25カウントでセット効果が発動する。\nその効果はそのセット効果の条件を満たす装備者のみが受ける。";
const worldEquipmentPrefix = "   [自身]攻撃属性追加：雪原の力  攻撃力:+1%  防御力:+1%\n[ウィンターローズ]の花騎士が装備したときのみ[雪原の力]が発動する";
assert.equal(ns.api.transform(worldEquipmentPrefix + "\n\n" + equipmentSetNote),
  "\u2002\u2002\u2002［自身］追加攻击属性：雪原之力  攻击力:+1%  防御力:+1%\n仅由冬之蔷薇的花骑士装备时，才会发动「雪原之力」\n\n" + ns.api.transform(equipmentSetNote));
for (const name of ["力の指輪+11", "忍耐力の耳飾り", "光華祭総合1等の花冠"]) {
  assert.equal(ns.api.transform(name), name);
}
assert.equal(ns.api.transform("装備所持枠を増やしますか？"),"要扩充装备容量吗？");
assert.equal(ns.api.transform("あと11日"),"剩11天");
assert.equal(ns.api.transform("あと 10日 12/7メンテナンスまで"),"剩10天（12/7维护前）");
assert.equal(ns.api.transform("あと  2時間  5分  11/27メンテナンスまで"),"剩2小时5分（11/27维护前）");
assert.equal(ns.api.transform("あと  1分 11/27メンテナンスまで"),"剩1分（11/27维护前）");
assert.equal(ns.api.transform("あと  2時間  5分 "),"剩2小时5分 ");
for (const date of ["12/1","12/16","2/1","13/2","１２／１"]) {
  assert.equal(ns.api.transform("あと 2日 "+date+"に勲章報酬リセット"),"剩2天（"+date+"重置勋章奖励）");
}
for (const date of ["13/1","13/01","１３／１"]) {
  assert.equal(ns.api.transform("あと 2日 "+date+"に勲章報酬リセット"),"剩2天（1/1重置勋章奖励）");
}
assert.equal(ns.api.transform("あと 2日 13/1メンテナンスまで"),"剩2天（13/1维护前）");
assert.equal(ns.api.translateWhaleText('未収録の説明'),'未収録の説明');
assert.equal(ns.api.translateWhaleText("マンタ=レイ"), "蝠鲼射线");
assert.equal(ns.api.transform("マンタ=レイ"), "マンタ=レイ");
assert.equal(ns.api.translateWhaleText("戦闘中、クジラ艇の弱点属性の敵に対するダメージが25%上昇する"),
  "战斗中，鲸鱼艇对弱点属性敌人造成的伤害提升25%");
assert.equal(ns.api.translateWhaleText("戦闘中、クジラ艇のクリティカル攻撃発生率を15%上昇させる\n※他アビリティとの組み合わせで発生率は最大80%まで上昇可能"),
  "战斗中，鲸鱼艇暴击率提高15%\n※与其他能力叠加时，暴击率最高可达80%");
for (const multiplier of ["1.1", "2"]) {
  assert.equal(ns.api.translateWhaleText(`敵全体に${multiplier}倍のダメージを与える`), `对敌方全体造成${multiplier}倍伤害`);
}
assert.equal(ns.api.transform("無効化",false,false,false,"original"),"無効化");
assert.equal(ns.state.catalog.ui.normalizedEntries.has("団長名:"),false);

const data = {};
class MasterData {
  static get Instance() { return data; }
  SetMasterData() {
    data.MasterCharacterList = {DataList:[]};
    data.MasterCharacterTextResourceList = {};
    data.MasterBattleSkillDataList = {};
    data.MasterItemList = {DataList:[]};
  }
  setLoginMasterData() {
    data.MasterSkinCharacterList = {DataList:[]};
    data.MasterPaymentList = {DataList:[]};
    data.MasterPaymentItemPackList = {DataList:[]};
    data.MasterPaymentBonusList = {DataList:[]};
  }
}
class Layouter {
  constructor() { this._layoutName = "header"; }
  getText() { return this.field ??= {}; }
  getAutoCenteringText(key) { return this.getText(key); }
}
class SceneDialogMessage {
  onLayouterComplete() {
    if (this.isListView) return;
    const original = this._layouter.getText("message");
    const converted = StringUtil.convertHtml(this.message, original.style);
    let field = original;
    if (converted.hasHtmlTag) {
      field = new MultiStyleText(converted.text, converted.styles);
      field.name = original.name;
      field.x = original.x;
      field.y = original.y;
      this._layouter.addChildAt(field, this._layouter.getChildIndex(original));
      original.destroy();
    } else {
      field.text = converted.text;
    }
    return field;
  }
}
function textStyle(fontFamily = "migmix1M") {
  return {fontFamily,fontWeight:"normal",fontSize:20,clone() { return {...this}; }};
}
class PixiText {
  constructor(text="",style=textStyle()) { this._text=text; this._style=style; }
  get style() { return this._style; }
  set style(style) { this._style=style; this.dirty=true; }
  get text() { return this._text; }
  set text(value) { this._text=value; this.dirty=true; }
  updateText() { this.drawnStyle=this._style; return this._text; }
}
class MultiStyleText extends PixiText {
  constructor(text,styles) {
    super(text);
    this.styles=styles;
    this.texture={orig:{width:1,height:1}};
    this.scale={x:1,y:1,set(value) { this.x=this.y=value; }};
  }
  set styles(styles) { this.textStyles=styles; this._style={...textStyle(styles.default.fontFamily),...styles.default}; this.dirty=true; }
  get width() { return this.texture.orig.width*this.scale.x; }
  get height() { return this.texture.orig.height*this.scale.y; }
  getFontString(style) { return style.fontFamily; }
  updateText() {
    this.drawnFont=this.getFontString(this.textStyles.default);
    this.drawnTagFont=this.getFontString(this.textStyles.style_0 ?? this.textStyles.default);
    const size = context.PIXI.TextMetrics?.measureText(ns.api.stripTags(this._text),this._style);
    if (size) this.texture.orig={width:size.maxLineWidth,height:size.height};
    return this._text;
  }
}

const red = "<font color='#ff0000'>";
const layoutPrefix = '<TEXTFORMAT LEFTMARGIN="5" RIGHTMARGIN="5" LEADING="-2" EMBEDFONTS="0"><P ALIGN="CENTER">';
const plainFont = '<FONT SIZE="20" LETTERSPACING="0" KERNING="0" EMBEDFONTS="0">';
const raidRed = "<font color='#FF0000'>";
const templateFixture = {
  ENCOUNT_RAID_BOSS: (level, name, hp, maxHp, duration) =>
    `Lv ${level} ${name}\nHP ${hp} / ${maxHp}\nレイドボス逃亡まで あと ${duration}\nレイドボスの討伐にいますぐ向かいますか？`,
  EVENT_PAGE_CONFIRM_SUMMON_RAID_MESSAGE: (item, cost, owned, boss) =>
    '<FONT SIZE="20"></FONT>' + layoutPrefix + plainFont + item + "を " + raidRed + cost + "</font> 消費して\n"
    + boss + "を召喚しますか？\n" + item + "　所持数 " + owned + " -> " + raidRed + (owned - cost) + "</font></FONT></P></TEXTFORMAT>",
  WHALE_SKILL_ELEMENT_DESCRIPTION: "{0}属性のキャラから1人の攻撃力を変換し、敵単体に\nダメージを与える\n{1}属性の人数を多く編成するほど、発動率が上昇",
  WHALE_CRUISER_DEVELOP_DIALOG: "{0}を開発しますか？\n{1}所持数　{2}　→　{3}",
  WHALE_CRUISER_DEVELOP_COMPLETE_DIALOG: "{0}の開発が完了しました",
  EVENT_PAGE_CONFIRM_SWAN_BOAT_RACE_BET_MESSAGE: '<FONT SIZE="20">　<br /></FONT>' + layoutPrefix + plainFont
    + "{0}<br>「{1}」に {2} BETしますか？<br><br><br>{3}所持数 {4} -> {5}</P></TEXTFORMAT>",
  SHOP_POSSESSIONS_DIALOG: '<FONT SIZE="20">　<br /></FONT>' + layoutPrefix + '<FONT SIZE="20">'
    + "{0}を{1}消費して{2}を {3} 増加しますか？<br><br>{4} {5} -> {6}<br>{7}所持数 {8} -> {9}</P></TEXTFORMAT>",
  STORAGE_CHARA_STRENGTH_DIALOG_NUMBERCHANGE: '<FONT SIZE="20"></FONT>' + layoutPrefix + plainFont
    + "{0}を" + red + " {1} </font>個 合成に使用しますか？<br><br><br><br><br><br> {2} 所持数 　{3} -> " + red + "{4}</font></P></TEXTFORMAT>",
  GARDEN_SHOP_CONFIRM_MESSAGE: "{0}を購入しますか？",
  GARDEN_SHOP_REQUIRE_POINT: "必要{0}数:{1}",
  GARDEN_SHOP_POSSESSION_POINT: "所持{0}数:{1}",
  GARDEN_SHOP_CONFIRM_REQUIRE_SUGOUDE: "{0}(有償)所持数 {1} -> {2}\n{3}(無償)所持数 {4} -> {5}",
  BOX_GACHA_NOTICE_MESSAGE_75: name => "<FONT>※イベントガチャのラインナップは、通常BOXが10種、<br />　無限にリセット可能なEX BOXが1種となります。<br />"
    + "※イベントガチャは次のラインナップに進むとプレイに<br />　必要な『" + name + "』が多くなります。<br /></FONT>",
  GIGANTIC_PEST_LOG_JOIN_LINE_1: name => '<FONT SIZE="12">' + name + "が</FONT>",
  GIGANTIC_PEST_LOG_NUM_LINE_1: name => '<FONT SIZE="12">' + name + "が</FONT>",
  STAGE_LOG_ADD_GOLD: amount => "ゴールドを<font color='#FFFF00'>" + amount + "</font>獲得",
};

const StringUtil = {
  convertHtml(text,style) {
    const styles={default:style};
    const tags=[];
    let index=0;
    const converted=text.replace(/<\/?[A-Z][^>]*>/giu,tag => {
      if (/^<br\s*\/?>$/iu.test(tag)) return "\n";
      if (/^<\/font/iu.test(tag)) {
        const name=tags.pop();
        return name ? "</"+name+">" : "";
      }
      if (!/^<font/iu.test(tag)) return "";
      const color=/color\s*=\s*['"]([^'"]+)['"]/iu.exec(tag)?.[1];
      const name=color && "style_"+index++;
      tags.push(name);
      if (!name) return "";
      styles[name]={...style,fill:color};
      return "<"+name+">";
    });
    // The real converter wraps the text preceding the first color tag in <default>.
    const indent = /^ {3}(?=<font\b)/u.exec(text)?.[0];
    return {text:indent ? "<default>"+indent+"</default>"+converted.slice(indent.length) : converted,styles,hasHtmlTag:index>0};
  },
  makeHTMLTextColor(text,pattern) {
    return "<FONT COLOR='#FFFFFF'>"+text.replace(pattern,match=>"<FONT COLOR='#00FF00'>"+match+"</FONT>")+"</FONT>";
  },
  substitute(text,...args) { return text.replace(/\{(\d+)\}/gu,(_,index)=>args[index]); },
};
const PixiTextUtil = {
  calcWordWrap(value) { return value; },
  getMysetSortButtonText() { return {text:"迎撃",style:{fontSize:18}}; },
  textCentering() {},
};
context.PIXI = {Text:PixiText};
context.MultiStyleText = MultiStyleText;
context.root = {
  system:{NativeSound:{instance:{}}},
  masterdata:{MasterData},
  scenes:{SceneDialogMessage},
  scenedata:{SceneWorkRoom:{ItemListElement:class {}},SceneExchange:{ExchangeListElement:class {}}},
  ui:{layout:{Layouter,BasicListParameter:{}}},
  util:{StringUtil,PixiTextUtil},
  consts:{layouts:{header:"header",garden_insect_detail:"garden_insect_detail",garden_insect_popup:"garden_insect_popup",mini_game_kedama_game_select_character:"mini_game_kedama_game_select_character"},components:{header:{textPlayerName:"playerName"},garden_insect_detail:{type:"type"}}},
  TEXT:Object.assign(templateFixture,{SUPPORT_BY_HELP_USER:"{0}の援護部隊",FRIEND_REQUEST_ERROR_REQUESTED: name=>"既に"+name+"さんへ戦友申請済みです！"}),
};
context.root.TEXT.SUGOROKU_REWARD_ITEM_LIST_POPUP_TEXT = (first, second) =>
  "<font>" + first + "</font><font>" + second + "</font><br>プレゼントボックスをご確認ください";
const originalWrap = PixiTextUtil.calcWordWrap;
const originalPreset = PixiTextUtil.getMysetSortButtonText;
const { root: startup } = context;
startup.system.NativeSound.instance = null;
startup.resourcemanager = { ResourceURL: { hash: url => url } };
Object.defineProperty(startup.resourcemanager, "VoiceManager", { get() { throw Error("lazy initializer read"); } });
periodic();
assert.equal(ns.state.gameReady, true);
assert.equal(stopped, false);
class StartupVoiceManager { playHowl() {} }
startup.resourcemanager.VocieManagerForHowlerJs = StartupVoiceManager;
Object.assign(startup.scenes, { SceneMyPage: class {}, SceneWorkRoomBookVoice: class {} });
startup.scenedata.SceneMyPage = { MyPageCharacterUseBustup: class {}, MyPageNazuna: class {} };
context.PIXI.Graphics = class {};
const previousStartupMetrics = context.PIXI.TextMetrics;
context.PIXI.TextMetrics = { measureText() {} };
const originalVoicePlay = StartupVoiceManager.prototype.playHowl;
const installGachaScope = ns.api.installGachaScope;
ns.api.installGachaScope = () => { throw Error("simulated earlier general hook failure"); };
periodic();
assert.notEqual(StartupVoiceManager.prototype.playHowl, originalVoicePlay);
assert.equal(ns.state.voiceInstallStatus, "manager-hooked");
assert.equal(stopped, false);
ns.api.installGachaScope = installGachaScope;
periodic();
assert(stopped);

const defaultConfig = read("config.js");
assert.equal(ns.config.voiceSubtitles, true);
vm.runInContext(defaultConfig.replace("voiceSubtitles: true", "voiceSubtitles: false"), context, { filename: "config.js" });
assert.equal(ns.config.voiceSubtitles, false);
class DisabledVoiceManager { playHowl() {} }
startup.resourcemanager.VocieManagerForHowlerJs = DisabledVoiceManager;
const disabledVoicePlay = DisabledVoiceManager.prototype.playHowl;
stopped = false;
ns.api.start();
assert.equal(DisabledVoiceManager.prototype.playHowl, disabledVoicePlay);
assert.equal(ns.state.voiceInstallStatus, "disabled");
assert.equal(ns.state.gameReady, true);
assert(stopped);
vm.runInContext(defaultConfig, context, { filename: "config.js" });
startup.resourcemanager.VocieManagerForHowlerJs = StartupVoiceManager;
message("font-ready",{status:"loaded"});
context.PIXI.TextMetrics = previousStartupMetrics;
const source = "本作品はフィクションです。\n実在の人物、団体、事件などに一切関係ありません。";
const plain = new PixiText();
const converted = StringUtil.convertHtml(source,plain._style);
plain.text = converted.text;
assert.equal(plain.updateText(false),"本作为虚构作品。\n与现实中的人物、团体和事件无关。");
assert.equal(plain.drawnStyle.fontFamily,ns.api.chineseFont);
assert.equal(plain.drawnStyle.fontWeight,"700");
assert.equal(plain._style.fontFamily,"migmix1M");
const other = new PixiText(converted.text);
other.updateText(false);
assert.equal(other.drawnStyle.fontFamily,"migmix1M");
plain.text = "未収録の説明";
plain.updateText(false);
assert.equal(plain.drawnStyle.fontFamily,"migmix1M");

const decorated = StringUtil.convertHtml(richSource,textStyle());
const saleMessage = (name, count, owned) => '<FONT SIZE="20"></FONT>' +
  '<TEXTFORMAT LEFTMARGIN="5" RIGHTMARGIN="5" LEADING="-2" EMBEDFONTS="0"><P ALIGN="CENTER">' +
  '<FONT SIZE="20" LETTERSPACING="0" KERNING="0" EMBEDFONTS="0">' +
  `${name}を<font color='#ff0000'> ${count} </font>個 売却しますか？<br><br><br><br><br>` +
  ` ${name} 所持数 　${owned} -> <font color='#ff0000'>${owned - count}</font></P></TEXTFORMAT>`;
for (const [name, displayedName, count, owned] of [
  ["首飾りオキタエール(銀)", "项链强化灵（银）", 1, 346],
  ["未収録素材", "未収録素材", 99, 12000],
]) {
  const dialog = StringUtil.convertHtml(saleMessage(name, count, owned), textStyle());
  assert.equal(dialog.text, `确定出售「${displayedName}」<style_0> ${count} </style_0> 个吗？\n\n\n ` +
    `${displayedName}持有数量 ${owned} → <style_1>${owned - count}</style_1>`);
  assert.equal(dialog.styles.default.fontFamily, ns.api.chineseFont);
  assert.equal(dialog.styles.style_0.fill, "#ff0000");
  assert.equal(dialog.styles.style_1.fill, "#ff0000");
}
const ownStyles = {default:{fontFamily:"migmix1M"},style_0:{fontFamily:"migmix1M",fill:"gold"}};
const rich = new MultiStyleText(decorated.text,ownStyles);
await Promise.resolve();
assert.equal(rich.updateText(false),"<style_0>奖励</style_0>");
assert.equal(rich.drawnFont,ns.api.chineseFont);
assert.equal(rich.drawnTagFont,ns.api.chineseFont);
assert.equal(rich.textStyles.style_0.fill,"gold");
const unrelatedRich = new MultiStyleText(decorated.text,ownStyles);
unrelatedRich.updateText(false);
assert.equal(unrelatedRich.drawnFont,"migmix1M");
assert.notEqual(PixiTextUtil.calcWordWrap,originalWrap);
assert.notEqual(PixiTextUtil.getMysetSortButtonText,originalPreset);
const copy = PixiTextUtil.getMysetSortButtonText(0,"のコピー");
assert.equal(copy.text,"复制 迎撃");
assert.equal(ns.getMeta(copy).literal,true);
const layouter = new Layouter();
const protectedName = layouter.getText("playerName");
assert.equal(ns.getMeta(protectedName).literal,true);
const beforeInstall = SceneDialogMessage.prototype.onLayouterComplete;
ns.api.installShopConfirmations(context.root);
ns.api.installClaimText(context.root);
assert.equal(SceneDialogMessage.prototype.onLayouterComplete,beforeInstall);
function rewardDialog(message) {
  const field = Object.assign(new PixiText(), {name:"message",x:40,y:80});
  const button = {name:"okButton"};
  const prizeIcon = {name:"prizeIcon"};
  const children = [button,field,prizeIcon];
  field.destroy = () => children.splice(children.indexOf(field),1);
  const dialog = Object.assign(new SceneDialogMessage(), {
    message,
    _layouter:{
      getContainer:() => ({width:300,height:145}),
      getText:() => field,
      getChildIndex:(child) => children.indexOf(child),
      addChildAt:(child,index) => children.splice(index,0,child),
    },
  });
  return {dialog,field,children,button,prizeIcon};
}
function rouletteMessage(reward) {
  return ["おめでとうございます",reward,"が当選いたしました","当選アイテムとGOGOルーレットプレイ報酬は",
    "プレゼントボックスからお受取りください"].join("\n");
}
data.MasterItemList = {DataList:[{strName:"華霊石",ItemCategoryID:3},{strName:"オモイデ種",ItemCategoryID:3},
  {strName:"コダイバナの技花（虹）",ItemCategoryID:3}]};
context.root.net = {constant:{Common:{ITEM_CATEGORY_ID_CHARACTER:1,ITEM_CATEGORY_ID_EQUIPMENT:2}}};
const rouletteCopy = reward => ["恭喜抽中！",reward,"中奖道具已发至礼物箱。","GOGO 轮盘参与奖励","也请到礼物箱领取。"].join("\n");
for (const [reward,localized] of [
  ["オモイデ種 × 1000","回忆种子 × 1000"],
  ["華霊石 × 1","华灵石 × 1"],
  ["コダイバナの技花（虹） × 1","古代花的技花（虹） × 1"],
  ["未収録の装備 × 1","未収録の装備 × 1"],
]) {
  const original = rouletteMessage(reward);
  const {dialog,field,children,button,prizeIcon} = rewardDialog(original);
  const label = dialog.onLayouterComplete();
  assert.equal(label,field);
  assert.deepEqual(children,[button,label,prizeIcon]);
  assert.equal(label.updateText(false),rouletteCopy(localized));
  assert.equal(label.drawnStyle.fontFamily,ns.api.chineseFont);
  assert.equal(dialog.message,original);
  assert.equal(ns.state.activeRichReward,undefined);
}
const taggedReward = "『試験任務』\nのクリア報酬として\n華霊石を<font color='#ff0000'>1000</font>個獲得しました\nプレゼントボックスよりお受け取りください";
const taggedLabel = rewardDialog(taggedReward).dialog.onLayouterComplete();
assert(taggedLabel instanceof MultiStyleText);
assert.equal(taggedLabel.textStyles.default.fontFamily,ns.api.chineseFont);
assert.equal(taggedLabel.textStyles.style_0.fontFamily,ns.api.chineseFont);
assert.match(ns.api.stripTags(taggedLabel.text),/华灵石 × 1000/u);
const unchanged = rewardDialog("未翻訳の本文");
assert.equal(unchanged.dialog.onLayouterComplete(),unchanged.field);
assert.equal(unchanged.field.text,"未翻訳の本文");
const failingDialog = rewardDialog(taggedReward).dialog;
failingDialog._layouter.addChildAt = () => { throw new Error("renderer failed"); };
const previousReward = {source:"outer",output:"outer"};
ns.state.activeRichReward = previousReward;
assert.throws(() => failingDialog.onLayouterComplete(),/renderer failed/u);
assert.equal(ns.state.activeRichReward,previousReward);
ns.state.activeRichReward = undefined;
delete data.MasterItemList;
delete context.root.net;
const exactUserValue = "無効化";
assert.equal(StringUtil.substitute(context.root.TEXT.SUPPORT_BY_HELP_USER,exactUserValue),exactUserValue+"的支援部队");
assert.equal(context.root.TEXT.FRIEND_REQUEST_ERROR_REQUESTED(exactUserValue),"已经向"+exactUserValue+"发送过战友申请！");

const substitute = (id, ...args) => StringUtil.substitute(templateFixture[id], ...args);
for (const [duration, localized] of [["02時間00分00秒", "02小时00分00秒"], ["00時間07分09秒", "00小时07分09秒"]]) {
  assert.equal(templateFixture.ENCOUNT_RAID_BOSS(90, "シハツクリサリス", "2,237,236", "2,237,236", duration),
    `Lv 90 シハツクリサリス\nHP 2,237,236 / 2,237,236\n距离突袭首领逃走还剩 ${localized}\n现在前往讨伐突袭首领吗？`);
}
const flowerGem = "華霊石";
assert.match(substitute("WHALE_SKILL_ELEMENT_DESCRIPTION", "斬", "斬"), /1 名 斩 属性角色/u);
assert.equal(substitute("WHALE_CRUISER_DEVELOP_DIALOG", "マンタ艇", "ゴールド", "196239172", "195989172"),
  "要开发蝠鲼艇吗？\n金币持有量　196239172 → 195989172");
assert.equal(substitute("WHALE_CRUISER_DEVELOP_DIALOG", "マンタ艇【防御型】", "未収録素材", "12", "5"),
  "要开发蝠鲼艇【防御型】吗？\n未収録素材持有量　12 → 5");
assert.equal(substitute("WHALE_CRUISER_DEVELOP_COMPLETE_DIALOG", "マンタ艇【防御型】"), "蝠鲼艇【防御型】开发完成");
assert.equal(ns.api.translateWhaleText("クジラ艇の防御力が10%、防御時のダメージ軽減率が1%上昇　"),
  "鲸鱼艇防御力提升10%，防御时减伤率提高1%。");
assert.equal(ns.api.translateWhaleText("※他アビリティとの組み合わせで軽減率は最大+20%まで上昇"),
  "※与其他能力叠加时，减伤率增幅上限为+20%。");
const stored = substitute("STORAGE_CHARA_STRENGTH_DIALOG_NUMBERCHANGE", flowerGem, 1, flowerGem, 10, 9);
assert.match(stored, /要用「华灵石」/u);
assert.equal((stored.match(/<br>/gu) ?? []).length, 6);
const protectedItem = "スゴウデ庭師への依頼状";
ns.api.otherEntityText.add(protectedItem);
assert.match(substitute("STORAGE_CHARA_STRENGTH_DIALOG_NUMBERCHANGE", protectedItem, 1, protectedItem, 10, 9), /「スゴウデ庭師への依頼状」/u);
ns.api.otherEntityText.delete(protectedItem);
ns.api.otherEntityText.add(flowerGem);
assert.match(StringUtil.substitute(" " + templateFixture.SHOP_POSSESSIONS_DIALOG,
  flowerGem, red + "3</font>", "装備所持枠", 5, "装備所持枠", 200, 205, flowerGem, 19, 16), /要消耗华灵石/u);
ns.api.otherEntityText.delete(flowerGem);
ns.api.untranslatedSkinText.add(ns.api.skinTextKey(flowerGem));
assert.match(substitute("STORAGE_CHARA_STRENGTH_DIALOG_NUMBERCHANGE", flowerGem, 1, flowerGem, 10, 9), /「華霊石」/u);
ns.api.untranslatedSkinText.delete(ns.api.skinTextKey(flowerGem));
assert.deepEqual(
  [...ns.api.splitRichMessageRows("<default> 　\n要消耗华灵石 </default><style_0>100</style_0><default> 个</default>")],
  ["<default>要消耗华灵石 </default><style_0>100</style_0><default> 个</default>"]
);
const horse = "華霊石$&{2}";
const wanted = red + "3</font>";
const bet = substitute("EVENT_PAGE_CONFIRM_SWAN_BOAT_RACE_BET_MESSAGE", "", horse, wanted, red + flowerGem + "</font>", 12, 9);
assert.match(bet, /「華霊石\$&\{2\}」/u);
assert(bet.includes(wanted));
assert(bet.includes(red + "华灵石</font>"));
assert.equal(ns.api.isTemplateOutput(bet), true);
assert.equal(StringUtil.convertHtml(bet, textStyle()).styles.default.fontFamily, ns.api.chineseFont);
const capacity = StringUtil.substitute(" " + templateFixture.SHOP_POSSESSIONS_DIALOG,
  flowerGem, wanted, "装備所持枠", 5, "装備所持枠", 200, 205, flowerGem, 19, 16);
assert.match(capacity, /^ <FONT.*要消耗华灵石 .*扩充装备容量 5 格/u);
assert.match(capacity, /装备容量 200 → 205<br>华灵石 持有量 19 → 16/u);

const gardener = "スゴウデ庭師への依頼状";
assert.equal(substitute("GARDEN_SHOP_REQUIRE_POINT", gardener, 2), "所需巧匠园丁委托书：2");
assert.equal(substitute("GARDEN_SHOP_POSSESSION_POINT", gardener, 5), "巧匠园丁委托书持有量：5");
const confirmation = "<font color='#000000'>" + substitute("GARDEN_SHOP_CONFIRM_MESSAGE", gardener)
  + "\n" + substitute("GARDEN_SHOP_REQUIRE_POINT", gardener, 2) + "\n" + gardener + "所持数 5 -> 3</font>\n"
  + red + substitute("GARDEN_SHOP_CONFIRM_REQUIRE_SUGOUDE", gardener, 1, 1, gardener, 4, 2) + "</font>";
const localConfirmation = ns.api.translateGardenConfirmation(confirmation);
assert.match(localConfirmation, /购买.*巧匠园丁委托书.*\n所需巧匠园丁委托书：2\n巧匠园丁委托书 持有量 5 → 3/u);
assert.match(localConfirmation, /付费巧匠园丁委托书 持有量 1 → 1\n免费巧匠园丁委托书 持有量 4 → 2/u);
assert.equal(ns.api.translateGardenConfirmation("<font color='#000000'>道具不足\n所需道具：2</font>"), undefined);

const insect = new Layouter();
insect._layoutName = "garden_insect_detail";
const species = insect.getText("type");
assert.equal(ns.getMeta(species).scope.translate("ガ"), "蛾");
assert.equal(ns.getMeta(species).scope.translate("カ"), "蚊");
assert.equal(ns.api.transform("ガ"), "ガ");
assert.equal(ns.api.transform("カ"), "カ");
for (const [field, source, expected] of [
  ["name", "ヨワ虫", catalog.ui.scopedEntries.insectBookName["ヨワ虫"]],
  ["area", "ブロッサムヒル", "茂盛之丘"],
  ["informationText", "スプリングガーデンでもっとも弱い害虫。\nよく新米花騎士の訓練相手にされている。",
    catalog.ui.scopedEntries.insectBookDescription["スプリングガーデンでもっとも弱い害虫。\nよく新米花騎士の訓練相手にされている。"]],
]) {
  assert.ok(expected && expected !== source);
  assert.equal(ns.getMeta(insect.getText(field)).scope.translate(source), expected);
}
assert.equal(ns.getMeta(Object.assign(new Layouter(), { _layoutName: "garden_insect_detail" }).getText("ruby")).scope, undefined);
const insectPopup = Object.assign(new Layouter(), { _layoutName: "garden_insect_popup" });
for (const key of ["NameText", "DummyText"]) {
  assert.equal(ns.getMeta(insectPopup.getText(key)).scope.translate("ヨワ虫"), catalog.ui.scopedEntries.insectBookName["ヨワ虫"]);
  assert.equal(ns.getMeta(insectPopup.getText(key)).scope.minFontSize, 8);
}
const kedama = Object.assign(new Layouter(), { _layoutName: "mini_game_kedama_game_select_character" });
assert.equal(ns.getMeta(kedama.getText("characterNameText")).scope.translate("ブロス"), "布洛丝");
assert.equal(ns.api.transform("ブロス"), "ブロス");
assert.equal(ns.api.transform("(あと10ターン)"), "（剩余 10 回合）");
assert.equal(ns.api.transform("4 マス進めます"), "可前进 4 格");
assert.equal(ns.api.transform("エリア 11"), "区域 11");
assert.equal(ns.api.transform("お正月大入りシート2"), "新春豪华奖励卡 2");
assert.equal(ns.api.transform("獲得した累計「未収録投票券7」:"), "累计获得「未収録投票券7」：");
assert.equal(ns.api.transform("※獲得したトークン3は所持数に追加されます\n※トークン3の払い戻し数には、\n供託されたトークン3の未使用分も含まれます"),
  "※获得的「トークン3」将计入持有量。\n※返还的「トークン3」包含预存的「トークン3」中尚未使用的部分。");
assert.equal(ns.api.transform("WINボーナス！"), "获胜奖励！");
assert.equal(context.root.TEXT.SUGOROKU_REWARD_ITEM_LIST_POPUP_TEXT(
  "華霊石を 15 獲得しました<br/>未知の道具を 1,200 獲得しました<br/>", "未知の形式<br/>"),
  "<font>获得「华灵石」 × 15<br/>获得「未知の道具」 × 1,200<br/></font><font>未知の形式<br/></font><br>请前往礼物箱查看。");


for (const [original, expected] of [
  ["<font color='0xFF0000'>原因：選択できる素材が1つもありません</font>", "连 1 个可选素材都没有"],
  [red + "※+8以上の装備が含まれています</font>", "强化至 +8 或更高的装备"],
  ["スタミナ　13　->　" + red + "5</font>", "体力　13　→　"],
  ["探索回数　1　->　" + red + "5</font>", "探索次数　1　→　"],
  ["スキップチケット　3　->　" + red + "1</font>", "扫荡券　3　→　"],
  ["賭けた華霊石の数：" + red + "2</font>個\n華霊石の払い戻し数：" + red + "5</font>個", "「华灵石」返还量："],
  ["華霊石所持数4 -> " + red + "2</font>", "华灵石 持有量 4 → "],
  ["華霊石必要供託数 " + red + "2</font>", "华灵石 所需押注量 "],
  ["次戦に進むには、再度華霊石を" + red + "2</font>個賭ける必要があります。\n\n"
    + "また、次戦の華霊石の賭け数に対する勝利時の払い戻し\n倍率は" + red + "2.5倍</font>になります。\n\n"
    + "なお、次戦に敗北した場合はこれまでの\n勝ち分の華霊石をすべて失います。", "若下一局获胜，返还的「华灵石」为"],
]) {
  const translated = ns.api.translateRichSource(original);
  assert(translated.includes(expected), translated);
  assert(ns.api.sameTags(translated, original));
  assert.equal(ns.api.numbers(translated), ns.api.numbers(original));
}
const raidTicket = "大物害虫の手配書";
const summonRaid = (item, cost, owned) => templateFixture.EVENT_PAGE_CONFIRM_SUMMON_RAID_MESSAGE(item, cost, owned, "レイドボス");
ns.api.otherEntityText.add(raidTicket);
const raidSource = summonRaid(raidTicket, 35, 117);
const raidMessage = StringUtil.convertHtml(raidSource, textStyle());
assert.equal(ns.api.stripTags(raidMessage.text), "消耗大型害虫通缉令 × 35，\n要召唤突袭首领吗？\n大型害虫通缉令 持有量 117 → 82");
assert.equal(raidMessage.styles.default.fontFamily, ns.api.chineseFont);
assert.equal(raidMessage.styles.style_0.fill, "#FF0000");
assert.equal(raidMessage.styles.style_1.fill, "#FF0000");
ns.api.otherEntityText.delete(raidTicket);
const unknownRaidItem = "未収録の素材";
assert.equal(ns.api.stripTags(ns.api.translateRichSource(summonRaid(unknownRaidItem, 40, 12))),
  "消耗未収録の素材 × 40，\n要召唤突袭首领吗？\n未収録の素材 持有量 12 → -28");

const box = templateFixture.BOX_GACHA_NOTICE_MESSAGE_75(gardener);
assert.match(box, /10 种普通奖池.*1 种可无限重置/u);
assert.match(box, /「巧匠园丁委托书」数量会增加/u);
assert.match(templateFixture.BOX_GACHA_NOTICE_MESSAGE_75("未収録の品"), /「未収録の品」/u);
assert.equal(templateFixture.GIGANTIC_PEST_LOG_JOIN_LINE_1("が"), '<FONT SIZE="12">が</FONT>');
assert.equal(templateFixture.GIGANTIC_PEST_LOG_NUM_LINE_1(flowerGem), '<FONT SIZE="12">華霊石</FONT>');
assert.equal(templateFixture.STAGE_LOG_ADD_GOLD(123), "获得金币 <font color='#FFFF00'>123</font>");
// Exercise the original-gacha path without changing the active in-game selection.
const gachaMode = ns.state.gachaTextMode;
ns.state.gachaTextMode = () => "original";
assert.match(substitute("GARDEN_SHOP_REQUIRE_POINT", gardener, 2), /^必要/u);
assert.match(templateFixture.BOX_GACHA_NOTICE_MESSAGE_75(gardener), /イベントガチャ/u);
assert.equal(ns.api.translateRichSource(raidSource), raidSource);
assert.equal(ns.api.translateRichSource("スタミナ　13　->　" + red + "5</font>"), "スタミナ　13　->　" + red + "5</font>");
ns.state.gachaTextMode = gachaMode;

const goldSuffix = '</FONT></P></TEXTFORMAT>';
const pestPrefix = '<FONT SIZE="12"></FONT><TEXTFORMAT LEFTMARGIN="5" RIGHTMARGIN="5" LEADING="-2" EMBEDFONTS="0">';
const yellow = '<FONT SIZE="12" LETTERSPACING="0" KERNING="0" COLOR="#FFFF00">';
assert.equal(ns.api.translateRichSource(pestPrefix + yellow + "3匹</FONT>討伐!</P></TEXTFORMAT>"),
  pestPrefix + "击败了 " + yellow + "3</FONT> 只！</P></TEXTFORMAT>");
const redCount = '<FONT SIZE="20" LETTERSPACING="0" KERNING="0"  COLOR="#ff0000" >';
const summon = '<FONT SIZE="20"></FONT>' + layoutPrefix + plainFont + "「華霊石」を「" + redCount + "4</FONT>」消費して<br>"
  + "進化・開花を召喚しますか？<br><br><br><br>「華霊石」所持数 10 -> " + redCount + "6</FONT><br><br>" + goldSuffix;
const localSummon = ns.api.translateRichSource(summon);
assert(localSummon.includes("消耗 " + redCount + "4</FONT> 个「华灵石」，<br>召唤「"));
assert(localSummon.includes("「华灵石」持有量 10 → " + redCount + "6</FONT>"));
assert(ns.api.sameTags(summon, localSummon));
const noMaterial = "選択できる素材がありません\n<font color='0xFF0000'>原因：選択できる素材が1つもありません</font>";
assert.match(ns.api.translateRichSource(noMaterial), /^没有可选素材。\n<font color='0xFF0000'>原因：连 1 个可选素材都没有。/u);
const refineWarning = red + "※+8以上の装備が含まれています</font>";
const refine = layoutPrefix + plainFont.replace('SIZE="20"', 'SIZE="16"')
  + "華霊石を " + red + "4</font> 使用して、華霊石を " + red + "1</font> 精製しますか？<br>"
  + "華霊石に精製した装備はうしなわれます<br>" + refineWarning
  + '<br><font size="14">※1度に大量の精製を行うと、完了まで時間がかかる場合があります    </font>'
  + "<br><br><br><br><br>華霊石所持数 12 -> " + red + "8</font></P></TEXTFORMAT>";
const localizedRefine = ns.api.translateRichSource(refine);
assert.match(localizedRefine, /<font color='#ff0000'>※所选素材中含有强化至 \+8 或更高的装备。<\/font>/u);
assert(ns.api.sameTags(refine, localizedRefine));

const master = new MasterData();
assert.equal(ns.state.entityReady,false);
master.SetMasterData();
assert.equal(ns.state.entityReady,true);
assert.equal(ns.state.skinReady,false);
master.setLoginMasterData();
assert.equal(ns.state.skinReady,true);
assert.equal(ns.api.translateBattleSkillDescription("無効化"),"伤害免疫");

function nativeHalfWidthLength(text) {
  return [...text].reduce((length, char) => {
    const code = char.charCodeAt(0);
    return length + (code < 0x7f || (code > 0xff61 && code < 0xff9f) ? 1 : char.length * 2);
  }, 0);
}
function nativeResize(field, baseY) {
  const length = Math.ceil(nativeHalfWidthLength(field.text) / 2);
  if (length <= 10 || field.style.fontSize === 15) {
    field.style.fontSize = length <= 10 ? 15 : 25 - length;
    field.y = baseY + 15 - field.style.fontSize;
  }
}
class SkillLayout extends Layouter {
  constructor(name) {
    super();
    this._layoutName = name;
    this.title = Object.assign(new PixiText("",{...textStyle(),fontSize:15,lineHeight:19,textBaseline:"middle"}),
      {y:6,scale:{x:1,y:1}});
    this.rate = Object.assign(new PixiText("Lv.5/5 発動率30%",{...textStyle(),fontSize:15,lineHeight:19,textBaseline:"middle"}),
      {x:535,y:6,anchor:{x:1}});
  }
  getText(name) { return name === "SkillsName" ? this.title : this.rate; }
}
class KnightDetail {
  constructor() { this.layouter = new SkillLayout("knight_detail_ref"); this._skillNamePositionY = 6; }
  getText(name) { return this.layouter.getText(name); }
  setResizeSkillName(name) { nativeResize(this.getText(name),this._skillNamePositionY); }
}
class KnightSkillPopUp {
  constructor() { this._layouter = new SkillLayout("knight_skill_mouse_over"); this._skillNamePositionY = 6; }
  setText(name,text) {
    const field = this._layouter.getText(name);
    if (name === "SkillsName") nativeResize(field,this._skillNamePositionY);
    field.text = text;
  }
}
const metric = {
  measureText(text,style) {
    return {maxLineWidth:nativeHalfWidthLength(text) * style.fontSize / 2,height:style.lineHeight || style.fontSize};
  },
};
context.PIXI.TextMetrics = metric;
const components = {SkillsName:"SkillsName",SkillsRate:"SkillsRate"};
const skillGame = {
  util:{Util:{GetCharLengthHalfCharacter:nativeHalfWidthLength}},
  scenedata:{SceneKnight:{KnightDetail,KnightSkillPopUp}},
  ui:{layout:{Layouter:SkillLayout}},
  consts:{
    layouts:{knight_detail_ref:"knight_detail_ref",knight_skill_mouse_over:"knight_skill_mouse_over"},
    components:{knight_detail_ref:components,knight_skill_mouse_over:components},
  },
};
ns.api.installLayouter(skillGame);
ns.api.installBattleSkillText(skillGame);
const detail = new KnightDetail();
const popup = new KnightSkillPopUp();
const extraLongLocal = "星光照耀的超长技能名称守护全体队员";
ns.state.catalog.character.entries["テスト用の長い技名"] = extraLongLocal;
for (const [source,expected,size] of [
  ["氷術・ネレイスドルフィン","冰术·海仙女之海豚",15],
  ["テスト用の長い技名",extraLongLocal,11],
  ["オータムナイトアート","秋夜艺术",15],
  ["未翻訳のとても長いテスト用技名","未翻訳のとても長いテスト用技名",10],
  ["テスト用の長い技名",extraLongLocal,11],
  ["氷術・ネレイスドルフィン","冰术·海仙女之海豚",15],
]) {
  detail.getText("SkillsName").text = source;
  detail.setResizeSkillName("SkillsName");
  popup.setText("SkillsName",source);
  for (const layout of [detail.layouter,popup._layouter]) {
    const title = layout.getText("SkillsName");
    const rate = layout.getText("SkillsRate");
    assert.equal(title.updateText(false),expected);
    assert.equal(title.text,source);
    assert.equal(title.style.fontSize,size);
    assert.equal(title.drawnStyle.fontSize,size);
    assert.equal(title.y,6+15-size);
    assert.equal(title.drawnStyle.textBaseline,rate.drawnStyle?.textBaseline ?? rate.style.textBaseline);
    assert.deepEqual(Array.from(ns.getMeta(title).skill.bounds),[150,24,true]);
    const measured = metric.measureText(expected,title.drawnStyle);
    assert(measured.maxLineWidth * title.scale.x <= 150 && measured.height <= 24);
    if (expected === extraLongLocal) assert(title.scale.x < 1);
    else assert.equal(title.scale.x,1);
    rate.updateText(false);
    assert.equal(rate.drawnStyle.textBaseline,"middle");
    assert.deepEqual(Array.from(ns.getMeta(rate).bounds),[140,20,true]);
    assert.deepEqual([rate.x,rate.y,rate.anchor.x],[535,6,1]);
  }
}
delete ns.state.catalog.character.entries["テスト用の長い技名"];
const originalJuzudama = parse(catalogRoot+"characters/juzudama.json");
const [thresholdSource,threshold] = originalJuzudama.abilities.find(([key]) => key.includes("30%未満"));
assert.equal(threshold,"[【5人】] 队员因敌方攻击而使HP低于【30%】时，立即恢复【100%】HP（每场战斗【3次】）。");
assert.equal(ns.state.catalog.richEntries.get(ns.api.abilityKey(thresholdSource))[0],threshold);
assert.equal(ns.api.numbers(thresholdSource),ns.api.numbers(threshold));
const hpTitle = "HPが低いほど";
assert.equal(new PixiText(hpTitle).updateText(false),"HP越低");
for (const [source,localized] of [
  ["現在HPが低いほど効果が上昇する\n※このアビリティは「余剰回復率」に応じて上限が変動する","当前HP越低，效果越强。\n※该能力的上限会随溢出回复率变化。"],
  ["現在HPが低いほど効果が上昇する\n※このアビリティは「余剰回復率」の影響を受けない","当前HP越低，效果越强。\n※该能力不受溢出回复率影响。"],
]) {
  assert.equal(ns.api.transform(source),localized);
  for (const text of [source,source.replace("\n","<br>")]) {
    const style = textStyle();
    const field = new MultiStyleText(text,{default:style});
    assert.equal(field.updateText(false),localized);
    assert.equal(field.drawnFont,ns.api.chineseFont);
    assert.equal(ns.state.catalog.richEntries.get(ns.api.abilityKey(text))[1],474);
  }
}
const valentineAbility = "[5人][<id1>参戦</id1>]自身の<id2>HPが低いほど</id2><id3>スキルダメージ</id3>上昇:最大60%";
const valentineStyles = {default:textStyle(),id1:{fill:"green"},id2:{fill:"red"},id3:{fill:"blue"}};
const valentineLabel = new MultiStyleText(valentineAbility,valentineStyles);
assert.match(valentineLabel.updateText(false),/<id2>HP越低<\/id2>，<id3>技能伤害<\/id3>/u);
assert.equal(valentineLabel.textStyles.id2.fill,"red");

let nativePartyWraps=0;
const partyTextUtil={calcWordWrap(field) { nativePartyWraps++; field.text=field.text.replace(/\n/gu," "); }};
const abilityFields={AbilityDetailText:"AbilityDetailText"};
class AbilityLayout {
  constructor() {
    this._layoutName="knight_party_detail_ability_item";
    this.fields=new Map();
  }
  getText(name) {
    if (!this.fields.has(name)) this.fields.set(name,Object.assign(new PixiText(),{children:[]}));
    return this.fields.get(name);
  }
}
class PartyAbilityBase {
  constructor() { this._layouter=new AbilityLayout(); }
  build(name,source) {
    const field=this._layouter.getText(name);
    field.text=source;
    partyTextUtil.calcWordWrap(field);
    assert(field.text.split("\n").length<3,"native resize loop would repeat");
    const html=StringUtil.makeHTMLTextColor(field.text,/[0-9]+%/gu,16);
    const result=StringUtil.convertHtml(html,field.style);
    return new MultiStyleText(result.text,result.styles);
  }
  getMultiStyleText(source) { return this.build("AbilityDetailText",source); }
  setText(name,source) { this._layouter.getText(name).children=[this.build(name,source)]; }
  onClickQuestionButton() { this.setText("AbilityDetailText",this.source); }
  createAbilityIconList(source) {
    const label=new MultiStyleText(source,{default:textStyle()});
    label.updateText(false);
    return label;
  }
}
class PartyCharacterAbility extends PartyAbilityBase {}
class PartyEquipmentAbility extends PartyAbilityBase {}
class PartyFlowerMemoryAbility extends PartyAbilityBase {}
class EquipSetEffectPopup2v2 {
  constructor(source, tagged = source, styles = {default:textStyle()}) {
    this.source=source;
    this.tagged=tagged;
    this.styles=styles;
    this._layouter=new AbilityLayout();
    for (const name of ["SuffixText1","SuffixText2"]) this._layouter.getText(name).width=20;
  }
  spriteSheetComplete() {
    this._frame={x:0,children:[{originalText:this.source,x:30,multiStyleText:new MultiStyleText(this.tagged,this.styles)}]};
  }
}
const partyGame={
  scenedata:{
    SceneWorkRoom:{ItemListElement:class {}},
    SceneExchange:{ExchangeListElement:class {}},
    SceneKnight:{KnightPartyDetailAbilityListItemBase:PartyAbilityBase,KnightPartyDetailAbilityListItem:PartyCharacterAbility,
      KnightPartyDetailEquipSetEffectListItem:PartyEquipmentAbility,KnightPartyDetailFMAbilityListItem:PartyFlowerMemoryAbility},
    EquipSetEffectPopup2v2,
  },
  util:{PixiTextUtil:partyTextUtil},
  ui:{layout:{Layouter:AbilityLayout}},
  consts:{
    layouts:{knight_party_detail_ability_item:"knight_party_detail_ability_item"},
    components:{knight_party_detail_ability_item:abilityFields,equip_set_effect_popup_v2:{SuffixText1:"SuffixText1",SuffixText2:"SuffixText2"}},
  },
};
ns.api.installItemTextLayout(partyGame);
ns.api.installLayouter(partyGame);
ns.api.installBattleSkillText(partyGame);
const fmSource="※アビリティによって追加された属性は対象外";
const equipmentSource="スキルダメージ上昇:35%";
for (const [type,source,copy] of [
  [PartyCharacterAbility,"[5人][【参戦】]自身の【HPが低いほど】【スキルダメージ】上昇:最大60%","[5人][参战] 自身HP越低，技能伤害提升越多，最多提升60%。"],
  [PartyEquipmentAbility,equipmentSource,"技能伤害提升 35%"],
  [PartyFlowerMemoryAbility,fmSource,"※能力附加的属性不计。"],
  [PartyFlowerMemoryAbility,"※3体なら4%、2体なら8%、1体なら12%上昇","※3 个敌人时提升 4%，2 个时提升 8%，1 个时提升 12%。"],
]) {
  const row=new type();
  row.source=source;
  const first=row.getMultiStyleText(source);
  row.setText("AbilityDetailText",source);
  row.onClickQuestionButton();
  const field=row._layouter.getText("AbilityDetailText");
  assert.deepEqual(Array.from(ns.getMeta(field).bounds),[590,50]);
  for (const label of [first,...field.children]) {
    assert.equal(ns.api.stripTags(label.text),copy);
    assert.equal(ns.api.stripTags(label.updateText(false)),copy);
    assert.equal(label.textStyles.default.fontFamily,ns.api.chineseFont);
    assert.equal(ns.getMeta(label).richWrapWidth,586);
    assert(label.width<=590 && label.height<=50);
    if (copy.includes("%")) assert(Object.values(label.textStyles).some(style=>style.fill==="#00FF00"));
  }
}
assert.equal(nativePartyWraps,0);
const protectedPartyRow=new PartyCharacterAbility();
protectedPartyRow._userCharacterData={Master:{Nickname:"未収録テスト花騎士"}};
ns.api.otherEntityText.add(protectedPartyRow._userCharacterData.Master.Nickname);
const protectedAbility=protectedPartyRow.getMultiStyleText(equipmentSource);
assert.equal(ns.api.stripTags(protectedAbility.text),equipmentSource);
assert.equal(protectedAbility.textStyles.default.fontFamily,"migmix1M");
const sharedAbility="[5人][【参戦】]自身の【HPが低いほど】【スキルダメージ】上昇:最大60%";
const protectedSummary=protectedPartyRow.createAbilityIconList(sharedAbility);
assert.equal(protectedSummary.updateText(false),sharedAbility);
assert.equal(protectedSummary.drawnFont,"migmix1M");
const knownLabel="★6 已收录测试花骑士";
protectedPartyRow._userCharacterData.Master.getDressNameAndRealityText=()=>knownLabel;
ns.api.characterNames.set(knownLabel,"已收录测试花骑士");
assert.equal(protectedPartyRow.createAbilityIconList(sharedAbility).drawnFont,ns.api.chineseFont);
ns.api.characterNames.delete(knownLabel);
ns.api.otherEntityText.delete(protectedPartyRow._userCharacterData.Master.Nickname);
const nativeMode=ns.state.gachaTextMode;
ns.state.gachaTextMode=()=> "original";
assert.equal(ns.api.stripTags(new PartyEquipmentAbility().getMultiStyleText(equipmentSource).text),equipmentSource);
ns.state.gachaTextMode=nativeMode;
assert.equal(nativePartyWraps,2);
const setPopup=new EquipSetEffectPopup2v2(equipmentSource);
setPopup.spriteSheetComplete();
const setLabel=setPopup._frame.children[0].multiStyleText;
assert.equal(ns.api.stripTags(setLabel.updateText(false)),"技能伤害提升 35%");
assert.equal(setLabel.drawnFont,ns.api.chineseFont);
assert.equal(setLabel.textStyles.default.fontFamily,ns.api.chineseFont);
assert.equal(setLabel.textStyles.setEffect.fill,"#00FF00");
assert(setPopup._layouter.getText("SuffixText1").x>=30+setLabel.width);
const powerSetPopup=new EquipSetEffectPopup2v2("　　HPを維持可能:最大HPの300%まで ",
  "　　<id93>HPを維持可能</id93>:最大HPの<other>300%</other>まで ",
  {default:textStyle(),id93:{fill:"#00b0f0"},other:{fill:"#00FF00"}});
powerSetPopup.spriteSheetComplete();
const powerSetLabel=powerSetPopup._frame.children[0].multiStyleText;
assert.equal(powerSetLabel.updateText(false),"　　<id93>HP维持上限</id93>为最大 HP 的 <other>300%</other>");
assert.equal(powerSetLabel.textStyles.default.fontFamily,ns.api.chineseFont);
assert.equal(powerSetLabel.textStyles.id93.fill,"#00b0f0");
assert.equal(powerSetLabel.textStyles.other.fill,"#00FF00");
assert(powerSetPopup._layouter.getText("SuffixText1").x>=30+powerSetLabel.width);



class RewardListLayout {
  constructor() { this.rows=[]; }
  addBasicListParameter(parameter) { this.rows.push(parameter); }
}
class ClaimAllDialog {
  constructor(lines) { this.lines=lines; this.list=new RewardListLayout(); }
  messageLenDivisinList() { return this.lines; }
  initialList() {
    for (const line of this.messageLenDivisinList()) this.list.addBasicListParameter(new ClaimRowParameter(line));
  }
}
class ClaimRow {
  constructor(message) { this.message=message; this._layouter={getText:()=>this.label}; }
  onLoadCompleteLayout() {
    const converted=StringUtil.convertHtml(this.message,textStyle());
    return this.label=new MultiStyleText(converted.text,converted.styles);
  }
}
class ClaimRowParameter {
  constructor(text) { this.text=text; }
  create(sync) {
    const row=new ClaimRow(this.text);
    if (sync) row.onLoadCompleteLayout();
    return row;
  }
}
const rewardGame={
  ...context.root,
  scenes:{SceneDialogItemGetAll:ClaimAllDialog,OneLineMessageListParameter:ClaimRowParameter},
  scenedata:{OneLineMessage:ClaimRow},
  ui:{layout:{ListView:RewardListLayout}},
  consts:{components:{dialog_text_frame:{message:"message"}}},
};
ns.api.installItemGetAll(rewardGame);
context.PIXI.TextStyle=class { constructor(options) { Object.assign(this,options); } };
context.PIXI.TextMetrics={measureText(text,style) {
  const lines=text.split("\n");
  return {maxLineWidth:Math.max(...lines.map(line=>line.length*style.fontSize)),height:lines.length*(style.lineHeight||style.fontSize)};
}};
const longReward="很长的奖励名称".repeat(11);
const rawReward="極めて長い試験用報酬名";
const missions=ns.state.catalog.ui.missions.rewards;
missions.set(ns.api.compact(rawReward),longReward);
data.MasterItemList.DataList.push({strName:rawReward,ItemCategoryID:7});
rewardGame.net={constant:{Common:{ITEM_CATEGORY_ID_CHARACTER:1,ITEM_CATEGORY_ID_EQUIPMENT:2}}};
const directReward="----以下はプレゼントボックスに含まれません----";
const batchDialog=new ClaimAllDialog([directReward,rawReward+" × 1000","未収録の交換品 × 1"]);
batchDialog.initialList();
const [firstParameter,longParameter,unlistedParameter]=batchDialog.list.rows;
assert.equal(firstParameter.text,"以下奖励直接发放");
assert.equal(firstParameter.create(true).label.textStyles.default.fontFamily,ns.api.chineseFont);
const longLabel=longParameter.create().onLoadCompleteLayout();
assert.equal(longLabel.text,longReward+" × 1000");
assert.equal(longLabel.textStyles.default.fontFamily,ns.api.chineseFont);
assert(longLabel.scale.x<1 && longLabel.width<=730 && longLabel.height<=26);
const secondDialog=new ClaimAllDialog(["未収録の交換品 × 1"]);
secondDialog.initialList();
assert.equal(secondDialog.list.rows[0].create(true).label.textStyles.default.fontFamily,"migmix1M");
const multiRow=unlistedParameter.create();
multiRow.message=firstParameter.text+"\n未収録の交換品 × 1";
assert.equal(multiRow.onLoadCompleteLayout().textStyles.default.fontFamily,ns.api.chineseFont);
assert.equal(multiRow.label.text,multiRow.message);
const unrelatedRow=new ClaimRow(firstParameter.text);
assert.equal(unrelatedRow.onLoadCompleteLayout().textStyles.default.fontFamily,"migmix1M");
assert.equal(ns.state.activeRichReward,undefined);
missions.delete(ns.api.compact(rawReward));
data.MasterItemList.DataList.pop();



class AutoCenteringText {
  constructor(source) {
    this._text=source;
    this._textField=new PixiText(source,{
      ...textStyle(),
      toFontString() { return this.fontWeight+" "+this.fontSize+"px "+this.fontFamily; },
    });
  }
  autoFitFontSize() {
    const field=this._textField;
    this.layoutFont=field.style.fontFamily;
    this.measuredFont=context.PIXI.TextMetrics.measureFont(field.style.toFontString());
    field.style.fontSize=18;
    field.text=this._text.replace("：", "：\n");
    return field;
  }
}
context.PIXI.TextMetrics.measureFont=font=>font;
ns.api.installFontMetrics(context.PIXI.TextMetrics);
ns.api.installAutoFit(AutoCenteringText.prototype);
const alreadyLocal=StringUtil.substitute(context.root.TEXT.GARDEN_SHOP_REQUIRE_POINT,gardener,3);
assert(ns.api.isTemplateOutput(alreadyLocal));
const centered=new AutoCenteringText(alreadyLocal);
centered.autoFitFontSize();
assert.equal(centered.layoutFont,ns.api.chineseFont);
assert.match(centered.measuredFont,/migmix1M$/u);
assert.equal(centered._textField.style.fontSize,18);
assert.equal(centered._textField.text,alreadyLocal);
assert.notEqual(ns.getMeta(centered._textField).fitted.output,alreadyLocal);
assert.equal(centered._textField.updateText(false),ns.getMeta(centered._textField).fitted.output);
const originalCentered=new AutoCenteringText("未収録の説明");
originalCentered.autoFitFontSize();
assert.equal(originalCentered.layoutFont,"migmix1M");



class CommonMiniPopup {
  static create() { return new this(); }
  constructor() {
    this._isLayoutComplete=true;
    this._defaultWidth=286;
    this._defaultHeight=50;
    this.window={width:286,height:50};
    this.content=Object.assign(new PixiText(),{x:5,y:5});
    Object.defineProperties(this.content,{
      width:{get() { this.updateText(false);return Math.max(...this.text.split("\n").map(line=>line.length*this.drawnStyle.fontSize)); }},
      height:{get() { this.updateText(false);return this.text.split("\n").length*this.drawnStyle.lineHeight; }},
    });
  }
  setContent(source,size=14) {
    Object.assign(this.content.style,{fontSize:size,lineHeight:size+2});
    this.content.text=source;
    this.window.width=this._defaultWidth;
    this.window.height=this._defaultHeight;
  }
}
ns.api.installPopups({scenedata:{CommonMiniPopup},consts:{layouts:{
  world_search_dialog:"world_search_dialog",dialog_world_search_result:"dialog_world_search_result",
}}});
const mini=new CommonMiniPopup();
ns.api.rewardPopupTranslations.set(mini,name=>name==="華霊石" ? "华灵石" : undefined);
for (const [source,expected] of [
  ["華霊石","华灵石"],
  [alreadyLocal,alreadyLocal],
]) {
  mini.setContent(source);
  assert.equal(mini.content.updateText(false),expected);
  assert.equal(mini.content.drawnStyle.fontFamily,ns.api.chineseFont);
  assert(mini.window.width>=mini.content.x+mini.content.width+6);
}
const tallCopy=Array.from({length:5},()=> "一段超过默认气泡宽度的帮助说明，字号需要保持十四像素。").join("\n");
ns.api.rewardPopupTranslations.set(mini,()=>tallCopy);
mini.setContent("長い説明");
assert.equal(mini.content.updateText(false),tallCopy);
assert.equal(mini.content.drawnStyle.fontFamily,ns.api.chineseFont);
assert.equal(mini.content.drawnStyle.fontSize,14);
assert(mini.window.width>=mini.content.x+mini.content.width+6);
assert(mini.window.height>=95 && mini.window.height>=mini.content.y+mini.content.height+6);
ns.api.rewardPopupTranslations.delete(mini);
mini.setContent("未収録の説明");
assert.equal(mini.content.updateText(false),"未収録の説明");
assert.equal(mini.content.drawnStyle.fontFamily,"migmix1M");
assert.deepEqual(mini.window,{width:286,height:50});
const worldPreview=CommonMiniPopup.create({_layoutName:"world_search_dialog"});
const worldResult=CommonMiniPopup.create({_layoutName:"dialog_world_search_result"});
const worldDiamond="最高級ダイアモンド";
const worldGiftDescription="キャラクターに贈ることで「好感度」を上昇することができます";
const worldUnknownEquip="未収録の探索装備";
for (const [popup, source, expected] of [
  [worldPreview, worldDiamond+"  所持数:1913\n"+worldGiftDescription, "顶级钻石　持有量：1913\n赠送给角色可提升好感度。"],
  [worldPreview, worldUnknownEquip+"  所持数:1,913\n"+worldGiftDescription, worldUnknownEquip+"　持有量：1,913\n"+worldGiftDescription],
  [worldResult, worldDiamond+"\n"+worldGiftDescription, "顶级钻石\n赠送给角色可提升好感度。"],
  [worldResult, worldUnknownEquip+"\n"+worldGiftDescription, worldUnknownEquip+"\n"+worldGiftDescription],
  [worldPreview, "未収録の花騎士\n探索力：12,345 (国家ボーナス +6,789) ", "未収録の花騎士\n探索力：12,345（国家加成 +6,789）"],
  [worldResult, "献身的な愛の耳飾り\n※ヘリオトロープのみ装備可", "奉献之爱的耳饰\n※仅天芥菜可装备"],
  [mini, worldDiamond+"  所持数:1913\n"+worldGiftDescription, worldDiamond+"  所持数:1913\n赠送给角色可提升好感度。"],
]) {
  popup.setContent(source);
  assert.equal(popup.content.updateText(false),expected);
}
const [worldCharacterName, worldCharacterTranslation] = ns.state.catalog.character.nameLabels.entries().next().value;
worldPreview.setContent(worldCharacterName+"\n探索力：12,345");
assert.equal(worldPreview.content.updateText(false),worldCharacterTranslation+"\n探索力：12,345");



const fakeElement=() => ({style:{},dataset:{}});
const domDialog={
  _overlayElement:null,
  open(message,callback) {
    if (this._overlayElement) return;
    const font=Object.assign(fakeElement(),{textContent:message});
    this._overlayElement={querySelector:()=>font};
    this.callback=callback;
  },
};
class ModalWindow {
  createInfotmationElement(url,title,callback) {
    this.args=[url,title,callback];
    const heading=Object.assign(fakeElement(),{textContent:title});
    return {querySelector:()=>heading};
  }
}
class HTMLForm {
  open(value) {
    this._textInputForm={value};
    this._okButton=Object.assign(fakeElement(),{type:"button",value:"OK"});
  }
}
class DomTextInput {
  setInputText(...args) {
    this.inputText={value:args[5]};
    this.spanElement=Object.assign(fakeElement(),{firstChild:{nodeType:3,nodeValue:args[6]},lastChild:this.inputText});
  }
}
class FairyTextInput {
  constructor() {
    const attrs={};
    this.$util={$setProperty:(name,value)=>attrs[name]=value,$input:{inputElement:fakeElement()}};
    this.attrs=attrs;
    this.text="テキストを入力";
  }
  set promptText(value) { this.$util.$setProperty("placeholder",value); }
}
const domeGame={UIcomponent:{dialog:{HtmlDialog:domDialog}},scenes:{SceneModalWindow:ModalWindow},
  scenedata:{SceneTextInputForm:{HTMLForm}},ui:{parts:{DomTextInput}}};
ns.api.installDomDialogs(domeGame);
ns.api.installInputHints(domeGame,FairyTextInput);
const callback=()=>{};
domDialog.open("イベントは終了しました",callback);
assert.equal(domDialog._overlayElement.querySelector().textContent,ns.api.transform("イベントは終了しました"));
assert.notEqual(domDialog._overlayElement.querySelector().textContent,"イベントは終了しました");
assert.equal(domDialog._overlayElement.querySelector().style.fontFamily,ns.api.chineseFont);
assert.equal(domDialog.callback,callback);
const modal=new ModalWindow();
assert.equal(modal.createInfotmationElement("url","無効化",callback).querySelector().textContent,"禁用");
assert.deepEqual(modal.args,["url","禁用",callback]);
const form=new HTMLForm(), captionInput=new DomTextInput(), fairy=new FairyTextInput();
form.open("無効化");
captionInput.setInputText(0,0,80,20,callback,"無効化","テキストを入力");
fairy.promptText="テキストを入力";
assert.equal(form._okButton.value,"确定");
assert.equal(form._textInputForm.value,"無効化");
assert.equal(captionInput.spanElement.firstChild.nodeValue,"输入文本");
assert.equal(captionInput.spanElement.lastChild.value,"無効化");
assert.equal(fairy.text,"テキストを入力");
assert.equal(fairy.attrs.placeholder,"输入文本");
assert.equal(fairy.attrs["data-fkg-hint"],"true");
fairy.promptText="未登録の表示";
assert.equal(fairy.$util.$input.inputElement.placeholder,"未登録の表示");
assert.equal(fairy.$util.$input.inputElement.dataset.fkgHint,undefined);
ns.state.fontReady=false;
domDialog._overlayElement=null;
domDialog.open("イベントは終了しました",callback);
assert.equal(domDialog._overlayElement.querySelector().textContent,ns.api.transform("イベントは終了しました"));
assert.equal(domDialog._overlayElement.querySelector().style.fontFamily,undefined);
ns.state.fontReady=true;

const guardedSlots = {
  knight_detail_ref_window:["DetailWindowText",[500,240]],
  knight_right_equipsynthesis:["Description",[295,80]],
  equip_evolution_item:["EquipText",[708,71]],
  garden_insect_popup:["DummyText",[100,20,true]],
  dialog_full_skip_synopsis:["MESSAGE",[620,115]],
  dialog_swan_boat_eventpage_tipster_mini:["TEXT_PERSONAL_3",[384,51]],
};
const guardedWrap={calls:0,calcWordWrap(field) { this.calls++; field.text+="\n原版分行"; }};
class GuardedLayout {
  constructor(layout) { this._layoutName=layout; this.field=new PixiText(); }
  getText() { return this.field; }
}
class GuardedDetail extends GuardedLayout {
  set detailText(description) { guardedWrap.calcWordWrap(description.multiStyleText); }
}
class NewsParam {
  createBase() { const row=Object.assign(new PixiText(this.textSubB),{name:"title"});guardedWrap.calcWordWrap(row);return row; }
}
class PresentParam {
  create() {
    const row=Object.assign(new PixiText(this.textSubA,{...textStyle(),wordWrapWidth:this.width ?? 385}),{name:"subA",y:this.y ?? 36});
    guardedWrap.calcWordWrap(row);
    const date = new PixiText(this.textSubB ?? "");
    row.getChildByName = name => name === "subB" ? date : undefined;
    return row;
  }
}
class RaceLayer {
  createTipsterIconMouseOverPopupExplanationText(text) {
    const field=Object.assign(new PixiText(text),{y:21});
    this._tipsterIconMouseOverPopupExplanationText=field;
    guardedWrap.calcWordWrap(field);
    return field;
  }
}
class GachaSide {
  constructor() { this.field=new PixiText(); }
  getText() { return this.field; }
  setCharacterAbilityDescriptionText(text) { this.field.text=text;guardedWrap.calcWordWrap(this.field);return this.field; }
}
const exchangeSelection = { selectData: null };
class ExchangeItemInfo extends GuardedLayout {
  constructor() {
    super("exchange_right_item");
    this._description = this.getText("Description");
  }
  show() {
    this._description.text = exchangeSelection.selectData.itemDescription;
    guardedWrap.calcWordWrap(this._description);
  }
}
const wrapGame={util:{PixiTextUtil:guardedWrap,StringUtil:{conversionString: text => text}},scenedata:{SceneWorkRoom:{ItemListElement:class{}},
  SceneExchange:{ExchangeListElement:class{},ExchangeItemInfo,Exchange:{instance:exchangeSelection}},SceneKnight:{RightSpaceGachaCharaInfo:GachaSide},
  SceneEventPage:{SwanBoatRaceLayer:RaceLayer}},
  ui:{layout:{Layouter:GuardedLayout,BasicListParameter:{TEXT_SUB_A:"subA",TEXT_SUB_B:"subB"},NewsListParameter:NewsParam,PresentListParameter:PresentParam}},
  consts:{components:{},layouts:Object.fromEntries([...Object.keys(guardedSlots),"exchange_right_item","knight_right_equipinfo","knight_right_equipsale","knight_right_equipsynthesis"].map(name=>[name,name]))}};
ns.api.installItemTextLayout(wrapGame);
ns.api.installLayouter(wrapGame);
ns.api.installWrapBounds(wrapGame);
{
  class MaterialLayout extends GuardedLayout {}
  class KnightDetailBase {
    constructor(layouter = new MaterialLayout("knight_detail_ref")) {
      this.layouter = layouter;
      this.txtSingleLineNameFontSize = 20;
    }
    getText(key) { return this.layouter.getText(key); }
    setCharacterNameText(source) {
      const title = this.getText("Name");
      title.text = source;
      title.style.fontSize = `${this.txtSingleLineNameFontSize}px`;
      title._width = 0;
      title.scale.x = 1;
      const rendered = title.updateText(true);
      title.dirty = false;
      return rendered;
    }
  }
  class KnightDetailMaterial extends KnightDetailBase {}
  class KnightDetailStatus extends KnightDetailBase {}
  const materialGame = {
    ui: { layout: { Layouter: MaterialLayout } },
    scenedata: { SceneKnight: { KnightDetailMaterial, KnightDetailStatus } },
    consts: { layouts: { knight_detail_ref: "knight_detail_ref" }, components: { knight_detail_ref: { Name: "Name" } } },
  };
  ns.api.installLayouter(materialGame);
  ns.api.installMaterialStorage(materialGame);
  const sharedLayout = new MaterialLayout("knight_detail_ref");
  const materialDetail = new KnightDetailMaterial(sharedLayout);
  const statusDetail = new KnightDetailStatus(sharedLayout);
  const name = materialDetail.getText("Name");
  name.scale = { x: 1, y: 1 };
  assert.equal(ns.getMeta(name).entity, "character");
  for (const [source, expected] of [
    ["紫のナーエの感謝の気持ち", "紫色娜艾的谢礼"],
    ["霊獣 命のアンプルゥ・上", "灵兽 命之安瓿·上"],
    ["強化霊 赤のマニュ5才", "强化灵 红色玛纽 5 岁"],
    ["ブラックバッカラ(イースター)の技花", "黑巴卡拉月季（复活节）的技花"],
    ["ブラックバッカラ(イースター)の装花", "黑巴卡拉月季（复活节）的装花"],
    ["未収録の素材名", "未収録の素材名"],
    ["覚醒竜　センティ", "觉醒龙 森蒂"],
    ["パディントン", "帕丁顿"],
  ]) {
    assert.equal(materialDetail.setCharacterNameText(source), expected);
    assert.equal(name.updateText(), expected);
    assert.equal(name.text, source);
    assert.equal(name.drawnStyle.fontFamily, expected === source ? textStyle().fontFamily : ns.api.chineseFont);
    if (expected !== source) assert.equal(typeof name.drawnStyle.fontSize, "number");
  }
  // 1. Late font load: native width clamp & resizeExchangeItemNameText shrink are both cleanly recovered.
  ns.state.fontReady = false;
  const gift = "紫のナーエの感謝の気持ち";
  assert.equal(materialDetail.setCharacterNameText(gift), gift);
  name.style.fontSize = 15;
  name._width = 240;
  name.scale.x = 1.67;
  name.dirty = false;
  ns.state.fontReady = true;
  assert.equal(name.updateText(true), "紫色娜艾的谢礼");
  assert.equal(name._width, 0);
  assert.equal(name.scale.x, name.scale.y);
  assert.equal(name.drawnStyle.fontSize, 20);

  // 2. Untranslated long material preserves native clamp and hits cache on subsequent frames.
  materialDetail.setCharacterNameText("未収録の素材名");
  name._width = 240;
  name.scale.x = 0.9;
  name.dirty = false;
  const originalTranslate = ns.getMeta(name).scope.translate;
  let translateCalls = 0;
  ns.getMeta(name).scope = { translate(source) { translateCalls++; return originalTranslate(source); } };
  name.updateText(true);
  assert.equal(translateCalls, 0);
  assert.equal(name._width, 240);
  assert.equal(name.scale.x, 0.9);
  ns.getMeta(name).scope = { translate: originalTranslate };

  // 3. Ultra-long translated title exceeding 240px even at minFontSize=12 stays clamped proportionally.
  name.texture = { orig: { width: 280, height: 18 } };
  name.scale.x = 1;
  name.scale.y = 1;
  materialDetail.setCharacterNameText("ブラックバッカラ(イースター)の技花");
  assert.equal(name._width, 0);
  assert(Math.abs(name.scale.x - 240 / 280) < 1e-6);
  assert.equal(name.scale.x, name.scale.y);
  name.dirty = false;
  name.updateText(true);
  assert(Math.abs(name.scale.x - 240 / 280) < 1e-6);
  // Switching back to a short title restores scale to 1.
  name.texture = { orig: { width: 120, height: 22 } };
  materialDetail.setCharacterNameText("パディントン");
  assert.equal(name.scale.x, 1);
  assert.equal(name.scale.y, 1);
  delete name.texture;

  // 4. Shared Layouter switching from KnightDetailMaterial to KnightDetailStatus restores character protection.
  assert.equal(statusDetail.setCharacterNameText("霊獣 命のアンプルゥ・上"), "霊獣 命のアンプルゥ・上");
  assert.equal(ns.getMeta(name).entity, "character");
  assert.equal(ns.getMeta(name).scope, undefined);
  assert.equal(statusDetail.setCharacterNameText("パディントン"), "帕丁顿");

  const characterName = new MaterialLayout("knight_detail_ref").getText("Name");
  characterName.text = "霊獣 命のアンプルゥ・上";
  assert.equal(characterName.updateText(), characterName.text);
}
const exchangeItemInfo = new ExchangeItemInfo();
const exchangeField = exchangeItemInfo._description;
const smallHeartDetail = "集めると、好感度・咲を解放可能な咲花のハートを精製できる";
const showExchangeDetail = (name, itemDescription) => {
  exchangeSelection.selectData = { name, itemDescription };
  exchangeItemInfo.show();
  exchangeField.updateText();
  return ns.getMeta(exchangeField).rendered;
};
assert.equal(showExchangeDetail("咲花のプチ・ハート", smallHeartDetail).output, "集齐后可精炼成「咲花之心」，用于解锁好感度·咲。");
assert.equal(exchangeField.text, smallHeartDetail);
assert.equal(ns.getMeta(exchangeField).rendered.local, true);
assert.equal(showExchangeDetail("未収録の道具", smallHeartDetail).output, exchangeField.text);
assert.equal(ns.getMeta(exchangeField).rendered.local, false);
const sharedGiftDetail = "花騎士にプレゼントすると好感度・咲が解放できます。";
const unknownExchangeDetail = showExchangeDetail("未収録の道具", sharedGiftDetail);
assert.equal(unknownExchangeDetail.output, exchangeField.text);
assert.equal(unknownExchangeDetail.local, false);
assert.equal(showExchangeDetail("咲花のハート", sharedGiftDetail).output, "赠送给花骑士即可解锁好感度·咲。");
assert.equal(ns.getMeta(exchangeField).scope.translate(sharedGiftDetail.replace("好感度", "好感\n度")), "赠送给花骑士即可解锁好感度·咲。");
for (const layout of ["knight_right_equipinfo", "knight_right_equipsale", "knight_right_equipsynthesis"]) {
  const experience = new GuardedLayout(layout).getText("NextLevelExp");
  for (const [source, localized] of [["あと2","还差 2 经验"],["あと1,024","还差 1,024 经验"],["-----","-----"]]) {
    experience.text = source;
    assert.equal(experience.updateText(), localized);
  }
}
assert.equal(ns.api.transform("あと2"), "あと2");
for(const [layout,[name,bounds]] of Object.entries(guardedSlots)) {
  const field=new GuardedLayout(layout).getText(name);
  assert.deepEqual(Array.from(ns.getMeta(field).bounds),bounds);
  field.text="無効化";
  guardedWrap.calcWordWrap(field);
  assert.equal(field.text,"無効化");
  field.text="未収録の日本語";
  guardedWrap.calcWordWrap(field);
  assert.match(field.text,/\n原版分行$/u);
}
const detailWindow=new GuardedDetail("knight_detail_ref_window");
detailWindow.description={multiStyleText:new MultiStyleText(sharedAbility,{default:textStyle()})};
detailWindow.getText("DetailWindowText");
guardedWrap.calcWordWrap(detailWindow.description.multiStyleText);
assert.equal(ns.getMeta(detailWindow.description.multiStyleText).richWrapWidth,496);
const assignedRich=new MultiStyleText(sharedAbility,{default:textStyle()});
detailWindow.detailText={multiStyleText:assignedRich};
assert.equal(ns.getMeta(assignedRich).richWrapWidth,496);
for (const get of [
  text=>Object.assign(new NewsParam(),{textSubB:text}).createBase(),
  text=>Object.assign(new PresentParam(),{textSubA:text}).create(),
  text=>new RaceLayer().createTipsterIconMouseOverPopupExplanationText(text),
]) {
  assert.equal(get("無効化").text,"無効化");
  assert.match(get("未収録の日本語").text,/\n原版分行$/u);
}
const prevGachaMode=ns.state.gachaTextMode;
ns.state.gachaTextMode=()=> "local";
assert.equal(new GachaSide().setCharacterAbilityDescriptionText("無効化").text,"無効化");
ns.state.gachaTextMode=()=> "original";
assert.match(new GachaSide().setCharacterAbilityDescriptionText("無効化").text,/\n原版分行$/u);
ns.state.gachaTextMode=prevGachaMode;

const hardcoded = [["進行状況 {0}/{1}","进度 {0}/{1}"],["この宝箱で獲得できる目玉報酬をすべて獲得しました。\n次の宝箱に移動してガチャを引きますか？\nラインナップ {0} → {1}","已获得本宝箱的全部重点奖励。\n要前往下一个宝箱继续抽取吗？\n奖池 {0} → {1}"],["この宝箱で獲得できる報酬をすべて獲得しました。\n次の宝箱に移動してガチャを引きますか？\nラインナップ {0} → {1}","已获得本宝箱的全部奖励。\n要前往下一个宝箱继续抽取吗？\n奖池 {0} → {1}"],["やり直し：{0} {1}","重做：{0} {1}"],["取り消し：{0} {1}","撤销：{0} {1}"],["操作：{0} {1}","操作：{0} {1}"]];
for (const [original,translated] of hardcoded) {
  const args=["固有名 {2}$&","無効化"];
  const expected=translated.replace(/\{(\d+)\}/gu,(_,i)=>args[i]);
  const output=StringUtil.substitute(original,...args);
  assert.equal(output,expected);
  assert(ns.api.isTemplateOutput(output));
}
const farmRed="<font color='#ff0000'>", farmClose="</font>", naeRed="<font color='0xFF0000'>";
const farmConfirm = [
  ["ブースト残り時間："+farmRed+"2時間 30分"+farmClose+"\nこのブーストを取り消し、残り時間を0にしますか?　\n\n"+
    farmRed+" ※使用した未収録加速券は返却されません"+farmClose,"剩余加速时间："],
  ["未収録収穫券"+farmRed+"12"+farmClose+"を消費して、すぐにアイテムを獲得しますか？","立即获得道具"],
  ["未収録収穫券所持数　25 ->"+farmRed+" 13"+farmClose,"持有量 25"],
  [farmRed+" ※農精プラウ(ラッキー)配置時のみ、無限アイテムからレアアイテムが獲得できます"+farmClose+"\n"+
    farmRed+" ※未収録収穫券を使用した際、収穫可能時間がリセットされます"+farmClose,"农精普劳（幸运）"],
  ["ナーエにゴールドを"+naeRed+"100"+farmClose+"与えますか？\n\nゴールド 所持数 700 -> "+naeRed+"600"+farmClose,"金币持有量"],
];
for (const [source,phrase] of farmConfirm) {
  const output=ns.api.translateRichSource(source);
  assert(output.includes(phrase),output);
  assert(ns.api.sameTags(source,output));
  assert.equal(ns.api.numbers(source),ns.api.numbers(output));
}
assert(ns.api.translateRichSource(farmConfirm[1][0]).includes("未収録収穫券"));
const phase3GachaMode=ns.state.gachaTextMode;
ns.state.gachaTextMode=()=>"original";
assert.equal(ns.api.translateRichSource(farmConfirm[1][0]),farmConfirm[1][0]);
assert.equal(StringUtil.substitute(hardcoded[0][0],2,3),"進行状況 2/3");
ns.state.gachaTextMode=phase3GachaMode;

function confirmationLabel(source) {
  const converted=StringUtil.convertHtml(source,textStyle());
  const label=new MultiStyleText(converted.text,converted.styles);
  label.anchor={x:0,y:0};
  return label;
}
const longConfirmation="<font color='red'>"+"测试确认区域的长中文文本".repeat(20)+"</font>";
assert(ns.api.fitConfirmationText(confirmationLabel(farmConfirm[1][0]),[842,30],farmConfirm[1][0]));
const bigConfirmation=confirmationLabel(longConfirmation);
bigConfirmation.textStyles.default.fontFamily=ns.api.chineseFont;
assert(ns.api.fitConfirmationText(bigConfirmation,[200,45],longConfirmation));
assert(bigConfirmation.width<=200 && bigConfirmation.height<=45);
assert(bigConfirmation.scale.x<1);
bigConfirmation.text="短文";
ns.api.fitConfirmationText(bigConfirmation,[200,45],longConfirmation);
assert.equal(bigConfirmation.scale.x,1);

class CommonDialogFixture {
  constructor() {
    this._message="預覽";
    this._layouter={getContainer:()=>({x:10,y:20,width:250,height:114})};
    this._messageText=Object.assign(new PixiText("預覽"),{parent:{},anchor:{x:0,y:0},y:39});
  }
  setMessageText(source) {
    this._message=source;
    if (this._messageText.textStyles) {
      const converted=StringUtil.convertHtml(source,this._messageText.style);
      this._messageText.text=converted.text;
      this._messageText.styles=converted.styles;
    } else {
      this._messageText.text=source;
    }
  }
}
class DirectHarvestFixture {
  settingText(source,style,host,label) {
    const converted=StringUtil.convertHtml(source,style);
    label.text=converted.text;
    label.styles=converted.styles;
    host.children=[label];
  }
}
const fixtureTextField={AutoReplaceMultiStyleText:(field,source)=>Object.assign(confirmationLabel(source),{y:field.y})};
ns.api.installConfirmationTextBounds({scenes:{SceneDialogCommon:CommonDialogFixture,
  SceneDialogEventAbandonedDirectHarvest:DirectHarvestFixture},ui:{parts:{TextField:fixtureTextField}},
  util:{StringUtil},consts:{components:{dialog_event_abandoned_direct_harvest:{Text3:"Text3",Text4:"Text4"}}}});
const commonConfirm=new CommonDialogFixture();
commonConfirm.setMessageText(farmConfirm[0][0]);
assert(commonConfirm._messageText instanceof MultiStyleText);
assert(commonConfirm._messageText.width<=250 && commonConfirm._messageText.height<=114);
assert.equal(Math.round(commonConfirm._messageText.x+commonConfirm._messageText.width/2),135);
assert.equal(commonConfirm._messageText.y,39);
const harvestSlot={style:{wordWrapWidth:130},name:"Text4"};
const harvestText=confirmationLabel(farmConfirm[3][0]);
new DirectHarvestFixture().settingText(farmConfirm[3][0],textStyle(),harvestSlot,harvestText);
assert(harvestText.width<=130 && harvestText.height<=40);
assert.equal(Math.round(harvestText.x+harvestText.width/2),65);

class FairyLabel {
  constructor(font) {
    this.font=font;
    this.fontSize=18;
    this.$widthAutoSize=true;
    this.$style={
      fontFamily:font,
      toFontString() { return '18px "'+this.fontFamily.replaceAll('"',"")+'"'; },
      clone() { return {...this}; },
    };
    this.$textField={style:{lineHeight:0,textBaseline:"alphabetic",strokeThickness:2}};
  }
  applyStyle() { this.$textField.style.fontFamily=this.font; }
  renderNow() {
    this.applyStyle();
    const style=this.$textField.style;
    if (this.font==="migmix1M") {
      style.lineHeight=this.fontSize+4+style.strokeThickness;
      style.textBaseline="middle";
    }
    this.minHeight=style.lineHeight;
    this.measuredFont=context.PIXI.TextMetrics.measureFont(this.$style.toFontString());
    this.$textWidth=this.$widthAutoSize?100:90;
  }
}
ns.api.installFairyTextMetrics(FairyLabel);
for (const sourceFont of ["Noto Sans SC",ns.api.chineseFont,"migmix1M"]) {
  const label=new FairyLabel(sourceFont);
  label.renderNow();
  assert.equal(label.minHeight,24);
  assert.equal(label.$textField.style.textBaseline,"middle");
  assert.equal(label.$textWidth,100);
  assert.equal(label.measuredFont,'18px "migmix1M"');
}
assert.equal(context.PIXI.TextMetrics.measureFont('18px "Noto Sans SC"'),'18px "Noto Sans SC"');
const plainFairy=new FairyLabel("GameFont");
plainFairy.renderNow();
assert.equal(plainFairy.minHeight,0);
assert.equal(plainFairy.$textField.style.textBaseline,"alphabetic");


const swanFixture = {
  EVENT_PAGE_CONFIRM_SWAN_BOAT_RACE_REWARD_COMPLETE: "おめでとうございます！\nBETしたスワンボートが当たりました\n『{0}』を獲得しました！\n獲得した『{1}』を\nアイテムに交換しましょう！",
  EVENT_PAGE_CONFIRM_SWAN_BOAT_RACE_BETTOTAL_REWARD: "<TEXTFORMAT LEFTMARGIN=\"5\" RIGHTMARGIN=\"5\" LEADING=\"-2\" ><P ALIGN=\"LEFT\"><FONT SIZE=\"11\"><font color='#ffffff'></font>合計<font color='#12e5e8'> {0} </font>BETで<br><font color='#fbd817'> {1} </font><font color='#ffffff'>をGET</font><br></P></TEXTFORMAT>",
  EVENT_PAGE_CONFIRM_SWAN_BOAT_RACE_TOTALBET_REWARD_MESSAGE: "おめでとうございます！\n本日のレースに対する合計BETが\n参加賞に到達しましたので\n下記のアイテムをお送りいたしました。\nプレゼントボックスをご確認ください",
  EVENT_PAGE_CONFIRM_SWAN_BOAT_RACE_NO_BET: "締め切り時間が終了しています\nBETすることができませんでした",
};
const swanUtil = { substitute: StringUtil.substitute };
ns.api.installTextTemplates({ TEXT: swanFixture, util: { StringUtil: swanUtil } });
const swanName = "未收录的纪念奖牌";
const swanWin = swanUtil.substitute(swanFixture.EVENT_PAGE_CONFIRM_SWAN_BOAT_RACE_REWARD_COMPLETE, swanName + "×12", swanName);
assert.equal(swanWin, "恭喜！\n你投注的天鹅艇赢了。\n获得了『{0}』！\n快用获得的『{1}』\n兑换道具吧！".replace("{0}", swanName + "×12").replace("{1}", swanName));
const swanTotal = swanUtil.substitute(swanFixture.EVENT_PAGE_CONFIRM_SWAN_BOAT_RACE_BETTOTAL_REWARD, "120", swanName);
const swanSource = "<TEXTFORMAT LEFTMARGIN=\"5\" RIGHTMARGIN=\"5\" LEADING=\"-2\" ><P ALIGN=\"LEFT\"><FONT SIZE=\"11\"><font color='#ffffff'></font>合計<font color='#12e5e8'> {0} </font>BETで<br><font color='#fbd817'> {1} </font><font color='#ffffff'>をGET</font><br></P></TEXTFORMAT>".replace("{0}", "120").replace("{1}", swanName);
assert.match(swanTotal, /累计投注.*120.*可获得.*未收录的纪念奖牌/u);
assert(ns.api.sameTags(swanTotal, swanSource));
assert.equal(ns.api.numbers(swanTotal), ns.api.numbers(swanSource));
assert.equal(swanUtil.substitute(swanFixture.EVENT_PAGE_CONFIRM_SWAN_BOAT_RACE_TOTALBET_REWARD_MESSAGE), "恭喜！\n今天的累计投注已达到参与奖门槛。\n下列道具已发放，\n请到礼物箱查收。");
assert.equal(swanUtil.substitute(swanFixture.EVENT_PAGE_CONFIRM_SWAN_BOAT_RACE_NO_BET), "投注时间已截止，\n本次未能投注。");

class PlayLogFixture {
  logTextWindow = { style: {}, text: "" };
  AddPlayLog(line) { this.logTextWindow.text += line + "\n"; }
}
ns.api.installPlayLog({ scenedata: { SceneStage: { PlayLogWindow: PlayLogFixture } } });
const playLog = new PlayLogFixture();
playLog.AddPlayLog("討伐開始！");
playLog.AddPlayLog("キャノンパネルで敵2体を砲撃！");
playLog.AddPlayLog("未収録ログ");
assert.equal(playLog.logTextWindow.text, "討伐開始！\nキャノンパネルで敵2体を砲撃！\n未収録ログ\n");
assert.equal(ns.getMeta(playLog.logTextWindow).scope.translate(playLog.logTextWindow.text),
  "讨伐开始！\n炮击格击中了2名敌人！\n未収録ログ\n");

for (const [verb, limit, expected] of [
  ["ブースト", "最大", "加速"],
  ["ブーストの延長", "合計最大", "延长加速"],
]) {
  const source = "ブーストアイテム" + farmRed + "3" + farmClose + "を消費して、" + verb + "を2時間行いますか？\n" +
    "ブーストアイテム所持数 20 -> " + farmRed + "17" + farmClose + "\n" + limit + "24時間まで";
  const output = ns.api.translateRichSource(source);
  assert(output.includes("要消耗加速道具 "), output);
  assert(output.includes(expected + " 2 小时吗？"), output);
  assert(ns.api.sameTags(source, output));
  assert.equal(ns.api.numbers(source), ns.api.numbers(output));
}
const harvestWithKnownItem = "無限アイテム" + farmRed + "12" + farmClose + "を消費して、すぐにアイテムを獲得しますか？";
assert.match(ns.api.translateRichSource(harvestWithKnownItem), /^要消耗无限道具 /u);

const enchantSource = "{0} -> <font color='#ff0000'>{1}</font>";
const enchantBeforeAfter = StringUtil.substitute(enchantSource, "12,345", "12,300");
assert.equal(enchantBeforeAfter, "12,345 → <font color='#ff0000'>12,300</font>");
assert(ns.api.sameTags(enchantBeforeAfter, enchantSource));
assert(ns.api.isTemplateOutput(enchantBeforeAfter));
assert.equal(StringUtil.substitute("{0}", "12,345"), "12,345");


{
class StatusEffectRow {
  createHtmlText(source) { return StringUtil.convertHtml(source, {fontFamily:"migmix1M"}); }
}
class StatusEffectDetails {
  onLayouterComplete() {
    this.rendered=StringUtil.convertHtml(this.message, {fontFamily:"migmix1M"});
  }
}
ns.api.installBattleText({scenedata:{SceneBattle:{StatusEffectDialogItem:StatusEffectRow,StatusEffectDetailDialog:StatusEffectDetails}}});
const row=new StatusEffectRow(), detail=new StatusEffectDetails();
assert.match(row.createHtmlText("<font color='#FF5050'>害虫毒</font>").text, /害虫毒/u);
assert.match(row.createHtmlText("<font color='#FF5050'>毒</font>").text, /中毒/u);
assert.equal(row.createHtmlText("残りターン 12").text,"剩余回合 12");
const triggerSource="<font color='#e3e4e3'><font color='#00B0F0'>枷の綻び</font>：デーツがスキルを発動した際、デーツは【枷の綻び】を獲得する</font>";
const trigger=row.createHtmlText(triggerSource);
assert.match(trigger.text,/枷锁裂痕.*デーツ发动技能/u);
assert.equal(trigger.styles.default.fontFamily,ns.api.chineseFont);
const statusSource="<font color='#FF5050'>毒</font>";
assert(!StringUtil.convertHtml(statusSource,{}).text.includes("中毒"));
const statusDetailCatalog=ns.state.catalog.ui.scopedEntries.battleStatusDetail;
for (const [template,expected] of Object.entries(statusDetailCatalog)) {
  const owner="<font color='#FFC000'>未収録カナ 7</font>";
  const render = (text,caster,stack) => text.replaceAll("|","<br>").replaceAll("{maxStack}","11")
    .replaceAll("{nowStack}",stack).replaceAll("{cName}",caster);
  for (const [actualStack, outputStack, actualCaster, outputCaster] of [
    ["3","3","付与者："+owner,"施加者："+owner],
    ["スタック数","层数","",""],
  ]) {
    detail.message=render(template,actualCaster,actualStack);
    detail.onLayouterComplete();
    assert.deepEqual(detail.rendered,
      (() => {
        const style={fontFamily:"migmix1M"};
        const prior=ns.state.battleRich;
        ns.state.battleRich={translate:() => render(expected,outputCaster,outputStack)};
        try { return StringUtil.convertHtml(detail.message,style); }
        finally { ns.state.battleRich=prior; }
      })());
    assert.equal(detail.rendered.styles.default.fontFamily,ns.api.chineseFont);
    assert.equal(ns.state.battleRich,undefined);
  }
}
ns.state.gachaTextMode=()=>"original";
assert(!row.createHtmlText(statusSource).text.includes("中毒"));
ns.state.gachaTextMode=gachaMode;
}


{
  class BattleStatRow {
    addAbilityText(_target, _id, _isBuff, _icon, label, prefix, suffix, _calc, attribute) {
      return StringUtil.convertHtml("   <font color='#00B0F0'>"+attribute+"</font>"+label+
        "<font color='#00B0F0'>"+prefix+"12.5"+suffix+"</font>", {fontFamily:"migmix1M"});
    }
  }
  class StageAbilityList {
    onLayouterComplete() { this._texts=[{style:{wordWrapWidth:248}}]; }
  }
  ns.api.installBattleText({scenedata:{SceneBattle:{StatusBattleDialogItem:BattleStatRow}}, scenes:{SceneDialogAbilityList:StageAbilityList}});
  const record=new BattleStatRow().addAbilityText({},1,true,2,"HP50%以上の敵へのダメージ","+","% (付与属性を含まない)",null,"斬属性");
  assert.match(record.text,/斩属性.*对 HP 50% 及以上的敌人造成的伤害.*12\.5%（不含附加属性）/u);
  assert.equal(record.styles.default.fontFamily,ns.api.chineseFont);
  assert(record.text.startsWith("<battleIndent>   </battleIndent>"));
  assert.equal(record.styles.battleIndent.fontFamily,"migmix1M");
  assert.equal(record.styles.style_0.fill,"#00B0F0");
  const unmatched=new BattleStatRow().addAbilityText({},1,true,2,"未知のボス特性", "", "",null,"");
  assert.match(unmatched.text,/未知のボス特性/u);
  const scene=new StageAbilityList();
  scene.onLayouterComplete();
  const abilityScope=ns.getMeta(scene._texts[0]).scope;
  assert.deepEqual(Array.from(abilityScope.bounds),[248,74]);
  assert.equal(abilityScope.translate("※弱点以外ダメージダウン"),"※非弱点属性伤害降低");
  assert.equal(abilityScope.translate("※攻撃を回避"), "※回避攻击");
}


assert.equal(ns.api.transform("討伐をあきらめてダンジョン選択画面に戻りますか？\nスタミナは消費しませんが\n報酬を獲得することもできません\n\n※オート出撃は中断されます"),"要放弃讨伐并返回副本选择界面吗？\n本次不消耗体力，也无法获得奖励。\n\n※自动出击将中断。");
assert.equal(ns.api.transform("全隊退却で、討伐をあきらめてダンジョン選択画面にもどります。\nスタミナは消費しませんが、報酬を獲得することもできません。\n\n単体退却で、現在戦闘中の部隊のみ退却し、次の部隊で討伐を継続します。"),"全队撤退会结束讨伐并返回副本选择页。\n此次不消耗体力，也无法获得奖励。\n\n单队撤退只撤回当前队伍，下一队将继续讨伐。");
{
  const fields={
    BonusStageMessage:{text:"",style:{wordWrapWidth:324}},
    RaidBossMessage:{text:"",style:{wordWrapWidth:267}},
    UserStaminaNum:{text:"",style:{wordWrapWidth:73}},
    UsedStaminaNum:{text:"",style:{wordWrapWidth:79}},
  };
  class AutoResult {
    _layouter={getText:name=>fields[name]};
    setMessage() {
      fields.BonusStageMessage.text="ボーナスステージ出現中！";
      fields.RaidBossMessage.text="レイドボス";
      fields.UserStaminaNum.text="123";
      fields.UsedStaminaNum.text="117";
    }
  }
  const names=Object.fromEntries(Object.keys(fields).map(key=>[key,key]));
  ns.api.installBattleText({scenes:{SceneDialogAutoStartResult:AutoResult}, consts:{components:{dialog_auto_start_result:names}}});
  new AutoResult().setMessage();
  assert.equal(ns.getMeta(fields.BonusStageMessage).scope.translate(fields.BonusStageMessage.text),"奖励关卡出现中！");
  assert.equal(ns.getMeta(fields.RaidBossMessage).scope.translate(fields.RaidBossMessage.text),"突袭首领");
  assert.equal(ns.getMeta(fields.UserStaminaNum).scope,undefined);
  assert.deepEqual([fields.UserStaminaNum.text,fields.UsedStaminaNum.text],["123","117"]);
}


{
  class BossStatus {
    clickStatusButton() {
      const heading = new PixiText("  未収録ボス 12 [ボス] HP:37.50%");
      heading.pivot = {x:3,y:0};
      this._dialogItem={children:[heading]};
    }
  }
  ns.api.installBattleText({scenedata:{SceneBattle:{StatusBattleDialog:BossStatus}}});
  const pane=new BossStatus();
  pane.clickStatusButton();
  const heading=pane._dialogItem.children[0];
  assert.equal(ns.getMeta(heading).scope.translate(heading.text),"  未収録ボス 12 [首领] HP:37.50%");
  const originalMetrics = context.PIXI.TextMetrics;
  context.PIXI.TextMetrics = {measureText: (text, style) =>
    ({maxLineWidth:text.length * (style.fontFamily === ns.api.chineseFont ? 4 : 8)})};
  try {
    heading.updateText();
    assert.equal(heading.pivot.x,-5);
    heading.updateText();
    assert.equal(heading.pivot.x,-5);
    ns.state.gachaTextMode=()=>"original";
    heading.updateText();
    assert.equal(heading.pivot.x,3);
  } finally {
    context.PIXI.TextMetrics = originalMetrics;
    ns.state.gachaTextMode = gachaMode;
  }
}

const presentSamples = [
  ["世界探索で発見！", "在世界探索中发现！"],
  ["「シハツクリサリス」討伐戦　参加報酬", "「始发之蛹」讨伐战参与奖励"],
  ["「未収録のボス Ａ１」発見者報酬", "「未収録のボス Ａ１」发现者奖励"],
  ["毛玉１００個もらえる！100日間毎日無料ガチャ", "可获得 １００ 个毛球！连续 100 天每日免费抽卡"],
  ["イベントレイドボスを2回召喚しよう 達成報酬", "召唤活动突袭首领 2 次的达成奖励"],
  ["ミストレコラボ記念！探索へ行こう 2/6 達成報酬", "迷雾列车少女联动纪念！出发去探索 2/6 达成奖励"],
  ["デイリー探訪　達成報酬", "每日任务巡礼 达成奖励"],
  ["緊急共闘作戦　その3　達成報酬", "紧急协同作战 第3部分的达成奖励"],
  ["「毎月7日or27日はナズナの日！虹の昇華石ステージ」の勲章3 獲得報酬", "「每月 7 日或 27 日是荠菜之日！虹之升华石关卡」勋章 3 获得奖励"],
  ["ログインボーナス694日目", "登录奖励 第694天"],
  ["ミストレコラボ記念！ログインボーナス 3日目", "迷雾列车少女联动纪念！登录奖励 第3天"],
  ["新春 2027 ログインボーナス 18日目", "新春 2027登录奖励 第18天"],
  ["花の祭り2027イベント報酬", "花の祭り2027 活动奖励"],
  ["メンテナンス延長のお詫び", "维护延长补偿"],
  ["2026/11/27 緊急メンテナンスのお詫び", "2026/11/27 紧急维护补偿"],
  ["11月27日 臨時メンテナンスのお詫び", "11月27日临时维护补偿"],
  ["デイリーミッション達成報酬", "每日任务奖励"],
  ["ウィークリーミッション 報酬", "每周任务奖励"],
  ["  <font color='#ffaabb'>ログインボーナス694日目</font>", "  <font color='#ffaabb'>ログインボーナス694日目</font>"],
  ["このログインボーナスのお知らせ", "このログインボーナスのお知らせ"],
];
for (const [source, expected] of presentSamples) {
  assert.equal(ns.api.translatePresentSource(source), expected, source);
  assert.equal(ns.api.numbers(source), ns.api.numbers(expected), source);
  assert.equal(ns.api.sameTags(source, expected), true, source);
}
const stageCases = [
  ["月曜極限任務　選ばれし者の試練", "周一极限任务　天选者的试炼"],
  ["火曜極限任務　選ばれし者の試練", "周二极限任务　天选者的试炼"],
  ["木曜極限任務 選ばれし者の試練", "周四极限任务　天选者的试炼"],
  ["金曜極限任務　選ばれし者の試練", "周五极限任务　天选者的试炼"],
  ["第一部 任務1　フォス丘陵地", "第一部 任务1　芙丝丘陵"],
  ["1-1　橋の下奇襲戦", "1-1　桥下奇袭战"],
  ["第四部　討伐任務9-5", "第四部　讨伐任务9-5"],
  ["第２５０階層 ターン制限:９９", "第２５０层　回合限制：９９"],
  ["コア級(高難易度★6)", "核心级（高难度★6）"],
  ["被ダメージを80000以下でクリア", "受到的伤害不超过80000并通关"],
  ["メインストーリー第4部 最終任務・後編", "主线故事第4部　最终任务·后篇"],
  ["メインストーリー第7部 任務10", "主线故事第7部　任务10"],
  ["一話　初仕事", "一话　初次任务"],
  ["月曜任務　ウィンターローズ防衛戦", "周一任务　冬之蔷薇防卫战"],
  ["黄金の世界花『ザフラ・アルアマル』", "黄金世界花「扎夫拉·阿马尔」"],
  ["Lv.250  オヨゲナイモムシ", "Lv.250  不会游泳的毛虫"],
  ["LV??　カラクリメガロマックス", "LV??　机关巨无霸"],
  ["Lv.250  未収録の害虫", "Lv.250  未収録の害虫"],
];
for (const [source,expected] of stageCases) assert.equal(ns.api.transform(source),expected,source);
for (const [source, expected] of [
  ["凍てつく銀の暗殺者", "冰封的银色暗杀者"],
  ["碧き楽園の狂信徒", "碧绿乐园的狂信徒"],
  ["燦々たる虚像の英雄", "耀眼的虚像英雄"],
  ["幽谷に彷徨う月の姫", "徘徊幽谷的月之公主"],
  ["焦がれる丘園の怪物", "憧憬丘园的怪物"],
  ["夢見る箱庭の古竜", "箱庭中做梦的古龙"],
]) {
  assert.equal(ns.api.transform(source), expected);
  assert.equal(ns.api.getMissionEntry(source), expected);
  assert.equal(catalog.ui.leaderCard.titles[source], expected);
  assert.equal(ns.api.transform(`【封印の古代花騎士】　${source}`), `【被封印的古代花骑士】　${expected}`);
  assert.equal(ns.api.transform(`封印の古代花騎士『${source}』`), `被封印的古代花骑士『${expected}』`);
}
assert.equal(ns.api.transform("VS楽園の創始者"), "挑战乐园的创始者");
assert.equal(ns.api.translatePattern("VS封印の古代花騎士「VS暗殺者シター」をクリアする",
  ns.state.catalog.ui.compiledMissionPatterns), "通关对战被封印的古代花骑士的关卡「VS 暗杀者西塔」");
assert.equal(ns.api.translateStageEnemy("終焉の門番"),"終焉の門番");
const mapSource = "断崖の水都ロータスルート";
class MapLayer {
  addCenterAlignedText(source) { return new PixiText(source); }
}
ns.api.installWrapBounds({scenedata:{SceneTrueWorldMap:{AbstractTrueWorldMapLayer:MapLayer}}});
const place = new MapLayer().addCenterAlignedText(mapSource);
place.updateText();
assert.equal(place.text,mapSource);
assert.equal(ns.getMeta(place).rendered.output,"断崖水都莲花航路");
const unknownPlace = new MapLayer().addCenterAlignedText("未知の緯度");
assert.equal(ns.getMeta(unknownPlace).scope,undefined);
const spoiler = Object.keys(folders.ui.json["stage-confirmations.json"].htmlEntries)[0];
const translatedSpoiler = ns.api.translateRichSource(spoiler);
assert.match(translatedSpoiler,/千年前的威胁篇/u);
assert.equal(ns.api.sameTags(spoiler,translatedSpoiler),true);
const hintLayout = "dialog_stage_clear_hint";
const hintGame = { ui: { layout: { Layouter: class { getText() { return new PixiText(); } } } },
  consts: { layouts: { [hintLayout]: hintLayout, event_karakuri_confirmation: "event_karakuri_confirmation" }, components: {} } };
ns.api.installLayouter(hintGame);
for (const layout of [hintLayout, "event_karakuri_confirmation"]) {
  const dialog = Object.assign(new hintGame.ui.layout.Layouter(), { _layoutName: layout });
  const field = dialog.getText("abilityName2");
  field.text = "3回回避するごとに、害虫弱体化";
  field.updateText();
  assert.equal(ns.getMeta(field).rendered.output, "每回避3次，害虫弱化");
  assert.equal(ns.getMeta(field).bounds[0], layout === hintLayout ? 550 : 240);
  assert.equal(field.text, "3回回避するごとに、害虫弱体化");
  assert.equal(ns.getMeta(dialog.getText("other")).scope, undefined);
}
const [giftSource, giftOutput] = presentSamples[0];
assert.equal(ns.api.transform(giftSource), giftSource);
assert.match(Object.assign(new NewsParam(), { textSubB: giftSource }).createBase().text, /\n原版分行$/u);
const received = "配布日：2026/11/01 09:15:02 受取期限：2027/01/02 23:59:59";
const accepted = "受取日：2026/11/01 09:15:02 受取期限：無期限";
for (const [width, y, dateY, source, date, dateOutput] of [
  [385, 36, 70, giftSource, received, "分发日期：2026/11/01 09:15:02 领取期限：2027/01/02 23:59:59"],
  [450, 48, 88, presentSamples[8][0], accepted, "领取日期：2026/11/01 09:15:02 领取期限：无期限"],
]) {
  wrapGame.system = { Platform: { isPCHTML5: width === 385 } };
  const row = Object.assign(new PresentParam(), { width, y, TEXT_POS_Y: dateY, textSubA: source, textSubB: date,
    WORDWRAPWIDTH_PC: 385, WORDWRAPWIDTH_SP: 450 }).create();
  assert.equal(row.text, source);
  assert.deepEqual(Array.from(ns.getMeta(row).bounds), [width, dateY - y - 2]);
  assert.equal(ns.getMeta(row).scope.minFontSize, 8);
  row.updateText();
  assert.equal(ns.getMeta(row).rendered.output, source === giftSource ? giftOutput : presentSamples[8][1]);
  const field = row.getChildByName("subB");
  assert.equal(field.text, date);
  const [dateWidth, , singleLine] = ns.getMeta(field).scope.bounds;
  assert.equal(dateWidth, width);
  assert.equal(singleLine, true);
  field.updateText();
  assert.equal(ns.getMeta(field).rendered.output, dateOutput);
}

const glossaryGame = {
  ui: { layout: { Layouter: class { getText() { return new PixiText(); } } } },
  consts: {
    layouts: { workroom_glossary: "glossary", workroom_glossary_list: "glossary-row" },
    components: { workroom_glossary: { nameText: "name", readingText: "reading" },
      workroom_glossary_list: { titleText: "title" } },
  },
};
ns.api.installLayouter(glossaryGame);
const treeName = "生命樹ナーエ";
const protectedTreeName = ns.api.otherEntityText.has(treeName);
ns.api.otherEntityText.add(treeName);
try {
  for (const [layout, fieldName] of [["glossary", "name"], ["glossary-row", "title"]]) {
    const layouter = Object.assign(new glossaryGame.ui.layout.Layouter(), { _layoutName: layout });
    const field = layouter.getText(fieldName);
    field.text = treeName;
    field.updateText();
    assert.equal(field.text, treeName);
    assert.equal(ns.getMeta(field).rendered.output, "生命树娜艾");
    assert.equal(field.drawnStyle.fontFamily, ns.api.chineseFont);
  }
  const reading = Object.assign(new glossaryGame.ui.layout.Layouter(), { _layoutName: "glossary" }).getText("reading");
  assert.equal(ns.getMeta(reading).scope, undefined);
  assert.equal(ns.api.transform(treeName), treeName);
} finally {
  if (!protectedTreeName) ns.api.otherEntityText.delete(treeName);
}

const archiveReportFixture = Object.entries(catalog.ui.scopedEntries.archiveBody)
  .find(([source]) => source.startsWith("【フォスの花嫁】"));
const archiveColorFixture = "<font color=#FF8E00>試験</font>";
const archiveColorTarget = "<font color=#FF8E00>测试</font>";
const colorCode = (source) => source.replace(/color=(#[0-9A-F]{6})/gu, "color='$1'");
const archiveUtil = { ...StringUtil, replaceColorCode: colorCode };
class ArchiveGlossary {
  setDescriptionText() {
    return archiveUtil.convertHtml(archiveUtil.replaceColorCode(this._selectBannerData.text), textStyle());
  }
}
class ArchiveReport {
  createText() {
    return archiveUtil.convertHtml(this.masterAlbumReportData.text, textStyle());
  }
}
class ArchiveCardParameter {
  setValentineParameter(card) {
    this._message = card.message.replaceAll("<br>", "\n").replace("%user%", archiveUser.UserName);
    const signature = this._message.lastIndexOf("\n");
    this._rightText = this._message.slice(signature);
    this._message = this._message.slice(0, signature);
  }
}
class ArchiveCardScene {
  setText(field) { field.style.lineHeight = 26; }
}
const archiveUser = { UserName: "$&・ウェスレイ" };
const archiveGame = {
  scenes: { SceneWorkRoomGlossary: ArchiveGlossary, SceneWorkRoomDReportInternal: ArchiveReport,
    CharacterMessageCardParameter: ArchiveCardParameter, SceneCharacterMessageCard: ArchiveCardScene,
    MessageType: { TEXT: 1 } },
  util: { StringUtil: archiveUtil },
  userdata: { UserData: { Instance: archiveUser } },
};
ns.api.installRichItemMessages(archiveUtil);
ns.api.installArchive(archiveGame);
ns.api.installArchive(archiveGame);
const archiveBody = ns.state.catalog.ui.scopedEntries.archiveBody;
archiveBody[archiveColorFixture] = archiveColorTarget;
const archiveExample = Object.freeze({ text: archiveColorFixture });
const glossaryOutput = Object.assign(new ArchiveGlossary(), { _selectBannerData: archiveExample }).setDescriptionText();
assert.equal(glossaryOutput.text, "<style_0>测试</style_0>");
assert.equal(glossaryOutput.styles.style_0.fill, "#FF8E00");
assert.equal(glossaryOutput.styles.style_0.fontFamily, ns.api.chineseFont);
assert.equal(archiveUtil.replaceColorCode(archiveExample.text), colorCode(archiveColorFixture));
assert.equal(archiveUtil.convertHtml(colorCode(archiveColorFixture), textStyle()).text, "<style_0>試験</style_0>");
delete archiveBody[archiveColorFixture];
const originalReport = Object.freeze({ text: archiveReportFixture[0] });
const archiveOutput = Object.assign(new ArchiveReport(), { masterAlbumReportData: originalReport }).createText();
assert.match(archiveOutput.text, /^【芙丝的新娘】/u);
assert.equal(archiveOutput.styles.style_0.fill, "#FF8E00");
assert.equal(originalReport.text, archiveReportFixture[0]);

const [archiveCardSource, archiveCardTarget] = Object.entries(catalog.ui.scopedEntries.archiveCard)
  .find(([source]) => source.startsWith("%user%") && source.includes("チョコです"));
const archiveCard = Object.freeze({messageType:1, message:archiveCardSource});
const archiveParameter = new ArchiveCardParameter();
archiveParameter.setValentineParameter(archiveCard);
const renderedCard = archiveCardTarget.replace("%user%", () => archiveUser.UserName).split("<br>");
assert.equal(archiveParameter._message, renderedCard.slice(0, -1).join("\n"));
assert.equal(archiveParameter._rightText, "\n" + renderedCard.at(-1));
const archiveScene = Object.assign(new ArchiveCardScene(), {_characterMessageCardParameter:archiveParameter});
const archiveText = new PixiText(archiveParameter._message);
archiveScene.setText(archiveText);
archiveText.updateText();
assert.equal(ns.getMeta(archiveText).rendered.output, archiveParameter._message);
assert.equal(archiveText.drawnStyle.fontFamily, ns.api.chineseFont);
archiveParameter.setValentineParameter({messageType:1, message:"未収録のカード<br>署名"});
archiveText.text = archiveParameter._message;
archiveScene.setText(archiveText);
archiveText.updateText();
assert.equal(ns.getMeta(archiveText).scope, undefined);
assert.equal(archiveText.drawnStyle.fontFamily, "migmix1M");

console.log("OK: 剧情 BIN 基线哈希、剧情规则边界和回退、Hook 叠加、实体索引、模板渲染和原文保护");

await import("./verify-voice-subtitles.mjs");
