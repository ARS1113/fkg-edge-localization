// Offline only. Supply fixture data, never user-generated strings.
// node tools/audit-translation-rules.mjs [baseline.json [candidate.json]]
// Each JSON array contains {id, source, output, hit, protected, rule, entityId, template}.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const localeSchema = require('../src/shared/locale-schema.js');
const root = fileURLToPath(new URL('../locales/zh-CN/', import.meta.url));
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const hash = data => createHash('sha256').update(data).digest('hex');
const files = [], candidates = [], counts = {}, declarations = new Map();
function add(file, section, source, kind) {
  const id = hash(JSON.stringify([file, section, source])).slice(0, 20);
  candidates.push({id, file, section, source, kind});
  counts[kind] = (counts[kind] ?? 0) + 1;
}
for (const name of fs.readdirSync(root, {recursive:true}).filter(x => x.endsWith('.json')).sort()) {
  const file = name.split(path.sep).join('/');
  const data = fs.readFileSync(path.join(root, name));
  files.push({file, bytes:data.length, sha256:hash(data)});
  const obj = JSON.parse(data.toString().replace(/^\uFEFF/, ''));
  const character = file.startsWith('characters/');
  if (character) {
    const records = localeSchema.extractCharactersFromFile(obj);
    counts.characters = (counts.characters ?? 0) + records.length;
    for (const rec of records) {
      for (const key of Object.keys(rec.entries ?? {})) {
        counts.entries = (counts.entries ?? 0) + 1;
        if (key.includes('の花騎士が装備したときのみ')) add(file,'entries',key,'power');
        if (/※.*のみ装備可|^戦闘中、/u.test(key)) add(file,'entries',key,'restrictionOrBattlePrefix');
        if (key.includes('{1}')) add(file,'entries',key,'skillSlot');
      }
    }
  } else {
    for (const key of Object.keys(obj.entries ?? {})) {
      if (/\/(item-dialogs|layout|general-menus)\.json$/.test(file) && key.includes('{0}')) {
        add(file,'entries',key,'literalSlot');
      }
    }
  }
  if (file.endsWith('/item-dialogs.json')) {
    for (const section of ['patterns','itemRichPatterns']) {
      for (const [pattern] of obj[section]) add(file,section,pattern,section);
    }
  }
  for (const section of ['textTemplates','dynamicTemplates','sourceTemplates']) {
    for (const key of Object.keys(obj[section] ?? {})) declarations.set(key,{file,section});
  }
}
function index(file) {
  const rows = new Map();
  for (const row of read(file)) {
    if (!row.id || rows.has(row.id) || typeof row.hit !== 'boolean' ||
        typeof row.protected !== 'boolean' || typeof row.output !== 'string' ||
        typeof row.source !== 'string') throw Error('Invalid or duplicate fixture: '+row.id);
    rows.set(row.id,row);
  }
  return rows;
}
const [left,right] = process.argv.slice(2);
const diff = [], totals = {};
if (left) {
  const old = index(left), current = right ? index(right) : new Map();
  for (const id of new Set([...old.keys(),...current.keys()])) {
    const a = old.get(id), b = current.get(id);
    const state = !a || !b ? '未执行' :
      ['source','protected','entityId','template'].some(k => a[k] !== b[k]) ? '结果冲突' :
      a.hit !== b.hit ? (a.hit ? '仅旧命中' : '仅新命中') :
      a.output !== b.output ? '结果冲突' : a.hit ? '两者相同' : '均未命中';
    totals[state] = (totals[state] ?? 0) + 1;
    const row = b ?? a;
    diff.push({id,state,outputChanged:a?.output !== b?.output,template:row.template,location:declarations.get(row.template),
      entityId:row.entityId,oldRule:a?.rule,newRule:b?.rule,protected:row.protected});
    if ((a && b && a.output !== b.output) || state === '结果冲突' || (right && state === '未执行') ||
        (row.protected && row.output !== row.source)) process.exitCode = 1;
  }
}
console.log(JSON.stringify({counts,bytes:files.reduce((sum,x)=>sum+x.bytes,0),files,candidates,totals,diff}));
