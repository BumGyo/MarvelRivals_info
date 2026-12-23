/**
 * MARVEL RIVALS SKILL & TEAM-UP DATABASE - APP LOGIC
 * Lightweight, zero-dependency vanilla JS application.
 * Supports Korean (KO), Japanese (JA), and English (EN).
 */

(function () {
  'use strict';

  // Application State
  let heroesData = [];
  let i18nData = {};
  let currentLang = normalizeLang(stored('mr_db_lang') || 'ko');
  let currentRole = 'ALL';
  let searchQuery = '';
  let selectedHero = null;
  let currentFormIndex = 0;
  let selectedSkillIndex = 0;
  let selectedSkillIsUpgraded = false;
  let selectedLoadout = 1;
  let lastFocusedElement = null;
  const loader = RivalsData(document.querySelector('script[data-roster]').dataset);
  const cardCache = new Map();
  let patch = { changed: {} };
  let searchFields;
  let stats;
  let navigation = 0;
  let favoritesOnly = false, changedOnly = false;
  let favorites = new Set();
  try {
    const saved = JSON.parse(stored('mr_db_favorites'));
    if (Array.isArray(saved)) favorites = new Set(saved);
  } catch { /* Invalid preference. Keep the in-memory default. */ }

  function stored(key, value) {
    try {
      if (value === undefined) return localStorage.getItem(key);
      localStorage.setItem(key, value);
    } catch { /* Storage can be disabled in private mode. */ }
  }

  const favoriteFilter = document.getElementById('favorites');
  const patchFilter = document.getElementById('changed');
  const shareLink = document.getElementById('share-link');
  const loadStatus = document.getElementById('load-status');
  const modalBody = document.getElementById('modal-body');
  const patchDetails = document.getElementById('patch-details');

  // DOM Elements
  const logoBtn = document.getElementById('logo-btn');
  const siteLogoSubtitle = document.getElementById('site-logo-subtitle');
  const heroGrid = document.getElementById('hero-grid');
  const heroSearchInput = document.getElementById('hero-search-input');
  const heroesCountEl = document.getElementById('heroes-count');
  const langBtns = document.querySelectorAll('.lang-btn');
  const roleBtns = document.querySelectorAll('.role-btn');

  // Hero Modal Elements
  const modalOverlay = document.getElementById('hero-modal');
  const modalContainer = document.getElementById('modal-container');
  const modalCloseBtn = document.getElementById('modal-close-btn');
  const modalHeroAvatar = document.getElementById('modal-hero-avatar');
  const modalHeroName = document.getElementById('modal-hero-name');
  const modalHeroSubname = document.getElementById('modal-hero-subname');
  const modalBaseStats = document.getElementById('modal-base-stats');
  const tabBtnSkills = document.getElementById('tab-btn-skills');
  const tabBtnTeamups = document.getElementById('tab-btn-teamups');
  const viewSkills = document.getElementById('view-skills');
  const viewTeamups = document.getElementById('view-teamups');
  const heroFormsBar = document.getElementById('hero-forms-bar');
  const skillSelectorList = document.getElementById('skill-selector-list');
  const skillDetailDisplay = document.getElementById('skill-detail-display');
  const loadoutSelector = document.getElementById('loadout-selector');
  const teamupColumns = document.getElementById('teamup-columns');

  // Developer Info Modal Elements
  const devInfoBtn = document.getElementById('dev-info-btn');
  const devModal = document.getElementById('dev-modal');
  const devModalCloseBtn = document.getElementById('dev-modal-close-btn');

  const KEY_ORDER = {
    'Left Click': 1,
    'Right Click': 2,
    'Q': 3,
    'SHIFT': 4,
    'Shift': 4,
    'E': 5,
    'F': 6,
    'C': 7,
    'Space': 8,
    'SPACE': 8,
    'V': 9,
    'X': 10,
    'Z': 11,
    'Passive': 20,
    'PASSIVE': 20
  };

  const KEY_FALLBACK_TRANS = {
    'Left Click': { ko: '마우스 좌클릭', ja: '左クリック' },
    'Right Click': { ko: '마우스 우클릭', ja: '右クリック' },
    'Q': { ko: 'Q (궁극기)', ja: 'Q (アルティメット)' },
    'SHIFT': { ko: 'Shift', ja: 'Shift' },
    'Shift': { ko: 'Shift', ja: 'Shift' },
    'SPACE': { ko: 'Space', ja: 'Space' },
    'Space': { ko: 'Space', ja: 'Space' },
    'Passive': { ko: '패시브', ja: 'パッシブ' },
    'PASSIVE': { ko: '패시브', ja: 'パッシブ' },
    'None': { ko: '패시브', ja: 'パッシブ' }
  };

  function normalizeLang(lang) {
    if (lang === 'jp') return 'ja';
    if (lang === 'kr') return 'ko';
    return (lang === 'ko' || lang === 'ja' || lang === 'en') ? lang : 'ko';
  }

  function getUiText() {
    return i18nData[currentLang] || i18nData.en || {};
  }

  function getStatHighlightClass(rawKey) {
    const lower = rawKey.toLowerCase();
    if (lower === 'damage' || lower.endsWith(' damage')) return 'highlight-damage';
    if (lower === 'cooldown' || lower === 'cd' || lower === 'cooldowns') return 'highlight-cooldown';
    if (lower === 'healing' || lower === 'healing amount' || lower.endsWith(' range') || lower === 'range') return 'highlight-range';
    if (lower === 'projectile speed' || lower === 'fire rate' || lower === 'attack interval') return 'highlight-speed';
    if (lower === 'ammo' || lower === 'ammo consumption') return 'highlight-ammo';
    return '';
  }

  function getStatEntries(stats) {
    if (!stats) return [];
    if (Array.isArray(stats)) return stats;
    return Object.entries(stats);
  }

  function translateKeyName(rawKey, keyTransObj, lang) {
    if (!rawKey) return '';
    if (lang === 'en') return rawKey === 'None' ? 'Passive' : rawKey;
    if (keyTransObj && keyTransObj[lang] && keyTransObj[lang] !== rawKey) {
      return keyTransObj[lang];
    }
    return KEY_FALLBACK_TRANS[rawKey]?.[lang] || rawKey;
  }

  let searchLoading = false;
  async function loadSearch() {
    if (searchFields || searchLoading) return;
    searchLoading = true;
    try {
      searchFields = await loader.load('search');
      if (loadStatus.textContent === getUiText().searchError) loadStatus.textContent = '';
      if (searchQuery) renderHeroGrid();
    } catch {
      if (searchQuery) loadStatus.textContent = getUiText().searchError;
    } finally {
      searchLoading = false;
    }
  }

  async function init() {
    try {
      [heroesData, i18nData, patch] = await Promise.all([
        loader.load('roster'), loader.load('i18n'),
        loader.load('patch').catch(() => ({changed:{}}))
      ]);
      if (!heroesData.length) throw Error('Empty roster');
      for (const hero of heroesData) hero.searchNames = RivalsSearch.index(hero);
      setupEventListeners();
      applyLanguage(currentLang);
      renderHeroGrid();
      syncModalWithHash();
    } catch (err) {
      console.error('Initialization error:', err);
      const t = getUiText();
      heroesCountEl.textContent = '—';
      heroGrid.innerHTML = `
        <div class="empty-state error-state">
          <h3>⚠️ ${escapeHtml(t.loadErrorTitle || '데이터를 불러오는 데 실패했습니다.')}</h3>
          <p>${escapeHtml(err.message)}</p>
        </div>
      `;
    }
  }

  /**
   * Setup Delegated & Global Event Listeners
   */
  function setupEventListeners() {
    document.addEventListener('error', e => {
      const image = e.target;
      if (image.tagName === 'IMG' && !image.src.endsWith('/assets/ignite_icon.png')) {
        image.src = 'assets/ignite_icon.png';
      }
    }, true);
    heroSearchInput.addEventListener('focus', loadSearch);
    favoriteFilter.addEventListener('click', () => {
      favoritesOnly = !favoritesOnly;
      renderHeroGrid();
    });
    patchFilter.addEventListener('click', () => {
      changedOnly = !changedOnly;
      renderHeroGrid();
    });
    shareLink.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(location.href);
        shareLink.textContent = getUiText().copied;
        setTimeout(() => { shareLink.textContent = getUiText().share; }, 1600);
      } catch { window.prompt(getUiText().share, location.href); }
    });
    loadStatus.addEventListener('click', e => {
      if (e.target.matches('button')) syncModalWithHash();
    });
    // Logo Reset
    if (logoBtn) {
      logoBtn.addEventListener('click', (e) => {
        e.preventDefault();
        if (searchQuery || currentRole !== 'ALL' || favoritesOnly || changedOnly) {
          favoritesOnly = changedOnly = false;
          searchQuery = '';
          heroSearchInput.value = '';
          setRoleFilter('ALL');
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }

    // Language Switcher
    langBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const lang = normalizeLang(btn.getAttribute('data-lang'));
        if (lang !== currentLang) {
          currentLang = lang;
          stored('mr_db_lang', currentLang);
          cardCache.clear();
          applyLanguage(currentLang);
          renderHeroGrid();
          if (selectedHero) {
            updateModalContent();
          }
        }
      });
    });

    // Role Filter Buttons
    roleBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        setRoleFilter(btn.getAttribute('data-role') || 'ALL');
      });
    });

    // Real-time Search
    heroSearchInput.addEventListener('input', (e) => {
      searchQuery = RivalsSearch.normalize(e.target.value);
      if (searchQuery && !searchFields) loadSearch();
      if (!searchQuery && loadStatus.textContent === getUiText().searchError) loadStatus.textContent = '';
      renderHeroGrid();
    });

    heroGrid.addEventListener('click', e => {
      const card = e.target.closest('.hero-card');
      if (!card) return;
      const id = card.dataset.id;
      if (e.target.closest('.favorite-btn')) {
        if (favorites.has(id)) favorites.delete(id);
        else favorites.add(id);
        stored('mr_db_favorites', JSON.stringify([...favorites]));
        renderHeroGrid();
        if (!card.isConnected) favoriteFilter.focus();
        return;
      }
      const url = '#hero=' + encodeURIComponent(id);
      if (history.state?.heroEntry) history.replaceState(history.state, '', url);
      else history.pushState({ heroEntry:true }, '', url);
      syncModalWithHash(card.querySelector('.open-hero'));
    });

    // Delegated Form Switcher Click
    if (heroFormsBar) {
      heroFormsBar.addEventListener('click', (e) => {
        const btn = e.target.closest('.hero-form-btn');
        if (!btn) return;
        const idx = parseInt(btn.getAttribute('data-form-idx'), 10);
        if (!Number.isNaN(idx) && currentFormIndex !== idx) {
          currentFormIndex = idx;
          selectedSkillIndex = 0;
          selectedSkillIsUpgraded = false;
          updateModalContent();
          heroFormsBar.querySelector('.active')?.focus();
          updateLink();
        }
      });
    }

    // Delegated Skill Selector Click
    skillSelectorList.addEventListener('click', (e) => {
      const item = e.target.closest('.skill-select-item');
      if (!item) return;
      const idx = parseInt(item.getAttribute('data-index'), 10);
      if (!Number.isNaN(idx) && selectedSkillIndex !== idx) {
        selectedSkillIndex = idx;
        selectedSkillIsUpgraded = false;
        for (const button of skillSelectorList.children) {
          button.classList.toggle('active', button === item);
          button.setAttribute('aria-pressed', String(button === item));
        }
        renderSkillDetailDisplay();
        updateLink();
      }
    });

    // Delegated Skill Upgrade Toggle Click
    skillDetailDisplay.addEventListener('click', (e) => {
      if (e.target.closest('#skill-upgrade-star-btn')) {
        selectedSkillIsUpgraded = !selectedSkillIsUpgraded;
        renderSkillDetailDisplay();
        document.getElementById('skill-upgrade-star-btn').focus({preventScroll:true});
        updateLink();
      }
    });

    // Delegated Team-Up Loadout Switcher Click
    loadoutSelector.addEventListener('click', (e) => {
      const btn = e.target.closest('.loadout-btn');
      if (!btn) return;
      const num = parseInt(btn.getAttribute('data-loadout'), 10);
      if (!Number.isNaN(num) && selectedLoadout !== num) {
        selectedLoadout = num;
        renderTeamupTab();
        loadoutSelector.querySelector('.active')?.focus();
        updateLink();
      }
    });

    // Keyboard Shortcuts & Modal Focus Trap
    window.addEventListener('keydown', (e) => {
      const isDevModalOpen = devModal && devModal.classList.contains('open');
      const isHeroModalOpen = modalOverlay && modalOverlay.classList.contains('open');

      if (e.key === '/' && document.activeElement !== heroSearchInput && !isHeroModalOpen && !isDevModalOpen) {
        e.preventDefault();
        heroSearchInput.focus();
        return;
      }

      if (e.key === 'Escape') {
        if (isDevModalOpen) {
          closeDevModal();
        } else if (isHeroModalOpen || location.hash.startsWith('#hero=')) {
          closeModal();
        }
        return;
      }

      if (e.key === 'Tab' && (isDevModalOpen || isHeroModalOpen)) {
        trapFocus(e, isDevModalOpen ? devModal : modalContainer);
      }
    });

    // URL Hash Navigation (Back button closes modal on mobile/desktop)
    window.addEventListener('hashchange', () => syncModalWithHash());

    // Developer Modal
    if (devInfoBtn) {
      devInfoBtn.addEventListener('click', (e) => {
        e.preventDefault();
        openDevModal(devInfoBtn);
      });
    }
    if (devModalCloseBtn) {
      devModalCloseBtn.addEventListener('click', closeDevModal);
    }
    if (devModal) {
      devModal.addEventListener('click', (e) => {
        if (e.target === devModal) closeDevModal();
      });
    }

    // Hero Modal Close & Tabs
    modalCloseBtn.addEventListener('click', () => closeModal());
    modalOverlay.addEventListener('click', (e) => {
      if (e.target === modalOverlay) closeModal();
    });
    for (const button of [tabBtnSkills, tabBtnTeamups]) {
      button.addEventListener('click', () => {
        switchModalTab(button.dataset.tab);
        modalBody.scrollTop = 0;
        updateLink();
      });
      button.addEventListener('keydown', e => {
        if (!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
        e.preventDefault();
        const next = e.key === 'Home' ? tabBtnSkills : e.key === 'End' ? tabBtnTeamups :
          button === tabBtnSkills ? tabBtnTeamups : tabBtnSkills;
        next.click();
        next.focus();
      });
    }
  }

  function setRoleFilter(role) {
    currentRole = role;
    roleBtns.forEach(b => {
      const active = (b.getAttribute('data-role') || 'ALL') === role;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    renderHeroGrid();
  }

  function trapFocus(e, container) {
    if (!container) return;
    const focusable = Array.from(container.querySelectorAll(
      'summary, a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )).filter(el => el.tabIndex >= 0 && el.getClientRects().length && !el.closest('[hidden]'));
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  /**
   * Sync Hero Modal with URL Hash (#hero=<id or slug>)
   */
  function updateLink() {
    const params = new URLSearchParams({hero:selectedHero.id});
    if (viewTeamups.classList.contains('active')) {
      params.set('loadout', selectedLoadout);
    } else {
      if (selectedHero.forms) params.set('form', selectedHero.forms[currentFormIndex].form_id);
      params.set('skill', getActiveHeroSkills()[selectedSkillIndex].name);
      if (selectedSkillIsUpgraded) params.set('upgrade', '1');
    }
    history.replaceState(history.state, '', '#' + params);
  }

  async function syncModalWithHash(trigger) {
    const token = ++navigation;
    const params = new URLSearchParams(location.hash.slice(1));
    const id = params.get('hero')?.trim().toLowerCase();
    const card = heroesData.find(h => h.id.toLowerCase() === id || h.name.toLowerCase() === id);
    loadStatus.textContent = '';
    if (!card) {
      if (id !== undefined) history.replaceState(null, '', location.pathname + location.search);
      hideModal();
      return;
    }
    if (devModal.classList.contains('open')) closeDevModal();
    loadStatus.textContent = getUiText().loading;
    try {
      const [hero, bundle] = await Promise.all([
        loader.detail(card), stats || currentLang === 'en' ? null : loader.load('translations')
      ]);
      if (token !== navigation) return;
      if (devModal.classList.contains('open')) closeDevModal();
      if (hero.id !== card.id) throw Error('Hero ID mismatch');
      if (bundle) stats = RivalsTranslation.stats(bundle);
      if (!stats && currentLang !== 'en') {
        stats = RivalsTranslation.stats(await loader.load('translations'));
        if (token !== navigation) return;
      }
      loadStatus.textContent = '';
      openHeroModal(hero, params, trigger);
    } catch (err) {
      if (token !== navigation) return;
      hideModal();
      console.error(err);
      loadStatus.innerHTML = escapeHtml(getUiText().loadErrorTitle) +
        ' <button class="filter-toggle" type="button">' + escapeHtml(getUiText().retry) + '</button>';
    }
  }

  /**
   * Apply UI Translations based on selected language
   */
  function applyLanguage(lang) {
    const norm = normalizeLang(lang);
    const t = i18nData[norm] || i18nData.en || {};

    document.documentElement.lang = norm;
    favoriteFilter.textContent = '★ ' + t.favorites;
    patchFilter.hidden = !patch.date;
    patchFilter.textContent = t.changed + ' · ' + (patch.date || '');
    shareLink.textContent = t.share;
    heroSearchInput.setAttribute('aria-label', t.searchPlaceholder);
    document.getElementById('role-filters').setAttribute('aria-label', t.roles);
    document.getElementById('lang-switcher').setAttribute('aria-label', t.language);
    document.querySelector('.modal-tabs').setAttribute('aria-label', t.details);
    logoBtn.setAttribute('aria-label', 'Marvel Rivals ' + t.home);
    devModalCloseBtn.setAttribute('aria-label', t.closeModalLabel);

    langBtns.forEach(btn => {
      btn.classList.toggle('active', normalizeLang(btn.getAttribute('data-lang')) === norm);
      btn.setAttribute('aria-pressed', String(btn.classList.contains('active')));
    });

    if (siteLogoSubtitle) {
      siteLogoSubtitle.textContent = t.siteSubtitle || 'SKILL & TEAM-UP DATABASE';
    }
    heroSearchInput.placeholder = t.searchPlaceholder || 'Search hero, form, or skill...';

    document.getElementById('label-all').textContent = t.allRoles || 'All';
    document.getElementById('label-vanguard').textContent = t.vanguard || 'Vanguard';
    document.getElementById('label-duelist').textContent = t.duelist || 'Duelist';
    document.getElementById('label-strategist').textContent = t.strategist || 'Strategist';

    document.getElementById('tab-text-skills').textContent = t.skillsTab || 'Abilities';
    document.getElementById('tab-text-teamups').textContent = t.teamUpTab || 'Team-Up';

    if (modalCloseBtn && t.closeModalLabel) {
      modalCloseBtn.setAttribute('aria-label', t.closeModalLabel);
    }
    if (devInfoBtn && t.devBtnLabel) {
      devInfoBtn.setAttribute('aria-label', t.devBtnLabel);
      devInfoBtn.setAttribute('title', t.devBtnLabel);
    }

    const devBadgeText = document.getElementById('dev-badge-text');
    if (devBadgeText) devBadgeText.textContent = t.devBadge || 'CREATOR INFO';
    const devRoleText = document.getElementById('dev-role-text');
    if (devRoleText) devRoleText.textContent = t.devRole || 'Marvel Rivals Player & Programmer';
    const devSnsHeading = document.getElementById('dev-sns-heading');
    if (devSnsHeading) devSnsHeading.textContent = t.devSnsHeading || 'OFFICIAL CHANNELS & SNS';
  }

  function formatHealth(val, lang, isShort = false) {
    if (!val) return 'N/A';
    let str = String(val).trim();
    if (/regenerative shield/i.test(str)) {
      if (lang === 'ko') {
        str = str.replace(/\s*\bHealth\b/gi, '');
        return str.replace(/regenerative shield/i, isShort ? '보호막' : '재생 보호막').trim();
      }
      if (lang === 'ja') {
        str = str.replace(/\s*\bHealth\b/gi, '');
        return str.replace(/regenerative shield/i, isShort ? 'シールド' : '再生シールド').trim();
      }
      return isShort ? str.replace(/regenerative shield/i, 'Shield') : str;
    }
    if (lang === 'ko') str = str.replace(/\bHealth\b/gi, '체력');
    if (lang === 'ja') str = str.replace(/\bHealth\b/gi, '体力');
    return str;
  }

  function formatSpeed(val) {
    if (!val) return 'N/A';
    const str = String(val).trim();
    const numMatch = str.match(/^(\d+(?:\.\d+)?)$/);
    if (numMatch) {
      let num = parseFloat(numMatch[1]);
      if (num >= 100) num /= 100;
      return `${num} m/s`;
    }
    const msMatch = str.match(/^(\d+(?:\.\d+)?)\s*m\/s$/i);
    if (msMatch) {
      return `${parseFloat(msMatch[1])} m/s`;
    }
    return str;
  }

  function getFilteredHeroes() {
    const results = [];
    for (const hero of heroesData) {
      if (currentRole !== 'ALL' && !hero.roles.includes(currentRole)) continue;
      if (favoritesOnly && !favorites.has(hero.id)) continue;
      if (changedOnly && !patch.changed[hero.id]) continue;
      const rank = RivalsSearch.rank(hero.searchNames, searchFields?.[hero.id], searchQuery);
      if (Number.isFinite(rank)) results.push({hero, rank});
    }
    return results.sort((a,b) => a.rank - b.rank).map(result => result.hero);
  }

  function renderHeroGrid() {
    favoriteFilter.setAttribute('aria-pressed', String(favoritesOnly));
    patchFilter.setAttribute('aria-pressed', String(changedOnly));
    const heroes = getFilteredHeroes();
    const t = getUiText();
    const countText = heroes.length === 1
      ? (t.heroCountSingle || '1 Hero')
      : (t.heroCountPlural || '{n} Heroes').replace('{n}', String(heroes.length));
    heroesCountEl.textContent = countText;

    if (heroes.length === 0) {
      heroGrid.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">🔍</div>
          <h3>${escapeHtml(t.noResultsTitle || 'No matching heroes found')}</h3>
          <p>${escapeHtml(t.noResultsDesc || 'Try a different keyword or role filter.')}</p>
        </div>
      `;
      return;
    }

    const nodes = heroes.map(hero => {
      if (!cardCache.has(hero.id)) cardCache.set(hero.id, createCard(hero));
      const node = cardCache.get(hero.id);
      const star = node.querySelector('.favorite-btn');
      const active = favorites.has(hero.id);
      if (star.getAttribute('aria-pressed') !== String(active)) {
        star.setAttribute('aria-pressed', String(active));
        star.textContent = active ? '★' : '☆';
      }
      return node;
    });
    const visible = new Set(nodes);
    for (const node of Array.from(heroGrid.children)) if (!visible.has(node)) node.remove();
    nodes.forEach((node, i) => {
      if (heroGrid.children[i] !== node) heroGrid.insertBefore(node, heroGrid.children[i] || null);
    });
  }

  function createCard(hero) {
    const t = getUiText();
    const displayName = hero.names?.[currentLang] || hero.names?.en || hero.name;
    const subName = currentLang !== 'en' ? (hero.names?.en || hero.name) : '';
    const health = formatHealth(hero.base_stats?.Health, currentLang, true);
    const speed = formatSpeed(hero.base_stats?.['Movement Speed']);
    const roleLower = hero.role.toLowerCase();

    const template = document.createElement('template');
    template.innerHTML = `
      <article class="hero-card role-${roleLower}" data-id="${escapeHtml(hero.id)}">
        <button type="button" class="open-hero" aria-label="${escapeHtml(displayName)}"></button>
        <button type="button" class="favorite-btn" aria-label="${escapeHtml(displayName + ' · ' + t.favorites)}"></button>
        ${patch.changed[hero.id] ? '<span class="patch-badge">NEW</span>' : ''}
        <div class="hero-avatar-wrapper">
          <img src="${escapeHtml(hero.avatar)}" alt="${escapeHtml(displayName)}" class="hero-avatar" loading="lazy" decoding="async">
          <div class="role-pill ${escapeHtml(hero.role)}" title="${escapeHtml(hero.role)}">
            <img src="assets/icons/role_${escapeHtml(roleLower)}.png" class="role-pill-icon" alt="${escapeHtml(hero.role)}">
          </div>
        </div>
        <div class="hero-info">
          <h3 class="hero-name-primary">${escapeHtml(displayName)}</h3>
          ${subName ? `<div class="hero-name-sub">${escapeHtml(subName)}</div>` : '<div class="hero-name-sub"></div>'}
          <div class="hero-chips">
            <span class="stat-chip">HP <strong>${escapeHtml(health)}</strong></span>
            <span class="stat-chip">SPD <strong>${escapeHtml(speed)}</strong></span>
          </div>
        </div>
      </article>
    `;
    return template.content.firstElementChild;
  }

  function lockPage(active) {
    for (const id of ['main-header', 'filter-section', 'main-content']) {
      document.getElementById(id).inert = active;
    }
    document.body.style.overflow = active ? 'hidden' : '';
  }

  function openHeroModal(hero, params, trigger) {
    if (!selectedHero) lastFocusedElement = trigger || cardCache.get(hero.id)?.querySelector('.open-hero') || heroSearchInput;
    selectedHero = hero;
    for (const variant of hero.forms || [hero]) {
      variant.skills.sort((a,b) => (KEY_ORDER[a.key] ?? 15) - (KEY_ORDER[b.key] ?? 15));
    }
    const form = hero.forms?.findIndex(f => String(f.form_id) === params.get('form'));
    currentFormIndex = form >= 0 ? form : hero.name === 'HULK' && hero.forms?.[1] ? 1 : 0;
    const skills = getActiveHeroSkills();
    const skillIndex = skills.findIndex(s => s.name === params.get('skill'));
    selectedSkillIndex = Math.max(0, skillIndex);
    selectedSkillIsUpgraded = skillIndex >= 0 && params.get('upgrade') === '1' && !!skills[skillIndex].upgrade;
    const loadout = hero.teamups.find(t => String(t.loadout_number) === params.get('loadout'));
    selectedLoadout = loadout?.loadout_number || 1;
    patchDetails.open = false;
    renderPatch(hero);
    switchModalTab(loadout ? 'teamups' : 'skills');
    updateModalContent();
    modalOverlay.classList.add('open');
    modalOverlay.setAttribute('aria-hidden', 'false');
    lockPage(true);
    modalBody.scrollTop = 0;
    modalCloseBtn.focus({ preventScroll:true });
  }

  function renderPatch(hero) {
    const rows = patch.changed[hero.id];
    patchDetails.hidden = !rows;
    if (!rows) return;
    const t = getUiText();
    const labels = {Description:t.description, Partner:t.partner, 'New hero':t.newHero,
      Key:t.key, Role:t.role, Health:t.health, 'Movement Speed':t.speed, 'Movement Mode':t.movementMode};
    patchDetails.innerHTML = '<summary>' + escapeHtml(t.changes + ' · ' + patch.date + ' (' + rows.length + ')') +
      '</summary>' + rows.map(({section,label,before,after,beforeText,afterText}) => {
        const heading = labels[label] || translateStatLabel(label, currentLang);
        const value = (v, text) => {
          if (v == null) return '—';
          if (text) return escapeHtml(text[currentLang] || v);
          return escapeHtml(label === 'Health' ? formatHealth(v,currentLang) : translateStatValue(v, currentLang));
        };
        return '<div class="patch-row"><strong>' + escapeHtml([section,heading].filter(Boolean).join(' · ')) +
          '</strong><div><del>' + value(before,beforeText) + '</del> → <ins>' + value(after,afterText) + '</ins></div></div>';
      }).join('');
  }

  function closeModal() {
    if (history.state?.heroEntry) history.back();
    else history.replaceState(null, '', location.pathname + location.search);
    ++navigation;
    loadStatus.textContent = '';
    hideModal();
  }

  function hideModal() {
    if (!selectedHero) return;
    selectedHero = null;
    modalOverlay.classList.remove('open');
    lockPage(false);
    (lastFocusedElement?.isConnected ? lastFocusedElement : heroSearchInput).focus({preventScroll:true});
    modalOverlay.setAttribute('aria-hidden', 'true');
    lastFocusedElement = null;
  }

  function openDevModal(triggerEl) {
    if (!devModal) return;
    if (location.hash.startsWith('#hero=')) closeModal();
    lastFocusedElement = triggerEl || document.activeElement;
    devModal.classList.add('open');
    devModal.setAttribute('aria-hidden', 'false');
    lockPage(true);
    if (devModalCloseBtn) devModalCloseBtn.focus({ preventScroll: true });
  }

  function closeDevModal() {
    if (!devModal || !devModal.classList.contains('open')) return;
    devModal.classList.remove('open');
    lockPage(false);
    devModalCloseBtn.blur();
    devModal.setAttribute('aria-hidden', 'true');
    if (lastFocusedElement && typeof lastFocusedElement.focus === 'function') {
      lastFocusedElement.focus({ preventScroll: true });
      lastFocusedElement = null;
    }
  }

  function switchModalTab(tab) {
    const isSkills = tab === 'skills';
    tabBtnSkills.tabIndex = isSkills ? 0 : -1;
    tabBtnTeamups.tabIndex = isSkills ? -1 : 0;
    tabBtnSkills.classList.toggle('active', isSkills);
    tabBtnSkills.setAttribute('aria-selected', isSkills ? 'true' : 'false');
    tabBtnTeamups.classList.toggle('active', !isSkills);
    tabBtnTeamups.setAttribute('aria-selected', !isSkills ? 'true' : 'false');

    viewSkills.classList.toggle('active', isSkills);
    viewTeamups.classList.toggle('active', !isSkills);
    if (!isSkills) {
      renderTeamupTab();
    }
  }

  function getActiveHeroSkills() {
    if (!selectedHero) return [];
    const activeForm = (selectedHero.forms && selectedHero.forms[currentFormIndex])
      ? selectedHero.forms[currentFormIndex]
      : null;
    return (activeForm && activeForm.skills && activeForm.skills.length > 0)
      ? activeForm.skills
      : (selectedHero.skills || []);
  }

  function updateModalContent() {
    if (!selectedHero) return;

    const hero = selectedHero;
    const activeForm = (hero.forms && hero.forms[currentFormIndex]) ? hero.forms[currentFormIndex] : null;
    const t = getUiText();

    const displayName = hero.names?.[currentLang] || hero.names?.en || hero.name;
    const subName = currentLang !== 'en' ? (hero.names?.en || hero.name) : '';

    modalHeroAvatar.src = (activeForm && activeForm.avatar) ? activeForm.avatar : hero.avatar;
    modalHeroAvatar.alt = displayName;
    modalHeroName.textContent = displayName;

    const roleTrans = hero.role_name?.[currentLang] || hero.role;
    modalHeroSubname.innerHTML = `
      ${subName ? `<span>${escapeHtml(subName)}</span>` : ''}
      <span class="modal-role-badge ${escapeHtml(hero.role)}">
        <img src="assets/icons/role_${escapeHtml(hero.role.toLowerCase())}.png" class="modal-role-icon" alt="${escapeHtml(hero.role)}">
        ${escapeHtml(roleTrans)}
      </span>
    `;

    const baseStats = (activeForm && activeForm.base_stats) ? activeForm.base_stats : hero.base_stats;
    const health = formatHealth(baseStats?.Health, currentLang, false);
    const speed = formatSpeed(baseStats?.['Movement Speed']);
    const rawMode = baseStats?.['Movement Mode'] || 'Ground';
    const modeDisplay = rawMode === 'Flight' ? (t.modeFlight || 'Flight') : (t.modeGround || 'Ground');

    modalBaseStats.innerHTML = `
      <div class="base-stat-badge">❤️ ${escapeHtml(t.health || 'Health')}: <strong>${escapeHtml(health)}</strong></div>
      <div class="base-stat-badge">⚡ ${escapeHtml(t.speed || 'Speed')}: <strong>${escapeHtml(speed)}</strong></div>
      <div class="base-stat-badge">🚀 ${escapeHtml(t.movementMode || 'Movement')}: <strong>${escapeHtml(modeDisplay)}</strong></div>
    `;

    renderHeroFormsBar();
    renderSkillSelectorList();
    renderSkillDetailDisplay();

  }

  function renderHeroFormsBar() {
    if (!heroFormsBar) return;
    if (!selectedHero || !selectedHero.forms || selectedHero.forms.length <= 1) {
      heroFormsBar.style.display = 'none';
      heroFormsBar.innerHTML = '';
      return;
    }

    heroFormsBar.style.display = 'flex';
    heroFormsBar.innerHTML = selectedHero.forms.map((f, idx) => {
      const isActive = idx === currentFormIndex;
      const formName = f.names?.[currentLang] || f.name;
      const avatarSrc = f.avatar || selectedHero.avatar;
      return `
        <button type="button" class="hero-form-btn ${isActive ? 'active' : ''}" data-form-idx="${idx}" aria-pressed="${isActive ? 'true' : 'false'}">
          <img src="${escapeHtml(avatarSrc)}" class="hero-form-avatar" alt="">
          <span>${escapeHtml(formName)}</span>
        </button>
      `;
    }).join('');
  }

  function renderSkillSelectorList() {
    if (!selectedHero) return;
    const skills = getActiveHeroSkills();

    skillSelectorList.innerHTML = skills.map((s, idx) => {
      const isActive = idx === selectedSkillIndex;
      const keyTrans = translateKeyName(s.key, s.key_trans, currentLang);
      const iconHtml = s.icon
        ? `<img src="${escapeHtml(s.icon)}" alt="" class="skill-select-icon" loading="lazy">`
        : `<span class="skill-select-icon skill-icon-fallback">${escapeHtml(s.key)}</span>`;

      return `
        <button type="button" class="skill-select-item ${isActive ? 'active' : ''}" data-index="${idx}" aria-pressed="${isActive ? 'true' : 'false'}">
          ${iconHtml}
          <span class="skill-select-details">
            <span class="skill-select-name">${escapeHtml(s.name)}</span>
            <span class="skill-select-key">${escapeHtml(keyTrans)}</span>
          </span>
        </button>
      `;
    }).join('');
  }

  function renderSkillDetailDisplay() {
    const t = getUiText();
    const skills = getActiveHeroSkills();

    if (!selectedHero || !skills[selectedSkillIndex]) {
      skillDetailDisplay.innerHTML = `<p class="muted-notice">${escapeHtml(t.noSkillSelected || 'No ability selected.')}</p>`;
      return;
    }

    const rawSkill = skills[selectedSkillIndex];
    const hasUpgrade = Boolean(rawSkill.upgrade);
    const activeSkill = (hasUpgrade && selectedSkillIsUpgraded) ? rawSkill.upgrade : rawSkill;
    const keyTrans = translateKeyName(rawSkill.key, rawSkill.key_trans, currentLang);

    const activeSkillDesc = getSkillDescription(activeSkill, currentLang);
    const descHtml = activeSkillDesc
      ? `<div class="skill-desc-box">${escapeHtml(activeSkillDesc)}</div>`
      : '';

    const iconHtml = activeSkill.icon
      ? `<img src="${escapeHtml(activeSkill.icon)}" alt="" class="skill-large-icon">`
      : `<div class="skill-large-icon skill-icon-fallback-lg">${escapeHtml(rawSkill.key)}</div>`;

    const upgradeBtnTitle = selectedSkillIsUpgraded
      ? (t.upgradeViewBase || 'Click to view base stats')
      : (t.upgradeViewUpgraded || 'Click to view upgraded stats');

    const upgradeBtnHtml = hasUpgrade ? `
      <button
        type="button"
        class="skill-upgrade-star-btn ${selectedSkillIsUpgraded ? 'active' : ''}"
        id="skill-upgrade-star-btn"
        title="${escapeHtml(upgradeBtnTitle)}"
        aria-pressed="${selectedSkillIsUpgraded ? 'true' : 'false'}"
      >
        <span class="star-icon">${selectedSkillIsUpgraded ? '★' : '☆'}</span>
        <span class="upgrade-star-label">${selectedSkillIsUpgraded ? 'UPGRADED' : 'UPGRADE'}</span>
      </button>
    ` : '';

    const specHeading = selectedSkillIsUpgraded
      ? (t.upgradedSpecTitle || 'UPGRADED SPECIFICATIONS')
      : (t.specTitle || 'SPECIFICATIONS');

    skillDetailDisplay.innerHTML = `
      <div class="skill-header-info">
        ${iconHtml}
        <div class="skill-header-text">
          <div class="skill-title-row">
            <h3>${escapeHtml(activeSkill.name)}</h3>
            ${upgradeBtnHtml}
          </div>
          <div class="skill-tags-row">
            <span class="key-tag">${escapeHtml(keyTrans)}</span>
            ${(hasUpgrade && selectedSkillIsUpgraded) ? '<span class="upgraded-pill-tag">⚡ UPGRADED</span>' : ''}
          </div>
        </div>
      </div>

      ${descHtml}

      <div>
        <div class="stats-grid-title">📊 ${escapeHtml(specHeading)}</div>
        <div class="stats-grid">
          ${renderStatEntries(activeSkill.stats, false)}
        </div>
      </div>
    `;
  }

  function renderTeamupTab() {
    if (!selectedHero) return;
    const t = getUiText();
    const teamups = selectedHero.teamups || [];

    if (teamups.length === 0) {
      loadoutSelector.innerHTML = '';
      teamupColumns.innerHTML = `
        <div class="empty-state">
          <p>${escapeHtml(t.noTeamups || 'No team-up loadouts registered for this hero.')}</p>
        </div>
      `;
      return;
    }

    const loadouts = teamups.filter(tu => tu.tier === 'base');
    loadoutSelector.innerHTML = loadouts.map(item => {
      const num = item.loadout_number;
      const active = num === selectedLoadout;
      const label = t.loadoutLabel.replace('{n}', num);
      return `
        <button type="button" class="loadout-btn ${active ? 'active' : ''}" data-loadout="${num}" aria-pressed="${active}">
          <img src="${escapeHtml(item.icon)}" alt="" class="loadout-icon">
          <span class="loadout-btn-text">
            <strong>${escapeHtml(item.name)}</strong>
            <span>${escapeHtml(label)}</span>
          </span>
          <img src="${escapeHtml(item.partner_avatar)}" alt="" class="loadout-partner-avatar">
        </button>`;
    }).join('');
    const activeItems = teamups.filter(tu => tu.loadout_number === selectedLoadout);
    const baseItem = activeItems.find(item => item.tier === 'base');
    const enhancedItem = activeItems.find(item => item.tier === 'enhanced');

    const partnerPic = enhancedItem?.partner_avatar || baseItem?.partner_avatar || '';
    const partnerNameObj = enhancedItem?.partner_name || baseItem?.partner_name || {};
    const partnerNameDisplay = partnerNameObj[currentLang] || partnerNameObj.en || t.synergyPartnerFallback || 'Synergy Partner';

    const partnerBannerHtml = partnerPic ? `
      <div class="partner-highlight-bar">
        <img src="${escapeHtml(partnerPic)}" alt="${escapeHtml(partnerNameDisplay)}" class="partner-avatar-large">
        <div class="partner-info-text">
          <span class="partner-label">${escapeHtml(t.synergyPartnerLabel || '🤝 SYNERGY PARTNER HERO')}</span>
          <span class="partner-hero-name">${escapeHtml(partnerNameDisplay)}</span>
        </div>
      </div>
    ` : '';

    const baseKeyDisplay = translateKeyName(baseItem?.key || 'Passive', baseItem?.key_trans, currentLang);
    const enhancedKeyDisplay = translateKeyName(enhancedItem?.key || 'Passive', enhancedItem?.key_trans, currentLang);
    const baseDesc = getSkillDescription(baseItem, currentLang) || t.baseFallbackDesc || '';
    const enhancedDesc = getSkillDescription(enhancedItem, currentLang) ||
      (t.enhancedFallbackDesc || '').replace('{partner}', partnerNameDisplay);

    teamupColumns.innerHTML = `
      ${partnerBannerHtml}

      <div class="teamup-card base">
        <div class="teamup-card-header">
          <span class="teamup-tier-badge base">${escapeHtml(t.baseEffectBadge || '⚡ Base Effect')}</span>
          <span class="teamup-key-label base">${escapeHtml(baseKeyDisplay)}</span>
        </div>
        <div class="teamup-card-title-row">
          ${baseItem?.icon ? `<img src="${escapeHtml(baseItem.icon)}" alt="" class="teamup-mini-icon">` : ''}
          <h4>${escapeHtml(baseItem?.name || 'Base Effect')}</h4>
        </div>
        <div class="teamup-card-desc">${escapeHtml(baseDesc)}</div>
        <div>
          <div class="stats-grid-title">${escapeHtml(t.baseStatsTitle || 'Base Stats')}</div>
          <div class="stats-grid compact-stats-grid">
            ${renderStatEntries(baseItem?.stats, true)}
          </div>
        </div>
      </div>

      <div class="teamup-card enhanced">
        <div class="teamup-card-header">
          <span class="teamup-tier-badge enhanced">${escapeHtml(t.enhancedEffectBadge || '🔥 Enhanced Effect')}</span>
          <span class="teamup-key-label enhanced">${escapeHtml(enhancedKeyDisplay)}</span>
        </div>
        <div class="teamup-card-title-row">
          ${enhancedItem?.icon ? `<img src="${escapeHtml(enhancedItem.icon)}" alt="" class="teamup-mini-icon">` : ''}
          <h4>${escapeHtml(enhancedItem?.name || 'Enhanced Effect')}</h4>
        </div>
        <div class="teamup-card-desc">${escapeHtml(enhancedDesc)}</div>
        <div>
          <div class="stats-grid-title">${escapeHtml(t.enhancedStatsTitle || 'Enhanced Stats')}</div>
          <div class="stats-grid compact-stats-grid">
            ${renderStatEntries(enhancedItem?.stats, true)}
          </div>
        </div>
      </div>
    `;
  }

  /**
   * Render Stat Boxes & Sub-Section Headers (Supports Ordered Tuple Arrays & Duplicate Keys)
   */
  function renderStatEntries(stats, compact) {
    const t = getUiText();
    const entries = getStatEntries(stats).filter(([k]) => k && k.toLowerCase() !== 'key');

    if (entries.length === 0) {
      return `<p class="muted-notice full-span">${escapeHtml(t.noSpecData || 'No specification numbers available.')}</p>`;
    }

    return entries.map(([k, v]) => {
      const valStr = v === null || v === undefined ? '' : String(v).trim();

      // Empty value represents an official NetEase sub-section header (e.g. Punch / Kick, Gatling Gun / Missiles)
      if (!valStr) {
        const headerLabel = translateStatLabel(k, currentLang);
        return `<div class="stat-section-header">${escapeHtml(headerLabel)}</div>`;
      }

      const highlightClass = getStatHighlightClass(k);
      const translatedLabel = translateStatLabel(k, currentLang);
      const translatedValue = translateStatValue(valStr, currentLang);

      return `
        <div class="stat-box ${highlightClass} ${compact ? 'stat-box-compact' : ''}">
          <span class="stat-label">${escapeHtml(translatedLabel)}</span>
          <span class="stat-value">${escapeHtml(translatedValue)}</span>
        </div>
      `;
    }).join('');
  }

  function getSkillDescription(skill, lang) {
    if (!skill) return '';
    if (lang === 'en') return skill.description || '';
    return skill.description_trans?.[lang] || skill.description || '';
  }

  function translateStatLabel(key, lang) {
    return stats?.label(key, lang) ?? key;
  }

  function translateStatValue(value, lang) {
    return stats?.value(value, lang) ?? value;
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
