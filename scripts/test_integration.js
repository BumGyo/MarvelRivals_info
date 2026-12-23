#!/usr/bin/env node
/**
 * Frontend & Data Integration Smoke Test
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

// 1. Check JSON syntax & structure
const heroes = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'heroes.json'), 'utf8'));
const i18n = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'i18n.json'), 'utf8'));
const trans = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'translations.json'), 'utf8'));

if (!Array.isArray(heroes) || heroes.length < 55) {
  console.error(`Invalid hero count: ${heroes.length}`);
  process.exit(1);
}

// Verify i18n key parity across ko, ja, en
const koKeys = Object.keys(i18n.ko || {}).sort();
['ja', 'en'].forEach(lang => {
  const keys = Object.keys(i18n[lang] || {}).sort();
  if (JSON.stringify(koKeys) !== JSON.stringify(keys)) {
    console.error(`i18n key mismatch between 'ko' and '${lang}'!`);
    process.exit(1);
  }
});

if (!trans.stat_labels || !trans.stat_values || !Array.isArray(trans.stat_patterns)) {
  console.error('translations.json missing required stat_labels/stat_values/stat_patterns');
  process.exit(1);
}

console.log(`✓ JSON files verified (${heroes.length} heroes, ${koKeys.length} UI keys per language).`);

// 2. Verify HTML contains all required interactive IDs & synchronized version hash
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const requiredIds = [
  'main-header', 'logo-btn', 'site-logo-title', 'site-logo-subtitle', 'dev-info-btn',
  'hero-search-input', 'lang-switcher', 'lang-btn-ko', 'lang-btn-ja', 'lang-btn-en',
  'role-filters', 'filter-all', 'filter-vanguard', 'filter-duelist', 'filter-strategist',
  'heroes-count', 'hero-grid', 'hero-modal', 'modal-container', 'modal-hero-avatar', 'modal-hero-name',
  'modal-hero-subname', 'modal-base-stats', 'modal-close-btn', 'tab-btn-skills', 'tab-btn-teamups',
  'view-skills', 'view-teamups', 'hero-forms-bar', 'skill-selector-list', 'skill-detail-display',
  'loadout-selector', 'teamup-columns', 'dev-modal', 'dev-modal-close-btn',
  'share-link', 'patch-details', 'changed', 'favorites', 'load-status'
];

const missingIds = requiredIds.filter(id => !html.includes(`id="${id}"`));
if (missingIds.length > 0) {
  console.error('Missing IDs in index.html:', missingIds);
  process.exit(1);
}
console.log(`✓ All ${requiredIds.length} required interactive element IDs verified in index.html.`);

// Verify the exact artifact the browser requests, including cache keys.
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { digest } = require('./build_site');
const lookup = require('../js/translation-engine').stats(trans);
const read = p => fs.readFileSync(path.join(ROOT,p),'utf8').replace(/\r\n/g, '\n');
const roster = JSON.parse(read('data/roster.json'));
const fields = JSON.parse(read('data/search.json'));
assert.equal(roster.length, heroes.length);
for (const name of ['roster','search','translations','patch','i18n']) {
  assert.ok(html.includes('data-' + name + '="' + digest(read('data/' + name + '.json')) + '"'), name);
}
for (const file of ['app.js','styles.css','js/translation-engine.js','js/search.js','js/data-loader.js']) {
  assert.ok(html.includes(file + '?v=' + digest(read(file))), 'Stale cache key ' + file);
}
for (const [i,hero] of heroes.entries()) {
  const detail = read('data/heroes/' + hero.id + '.json');
  assert.deepEqual(JSON.parse(detail), hero);
  assert.equal(roster[i].id, hero.id);
  assert.equal(roster[i].version, digest(detail));
  assert.deepEqual(fields[hero.id], require('../js/search').fields(hero, lookup));
}

// Execute actual startup with storage disabled. Browser layout is tested separately.
async function bootstrap() {
  const nodes = new Map(), requests = [];
  function element() {
    return {
      classList: {toggle(){}, contains(){return false;}}, children: [], dataset: {},
      setAttribute(){}, getAttribute(){return null;}, addEventListener(){},
      querySelector(){return element();}, insertBefore(node){this.children.push(node);}
    };
  }
  const document = {
    readyState:'complete', documentElement:{}, addEventListener(){},
    querySelector:element, querySelectorAll:()=>[],
    createElement:()=>({content:{firstElementChild:element()}}),
    getElementById(id) {
      assert.ok(html.includes('id="' + id + '"'), id);
      if (!nodes.has(id)) nodes.set(id,element());
      return nodes.get(id);
    }
  };
  const errors = [];
  const context = vm.createContext({
    document, window:{addEventListener(){}}, URLSearchParams, location:{hash:''},
    console:{ error(...args){errors.push(args.join(' '));} },
    fetch:async url => {
      const name = url.split('?')[0];
      requests.push(name);
      return {ok:true, json:async()=>JSON.parse(read(name))};
    }
  });
  for (const [,src] of html.matchAll(/<script src="([^"?]+)\?v=/g)) {
    vm.runInContext(read(src), context, {filename:src,timeout:3000});
  }
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(errors,[]);
  assert.equal(nodes.get('hero-grid').children.length, heroes.length);
  assert.deepEqual(requests.sort(), ['data/i18n.json','data/patch.json','data/roster.json']);
  console.log('Startup, generated files and asset versions passed.');
}
bootstrap().catch(error=>{console.error(error); process.exitCode=1;});
