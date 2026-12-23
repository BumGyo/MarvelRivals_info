'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {changes} = require('../build_site');
const {audit} = require('../validate_translations');
const search = require('../../js/search');
const loader = require('../../js/data-loader');
const heroes = require('../../data/heroes.json');
const engine = require('../../js/translation-engine');
const tr = engine.stats(require('../../data/translations.json'));

test('each independently changed numeric stat survives in both languages', () => {
  const values=new Set(),failures=[];
  let count=0;
  for(const h of heroes){
    const list=(h.forms||[h]).flatMap(f=>f.skills.flatMap(s=>s.upgrade?[s,s.upgrade]:[s]));
    for (const item of [...list,...h.teamups]) for(const [k,v] of item.stats) {
      if (/\d/.test(v) && /[a-z]{3}/i.test(v)) {
        // A brand-new untranslated sentence is handled by the translation report.
        if (['ko','ja'].every(lang=>tr.value(v,lang)!==v)) values.add(v);
      }
    }
  }
  for (const v of values) for(const m of v.matchAll(/\d+(?:\.\d+)?/g)){
    const suffix=v.slice(m.index+m[0].length);
    if (/^(st|nd|rd|th)\b/i.test(suffix)) continue;
    const next = String((Math.round(Number(m[0])*1e6)+1e6)/1e6);
    for (const changed of [next, '873.54']) {
      const input = v.slice(0,m.index) + changed + suffix;
      count++;
      for (const lang of ['ko','ja']) {
        const actual = tr.value(input,lang);
        if (actual === input || !engine.numbers(actual).includes(changed)) failures.push({input,lang,actual});
      }
    }
  }

  console.log(count + ' numeric edits across ' + values.size + ' values');
  assert.ok(count > 1000);
  assert.deepEqual(failures, []);
});

test('total healing, repeated numbers, decimal labels and unknown team-ups', () => {
  for (const lang of ['ko','ja']) {
    const healing = tr.value('25 health per round, for a total of 75 health', lang);
    assert.doesNotMatch(healing, /health/i);
    assert.ok(healing.includes('25') && healing.includes('75'));
    const label = tr.label('Crosshair Spread Radius (at 12.5m)',lang);
    assert.match(label,/12\.5m/);
    assert.doesNotMatch(label,/Spread/);
    const sample = 'Projectile Damage: 41. The spell field deals 40 damage at its center, reducing to 50% within a 3m radius from the center';
    const result = tr.value(sample,lang);
    assert.notEqual(result,sample);
    assert.deepEqual(engine.numbers(result).sort(), ['3','40','41','50']);
  }
  const translate = engine.descriptions({'Wait 2s then 2s':{ko:'2초 후 2초',ja:'2秒後2秒'}}, {
    'Base Effect: Heal. Enhanced Effect: More.':{base:{ko:'회복',ja:'回復'},enhanced:{ko:'추가',ja:'追加'}}
  });
  assert.deepEqual(translate('Wait 3s then 2s'),{ko:'3초 후 2초',ja:'3秒後2秒'});
  assert.equal(translate('Changed.', 'enhanced').ko,'Changed.');
  assert.equal(translate('More.', 'enhanced').ja,'追加');
  assert.equal(engine.splitTier('Heal. nhanced Effect: More.','enhanced'),'More.');
});

test('report unseen text, reject stale or English-only embedded translations', () => {
  const copy = structuredClone(heroes);
  const s = copy[0].skills[0];
  const en = s.description = 'A completely new test skill.';
  s.description_trans = {ko:en,ja:en};
  assert.equal(audit(copy).missing.filter(m=>m.original===en).length,2);
  for (const hero of copy) for (const form of hero.forms || [hero]) for (const item of form.skills) {
    item.description_trans = {ko:item.description,ja:item.description};
  }
  assert.throws(()=>audit(copy),/post_process/);
});

test('patch excludes translation and image changes and retains duplicate stat labels', () => {
  const old = structuredClone(heroes.slice(0,1));
  old[0].skills[0].stats = [['Damage','10'],['Damage','20']];
  const next = structuredClone(old);
  next[0].skills[0].description_trans.ko = '수정';
  next[0].avatar = 'changed.png';
  next[0].teamups[0].partner_name.en = 'other case';
  assert.deepEqual(changes(old,next),{});
  next[0].skills[0].stats[1][1]='21';
  const rows = changes(old,next)[old[0].id];
  assert.equal(rows.length,1);
  assert.equal(rows[0].before,'20');
  assert.equal(rows[0].after,'21');
});

test('rank matching names above partners, include aliases, stats and descriptions', () => {
  const index = heroes.map(h=>[h.name,search.index(h),search.fields(h,tr)]);
  const find = text => index.map(([name,names,fields])=>[name,search.rank(names,fields,search.normalize(text))])
    .filter(([,score])=>isFinite(score)).sort((a,b)=>a[1]-b[1]).map(([name])=>name);
  for (const [q,name] of Object.entries({ironman:'IRON MAN','spider man':'SPIDER-MAN','star lord':'STAR-LORD','닥스':'DOCTOR STRANGE','ㅅㅍㅇㄷㅁ':'SPIDER-MAN'})) {
    assert.equal(find(q)[0],name);
  }
  assert.ok(find('cooldown').length);
  const dp = heroes.find(h=>h.id==='deadpool-duelist');
  assert.ok(find(dp.skills.find(s=>s.upgrade).upgrade.description).includes(dp.name));
  assert.ok(find(dp.teamups[0].description_trans.ja).includes(dp.name));
});

test('coalesce parallel requests, evict failed fetches and retry',async()=>{
  let calls=0;
  const data=loader({},async()=>({ok:++calls>1,status:503,json:async()=>42}));
  const card={id:'a',version:'v'};
  const first=data.detail(card);
  assert.equal(first,data.detail(card));
  await assert.rejects(first,/503/);
  assert.equal(await data.detail(card),42);
  assert.equal(await data.detail(card),42);
  assert.equal(calls,2);
});

test('numeric edits to active stat labels, skills, upgrades and team-ups', () => {
  const describe = engine.descriptions(require('../../data/translations/skills.json'), require('../../data/translations/teamups.json'));
  const labels = new Set();
  let checked = 0;
  function mutate(text, resolve) {
    for (const m of text.matchAll(/\d+(?:\.\d+)?/g)) {
      const replaced = text.slice(0,m.index) + '938' + text.slice(m.index+m[0].length);
      for (const lang of ['ko','ja']) {
        const result = resolve(replaced,lang);
        assert.notEqual(result,replaced);
        assert.ok(engine.numbers(result).includes('938'), result);
      }
      checked++;
    }
  }
  for (const hero of heroes) {
    const items = (hero.forms || [hero]).flatMap(f=>f.skills.flatMap(s=>s.upgrade?[s,s.upgrade]:[s]));
    for (const item of [...items,...hero.teamups]) {
      for (const [label] of item.stats) labels.add(label);
      if (item.description_trans.ko !== item.description && item.description_trans.ja !== item.description) {
        mutate(item.description,(text,lang)=>describe(text,item.tier)[lang]);
      }
    }
  }
  for (const label of labels) {
    if (tr.label(label,'ko') !== label && tr.label(label,'ja') !== label) mutate(label,tr.label);
  }
  console.log(checked + ' numeric edits in labels and descriptions');
});
