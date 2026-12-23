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
  'favorites', 'load-status'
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
const read = p => fs.readFileSync(path.join(ROOT,p),'utf8').replace(/\r\n/g, '\n');
for (const name of ['heroes','translations','i18n']) {
  assert.ok(html.includes('data-' + name + '="' + digest(read('data/' + name + '.json')) + '"'), name);
}
for (const file of ['app.js','styles.css','js/translation-engine.js','js/search.js','js/data-loader.js']) {
  assert.ok(html.includes(file + '?v=' + digest(read(file))), 'Stale cache key ' + file);
}
// Execute actual startup with storage disabled. Browser layout is tested separately.
async function start(hash = '') {
  const nodes = new Map(), requests = [];
  const location = {hash};
  const history = {
    pushState(state, title, hash) { this.state = state; location.hash = hash; },
    replaceState(state, title, hash) { this.pushState(state, title, hash); }
  };
  function element() {
    const classes = new Set();
    return {
      classList: {
        add(name){classes.add(name);}, remove(name){classes.delete(name);},
        toggle(name,on){if (on) classes.add(name); else classes.delete(name);},
        contains(name){return classes.has(name);}
      },
      children: [], dataset: {}, style:{}, focus(){}, listeners:{},
      setAttribute(){}, getAttribute(){return null;}, addEventListener(type,fn){this.listeners[type] = fn;},
      querySelector(){return element();}, insertBefore(node){this.children.push(node);}
    };
  }
  const document = {
    readyState:'complete', documentElement:{}, body:element(), addEventListener(){},
    querySelector:element, querySelectorAll:()=>[],
    createElement:()=>({content:{firstElementChild:element()}}),
    getElementById(id) {
      const selector = 'id="' + id + '"';
      assert.ok(html.includes(selector) || [...nodes.values()].some(node => node.innerHTML?.includes(selector)), id);
      if (!nodes.has(id)) nodes.set(id,element());
      return nodes.get(id);
    }
  };
  const errors = [];
  const context = vm.createContext({
    document, window:{addEventListener(){}}, URLSearchParams, location, history,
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
  const expected = ['data/heroes.json','data/i18n.json','data/translations.json'];
  assert.deepEqual(requests.sort(), expected);
  return { nodes, requests, expected, location };
}

async function bootstrap() {
  const {nodes, requests, expected, location} = await start();
  // No await here. Even a cached Promise would defer rendering beyond the click.
  const grid = nodes.get('hero-grid');
  for (const [index, hero] of heroes.entries()) {
    const card = grid.children[index];
    card.dataset.id = hero.id;
    grid.listeners.click({target:{closest:selector => selector === '.hero-card' ? card : null}});
    assert.ok(nodes.get('hero-modal').classList.contains('open'));
    assert.equal(nodes.get('modal-hero-name').textContent, hero.names.ko);
    assert.ok(nodes.get('skill-detail-display').innerHTML.includes('skill-header-info'));
  }
  assert.deepEqual(requests.sort(), expected);
  console.log(heroes.length + ' heroes opened synchronously without additional JSON requests.');

  // Reopen the exact address in a fresh app instance, with no shared in-memory state.
  function openHero(name) {
    const card = grid.children[heroes.findIndex(hero => hero.name === name)];
    grid.listeners.click({target:{closest:selector => selector === '.hero-card' ? card : null}});
  }
  function choose(id, index) {
    nodes.get(id).listeners.click({target:{closest:()=>({getAttribute:()=>String(index)})}});
  }
  async function checkAddress(ids) {
    const reopened = await start(location.hash);
    assert.ok(reopened.nodes.get('hero-modal').classList.contains('open'));
    for (const id of ids) assert.equal(reopened.nodes.get(id).innerHTML, nodes.get(id).innerHTML, id);
  }
  openHero('HULK');
  choose('hero-forms-bar', 0);
  choose('skill-selector-list', 1);
  assert.match(location.hash, /form=0&skill=/);
  await checkAddress(['hero-forms-bar','skill-detail-display']);
  const teamTab = nodes.get('tab-btn-teamups');
  teamTab.dataset.tab = 'teamups';
  teamTab.listeners.click();
  choose('loadout-selector', 2);
  assert.match(location.hash, /form=0&loadout=2/);
  await checkAddress(['modal-base-stats','loadout-selector','teamup-columns']);
  openHero('DEADPOOL (DUELIST)');
  choose('skill-detail-display', 0);
  assert.match(location.hash, /upgrade=1/);
  await checkAddress(['skill-detail-display']);
  console.log('Address bar links restore forms, skills, team-ups and upgrades.');
}
bootstrap().catch(error=>{console.error(error); process.exitCode=1;});
