#!/usr/bin/env node
// Generate static files for GitHub Pages. Only gameplay changes advance the patch date.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const search = require('../js/search');
const { splitTier, normalize, stats } = require('../js/translation-engine');
const root = path.join(__dirname, '..');
const file = p => path.join(root, p);
const read = p => fs.readFileSync(file(p), 'utf8').replace(/\r\n/g, '\n');
const digest = text => createHash('sha256').update(text).digest('hex').slice(0, 12);
const version = p => digest(read(p));
function write(p, text) {
  if (!fs.existsSync(file(p)) || read(p) !== text) fs.writeFileSync(file(p), text);
}

function snapshot(hero) {
  const result = new Map();
  function add(section, label, value, localized) {
    // Preserve repeated labels without making unrelated row insertions count as changes.
    let n = 0, key;
    do { key = JSON.stringify([section, label, n++]); } while (result.has(key));
    result.set(key, { section, label, value, localized });
  }
  function ability(s, prefix) {
    const section = [...prefix, s.name, s.tier].filter(Boolean).join(' · ');
    add(section, 'Description', splitTier(s.description, s.tier).replace(/\{Jump\}/g, 'Jump'), s.description_trans);
    if (s.key) add(section, 'Key', s.key);
    // Partner names are inferred from the enhanced text. Corrections to that
    // inference are not balance changes. The source description is compared above.
    let group = '';
    for (const [k,v] of s.stats) {
      if (!v) group = k;
      else add(group ? section + ' · ' + group : section, k, normalize(v));
    }
    if (s.upgrade) ability(s.upgrade, prefix);
  }
  add('', 'Role', hero.role);
  for (const form of hero.forms || [hero]) {
    const name = form === hero ? '' : form.name;
    for (const [k,v] of Object.entries(form.base_stats)) add(name, k, v);
    for (const skill of form.skills) ability(skill, [name]);
  }
  for (const t of hero.teamups) ability(t, ['Team-Up ' + t.loadout_number]);
  return result;
}

function changes(previous, current) {
  const byId = new Map(previous.map(h => [h.id, h]));
  const changed = {};
  for (const h of current) {
    const old = byId.get(h.id);
    if (!old) { changed[h.id] = [{section: h.name, label: 'New hero', before: null, after: h.name}]; continue; }
    const before = snapshot(old), after = snapshot(h), rows = [];
    for (const key of new Set([...before.keys(), ...after.keys()])) {
      const a = before.get(key), b = after.get(key);
      if (a?.value === b?.value) continue;
      const {section, label} = a || b;
      const row = { section, label, before: a?.value ?? null, after: b?.value ?? null };
      if (a?.localized) row.beforeText = a.localized;
      if (b?.localized) row.afterText = b.localized;
      rows.push(row);
    }
    if (rows.length) changed[h.id] = rows;
  }
  return changed;
}

function build() {
  const heroes = JSON.parse(read('data/heroes.json'));
  const args = process.argv.slice(2);
  const option = key => args.includes(key) ? args[args.indexOf(key)+1] : null;
  const ref = option('--previous') || 'HEAD';
  const previous = JSON.parse(execFileSync('git', ['show', ref + ':data/heroes.json'], {cwd:root, maxBuffer:32e6}));
  const changed = changes(previous, heroes);
  const patchPath = 'data/patch.json';
  const patch = fs.existsSync(file(patchPath)) ? JSON.parse(read(patchPath)) : { date:null, changed:{} };
  if (Object.keys(changed).length && JSON.stringify(changed) !== JSON.stringify(patch.changed)) {
    patch.date = option('--date') || new Date().toISOString().slice(0,10);
    patch.changed = changed;
  }
  write(patchPath, JSON.stringify(patch, null, 2) + '\n');
  fs.mkdirSync(file('data/heroes'), { recursive:true });
  const fields = {};
  const translations = stats(JSON.parse(read('data/translations.json')));
  const roster = heroes.map(hero => {
    const {id, name, names, role, roles, avatar, base_stats} = hero;
    const detail = JSON.stringify(hero);
    write('data/heroes/' + id + '.json', detail);
    fields[id] = search.fields(hero, translations);
    return { id, name, names, role, roles, avatar, base_stats, version: digest(detail) };
  });
  write('data/roster.json', JSON.stringify(roster));
  write('data/search.json', JSON.stringify(fields));
  let html = read('index.html').replace(/(src|href)="((?:js\/[\w-]+\.js|app\.js|styles\.css))(?:\?v=\w+)?"/g,
    (_, attr, src) => attr + '="' + src + '?v=' + version(src) + '"');
  for (const name of ['roster','search','patch','i18n','translations']) {
    const attr = 'data-' + name + '=';
    if (!html.includes(attr)) throw Error('Missing ' + attr);
    html = html.replace(new RegExp(attr + '"[^"]*"'), attr + '"' + version('data/' + name + '.json') + '"');
  }
  write('index.html', html);
  const names = heroes.filter(h => changed[h.id]).map(h => h.name);
  console.log('Gameplay changes:', names.length, names.join(', '));
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '\n## 변경된 영웅 ' + names.length + '명\n' + names.join(', ') + '\n');
  }
}
if (require.main === module) build();
module.exports = { changes, digest };
