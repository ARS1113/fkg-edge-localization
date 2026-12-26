import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import {
  extractSpeakers, auditSpeakers, checkSpeakerCategory,
  collectSpeakerTables, resolveCharacterSpeakerTarget,
} from "./story-speakers.mjs";

const a = "a.bin", b = "b.bin", c = "c.bin";
const bins = new Map([[a,"character story"],[b,"main and event story"],[c,"character story"]]);
const files = new Map([
  ["character story/a.bin", deflateSync("\uFEFFmess,村長,台词\rmess,,旁白\r\nmess,？？？,匿名\nanswer,a,start\n" +
    "mess, 店員　,分支\nanswer,a,end\nmess,村長,再次出现\nmess,害虫,同文\n" +
    "chara_motion,'{\"list\":[\n{\"name\":\"控制标识\"}\n]}'")],
  ["main and event story/b.bin", deflateSync("mess,子どもの母親,一次性NPC\nmess,　,旁白")],
  ["character story/c.bin", deflateSync("mess,コルベット,化名台词")],
]);
const names = {"村長":"村长"," 店員　":"店员","害虫":"害虫","子どもの母親":"孩子的母亲","コルベット":"珂尔贝特"};
const check = (...tables) => auditSpeakers(bins,new Map(tables.map((t,i)=>["table"+i,t])),path=>files.get(path));
const both = {files:[a,b,c],names};
const characterGroups = {
  storySpeakerGroups: {
    stella: { files: [a], names: {"村長":"村长"," 店員　":"店员","害虫":"害虫"} },
    "corbett-before-reveal": { files: [c], names: {"コルベット":"珂尔贝特"} },
  },
};
const characterSingle = {storySpeakers:{files:[a],names}};
const event = {storySpeakers:{files:[b],names}};
checkSpeakerCategory("speakers/character/14.json",characterGroups,bins);
checkSpeakerCategory("speakers/character/special.json",characterGroups,bins);
for (const category of ["main","event","side","collab"]) {
  checkSpeakerCategory("speakers/"+category+"/part/01.json",event,bins);
}
assert.throws(()=>checkSpeakerCategory("speakers/character/1420/01.json",characterGroups,bins),/基础 ID 前两位/);
assert.throws(()=>checkSpeakerCategory("speakers/character/stella.json",characterGroups,bins),/基础 ID 前两位/);
assert.throws(()=>checkSpeakerCategory("speakers/character/14.json",characterSingle,bins),/storySpeakerGroups/);
assert.throws(()=>checkSpeakerCategory("speakers/character/14.json",{...characterGroups,...characterSingle},bins),/同时声明/);
assert.throws(()=>checkSpeakerCategory("speakers/character/14.json",{storySpeakerGroups:{}},bins),/非空对象/);
assert.throws(()=>checkSpeakerCategory("speakers/character/14.json",{storySpeakerGroups:{"Bad Key":{files:[a],names}}},bins),/分组名无效/);
assert.throws(()=>checkSpeakerCategory("speakers/character/14.json",{storySpeakerGroups:{bad:{files:[b],names}}},bins),/目录不符/);
assert.throws(()=>checkSpeakerCategory("speakers/event/01.json",characterSingle,bins),/目录不符/);
assert.throws(()=>checkSpeakerCategory("speakers/main/01.json",{...event,entries:{}},bins),/只应包含/);
assert.throws(()=>checkSpeakerCategory("old.json",event,bins),/子目录/);
assert.throws(()=>checkSpeakerCategory("old.json",characterGroups,bins),/子目录/);
assert.throws(()=>checkSpeakerCategory("speakers/unknown/01.json",event,bins),/子目录/);

// Verify multi-group collection, independent isolation, and intra-file duplicate BIN detection.
const multiTables = new Map();
collectSpeakerTables("story-meta/speakers/character/14.json", characterGroups, multiTables);
collectSpeakerTables("story-meta/speakers/event/01.json", {storySpeakers:{files:[b],names:{"子どもの母親":"孩子的母亲"}}}, multiTables);
const multiOk = auditSpeakers(bins, multiTables, path => files.get(path));
assert.deepEqual(multiOk.errors, []);
assert.deepEqual(multiOk.warnings, []);
const isolatedTables = new Map();
collectSpeakerTables("story-meta/speakers/character/14.json", {
  storySpeakerGroups: {
    stella: { files: [a], names: {"村長":"村长"," 店員　":"店员","害虫":"害虫","コルベット":"珂尔贝特"} },
    "corbett-empty-match": { files: [c], names: {"別名":"别名"} },
  },
}, isolatedTables);
const isolatedResult = auditSpeakers(new Map([[a,"character story"],[c,"character story"]]), isolatedTables, path => files.get(path));
assert.match(isolatedResult.errors[0], /corbett-empty-match.*缺少说话人.*コルベット/);
const dupGroupTables = new Map();
collectSpeakerTables("story-meta/speakers/character/14.json", {
  storySpeakerGroups: {
    first: { files: [a], names },
    second: { files: [a], names },
  },
}, dupGroupTables);
assert.match(auditSpeakers(bins, dupGroupTables, path => files.get(path)).errors[0], /重复说话人映射/);

// Verify original-version base ID resolution (including alts with different 2-digit prefixes and special characters).
const sampleProfiles = new Map([
  ["characters/cyclamen-golden-blessing.json", { baseName: "シクラメン", variant: "黄金の加護", displayName: "仙客来(黄金之加护)", masterCharacterIds: [190011] }],
  ["characters/cyclamen.json", { baseName: "シクラメン", variant: "", displayName: "仙客来", masterCharacterIds: [140901, 140902, 440901] }],
  ["characters/zinnia-alt.json", { baseName: "ヒャクニチソウ", variant: "水着", displayName: "百日菊(泳装)", masterCharacterIds: [120099] }],
  ["characters/zinnia.json", { baseName: "ヒャクニチソウ", variant: "", displayName: "百日菊", masterCharacterIds: [100123, 100124] }],
  ["characters/nazuna-assistant.json", { baseName: "団長補佐ナズナ", variant: "", displayName: "团长辅佐荠菜", masterCharacterIds: [107277271, 107277272] }],
]);
assert.deepEqual(resolveCharacterSpeakerTarget("シクラメン", sampleProfiles), {
  baseName: "シクラメン", displayName: "仙客来", baseId: 140901,
  targetFile: "story-meta/speakers/character/14.json", group: "cyclamen",
});
assert.deepEqual(resolveCharacterSpeakerTarget("cyclamen-golden-blessing", sampleProfiles), {
  baseName: "シクラメン", displayName: "仙客来", baseId: 140901,
  targetFile: "story-meta/speakers/character/14.json", group: "cyclamen",
});
assert.deepEqual(resolveCharacterSpeakerTarget("ヒャクニチソウ", sampleProfiles), {
  baseName: "ヒャクニチソウ", displayName: "百日菊", baseId: 100123,
  targetFile: "story-meta/speakers/character/10.json", group: "zinnia",
});
assert.deepEqual(resolveCharacterSpeakerTarget("団長補佐ナズナ", sampleProfiles), {
  baseName: "団長補佐ナズナ", displayName: "团长辅佐荠菜", baseId: null,
  targetFile: "story-meta/speakers/character/special.json", group: "nazuna-assistant",
});

const ok = check(both);
assert.deepEqual(ok.errors,[]);
assert.deepEqual(ok.warnings,[]);
assert.deepEqual(ok.records[0].counts,{"村長":2,"？？？":1," 店員　":1,"害虫":1});
assert.deepEqual(check().records[0].missing,["村長"," 店員　","害虫"]);
assert.equal(check().summary.missingFiles,3);
assert.equal(check({files:[a],names}).summary.missingFiles,2);
const incomplete = {files:[a,b,c],names:{"村長":"村长","店員":"店员","害虫":"害虫","コルベット":"珂尔贝特"}};
const result = check(incomplete);
assert.deepEqual(result.records.map(row=>row.missing),[[" 店員　"],["子どもの母親"],[]]);
assert.equal(result.warnings.length,1);
assert.match(result.warnings[0],/店員/);
assert.match(check(both,both).errors[0],/重复/);
assert.match(check({files:["unknown"],names}).errors[0],/缺少本地/);
assert.match(check({files:[a],names:{"村長":" "}}).errors[0],/非空/);
assert.match(check({files:[],names}).errors[0],/文件列表/);
assert.deepEqual([...extractSpeakers(deflateSync("mess,'A,B',台词\nmess,\t村長,台词"))],[["A,B",1],["村長",1]]);
assert.throws(()=>extractSpeakers(deflateSync("mess,姓名")),/mess/);
assert.throws(()=>extractSpeakers(deflateSync(Buffer.from([255]))));
files.set("character story/a.bin",deflateSync("mess,,旁白\nmess,？？？？？,匿名"));
assert.deepEqual(check({files:[b],names:{"子どもの母親":"孩子的母亲"}},{files:[c],names:{"コルベット":"珂尔贝特"}}).errors,[]);
files.set("character story/a.bin",Buffer.from("broken"));
assert.match(check(both).errors[0],/解析失败/);
console.log("OK: 剧情说话人提取、多组隔离、原版归属、分支、全量覆盖、未用映射及损坏资源检查");
