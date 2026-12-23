// Identical lookup rules in the browser, sync pipeline and CI.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RivalsTranslation = factory();
})(globalThis, function () {
  'use strict';
  const number = /\d+(?:\.\d+)?/g;
  const normalize = text => String(text ?? '').replace(/\s+/g, ' ').trim();
  const numbers = text => text.match(number) || [];
  const template = text => text.replace(number, '<NUM>');

  function substitute(text, old, next) {
    const translated = numbers(text);
    if (old.length !== next.length) return null;
    if (translated.length === old.length && old.every((n, i) => n === translated[i])) {
      let i = 0;
      return text.replace(number, () => next[i++]);
    }
    const map = new Map();
    for (const [i, value] of old.entries()) {
      if (!translated.includes(value) || (map.has(value) && map.get(value) !== next[i])) return null;
      map.set(value, next[i]);
    }
    return text.replace(number, n => map.get(n) ?? n);
  }

  function lookup(entries, { fold = false, patterns = [], numeric = true } = {}) {
    const exact = new Map(), templates = new Map(), cache = new Map();
    const key = s => fold ? normalize(s).toLowerCase().replace(/\.$/, '') : normalize(s);
    for (const [text, tr] of Object.entries(entries)) {
      if (!tr?.ko || !tr?.ja) continue;
      const k = key(text);
      if (!exact.has(k)) exact.set(k, tr);
      const old = numbers(k);
      if (numeric && old.length) {
        const t = template(k);
        if (!templates.has(t)) templates.set(t, []);
        templates.get(t).push({ old, tr });
      }
    }
    const rules = patterns.map(p => ({ ...p, rx: new RegExp(p.regex, 'i') }));
    function resolve(raw, lang) {
      const trimmed = normalize(raw);
      const k = key(trimmed);
      const direct = Object.hasOwn(entries, trimmed) && entries[trimmed]?.[lang];
      if (direct && direct !== trimmed) return direct;
      const matched = exact.get(k)?.[lang];
      if (matched && matched !== trimmed) return matched;
      const target = numbers(k);
      for (const rule of rules) {
        if (!rule.rx.test(trimmed) || !rule[lang]) continue;
        const result = trimmed.replace(rule.rx, rule[lang]);
        if (target.every(n => numbers(result).includes(n))) return result;
      }
      if (numeric && target.length) {
        for (const { old, tr } of templates.get(template(k)) || []) {
          const result = substitute(tr[lang], old, target);
          if (result) return result;
        }
      }
      return raw;
    }
    return (raw, lang) => {
      if (!raw || lang === 'en') return raw;
      const id = lang + '\n' + raw;
      if (!cache.has(id)) cache.set(id, resolve(raw, lang));
      return cache.get(id);
    };
  }

  function stats(bundle) {
    return {
      label: lookup(bundle.stat_labels, { fold: true, numeric: false, patterns: bundle.label_patterns }),
      value: lookup(bundle.stat_values, { fold: true, patterns: bundle.stat_patterns })
    };
  }

  function splitTier(text, tier) {
    const clean = normalize(text).replace(/^Base Effect\s*:\s*/i, '');
    const parts = clean.split(/\s*\b(?:E?nhanced) Effect\s*:\s*/i);
    return normalize(parts.length === 1 ? clean : parts[tier === 'enhanced' ? 1 : 0]);
  }

  function descriptions(skills, teamups) {
    const skill = lookup(skills);
    const tiers = { base: {}, enhanced: {} };
    // Only match verified English text. A loadout name survives balance changes.
    for (const [source, entry] of Object.entries(teamups)) {
      if (!/^Base Effect\s*:/i.test(source) || !/nhanced Effect\s*:/i.test(source)) continue;
      for (const tier of Object.keys(tiers)) {
        const text = splitTier(source, tier);
        if (text && entry[tier]) tiers[tier][text] = entry[tier];
      }
    }
    const translate = { skill, base: lookup(tiers.base), enhanced: lookup(tiers.enhanced) };
    return (text, type = 'skill') => ({
      ko: translate[type](text, 'ko'),
      ja: translate[type](text, 'ja')
    });
  }
  return { normalize, numbers, lookup, stats, splitTier, descriptions };
});
