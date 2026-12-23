#!/usr/bin/env node
/**
 * Marvel Rivals Database - Post-Processing Pipeline
 * 1. Splits Deadpool into 3 role-based heroes using live official raw_forms stats.
 * 2. Consolidates Deadpool's skills per role with .upgrade property for the ⭐ toggle.
 * 3. Builds multi-form structures dynamically from live raw_forms (Hulk, Black Cat, Magik, Cloak & Dagger, Gambit, White Fox).
 * 4. Splits combined English Team-Up descriptions into Base / Enhanced per tier & enriches partner metadata.
 * 5. Embeds KR/JP skill & team-up translations (with positional + value numerical patch resilience).
 * 6. Strips redundant raw_forms / duplicate form skills and validates the candidate before publishing it.
 */

const fs = require('fs');
const path = require('path');


const rootDir = path.resolve(__dirname, '..');
const heroesPath = path.join(rootDir, 'data', 'heroes.json');
console.log('=== [START] Post-Processing Pipeline ===');

function normalizeCardImage(hero) {
  if (!hero || typeof hero.avatar !== 'string') return;
  if (hero.avatar.includes('/card-image')) return;
  if (typeof hero.full_img === 'string' && hero.full_img.includes('/card-image')) {
    hero.avatar = hero.full_img;
  }
}

function formAt(forms, index) {
  const matches = forms?.filter((f, i) => (f.index ?? i) === index);
  if (matches?.length !== 1) throw new Error('Missing or duplicate variant ' + index);
  const [form] = matches;
  if (!form?.stats?.Health || !form.stats['Movement Speed']) {
    throw new Error('Missing health or speed for variant ' + index + ' (' + (form?.name || 'unknown') + ')');
  }
  return form;
}

function getDynamicFormStats(forms, index) {
  const stats = formAt(forms, index).stats;
  return {
    Health: stats.Health,
    'Movement Speed': stats['Movement Speed'],
    'Movement Mode': stats['Movement Mode'] || 'Ground'
  };
}

const rawPath = path.join(rootDir, 'data', 'heroes.raw.json');
const sourcePath = fs.existsSync(rawPath) ? rawPath : heroesPath;
const heroes = JSON.parse(fs.readFileSync(sourcePath, 'utf-8'));


if (!Array.isArray(heroes) || heroes.length < 50) {
  console.error(`[FATAL ERROR] heroes.json has invalid hero count (${heroes ? heroes.length : 0} < 50). Aborting.`);
  process.exit(1);
}

console.log('Loaded ' + heroes.length + ' heroes from ' + path.basename(sourcePath));
heroes.forEach(normalizeCardImage);

// -------------------------------------------------------------
// Step 1: Split Deadpool into 3 role-specific heroes with live stats
// -------------------------------------------------------------
const rawDeadpoolIdx = heroes.findIndex(h =>
  h.id === '3fwwmrinftem5' ||
  h.id === '3ef6b679-d1b4-4757-a8ee-0ea53379c754' ||
  (h.names && h.names.en === 'DEADPOOL' && h.skills && h.skills.length >= 20)
);

if (rawDeadpoolIdx !== -1) {
  const dp = heroes[rawDeadpoolIdx];
  console.log(`Splitting combined Deadpool (skills: ${dp.skills.length}) into 3 roles...`);

  if (dp.raw_forms?.length !== 9) throw new Error('Unexpected Deadpool form count');
  for (let i = 0; i < 9; i++) formAt(dp.raw_forms, i);
  if (dp.skills.some(s => !Number.isInteger(s.form_index) || s.form_index < 0 || s.form_index > 8)) throw new Error('Unknown Deadpool variant');
  const clone = structuredClone;

  function buildRoleSkills(dpSkills, startForm) {
    const l1 = dpSkills.filter(s => s.form_index === startForm);
    const l2 = dpSkills.filter(s => s.form_index === startForm + 1);
    const up = dpSkills.filter(s => s.form_index === startForm + 2);

    function pairUpgrade(baseSkill) {
      if (!baseSkill) return null;
      const s = clone(baseSkill);
      const baseClean = baseSkill.name.trim();
      const upSkill = up.find(u => u.key === s.key &&
        u.name.replace(/\s*(?:-\s*|\s+)UPGRADED$/i, '').trim() === baseClean);

      if (upSkill) {
        s.upgrade = {
          name: upSkill.name,
          icon: upSkill.icon || s.icon,
          description: upSkill.description,
          stats: clone(upSkill.stats || [])
        };
      }
      return s;
    }

    if (!l1.length || !l2.length || !up.length) throw new Error('Missing Deadpool variant ' + startForm);
    const bases = new Map();
    for (const skill of [...l1, ...l2]) {
      const key = skill.key + ':' + skill.name;
      if (!bases.has(key)) bases.set(key, pairUpgrade(skill));
    }
    const keyOrder = [...new Set([...l1, ...l2].map(s => s.key))];
    const result = [...bases.values()].sort((a, b) => keyOrder.indexOf(a.key) - keyOrder.indexOf(b.key));
    if (up.some(u => !result.some(s => s.upgrade?.name === u.name))) throw new Error('Unmatched Deadpool upgrade');
    return result;
  }

  const dpRoles = [
    {
      id: 'deadpool-vanguard',
      en: 'DEADPOOL (VANGUARD)',
      ko: '데드풀 (뱅가드)',
      ja: 'デッドプール (ヴァンガード)',
      role: 'VANGUARD',
      role_name: { en: 'Vanguard', ko: '뱅가드 (돌격)', ja: 'ヴァンガード (タンク)' },
      rawFormIdx: 0,
      startForm: 0
    },
    {
      id: 'deadpool-duelist',
      en: 'DEADPOOL (DUELIST)',
      ko: '데드풀 (듀얼리스트)',
      ja: 'デッドプール (デュエリスト)',
      role: 'DUELIST',
      role_name: { en: 'Duelist', ko: '듀얼리스트 (공격)', ja: 'デュエリスト (DPS)' },
      rawFormIdx: 3,
      startForm: 3
    },
    {
      id: 'deadpool-strategist',
      en: 'DEADPOOL (STRATEGIST)',
      ko: '데드풀 (전략가)',
      ja: 'デッドプール (ストラテジスト)',
      role: 'STRATEGIST',
      role_name: { en: 'Strategist', ko: '전략가 (지원)', ja: 'ストラテジスト (サポート)' },
      rawFormIdx: 6,
      startForm: 6
    }
  ];

  const splitHeroes = dpRoles.map(cfg => ({
    id: cfg.id,
    name: cfg.en,
    avatar: dp.avatar,
    full_img: dp.full_img || dp.avatar,
    names: { en: cfg.en, ko: cfg.ko, ja: cfg.ja },
    role: cfg.role,
    roles: [cfg.role],
    role_name: cfg.role_name,
    base_stats: getDynamicFormStats(dp.raw_forms, cfg.rawFormIdx),
    skills: buildRoleSkills(dp.skills, cfg.startForm),
    teamups: clone(dp.teamups || [])
  }));

  heroes.splice(rawDeadpoolIdx, 1, ...splitHeroes);
  console.log('✓ Split Deadpool into 3 role-specific entries with live official base_stats.');
}

// -------------------------------------------------------------
// Step 2: Build Multi-Form Heroes Dynamically from raw_forms
// -------------------------------------------------------------
const MULTI_FORM_CONFIGS = {
  HULK: {
    primaryFormIdx: 1,
    forms: [
      { form_id: 0, en: 'Bruce Banner', ko: '브루스 배너', ja: 'ブルース・バナー' },
      { form_id: 1, en: 'Hero Hulk', ko: '히어로 헐크', ja: 'ヒーロー・ハルク' },
      { form_id: 2, en: 'Monster Hulk', ko: '몬스터 헐크', ja: 'モンスター・ハルク' }
    ]
  },
  'BLACK CAT': {
    primaryFormIdx: 0,
    forms: [
      { form_id: 0, en: 'Claw Stance', ko: '클로 폼 (근접)', ja: 'クローフォーム (近接)' },
      { form_id: 1, en: 'Whip Stance', ko: '채찍 폼 (중거리)', ja: 'ウィップフォーム (中距離)' },
      { form_id: 2, en: 'Gilded Deal', ko: '내부자 거래 (암시장)', ja: 'インサイダー取引 (闇市)' }
    ]
  },
  MAGIK: {
    primaryFormIdx: 0,
    forms: [
      { form_id: 0, en: 'Magik', ko: '일반 매직', ja: '通常マジック' },
      { form_id: 1, en: 'Darkchild', ko: '다크차일드 폼', ja: 'ダークチャイルド' }
    ]
  },
  'CLOAK & DAGGER': {
    primaryFormIdx: 0,
    forms: [
      { form_id: 0, en: 'Cloak', ko: '클록', ja: 'クローク' },
      { form_id: 1, en: 'Dagger', ko: '대거', ja: 'ダガー' }
    ]
  },
  GAMBIT: {
    primaryFormIdx: 0,
    forms: [
      { form_id: 0, en: 'Normal Stance', ko: '기본 폼', ja: '通常フォーム' },
      { form_id: 1, en: 'Charged Cards', ko: '강화 카드 폼', ja: 'チャージカード' }
    ]
  },
  'WHITE FOX': {
    primaryFormIdx: 0,
    forms: [
      { form_id: 0, en: 'Human Form', ko: '인간 형태', ja: '人間形態' },
      { form_id: 1, en: 'Kumiho Form', ko: '구미호 폼', ja: '九尾の狐' }
    ]
  }
};

heroes.forEach(h => {
  const hName = (h.names?.en || h.name || '').toUpperCase();
  const cfg = MULTI_FORM_CONFIGS[hName];
  if (cfg && (!h.forms || h.forms.length === 0)) {
    if (h.raw_forms?.length !== cfg.forms.length) throw new Error('Unexpected form count for ' + hName);
    const rawSkills = h.skills || [];
    const unassigned = rawSkills.filter(s => !cfg.forms.some(f => f.form_id === s.form_index));
    if (unassigned.length) throw new Error(hName + ' has unmapped skills: ' + unassigned.map(s => s.name));
    h.forms = cfg.forms.map(fc => ({
      form_id: fc.form_id,
      name: fc.en,
      names: { en: fc.en, ko: fc.ko, ja: fc.ja },
      avatar: formAt(h.raw_forms, fc.form_id).avatar || h.avatar,
      base_stats: getDynamicFormStats(h.raw_forms, fc.form_id),
      skills: rawSkills.filter(s => s.form_index === fc.form_id)
    }));
    // Sync hero card base_stats with primary form so card and modal always match
    if (h.forms[cfg.primaryFormIdx]) {
      h.base_stats = { ...h.forms[cfg.primaryFormIdx].base_stats };
    }
    // Avoid duplicating primary form skills in top-level h.skills
    h.skills = [];
    console.log(`✓ Configured ${hName} forms dynamically from live raw_forms.`);
  }
});

// -------------------------------------------------------------
// Step 3: Apply Translations & Clean Team-Up Descriptions
// -------------------------------------------------------------
const { descriptions, splitTier } = require('../js/translation-engine');
const translate = descriptions(require('../data/translations/skills.json'), require('../data/translations/teamups.json'));
const names = new Map(heroes.map(h => [h.name.toUpperCase(), h.names]));
names.set('DEADPOOL', { en: 'DEADPOOL', ko: '데드풀', ja: 'デッドプール' });

function translateSkill(s) {
  delete s.type;
  delete s.form_index;
  s.description = s.description.replace(/\{Jump\}/g, 'Jump');
  s.description_trans = translate(s.description);
  if (s.upgrade) translateSkill(s.upgrade);
}

for (const h of heroes) {
  if (h.raw_forms && !h.forms && h.skills.some(s => s.form_index > 0)) {
    throw new Error('Unmapped variants: ' + h.name);
  }
  delete h.raw_forms;
  h.skills.forEach(translateSkill);
  for (const form of h.forms || []) form.skills.forEach(translateSkill);
  for (const t of h.teamups) {
    if (!['base', 'enhanced'].includes(t.tier)) throw new Error('Unexpected team-up tier: ' + t.tier);
    t.description = splitTier(t.description, t.tier);
    t.description_trans = translate(t.description, t.tier);
    const partner = h.teamups.find(other => other.loadout_number === t.loadout_number && other.tier === 'enhanced');
    const name = partner?.partner_name?.en || t.partner_name?.en || '';
    t.partner_name = names.get(name.toUpperCase()) || { ...t.partner_name, en: name.toUpperCase() };
  }
}

const formatted = JSON.stringify(heroes, null, 2).replace(
  /\[\n\s+("(?:\\.|[^"\\])*"),\n\s+("(?:\\.|[^"\\])*")\n\s+\]/g,
  '[$1, $2]'
);
const pending = heroesPath + '.tmp';
fs.writeFileSync(pending, formatted);
try {
  // Validate the candidate before replacing the last working database.
  require('node:child_process').execFileSync(process.env.PYTHON || 'python',
    [path.join(__dirname, 'validate_heroes.py'), pending, heroesPath],
    { stdio: 'inherit', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  fs.renameSync(pending, heroesPath);
  if (sourcePath === rawPath) fs.unlinkSync(rawPath);
} finally {
  if (fs.existsSync(pending)) fs.unlinkSync(pending);
}
console.log('Processed ' + heroes.length + ' heroes.');
