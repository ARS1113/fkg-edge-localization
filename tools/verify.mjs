import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const localeSchema = require("../src/shared/locale-schema.js");

const root = new URL("../", import.meta.url);
const read = name => readFileSync(new URL(name,root),"utf8").replace(/^\uFEFF/u,"");
const parse = name => JSON.parse(read(name));
const catalogRoot = "locales/zh-CN/";
const folders = Object.fromEntries([
  ["ui","ui and others"],["stages","stages"],["items","items"],["equipment","equipment"],
  ["garden","garden"],["archive","archive"],["flower-memory","flower-memory"],
  ["skills","skills"],["characters","characters"],["voice-subtitles","voice-subtitles"],
].map(([key,dir]) => [
  key,{json:Object.fromEntries(
    readdirSync(new URL(catalogRoot+dir+"/",root)).filter(name=>name.endsWith(".json")).map(name=>[name,parse(catalogRoot+dir+"/"+name)])
  )},
]));
folders.stories = { json: { "story-index.json": parse(catalogRoot + "stories/story-index.json") } };

const warnings = [];
const background = vm.createContext({console:{...console,warn:(...args)=>warnings.push(args)},chrome:{runtime:{onMessage:{addListener(){}}}}});
background.importScripts = filename => {
  assert.ok(["src/shared/locale-schema.js", "src/shared/story-schema.js"].includes(filename), "unexpected importScripts: " + filename);
  vm.runInContext(read(filename),background,{filename});
};
vm.runInContext(read("background.js"),background,{filename:"background.js"});
assert.equal(background.buildStoryRules, undefined);
assert.equal(background.updateStoryRedirects, undefined);
const catalog = background.buildCatalog(folders);
assert.ok(catalog.storyIndex && catalog.storyIndex.counts.stories >= 962);
assert.equal(catalog.characters.some((p) => Object.hasOwn(p, "loginBonusEntries") || Object.hasOwn(p, "loginBonusReview")), false);
const maintenanceCharacters = localeSchema.extractCharactersFromFiles(folders.characters.json);
assert.equal(maintenanceCharacters.length, catalog.characters.length);
const reviewProfileKey = (p) => `${p?.baseName ?? ""}\0${p?.variant ?? ""}\0${p?.displayName ?? ""}\0${(p?.masterCharacterIds ?? []).join(",")}`;
const maintenanceReviewByKey = new Map(maintenanceCharacters.map((p) => [reviewProfileKey(p), p]));
const reviewOf = (p) => maintenanceReviewByKey.get(reviewProfileKey(p)) ?? p;
{
  // Exercise the extension's paginated DirectoryEntry API, global concurrency cap,
  // voice-subtitle IPC stripping, and repeated basenames.
  const reader = vm.createContext({window:{},console});
  reader.window.parent = reader.window;
  vm.runInContext(read("src/shared/locale-schema.js"),reader,{filename:"src/shared/locale-schema.js"});
  vm.runInContext(read("catalog-reader.js"),reader,{filename:"catalog-reader.js"});
  let inflight = 0, peakInflight = 0;
  const directory = (name,children) => ({name,isDirectory:true,createReader() {
    let offset = 0;
    return {readEntries(resolve) { resolve(children.slice(offset,offset+=2)); }};
  }});
  const file = (name,value) => ({name,isFile:true,file(resolve) {
    inflight++;
    if (inflight > peakInflight) peakInflight = inflight;
    resolve({text:async()=>{
      await Promise.resolve();
      const text = JSON.stringify(value);
      inflight--;
      return text;
    }});
  }});
  const tree = directory("story-meta",[
    file("story-frost-little-thorn.json",{entries:{}}),
    directory("speakers",[file("01.json",{})]),
    directory("ignored",[file("01.json",{})]),
  ]);
  const result = await reader.readFolder({getDirectory(path,options,resolve){resolve(tree);}},"story-meta");
  assert.deepEqual(Object.keys(result.json),["story-frost-little-thorn.json"]);

  // Verify global concurrency cap across 40 concurrent files
  peakInflight = 0;
  const manyTree = directory("characters", Array.from({length: 40}, (_, i) => file(`c-${i}.json`, {i})));
  const manyResult = await reader.readFolder({getDirectory(path,options,resolve){resolve(manyTree);}},"characters");
  assert.equal(Object.keys(manyResult.json).length, 40);
  assert.ok(peakInflight <= 16, `expected peak concurrency <= 16, got ${peakInflight}`);

  // Verify voice-subtitle IPC stripping drops ja/source while preserving zhCN identically
  const voiceTree = directory("voice-subtitles", [
    file("hanamomo.json", {
      characterVersion: "花桃",
      voices: {
        "c/131913/fkg_generalvoice001": { ja: "こんにちは", zhCN: "你好", source: "transcribe-provenance" },
      },
    }),
  ]);
  const voiceResult = await reader.readFolder({getDirectory(path,options,resolve){resolve(voiceTree);}},"voice-subtitles");
  const strippedPayload = JSON.stringify(voiceResult.json);
  assert.equal(strippedPayload.includes("transcribe-provenance"), false);
  assert.equal(strippedPayload.includes("こんにちは"), false);
  assert.equal(voiceResult.json["hanamomo.json"].bundle, "voice-subtitles");
  assert.equal(voiceResult.json["hanamomo.json"].voices["c/131913/fkg_generalvoice001"], "你好");

  // Verify character IPC stripping drops loginBonusEntries/loginBonusReview while keeping runtime voice entries
  const charTree = directory("characters", [
    file("suiren.json", {
      schemaVersion: 2,
      samePersonId: 123,
      baseName: "スイレン",
      variants: [{
        variant: "",
        displayName: "睡莲",
        masterCharacterIds: [121301],
        entries: { "スイレン": "睡莲" },
        loginBonusVoiceEntries: { "c/121301/fkg_loginbonus": "欢迎回来" },
        loginBonusEntries: { "おかえりなさい": "欢迎回来" },
        loginBonusReview: [{ audioResource: "c/121301/fkg_loginbonus", association: "direct-audio" }],
      }],
    }),
  ]);
  const charResult = await reader.readFolder({getDirectory(path,options,resolve){resolve(charTree);}},"characters");
  const strippedCharPayload = JSON.stringify(charResult.json);
  assert.equal(strippedCharPayload.includes("loginBonusEntries"), false);
  assert.equal(strippedCharPayload.includes("loginBonusReview"), false);
  assert.equal(charResult.json["suiren.json"].bundle, "characters");
  assert.equal(charResult.json["suiren.json"].characters[0].loginBonusVoiceEntries["c/121301/fkg_loginbonus"], "欢迎回来");
}
for (const [fileName, doc] of Object.entries(folders["voice-subtitles"].json)) {
  const parsed = localeSchema.extractVoiceEntriesFromFile(doc, fileName);
  assert.ok(parsed.valid, "invalid voice-subtitles file: " + fileName);
  for (const item of parsed.entries) assert.equal(catalog.voiceSubtitles[item.resource], item.zhCN);
}
const additionalFourPanelIds = new Set([103501001, 145101001]);
const additionalFourPanelCount = catalog.characters.filter(({ masterCharacterIds }) =>
  masterCharacterIds?.some(id => additionalFourPanelIds.has(id))).length;
const anemoneProfiles = catalog.characters.filter(({ baseName }) => baseName === "アネモネ");
assert.equal(anemoneProfiles.filter(({ skinNames }) => !skinNames).length, 12);
assert.equal(anemoneProfiles.filter(({ skinNames }) => skinNames).length, 8);
assert.equal(new Set(anemoneProfiles.flatMap(({ masterCharacterIds }) => masterCharacterIds)).size, 48);
const nemunokiProfiles = catalog.characters.filter(({ baseName }) => baseName === "ネムノキ");
assert.equal(nemunokiProfiles.filter(({ skinNames }) => !skinNames).length, 11);
assert.equal(nemunokiProfiles.filter(({ skinNames }) => skinNames).length, 7);
assert.equal(new Set(nemunokiProfiles.flatMap(({ masterCharacterIds }) => masterCharacterIds)).size, 40);
const ancientKnightNames = new Set(["タケ", "ヒャクニチソウ", "スイカズラ", "コルベット"]);
const ancientKnightProfiles = catalog.characters.filter(({ baseName }) => ancientKnightNames.has(baseName));
const corbettProfiles = ancientKnightProfiles.filter(p => p.baseName === "コルベット");
assert.deepEqual(Array.from(corbettProfiles, p => p.displayName).sort(), ["珂尔贝特", "珂尔贝特(泳装)", "珂尔贝特(万圣节)", "珂尔贝特(平行弥赛亚)"].sort());
assert.equal(corbettProfiles.find(p => !p.variant).entries["拘束解除・黄金剣コルベット"], "解除拘束·黄金剑珂尔贝特");
for (const [ja, zh] of [["槍", "枪"], ["斧", "斧"]]) {
  assert.equal(corbettProfiles.find(p => !p.variant).entries["拘束解除・想装アクレギア-" + ja], "解除拘束·想装阿奎莱吉亚-" + zh);
  assert.equal(catalog.ui.entries["拘束解除・想装アクレギア-" + ja], undefined);
}
assert.equal(corbettProfiles.find(p => !p.variant).entries["食む棘槍イラ"], "噬棘之枪伊拉");
assert.equal(corbettProfiles.find(p => !p.variant).entries["癒えぬ血斧ラス"], "不愈血斧拉斯");
for (const removed of ["食む棘槍イラ", "癒えぬ血斧ラス", "アイテル・ドレス", "エクスキュート・ワルツ", "ディヴォーテッド・ワルツ", "炎幻術・茶花炎流弾", "幻影水流弾", "清淑の陽装", "スカラベの益虫", "仏の観石の鉢", "蓬莱の玉の枝", "火鼠の衣", "龍の首の珠", "燕の子安貝"]) {
  assert.equal(catalog.ui.entries[removed], undefined);
}
assert.equal(ancientKnightProfiles.filter(({ skinNames }) => !skinNames).length, 17);
assert.equal(ancientKnightProfiles.filter(({ skinNames }) => skinNames).length, 2);
assert.equal(new Set(ancientKnightProfiles.flatMap(({ masterCharacterIds }) => masterCharacterIds)).size, 53);
assert.equal(ancientKnightProfiles.flatMap((p) => Object.keys(reviewOf(p).loginBonusEntries ?? {})).length, 20);
const cattleyaProfiles = catalog.characters.filter(({ baseName }) => baseName === "カトレア");
assert.equal(cattleyaProfiles.filter(({ skinNames }) => !skinNames).length, 8);
assert.equal(cattleyaProfiles.filter(({ skinNames }) => skinNames).length, 5);
assert.equal(new Set(cattleyaProfiles.flatMap(({ masterCharacterIds }) => masterCharacterIds)).size, 30);
assert.equal(cattleyaProfiles.flatMap((p) => Object.keys(reviewOf(p).loginBonusEntries ?? {})).length, 11);
const shirotaegikuProfiles = catalog.characters.filter(({ baseName }) => baseName === "シロタエギク");
assert.equal(shirotaegikuProfiles.filter(({ skinNames }) => !skinNames).length, 7);
assert.equal(shirotaegikuProfiles.filter(({ skinNames }) => skinNames).length, 4);
assert.equal(new Set(shirotaegikuProfiles.flatMap(({ masterCharacterIds }) => masterCharacterIds)).size, 25);
assert.equal(shirotaegikuProfiles.flatMap((p) => Object.keys(reviewOf(p).loginBonusEntries ?? {})).length, 8);
const cyclamenProfiles = catalog.characters.filter(({ baseName }) => baseName === "シクラメン");
assert.equal(cyclamenProfiles.filter(({ skinNames }) => !skinNames).length, 7);
assert.equal(cyclamenProfiles.filter(({ skinNames }) => skinNames).length, 5);
assert.equal(new Set(cyclamenProfiles.flatMap(({ masterCharacterIds }) => masterCharacterIds)).size, 29);
assert.equal(cyclamenProfiles.flatMap((p) => Object.keys(reviewOf(p).loginBonusEntries ?? {})).length, 10);
const higanbanaProfiles = catalog.characters.filter(({ baseName }) => baseName === "ヒガンバナ");
assert.equal(higanbanaProfiles.filter(({ skinNames }) => !skinNames).length, 6);
assert.equal(higanbanaProfiles.filter(({ skinNames }) => skinNames).length, 1);
assert.equal(new Set(higanbanaProfiles.flatMap(({ masterCharacterIds }) => masterCharacterIds)).size, 19);
assert.equal(higanbanaProfiles.flatMap((p) => Object.keys(reviewOf(p).loginBonusEntries ?? {})).length, 7);
const enoteraProfiles = catalog.characters.filter(({ baseName }) => baseName === "エノテラ");
assert.equal(enoteraProfiles.filter(({ skinNames }) => !skinNames).length, 9);
assert.equal(enoteraProfiles.filter(({ skinNames }) => skinNames).length, 6);
assert.equal(new Set(enoteraProfiles.flatMap(({ masterCharacterIds }) => masterCharacterIds)).size, 36);
assert.equal(enoteraProfiles.flatMap((p) => Object.keys(reviewOf(p).loginBonusEntries ?? {})).length, 13);
const manryouProfiles = catalog.characters.filter(({ baseName }) => baseName === "マンリョウ");
const snowdropProfiles = catalog.characters.filter(({ baseName }) => baseName === "スノードロップ");
const lavenderProfiles = catalog.characters.filter(({ baseName }) => baseName === "ラベンダー");
const serruriaProfiles = catalog.characters.filter(({ baseName }) => baseName === "セルリア");
const oshiroibanaProfiles = catalog.characters.filter(({ baseName }) => baseName === "オシロイバナ");
const sankakusabotenProfiles = catalog.characters.filter(({ baseName }) => baseName === "サンカクサボテン");
const sabotenProfiles = catalog.characters.filter(({ baseName }) => baseName === "サボテン");
const isogikuProfiles = catalog.characters.filter(({ baseName }) => baseName === "イソギク");
const alstroemeriaProfiles = catalog.characters.filter(({ baseName }) => baseName === "アルストロメリア");
const kitsunenobotanProfiles = catalog.characters.filter(({ baseName }) => baseName === "キツネノボタン");
const saffronProfiles = catalog.characters.filter(({ baseName }) => baseName === "サフラン");
const heleniumProfiles = catalog.characters.filter(({ baseName }) => baseName === "ヘレニウム");
const ipheionProfiles = catalog.characters.filter(({ baseName }) => baseName === "イフェイオン");
const oncidiumProfiles = catalog.characters.filter(({ baseName }) => baseName === "オンシジューム");
const chocolateCosmosProfiles = catalog.characters.filter(({ baseName }) => baseName === "チョコレートコスモス");
const hototogisuProfiles = catalog.characters.filter(({ baseName }) => baseName === "ホトトギス");
const koonitabirakoProfiles = catalog.characters.filter(({ baseName }) => baseName === "コオニタビラコ");
const hinasouProfiles = catalog.characters.filter(({ baseName }) => baseName === "ヒナソウ");
const sigillariaProfiles = catalog.characters.filter(({ baseName }) => baseName === "シギラリア");
const mintProfiles = catalog.characters.filter(({ baseName }) => baseName === "ミント");
const blueLotusProfiles = catalog.characters.filter(({ baseName }) => baseName === "ブルーロータス");
const hatsuyukisouProfiles = catalog.characters.filter(({ baseName }) => baseName === "ハツユキソウ");
const hanamomoProfiles = catalog.characters.filter(({ baseName }) => baseName === "ハナモモ");
const meconopsisProfiles = catalog.characters.filter(({ baseName }) => baseName === "メコノプシス");
const yukiyanagiProfiles = catalog.characters.filter(({ baseName }) => baseName === "ユキヤナギ");
const sangobanaProfiles = catalog.characters.filter(({ baseName }) => baseName === "サンゴバナ");
const kurumiProfiles = catalog.characters.filter(({ baseName }) => baseName === "クルミ");
const onamomiProfiles = catalog.characters.filter(({ baseName }) => baseName === "オナモミ");
const hagiProfiles = catalog.characters.filter(({ baseName }) => baseName === "ハギ");
const kukoProfiles = catalog.characters.filter(({ baseName }) => baseName === "クコ");
const hennaProfiles = catalog.characters.filter(({ baseName }) => baseName === "ヘナ");
const sakuraProfiles = catalog.characters.filter(({ baseName }) => baseName === "サクラ");
const suirenProfiles = catalog.characters.filter(({ baseName }) => baseName === "スイレン");
const waremokouProfiles = catalog.characters.filter(({ baseName }) => baseName === "ワレモコウ");
const apricotProfiles = catalog.characters.filter(({ baseName }) => baseName === "アプリコット");
const tsutsujiProfiles = catalog.characters.filter(({ baseName }) => baseName === "ツツジ");
const shuumeigikuProfiles = catalog.characters.filter(({ baseName }) => baseName === "シュウメイギク");
const plumeriaProfiles = catalog.characters.filter(({ baseName }) => baseName === "プルメリア");
const enishidaProfiles = catalog.characters.filter(({ baseName }) => baseName === "エニシダ");
const ganraikouProfiles = catalog.characters.filter(({ baseName }) => baseName === "ガンライコウ");
const stargrassProfiles = catalog.characters.filter(({ baseName }) => baseName === "スターグラス");
const taccaProfiles = catalog.characters.filter(({ baseName }) => baseName === "タッカ・シャントリエリ");
const suisenProfiles = catalog.characters.filter(({ baseName }) => baseName === "スイセン");
const ryeProfiles = catalog.characters.filter(({ baseName }) => baseName === "ライムギ");
const dendrobiumProfiles = catalog.characters.filter(({ baseName }) => baseName === "デンドロビウム");
const ivyProfiles = catalog.characters.filter(({ baseName }) => baseName === "アイビー");
const aburanaProfiles = catalog.characters.filter(({ baseName }) => baseName === "アブラナ");
const geraniumProfiles = catalog.characters.filter(({ baseName }) => baseName === "ゼラニウム");
const delphiniumProfiles = catalog.characters.filter(({ baseName }) => baseName === "デルフィニウム");
const bupleurumProfiles = catalog.characters.filter(({ baseName }) => baseName === "ブプレウルム");
const durantaProfiles = catalog.characters.filter(({ baseName }) => baseName === "デュランタ");
const achilleaProfiles = catalog.characters.filter(({ baseName }) => baseName === "アキレア");
const chicoreProfiles = catalog.characters.filter(({ baseName }) => baseName === "チコレ");
const chishaProfiles = catalog.characters.filter(({ baseName }) => baseName === "チシャ");
const aeoniumProfiles = catalog.characters.filter(({ baseName }) => baseName === "アエオニウム");
const saintpauliaProfiles = catalog.characters.filter(({ baseName }) => baseName === "セントポーリア");
const umeProfiles = catalog.characters.filter(({ baseName }) => baseName === "ウメ");
const kuroyuriProfiles = catalog.characters.filter(({ baseName }) => baseName === "クロユリ");
const nadeshikoProfiles = catalog.characters.filter(({ baseName }) => baseName === "ナデシコ");
const katabamiProfiles = catalog.characters.filter(({ baseName }) => baseName === "カタバミ");
assert.equal(katabamiProfiles.find(p => p.masterCharacterIds.includes(124601001))?.skinNames?.["4コマ劇場"], "4格剧场");
const shakuyakuProfiles = catalog.characters.filter(({ baseName }) => baseName === "シャクヤク");
const hopProfiles = catalog.characters.filter(({ baseName }) => baseName === "ホップ");
const curcumaProfiles = catalog.characters.filter(({ baseName }) => baseName === "クルクマ");
const ojigisouProfiles = catalog.characters.filter(({ baseName }) => baseName === "オジギソウ");
const cowslipProfiles = catalog.characters.filter(({ baseName }) => baseName === "カウスリップ");
const hoshikujakuProfiles = catalog.characters.filter(({ baseName }) => baseName === "ホシクジャク");
const tarragonProfiles = catalog.characters.filter(({ baseName }) => baseName === "タラゴン");
const cardamineProfiles = catalog.characters.filter(({ baseName }) => baseName === "カルダミネ・リラタ");
const purplePansyProfiles = catalog.characters.filter(({ baseName }) => baseName === "パープルパンジー");
const bleedingHeartProfiles = catalog.characters.filter(({ baseName }) => baseName === "ヨウラクボタン");
const verbascumProfiles = catalog.characters.filter(({ baseName }) => baseName === "バーバスカム");
const tatsutasouProfiles = catalog.characters.filter(({ baseName }) => baseName === "タツタソウ");
const jasmineProfiles = catalog.characters.filter(({ baseName }) => baseName === "ジャスミン");
const cerastiumProfiles = catalog.characters.filter(({ baseName }) => baseName === "セラスチウム");
const edelweissProfiles = catalog.characters.filter(({ baseName }) => baseName === "エーデルワイス");
const blackBaccaraProfiles = catalog.characters.filter(({ baseName }) => baseName === "ブラックバッカラ");
const cymbidiumProfiles = catalog.characters.filter(({ baseName }) => baseName === "シンビジューム");
const snowflakeProfiles = catalog.characters.filter(({ baseName }) => baseName === "スノーフレーク");
const ginranProfiles = catalog.characters.filter(({ baseName }) => baseName === "ギンラン");
const daisyProfiles = catalog.characters.filter(({ baseName }) => baseName === "デージー");
const enokorogusaProfiles = catalog.characters.filter(({ baseName }) => baseName === "エノコログサ");
const germanIrisProfiles = catalog.characters.filter(({ baseName }) => baseName === "ジャーマンアイリス");
const gekkabijinProfiles = catalog.characters.filter(({ baseName }) => baseName === "ゲッカビジン");
const epidendrumProfiles = catalog.characters.filter(({ baseName }) => baseName === "エピデンドラム");
const momijiProfiles = catalog.characters.filter(({ baseName }) => baseName === "モミジ");
const lantanaProfiles = catalog.characters.filter(({ baseName }) => baseName === "ランタナ");
const violaProfiles = catalog.characters.filter(({ baseName }) => baseName === "ビオラ");
const oxalisProfiles = catalog.characters.filter(({ baseName }) => baseName === "オキザリス");
const baikamoProfiles = catalog.characters.filter(({ baseName }) => baseName === "バイカモ");
const warunasubiProfiles = catalog.characters.filter(({ baseName }) => baseName === "ワルナスビ");
const streptocarpusProfiles = catalog.characters.filter(({ baseName }) => baseName === "ストレプトカーパス");
const artemisiaProfiles = catalog.characters.filter(({ baseName }) => baseName === "アルテミシア");
const viburnumProfiles = catalog.characters.filter(({ baseName }) => baseName === "ビバーナム");
const angelicaProfiles = catalog.characters.filter(({ baseName }) => baseName === "アンゼリカ");
const verbenaProfiles = catalog.characters.filter(({ baseName }) => baseName === "クマツヅラ");
const inushoumaProfiles = catalog.characters.filter(({ baseName }) => baseName === "イヌショウマ");
for (const [profiles, versions, skins, ids, loginLines] of [
  [manryouProfiles, 4, 2, 15, 5],
  [snowdropProfiles, 5, 2, 17, 6],
  [lavenderProfiles, 5, 1, 17, 6],
  [serruriaProfiles, 5, 2, 18, 6],
  [oshiroibanaProfiles, 3, 2, 12, 4],
  [sankakusabotenProfiles, 4, 1, 15, 5],
  [sabotenProfiles, 4, 0, 13, 5],
  [isogikuProfiles, 5, 4, 20, 6],
  [alstroemeriaProfiles, 4, 2, 15, 5],
  [kitsunenobotanProfiles, 2, 3, 10, 3],
  [saffronProfiles, 6, 2, 23, 7],
  [heleniumProfiles, 4, 2, 15, 5],
  [ipheionProfiles, 4, 2, 16, 5],
  [oncidiumProfiles, 6, 4, 23, 7],
  [chocolateCosmosProfiles, 3, 1, 12, 4],
  [hototogisuProfiles, 3, 1, 12, 4],
  [koonitabirakoProfiles, 4, 3, 15, 5],
  [hinasouProfiles, 4, 1, 13, 5],
  [sigillariaProfiles, 4, 3, 15, 5],
  [mintProfiles, 2, 1, 9, 3],
  [blueLotusProfiles, 2, 1, 8, 3],
  [hatsuyukisouProfiles, 5, 4, 21, 7],
  [hanamomoProfiles, 5, 1, 17, 6],
  [meconopsisProfiles, 5, 2, 18, 6],
  [yukiyanagiProfiles, 2, 1, 8, 3],
  [sangobanaProfiles, 2, 1, 9, 3],
  [kurumiProfiles, 3, 0, 10, 4],
  [onamomiProfiles, 1, 0, 4, 2],
  [hagiProfiles, 2, 0, 6, 3],
  [kukoProfiles, 4, 1, 13, 6],
  [hennaProfiles, 3, 0, 10, 4],
  [inushoumaProfiles, 2, 1, 8, 2],
  [sakuraProfiles, 4, 1, 14, 5],
  [suirenProfiles, 4, 6, 21, 5],
  [waremokouProfiles, 4, 1, 15, 5],
  [apricotProfiles, 4, 1, 14, 5],
  [tsutsujiProfiles, 4, 2, 16, 5],
  [shuumeigikuProfiles, 4, 1, 13, 5],
  [plumeriaProfiles, 4, 1, 15, 5],
  [enishidaProfiles, 3, 0, 9, 4],
  [ganraikouProfiles, 3, 1, 10, 4],
  [stargrassProfiles, 3, 3, 12, 3],
  [taccaProfiles, 3, 2, 11, 4],
  [suisenProfiles, 2, 0, 6, 3],
  [ryeProfiles, 1, 0, 3, 2],
  [dendrobiumProfiles, 5, 1, 18, 6],
  [ivyProfiles, 4, 0, 14, 5],
  [aburanaProfiles, 3, 1, 12, 4],
  [geraniumProfiles, 3, 1, 11, 4],
  [delphiniumProfiles, 3, 0, 11, 4],
  [bupleurumProfiles, 3, 1, 11, 4],
  [durantaProfiles, 3, 0, 10, 4],
  [achilleaProfiles, 2, 0, 7, 3],
  [chicoreProfiles, 2, 1, 8, 3],
  [chishaProfiles, 2, 1, 7, 2],
  [aeoniumProfiles, 1, 0, 4, 2],
  [saintpauliaProfiles, 3, 1, 12, 4],
  [umeProfiles, 3, 0, 10, 4],
  [kuroyuriProfiles, 3, 1, 11, 4],
  [nadeshikoProfiles, 3, 0, 10, 4],
  [katabamiProfiles, 3, 1, 12, 4],
  [shakuyakuProfiles, 3, 0, 9, 4],
  [hopProfiles, 3, 0, 11, 4],
  [curcumaProfiles, 3, 1, 10, 4],
  [ojigisouProfiles, 3, 1, 11, 4],
  [cowslipProfiles, 3, 0, 10, 4],
  [hoshikujakuProfiles, 3, 1, 11, 4],
  [tarragonProfiles, 3, 0, 9, 4],
  [cardamineProfiles, 3, 0, 9, 4],
  [purplePansyProfiles, 2, 2, 9, 3],
  [bleedingHeartProfiles, 2, 0, 7, 3],
  [verbascumProfiles, 2, 0, 6, 2],
  [tatsutasouProfiles, 2, 0, 6, 3],
  [jasmineProfiles, 2, 1, 8, 3],
  [cerastiumProfiles, 2, 0, 6, 3],
  [edelweissProfiles, 3, 1, 11, 4],
  [blackBaccaraProfiles, 3, 1, 11, 4],
  [cymbidiumProfiles, 3, 1, 12, 4],
  [snowflakeProfiles, 2, 1, 9, 3],
  [ginranProfiles, 3, 1, 11, 4],
  [daisyProfiles, 3, 0, 9, 4],
  [enokorogusaProfiles, 3, 1, 12, 4],
  [germanIrisProfiles, 3, 1, 12, 4],
  [gekkabijinProfiles, 3, 1, 11, 4],
  [epidendrumProfiles, 3, 0, 10, 4],
  [momijiProfiles, 3, 0, 10, 4],
  [lantanaProfiles, 3, 0, 11, 4],
  [violaProfiles, 3, 0, 9, 4],
  [oxalisProfiles, 3, 0, 11, 3],
  [baikamoProfiles, 3, 0, 11, 3],
  [warunasubiProfiles, 3, 4, 14, 4],
  [streptocarpusProfiles, 3, 0, 9, 4],
  [artemisiaProfiles, 3, 0, 11, 4],
  [viburnumProfiles, 3, 1, 12, 3],
  [angelicaProfiles, 3, 0, 10, 3],
  [verbenaProfiles, 3, 2, 11, 4],
]) {
  assert.equal(profiles.filter(p => !p.skinNames).length, versions);
  assert.equal(profiles.filter(p => p.skinNames).length, skins);
  assert.equal(new Set(profiles.flatMap(p => p.masterCharacterIds)).size, ids);
  assert.equal(profiles.flatMap(p => Object.keys(reviewOf(p).loginBonusEntries ?? {})).length, loginLines);
}
const firstTierProfiles = [anemoneProfiles, nemunokiProfiles, ancientKnightProfiles, cattleyaProfiles,
  shirotaegikuProfiles, cyclamenProfiles, higanbanaProfiles, enoteraProfiles, manryouProfiles, snowdropProfiles,
  lavenderProfiles, serruriaProfiles, oshiroibanaProfiles, sankakusabotenProfiles, sabotenProfiles,
  isogikuProfiles, alstroemeriaProfiles, kitsunenobotanProfiles, saffronProfiles,
  heleniumProfiles, ipheionProfiles, oncidiumProfiles, chocolateCosmosProfiles,
  hototogisuProfiles, koonitabirakoProfiles, hinasouProfiles, sigillariaProfiles, mintProfiles, blueLotusProfiles, hatsuyukisouProfiles,
  hanamomoProfiles, meconopsisProfiles, yukiyanagiProfiles, sangobanaProfiles, kurumiProfiles, onamomiProfiles, hagiProfiles].flat();
const secondTierProfiles = [...kukoProfiles, ...hennaProfiles, ...inushoumaProfiles, ...sakuraProfiles, ...suirenProfiles, ...waremokouProfiles, ...apricotProfiles, ...tsutsujiProfiles, ...shuumeigikuProfiles,
  ...plumeriaProfiles, ...enishidaProfiles, ...ganraikouProfiles, ...stargrassProfiles, ...taccaProfiles, ...suisenProfiles,
  ...ryeProfiles, ...dendrobiumProfiles, ...ivyProfiles, ...aburanaProfiles,
  ...geraniumProfiles, ...delphiniumProfiles, ...bupleurumProfiles, ...durantaProfiles,
  ...achilleaProfiles, ...chicoreProfiles, ...chishaProfiles, ...aeoniumProfiles, ...saintpauliaProfiles,
  ...umeProfiles, ...kuroyuriProfiles, ...nadeshikoProfiles, ...katabamiProfiles,
  ...shakuyakuProfiles, ...hopProfiles, ...curcumaProfiles, ...ojigisouProfiles,
  ...cowslipProfiles, ...hoshikujakuProfiles, ...tarragonProfiles, ...cardamineProfiles,
  ...purplePansyProfiles, ...bleedingHeartProfiles, ...verbascumProfiles, ...tatsutasouProfiles, ...jasmineProfiles, ...cerastiumProfiles,
  ...edelweissProfiles, ...blackBaccaraProfiles, ...cymbidiumProfiles, ...snowflakeProfiles,
  ...ginranProfiles, ...daisyProfiles, ...enokorogusaProfiles, ...germanIrisProfiles,
  ...gekkabijinProfiles, ...epidendrumProfiles, ...momijiProfiles, ...lantanaProfiles,
  ...violaProfiles, ...oxalisProfiles, ...baikamoProfiles,
  ...warunasubiProfiles, ...streptocarpusProfiles, ...artemisiaProfiles,
  ...viburnumProfiles, ...angelicaProfiles, ...verbenaProfiles];
const thirdTierProfiles = [];
for (const [name, personId, versions] of [
  ["ロイヤルプリンセス",14,[[111903,111904,411903,411904],[111923,111924,411923]]],
  ["ノヴァーリス",15,[[111905,111906,411905,411906],[111911,111912,411911]]],
  ["アジサイ",19,[[120203,120204,420203,420204],[120205,120206,420205,420206]]],
  ["ヒマワリ",4,[[120801,120802,420801,420802],[120853,120854,420853,420854]]],
  ["アカバナスイレン",22,[[121303,121304,421303,421304],[121311,121312,421311,421312]]],
  ["カサブランカ",34,[[122701,122702,422701,422702],[122733,122734,422733]]],
  ["ヤマユリ",54,[[122703,122704,422703,422704],[122739,122740,422739]]],
  ["スズラン",56,[[131401,131402,431401,431402],[131403,131404,431403]]],
  ["スミレ",57,[[131501,131502,431501,431502],[131509,131510,431509,431510]]],
  ["バラ",63,[[131905,131906,431905,431906],[131945,131946,431945]]],
  ["アマリリス",2,[[132001,132002,432001,432002],[132013,132014,432013,432014]]],
  ["ヒノキ",38,[[132101,132102,432101,432102],[132103,132104,432103]]],
  ["シロツメクサ",11,[[142201,142202,442201,442202],[142411,142412,442411]]],
  ["キンモクセイ",31,[[142401,142402,442401,442402],[143305,143306,443305]]],
  ["ヘリコニア",12,[[150605,150606,450605,450606],[152701,152702,452701,452702]]],
  ["レッドチューリップ",62,[[152705,152706,452705,452706],[152727,152728,452727]]],
  ["イエローチューリップ",45,[[152707,152708,452707,452708],[152729,152730,452729]]],
  ["パープルチューリップ",46,[[152709,152710,452709,452710],[152733,152734,452733]]],
  ["ホワイトチューリップ",47,[[152711,152712,452711,452712],[152731,152732,452731]]],
  ["レシュノルティア",73,[[113001,113002,413001,413002],[113101,113102,413101]]],
  ["ヒメユリ",74,[[122707,122708,422707,422708],[122737,122738,422737,422738]]],
  ["モモ",76,[[131911,131912,431911,431912],[131947,131948,431947]]],
  ["キルタンサス",78,[[132003,132004,432003,432004],[132009,132010,432009]]],
  ["ハナミズキ",84,[[153201,153202,453201],[153203,153204,453203,453204]]],
  ["オトギリソウ",93,[[143801,143802,443801,443802],[143803,143804,443803,443804]]],
  ["サザンクロス",95,[[133001,133002,433001,433002],[133003,133004,433003,433004]]],
  ["チェリーセージ",96,[[111103,111104,411103,411104],[111109,111110,411109,411110]]],
  ["ハナショウブ",98,[[140401,140402,440401,440402],[140403,140404,440403,440404]]],
  ["イオノシジウム",101,[[112809,112810,412809],[112815,112816,412815,412816]]],
  ["オオオニバス",109,[[121305,121306,421305],[121307,121308,421307]]],
  ["ナイトフロックス",307,[[154401,154402,454401,454402],[154407,154408,454407,454408]]],
  ["キンギョソウ",114,[[134101,134102,434101,434102],[134103,134104,434103,434104]]],
  ["ハリエンジュ",116,[[132405,132406,432405,432406],[132417,132418,432417]]],
  ["ススキ",118,[[143501,143502,443501,443502],[143503,143504,443503]]],
  ["ウサギノオ",119,[[133501,133502,433501],[133503,133504,433503,433504]]],
  ["ルナリア",120,[[150201,150202,450201,450202],[150205,150206,450205,450206]]],
  ["ローレンティア",122,[[140701,140702,440701,440702],[140703,140704,440703,440704]]],
  ["ペポ",132,[[124003,124004,424003],[124005,124006,424005]]],
  ["エキナセア",135,[[140809,140810,440809,440810],[140825,140826,440825,440826]]],
  ["サンダーソニア",141,[[122709,122710,422709,422710],[122723,122724,422723]]],
  ["ポインセチア",143,[[116001,116002,416001,416002],[116007,116008,416007,416008]]],
  ["ホーリー",145,[[116201,116202,416201,416202],[116203,116204,416203,416204]]],
  ["センリョウ",146,[[126501,126502,426501,426502],[126503,126504,426503]]],
  ["ユリ",152,[[122711,122712,422711,422712],[122729,122730,422729]]],
  ["アングレカム",724,[[112837,112838,412837]]],
  ["ミセバヤ",738,[[148103,148104,448103,448104]]],
  ["カベルネ・ソーヴィニヨン",777,[[130057,130058,430057]]],
  ["ユズ",531,[[113005,113006,413005,413006]]],
  ["フキ",548,[[110823,110824,410823,410824]]],
  ["ベッセラ",550,[[122719,122720,422719]]],
  ["コナギ",566,[[167907,167908,467907]]],
  ["グミ",595,[[130023,130024,430023,430024]]],
  ["ローマンカモミール",598,[[123501,123502,423501]]],
  ["リュウキンカ",608,[[162905,162906,462905]]],
  ["アイ",619,[[141601,141602,441601]]],
  ["ミソハギ",622,[[168303,168304,468303,468304]]],
  ["ヤツシロソウ",628,[[150707,150708,450707,450708]]],
  ["ブルースター",687,[[145001,145002,445001,445002]]],
  ["ゲッケイジュ",690,[[150013,150014,450013]]],
  ["ドラセナ",697,[[160045,160046,460045]]],
  ["パボニア",710,[[140107,140108,440107]]],
  ["アエルバ",721,[[112203,112204,412203,412204]]],
  ["ミスミソウ",314,[[112903,112904,412903]]],
  ["カンヒザクラ",339,[[131927,131928,431927,431928]]],
  ["トウカ",351,[[163501,163502,463501,463502]]],
  ["ウィンターコスモス",356,[[110813,110814,410813,410814]]],
  ["アヤメ",371,[[160409,160410,460409,460410]]],
  ["ボタンヅル",407,[[152913,152914,452913,452914]]],
  ["ノイバラ",425,[[111913,111914,411913,411914]]],
  ["シルフィウム",447,[[120827,120828,420827,420828]]],
  ["ウサギギク",449,[[120821,120822,420821]]],
  ["アナガリス",450,[[130905,130906,430905,430906]]],
  ["フィソステギア",454,[[151101,151102,451101,451102],[151103,151104,451103]]],
  ["プラム",465,[[131929,131930,431929]]],
  ["インクバナ",492,[[168001,168002,468001,468002]]],
  ["マツバボタン",519,[[148205,148206,448205,448206]]],
  ["ジューンベリー",596,[[131939,131940,431939]]],
  ["ディル",601,[[159603,159604,459603,459604]]],
  ["リンネソウ",605,[[120015,120016,420015,420016]]],
  ["バニラ",618,[[132807,132808,432807]]],
  ["ソヨゴ",621,[[116205,116206,416205]]],
  ["ペリストロフェ",625,[[134901,134902,434901]]],
  ["エリカ・クリスマスパレード",723,[[114209,114210,414209,414210]]],
  ["レインリリー",158,[[122003,122004,422003,422004]]],
  ["カイコウズ",187,[[122401,122402,422401,422402]]],
  ["イヌタデ",198,[[111601,111602,411601,411602]]],
  ["バンテイシ",202,[[154703,154704,454703]]],
  ["クリスマスベゴニア",241,[[119101,119102,419101,419102]]],
  ["オリーブ",244,[[113301,113302,413301,413302]]],
  ["ハナイ",264,[[160101,160102,460101,460102]]],
  ["マロニエ",288,[[139001,139002,439001]]],
  ["ウツギ",846,[[140201,140202,440201],[140203,140204,440203]]],
  ["リューココリーネ",83,[[152713,152714,452713,452714]]],
  ["リリオペ",184,[[142701,142702,442701,442702]]],
  ["メイゲツカエデ",230,[[135301,135302,435301,435302]]],
  ["カレンデュラ",298,[[110805,110806,410805,410806]]],
  ["オミナエシ",309,[[148401,148402,448401]]],
  ["カゲツ",446,[[110005,110006,410005,410006]]],
  ["ツワブキ",453,[[160809,160810,460809,460810]]],
  ["ネペタ",516,[[141115,141116,441115]]],
  ["アカネ",522,[[144701,144702,444701,444702]]],
  ["イワレンゲ",539,[[168103,168104,468103]]],
  ["ミズキ",580,[[153205,153206,453205,453206]]],
  ["ミヤマヨメナ",791,[[140843,140844,440843,440844],[140849,140850,440849]]],
  ["オトメツバキ",792,[[141709,141710,441709,441710],[141711,141712,441711]]],
  ["ヒヨコマメ",795,[[120041,120042,420041],[120063,120064,420063]]],
  ["サンカヨウ",841,[[146601,146602,446601],[146603,146604,446603]]],
  ["カノコソウ",714,[[150019,150020,450019,450020],[158403,158404,458403,458404]]],
  ["スパティフィラム",726,[[163401,163402,463401,463402],[163403,163404,463403]]],
  ["ウバユリ",751,[[122725,122726,422725],[122727,122728,422727]]],
  ["ケペラ",752,[[170001,170002,470001],[170011,170012,470011,470012]]],
  ["マカダミア",759,[[139503,139504,439503],[159503,159504,459503,459504]]],
  ["ヤコウボク",775,[[125613,125614,425613,425614],[125615,125616,425615,425616]]],
  ["ヒヤシンス",445,[[166701,166702,466701],[166707,166708,466707]]],
  ["ブラキカム",462,[[110819,110820,410819,410820],[110835,110836,410835,410836]]],
  ["イタドリ",547,[[121603,121604,421603],[121605,121606,421605]]],
  ["チェッカーベリー",597,[[114205,114206,414205,414206],[114211,114212,414211]]],
  ["クレピス",630,[[130815,130816,430815],[130823,130824,430823]]],
  ["ビロードアオイ",638,[[120103,120104,420103,420104],[120105,120106,420105]]],
  ["ジギタリス",648,[[164101,164102,464101],[164105,164106,464105]]],
  ["ミズアオイ",368,[[167901,167902,467901,467902],[167905,167906,467905]]],
  ["ワビスケ",372,[[141707,141708,441707],[141713,141714,441713,441714]]],
  ["トリトニア",382,[[160411,160412,460411],[160413,160414,460413,460414]]],
  ["ムギ",402,[[163505,163506,463505,463506],[163507,163508,463507,463508]]],
  ["コーレア",416,[[113003,113004,413003,413004],[113007,113008,413007,413008]]],
  ["アステリカリス",443,[[160807,160808,460807,460808],[160831,160832,460831,460832]]],
  ["クレソン",304,[[160301,160302,460301,460302],[160307,160308,460307,460308]]],
  ["ハゼラン",308,[[148201,148202,448201,448202],[148207,148208,448207,448208]]],
  ["スズシロ",320,[[110303,110304,410303,410304],[110305,110306,410305,410306]]],
  ["スズナ",331,[[150305,150306,450305,450306],[150307,150308,450307]]],
  ["スパラキシス",333,[[160407,160408,460407],[160419,160420,460419]]],
  ["レオノチス",342,[[111107,111108,411107,411108],[111111,111112,411111]]],
  ["カガミ",360,[[167301,167302,467301,467302],[167303,167304,467303,467304]]],
  ["エルダーフラワー",277,[[148601,148602,448601,448602],[158601,158602,458601]]],
  ["カカリア",283,[[110811,110812,410811,410812],[110833,110834,410833,410834]]],
  ["ルドベキア",287,[[120811,120812,420811,420812],[120815,120816,420815,420816]]],
  ["ニリンソウ",289,[[112905,112906,412905,412906],[112909,112910,412909,412910]]],
  ["フェンネル",303,[[169601,169602,469601,469602],[169609,169610,469609]]],
  ["セリ",246,[[129601,129602,429601,429602],[129603,129604,429603,429604]]],
  ["ゴギョウ",248,[[140823,140824,440823],[140837,140838,440837]]],
  ["ハコベラ",249,[[131805,131806,431805,431806],[131813,131814,431813]]],
  ["プロテア",251,[[159501,159502,459501,459502],[156401,156402,456401]]],
  ["キリンソウ",253,[[158101,158102,458101],[158103,158104,458103]]],
  ["オニユリ",255,[[142703,142704,442703,442704],[142705,142706,442705,442706]]],
  ["カカオ",257,[[127201,127202,427201],[127203,127204,427203,427204]]],
  ["ヘザー",174,[[124201,124202,424201,424202],[114207,114208,414207]]],
  ["アロエ",183,[[117001,117002,417001,417002],[117005,117006,417005,417006]]],
  ["イカリソウ",207,[[157801,157802,457801,457802],[156603,156604,456603,456604]]],
  ["ウキツリボク",215,[[140101,140102,440101,440102],[140103,140104,440103]]],
  ["シャボンソウ",229,[[131803,131804,431803],[131811,131812,431811,431812]]],
  ["ミカン",238,[[153001,153002,453001,453002],[153005,153006,453005]]],
  ["ワタチョロギ",240,[[141105,141106,441105,441106],[141113,141114,441113,441114]]],
  ["アカシア",155,[[132403,132404,432403],[132415,132416,432415]]],
  ["ベロニカ",159,[[144401,144402,444401,444402],[144425,144426,444425]]],
  ["シャムサクララン",279,[[157301,157302,457301],[157303,157304,457303,457304]]],
  ["ラナンキュラス",161,[[132907,132908,432907,432908],[132933,132934,432933]]],
  ["ヒメシャラ",162,[[121701,121702,421701,421702],[121703,121704,421703]]],
  ["ベルゲニア",163,[[117601,117602,417601,417602],[117603,117604,417603,417604]]],
  ["ローズマリー",170,[[111105,111106,411105,411106],[111113,111114,411113,411114]]],
  ["ゲウム",524,[[151915,151916,451915,451916]]],
  ["コットン",703,[[110101,110102,410101]]],
  ["ツバキ",50,[[111701,111702,411701,411702],[111703,111704,411703,411704]]],
  ["ホワイトパンジー",13,[[111501,111502,411501,411502],[111507,111508,411507]]],
  ["イエローパンジー",17,[[111503,111504,411503,411504],[111509,111510,411509]]],
  ["リコ", 772, [[170005,170006,470005], [170009,170010,470009], [170015,170016,470015]]],
  ["シルキト", 783, [[170003,170004,470003], [170013,170014,470013]]],
  ["サクラソウ", 805, [[150901,150902,450901,450902], [150903,150904,450903]]],
  ["ハシリドコロ", 810, [[165615,165616,465615,465616], [165619,165620,465619], [165621,165622,465621]]],
  ["ブルーベリー", 674, [[154211,154212,454211,454212], [154213,154214,454213]]],
  ["マンチニール", 683, [[166001,166002,466001,466002], [166003,166004,466003]]],
  ["オーニソガラム", 688, [[166709,166710,466709], [166711,166712,466711]]],
  ["イオノプシジウム", 725, [[110307,110308,410307,410308], [110309,110310,410309]]],
  ["リーガルリリー", 615, [[152723,152724,452723], [152737,152738,452737]]],
  ["ヒマ", 629, [[146001,146002,446001], [146003,146004,446003]]],
  ["アーティチョーク", 653, [[110825,110826,410825,410826], [110839,110840,410839]]],
  ["ムスカリ", 669, [[136705,136706,436705], [136707,136708,436707]]],
  ["カヤナ", 494, [[144901,144902,444901], [144903,144904,444903]]],
  ["オレンジ", 532, [[133005,133006,433005], [133007,133008,433007]]],
  ["アザミ", 546, [[130811,130812,430811], [130819,130820,430819]]],
  ["バジル", 573, [[161103,161104,461103], [161117,161118,461117,461118]]],
  ["サワギキョウ", 375, [[160703,160704,460703,460704], [160705,160706,460705]]],
  ["ウェルウィッチア", 378, [[120003,120004,420003,420004], [190003,190004,490003]]],
  ["スターチス", 386, [[160019,160020,460019,460020], [160041,160042,460041]]],
  ["ディアスキア", 421, [[144407,144408,444407,444408], [144413,144414,444413]]],
  ["イベリス", 190, [[130303,130304,430303], [130305,130306,430305,430306]]],
  ["ラークスパー", 322, [[152905,152906,452905,452906], [152911,152912,452911,452912]]],
  ["アズキ", 362, [[142409,142410,442409,442410], [142413,142414,442413]]],
  ["ヒツジグサ", 370, [[161301,161302,461301], [161303,161304,461303]]],
  ["センニチコウ", 30, [[141901,141902,441901,441902], [142209,142210,442209,442210]]],
  ["ヤマブキ", 91, [[161901,161902,461901], [141911,141912,441911]]],
  ["サクランボ", 92, [[131915,131916,431915], [131931,131932,431931,431932]]],
  ["ディプラデニア", 108, [[125001,125002,425001,425002], [125009,125010,425009,425010]]],
  ["レッドジンジャー", 67, [[121201,121202,421201], [121211,121212,421211]]],
  ["オトメユリ", 55, [[122705,122706,422705,422706], [122735,122736,422735]]],
  ["イチゴ", 7, [[131901,131902,431901,431902], [131955,131956,431955]]],
  ["コスモス", 58, [[140801,140802,440801,440802], [140847,140848,440847,440848]]],
  ["アグロステンマ", 364, [[151805,151806,451805]]],
  ["サカキ", 417, [[121705,121706,421705,421706], [121707,121708,421707]]],
  ["プルーン", 565, [[131937,131938,431937,431938]]],
  ["プルモナリア", 570, [[112701,112702,412701,412702]]],
  ["ホルムショルディア", 679, [[141119,141120,441119]]],
  ["トウガラシ", 663, [[145601,145602,445601], [145603,145604,445603]]],
  ["オイランソウ", 699, [[140027,140028,440027], [140045,140046,440045]]],
  ["バニーカクタス", 774, [[121001,121002,421001], [121003,121004,421003]]],
  ["ヒスイカズラ", 813, [[122405,122406,422405], [122409,122410,422409]]],
  ["ポトス", 582, [[153405,153406,453405], [153409,153410,453409], [153411,153412,453411]]],
  ["ネコヤナギ", 587, [[130015,130016,430015], [130069,130070,430069]]],
  ["ブリオニア", 590, [[144005,144006,444005], [144007,144008,444007,444008]]],
  ["ゴデチア", 460, [[124307,124308,424307], [124309,124310,424309]]],
  ["グロリオサ", 525, [[122717,122718,422717], [122731,122732,422731]]],
  ["コンボルブルス", 557, [[162301,162302,462301], [162303,162304,462303]]],
  ["ブラックベリー", 563, [[121903,121904,421903], [121911,121912,421911]]],
  ["コムギ", 358, [[153501,153502,453501], [153503,153504,453503]]],
  ["レインボーローズ", 377, [[121901,121902,421901,421902], [121907,121908,421907]]],
  ["セダム", 387, [[168101,168102,468101,468102], [168105,168106,468105]]],
  ["バイカソウ", 440, [[160017,160018,460017,460018], [160055,160056,460055]]],
  ["スキラ", 444, [[130013,130014,430013,430014], [130051,130052,430051]]],
  ["ツキミソウ", 110, [[124301,124302,424301,424302], [124305,124306,424305,424306]]],
  ["キンレンカ", 121, [[145701,145702,445701,445702], [145703,145704,445703]]],
  ["バルーンバイン", 160, [[147501,147502,447501,447502], [147503,147504,447503,447504]]],
  ["ハス", 261, [[169701,169702,469701], [169703,169704,469703]]],
  ["コデマリ", 274, [[151907,151908,451907,451908], [151913,151914,451913], [151919,151920,451919,451920]]],
]) {
  const profiles = catalog.characters.filter(p => p.baseName === name);
  thirdTierProfiles.push(...profiles);
  assert.equal(profiles.length, versions.length + (["ミヤマヨメナ", "オトメツバキ", "ムギ", "エルダーフラワー", "ヒノキ", "ホワイトパンジー", "イエローパンジー", "サカキ", "サクランボ", "カヤナ"].includes(name) ? 2 : name === "ポトス" ? 4 : Number(["イオノシジウム", "ウツギ", "リューココリーネ", "ヒヨコマメ", "サンカヨウ", "スパティフィラム", "ウバユリ", "ヤコウボク", "アステリカリス", "カカリア", "フェンネル", "キリンソウ", "ベロニカ", "ユリ", "サザンクロス", "チェリーセージ", "レシュノルティア", "モモ", "キルタンサス", "ハナミズキ", "ヘリコニア", "レッドチューリップ", "イエローチューリップ", "パープルチューリップ", "ホワイトチューリップ", "アマリリス", "シロツメクサ", "キンモクセイ", "カサブランカ", "ヤマユリ", "スズラン", "スミレ", "バラ", "ロイヤルプリンセス", "ノヴァーリス", "アジサイ", "ヒマワリ", "アカバナスイレン", "コットン", "ツバキ", "リコ", "オーニソガラム", "イオノプシジウム", "バジル", "ハス", "ゴデチア", "グロリオサ", "ネコヤナギ", "トウガラシ", "バニーカクタス", "ヒスイカズラ", "レッドジンジャー", "オトメユリ", "イチゴ", "コスモス", "センニチコウ", "ヤマブキ", "ディプラデニア"].includes(name))));
  for (const ids of versions) {
    const profile = profiles.find(p => p.masterCharacterIds.includes(ids[0]));
    assert.deepEqual([...profile.masterCharacterIds], ids);
    assert.ok(Object.keys(profile.bonusStageEntries).length);
    const keys = ["c/" + ids[0] + "/fkg_loginbonus"];
    if (ids === versions[0] && ![4, 12, 13, 15, 17, 19, 31, 34, 120, 122, 141, 161, 170, 238, 240, 246, 248, 249, 251, 253, 255, 257, 283, 287, 289, 308, 331, 333, 360, 372, 382, 402, 416, 443, 462, 547, 597, 630, 638, 648, 714, 726, 751, 752, 759, 775, 791, 792, 795, 841, 846, 184, 298, 453, 516, 522, 580, 596, 601, 605, 618, 621, 625, 723, 241, 288, 339, 351, 371, 425, 447, 449, 450, 454, 492, 519, 531, 548, 550, 566, 595, 598, 608, 622, 628, 687, 690, 697, 710, 721, 724, 738, 777, 95, 98, 45, 46, 47, 62, 54, 703, 322, 362, 378, 421, 440, 565, 573, 615, 653, 669, 674, 683, 688, 725, 783, 805, 810, 813].includes(personId)) keys.push("f/" + personId + "/fkg_" + String(personId).padStart(6, "0") + "_loginbonus_forever");
    assert.deepEqual(Object.keys(profile.loginBonusVoiceEntries).sort(), keys);
    assert.deepEqual(Object.values(reviewOf(profile).loginBonusEntries).sort(), Object.values(profile.loginBonusVoiceEntries).sort());
  }
}
// Verified against GetVerSkin: no skin text table and no designated version.
// Only these skins inherit the wearer's door line. Identical wording alone is insufficient.
const sharedDoorSkinIds = new Set([
  141303001, 150801001, 150803001, 151801001, 152401001, 152501001,
  122303001, 122305001, 130801001, 132401001, 132501001, 132801001, 140803001,
  111101001, 120101001, 120201001, 120401001, 120701001, 121601001, 122301001,
  112809001, 124601001,
  140201001, 152713001,
  140843001, 140849001, 141711001,
  122725001, 125615001,
  100001001, 100841002, 103501001, 110017001, 110017002, 110017003, 110021002, 110021003, 110307001,
  110401001, 110407001, 110811001, 111103001, 111501000, 111501001, 111503000, 111503001, 111505000, 111505002,
  111701001, 111901001, 111903001, 111905001, 112001001, 112001002, 112601001, 112601002, 112801001,
  112801002, 112801003, 112801004, 112803001, 112805001, 112807002, 112807003, 112807004, 112901001,
  113001001, 113501001, 114705001, 116003002, 116003003, 119501002, 120029001, 120043002, 120047001,
  120047002, 120047003, 120203001, 120801001, 120805001, 120805002, 120839001, 120851001, 121001001,
  121201001, 121203001, 121301001, 121301002, 121301003, 121301004, 121301005, 121301006, 121303001,
  122405001, 122701001, 122703001, 122705001, 122711001, 122717001, 123901001, 123901002, 124307001,
  126401002, 130015001, 130049002, 130049003, 130049005, 130301001, 130501001, 131401001, 131501001,
  131901001, 131905001, 131907001, 131909001, 131911001, 131913001, 131915001, 131917001, 132001001,
  132003001, 132005001, 132015001, 132101001, 132101002, 132901005, 132901006, 132901007, 133001001,
  134203001, 134203002, 134203003, 136905001, 136905002, 140063001, 140801001, 140807001, 140901002,
  140901003, 140909001, 141001001, 141003001, 141101001, 141103001, 141301001, 141701001, 141901001,
  142001001, 142003001, 142201001, 142205001, 142401001, 142501001, 142503001, 142911001, 144405001,
  144425001, 145101001, 145601001, 150029001, 150601001, 150809002, 150809003, 150809004, 152001001,
  152701001, 152703001, 152705001, 152707001, 152709001, 152711001, 152801001, 153201001, 153405001,
  153405002, 153405003, 153405004, 153601001, 154301003, 154301004, 154301005, 154901001, 155503001,
  155511001, 160015001, 160803002, 160805001, 160805002, 160805003, 160829001, 161117001, 161901001,
  162401004, 162401005, 162401006, 163403001, 163505001, 166709001, 169607001, 180001001,
]);
for (const skin of catalog.characters.filter(p => p.skinNames)) {
  // A skin-specific garden line does not establish ownership of a login voice.
  if (!skin.variant.includes("別バージョン")) {
    assert.equal(skin.loginBonusVoiceRef, undefined, skin.displayName);
    assert.ok(!reviewOf(skin).loginBonusReview?.some(row => row.association.endsWith("-base-fallback")), skin.displayName);
  }
  if (skin.masterCharacterIds.every(id => sharedDoorSkinIds.has(id))) {
    assert.equal(skin.bonusStageEntries, undefined, skin.displayName);
  } else {
    assert.ok(Object.keys(skin.bonusStageEntries ?? {}).length, skin.displayName);
  }
}
for (const [ids, base, dress, label] of [
  [[112809001],112809,"4コマ劇場","4格剧场"],
  [[111903001],111903,"4コマ劇場","4格剧场"],
  [[111905001],111905,"4コマ劇場","4格剧场"],
  [[120203001],120203,"4コマ劇場","4格剧场"],
  [[120801001],120801,"4コマ劇場","4格剧场"],
  [[121303001],121303,"4コマ劇場","4格剧场"],
  [[122701001],122701,"4コマ劇場","4格剧场"],
  [[122703001],122703,"4コマ劇場","4格剧场"],
  [[131401001],131401,"4コマ劇場","4格剧场"],
  [[131501001],131501,"4コマ劇場","4格剧场"],
  [[131905001],131905,"4コマ劇場","4格剧场"],
  [[132001001],132001,"4コマ劇場","4格剧场"],
  [[132101001],132101,"ウェディングドレス","婚纱"],
  [[132101002],132101,"4コマ劇場","4格剧场"],
  [[142201001],142201,"4コマ劇場","4格剧场"],
  [[142401001],142401,"4コマ劇場","4格剧场"],
  [[152701001],152701,"4コマ劇場","4格剧场"],
  [[152705001],152705,"4コマ劇場","4格剧场"],
  [[152707001],152707,"4コマ劇場","4格剧场"],
  [[152709001],152709,"4コマ劇場","4格剧场"],
  [[152711001],152711,"4コマ劇場","4格剧场"],
  [[113001001],113001,"4コマ劇場","4格剧场"],
  [[131911001],131911,"4コマ劇場","4格剧场"],
  [[132003001],132003,"4コマ劇場","4格剧场"],
  [[153201001],153201,"4コマ劇場","4格剧场"],
  [[133001001],133001,"4コマ劇場","4格剧场"],
  [[111103001],111103,"4コマ劇場","4格剧场"],
  [[122711001],122711,"4コマ劇場","4格剧场"],
  [[144425001],144425,"クリスマス　セクシー","圣诞　性感"],
  [[110101000],110101,"別バージョン","其他版本"],
  [[111701001],111701,"4コマ劇場","4格剧场"],
  [[111501000],111501,"バナナ","香蕉"],
  [[111501001],111501,"4コマ劇場","4格剧场"],
  [[111503000],111503,"バナナ","香蕉"],
  [[111503001],111503,"4コマ劇場","4格剧场"],
  [[170005000], 170005, "別バージョン", "其他版本"],
  [[166709001], 166709, "4コマ劇場", "4格剧场"],
  [[110307001], 110307, "4コマ劇場", "4格剧场"],
  [[144901000], 144901, "別バージョン", "其他版本"],
  [[144902000], 144901, "別バージョン", "其他版本"],
  [[161117001], 161117, "クリスマス　セクシー", "圣诞　性感"],
  [[141901001], 141901, "4コマ劇場", "4格剧场"],
  [[161901001], 161901, "4コマ劇場", "4格剧场"],
  [[131915001], 131915, "4コマ劇場", "4格剧场"],
  [[131931000], 131931, "別バージョン", "其他版本"],
  [[125001001], 125001, "ウェディングドレス", "婚纱"],
  [[121201001], 121201, "4コマ劇場", "4格剧场"],
  [[122705001], 122705, "4コマ劇場", "4格剧场"],
  [[131901001], 131901, "4コマ劇場", "4格剧场"],
  [[140801001], 140801, "4コマ劇場", "4格剧场"],
  [[121706000], 121705, "別バージョン", "其他版本"],
  [[421705000], 121705, "別バージョン", "其他版本"],
  [[145601001], 145601, "4コマ劇場", "4格剧场"],
  [[121001001], 121001, "4コマ劇場", "4格剧场"],
  [[122405001], 122405, "4コマ劇場", "4格剧场"],
  [[124307001], 124307, "4コマ劇場", "4格剧场"],
  [[122717001], 122717, "4コマ劇場", "4格剧场"],
  [[130015001], 130015, "4コマ劇場", "4格剧场"],
  [[153405001, 153405002], 153405, "スコップちゃん", "小铲子"],
  [[153405003], 153405, "バニー", "兔女郎"],
  [[153405004], 153405, "スコップ THE ゴールデン", "黄金小铲子"],
  [[140201001], 140201, "4コマ劇場", "4格剧场"],
  [[152713001], 152713, "4コマ劇場", "4格剧场"],
  [[141709000], 141709, "別バージョン", "其他版本"],
  [[120041000], 120041, "別バージョン", "其他版本"],
  [[163403001], 163403, "水着　セクシー", "泳装　性感"],
  [[122725001], 122725, "4コマ劇場", "4格剧场"],
  [[125615001], 125615, "4コマ劇場", "4格剧场"],
  [[163505000], 163505, "別バージョン", "其他版本"],
  [[163505001], 163505, "4コマ劇場", "4格剧场"],
  [[460807000], 160807, "別バージョン", "其他版本"],
  [[158601000], 158601, "別バージョン", "其他版本"],
  [[158602000], 158601, "別バージョン", "其他版本"],
  [[110811001], 110811, "4コマ劇場", "4格剧场"],
  [[169601001], 169601, "クリスマス", "圣诞"],
  [[158103000], 158103, "別バージョン", "其他版本"],
  [[153411000], 153411, "別バージョン", "其他版本"],
]) {
  const id = ids[0];
  const skin = thirdTierProfiles.find(p => p.masterCharacterIds.includes(id));
  const original = thirdTierProfiles.find(p => p.masterCharacterIds.includes(base));
  assert.deepEqual([...skin.masterCharacterIds], ids);
  assert.equal(skin.skinNames[dress], label);
  if (id === 169601001) {
    const [line] = Object.keys(original.bonusStageEntries);
    assert.equal(skin.bonusStageEntries[line + "。"], original.bonusStageEntries[line]);
  } else if (!sharedDoorSkinIds.has(id)) assert.deepEqual(skin.bonusStageEntries, original.bonusStageEntries);
  if (!skin.variant.includes("別バージョン")) continue;
  assert.equal(reviewOf(skin).loginBonusReview[0].association, "client-resolved-audio");
  assert.equal(skin.loginBonusVoiceRef, "c/" + base + "/fkg_loginbonus");
  assert.ok(original.loginBonusVoiceEntries[skin.loginBonusVoiceRef]);
  assert.equal(reviewOf(skin).loginBonusEntries, undefined);
}
const ricoStar = thirdTierProfiles.find(p => p.masterCharacterIds.includes(170009));
for (const name of ["反転せしラディエル", "終焉を謡うカセクション", "星骸のアナセリス"]) assert.ok(ricoStar.entries[name]);
const lotusSkin = thirdTierProfiles.find(p => p.masterCharacterIds.includes(169703000));
assert.equal(reviewOf(lotusSkin).loginBonusReview[0].association, "client-resolved-audio");
assert.equal(lotusSkin.loginBonusVoiceRef, "c/169703/fkg_loginbonus");
const newYearProfiles = [
  ["蒲苇",[143507,143508,443507,443508],"フレイムランペイジ","烈焰狂袭"],
  ["蒲苇(新春)",[143509,143510,443509],"メェルシュトローム","咩咩大漩涡"],
  ["鸡蛋花(新春)",[125013,125014,425013],"ジャッジメント・フォール","裁决之陨"],
  ["阿尔卡(初梦)",[170017,170018,470017],"初夢のオリジオン","初梦的起源"],
  ["娜丽花(新春)",[142019,142020,442019],"氷術・ハッピーフィンイヤー","冰术·新年鱼快"],
  ["朱砂根(祝颂花神衣)",[126407,126408,426407],"瑞祥・万代の寿ぎ","瑞祥·万世祝颂"],
].map(([displayName, ids, skill, translated]) => {
  const profiles = catalog.characters.filter(p => p.masterCharacterIds?.some(id => ids.includes(id)));
  assert.equal(profiles.length, 1, displayName);
  const [profile] = profiles;
  assert.deepEqual(Array.from(profile.masterCharacterIds), ids);
  assert.equal(profile.displayName, displayName);
  assert.equal(profile.entries[skill], translated);
  assert.ok(Object.keys(profile.bonusStageEntries).length);
  return profile;
});
// Manryou and Plumeria are already included in the first two tiers.
const additionalNewYearProfiles = newYearProfiles.filter(p => !firstTierProfiles.includes(p) && !secondTierProfiles.includes(p));
assert.equal(additionalNewYearProfiles.length, 4);
const fourthTierProfiles = [];
for (const [name, person, ids, skinId, blessing, christmasIds] of [
  ["サザンカ",29,[141303,141304,441303,441304],141303001,false],
  ["タンポポ",41,[150801,150802,450801,450802],150801001,false],
  ["ヤグルマギク",42,[150803,150804,450803,450804],150803001,false],
  ["カーネーション",33,[151801,151802,451801,451802],151801001,false],
  ["スイートピー",44,[152401,152402,452401,452402],152401001,false],
  ["ライラック",49,[152501,152502,452501,452502],152501001,false],
  ["タチバナ",75,[123101,123102,423101,423102],null,true],
  ["ガーベラ",80,[140805,140806,440805,440806],null,false],
  ["ストロベリーキャンドル",82,[142403,142404,442403,442404],null,true],
  ["ヨルガオ",53,[122303,122304,422303,422304],122303001,false],
  ["アサガオ",24,[122305,122306,422305,422306],122305001,true,[122309,122310,422309,422310]],
  ["マーガレット",6,[130801,130802,430801,430802],130801001,false],
  ["レンゲソウ",25,[132401,132402,432401,432402],132401001,false],
  ["ハクモクレン",39,[132501,132502,432501,432502],132501001,false],
  ["コチョウラン",26,[132801,132802,432801,432802],132801001,true],
  ["マリーゴールド",27,[140803,140804,440803,440804],140803001,false],
  ["サルビア",1,[111101,111102,411101,411102],111101001,false],
  ["ハイビスカス",37,[120101,120102,420101,420102],120101001,true],
  ["クレナイ",18,[120201,120202,420201,420202],120201001,false],
  ["グラジオラス",20,[120401,120402,420401,420402],120401001,false],
  ["キキョウ",21,[120701,120702,420701,420702],120701001,false],
  ["イブキトラノオ",5,[121601,121602,421601,421602],121601001,true],
  ["ヒルガオ",23,[122301,122302,422301,422302],122301001,false],
]) {
  const group = catalog.characters.filter(p => p.baseName === name);
  const base = group.find(p => !p.variant);
  const skin = group.find(p => p.variant === "4コマ劇場");
  assert.equal(group.length, 1 + Number(!!skinId) + Number(!!christmasIds), name);
  if (christmasIds) {
    const christmas = group.find(p => p.variant === "クリスマス");
    assert.deepEqual(Array.from(christmas.masterCharacterIds), christmasIds);
    assert.deepEqual(Object.keys(christmas.loginBonusVoiceEntries), ["c/122309/fkg_loginbonus"]);
    assert.ok(christmas.bonusStageEntries["この道、どこに繋がってるんだろう……？気になる時は、行ってみるのが一番だよね！"]);
    assert.ok(base.bonusStageEntries["面白そうな所みつけたよ！"]);
  }
  assert.deepEqual(Array.from(base.masterCharacterIds), ids);
  if (skinId) {
    assert.deepEqual(Array.from(skin.masterCharacterIds), [skinId]);
    assert.equal(skin.skinNames["4コマ劇場"], "4格剧场");
    assert.ok(!skin.loginBonusVoiceEntries && !skin.loginBonusVoiceRef);
  }
  assert.equal(Object.keys(base.bonusStageEntries).length, 1);
  assert.ok(base.loginBonusVoiceEntries["c/" + ids[0] + "/fkg_loginbonus"]);
  assert.equal(!!base.loginBonusVoiceEntries["f/" + person + "/fkg_" + String(person).padStart(6,"0") + "_loginbonus_forever"], blessing);
  fourthTierProfiles.push(...group);
}
assert.equal(catalog.characters.length,105 + additionalNewYearProfiles.length + additionalFourPanelCount + firstTierProfiles.length + secondTierProfiles.length + thirdTierProfiles.length + fourthTierProfiles.length);
const outerKnightNames = new Set(["ナイドホグル", "ミズウォルム", "フラスベルグ"]);
const outerKnightProfiles = catalog.characters.filter(({ baseName }) => outerKnightNames.has(baseName));
assert.equal(outerKnightProfiles.length, 9);
assert.equal(new Set(outerKnightProfiles.flatMap(({ masterCharacterIds }) => masterCharacterIds)).size, 25);
assert.equal(outerKnightProfiles.filter((p) => Object.keys(reviewOf(p).loginBonusEntries ?? {}).length === 1).length, 8);
const nidhoggFourPanel = outerKnightProfiles.find(({ masterCharacterIds }) => masterCharacterIds.includes(180001001));
assert.equal(reviewOf(nidhoggFourPanel).loginBonusEntries, undefined);
assert.equal(reviewOf(nidhoggFourPanel).loginBonusReview, undefined);
assert.equal(catalog.ui.scopedEntries.navigationCharacterSelect["天雷の使徒"], "天雷使徒");
assert.equal(catalog.ui.scopedEntries.navigationCharacterSelect["ほっぺちゃん"], "脸颊酱");
const worldFlowerNames = new Set(["ブロス", "ウィン", "ベル", "サン", "リリ", "レン", "アマル", "アルカ"]);
const worldFlowerProfiles = catalog.characters.filter(({ baseName }) => worldFlowerNames.has(baseName));
const worldFlowerSkins = worldFlowerProfiles.filter(({ skinNames }) => skinNames);
assert.equal(worldFlowerProfiles.length - worldFlowerSkins.length,17);
assert.equal(worldFlowerSkins.length,25);
assert.equal(new Set(worldFlowerProfiles.flatMap(({ masterCharacterIds }) => masterCharacterIds)).size,77);
assert.deepEqual(Array.from(worldFlowerSkins.find(({ variant }) => variant === "彼シャツ").masterCharacterIds),[130049002,130049003]);
assert.deepEqual(Array.from(worldFlowerSkins.filter(({ variant }) => variant === "別バージョン")
  .flatMap(({ masterCharacterIds }) => Array.from(masterCharacterIds))).sort(),[190001000,190002000]);
assert.equal(catalog.ui.entries["無効化"],"禁用");
assert.equal(catalog.ui.scopedEntries.battleSkill["無効化"],"无效化");
assert.equal(catalog.ui.entries["余剰回復率"], "溢出回复率");
assert.equal(catalog.ui.scopedEntries.battleStat["余剰回復率"], "溢出回复率");
assert.equal(catalog.ui.scopedEntries.battleSkill["迎撃"], "迎击");
assert.equal(catalog.ui.keywordCharacterEntries["ガッツ"], "毅力");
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
const host = "https://dugrqaqinbtcq.cloudfront.net/product/ynnFQcGDLfaUcGhp/";
const quartetPersonalTitles = [
  ["kuko.json","良薬口に苦し","良药苦口"],
  ["kuko.json","過去と現在","过去与现在"],
  ["kuko.json","クコと鬼ごっこ","和枸杞玩捉人游戏"],
  ["kuko.json","大きくなる……拒否？","长大……拒绝？"],
  ["kuko.json","才華祭の贈り物","才华祭的礼物"],
  ["kuko-christmas.json","準備、万端？","准备，万全？"],
  ["kuko-christmas.json","いざクリスマス","圣诞节，出发"],
  ["kuko-christmas.json","クコ、開眼","枸杞，开眼"],
  ["kuko-christmas.json","変わるけれど変わらないもの","变与不变"],
  ["kuko-christmas.json","才華祭の贈り物","才华祭的礼物"],
  ["kuko-seven-flower-knight.json","売り切れゴメン","售完即止"],
  ["kuko-seven-flower-knight.json","幻の白い薬草","传说中的白色药草"],
  ["kuko-seven-flower-knight.json","クコの心づかい","枸杞的体贴"],
  ["kuko-seven-flower-knight.json","忘れじの手触り","难忘的触感"],
  ["kuko-seven-flower-knight.json","才華祭の贈り物","才华祭的礼物"],
  ["kuko-easter.json","イースターエッグ？","复活节彩蛋？"],
  ["kuko-easter.json","イースターエッグを追いかけて","追逐复活节彩蛋"],
  ["kuko-easter.json","クコと花のイースターエッグ","枸杞与鲜花复活节彩蛋"],
  ["kuko-easter.json","復活の絆","复苏的羁绊"],
  ["kuko-easter.json","才華祭の贈り物","才华祭的礼物"],
  ["henna.json","愛の形を見つけたい","想找到爱的模样"],
  ["henna.json","愛が売っている！？","竟然有爱出售！？"],
  ["henna.json","ヘナの愛は遥か輝く","散沫花的爱闪耀到远方"],
  ["henna.json","背中から降りて","从背上下来"],
  ["henna-christmas.json","サンタの補佐","圣诞老人的小帮手"],
  ["henna-christmas.json","今の思い出と過去の思い出","现在的回忆与过去的回忆"],
  ["henna-christmas.json","ヘナと華やいだ朝","散沫花与绚烂的清晨"],
  ["henna-christmas.json","クリスマスのワクワク","圣诞节的期待"],
  ["henna-easter.json","可愛いうさぎの訪れ","可爱的小兔子来访"],
  ["henna-easter.json","家族愛に心打たれて","为亲情所动"],
  ["henna-easter.json","ヘナのイースターの行方","散沫花的复活节将何去何从"],
  ["henna-easter.json","愛の卵を探す日","寻找爱之蛋的日子"],
  ["ren.json","お喋りできない世界花","不擅交谈的世界花"],
  ["ren.json","人付き合いの第一歩？","迈出交往的第一步？"],
  ["ren.json","レンの間違いと学び","莲的错误与收获"],
  ["ren-swimsuit.json","飛び込めなくて","不敢跳进去"],
  ["ren-swimsuit.json","湖の世界花、海に挑戦","湖的世界花挑战大海"],
  ["ren-swimsuit.json","レンなりの近づき方","莲拉近距离的方式"],
  ["win.json","心配性の世界花","爱操心的世界花"],
  ["win.json","人の子の姿で","以人类孩子的模样"],
  ["win.json","ウィン、『初めて』に触れて","Win触碰「第一次」"],
  ["win.json","心配性な世界花の葛藤","爱操心的世界花的挣扎"],
  ["win-snowfield-formal-dress.json","新しい服を仕立てに……","去做一身新衣服……"],
  ["win-snowfield-formal-dress.json","笑顔の影に隠れた寂しさ","笑容背后的寂寞"],
  ["win-snowfield-formal-dress.json","ウィンは信じ、そして見守る","Win选择相信，也选择守望"],
  ["win-christmas.json","学ぶべきクリスマスという文化","值得了解的圣诞文化"],
  ["win-christmas.json","人の子にとってのクリスマスとは","圣诞节对人类孩子意味着什么"],
  ["win-christmas.json","ウィンが望むクリスマス","Win期待的圣诞节"],
];
assert.equal(quartetPersonalTitles.length,48);
const commonCharEntries = folders.ui.json["character-common.json"].characterEntries;
const charEntriesBySlug = (file) => {
  if (folders.characters.json[file]) {
    return localeSchema.extractCharactersFromFile(folders.characters.json[file]);
  }
  const baseSlug = file.replace(/\.json$/u, "").split("-")[0] + ".json";
  return folders.characters.json[baseSlug]
    ? localeSchema.extractCharactersFromFile(folders.characters.json[baseSlug])
    : [];
};
for (const [file,ja,zh] of quartetPersonalTitles) {
  const matched = charEntriesBySlug(file).find(p => Object.hasOwn(p.entries ?? {}, ja))?.entries?.[ja] ?? commonCharEntries?.[ja];
  assert.equal(matched, zh, file + ": " + ja);
}
const quartetUi = folders.ui.json["knight-ui.json"].entries;
assert.equal(quartetUi["好感度100%"],"好感度 100%");
assert.equal(quartetUi["好感度・咲100%"],"好感度·咲 100%");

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
assert.equal(firstCatalog.storyIndex.counts.stories, catalog.storyIndex.counts.stories);
assert.equal(firstCatalog.storySpeakers, undefined);
assert.equal(firstCatalog.voiceSubtitles, ns.state.voiceSubtitles);
message("catalog",{ ...catalog, voiceSubtitles: {} });
assert.equal(ns.state.catalog, firstCatalog);
assert.equal(ns.state.voiceSubtitles, catalog.voiceSubtitles);
message("font-ready",{status:"fallback"});
assert.equal(ns.state.fontReady,false);
message("font-ready",{status:"loaded"});
assert.equal(ns.state.fontReady,true);
for (const [id, owner, name, item, translatedItem] of [
  [103501001,"ジュズダマ","薏苡","ジュズダマ(4コマ劇場)","薏苡(4格剧场)"],
  [145101001,"ヘリオトロープ","天芥菜","ヘリオトロープ(4コマ劇場)","天芥菜(4格剧场)"],
  [142001001,"ネリネ","娜丽花","ネリネ　4コマ劇場","娜丽花　4格剧场"],
  [144405001,"ステラ","百可花","ステラ(4コマ劇場)","百可花(4格剧场)"],
  [150029001,"ゴジアオイ","午时葵","ゴジアオイ　4コマ劇場","午时葵　4格剧场"],
  [140901003,"シクラメン","仙客来","シクラメン(4コマ劇場)","仙客来(4格剧场)"],
  [142003001,"ヒガンバナ","彼岸花","ヒガンバナ　4コマ劇場スキン","彼岸花　4格剧场皮肤"],
  [154301003,"エノテラ","月见草","エノテラ(4コマ劇場)","月见草(4格剧场)"],
  [112001001,"スノードロップ","雪滴花","スノードロップ　4コマ劇場","雪滴花　4格剧场"],
  [141103001,"ラベンダー","薰衣草","ラベンダー　4コマ劇場スキン","薰衣草　4格剧场皮肤"],
  [119501002,"セルリア","新娘花","セルリア(4コマ劇場)","新娘花(4格剧场)"],
  [141003001,"サンカクサボテン","量天尺","サンカクサボテン(4コマ劇場)","量天尺(4格剧场)"],
  [160805001,"イソギク","矶菊","イソギク(4コマ劇場)","矶菊(4格剧场)"],
  [112601002,"アルストロメリア","六出花","アルストロメリア(4コマ劇場)","六出花(4格剧场)"],
  [120805002,"ヘレニウム","堆心菊","ヘレニウム(4コマ劇場)","堆心菊(4格剧场)"],
  [112801002,"オンシジューム","文心兰","オンシジューム(4コマ劇場)","文心兰(4格剧场)"],
  [140807001,"チョコレートコスモス","巧克力波斯菊","チョコレートコスモス　4コマ劇場","巧克力波斯菊　4格剧场"],
  [142503001,"ホトトギス","油点草","ホトトギス(4コマ劇場)","油点草(4格剧场)"],
  [160803002,"コオニタビラコ","稻槎菜","コオニタビラコ(4コマ劇場)","稻槎菜(4格剧场)"],
  [114705001,"ヒナソウ","美耳草","ヒナソウ(4コマ劇場)","美耳草(4格剧场)"],
  [110017001,"シギラリア","封印木","シギラリア　4コマ劇場スキン","封印木　4格剧场皮肤"],
  [141101001,"ミント","薄荷","ミント(4コマ劇場)","薄荷(4格剧场)"],
  [141301001,"ブルーロータス","蓝睡莲","ブルーロータス(4コマ劇場)","蓝睡莲(4格剧场)"],
  [116003003,"ハツユキソウ","初雪草","ハツユキソウ(4コマ劇場)","初雪草(4格剧场)"],
  [131913001,"ハナモモ","花桃","ハナモモ(4コマ劇場)","花桃(4格剧场)"],
  [136905002,"メコノプシス","绿绒蒿","メコノプシス(4コマ劇場)","绿绒蒿(4格剧场)"],
  [131909001,"ユキヤナギ","珍珠绣线菊","ユキヤナギ(4コマ劇場)","珍珠绣线菊(4格剧场)"],
  [154901001,"サンゴバナ","珊瑚花","サンゴバナ　4コマ劇場スキン","珊瑚花　4格剧场皮肤"],
]) {
  const profile = ns.state.catalog.characters.find(({ masterCharacterIds }) => masterCharacterIds?.includes(id));
  assert.equal(profile?.displayName,`${name}(4格剧场)`);
  assert.equal(ns.api.translateCharacterSkinName(owner,"4コマ劇場"),"4格剧场");
  assert.equal(ns.api.getItemTranslation(item),translatedItem);
}
for (const br of ["<br/>", "\n", ""]) {
  assert.equal(ns.api.getItemTranslation(`シクラメン「ハロウィン　${br}セクシー」スキンパック`), `仙客来「万圣节　${br}性感」皮肤礼包`);
  assert.equal(ns.api.getItemTranslation(`イソギク「クリスマス　${br}セクシー」スキンパック`), `矶菊「圣诞　${br}性感」皮肤礼包`);
  assert.equal(ns.api.getItemTranslation(`期間限定！${br}オンシジューム${br}ガルシンスキン${br}パック`), `限时！${br}文心兰${br}少女交响曲皮肤${br}礼包`);
  assert.equal(ns.api.getItemTranslation(`復刻オンシジューム特別スキン${br}パック「ガルシンスキン」`), `复刻文心兰特别皮肤${br}礼包「少女交响曲皮肤」`);
  assert.equal(ns.api.getItemTranslation(`団長補佐任命権パック${br}「シクラメン(黄金の加護)」`), `团长辅佐任命权礼包${br}「仙客来(黄金加护)」`);
  assert.equal(ns.api.getItemTranslation(`団長補佐任命権パック${br}「フィソステギア(黄金の加護)」`), `团长辅佐任命权礼包${br}「假龙头花(黄金加护)」`);
}
assert.equal(ns.api.getItemTranslation("ヒガンバナ団長補佐任命権"),"团长辅佐任命权（彼岸花）");
assert.equal(ns.api.getItemTranslation("サフラン 私服スキン"), "番红花 便服皮肤");
assert.equal(ns.api.translateCharacterSkinName("オンシジューム","ガールズシンフォニー"),"少女交响曲");
assert.equal(ns.api.getItemTranslation("オンシジューム　ガルシンスキン"),"文心兰　少女交响曲皮肤");
assert.equal(ns.api.getItemTranslation("コオニタビラコ クリスマススキン"), "稻槎菜 圣诞皮肤");
for (const type of ["A", "S"]) {
  assert.equal(ns.api.getItemTranslation("シギラリア(霧の世界" + type + ")"), "封印木(雾世界" + type + ")");
}
assert.equal(ns.api.getItemTranslation("メコノプシス　すれ違う少女スキン"), "绿绒蒿　擦肩而过的少女皮肤");
for (const id of [136905001, 136905002]) {
  const skin = meconopsisProfiles.find(p => p.masterCharacterIds.includes(id));
  assert.equal(reviewOf(skin).loginBonusReview, undefined);
  assert.equal(reviewOf(skin).loginBonusEntries, undefined);
}
assert.equal(ns.api.getItemTranslation("クコ(不死のあやかし)"), "枸杞(不死妖灵)");
const kukoSpirit = kukoProfiles.find(p => p.masterCharacterIds.includes(165601001));
assert.equal(reviewOf(kukoSpirit).loginBonusReview[0].association, "direct-audio");
const inushoumaAlt = inushoumaProfiles.find(p => p.masterCharacterIds.includes(142913000));
assert.equal(reviewOf(inushoumaAlt).loginBonusReview[0].audioResource, "c/142913/fkg_loginbonus");
assert.equal(reviewOf(inushoumaAlt).loginBonusEntries, undefined);
assert.deepEqual(Array.from(suirenProfiles.find(p => p.variant === "パラレル学園").masterCharacterIds), [121301001, 121301002, 121301003]);
for (const [skinId, baseId] of [[121310000, 121309], [121314000, 121313]]) {
  const alt = suirenProfiles.find(p => p.masterCharacterIds.includes(skinId));
  assert.equal(reviewOf(alt).loginBonusReview[0].audioResource, "c/" + baseId + "/fkg_loginbonus");
  assert.equal(reviewOf(alt).loginBonusEntries, undefined);
}
assert.equal(ns.api.getItemTranslation("ワレモコウ(4コマ劇場)"), "地榆(4格剧场)");
assert.equal(ns.api.getItemTranslation("アプリコット　4コマ劇場スキン"), "杏　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("ツツジ　巻き込まれた少女スキン"), "杜鹃　卷入风波的少女皮肤");
assert.equal(ns.api.getItemTranslation("シュウメイギク「ハロウィン　<br/>セクシー」スキンパック"), "秋明菊「万圣节　<br/>性感」皮肤礼包");
const tsutsujiSkin = tsutsujiProfiles.find(p => p.masterCharacterIds.includes(134203001));
assert.deepEqual(Array.from(tsutsujiSkin.masterCharacterIds), [134203001, 134203002]);
assert.equal(reviewOf(tsutsujiSkin).loginBonusReview, undefined);
assert.equal(reviewOf(tsutsujiSkin).loginBonusEntries, undefined);
assert.equal(ns.api.getItemTranslation("ガンライコウ(4コマ劇場)"), "雁来红(4格剧场)");
assert.equal(ns.api.getItemTranslation("スターグラス(4コマ劇場)"), "星光草(4格剧场)");
assert.equal(ns.api.getItemTranslation("スターグラス(霧の世界A)"), "星光草(雾世界A)");
assert.equal(ns.api.getItemTranslation("スターグラス(霧の世界SS)"), "星光草(雾世界SS)");
assert.equal(ns.api.getItemTranslation("タッカ・シャントリエリ　4コマ劇場スキン"), "箭根薯　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("デンドロビウム(4コマ劇場)"), "石斛兰(4格剧场)");
assert.equal(ns.api.getItemTranslation("アブラナ(4コマ劇場)"), "油菜(4格剧场)");
assert.equal(suisenProfiles.find(p => p.variant === "エゴイズムの水着").entries["オータリスティア"], "圣堂之缚");
assert.equal(ns.api.getItemTranslation("ゼラニウム(4コマ劇場)"), "天竺葵(4格剧场)");
assert.equal(ns.api.getItemTranslation("ブプレウルム　4コマ劇場スキン"), "圆叶柴胡　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("チコレ(4コマ劇場)"), "栽培菊苣(4格剧场)");
assert.equal(ns.api.getItemTranslation("チシャ(水着　セクシー)"), "莴苣(泳装　性感)");
assert.equal(ns.api.getItemTranslation("セントポーリア(4コマ劇場)"), "圣波莉亚(4格剧场)");
assert.equal(ns.api.getItemTranslation("チコレ　4コマ劇場スキン"), "栽培菊苣　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("セントポーリア　4コマ劇場スキン"), "圣波莉亚　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("チシャ「水着　セクシー」<br/>スキンパック"), "莴苣「泳装　性感」<br/>皮肤礼包");
assert.equal(ns.api.getItemTranslation("復刻チシャ「水着　セクシー」<br/>スキンパック"), "复刻莴苣「泳装　性感」<br/>皮肤礼包");
assert.equal(ns.api.getItemTranslation("チシャ「水着　セクシー」\nスキンパック"), "莴苣「泳装　性感」\n皮肤礼包");
assert.equal(ns.api.getItemTranslation("復刻チシャ「水着　セクシー」\nスキンパック"), "复刻莴苣「泳装　性感」\n皮肤礼包");
assert.equal(ns.api.getItemTranslation("チシャ「水着　セクシー」スキンパック"), "莴苣「泳装　性感」皮肤礼包");
assert.equal(ns.api.getItemTranslation("復刻チシャ「水着　セクシー」スキンパック"), "复刻莴苣「泳装　性感」皮肤礼包");
assert.ok(geraniumProfiles.some(p => !p.skinNames && p.entries["リゼラメル"] === "绯葵叠影"));
assert.equal(firstCatalog.character.entries["リゼラメル"], "绯葵叠影");
{
  // Assistant descriptions have separate plain and rich renderers, even when the strings match.
  const assistants = [107277271, 109100, 108600, 108601, 108602, 108603, 108604, 108605,
    108606, 108607, 108800, 108801, 108802, 108803];
  const profiles = assistants.map(id => catalog.characters.find(p => p.masterCharacterIds.includes(id)));
  assert.equal(new Set(profiles).size, assistants.length);
  for (const p of profiles) {
    assert.equal(p.patterns, undefined, p.displayName);
    const label = "★6" + p.names[0] + "×2";
    assert.equal(ns.api.transform(label), "★6 " + p.displayName + "×2");
  }
  for (const [source, expected] of [
    ["騎士団では団長の秘書・補佐を任されている。団長を慕い、献身的にサポートしてくれる。",
      "在骑士团担任团长的秘书与助理。仰慕团长，尽心尽力地为团长提供协助。"],
    ["ナーエを育てた団長のもとに訪れ、補佐してくれる。\n戦闘には参加できない。",
      "会来到养育自己的团长身边，协助团长。\n无法参加战斗。"],
  ]) {
    assert.equal(firstCatalog.character.entries[source], expected);
    assert.equal(firstCatalog.richEntries.get(ns.api.abilityKey(source))?.[0], expected);
    assert.equal(ns.api.transform(source), expected);
    assert.equal(ns.api.translateRichText(source, undefined, true), expected);
  }
  const stella = folders.characters.json["stella.json"];
  assert.equal(stella.patterns, undefined);
  assert.equal(stella.keywords, undefined);
  const sharedKeywords = folders.skills.json["ability-keywords.json"].keywords;
  for (const word of ["回避", "無効化", "クリティカル", "ガッツ", "HP保護", "特殊回避", "最大HPに対して"]) {
    assert.ok(sharedKeywords[word]?.length, word);
    for (const alias of sharedKeywords[word]) assert.ok(firstCatalog.character.keywords[word].includes(alias), alias);
  }
  const skill = "キラッと輝きお星さま☆彡";
  for (const gap of ["", " ", "　"]) for (const suffix of ["Lv", "Lv."]) for (const n of ["1", "５"]) {
    assert.equal(ns.api.transform(skill + gap + suffix + gap + n), "闪闪发光的小星星☆彡 Lv." + n);
  }
  assert.equal(ns.api.transform("★6ステラ(4コマ劇場)×2"), "★6 百可花(4格剧场)×2");
  assert.equal(ns.api.transform("☆６ ジュズダマ［新春］×2"), "☆６ 薏苡(新春)×2");
  assert.equal(ns.api.transform("拘束解除・一陽来復の扇 Lv.５"), "解除束缚·一阳来复之扇 Lv.５");
}
{
  const byId = id => catalog.characters.find(p => p.masterCharacterIds.includes(id));
  const shared = "心の光を絶やさない。";
  assert.equal(byId(144405).entries[shared], "不让心里的光熄灭。");
  assert.equal(byId(144405001).entries[shared], undefined);
  assert.equal(byId(144405001).entries["ステラ(4コマ劇場)"], "百可花(4格剧场)");
  assert.equal(ns.api.transformDetailed(shared, false, true).output, "不让心里的光熄灭。");
  const exclusive = byId(155511001).entries;
  assert.equal(exclusive["高速回転ラディアカット"], "高速回旋·辉光斩");
  const prevReadySkill = ns.state.entityReady;
  ns.state.entityReady = true;
  try {
    for (const rate of ["5.4", "5.6"]) {
      assert.equal(firstCatalog.character.entries[`敵単体に${rate}倍のダメージを与える`], undefined);
      assert.equal(ns.api.transform(`敵単体に${rate}倍のダメージを与える`), `对敌方单体造成${rate}倍伤害`);
      assert.equal(ns.api.translateBattleSkillDescription(`敵単体に${rate}倍のダメージを与える`), `对敌方单体造成${rate}倍伤害`);
    }
  } finally {
    ns.state.entityReady = prevReadySkill;
  }
}
// These dedicated skins use their own IDs in the skin table but share the original flower language.
for (const [baseId, skinIds, source, expected] of [
  [112807, [112807000], "魔力、成熟した魅力", "魔力、成熟的魅力"],
  [140901, [140901001, 140901000], "内気、はにかみ", "内向、羞涩"],
  [154301, [154301000, 154301002, 154301001], "自由な心、無言の愛、他", "自由的心、无言的爱等"],
  [116003, [116003000], "好奇心、穏やかな生活、他", "好奇心、平静的生活等"],
  [165601, [165601001], "誠実、過去を水に流す、他", "诚实、让往事随水流去等"],
]) {
  const base = catalog.characters.find(p => !p.skinNames && p.masterCharacterIds.includes(baseId));
  assert.equal(base.entries[source], expected);
  assert.equal(firstCatalog.character.entries[source], expected);
  assert.equal(ns.api.transformDetailed(source, false, true).output, expected);
  for (const id of skinIds) {
    const skin = catalog.characters.find(p => p.skinNames && p.masterCharacterIds.includes(id));
    assert.equal(skin.baseName, base.baseName);
    assert.ok(!Object.hasOwn(skin.entries, source), skin.displayName);
  }
}
assert.equal(ns.api.getItemTranslation("クロユリ(4コマ劇場)"), "黑百合(4格剧场)");
assert.equal(ns.api.getItemTranslation("クロユリ　4コマ劇場スキン"), "黑百合　4格剧场皮肤");
assert.equal(chishaProfiles.find(p => p.variant === "水着").entries["マーレヴィア・スラシア"], "沧海·逐浪斩");
assert.ok(umeProfiles.every(p => !p.masterCharacterIds.includes(130071)));
assert.equal(ns.api.getItemTranslation("クルクマ(4コマ劇場)"), "姜荷花(4格剧场)");
assert.equal(ns.api.getItemTranslation("オジギソウ　4コマ劇場"), "含羞草　4格剧场");
assert.equal(ns.api.getItemTranslation("クルクマ　4コマ劇場スキン"), "姜荷花　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("オジギソウ　4コマ劇場スキン"), "含羞草　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("オジギソウ(クリスマス)の技花"), "含羞草(圣诞节)的技花");
assert.equal(ns.api.getItemTranslation("オジギソウ(クリスマス)の装花"), "含羞草(圣诞节)的装花");
assert.equal(ns.api.getItemTranslation("カウスリップ(メイド)の技花"), "黄花九轮草(女仆)的技花");
assert.equal(ns.api.getItemTranslation("カウスリップ(メイド)の装花"), "黄花九轮草(女仆)的装花");
assert.equal(ns.api.getItemTranslation("タラゴンの技花"), "龙蒿的技花");
assert.equal(ns.api.getItemTranslation("タラゴンの装花"), "龙蒿的装花");
assert.equal(ns.api.getItemTranslation("カルダミネ・リラタの技花"), "水田碎米荠的技花");
assert.equal(ns.api.getItemTranslation("カルダミネ・リラタの装花"), "水田碎米荠的装花");
assert.equal(reviewOf(hoshikujakuProfiles.find(p => p.skinNames)).loginBonusReview[0].association, "client-resolved-audio");
assert.equal(ns.api.getItemTranslation("パープルパンジー　バナナスキン"), "紫花三色堇　香蕉皮肤");
assert.equal(ns.api.getItemTranslation("パープルパンジー(4コマ劇場)"), "紫花三色堇(4格剧场)");
assert.equal(ns.api.getItemTranslation("ジャスミン(4コマ劇場)"), "茉莉(4格剧场)");
assert.equal(ns.api.getItemTranslation("パープルパンジー　4コマ劇場スキン"), "紫花三色堇　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("ジャスミン　4コマ劇場スキン"), "茉莉　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("ヨウラクボタンの技花"), "荷包牡丹的技花");
assert.equal(ns.api.getItemTranslation("ヨウラクボタンの装花"), "荷包牡丹的装花");
assert.equal(ns.api.getItemTranslation("エーデルワイス(4コマ劇場)"), "雪绒花(4格剧场)");
assert.equal(ns.api.getItemTranslation("ブラックバッカラ(4コマ劇場)"), "黑巴卡拉(4格剧场)");
assert.equal(ns.api.getItemTranslation("シンビジューム(4コマ劇場)"), "大花蕙兰(4格剧场)");
assert.equal(ns.api.getItemTranslation("スノーフレーク(4コマ劇場)"), "雪片莲(4格剧场)");
assert.equal(ns.api.getItemTranslation("エーデルワイス　4コマ劇場スキン"), "雪绒花　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("ブラックバッカラ　4コマ劇場スキン"), "黑巴卡拉　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("シンビジューム　4コマ劇場スキン"), "大花蕙兰　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("スノーフレーク　4コマ劇場スキン"), "雪片莲　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("ブラックバッカラ(イースター)の技花"), "黑巴卡拉(复活节)的技花");
assert.equal(ns.api.getItemTranslation("ブラックバッカラ(イースター)の装花"), "黑巴卡拉(复活节)的装花");
assert.equal(ns.api.getItemTranslation("シンビジューム(バレンタイン)の技花"), "大花蕙兰(情人节)的技花");
assert.equal(ns.api.getItemTranslation("シンビジューム(バレンタイン)の装花"), "大花蕙兰(情人节)的装花");
assert.equal(ns.api.getItemTranslation("エーデルワイスの技花"), "雪绒花的技花");
assert.equal(ns.api.getItemTranslation("エーデルワイスの装花"), "雪绒花的装花");
assert.equal(ns.api.getItemTranslation("ギンラン(4コマ劇場)"), "银兰(4格剧场)");
assert.equal(ns.api.getItemTranslation("エノコログサ　4コマ劇場"), "狗尾草　4格剧场");
assert.equal(ns.api.getItemTranslation("ジャーマンアイリス(4コマ劇場)"), "德国鸢尾(4格剧场)");
assert.equal(ns.api.getItemTranslation("ギンラン　4コマ劇場スキン"), "银兰　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("エノコログサ　4コマ劇場スキン"), "狗尾草　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("ジャーマンアイリス　4コマ劇場スキン"), "德国鸢尾　4格剧场皮肤");
for (const skill of ["DUGS！", "D’s HNSP！", "D.I.S.T！"]) assert.equal(ns.api.transform(skill), skill);
assert.equal(ns.api.transform("スプエラスフィア"), "夏祭·流彩飞球");
assert.equal(ns.api.getItemTranslation("ゲッカビジン(4コマ劇場)"), "昙花(4格剧场)");
assert.equal(ns.api.getItemTranslation("ゲッカビジン　4コマ劇場スキン"), "昙花　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("エピデンドラム(新春)の技花"), "树兰(新春)的技花");
assert.equal(ns.api.getItemTranslation("エピデンドラム(新春)の装花"), "树兰(新春)的装花");
assert.equal(ns.api.getItemTranslation("モミジ(水着)の技花"), "枫叶(泳装)的技花");
assert.equal(ns.api.getItemTranslation("モミジ(水着)の装花"), "枫叶(泳装)的装花");
assert.equal(ns.api.transform("マルチプルワーキャッツ"), "多重猫影袭");
assert.equal(ns.api.transform("ゲルマニオンファイヤー"), "日耳曼烈焰魔球");
assert.equal(ns.api.transform("クロスブラストイグザ"), "十字爆裂·伊格扎");
assert.equal(ns.api.getItemTranslation("バイカモ(ハロウィン)の技花"), "梅花藻(万圣节)的技花");
assert.equal(ns.api.getItemTranslation("バイカモ(ハロウィン)の装花"), "梅花藻(万圣节)的装花");
assert.equal(ns.api.getItemTranslation("ワルナスビ(ハロウィン)の技花"), "刺萼龙葵(万圣节)的技花");
assert.equal(ns.api.getItemTranslation("ワルナスビ(ハロウィン)の装花"), "刺萼龙葵(万圣节)的装花");
assert.equal(ns.api.getItemTranslation("ストレプトカーパス(ハロウィン)の技花"), "海角樱草(万圣节)的技花");
assert.equal(ns.api.getItemTranslation("ストレプトカーパス(ハロウィン)の装花"), "海角樱草(万圣节)的装花");
assert.equal(ns.api.getItemTranslation("アルテミシア(クリスマス)の技花"), "艾蒿(圣诞节)的技花");
assert.equal(ns.api.getItemTranslation("アルテミシア(クリスマス)の装花"), "艾蒿(圣诞节)的装花");
for (const id of [125611000, 125612000]) {
  const skin = warunasubiProfiles.find(p => p.masterCharacterIds.includes(id));
  assert.equal(reviewOf(skin).loginBonusReview[0].association, "client-resolved-audio");
  assert.equal(skin.loginBonusVoiceRef, "c/125611/fkg_loginbonus");
}
assert.equal(ns.api.getItemTranslation("ビバーナムの技花"), "荚蒾的技花");
assert.equal(ns.api.getItemTranslation("ビバーナムの装花"), "荚蒾的装花");
assert.equal(ns.api.getItemTranslation("ビバーナム(ベイサボール)の技花"), "荚蒾(海湾球)的技花");
assert.equal(ns.api.getItemTranslation("ビバーナム(ベイサボール)の装花"), "荚蒾(海湾球)的装花");
assert.equal(ns.api.getItemTranslation("アンゼリカの技花"), "欧白芷的技花");
assert.equal(ns.api.getItemTranslation("アンゼリカの装花"), "欧白芷的装花");
assert.equal(ns.api.getItemTranslation("ビバーナム(4コマ劇場)"), "荚蒾(4格剧场)");
assert.equal(ns.api.getItemTranslation("クマツヅラ(4コマ劇場)"), "马鞭草(4格剧场)");
assert.equal(ns.api.getItemTranslation("クマツヅラ(クリスマス　セクシー)"), "马鞭草(圣诞　性感)");
assert.equal(ns.api.getItemTranslation("ビバーナム　4コマ劇場スキン"), "荚蒾　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("クマツヅラ　4コマ劇場スキン"), "马鞭草　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("クマツヅラ「クリスマス　<br/>セクシー」スキンパック"), "马鞭草「圣诞　<br/>性感」皮肤礼包");
assert.equal(ns.api.getItemTranslation("クマツヅラ「クリスマス　\nセクシー」スキンパック"), "马鞭草「圣诞　\n性感」皮肤礼包");
assert.equal(ns.api.getItemTranslation("クマツヅラ「クリスマス　セクシー」スキンパック"), "马鞭草「圣诞　性感」皮肤礼包");
for (const [ja, zh] of [["ゴデチア", "别春花"], ["コムギ(クリスマス)", "小麦(圣诞节)"], ["レインボーローズ", "彩虹玫瑰"], ["バイカソウ", "梅花草"], ["スキラ", "绵枣儿"]]) {
  for (const suffix of ["技花", "装花"]) {
    assert.equal(catalog.ui.materialEntries[ja + "の" + suffix], zh + "的" + suffix);
    assert.equal(ns.api.getItemTranslation(ja + "の" + suffix), zh + "的" + suffix);
  }
}
for (const [ja, zh] of [["レインボーローズ", "彩虹玫瑰"], ["バイカソウ", "梅花草"]]) {
  for (const suffix of ["封印石", "再封石"]) assert.equal(ns.api.getItemTranslation(ja + "の" + suffix), zh + suffix);
}
for (const [ja, zh] of [["コイソリハ隊", "三鸢一柳菊小队"], ["ベリーズ", "莓莓队"]]) {
  assert.equal(ns.api.transform(ja), zh);
  for (const entries of [catalog.ui.leaderCard.titles, ...thirdTierProfiles.map(p => p.entries)]) {
    for (const [source, translation] of Object.entries(entries)) {
      if (source.includes(ja)) assert.ok(translation.includes(zh), source);
    }
  }
}
assert.equal(ns.api.getMissionEntry("第75問　コイソリハ隊のメンバーで、〇〇が好きな花騎士は？"), "第75题　三鸢一柳菊小队里喜欢〇〇的是谁？");
for (const suffix of ["技花", "装花"]) {
  assert.equal(ns.api.getItemTranslation("サカキの" + suffix), "杨桐的" + suffix);
  assert.equal(ns.api.getItemTranslation("プルモナリアの" + suffix), "肺草的" + suffix);
}
assert.equal(ns.api.getItemTranslation("プルモナリアの封印石"), "肺草封印石");
for (const suffix of ["技花", "装花"]) {
  assert.equal(ns.api.getItemTranslation("カヤナの" + suffix), "爵床的" + suffix);
  assert.equal(ns.api.getItemTranslation("ディアスキアの" + suffix), "双距花的" + suffix);
  assert.equal(ns.api.getItemTranslation("ラークスパー(ハロウィン)の" + suffix), "飞燕草(万圣节)的" + suffix);
}
assert.equal(ns.api.getItemTranslation("センニチコウ(4コマ劇場)"), "千日红(4格剧场)");
assert.equal(ns.api.getItemTranslation("ヤマブキ　4コマ劇場スキン"), "棣棠花　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("サクランボ(4コマ劇場)"), "樱桃(4格剧场)");
assert.equal(ns.api.getItemTranslation("ディプラデニア ウェディングドレススキン"), "飘香藤 婚纱皮肤");
assert.equal(ns.api.getItemTranslation("ディプラデニアの技花"), "飘香藤的技花");
assert.equal(ns.api.getItemTranslation("ディプラデニアの装花"), "飘香藤的装花");
assert.equal(ns.api.getItemTranslation("ディプラデニアの封印石"), "飘香藤封印石");
assert.equal(ns.api.getItemTranslation("レッドジンジャー(4コマ劇場)"), "红姜花(4格剧场)");
assert.equal(ns.api.getItemTranslation("オトメユリ(4コマ劇場)"), "少女百合(4格剧场)");
assert.equal(ns.api.getItemTranslation("イチゴ(4コマ劇場)"), "草莓(4格剧场)");
assert.equal(ns.api.getItemTranslation("コスモス(4コマ劇場)"), "大波斯菊(4格剧场)");
assert.equal(ns.api.getItemTranslation("トウガラシ　4コマ劇場"), "辣椒　4格剧场");
assert.equal(ns.api.getItemTranslation("バニーカクタス(4コマ劇場)"), "白桃扇仙人掌(4格剧场)");
assert.equal(ns.api.getItemTranslation("ヒスイカズラ　4コマ劇場スキン"), "翡翠葛　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("ウツギ(4コマ劇場)"), "齿叶溲疏(4格剧场)");
assert.equal(ns.api.getItemTranslation("ウツギ　4コマ劇場スキン"), "齿叶溲疏　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("リューココリーネ(4コマ劇場)"), "阳光百合(4格剧场)");
assert.equal(ns.api.getItemTranslation("リューココリーネ　4コマ劇場スキン"), "阳光百合　4格剧场皮肤");
assert.equal(ns.api.getItemTranslation("ネコヤナギ　4コマ劇場"), "细柱柳　4格剧场");
assert.equal(ns.api.getItemTranslation("ポトス「バニー」スキン常設パック"), "绿萝「兔女郎」皮肤常驻礼包");
assert.equal(ns.api.getItemTranslation("オーニソガラム(4コマ劇場)"), "圣星花(4格剧场)");
assert.equal(ns.api.getItemTranslation("イオノプシジウム(4コマ劇場)"), "钻石花(4格剧场)");
assert.equal(ns.api.getItemTranslation("ゴデチア(4コマ劇場)"), "别春花(4格剧场)");
assert.equal(ns.api.getItemTranslation("グロリオサ　4コマ劇場"), "嘉兰　4格剧场");
for (const skin of [...viburnumProfiles, ...verbenaProfiles].filter(p => p.skinNames)) {
  assert.equal(reviewOf(skin).loginBonusReview, undefined);
  assert.equal(skin.loginBonusVoiceEntries, undefined);
}
const plumeriaAlt = plumeriaProfiles.find(p => p.masterCharacterIds.includes(125007000));
assert.equal(reviewOf(plumeriaAlt).loginBonusReview[0].audioResource, "c/125007/fkg_loginbonus");
assert.equal(reviewOf(plumeriaAlt).loginBonusEntries, undefined);
const dressedUpSnow = hatsuyukisouProfiles.find(p => p.masterCharacterIds.includes(116003000));
assert.equal(reviewOf(dressedUpSnow).loginBonusReview[0].audioResource, "c/116003000/fkg_loginbonus");
assert.equal(reviewOf(dressedUpSnow).loginBonusReview[0].association, "direct-audio");
assert.equal(ns.api.getItemTranslation("ハツユキソウ(おめかし)"), "初雪草(盛装)");
assert.equal(ns.api.getItemTranslation("ハツユキソウ ウェディングドレススキン"), "初雪草 婚纱皮肤");
assert.equal(ns.api.getItemTranslation("ハツユキソウ(チーパオ)"), "初雪草(旗袍)");
const koonitabirakoAlternate = koonitabirakoProfiles.find(p => p.masterCharacterIds.includes(160825000));
assert.equal(reviewOf(koonitabirakoAlternate).loginBonusReview[0].audioResource, "c/160825/fkg_loginbonus");
assert.equal(reviewOf(koonitabirakoAlternate).loginBonusEntries, undefined);
assert.equal(ns.api.getItemTranslation("イフェイオン(ミリロリ)"), "春星韭(军装洛丽塔)");
const ipheionChristmasSkin = ipheionProfiles.find(p => p.masterCharacterIds.includes(132015001));
assert.equal(reviewOf(ipheionChristmasSkin).loginBonusReview, undefined);
assert.equal(reviewOf(ipheionChristmasSkin).loginBonusEntries, undefined);
assert.ok(ipheionChristmasSkin.entries["パテシア・オブ・ホーリス"]);
assert.ok(ipheionProfiles.find(p => p.masterCharacterIds.includes(132015)).entries["高速回転ラディアカット"]);
assert.deepEqual(Array.from(saffronProfiles.find(p => p.variant === "私服").masterCharacterIds), [110403001,110403002]);
for (const id of [162909000,462909000]) {
  const skin = kitsunenobotanProfiles.find(p => p.masterCharacterIds.includes(id));
  assert.equal(skin.displayName, "狐牡丹(情人节·其他版本)");
  assert.equal(reviewOf(skin).loginBonusReview[0].audioResource, "c/162909/fkg_loginbonus");
  assert.equal(reviewOf(skin).loginBonusEntries, undefined);
}
for (const suffix of ["技花", "装花"]) {
  assert.equal(ns.api.getItemTranslation("アキレア(監獄島)の" + suffix), "蓍草(监狱岛)的" + suffix);
  assert.equal(ns.api.getItemTranslation("セントポーリア(きぐるみ)の" + suffix), "圣波莉亚(玩偶服)的" + suffix);
  assert.equal(ns.api.getItemTranslation("ゼラニウムの" + suffix), "天竺葵的" + suffix);
  assert.equal(ns.api.getItemTranslation("デュランタの" + suffix), "假连翘的" + suffix);
  assert.equal(ns.api.getItemTranslation("デンドロビウム(バレンタイン)の" + suffix), "石斛兰(情人节)的" + suffix);
  assert.equal(ns.api.getItemTranslation("デンドロビウム(憧れ)の" + suffix), "石斛兰(憧憬)的" + suffix);
  assert.equal(ns.api.getItemTranslation("アイビー(水着)の" + suffix), "常春藤(泳装)的" + suffix);
  assert.equal(ns.api.getItemTranslation("キツネノボタンの" + suffix), "狐牡丹的" + suffix);
  assert.equal(ns.api.getItemTranslation("サフラン(ジューンブライド)の" + suffix), "番红花(六月新娘)的" + suffix);
  assert.equal(ns.api.getItemTranslation("ヘレニウム(ジューンブライド)の" + suffix), "堆心菊(六月新娘)的" + suffix);
  assert.equal(ns.api.getItemTranslation("イフェイオンの" + suffix), "春星韭的" + suffix);
  assert.equal(ns.api.getItemTranslation("イフェイオン(メイド)の" + suffix), "春星韭(女仆)的" + suffix);
  assert.equal(ns.api.getItemTranslation("オンシジューム(バレンタイン)の" + suffix), "文心兰(情人节)的" + suffix);
  assert.equal(ns.api.getItemTranslation("コオニタビラコの" + suffix), "稻槎菜的" + suffix);
  assert.equal(ns.api.getItemTranslation("ラベンダーの" + suffix), "薰衣草的" + suffix);
  assert.equal(ns.api.getItemTranslation("セルリア(きぐるみ)の" + suffix), "新娘花(玩偶服)的" + suffix);
}
for (const { abilities = [], skinNames = {}, baseName } of [...new Set([...additionalNewYearProfiles, ...worldFlowerProfiles]), ...outerKnightProfiles, ...firstTierProfiles, ...secondTierProfiles, ...thirdTierProfiles, ...fourthTierProfiles]) {
  for (const [source, translation] of abilities) {
    assert.equal(ns.api.translateRichText(source, undefined, true),translation,source);
    assert.equal(ns.api.numbers(source),ns.api.numbers(translation),source);
  }
  for (const [source, translation] of Object.entries(skinNames)) {
    assert.equal(ns.api.translateCharacterSkinName(baseName,source),translation,source);
  }
}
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
assert.equal(ns.api.transform("雪解と芽吹の指輪(深い森)"), "雪融萌芽戒指（深林）");
assert.equal(ns.api.transform("ほっぺの絆創膏"), "贴在脸颊上的创可贴");
assert.equal(ns.api.transform("[自身]100%の確率で迎撃4倍\n[自身]攻撃力上昇：10%"),
  "[自身]以100%概率发动迎击:4倍\n[自身]攻击力提升:10%");
assert.equal(ns.api.transform("[自身]ターン経過に応じ、攻撃力上昇:5%(10ターンで最大)"),
  "[自身]随回合经过，攻击力提升:5%(10回合达到上限)");
assert.equal(ns.api.transform("舞い散る桜の指輪(深い森)"), "纷飞樱花戒指（深林）");
assert.equal(ns.api.transform("[自身]100%の確率で迎撃5倍\n[自身]攻撃力上昇:30%"),
  "[自身]以100%概率发动迎击:5倍\n[自身]攻击力提升:30%");
assert.equal(ns.api.transform("   [自身]攻撃属性追加：雪原の力  攻:+1%  防:+1%\n[ウィンターローズ]の花騎士が装備したときのみ[雪原の力]が発動する\n"),
  "\u2002\u2002\u2002[自身]追加攻击属性：雪原之力  攻:+1%  防:+1%\n仅由[冬之蔷薇]的花骑士装备时发动[雪原之力]\n");
assert.equal(ns.api.transform("[自身]攻撃属性追加：深い森の力\nリリィウッド所属の花騎士が装備した時、\nHP+0%  攻撃力+2%  防御力+3%\n"),
  "[自身]追加攻击属性：深林之力\n由百合树的花骑士装备时，\nHP+0%  攻击力+2%  防御力+3%\n");
const equipmentSetNote = "セット効果を持つ装備はその属性と装備者の所属国家との一致の際に1として\nカウントされ、それぞれ10、15、25カウントでセット効果が発動する。\nその効果はそのセット効果の条件を満たす装備者のみが受ける。";
const worldEquipmentPrefix = "   [自身]攻撃属性追加：雪原の力  攻撃力:+1%  防御力:+1%\n[ウィンターローズ]の花騎士が装備したときのみ[雪原の力]が発動する";
assert.equal(ns.api.transform(worldEquipmentPrefix + "\n\n" + equipmentSetNote),
  "\u2002\u2002\u2002[自身]追加攻击属性：雪原之力  攻击力:+1%  防御力:+1%\n仅由[冬之蔷薇]的花骑士装备时发动[雪原之力]\n\n" + ns.api.transform(equipmentSetNote));
const exclusiveEffect = "戦闘中、自身の属性と同じパーティメンバーの攻撃力と防御力が2%上昇";
const exclusiveRestriction = "\n※ネリネのみ装備可\n※異なる衣装のネリネには装備できません\n※装備合成の素材として選択不可";
const deepWoodsEquipment = "   [自身]攻撃属性追加：深い森の力  HP:+20%  攻撃力:+5%  防御力:+10%\n[リリィウッド]の花騎士が装備したときのみ[深い森の力]が発動する\n";
const localizedDeepWoods = "\u2002\u2002\u2002[自身]追加攻击属性：深林之力  HP:+20%  攻击力:+5%  防御力:+10%\n仅由[百合树]的花骑士装备时发动[深林之力]\n";
assert.equal(ns.api.transform(exclusiveEffect + "\n" + deepWoodsEquipment),
  ns.api.transform(exclusiveEffect) + "\n" + localizedDeepWoods);
assert.equal(ns.api.transform(deepWoodsEquipment + exclusiveEffect + exclusiveRestriction),
  localizedDeepWoods + ns.api.transform(exclusiveEffect + exclusiveRestriction));
const untranslatedEquipment = exclusiveEffect + exclusiveRestriction.replaceAll("ネリネ", "未収録の花騎士");
ns.api.otherEntityText.add(untranslatedEquipment);
assert.equal(ns.api.transform(deepWoodsEquipment + untranslatedEquipment), deepWoodsEquipment + untranslatedEquipment);
ns.api.otherEntityText.delete(untranslatedEquipment);
assert.equal(ns.api.transform("忍耐力の耳飾り"), "忍耐力的耳饰");
assert.equal(ns.api.transform("恥じらいの耳飾り"), "羞怯的耳饰");
assert.equal(ns.api.transform("豊かさに恵まれる耳飾り"), "天赐丰盈的耳饰");
assert.equal(ns.api.transform("思慮深い耳飾り"), "深思熟虑的耳饰");
for (const name of ["力の指輪+11", "未収録の耳飾り"]) {
  assert.equal(ns.api.transform(name), name);
}
assert.equal(ns.api.transform("光華祭総合1等の花冠"), "光华祭总榜第1名花冠");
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
    // MultiStyleText merges tag styles before resolving each run's Canvas font.
    this.drawnIndentFont=this.textStyles.battleIndent &&
      this.getFontString({...this.textStyles.default,...this.textStyles.battleIndent});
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
  DESIGNATED_NUM_TURNING_CARD_TEXT: "{0}を{1}消費して\n{2}枚のカードをめくりますか？\n{3}所持数 {4} → {5}",
  ENCOUNT_RAID_BOSS: (level, name, hp, maxHp, duration) =>
    `Lv ${level} ${name}\nHP ${hp} / ${maxHp}\nレイドボス逃亡まで あと ${duration}\nレイドボスの討伐にいますぐ向かいますか？`,
  RAID_WITHDRAWAL_MESSAGE: "現在出現中の\nLv{0} {1}\nから撤退しますか？",
  RAID_WITHDRAWAL_SUCCESS_MESSAGE: "Lv{0} {1}から\n撤退を行いました",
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
  STORAGE_CHARA_MATERIAL_DIALOG_SELL_NUMBERCHANGE_HTML5: '<FONT SIZE="20"></FONT>' + layoutPrefix + plainFont
    + "{0}を" + red + " {1} </font>個 売却しますか？<br><br><br><br><br> {2} 所持数 　{3} -> " + red + "{4}</font></P></TEXTFORMAT>",
  EQUIPMENT_REFINE_EXCHANGE_WARNING_MATERIAL: red + "※+8以上の装備が含まれています</font>",
  EQUIPMENT_REFINE_EXCHANGE_DIALOG_MESSAGE: layoutPrefix + plainFont.replace('SIZE="20"', 'SIZE="16"')
    + "{0}を {1} 使用して、{2}を {3} 精製しますか？<br>{4}に精製した装備はうしなわれます<br>{5}"
    + '<br><font size="14">※1度に大量の精製を行うと、完了まで時間がかかる場合があります    </font>'
    + "<br><br><br><br><br>{6}所持数 {7} -> {8}</P></TEXTFORMAT>",
  GARDEN_SHOP_LAYER_INFORMATION: "購入する{0}を選択してください",
  GARDEN_SHOP_CONFIRM_MESSAGE: "{0}を購入しますか？",
  GARDEN_SHOP_COMPLETE_MESSAGE: "{0}の購入が完了しました",
  GARDEN_SHOP_CONFIRM_REQUIRE_MESSAGE: "\n{0}所持数 {1} -> {2}",
  GARDEN_SHOP_REQUIRE_POINT: "必要{0}数:{1}",
  GARDEN_SHOP_POSSESSION_POINT: "所持{0}数:{1}",
  GARDEN_SHOP_SEED_SHORTAGE_ERROR: "{0}が足りません",
  GARDEN_SHOP_NAZUNA_SHORTAGE_ERROR: "{0}が足りません\nショップで購入しますか？",
  GARDEN_SHOP_CONFIRM_REQUIRE_SUGOUDE: "{0}(有償)所持数 {1} -> {2}\n{3}(無償)所持数 {4} -> {5}",
  BOX_GACHA_NOTICE_MESSAGE_75: name => "<FONT>※イベントガチャのラインナップは、通常BOXが10種、<br />　無限にリセット可能なEX BOXが1種となります。<br />"
    + "※イベントガチャは次のラインナップに進むとプレイに<br />　必要な『" + name + "』が多くなります。<br /></FONT>",
  GIGANTIC_PEST_LOG_JOIN_LINE_1: name => '<FONT SIZE="12">' + name + "が</FONT>",
  GIGANTIC_PEST_LOG_NUM_LINE_1: name => '<FONT SIZE="12">' + name + "が</FONT>",
  STAGE_LOG_ADD_GOLD: amount => "ゴールドを<font color='#FFFF00'>" + amount + "</font>獲得",
  GIFT_LIMIT_OVER_CONFIRMATION_DIALOG: "{0}を使用して、好感度・咲を解放しますか？\n{1}　所持数　{2}->　{3}",
  GIFT_LIMIT_OVER_TIKAI_CONFIRMATION_DIALOG: "{0}を使用して、好感度・誓を解放しますか？\n{1}　所持数　{2}->　{3}",
  GIFT_MARRIAGE_CONFIRMATION_DIALOG: "{0}を使用して、永遠の誓いを行いますか？\n{1}　所持数　{2}->　{3}",
  GIFT_MARRIAGE_BLESSING_CONFIRMATION_DIALOG: "{0}を使用して、永遠の誓い(祝福)を行いますか？\n{1}　所持数　{2}->　{3}",
  GIFT_LIMIT_OVER_DIALOG_MESSAGE: "{0}が解放されました",
  GIFT_MAX_BONUS_GET_MESSAGE: "ご褒美で華霊石を{0}個獲得！\n同一キャラ1人につき1回まで獲得できます",
  EVENT_LOGIN_BONUS_TEXT_EX: "{0}団長様！\n{1}",
  CHARACTER_QUEST_FINISH_MESSAGE: "『{0}』\nのクリア報酬として\n{1}を<font color='#ff0000'>{2}</font>個獲得しました\nプレゼントボックスよりお受け取りください",
  WHALE_DEFENCE_SKILL_RATE: "Lv1発動率{0}%, Lv2発動率{1}%, Lv3発動率{2}%",
  BOOK_UNLOCKED_COUNT_TEXT: "解放数 {0}/{1}",
  STAGE_LOG_CANNON: "キャノンパネルで敵{0}体を砲撃！",
  DUNGEON_LIMIT_MAINTENANCE: "{0}メンテナンスまで",
  MISSION_FINISH_MESSAGE: "『{0}』の達成\nおめでとうございます\n報酬はプレゼントボックスよりお受け取りください\n一部アイテムは直接追加されました",
  MISSION_FINISH_MESSAGE_DAILY: "『{0}』の達成\nおめでとうございます\n本日のデイリークエストポイントは\n直接追加されました",
  GIGANTIC_PEST_LOG_NUM_LINE_2: (num) => "<FONT SIZE=\"12\"></FONT><TEXTFORMAT LEFTMARGIN=\"5\" RIGHTMARGIN=\"5\" LEADING=\"-2\" EMBEDFONTS=\"0\"><FONT SIZE=\"12\" LETTERSPACING=\"0\" KERNING=\"0\" COLOR=\"#FFFF00\">" + num + "匹</FONT>討伐!</P></TEXTFORMAT>",
  NUMBER_CHANGE_STAGE_OPEN_SUMMMON_DUNGEON_HTML5: (item, owned, cost, stage) => "<FONT SIZE=\"20\"></FONT><TEXTFORMAT LEFTMARGIN=\"5\" RIGHTMARGIN=\"5\" LEADING=\"-2\" EMBEDFONTS=\"0\"><P ALIGN=\"CENTER\"><FONT SIZE=\"20\" LETTERSPACING=\"0\" KERNING=\"0\" EMBEDFONTS=\"0\">「" + item + "」を「<FONT SIZE=\"20\" LETTERSPACING=\"0\" KERNING=\"0\"  COLOR=\"#ff0000\" >" + cost + "</FONT>」消費して<br>" + stage + "を召喚しますか？<br><br><br><br>「" + item + "」所持数 " + owned + " -> <FONT SIZE=\"20\" LETTERSPACING=\"0\" KERNING=\"0\"  COLOR=\"#ff0000\" >" + (owned - cost) + "</FONT><br><br></FONT></P></TEXTFORMAT>",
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
class SceneDialogGiftRewardVoice {
  initialize() {}
}
context.root = {
  system:{NativeSound:{instance:{}}},
  masterdata:{MasterData},
  scenes:{SceneDialogMessage,SceneDialogGiftRewardVoice},
  scenedata:{SceneWorkRoom:{ItemListElement:class {}},SceneExchange:{ExchangeListElement:class {}}},
  ui:{layout:{Layouter,BasicListParameter:{}}},
  util:{StringUtil,PixiTextUtil},
  consts:{layouts:{header:"header",garden_insect_detail:"garden_insect_detail",garden_insect_popup:"garden_insect_popup",mini_game_kedama_game_select_character:"mini_game_kedama_game_select_character",mini_game_quest_list_item:"mini_game_quest_list_item"},components:{header:{textPlayerName:"playerName"},garden_insect_detail:{type:"type"}}},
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
  assert.equal(dialog.text, `确定出售${displayedName}<style_0> ${count} </style_0>个吗？\n\n\n\n\n ` +
    `${displayedName} 持有量　${owned} → <style_1>${owned - count}</style_1>`);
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
{
  const message = "『カケナガァシグモを捕獲』の達成\nおめでとうございます\n報酬はプレゼントボックスよりお受け取りください\n一部アイテムは直接追加されました";
  const { dialog } = rewardDialog(message);
  assert.equal(dialog.onLayouterComplete().updateText(false),
    "「捕获温泉卵蜘蛛」已完成\n恭喜！\n请到礼物箱领取奖励。\n部分道具已直接发放。");
  assert.equal(dialog.message, message);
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
assert.equal(substitute("DESIGNATED_NUM_TURNING_CARD_TEXT", "ゲームコイン", 100, 2, "ゲームコイン", "2,000", "1,900"),
  "消耗游戏币100个\n翻开2张卡片吗？\n游戏币持有量 2,000 → 1,900");
for (const [duration, localized] of [["02時間00分00秒", "02小时00分00秒"], ["00時間07分09秒", "00小时07分09秒"]]) {
  assert.equal(templateFixture.ENCOUNT_RAID_BOSS(90, "シハツクリサリス", "2,237,236", "2,237,236", duration),
    `Lv 90 始发之蛹\nHP 2,237,236 / 2,237,236\n距离突袭首领逃走还剩 ${localized}\n现在前往讨伐突袭首领吗？`);
}
assert.match(templateFixture.ENCOUNT_RAID_BOSS(90, "未収録ボス", "2,237,236", "2,237,236", "00時間07分09秒"),
  /^Lv 90 未収録ボス\nHP 2,237,236 \/ 2,237,236\n/u);
assert.equal(substitute("RAID_WITHDRAWAL_MESSAGE", "90", "ナイド・フラグメ"),
  "要从当前出现的\nLv90 奈德·碎片\n撤退吗？");
assert.equal(substitute("RAID_WITHDRAWAL_SUCCESS_MESSAGE", "90", "タネホシードー・デスティニー"),
  "已从Lv90 贪种蝇·命运\n撤退");
assert.equal(substitute("RAID_WITHDRAWAL_SUCCESS_MESSAGE", "90", "未収録ボス"),
  "已从Lv90 未収録ボス\n撤退");
assert.equal(ns.api.translatePresentSource("「トライサンボン」発見者報酬"), "「三叉角虫」发现者奖励");
assert.equal(ns.api.translatePresentSource("「未収録ボス」討伐戦参加報酬"), "「未収録ボス」讨伐战参与奖励");
assert.equal(ns.api.translateRaidBossName("ゼツコー・チョウ"), catalog.ui.scopedEntries.insectBookName["ゼツコー･チョウ"]);
{
  class RaidLayouter {
    constructor(layout) { this._layoutName = layout; this.fields = new Map(); }
    getText(key) {
      if (!this.fields.has(key)) this.fields.set(key, new PixiText());
      return this.fields.get(key);
    }
    getAutoCenteringText(key) { return this.getText(key); }
  }
  const layouts = ["raid_boss_list_item", "raid_boss_list_history_item", "raid_boss_confirmation",
    "event_raidboss_layer", "event_raid_second"];
  ns.api.installLayouter({ ui:{ layout:{ Layouter:RaidLayouter } },
    consts:{ layouts:Object.fromEntries(layouts.map(layout => [layout, layout])), components:{} } });
  for (const layout of layouts) {
    const layouter = new RaidLayouter(layout);
    const boss = ns.getMeta(layouter.getAutoCenteringText("BossNameText"));
    assert.equal(boss.scope.translate("トライサンボン"), "三叉角虫");
    assert.equal(boss.scope.translate("未収録ボス"), "未収録ボス");
    assert.equal(boss.scope.translate("タネホシードー・フリーダム"), "贪种蝇·自由");
    if (layout.includes("list")) assert.ok(ns.getMeta(layouter.getText("FinderNameText")).literal);
  }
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
assert.match(stored, /要使用华灵石/u);
assert.equal((stored.match(/<br>/gu) ?? []).length, 6);
const protectedItem = "スゴウデ庭師への依頼状";
ns.api.otherEntityText.add(protectedItem);
assert.match(substitute("STORAGE_CHARA_STRENGTH_DIALOG_NUMBERCHANGE", protectedItem, 1, protectedItem, 10, 9), /要使用スゴウデ庭師への依頼状</u);
ns.api.otherEntityText.delete(protectedItem);
ns.api.otherEntityText.add(flowerGem);
assert.match(StringUtil.substitute(" " + templateFixture.SHOP_POSSESSIONS_DIALOG,
  flowerGem, red + "3</font>", "装備所持枠", 5, "装備所持枠", 200, 205, flowerGem, 19, 16), /要消耗华灵石/u);
ns.api.otherEntityText.delete(flowerGem);
ns.api.untranslatedSkinText.add(ns.api.skinTextKey(flowerGem));
assert.match(substitute("STORAGE_CHARA_STRENGTH_DIALOG_NUMBERCHANGE", flowerGem, 1, flowerGem, 10, 9), /要使用華霊石</u);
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
assert.match(capacity, /^ <FONT.*要消耗华灵石.*扩充装备容量 5 格/u);
assert.match(capacity, /装备容量 200 → 205<br>华灵石持有量 19 → 16/u);

// Favorability dialogs: gift item args, concatenated date-scene notice, love-meter reward, and voice reward list.
const giftItems = ["咲花のハート", "誓いのハート", "誓いの指輪", "誓いの指輪(祝福)"];
for (const item of giftItems) ns.api.otherEntityText.add(item);
try {
  const sakuConfirm = substitute("GIFT_LIMIT_OVER_CONFIRMATION_DIALOG", "咲花のハート", "咲花のハート", "81", "80");
  assert.equal(sakuConfirm, "要使用咲花之心解锁好感度·咲吗？\n咲花之心　持有量　81 → 80");
  const sakuConverted = StringUtil.convertHtml(sakuConfirm, textStyle());
  const sakuField = new PixiText(sakuConverted.text, textStyle());
  assert.equal(sakuField.updateText(false), sakuConfirm);
  assert.equal(sakuField.drawnStyle.fontFamily, ns.api.chineseFont);
  assert.equal(substitute("GIFT_LIMIT_OVER_TIKAI_CONFIRMATION_DIALOG", "誓いのハート", "誓いのハート", "12", "11"),
    "要使用誓约之心解锁好感度·誓吗？\n誓约之心　持有量　12 → 11");
  assert.equal(substitute("GIFT_MARRIAGE_CONFIRMATION_DIALOG", "誓いの指輪", "誓いの指輪", "3", "2"),
    "要使用誓约戒指缔结永恒誓约吗？\n誓约戒指　持有量　3 → 2");
  assert.equal(substitute("GIFT_MARRIAGE_BLESSING_CONFIRMATION_DIALOG", "誓いの指輪(祝福)", "誓いの指輪(祝福)", "2", "1"),
    "要使用誓约戒指（祝福）缔结永恒誓约（祝福）吗？\n誓约戒指（祝福）　持有量　2 → 1");
  assert.equal(substitute("GIFT_LIMIT_OVER_DIALOG_MESSAGE", "好感度・咲"), "已解锁好感度·咲");
  assert.equal(substitute("GIFT_LIMIT_OVER_DIALOG_MESSAGE", "好感度・誓"), "已解锁好感度·誓");
} finally {
  for (const item of giftItems) ns.api.otherEntityText.delete(item);
}
const maxBonusWithDate = substitute("GIFT_MAX_BONUS_GET_MESSAGE", "100") +
  "\n\nさらにキャラクターのデートシーン(1回目)も解放されました。\n執務室の図鑑から確認できます。";
const maxBonusStyle = textStyle();
const maxBonusConverted = StringUtil.convertHtml(maxBonusWithDate, maxBonusStyle);
assert.equal(maxBonusConverted.text,
  "获得100个华灵石作为奖励！\n每1名角色最多可获得1次。\n\n同时解锁了角色的第1段约会剧情。\n可在执务室的图鉴中查看。");
const maxBonusField = new PixiText(maxBonusConverted.text, maxBonusStyle);
assert.equal(maxBonusField.updateText(false), maxBonusConverted.text);
assert.equal(maxBonusField.drawnStyle.fontFamily, ns.api.chineseFont);
const loveMeterReward = StringUtil.convertHtml(
  "おめでとうございます！\nラブメーターランクが10になったことで\n特別な専用装備がプレゼントBOXに贈られました。\n\n<font color='#FF0000'>※再度、報酬を受け取ることはできません</font>",
  textStyle(),
);
assert.equal(ns.api.stripTags(loveMeterReward.text),
  "恭喜！\n爱之计量条等级达到10，\n已将特别专用装备发至礼物箱。\n\n※无法再次领取此奖励");
assert.equal(loveMeterReward.styles.default.fontFamily, ns.api.chineseFont);
assert.equal(loveMeterReward.styles.style_0.fontFamily, ns.api.chineseFont);
const voiceRewardRows = [new PixiText("・自己紹介"), new PixiText("・戦闘開始①")];
const voiceRewardDialog = Object.assign(new SceneDialogGiftRewardVoice(), {
  _layouter: { getContainer: () => ({ width: 700 }) },
  _scrollView: { getContentLayer: () => ({ children: voiceRewardRows }) },
});
voiceRewardDialog.initialize();
assert.equal(voiceRewardRows[0].updateText(false), "・自我介绍");
assert.equal(voiceRewardRows[0].drawnStyle.fontFamily, ns.api.chineseFont);
assert.equal(voiceRewardRows[1].updateText(false), "・战斗开始①");
assert.equal(voiceRewardRows[1].drawnStyle.fontFamily, ns.api.chineseFont);

const gardener = "スゴウデ庭師への依頼状";
for (const [category, localized] of [
  ["背景", "背景"], ["東屋", "凉亭"], ["庭木", "庭园树木"], ["オブジェ", "摆件"],
  ["BGM", "BGM"], ["植木", "盆栽"], ["庭園キャラ", "庭园角色"], ["ミニゲーム", "小游戏"], ["テーマセット", "主题套装"],
]) {
  assert.equal(substitute("GARDEN_SHOP_LAYER_INFORMATION", category), `请选择要购买的${localized}`);
  assert.equal(ns.api.transform(`購入する${category}を選択してください`), `请选择要购买的${localized}`);
}
assert.equal(substitute("GARDEN_SHOP_SEED_SHORTAGE_ERROR", "庭園メダル"), "庭园勋章不足");
assert.equal(substitute("GARDEN_SHOP_SEED_SHORTAGE_ERROR", "ゴールド"), "金币不足");
assert.equal(substitute("GARDEN_SHOP_NAZUNA_SHORTAGE_ERROR", gardener), "巧匠园丁委托书不足。\n要前往商店购买吗？");
assert.equal(substitute("GARDEN_SHOP_CONFIRM_REQUIRE_MESSAGE", "庭園メダル", 100, 40), "\n庭园勋章 持有量 100 → 40");
for (const key of ["スノーガーデンツリー", "ノーマル鉢植え"]) ns.api.otherEntityText.add(key);
assert.equal(substitute("GARDEN_SHOP_CONFIRM_MESSAGE", "スノーガーデンツリー"), "要购买雪景庭园树吗？");
for (const [ja, zh] of [
  ["不滅のくまさん", "不灭的小熊"],
  ["くまさんコラボBGM①", "熊组联动BGM①"],
  ["みゅー様ぬいぐるみ", "咪呜大人毛绒玩偶"],
  ["前線基地の足", "前线基地害虫断足"],
  ["前線基地の脚", "前线基地害虫断足"],
  ["ラエヴァの像", "拉埃瓦雕像"],
]) {
  assert.equal(substitute("GARDEN_SHOP_CONFIRM_MESSAGE", ja), `要购买${zh}吗？`);
}
assert.equal(substitute("GARDEN_SHOP_COMPLETE_MESSAGE", "ノーマル鉢植え"), "已购买" + catalog.ui.gardenItemEntries["ノーマル鉢植え"]);
assert.equal(substitute("GARDEN_SHOP_CONFIRM_MESSAGE", "未収録の庭園家具"), "要购买未収録の庭園家具吗？");
for (const key of ["スノーガーデンツリー", "ノーマル鉢植え"]) ns.api.otherEntityText.delete(key);
assert.equal(substitute("GARDEN_SHOP_REQUIRE_POINT", gardener, 2), "所需巧匠园丁委托书：2");
assert.equal(substitute("GARDEN_SHOP_POSSESSION_POINT", gardener, 5), "巧匠园丁委托书持有量：5");
const confirmation = "<font color='#000000'>" + substitute("GARDEN_SHOP_CONFIRM_MESSAGE", gardener)
  + "\n" + substitute("GARDEN_SHOP_REQUIRE_POINT", gardener, 2) + "\n" + gardener + "所持数 5 -> 3</font>\n"
  + red + substitute("GARDEN_SHOP_CONFIRM_REQUIRE_SUGOUDE", gardener, 1, 1, gardener, 4, 2) + "</font>";
const localConfirmation = ns.api.translateGardenConfirmation(confirmation);
assert.match(localConfirmation, /购买.*巧匠园丁委托书.*\n所需巧匠园丁委托书：2\n巧匠园丁委托书 持有量 5 → 3/u);
assert.match(localConfirmation, /付费巧匠园丁委托书 持有量 1 → 1\n免费巧匠园丁委托书 持有量 4 → 2/u);
assert.equal(ns.api.translateGardenConfirmation("<font color='#000000'>道具不足\n所需道具：2</font>"), undefined);

assert.equal(ns.api.transform("スプリングガーデン各地", false, false, true), "春庭各地");
assert.equal(ns.api.transform("ウインターローズ", false, false, true), "冬之蔷薇");
assert.equal(ns.api.transform("ハイスコア ―"), "最高分 ―");
assert.equal(ns.api.transform("ハイスコア 12345"), "最高分 12345");
assert.equal(ns.api.transform("03時間59分43秒"), "03小时59分43秒");
assert.equal(ns.api.transform("00時間07分09秒"), "00小时07分09秒");
assert.equal(ns.api.transform("2時間30分"), "2小时30分");
assert.equal(ns.api.transform("3時間くらい"), "3時間くらい");
{
  function SceneDialogHarvest() { this._insectIconList = []; }
  SceneDialogHarvest.ITEM_ICON_SIZE = 94;
  SceneDialogHarvest.prototype.setName = function (container, name) {
    const field = new context.PIXI.Text(name, textStyle());
    field.scale = { x: 1, y: 1, set(x, y) { this.x = x; this.y = y; } };
    container.children.push(field);
  };
  ns.api.installConfirmationTextBounds({ scenes: { SceneDialogHarvest } });
  const harvest = new SceneDialogHarvest();
  const icon = { children: [] };
  harvest._insectIconList.push(icon);
  harvest.setName(icon, "アクアラクラン");
  assert.equal(icon.children[0].updateText(false), "水底蝎");
  assert.equal(icon.children[0].drawnStyle.fontFamily, ns.api.chineseFont);
}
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
assert.equal(ns.api.transform("ブロス"), "布洛丝");
assert.equal(ns.api.transform("ウィン(雪原のフォーマルワンピース)"), "Win(雪原礼服裙)");
assert.equal(ns.api.translateCharacterSkinName("アマル", "別バージョン"), "另一版本");
assert.equal(ns.api.translateCharacterSkinName("ベル", "ハロウィン　セクシー"), "万圣节　性感");
assert.equal(ns.api.translateCharacterSkinName("アルカ", "毛玉形態"), undefined);
assert.equal(ns.api.transform("(あと10ターン)"), "（剩余 10 回合）");
assert.equal(ns.api.transform("4 マス進めます"), "可前进 4 格");
assert.equal(ns.api.transform("エリア 11"), "区域 11");
assert.equal(ns.api.transform("お正月大入りシート2"), "新春豪华奖励卡 2");
assert.equal(ns.api.transform("獲得した累計「未収録投票券7」:"), "累计获得「未収録投票券7」：");
assert.equal(ns.api.transform("※獲得したトークン3は所持数に追加されます\n※トークン3の払い戻し数には、\n供託されたトークン3の未使用分も含まれます"),
  "※获得的「トークン3」将计入持有量。\n※返还的「トークン3」包含预存的「トークン3」中尚未使用的部分。");
assert.equal(ns.api.transform("ゲームコインの1戦あたりの賭け数を選択してください"),
  "请选择「游戏币」每1局的押注数量");
assert.equal(ns.api.transform("トークン3の1戦あたりの賭け数を選択してください"),
  "请选择「トークン3」每1局的押注数量");
assert.equal(ns.api.transform("※挑戦するには、1戦あたりの賭け数に対して、\n　最大勝負回数(51戦)の供託(預け金)が必要になります。\n　例）賭け数100を選択した場合、×51戦で「5,100個」のゲームコインが必要\n※1度でも負けた場合、賭けたゲームコインは全て消失しますが、\n　預けたゲームコインのうち、使用していない分は終了時に返却されます"),
  "※挑战时，需按每1局的押注数量，\n　预存最大对战次数(51局)的保证金(预存金)。\n　例）选择押注数100时，×51局需「5,100个」游戏币\n※只要落败1次，已押注的游戏币都将全部失去，\n　但预存的游戏币中未使用的部分将在结束时返还");
assert.equal(ns.api.transform("※挑戦するには、1戦あたりの賭け数に対して、\n　最大勝負回数(51戦)の供託(預け金)が必要になります。\n　例）賭け数100を選択した場合、×51戦で「5,100個」のトークン3が必要\n※1度でも負けた場合、賭けたトークン3は全て消失しますが、\n　預けたトークン3のうち、使用していない分は終了時に返却されます"),
  "※挑战时，需按每1局的押注数量，\n　预存最大对战次数(51局)的保证金(预存金)。\n　例）选择押注数100时，×51局需「5,100个」トークン3\n※只要落败1次，已押注的トークン3都将全部失去，\n　但预存的トークン3中未使用的部分将在结束时返还");
assert.equal(ns.api.transform("WINボーナス！"), "获胜奖励！");
assert.equal(context.root.TEXT.SUGOROKU_REWARD_ITEM_LIST_POPUP_TEXT(
  "華霊石を 15 獲得しました<br/>未知の道具を 1,200 獲得しました<br/>", "未知の形式<br/>"),
  "<font>获得「华灵石」 × 15<br/>获得「未知の道具」 × 1,200<br/></font><font>未知の形式<br/></font><br>请前往礼物箱查看。");

// 2A: Newly wired static, inline source, and dynamic templates (with literal commander name & remainingArgs:[1,2]).
assert.equal(StringUtil.substitute(templateFixture.EVENT_LOGIN_BONUS_TEXT_EX, "クコ", "本日ログイン特典"), "クコ团长！\n本日ログイン特典");
assert.equal(StringUtil.substitute(templateFixture.CHARACTER_QUEST_FINISH_MESSAGE, "セルリアの二つの夢", "華霊石", "2"),
  "「新娘花的两个梦想」\n通关奖励\n华灵石 × <font color='#ff0000'>2</font>\n请到礼物箱领取。");
assert.equal(StringUtil.substitute(templateFixture.WHALE_DEFENCE_SKILL_RATE, "50", "30", "20"), "Lv1 50% / Lv2 30% / Lv3 20%");
assert.equal(StringUtil.substitute(templateFixture.BOOK_UNLOCKED_COUNT_TEXT, "120", "300"), "已解锁 120/300");
assert.equal(StringUtil.substitute(templateFixture.STAGE_LOG_CANNON, "3"), "炮击格击中了3名敌人！");
assert.equal(StringUtil.substitute("【{0}回】探索を行い、以下の報酬を獲得しました。", "5"), "【5次】完成探索，获得以下奖励。");
assert.equal(StringUtil.substitute("【{0}回】探索を行い、以下の報酬を獲得しました。", "2"), "【2次】完成探索，获得以下奖励。");
assert.equal(StringUtil.substitute("{0}を{1}個消費してレイドポイントを全回復しますか", "華霊石", "2"), "消耗 2 个华灵石，完全恢复突袭点数吗？");
assert.equal(StringUtil.substitute("交換制限:{0} ", "10回"), "交換制限:10回 ");
assert.equal(ns.api.transform("交換制限:10回 "), "兑换上限：10 次 ");
assert.equal(ns.api.transform("交換制限:無制限"), "兑换上限：不限");
// PC live verification regressions (01 mission completion, 02 maintenance countdown, 03 exchange event currency, 07 minigame quests)
assert.equal(StringUtil.substitute(templateFixture.MISSION_FINISH_MESSAGE_DAILY, "害虫討伐要請 1/4"),
  "「害虫讨伐委托 1/4」已完成\n恭喜！\n今日的每日任务积分\n已直接发放。");
assert.equal(StringUtil.substitute(templateFixture.MISSION_FINISH_MESSAGE, "害虫討伐要請 4/4"),
  "「害虫讨伐委托 4/4」已完成\n恭喜！\n请到礼物箱领取奖励。\n部分道具已直接发放。");
assert.equal(StringUtil.substitute(templateFixture.MISSION_FINISH_MESSAGE, "緊急共闘作戦　その1"),
  "「紧急协同作战·第 1 项」已完成\n恭喜！\n请到礼物箱领取奖励。\n部分道具已直接发放。");
assert.equal(StringUtil.substitute(templateFixture.MISSION_FINISH_MESSAGE, "未知の限定任務 2/3"),
  "「未知の限定任務 2/3」已完成\n恭喜！\n请到礼物箱领取奖励。\n部分道具已直接发放。");
assert.equal(ns.api.transform("あと " + StringUtil.substitute(templateFixture.DUNGEON_LIMIT_MAINTENANCE, "7日 1/5")), "剩7天（1/5维护前）");
assert.equal(ns.api.transform("あと " + StringUtil.substitute(templateFixture.DUNGEON_LIMIT_MAINTENANCE, "2時間  5分 1/5")), "剩2小时5分（1/5维护前）");
assert.equal(ns.api.transform("あと 3日 13/01 に勲章報酬リセット"), "剩3天（1/1重置勋章奖励）");
assert.equal(ns.api.translateExchangeSource("緊急任務でバウンティマネーを入手しよう！"), "可在紧急任务获得赏金");
assert.equal(ns.api.translateExchangeSource("緊急任務で未収録通貨を入手しよう！"), undefined);
assert.equal(ns.api.transform("バウンティマネーと装備品を交換できます"), "可用赏金兑换装备");
assert.equal(ns.api.transform("バウンティマネーと華霊石を交換できます"), "可用赏金兑换华灵石");
assert.equal(ns.api.transform("バウンティマネーとキャラクターを交換できます"), "可用赏金兑换角色");
assert.equal(ns.api.transform("お日様勲章とフラワーメモリーを交換できます"), "可用太阳勋章兑换花之记忆");
assert.equal(ns.api.transform("虹色メダルとフラワーメモリーを交換できます"), "可用虹色勋章兑换花之记忆");
assert.equal(ns.api.transform("刻の輝石とフラワーメモリーを交換できます"), "可用时之辉石兑换花之记忆");
assert.equal(ns.api.transform("絡繰りの勲章とフラワーメモリーを交換できます"), "可用机关勋章兑换花之记忆");
assert.equal(ns.api.transform("期間限定で刻の輝石とキャラクターを交換できます"), "限时可用时之辉石兑换角色");
assert.equal(ns.api.transform("期間限定で刻の輝石と装備品を交換できます"), "限时可用时之辉石兑换装备");
assert.equal(ns.api.transform("再封石とキャラクターを交換できます"), "可用再封石兑换角色");
assert.equal(ns.api.transform("再封石と素材アイテムを交換できます"), "可用再封石兑换素材道具");
assert.equal(ns.api.transform("再封石と素材アイテムを交換できます。"), "可用再封石兑换素材道具。");
assert.equal(ns.api.transform("再封石と装備品を交換できます"), "可用再封石兑换装备");
assert.equal(ns.api.transform("団長メダルと団長補佐ナズナを交換できます"), "可用团长勋章兑换团长辅佐荠菜");
assert.equal(ns.api.transform("期間限定で未収録通貨と装備品を交換できます"), "期間限定で未収録通貨と装備品を交換できます");
assert.equal(ns.api.transform("未収録通貨と装備品を交換できます"), "未収録通貨と装備品を交換できます");
assert.equal(ns.api.transform("更新日：あと2日"), "更新日：剩2天");
assert.equal(ns.api.transform("終了日：あと5日"), "结束日：剩5天");
assert.equal(ns.api.transform("2026/12/31まで"), "2026/12/31截止");
assert.equal(ns.api.transform("12/31 23:59まで"), "12/31 23:59截止");
assert.equal(ns.api.transform("ナズナスコアを達成しました！\nおめでとうございます！\n報酬はプレゼントボックスよりお受け取りください"),
  "已达到荠菜分数目标！\n恭喜！\n请到礼物箱领取奖励。");
{
  const miniQuest = Object.assign(new Layouter(), { _layoutName: "mini_game_quest_list_item" });
  const titleScope = ns.getMeta(miniQuest.getText("titleText")).scope;
  const condScope = ns.getMeta(miniQuest.getText("conditionalText")).scope;
  const miniGameCases = [
    ["見習いのサンタさん", "见习圣诞老人", "SCORE 1,000を獲得しよう", "获得 1,000 分"],
    ["駆け出しのサンタさん", "新手圣诞老人", "SCORE 2,500を獲得しよう", "获得 2,500 分"],
    ["熟練のサンタさん", "熟练圣诞老人", "SCORE 5,000を獲得しよう", "获得 5,000 分"],
    ["一流のサンタさん", "一流圣诞老人", "SCORE 10,000を獲得しよう", "获得 10,000 分"],
    ["伝説のサンタさん", "传说圣诞老人", "SCORE 20,000を獲得しよう", "获得 20,000 分"],
    ["聖夜のクリスマスシューターズ", "圣夜圣诞射手", "SCORE 30,000を獲得しよう", "获得 30,000 分"],
    ["祝！初プレイ！", "祝！初次游玩！", "ナデシコ見参！！を1回タイムアップまで<br>プレイしよう", "游玩「石竹参上！」直至时间结束 1 次"],
    ["ミニゲーマー団長", "小游戏达人团长", "ナデシコ見参！！を5回タイムアップまで\nプレイしよう", "游玩「石竹参上！」直至时间结束 5 次"],
    ["見参の見習い", "参上见习生", "SCORE 50,000を獲得しよう", "获得 50,000 分"],
    ["見参の駆け出し", "参上新手", "SCORE 70,000を獲得しよう", "获得 70,000 分"],
    ["見参の玄人", "参上行家", "SCORE 100,000を獲得しよう", "获得 100,000 分"],
    ["見参の名人", "参上名人", "SCORE 120,000を獲得しよう", "获得 120,000 分"],
    ["見参の達人", "参上达人", "SCORE 125,000を獲得しよう", "获得 125,000 分"],
    ["見参の天下無双への道", "参上天下无双之路", "SCORE 150,000を獲得しよう", "获得 150,000 分"],
    ["ベビーラビット", "幼兔", "初級を1回クリアしよう", "通关初级 1 次"],
    ["キッズラビット", "小兔", "中級を1回クリアしよう", "通关中级 1 次"],
    ["ヤングラビット", "青年兔", "上級を1回クリアしよう", "通关上级 1 次"],
    ["アダルトラビット", "成年兔", "最上級を1回クリアしよう", "通关最上级 1 次"],
    ["スターラビット", "明星兔", "極限級1回クリアしよう", "通关极限级 1 次"],
    ["ブロッサムヒル到達", "抵达茂盛之丘", "ブロッサムヒルまで走りぬこう", "一路奔跑抵达茂盛之丘"],
    ["ロータスレイク到達", "抵达莲花湖", "ロータスレイクまで走りぬこう", "一路奔跑抵达莲花湖"],
    ["バナナオーシャン到達", "抵达香蕉海洋", "バナナオーシャンまで走りぬこう", "一路奔跑抵达香蕉海洋"],
    ["ベルガモットバレー到達", "抵达香柠檬谷", "ベルガモットバレーまで走りぬこう", "一路奔跑抵达香柠檬谷"],
    ["ウィンターローズ到達", "抵达冬之蔷薇", "ウィンターローズまで走りぬこう", "一路奔跑抵达冬之蔷薇"],
    ["全国家踏破", "走遍所有国家", "全ての国家を走り<br>リリィウッドに戻ってこよう", "跑遍所有国家，\n回到百合树吧"],
    ["ごきげんなブロス", "兴致勃勃的布洛丝", "SCORE200を獲得しよう", "获得 200 分"],
    ["まんざらでもないウィン", "暗自得意的 Win", "SCORE600を獲得しよう", "获得 600 分"],
    ["ひざのうえのベル", "膝上的贝尔", "SCORE1200を獲得しよう", "获得 1200 分"],
    ["ふえつづけるサン", "不断增多的 Sun", "SCORE1800を獲得しよう", "获得 1800 分"],
    ["みをまかせるリリ", "随波逐流的莉莉", "SCORE2400を獲得しよう", "获得 2400 分"],
    ["こんがらがるレン", "缠成一团的莲", "SCORE3000を獲得しよう", "获得 3000 分"],
    ["うたうリトル・レン", "歌唱的小莲", "SCORE3600を獲得しよう", "获得 3600 分"],
    ["でっかいアマル", "大大的阿玛尔", "SCORE4400を獲得しよう", "获得 4400 分"],
    ["小さな庭の創造主", "小小庭园的创世主", "SCORE5000を獲得しよう", "获得 5000 分"],
  ];
  for (const [tJa, tZh, cJa, cZh] of miniGameCases) {
    assert.equal(titleScope.translate(tJa), tZh);
    assert.equal(condScope.translate(cJa), cZh);
    assert.equal(condScope.translate(cJa.replace(/<br>/g, "\n")), cZh);
  }
  assert.equal(titleScope.translate("未知の地方到達"), "未知の地方到達");
}
assert.equal(StringUtil.substitute("※華霊石({0})から優先して消費されます", "有償"), "※将优先消耗华灵石（付费）");
assert.equal(StringUtil.substitute("<FONT SIZE=\"18\" COLOR=\"#{0}\" >{1}</FONT><FONT COLOR=\"#ffffff\">を装備することで\n攻略が有利に進められます。</FONT>", "ff8800", "常夏の力"),
  "<FONT SIZE=\"18\" COLOR=\"#ff8800\" >装备常夏之力</FONT><FONT COLOR=\"#ffffff\">可让\n攻略更加顺利。</FONT>");
assert.equal(context.root.TEXT.GIGANTIC_PEST_LOG_NUM_LINE_2("12"),
  "<FONT SIZE=\"12\"></FONT><TEXTFORMAT LEFTMARGIN=\"5\" RIGHTMARGIN=\"5\" LEADING=\"-2\" EMBEDFONTS=\"0\">击败了 <FONT SIZE=\"12\" LETTERSPACING=\"0\" KERNING=\"0\" COLOR=\"#FFFF00\">12</FONT> 只！</P></TEXTFORMAT>");
const summonDungeonHtml = context.root.TEXT.NUMBER_CHANGE_STAGE_OPEN_SUMMMON_DUNGEON_HTML5("強化精霊召喚キー", 20, 5, "世界花の力のダンジョン");
assert.ok(summonDungeonHtml.includes("消耗「强化精灵召唤钥匙」") && summonDungeonHtml.includes("召唤世界花之力副本吗？") && summonDungeonHtml.includes("持有量 20 → ") && summonDungeonHtml.includes(">15</FONT>"), summonDungeonHtml);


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
assert.equal(ns.api.stripTags(raidMessage.text), "消耗大型害虫通缉令 35\n要召唤突袭首领吗？\n大型害虫通缉令　持有量 117 → 82");
assert.equal(raidMessage.styles.default.fontFamily, ns.api.chineseFont);
assert.equal(raidMessage.styles.style_0.fill, "#FF0000");
assert.equal(raidMessage.styles.style_1.fill, "#FF0000");
ns.api.otherEntityText.delete(raidTicket);
const unknownRaidItem = "未収録の素材";
assert.equal(ns.api.stripTags(ns.api.translateRichSource(summonRaid(unknownRaidItem, 40, 12))),
  "消耗未収録の素材 40\n要召唤突袭首领吗？\n未収録の素材　持有量 12 → -28");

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
assert(localSummon.includes("消耗「华灵石」「" + redCount + "4</FONT>」<br>召唤"));
assert(localSummon.includes("「华灵石」持有量 10 → " + redCount + "6</FONT>"));
assert(ns.api.sameTags(summon, localSummon));
const noMaterial = "選択できる素材がありません\n<font color='0xFF0000'>原因：選択できる素材が1つもありません</font>";
assert.match(ns.api.translateRichSource(noMaterial), /^没有可选素材\n<font color='0xFF0000'>原因：连 1 个可选素材都没有/u);
assert.equal(
  ns.api.translateRichSource("選択できる素材がありません\n<font color='0xFF0000'>原因：これ以上レベルが上がりません</font>"),
  "没有材料可供选择\n<font color='0xFF0000'>原因：等级已达上限</font>"
);
assert.equal(
  ns.api.translateRichSource("選択できる素材がありません\n<font color='0xFF0000'>原因：対象のステータス上昇が限界に達しています</font>"),
  "没有材料可供选择\n<font color='0xFF0000'>原因：该属性的提升量已达上限</font>"
);
assert.equal(ns.api.transform("特命任務　シークレットガーデン"), "特命任务　秘密花园");
assert.equal(ns.api.transform("初級　シークレットガーデン探索"), "初级　秘密花园探索");
assert.equal(ns.api.transform("中級　シークレットガーデン探索"), "中级　秘密花园探索");
assert.equal(ns.api.transform("上級　シークレットガーデン探索"), "上级　秘密花园探索");
assert.equal(ns.api.transform("スキルレベル　Lv.5/5"), "技能等级　Lv.5/5");
assert.equal(ns.api.transform("スキルレベル Lv. 5/5"), "技能等级 Lv. 5/5");
const refineWarning = red + "※+8以上の装備が含まれています</font>";
const refine = layoutPrefix + plainFont.replace('SIZE="20"', 'SIZE="16"')
  + "華霊石を " + red + "4</font> 使用して、華霊石を " + red + "1</font> 精製しますか？<br>"
  + "華霊石に精製した装備はうしなわれます<br>" + refineWarning
  + '<br><font size="14">※1度に大量の精製を行うと、完了まで時間がかかる場合があります    </font>'
  + "<br><br><br><br><br>華霊石所持数 12 -> " + red + "8</font></P></TEXTFORMAT>";
const localizedRefine = ns.api.translateRichSource(refine);
assert.match(localizedRefine, /<font color='#ff0000'>※所选素材中含有强化至 \+8 或更高的装备<\/font>/u);
assert(ns.api.sameTags(refine, localizedRefine));

const master = new MasterData();
assert.equal(ns.state.entityReady,false);
master.SetMasterData();
assert.equal(ns.state.entityReady,true);
assert.equal(ns.state.skinReady,false);
master.setLoginMasterData();
assert.equal(ns.state.skinReady,true);
assert.equal(ns.api.translateBattleSkillDescription("無効化"),"无效化");

// The same item should not acquire a different name in the reward tooltip.
for (const [jp, cn] of [["しゃけ", "鲑鱼"], ["豚さん", "小猪"], ["花騎士の円卓", "花骑士圆桌"]]) {
  assert.equal(ns.api.getItemTranslation(jp), cn);
  assert.equal(ns.api.translateGameRewardName(context.root, jp), cn);
  assert.equal(ns.api.transform(jp, false, false, false, "original"), jp);
}
{
  const field = { nativeName: true };
  assert.equal(ns.api.translateBattleSkillField("Trance Stigma", field), "Trance Stigma");
  assert.equal(ns.api.translateBattleSkillField("Open the Wildcard！ Lv.5/5 発動率30%", field),
    "Open the Wildcard！ Lv.5/5 发动率 30%");
  const originalSkills = data.MasterBattleSkillDataList;
  const originalCharacters = data.MasterCharacterList;
  const whale = { MasterCharacterID: { value: 700000 }, Nickname: "斬撃型クジラ艇", BattleSkillID: 3000 };
  const other = { MasterCharacterID: { value: 999998 }, Nickname: "未収録", BattleSkillID: 9988 };
  try {
    data.MasterBattleSkillDataList = { Get: () => ({ strName: "クジラスラッシュ" }) };
    data.MasterCharacterList = { DataList: [whale] };
    ns.api.refreshMasterData(context.root);
    assert.equal(ns.api.translateBattleSkillField("クジラスラッシュ", field), "鲸刃斩");
    assert.equal(ns.api.transform("クジラスラッシュ"), "クジラスラッシュ");
    data.MasterCharacterList = { DataList: [whale, other] };
    ns.api.refreshMasterData(context.root);
    assert.equal(ns.api.translateBattleSkillField("クジラスラッシュ", field), undefined);
  } finally {
    data.MasterCharacterList = originalCharacters;
    data.MasterBattleSkillDataList = originalSkills;
    ns.api.refreshMasterData(context.root);
  }
}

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
  setResizeSkillName(name) {
    const field = this.getText(name);
    if (this._skillNamePositionY === -1) this._skillNamePositionY = field.y;
    nativeResize(field,this._skillNamePositionY);
  }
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
const nativeDetailResize = KnightDetail.prototype.setResizeSkillName;
const nativePopupSet = KnightSkillPopUp.prototype.setText;
const referenceDetail = new KnightDetail();
const referencePopup = new KnightSkillPopUp();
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
  ["未翻訳のとても長いテスト用技名","未翻訳のとても長いテスト用技名"],
  ["DUGS！","DUGS！"],
  ["テスト用の長い技名",extraLongLocal,11],
  ["氷術・ネレイスドルフィン","冰术·海仙女之海豚",15],
]) {
  referenceDetail.layouter.title.text = source;
  nativeDetailResize.call(referenceDetail, "SkillsName");
  nativePopupSet.call(referencePopup, "SkillsName", source);
  detail.getText("SkillsName").text = source;
  detail.setResizeSkillName("SkillsName");
  popup.setText("SkillsName",source);
  for (const layout of [detail.layouter,popup._layouter]) {
    const title = layout.getText("SkillsName");
    const rate = layout.getText("SkillsRate");
    assert.equal(title.updateText(false),expected);
    assert.equal(title.text,source);
    if (source === expected) {
      const native = layout === detail.layouter ? referenceDetail.layouter.title : referencePopup._layouter.title;
      assert.deepEqual([title.style.fontSize, title.y, title.scale.x], [native.style.fontSize, native.y, native.scale.x]);
      assert.equal(title.drawnStyle.fontFamily, native.style.fontFamily);
      assert.equal(title.drawnStyle.fontSize, native.style.fontSize);
      continue;
    }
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
// Evolution previews create new detail controllers over the same title and rate fields.
{
  const shared = new SkillLayout("knight_detail_ref");
  const preview = source => {
    const controller = new KnightDetail();
    controller.layouter = shared;
    controller._skillNamePositionY = -1;
    shared.title.text = source;
    controller.setResizeSkillName("SkillsName");
    return [shared.title.updateText(false), shared.title.style.fontSize, shared.title.y, shared.title.scale.x];
  };
  for (const [source, output] of [
    ["芽吹く希望と常春のプレゼント", "萌芽的希望与常春的礼物"],
    ["未翻訳のとても長いテスト用技名", "未翻訳のとても長いテスト用技名"],
    ["テスト用の長い技名", extraLongLocal],
  ]) {
    const initial = preview(source);
    assert.equal(initial[0], output);
    assert.equal(initial[2], shared.rate.y + 15 - initial[1]);
    for (let i = 0; i < 6; i++) assert.deepEqual(preview(source), initial);
    assert.deepEqual(preview("オータムナイトアート"), ["秋夜艺术", 15, shared.rate.y, 1]);
    assert.deepEqual(preview(source), initial);
  }
}
// The battle panel expands after its setter. A translated title must use the current width.
{
  class TestPanel {
    static SKILL_PANEL_DEFAULT_SIZE = 420;
    static TEXT_WIDTH_ADJUSTMENT = 40;
    _panel = { width: 420, height: 36 };
    _textNode = new PixiText("", { ...textStyle(), fontSize: 28, lineHeight: 36, textBaseline: "middle", trim: true });
    set skillName(value) { this._textNode.text = value; }
  }
  ns.api.installBattleSkillText({ scenedata: { SceneBattle: { SkillNamePanel: TestPanel } } });
  const panel = new TestPanel();
  const field = panel._textNode;
  panel.skillName = "テスト用の長い技名";
  panel._panel.width = 540;
  assert.equal(field.updateText(false), extraLongLocal);
  assert.equal(field.drawnStyle.fontSize, 28);
  assert.equal(field.drawnStyle.trim, true);
  assert.equal(field.drawnStyle.lineHeight, 36);
  assert.equal(field.drawnStyle.textBaseline, "middle");
  panel._panel.width = 420;
  field.updateText(false);
  assert(metric.measureText(extraLongLocal, field.drawnStyle).maxLineWidth <= 380);
  for (const name of ["DUGS！", "未収録のスキル"]) {
    panel.skillName = name;
    assert.equal(field.updateText(false), name);
    assert.equal(field.drawnStyle, field.style);
  }
  for (const whale of [false, true]) {
    const label = new PixiText("テスト用の長い技名", { ...textStyle(), fontSize: 14, lineHeight: 18, textBaseline: "middle" });
    const bounds = [whale ? 112 : 590, 21, true];
    const meta = ns.ensureMeta(label);
    meta.skill = { nativeName: true, bounds };
    if (whale) meta.whaleBounds = bounds;
    assert.equal(label.updateText(false), extraLongLocal);
    assert.equal(label.drawnStyle.lineHeight, 18);
    assert.equal(label.drawnStyle.textBaseline, "middle");
    assert(metric.measureText(extraLongLocal, label.drawnStyle).maxLineWidth <= bounds[0]);
    label.text = "DUGS！";
    label.updateText(false);
    assert.equal(label.drawnStyle, label.style);
  }
}
delete ns.state.catalog.character.entries["テスト用の長い技名"];
{
  class LoginBonusTaskFixture {
    createTalkBalloon(source) {
      this._talkBalloon ??= {
        text: new PixiText(source),
        set message(value) { this.text.text = value; },
      };
    }
  }
  class TalkBalloonMessageChangeTaskFixture {
    constructor(balloon, message) { this._balloon = balloon; this._message = message; }
    onInitialize() { this._balloon.message = this._message; }
  }
  const loginPrefs = { loginBonusCharacter: false };
  ns.api.installConfirmationTextBounds({
    util: { LocalSaveData: { Instance: loginPrefs } },
    scenedata: { SceneLoginBonus: {
      NormalLoginBonusTask: LoginBonusTaskFixture,
      TalkBalloonMessageChangeTask: TalkBalloonMessageChangeTaskFixture,
    } },
  });
  // Actual normal-login response: kana and kanji differ from the audio transcript.
  const serifText = "お、なにやらプレゼントが用意されてますよ？\nそれもこれも団長さんがきっといいコだからですね～。\nって、あたしだって体張って頑張ってるんですから、\nもちろんあたしの分もありますよね？";
  const christmasLine = "哦，好像有人备了礼物呢。\n一定是因为团长是个乖孩子吧～\n等等，我也豁出去了，这么卖力，\n当然也有我的份吧？";
  const task = new LoginBonusTaskFixture();
  task._loginBonusCharacterData = { characterId: 110043, _data: { characterId: 110043, serifText, overrideLoginVoice: "" } };
  task.createTalkBalloon(serifText);
  const loginTranslate = ns.getMeta(task._talkBalloon.text).scope.translate;
  assert.equal(loginTranslate(serifText), christmasLine);
  assert.equal(loginTranslate(serifText.replaceAll("\n", "")), christmasLine);
  assert.equal(loginTranslate(serifText + "別の台詞です。"), serifText + "別の台詞です。");
  const variant = "ゲーム側の異なる表記です。";
  function renderLogin(id, override = "", deputy = false, source = variant, skinId = id, serif = source) {
    loginPrefs.loginBonusCharacter = deputy;
    const fixture = new LoginBonusTaskFixture();
    fixture._loginBonusCharacterData = { characterId: id, _data: { characterId: id, characterSkinId: skinId, overrideLoginVoice: override, serifText: serif } };
    fixture.createTalkBalloon(source);
    return ns.getMeta(fixture._talkBalloon.text)?.scope?.translate(source) ?? source;
  }
  const resources = new Map();
  const anemoneKeys = new Set();
  const { characters: loginProfiles, loginVoices } = ns.state.catalog;
  const reviewedBlessings = new Map();
  for (const profile of loginProfiles) {
    const maint = reviewOf(profile);
    const voices = Object.entries(profile.loginBonusVoiceEntries ?? {});
    for (const source of Object.keys(maint.loginBonusEntries ?? {})) {
      const id = profile.masterCharacterIds[0];
      assert.equal(renderLogin(id, "", false, source, id, null), source, profile.displayName);
    }
    const ref = profile.loginBonusVoiceRef;
    assert.ok(voices.filter(([key]) => key.startsWith("c/")).length + Number(ref !== undefined) <= 1);
    if (ref !== undefined) {
      assert.ok(profile.skinNames);
      assert.match(ref, /^c\/[1-9]\d*\/fkg_loginbonus$/u);
      const definitions = loginProfiles.filter(p => p.baseName === profile.baseName && p.loginBonusVoiceEntries?.[ref]);
      const translations = new Set(definitions.map(p => p.loginBonusVoiceEntries[ref]));
      assert.equal(translations.size, 1, ref);
      const line = definitions[0].loginBonusVoiceEntries[ref];
      assert.equal(loginVoices.get(profile.baseName)?.get(ref), line);
      for (const id of profile.masterCharacterIds) {
        assert.equal(renderLogin(id), line, String(id));
        assert.equal(renderLogin(id, "fkg_loginbonus.mp3", true), line);
        assert.equal(renderLogin(id, "event.mp3", true), variant);
      }
    }
    for (const row of maint.loginBonusReview ?? []) {
      if (row.association === "candidate-base-fallback") {
        assert.equal(ref, undefined);
        for (const id of profile.masterCharacterIds) assert.equal(renderLogin(id), variant);
      }
      if (!row.candidate || row.association === "client-resolved-audio") {
        const key = row.audioResource.replace(/\.mp3$/, "");
        assert.ok(profile.loginBonusVoiceEntries?.[key] || ref === key, key);
      }
      if (profile.skinNames && row.association === "assumed-base-fallback") assert.equal(ref, row.audioResource.replace(/\.mp3$/, ""));
    }
    for (const [key, line] of voices) {
      if (profile.skinNames) {
        assert.ok(!loginProfiles.some(p => !p.skinNames && p.baseName === profile.baseName &&
          p.loginBonusVoiceEntries?.[key] === line), `Duplicate skin login translation: ${profile.displayName} / ${key}`);
      }
      const [kind, id, name] = key.split("/");
      assert.match(key, /^(?:c\/[1-9]\d*\/fkg_loginbonus|f\/[1-9]\d*\/fkg_\d{6}_loginbonus_forever)$/);
      if (kind === "f") assert.equal(name, "fkg_" + id.padStart(6, "0") + "_loginbonus_forever");
      assert.ok(line && line.split("\n").length <= 4);
      const reviewed = Object.values(maint.loginBonusEntries ?? {}).includes(line) ||
        maint.loginBonusReview?.some(row => row.audioResource === key && row.candidate?.zhCN === line);
      if (kind === "f") {
        const group = JSON.stringify([profile.baseName, key]);
        reviewedBlessings.set(group, (reviewedBlessings.get(group) ?? 0) + Number(!!reviewed));
      } else assert.ok(reviewed, key);
      if (resources.has(key)) assert.equal(resources.get(key), line, key);
      resources.set(key, line);
      if (profile.baseName === "アネモネ") anemoneKeys.add(key);
      const override = kind === "f" ? "assets/voice/f/" + id.padStart(6, "0") + "/" + name + ".mp3?1.609.0" : "";
      for (const masterId of profile.masterCharacterIds) {
        assert.equal(renderLogin(masterId, override, !!override), line, key + " / " + masterId);
      }
    }
  }
  for (const [group, count] of reviewedBlessings) assert.equal(count, 1, group);
  assert.equal(anemoneKeys.size, 18);
  assert.equal(loginProfiles.find(p => p.masterCharacterIds?.includes(160043000)).loginBonusVoiceRef, "c/160043/fkg_loginbonus");
  for (const [skinId, person] of [[103501001,666],[142001001,104],[144405001,388],[112901000,168],[112901001,168],[160043000,439]]) {
    const number = String(person).padStart(6, "0");
    const key = `f/${person}/fkg_${number}_loginbonus_forever`;
    const skin = loginProfiles.find(p => p.masterCharacterIds?.includes(skinId));
    assert.equal(skin.loginBonusVoiceEntries?.[key], undefined);
    assert.ok(resources.has(key));
    assert.equal(renderLogin(skinId, `assets/voice/f/${number}/fkg_${number}_loginbonus_forever.mp3`, true), resources.get(key));
  }
  assert.equal(renderLogin(144427, "", false, variant, 144405001), resources.get("c/144427/fkg_loginbonus"));
  for (const skin of loginProfiles.filter(p => p.skinNames && !p.variant.includes("別バージョン") && !p.loginBonusVoiceEntries)) {
    if (skin.baseName === "団長補佐ナズナ") continue;
    assert.equal(reviewOf(skin).loginBonusReview, undefined);
    assert.equal(reviewOf(skin).loginBonusEntries, undefined);
    const wearers = loginProfiles.filter(p => !p.skinNames && p.baseName === skin.baseName);
    assert.ok(wearers.length, skin.displayName);
    for (const id of skin.masterCharacterIds) {
      assert.equal(renderLogin(id), variant);
      assert.equal(renderLogin(id, "fkg_loginbonus.mp3", true), variant);
      for (const wearer of wearers) {
        const line = Object.entries(wearer.loginBonusVoiceEntries ?? {}).find(([k]) => k.startsWith("c/"))?.[1] ?? variant;
        for (const voice of wearer.masterCharacterIds) {
          assert.equal(renderLogin(voice, "", false, variant, id), line, wearer.displayName + " / " + id);
        }
      }
    }
  }
  assert.equal(renderLogin(144427, "", false, variant, 999999999), resources.get("c/144427/fkg_loginbonus"));
  assert.equal(renderLogin(999999999), variant);
  assert.equal(renderLogin(0, "", false, variant, 144405001), variant);
  assert.equal(renderLogin(999999999, "", false, variant, 144405001), variant);
  assert.equal(renderLogin(144427, "", false, variant, 165601001), variant);
  assert.equal(renderLogin(165601, "", false, variant, 165601001), resources.get("c/165601/fkg_loginbonus"));
  assert.equal(renderLogin(144405, "", false, variant, 144427), resources.get("c/144405/fkg_loginbonus"));
  const reused = new LoginBonusTaskFixture();
  reused._loginBonusCharacterData = { characterId: 144427, serifText: variant };
  reused.createTalkBalloon(variant);
  const previousBalloon = reused._talkBalloon;
  const previousTranslate = ns.getMeta(previousBalloon.text).scope.translate;
  assert.equal(previousTranslate(variant), resources.get("c/144427/fkg_loginbonus"));
  const nextWeekJa = "次回もお待ちしております";
  const nextWeekZh = ns.state.catalog.ui.entries[nextWeekJa];
  assert.ok(nextWeekZh && nextWeekZh !== nextWeekJa);
  assert.equal(previousTranslate(nextWeekJa), nextWeekZh);
  reused._loginBonusCharacterData = null;
  reused.createTalkBalloon(variant);
  assert.equal(ns.getMeta(previousBalloon.text).scope, undefined);
  assert.equal(previousTranslate(variant), variant);
  // Next-week stamp sheet switches the same balloon from character to navigator via TalkBalloonMessageChangeTask.
  for (const [data, navJa, navZh] of [
    [{ characterId: 144427, _data: { characterId: 144427, serifText: variant, overrideLoginVoice: "" } }, nextWeekJa, "下次也恭候您的到来"],
    [{ characterId: 110043, _data: { characterId: 110043, serifText: serifText, overrideLoginVoice: "event.mp3" } }, "次回もお待ちしてます！", "下次也等您来哦！"],
    [{ characterId: 999999999, _data: { characterId: 999999999, serifText: "", overrideLoginVoice: "" } }, "私は明日もここにいます。", "明天我也会在这里。"],
  ]) {
    loginPrefs.loginBonusCharacter = true;
    const sheetTask = new LoginBonusTaskFixture();
    sheetTask._loginBonusCharacterData = data;
    sheetTask.createTalkBalloon(data._data.serifText || variant);
    assert.ok(ns.getMeta(sheetTask._talkBalloon.text).scope);
    const changeTask = new TalkBalloonMessageChangeTaskFixture(sheetTask._talkBalloon, navJa);
    changeTask.onInitialize();
    assert.equal(ns.getMeta(sheetTask._talkBalloon.text).scope, undefined);
    assert.equal(sheetTask._talkBalloon.text.updateText(false), navZh);
  }
  // Navigator non-help scenes (1001-1004, 3001, 7001-7003) and speaker-consistency checks.
  for (const [ja, zh] of [
    ["きゅあ！　おまえ、よくきた。えらい、ほめる。\nげぼく、おくりもの。おまえ、またくる。\nみんな、まってる。こないの、だめ！",
      "啾呀！你终于来了。很好，夸你。\n仆从送礼物。你还要再来。\n大家都在等。不来可不行！"],
    ["団長様！おかえりなさい♪ 待ちくたびれてしまいましたよ！\nスコップちゃんが特別なプレゼントをお贈りします！\n毎日ログインしてくださいね♪",
      "团长大人，欢迎回来♪ 小铲子都等不及啦！\n小铲子准备了特别礼物送给您！\n记得每天登录哦♪"],
    ["全ミッション達成です！　さすがです、団長どの！\nお疲れさまでした！",
      "所有任务都完成了！不愧是团长阁下！\n辛苦您了！"],
    ["団長さん出勤チェック、ヨシ！\n……来るだけでも偉いですよ、本当に。優勝です。\n明日の分もありますから、ちゃんと来てくださいね？",
      "团长出勤确认，好！\n……光是能来就很了不起了，真的。简直满分。\n明天还有一份，记得来啊？"],
    ["ステラ団長様\n720日継続ログインボーナスです",
      "ステラ团长大人\n这是连续登录 720 天的奖励"],
    ["ステラご主人さま……！\n100日継続ログインボーナス、です……！",
      "ステラ主人……！\n这是连续登录 100 天的奖励的哦……！"],
    ["720日継続ログインボーナスみたいですね。",
      "好像是连续登录 720 天的奖励呢。"],
    ["おかえりなさい、団長さん。\nしばらくお見かけしなかったので、心配していました。\nジニアも喜びますし、よければ明日もいらしてくださいね。",
      "欢迎回来，团长。\n好一阵子没见到您，我一直在担心呢。\n吉妮娅也会高兴的，方便的话明天也请过来吧。"],
  ]) {
    assert.equal(ns.api.transform(ja), zh);
  }
  assert.equal(ns.state.catalog.ui.navigationHelpEntries.get("そんなことを言われても困ります、ジニア。"), "你这么说，我也很为难呀，吉妮娅。");
  assert.equal(ns.state.catalog.ui.navigationHelpEntries.get("討伐に出撃するマイセットを編成できるってさ！"), "据说可以编组讨伐出击用的预设队伍哦！");
  assert.equal(ns.state.catalog.ui.navigationHelpEntries.get("討伐に出撃するマイセットを編成できる、です！"), "可以编组讨伐出击用的预设队伍的哦！");
  loginPrefs.loginBonusCharacter = false;
  for (const missing of [null, "", "　…"]) {
    assert.equal(renderLogin(110043, "", false, serifText, 110043, missing), serifText);
    assert.equal(renderLogin(125003, "125007", true, variant, 125003, missing), variant);
  }
  // Exercise invalid catalogs without changing the production fixtures.
  const savedCatalog = ns.state.catalog;
  try {
    const key = "c/1/fkg_loginbonus";
    const skin = { baseName:"A", masterCharacterIds:[3], skinNames:{}, loginBonusVoiceRef:key };
    ns.state.catalog = null;
    message("catalog", { ui:{entries:{}}, characters:[
      skin,
      { baseName:"A", masterCharacterIds:[1], loginBonusVoiceEntries:{[key]:"甲"} },
      { baseName:"A", masterCharacterIds:[2], loginBonusVoiceEntries:{[key]:"乙"} },
      { baseName:"B", masterCharacterIds:[4], loginBonusVoiceEntries:{[key]:"丙"} },
      { baseName:"B", masterCharacterIds:[6], loginBonusVoiceEntries:{"c/4/fkg_loginbonus":"丁"} },
      { baseName:"A", masterCharacterIds:[5], loginBonusVoiceEntries:{"f/5/fkg_000005_loginbonus_forever":"祝福"} },
    ] });
    assert.equal(renderLogin(3), variant); // conflicting definitions
    assert.equal(renderLogin(3, "1", true), variant);
    assert.equal(renderLogin(4, "1", true), "丙");
    for (const ref of ["c/4/fkg_loginbonus", "c/999/fkg_loginbonus", "f/5/fkg_000005_loginbonus_forever"]) {
      skin.loginBonusVoiceRef = ref;
      assert.equal(renderLogin(3), variant);
    }
    skin.loginBonusEntries = { [variant]:"原文匹配" };
    assert.equal(renderLogin(3), variant);
    assert.equal(renderLogin(3, "event.mp3", true), variant);
  } finally {
    ns.state.catalog = savedCatalog;
  }
  assert.ok(anemoneKeys.has("f/79/fkg_000079_loginbonus_forever"));
  const forever = "assets/voice/f/000205/fkg_000205_loginbonus_forever.mp3?1.609.0";
  assert.equal(renderLogin(110043, "", false, serifText.replace("なにやら", "何やら").replace("いいコ", "いい子")), christmasLine);
  assert.equal(renderLogin(125003, "125007", true), resources.get("c/125007/fkg_loginbonus"));
  assert.equal(renderLogin(431009000), resources.get("c/131009/fkg_loginbonus"));
  assert.equal(renderLogin(125007000), resources.get("c/125007/fkg_loginbonus"));
  assert.equal(renderLogin(125007, forever, true), resources.get("f/205/fkg_000205_loginbonus_forever"));
  assert.equal(renderLogin(125007, forever), variant);
  assert.equal(renderLogin(125003, "110043", true), variant);
  assert.equal(renderLogin(110043, "event.mp3", true, serifText), serifText);
  assert.equal(renderLogin(142205001), variant);
  assert.equal(renderLogin(120029000), resources.get("c/120029/fkg_loginbonus"));
  for (const id of [120029001, 120047001, 120047002, 120047003, 112805001, 130301001, 153601001, 169607001, 120839001, 120851001, 130501001, 152703001, 121203001, 110407001, 111505000, 111505002, 142501001, 150601001, 111901001, 112803001, 152001001, 152801001, 113501001, 110401001, 141001001]) assert.equal(renderLogin(id), variant);
  assert.equal(renderLogin(146603001), resources.get("c/146603001/fkg_loginbonus"));
  assert.notEqual(renderLogin(146603001), renderLogin(146603));
  assert.equal(renderLogin(165601001), resources.get("c/165601001/fkg_loginbonus"));
  loginPrefs.loginBonusCharacter = false;
  const reviewedIds = new Set();
  const audioClips = new Set();
  let active = 0;
  const newYearLoginIds = [143507, 143509, 125013, 170017, 142019, 126407];
  for (const [index, profile] of newYearProfiles.entries()) {
    const key = "c/" + newYearLoginIds[index] + "/fkg_loginbonus";
    const [review] = reviewOf(profile).loginBonusReview;
    assert.equal(review.audioResource, key);
    assert.deepEqual(review.characterOrSkinIds, profile.masterCharacterIds);
    assert.ok(resources.get(key));
    for (const id of profile.masterCharacterIds) {
      assert.equal(renderLogin(id), resources.get(key));
      assert.equal(renderLogin(id, "event.mp3", true), variant);
    }
  }
  assert.notEqual(renderLogin(143507), renderLogin(143509));
  assert.equal(renderLogin(143507, "143509", true), resources.get("c/143509/fkg_loginbonus"));
  assert.equal(renderLogin(143509, "142019", true), variant);
  loginPrefs.loginBonusCharacter = false;
  for (const wfProfile of worldFlowerProfiles) {
    const { baseName, masterCharacterIds, loginBonusVoiceRef } = wfProfile;
    const { loginBonusReview, loginBonusEntries } = reviewOf(wfProfile);
    if (masterCharacterIds.every(id => sharedDoorSkinIds.has(id))) continue;
    assert.ok(loginBonusReview?.length);
    for (const row of loginBonusReview) {
      audioClips.add((row.batch ?? "world-flower") + ":" + row.clip);
      const key = row.audioResource.replace(/\.mp3$/, "");
      const owner = loginBonusVoiceRef && loginProfiles.find(p => p.baseName === baseName && p.loginBonusVoiceEntries?.[key]);
      const [source, expected] = row.candidate ? [row.candidate.ja, row.candidate.zhCN] :
        Object.entries((owner ? reviewOf(owner).loginBonusEntries : undefined) ?? loginBonusEntries ?? {}).find(([, line]) => line === resources.get(key)) ?? [];
      assert.ok(source && expected && expected.split("\n").length <= 4);
      if (row.candidate) assert.equal(loginBonusEntries,undefined);
      for (const id of row.characterOrSkinIds) {
        assert.ok(masterCharacterIds.includes(id) && !reviewedIds.has(id));
        reviewedIds.add(id);
        const task = new LoginBonusTaskFixture();
        task._loginBonusCharacterData = { characterId: id, _data: { characterSkinId: id, serifText: source } };
        task.createTalkBalloon(source);
        const { translate } = ns.getMeta(task._talkBalloon.text).scope;
        const repunctuated = source.replaceAll("。","。\n");
        assert.equal(translate(source),row.candidate ? source : expected);
        assert.equal(translate(repunctuated),row.candidate ? repunctuated : expected);
        const different = source + "別の台詞です。";
        assert.equal(translate(different),different);
        active++;
      }
    }
  }
  assert.equal(audioClips.size,24);
  assert.equal(active,38);
}
const sharedAbilities = parse(catalogRoot+"skills/ability-shared.json").sharedAbilities;
const originalJuzudama = parse(catalogRoot+"characters/juzudama.json");
const [thresholdSource,threshold] = [...(originalJuzudama.abilities ?? []), ...sharedAbilities].find(([key]) => key.includes("30%未満を満たした直後、パーティメンバーのHPを100%回復"));
assert.equal(threshold,"[5人]队伍成员因敌方攻击而使HP未满30%时，立即回复100%HP(战斗中3次)");
assert.equal(ns.state.catalog.richEntries.get(ns.api.abilityKey(thresholdSource))[0],threshold);
assert.equal(ns.api.numbers(thresholdSource),ns.api.numbers(threshold));
const hpTitle = "HPが低いほど";
assert.equal(new PixiText(hpTitle).updateText(false),"HP越低");
{
  const note = "※以下の効果が発動";
  const translated = "※发动以下效果";
  for (const [source, expected] of [
    [note, translated],
    ["夢が叶い、成就した願い\n" + note, "梦想实现，心愿成真\n" + translated],
    ["世界花ザフラ・アルアマルの化身の加護\n" + note, "世界花扎夫拉·阿马尔化身的加护\n" + translated],
  ]) {
    assert.equal(firstCatalog.character.entries[source], expected);
    assert.equal(ns.api.transform(source), expected);
    assert.equal(new PixiText(source).updateText(false), expected);
    assert.equal(new MultiStyleText(source, { default: textStyle() }).updateText(false), expected);
  }
}
for (const [source,localized] of [
  ["現在HPが低いほど効果が上昇する\n※このアビリティは「余剰回復率」に応じて上限が変動する","当前HP越低，效果越强\n※该能力的上限会随溢出回复率变化"],
  ["現在HPが低いほど効果が上昇する\n※このアビリティは「余剰回復率」の影響を受けない","当前HP越低，效果越强\n※该能力不受溢出回复率影响"],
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
  [PartyCharacterAbility,"[5人][【参戦】]自身の【HPが低いほど】【スキルダメージ】上昇:最大60%","[5人][参战]自身HP越低，技能伤害提升越多，最高提升60%"],
  [PartyEquipmentAbility,equipmentSource,"技能伤害提升:35%"],
  [PartyFlowerMemoryAbility,fmSource,"※通过能力追加的属性不计"],
  [PartyFlowerMemoryAbility,"※3体なら4%、2体なら8%、1体なら12%上昇","※3名敌人时提升4%，2名时提升8%，1名时提升12%"],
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
assert.equal(ns.api.stripTags(setLabel.updateText(false)),"技能伤害提升:35%");
assert.equal(setLabel.drawnFont,ns.api.chineseFont);
assert.equal(setLabel.textStyles.default.fontFamily,ns.api.chineseFont);
assert.equal(setLabel.textStyles.setEffect.fill,"#00FF00");
assert(setPopup._layouter.getText("SuffixText1").x>=30+setLabel.width);
const powerSetPopup=new EquipSetEffectPopup2v2("　　HPを維持可能:最大HPの300%まで ",
  "　　<id93>HPを維持可能</id93>:最大HPの<other>300%</other>まで ",
  {default:textStyle(),id93:{fill:"#00b0f0"},other:{fill:"#00FF00"}});
powerSetPopup.spriteSheetComplete();
const powerSetLabel=powerSetPopup._frame.children[0].multiStyleText;
assert.equal(powerSetLabel.updateText(false),"　　<id93>HP维持上限</id93>:最大HP的<other>300%</other>");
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
{
  const eventRewards = new ClaimAllDialog(["バウンティマネー × 150", "大物害虫の手配書 × 25",
    "スキップチケット × 3", "強化精霊召喚キー × 10", "スキップチケット × 5", "水影の秘石の欠片 × 6"]);
  eventRewards.initialList();
  const nazunaRewards = new ClaimAllDialog(["ナズナ特製ケーキ × 7", "団長メダル × 2", "★6水影の秘石 × 7"]);
  nazunaRewards.initialList();
  assert.deepEqual(nazunaRewards.list.rows.map(row => row.text), ["荠菜特制蛋糕 × 7", "团长勋章 × 2", "★6 水影秘石 × 7"]);
  assert.deepEqual(eventRewards.list.rows.map(row => row.text), ["赏金 × 150", "大型害虫通缉令 × 25",
    "扫荡券 × 3", "强化精灵召唤钥匙 × 10", "扫荡券 × 5", "水影秘石碎片 × 6"]);
}
const directReward="----以下はプレゼントボックスに含まれません----";
const batchDialog=new ClaimAllDialog([directReward,rawReward+" × 1000","未収録の交換品 × 1"]);
batchDialog.initialList();
const [firstParameter,longParameter,unlistedParameter]=batchDialog.list.rows;
assert.equal(firstParameter.text,"----以下奖励直接发放----");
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
const worldItems = new Map([
  [1, { strName: worldDiamond, Description: worldGiftDescription }],
  [2, { strName: worldUnknownEquip, Description: worldGiftDescription }],
  [3, { strName: "献身的な愛の耳飾り", Description: "※ヘリオトロープのみ装備可" }],
  [4, { strName: worldDiamond, Description: worldGiftDescription, MasterEquipExclusiveValue: [999991] }],
]);
class SearchPreview {
  itemPopup = worldPreview;
  itemList = { eventIconMouseOver: { dispatch: e => this.itemPopup.setContent(e.source) } };
  setPopupEvent() {}
}
class SearchResult {
  itemPopup = worldResult;
  itemIconList = [];
  onMouseOverEvent(e) { this.itemPopup.setContent(e.source); }
}
class PackDetail {
  itemPopup = new CommonMiniPopup();
  displayItemPopup(e) { this.itemPopup.setContent(e.source); }
}
ns.api.installPopups({
  scenes: { SceneWorldSearchDialog: SearchPreview, SceneDialogWorldSearchResult: SearchResult,
    SceneDialogItempackDetails: PackDetail },
  masterdata: { MasterData: { Instance: { MasterItemList: { Get: id => worldItems.get(id) } } } },
});
const previewScene = new SearchPreview(), resultScene = new SearchResult(), packScene = new PackDetail();
previewScene.setPopupEvent();
const previewReward = (source, id) => previewScene.itemList.eventIconMouseOver.dispatch({
  source, valueAny: { displayObject: { loadedMasterItemId: id } },
});
const resultReward = (source, id) => {
  resultScene.itemIconList[0] = { loadedMasterItemId: id };
  resultScene.onMouseOverEvent({ source, currentTarget: { name: "0" } });
};
for (const [popup, source, expected] of [
  [worldPreview, worldDiamond+"  所持数:1913\n"+worldGiftDescription, "顶级钻石  持有量:1913\n赠送给角色可提升好感度。"],
  [worldPreview, worldUnknownEquip+"  所持数:1,913\n"+worldGiftDescription, worldUnknownEquip+"  持有量:1,913\n"+worldGiftDescription],
  [worldResult, worldDiamond+"\n"+worldGiftDescription, "顶级钻石\n赠送给角色可提升好感度。"],
  [worldResult, worldUnknownEquip+"\n"+worldGiftDescription, worldUnknownEquip+"\n"+worldGiftDescription],
  [worldPreview, "未収録の花騎士\n探索力：12,345 (国家ボーナス +6,789) ", "未収録の花騎士\n探索力：12,345（国家加成 +6,789）"],
  [worldResult, "献身的な愛の耳飾り\n※ヘリオトロープのみ装備可", "奉献之爱的耳饰\n※仅天芥菜可装备"],
  [mini, worldDiamond+"  所持数:1913\n"+worldGiftDescription, worldDiamond+"  所持数:1913\n赠送给角色可提升好感度。"],
]) {
  const id = source.startsWith(worldDiamond) ? 1 : source.startsWith(worldUnknownEquip) ? 2 : 3;
  if (popup === worldResult) resultReward(source, id);
  else if (popup === worldPreview && source.includes("所持数")) previewReward(source, id);
  else popup.setContent(source);
  assert.equal(popup.content.updateText(false),expected);
}
const diamondSource = worldDiamond + "\n" + worldGiftDescription;
for (const id of [4, undefined, 2, 1, 4]) {
  resultReward(diamondSource, id);
  packScene.displayItemPopup({ source: diamondSource }, id);
  for (const popup of [worldResult, packScene.itemPopup]) {
    assert.equal(popup.content.updateText(false), id !== 4 ? "顶级钻石\n赠送给角色可提升好感度。" : diamondSource);
  }
}
const ownedDiamond = worldDiamond + "  所持数:1\n" + worldGiftDescription;
previewReward(ownedDiamond, 4);
assert.equal(worldPreview.content.updateText(false), worldDiamond + "  持有量:1\n" + worldGiftDescription);
worldPreview.setContent(ownedDiamond);
assert.equal(worldPreview.content.updateText(false), "顶级钻石  持有量:1\n赠送给角色可提升好感度。");
worldPreview.setContent("古代バナナ遺跡(霊獣 命、覚醒竜)");
assert.equal(worldPreview.content.updateText(false), "古代香蕉遗迹（灵兽 命之安瓿、觉醒龙）");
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
  equip_evolution_item:["EquipText",[708,80]],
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
  consts:{components:{},layouts:Object.fromEntries([...Object.keys(guardedSlots),"exchange_right_item","exchange_right_equipment","knight_right_equipinfo","knight_right_equipsale","knight_right_equipsynthesis","knight_right_equipstoragematerial"].map(name=>[name,name]))}};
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
    ["ウサギゴケの技花", "兔兔苔的技花"],
    ["ウサギゴケの装花", "兔兔苔的装花"],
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
  materialDetail.setCharacterNameText("トリカブト(天つ花の令嬢)の技花");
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
for (const layout of ["knight_right_equipinfo", "knight_right_equipsale", "knight_right_equipsynthesis", "knight_right_equipstoragematerial", "exchange_right_equipment"]) {
  const experience = new GuardedLayout(layout).getText("NextLevelExp");
  for (const [source, localized] of [["あと0","还差 0 经验"],["あと2","还差 2 经验"],["あと1,024","还差 1,024 经验"],["-----","-----"]]) {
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
{
  const savedMode = ns.state.gachaTextMode;
  const savedGame = ns.state.gachaScopeGame;
  const savedGetCharacterProfile = ns.api.getCharacterProfile;
  const insufficient = "華霊石が不足しています\n華霊石購入へ移動しますか？";
  const field = (text, x = 0) => ({ text, x, style: { wordWrapWidth: 800, lineHeight: 26 } });
  class GachaPage { static _selectTabOrderNum = 0; }
  class Lineup {}
  class PickupLineup {}
  class FilterDialog {}
  class GachaProduction {
    constructor(character) { this.sceneDialogGachaRetry = { currentCharacterDatas: [character] }; }
  }
  class YesNo {
    constructor(message) { this._message = message; }
    onLayouterComplete() { this.confirmText = field(this._message); }
  }
  class DrawConfirmation {
    _title = "期間限定ガチャ 12";
    fields = {
      message: field(this._title + "を引きますか？"),
      sum_item: field("華霊石所持数", 360),
      pay_item: field("華霊石(有償)"),
      free_item: field("華霊石(無償)"),
      warning_message: field("※華霊石(無償)から優先して消費されます\n※ガチャの結果を確定した際に、華霊石が消費されます"),
      sum_stone_before: field("5500", 535),
      sum_stone_after: field("500", 700),
    };
    _layouter = { getText: id => this.fields[id] };
    onLayouterComplete() {}
  }
  const draw = new DrawConfirmation();
  const stack = { _sceneList: [new GachaPage(), draw], _nowSceneIndex: 1 };
  const gachaGame = {
    scenes: { SceneGacha: GachaPage, SceneGachaProduction: GachaProduction,
      SceneGachaLineup: Lineup, SceneGachaAnyPickupLineup: PickupLineup, SceneDialogBase: FilterDialog,
      sceneDialogYesNoClose: YesNo, SceneDialogGachaConfirm: DrawConfirmation },
    scenedata: { SceneGacha: { tabOrderNum: { seed: 1, ticket: 2 },
      Gacha: { instance: { isPaymentGacha: master => master.paid } } } },
    consts: { components: { dialog_gacha_confirm: Object.fromEntries(Object.keys(draw.fields).map(key => [key, key])) } },
    TEXT: { DIALOG_GACHA_STONE_MISSING_GOTO_STONE_PAYMENT: insufficient },
  };
  ns.api.installGachaScope(gachaGame, { getSharedInstance: () => stack });
  ns.api.installConfirmationTextBounds(gachaGame);
  try {
    const page = stack._sceneList[0];
    page._nowLayer = {};
    for (const Type of [Lineup, PickupLineup]) {
      for (const masterGachaData of [{ tabOrderNum: 0 }, { tabOrderNum: 1, displayEndDate: "2026/12/31" },
        { tabOrderNum: 2, isGachaTypeStepup: () => true }, { tabOrderNum: 2, paid: true }, { tabOrderNum: 2 }]) {
        GachaPage._selectTabOrderNum = masterGachaData.tabOrderNum;
        page._gachaData = { masterGachaData };
        const roster = new Type();
        roster._nowLayer = {};
        roster._gachaData = { masterGachaData };
        stack._sceneList = [page, roster, new FilterDialog()];
        stack._nowSceneIndex = 2;
        const protectedPage = !masterGachaData.tabOrderNum || masterGachaData.displayEndDate ||
          masterGachaData.isGachaTypeStepup || masterGachaData.paid;
        assert.equal(ns.state.gachaTextMode({ parent: page._nowLayer }), protectedPage ? "original" : "local");
        assert.equal(ns.state.gachaTextMode({ parent: roster._nowLayer }), "local");
        assert.equal(ns.state.gachaTextMode(), "local");
      }
    }
    assert.equal(ns.api.transform("フィルター"), "筛选");
    assert.equal(ns.api.transform("ステータスはレベルMAX時です"), "显示满级时的能力值");
    const sidebarCases = [
      ["所属国家：ブロッサムヒル", "所属国家：茂盛之丘"], ["タイプ：攻撃", "类型：攻击"],
      ["品種：ミカン科", "品种：芸香科"], ["戦闘スキル：単体", "战斗技能：单体"],
      ["所属国家：ベルガモットバレー", "所属国家：香柠檬谷"], ["タイプ：回復", "类型：恢复"],
      ["品種：ヒガンバナ科", "品种：石蒜科"], ["戦闘スキル：全体", "战斗技能：全体"],
      ["品種：未登録テスト科", "品种：未登録テスト科"],
    ];
    class SidebarMaster {
      getInformationDispList() {
        return sidebarCases.map(([source]) => Object.assign(new PixiText(source), { width: 180, x: 0 }));
      }
    }
    ns.api.installWrapBounds({ masterdata: { MasterCharacterData: SidebarMaster } });
    const sidebar = new SidebarMaster();
    for (const sceneIndex of [2, -1]) {
      stack._nowSceneIndex = sceneIndex;
      sidebar.getInformationDispList(280).forEach((row, index) => {
        assert.equal(row.updateText(), sidebarCases[index][1]);
        assert.equal(row.text, sidebarCases[index][0]);
        assert.equal(row.x, 50);
        assert.deepEqual(Array.from(ns.getMeta(row).scope.bounds), [280, 35, true]);
      });
    }
    assert.equal(ns.api.transform("タイプ：回復"), "タイプ：回復");
    GachaPage._selectTabOrderNum = 0;
    stack._nowSceneIndex = 0;
    assert.equal(sidebar.getInformationDispList(280)[1].updateText(), "タイプ：攻撃");
    assert.equal(ns.api.transform("タイプ：攻撃"), "タイプ：攻撃");
    stack._sceneList = [page, draw];
    stack._nowSceneIndex = 1;
    draw.onLayouterComplete();
    const translate = field => ns.getMeta(field).scope.translate(field.text);
    assert.equal(ns.state.gachaTextMode(), "original");
    const name = "覚醒竜 センティ";
    const description = "キャラクターの「レベル上限突破」に使用します";
    const tooltip = name + "\r\n(" + description + ")";
    const hover = new AutoCenteringText(tooltip);
    const mouse = { _mouseOverText: hover };
    gachaGame.ui = { layout: { MouseOverText: mouse } };
    const arca = { ItemID: 170017, Fullname: "アルカ(初夢)" };
    const paidPool = "【有償限定】特別キャラピックアップガチャ アルカ(初夢)";
    const centy = { ItemID: 15000, Fullname: name, samePersonId: 0 };
    gachaGame.masterdata = { MasterData: { Instance: { MasterCharacterList: { DataList: [arca, centy] }, MasterItemList: { DataList: [
      { strName: arca.Fullname, iMasterItemID: arca.ItemID }, { strName: paidPool, iMasterItemID: 4157 },
      { strName: name, iMasterItemID: centy.ItemID, Description: description }, { strName: "未収録のアイテム", Description: description },
    ] } } } };
    const showTooltip = source => {
      hover._text = hover._textField.text = source;
      hover.autoFitFontSize();
      assert.equal(hover._text, source);
      return hover._textField.updateText(false);
    };
    assert.equal(showTooltip(tooltip), "觉醒龙 森蒂\r\n(用于突破角色等级上限。)");
    assert.equal(hover.layoutFont, ns.api.chineseFont);
    assert.equal(showTooltip(name), "觉醒龙 森蒂");
    ns.api.getCharacterProfile = row => row === arca ? { displayName: "阿尔卡(初梦)" } : undefined;
    assert.equal(showTooltip(arca.Fullname), "阿尔卡(初梦)");
    assert.equal(showTooltip(paidPool), paidPool);
    assert.equal(ns.api.transform(arca.Fullname), arca.Fullname);
    ns.api.getCharacterProfile = savedGetCharacterProfile;
    assert.equal(showTooltip(description), description);
    for (const source of ["未収録のアイテム\r\n(" + description + ")", name + "\r\n(期間限定)", "ガチャ", "確認"]) {
      assert.equal(showTooltip(source), source);
    }
    mouse._mouseOverText = null;
    assert.equal(showTooltip(tooltip), tooltip);
    assert.equal(ns.api.transform(name), name);
    assert.equal(ns.state.gachaTextMode(draw.fields.message), "local");
    assert.equal(translate(draw.fields.message), "要抽取期間限定ガチャ 12吗？");
    assert.equal(translate(draw.fields.sum_item), "华灵石持有量");
    assert.equal(translate(draw.fields.pay_item), "华灵石(付费)");
    assert.equal(translate(draw.fields.free_item), "华灵石(免费)");
    assert.equal(translate(draw.fields.warning_message),
      "※优先消耗华灵石（免费）\n※确认扭蛋结果后，将消耗华灵石");
    assert.deepEqual(Array.from(ns.getMeta(draw.fields.sum_item).scope.bounds), [175, 26, true]);
    assert.equal(ns.state.gachaTextMode(draw.fields.sum_stone_after), "original");
    assert.equal(draw.fields.sum_stone_after.text, "500");
    const shortage = new YesNo(insufficient);
    shortage.onLayouterComplete();
    assert.equal(ns.state.gachaTextMode(shortage.confirmText), "local");
    assert.equal(translate(shortage.confirmText), "华灵石不足\n要前往华灵石购买页面吗？");
    const unrelated = new YesNo("別の確認");
    unrelated.onLayouterComplete();
    assert.equal(ns.state.gachaTextMode(unrelated.confirmText), "original");
    assert.equal(ns.getMeta(unrelated.confirmText).scope, undefined);

    const stella = { Rarity: 6, Fullname: "ステラ" };
    const unknownVariant = { Rarity: 5, Fullname: "ステラ(未収録)" };
    const profile = ns.state.catalog.characters.find(character => character.names?.includes(stella.Fullname));
    ns.api.getCharacterProfile = character => character === stella ? profile : undefined;
    for (const [character, name] of [[stella, "百可花"], [unknownVariant, unknownVariant.Fullname]]) {
      const dialog = new YesNo(`★${character.Rarity} ${character.Fullname} でガチャ結果を確定させますか?`);
      dialog.onLayouterComplete();
      assert.equal(ns.state.gachaTextMode(dialog.confirmText), "original");
      assert.equal(ns.getMeta(dialog.confirmText).scope, undefined);
      dialog._closeDialogInstance = new GachaProduction(character);
      dialog.onLayouterComplete();
      assert.equal(ns.state.gachaTextMode(dialog.confirmText), "local");
      assert.equal(translate(dialog.confirmText), `要以 ★${character.Rarity} ${name} 确认扭蛋结果吗?`);
      assert.deepEqual(Array.from(ns.getMeta(dialog.confirmText).scope.bounds), [800, 26, true]);
    }
  } finally {
    ns.api.getCharacterProfile = savedGetCharacterProfile;
    ns.state.gachaTextMode = savedMode;
    ns.state.gachaScopeGame = savedGame;
  }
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


// The game consumes the Japanese source for layout even after substitution.
{
  const text = {
    EXCHANGE_MESSAGE_CONFIRM2: "<FONT SIZE=\"20\">　<br /></FONT><TEXTFORMAT LEFTMARGIN=\"5\" RIGHTMARGIN=\"5\" LEADING=\"-2\" EMBEDFONTS=\"0\"><P ALIGN=\"CENTER\"><FONT SIZE=\"20\" LETTERSPACING=\"0\" KERNING=\"0\" EMBEDFONTS=\"0\">{0}を{1}消費して<br>{2}を {3} 交換しますか？<br><br><br><br>{4}所持数 {5} -> {6}</P></TEXTFORMAT>",
    EXCHANGE_MESSAGE_CONFIRM_CHARGE_MONEY: "<FONT SIZE=\"18\">　<br /></FONT><TEXTFORMAT LEFTMARGIN=\"5\" RIGHTMARGIN=\"5\" LEADING=\"-2\" EMBEDFONTS=\"0\"><P ALIGN=\"CENTER\"><FONT SIZE=\"18\" LETTERSPACING=\"0\" KERNING=\"0\" EMBEDFONTS=\"0\">{0}を{1}消費して<br>{2}を {3} 交換しますか？<br><br><br><br><br><br>{4}所持数 {5} -> {6}</P></TEXTFORMAT>",
    EXCHANGE_MESSAGE_EXCHANGE_COMPLETE2: "<FONT SIZE=\"20\">　<br /></FONT><TEXTFORMAT LEFTMARGIN=\"5\" RIGHTMARGIN=\"5\" LEADING=\"4\" EMBEDFONTS=\"0\"><FONT SIZE=\"20\" LETTERSPACING=\"0\" KERNING=\"0\" EMBEDFONTS=\"0\">{0}を{1}交換しました<br>プレゼントボックスよりお受け取りください</P></TEXTFORMAT>",
  };
  const util = { substitute: (source, ...args) => source.replace(/\{(\d+)\}/gu, (_, i) => args[i]) };
  ns.api.installRichItemMessages(util, text);
  const count = n => red + n + "</font>";
  for (const [jp, cn] of [
    ["スタミナ50%回復蜜×4", "体力 50% 回复蜜×4"],
    ["かちかちの毛玉×200", "坚硬的毛球×200"],
    ["誓いを貴方と", "与你立誓"],
    ["ヒャクニチソウ(不在の友を思う水着)", "百日菊(思念远友的泳装)"],
    ["未登録を含む商品×27", "未登録を含む商品×27"],
  ]) {
    for (const template of [text.EXCHANGE_MESSAGE_CONFIRM2, " " + text.EXCHANGE_MESSAGE_CONFIRM_CHARGE_MONEY.replace("<br />", "")]) {
      const native = util.substitute(template, "華霊石", count(200), jp, count(2), "華霊石", "300", count(100));
      assert.ok(native.includes(jp + "を "));
      const out = ns.api.translateRichSource(native.replace("<br />", ""));
      assert.ok(out.includes("兑换" + cn + " " + count(2) + " 吗？"), out);
      assert.ok(out.includes("持有量 300 → " + count(100)));
      assert.ok(ns.api.sameTags(native.replace("<br />", ""), out));
    }
    const finish = util.substitute(text.EXCHANGE_MESSAGE_EXCHANGE_COMPLETE2, jp, count(2));
    assert.ok(ns.api.translateRichSource(finish).includes("已兑换" + cn + " " + count(2)));
  }
}

// A dialog must still render from its argument slots without the old HTML patterns.
{
  const rules = catalog.ui.compiledItemRichPatterns;
  const text = { GIFT_REFINE_COMPLETE_DIALOG_MESSAGE: "<FONT SIZE=\"20\">　<br /></FONT><TEXTFORMAT LEFTMARGIN=\"5\" RIGHTMARGIN=\"5\" LEADING=\"4\" EMBEDFONTS=\"0\"><FONT SIZE=\"20\" LETTERSPACING=\"0\" KERNING=\"0\" EMBEDFONTS=\"0\">{0}を {1} 精製しました</P></TEXTFORMAT>" };
  const util = { substitute: (source, ...args) => source.replace(/\{(\d+)\}/gu, (_, i) => args[i]) };
  try {
    catalog.ui.compiledItemRichPatterns = [];
    ns.api.installRichItemMessages(util, text);
    const native = util.substitute(text.GIFT_REFINE_COMPLETE_DIALOG_MESSAGE, "誓いを貴方と", "3");
    assert.ok(native.includes("誓いを貴方とを 3 精製しました"));
    assert.ok(ns.api.translateRichItemMessage(native).includes("已精炼与你立誓 3个"));
  } finally {
    catalog.ui.compiledItemRichPatterns = rules;
  }
}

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
class KnightEffectRow {
  createHtmlText(source) { return StringUtil.convertHtml(source, {fontFamily:"migmix1M"}); }
}
ns.api.installBattleText({scenedata:{SceneKnight:{KnightStatusEffectPopUpItem:KnightEffectRow},SceneBattle:{StatusEffectDialogItem:StatusEffectRow,StatusEffectDetailDialog:StatusEffectDetails}}});
const row=new StatusEffectRow(), detail=new StatusEffectDetails();
assert.match(row.createHtmlText("<font color='#FF5050'>害虫毒</font>").text, /害虫毒/u);
assert.match(row.createHtmlText("<font color='#FF5050'>毒</font>").text, /中毒/u);
assert.equal(row.createHtmlText("残りターン 12").text,"剩余回合 12");
const triggerSource="<font color='#e3e4e3'><font color='#00B0F0'>枷の綻び</font>：デーツがスキルを発動した際、デーツは【枷の綻び】を獲得する</font>";
const trigger=row.createHtmlText(triggerSource);
assert.match(trigger.text,/枷锁裂痕.*椰枣发动技能/u);
assert.equal(trigger.styles.default.fontFamily,ns.api.chineseFont);
const knightEffect = new KnightEffectRow();
for (const [source, expected] of Object.entries(ns.state.catalog.ui.scopedEntries.battleStatusTrigger)) {
  const color = source.startsWith("【魅了】") ? "#FF5050" : "#00B0F0";
  const html = "<font color='#e3e4e3'>" + source.replace(/^【(.*?)】/u, "<font color='" + color + "'>$1</font>") + "</font>";
  const rendered = knightEffect.createHtmlText(html).text.replace(/<[^>]*>/gu, "");
  assert.equal(rendered, expected.replace(/^【(.*?)】/u, "$1"));
  assert.doesNotMatch(rendered, /[ぁ-ヿ]/u);
}
for (const [jp, zh] of [["攻撃","攻击"],["回復","回复"],["守護","守护"]]) {
  assert.ok(row.createHtmlText("<font color='#00B0F0'>愛のギフト：" + jp + "</font>").text.includes("爱的礼物：" + zh));
}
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
  assert.match(record.text,/斩属性.*对 HP 50% 及以上的敌人造成的伤害.*12\.5% \(不含赋予属性\)/u);
  assert.equal(record.styles.default.fontFamily,ns.api.chineseFont);
  assert(record.text.startsWith("<battleIndent>   </battleIndent>"));
  assert.equal(record.styles.battleIndent.fontFamily,"migmix1M");
  const battleLabel=new MultiStyleText(record.text,record.styles);
  for (const dirtyOnly of [false,true,false]) {
    assert.equal(battleLabel.updateText(dirtyOnly),record.text);
    assert.equal(battleLabel.drawnIndentFont,"migmix1M","Battle icon inset must retain the native font during drawing");
    assert.equal(battleLabel.drawnFont,ns.api.chineseFont);
    assert.equal(battleLabel.drawnTagFont,ns.api.chineseFont);
    assert.equal(ns.getMeta(battleLabel).localizedRich,undefined);
  }
  assert.equal(record.styles.style_0.fill,"#00B0F0");
  const previousMode=ns.state.gachaTextMode;
  try {
    ns.state.gachaTextMode=()=>"original";
    const native=new BattleStatRow().addAbilityText({},1,true,2,"攻撃力","+","%",null,"");
    assert.match(native.text,/^<default>   <\/default>.*攻撃力/u);
    assert.equal(native.styles.battleIndent,undefined);
    const originalLabel=new MultiStyleText(native.text,native.styles);
    originalLabel.updateText(false);
    assert.equal(originalLabel.drawnFont,battleLabel.drawnIndentFont);
  } finally {
    ns.state.gachaTextMode=previousMode;
  }
  const unmatched=new BattleStatRow().addAbilityText({},1,true,2,"未知のボス特性", "", "",null,"");
  assert.match(unmatched.text,/未知のボス特性/u);
  const scene=new StageAbilityList();
  scene.onLayouterComplete();
  const abilityScope=ns.getMeta(scene._texts[0]).scope;
  assert.deepEqual(Array.from(abilityScope.bounds),[248,74]);
  assert.equal(abilityScope.translate("※弱点以外ダメージダウン"),"※非弱点属性伤害降低");
  assert.equal(abilityScope.translate("※攻撃を回避"), "※回避攻击");
}


assert.equal(ns.api.transform("討伐をあきらめてダンジョン選択画面に戻りますか？\nスタミナは消費しませんが\n報酬を獲得することもできません\n\n※オート出撃は中断されます"),"要放弃讨伐并返回副本选择界面吗？\n本次不消耗体力，也无法获得奖励\n\n※自动出击将中断");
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
  const wrap = (text, width) => text.match(new RegExp(`.{1,${width}}`, "gu")).join("\n");
  class BonusMissionCharacter {
    ONE_PER_LINE_WORDS_COUNT = 18;
    onDownloadImageSprite(line) {
      this._message = new PixiText(wrap(line, this.ONE_PER_LINE_WORDS_COUNT));
    }
  }
  ns.api.installBattleText({
    scenedata: { SceneResult: { BonusMissionCharacter } },
    util: { StringUtil: { SpecifyNumberOfCharactersNewLine: wrap } },
  });
  function checkDoor(voice, skin, speaker) {
    const [ja, zh] = Object.entries(catalog.characters.find(profile =>
      profile.masterCharacterIds?.includes(speaker)).bonusStageEntries)[0];
    const balloon = new BonusMissionCharacter();
    balloon._voiceCharacterId = voice;
    balloon._masterCharacteSkinId = skin;
    balloon.onDownloadImageSprite(ja);
    const { translate } = ns.getMeta(balloon._message).scope;
    const source = balloon._message.text;
    assert.equal(translate(source), wrap(zh, balloon.ONE_PER_LINE_WORDS_COUNT), `door ${voice}/${skin}`);
    assert.equal(translate(source + "！"), source + "！");
  }
  checkDoor(144427, 144405001, 144427); // June Bride wearing the shared four-panel skin
  checkDoor(144405, 144405001, 144405);
  checkDoor(144405, 144427, 144427);
  checkDoor(144421, 144417, 144417);
  checkDoor(132901, 132901001, 132901001); // Anemone's maid skin has its own line
  checkDoor(144427, 999999999, 144427);
  checkDoor(144427, 144427, 144427);
  checkDoor(146601, 146603001, 146603001);
  checkDoor(120063, 120041000, 120041000);
  checkDoor(141711, 141709000, 141709000);
  checkDoor(163401, 163403001, 163401);
  checkDoor(122727, 122725001, 122727);
  checkDoor(125613, 125615001, 125613);
  checkDoor(163507, 163505000, 163505000);
  checkDoor(160831, 460807000, 460807000);
  checkDoor(169609, 169601001, 169601001);
  checkDoor(148601, 158601000, 158601000);
  checkDoor(148601, 158602000, 158602000);
  checkDoor(169701, 169703000, 169703); // Lotus skin bound to June Bride
  for (const id of sharedDoorSkinIds) {
    const skin = catalog.characters.find(p => p.masterCharacterIds?.includes(id));
    assert.ok(skin?.skinNames && !skin.bonusStageEntries, `shared door skin ${id}`);
    const wearers = catalog.characters.filter(p => !p.skinNames && p.baseName === skin.baseName);
    assert.ok(wearers.length, skin.displayName);
    for (const wearer of wearers) {
      for (const voice of wearer.masterCharacterIds) checkDoor(voice, id, voice);
    }
  }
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

{
  class Enemy {
    constructor(name) { this.parameter = {BossName:name}; }
    GetName() { return this.parameter.BossName; }
  }
  const ally = (name, value) => ({ GetName: () => name, parameter: { Master: { MasterCharacterID: {value} } } });
  const targets = [
    ally("ジュズダマ",103501), ally("ヒャクニチソウ",100841), ally("ヒャクニチソウ",100842),
    ally("スターグラス",120047), ally("カカリア",999999), ally("ジュズダマ",999999),
    new Enemy("突ンボ"), new Enemy("ジュズダマ"), new Enemy("終焉の門番"),
  ];
  const rows = hp => targets.map((target,i) => new PixiText("  " + target.GetName() +
    (i === 8 ? " [ボス]" : "") + hp));
  class Stats {
    sceneBattle = {getBattleObjList: () => targets};
    clickStatusButton() { this._dialogItem = { children: rows(" HP:100.00%") }; }
  }
  class Effects {
    clickStatusEffectButton() { this._dialogItem = { _targetList: targets, children: rows("") }; }
  }
  class Panel {
    static WEAK_ATTRIBUTE_NODE_PREFIX = "weak";
    _attributeName = "weak1";
    field = new PixiText("突ンボ");
    _layout = {getText: () => this.field};
    onLoadCompleteLayout() {}
    setName(name) { this.field.text = name; }
  }
  class Raid {}
  const scenes = {SceneRaidBossBattle:Raid, SceneIndex:{Instance:{}}};
  ns.api.installBattleText({scenes, scenedata:{SceneStage:{Enemy}, SceneBattle:{
    StatusBattleDialog:Stats, StatusEffectBattleDialog:Effects, BattleCharacterInfoPanel:Panel,
  }}});
  const translated = field => ns.getMeta(field).scope.translate(field.text);
  const stats = new Stats(), effects = new Effects();
  stats.clickStatusButton();
  effects.clickStatusEffectButton();
  for (const [pane,hp] of [[stats," HP:100.00%"],[effects,""]]) {
    assert.deepEqual(pane._dialogItem.children.map(translated),
      ["薏苡","百日菊","百日菊","星光草","カカリア","ジュズダマ","突刺蜻蜓","ジュズダマ","终焉守门人 [首领]"]
        .map(name => "  " + name + hp));
  }
  const panel = new Panel();
  panel.onLoadCompleteLayout();
  assert.equal(translated(panel.field),"突刺蜻蜓");
  panel.setName("Lv.80  終焉の門番");
  assert.equal(translated(panel.field),"Lv.80  终焉守门人");
  scenes.SceneIndex.Instance.CurrentScene = new Raid();
  panel.setName("ナイドルーガー");
  assert.equal(translated(panel.field),"奈德·卢加");
}

const presentSamples = [
  ["世界探索で発見！", "在世界探索中发现！"],
  ["「シハツクリサリス」討伐戦　参加報酬", "「始发之蛹」讨伐战参与奖励"],
  ["「未収録のボス Ａ１」発見者報酬", "「未収録のボス Ａ１」发现者奖励"],
  ["毛玉１００個もらえる！100日間毎日無料ガチャ", "可获得 １００ 个毛球！连续 100 天每日免费抽卡"],
  ["イベントレイドボスを2回召喚しよう 達成報酬", "召唤活动突袭首领 2 次的达成奖励"],
  ["ミストレコラボ記念！探索へ行こう 2/6 達成報酬", "迷雾列车少女联动纪念！出发去探索 2/6 达成奖励"],
  ["ミストレコラボ記念！討伐へ行こう 6/6 達成報酬", "迷雾列车少女联动纪念！出击讨伐 6/6 达成奖励"],
  ["他イベント！討伐へ行こう 1/6 達成報酬", "他イベント！出击讨伐 1/6 达成奖励"],
  ["デイリー探訪　達成報酬", "每日任务巡礼 达成奖励"],
  ["緊急共闘作戦　その3　達成報酬", "紧急协同作战 第3部分的达成奖励"],
  ["「毎月7日or27日はナズナの日！虹の昇華石ステージ」の勲章3 獲得報酬", "「每月 7 日或 27 日是荠菜之日！虹之升华石关卡」勋章 3 获得奖励"],
  ["カケナガァシグモを捕獲　達成報酬", "捕获温泉卵蜘蛛 达成奖励"],
  ["緊急共闘作戦　その1　達成報酬", "紧急协同作战 第1部分的达成奖励"],
  ["緊急共闘作戦　その2　達成報酬", "紧急协同作战 第2部分的达成奖励"],
  ["緊急共闘作戦　その3　達成報酬", "紧急协同作战 第3部分的达成奖励"],
  ["EXダンジョン・世界花の力EXステージをクリア　達成報酬", "通关 EX 副本「世界花之力 EX」 达成奖励"],
  ["「ゆったりゆっくり年越しの湯」の勲章3 獲得報酬", "「悠闲自在的跨年温泉」勋章 3 获得奖励"],
  ["「サンタは夜更かしがお好き」の勲章3 獲得報酬", "「圣诞老人爱熬夜」勋章 3 获得奖励"],
  ["クリスマスキャンペーン！　ログインボーナス 7日目", "圣诞节庆典！登录奖励 第7天"],
  ["マンスリーCPクエスト（前半）4/5 達成報酬", "月度活动任务（前半）4/5 达成奖励"],
  ["ログインボーナス694日目", "登录奖励 第694天"],
  ["ミストレコラボ記念！ログインボーナス 3日目", "迷雾列车少女联动纪念！登录奖励 第3天"],
  ["新春 2027 ログインボーナス 18日目", "新春 2027登录奖励 第18天"],
  ["花の祭り2027イベント報酬", "花の祭り2027 活动奖励"],
  ["メンテナンス延長のお詫び", "维护延长补偿"],
  ["2026/11/27 緊急メンテナンスのお詫び", "2026/11/27 紧急维护补偿"],
  ["11月27日 臨時メンテナンスのお詫び", "11月27日临时维护补偿"],
  ["デイリーミッション達成報酬", "每日任务奖励"],
  ["ウィークリーミッション 報酬", "每周任务奖励"],
  ["クコのキャラクエスト達成報酬", "枸杞的角色任务达成奖励"],
  ["クコ(イースター)のキャラクエスト達成報酬", "枸杞(复活节)的角色任务达成奖励"],
  ["未収録キャラのキャラクエスト達成報酬", "未収録キャラのキャラクエスト達成報酬"],
  ["  <font color='#ffaabb'>ログインボーナス694日目</font>", "  <font color='#ffaabb'>ログインボーナス694日目</font>"],
  ["このログインボーナスのお知らせ", "このログインボーナスのお知らせ"],
];
for (const [source, expected] of presentSamples) {
  assert.equal(ns.api.translatePresentSource(source), expected, source);
  assert.equal(ns.api.numbers(source), ns.api.numbers(expected), source);
  assert.equal(ns.api.sameTags(source, expected), true, source);
}
for (const profile of newYearProfiles) {
  const name = profile.names[0];
  assert.equal(ns.api.transform(name), profile.displayName);
  assert.equal(ns.api.transform("★6" + name), "★6" + profile.displayName);
  const keywordKeys = Object.keys(firstCatalog.character.keywords);
  for (const [source, target] of profile.abilities ?? []) {
    const styles = {};
    const html = source.replace(/【([^】]+)】/gu, (_, keyword) => {
      const index = keywordKeys.indexOf(keyword);
      assert.ok(index >= 0, keyword);
      const tag = "id" + index;
      styles[tag] = {};
      return "<" + tag + ">" + keyword + "</" + tag + ">";
    });
    const rendered = ns.api.translateRichText(html, styles);
    assert.equal(rendered.replace(/<[^>]*>/gu, ""), target.replace(/[【】]/gu, ""));
    for (const tag of Object.keys(styles)) assert.ok(rendered.includes("<" + tag + ">"), source);
  }
}
assert.equal(ns.api.transform("ススキ"), "芒草");
assert.equal(ns.api.transform("アシ"), "アシ");
assert.equal(ns.api.transform("パンパスグラス(未収録衣装)"), "パンパスグラス(未収録衣装)");
assert.equal(ns.api.transform("光輝と雄大な槍"), "光辉与壮阔之枪");
assert.equal(ns.api.transform("新春と光輝な杖"), "新春与光辉之杖");
assert.equal(ns.api.transform("新春と幸せなな扇子"), "新春与幸福之折扇");
assert.equal(ns.api.transform("万華祭の贈り物"), "万华祭的礼物");
assert.equal(ns.api.transform("パンパスグラスの新年"), "蒲苇的新年");
const stageCases = [
  ["キャラ紹介：ネリネ", "角色介绍：娜丽花"],
  ["キャラ紹介：パンパスグラス", "角色介绍：蒲苇"],
  ["キャラ紹介：プルメリア", "角色介绍：鸡蛋花"],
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
  ["Lv.250  オヨゲナイモムシ", "Lv.250  旱鸭子幼虫"],
  ["LV??　カラクリメガロマックス", "LV??　机关巨无霸"],
  ["緊急任務　ゆったりゆっくり年越しの湯", "紧急任务　悠闲自在的跨年温泉"],
  ["仕事納まらず！？", "年底还收不了工！？"],
  ["第三話　ひつような、かくご", "第三话　必要的觉悟"],
  ["スタミナ0キャンペーン中！　2/1メンテまで", "体力消耗为 0！截至 2 月 1 日维护前"],
  ["一話　ふしぎな、てがみ【前編】", "第一话　神秘的来信【前篇】"],
  ["一話　ふしぎな、てがみ【後編】", "第一话　神秘的来信【后篇】"],
  ["二話　どきどきの、めんせつ【前編】", "第二话　令人紧张的面试【前篇】"],
  ["二話　どきどきの、めんせつ【後編】", "第二话　令人紧张的面试【后篇】"],
  ["三話　ひつような、かくご【前編】", "第三话　必要的觉悟【前篇】"],
  ["三話　ひつような、かくご【後編】", "第三话　必要的觉悟【后篇】"],
  ["特殊任務　水影の騎士", "特殊任务　水影骑士"],
  ["最上級　エピローグ", "最上级　尾声"],
  ["ある日のパトロール日誌　序章【前編】", "某日巡逻日志　序章【前篇】"],
  ["特殊任務　巻き込まれた少女の日記", "特殊任务　卷入风波的少女日记"],
  ["ある日のパトロール日誌　序章【後編】", "某日巡逻日志　序章【后篇】"],
  ["巻き込まれた少女の日記　第1章【前編】", "卷入风波的少女日记　第1章【前篇】"],
  ["巻き込まれた少女の日記　第1章【後編】", "卷入风波的少女日记　第1章【后篇】"],
  ["巻き込まれた少女の日記　第2章【前編】", "卷入风波的少女日记　第2章【前篇】"],
  ["巻き込まれた少女の日記　第2章【後編】", "卷入风波的少女日记　第2章【后篇】"],
  ["巻き込まれた少女の日記　第3章【前編】", "卷入风波的少女日记　第3章【前篇】"],
  ["巻き込まれた少女の日記　第3章【後編】", "卷入风波的少女日记　第3章【后篇】"],
  ["特殊任務　水影の騎士　第三章", "特殊任务　水影骑士　第三章"],
  ["巻き込まれた少女の日記　第4章【前編】", "卷入风波的少女日记　第4章【前篇】"],
  ["巻き込まれた少女の日記　第4章【後編】", "卷入风波的少女日记　第4章【后篇】"],
  ["巻き込まれた少女の日記　第5章【前編】", "卷入风波的少女日记　第5章【前篇】"],
  ["巻き込まれた少女の日記　第5章【後編】", "卷入风波的少女日记　第5章【后篇】"],
  ["特殊任務　水影の騎士　第四章", "特殊任务　水影骑士　第四章"],
  ["巻き込まれた少女の日記　最終章【前編】", "卷入风波的少女日记　最终章【前篇】"],
  ["巻き込まれた少女の日記　最終章【後編】", "卷入风波的少女日记　最终章【后篇】"],
  ["特殊任務　水影の騎士　第五章", "特殊任务　水影骑士　第五章"],
  ["特殊任務　水影の騎士　第六章", "特殊任务　水影骑士　第六章"],
  ["第1話 フィユル川の究極鮭カレー【前編】", "第1话　菲尤尔河的极品鲑鱼咖喱【前篇】"],
  ["第1話 フィユル川の究極鮭カレー【後編】", "第1话　菲尤尔河的极品鲑鱼咖喱【后篇】"],
  ["アルテミシア・ニゲラ", "艾蒿·黑种草"],
  ["エニシダ・ブルーエルフィン", "金雀花·蓝蝴蝶"],
  ["第2話 マグナホルクの貴族焼き【前編】", "第2话　马格纳霍尔克的贵族煎蛋卷【前篇】"],
  ["第2話 マグナホルクの貴族焼き【後編】", "第2话　马格纳霍尔克的贵族煎蛋卷【后篇】"],
  ["第3話 優勝VS最高！　丼対決！【前編】", "第3话　冠军对最佳！盖饭对决！【前篇】"],
  ["第3話 優勝VS最高！　丼対決！【後編】", "第3话　冠军对最佳！盖饭对决！【后篇】"],
  ["第4話 エムオン島の茹で蟹【前編】", "第4话　埃姆翁岛的水煮蟹【前篇】"],
  ["第4話 エムオン島の茹で蟹【後編】", "第4话　埃姆翁岛的水煮蟹【后篇】"],
  ["第5話 深き森のフルーツタルト【前編】", "第5话　深林的水果挞【前篇】"],
  ["第5話 深き森のフルーツタルト【後編】", "第5话　深林的水果挞【后篇】"],
  ["エピローグ【前編】", "尾声【前篇】"],
  ["エピローグ【後編】", "尾声【后篇】"],
  ["水鏡方陣", "水镜方阵"],
  ["賢人の後悔", "贤者的悔恨"],
  ["すれ違う少女の手紙　第2章【前編】", "擦肩而过的少女来信　第2章【前篇】"],
  ["すれ違う少女の手紙　第2章【後編】", "擦肩而过的少女来信　第2章【后篇】"],
  ["最上級　エピローグ　", "最上级　尾声　"],
  ["すれ違う少女の手紙　第3章【前編】", "擦肩而过的少女来信　第3章【前篇】"],
  ["すれ違う少女の手紙　第3章【後編】", "擦肩而过的少女来信　第3章【后篇】"],
  ["すれ違う少女の手紙　第4章【前編】", "擦肩而过的少女来信　第4章【前篇】"],
  ["すれ違う少女の手紙　第4章【後編】", "擦肩而过的少女来信　第4章【后篇】"],
  ["すれ違う少女の手紙　第5章【前編】", "擦肩而过的少女来信　第5章【前篇】"],
  ["すれ違う少女の手紙　第5章【後編】", "擦肩而过的少女来信　第5章【后篇】"],
  ["すれ違う少女の手紙　第6章【前編】", "擦肩而过的少女来信　第6章【前篇】"],
  ["すれ違う少女の手紙　第6章【後編】", "擦肩而过的少女来信　第6章【后篇】"],
  ["すれ違う少女の手紙　最終章【前編】", "擦肩而过的少女来信　最终章【前篇】"],
  ["すれ違う少女の手紙　最終章【後編】", "擦肩而过的少女来信　最终章【后篇】"],
  ["魔女の四姉妹　第1話【前編】", "魔女四姐妹　第1话【前篇】"],
  ["魔女の四姉妹　第1話【後編】", "魔女四姐妹　第1话【后篇】"],
  ["魔女の四姉妹　第2話【前編】", "魔女四姐妹　第2话【前篇】"],
  ["魔女の四姉妹　第2話【後編】", "魔女四姐妹　第2话【后篇】"],
  ["魔女の四姉妹　第3話【前編】", "魔女四姐妹　第3话【前篇】"],
  ["魔女の四姉妹　第3話【中編】", "魔女四姐妹　第3话【中篇】"],
  ["魔女の四姉妹　第3話【後編】", "魔女四姐妹　第3话【后篇】"],
  ["軍師と忍と月見の伝説　第1話【前編】", "军师、忍者与赏月传说　第1话【前篇】"],
  ["軍師と忍と月見の伝説　第1話【後編】", "军师、忍者与赏月传说　第1话【后篇】"],
  ["軍師と忍と月見の伝説　第2話【前編】", "军师、忍者与赏月传说　第2话【前篇】"],
  ["軍師と忍と月見の伝説　第2話【後編】", "军师、忍者与赏月传说　第2话【后篇】"],
  ["軍師と忍と月見の伝説 第3話【前編】", "军师、忍者与赏月传说　第3话【前篇】"],
  ["軍師と忍と月見の伝説 第3話【後編】", "军师、忍者与赏月传说　第3话【后篇】"],
  ["桃源郷と忘れじの都 第1話【前編】", "桃源乡与难忘之都　第1话【前篇】"],
  ["桃源郷と忘れじの都 第1話【後編】", "桃源乡与难忘之都　第1话【后篇】"],
  ["桃源郷と忘れじの都 第2話【前編】", "桃源乡与难忘之都　第2话【前篇】"],
  ["桃源郷と忘れじの都 第2話【後編】", "桃源乡与难忘之都　第2话【后篇】"],
  ["桃源郷と忘れじの都 第3話【前編】", "桃源乡与难忘之都　第3话【前篇】"],
  ["桃源郷と忘れじの都 第3話【後編】", "桃源乡与难忘之都　第3话【后篇】"],
  ["サイドストーリー『惑い火より出づる神』", "支线故事『自迷惘之火显现的神』"],
  ["サイドストーリー『ミステリアス・アクター』", "支线故事『神秘演员』"],
  ["サイドストーリー『峡谷のサロウ・クローラ』", "支线故事『峡谷的哀伤爬行者』"],
  ["サイドストーリー『蒼海のサニー・リース』", "支线故事『苍海的晴阳花环』"],
  ["サイドストーリー『星統べる魔女の後継者』", "支线故事『统御群星的魔女之继承者』"],
  ["サイドストーリー『暗渠より希う神』", "支线故事『自暗渠企盼的神』"],
  ["サイドストーリー『森羅のマザー・ブランチ』", "支线故事『森罗之母枝』"],
  ["サイドストーリー『雷霆より眺む神』", "支线故事『自雷霆俯瞰的神』"],
  ["一話　謎のたまごの正体は？", "第一话　神秘的蛋究竟是什么？"],
  ["腹ペコ花ペコ堕天旅", "花骑士与堕天使的饥饿之旅"],
  ["二話　ようこそ堕天使ご一行！", "第二话　欢迎各位堕天使！"],
  ["三話　苦みと卵のハーモニー", "第三话　苦味与鸡蛋的和谐搭配"],
  ["四話　天使のアンかけチャーハン", "第四话　天使的浇汁炒饭"],
  ["五話　焔で焼かれし肉の宴", "第五话　烈焰烤肉盛宴"],
  ["六話　ホイル蒸しがたべたーい！", "第六话　好想吃锡纸蒸菜啊！"],
  ["七話　山葵とお米と信仰と", "第七话　山葵、稻米与信仰"],
  ["八話　腹ペコ花ペコ堕天旅", "第八话　花骑士与堕天使的饥饿之旅"],
  ["いざ桃源郷！", "出发，去桃源乡！"],
  ["【お試しCQ1】プルメリア", "【试看CQ1】鸡蛋花"],
  ["【お試しCQ1】パンパスグラス", "【试看CQ1】蒲苇"],
  ["【お試しCQ1】ネリネ", "【试看CQ1】娜丽花"],
  ["ゆったりゆっくり年越しの湯", "悠闲自在的跨年温泉"],
  ["緊急任務　ゆったりゆっくり年越しの湯(年末年始)", "紧急任务　悠闲自在的跨年温泉(年末年初)"],
  // DungeonBanner.setEmergencyDungeon splits at U+3000 and renders two separate PIXI.Text fields.
  ["緊急任務", "紧急任务"],
  ["　ゆったりゆっくり年越しの湯(年末年始)", "　悠闲自在的跨年温泉(年末年初)"],
  ["　未登録の物語(年末年始)", "　未登録の物語(年末年始)"],
  ["アルカの年越し", "阿尔卡的跨年夜"],
  ["人世一夜の大晦日", "人世一夜的除夕"],
  ["イソガシ年始のご挨拶", "忙碌幼虫来拜年"],
  ["Lv.80  カケナガァシグモ", "Lv.80  温泉卵蜘蛛"],
  ["緊急任務　サンタは夜更かしがお好き", "紧急任务　圣诞老人爱熬夜"],
  ["聖夜の1日5回 アンプルゥ・上 ダンジョン", "圣夜 1 天 5 次 安瓿·上副本"],
  ["1日5回 アンプルゥ・上 ダンジョン", "1 天 5 次 安瓿·上副本"],
  ["Lv.80  プレゼントクバリモス", "Lv.80  派礼物蛾"],
  ["LV??　クリスマスネナイ", "LV??　圣诞不睡虫"],
  ["Lv.250  未収録の害虫", "Lv.250  未収録の害虫"],
];
for (const [source,expected] of stageCases) assert.equal(ns.api.transform(source),expected,source);
// Exercise unseen chapters, not just the entrances already present in master data.
{
  const composed = "巻き込まれた少女の日記　第99章【前編】";
  const expected = "卷入风波的少女日记　第99章【前篇】";
  const entries = ns.state.catalog.ui.entries;
  assert(!Object.hasOwn(entries, composed));
  for (const [source, translated] of [
    [composed, expected],
    [composed.replace("　", ""), expected],
    ["<b>" + composed + "</b>", "<b>" + expected + "</b>"],
    [" 魔女の四姉妹 第９話【中編】 ", " 魔女四姐妹　第９话【中篇】 "],
    ["特殊任務　水影の騎士　第17章【後編】", "特殊任务　水影骑士　第17章【后篇】"],
    ["【お試しCQ2】ネリネ", "【试看CQ2】娜丽花"],
    ["サイドストーリー『氷霜のリトル・ソーン』", "支线故事『冰霜的小荆棘』"],
    ["サイドストーリー『精霊禁書の後継者』", "支线故事『精灵禁书的继承者』"],
    ["特殊任務　巻き込まれた少女の日記 " + composed + "　の読了", "已读特殊任务　卷入风波的少女日记 " + expected],
    ["メインストーリー第1部 任務2 一話　初仕事　の読了", "已读主线故事第1部　任务2 一话　初次任务"],
    ["メモリーストーリー", "花之记忆剧情"],
    ["プロジェクトＦＭ　前半", "花之记忆计划　前半"],
    ["プロジェクトＦＭ　後半", "花之记忆计划　后半"],
    ["メモリーストーリー プロジェクトＦＭ　前半　の読了", "已读花之记忆剧情 花之记忆计划　前半"],
    ["メモリーストーリー プロジェクトＦＭ　後半　の読了", "已读花之记忆剧情 花之记忆计划　后半"],
    ["任務1 　襲来、古代害虫！ 1.ノリと！勢いと！あとは遊び心で　の読了", "已读任务1　古代害虫来袭！ 1.靠兴致！靠气势！再加上一点玩心"],
    ["任務11　クジラ艇、再び！ 2.世界一周大作戦　の読了", "已读任务11　鲸鱼艇再度出击！ 2.环游世界大作战"],
    ["任務13　迫る危機、深まる謎 1.お友達みたいに　の読了", "已读任务13　危机逼近，谜团加深 1.像朋友一样"],
    ["任務31　持新しい仲間、未知なる異変 1.即実戦になるとは　の読了", "已读任务31　新伙伴，未知的异变 1.没想到马上就上实战"],
    ["任務34　天才による人災 2.蓬莱花　の読了", "已读任务34　天才酿成的人祸 2.蓬莱花"],
    ["任務37　飛花落葉の時 2.いずれ、こうなる運命　の読了", "已读任务37　飞花落叶之时 2.迟早会走到这一步"],
  ]) assert.equal(ns.api.transform(source), translated, source);
  for (const raw of ["未登録の物語　第7章【前編】", "【お試しCQ2】未登録の花騎士", "装備【前編】",
    "サイドストーリー『設定』", "特殊任務　水影の騎士 未登録の物語　の読了", "未登録の物語 " + composed + "　の読了",
    "任務99　未登録の任務 1.凶兆は二つ　の読了", "任務2　適格者たち 1.未登録の物語　の読了",
    "メモリーストーリー 未登録の物語　の読了"]) {
    assert.equal(ns.api.transform(raw), raw);
  }
  assert.equal(ns.api.transform(composed, undefined, false, false, "original"), composed);
  assert.equal(ns.api.transform("メモリーストーリー プロジェクトＦＭ　前半　の読了", undefined, false, false, "original"),
    "メモリーストーリー プロジェクトＦＭ　前半　の読了");
  assert.equal(ns.api.transform("任務1 　襲来、古代害虫！ 1.ノリと！勢いと！あとは遊び心で　の読了", undefined, false, false, "original"),
    "任務1 　襲来、古代害虫！ 1.ノリと！勢いと！あとは遊び心で　の読了");
  assert.equal(ns.api.getMissionEntry("巻き込まれた少女の日記第1章【前編】"), "卷入风波的少女日记　第1章【前篇】");
  assert.equal(ns.api.getMissionEntry("未登録の物語第1章【前編】"), undefined);
  try {
    entries[composed] = "特别篇　第99章";
    assert.equal(ns.api.transform(composed), entries[composed]);
  } finally {
    delete entries[composed];
  }
}
{
  const { albumReuse, albumTitles } = ns.state.catalog.ui;
  const expected = [...albumReuse.characters, ...albumReuse.titles]
    .reduce((sum, block) => sum + block.forms.length * block.sources.length, 0);
  assert.equal(albumTitles.size, expected, "Missing or duplicate album reference");
  for (const [raw, zh] of albumTitles) {
    assert.equal(ns.api.transform(raw), zh, raw);
    assert.equal(ns.api.transform(raw, undefined, false, false, "original"), raw);
  }
  for (const [raw, zh] of [
    ["[後半]最上級　エピローグ", "[后半]最上级　尾声"],
    ["[後半]最上級　クジラが空を泳いだ日", "[后半]最上级　鲸鱼游上天空的那一天"],
    ["最上級　聖夜に響く友情のベル", "最上级　响彻圣夜的友情之铃"],
    ["最上級　不思議の世界でお茶会を", "最上级　在不可思议的世界开茶会"],
    ["最上級　春待つ卵を探して", "最上级　寻找盼春的蛋"],
    ["最上級　武に舞う華の乙女たち", "最上级　以武起舞的花之少女们"],
    ["八話　花の世界の向こうから", "第八话　来自花界彼方"],
    ["八話　花の世界の向こうから～リターンズ～", "第八话　来自花界彼方～再临～"],
    ["復刻任務　滅びの都市ブレーメン", "复刻任务　毁灭之城不来梅"],
    ["緊急任務　クリススマス・フェスタ", "紧急任务　圣诞庆典"],
    ["緊急任務　笑う花には福来たる", "紧急任务　笑花迎福"],
    ["緊急任務　海と花嫁の伝説のブーケ(前半)", "紧急任务　大海、新娘与传说捧花（前半）"],
    ["緊急任務　クリスマス・パーティ(前半)", "紧急任务　圣诞派对（前半）"],
    ["緊急任務　湯けむり温泉七草事件(前半)", "紧急任务　温泉氤氲七草事件（前半）"],
    ["緊急任務　緊急任務　花嫁の原石を探して((後半)", "紧急任务　寻找新娘的璞玉（后半）"],
    ["緊急任務　癒やしと波乱の温泉街(前半)", "紧急任务　疗愈与波折的温泉街（前半）"],
    ["ヒャクニチソウ＆ギョリュウバイ①", "百日菊＆松红梅①"],
    ["ときめきフラワースクール 七話　ときめきフラワースクール　の読了", "已读心动花之学园 第七话　心动花之学园"],
  ]) assert.equal(ns.api.transform(raw), zh, raw);
  const unknown = "緊急任務　緊急任務　笑う花には福来たる((後半)";
  assert.equal(ns.api.transform(unknown), unknown);
}
// Optional check against a fresh MasterAlbumDungeonList export. Keep each entrance
// even if it shares a script, and flag unchanged kanji-only titles for review.
// node tools/verify.mjs --story-titles path/to/album.json
const albumArg = process.argv.indexOf("--story-titles");
if (albumArg !== -1) {
  const snapshot = JSON.parse(readFileSync(process.argv[albumArg + 1], "utf8").replace(/^\uFEFF/u, ""));
  const rows = Object.values(snapshot._table ?? snapshot);
  assert(rows.length, "Empty story title export");
  const misses = [];
  let checked = 0, conditions = 0;
  for (const { storyId, storyValue, storyTitle, dungeonTitle } of rows) {
    assert(storyId != null && typeof storyTitle === "string", "Expected storyId and storyTitle");
    for (const [field, ja] of Object.entries({ storyTitle, dungeonTitle })) {
      if (!ja || !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(ja)) continue;
      const zh = ns.api.transform(ja);
      checked++;
      if (!zh || ja === zh || /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(zh)) {
        misses.push({ storyId, storyValue, field, ja, zh });
      }
    }
    // Synthetic condition using the same separators as the PIXI reading prerequisite.
    if (storyTitle && dungeonTitle) {
      const ja = dungeonTitle + " " + storyTitle + "　の読了";
      const zh = ns.api.transform(ja);
      const expected = "已读" + ns.api.transform(dungeonTitle).trim() + " " + ns.api.transform(storyTitle).trim();
      conditions++;
      if (zh.trim() !== expected) misses.push({ storyId, storyValue, field: "readCondition", ja, zh, expected });
    }
  }
  console.log("Story titles:", { rows: rows.length, checked, conditions, review: misses.length });
  for (const miss of misses) console.warn(JSON.stringify(miss));
  assert(checked > 0 && !misses.length, "Review untranslated story titles");
}
for (const name of ["イチネンハエー", "パーリィピューパー"]) {
  assert.equal(ns.api.transform(`Lv.80 ${name}`), `Lv.80 ${catalog.ui.scopedEntries.insectBookName[name]}`);
}
for (const [source, expected] of [
  ["クリスマスキャラ交換チケット2026", "圣诞节角色兑换券2026"],
  ["ミストレコラボキャラ復刻交換チケット2026", "迷雾列车少女联动复刻角色兑换券2026"],
  ["スペシャル交換チケット(復刻ミストレコラボ2026)", "特别兑换券(迷雾列车少女联动复刻2026)"],
  ["★6キャラ選択券(復刻ブロス)", "★6 角色自选券(复刻布洛丝)"],
  ["シギラリア(水着)団長補佐任命権", "团长辅佐任命权（封印木［泳装］）"],
  ["スキン交換チケット(ミストレコラボ2026)", "皮肤兑换券（迷雾列车少女联动 2026）"],
]) {
  assert.equal(ns.api.getItemTranslation(source), expected);
  assert.equal(ns.api.transform(source, undefined, false, false, "original"), source);
}
// Exchange deadlines include both server-provided labels and calculated reset times.
for (const [source, expected] of [
  ["交換期限:2026/12/31 23:59:59まで", "兑换期限：2026/12/31 23:59:59 截止"],
  ["交換期限:12/31 23:59まで", "兑换期限：12/31 23:59 截止"],
  ["交換期限:1/5メンテナンスまで", "兑换期限：截至 1/5 维护前"],
  ["交換期限:2026/1/5メンテナンスまで", "兑换期限：截至 2026/1/5 维护前"],
  ["交換期限： 2027/2/9 08:01:03まで", "兑换期限：2027/2/9 08:01:03 截止"],
  ["交換期限:無期限", "兑换期限：无期限"],
  ["交換期限:2026/12/31 23:59", "兑换期限：2026/12/31 23:59"],
]) {
  assert.equal(ns.api.transform(source), expected, source);
  assert.equal(ns.api.transform(source, undefined, false, false, "original"), source);
}
// Check the separate exchange description for each localized appointment item.
for (const [id, name] of [
  [3428,"ほっぺちゃん"], [3429,"アルカ"], [4004,"アネモネ"], [4020,"ジュズダマ(パラレルメサイア)"],
  [4038,"フィソステギア(黄金の加護)"], [4079,"オシロイバナ"], [4080,"ヒガンバナ"], [4082,"サンカクサボテン"],
  [4113,"パディントン"], [4135,"シギラリア(水着)"], [4145,"ハシリドコロ(愛のギフト)"],
]) {
  const label = ns.api.getItemTranslation(name + "団長補佐任命権");
  assert.match(label, /^团长辅佐任命权（.+）$/u, String(id));
  const detail = "団長補佐変更で「" + name + "」が解放されます。";
  const expected = "解锁团长辅佐「" + label.slice("团长辅佐任命权（".length, -1) + "」。";
  assert.equal(showExchangeDetail(name + "団長補佐任命権", detail).output, expected, String(id));
  const unknown = showExchangeDetail("未収録の道具", detail);
  assert.equal(unknown.output, exchangeField.text, String(id));
  assert.equal(unknown.local, false, String(id));
  assert.equal(ns.api.transform(detail), expected, String(id));
  assert.equal(ns.api.transform(detail.replace("が解放", "が\n解放")), expected, String(id));
  assert.equal(ns.api.transform(detail, undefined, false, false, "original"), detail);
}
for (const name of ["シギラリア", "ヒャクニチソウ(パラレルメサイア)", "未収録"]) {
  const detail = "団長補佐変更で「" + name + "」が解放されます。";
  assert.equal(ns.api.transform(detail), detail);
}
class CampaignMissionRow {
  _container = { children: [] };
  createTitle({ name }) { this._container.children.push(new PixiText(name, textStyle())); }
  createCondition({ description }) {
    this._container.children.push(new PixiText(description.replace("キャンペーン中", "キャンペーン\n中"), textStyle()));
  }
}
ns.api.installMissionText({ UIcomponent: { MissionListItem: CampaignMissionRow } });
// Only the updated full-HP effects expire at the end of the turn.
{
  const start = "[5人]ターン開始時、自身の【HPが最大】なら、";
  const cn = "[5人]回合开始时，若自身HP达到上限，";
  for (const [effect, expected] of [
    ["スキル発動率:2倍", "技能发动率:2倍"],
    ["【クリティカル】率上昇:80%", "暴击率提升:80%"],
    ["【被ダメージ低下】:40%", "受到的伤害降低40%"],
    ["【クリティカル】率上昇:5%", "暴击率提升:5%"],
    ["【クリティカル】ダメージ上昇:20%", "暴击伤害提升:20%"],
    ["攻撃力上昇:20%", "攻击力提升:20%"],
    ["【追撃】100%", "追击100%"],
  ]) {
    const timed = start + "ターン終了まで" + effect + "(累積なし)";
    assert.equal(ns.api.transform(timed), cn + expected + "，持续至回合结束(不叠加)");
  }
  assert.equal(ns.api.transform(start + "スキル発動率:2倍(累積なし)"), cn + "技能发动率:2倍(不叠加)");
  assert.equal(ns.api.transform(start + "【クリティカル】率上昇:80%(累積なし)"), cn + "暴击率提升:80%(不叠加)");
  assert.equal(ns.api.transform("[自身]自身以外が【参戦】中、【無敵】"), "[自身]自身以外有友方参战期间，无敌");
}
const campaignMissionRow = new CampaignMissionRow();
// Panel 188 uses the same clearComment for 1871–1879, with a separate final message.
assert.equal(ns.api.transform("団長様、ミッションクリア、お疲れ様です！\n全てクリアするまで、あともう少し、私と一緒に頑張りましょう♪\nクリア報酬はプレゼントボックスを確認してくださいね！"),
  "团长，完成任务辛苦了！\n离全部完成只差一点了，和我一起加油吧♪\n记得去礼物箱查看任务奖励哦！");
assert.equal(ns.api.transform("団長様！全ミッションクリア、本当にお疲れさまでした！"), "团长！所有任务都完成了，辛苦了！");
for (const [i, times] of [5, 10, 15, 20, 30, 40, 50].entries()) {
  campaignMissionRow.createTitle({ name: "ナズナの特別クエスト " + (i + 1) + "/7" });
  campaignMissionRow.createCondition({ description: "討伐に" + times + "回出撃してクリアする" });
  const [title, condition] = campaignMissionRow._container.children.slice(-2);
  assert.equal(title.updateText(false), "荠菜的特别任务 " + (i + 1) + "/7");
  assert.equal(condition.updateText(false), "出击并通关讨伐关卡 " + times + " 次");
}
for (const [name, description, title, condition] of [
  ["討伐へ行こう 6/6", "討伐に120回出撃してクリアする", "出击讨伐 6/6", "完成 120 次讨伐"],
  ["レイドボスと戦おう 4/5", "レイドボスと10回戦闘する", "挑战突袭首领 4/5", "与突袭首领战斗 10 次"],
  ["探索へ行こう 2/5", "探索を12回プレイする", "出发去探索 2/5", "进行 12 次探索"],
]) {
  campaignMissionRow.createTitle({ name });
  campaignMissionRow.createCondition({ description: `キャンペーン中に${description}` });
  const [titleField, conditionField] = campaignMissionRow._container.children.slice(-2);
  assert.equal(titleField.updateText(false), title);
  assert.equal(conditionField.updateText(false), `活动期间${condition}`);
}
for (const [name, description, title, condition] of [
  ["いねむり姫の冒険　ひつような、かくご", "いねむり姫の冒険　三話　ひつような、かくごをクリアする", "瞌睡公主的冒险·必要的觉悟", "通关瞌睡公主的冒险第三话「必要的觉悟」"],
  ["年末年始！1日1回限定討伐へ行こう", "キャンペーン中に討伐に5回出撃してクリアする", "年末年初！1 天限 1 次·出发讨伐", "活动期间完成 5 次讨伐"],
  ["年末年始！1日1回限定レイドボスと戦おう", "キャンペーン中にレイドボスと2回戦闘する", "年末年初！1 天限 1 次·挑战突袭首领", "活动期间与突袭首领战斗 2 次"],
  ["年末年始！1日1回限定探索へ行こう", "キャンペーン中に探索を3回プレイする", "年末年初！1 天限 1 次·进行探索", "活动期间进行 3 次探索"],
  ["『いねむり姫の冒険』応援キャンペーン　その1", "いねむり姫の冒険　一話　ふしぎな、てがみをクリアする", "「瞌睡公主的冒险」应援活动·第1项", "通关瞌睡公主的冒险第一话「神秘的来信」"],
  ["『いねむり姫の冒険』応援キャンペーン　その2", "いねむり姫の冒険　二話　どきどきの、めんせつをクリアする", "「瞌睡公主的冒险」应援活动·第2项", "通关瞌睡公主的冒险第二话「令人紧张的面试」"],
  ["『いねむり姫の冒険』応援キャンペーン　その3", "いねむり姫の冒険　三話　ひつような、かくごをクリアする", "「瞌睡公主的冒险」应援活动·第3项", "通关瞌睡公主的冒险第三话「必要的觉悟」"],
  ["カケナガァシグモを捕獲", "「ゆったりゆっくり年越しの湯」に\n出現するボスを5体討伐", "捕获温泉卵蜘蛛", "讨伐「悠闲自在的跨年温泉」中的 5 只首领"],
  ["緊急共闘作戦　その1", "「ゆったりゆっくり年越しの湯」で\n出現するレイドボスと1回戦闘する", "紧急协同作战·第 1 项", "与「悠闲自在的跨年温泉」中的突袭首领交战 1 次"],
  ["緊急共闘作戦　その2", "「ゆったりゆっくり年越しの湯」で\n出現するレイドボスと3回戦闘する", "紧急协同作战·第 2 项", "与「悠闲自在的跨年温泉」中的突袭首领交战 3 次"],
  ["緊急共闘作戦　その3", "「ゆったりゆっくり年越しの湯」で\n出現するレイドボスと5回戦闘する", "紧急协同作战·第 3 项", "与「悠闲自在的跨年温泉」中的突袭首领交战 5 次"],
  ["EXダンジョン・世界花の力EXステージをクリア", "「ゆったりゆっくり年越しの湯」\n世界花の力EXステージを1回クリア", "通关 EX 副本「世界花之力 EX」", "通关「悠闲自在的跨年温泉」的世界花之力 EX 关卡 1 次"],
  ["未収録の任務", "「別のイベント」で出現するレイドボスと3回戦闘する", "未収録の任務", "「別のイベント」で出現するレイドボスと3回戦闘する"],
  ["マンスリーCPクエスト（前半）4/5", "キャンペーン中に探索を24回プレイする", "月度活动任务（前半）4/5", "活动期间进行 24 次探索"],
  ["マンスリーCPクエスト（後半）1/5", "キャンペーン中に討伐に10回出撃してクリアする", "月度活动任务（后半）1/5", "活动期间完成 10 次讨伐"],
  ["マンスリーCPクエスト（後半）5/5", "キャンペーン中に討伐に50回出撃してクリアする", "月度活动任务（后半）5/5", "活动期间完成 50 次讨伐"],
  ["新たな時代へ その10", "七部 十章　四話　大地の奥底に潜むものをクリアする", "迈向新时代·第 10 项", "通关第七部第十章第四话「潜伏于大地深处之物」"],
  ["新たな時代へ その11", "七部 最終章　四話　新たなる勇者をクリアする", "迈向新时代·第 11 项", "通关第七部最终章第四话「新的勇者」"],
]) {
  campaignMissionRow.createTitle({ name });
  campaignMissionRow.createCondition({ description });
  const [titleField, conditionField] = campaignMissionRow._container.children.slice(-2);
  assert.equal(titleField.updateText(false), title);
  assert.equal(conditionField.updateText(false), condition);
}
assert.equal(ns.api.transform("【お試しCQ1】シギラリア"), "【试看CQ1】封印木");
assert.equal(ns.api.transform("【お試しCQ1】ブロス"), "【试看CQ1】布洛丝");
assert.equal(ns.api.transform("【お試しCQ1】ナンテン"), "【试看CQ1】南天竹");
assert.equal(ns.api.transform("【お試しCQ1】アサガオ"), "【试看CQ1】牵牛花");
assert.equal(ns.api.transform("第七部 最終任務　勇者たちの胎動"), "第七部 最终任务　勇者们的胎动");
assert.equal(ns.api.transform("メインストーリー第7部 最終任務"), "主线故事第7部　最终任务");
assert.equal(ns.api.transform("特殊極限任務　超極指定殲滅戦"), "特殊极限任务　超极指定歼灭战");
assert.equal(ns.api.transform("VS超極指定害虫ヴァロアミルベ"), "挑战超极指定害虫瓦罗亚米尔贝");
assert.equal(catalog.ui.scopedEntries.navigationCharacterSelect["ハシリドコロ"], "东莨菪");
assert.equal(catalog.ui.scopedEntries.navigationCharacterSelect["愛のギフト"], "爱的礼物");
assert.equal(ns.api.transform("ハシリドコロ"), "东莨菪");
assert.equal(catalog.ui.entries["ハシリドコロ"], undefined);
assert.equal(ns.api.transform("7日継続ログインボーナスですわ。"), "这是连续登录7天的奖励哦。");
assert.equal(ns.api.getItemTranslation("聖夜のマグカップ2026"), "圣夜马克杯 2026");
assert.equal(ns.api.transform("やさしい時間を運ぶ冬にぴったりのマグカップ"), "带来温馨时光、最适合冬日的马克杯");
assert.equal(ns.api.getItemTranslation(" 4コマ劇場スキンパック<br/>第45弾"), " 4格剧场皮肤礼包<br/>第45弹");
assert.equal(ns.api.getItemTranslation("4コマ劇場スキンパック第45弾"), "4格剧场皮肤礼包第45弹");
// Phase 4.1: 2027 New Year holdable tickets & vouchers (4148, 4149, 4169, 4178, 4183) + live ticket pool 6650.
for (const [source, expected] of [
  ["年明けCP★6キャラ1体確定11連ガチャチケット2027", "新年活动★6角色必出1名11连扭蛋券2027"],
  ["★6交換チケット(年末年始カムバック2027)", "★6 兑换券(年末年初回归2027)"],
  ["新春キャラ交換チケット2027", "新春角色兑换券2027"],
  ["★6キャラ選択券(新春2027)", "★6 角色自选券(新春2027)"],
  ["『いねむり姫の冒険』応援キャンペーンガチャチケット", "『瞌睡公主的冒险』应援活动扭蛋券"],
]) {
  assert.equal(ns.api.getItemTranslation(source), expected, source);
  assert.equal(ns.api.transform(source), expected, source);
  assert.equal(ns.api.transform(source, undefined, false, false, "original"), source, source);
}
assert.equal(ns.api.transform("『いねむり姫の冒険』応援CPガチャチケット", undefined, false, false, "local"), "『瞌睡公主的冒险』应援活动扭蛋券");
assert.equal(ns.api.transform("『いねむり姫の冒険』応援CPガチャチケット", undefined, false, false, "original"), "『いねむり姫の冒険』応援CPガチャチケット");
// Phase 4.2: Protected gacha pool items (4150-4168, 4170-4177 including both 梅/竹/松 sets by ID, 4179) stay original Japanese.
for (const [id, name] of [
  [4150, "パンパスグラス(新春)/プルメリア(新春)出現率アップガチャ"],
  [4151, "パンパスグラス(新春)/プルメリア(新春)ステップアップガチャ①"],
  [4152, "パンパスグラス(新春)/プルメリア(新春)ステップアップガチャ②"],
  [4153, "パンパスグラス(新春)/プルメリア(新春)ステップアップガチャ③"],
  [4154, "パンパスグラス(新春)/プルメリア(新春)ステップアップガチャ④"],
  [4155, "【有償限定】復刻特別キャラピックアップガチャ ネムノキ(夢想の小悪魔)"],
  [4156, "年末年始！5種のスペシャル交換チケットセットガチャ"],
  [4157, "【有償限定】特別キャラピックアップガチャ アルカ(初夢)"],
  [4158, "ネリネ(新春)出現率アップガチャ"],
  [4159, "ネリネ(新春)ステップアップガチャ①"],
  [4160, "ネリネ(新春)ステップアップガチャ②"],
  [4161, "ネリネ(新春)ステップアップガチャ③"],
  [4162, "ネリネ(新春)ステップアップガチャ④"],
  [4163, "マンリョウ(寿ぎの花神衣)出現率アップガチャ"],
  [4164, "マンリョウ(寿ぎの花神衣)ステップアップガチャ①"],
  [4165, "マンリョウ(寿ぎの花神衣)ステップアップガチャ②"],
  [4166, "マンリョウ(寿ぎの花神衣)ステップアップガチャ③"],
  [4167, "マンリョウ(寿ぎの花神衣)ステップアップガチャ④"],
  [4168, "新春衣装 特別ピックアップガチャ"],
  [4170, "謹賀新年！福袋ガチャ2027大"],
  [4171, "謹賀新年！福袋ガチャ2027小"],
  [4172, "新・毎月7日と27日はナズナの日！レコメンドガチャ！梅"],
  [4173, "新・毎月7日と27日はナズナの日！レコメンドガチャ！竹"],
  [4174, "新・毎月7日と27日はナズナの日！レコメンドガチャ！松"],
  [4175, "新・毎月7日と27日はナズナの日！レコメンドガチャ！梅"],
  [4176, "新・毎月7日と27日はナズナの日！レコメンドガチャ！竹"],
  [4177, "新・毎月7日と27日はナズナの日！レコメンドガチャ！松"],
  [4179, "謹賀新年！有償限定キャラ福袋ガチャ2027"],
]) {
  assert.equal(ns.api.getItemTranslation(name), undefined, `${id}:${name}`);
  assert.equal(ns.api.transform(name), name, `${id}:${name}`);
}
// Phase 4.2: Pack 710475 (4koma skin pack #46) and Nazuna Day packs (710476-710479) + 2027/1/5 stone bonus descriptions.
assert.ok(catalog.ui.skinShop.packIds.includes(710475));
assert.ok(catalog.ui.skinShop.packIds.includes(710297));
assert.ok(catalog.ui.skinShop.packIds.includes(710327));
assert.ok(catalog.ui.skinShop.packIds.includes(710345));
for (const br of ["<br/>", "\n", ""]) {
  assert.equal(ns.api.getItemTranslation("ミヤマヨメナ「水着　" + br + "セクシー」スキンパック"), "深山紫菀「泳装　" + br + "性感」皮肤礼包");
  assert.equal(ns.api.getItemTranslation("復刻ミヤマヨメナ「水着　" + br + "セクシー」スキンパック"), "复刻深山紫菀「泳装　" + br + "性感」皮肤礼包");
  assert.equal(ns.api.getItemTranslation("オトメツバキ「ハロウィン　" + br + "セクシー」スキンパック"), "乙女山茶「万圣节　" + br + "性感」皮肤礼包");
}
for (const [id, ja, zh] of [[710296, "", ""], [710344, "復刻", "复刻"]]) {
  assert.ok(catalog.ui.skinShop.packIds.includes(id));
  for (const br of ["<br/>", "\n", ""]) assert.equal(ns.api.getItemTranslation(ja + "スパティフィラム「水着　" + br + "セクシー」スキンパック"), zh + "白鹤芋「泳装　" + br + "性感」皮肤礼包");
}
for (const [source, expected] of [
  [" 4コマ劇場スキンパック<br/>第46弾", " 4格剧场皮肤礼包<br/>第46弹"],
  [" 4コマ劇場スキンパック\n第46弾", " 4格剧场皮肤礼包\n第46弹"],
  ["4コマ劇場スキンパック<br/>第46弾", "4格剧场皮肤礼包<br/>第46弹"],
  ["4コマ劇場スキンパック\n第46弾", "4格剧场皮肤礼包\n第46弹"],
  ["4コマ劇場スキンパック第46弾", "4格剧场皮肤礼包第46弹"],
  ["イオノシジウム(4コマ劇場)", "小文心兰(4格剧场)"],
  ["カタバミ(4コマ劇場)", "酢浆草(4格剧场)"],
  ["毎月7日と27日は<br/>ナズナの日！パック", "每月7日与27日<br/>荠菜之日！礼包"],
  ["毎月7日と27日は\nナズナの日！パック", "每月7日与27日\n荠菜之日！礼包"],
  ["毎月7日と27日はナズナの日！パック", "每月7日与27日荠菜之日！礼包"],
  ["毎月7日と27日は<br/>ナズナの日！スペシャルパック", "每月7日与27日<br/>荠菜之日！特别礼包"],
  ["毎月7日と27日は\nナズナの日！スペシャルパック", "每月7日与27日\n荠菜之日！特别礼包"],
  ["毎月7日と27日はナズナの日！スペシャルパック", "每月7日与27日荠菜之日！特别礼包"],
]) {
  assert.equal(ns.api.getItemTranslation(source), expected, source);
}
assert.equal(ns.api.getItemTranslation("カンナ(4コマ劇場)"), undefined);
assert.equal(ns.api.transform("2027/1/5メンテまで"), "2027/1/5 维护前");
assert.equal(
  ns.api.transform("このアイテムパックは2027年1月5日メンテナンス前まで利用できます。"),
  "本礼包可使用至 2027 年 1 月 5 日维护前。"
);
assert.equal(
  ns.api.transform("毎月7日と27日はナズナの日！おすすめパックを1000DMMポイントで購入できます！このアイテムパックは本日中まで利用できます。 "),
  "每月 7 日与 27 日是荠菜之日！推荐礼包可用 1000 DMM 点数购买！本礼包仅限当日使用。 "
);
assert.equal(
  ns.api.transform("毎月7日と27日はナズナの日！おすすめパックを3000DMMポイントで購入できます！このアイテムパックは本日中まで利用できます。 "),
  "每月 7 日与 27 日是荠菜之日！推荐礼包可用 3000 DMM 点数购买！本礼包仅限当日使用。 "
);
assert.equal(
  ns.api.transform("毎月7日と27日はナズナの日！おすすめパックを1,000DMMポイントで購入できます！このアイテムパックは本日中まで利用できます。"),
  "每月 7 日与 27 日是荠菜之日！推荐礼包可用 1,000 DMM 点数购买！本礼包仅限当日使用。"
);
assert.equal(ns.api.transform("このアイテムパックは本日中まで利用できます。"), "本礼包仅限当日使用。");
assert.equal(
  ns.api.transform("華霊石(有償)3000個＋華霊石(無償)3000個セット。※華霊石(有償)の有効期間は購入後180日間です。この華霊石増量キャンペーンは2027年1月5日メンテナンスまで利用できます。"),
  "华灵石（付费）3000个＋华灵石（免费）3000个套装。※华灵石（付费）的有效期为购买后180天。本次华灵石增量活动可使用至2027年1月5日维护前。"
);
// Phase 5: Home recovery label, Navigator 27 (1003 day counts & no raw placeholder), Comeback / New Year movie prompts, and Garden English BGM retention.
assert.equal(ns.api.transform("回復まで"), "距恢复");
for (const days of ["1", "7", "30", "100", "３６５"]) {
  assert.equal(ns.api.transform(`${days}日継続ログインボーナスですわ。`), `这是连续登录${days}天的奖励哦。`);
}
assert.equal(ns.api.transform("{1}日継続ログインボーナスですわ。"), "{1}日継続ログインボーナスですわ。");
assert.equal(ns.api.getItemTranslation("カノコソウ(メイド)団長補佐任命権"), undefined);
assert.equal(ns.api.transform("プッシュでスキップ"), "点击跳过");
assert.equal(ns.api.translatePresentSource("カムバックログインボーナス"), "回归登录奖励");
assert.equal(
  ns.api.transform("ムービーを再生しますか？\n通信環境によっては読み込みに時間がかかる場合があります。\n※データ量があるため、Wi-Fi接続時に再生されることを推奨します"),
  "要播放影片吗？\n加载时间因网络环境而异。\n※数据量较大，建议连接 Wi-Fi 后播放。"
);
assert.equal(ns.api.transform("ムービーをスキップしますか？"), "是否要跳过影片？");
for (const bgm of ["Ancient Messiah", "ephemeral", "Will of the Planet", "The Never-ending Stage", "Parallel Messiah"]) {
  assert.equal(ns.api.transform(bgm, undefined, false, true), bgm);
}
assert.equal(ns.api.getItemTranslation("GAMES15周年記念パック"), "GAMES15周年纪念礼包");
assert.equal(
  ns.api.transform("GAMES15周年記念パックを5000DMMポイントで購入できます！2026年12月27日23:59まで利用できます。"),
  "GAMES15周年纪念礼包可用 5000 DMM 点数购买！可使用至 2026 年 12 月 27 日 23:59。"
);
assert.equal(ns.api.transform("華霊石増量キャンペーンD"), "华灵石增量活动D");
assert.equal(
  ns.api.transform("華霊石(有償)10000個＋華霊石(無償)10000個セット。※華霊石(有償)の有効期間は購入後180日間です。この華霊石増量キャンペーンは2026年12月21日メンテナンスまで利用できます。"),
  "华灵石（付费）10000个＋华灵石（免费）10000个套装。※华灵石（付费）的有效期为购买后180天。本次华灵石增量活动可使用至2026年12月21日维护前。"
);
assert.equal(ns.api.getItemTranslation("復刻ミストレコラボ記念！<br/>庭園テーマセットパック"), undefined);
assert.equal(ns.api.getItemTranslation("復刻ナズナ特別スキンパック<br/>「ミストトレインガールズ」"), undefined);
for (const retired of [
  "「サンタは夜更かしがお好き」に出現するボスを5体討伐",
  "「サンタは夜更かしがお好き」ステージを3回クリアする",
  "「サンタは夜更かしがお好き」世界花の力EXステージを1回クリア",
  "ミストレコラボ記念！討伐へ行こう 6/6",
  "ミストレコラボ記念！レイドボスと戦おう 4/5",
  "ミストレコラボ記念！探索へ行こう 2/5",
  "プレゼントクバリモスを捕獲",
  "シハツクリサリスを捕獲",
  "「花の世界の向こうから」に出現するボスを5体討伐",
  "「花の世界の向こうから」で出現するレイドボスと3回戦闘する",
  "「花の世界の向こうから」世界花の力EXステージを1回クリア",
]) {
  assert.equal(ns.api.getMissionEntry(retired), undefined);
  assert.equal(ns.api.translatePattern(retired, catalog.ui.compiledMissionPatterns), undefined);
}
assert.equal(ns.api.getItemTranslation("ミストレコラボ記念！スペシャルスキンパックA"), undefined);
assert.equal(ns.api.transform("花の世界の向こうから～トライアゲイン～"), "来自花界彼方～再度启程～");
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
const spoiler = Object.keys(folders.ui.json["interface.json"].htmlEntries)[0];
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
  setChristmasParameter(card) {
    return this.setValentineParameter(card);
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
assert.equal(Object.keys(folders.archive.json["archive-christmas-cards.json"].scopedEntries.archiveCard).length, 497);
const [xmasCardSource, xmasCardTarget] = Object.entries(folders.archive.json["archive-christmas-cards.json"].scopedEntries.archiveCard)
  .find(([source]) => source.includes("%user%"));
archiveParameter.setChristmasParameter(Object.freeze({messageType:1, message:xmasCardSource}));
const renderedXmas = xmasCardTarget.replace("%user%", () => archiveUser.UserName).split("<br>");
assert.equal(archiveParameter._message, renderedXmas.slice(0, -1).join("\n"));
assert.equal(archiveParameter._rightText, "\n" + renderedXmas.at(-1));
archiveParameter.setChristmasParameter({messageType:1, message:"未収録のクリスマスカード<br>未収録キャラ"});
assert.equal(archiveParameter._message, "未収録のクリスマスカード");
archiveText.text = archiveParameter._message;
archiveScene.setText(archiveText);
archiveText.updateText();
assert.equal(ns.getMeta(archiveText).scope, undefined);
assert.equal(archiveText.drawnStyle.fontFamily, "migmix1M");

{
  // Single-source-of-truth regressions after deduplicating item-catalog.json against gacha, archive, garden, and character dictionaries.
  const itemCatalog = folders.items.json["event-and-common-items.json"];
  assert.equal(Object.hasOwn(itemCatalog.materialEntries, "11連★5確定特別ガチャチケット"), false);
  assert.equal(ns.api.getItemTranslation("11連★5確定特別ガチャチケット"), "11连★5必出特别扭蛋券");
  assert.equal(ns.api.translateGachaText("11連★5確定特別ガチャチケット"), "11连★5必出特别扭蛋券");
  assert.equal(ns.api.transform("11連★5確定特別ガチャチケット", false, false, false, "original"), "11連★5確定特別ガチャチケット");
  assert.equal(ns.api.translateGachaText("オモイデ種"), "回忆种子");

  assert.equal(Object.hasOwn(itemCatalog.materialEntries, "冒険への門出"), false);
  assert.equal(Object.hasOwn(itemCatalog.gardenItemEntries ?? {}, "ガルシンBGM①"), false);
  assert.equal(ns.api.getItemTranslation("冒険への門出"), "踏上冒险之旅");
  assert.equal(ns.api.transform("冒険への門出"), "踏上冒险之旅");
  assert.equal(ns.api.getItemTranslation("ガルシンBGM①"), "少女交响曲 BGM①");
  assert.equal(ns.api.transform("ガルシンBGM①", false, false, true), "少女交响曲 BGM①");

  assert.equal(Object.hasOwn(itemCatalog.materialEntries, "和風の鉢植え"), false);
  assert.equal(ns.api.getItemTranslation("和風の鉢植え"), "和风盆栽");
  assert.equal(ns.api.transform("和風の鉢植え", false, false, false), "和风盆栽");
  assert.equal(ns.api.transform("和風の鉢植え", false, false, true), "和风盆栽");

  assert.equal(Object.hasOwn(itemCatalog.gardenItemEntries ?? {}, "生命樹 赤のナーエ(庭園)"), false);
  assert.equal(ns.api.transform("生命樹 赤のナーエ(庭園)", false, false, true), "生命树 红色娜艾(庭园)");
  assert.match(
    ns.api.translateGardenConfirmation("<font color='#000000'>生命樹 赤のナーエ(庭園)を購入しますか？\n所持数 10 -> 5</font>"),
    /生命树 红色娜艾\(庭园\)/u
  );
}

{
  // Font coverage regressions across concatenated/wrapped templates, identical-spelling catalog entries,
  // battle stats, play log, world map, claim-all rewards, shared convertHtml styles, popups, and DOM dialogs.
  const shortageBody = [
    StringUtil.substitute(context.root.TEXT.GARDEN_SHOP_NAZUNA_SHORTAGE_ERROR, gardener),
    StringUtil.substitute(context.root.TEXT.GARDEN_SHOP_REQUIRE_POINT, gardener, "1"),
    StringUtil.substitute(context.root.TEXT.GARDEN_SHOP_POSSESSION_POINT, gardener, "0"),
  ].join("\n");
  const wrappedShortage = '<TEXTFORMAT LEFTMARGIN="5" RIGHTMARGIN="5" LEADING="-2"><P ALIGN="CENTER">'
    + '<FONT SIZE="20" LETTERSPACING="0" KERNING="0">'
    + `<font color='#000000'>${shortageBody}</font></FONT></P></TEXTFORMAT>`;
  assert.equal(ns.api.hasTemplateOutput(wrappedShortage), true);
  const convertedShortage = StringUtil.convertHtml(wrappedShortage, textStyle());
  assert.equal(convertedShortage.styles.default.fontFamily, ns.api.chineseFont);
  assert.equal(convertedShortage.styles.style_0.fontFamily, ns.api.chineseFont);
  const shortageLabel = new MultiStyleText(convertedShortage.text, convertedShortage.styles);
  shortageLabel.updateText(false);
  assert.equal(shortageLabel.drawnFont, ns.api.chineseFont);
  assert.equal(shortageLabel.drawnTagFont, ns.api.chineseFont);

  const seedShortage = [
    StringUtil.substitute(context.root.TEXT.GARDEN_SHOP_SEED_SHORTAGE_ERROR, "ガチャ種"),
    StringUtil.substitute(context.root.TEXT.GARDEN_SHOP_REQUIRE_POINT, "ガチャ種", "100"),
    StringUtil.substitute(context.root.TEXT.GARDEN_SHOP_POSSESSION_POINT, "ガチャ種", "20"),
  ].join("\n");
  const seedField = new PixiText(seedShortage);
  assert.equal(seedField.updateText(false), seedShortage);
  assert.equal(seedField.drawnStyle.fontFamily, ns.api.chineseFont);

  // Mixed concatenated template + Japanese tail still translates the Japanese tail and uses Noto Sans SC.
  const mixedTemplate = StringUtil.substitute(context.root.TEXT.GARDEN_SHOP_REQUIRE_POINT, gardener, "2") + "\n無効化";
  const mixedField = new PixiText(mixedTemplate);
  assert.equal(mixedField.updateText(false), "所需巧匠园丁委托书：2\n禁用");
  assert.equal(mixedField.drawnStyle.fontFamily, ns.api.chineseFont);

  // Curated material names in MasterCharacterList + MasterItemList are not blocked by otherEntityText, while uncurated items stay protected.
  const ampouleMaster = { MasterCharacterID: { value: 5030 }, Nickname: "霊獣 命のアンプルゥ・上", dressName: "" };
  const stellaBride = { MasterCharacterID: { value: 144427 }, Nickname: "ステラ", dressName: "ジューンブライド" };
  const uncuratedBride = { MasterCharacterID: { value: 999991 }, Nickname: "未収録キャラ", dressName: "ジューンブライド" };
  data.MasterCharacterList.DataList.push(ampouleMaster, stellaBride, uncuratedBride);
  data.MasterItemList.DataList.push(
    { strName: "霊獣 命のアンプルゥ・上", ItemCategoryID: 100 },
    { strName: "指輪オキタエール(金)", ItemCategoryID: 100 },
    { strName: "未収録素材", ItemCategoryID: 100 },
    { strName: "未収録専用装備", ItemCategoryID: 2, MasterEquipExclusiveValue: [999999] },
  );
  ns.state.masterSnapshot = undefined;
  ns.api.refreshMasterData(context.root);
  try {
    assert.equal(ns.api.otherEntityText.has("霊獣 命のアンプルゥ・上"), false);
    assert.equal(ns.api.otherEntityText.has("指輪オキタエール(金)"), false);
    assert.equal(ns.api.otherEntityText.has("未収録素材"), true);
    assert.equal(ns.api.otherEntityText.has("未収録専用装備"), true);
    for (const owners of [undefined, [], [NaN], ["", null, 0, -1, Infinity, 1.5]]) {
      assert.equal(ns.api.untranslatedExclusiveEquipment({ MasterEquipExclusiveValue: owners }), false);
    }
    for (const owners of [[999999], [NaN, "999999"], [999999, 0, NaN]]) {
      assert.equal(ns.api.untranslatedExclusiveEquipment({ MasterEquipExclusiveValue: owners }), true);
    }
    class EvolutionPreview {
      setBase() {
        const text = this._baseEquip.thisMasterItemData.MasterEquipDescription;
        this.field.text = text.slice(0, text.indexOf("※"));
      }
    }
    ns.api.installEquipmentStatusPanel({
      consts: { components: { equip_evolution_item: { EquipText: "text", EquipName: "name" } } },
      scenes: { SceneEquipmentEvolutionDialog: EvolutionPreview },
    });
    const preview = new EvolutionPreview();
    preview.field = new PixiText("");
    preview._beforeFlame = { getText: key => key === "text" ? preview.field : undefined };
    const knownEffect = "[自身]スキルダメージ上昇：25%";
    for (const [description, owner, expected] of [
      [knownEffect, NaN, knownEffect],
      [knownEffect, 999999, knownEffect.slice(0, -1)],
      ["未登録効果", NaN, "未登録効"],
      [knownEffect + "※注記", NaN, knownEffect],
    ]) {
      preview._baseEquip = { thisMasterItemData: { MasterEquipDescription: description, MasterEquipExclusiveValue: [owner] } };
      preview.setBase();
      assert.equal(preview.field.text, expected);
    }

    const ampouleStored = substitute("STORAGE_CHARA_STRENGTH_DIALOG_NUMBERCHANGE", "霊獣 命のアンプルゥ・上", 1, "霊獣 命のアンプルゥ・上", 602, 601);
    assert.match(ampouleStored, /要使用灵兽 命之安瓿·上/u);
    assert.match(ampouleStored, /灵兽 命之安瓿·上 持有量　602 → <font color='#ff0000'>601<\/font>/u);
    const equipMatStored = substitute("STORAGE_CHARA_STRENGTH_DIALOG_NUMBERCHANGE", "指輪オキタエール(金)", 2, "指輪オキタエール(金)", 10, 8);
    assert.match(equipMatStored, /要使用戒指强化灵（金）/u);
    assert.match(equipMatStored, /戒指强化灵（金） 持有量　10 → <font color='#ff0000'>8<\/font>/u);
    const uncuratedStored = substitute("STORAGE_CHARA_STRENGTH_DIALOG_NUMBERCHANGE", "未収録素材", 1, "未収録素材", 5, 4);
    assert.match(uncuratedStored, /要使用未収録素材/u);

    // SceneDialogSynthesisMaterialSelect: curated character translates Name1 + 「dressName」, uncurated keeps both original, and SkillLevel aligns with EquipmentSlot.
    class SynthMaterialDialog {
      constructor(baseMaster) {
        this._base = { Master: baseMaster };
        this._fields = {
          Name1: new PixiText(""),
          Name2: new PixiText(""),
          SkillLevel: new PixiText(""),
        };
        this._layoutParts = { getText: (key) => this._fields[key] };
      }
      setStatusText() {
        this._fields.Name1.text = this._base.Master.Nickname;
        this._fields.Name2.text = this._base.Master.dressName ? `「${this._base.Master.dressName}」` : "";
        this._fields.SkillLevel.text = "スキルレベル　Lv.5/5";
      }
    }
    ns.api.installConfirmationTextBounds({
      scenes: { SceneDialogSynthesisMaterialSelect: SynthMaterialDialog },
      consts: { components: { dialog_synthesis_material_select: { Name1: "Name1", Name2: "Name2", SkillLevel: "SkillLevel" } } },
    });
    const curatedDlg = new SynthMaterialDialog(stellaBride);
    curatedDlg.setStatusText();
    assert.equal(curatedDlg._fields.Name1.updateText(false), "百可花");
    assert.equal(curatedDlg._fields.Name2.updateText(false), "「六月新娘」");
    assert.equal(curatedDlg._fields.SkillLevel.updateText(false), "技能等级　　　Lv.5/5");

    const uncuratedDlg = new SynthMaterialDialog(uncuratedBride);
    uncuratedDlg.setStatusText();
    assert.equal(uncuratedDlg._fields.Name1.updateText(false), "未収録キャラ");
    assert.equal(uncuratedDlg._fields.Name2.updateText(false), "「ジューンブライド」");
  } finally {
    data.MasterCharacterList.DataList.splice(-3, 3);
    data.MasterItemList.DataList.splice(-4, 4);
    ns.state.masterSnapshot = undefined;
    ns.api.refreshMasterData(context.root);
  }

  // Empty-replacement dynamic templates (player-name-only) must not pollute template block matching.
  templateFixture.GIGANTIC_PEST_LOG_JOIN_LINE_1("未収録団長");
  const unrelatedPlayer = new PixiText("未収録団長");
  unrelatedPlayer.updateText(false);
  assert.equal(unrelatedPlayer.drawnStyle.fontFamily, "migmix1M");

  // Unchanged catalog entries, kana and placeholders retain the original style.
  for (const sameChinese of ["属性", "打属性", "好感度", "特殊回避", "月光石", "追悼", "浴衣", "忘我幽谷"]) {
    const field = new PixiText(sameChinese);
    assert.equal(field.updateText(false), sameChinese);
    assert.equal(field.drawnStyle, field.style, sameChinese);
  }
  for (const nonChinese of ["あいうえおかきくけこ", "を", "あ行", "？？？", "未収録の説明"]) {
    const field = new PixiText(nonChinese);
    assert.equal(field.updateText(false), nonChinese);
    assert.equal(field.drawnStyle.fontFamily, "migmix1M", nonChinese);
  }

  // AutoCenteringText only switches fonts for translated templates.
  for (const sample of [seedShortage, "属性"]) {
    const autoField = new AutoCenteringText(sample);
    autoField.autoFitFontSize();
    assert.equal(autoField.layoutFont, sample === seedShortage ? ns.api.chineseFont : "migmix1M", sample);
  }

  // Shared style passed to convertHtml for multiple plain texts keeps Noto Sans SC for both.
  const sharedStyle = textStyle();
  const convA = StringUtil.convertHtml("無効化", sharedStyle);
  const convB = StringUtil.convertHtml("報酬", sharedStyle);
  const fieldA = new PixiText(convA.text, sharedStyle);
  const fieldB = new PixiText(convB.text, sharedStyle);
  fieldA.updateText(false);
  fieldB.updateText(false);
  assert.equal(fieldA.drawnStyle.fontFamily, ns.api.chineseFont);
  assert.equal(fieldB.drawnStyle.fontFamily, ns.api.chineseFont);

  // Battle stat identical-spelling entries ("特殊回避", "打属性") retain native fonts.
  class BattleStatIdentical {
    addAbilityText(_target, _id, _isBuff, _icon, label, prefix, suffix, _calc, attribute) {
      return StringUtil.convertHtml("   <font color='#00B0F0'>" + attribute + "</font>" + label +
        "<font color='#00B0F0'>" + prefix + "10" + suffix + "</font>", textStyle());
    }
  }
  ns.api.installBattleText({ scenedata: { SceneBattle: { StatusBattleDialogItem: BattleStatIdentical } } });
  const identicalStat = new BattleStatIdentical().addAbilityText({}, 1, true, 2, "特殊回避", "+", "", null, "打属性");
  assert.equal(identicalStat.styles.default.fontFamily, "migmix1M");
  assert.equal(identicalStat.styles.style_0.fontFamily, "migmix1M");

  // Whale cruiser identical-spelling entries ("打属性", "第1章") remain native.
  assert.equal(ns.api.translateWhaleTextDetailed("打属性").localized, false);
  assert.equal(ns.api.translateWhaleTextDetailed("第1章").localized, false);
  assert.equal(ns.api.translateWhaleTextDetailed("未収録の説明").localized, false);

  // World map identical-spelling location ("白百合街道") retains native fonts.
  const whiteLily = new MapLayer().addCenterAlignedText("白百合街道");
  whiteLily.updateText(false);
  assert.equal(whiteLily.drawnStyle.fontFamily, "migmix1M");

  // Claim-all identical-spelling material reward ("月光石 × 10") retains native fonts.
  data.MasterItemList.DataList.push({ strName: "月光石", ItemCategoryID: 7 });
  const identicalClaim = new ClaimAllDialog(["月光石 × 10"]);
  identicalClaim.initialList();
  assert.equal(identicalClaim.list.rows[0].create(true).label.textStyles.default.fontFamily, "migmix1M");
  data.MasterItemList.DataList.pop();

  // PlayLogWindow with translated template output uses the Chinese font.
  const goldLog = templateFixture.STAGE_LOG_ADD_GOLD(50);
  const logField = new PixiText(goldLog + "\n");
  ns.api.markScopedText(logField, (text) => text.split("\n").map(ns.api.translateRichSource).join("\n"),
    undefined, undefined, undefined, (text) => ns.api.hasTemplateOutput(text));
  logField.updateText(false);
  assert.equal(logField.drawnStyle.fontFamily, ns.api.chineseFont);

  // CommonMiniPopup and DOM dialogs distinguish translated templates from unchanged entries.
  mini.setContent(seedShortage);
  mini.content.updateText(false);
  assert.equal(mini.content.drawnStyle.fontFamily, ns.api.chineseFont);
  mini.setContent("属性");
  mini.content.updateText(false);
  assert.equal(mini.content.drawnStyle.fontFamily, "migmix1M");

  domDialog._overlayElement = null;
  domDialog.open(seedShortage, callback);
  assert.equal(domDialog._overlayElement.querySelector().style.fontFamily, ns.api.chineseFont);
  assert.notEqual(modal.createInfotmationElement("url", "属性", callback).querySelector().style.fontFamily, ns.api.chineseFont);
  captionInput.setInputText(0, 0, 80, 20, callback, "無効化", "属性");
  assert.notEqual(captionInput.spanElement.style.fontFamily, ns.api.chineseFont);
}

// Phase 3: ItemMiniPopup hover context, exclusive equipment protection, and scoped Tsutsuji aliases.
{
  const itemsById = new Map([
    [2, { iMasterItemID: 2, strName: "華霊石", Description: "ガチャやスタミナ回復などで使用するアイテムです", ItemCategoryID: { description: "" } }],
    [109937, { iMasterItemID: 109937, strName: "指輪オキタエール(銅)", Description: "未収録の強化説明", ItemCategoryID: { description: "" } }],
    [234201, { iMasterItemID: 234201, strName: "ツツジ(新人)の技花", Description: "", ItemCategoryID: { description: "" } }],
    [234202, { iMasterItemID: 234202, strName: "ツツジ(新人)の装花", Description: "", ItemCategoryID: { description: "" } }],
    [360871, { iMasterItemID: 360871, strName: "無言の愛の耳飾り", Description: "", ItemCategoryID: { description: "キャラクターに装備できます" }, MasterEquipExclusiveValue: [999991] }],
    [391728, { iMasterItemID: 391728, strName: "卒業証書の指輪", Description: "", ItemCategoryID: { description: "キャラクターに装備できます" }, MasterEquipExclusiveValue: [Number.NaN] }],
    [999992, { iMasterItemID: 999992, strName: "未収録アイテム", Description: "キャラクターに装備できます", ItemCategoryID: { description: "" } }],
  ]);
  class MiniPopupFixture {
    constructor() {
      this._isLayoutComplete = true;
      this._defaultHeight = 50;
      this.content = new PixiText("");
      this.window = { width: 100, height: 50 };
    }
    setContent(source) {
      this.content.text = source;
      this.content.updateText(false);
      return source;
    }
  }
  class ItemMiniPopupFixture {
    constructor() {
      this.itemPopup = new MiniPopupFixture();
    }
    onMouseOverEvent(event) {
      const item = itemsById.get(Number(event?.currentTarget?.name));
      if (!item) return;
      const desc = item.Description || item.ItemCategoryID.description;
      this.itemPopup.setContent(item.strName + "  所持数:" + (event.count ?? 0) + "\n" + desc);
    }
  }
  class PresentBoxFixture {
    onLayouterComplete() {
      this._itemPopup = new MiniPopupFixture();
      ns.ensureMeta(this._itemPopup).ownerLayout = "present_box";
      this._listView = { eventIconMouseOver: { dispatch: event => this._itemPopup.setContent(event.source) } };
    }
  }
  ns.api.installPopups({
    scenes: { ScenePresentBox: PresentBoxFixture },
    display: { ItemMiniPopup: ItemMiniPopupFixture },
    scenedata: { CommonMiniPopup: MiniPopupFixture },
    masterdata: { MasterData: { Instance: { MasterItemList: { Get: id => itemsById.get(id) } } } },
    consts: { layouts: { present_box: "present_box" } },
  });
  const box = new PresentBoxFixture();
  box.onLayouterComplete();
  const source = ns.api.presentItemSource(itemsById.get(391728));
  const show = id => box._listView.eventIconMouseOver.dispatch({
    source, valueAny: { listParameter: { iconTextureMasterItemID: id } },
  });
  itemsById.set(999990, { ...itemsById.get(391728), MasterEquipExclusiveValue: [999991] });
  ns.api.exclusivePresentSources.add(source);
  try {
    assert.equal(show(999990), source);
    assert.equal(show(391728), "毕业证书戒指\n角色可装备。");
    assert.equal(show(2), source);
    assert.equal(box._itemPopup.setContent(source), source);
    assert.equal(ns.getMeta(box._itemPopup).presentItemId, undefined);
  } finally {
    ns.api.exclusivePresentSources.delete(source);
  }
  const hover = new ItemMiniPopupFixture();
  hover.onMouseOverEvent({ currentTarget: { name: "2" }, count: "13,800" });
  assert.equal(hover.itemPopup.content.text, "华灵石  持有量:13,800\n用于扭蛋、体力恢复等。");
  assert.equal(hover.itemPopup.content.drawnStyle.fontFamily, ns.api.chineseFont);
  assert.equal(ns.api.rewardPopupTranslations.get(hover.itemPopup), undefined);

  hover.onMouseOverEvent({ currentTarget: { name: "109937" }, count: "5" });
  assert.equal(hover.itemPopup.content.text, "戒指强化灵（铜）  持有量:5\n未収録の強化説明");

  hover.onMouseOverEvent({ currentTarget: { name: "391728" }, count: "0" });
  assert.equal(hover.itemPopup.content.text, "毕业证书戒指  持有量:0\n角色可装备。");

  // Untranslated exclusive equipment keeps both its original name and shared description.
  hover.onMouseOverEvent({ currentTarget: { name: "360871" }, count: "1" });
  assert.equal(hover.itemPopup.content.text, "無言の愛の耳飾り  持有量:1\nキャラクターに装備できます");

  // Present box title with quantity suffix: localized exclusive equipment translates,
  // untranslated exclusive equipment & arbitrary non-item character words stay protected,
  // and leveled flower memories translate cleanly.
  ns.api.characterText.add("誠実なイースターの耳飾り");
  try {
    assert.equal(ns.api.transform("誠実なイースターの耳飾り x 1"), "真诚复活节的耳饰 x 1");
    assert.equal(ns.api.transform("無言の愛の耳飾り x 1"), "無言の愛の耳飾り x 1");
    assert.equal(ns.api.transform("ボク x 1"), "ボク x 1");
    assert.equal(ns.api.transform("歌声は風に乗って(レベル50 解放段階4) x 1"), "歌声乘风而去（等级50 解放阶段4） x 1");
    assert.equal(ns.api.transform("未収録メモリー(レベル50 解放段階4) x 1"), "未収録メモリー(レベル50 解放段階4) x 1");
  } finally {
    ns.api.characterText.delete("誠実なイースターの耳飾り");
  }

  // Untranslated item also keeps its original name and shared description.
  hover.onMouseOverEvent({ currentTarget: { name: "999992" }, count: "2" });
  assert.equal(hover.itemPopup.content.text, "未収録アイテム  持有量:2\nキャラクターに装備できます");

  // Switching back to a plain untranslated string restores the native font.
  hover.itemPopup.setContent("未収録の単体テキスト");
  assert.equal(hover.itemPopup.content.text, "未収録の単体テキスト");
  assert.equal(hover.itemPopup.content.drawnStyle.fontFamily, "migmix1M");

  // Scoped Tsutsuji reissue aliases only apply to confirmed IDs + master names.
  const aliasText = {
    EXCHANGE_MESSAGE_CONFIRM2: "<FONT SIZE=\"20\">　<br /></FONT><TEXTFORMAT LEFTMARGIN=\"5\" RIGHTMARGIN=\"5\" LEADING=\"-2\" EMBEDFONTS=\"0\"><P ALIGN=\"CENTER\"><FONT SIZE=\"20\" LETTERSPACING=\"0\" KERNING=\"0\" EMBEDFONTS=\"0\">{0}を{1}消費して<br>{2}を {3} 交換しますか？<br><br><br><br>{4}所持数 {5} -> {6}</P></TEXTFORMAT>",
    EXCHANGE_MESSAGE_EXCHANGE_COMPLETE2: "<FONT SIZE=\"20\">　<br /></FONT><TEXTFORMAT LEFTMARGIN=\"5\" RIGHTMARGIN=\"5\" LEADING=\"4\" EMBEDFONTS=\"0\"><FONT SIZE=\"20\" LETTERSPACING=\"0\" KERNING=\"0\" EMBEDFONTS=\"0\">{0}を{1}交換しました<br>プレゼントボックスよりお受け取りください</P></TEXTFORMAT>",
  };
  const aliasUtil = { substitute: (source, ...args) => source.replace(/\{(\d+)\}/gu, (_, i) => args[i]) };
  class ExchangeFixture {
    setNormalExchangeDialog(_dialog, data) {
      return aliasUtil.substitute(aliasText.EXCHANGE_MESSAGE_CONFIRM2, "華霊石", red + "10</font>", data.name, red + "1</font>", "華霊石", "20", red + "10</font>");
    }
    confirmationDialog(list) {
      return aliasUtil.substitute(aliasText.EXCHANGE_MESSAGE_EXCHANGE_COMPLETE2, list[0].name, red + "1</font>");
    }
  }
  class QuantityDialogFixture {
    constructor(data) { this._exchangeData = data; }
    updateMessage(qty) {
      return aliasUtil.substitute(aliasText.EXCHANGE_MESSAGE_CONFIRM2, "華霊石", red + (10 * qty) + "</font>", this._exchangeData.name, red + qty + "</font>", "華霊石", "50", red + (50 - 10 * qty) + "</font>");
    }
  }
  ns.api.installRichItemMessages(aliasUtil, aliasText, {
    scenedata: { SceneExchange: { Exchange: ExchangeFixture } },
    scenes: { SceneNumberChangeDialogItemExchange: QuantityDialogFixture },
  });
  const ex = new ExchangeFixture();
  for (const [itemId, shortName, masterName, expectedCn] of [
    [234201, "ツツジの技花", "ツツジ(新人)の技花", "杜鹃(新人)的技花"],
    [234202, "ツツジの装花", "ツツジ(新人)の装花", "杜鹃(新人)的装花"],
  ]) {
    const row = { exchangeItemId: itemId, name: shortName, exchangeItemMasterData: { strName: masterName } };
    const confirmNative = ex.setNormalExchangeDialog({}, row);
    assert.equal(row.name, shortName);
    assert.ok(ns.api.translateRichSource(confirmNative).includes("兑换" + expectedCn + " " + red + "1</font> 吗？"));
    const qtyNative = new QuantityDialogFixture(row).updateMessage(3);
    assert.ok(ns.api.translateRichSource(qtyNative).includes("兑换" + expectedCn + " " + red + "3</font> 吗？"));
    const completeNative = ex.confirmationDialog([row]);
    assert.ok(ns.api.translateRichSource(completeNative).includes("已兑换" + expectedCn + " " + red + "1</font>"));
  }
  // Same short name with a different ID or master name must NOT be mapped to (新人);
  // it resolves to regular Tsutsuji ("杜鹃的技花"), never "杜鹃(新人)的技花".
  for (const badRow of [
    { exchangeItemId: 999201, name: "ツツジの技花", exchangeItemMasterData: { strName: "ツツジの技花" } },
    { exchangeItemId: 234201, name: "ツツジの技花", exchangeItemMasterData: { strName: "ツツジ(クリスマス)の技花" } },
  ]) {
    const badConfirm = ex.setNormalExchangeDialog({}, badRow);
    assert.ok(ns.api.translateRichSource(badConfirm).includes("兑换杜鹃的技花 "));
    assert.ok(!ns.api.translateRichSource(badConfirm).includes("新人"));
    const badComplete = ex.confirmationDialog([badRow]);
    assert.ok(ns.api.translateRichSource(badComplete).includes("已兑换杜鹃的技花 "));
    assert.ok(!ns.api.translateRichSource(badComplete).includes("新人"));
  }
  // Unlocalized character with ツツジ in name remains original.
  assert.equal(ns.api.transform("シズ(ドウダンツツジ)の技花"), "シズ(ドウダンツツジ)の技花");
  assert.equal(ns.api.transform("シズ(ドウダンツツジ)の装花"), "シズ(ドウダンツツジ)の装花");
}

// Phase 5 & 6: dynamic template parameter protection boundary, duplicate-source fallback,
// rich colors, repeated/empty parameters, and newly covered live templates.
{
  const p5Text = {
    EXCHANGE_FORMAT_COUNT: "あと{0}回",
    BREED_NEXT_LEVEL_REWARD_COUNT: "あと{0}回",
    USER_RETRY_ITEMPACK_PAYMENT_ITEM: "　{0}の購入処理が\n正常に終了していなかったため\n{0}の購入を反映しました",
    USER_RESTORE_PAYMENT_ITEM_BUY: "華霊石（有償）{0}個の購入処理が\n正常に終了していなかったため\n華霊石（有償）{1}個の購入を反映しました",
    USER_RESTORE_PAYMENT_ITEM_FREE: "華霊石（無償）{0}個の購入処理が\n正常に終了していなかったため\n華霊石（無償）{1}個の購入を反映しました",
    MONTHLY_LOGIN_BONUS_REPLENISHMENT_COUNT: "今月あと{0}回\n\n\n\n\n\n華霊石所持数<font color='#ff0000'> {1} </font> -> <font color='#ff0000'> {2} </font>",
    RESTRICTIONS_COUNTRY_STAGE_TEXT: "<FONT SIZE=\"18\" COLOR=\"#{0}\" >{1}所属</FONT><FONT COLOR=\"#ffffff\">の花騎士は</FONT><FONT COLOR=\"#ff4040\" >攻撃力UP</FONT>\n<FONT COLOR=\"#ffffff\">自分の編成内の人数分の</FONT><FONT COLOR=\"#40ff40\" >絆水晶</FONT><FONT COLOR=\"#ffffff\">獲得！</FONT>",
    NUMBER_CHANGE_STAGE_OPEN_MANYU_DIALOG_ADD_TEXT: stage => "※" + stage + "では強化霊マニュ100才、強化霊マニュ20才×2を獲得できます<br>",
    NUMBER_CHANGE_STAGE_OPEN_OKT_DIALOG_ADD_TEXT: stage => "※" + stage + "ではオキタエール(金)、オキタエール(銅)×2を獲得できます<br>",
    MISSION_FINISH_MESSAGE_FRIEND: name => "<TEXTFORMAT LEFTMARGIN=\"5\" RIGHTMARGIN=\"5\" LEADING=\"-2\"><P ALIGN=\"CENTER\"><FONT SIZE=\"20\" LETTERSPACING=\"0\" KERNING=\"0\">『" + name + "』の達成<br>おめでとうございます<br><FONT SIZE=\"20\" LETTERSPACING=\"0\" KERNING=\"0\"  COLOR=\"#ff0000\" >戦友数の上限が1枠追加されました<br /></FONT>その他の報酬はプレゼントボックスよりお受け取りください</FONT></P></TEXTFORMAT>",
    EVENT_PAGE_CONFIRM_OPEN_ENCOUNTER_STAGE_MESSAGE: (item, cost, owned, target) => item + "を" + cost + "消費して\n" + target + "を召喚しますか？\n" + item + "　所持数 " + owned + " -> " + (owned - cost),
    EVENT_PAGE_CONFIRM_SUMMON_HIGH_RANK_RAID_MESSAGE: (item, cost, owned, target) =>
      "<TEXTFORMAT LEFTMARGIN=\"5\" RIGHTMARGIN=\"5\" LEADING=\"-2\"><P ALIGN=\"CENTER\"><FONT SIZE=\"20\"LETTERSPACING=\"0\" KERNING=\"0\"><font color='#FF0000'>このレイドボスはかなりの強敵です!!</font></FONT></P></TEXTFORMAT>"
      + "<TEXTFORMAT LEFTMARGIN=\"5\" RIGHTMARGIN=\"5\" LEADING=\"-2\"><P ALIGN=\"CENTER\"><FONT SIZE=\"20\"LETTERSPACING=\"0\" KERNING=\"0\"><font color='#392622'>"
      + item + "を" + cost + "消費して\n" + target + "を召喚しますか？\n" + item + "　所持数 " + owned + " -> " + (owned - cost)
      + "</font></FONT></P></TEXTFORMAT>",
    NUMBER_CHANGE_RAID_POINT_SELECT_DIALOG: (have, use) => "<FONT SIZE=\"20\"></FONT><TEXTFORMAT LEFTMARGIN=\"5\" RIGHTMARGIN=\"5\" LEADING=\"-2\" EMBEDFONTS=\"0\"><P ALIGN=\"CENTER\"><FONT SIZE=\"20\" LETTERSPACING=\"0\" KERNING=\"0\" EMBEDFONTS=\"0\">レイドポイントを「<FONT SIZE=\"20\" LETTERSPACING=\"0\" KERNING=\"0\"  COLOR=\"#ff0000\" >" + use + "</FONT>」消費して<br>「宵闇の眷属」に挑戦しますか？<TEXTFORMAT LEADING=\"-9\"><br><br><br><br><br></font><TEXTFORMAT LEADING=\"12\">レイドポイント " + have + " -> <FONT SIZE=\"20\" LETTERSPACING=\"0\" KERNING=\"0\"  COLOR=\"#ff0000\" >" + (have - use) + "</FONT><TEXTFORMAT LEADING=\"2\"><br><br>※1度の消費は6までとなります<br><FONT SIZE=\"20\" LETTERSPACING=\"0\" KERNING=\"0\"  COLOR=\"#ff0000\" >※ポイント消費分の倍率の報酬を獲得することができます<br>※消費ポイントによって攻撃倍率は影響はしません</FONT></P></TEXTFORMAT>",
    USE_STAMINA_RECOVER_ITEM_CHARGE_MONEY: "華霊石を {0} 個消費してスタミナを {1} 回復します",
    USE_STAMINA_RECOVER_ITEM_HALF_ITEM: "スタミナ回復蜜を {0} 個消費してスタミナを {1} 回復します",
    SHOP_BREAKDOWN_MESSAGE: "（有償 {0}個+無償 {1}個）",
    EQUIPMENT_REFINE_SIDE_MATERIAL_DESCRIPTION: "{0},+1～+10の\nいずれかが{1}個必要です",
    EQUIPMENT_REFINE_SIDE_MATERIAL_WARNING: "※精製が可能な装備品\n・LV1\n・ロックされていない\n・装備されていない",
    CHARACTER_REFINE_ITEM_DESCRIPTION_EVOLUTION_100: "進化合成専用、\n{0}、★4以上で必要",
    CHARACTER_REFINE_ITEM_DESCRIPTION_EVOLUTION_20: "進化合成専用、\n{0}、★5以下で必要",
    CHARACTER_REFINE_ITEM_DESCRIPTION_EVOLUTION_5: "進化合成専用、\n{0}、★3以下で必要",
    EXCHANGE_FORMAT_NEED_ITEM: "必要数:{0}",
    EXCHANGE_FORMAT_TIME_LIMIT: "交換期限:{0}",
    EXCHANGE_FORMAT_POSSESSION_POINT: "所持 {0}:{1}",
    ITEM_AMOUNT: "所持数　{0}",
    SUGOROKU_ITEM_COST: "1回 {0}消費",
    NAZUPON_DICE_CONTINUE_PRESENT_ITEM_TEXT: "ナズポンから{0}が連続で排出されたので、\n「{1}」をお送りいたします！\n{2}を使ってマスを進めましょう！",
    BREED_GARDEN_ITEM_TEXT: "{0}メンテナンス終了後に配布予定です。",
    BOX_GACHA_REWARD_CAUTION_TEXT: "※内容確認画面を閉じた際にはラインナップ{0}が設定されます",
    TURN_ITEM_NUM_TEXT: "{0}個",
    LOGIN_BONUS_CONTINUE: "{0}団長様！\n{1}日継続ログインボーナスです♪",
    KNIGHT_PARTY_AUTO_EDIT_MESSAGE: "{0}を変更しました\n総合力 {1}⇒{2}",
  };
  const p5Util = { substitute: (source, ...args) => source.replace(/\{(\d+)\}/gu, (_, i) => args[i] ?? "") };
  function MockExchangeData(limit, used) { this._exchangeLimitCount = limit; this._exchangedCount = used; }
  Object.defineProperty(MockExchangeData.prototype, "exchangeNumberOfTimesLimitedString", {
    configurable: true,
    enumerable: true,
    get() { return p5Util.substitute(p5Text.EXCHANGE_FORMAT_COUNT, String(this._exchangeLimitCount - this._exchangedCount)); },
  });
  function MockBreedLayer() { this.last = ""; }
  MockBreedLayer.prototype.update = function (n) { this.last = p5Util.substitute(p5Text.BREED_NEXT_LEVEL_REWARD_COUNT, String(n)); return this.last; };
  ns.api.installTextTemplates({
    TEXT: p5Text,
    util: { StringUtil: p5Util },
    scenedata: {
      SceneExchange: { ExchangeData: MockExchangeData },
      SceneEventPage: { BreedLayer: MockBreedLayer },
    },
  });

  // Stage 10: isolated literal slot prevents string "1"/"2" from colliding with fixed 100才/20才×2.
  assert.equal(p5Text.NUMBER_CHANGE_STAGE_OPEN_MANYU_DIALOG_ADD_TEXT(1), "※1可获得强化灵玛纽100岁、强化灵玛纽20岁×2<br>");
  assert.equal(p5Text.NUMBER_CHANGE_STAGE_OPEN_MANYU_DIALOG_ADD_TEXT(2), "※2可获得强化灵玛纽100岁、强化灵玛纽20岁×2<br>");
  assert.equal(p5Text.NUMBER_CHANGE_STAGE_OPEN_MANYU_DIALOG_ADD_TEXT("初級"), "※初級可获得强化灵玛纽100岁、强化灵玛纽20岁×2<br>");
  assert.equal(p5Text.NUMBER_CHANGE_STAGE_OPEN_MANYU_DIALOG_ADD_TEXT("1"), "※1可获得强化灵玛纽100岁、强化灵玛纽20岁×2<br>");
  assert.equal(p5Text.NUMBER_CHANGE_STAGE_OPEN_MANYU_DIALOG_ADD_TEXT("2"), "※2可获得强化灵玛纽100岁、强化灵玛纽20岁×2<br>");
  assert.equal(p5Text.NUMBER_CHANGE_STAGE_OPEN_MANYU_DIALOG_ADD_TEXT(""), "※可获得强化灵玛纽100岁、强化灵玛纽20岁×2<br>");
  assert.equal(p5Text.NUMBER_CHANGE_STAGE_OPEN_OKT_DIALOG_ADD_TEXT("2"), "※2可获得装备强化灵（金）及装备强化灵（铜）×2<br>");

  // Stage 10: duplicate-source "あと{0}回" requires explicit context; no-context stays original.
  const countRaw = p5Util.substitute(p5Text.EXCHANGE_FORMAT_COUNT, "3");
  assert.equal(countRaw, "あと3回");
  assert.equal(ns.api.transform(countRaw), "剩余 3 次");
  assert.equal(new MockExchangeData(5, 2).exchangeNumberOfTimesLimitedString, "剩余3次");
  assert.equal(new MockBreedLayer().update(5), "还需5次");

  // Stage 10: migrated 16 standard templates, typed arguments, protection & edge cases.
  assert.equal(p5Util.substitute(p5Text.USE_STAMINA_RECOVER_ITEM_CHARGE_MONEY, "   1", " 100"), "消耗    1 个华灵石，恢复  100 点体力");
  assert.equal(p5Util.substitute(p5Text.USE_STAMINA_RECOVER_ITEM_CHARGE_MONEY, "   0", "   0"), "消耗    0 个华灵石，恢复    0 点体力");
  assert.equal(p5Util.substitute(p5Text.USE_STAMINA_RECOVER_ITEM_HALF_ITEM, "  2", " 120"), "消耗   2 个体力回复蜜，恢复  120 点体力");
  assert.equal(p5Util.substitute(p5Text.SHOP_BREAKDOWN_MESSAGE, "500", "250"), "（付费 500个+免费 250个）");
  assert.equal(p5Util.substitute(p5Text.SHOP_BREAKDOWN_MESSAGE, 0, 0), "（付费 0个+免费 0个）");
  const eqSide = p5Util.substitute(p5Text.EQUIPMENT_REFINE_SIDE_MATERIAL_DESCRIPTION, "力の指輪", "5");
  assert.equal(eqSide, "力量戒指或其+1～+10\n任选一种需要5个");
  assert.equal(ns.api.transform(eqSide), eqSide);
  const eqSideWithWarn = ns.api.transform(eqSide + "\n\n" + p5Text.EQUIPMENT_REFINE_SIDE_MATERIAL_WARNING);
  assert.equal(eqSideWithWarn, "力量戒指或其+1～+10\n任选一种需要5个\n\n※可精炼的装备需满足：\n・Lv.1\n・未锁定\n・未装备");
  const uncuratedEquip = "未収録の専用耳飾り";
  ns.api.otherEntityText.add(uncuratedEquip);
  assert.equal(p5Util.substitute(p5Text.EQUIPMENT_REFINE_SIDE_MATERIAL_DESCRIPTION, uncuratedEquip, "3"), "未収録の専用耳飾り或其+1～+10\n任选一种需要3个");
  ns.api.otherEntityText.delete(uncuratedEquip);
  assert.equal(p5Util.substitute(p5Text.CHARACTER_REFINE_ITEM_DESCRIPTION_EVOLUTION_100, "斬属性"), "进化合成专用，\n斩属性、★4以上需要");
  assert.equal(p5Util.substitute(p5Text.CHARACTER_REFINE_ITEM_DESCRIPTION_EVOLUTION_20, "打属性"), "进化合成专用，\n打属性、★5以下需要");
  assert.equal(p5Util.substitute(p5Text.CHARACTER_REFINE_ITEM_DESCRIPTION_EVOLUTION_5, "魔属性"), "进化合成专用，\n魔属性、★3以下需要");
  assert.equal(p5Util.substitute(p5Text.EXCHANGE_FORMAT_NEED_ITEM, "100"), "所需数量:100");
  assert.equal(p5Util.substitute(p5Text.EXCHANGE_FORMAT_TIME_LIMIT, "無期限"), "兑换期限:无期限");
  assert.equal(p5Util.substitute(p5Text.EXCHANGE_FORMAT_TIME_LIMIT, "2026/12/31 23:59:59まで"), "兑换期限:2026/12/31 23:59:59截止");
  assert.equal(p5Util.substitute(p5Text.EXCHANGE_FORMAT_TIME_LIMIT, "12/31 23:59まで"), "兑换期限:12/31 23:59截止");
  assert.equal(p5Util.substitute(p5Text.EXCHANGE_FORMAT_TIME_LIMIT, "12/31まで"), "兑换期限:12/31截止");
  assert.equal(p5Util.substitute(p5Text.EXCHANGE_FORMAT_TIME_LIMIT, "12/31メンテナンスまで"), "兑换期限:截至12/31维护前");
  assert.equal(p5Util.substitute(p5Text.EXCHANGE_FORMAT_TIME_LIMIT, ""), "兑换期限:");
  assert.equal(p5Util.substitute(p5Text.EXCHANGE_FORMAT_POSSESSION_POINT, "生命の結晶", "1234"), "持有 生命结晶:1234");
  assert.equal(p5Util.substitute(p5Text.ITEM_AMOUNT, "99"), "持有量　99");
  assert.equal(p5Util.substitute(p5Text.ITEM_AMOUNT, 0), "持有量　0");
  assert.equal(p5Util.substitute(p5Text.ITEM_AMOUNT, ""), "持有量　");
  assert.equal(p5Util.substitute(p5Text.ITEM_AMOUNT, null), "持有量　null");
  assert.equal(p5Util.substitute(p5Text.SUGOROKU_ITEM_COST, "20"), "1次消耗 20");
  assert.equal(p5Util.substitute(p5Text.NAZUPON_DICE_CONTINUE_PRESENT_ITEM_TEXT, "1", "精霊の毛玉", "精霊の毛玉"), "荠菜扭蛋连续抽出1，\n特此送上「精灵毛球」！\n使用精灵毛球继续前进吧！");
  assert.equal(p5Util.substitute(p5Text.NAZUPON_DICE_CONTINUE_PRESENT_ITEM_TEXT.replace("ナズポン", "パディポン"), "1", "精霊の毛玉", "精霊の毛玉"), "パディポン连续抽出1，\n特此送上「精灵毛球」！\n使用精灵毛球继续前进吧！");
  assert.equal(p5Util.substitute(p5Text.BREED_GARDEN_ITEM_TEXT, "5/11"), "预计于5/11维护结束后发放。");
  assert.equal(p5Util.substitute(p5Text.BOX_GACHA_REWARD_CAUTION_TEXT, "3"), "※关闭内容预览后，将设定为奖池3");
  assert.equal(p5Util.substitute(p5Text.TURN_ITEM_NUM_TEXT, "50"), "50个");
  assert.equal(p5Util.substitute("未知のテンプレート{0}", "華霊石"), "未知のテンプレート華霊石");
  assert.equal(p5Util.substitute(p5Text.LOGIN_BONUS_CONTINUE, "団長{0}$&$1華霊石", "7"), "団長{0}$&$1華霊石团长！\n这是连续登录7天的奖励♪");
  assert.equal(p5Util.substitute(p5Text.KNIGHT_PARTY_AUTO_EDIT_MESSAGE, "華霊石{1}$&隊", "10000", "20000"), "已更改華霊石{1}$&隊\n综合战力 10000⇒20000");

  // Repeated parameter + empty parameter safety.
  assert.equal(p5Util.substitute(p5Text.USER_RETRY_ITEMPACK_PAYMENT_ITEM, "初心者パック"), "购买新手礼包的处理未正常结束，\n已补发您购买的新手礼包。");
  assert.equal(p5Util.substitute(p5Text.USER_RETRY_ITEMPACK_PAYMENT_ITEM, ""), "购买的处理未正常结束，\n已补发您购买的。");

  // Newly covered live static templates.
  assert.equal(p5Util.substitute(p5Text.USER_RESTORE_PAYMENT_ITEM_BUY, "30", "30"), "购买华灵石（付费）30个的处理未正常结束，\n已补发您购买的华灵石（付费）30个。");
  assert.equal(p5Util.substitute(p5Text.USER_RESTORE_PAYMENT_ITEM_FREE, "10", "10"), "购买华灵石（免费）10个的处理未正常结束，\n已补发您购买的华灵石（免费）10个。");
  const monthlyCount = p5Util.substitute(p5Text.MONTHLY_LOGIN_BONUS_REPLENISHMENT_COUNT, "3", "100", "80");
  assert.equal(monthlyCount, "本月剩余3次\n\n\n\n\n\n华灵石持有量<font color='#ff0000'> 100 </font> → <font color='#ff0000'> 80 </font>");
  assert.ok(ns.api.sameTags(monthlyCount, p5Text.MONTHLY_LOGIN_BONUS_REPLENISHMENT_COUNT));
  const monthlyCombined = ns.api.translateRichSource("補充する累積日数を選択してください\r\n" + monthlyCount);
  assert.ok(monthlyCombined.startsWith("请选择要补签的天数\n本月剩余3次"), monthlyCombined);
  assert.ok(monthlyCombined.includes("<font color='#ff0000'> 100 </font> → <font color='#ff0000'> 80 </font>"), monthlyCombined);

  const countryStage = p5Util.substitute(p5Text.RESTRICTIONS_COUNTRY_STAGE_TEXT, "ff6699", "ブロッサムヒル");
  assert.equal(countryStage, "<FONT SIZE=\"18\" COLOR=\"#ff6699\" >茂盛之丘所属</FONT><FONT COLOR=\"#ffffff\">的花骑士</FONT><FONT COLOR=\"#ff4040\" >攻击力提升</FONT>\n<FONT COLOR=\"#ffffff\">可获得与己方编队内人数相同的</FONT><FONT COLOR=\"#40ff40\" >羁绊水晶</FONT><FONT COLOR=\"#ffffff\">！</FONT>");
  assert.ok(ns.api.sameTags(countryStage, p5Text.RESTRICTIONS_COUNTRY_STAGE_TEXT.replace("{0}", "ff6699")));

  // Newly covered & completed live dynamic templates.
  const friendFinish = p5Text.MISSION_FINISH_MESSAGE_FRIEND("未収録ミッション");
  assert.ok(friendFinish.includes("『未収録ミッション』已完成<br>恭喜<br>"), friendFinish);
  assert.ok(friendFinish.includes("COLOR=\"#ff0000\" >战友人数上限已增加1个<br /></FONT>其他奖励请前往礼物箱领取"), friendFinish);
  const friendFinishEmpty = p5Text.MISSION_FINISH_MESSAGE_FRIEND("");
  assert.ok(friendFinishEmpty.includes("『』已完成<br>恭喜"), friendFinishEmpty);
  const friendFinishNumbered = p5Text.MISSION_FINISH_MESSAGE_FRIEND("害虫討伐要請 1/4");
  assert.ok(friendFinishNumbered.includes("『害虫讨伐委托 1/4』已完成<br>恭喜<br>"), friendFinishNumbered);

  const encounterConfirm = p5Text.EVENT_PAGE_CONFIRM_OPEN_ENCOUNTER_STAGE_MESSAGE("華霊石", 2, 100, "レイドボス");
  assert.equal(encounterConfirm, "消耗华灵石 2\n要召唤突袭首领吗？\n华灵石　持有量 100 → 98");
  const highRankConfirm = p5Text.EVENT_PAGE_CONFIRM_SUMMON_HIGH_RANK_RAID_MESSAGE("華霊石", 2, 100, "レイドボス");
  assert.ok(highRankConfirm.includes("这个突袭首领非常强大！"), highRankConfirm);
  assert.ok(highRankConfirm.includes("消耗华灵石 2\n要召唤突袭首领吗？\n华灵石　持有量 100 → 98"), highRankConfirm);

  const raidPoint = p5Text.NUMBER_CHANGE_RAID_POINT_SELECT_DIALOG(6, 4);
  assert.ok(raidPoint.includes("消耗突袭点数「<FONT"), raidPoint);
  assert.ok(raidPoint.includes("突袭点数 6 → <FONT"), raidPoint);
  assert.ok(raidPoint.includes("※1次最多消耗6点<br>"), raidPoint);
  assert.ok(raidPoint.includes("※可获得与消耗点数相应倍率的奖励<br>※消耗点数不影响攻击倍率"), raidPoint);

  // Combined MOVIE_WARNING entry.
  assert.equal(ns.api.transform("ムービーをスキップしますか？"), "是否要跳过影片？");
  const movieWarning = "ムービーを再生しますか？\n通信環境によっては読み込みに時間がかかる場合があります。\n※データ量があるため、Wi-Fi接続時に再生されることを推奨します";
  assert.equal(ns.api.transform(movieWarning), "要播放影片吗？\n加载时间因网络环境而异。\n※数据量较大，建议连接 Wi-Fi 后播放。");

  // Stage 11: World Flower Power formula strictness, trailing newline preservation, and head/tail entity protection.
  assert.equal(
    ns.api.transform("[自身]攻撃属性追加：知徳の力  攻:+0%  防:+0%\n[ブロッサムヒル]の花騎士が装備したときのみ[知徳の力]が発動する"),
    "[自身]追加攻击属性：知德之力  攻:+0%  防:+0%\n仅由[茂盛之丘]的花骑士装备时发动[知德之力]"
  );
  assert.equal(
    ns.api.transform("   [自身]攻撃属性追加：雪原の力  HP:+2%  攻撃力:+2%  防御力:+3%\n[ウィンターローズ]の花騎士が装備したときのみ[雪原の力]が発動する\n"),
    "\u2002\u2002\u2002[自身]追加攻击属性：雪原之力  HP:+2%  攻击力:+2%  防御力:+3%\n仅由[冬之蔷薇]的花骑士装备时发动[雪原之力]\n"
  );
  assert.equal(
    ns.api.transform("[自身]攻撃属性追加：風谷の力\nベルガモットバレー所属の花騎士が装備した時、\nHP+20%  攻撃力+5%  防御力+10%\n"),
    "[自身]追加攻击属性：风谷之力\n由香柠檬谷的花骑士装备时，\nHP+20%  攻击力+5%  防御力+10%\n"
  );
  assert.equal(ns.api.transform("\u3000 [自身]攻撃属性追加：深い森の力"), "\u3000 [自身]追加攻击属性：深林之力");
  const uncuratedEquipDesc = "戦闘中、自身の属性と同じパーティメンバーの攻撃力と防御力が2%上昇\n※未収録花騎士のみ装備可";
  ns.api.otherEntityText.add(uncuratedEquipDesc);
  const wfpBlock = "   [自身]攻撃属性追加：常夏の力  HP:+20%  攻撃力:+5%  防御力:+10%\n[バナナオーシャン]の花騎士が装備したときのみ[常夏の力]が発動する\n";
  assert.equal(ns.api.transform(wfpBlock + uncuratedEquipDesc), wfpBlock + uncuratedEquipDesc);
  assert.equal(ns.api.transform(uncuratedEquipDesc + "\n" + wfpBlock), uncuratedEquipDesc + "\n" + wfpBlock);
  ns.api.otherEntityText.delete(uncuratedEquipDesc);
  const ordinaryEnchantDesc = "[自身]ターン経過に応じ、攻撃力上昇:10%(10ターンで最大)";
  ns.api.otherEntityText.add(ordinaryEnchantDesc);
  const ordinaryWfpInput = "   [自身]攻撃属性追加：深い森の力  攻撃力:+1%  防御力:+1%\n[リリィウッド]の花騎士が装備したときのみ[深い森の力]が発動する\n" + ordinaryEnchantDesc;
  const ordinaryWfpOut = ns.api.transform(ordinaryWfpInput);
  assert.ok(ordinaryWfpOut.startsWith("\u2002\u2002\u2002[自身]追加攻击属性：深林之力  攻击力:+1%  防御力:+1%\n仅由[百合树]的花骑士装备时发动[深林之力]\n"), ordinaryWfpOut);
  assert.ok(!ordinaryWfpOut.includes("ターン経過に応じ"), ordinaryWfpOut);
  ns.api.otherEntityText.delete(ordinaryEnchantDesc);
  for (const invalidPower of [
    "   [自身]攻撃属性追加：雪原の力  魔力:+5%  防御力:+10%\n[ウィンターローズ]の花騎士が装備したときのみ[雪原の力]が発動する\n",
    "   [自身]攻撃属性追加：雪原の力  防:+5%  攻:+10%\n[ウィンターローズ]の花騎士が装備したときのみ[雪原の力]が発動する\n",
    "   [自身]攻撃属性追加：雪原の力  HP:+5%  HP:+10%\n[ウィンターローズ]の花騎士が装備したときのみ[雪原の力]が発動する\n",
    "   [自身]攻撃属性追加：雪原の力  攻:+5%  防:+10%\n[リリィウッド]の花騎士が装備したときのみ[雪原の力]が発動する\n",
    "   [自身]攻撃属性追加：未知の力  攻:+1%  防:+1%\n[ウィンターローズ]の花騎士が装備したときのみ[未知の力]が発動する\n",
    "イベント案内：[自身]攻撃属性追加：雪原の力  攻:+1%  防:+1%\n※詳細はヘルプをご確認ください",
    "   [自身]攻撃属性追加：雪原の力  攻:+1%  防:+1%\n通常説明文テスト",
    "[自身]攻撃属性追加：風谷の力\nリリィウッド所属の花騎士が装備した時、\nHP+20%  攻撃力+5%  防御力+10%\n",
  ]) {
    assert.equal(ns.api.transform(invalidPower), invalidPower);
  }

  // Stage 12A: Unified exclusive equipment effects, ※ restrictions, ownership protection, and truncation restoration.
  assert.equal(
    ns.api.translateEquipmentDescription("戦闘中、自身の属性と同じパーティメンバーの攻撃力と防御力が2%上昇※オナモミのみ装備可※異なる衣装のオナモミには装備できません※装備合成の素材として選択不可"),
    "战斗中，与自身同属性的队伍成员攻击力和防御力提升2%\n※仅苍耳可装备\n※其他版本的苍耳无法装备\n※不可作为装备合成材料"
  );
  assert.equal(
    ns.api.translateEquipmentDescription("戦闘中、自身の属性と同じパーティーメンバーの攻撃力と防御力が2%上昇\n※アブラナ(式典の礼装)のみ装備可\n※異なる衣装のアブラナには装備できません\n※装備合成の素材として選択不可"),
    "战斗中，与自身同属性的队伍成员攻击力和防御力提升2%\n※仅油菜(典礼礼服)可装备\n※其他版本的油菜无法装备\n※不可作为装备合成材料"
  );
  assert.equal(
    ns.api.translateEquipmentDescription("※全ての衣装のアプリコットのみ装備可※装備合成の素材として選択不可"),
    "※杏的各服装版本均可装备\n※不可作为装备合成材料"
  );
  assert.equal(
    ns.api.translateEquipmentDescription("※アルカのみ装備可　※異なる衣装のアルカには装備できません　※装備合成の素材として選択不可"),
    "※仅阿尔卡可装备\n※其他版本的阿尔卡无法装备\n※不可作为装备合成材料"
  );
  assert.equal(
    ns.api.translateEquipmentDescription("戦闘中、自身の攻撃力に、防御力の7%を追加する ※防御力アップアビリティの効果も影響する※全ての衣装のカトレアにのみ装備可※装備合成の素材として選択不可"),
    "战斗中，将自身防御力的7%加到攻击力上\n※计入防御力提升能力的效果\n※卡特兰的各服装版本均可装备\n※不可作为装备合成材料"
  );
  assert.equal(
    ns.api.translateEquipmentDescription("※ネリネ、ウメのみ装備可※装備合成の素材として選択不可"),
    "※仅娜丽花、梅花可装备\n※不可作为装备合成材料"
  );
  // Untranslated exclusive equipment must NEVER half-translate (even without otherEntityText).
  for (const untranslated of [
    "戦闘中、自身の属性と同じパーティメンバーの攻撃力と防御力が2%上昇\n※未収録花騎士のみ装備可\n※装備合成の素材として選択不可",
    "※ネリネ、未収録花騎士のみ装備可※装備合成の素材として選択不可",
    "※全ての衣装の未収録花騎士にのみ装備可※装備合成の素材として選択不可",
    "戦闘中、自身の攻撃力と防御力が5%上昇※ウメのみ装備可※未知の注記テスト",
  ]) {
    assert.equal(ns.api.translateEquipmentDescription(untranslated), undefined);
    assert.equal(ns.api.transform(untranslated), untranslated);
  }
  // Ordinary event ring 欲と渇望の指輪 (392166 / 1392166) name & descriptions.
  assert.equal(ns.api.transform("欲と渇望の指輪"), "欲望与渴求戒指");
  assert.equal(
    ns.api.transform("[自身]吸収付与:20%(1回のスキル発動で最大HPの半分まで回復可能)"),
    "[自身]赋予吸收:20%(1次技能发动最多回复最大HP的一半)"
  );
  assert.equal(
    ns.api.transform("[5人]吸収付与:25%(1回のスキル発動で最大HPの半分まで回復可能)"),
    "[5人]赋予吸收:25%(1次技能发动最多回复最大HP的一半)"
  );
  // Evolution preview truncation restoration for wrapped descriptions & WFP-appended setAfterEquipment.
  {
    class EvolutionAfterPreview {
      setBase() {}
      setAfterEquipment() {
        const after = context.root.masterdata.MasterData.Instance.MasterItemList.GetEquipItemData(this._baseEquip.thisMasterItemData.EvolveEquipmentId);
        const text = after.MasterEquipDescription;
        // Simulate calcWordWrap inserting a line break inside the truncated description plus WFP suffix.
        const cut = text.slice(0, text.indexOf("※"));
        this.afterField.text = cut.slice(0, 12) + "\n" + cut.slice(12) + (after.WorldFlowerPowerType > 0 ? "\n" + wfpBlock : "");
      }
    }
    ns.api.installEquipmentStatusPanel({
      consts: { components: { equip_evolution_item: { EquipText: "text", EquipName: "name" } } },
      scenes: { SceneEquipmentEvolutionDialog: EvolutionAfterPreview },
      masterdata: context.root.masterdata,
    });
    const fullRing = "[5人]吸収付与:25%(1回のスキル発動で最大HPの半分まで回復可能)";
    const origItems = context.root.masterdata.MasterData.Instance.MasterItemList;
    try {
      const mockItems = {
        ...origItems,
        GetEquipItemData: (id) => id === 510442 ? {
          MasterEquipDescription: fullRing,
          MasterEquipExclusiveValue: [NaN],
          WorldFlowerPowerType: 2,
        } : {
          MasterEquipDescription: fullRing,
          MasterEquipExclusiveValue: [999999],
          WorldFlowerPowerType: 2,
        },
      };
      context.root.masterdata.MasterData.Instance.MasterItemList = mockItems;
      const p = new EvolutionAfterPreview();
      p.afterField = new PixiText("");
      p._afterFlame = { getText: key => key === "text" ? p.afterField : undefined };
      p._baseEquip = { thisMasterItemData: { EvolveEquipmentId: 510442 } };
      p.setAfterEquipment();
      assert.equal(p.afterField.text, fullRing + "\n" + wfpBlock);
      // Untranslated exclusive equipment must NOT be restored.
      p._baseEquip = { thisMasterItemData: { EvolveEquipmentId: 999999 } };
      p.setAfterEquipment();
      assert.ok(!p.afterField.text.startsWith(fullRing), p.afterField.text);
    } finally {
      context.root.masterdata.MasterData.Instance.MasterItemList = origItems;
    }
  }
  // MasterData ownership protection: untranslated exclusive item whose name contains a curated substring ("ベル") stays protected.
  {
    const origItems = context.root.masterdata.MasterData.Instance.MasterItemList;
    const bellTrapDesc = "戦闘中、自身の属性と同じパーティメンバーの攻撃力と防御力が2%上昇※サンダーソニアのみ装備可※異なる衣装のサンダーソニアには装備できません※装備合成の素材として選択不可";
    const bellTrapSplit = bellTrapDesc.replace(/※/gu, "\n※");
    try {
      context.root.masterdata.MasterData.Instance.MasterItemList = {
        ...origItems,
        DataList: [
          ...(origItems.DataList ?? []),
          { iMasterItemID: 380074, strName: "福音のベル", Description: "", MasterEquipDescription: bellTrapDesc, MasterEquipExclusiveValue: [999181] },
        ],
      };
      ns.api.refreshMasterData(context.root);
      assert.equal(ns.api.transform(bellTrapDesc), bellTrapDesc);
      assert.equal(ns.api.transform(bellTrapSplit), bellTrapSplit);
    } finally {
      context.root.masterdata.MasterData.Instance.MasterItemList = origItems;
      ns.api.refreshMasterData(context.root);
    }
  }

  // Stage 12B: Unified battle skill templates (description(false/true), integer & decimal multipliers, compound, custom strExplanation, continuous green highlight, untranslated protection).
  for (const [jp, expected] of [
    ["敵単体に3倍のダメージを与える", "对敌方单体造成3倍伤害"],
    ["敵単体に2.4倍のダメージを与える", "对敌方单体造成2.4倍伤害"],
    ["敵単体に2.5倍のダメージを与え、HPを吸収する", "对敌方单体造成2.5倍伤害，并吸收HP"],
    ["敵単体に3.2倍のダメージを与え、HPを大吸収する", "对敌方单体造成3.2倍伤害，并吸收大量HP"],
    ["敵全体に2.8倍のダメージを与える", "对敌方全体造成2.8倍伤害"],
    ["敵に3回1.8倍のダメージを与える", "对敌方发动3次攻击，每次造成1.8倍伤害"],
    ["敵2体に3.8倍のダメージを与える", "对2名敌人造成3.8倍伤害"],
    ["現在好感度に応じ敵単体に3.6～4.3倍のダメージを与える", "根据当前好感度，对敌方单体造成3.6～4.3倍伤害"],
    ["敵に2回1.4倍のダメージを与えた後、敵全体に2.2倍のダメージを与える", "对敌方发动2次攻击，每次造成1.4倍伤害，随后对敌方全体造成2.2倍伤害"],
    ["敵全体に、敵が残り1体の場合4.7倍、2体の場合2.8倍、3体の場合2.2倍のダメージを与える", "对敌方全体造成伤害，剩余1名敌人时为4.7倍、2名时为2.8倍、3名时为2.2倍"],
    ["敵単体に4.3倍のダメージを与える。※このスキルは敵の防御力を無視する", "对敌方单体造成4.3倍伤害。 ※此技能无视敌方防御力"],
    ["敵全体に2.8倍のダメージを与える ※このスキルは敵の回避を無効化する", "对敌方全体造成2.8倍伤害 ※此技能使敌方回避无效化"],
    ["敵単体に4.2倍のダメージを与え、味方の体力を少量回復する（PTの総HPの25%分まで回復可能）", "对敌方单体造成4.2倍伤害，并为己方少量回复HP（最多回复队伍总HP的25%）"],
    ["敵単体に5.4倍のダメージを与える　※変身中は『ラディエイトソーラ・ボルト』となり、敵に3回2.4倍のダメージを与える","对敌方单体造成5.4倍伤害\n※变身期间变为『耀阳·光矢』，对敌人造成3次2.4倍伤害"],
    ["敵単体に5.6倍のダメージを与える　※変身中は『ラディエイトソーラ・ボルト』となり、敵に3回2.6倍のダメージを与える","对敌方单体造成5.6倍伤害\n※变身期间变为『耀阳·光矢』，对敌人造成3次2.6倍伤害"],
    ["敵全体に2.8倍のダメージを与える　※変身中は『アステル・オブ・アイテル』となり、敵全体に3.4倍のダメージを与える", "对敌方全体造成2.8倍伤害\n※变身期间变为『以太之星』，对敌方全体造成3.4倍伤害"],
  ]) {
    assert.equal(ns.api.translateBattleSkillDescription(jp), expected);
  }
  // Continuous green highlighting in makeHTMLTextColor for standard & compound battle skills.
  {
    const prevActive = ns.state.activeSkill;
    ns.state.activeSkill = { bounds: [590, 20, true], whale: false };
    try {
      const singleHtml = context.root.util.StringUtil.makeHTMLTextColor("敵単体に2.4倍のダメージを与える", /[0-9]+/gu, 16);
      assert.ok(singleHtml.includes(">敌方单体<") && singleHtml.includes(">2.4倍<"), singleHtml);
      const multiHtml = context.root.util.StringUtil.makeHTMLTextColor("敵に3回1.8倍のダメージを与える", /[0-9]+/gu, 16);
      assert.ok(multiHtml.includes(">3次<") && multiHtml.includes(">1.8倍<") && !multiHtml.includes("每<"), multiHtml);
      const remainHtml = context.root.util.StringUtil.makeHTMLTextColor("敵2体に、敵が残り1体の場合4.7倍、2体の場合2.8倍、3体の場合2.2倍のダメージを与える", /[0-9]+/gu, 16);
      assert.ok(remainHtml.includes(">2名<") && remainHtml.includes(">1名<") && remainHtml.includes(">4.7倍<"), remainHtml);
    } finally {
      ns.state.activeSkill = prevActive;
    }
  }
  // Untranslated character battle skills must stay Japanese in BOTH translateBattleSkillDescription and transform.
  {
    const uncuratedSkill = "敵に3回1.13倍のダメージを与える";
    ns.api.battleSkillDescriptions.add(uncuratedSkill);
    try {
      assert.equal(ns.api.translateBattleSkillDescription(uncuratedSkill), undefined);
      assert.equal(ns.api.transform(uncuratedSkill), uncuratedSkill);
    } finally {
      ns.api.battleSkillDescriptions.delete(uncuratedSkill);
    }
  }
  // Raw {1} template placeholder is NOT matched by battleSkills.patterns; scopedEntries.battleSkill stays scoped.
  assert.equal(ns.api.translatePattern("敵単体に{1}倍のダメージを与える", ns.state.catalog.ui.compiledBattleSkillPatterns), undefined);
  assert.equal(ns.api.translateBattleSkillDescription("無効化"), "无效化");

  // Stage 13B defense-in-depth: WFP + untranslated restriction stays untouched even without otherEntityText.
  assert.equal(ns.api.transform(wfpBlock + uncuratedEquipDesc), wfpBlock + uncuratedEquipDesc);
  assert.equal(ns.api.transform(uncuratedEquipDesc + "\n" + wfpBlock), uncuratedEquipDesc + "\n" + wfpBlock);
}

// Stage 15: cache-eviction / stale-message redraw parity + world-search vs pack description consistency.
{
  const s15Text = {
    STORAGE_CHARA_MATERIAL_DIALOG_SELL_NUMBERCHANGE_HTML5: '<FONT SIZE="20"></FONT>' + layoutPrefix + plainFont
      + "{0}を" + red + " {1} </font>個 売却しますか？<br><br><br><br><br> {2} 所持数 　{3} -> " + red + "{4}</font></P></TEXTFORMAT>",
    GIFT_REFINE_EXCHANGE_DIALOG_MESSAGE_HTML5: '<FONT SIZE="20">　<br /></FONT>' + layoutPrefix + plainFont
      + "{0}を {1} 使用して<br>{2}を {3} 精製しますか？<br><br><br><br><br><br>{4}所持数 {5} -> {6}</P></TEXTFORMAT>",
    EQUIPMENT_REFINE_EXCHANGE_WARNING_MATERIAL: red + "※+8以上の装備が含まれています</font>",
    EQUIPMENT_REFINE_EXCHANGE_DIALOG_MESSAGE: layoutPrefix + plainFont.replace('SIZE="20"', 'SIZE="16"')
      + "{0}を {1} 使用して、{2}を {3} 精製しますか？<br>{4}に精製した装備はうしなわれます<br>{5}"
      + '<br><font size="14">※1度に大量の精製を行うと、完了まで時間がかかる場合があります    </font>'
      + "<br><br><br><br><br>{6}所持数 {7} -> {8}</P></TEXTFORMAT>",
    EXCHANGE_MESSAGE_CONFIRM2: '<FONT SIZE="20">　<br /></FONT>' + layoutPrefix + plainFont
      + "{0}を{1}消費して<br>{2}を {3} 交換しますか？<br><br><br><br>{4}所持数 {5} -> {6}</P></TEXTFORMAT>",
    EXCHANGE_MESSAGE_EXCHANGE_COMPLETE2: '<FONT SIZE="20">　<br /></FONT><TEXTFORMAT LEFTMARGIN="5" RIGHTMARGIN="5" LEADING="4" EMBEDFONTS="0">'
      + '<FONT SIZE="20" LETTERSPACING="0" KERNING="0" EMBEDFONTS="0">{0}を{1}交換しました<br>プレゼントボックスよりお受け取りください</P></TEXTFORMAT>',
  };
  const s15Util = { substitute: (s, ...a) => s.replace(/\{(\d+)\}/gu, (_, i) => a[i]) };
  ns.api.installRichItemMessages(s15Util, s15Text);
  const cases = [
    s15Util.substitute(s15Text.EXCHANGE_MESSAGE_CONFIRM2, "華霊石", red + "200</font>", "ヒャクニチソウ(不在の友を思う水着)", red + "2</font>", "華霊石", "300", red + "100</font>"),
    s15Util.substitute(s15Text.EXCHANGE_MESSAGE_CONFIRM2, "華霊石", red + "200</font>", "オモイデ種×100個", red + "2</font>", "華霊石", "300", red + "100</font>"),
    s15Util.substitute(s15Text.EXCHANGE_MESSAGE_CONFIRM2, "華霊石", red + "200</font>", "未収録の友を思うテスト装備", red + "2</font>", "華霊石", "300", red + "100</font>"),
    s15Util.substitute(s15Text.EXCHANGE_MESSAGE_EXCHANGE_COMPLETE2, "ヒャクニチソウ(不在の友を思う水着)", red + "2</font>"),
    s15Util.substitute(s15Text.STORAGE_CHARA_MATERIAL_DIALOG_SELL_NUMBERCHANGE_HTML5, "首飾りオキタエール(銀)", "1", "首飾りオキタエール(銀)", "346", "345"),
    s15Util.substitute(s15Text.GIFT_REFINE_EXCHANGE_DIALOG_MESSAGE_HTML5, "首飾りオキタエール(銀)", red + "5</font>", "ヒャクニチソウ(不在の友を思う水着)", red + "1</font>", "首飾りオキタエール(銀)", "17", red + "12</font>"),
    s15Util.substitute(s15Text.EQUIPMENT_REFINE_EXCHANGE_DIALOG_MESSAGE, "盾の首飾り", red + "4</font>", "華霊石", red + "1</font>", "華霊石", s15Text.EQUIPMENT_REFINE_EXCHANGE_WARNING_MATERIAL, "盾の首飾り", "12", red + "8</font>"),
  ];
  const initial = cases.map(msg => ns.api.translateRichSource(msg));
  // Flood the 32-entry cache with 40 distinct messages to guarantee complete eviction.
  for (let i = 0; i < 40; i++) {
    s15Util.substitute(s15Text.EXCHANGE_MESSAGE_CONFIRM2, "華霊石", red + (i + 1) + "</font>", "華霊石", red + (i + 1) + "</font>", "華霊石", "999", red + (998 - i) + "</font>");
  }
  cases.forEach((msg, idx) => {
    const redrawn = ns.api.translateRichSource(msg);
    assert.equal(redrawn, initial[idx], `stale redraw mismatch at case ${idx}`);
  });
  assert.ok(initial[0].includes("兑换百日菊(思念远友的泳装) " + red + "2</font> 吗？"));
  assert.ok(initial[1].includes("兑换回忆种子×100 个 " + red + "2</font> 吗？"));
  assert.ok(initial[2].includes("兑换未収録の友を思うテスト装備 " + red + "2</font> 吗？"));
  assert.ok(initial[3].includes("已兑换百日菊(思念远友的泳装) " + red + "2</font>"));

  // World search result vs pack description consistency (604616/604761) while preserving untranslated items.
  for (const [src, exp] of [
    ["しゃけ\n庭園の模様替えをすることができます", "鲑鱼\n可重新布置庭园"],
    ["豚さん\n庭園の模様替えをすることができます", "小猪\n可重新布置庭园"],
  ]) {
    worldResult.setContent(src);
    packScene.itemPopup.setContent(src);
    assert.equal(worldResult.content.updateText(false), exp);
    assert.equal(packScene.itemPopup.content.updateText(false), exp);
  }
  worldResult.setContent("未収録の庭具テスト\n庭園の模様替えをすることができます");
  assert.equal(worldResult.content.updateText(false), "未収録の庭具テスト\n庭園の模様替えをすることができます");

  // Aquarium cruiser skill names in whale_cruiser_organize_list_item resolve via whaleEntries;
  // pure English DARTS・SHOOT stays verbatim and non-whale scope remains protected.
  const whaleSkillField = { nativeName: true, whale: true };
  assert.equal(ns.api.translateBattleSkillField("マンタ=レイ", whaleSkillField), "蝠鲼射线");
  assert.equal(ns.api.translateBattleSkillField("カジキャノン", whaleSkillField), "旗鱼炮");
  assert.equal(ns.api.translateBattleSkillField("ロブ・スターキャノン", whaleSkillField), "龙虾星炮");
  assert.equal(ns.api.translateBattleSkillField("アンコウラッシュ", whaleSkillField), "鮟鱇突袭");
  assert.equal(ns.api.translateBattleSkillField("DARTS・SHOOT", whaleSkillField), undefined);
  assert.equal(ns.api.translateWhaleText("DARTS・SHOOT"), "DARTS・SHOOT");
  assert.equal(ns.api.translateBattleSkillField("マンタ=レイ", { nativeName: true }), undefined);

  // SkinChangeIconBase reparents textArea from _layouter to _base; ensure Nazuna's skinNames resolve
  // and untranslated characters' skins stay verbatim instead of falling through to global entries.
  const prevSkinReady = ns.state.skinReady;
  const prevUntranslatedSkinIds = new Set(ns.api.untranslatedSkinIds);
  const nazunaOwner = { MasterCharacterID: { value: 107277271 }, Nickname: "団長補佐ナズナ" };
  const unknownOwner = { MasterCharacterID: { value: 999999991 }, Nickname: "未収録テスト花騎士" };
  const mockCharMap = new Map([
    [107277271, nazunaOwner],
    [999999991, unknownOwner],
  ]);
  class MockSkinFrame {
    constructor(ownerText, skinText, masterSkinData) {
      this.masterSkinData = masterSkinData;
      this._ownerField = new PixiText(ownerText);
      this._skinField = new PixiText(skinText);
      this._priceField = new PixiText("フラワーチケット×1");
      this._layout = {
        getText: (name) => ({ characterNameText: this._ownerField, skinNameText: this._skinField, itemNumText: this._priceField })[name] ?? null,
        getChildByName: () => null,
      };
    }
    onLoadCompleteLayout() {}
  }
  class MockSkinChangeIconBase {
    constructor(skinId, masterSkinData) {
      this._skinId = skinId;
      this._masterSkinData = masterSkinData;
      this._dressName = masterSkinData.dressName;
      this._baseSprite = { width: 280 };
      const children = new Map([["textArea", Object.assign(new PixiText(""), { name: "textArea" })]]);
      const baseChildren = new Map();
      this._base = {
        addChild(child) {
          children.delete(child.name);
          baseChildren.set(child.name, child);
        },
        getChildByName: (name) => baseChildren.get(name) ?? null,
      };
      this._layouter = { getText: (name) => children.get(name) ?? null };
      this._skinData = {
        getSkinIds: () => [this._skinId],
        getSkinCharaData: (id) => (id === this._skinId ? { masterSkinCharacterData: this._masterSkinData } : null),
      };
    }
    onLayouterCompleteAndImageComplete() {
      const field = this._layouter.getText("textArea");
      field.text = this._dressName || "通常";
      this._base.addChild(field);
    }
  }
  const skinMockGame = {
    consts: {
      components: {
        shop_skin_frame_big: { characterNameText: "characterNameText", skinNameText: "skinNameText", itemNumText: "itemNumText" },
        skin_change_icon_base: { textArea: "textArea" },
      },
    },
    scenedata: {
      SkinFrame: MockSkinFrame,
      SceneCharacterDetail: { SkinChangeIconBase: MockSkinChangeIconBase },
    },
    masterdata: {
      MasterData: { Instance: { MasterCharacterList: { Get: (id) => mockCharMap.get(id) } } },
    },
  };
  ns.api.installSkinShop(skinMockGame);
  ns.state.skinReady = true;
  ns.api.untranslatedSkinIds.add(999999001);
  try {
    for (const [dressName, expected] of [
      ["ハロウィン2018", "万圣节2018"],
      ["ハロウィン2019", "万圣节2019"],
      ["ハロウィン", "万圣节"],
    ]) {
      const icon = new MockSkinChangeIconBase(107277271, { ID: 107277271, CharacterID: 107277271, dressName });
      icon.onLayouterCompleteAndImageComplete();
      assert.equal(icon._layouter.getText("textArea"), null);
      assert.equal(icon._base.getChildByName("textArea").updateText(false), expected);
    }
    const untranslatedIcon = new MockSkinChangeIconBase(999999001, { ID: 999999001, CharacterID: 999999991, dressName: "ハロウィン" });
    untranslatedIcon.onLayouterCompleteAndImageComplete();
    assert.equal(untranslatedIcon._base.getChildByName("textArea").updateText(false), "ハロウィン");

    const nazunaFrame = new MockSkinFrame("ナズナ", "ハロウィン2018", { ID: 107277271, CharacterID: 107277271, dressName: "ハロウィン2018" });
    nazunaFrame.onLoadCompleteLayout();
    assert.equal(nazunaFrame._ownerField.updateText(false), "荠菜");
    assert.equal(nazunaFrame._skinField.updateText(false), "万圣节2018");
  } finally {
    ns.state.skinReady = prevSkinReady;
    ns.api.untranslatedSkinIds.clear();
    for (const id of prevUntranslatedSkinIds) ns.api.untranslatedSkinIds.add(id);
  }

  // Stage enemy names with Lv. prefix reuse insectBookName as fallback while keeping stageEnemy priority
  // and preventing bare insect names from leaking into global transform().
  assert.equal(Object.hasOwn(catalog.ui.scopedEntries.stageEnemy, "ヨワ虫"), false);
  assert.equal(ns.api.translateStageEnemy("Lv.80 ヨワ虫"), `Lv.80 ${catalog.ui.scopedEntries.insectBookName["ヨワ虫"]}`);
  assert.equal(ns.api.transform("Lv.80 ヨワ虫"), `Lv.80 ${catalog.ui.scopedEntries.insectBookName["ヨワ虫"]}`);
  assert.equal(ns.api.translateStageEnemy("Lv.120 斬トウムシ"), "Lv.120 斩首瓢虫");
  assert.equal(ns.api.translateStageEnemy("ヨワ虫"), "ヨワ虫");

  // Phase 3: Unified entity resolvers, curation consistency, and dedicated localizedEquipmentNames.
  {
    const sameDetail = (actual, expected) => assert.deepEqual({ ...actual }, expected);
    assert.equal(ns.api.resolveItemName("力の指輪"), "力量戒指");
    sameDetail(ns.api.resolveItemNameDetailed("力の指輪"), {
      text: "力量戒指", kind: "item", source: "materialEntries", matched: true,
    });
    assert.equal(ns.api.isCuratedMaterial("力の指輪"), true);
    assert.equal(ns.api.isCuratedItemName("力の指輪"), true);
    assert.equal(ns.api.isCuratedItemName("未収録のテストアイテム"), false);

    // Untranslated skin text blocks resolveItemName / isCuratedItemName while getItemTranslation preserves verbatim text.
    const blockedSkin = "テスト未収録スキン衣装";
    ns.api.untranslatedSkinText.add(ns.api.skinTextKey(blockedSkin));
    try {
      assert.equal(ns.api.resolveItemName(blockedSkin), undefined);
      sameDetail(ns.api.resolveItemNameDetailed(blockedSkin), {
        text: blockedSkin, kind: "skin", source: "untranslatedSkinText", matched: false, blocked: true,
      });
      assert.equal(ns.api.isCuratedItemName(blockedSkin), false);
      assert.equal(ns.api.getItemTranslation(blockedSkin), blockedSkin);
    } finally {
      ns.api.untranslatedSkinText.delete(ns.api.skinTextKey(blockedSkin));
    }

    // Character name resolver covers exactLabel, base, label+baseFallback, and entry modes.
    sameDetail(ns.api.resolveCharacterNameDetailed("クコ(イースター)", { mode: "exactLabel" }), {
      text: "枸杞(复活节)", kind: "character", source: "character.nameLabels", matched: true,
    });
    sameDetail(ns.api.resolveCharacterNameDetailed("クコ", { mode: "base" }), {
      text: "枸杞", kind: "character", source: "character.baseNameLabels", matched: true,
    });
    assert.equal(ns.api.resolveCharacterName("クコ(イースター)", { baseFallback: true }), "枸杞(复活节)");

    // Battle skill resolver handles whale skills, shared character skills, allowNone, and otherEntityText protection.
    sameDetail(ns.api.resolveBattleSkillNameDetailed("フラワーカノン"), {
      text: "花炮", kind: "battleSkill", source: "character.entries", matched: true,
    });
    sameDetail(ns.api.resolveBattleSkillNameDetailed("マンタ=レイ", { whale: true }), {
      text: "蝠鲼射线", kind: "battleSkill", source: "ui.whaleEntries", matched: true,
    });
    sameDetail(ns.api.resolveBattleSkillNameDetailed("なし", { allowNone: true }), {
      text: "无", kind: "battleSkill", source: "ui.entries", matched: true,
    });
    ns.api.otherEntityText.add("未収録キャラ専用スキル");
    try {
      assert.equal(ns.api.resolveBattleSkillName("未収録キャラ専用スキル"), undefined);
    } finally {
      ns.api.otherEntityText.delete("未収録キャラ専用スキル");
    }

    // Refresh masterdata with localized exclusive, untranslated exclusive, curated ordinary, and uncurated ordinary equipment.
    const prevEntityReady = ns.state.entityReady;
    const prevSkinReadyP3 = ns.state.skinReady;
    const prevSnapshot = ns.state.masterSnapshot;
    const prevOther = new Set(ns.api.otherEntityText);
    const prevCharText = new Set(ns.api.characterText);
    const prevCharNames = new Map(ns.api.characterNames);
    const prevEquipNames = new Set(ns.api.localizedEquipmentNames);
    const prevBattleDesc = new Set(ns.api.battleSkillDescriptions);
    const prevExclSources = new Set(ns.api.exclusivePresentSources);
    try {
      const kukoEasterChar = {
        MasterCharacterID: { value: 165613 },
        MasterCharacterBookID: 65613,
        Nickname: "クコ",
        dressName: "イースター",
        Rarity: 6,
        ItemID: 0,
        BattleSkillID: 0,
        BattleSkillID2: 0,
        BattleSkillID3: 0,
        getDressNameAndRealityText: () => "★6クコ(イースター)",
      };
      const itemsList = [
        { iMasterItemID: 900001, strName: "誠実なイースターの耳飾り", ItemCategoryID: 2, Description: "", MasterEquipDescription: "", MasterEquipExclusiveValue: [65613] },
        { iMasterItemID: 900002, strName: "未収録専用装備_P3", ItemCategoryID: 2, Description: "", MasterEquipDescription: "", MasterEquipExclusiveValue: [999998] },
        { iMasterItemID: 900003, strName: "力の指輪", ItemCategoryID: 2, Description: "", MasterEquipDescription: "", MasterEquipExclusiveValue: [Number.NaN] },
        { iMasterItemID: 900004, strName: "未収録普通の指輪_P3", ItemCategoryID: 2, Description: "", MasterEquipDescription: "", MasterEquipExclusiveValue: [Number.NaN] },
      ];
      const itemMap = new Map(itemsList.map((row) => [row.iMasterItemID, row]));
      const mockMaster = {
        MasterCharacterList: { DataList: [kukoEasterChar], Get: (id) => (id === 165613 ? kukoEasterChar : undefined) },
        MasterCharacterTextResourceList: { Get: () => undefined },
        MasterBattleSkillDataList: { Get: () => undefined },
        MasterItemList: { DataList: itemsList, Get: (id) => itemMap.get(id) },
      };
      const p3Game = {
        net: { constant: { Common: { ITEM_CATEGORY_ID_CHARACTER: 1, ITEM_CATEGORY_ID_EQUIPMENT: 2 } } },
        masterdata: { MasterData: { Instance: mockMaster } },
      };
      ns.state.masterSnapshot = undefined;
      ns.api.refreshMasterData(p3Game);

      assert.equal(ns.api.localizedEquipmentNames.has("誠実なイースターの耳飾り"), true);
      assert.equal(ns.api.localizedEquipmentNames.has("力の指輪"), true);
      assert.equal(ns.api.localizedEquipmentNames.has("未収録専用装備_P3"), false);
      assert.equal(ns.api.localizedEquipmentNames.has("未収録普通の指輪_P3"), false);
      assert.equal(ns.api.otherEntityText.has("未収録専用装備_P3"), true);
      assert.equal(ns.api.otherEntityText.has("未収録普通の指輪_P3"), true);

      sameDetail(ns.api.resolveEquipmentNameDetailed("誠実なイースターの耳飾り"), {
        text: "真诚复活节的耳饰", kind: "equipment", source: "localizedEquipmentNames", matched: true,
      });
      sameDetail(ns.api.resolveEquipmentNameDetailed("力の指輪"), {
        text: "力量戒指", kind: "equipment", source: "materialEntries", matched: true,
      });
      assert.equal(ns.api.resolveEquipmentName("未収録専用装備_P3"), undefined);
      assert.equal(ns.api.resolveEquipmentName("未収録普通の指輪_P3"), undefined);

      // Present box quantity strings and unified resolveEntityNameDetailed agree on localized vs untranslated equipment.
      assert.equal(ns.api.transform("誠実なイースターの耳飾り x 1"), "真诚复活节的耳饰 x 1");
      assert.equal(ns.api.transform("力の指輪 x 2"), "力量戒指 x 2");
      assert.equal(ns.api.transform("未収録専用装備_P3 x 1"), "未収録専用装備_P3 x 1");
      assert.equal(ns.api.resolveEntityName("誠実なイースターの耳飾り"), "真诚复活节的耳饰");
      sameDetail(ns.api.resolveEntityNameDetailed("誠実なイースターの耳飾り"), {
        text: "真诚复活节的耳饰", kind: "equipment", source: "localizedEquipmentNames", matched: true,
      });
      assert.equal(ns.api.resolveEntityName("未収録専用装備_P3"), undefined);
      assert.equal(ns.api.resolveEntityName("閉じる"), undefined);
      sameDetail(ns.api.resolveEntityNameDetailed("閉じる", { kinds: ["item", "ui"] }), {
        text: "关闭", kind: "ui", source: "ui.entries", matched: true,
      });
    } finally {
      ns.state.entityReady = prevEntityReady;
      ns.state.skinReady = prevSkinReadyP3;
      ns.state.masterSnapshot = prevSnapshot;
      ns.api.otherEntityText.clear(); for (const v of prevOther) ns.api.otherEntityText.add(v);
      ns.api.characterText.clear(); for (const v of prevCharText) ns.api.characterText.add(v);
      ns.api.characterNames.clear(); for (const [k, v] of prevCharNames) ns.api.characterNames.set(k, v);
      ns.api.localizedEquipmentNames.clear(); for (const v of prevEquipNames) ns.api.localizedEquipmentNames.add(v);
      ns.api.battleSkillDescriptions.clear(); for (const v of prevBattleDesc) ns.api.battleSkillDescriptions.add(v);
      ns.api.exclusivePresentSources.clear(); for (const v of prevExclSources) ns.api.exclusivePresentSources.add(v);
    }
  }

  // Phase 4: Whitelisted equipment levels, whale intercept & exchange item templates, and character profile auto-expansion.
  {
    const sameDetail = (actual, expected) => assert.deepEqual({ ...actual }, expected);
    // 1. Whitelisted equipment enhancement levels (+1..+10 only)
    for (let lvl = 1; lvl <= 10; lvl++) {
      assert.equal(ns.api.transform(`力の指輪+${lvl}`), `力量戒指+${lvl}`);
      assert.equal(ns.api.isCuratedMaterial(`力の指輪+${lvl}`), true);
      assert.equal(ns.api.isCuratedItemName(`力の指輪+${lvl}`), true);
    }
    assert.equal(ns.api.transform("戦姫の耳飾り＋１０"), "战姬耳饰+10");
    assert.equal(ns.api.transform("力の指輪+5 x 2"), "力量戒指+5 x 2");
    assert.equal(ns.api.transform("力の指輪+11"), "力の指輪+11");
    assert.equal(ns.api.transform("力の指輪+0"), "力の指輪+0");
    assert.equal(ns.api.transform("未収録の指輪+5"), "未収録の指輪+5");
    assert.equal(ns.api.isCuratedItemName("力の指輪+11"), false);
    assert.equal(ns.api.isCuratedItemName("未収録の指輪+5"), false);
    sameDetail(ns.api.resolveEquipmentNameDetailed("力の指輪+5"), {
      text: "力量戒指+5", kind: "equipment", source: "equipmentLevelBases", matched: true,
    });

    // 2. Whale intercept stage templates
    assert.equal(ns.api.transform("クジラ艇　迎撃任務1"), "鲸鱼艇　迎击任务1");
    assert.equal(ns.api.transform("クジラ艇　迎撃任務44"), "鲸鱼艇　迎击任务44");
    assert.equal(ns.api.transform("44-1　迎撃任務44"), "44-1　迎击任务44");
    assert.equal(ns.api.transform("44-極限　迎撃任務44"), "44-极限　迎击任务44");
    assert.equal(ns.api.transform("クジラ艇　迎撃任務45"), "鲸鱼艇　迎击任务45");

    // 3. Exchange itemPatterns (explicit ASCII vs curly apostrophe preservation + curation parity)
    assert.equal(ns.api.transform("★5花騎士の封印石'15"), "★5 花骑士封印石'15");
    assert.equal(ns.api.transform("★5花騎士の封印石’22"), "★5 花骑士封印石’22");
    assert.equal(ns.api.isCuratedItemName("★5花騎士の封印石'15"), true);
    assert.equal(ns.api.isCuratedMaterial("★5花騎士の封印石’22"), true);
    sameDetail(ns.api.resolveItemNameDetailed("★5花騎士の封印石'15"), {
      text: "★5 花骑士封印石'15", kind: "item", source: "itemPatterns", matched: true,
    });
    assert.equal(
      ns.api.transform("交換所にて、2022年に「プレミアムガチャ」に追加された★5キャラクターを交換できます。"),
      "可在交换所兑换 2022 年加入「高级扭蛋」的 ★5 角色。"
    );
    assert.equal(ns.api.transform("★6花騎士の封印石(8.5周年)"), "★6 花骑士封印石（8.5周年）");
    assert.equal(ns.api.transform("スペシャル交換チケット(11.5周年)"), "特别兑换券（11.5周年）");
    assert.equal(ns.api.transform("スペシャル交換チケット(秋'21)"), "特别兑换券（秋'21）");

    // 4. Character profile auto-expansion (preserves bracket styles, rarity stars, explicit overrides, and skinNames guard)
    const rawKukoEaster = folders.characters.json["kuko-easter.json"]
      ? parse(catalogRoot + "characters/kuko-easter.json")
      : localeSchema.extractCharactersFromFile(parse(catalogRoot + "characters/kuko.json")).find((p) => p.variant === "イースター");
    assert.equal(rawKukoEaster.names, undefined);
    assert.equal(rawKukoEaster.rarity, 6);
    assert.equal(rawKukoEaster.entries["クコ(イースター)"], undefined);
    const expandedKuko = firstCatalog.characters.find((p) => p.baseName === "クコ" && p.variant === "イースター");
    assert.ok(expandedKuko.names.includes("クコ(イースター)"));
    assert.equal(expandedKuko.entries["クコ(イースター)"], "枸杞(复活节)");
    assert.equal(expandedKuko.entries["クコ（イースター）"], "枸杞（复活节）");
    assert.equal(expandedKuko.entries["クコ[イースター]"], "枸杞[复活节]");
    assert.equal(expandedKuko.entries["クコ［イースター］"], "枸杞［复活节］");
    assert.equal(expandedKuko.entries["★6クコ（イースター）"], "★6枸杞（复活节）");
    assert.equal(ns.api.transform("クコ（イースター）"), "枸杞（复活节）");
    assert.equal(ns.api.transform("クコ［イースター］"), "枸杞［复活节］");
    assert.equal(ns.api.transform("★6クコ[イースター]"), "★6枸杞[复活节]");

    // 1B: Base rarity star derivation + local-only conflicting suffix isolation + explicit suffix override preservation.
    const rawKukoBase = localeSchema.extractCharactersFromFile(parse(catalogRoot + "characters/kuko.json")).find((p) => p.variant === "");
    assert.equal(rawKukoBase.rarity, 6);
    assert.equal(rawKukoBase.entries["★6クコ"], undefined);
    const expandedKukoBase = firstCatalog.characters.find((p) => p.baseName === "クコ" && p.variant === "");
    assert.equal(expandedKukoBase.entries["★6クコ"], "★6枸杞");
    assert.equal(ns.api.transform("★6クコ"), "★6枸杞");
    assert.equal(rawKukoEaster.entries["イースター"], undefined);
    assert.equal(expandedKuko.entries["イースター"], "复活节");
    assert.equal(expandedKuko.entries["（イースター）"], "（复活节）");
    assert.equal(ns.state.catalog.character.entries["イースター"], "复活节");
    // Conflicting suffix 別バージョン stays canonical globally ("其他版本") while Amal's skin derives "另一版本" locally.
    assert.equal(ns.state.catalog.character.entries["別バージョン"], "其他版本");
    const amalAltSkin = firstCatalog.characters.find((p) => p.baseName === "アマル" && p.variant === "別バージョン");
    assert.equal(amalAltSkin.entries["別バージョン"], "另一版本");
    assert.equal(amalAltSkin.entries["（別バージョン）"], "（另一版本）");
    // Explicit override (Cattleya displayName "卡特兰(圣诞)" with canonical suffix "圣诞节") wins over derived suffix.
    const cattleyaXmas = firstCatalog.characters.find((p) => p.baseName === "カトレア" && p.variant === "クリスマス");
    assert.equal(cattleyaXmas.entries["クリスマス"], "圣诞节");
    assert.equal(ns.state.catalog.character.entries["クリスマス"], "圣诞节");

    // 1C: Init-time character-derived item expansion (names containing "の", NFKC brackets, skin/uncollected isolation).
    assert.equal(ns.api.getItemTranslation("生命樹 赤金のナーエの技花"), "生命树 赤金娜艾的技花");
    assert.equal(ns.api.getItemTranslation("生命樹 赤金のナーエの再封石"), "生命树 赤金娜艾再封石");
    assert.equal(ns.api.getItemTranslation("クコ（イースター）の技花"), "枸杞(复活节)的技花");
    assert.equal(ns.api.isCuratedItemName("生命樹 赤金のナーエの装花"), true);
    assert.equal(ns.api.getItemTranslation("クコ(未収録)の技花"), undefined);
    assert.equal(ns.api.transform("クコ(未収録)の技花"), "クコ(未収録)の技花");
    assert.equal(ns.api.getItemTranslation("アネモネ(霧の世界SS)の技花"), undefined);
    assert.equal(ns.api.getItemTranslation("アマル(毛玉形態)の技花"), undefined);
    assert.equal(ns.api.getItemTranslation("ヨルガオの再封石"), "月光花再封石");
    assert.equal(ns.api.getItemTranslation("ステラ(憧れ)の技花"), "百可花(憧憬中的闪耀新星)的技花");

    // 2B: 4-piece equipment series finite expansion + uncollected equipment isolation.
    assert.equal(ns.api.getItemTranslation("おばけカボチャの指輪"), "幽灵南瓜戒指");
    assert.equal(ns.api.getItemTranslation("おばけカボチャの腕輪"), "幽灵南瓜手镯");
    assert.equal(ns.api.getItemTranslation("おばけカボチャの首飾り"), "幽灵南瓜项链");
    assert.equal(ns.api.getItemTranslation("おばけカボチャの耳飾り"), "幽灵南瓜耳饰");
    assert.equal(ns.api.getItemTranslation("福来る指輪"), "招福戒指");
    assert.equal(ns.api.getItemTranslation("福来る耳飾り"), "招福耳饰");
    assert.equal(ns.api.isCuratedItemName("おばけカボチャの指輪"), true);
    assert.equal(ns.api.getItemTranslation("未収録シリーズの指輪"), undefined);
    assert.equal(ns.api.transform("未収録シリーズの指輪"), "未収録シリーズの指輪");

    // 2C: Leader-card conditionGroups & unified archive entryGroups expansion.
    assert.equal(firstCatalog.ui.leaderCard.conditions["ラブメーターランク500に達したキャラが選択対象"], "可选择爱之计量条等级达到 500 的角色");
    assert.equal(firstCatalog.ui.leaderCard.conditions["カラクリ無限城 第200階層 難易度破級をクリア"], "通关机关无限城第 200 层的破级难度");
    assert.equal(firstCatalog.ui.leaderCard.conditions["メインストーリー第1部49-5 の勲章三報酬獲得"], "领取主线剧情第 1 部 49-5 的三勋章奖励");
    assert.equal(ns.api.transform("バレンタインカード16"), "情人节卡 16");
    assert.equal(ns.api.transform("クリスマスカード14"), "圣诞卡 14");
    assert.equal(ns.api.transform("謹賀新年 花騎士おみくじ劇場 2026"), "恭贺新禧·花骑士抽签剧场 2026");

    // Compound alternate skins with skinNames[variant] !== displayName parens keep explicit translations without clobbering.
    assert.equal(ns.api.transform("エルダーフラワー(別バージョン)"), "接骨木花(其他版本)");
    assert.equal(ns.api.transform("エルダーフラワー(クリスマス・別バージョン)"), "接骨木花(圣诞节·其他版本)");
    assert.equal(ns.api.transform("チシャ(水着　セクシー)"), "莴苣(泳装　性感)");

    // Explicit entries always override auto-derived entries in expandCharacterProfile,
    // and repeated expansion is strictly idempotent.
    const overrideProbe = ns.api.expandCharacterProfile({
      baseName: "テスト花",
      variant: "水着",
      displayName: "测试花(泳装)",
      rarity: 6,
      entries: { "テスト花(水着)": "测试花(自定义)" },
    });
    assert.equal(overrideProbe.entries["テスト花(水着)"], "测试花(自定义)");
    assert.equal(overrideProbe.entries["テスト花［水着］"], "测试花［泳装］");
    assert.equal(overrideProbe.entries["★6テスト花（水着）"], "★6测试花（泳装）");
    const beforeIdemNames = [...overrideProbe.names];
    const beforeIdemEntries = { ...overrideProbe.entries };
    ns.api.expandCharacterProfile(overrideProbe);
    assert.deepEqual([...overrideProbe.names], beforeIdemNames);
    assert.deepEqual({ ...overrideProbe.entries }, beforeIdemEntries);
  }

  // Phase 5 closure: pre-entityReady multiline skill anti-mix, visible & hidden node redraw on refreshMasterData,
  // and uncollected-only vs shared battle skill protection.
  {
    const multilineSkill = "敵単体に2.2倍のダメージを与え、HPを吸収する\n※スキルの発動回数に応じて、指定のアビリティセットを呼び出す";
    const multilineExpected = "对敌方单体造成2.2倍伤害，并吸收HP\n※根据技能发动次数，调用指定的能力组合";
    const singleSkill = "敵単体に2.4倍のダメージを与える";
    const singleExpected = "对敌方单体造成2.4倍伤害";
    const uncollectedOnlySkill = "敵単体に9.9倍のダメージを与える";
    const sharedSkill = "敵全体に1.6倍のダメージを与える";
    const sharedExpected = "对敌方全体造成1.6倍伤害";

    const prevEntityReady = ns.state.entityReady;
    const prevSkinReadyP5 = ns.state.skinReady;
    const prevSnapshot = ns.state.masterSnapshot;
    const prevOther = new Set(ns.api.otherEntityText);
    const prevCharText = new Set(ns.api.characterText);
    const prevCharNames = new Map(ns.api.characterNames);
    const prevEquipNames = new Set(ns.api.localizedEquipmentNames);
    const prevBattleDesc = new Set(ns.api.battleSkillDescriptions);
    const prevExclSources = new Set(ns.api.exclusivePresentSources);
    const prevGameMain = context.root.GameMain;
    try {
      // 1. Pre-entityReady: both single-line and multiline standard battle skills remain pure verbatim Japanese (0 mixing).
      ns.state.entityReady = false;
      assert.equal(ns.api.transform(multilineSkill), multilineSkill);
      assert.equal(ns.api.transform(singleSkill), singleSkill);

      const visibleNode = new PixiText(multilineSkill);
      visibleNode.visible = true;
      const hiddenNode = new PixiText(singleSkill);
      hiddenNode.visible = false;
      assert.equal(visibleNode.updateText(false), multilineSkill);
      assert.equal(hiddenNode.updateText(false), singleSkill);
      visibleNode.dirty = false;
      hiddenNode.dirty = false;

      // 2. Trigger refreshMasterData with collected, uncollected-only, and shared battle skills.
      context.root.GameMain = {
        getSharedInstance: () => ({ _stage: { visible: true, children: [visibleNode, hiddenNode] } }),
      };
      const collectedChar = {
        MasterCharacterID: { value: 165613 },
        MasterCharacterBookID: 65613,
        Nickname: "クコ",
        dressName: "イースター",
        Rarity: 6,
        ItemID: 0,
        BattleSkillID: 910001,
        BattleSkillID2: 910002,
        BattleSkillID3: 910003,
        getDressNameAndRealityText: () => "★6クコ(イースター)",
      };
      const uncollectedChar = {
        MasterCharacterID: { value: 999888 },
        MasterCharacterBookID: 999888,
        Nickname: "未収録テスト花騎士P5",
        dressName: "",
        Rarity: 6,
        ItemID: 0,
        BattleSkillID: 910004,
        BattleSkillID2: 910003,
        BattleSkillID3: 0,
      };
      const skillMap = new Map([
        [910001, { strName: "テスト多行技", description: () => multilineSkill }],
        [910002, { strName: "テスト単体技", description: () => singleSkill }],
        [910003, { strName: "テスト共有技", description: () => sharedSkill }],
        [910004, { strName: "未収録専用技", description: () => uncollectedOnlySkill }],
      ]);
      const mockMaster = {
        MasterCharacterList: { DataList: [collectedChar, uncollectedChar], Get: (id) => (id === 165613 ? collectedChar : id === 999888 ? uncollectedChar : undefined) },
        MasterCharacterTextResourceList: { Get: () => undefined },
        MasterBattleSkillDataList: { Get: (id) => skillMap.get(id) },
        MasterItemList: { DataList: [], Get: () => undefined },
      };
      ns.state.masterSnapshot = undefined;
      ns.api.refreshMasterData({
        consts: { ConstBattle: { TEMP_MASTERCHARACTER_ID: 165613 } },
        masterdata: { MasterData: { Instance: mockMaster } }
      });
      const clonedMaster = { ...collectedChar };
      assert.ok(ns.api.getCharacterProfile(clonedMaster));
      assert.equal(ns.api.getCharacterProfile(clonedMaster), ns.api.getCharacterProfile(collectedChar));
      assert.equal(ns.api.getCharacterProfile({ ...clonedMaster, MasterCharacterBookID: 1 }), undefined);
      assert.equal(ns.state.entityReady, true);

      // Visible node was invalidated by invalidateVisibleText(); hidden node stayed clean until shown.
      assert.equal(visibleNode.dirty, true);
      assert.equal(hiddenNode.dirty, false);
      assert.equal(visibleNode.updateText(true), multilineExpected);

      // Revealing the previously hidden node triggers revision mismatch -> dirty=true -> localized redraw!
      hiddenNode.visible = true;
      assert.equal(hiddenNode.updateText(true), singleExpected);
      assert.equal(hiddenNode.dirty, true);

      // Uncollected-only skill stays verbatim Japanese; shared collected+uncollected skill translates cleanly.
      assert.equal(ns.api.transform(uncollectedOnlySkill), uncollectedOnlySkill);
      assert.equal(ns.api.translateBattleSkillDescription(uncollectedOnlySkill), undefined);
      assert.equal(ns.api.transform(sharedSkill), sharedExpected);
      assert.equal(ns.api.translateBattleSkillDescription(sharedSkill), sharedExpected);
    } finally {
      context.root.GameMain = prevGameMain;
      ns.state.entityReady = prevEntityReady;
      ns.state.skinReady = prevSkinReadyP5;
      ns.state.masterSnapshot = prevSnapshot;
      ns.api.otherEntityText.clear(); for (const v of prevOther) ns.api.otherEntityText.add(v);
      ns.api.characterText.clear(); for (const v of prevCharText) ns.api.characterText.add(v);
      ns.api.characterNames.clear(); for (const [k, v] of prevCharNames) ns.api.characterNames.set(k, v);
      ns.api.localizedEquipmentNames.clear(); for (const v of prevEquipNames) ns.api.localizedEquipmentNames.add(v);
      ns.api.battleSkillDescriptions.clear(); for (const v of prevBattleDesc) ns.api.battleSkillDescriptions.add(v);
      ns.api.exclusivePresentSources.clear(); for (const v of prevExclSources) ns.api.exclusivePresentSources.add(v);
    }
  }
}

// === D1-a / D1-b: Unified ability highlight span detection, per-line '-' guard, ambiguity & idempotency ===
{
  const stylesBoth = { default: textStyle(), id10: { fill: "#55CCFF" }, id11: { fill: "#FFAA00" }, other: { fill: "#00FF00" } };
  const stylesNoOther = { default: textStyle(), id10: { fill: "#55CCFF" } };

  // 1. Plain stat boost auto-highlights target & pct only when styles.other exists; raw contract unchanged
  const statJa = "[2人][ボス戦闘時]攻撃力上昇:25%";
  assert.equal(ns.api.translateRichText(statJa, undefined, true), "[2人][首领战时]攻击力提升:25%");
  assert.equal(
    ns.api.translateRichText("[<other>2人</other>][ボス戦闘時]攻撃力上昇:<other>25%</other>", stylesBoth, false),
    "[<other>2人</other>][首领战时]攻击力提升:<other>25%</other>"
  );
  assert.equal(
    ns.api.translateRichText(statJa, stylesNoOther, false),
    "[2人][首领战时]攻击力提升:25%"
  );

  // 2. Per-line '-' skip: hyphen divider skips auto-coloring while sibling lines still auto-highlight
  const multiRendered = ns.api.renderAbilityRichText(
    "[5人]攻撃力上昇:25%\n------------<id10>黄金の力の種</id10>------------\n[自身]<id11>回避</id11>率上昇:55%",
    "[5人]攻击力提升:25%\n------------【黄金之力种子】------------\n[自身]【回避】率提升:55%",
    stylesBoth
  );
  assert.equal(
    multiRendered,
    "[<other>5人</other>]攻击力提升:<other>25%</other>\n------------<id10>黄金之力种子</id10>------------\n[<other>自身</other>]<id11>回避</id11>率提升:<other>55%</other>"
  );

  // 3. Range non-splitting, protected keywords, attribute contextual guard (no false positives)
  const rangeOut = ns.api.renderAbilityRichText(
    "[5人]スキル発動率:自身のスキルLvに応じ(1.28～1.36)倍",
    "[5人]技能发动率根据自身技能等级变为1.28～1.36倍",
    stylesBoth
  );
  assert.match(rangeOut, /<other>1\.28～1\.36倍<\/other>/u);
  const attrOut = ns.api.renderAbilityRichText(
    "[自身]テスト",
    "[自身]按敌人数追加攻击属性:魔，可突破上限、施展魔法、打倒敌人、斩杀目标、突击前方",
    stylesBoth
  );
  assert.equal(
    attrOut,
    "[<other>自身</other>]按<other>敌人数</other>追加攻击属性:<other>魔</other>，可突破上限、施展魔法、打倒敌人、斩杀目标、突击前方"
  );

  // 4. Shared-alias primary/secondary disambiguation & true-tie conservative fallback
  const disambigOut = ns.api.renderAbilityRichText(
    "[自身]<id10>回避</id10>と<id11>回避率</id11>",
    "[自身]【回避】与【回避率】",
    stylesBoth
  );
  assert.equal(disambigOut, "[<other>自身</other>]<id10>回避</id10>与<id11>回避率</id11>");
  const stylesTieNoOther = { default: textStyle(), id10: { fill: "#55CCFF" }, id11: { fill: "#FFAA00" } };
  const tieOut = ns.api.renderAbilityRichText(
    "[自身]<id10>回避</id10>と<id11>回避</id11>",
    "[自身]【回避】",
    stylesTieNoOther
  );
  assert.equal(tieOut, "[自身]回避");

  // 4b. Game-injected native <idN> keyword recovered even when ZH lacks manual 【】
  const implicitKwOut = ns.api.renderAbilityRichText(
    "[<other>自身</other>]<id10>与ダメージ上昇</id10>:<other>50%</other>",
    "[自身]造成的伤害提升:50%",
    stylesBoth
  );
  assert.equal(implicitKwOut, "[<other>自身</other>]<id10>造成的伤害提升</id10>:<other>50%</other>");

  // 5. Party ability marked text inherits unified auto-highlighting & idempotency
  const markedParty = ns.api.translatePartyAbilityText(statJa);
  assert.equal(markedParty, "[【2人】][首领战时]攻击力提升:【25%】");
  assert.equal(ns.api.renderAbilityMarkedText(statJa, markedParty), markedParty);
  assert.equal(ns.api.translateRichText(multiRendered, stylesBoth, false), multiRendered);

  // 3A: Line-by-line multiline fallback is strictly gated on entityReady + characterAbilityKeys ownership.
  {
    const uncollectedCombo = "[5人]攻撃力上昇:15%\n[5人]スキル発動率:1.2倍";
    const uncollectedTagged = "[<other>5人</other>]攻撃力上昇:<other>15%</other>\n[<other>5人</other>]スキル発動率:<other>1.2倍</other>";
    const comboKey = ns.api.abilityKey(uncollectedCombo);
    assert.equal(ns.state.catalog.richEntries.has(comboKey), false);
    const prevReady = ns.state.entityReady;
    const prevFont = ns.state.fontReady;
    const hadKey = ns.api.characterAbilityKeys.has(comboKey);
    try {
      ns.state.entityReady = true;
      ns.state.fontReady = true;
      ns.api.characterAbilityKeys.delete(comboKey);
      // Uncollected character carrying shared lines must stay 100% verbatim Japanese.
      assert.equal(ns.api.translateRichText(uncollectedCombo, undefined, true), uncollectedCombo);
      assert.equal(ns.api.translateRichText(uncollectedTagged, stylesBoth, false), uncollectedTagged);
      assert.equal(ns.api.translatePartyAbilityText(uncollectedCombo), undefined);

      // Once owned by a collected character, still blocked before entityReady, then translated line-by-line after entityReady.
      ns.api.characterAbilityKeys.add(comboKey);
      ns.state.entityReady = false;
      assert.equal(ns.api.translateRichText(uncollectedCombo, undefined, true), uncollectedCombo);
      ns.state.entityReady = true;
      assert.equal(ns.api.translateRichText(uncollectedCombo, undefined, true), "[5人]攻击力提升:15%\n[5人]技能发动率:1.2倍");
      const assembledTagged = ns.api.translateRichText(uncollectedTagged, stylesBoth, false);
      assert.ok(assembledTagged.includes("攻击力提升") && assembledTagged.includes("技能发动率"), assembledTagged);
      const assembledParty = ns.api.translatePartyAbilityText(uncollectedCombo);
      assert.ok(assembledParty && assembledParty.includes("攻击力提升") && assembledParty.includes("技能发动率"), assembledParty);
    } finally {
      ns.state.entityReady = prevReady;
      ns.state.fontReady = prevFont;
      if (!hadKey) ns.api.characterAbilityKeys.delete(comboKey);
    }
  }
}

// Batch 1 (E1 + E2 + E4): single-source keyword descriptions, finite scopedEntryGroups expansion,
// enchant multi-parameter guard, and battle-status formatting integrity.
{
  const cat = ns.state.catalog;
  // E1: keywordCharacterEntries & keywordDescriptions derive into ui.entries, character.entries, and richEntries (width 474).
  assert.equal(cat.ui.entries["ガッツ"], "毅力");
  assert.equal(cat.character.entries["ガッツ"], "毅力");
  assert.equal(cat.ui.entries["HP保護"], "HP 保护");
  assert.equal(cat.character.entries["HP保護"], "HP 保护");
  const allScopeJa = "最大80%まで低下率が重複する";
  assert.equal(cat.ui.entries[allScopeJa], "减伤幅度可叠加，最高80%");
  assert.equal(cat.character.entries[allScopeJa], "减伤幅度可叠加，最高80%");
  assert.deepEqual(Array.from(cat.richEntries.get(ns.api.abilityKey(allScopeJa))), ["减伤幅度可叠加，最高【80%】", 474]);
  const uiRichOnlyJa = "このアビリティの発生中、アビリティなどで付与された攻撃属性追加の効果をうち消す";
  assert.equal(cat.ui.entries[uiRichOnlyJa], "此能力生效期间，通过能力等方式追加的攻击属性失效");
  assert.equal(Object.hasOwn(cat.character.entries, uiRichOnlyJa), false);
  assert.deepEqual(Array.from(cat.richEntries.get(ns.api.abilityKey(uiRichOnlyJa))), ["此能力生效期间，通过能力等方式追加的攻击属性失效", 474]);

  // E2: equipmentSetEffects finite expansion (16 groups -> 48 entries) & uncollected value protection.
  const setEffects = cat.ui.scopedEntries.equipmentSetEffects;
  assert.equal(Object.keys(setEffects).length, 48);
  assert.equal(setEffects["攻撃力上昇:50%"], "攻击力提升:【50%】");
  assert.equal(setEffects["確定ガッツ:3回"], "必定毅力:【3次】");
  assert.equal(setEffects["HPを維持可能:最大HPの300%まで"], "HP维持上限:最大HP的【300%】");
  assert.equal(Object.hasOwn(setEffects, "攻撃力上昇:999%"), false);

  // E2: translateEnchantAbility compact style + multi-parameter mismatch guard.
  assert.equal(ns.api.translateEnchantAbility("[5人][参戦]攻撃力上昇:20%"), "[5人][参战]攻击力提升:20%");
  assert.equal(ns.api.translateEnchantAbility("[自身]HP保護追加:15%"), "[自身]追加HP 保护:15%");
  assert.equal(ns.api.translateEnchantAbility("[自身]攻撃力上昇:10%と防御力上昇:20%"), undefined);

  // E4: battle-status compact punctuation & placeholder/pipe integrity.
  assert.equal(
    cat.ui.scopedEntries.battleStatusDetail["枷が壊れ、魔力が解き放たれた姿。　最大スタック数：{maxStack}||・ターン開始時、自身の最大HPの5%(×{nowStack})を敵から吸収する|・攻撃力2000(×{nowStack})増加|・防御力1000(×{nowStack})減少"],
    "枷锁破碎，魔力彻底释放。　最大层数：{maxStack}||・回合开始时，从敌方吸收相当于自身最大HP的5%(×{nowStack})|・攻击力提升2000(×{nowStack})|・防御力降低1000(×{nowStack})"
  );
  assert.equal(
    cat.ui.scopedEntries.battleStatusTrigger["【愛のギフト-攻撃】：自身がスキル発動した時、【愛のギフト-回復】に変化する(ターン中1回)\n※それぞれの【愛のギフト】はスタック数を共有する\n※変化するたびスタック数＋1獲得する"],
    "【爱的礼物-攻击】：自身发动技能时，转变为【爱的礼物-回复】(每回合1次)\n※所有【爱的礼物】共用层数，每次转变时层数+1"
  );

  // Batch 2 (E3 + E6): flower-memory finite expansion + ※ fragment derivation + uncollected guard + E6 render equivalence.
  assert.equal(Object.keys(cat.flowerMemory.text).length, 1074);
  assert.equal(
    cat.flowerMemory.text["戦闘中、斬属性のパーティメンバーの攻撃力が30%上昇　※アビリティによって追加された属性は対象外"],
    "战斗中，斩属性队伍成员的攻击力提升30%　※通过能力追加的属性不计"
  );
  assert.equal(
    cat.flowerMemory.text["戦闘中、斬属性のパーティメンバーの攻撃力が30%上昇"],
    "战斗中，斩属性队伍成员的攻击力提升30%"
  );
  assert.equal(
    cat.flowerMemory.text["※アビリティによって追加された属性は対象外"],
    "※通过能力追加的属性不计"
  );
  assert.equal(
    Object.hasOwn(cat.flowerMemory.text, "戦闘中、斬属性のパーティメンバーの攻撃力が999%上昇　※アビリティによって追加された属性は対象外"),
    false
  );
  assert.equal(
    ns.api.translatePartyAbilityText("自身は100%の確率で2回まで戦闘不能にならずHP1で耐える"),
    "自身有【100%】概率最多【2】次不陷入无法战斗状态，以【1】点HP存活"
  );
  // E6: cleaned ability without redundant manual 【】 still produces full auto-highlights in both rich & party renderers.
  assert.equal(
    ns.api.renderAbilityMarkedText(thresholdSource, threshold),
    "[【5人】]队伍成员因敌方攻击而使HP未满【30%】时，立即回复【100%】HP(战斗中【3次】)"
  );

  // Batch 3 (E5 + E7): sharedAbilityGroups finite expansion + uncollected value protection + cross-domain alignment.
  assert.equal(cat.richEntries.get(ns.api.abilityKey("[5人]攻撃力上昇:20%"))?.[0], "[5人]攻击力提升:20%");
  assert.equal(cat.richEntries.get(ns.api.abilityKey("[自身]確定【ガッツ】:3回"))?.[0], "[自身]必定【毅力】:3次");
  assert.equal(cat.richEntries.get(ns.api.abilityKey("[5人]攻撃力上昇:9999%")), undefined);
  assert.equal(
    cat.flowerMemory.text["[自身]100%の確率で迎撃3倍"],
    cat.richEntries.get(ns.api.abilityKey("[自身]100%の確率で【迎撃】3倍"))?.[0]?.replace(/[【】]/gu, "")
  );
  assert.equal(
    cat.flowerMemory.text["[自身]最大HPの200％までHPを維持可能"],
    cat.richEntries.get(ns.api.abilityKey("[自身]最大HPの200%まで【HPを維持可能】"))?.[0]?.replace(/[【】]/gu, "")
  );

  // Closing P1/P2 fixes: normalized keyword index (space-containing keywords) + per-line native <idN> isolation.
  assert.equal(cat.character.normalizedKeywords.size, 218);
  assert.deepEqual(Array.from(ns.api.resolveKeywordAliases("清淑の陽装")), ["清淑阳装"]);
  assert.deepEqual(Array.from(ns.api.resolveKeywordAliases("スカラベの益虫")), ["益虫圣甲虫"]);
  assert.deepEqual(Array.from(ns.api.resolveKeywordAliases("ソリス・インフィニタス")), ["无尽烈日"]);
  assert.deepEqual(Array.from(ns.api.resolveKeywordAliases("リンクスキル:炎幻術・茶花炎流弾")), ["联携技能:炎幻术·茶花炎流弹"]);
  assert.equal([...cat.character.normalizedKeywords.values()].filter((v) => v === undefined).length, 0);
  assert.deepEqual(Array.from(ns.api.resolveKeywordAliases("太陽の七賢人　ネムノキ")), ["太阳七贤人　合欢"]);
  assert.deepEqual(Array.from(ns.api.resolveKeywordAliases("太陽の七賢人ネムノキ")), ["太阳七贤人　合欢"]);
  assert.deepEqual(Array.from(ns.api.resolveKeywordAliases("常夏の力の種 I")), ["常夏之力种子 I"]);
  assert.deepEqual(Array.from(ns.api.resolveKeywordAliases("麻痺：エクスキュート・ワルツ")), ["麻痹：处刑圆舞曲"]);
  const spaceKwStyles = { default: textStyle(), other: { fill: "#00FF00" }, id184: { fill: "#55CCFF" }, id185: { fill: "#55CCFF" }, id128: { fill: "#55CCFF" } };
  assert.equal(
    ns.api.translateRichText("--<id184>太陽の七賢人　ネムノキ</id184>変身中--(<id185>再変身不可</id185>)", spaceKwStyles, false),
    "--<id184>太阳七贤人　合欢</id184>变身期间--(<id185>不可再次变身</id185>)"
  );
  assert.equal(
    ns.api.translateRichText("・1人以上の時、<id128>常夏の力の種 I</id128>", spaceKwStyles, false),
    "・<other>1人</other>以上时，<id128>常夏之力种子 I</id128>"
  );
  // Multi-line isolation: line 1 without <id10> must NEVER borrow <id10> from line 2 (including CRLF).
  const isoStyles = { default: textStyle(), other: { fill: "#00FF00" }, id10: { fill: "#55CCFF" }, id134: { fill: "#55CCFF" } };
  const isoJa = "[自身]アビリティ対象者の発動している全ての《スキルダメージ上昇》の効果を「<id134>それぞれ乗算</id134>」に変更する\n[自身]<id10>スキルダメージ</id10>上昇:50%";
  const isoZh = "[自身]能力对象已发动的所有《【技能伤害】提升》效果改为【分别相乘】\n[自身]【技能伤害】提升:50%";
  const isoOut = ns.api.renderAbilityRichText(isoJa, isoZh, isoStyles);
  assert.equal(
    isoOut,
    "[<other>自身</other>]能力对象已发动的所有《<other>技能伤害</other>提升》效果改为<id134>分别相乘</id134>\n[<other>自身</other>]<id10>技能伤害</id10>提升:<other>50%</other>"
  );
  assert.equal(
    ns.api.renderAbilityRichText(isoJa.replace("\n", "\r\n"), isoZh.replace("\n", "\r\n"), isoStyles),
    isoOut
  );
}

console.log("OK: JSON 剧情索引、Hook 叠加、实体索引、模板渲染和原文保护");

await import("./verify-story-speakers.mjs");
await import("./verify-voice-subtitles.mjs");
