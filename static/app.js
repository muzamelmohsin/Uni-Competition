/**
 * Sultanate of Oman Inter-University Championship Client Engine
 * High-performance, high-contrast Obsidian & Studio Light Design System
 */

const state = {
  universities: [],
  competitions: [],
  scores: [],
  adminToken: null, // Strictly manual login - never automatic
  activeAdminTab: 'scores',
  searchQuery: '',
  activeFilter: 'all',
  sortColumn: 'points',
  sortDirection: 'desc',
  isAdminOpen: false
};

// University brand color presets for collegiate seals
const UNI_COLOR_MAP = {
  squ: { bg: '#064e3b', text: '#fef08a', border: '#065f46', code: 'SQU' },
  utas: { bg: '#1e3a8a', text: '#ffffff', border: '#1d4ed8', code: 'UTAS' },
  unizwa: { bg: '#065f46', text: '#fed7aa', border: '#047857', code: 'UoN' },
  gutech: { bg: '#334155', text: '#fca5a5', border: '#475569', code: 'GU' },
  dhofar: { bg: '#3730a3', text: '#e0e7ff', border: '#4338ca', code: 'DU' },
  sohar: { bg: '#0f766e', text: '#ccfbf1', border: '#115e59', code: 'SU' },
  'muscat-uni': { bg: '#0f172a', text: '#e2e8f0', border: '#1e293b', code: 'MU' },
  nu: { bg: '#881337', text: '#fecdd3', border: '#9f1239', code: 'NU' }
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
    renderPodium();
    renderCompetitorsTicker();
    renderLeaderboard();
    if (state.adminToken) {
      renderAdminTables();
    }
  }, 10000);
});

async function initApp() {
  await fetchLeaderboardData();
  checkAuthStatus();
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
    bg: '#0f172a',
    text: '#ffffff',
    border: '#334155',
    code: (uni.shortName || uni.name.slice(0, 3)).toUpperCase()
  };
  const monogram = escapeHtml(uni.shortName || meta.code || uni.name.slice(0, 3).toUpperCase());
  const logoSrc = uni.logoUrl ? escapeHtml(uni.logoUrl) : '';

  if (logoSrc && (logoSrc.startsWith('http://') || logoSrc.startsWith('https://'))) {
    return `
      <div class="${sizeClass} rounded-2xl bg-white/[0.04] border border-white/[0.1] p-1 flex items-center justify-center flex-shrink-0 shadow-sm relative overflow-hidden group">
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

// --- RENDER COLLEGIATE HONOR STANDINGS (PODIUM) ---
function renderPodium() {
  const container = document.getElementById('podium-section');
  if (!container) return;

  if (state.universities.length === 0) {
    container.innerHTML = `<div class="col-span-full text-center py-10 text-slate-500 text-xs">No institutions currently registered.</div>`;
    return;
  }

  const first = state.universities[0] || null;
  const second = state.universities[1] || null;
  const third = state.universities[2] || null;

  const leadMargin = (first && second) ? Math.round((first.totalPoints - second.totalPoints) * 10) / 10 : 0;

  const slots = [
    {
      uni: second,
      order: 'order-2 md:order-1',
      cardClass: 'podium-card podium-silver p-5 sm:p-6',
      badgeText: '2nd Place • Silver',
      badgeStyle: 'bg-slate-400/15 text-slate-300 dark:text-slate-300 border border-slate-400/25 font-bold',
      crownSvg: `
        <svg class="w-4 h-4 text-slate-400" viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 2l2.4 7.4h7.6l-6.2 4.5 2.4 7.4-6.2-4.5-6.2 4.5 2.4-7.4-6.2-4.5h7.6z"/>
        </svg>
      `,
      subBadge: `${second ? second.scoresCount : 0} of ${state.competitions.length} Events`
    },
    {
      uni: first,
      order: 'order-1 md:order-2',
      cardClass: 'podium-card podium-gold p-6 sm:p-8 md:-translate-y-4',
      badgeText: 'League Champion • Gold',
      badgeStyle: 'bg-amber-400/20 text-amber-500 dark:text-amber-300 border border-amber-400/35 font-extrabold shadow-lg shadow-amber-500/10',
      crownSvg: `
        <svg class="w-5 h-5 text-amber-500 dark:text-amber-400 animate-pulse" viewBox="0 0 24 24" fill="currentColor">
          <path d="M5 16L3 5l5.5 5L12 4l3.5 6L21 5l-2 11H5m14 3c0 .6-.4 1-1 1H6c-.6 0-1-.4-1-1v-1h14v1z"/>
        </svg>
      `,
      subBadge: `+${leadMargin} pts ahead of #2`
    },
    {
      uni: third,
      order: 'order-3 md:order-3',
      cardClass: 'podium-card podium-bronze p-5 sm:p-6',
      badgeText: '3rd Place • Bronze',
      badgeStyle: 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border border-orange-500/25 font-bold',
      crownSvg: `
        <svg class="w-4 h-4 text-orange-500 dark:text-orange-400" viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 2l2.4 7.4h7.6l-6.2 4.5 2.4 7.4-6.2-4.5-6.2 4.5 2.4-7.4-6.2-4.5h7.6z"/>
        </svg>
      `,
      subBadge: `${third ? third.scoresCount : 0} of ${state.competitions.length} Events`
    }
  ];

  container.innerHTML = slots.map(slot => {
    if (!slot.uni) return '';
    const u = slot.uni;
    const arabic = u.arabicName || '';
    const city = u.city || 'Sultanate of Oman';
    const avatar = getInstitutionAvatarHtml(u, 'w-14 h-14', 'text-sm');

    return `
      <div class="${slot.order} flex flex-col">
        <div data-uni-id="${escapeHtml(u.id)}" class="uni-card-trigger cursor-pointer ${slot.cardClass} flex flex-col items-center text-center group">
          
          <!-- Top Honor Pill -->
          <div class="flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] uppercase tracking-wider ${slot.badgeStyle} mb-4">
            ${slot.crownSvg}
            <span>${escapeHtml(slot.badgeText)}</span>
          </div>

          <!-- University Avatar -->
          <div class="mb-3.5">
            ${avatar}
          </div>

          <!-- Title -->
          <h4 class="font-black text-white theme-text-main text-base sm:text-lg tracking-tight line-clamp-2 min-h-[44px] flex items-center justify-center group-hover:text-amber-500 dark:group-hover:text-amber-400 transition">
            ${escapeHtml(u.name)}
          </h4>
          ${arabic ? `<p class="text-xs text-slate-400 theme-text-muted font-medium line-clamp-1 mb-1">${escapeHtml(arabic)}</p>` : ''}
          <span class="text-[11px] font-semibold text-slate-500 theme-text-muted mb-3.5">${escapeHtml(city)}</span>

          <!-- Score Box -->
          <div class="w-full bg-black/25 dark:bg-black/40 rounded-xl py-3 px-3 border border-white/[0.08] mt-1 shadow-inner">
            <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400 theme-text-muted">Total Championship Score</div>
            <div class="text-2xl sm:text-3xl font-black text-white theme-text-main tabular-nums tracking-tight mt-0.5">
              ${u.totalPoints.toLocaleString()} <span class="text-xs font-bold text-amber-500 dark:text-amber-400 uppercase ml-0.5 font-mono">pts</span>
            </div>
            <div class="text-[11px] text-emerald-500 dark:text-emerald-400 mt-1 font-semibold">
              ${escapeHtml(slot.subBadge)}
            </div>
          </div>

          <!-- Action Affordance -->
          <div class="mt-4 inline-flex items-center gap-1 text-xs font-bold text-slate-400 theme-text-muted group-hover:text-white dark:group-hover:text-white transition">
            <span>View Scorecard</span>
            <svg class="w-3.5 h-3.5 group-hover:translate-x-1 transition" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"/>
            </svg>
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
    container.innerHTML = `<span class="text-xs text-slate-500 px-4">Loading competitor standings...</span>`;
    return;
  }

  // Create card items for each university
  const itemsHtml = state.universities.map(u => {
    let rankBadge = '';
    if (u.rank === 1) {
      rankBadge = `<span class="px-1.5 py-0.5 rounded text-[10px] font-black bg-amber-500/20 text-amber-500 border border-amber-500/30">#1</span>`;
    } else if (u.rank === 2) {
      rankBadge = `<span class="px-1.5 py-0.5 rounded text-[10px] font-black bg-slate-400/20 text-slate-300 border border-slate-400/30">#2</span>`;
    } else if (u.rank === 3) {
      rankBadge = `<span class="px-1.5 py-0.5 rounded text-[10px] font-black bg-orange-500/20 text-orange-400 border border-orange-500/30">#3</span>`;
    } else {
      rankBadge = `<span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-white/[0.06] text-slate-400 border border-white/[0.08]">#${u.rank}</span>`;
    }

    const avatar = getInstitutionAvatarHtml(u, 'w-6 h-6', 'text-[9px]');
    const displayName = u.shortName || u.name;

    return `
      <div data-uni-id="${escapeHtml(u.id)}" class="ticker-item uni-card-trigger">
        ${rankBadge}
        ${avatar}
        <span class="font-extrabold text-xs text-white theme-text-main truncate max-w-[130px] sm:max-w-[180px]">${escapeHtml(displayName)}</span>
        <span class="font-mono text-xs font-black text-amber-500 dark:text-amber-400 tabular-nums">${u.totalPoints.toLocaleString()} <span class="text-[9px] font-normal text-slate-400">pts</span></span>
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
    } else if (state.sortColumn === 'avgScore') {
      return (a.avgRawScore - b.avgRawScore) * factor;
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
      rankBadge = `<div class="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 font-black text-xs shadow-md shadow-amber-500/20">01</div>`;
    } else if (uni.rank === 2) {
      rankBadge = `<div class="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-gradient-to-br from-slate-200 to-slate-400 text-slate-950 font-black text-xs shadow-md shadow-slate-400/20">02</div>`;
    } else if (uni.rank === 3) {
      rankBadge = `<div class="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-gradient-to-br from-amber-600 to-orange-700 text-white font-black text-xs shadow-md shadow-orange-600/20">03</div>`;
    } else {
      rankBadge = `<div class="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-sky-950/80 text-sky-300 font-mono font-bold text-xs border border-sky-500/25">#${uni.rank < 10 ? '0' + uni.rank : uni.rank}</div>`;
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
                <span class="font-bold text-white text-sm group-hover:text-sky-300 transition truncate">
                  ${escapeHtml(uni.name)}
                </span>
                ${uni.shortName ? `<span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-500/15 text-sky-300 border border-sky-500/25 uppercase">${escapeHtml(uni.shortName)}</span>` : ''}
              </div>
              <div class="flex items-center gap-1.5 text-[11px] text-sky-300/60 mt-0.5">
                <span>📍 ${escapeHtml(city)}</span>
                ${arabic ? `<span>• ${escapeHtml(arabic)}</span>` : ''}
              </div>
            </div>
          </div>
        </td>

        <td class="py-3 px-3 text-center">
          ${count === totalComps ? `
            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
              ${count} / ${totalComps}
            </span>
          ` : `
            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-medium bg-[#091930] text-sky-300 border border-sky-500/20">
              <span class="w-1.5 h-1.5 rounded-full bg-sky-400"></span>
              ${count} / ${totalComps}
            </span>
          `}
        </td>

        <td class="py-3 px-3 text-right">
          <span class="text-sm font-mono font-bold text-sky-100 tabular-nums">${uni.avgRawScore}</span>
          <span class="text-[10px] text-sky-400/60 font-mono ml-0.5">/100</span>
        </td>

        <td class="py-3 px-4 text-right">
          <div class="flex flex-col items-end">
            <div class="flex items-baseline gap-1">
              <span class="text-base font-black text-white tabular-nums font-mono">${uni.totalPoints.toLocaleString()}</span>
              <span class="text-[10px] font-bold text-amber-400 uppercase font-sans">pts</span>
            </div>
            <div class="w-20 bg-sky-950/90 rounded-full h-1 mt-1 overflow-hidden border border-sky-500/20">
              <div class="bg-gradient-to-r from-sky-400 to-amber-400 h-1 rounded-full" style="width: ${pctOfLeader}%"></div>
            </div>
          </div>
        </td>

        <td class="py-3 px-3 text-center">
          <button class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-sky-200 group-hover:text-white bg-sky-500/10 group-hover:bg-sky-500/25 border border-sky-500/25 transition">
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
  ['rank', 'name', 'city', 'events', 'avgScore', 'points'].forEach(c => {
    const icon = document.getElementById(`sort-icon-${c}`);
    if (icon) {
      if (state.sortColumn === c) {
        icon.textContent = state.sortDirection === 'asc' ? '▲' : '▼';
        icon.className = 'text-[10px] text-amber-500 font-bold';
      } else {
        icon.textContent = '⇅';
        icon.className = 'text-[10px] text-slate-500';
      }
    }
  });
}

// --- CSV EXPORT UTILITY ---
function exportLeaderboardCSV() {
  if (state.universities.length === 0) return;

  const rows = [
    ['Rank', 'Institution', 'Acronym', 'Campus', 'Events Completed', 'Average Raw Score', 'Total Championship Points']
  ];

  state.universities.forEach(u => {
    rows.push([
      u.rank,
      `"${u.name}"`,
      `"${u.shortName || ''}"`,
      `"${u.city || ''}"`,
      u.scoresCount,
      u.avgRawScore,
      u.totalPoints
    ]);
  });

  const csvContent = 'data:text/csv;charset=utf-8,' + rows.map(r => r.join(',')).join('\n');
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement('a');
  link.setAttribute('href', encodedUri);
  link.setAttribute('download', 'oman_unicup_standings_2026.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  showToast('Standings exported as CSV', 'info');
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
  if (cityEl) cityEl.textContent = `${uni.city || 'Muscat, Oman'} • Accredited Member`;

  const rankEl = document.getElementById('modal-uni-rank-badge');
  if (rankEl) {
    if (uni.rank === 1) {
      rankEl.className = 'px-2 py-0.5 rounded text-[10px] font-extrabold uppercase tracking-wider bg-amber-400 text-black shadow-lg shadow-amber-500/20';
      rankEl.textContent = 'League Champion #1';
    } else if (uni.rank === 2) {
      rankEl.className = 'px-2 py-0.5 rounded text-[10px] font-extrabold uppercase tracking-wider bg-slate-300 text-black';
      rankEl.textContent = 'Runner-Up #2';
    } else if (uni.rank === 3) {
      rankEl.className = 'px-2 py-0.5 rounded text-[10px] font-extrabold uppercase tracking-wider bg-orange-400 text-black';
      rankEl.textContent = '3rd Place #3';
    } else {
      rankEl.className = 'px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-white/[0.1] text-white';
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

  const avgEl = document.getElementById('modal-uni-avg-score');
  if (avgEl) avgEl.textContent = uni.avgRawScore ? `${uni.avgRawScore}` : '—';

  const compMap = new Map();
  state.competitions.forEach(c => compMap.set(c.id, c));
  const uniScores = state.scores.filter(s => s.universityId === uni.id);

  const listContainer = document.getElementById('modal-breakdown-list');
  if (uniScores.length === 0) {
    listContainer.innerHTML = `<div class="p-8 text-center text-xs text-slate-500 bg-white/[0.02] rounded-xl border border-white/[0.06]">No event scores recorded for this institution yet.</div>`;
  } else {
    listContainer.innerHTML = `
      <div class="border border-white/[0.08] rounded-xl overflow-hidden shadow-inner">
        <table class="w-full text-left text-xs">
          <thead class="bg-white/[0.03] text-slate-400 font-bold border-b border-white/[0.06]">
            <tr>
              <th class="py-2.5 px-3.5">Tournament Discipline</th>
              <th class="py-2.5 px-3 text-center">Multiplier</th>
              <th class="py-2.5 px-3 text-center">Raw Score</th>
              <th class="py-2.5 px-3.5 text-right font-bold">Weighted Contribution</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-white/[0.04] font-sans">
            ${uniScores.map(score => {
              const comp = compMap.get(score.competitionId) || { title: 'Tournament', weight: 1.0, category: 'General' };
              const weight = Number(comp.weight) || 1.0;
              const raw = Number(score.pointsEarned) || 0;
              const weighted = Math.round(raw * weight * 100) / 100;
              const pctOfTotal = uni.totalPoints > 0 ? Math.round((weighted / uni.totalPoints) * 100) : 0;

              return `
                <tr class="hover:bg-white/[0.02]">
                  <td class="py-3 px-3.5">
                    <div class="font-bold text-white theme-text-main">${escapeHtml(comp.title)}</div>
                    <div class="text-[10px] text-slate-400 theme-text-muted font-medium">${escapeHtml(comp.category || 'Collegiate Tournament')}</div>
                  </td>
                  <td class="py-3 px-3 text-center">
                    <span class="px-2 py-0.5 rounded font-mono font-bold text-[11px] bg-white/[0.06] text-slate-300 border border-white/[0.1]">${weight}×</span>
                  </td>
                  <td class="py-3 px-3 text-center font-mono font-semibold text-slate-300 theme-text-sub">
                    ${raw} <span class="text-[10px] text-slate-500">/ 100</span>
                  </td>
                  <td class="py-3 px-3.5 text-right">
                    <div class="font-black font-mono text-white theme-text-main text-sm">${weighted} <span class="text-[10px] text-amber-500 font-bold uppercase">pts</span></div>
                    <div class="text-[10px] text-slate-500 font-mono">${pctOfTotal}% of total</div>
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
  ['scores', 'unis', 'comps'].forEach(t => {
    const btn = document.getElementById(`tab-btn-${t}`);
    const content = document.getElementById(`tab-content-${t}`);
    if (btn && content) {
      if (t === tabName) {
        btn.className = 'pb-2 text-amber-400 border-b-2 border-amber-400 font-bold';
        content.classList.remove('hidden');
      } else {
        btn.className = 'pb-2 text-sky-300/70 hover:text-white border-b-2 border-transparent';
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
      pill.className = 'px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30';
    }
  } else {
    if (authSection) authSection.classList.add('hidden');
    if (loginSection) loginSection.classList.remove('hidden');
    if (logoutBtn) logoutBtn.classList.add('hidden');
    if (pill) {
      pill.textContent = 'Sign-In Required';
      pill.className = 'px-2 py-0.5 rounded text-[10px] font-medium bg-sky-500/10 text-sky-400 border border-sky-500/20';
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
  sessionStorage.removeItem('leaderboard_admin_token');
  const uInput = document.getElementById('admin-username');
  const pInput = document.getElementById('admin-password');
  if (uInput) uInput.value = '';
  if (pInput) pInput.value = '';
  if (notify) showToast('Signed out of admin panel', 'info');
  checkAuthStatus();
}

function renderAdminDropdowns() {
  const uniSelect = document.getElementById('score-uni-select');
  const compSelect = document.getElementById('score-comp-select');

  if (uniSelect) {
    uniSelect.innerHTML = `
      <option value="">-- Choose University --</option>
      ${state.universities.map(u => `<option value="${escapeHtml(u.id)}">${escapeHtml(u.name)} (${escapeHtml(u.shortName || u.id)})</option>`).join('')}
    `;
  }
  if (compSelect) {
    compSelect.innerHTML = `
      <option value="">-- Choose Tournament --</option>
      ${state.competitions.map(c => `<option value="${escapeHtml(c.id)}" data-weight="${c.weight}">${escapeHtml(c.title)} (${c.weight}×)</option>`).join('')}
    `;
  }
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
    const contribution = Math.round(raw * weight * 100) / 100;
    previewEl.innerHTML = `Calculation: <strong class="text-white theme-text-main">${raw}</strong> × <strong class="text-white theme-text-main">${weight}×</strong> = <strong class="text-amber-500">${contribution} pts</strong> contribution.`;
  } else {
    previewEl.textContent = 'Enter details to preview calculated contribution.';
  }
}

function renderAdminTables() {
  const uniTbody = document.getElementById('admin-universities-tbody');
  if (uniTbody) {
    uniTbody.innerHTML = state.universities.map(u => `
      <tr class="hover:bg-white/[0.02]">
        <td class="py-2.5 px-3.5 font-bold text-white theme-text-main">${escapeHtml(u.name)} (${escapeHtml(u.shortName || u.id)})</td>
        <td class="py-2.5 px-3 text-center text-slate-400">${escapeHtml(u.city || '—')}</td>
        <td class="py-2.5 px-3 text-right font-black font-mono text-white theme-text-main">${u.totalPoints}</td>
        <td class="py-2.5 px-3 text-right">
          <button onclick="deleteUniversity('${escapeHtml(u.id)}')" class="text-rose-400 hover:text-rose-300 text-xs font-bold">Remove</button>
        </td>
      </tr>
    `).join('');
  }

  const compTbody = document.getElementById('admin-competitions-tbody');
  if (compTbody) {
    compTbody.innerHTML = state.competitions.map(c => `
      <tr class="hover:bg-white/[0.02]">
        <td class="py-2.5 px-3.5 font-bold text-white theme-text-main">${escapeHtml(c.title)}</td>
        <td class="py-2.5 px-3 text-center font-mono font-bold text-slate-300">${c.weight}×</td>
        <td class="py-2.5 px-3 text-right">
          <button onclick="deleteCompetition('${escapeHtml(c.id)}')" class="text-rose-400 hover:text-rose-300 text-xs font-bold">Remove</button>
        </td>
      </tr>
    `).join('');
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

      return `
        <tr class="hover:bg-white/[0.02]">
          <td class="py-2.5 px-3.5 text-white theme-text-main font-semibold">${escapeHtml(uName)}</td>
          <td class="py-2.5 px-3.5 text-slate-400 truncate max-w-xs">${escapeHtml(comp.title)}</td>
          <td class="py-2.5 px-3 text-center text-slate-300">${s.pointsEarned}</td>
          <td class="py-2.5 px-3 text-center text-slate-500">${comp.weight}×</td>
          <td class="py-2.5 px-3 text-right font-black text-white theme-text-main">${weighted}</td>
          <td class="py-2.5 px-3 text-right">
            <button onclick="deleteScore('${escapeHtml(s.id)}')" class="text-rose-400 hover:text-rose-300 text-xs font-bold">Delete</button>
          </td>
        </tr>
      `;
    }).join('');
  }
}

async function saveScore(universityId, competitionId, pointsEarned) {
  if (!universityId || !competitionId) {
    showToast('Select both institution and tournament', 'error');
    return;
  }
  try {
    const res = await fetch('/api/scores', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${state.adminToken}`
      },
      body: JSON.stringify({ universityId, competitionId, pointsEarned: Number(pointsEarned) })
    });
    const result = await res.json();
    if (!result.success) throw new Error(result.error);
    showToast('Score verified & rankings updated', 'success');
  } catch (err) {
    showToast(err.message || 'Failed to record score. Authentication required.', 'error');
  }

  await fetchLeaderboardData();
  renderPodium();
  renderCompetitorsTicker();
  renderLeaderboard();
  renderAdminTables();
}

async function addUniversity(name, shortName, city) {
  if (!name.trim()) return;
  try {
    const res = await fetch('/api/universities', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${state.adminToken}`
      },
      body: JSON.stringify({
        name: name.trim(),
        shortName: shortName ? shortName.trim() : '',
        city: city ? city.trim() : 'Muscat'
      })
    });
    const result = await res.json();
    if (!result.success) throw new Error(result.error);
    showToast('Institution registered to championship', 'success');
  } catch (err) {
    showToast('Failed to register institution.', 'error');
  }

  await fetchLeaderboardData();
  renderPodium();
  renderCompetitorsTicker();
  renderLeaderboard();
  renderAdminDropdowns();
  renderAdminTables();
}

async function addCompetition(title, weight) {
  if (!title.trim()) return;
  try {
    const res = await fetch('/api/competitions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${state.adminToken}`
      },
      body: JSON.stringify({ title: title.trim(), weight: Number(weight) || 1.0 })
    });
    const result = await res.json();
    if (!result.success) throw new Error(result.error);
    showToast('Tournament discipline configured', 'success');
  } catch (err) {
    showToast('Failed to add discipline', 'error');
  }

  await fetchLeaderboardData();
  renderPodium();
  renderCompetitorsTicker();
  renderLeaderboard();
  renderAdminDropdowns();
  renderAdminTables();
}

async function deleteUniversity(id) {
  if (!confirm('Remove this institution from the championship league?')) return;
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
  renderAdminTables();
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  const bg = type === 'success' ? 'bg-slate-900 border-emerald-500' : (type === 'error' ? 'bg-slate-900 border-rose-500' : 'bg-slate-900 border-white/20');
  const dotColor = type === 'success' ? 'bg-emerald-400' : (type === 'error' ? 'bg-rose-400' : 'bg-amber-400');

  toast.className = `${bg} text-white text-xs font-semibold px-4 py-3 rounded-xl shadow-2xl border flex items-center gap-2.5 transition duration-200 transform translate-y-2 opacity-0`;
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
  if (scoreCompSelect) scoreCompSelect.addEventListener('change', updateScoreCalculationPreview);
  if (scorePointsInput) scorePointsInput.addEventListener('input', updateScoreCalculationPreview);

  const scoreForm = document.getElementById('admin-score-form');
  if (scoreForm) {
    scoreForm.addEventListener('submit', e => {
      e.preventDefault();
      const uni = document.getElementById('score-uni-select').value;
      const comp = document.getElementById('score-comp-select').value;
      const pts = document.getElementById('score-points-input').value;
      saveScore(uni, comp, pts);
      document.getElementById('score-points-input').value = '';
      updateScoreCalculationPreview();
    });
  }

  const uniForm = document.getElementById('admin-add-uni-form');
  if (uniForm) {
    uniForm.addEventListener('submit', e => {
      e.preventDefault();
      const name = document.getElementById('uni-name-input').value;
      const shortName = document.getElementById('uni-short-input').value;
      const city = document.getElementById('uni-city-input').value;
      addUniversity(name, shortName, city);
      document.getElementById('uni-name-input').value = '';
      document.getElementById('uni-short-input').value = '';
      document.getElementById('uni-city-input').value = '';
    });
  }

  const compForm = document.getElementById('admin-add-comp-form');
  if (compForm) {
    compForm.addEventListener('submit', e => {
      e.preventDefault();
      const title = document.getElementById('comp-title-input').value;
      const weight = document.getElementById('comp-weight-input').value;
      addCompetition(title, weight);
      document.getElementById('comp-title-input').value = '';
      document.getElementById('comp-weight-input').value = '1.0';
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
