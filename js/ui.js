// ui.js — All UI rendering functions. Receives data, returns/inserts DOM nodes.

'use strict';

/* ── Utilities ───────────────────────────────────────────────── */

/**
 * Formats a YYYY-MM-DD string into a human-readable date.
 * @param {string} dateStr
 * @returns {string}
 */
function formatDate(dateStr) {
  if (!dateStr) return '';
  const [year, month, day] = dateStr.split('-').map(Number);
  const d = new Date(year, month - 1, day);
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

/** Converts a category name to a safe CSS class key (spaces → underscores). */
function categoryClass(category) {
  return category ? category.replace(/\s+/g, '_') : '';
}

/** Returns the dot-color CSS class for a category. */
function categoryDotClass(category) {
  return `cat-dot--${categoryClass(category)}`;
}

/* ── Toast ───────────────────────────────────────────────────── */

/**
 * Shows a toast notification.
 * @param {string} message
 * @param {'success'|'error'|'info'} type
 */
function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const checkSVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>`;
  const crossSVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
  const infoSVG  = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><circle cx="12" cy="16" r="1" fill="currentColor"/></svg>`;

  const iconMap = { success: checkSVG, error: crossSVG, info: infoSVG };

  const toast = document.createElement('div');
  toast.className = `toast toast--${type}`;
  toast.innerHTML = `
    <div class="toast-icon">${iconMap[type] || iconMap.info}</div>
    <span>${message}</span>
  `;

  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('hiding');
    setTimeout(() => toast.remove(), 300);
  }, 3200);
}

/* ── Category badges ─────────────────────────────────────────── */

/** Returns the HTML string for a category badge on a memory card. */
function categoryBadgeHTML(category) {
  if (!category) return '';
  return `<span class="memory-card-category cat--${categoryClass(category)}">${category}</span>`;
}

/** Returns the HTML string for a category badge in the view modal. */
function viewCategoryBadgeHTML(category) {
  if (!category) return '';
  return `<span class="view-modal-category cat--${categoryClass(category)}">${category}</span>`;
}

/* ── Memory card ─────────────────────────────────────────────── */

/**
 * Renders a compact memory card for use in grid layouts.
 * @param {object}      memory
 * @param {string|null} photoURL - First photo data URL, or null.
 * @returns {HTMLElement}
 */
function renderMemoryCard(memory, photoURL) {
  const card = document.createElement('div');
  card.className = 'memory-card';
  card.dataset.id = memory.id;

  const photoHTML = photoURL
    ? `<img class="memory-card-photo" src="${photoURL}" alt="${memory.title}" loading="lazy" />`
    : `<div class="memory-card-photo-placeholder">
         <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
           <rect x="3" y="3" width="18" height="18" rx="2"/>
           <circle cx="8.5" cy="8.5" r="1.5"/>
           <path d="M21 15l-5-5L5 21"/>
         </svg>
       </div>`;

  const favClass = memory.favorite ? 'active' : '';

  card.innerHTML = `
    ${photoHTML}
    <div class="memory-card-body">
      <div class="memory-card-header">
        <h3 class="memory-card-title">${escapeHTML(memory.title)}</h3>
        <button class="memory-card-favorite ${favClass}" data-id="${memory.id}" title="Toggle favorite" aria-label="Toggle favorite">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75">
            <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09A6.065 6.065 0 0 1 16.5 3C19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
          </svg>
        </button>
      </div>
      ${memory.description ? `<p class="memory-card-desc">${escapeHTML(memory.description)}</p>` : ''}
      <div class="memory-card-footer">
        <span class="memory-card-date">${formatDate(memory.date)}</span>
        ${categoryBadgeHTML(memory.category)}
      </div>
    </div>
  `;

  // Clicking the card opens the view modal; the favorite button is excluded.
  card.addEventListener('click', (e) => {
    if (e.target.closest('.memory-card-favorite')) return;
    window.RewindApp.openViewModal(memory.id);
  });

  card.querySelector('.memory-card-favorite').addEventListener('click', (e) => {
    e.stopPropagation();
    window.RewindApp.handleToggleFavorite(memory.id);
  });

  return card;
}

/* ── Timeline item ───────────────────────────────────────────── */

/**
 * Renders a single timeline card entry.
 * @param {object}      memory
 * @param {string|null} photoURL
 * @returns {HTMLElement}
 */
function renderTimelineItem(memory, photoURL) {
  const item = document.createElement('div');
  item.className = 'timeline-item';
  item.dataset.id = memory.id;

  const photoHTML = photoURL
    ? `<img class="timeline-card-photo" src="${photoURL}" alt="${memory.title}" loading="lazy" />`
    : `<div class="timeline-card-photo-placeholder">
         <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
           <rect x="3" y="3" width="18" height="18" rx="2"/>
           <circle cx="8.5" cy="8.5" r="1.5"/>
           <path d="M21 15l-5-5L5 21"/>
         </svg>
       </div>`;

  const favClass = memory.favorite ? 'active' : '';
  const locationHTML = memory.location
    ? `<span class="timeline-card-location">
         <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
         ${escapeHTML(memory.location)}
       </span>` : '';

  item.innerHTML = `
    <div class="timeline-dot"></div>
    <div class="timeline-card">
      <div class="timeline-card-inner">
        ${photoURL ? photoHTML : ''}
        <div class="timeline-card-body">
          <div class="timeline-card-header">
            <h3 class="timeline-card-title">${escapeHTML(memory.title)}</h3>
            <div class="timeline-card-actions">
              <button class="icon-btn fav-btn ${favClass}" data-id="${memory.id}" title="Toggle favorite">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75">
                  <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09A6.065 6.065 0 0 1 16.5 3C19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
                </svg>
              </button>
              <button class="icon-btn edit-btn" data-id="${memory.id}" title="Edit">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75">
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                </svg>
              </button>
              <button class="icon-btn icon-btn--danger del-btn" data-id="${memory.id}" title="Delete">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75">
                  <polyline points="3 6 5 6 21 6"/>
                  <path d="M19 6l-1 14H6L5 6"/>
                  <path d="M10 11v6M14 11v6"/>
                  <path d="M9 6V4h6v2"/>
                </svg>
              </button>
            </div>
          </div>
          ${memory.description ? `<p class="timeline-card-desc">${escapeHTML(memory.description)}</p>` : ''}
          <div class="timeline-card-meta">
            <span class="timeline-card-date">${formatDate(memory.date)}</span>
            ${locationHTML}
            ${categoryBadgeHTML(memory.category)}
          </div>
        </div>
      </div>
    </div>
  `;

  // Clicking the card body opens the view modal; action buttons are excluded.
  item.querySelector('.timeline-card').addEventListener('click', (e) => {
    if (e.target.closest('.timeline-card-actions')) return;
    window.RewindApp.openViewModal(memory.id);
  });

  item.querySelector('.fav-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    window.RewindApp.handleToggleFavorite(memory.id);
  });

  item.querySelector('.edit-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    window.RewindApp.openEditModal(memory.id);
  });

  item.querySelector('.del-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    window.RewindApp.confirmDelete(memory.id);
  });

  return item;
}

/* ── Gallery item ────────────────────────────────────────────── */

/**
 * Renders a single photo tile for the gallery grid.
 * @param {string} dataURL
 * @param {string} memoryTitle
 * @param {number} photoIndex - Index into the current lightbox array.
 * @returns {HTMLElement}
 */
function renderGalleryItem(dataURL, memoryTitle, photoIndex) {
  const item = document.createElement('div');
  item.className = 'gallery-item';

  item.innerHTML = `
    <img src="${dataURL}" alt="${escapeHTML(memoryTitle)}" loading="lazy" />
    <div class="gallery-item-overlay">
      <span class="gallery-item-caption">${escapeHTML(memoryTitle)}</span>
    </div>
  `;

  item.addEventListener('click', () => {
    window.RewindApp.openLightbox(photoIndex);
  });

  return item;
}

/* ── Grouping ────────────────────────────────────────────────── */

/**
 * Groups a sorted memories array by year.
 * @param {object[]} memories
 * @returns {Map<number, object[]>}
 */
function groupByYear(memories) {
  const map = new Map();
  for (const m of memories) {
    const year = m.date ? parseInt(m.date.slice(0, 4), 10) : 0;
    if (!map.has(year)) map.set(year, []);
    map.get(year).push(m);
  }
  return map;
}

/* ── Empty state ─────────────────────────────────────────────── */

/**
 * Creates an empty-state placeholder element.
 * @param {string}  title
 * @param {string}  desc
 * @param {boolean} showCTA - If true, shows a "Create First Memory" button.
 * @returns {HTMLElement}
 */
function renderEmptyState(title, desc, showCTA = false) {
  const el = document.createElement('div');
  el.className = 'empty-state';

  el.innerHTML = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2">
      <path d="M12 2L2 7l10 5 10-5-10-5z"/>
      <path d="M2 17l10 5 10-5"/>
      <path d="M2 12l10 5 10-5"/>
    </svg>
    <div class="empty-state-title">${title}</div>
    <p class="empty-state-desc">${desc}</p>
    ${showCTA ? `<button class="btn btn-primary" style="margin-top:8px;" onclick="window.RewindApp.openCreateModal()">Create First Memory</button>` : ''}
  `;

  return el;
}

/* ── Greeting ────────────────────────────────────────────────── */

/** Returns a time-of-day greeting string. */
function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning — ready to remember?';
  if (hour < 18) return 'Good afternoon — what memories to revisit?';
  return 'Good evening — time to reflect.';
}

/* ── Security ────────────────────────────────────────────────── */

/** Escapes user content before inserting it as HTML text. */
function escapeHTML(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

window.RewindUI = {
  formatDate,
  categoryClass,
  categoryDotClass,
  categoryBadgeHTML,
  viewCategoryBadgeHTML,
  showToast,
  renderMemoryCard,
  renderTimelineItem,
  renderGalleryItem,
  groupByYear,
  renderEmptyState,
  getGreeting,
  escapeHTML,
};
