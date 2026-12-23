#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const engine = require('../js/translation-engine');
const skills = require('../data/translations/skills.json');
const teamups = require('../data/translations/teamups.json');
const stats = require('../data/translations/stats.json');
const bundle = require('../data/translations.json');
const translate = engine.descriptions(skills, teamups);
const runtime = engine.stats(bundle);

function purity(obj, where) {
  if (!obj || typeof obj !== 'object') return;
  if (typeof obj.ko === 'string') assert.doesNotMatch(obj.ko, /[ぁ-ヺ]|의 스킬입니다/, where);
  if (typeof obj.ja === 'string') assert.doesNotMatch(obj.ja, /[가-힣ㄱ-ㅎ]|追加空力|のスキルです/, where);
  for (const [key, child] of Object.entries(obj)) purity(child, where + '/' + key);
}

function audit(heroes) {
  const missing = [];
  let checked = 0;
  purity({ heroes, skills, teamups, stats, bundle }, 'translations');
  assert.deepEqual(bundle.stat_values, stats.values);
  assert.deepEqual(bundle.stat_patterns, stats.patterns);
  assert.deepEqual(bundle.label_patterns, stats.label_patterns);
  const labels = Object.entries(stats.labels).filter(([k, v]) => v && (v.ko.trim() !== k.trim() || v.ja.trim() !== k.trim()));
  assert.deepEqual(bundle.stat_labels, Object.fromEntries(labels.map(([k, v]) => [k, {ko:v.ko.trim(), ja:v.ja.trim()}])));
  for (const hero of heroes) {
    function check(field, original, result, location, lang) {
      checked++;
      if (!result?.trim() || result === original) missing.push({ hero: hero.name, location, field, lang, original });
    }
    function ability(item, context) {
      const location = [context, item.name, item.tier].filter(Boolean).join(' / ');
      assert.doesNotMatch(item.description, /\{Jump\}|(?:Base|E?nhanced) Effect\s*:/i, location);
      const expected = translate(item.description, item.tier);
      assert.deepEqual(item.description_trans, expected, 'Run post_process.js for ' + location);
      for (const lang of ['ko', 'ja']) {
        check('description', item.description, expected[lang], location, lang);
        if (item.partner_name) check('partner', item.partner_name.en, item.partner_name[lang], location, lang);
        for (const [key, value] of item.stats) {
          check('label', key, runtime.label(key, lang), location, lang);
          if (/[a-z]{3}/i.test(value)) check('value', value, runtime.value(value, lang), location + ' / ' + key, lang);
        }
      }
      if (item.upgrade) ability(item.upgrade, context);
    }
    for (const lang of ['ko','ja']) check('name', hero.name, hero.names[lang], '', lang);
    for (const form of hero.forms || [hero]) {
      for (const skill of form.skills) ability(skill, form.name);
    }
    for (const item of hero.teamups) ability(item, 'Team-Up ' + item.loadout_number);
  }
  return { checked, missing };
}

if (require.main === module) {
  const { checked, missing } = audit(require('../data/heroes.json'));
  fs.writeFileSync(path.join(__dirname, '../data/untranslated.json'), JSON.stringify(missing, null, 2) + '\n');
  console.log(checked + ' localization checks, ' + missing.length + ' missing.');
  for (const item of missing.slice(0, 20)) console.warn('::warning::' + JSON.stringify(item));
  if (process.env.GITHUB_STEP_SUMMARY) {
    const lines = missing.slice(0, 100).map(m => '- ' + [m.hero,m.location,m.lang,m.field,m.original].join(' · ').replace(/[<>\r\n]/g,' '));
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, ['## 미번역 ' + missing.length + '건', ...lines, ''].join('\n'));
  }
  // New text can ship with an English fallback. A broken dictionary must never ship.
  if (!checked || missing.length > Math.max(20, checked * 0.02) ||
      missing.filter(m => m.field === 'description').length > 60) process.exitCode = 1;
}
module.exports = { audit };
