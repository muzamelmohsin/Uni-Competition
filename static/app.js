/**
 * Sultanate of Oman Inter-University Championship Client Engine
 * High-performance, high-contrast Obsidian & Studio Light Design System
 */

const state = {
  universities: [],
  competitions: [],
  scores: [],
  sponsors: [],
  site: { logoUrl: '' },
  adminToken: null, // Strictly manual login - never automatic
  activeAdminTab: 'scores',
  searchQuery: '',
  activeFilter: 'all',
  sortColumn: 'points',
  sortDirection: 'desc',
  isAdminOpen: false,
  editingScoreId: null,
  editingUniId: null,
  editingCompId: null,
  editingSponsorId: null
};

// University brand color presets for collegiate seals (harmonized with GUfest palette)
const UNI_COLOR_MAP = {
  squ: { bg: '#0054A9', text: '#ffffff', border: '#8BB6E2', code: 'SQU' },
  utas: { bg: '#2C5697', text: '#ffffff', border: '#8BB6E2', code: 'UTAS' },
  unizwa: { bg: '#16325a', text: '#D9D8D6', border: '#2C5697', code: 'UoN' },
  gutech: { bg: '#0054A9', text: '#ffffff', border: '#8BB6E2', code: 'GU' },
  dhofar: { bg: '#2C5697', text: '#ffffff', border: '#8BB6E2', code: 'DU' },
  sohar: { bg: '#1b3864', text: '#D9D8D6', border: '#2C5697', code: 'SU' },
  'muscat-uni': { bg: '#102444', text: '#D9D8D6', border: '#2C5697', code: 'MU' },
  nu: { bg: '#1e3c6c', text: '#D9D8D6', border: '#8BB6E2', code: 'NU' }
};

/**
 * XSS Defense: Sanitizes dynamic strings before HTML interpolation
 */
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

document.addEventListener('DOMContentLoaded', () => {
  // Restore session token if valid for current browser session
  state.adminToken = sessionStorage.getItem('leaderboard_admin_token') || null;
  
  // Clear any cached credentials from inputs
  const uInput = document.getElementById('admin-username');
  const pInput = document.getElementById('admin-password');
  if (uInput) uInput.value = '';
  if (pInput) pInput.value = '';

  initApp();
  setupEventListeners();

  // Auto-refresh dashboard data every 10 seconds
  setInterval(async () => {
    await fetchLeaderboardData();
    renderNavbarLogo();
    renderSponsors();
    renderPodium();
    renderCompetitorsTicker();
    renderLeaderboard();
    if (state.adminToken) {
      renderAdminDropdowns();
      renderAdminTables();
    }
  }, 10000);
});

async function initApp() {
  await fetchLeaderboardData();
  checkAuthStatus();
  renderNavbarLogo();
  syncSiteLogoForm();
  renderSponsors();
  renderPodium();
  renderCompetitorsTicker();
  renderLeaderboard();
  renderAdminDropdowns();
  renderAdminTables();
}

async function fetchLeaderboardData() {
  try {
    const res = await fetch('/api/leaderboard');
    if (!res.ok) throw new Error('Failed to load data');
    const result = await res.json();
    if (result.success) {
      state.universities = result.data.universities || [];
      state.competitions = result.data.competitions || [];
      state.scores = result.data.scores || [];
      state.sponsors = result.data.sponsors || [];
      state.site = result.data.site || { logoUrl: '' };
      recalculateAndSort();
    }
  } catch (err) {
    console.error('Error fetching leaderboard data:', err);
    showToast('Failed to load leaderboard data', 'error');
  }
}

/**
 * Recalculates total points and ranks
 */
function recalculateAndSort() {
  const compMap = new Map();
  state.competitions.forEach(c => compMap.set(c.id, Number(c.weight || 1.0)));

  const pointsMap = new Map();
  const rawSumMap = new Map();
  const countMap = new Map();

  state.universities.forEach(u => {
    pointsMap.set(u.id, 0);
    rawSumMap.set(u.id, 0);
    countMap.set(u.id, 0);
  });

  state.scores.forEach(s => {
    const weight = compMap.get(s.competitionId) || 1.0;
    const raw = Number(s.pointsEarned) || 0;
    const weighted = Math.round(raw * weight * 100) / 100;

    const currentWeighted = pointsMap.get(s.universityId) || 0;
    pointsMap.set(s.universityId, Math.round((currentWeighted + weighted) * 100) / 100);

    const currentRaw = rawSumMap.get(s.universityId) || 0;
    rawSumMap.set(s.universityId, currentRaw + raw);

    const currentCount = countMap.get(s.universityId) || 0;
    countMap.set(s.universityId, currentCount + 1);
  });

  state.universities.forEach(u => {
    u.totalPoints = pointsMap.get(u.id) || 0;
    const count = countMap.get(u.id) || 0;
    const rawSum = rawSumMap.get(u.id) || 0;
    u.scoresCount = count;
    u.avgRawScore = count > 0 ? Math.round((rawSum / count) * 10) / 10 : 0;
  });

  // Base ranking sort descending by totalPoints
  state.universities.sort((a, b) => b.totalPoints - a.totalPoints);

  // Assign standard ranks
  state.universities.forEach((u, idx) => {
    if (idx > 0 && state.universities[idx - 1].totalPoints === u.totalPoints) {
      u.rank = state.universities[idx - 1].rank;
    } else {
      u.rank = idx + 1;
    }
  });
}

/**
 * Returns institutional crest or monogram HTML
 */
function getInstitutionAvatarHtml(uni, sizeClass = 'w-10 h-10', textClass = 'text-xs') {
  const meta = UNI_COLOR_MAP[uni.id] || {
    bg: '#002855',
    text: '#ffffff',
    border: '#8BB6E2',
    code: (uni.shortName || uni.name.slice(0, 3)).toUpperCase()
  };
  const monogram = escapeHtml(uni.shortName || meta.code || uni.name.slice(0, 3).toUpperCase());
  const logoSrc = uni.logoUrl ? escapeHtml(uni.logoUrl) : '';

  const isValidLogo = logoSrc && (
    logoSrc.startsWith('http://') ||
    logoSrc.startsWith('https://') ||
    logoSrc.startsWith('/static/logos/')
  );

  if (isValidLogo) {
    return `
      <div class="${sizeClass} rounded-2xl bg-white border border-[#cbd5e1]/80 p-1 flex items-center justify-center flex-shrink-0 shadow-sm relative overflow-hidden group">
        <img 
          src="${logoSrc}" 
          alt="${escapeHtml(uni.name)}" 
          class="max-w-full max-h-full object-contain"
          onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';"
        />
        <div class="uni-monogram ${sizeClass} hidden absolute inset-0 items-center justify-center font-black ${textClass}" style="background-color: ${meta.bg}; color: ${meta.text};">
          ${monogram}
        </div>
      </div>
    `;
  }

  return `
    <div class="uni-monogram ${sizeClass} flex items-center justify-center font-black ${textClass} rounded-2xl flex-shrink-0 border" style="background-color: ${meta.bg}; color: ${meta.text}; border-color: ${meta.border};">
      ${monogram}
    </div>
  `;
}

// --- RENDER MENU BAR BRAND LOGO ---
function renderNavbarLogo() {
  const container = document.getElementById('navbar-logo-container');
  if (!container) return;

  const logoUrl = (state.site && state.site.logoUrl ? state.site.logoUrl : '').trim();
  const isValid = logoUrl && (
    logoUrl.startsWith('http://') ||
    logoUrl.startsWith('https://') ||
    logoUrl.startsWith('/static/logos/')
  );

  if (isValid) {
    container.innerHTML = `
      <img
        src="${escapeHtml(logoUrl)}"
        alt="GUfest Logo"
        class="h-11 sm:h-12 w-auto object-contain block"
        onerror="this.outerHTML='<div class=\\'w-10 h-10 rounded-xl bg-gradient-to-br from-[#0054A9] to-[#002855] text-white font-black text-sm flex items-center justify-center font-primary\\'>GU</div>';"
      />
    `;
  } else {
    container.innerHTML = `
      <div class="w-10 h-10 rounded-xl bg-gradient-to-br from-[#0054A9] to-[#002855] text-white font-black text-sm flex items-center justify-center shadow-sm border border-[#8BB6E2]/60 font-primary">
        GU
      </div>
    `;
  }
}

// --- RENDER OUR PARTNERS & SPONSORS ---
function renderSponsors() {
  const container = document.getElementById('sponsors-section');
  if (!container) return;

  if (!state.sponsors || state.sponsors.length === 0) {
    container.innerHTML = `
      <div class="text-center py-2 px-4 text-xs text-[#64748b] font-secondary">
        Official partners &amp; sponsors will be showcased here.
      </div>
    `;
    return;
  }

  container.innerHTML = state.sponsors.map(sp => {
    const logoSrc = sp.logoUrl ? escapeHtml(sp.logoUrl) : '';
    const isValidLogo = logoSrc && (
      logoSrc.startsWith('http://') ||
      logoSrc.startsWith('https://') ||
      logoSrc.startsWith('/static/logos/')
    );

    const logoBlock = isValidLogo
      ? `<div class="h-12 sm:h-14 w-28 sm:w-32 flex items-center justify-center">
           <img src="${logoSrc}" alt="${escapeHtml(sp.name)}" class="max-h-full max-w-full object-contain" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
           <div class="hidden items-center justify-center font-extrabold text-sm text-[#002855] font-primary text-center">${escapeHtml(sp.name)}</div>
         </div>`
      : `<div class="h-10 px-3 flex items-center justify-center font-extrabold text-sm text-[#002855] font-primary text-center">${escapeHtml(sp.name)}</div>`;

    return `
      <div class="group flex flex-col items-center justify-center px-4 py-3 rounded-xl bg-[#f8fbff] hover:bg-white border border-[#8BB6E2]/45 hover:border-[#0054A9]/50 shadow-sm hover:shadow-md transition duration-200 min-w-[132px]">
        ${logoBlock}
        ${isValidLogo ? `<span class="mt-1.5 text-[11px] font-bold text-[#002855] font-primary text-center leading-tight">${escapeHtml(sp.name)}</span>` : ''}
        ${sp.tier ? `<span class="mt-1 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-[#0054A9]/10 text-[#0054A9] font-secondary">${escapeHtml(sp.tier)}</span>` : ''}
      </div>
    `;
  }).join('');
}

// --- RENDER COLLEGIATE HONOR STANDINGS (PODIUM) ---
function renderPodium() {
  const container = document.getElementById('podium-section');
  if (!container) return;

  if (state.universities.length === 0) {
    container.innerHTML = `<div class="col-span-full text-center py-10 text-[#475569] text-xs font-secondary font-semibold">No institutions currently registered.</div>`;
    return;
  }

  const first = state.universities[0] || null;
  const second = state.universities[1] || null;
  const third = state.universities[2] || null;
  const totalComps = state.competitions.length;

  const slots = [
    {
      uni: second,
      rankNum: '2',
      order: 'order-2 md:order-1',
      cardClass: 'podium-card podium-silver px-6 py-6 sm:px-7 sm:py-7',
      watermark: '02',
      watermarkColor: 'text-[#64748B]',
      badgeText: '2nd Place • Silver',
      badgeStyle: 'medal-badge-silver font-secondary',
      avatarOuter: 'podium-avatar-silver p-[2.5px] rounded-[1.15rem]',
      rankPinClass: 'medal-badge-silver',
      scoreBoxClass: 'podium-score-silver',
      scoreLabelColor: 'text-[#526173]',
      ptsColor: 'text-[#526173]',
      btnStyle: 'podium-btn-silver font-secondary',
      crownSvg: `
        <svg class="w-3.5 h-3.5 text-white" viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 2l2.4 7.4h7.6l-6.2 4.5 2.4 7.4-6.2-4.5-6.2 4.5 2.4-7.4-6.2-4.5h7.6z"/>
        </svg>
      `
    },
    {
      uni: first,
      rankNum: '1',
      order: 'order-1 md:order-2',
      cardClass: 'podium-card podium-gold px-7 py-7 sm:px-8 sm:py-9 md:-translate-y-3',
      watermark: '01',
      watermarkColor: 'text-[#C69214]',
      badgeText: 'Champion • Gold',
      badgeStyle: 'medal-badge-gold font-black font-secondary',
      avatarOuter: 'podium-avatar-gold p-[3px] rounded-[1.2rem]',
      rankPinClass: 'medal-badge-gold',
      scoreBoxClass: 'podium-score-gold',
      scoreLabelColor: 'text-[#8F6608]',
      ptsColor: 'text-[#B38108]',
      btnStyle: 'podium-btn-gold font-bold font-secondary',
      crownSvg: `
        <svg class="w-4 h-4 text-[#FFF4CC]" viewBox="0 0 24 24" fill="currentColor">
          <path d="M5 16L3 5l5.5 5L12 4l3.5 6L21 5l-2 11H5m14 3c0 .6-.4 1-1 1H6c-.6 0-1-.4-1-1v-1h14v1z"/>
        </svg>
      `
    },
    {
      uni: third,
      rankNum: '3',
      order: 'order-3 md:order-3',
      cardClass: 'podium-card podium-bronze px-6 py-6 sm:px-7 sm:py-6',
      watermark: '03',
      watermarkColor: 'text-[#A55D2C]',
      badgeText: '3rd Place • Bronze',
      badgeStyle: 'medal-badge-bronze font-secondary',
      avatarOuter: 'podium-avatar-bronze p-[2.5px] rounded-[1.15rem]',
      rankPinClass: 'medal-badge-bronze',
      scoreBoxClass: 'podium-score-bronze',
      scoreLabelColor: 'text-[#8A4A20]',
      ptsColor: 'text-[#9A5528]',
      btnStyle: 'podium-btn-bronze font-secondary',
      crownSvg: `
        <svg class="w-3.5 h-3.5 text-white" viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 2l2.4 7.4h7.6l-6.2 4.5 2.4 7.4-6.2-4.5-6.2 4.5 2.4-7.4-6.2-4.5h7.6z"/>
        </svg>
      `
    }
  ];

  container.innerHTML = slots.map(slot => {
    if (!slot.uni) return '';
    const u = slot.uni;
    const arabic = u.arabicName || '';
    const city = u.city || 'Sultanate of Oman';
    const isChampion = slot.rankNum === '1';
    const avatarSize = isChampion ? 'w-16 h-16' : 'w-14 h-14';
    const avatar = getInstitutionAvatarHtml(u, avatarSize, isChampion ? 'text-base' : 'text-sm');
    const eventsDone = u.scoresCount || 0;

    return `
      <div class="${slot.order} flex flex-col">
        <div data-uni-id="${escapeHtml(u.id)}" class="uni-card-trigger cursor-pointer ${slot.cardClass} flex flex-col items-center text-center group relative">
          
          <!-- Subtle Rank Watermark -->
          <div class="absolute -top-2 right-2 text-7xl font-black font-mono select-none pointer-events-none opacity-[0.07] ${slot.watermarkColor}">
            ${slot.watermark}
          </div>

          <!-- Top Metallic Honor Pill -->
          <div class="relative z-10 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[11px] uppercase tracking-wider font-extrabold ${slot.badgeStyle} mb-5">
            ${slot.crownSvg}
            <span>${escapeHtml(slot.badgeText)}</span>
          </div>

          <!-- University Avatar with Metallic Halo & Corner Rank Medallion -->
          <div class="relative mb-4 transition-transform duration-300 group-hover:scale-105">
            <div class="${slot.avatarOuter}">
              <div class="bg-white p-1 rounded-[1rem]">
                ${avatar}
              </div>
            </div>
            <div class="absolute -bottom-1.5 -right-1.5 w-6 h-6 rounded-full ${slot.rankPinClass} border-2 border-white flex items-center justify-center text-[10px] font-black font-primary">
              ${slot.rankNum}
            </div>
          </div>

          <!-- Institution Title (Deep Navy for Sunlight Contrast) -->
          <h4 class="font-extrabold text-[#002855] ${isChampion ? 'text-lg sm:text-xl' : 'text-base sm:text-lg'} tracking-tight line-clamp-2 min-h-[44px] flex items-center justify-center group-hover:text-[#0054A9] transition px-2 font-primary">
            ${escapeHtml(u.name)}
          </h4>
          ${arabic ? `<p class="text-xs text-[#475569] font-medium line-clamp-1 mb-1.5 font-secondary">${escapeHtml(arabic)}</p>` : ''}

          <!-- Compact Metadata Strip (Harmonizes with Royal Blue Page) -->
          <div class="flex items-center justify-center flex-wrap gap-1.5 mt-1 mb-4">
            <span class="inline-flex items-center gap-1 text-[11px] font-bold text-[#2C5697] bg-[#edf5fc] px-2.5 py-0.5 rounded-full border border-[#8BB6E2]/55 font-secondary">
              <span>📍 ${escapeHtml(city)}</span>
            </span>
            <span class="inline-flex items-center gap-1 text-[11px] font-bold text-[#475569] bg-white px-2.5 py-0.5 rounded-full border border-[#cbd5e1]/80 font-secondary">
              <span>${eventsDone}/${totalComps} Events</span>
            </span>
          </div>

          <!-- Metallic-Tinted Score Display Panel -->
          <div class="w-full ${slot.scoreBoxClass} rounded-2xl py-3.5 px-4 mt-0.5 transition">
            <div class="text-[10px] font-bold uppercase tracking-widest ${slot.scoreLabelColor} font-secondary">Total Championship Score</div>
            <div class="${isChampion ? 'text-4xl sm:text-[2.6rem]' : 'text-3xl sm:text-4xl'} leading-none font-black text-[#002855] tabular-nums tracking-tight mt-1.5 font-primary">
              ${u.totalPoints.toLocaleString()}<span class="text-xs font-extrabold ${slot.ptsColor} uppercase ml-1 font-secondary">pts</span>
            </div>
          </div>

          <!-- Action Button -->
          <div class="w-full mt-4">
            <div class="w-full py-2.5 px-3 rounded-xl text-xs font-bold transition-all duration-200 flex items-center justify-center gap-1.5 ${slot.btnStyle}">
              <span>View Scorecard</span>
              <svg class="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"/>
              </svg>
            </div>
          </div>

        </div>
      </div>
    `;
  }).join('');
}

// --- RENDER ALL COMPETITORS LIVE TICKER SCROLLING BAR ---
function renderCompetitorsTicker() {
  const container = document.getElementById('competitors-ticker');
  if (!container) return;

  if (state.universities.length === 0) {
    container.innerHTML = `<span class="text-xs text-[#475569] px-4 font-secondary font-semibold">Loading competitor standings...</span>`;
    return;
  }

  // Create card items for each university
  const itemsHtml = state.universities.map(u => {
    let rankBadge = '';
    if (u.rank === 1) {
      rankBadge = `<span class="px-1.5 py-0.5 rounded text-[10px] font-black medal-badge-gold font-secondary">#1</span>`;
    } else if (u.rank === 2) {
      rankBadge = `<span class="px-1.5 py-0.5 rounded text-[10px] font-black medal-badge-silver font-secondary">#2</span>`;
    } else if (u.rank === 3) {
      rankBadge = `<span class="px-1.5 py-0.5 rounded text-[10px] font-black medal-badge-bronze font-secondary">#3</span>`;
    } else {
      rankBadge = `<span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#edf5fc] text-[#002855] border border-[#8BB6E2] font-secondary">#${u.rank}</span>`;
    }

    const avatar = getInstitutionAvatarHtml(u, 'w-6 h-6', 'text-[9px]');
    const displayName = u.shortName || u.name;

    return `
      <div data-uni-id="${escapeHtml(u.id)}" class="ticker-item uni-card-trigger">
        ${rankBadge}
        ${avatar}
        <span class="font-bold text-xs text-[#002855] truncate max-w-[130px] sm:max-w-[180px] font-primary">${escapeHtml(displayName)}</span>
        <span class="text-xs font-black text-[#0054A9] tabular-nums font-primary">${u.totalPoints.toLocaleString()} <span class="text-[9px] font-bold text-[#475569] font-secondary">pts</span></span>
      </div>
    `;
  }).join('');

  // Duplicate items for a continuous, seamless infinite loop
  container.innerHTML = itemsHtml + itemsHtml;
}

// --- RENDER FULL LEADERBOARD TABLE WITH SORTING & FILTERING ---
function renderLeaderboard() {
  const tbody = document.getElementById('leaderboard-tbody');
  const empty = document.getElementById('leaderboard-empty');
  const clearBtn = document.getElementById('clear-search-btn');
  if (!tbody) return;

  if (clearBtn) {
    if (state.searchQuery.trim().length > 0) {
      clearBtn.classList.remove('hidden');
    } else {
      clearBtn.classList.add('hidden');
    }
  }

  // Filter logic
  let filtered = state.universities.slice();

  if (state.activeFilter === 'podium') {
    filtered = filtered.filter(u => u.rank <= 3);
  } else if (state.activeFilter === 'muscat') {
    filtered = filtered.filter(u => (u.city || '').toLowerCase().includes('muscat') || (u.city || '').toLowerCase().includes('khoudh') || (u.city || '').toLowerCase().includes('bousher'));
  } else if (state.activeFilter === 'regional') {
    filtered = filtered.filter(u => !(u.city || '').toLowerCase().includes('muscat') && !(u.city || '').toLowerCase().includes('khoudh') && !(u.city || '').toLowerCase().includes('bousher'));
  }

  // Search logic
  const query = state.searchQuery.toLowerCase().trim();
  if (query) {
    filtered = filtered.filter(u => {
      const nameMatch = u.name.toLowerCase().includes(query);
      const shortMatch = (u.shortName || '').toLowerCase().includes(query);
      const arabicMatch = (u.arabicName || '').toLowerCase().includes(query);
      const cityMatch = (u.city || '').toLowerCase().includes(query);
      return nameMatch || shortMatch || arabicMatch || cityMatch;
    });
  }

  // Sorting logic
  filtered.sort((a, b) => {
    let factor = state.sortDirection === 'asc' ? 1 : -1;
    if (state.sortColumn === 'rank') {
      return (a.rank - b.rank) * factor;
    } else if (state.sortColumn === 'name') {
      return a.name.localeCompare(b.name) * factor;
    } else if (state.sortColumn === 'city') {
      return (a.city || '').localeCompare(b.city || '') * factor;
    } else if (state.sortColumn === 'events') {
      return (a.scoresCount - b.scoresCount) * factor;
    } else {
      // Default: points
      return (a.totalPoints - b.totalPoints) * factor;
    }
  });

  updateSortIcons();

  if (filtered.length === 0) {
    tbody.innerHTML = '';
    if (empty) empty.classList.remove('hidden');
    return;
  }
  if (empty) empty.classList.add('hidden');

  const countBadge = document.getElementById('uni-count-badge');
  if (countBadge) {
    countBadge.textContent = `${filtered.length} ${filtered.length === 1 ? 'Institution' : 'Institutions'}`;
  }

  const leaderPoints = state.universities.length > 0 ? state.universities[0].totalPoints : 1;

  tbody.innerHTML = filtered.map(uni => {
    let rankBadge = '';
    if (uni.rank === 1) {
      rankBadge = `<div class="inline-flex items-center justify-center w-8 h-8 rounded-xl medal-badge-gold font-black text-xs font-primary">01</div>`;
    } else if (uni.rank === 2) {
      rankBadge = `<div class="inline-flex items-center justify-center w-8 h-8 rounded-xl medal-badge-silver font-black text-xs font-primary">02</div>`;
    } else if (uni.rank === 3) {
      rankBadge = `<div class="inline-flex items-center justify-center w-8 h-8 rounded-xl medal-badge-bronze font-black text-xs font-primary">03</div>`;
    } else {
      rankBadge = `<div class="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-[#edf5fc] text-[#002855] font-extrabold text-xs border border-[#8BB6E2] font-primary">#${uni.rank < 10 ? '0' + uni.rank : uni.rank}</div>`;
    }

    const count = uni.scoresCount || 0;
    const totalComps = state.competitions.length;
    const avatar = getInstitutionAvatarHtml(uni, 'w-10 h-10', 'text-xs');
    const city = uni.city || 'Muscat';
    const arabic = uni.arabicName || '';
    const pctOfLeader = leaderPoints > 0 ? Math.round((uni.totalPoints / leaderPoints) * 100) : 0;

    return `
      <tr data-uni-id="${escapeHtml(uni.id)}" class="uni-card-trigger modern-table-row cursor-pointer group">
        <td class="py-3 px-3 text-center">
          ${rankBadge}
        </td>

        <td class="py-3 px-4">
          <div class="flex items-center space-x-3">
            ${avatar}
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="font-extrabold text-[#002855] text-sm group-hover:text-[#0054A9] transition truncate font-primary">
                  ${escapeHtml(uni.name)}
                </span>
                ${uni.shortName ? `<span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#0054A9]/10 text-[#0054A9] border border-[#0054A9]/30 uppercase font-secondary">${escapeHtml(uni.shortName)}</span>` : ''}
              </div>
              <div class="flex items-center gap-1.5 text-[11px] text-[#475569] mt-0.5 font-secondary">
                <span>📍 ${escapeHtml(city)}</span>
                ${arabic ? `<span>• ${escapeHtml(arabic)}</span>` : ''}
              </div>
            </div>
          </div>
        </td>

        <td class="py-3 px-3 text-center">
          ${count === totalComps ? `
            <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-300 font-secondary">
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-600"></span>
              ${count} / ${totalComps}
            </span>
          ` : `
            <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#edf5fc] text-[#0054A9] border border-[#8BB6E2] font-secondary">
              <span class="w-1.5 h-1.5 rounded-full bg-[#0054A9]"></span>
              ${count} / ${totalComps}
            </span>
          `}
        </td>

        <td class="py-3 px-4 text-right">
          <div class="flex flex-col items-end">
            <div class="flex items-baseline gap-1">
              <span class="text-base font-black text-[#002855] tabular-nums font-primary">${uni.totalPoints.toLocaleString()}</span>
              <span class="text-[10px] font-bold text-[#0054A9] uppercase font-secondary">pts</span>
            </div>
            <div class="w-24 bg-[#e2e8f0] rounded-full h-1.5 mt-1 overflow-hidden border border-[#cbd5e1]">
              <div class="bg-gradient-to-r from-[#2C5697] to-[#0054A9] h-1.5 rounded-full" style="width: ${pctOfLeader}%"></div>
            </div>
          </div>
        </td>

        <td class="py-3 px-3 text-center">
          <button class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold text-[#0054A9] group-hover:text-white bg-[#edf5fc] group-hover:bg-[#0054A9] border border-[#8BB6E2] group-hover:border-[#0054A9] shadow-sm transition font-secondary">
            <span>Details</span>
            <svg class="w-3 h-3 group-hover:translate-x-0.5 transition" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"/></svg>
          </button>
        </td>
      </tr>
    `;
  }).join('');
}

function setLeaderboardFilter(filterType, btnEl) {
  state.activeFilter = filterType;
  document.querySelectorAll('.filter-chip').forEach(btn => btn.classList.remove('active'));
  
  if (btnEl) {
    btnEl.classList.add('active');
  } else if (typeof event !== 'undefined' && event && event.target) {
    const clickedBtn = event.target.closest('.filter-chip');
    if (clickedBtn) clickedBtn.classList.add('active');
  }
  renderLeaderboard();
}

function sortTableBy(col) {
  if (state.sortColumn === col) {
    state.sortDirection = state.sortDirection === 'asc' ? 'desc' : 'asc';
  } else {
    state.sortColumn = col;
    state.sortDirection = col === 'name' || col === 'city' ? 'asc' : 'desc';
  }
  renderLeaderboard();
}

function updateSortIcons() {
  ['rank', 'name', 'city', 'events', 'points'].forEach(c => {
    const icon = document.getElementById(`sort-icon-${c}`);
    if (icon) {
      if (state.sortColumn === c) {
        icon.textContent = state.sortDirection === 'asc' ? '▲' : '▼';
        icon.className = 'text-[10px] text-[#8BB6E2] font-bold';
      } else {
        icon.textContent = '⇅';
        icon.className = 'text-[10px] text-[#9FA1A2]';
      }
    }
  });
}

// --- CSV EXPORT UTILITY ---
function exportLeaderboardCSV() {
  if (state.universities.length === 0) return;

  const rows = [
    ['Rank', 'Institution', 'Acronym', 'Campus', 'Events Completed', 'Total Championship Points']
  ];

  state.universities.forEach(u => {
    rows.push([
      u.rank,
      `"${u.name}"`,
      `"${u.shortName || ''}"`,
      `"${u.city || ''}"`,
      u.scoresCount,
      u.totalPoints
    ]);
  });

  const csvContent = 'data:text/csv;charset=utf-8,' + rows.map(r => r.join(',')).join('\n');
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement('a');
  link.setAttribute('href', encodedUri);
  link.setAttribute('download', 'gufest_2026_standings.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  showToast('Standings exported as CSV', 'info');
}

/**
 * Returns placement label & metallic badge metadata for the 5 / 3 / 1 scoring system
 */
function getPlacementMeta(points) {
  const pts = Number(points);
  if (pts === 5) {
    return { label: '1st Place', short: '1st • 5 pts', badgeClass: 'medal-badge-gold' };
  }
  if (pts === 3) {
    return { label: '2nd Place', short: '2nd • 3 pts', badgeClass: 'medal-badge-silver' };
  }
  if (pts === 1) {
    return { label: '3rd Place', short: '3rd • 1 pt', badgeClass: 'medal-badge-bronze' };
  }
  return {
    label: `${pts} pts`,
    short: `${pts} pts`,
    badgeClass: 'bg-[#edf5fc] text-[#002855] border border-[#8BB6E2]'
  };
}

// --- TRANSPARENT CERTIFIED SCORECARD MODAL ---
function openBreakdownModal(universityId) {
  const uni = state.universities.find(u => u.id === universityId);
  if (!uni) return;

  const modal = document.getElementById('breakdown-modal');
  const nameEl = document.getElementById('modal-uni-name');
  if (nameEl) nameEl.textContent = uni.name;
  
  const arabicEl = document.getElementById('modal-uni-arabic');
  if (arabicEl) arabicEl.textContent = uni.arabicName || '';

  const cityEl = document.getElementById('modal-uni-city');
  if (cityEl) cityEl.textContent = `${uni.city || 'Muscat, Oman'} • GUfest Competitor`;

  const rankEl = document.getElementById('modal-uni-rank-badge');
  if (rankEl) {
    if (uni.rank === 1) {
      rankEl.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider medal-badge-gold font-secondary';
      rankEl.textContent = 'Champion #1 • Gold';
    } else if (uni.rank === 2) {
      rankEl.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider medal-badge-silver font-secondary';
      rankEl.textContent = '2nd Place #2 • Silver';
    } else if (uni.rank === 3) {
      rankEl.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider medal-badge-bronze font-secondary';
      rankEl.textContent = '3rd Place #3 • Bronze';
    } else {
      rankEl.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#edf5fc] text-[#002855] border border-[#8BB6E2]/60 font-secondary';
      rankEl.textContent = `Rank #${uni.rank}`;
    }
  }

  const crestEl = document.getElementById('modal-uni-crest');
  if (crestEl) {
    crestEl.innerHTML = getInstitutionAvatarHtml(uni, 'w-14 h-14', 'text-sm');
  }

  const totalEl = document.getElementById('modal-uni-total');
  if (totalEl) totalEl.textContent = uni.totalPoints.toLocaleString();

  const countEl = document.getElementById('modal-uni-events-count');
  if (countEl) countEl.textContent = `${uni.scoresCount} / ${state.competitions.length}`;

  const compMap = new Map();
  state.competitions.forEach(c => compMap.set(c.id, c));
  const uniScores = state.scores.filter(s => s.universityId === uni.id);

  const listContainer = document.getElementById('modal-breakdown-list');
  if (uniScores.length === 0) {
    listContainer.innerHTML = `<div class="p-8 text-center text-xs text-[#64748b] bg-[#edf5fc] rounded-xl border border-[#8BB6E2]/40 font-secondary">No event scores recorded for this institution yet.</div>`;
  } else {
    listContainer.innerHTML = `
      <div class="border border-[#cbd5e1] rounded-xl overflow-hidden shadow-sm">
        <table class="w-full text-left text-xs">
          <thead class="bg-[#0054A9] text-white font-bold border-b border-[#003e7e] font-secondary">
            <tr>
              <th class="py-2.5 px-3.5">Tournament Discipline</th>
              <th class="py-2.5 px-3 text-center">Multiplier</th>
              <th class="py-2.5 px-3 text-center">Placement</th>
              <th class="py-2.5 px-3.5 text-right font-bold">Points Awarded</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-[#e2e8f0] font-primary bg-white">
            ${uniScores.map(score => {
              const comp = compMap.get(score.competitionId) || { title: 'Tournament', weight: 1.0, category: 'General' };
              const weight = Number(comp.weight) || 1.0;
              const raw = Number(score.pointsEarned) || 0;
              const weighted = Math.round(raw * weight * 100) / 100;
              const pctOfTotal = uni.totalPoints > 0 ? Math.round((weighted / uni.totalPoints) * 100) : 0;
              const placeMeta = getPlacementMeta(raw);

              return `
                <tr class="hover:bg-[#edf5fc]/60 transition-colors">
                  <td class="py-3 px-3.5">
                    <div class="font-bold text-[#002855]">${escapeHtml(comp.title)}</div>
                    <div class="text-[10px] text-[#64748b] font-medium font-secondary">${escapeHtml(comp.category || 'GUfest Tournament')}</div>
                  </td>
                  <td class="py-3 px-3 text-center">
                    <span class="px-2 py-0.5 rounded font-mono font-bold text-[11px] bg-[#edf5fc] text-[#0054A9] border border-[#8BB6E2]">${weight}×</span>
                  </td>
                  <td class="py-3 px-3 text-center">
                    <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold font-secondary ${placeMeta.badgeClass}">
                      ${escapeHtml(placeMeta.short)}
                    </span>
                  </td>
                  <td class="py-3 px-3.5 text-right">
                    <div class="font-black font-mono text-[#002855] text-sm">${weighted} <span class="text-[10px] text-[#0054A9] font-bold uppercase font-secondary">pts</span></div>
                    <div class="text-[10px] text-[#64748b] font-secondary font-mono">${pctOfTotal}% of total</div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  modal.classList.remove('hidden');
}

function closeBreakdownModal() {
  const modal = document.getElementById('breakdown-modal');
  if (modal) modal.classList.add('hidden');
}

// --- ADMIN PORTAL LOGIC (BOTTOM DRAWER - MINIMAL & CLEAN) ---
function toggleAdminPanel() {
  const adminContainer = document.getElementById('admin-container');
  const btnText = document.getElementById('admin-btn-text');
  state.isAdminOpen = !state.isAdminOpen;

  if (state.isAdminOpen) {
    adminContainer.classList.remove('hidden');
    if (btnText) btnText.textContent = 'Close Admin';
    checkAuthStatus();
    adminContainer.scrollIntoView({ behavior: 'smooth' });
  } else {
    adminContainer.classList.add('hidden');
    if (btnText) btnText.textContent = 'Admin Panel';
  }
}

function switchAdminTab(tabName) {
  state.activeAdminTab = tabName;
  if (tabName !== 'scores' && state.editingScoreId) cancelScoreEdit();
  if (tabName !== 'unis' && state.editingUniId) cancelUniEdit();
  if (tabName !== 'comps' && state.editingCompId) cancelCompEdit();
  if (tabName !== 'sponsors' && state.editingSponsorId) cancelSponsorEdit();
  if (tabName === 'branding') syncSiteLogoForm();
  ['scores', 'unis', 'comps', 'sponsors', 'branding'].forEach(t => {
    const btn = document.getElementById(`tab-btn-${t}`);
    const content = document.getElementById(`tab-content-${t}`);
    if (btn && content) {
      if (t === tabName) {
        btn.className = 'pb-2 text-[#0054A9] border-b-2 border-[#0054A9] font-bold font-secondary';
        content.classList.remove('hidden');
      } else {
        btn.className = 'pb-2 text-[#64748b] hover:text-[#002855] border-b-2 border-transparent font-secondary';
        content.classList.add('hidden');
      }
    }
  });
}

function checkAuthStatus() {
  const authSection = document.getElementById('admin-authenticated-view');
  const loginSection = document.getElementById('admin-login-view');
  const logoutBtn = document.getElementById('admin-logout-btn');
  const pill = document.getElementById('admin-status-pill');

  if (state.adminToken) {
    if (authSection) authSection.classList.remove('hidden');
    if (loginSection) loginSection.classList.add('hidden');
    if (logoutBtn) logoutBtn.classList.remove('hidden');
    if (pill) {
      pill.textContent = 'Authenticated';
      pill.className = 'px-2 py-0.5 rounded text-[10px] font-bold bg-[#0054A9]/10 text-[#0054A9] border border-[#0054A9]/30 font-secondary';
    }
  } else {
    if (authSection) authSection.classList.add('hidden');
    if (loginSection) loginSection.classList.remove('hidden');
    if (logoutBtn) logoutBtn.classList.add('hidden');
    if (pill) {
      pill.textContent = 'Sign-In Required';
      pill.className = 'px-2 py-0.5 rounded text-[10px] font-medium bg-[#f1f5f9] text-[#64748b] border border-[#cbd5e1] font-secondary';
    }
  }
}

async function handleAdminLogin(username, password) {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const result = await res.json();
    if (result.success) {
      state.adminToken = result.token;
      sessionStorage.setItem('leaderboard_admin_token', result.token);
      const pInput = document.getElementById('admin-password');
      if (pInput) pInput.value = '';
      showToast('Authenticated successfully', 'success');
      checkAuthStatus();
      renderAdminDropdowns();
      renderAdminTables();
    } else {
      const pInput = document.getElementById('admin-password');
      if (pInput) pInput.value = '';
      showToast(result.error || 'Invalid credentials', 'error');
    }
  } catch (err) {
    showToast('Network error during authentication', 'error');
  }
}

function handleAdminLogout(notify = true) {
  if (state.adminToken) {
    fetch('/api/auth/logout', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${state.adminToken}` }
    }).catch(() => {});
  }
  state.adminToken = null;
  cancelScoreEdit();
  cancelUniEdit();
  cancelCompEdit();
  cancelSponsorEdit();
  sessionStorage.removeItem('leaderboard_admin_token');
  const uInput = document.getElementById('admin-username');
  const pInput = document.getElementById('admin-password');
  if (uInput) uInput.value = '';
  if (pInput) pInput.value = '';
  if (notify) showToast('Signed out of admin panel', 'info');
  checkAuthStatus();
}

const ALL_PLACEMENT_OPTIONS = [
  { value: 5, label: '1st Place (5 pts)' },
  { value: 3, label: '2nd Place (3 pts)' },
  { value: 1, label: '3rd Place (1 pt)' }
];

function getCompetitionScoreStatus(compId, excludeScoreId = null) {
  const usedPoints = new Set();
  const usedUniIds = new Set();

  state.scores.forEach(s => {
    if (s.competitionId !== compId) return;
    if (excludeScoreId && s.id === excludeScoreId) return;
    usedPoints.add(Number(s.pointsEarned));
    usedUniIds.add(s.universityId);
  });

  const remainingPlaces = ALL_PLACEMENT_OPTIONS.filter(opt => !usedPoints.has(opt.value));
  return {
    usedPoints,
    usedUniIds,
    remainingPlaces,
    isCompleted: remainingPlaces.length === 0
  };
}

function syncScoreFormOptionsForCompetition() {
  const uniSelect = document.getElementById('score-uni-select');
  const compSelect = document.getElementById('score-comp-select');
  const pointsSelect = document.getElementById('score-points-input');
  const selectedCompId = compSelect ? compSelect.value : '';
  const excludeId = state.editingScoreId;
  const status = selectedCompId ? getCompetitionScoreStatus(selectedCompId, excludeId) : null;

  if (uniSelect) {
    const prevUni = uniSelect.value;
    uniSelect.innerHTML = `
      <option value="">-- Choose University --</option>
      ${state.universities.map(u => `<option value="${escapeHtml(u.id)}">${escapeHtml(u.name)} (${escapeHtml(u.shortName || u.id)})</option>`).join('')}
    `;
    if (prevUni && state.universities.some(u => u.id === prevUni)) {
      uniSelect.value = prevUni;
    } else {
      uniSelect.value = '';
    }
  }

  if (pointsSelect) {
    const prevPts = pointsSelect.value;
    const availablePlaces = status ? status.remainingPlaces : ALL_PLACEMENT_OPTIONS;

    pointsSelect.innerHTML = `
      <option value="">-- Choose Place --</option>
      ${availablePlaces.map(opt => `<option value="${opt.value}">${escapeHtml(opt.label)}</option>`).join('')}
    `;
    if (prevPts && availablePlaces.some(opt => String(opt.value) === String(prevPts))) {
      pointsSelect.value = String(prevPts);
    } else {
      pointsSelect.value = '';
    }
  }
}

function renderAdminDropdowns() {
  const compSelect = document.getElementById('score-comp-select');
  const excludeId = state.editingScoreId;

  if (compSelect) {
    const prevComp = compSelect.value;
    const availableComps = state.competitions.filter(c => !getCompetitionScoreStatus(c.id, excludeId).isCompleted);

    if (availableComps.length === 0) {
      compSelect.innerHTML = `<option value="">-- All competitions finished --</option>`;
      compSelect.value = '';
    } else {
      compSelect.innerHTML = `
        <option value="">-- Choose Competition --</option>
        ${availableComps.map(c => {
          const st = getCompetitionScoreStatus(c.id, excludeId);
          const left = st.remainingPlaces.length;
          const leftHint = left < 3 ? ` • ${left} ${left === 1 ? 'place' : 'places'} left` : '';
          const weightHint = Number(c.weight) !== 1 ? ` (${c.weight}×)` : '';
          return `<option value="${escapeHtml(c.id)}" data-weight="${c.weight}">${escapeHtml(c.title)}${weightHint}${leftHint}</option>`;
        }).join('')}
      `;
      if (prevComp && availableComps.some(c => c.id === prevComp)) {
        compSelect.value = prevComp;
      } else {
        compSelect.value = '';
      }
    }
  }

  syncScoreFormOptionsForCompetition();
  updateScoreCalculationPreview();
}

function updateScoreCalculationPreview() {
  const compSelect = document.getElementById('score-comp-select');
  const pointsInput = document.getElementById('score-points-input');
  const previewEl = document.getElementById('score-preview-calc');
  if (!previewEl || !compSelect || !pointsInput) return;

  const selectedOpt = compSelect.options[compSelect.selectedIndex];
  const weight = selectedOpt ? Number(selectedOpt.getAttribute('data-weight') || 1.0) : 1.0;
  const raw = Number(pointsInput.value) || 0;

  if (compSelect.value && pointsInput.value !== '') {
    const placeMeta = getPlacementMeta(raw);
    const contribution = Math.round(raw * weight * 100) / 100;
    if (weight === 1) {
      previewEl.innerHTML = `Placement: <strong class="text-[#002855]">${escapeHtml(placeMeta.label)}</strong> = <strong class="text-[#0054A9] font-bold font-primary">${contribution} ${contribution === 1 ? 'pt' : 'pts'}</strong> awarded.`;
    } else {
      previewEl.innerHTML = `Calculation: <strong class="text-[#002855]">${escapeHtml(placeMeta.label)} (${raw})</strong> × <strong class="text-[#002855]">${weight}×</strong> = <strong class="text-[#0054A9] font-bold font-primary">${contribution} pts</strong> awarded.`;
    }
  } else {
    previewEl.textContent = 'Select university, competition, and placement (1st = 5 pts, 2nd = 3 pts, 3rd = 1 pt).';
  }
}

function renderAdminTables() {
  const uniTbody = document.getElementById('admin-universities-tbody');
  if (uniTbody) {
    uniTbody.innerHTML = state.universities.map(u => {
      const isEditing = state.editingUniId === u.id;
      const thumb = getInstitutionAvatarHtml(u, 'w-7 h-7', 'text-[9px]');
      return `
        <tr class="${isEditing ? 'bg-[#edf5fc] ring-1 ring-inset ring-[#0054A9]/40' : 'hover:bg-[#edf5fc]/50'} transition-colors">
          <td class="py-2.5 px-3.5 font-bold text-[#002855] font-primary">
            <div class="flex items-center gap-2.5">
              ${thumb}
              <span>${escapeHtml(u.name)} (${escapeHtml(u.shortName || u.id)})</span>
            </div>
          </td>
          <td class="py-2.5 px-3 text-center text-[#64748b] font-secondary">${escapeHtml(u.city || '—')}</td>
          <td class="py-2.5 px-3 text-right font-black font-primary text-[#002855]">${u.totalPoints}</td>
          <td class="py-2.5 px-3 text-right whitespace-nowrap">
            <div class="inline-flex items-center justify-end gap-2.5">
              <button type="button" onclick="startEditUni('${escapeHtml(u.id)}')" class="text-[#0054A9] hover:text-[#003e7e] text-xs font-bold font-secondary">${isEditing ? 'Editing' : 'Edit'}</button>
              <button type="button" onclick="deleteUniversity('${escapeHtml(u.id)}')" class="text-rose-600 hover:text-rose-800 text-xs font-bold font-secondary">Remove</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  const compTbody = document.getElementById('admin-competitions-tbody');
  if (compTbody) {
    compTbody.innerHTML = state.competitions.map(c => {
      const isEditing = state.editingCompId === c.id;
      const st = getCompetitionScoreStatus(c.id);
      const awarded = 3 - st.remainingPlaces.length;
      const statusBadge = st.isCompleted
        ? `<span class="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-300 font-secondary">Finished</span>`
        : `<span class="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-[#edf5fc] text-[#0054A9] border border-[#8BB6E2] font-secondary">${awarded}/3 Places</span>`;

      return `
        <tr class="${isEditing ? 'bg-[#edf5fc] ring-1 ring-inset ring-[#0054A9]/40' : 'hover:bg-[#edf5fc]/50'} transition-colors">
          <td class="py-2.5 px-3.5 font-bold text-[#002855] font-primary">
            <div class="flex items-center gap-2 flex-wrap">
              <span>${escapeHtml(c.title)}</span>
              ${statusBadge}
            </div>
          </td>
          <td class="py-2.5 px-3 text-center font-bold text-[#0054A9] font-secondary">${c.weight}×</td>
          <td class="py-2.5 px-3 text-right whitespace-nowrap">
            <div class="inline-flex items-center justify-end gap-2.5">
              <button type="button" onclick="startEditComp('${escapeHtml(c.id)}')" class="text-[#0054A9] hover:text-[#003e7e] text-xs font-bold font-secondary">${isEditing ? 'Editing' : 'Edit'}</button>
              <button type="button" onclick="deleteCompetition('${escapeHtml(c.id)}')" class="text-rose-600 hover:text-rose-800 text-xs font-bold font-secondary">Remove</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  const scoresTbody = document.getElementById('admin-scores-tbody');
  if (scoresTbody) {
    const uniMap = new Map();
    state.universities.forEach(u => uniMap.set(u.id, u.shortName || u.name));
    const compMap = new Map();
    state.competitions.forEach(c => compMap.set(c.id, c));

    scoresTbody.innerHTML = state.scores.map(s => {
      const uName = uniMap.get(s.universityId) || 'Unknown';
      const comp = compMap.get(s.competitionId) || { title: 'Unknown', weight: 1.0 };
      const weighted = Math.round(Number(s.pointsEarned) * Number(comp.weight) * 100) / 100;
      const isEditing = state.editingScoreId === s.id;
      const placeMeta = getPlacementMeta(s.pointsEarned);

      return `
        <tr class="${isEditing ? 'bg-[#edf5fc] ring-1 ring-inset ring-[#0054A9]/40' : 'hover:bg-[#edf5fc]/50'} transition-colors">
          <td class="py-2.5 px-3.5 text-[#002855] font-bold font-primary">${escapeHtml(uName)}</td>
          <td class="py-2.5 px-3.5 text-[#64748b] truncate max-w-xs font-secondary">${escapeHtml(comp.title)}</td>
          <td class="py-2.5 px-3 text-center whitespace-nowrap">
            <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold font-secondary ${placeMeta.badgeClass}">${escapeHtml(placeMeta.short)}</span>
          </td>
          <td class="py-2.5 px-3 text-center text-[#0054A9] font-bold font-secondary">${comp.weight}×</td>
          <td class="py-2.5 px-3 text-right font-black text-[#002855] font-primary">${weighted}</td>
          <td class="py-2.5 px-3 text-right whitespace-nowrap">
            <div class="inline-flex items-center justify-end gap-2.5">
              <button type="button" onclick="startEditScore('${escapeHtml(s.id)}')" class="text-[#0054A9] hover:text-[#003e7e] text-xs font-bold font-secondary">${isEditing ? 'Editing' : 'Edit'}</button>
              <button type="button" onclick="deleteScore('${escapeHtml(s.id)}')" class="text-rose-600 hover:text-rose-800 text-xs font-bold font-secondary">Delete</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  const sponsorsTbody = document.getElementById('admin-sponsors-tbody');
  if (sponsorsTbody) {
    if (!state.sponsors || state.sponsors.length === 0) {
      sponsorsTbody.innerHTML = `
        <tr>
          <td colspan="3" class="py-6 text-center text-xs text-[#64748b] font-secondary">No partners or sponsors added yet.</td>
        </tr>
      `;
    } else {
      sponsorsTbody.innerHTML = state.sponsors.map(sp => {
        const isEditing = state.editingSponsorId === sp.id;
        const logoSrc = sp.logoUrl ? escapeHtml(sp.logoUrl) : '';
        const isValidLogo = logoSrc && (
          logoSrc.startsWith('http://') ||
          logoSrc.startsWith('https://') ||
          logoSrc.startsWith('/static/logos/')
        );
        const thumb = isValidLogo
          ? `<div class="w-8 h-8 rounded-lg bg-white border border-[#cbd5e1] p-0.5 flex items-center justify-center flex-shrink-0 overflow-hidden"><img src="${logoSrc}" alt="${escapeHtml(sp.name)}" class="max-w-full max-h-full object-contain" /></div>`
          : `<div class="w-8 h-8 rounded-lg bg-[#edf5fc] border border-[#8BB6E2] flex items-center justify-center flex-shrink-0 text-[10px] font-black text-[#0054A9]">${escapeHtml(sp.name.slice(0, 2).toUpperCase())}</div>`;

        return `
          <tr class="${isEditing ? 'bg-[#edf5fc] ring-1 ring-inset ring-[#0054A9]/40' : 'hover:bg-[#edf5fc]/50'} transition-colors">
            <td class="py-2.5 px-3.5 font-bold text-[#002855] font-primary">
              <div class="flex items-center gap-2.5">
                ${thumb}
                <span>${escapeHtml(sp.name)}</span>
              </div>
            </td>
            <td class="py-2.5 px-3 text-center text-[#64748b] font-secondary">${escapeHtml(sp.tier || '—')}</td>
            <td class="py-2.5 px-3 text-right whitespace-nowrap">
              <div class="inline-flex items-center justify-end gap-2.5">
                <button type="button" onclick="startEditSponsor('${escapeHtml(sp.id)}')" class="text-[#0054A9] hover:text-[#003e7e] text-xs font-bold font-secondary">${isEditing ? 'Editing' : 'Edit'}</button>
                <button type="button" onclick="deleteSponsor('${escapeHtml(sp.id)}')" class="text-rose-600 hover:text-rose-800 text-xs font-bold font-secondary">Remove</button>
              </div>
            </td>
          </tr>
        `;
      }).join('');
    }
  }
}

function startEditScore(scoreId) {
  const score = state.scores.find(s => s.id === scoreId);
  if (!score) return;

  state.editingScoreId = score.id;
  renderAdminDropdowns();

  const uniSelect = document.getElementById('score-uni-select');
  const compSelect = document.getElementById('score-comp-select');
  const pointsInput = document.getElementById('score-points-input');
  const submitBtn = document.getElementById('score-submit-btn');
  const banner = document.getElementById('score-edit-banner');
  const label = document.getElementById('score-edit-label');
  const form = document.getElementById('admin-score-form');

  if (compSelect) compSelect.value = score.competitionId;
  syncScoreFormOptionsForCompetition();
  if (uniSelect) uniSelect.value = score.universityId;
  if (pointsInput) pointsInput.value = String(Number(score.pointsEarned));
  if (submitBtn) submitBtn.textContent = 'Update Score';

  const uni = state.universities.find(u => u.id === score.universityId);
  const comp = state.competitions.find(c => c.id === score.competitionId);
  if (label) {
    const uLabel = uni ? (uni.shortName || uni.name) : 'University';
    const cLabel = comp ? comp.title : 'Competition';
    label.textContent = `Editing score: ${uLabel} — ${cLabel}`;
  }
  if (banner) banner.classList.remove('hidden');
  if (form) form.classList.add('border-[#0054A9]', 'ring-2', 'ring-[#0054A9]/15');

  updateScoreCalculationPreview();
  renderAdminTables();

  if (pointsInput) {
    pointsInput.focus();
  }
}

function cancelScoreEdit() {
  state.editingScoreId = null;

  const uniSelect = document.getElementById('score-uni-select');
  const compSelect = document.getElementById('score-comp-select');
  const pointsInput = document.getElementById('score-points-input');
  const submitBtn = document.getElementById('score-submit-btn');
  const banner = document.getElementById('score-edit-banner');
  const form = document.getElementById('admin-score-form');

  if (uniSelect) uniSelect.value = '';
  if (compSelect) compSelect.value = '';
  if (pointsInput) pointsInput.value = '';
  if (submitBtn) submitBtn.textContent = 'Save Score';
  if (banner) banner.classList.add('hidden');
  if (form) form.classList.remove('border-[#0054A9]', 'ring-2', 'ring-[#0054A9]/15');

  renderAdminDropdowns();
  renderAdminTables();
}

async function saveScore(universityId, competitionId, pointsEarned, scoreId = null) {
  if (!universityId || !competitionId) {
    showToast('Select both institution and tournament', 'error');
    return false;
  }
  const numericPoints = Number(pointsEarned);
  if (![5, 3, 1].includes(numericPoints)) {
    showToast('Select 1st Place (5 pts), 2nd Place (3 pts), or 3rd Place (1 pt)', 'error');
    return false;
  }
  let ok = false;
  try {
    const payload = { universityId, competitionId, pointsEarned: numericPoints };
    if (scoreId) payload.id = scoreId;

    const res = await fetch('/api/scores', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${state.adminToken}`
      },
      body: JSON.stringify(payload)
    });
    const result = await res.json();
    if (!result.success) throw new Error(result.error);
    showToast(result.message || (scoreId ? 'Score updated & rankings recalculated' : 'Score verified & rankings updated'), 'success');
    ok = true;
  } catch (err) {
    showToast(err.message || 'Failed to record score. Authentication required.', 'error');
  }

  if (ok) {
    await fetchLeaderboardData();
    renderPodium();
    renderCompetitorsTicker();
    renderLeaderboard();
    renderAdminDropdowns();
    renderAdminTables();
  }
  return ok;
}

function updateUniLogoPreview(logoUrl) {
  const preview = document.getElementById('uni-logo-preview');
  const clearBtn = document.getElementById('uni-logo-clear-btn');
  const cleanUrl = (logoUrl || '').trim();
  const isValid = cleanUrl && (
    cleanUrl.startsWith('http://') ||
    cleanUrl.startsWith('https://') ||
    cleanUrl.startsWith('/static/logos/')
  );

  if (preview) {
    if (isValid) {
      preview.innerHTML = `<img src="${escapeHtml(cleanUrl)}" alt="Logo preview" class="w-full h-full object-contain p-0.5" onerror="this.parentElement.innerHTML='<span class=\\'text-[10px] text-rose-500 font-bold\\'>Err</span>';" />`;
    } else {
      preview.innerHTML = `
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/>
        </svg>
      `;
    }
  }

  if (clearBtn) {
    if (cleanUrl) {
      clearBtn.classList.remove('hidden');
    } else {
      clearBtn.classList.add('hidden');
    }
  }
}

async function handleUniLogoFileUpload(file) {
  if (!file) return;

  const allowedTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
  if (!allowedTypes.includes(file.type)) {
    showToast('Please select a PNG, JPG, WEBP, or GIF image.', 'error');
    return;
  }
  if (file.size > 2 * 1024 * 1024) {
    showToast('Logo image must be under 2 MB.', 'error');
    return;
  }

  const uploadBtn = document.getElementById('uni-logo-upload-btn');
  const originalText = uploadBtn ? uploadBtn.textContent : 'Upload Logo';
  if (uploadBtn) {
    uploadBtn.disabled = true;
    uploadBtn.textContent = 'Uploading...';
  }

  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Failed to read image file'));
      reader.readAsDataURL(file);
    });

    const res = await fetch('/api/upload-logo', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${state.adminToken}`
      },
      body: JSON.stringify({ dataUrl })
    });
    const result = await res.json();
    if (!result.success) throw new Error(result.error || 'Logo upload failed');

    const urlInput = document.getElementById('uni-logo-url-input');
    if (urlInput) urlInput.value = result.logoUrl;
    updateUniLogoPreview(result.logoUrl);
    showToast('Logo uploaded — click Register/Update to save', 'success');
  } catch (err) {
    showToast(err.message || 'Failed to upload logo', 'error');
  } finally {
    if (uploadBtn) {
      uploadBtn.disabled = false;
      uploadBtn.textContent = originalText;
    }
    const fileInput = document.getElementById('uni-logo-file');
    if (fileInput) fileInput.value = '';
  }
}

function startEditUni(uniId) {
  const uni = state.universities.find(u => u.id === uniId);
  if (!uni) return;

  state.editingUniId = uni.id;

  const nameInput = document.getElementById('uni-name-input');
  const shortInput = document.getElementById('uni-short-input');
  const cityInput = document.getElementById('uni-city-input');
  const logoInput = document.getElementById('uni-logo-url-input');
  const submitBtn = document.getElementById('uni-submit-btn');
  const banner = document.getElementById('uni-edit-banner');
  const label = document.getElementById('uni-edit-label');
  const form = document.getElementById('admin-add-uni-form');

  if (nameInput) nameInput.value = uni.name || '';
  if (shortInput) shortInput.value = uni.shortName || '';
  if (cityInput) cityInput.value = uni.city || '';
  if (logoInput) logoInput.value = uni.logoUrl || '';
  updateUniLogoPreview(uni.logoUrl || '');
  if (submitBtn) submitBtn.textContent = 'Update';
  if (label) label.textContent = `Editing university: ${uni.name}`;
  if (banner) banner.classList.remove('hidden');
  if (form) form.classList.add('border-[#0054A9]', 'ring-2', 'ring-[#0054A9]/15');

  renderAdminTables();

  if (nameInput) {
    nameInput.focus();
    nameInput.select();
  }
}

function cancelUniEdit() {
  state.editingUniId = null;

  const nameInput = document.getElementById('uni-name-input');
  const shortInput = document.getElementById('uni-short-input');
  const cityInput = document.getElementById('uni-city-input');
  const logoInput = document.getElementById('uni-logo-url-input');
  const fileInput = document.getElementById('uni-logo-file');
  const submitBtn = document.getElementById('uni-submit-btn');
  const banner = document.getElementById('uni-edit-banner');
  const form = document.getElementById('admin-add-uni-form');

  if (nameInput) nameInput.value = '';
  if (shortInput) shortInput.value = '';
  if (cityInput) cityInput.value = '';
  if (logoInput) logoInput.value = '';
  if (fileInput) fileInput.value = '';
  updateUniLogoPreview('');
  if (submitBtn) submitBtn.textContent = 'Register';
  if (banner) banner.classList.add('hidden');
  if (form) form.classList.remove('border-[#0054A9]', 'ring-2', 'ring-[#0054A9]/15');

  renderAdminTables();
}

function startEditComp(compId) {
  const comp = state.competitions.find(c => c.id === compId);
  if (!comp) return;

  state.editingCompId = comp.id;

  const titleInput = document.getElementById('comp-title-input');
  const weightInput = document.getElementById('comp-weight-input');
  const submitBtn = document.getElementById('comp-submit-btn');
  const banner = document.getElementById('comp-edit-banner');
  const label = document.getElementById('comp-edit-label');
  const form = document.getElementById('admin-add-comp-form');

  if (titleInput) titleInput.value = comp.title || '';
  if (weightInput) weightInput.value = comp.weight !== undefined ? comp.weight : 1.0;
  if (submitBtn) submitBtn.textContent = 'Update';
  if (label) label.textContent = `Editing competition: ${comp.title}`;
  if (banner) banner.classList.remove('hidden');
  if (form) form.classList.add('border-[#0054A9]', 'ring-2', 'ring-[#0054A9]/15');

  renderAdminTables();

  if (titleInput) {
    titleInput.focus();
    titleInput.select();
  }
}

function cancelCompEdit() {
  state.editingCompId = null;

  const titleInput = document.getElementById('comp-title-input');
  const weightInput = document.getElementById('comp-weight-input');
  const submitBtn = document.getElementById('comp-submit-btn');
  const banner = document.getElementById('comp-edit-banner');
  const form = document.getElementById('admin-add-comp-form');

  if (titleInput) titleInput.value = '';
  if (weightInput) weightInput.value = '1.0';
  if (submitBtn) submitBtn.textContent = 'Create';
  if (banner) banner.classList.add('hidden');
  if (form) form.classList.remove('border-[#0054A9]', 'ring-2', 'ring-[#0054A9]/15');

  renderAdminTables();
}

async function addUniversity(name, shortName, city, logoUrl = '', uniId = null) {
  if (!name.trim()) return false;
  let ok = false;
  try {
    const payload = {
      name: name.trim(),
      shortName: shortName ? shortName.trim() : '',
      city: city ? city.trim() : (uniId ? '' : 'Muscat'),
      logoUrl: logoUrl ? logoUrl.trim() : ''
    };
    if (uniId) payload.id = uniId;

    const res = await fetch('/api/universities', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${state.adminToken}`
      },
      body: JSON.stringify(payload)
    });
    const result = await res.json();
    if (!result.success) throw new Error(result.error);
    showToast(result.message || (uniId ? 'Institution updated' : 'Institution registered to championship'), 'success');
    ok = true;
  } catch (err) {
    showToast(err.message || 'Failed to save institution.', 'error');
  }

  if (ok) {
    await fetchLeaderboardData();
    renderPodium();
    renderCompetitorsTicker();
    renderLeaderboard();
    renderAdminDropdowns();
    renderAdminTables();
  }
  return ok;
}

async function addCompetition(title, weight, compId = null) {
  if (!title.trim()) return false;
  let ok = false;
  try {
    const payload = { title: title.trim(), weight: Number(weight) || 1.0 };
    if (compId) payload.id = compId;

    const res = await fetch('/api/competitions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${state.adminToken}`
      },
      body: JSON.stringify(payload)
    });
    const result = await res.json();
    if (!result.success) throw new Error(result.error);
    showToast(result.message || (compId ? 'Discipline updated & rankings recalculated' : 'Tournament discipline configured'), 'success');
    ok = true;
  } catch (err) {
    showToast(err.message || 'Failed to save discipline', 'error');
  }

  if (ok) {
    await fetchLeaderboardData();
    renderPodium();
    renderCompetitorsTicker();
    renderLeaderboard();
    renderAdminDropdowns();
    renderAdminTables();
  }
  return ok;
}

async function deleteUniversity(id) {
  if (!confirm('Remove this institution from the championship league?')) return;
  if (state.editingUniId === id) {
    cancelUniEdit();
  }
  try {
    await fetch('/api/delete/university', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${state.adminToken}` },
      body: JSON.stringify({ id })
    });
    showToast('Institution removed', 'info');
  } catch (e) {}

  await fetchLeaderboardData();
  renderPodium();
  renderCompetitorsTicker();
  renderLeaderboard();
  renderAdminDropdowns();
  renderAdminTables();
}

async function deleteCompetition(id) {
  if (!confirm('Remove this discipline and associated scores?')) return;
  if (state.editingCompId === id) {
    cancelCompEdit();
  }
  try {
    await fetch('/api/delete/competition', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${state.adminToken}` },
      body: JSON.stringify({ id })
    });
    showToast('Discipline removed', 'info');
  } catch (e) {}

  await fetchLeaderboardData();
  renderPodium();
  renderCompetitorsTicker();
  renderLeaderboard();
  renderAdminDropdowns();
  renderAdminTables();
}

async function deleteScore(id) {
  if (state.editingScoreId === id) {
    cancelScoreEdit();
  }
  try {
    await fetch('/api/delete/score', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${state.adminToken}` },
      body: JSON.stringify({ id })
    });
    showToast('Event score entry deleted', 'info');
  } catch (e) {}

  await fetchLeaderboardData();
  renderPodium();
  renderCompetitorsTicker();
  renderLeaderboard();
  renderAdminDropdowns();
  renderAdminTables();
}

function updateSponsorLogoPreview(logoUrl) {
  const preview = document.getElementById('sponsor-logo-preview');
  const clearBtn = document.getElementById('sponsor-logo-clear-btn');
  const cleanUrl = (logoUrl || '').trim();
  const isValid = cleanUrl && (
    cleanUrl.startsWith('http://') ||
    cleanUrl.startsWith('https://') ||
    cleanUrl.startsWith('/static/logos/')
  );

  if (preview) {
    if (isValid) {
      preview.innerHTML = `<img src="${escapeHtml(cleanUrl)}" alt="Sponsor logo preview" class="w-full h-full object-contain p-0.5" onerror="this.parentElement.innerHTML='<span class=\\'text-[10px] text-rose-500 font-bold\\'>Err</span>';" />`;
    } else {
      preview.innerHTML = `
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/>
        </svg>
      `;
    }
  }

  if (clearBtn) {
    if (cleanUrl) {
      clearBtn.classList.remove('hidden');
    } else {
      clearBtn.classList.add('hidden');
    }
  }
}

async function handleSponsorLogoFileUpload(file) {
  if (!file) return;

  const allowedTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
  if (!allowedTypes.includes(file.type)) {
    showToast('Please select a PNG, JPG, WEBP, or GIF image.', 'error');
    return;
  }
  if (file.size > 2 * 1024 * 1024) {
    showToast('Logo image must be under 2 MB.', 'error');
    return;
  }

  const uploadBtn = document.getElementById('sponsor-logo-upload-btn');
  const originalText = uploadBtn ? uploadBtn.textContent : 'Upload Logo';
  if (uploadBtn) {
    uploadBtn.disabled = true;
    uploadBtn.textContent = 'Uploading...';
  }

  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Failed to read image file'));
      reader.readAsDataURL(file);
    });

    const res = await fetch('/api/upload-logo', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${state.adminToken}`
      },
      body: JSON.stringify({ dataUrl })
    });
    const result = await res.json();
    if (!result.success) throw new Error(result.error || 'Logo upload failed');

    const urlInput = document.getElementById('sponsor-logo-url-input');
    if (urlInput) urlInput.value = result.logoUrl;
    updateSponsorLogoPreview(result.logoUrl);
    showToast('Partner logo uploaded — click Add Partner / Update to save', 'success');
  } catch (err) {
    showToast(err.message || 'Failed to upload logo', 'error');
  } finally {
    if (uploadBtn) {
      uploadBtn.disabled = false;
      uploadBtn.textContent = originalText;
    }
    const fileInput = document.getElementById('sponsor-logo-file');
    if (fileInput) fileInput.value = '';
  }
}

function startEditSponsor(sponsorId) {
  const sp = state.sponsors.find(item => item.id === sponsorId);
  if (!sp) return;

  state.editingSponsorId = sp.id;

  const nameInput = document.getElementById('sponsor-name-input');
  const tierInput = document.getElementById('sponsor-tier-input');
  const logoInput = document.getElementById('sponsor-logo-url-input');
  const submitBtn = document.getElementById('sponsor-submit-btn');
  const banner = document.getElementById('sponsor-edit-banner');
  const label = document.getElementById('sponsor-edit-label');
  const form = document.getElementById('admin-add-sponsor-form');

  if (nameInput) nameInput.value = sp.name || '';
  if (tierInput) tierInput.value = sp.tier || '';
  if (logoInput) logoInput.value = sp.logoUrl || '';
  updateSponsorLogoPreview(sp.logoUrl || '');
  if (submitBtn) submitBtn.textContent = 'Update';
  if (label) label.textContent = `Editing partner: ${sp.name}`;
  if (banner) banner.classList.remove('hidden');
  if (form) form.classList.add('border-[#0054A9]', 'ring-2', 'ring-[#0054A9]/15');

  renderAdminTables();

  if (nameInput) {
    nameInput.focus();
    nameInput.select();
  }
}

function cancelSponsorEdit() {
  state.editingSponsorId = null;

  const nameInput = document.getElementById('sponsor-name-input');
  const tierInput = document.getElementById('sponsor-tier-input');
  const logoInput = document.getElementById('sponsor-logo-url-input');
  const fileInput = document.getElementById('sponsor-logo-file');
  const submitBtn = document.getElementById('sponsor-submit-btn');
  const banner = document.getElementById('sponsor-edit-banner');
  const form = document.getElementById('admin-add-sponsor-form');

  if (nameInput) nameInput.value = '';
  if (tierInput) tierInput.value = '';
  if (logoInput) logoInput.value = '';
  if (fileInput) fileInput.value = '';
  updateSponsorLogoPreview('');
  if (submitBtn) submitBtn.textContent = 'Add Partner';
  if (banner) banner.classList.add('hidden');
  if (form) form.classList.remove('border-[#0054A9]', 'ring-2', 'ring-[#0054A9]/15');

  renderAdminTables();
}

async function saveSponsor(name, tier, logoUrl = '', sponsorId = null) {
  if (!name.trim()) return false;
  let ok = false;
  try {
    const payload = {
      name: name.trim(),
      tier: tier ? tier.trim() : '',
      logoUrl: logoUrl ? logoUrl.trim() : ''
    };
    if (sponsorId) payload.id = sponsorId;

    const res = await fetch('/api/sponsors', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${state.adminToken}`
      },
      body: JSON.stringify(payload)
    });
    const result = await res.json();
    if (!result.success) throw new Error(result.error);
    showToast(result.message || (sponsorId ? 'Partner / Sponsor updated' : 'Partner / Sponsor added'), 'success');
    ok = true;
  } catch (err) {
    showToast(err.message || 'Failed to save partner / sponsor', 'error');
  }

  if (ok) {
    await fetchLeaderboardData();
    renderSponsors();
    renderAdminTables();
  }
  return ok;
}

async function deleteSponsor(id) {
  if (!confirm('Remove this partner / sponsor?')) return;
  if (state.editingSponsorId === id) {
    cancelSponsorEdit();
  }
  try {
    await fetch('/api/delete/sponsor', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${state.adminToken}` },
      body: JSON.stringify({ id })
    });
    showToast('Partner / Sponsor removed', 'info');
  } catch (e) {}

  await fetchLeaderboardData();
  renderSponsors();
  renderAdminTables();
}

function updateSiteLogoPreview(logoUrl) {
  const preview = document.getElementById('site-logo-preview');
  const clearBtn = document.getElementById('site-logo-clear-btn');
  const cleanUrl = (logoUrl || '').trim();
  const isValid = cleanUrl && (
    cleanUrl.startsWith('http://') ||
    cleanUrl.startsWith('https://') ||
    cleanUrl.startsWith('/static/logos/')
  );

  if (preview) {
    if (isValid) {
      preview.innerHTML = `<img src="${escapeHtml(cleanUrl)}" alt="Menu bar logo preview" class="max-h-12 max-w-full object-contain" onerror="this.parentElement.innerHTML='<span class=\\'text-[10px] text-rose-500 font-bold\\'>Err</span>';" />`;
    } else {
      preview.innerHTML = `<span class="text-xs font-extrabold text-[#0054A9] font-primary">GU</span>`;
    }
  }

  if (clearBtn) {
    if (cleanUrl) {
      clearBtn.classList.remove('hidden');
    } else {
      clearBtn.classList.add('hidden');
    }
  }
}

function syncSiteLogoForm() {
  const urlInput = document.getElementById('site-logo-url-input');
  const currentUrl = (state.site && state.site.logoUrl) ? state.site.logoUrl : '';
  if (urlInput) urlInput.value = currentUrl;
  updateSiteLogoPreview(currentUrl);
}

async function saveSiteLogo(logoUrl) {
  let ok = false;
  try {
    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${state.adminToken}`
      },
      body: JSON.stringify({ logoUrl: (logoUrl || '').trim() })
    });
    const result = await res.json();
    if (!result.success) throw new Error(result.error || 'Failed to save logo');
    state.site = result.site || { logoUrl: (logoUrl || '').trim() };
    renderNavbarLogo();
    syncSiteLogoForm();
    showToast(result.message || 'Menu bar logo updated', 'success');
    ok = true;
  } catch (err) {
    showToast(err.message || 'Failed to update menu bar logo', 'error');
  }
  return ok;
}

async function handleSiteLogoFileUpload(file) {
  if (!file) return;

  const allowedTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
  if (!allowedTypes.includes(file.type)) {
    showToast('Please select a PNG, JPG, WEBP, or GIF image.', 'error');
    return;
  }
  if (file.size > 2 * 1024 * 1024) {
    showToast('Logo image must be under 2 MB.', 'error');
    return;
  }

  const uploadBtn = document.getElementById('site-logo-upload-btn');
  const originalText = uploadBtn ? uploadBtn.textContent : 'Upload Logo';
  if (uploadBtn) {
    uploadBtn.disabled = true;
    uploadBtn.textContent = 'Uploading...';
  }

  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Failed to read image file'));
      reader.readAsDataURL(file);
    });

    const res = await fetch('/api/upload-logo', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${state.adminToken}`
      },
      body: JSON.stringify({ dataUrl })
    });
    const result = await res.json();
    if (!result.success) throw new Error(result.error || 'Logo upload failed');

    await saveSiteLogo(result.logoUrl);
  } catch (err) {
    showToast(err.message || 'Failed to upload logo', 'error');
  } finally {
    if (uploadBtn) {
      uploadBtn.disabled = false;
      uploadBtn.textContent = originalText;
    }
    const fileInput = document.getElementById('site-logo-file');
    if (fileInput) fileInput.value = '';
  }
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  const bg = type === 'success' ? 'bg-[#0054A9] border-[#8BB6E2] text-white' : (type === 'error' ? 'bg-[#991b1b] border-rose-400 text-white' : 'bg-[#2C5697] border-[#8BB6E2] text-white');
  const dotColor = type === 'success' ? 'bg-[#8BB6E2]' : (type === 'error' ? 'bg-rose-300' : 'bg-[#8BB6E2]');

  toast.className = `${bg} text-xs font-semibold px-4 py-3 rounded-xl shadow-2xl border flex items-center gap-2.5 transition duration-200 transform translate-y-2 opacity-0 font-primary`;
  toast.innerHTML = `
    <span class="w-2 h-2 rounded-full ${dotColor} flex-shrink-0"></span>
    <span class="truncate">${escapeHtml(message)}</span>
  `;

  container.appendChild(toast);
  setTimeout(() => toast.classList.remove('translate-y-2', 'opacity-0'), 20);
  setTimeout(() => {
    toast.classList.add('opacity-0', 'translate-y-2');
    setTimeout(() => toast.remove(), 200);
  }, 2600);
}

function setupEventListeners() {
  // Search input
  const search = document.getElementById('leaderboard-search');
  if (search) {
    search.addEventListener('input', e => {
      state.searchQuery = e.target.value;
      renderLeaderboard();
    });
  }

  const clearBtn = document.getElementById('clear-search-btn');
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      state.searchQuery = '';
      if (search) search.value = '';
      renderLeaderboard();
    });
  }

  const refreshBtn = document.getElementById('btn-refresh');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', async () => {
      await fetchLeaderboardData();
      renderNavbarLogo();
      renderSponsors();
      renderPodium();
      renderCompetitorsTicker();
      renderLeaderboard();
      renderAdminDropdowns();
      renderAdminTables();
      showToast('Standings updated from official registry', 'info');
    });
  }

  const exportBtn = document.getElementById('btn-export-csv');
  if (exportBtn) exportBtn.addEventListener('click', exportLeaderboardCSV);

  // Admin controls
  const toggleAdmin = document.getElementById('toggle-admin-btn');
  if (toggleAdmin) toggleAdmin.addEventListener('click', toggleAdminPanel);

  const loginForm = document.getElementById('admin-login-form');
  if (loginForm) {
    loginForm.addEventListener('submit', e => {
      e.preventDefault();
      const u = document.getElementById('admin-username').value;
      const p = document.getElementById('admin-password').value;
      handleAdminLogin(u, p);
    });
  }

  const logoutBtn = document.getElementById('admin-logout-btn');
  if (logoutBtn) logoutBtn.addEventListener('click', handleAdminLogout);

  const scoreCompSelect = document.getElementById('score-comp-select');
  const scorePointsInput = document.getElementById('score-points-input');
  if (scoreCompSelect) {
    scoreCompSelect.addEventListener('change', () => {
      syncScoreFormOptionsForCompetition();
      updateScoreCalculationPreview();
    });
  }
  if (scorePointsInput) {
    scorePointsInput.addEventListener('change', updateScoreCalculationPreview);
    scorePointsInput.addEventListener('input', updateScoreCalculationPreview);
  }

  const scoreForm = document.getElementById('admin-score-form');
  if (scoreForm) {
    scoreForm.addEventListener('submit', async e => {
      e.preventDefault();
      const uni = document.getElementById('score-uni-select').value;
      const comp = document.getElementById('score-comp-select').value;
      const pts = document.getElementById('score-points-input').value;
      const editingId = state.editingScoreId;
      const ok = await saveScore(uni, comp, pts, editingId);
      if (ok) {
        if (editingId) {
          cancelScoreEdit();
        } else {
          document.getElementById('score-uni-select').value = '';
          document.getElementById('score-points-input').value = '';
          renderAdminDropdowns();
        }
      }
    });
  }

  const uniLogoUploadBtn = document.getElementById('uni-logo-upload-btn');
  const uniLogoFile = document.getElementById('uni-logo-file');
  const uniLogoUrlInput = document.getElementById('uni-logo-url-input');
  const uniLogoClearBtn = document.getElementById('uni-logo-clear-btn');

  if (uniLogoUploadBtn && uniLogoFile) {
    uniLogoUploadBtn.addEventListener('click', () => uniLogoFile.click());
    uniLogoFile.addEventListener('change', e => {
      const file = e.target.files && e.target.files[0];
      if (file) handleUniLogoFileUpload(file);
    });
  }
  if (uniLogoUrlInput) {
    uniLogoUrlInput.addEventListener('input', e => updateUniLogoPreview(e.target.value));
  }
  if (uniLogoClearBtn) {
    uniLogoClearBtn.addEventListener('click', () => {
      if (uniLogoUrlInput) uniLogoUrlInput.value = '';
      if (uniLogoFile) uniLogoFile.value = '';
      updateUniLogoPreview('');
    });
  }

  const uniForm = document.getElementById('admin-add-uni-form');
  if (uniForm) {
    uniForm.addEventListener('submit', async e => {
      e.preventDefault();
      const name = document.getElementById('uni-name-input').value;
      const shortName = document.getElementById('uni-short-input').value;
      const city = document.getElementById('uni-city-input').value;
      const logoUrl = document.getElementById('uni-logo-url-input').value;
      const editingId = state.editingUniId;
      const ok = await addUniversity(name, shortName, city, logoUrl, editingId);
      if (ok) {
        if (editingId) {
          cancelUniEdit();
        } else {
          document.getElementById('uni-name-input').value = '';
          document.getElementById('uni-short-input').value = '';
          document.getElementById('uni-city-input').value = '';
          document.getElementById('uni-logo-url-input').value = '';
          if (uniLogoFile) uniLogoFile.value = '';
          updateUniLogoPreview('');
        }
      }
    });
  }

  const compForm = document.getElementById('admin-add-comp-form');
  if (compForm) {
    compForm.addEventListener('submit', async e => {
      e.preventDefault();
      const title = document.getElementById('comp-title-input').value;
      const weight = document.getElementById('comp-weight-input').value;
      const editingId = state.editingCompId;
      const ok = await addCompetition(title, weight, editingId);
      if (ok) {
        if (editingId) {
          cancelCompEdit();
        } else {
          document.getElementById('comp-title-input').value = '';
          document.getElementById('comp-weight-input').value = '1.0';
        }
      }
    });
  }

  const sponsorLogoUploadBtn = document.getElementById('sponsor-logo-upload-btn');
  const sponsorLogoFile = document.getElementById('sponsor-logo-file');
  const sponsorLogoUrlInput = document.getElementById('sponsor-logo-url-input');
  const sponsorLogoClearBtn = document.getElementById('sponsor-logo-clear-btn');

  if (sponsorLogoUploadBtn && sponsorLogoFile) {
    sponsorLogoUploadBtn.addEventListener('click', () => sponsorLogoFile.click());
    sponsorLogoFile.addEventListener('change', e => {
      const file = e.target.files && e.target.files[0];
      if (file) handleSponsorLogoFileUpload(file);
    });
  }
  if (sponsorLogoUrlInput) {
    sponsorLogoUrlInput.addEventListener('input', e => updateSponsorLogoPreview(e.target.value));
  }
  if (sponsorLogoClearBtn) {
    sponsorLogoClearBtn.addEventListener('click', () => {
      if (sponsorLogoUrlInput) sponsorLogoUrlInput.value = '';
      if (sponsorLogoFile) sponsorLogoFile.value = '';
      updateSponsorLogoPreview('');
    });
  }

  const sponsorForm = document.getElementById('admin-add-sponsor-form');
  if (sponsorForm) {
    sponsorForm.addEventListener('submit', async e => {
      e.preventDefault();
      const name = document.getElementById('sponsor-name-input').value;
      const tier = document.getElementById('sponsor-tier-input').value;
      const logoUrl = document.getElementById('sponsor-logo-url-input').value;
      const editingId = state.editingSponsorId;
      const ok = await saveSponsor(name, tier, logoUrl, editingId);
      if (ok) {
        if (editingId) {
          cancelSponsorEdit();
        } else {
          document.getElementById('sponsor-name-input').value = '';
          document.getElementById('sponsor-tier-input').value = '';
          document.getElementById('sponsor-logo-url-input').value = '';
          if (sponsorLogoFile) sponsorLogoFile.value = '';
          updateSponsorLogoPreview('');
        }
      }
    });
  }

  const siteLogoUploadBtn = document.getElementById('site-logo-upload-btn');
  const siteLogoFile = document.getElementById('site-logo-file');
  const siteLogoUrlInput = document.getElementById('site-logo-url-input');
  const siteLogoClearBtn = document.getElementById('site-logo-clear-btn');
  const siteLogoForm = document.getElementById('admin-site-logo-form');

  if (siteLogoUploadBtn && siteLogoFile) {
    siteLogoUploadBtn.addEventListener('click', () => siteLogoFile.click());
    siteLogoFile.addEventListener('change', e => {
      const file = e.target.files && e.target.files[0];
      if (file) handleSiteLogoFileUpload(file);
    });
  }
  if (siteLogoUrlInput) {
    siteLogoUrlInput.addEventListener('input', e => updateSiteLogoPreview(e.target.value));
  }
  if (siteLogoClearBtn) {
    siteLogoClearBtn.addEventListener('click', () => saveSiteLogo(''));
  }
  if (siteLogoForm) {
    siteLogoForm.addEventListener('submit', async e => {
      e.preventDefault();
      const logoUrl = siteLogoUrlInput ? siteLogoUrlInput.value : '';
      await saveSiteLogo(logoUrl);
    });
  }

  const closeBtn = document.getElementById('modal-close-btn');
  const modal = document.getElementById('breakdown-modal');
  if (closeBtn) closeBtn.addEventListener('click', closeBreakdownModal);
  if (modal) {
    modal.addEventListener('click', e => {
      if (e.target === modal) closeBreakdownModal();
    });
  }

  // Event Delegation for University Card triggers (Podium, Ticker, Table rows)
  document.addEventListener('click', e => {
    const card = e.target.closest('.uni-card-trigger');
    if (card && card.dataset.uniId) {
      openBreakdownModal(card.dataset.uniId);
    }
  });

  // Global Keyboard Shortcuts
  document.addEventListener('keydown', e => {
    // ESC closes modal
    if (e.key === 'Escape') {
      closeBreakdownModal();
    }
    // '/' focuses search if not already inside an input
    if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'SELECT') {
      e.preventDefault();
      if (search) search.focus();
    }
  });
}
