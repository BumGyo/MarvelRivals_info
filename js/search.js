(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RivalsSearch = factory();
})(globalThis, function () {
  'use strict';
  const aliases = {
    'DOCTOR STRANGE': ['닥스', 'dr strange'], 'IRON MAN': ['아맨', '토니 스타크'],
    'SPIDER-MAN': ['스파', '스파이디', '피터 파커', 'spidey'],
    'CAPTAIN AMERICA': ['캡아', '캡틴', 'cap'], 'CLOAK & DAGGER': ['클대', '클앤대', 'cloak and dagger'],
    'INVISIBLE WOMAN': ['인우', '수잔', 'sue storm'], 'WINTER SOLDIER': ['버키', 'bucky'],
    'SCARLET WITCH': ['완다', 'wanda'], 'BLACK PANTHER': ['블팬'], 'BLACK WIDOW': ['블위'],
    'JEFF THE LAND SHARK': ['상어', '제프'], 'MISTER FANTASTIC': ['mr fantastic'],
    'PENI PARKER': ['페니', 'peni'], 'LUNA SNOW': ['루나'], 'HULK': ['배너', 'banner']
  };
  const initials = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  const normalize = s => s.toLowerCase().replace(/[\s\-‐‑・&.'’()]+/g, '');
  const join = words => [...new Set(words.filter(Boolean).map(normalize))].join('|');
  function fields(hero, translations) {
    const titles = [hero.id, hero.role, ...Object.values(hero.role_name)];
    const partners = [], descriptions = [];
    function collect(skill) {
      titles.push(skill.name, skill.key, ...Object.values(skill.key_trans || {}));
      descriptions.push(skill.description, ...Object.values(skill.description_trans));
      for (const [key] of skill.stats) {
        descriptions.push(key, translations.label(key, 'ko'), translations.label(key, 'ja'));
      }
      if (skill.upgrade) collect(skill.upgrade);
      if (skill.partner_name) partners.push(...Object.values(skill.partner_name));
    }
    for (const form of hero.forms || [hero]) {
      if (form !== hero) titles.push(...Object.values(form.names));
      form.skills.forEach(collect);
    }
    hero.teamups.forEach(collect);
    return [join(titles), join(partners), join(descriptions)];
  }
  function index(hero) {
    const ko = normalize(hero.names.ko);
    const consonants = ko.replace(/[가-힣]/g, c => initials[Math.floor((c.charCodeAt(0) - 44032) / 588)]);
    return [...Object.values(hero.names), ...(aliases[hero.name] || []), consonants].map(normalize);
  }
  function rank(names, fields, query) {
    if (query === '쿨다운' || query === '쿨타임') query = 'cooldown';
    if (!query || names.includes(query)) return 0;
    if (names.some(n => n.startsWith(query))) return 1;
    if (names.some(n => n.includes(query))) return 2;
    const i = fields?.findIndex(f => f.includes(query)) ?? -1;
    return i < 0 ? Infinity : 3 + i;
  }
  return { normalize, fields, index, rank };
});
