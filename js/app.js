// app.js — Main controller: navigation, page rendering, modals, event wiring.

'use strict';

/* ── App state ───────────────────────────────────────────────── */

const AppState = {
  currentPage:         'dashboard',
  pendingDeleteId:     null, // id staged for the soft-delete confirm dialog
  pendingPermDeleteId: null, // id staged for the permanent-delete confirm dialog
  viewingMemoryId:     null,
  editingMemoryId:     null,
  pendingPhotoFiles:   [], // new File objects staged for upload
  pendingPhotoURLs:    [], // preview data URLs matching pendingPhotoFiles
  existingPhotoIds:    [], // photo ids kept during an edit
  existingPhotoURLs:   [], // data URLs for kept existing photos
  lightboxPhotos:      [], // { dataURL, caption } for the current lightbox session
  lightboxIndex:       0,
  categoryFilter:      '', // active category filter on the categories page
};

/* ── DOM shorthand ───────────────────────────────────────────── */

const $ = (id) => document.getElementById(id);

const pages = {
  dashboard:  $('page-dashboard'),
  timeline:   $('page-timeline'),
  gallery:    $('page-gallery'),
  favorites:  $('page-favorites'),
  categories: $('page-categories'),
  onthisday:  $('page-onthisday'),
  trash:      $('page-trash'),
  settings:   $('page-settings'),
};

/* ── Navigation ──────────────────────────────────────────────── */

function navigateTo(page) {
  if (!pages[page]) return;

  document.querySelectorAll('.nav-item').forEach((el) => {
    el.classList.toggle('active', el.dataset.page === page);
  });

  Object.values(pages).forEach((p) => p.classList.remove('active'));
  pages[page].classList.add('active');

  AppState.currentPage = page;
  closeMobileSidebar();
  renderPage(page);
}

function renderPage(page) {
  switch (page) {
    case 'dashboard':  renderDashboard();  break;
    case 'timeline':   renderTimeline();   break;
    case 'gallery':    renderGallery();    break;
    case 'favorites':  renderFavorites();  break;
    case 'categories': renderCategories(); break;
    case 'onthisday':  renderOnThisDay();  break;
    case 'trash':      renderTrash();      break;
    case 'settings':   renderSettings();   break;
  }
}

/* ── Dashboard ───────────────────────────────────────────────── */

async function renderDashboard() {
  const { getStats, getMemoryOfDay, filterMemories } = window.RewindMemories;
  const { renderMemoryCard, renderEmptyState, getGreeting, escapeHTML } = window.RewindUI;
  const { getAllPhotos } = window.RewindStorage;

  $('dashboardGreeting').textContent = getGreeting();

  const stats = getStats();
  $('statMemories').textContent   = stats.total;
  $('statPhotos').textContent     = stats.photos;
  $('statFavorites').textContent  = stats.favorites;
  $('statCategories').textContent = stats.categories;

  // Load all photos once to avoid repeated DB calls below
  const allPhotos = await getAllPhotos();

  const motd   = getMemoryOfDay();
  const motdEl = $('memoryOfDay');

  if (motd) {
    const photos    = allPhotos.get(motd.id) || [];
    const photoHTML = photos.length
      ? `<img class="memory-of-day-photo" src="${photos[0].dataURL}" alt="${escapeHTML(motd.title)}" />`
      : '';

    motdEl.innerHTML = `
      <div class="memory-of-day-card">
        <div class="memory-of-day-content">
          <div class="memory-of-day-label">✨ Memory of the Day</div>
          <h3 class="memory-of-day-title">${escapeHTML(motd.title)}</h3>
          ${motd.description ? `<p class="memory-of-day-desc">${escapeHTML(motd.description)}</p>` : ''}
          <div class="memory-of-day-meta">
            <span>${window.RewindUI.formatDate(motd.date)}</span>
            ${motd.location ? `<span>📍 ${escapeHTML(motd.location)}</span>` : ''}
          </div>
          <button class="memory-of-day-btn" onclick="window.RewindApp.openViewModal('${motd.id}')">
            View Memory →
          </button>
        </div>
        ${photoHTML}
      </div>
    `;
  } else {
    motdEl.innerHTML = `
      <div class="memory-of-day-empty">
        <div class="empty-state">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2">
            <circle cx="12" cy="12" r="10"/><path d="M12 8v4l3 3"/>
          </svg>
          <div class="empty-state-title">No memories yet</div>
          <p class="empty-state-desc">Create your first memory to see it featured here.</p>
        </div>
      </div>`;
  }

  const recentEl = $('recentMemories');
  const recent   = filterMemories({ sortOrder: 'desc' }).slice(0, 6);

  if (!recent.length) {
    recentEl.innerHTML = '';
    recentEl.appendChild(renderEmptyState(
      'No memories yet',
      'Your recent memories will appear here. Start by creating one!',
      true
    ));
    return;
  }

  recentEl.innerHTML = '';
  for (const memory of recent) {
    const photos = allPhotos.get(memory.id) || [];
    const url    = photos.length ? photos[0].dataURL : null;
    recentEl.appendChild(renderMemoryCard(memory, url));
  }
}

/* ── Timeline ────────────────────────────────────────────────── */

async function renderTimeline() {
  const { filterMemories }                               = window.RewindMemories;
  const { getAllPhotos }                                  = window.RewindStorage;
  const { renderTimelineItem, groupByYear, renderEmptyState } = window.RewindUI;

  const container = $('timelineContainer');
  const query     = $('timelineSearch').value.trim();
  const category  = $('timelineCategoryFilter').value;
  const sort      = $('timelineSortOrder').value;
  const favOnly   = $('timelineFavFilter').checked;

  const memories = filterMemories({ query, category, favOnly, sortOrder: sort });

  if (!memories.length) {
    container.innerHTML = '';
    container.appendChild(renderEmptyState(
      'No memories found',
      query || category || favOnly
        ? 'Try adjusting your filters.'
        : 'Create a memory to see it on the timeline.'
    ));
    return;
  }

  const allPhotos = await getAllPhotos();
  const groups    = groupByYear(memories);

  container.innerHTML = '';

  for (const [year, mems] of groups) {
    const group = document.createElement('div');
    group.className = 'timeline-year-group';
    group.innerHTML = `<div class="timeline-year-label">${year || 'Unknown Year'}</div>`;

    const list = document.createElement('div');
    list.className = 'timeline-items';

    for (const memory of mems) {
      const photos = allPhotos.get(memory.id) || [];
      const url    = photos.length ? photos[0].dataURL : null;
      list.appendChild(renderTimelineItem(memory, url));
    }

    group.appendChild(list);
    container.appendChild(group);
  }
}

/** Rebuilds the category dropdown on the timeline filter bar. */
function populateCategoryFilter() {
  const { filterMemories } = window.RewindMemories;
  const memories = filterMemories({});
  const cats = [...new Set(memories.map((m) => m.category).filter(Boolean))].sort();

  const sel     = $('timelineCategoryFilter');
  const current = sel.value;
  sel.innerHTML = '<option value="">All Categories</option>';
  cats.forEach((c) => {
    const opt = document.createElement('option');
    opt.value = c;
    opt.textContent = c;
    if (c === current) opt.selected = true;
    sel.appendChild(opt);
  });
}

/* ── Gallery ─────────────────────────────────────────────────── */

async function renderGallery() {
  const { filterMemories }                      = window.RewindMemories;
  const { getAllPhotos }                          = window.RewindStorage;
  const { renderGalleryItem, renderEmptyState }  = window.RewindUI;

  const grid = $('galleryGrid');
  grid.innerHTML = '';

  const allPhotos = await getAllPhotos();
  const memories  = filterMemories({ sortOrder: 'desc' });

  // Build the flat lightbox array alongside the gallery tiles
  AppState.lightboxPhotos = [];
  const fragment = document.createDocumentFragment();

  for (const memory of memories) {
    const photos = allPhotos.get(memory.id) || [];
    for (const photo of photos) {
      const index = AppState.lightboxPhotos.length;
      AppState.lightboxPhotos.push({ dataURL: photo.dataURL, caption: memory.title });
      fragment.appendChild(renderGalleryItem(photo.dataURL, memory.title, index));
    }
  }

  if (!AppState.lightboxPhotos.length) {
    grid.appendChild(renderEmptyState(
      'No photos yet',
      'Upload photos when creating memories and they will appear here.'
    ));
    return;
  }

  grid.appendChild(fragment);
}

/* ── Favorites ───────────────────────────────────────────────── */

async function renderFavorites() {
  const { filterMemories }                        = window.RewindMemories;
  const { getAllPhotos }                            = window.RewindStorage;
  const { renderMemoryCard, renderEmptyState }     = window.RewindUI;

  const grid      = $('favoritesGrid');
  grid.innerHTML  = '';

  const favorites = filterMemories({ favOnly: true, sortOrder: 'desc' });

  if (!favorites.length) {
    grid.appendChild(renderEmptyState(
      'No favorites yet',
      'Mark a memory as favorite by clicking the heart icon.'
    ));
    return;
  }

  const allPhotos = await getAllPhotos();
  for (const memory of favorites) {
    const photos = allPhotos.get(memory.id) || [];
    const url    = photos.length ? photos[0].dataURL : null;
    grid.appendChild(renderMemoryCard(memory, url));
  }
}

/* ── Categories ──────────────────────────────────────────────── */

async function renderCategories() {
  const { getCategoryCounts, filterMemories } = window.RewindMemories;
  const { getAllPhotos }                        = window.RewindStorage;
  const { renderMemoryCard, renderEmptyState, categoryDotClass } = window.RewindUI;

  const overview   = $('categoriesOverview');
  const memGrid    = $('categoryMemories');
  const categories = getCategoryCounts();

  overview.innerHTML = '';

  if (!categories.length) {
    overview.appendChild(renderEmptyState(
      'No categories yet',
      'Assign a category when creating a memory.'
    ));
    memGrid.innerHTML = '';
    return;
  }

  for (const { name, count } of categories) {
    const pill = document.createElement('div');
    pill.className = 'category-pill';
    if (AppState.categoryFilter === name) pill.classList.add('active');

    pill.innerHTML = `
      <div class="category-pill-header">
        <span class="category-dot ${categoryDotClass(name)}"></span>
        <span class="category-pill-name">${window.RewindUI.escapeHTML(name)}</span>
      </div>
      <span class="category-pill-count">${count} ${count === 1 ? 'memory' : 'memories'}</span>
    `;

    pill.addEventListener('click', () => {
      // Toggle the category filter; clicking the active pill clears it
      AppState.categoryFilter = AppState.categoryFilter === name ? '' : name;
      renderCategories();
    });

    overview.appendChild(pill);
  }

  memGrid.innerHTML = '';
  if (AppState.categoryFilter) {
    const filtered  = filterMemories({ category: AppState.categoryFilter, sortOrder: 'desc' });
    const allPhotos = await getAllPhotos();

    for (const memory of filtered) {
      const photos = allPhotos.get(memory.id) || [];
      const url    = photos.length ? photos[0].dataURL : null;
      memGrid.appendChild(renderMemoryCard(memory, url));
    }
  }
}

/* ── On This Day ─────────────────────────────────────────────── */

async function renderOnThisDay() {
  const { getOnThisDay }                      = window.RewindMemories;
  const { getAllPhotos }                        = window.RewindStorage;
  const { renderMemoryCard, renderEmptyState } = window.RewindUI;

  const container = $('onThisDayContainer');
  const dateEl    = $('onThisDayDate');

  const today = new Date();
  dateEl.textContent = today.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });

  const memories = getOnThisDay();
  container.innerHTML = '';

  const banner = document.createElement('div');
  banner.className = 'on-this-day-banner';
  banner.innerHTML = `
    <div class="on-this-day-icon">📅</div>
    <div class="on-this-day-text">
      <h3>On This Day</h3>
      <p>${memories.length
        ? `You have ${memories.length} ${memories.length === 1 ? 'memory' : 'memories'} from this date in past years.`
        : 'No memories found for today\'s date in past years.'}</p>
    </div>
  `;
  container.appendChild(banner);

  if (!memories.length) {
    container.appendChild(renderEmptyState(
      'Nothing here yet',
      'Create memories today and revisit them in future years!'
    ));
    return;
  }

  const grid     = document.createElement('div');
  grid.className = 'memories-grid';

  const allPhotos = await getAllPhotos();
  for (const memory of memories) {
    const photos = allPhotos.get(memory.id) || [];
    const url    = photos.length ? photos[0].dataURL : null;
    grid.appendChild(renderMemoryCard(memory, url));
  }

  container.appendChild(grid);
}

/* ── Trash ───────────────────────────────────────────────────── */

async function renderTrash() {
  const { getTrash, getAllPhotos }             = window.RewindStorage;
  const { formatDate, escapeHTML, categoryClass } = window.RewindUI;

  const container = $('trashContainer');
  const emptyBtn  = $('emptyTrashBtn');

  // Sort newest-deleted first
  const trash = getTrash().slice().sort((a, b) =>
    (b.trashedAt || '').localeCompare(a.trashedAt || '')
  );

  emptyBtn.disabled = trash.length === 0;
  container.innerHTML = '';

  if (!trash.length) {
    container.appendChild(window.RewindUI.renderEmptyState(
      'Recycle Bin is empty',
      'Deleted memories land here. You can restore or permanently delete them.'
    ));
    return;
  }

  // Trash photos are stored under the `trash_${id}` prefix in IndexedDB
  const allPhotos = await getAllPhotos();

  for (const memory of trash) {
    const photos    = allPhotos.get(`trash_${memory.id}`) || [];
    const photoHTML = photos.length
      ? `<img class="trash-card-photo" src="${photos[0].dataURL}" alt="${escapeHTML(memory.title)}" loading="lazy" />`
      : `<div class="trash-card-photo-placeholder">
           <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
             <rect x="3" y="3" width="18" height="18" rx="2"/>
             <circle cx="8.5" cy="8.5" r="1.5"/>
             <path d="M21 15l-5-5L5 21"/>
           </svg>
         </div>`;

    const trashedDate = memory.trashedAt
      ? new Date(memory.trashedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      : '';

    const catHTML = memory.category
      ? `<span class="memory-card-category cat--${categoryClass(memory.category)}">${escapeHTML(memory.category)}</span>`
      : '';

    const card = document.createElement('div');
    card.className = 'trash-card';

    card.innerHTML = `
      ${photoHTML}
      <div class="trash-card-body">
        <div class="trash-card-header">
          <h3 class="trash-card-title">${escapeHTML(memory.title)}</h3>
          ${catHTML}
        </div>
        ${memory.description ? `<p class="trash-card-desc">${escapeHTML(memory.description)}</p>` : ''}
        <div class="trash-card-meta">
          <span class="trash-card-date">${formatDate(memory.date)}</span>
          ${trashedDate ? `<span class="trash-card-trashed">Deleted ${trashedDate}</span>` : ''}
        </div>
        <div class="trash-card-actions">
          <button class="btn btn-secondary btn-sm restore-btn" data-id="${memory.id}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/>
              <path d="M3 3v5h5"/>
            </svg>
            Restore
          </button>
          <button class="btn btn-danger btn-sm perm-delete-btn" data-id="${memory.id}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="3 6 5 6 21 6"/>
              <path d="M19 6l-1 14H6L5 6"/>
              <path d="M10 11v6M14 11v6"/>
              <path d="M9 6V4h6v2"/>
            </svg>
            Delete Forever
          </button>
        </div>
      </div>
    `;

    card.querySelector('.restore-btn').addEventListener('click', () =>
      handleRestoreMemory(memory.id)
    );
    card.querySelector('.perm-delete-btn').addEventListener('click', () =>
      confirmPermDelete(memory.id)
    );

    container.appendChild(card);
  }
}

/* ── Settings ────────────────────────────────────────────────── */

function renderSettings() {
  const { getSettings } = window.RewindStorage;
  const settings = getSettings(); // eslint-disable-line no-unused-vars

  const toggle = $('darkModeToggle');
  if (toggle) {
    toggle.checked  = document.documentElement.dataset.theme === 'dark';
    toggle.onchange = () => setTheme(toggle.checked ? 'dark' : 'light');
  }
}

/* ── Theme ───────────────────────────────────────────────────── */

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  window.RewindStorage.saveSettings({ ...window.RewindStorage.getSettings(), theme });

  const toggle = $('darkModeToggle');
  if (toggle) toggle.checked = theme === 'dark';
}

function initTheme() {
  const { getSettings } = window.RewindStorage;
  const saved = getSettings().theme;
  if (saved) {
    setTheme(saved);
  } else {
    // Fall back to the OS preference
    setTheme(window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  }
}

/* ── Create / Edit modal ─────────────────────────────────────── */

function openCreateModal() {
  resetMemoryForm();
  $('memoryModalTitle').textContent = 'New Memory';
  $('memoryModalSave').textContent  = 'Save Memory';
  $('memoryDate').value = new Date().toISOString().slice(0, 10);
  openModal('memoryModalBackdrop');
}

async function openEditModal(id) {
  const { getMemories, getPhotosByMemory } = window.RewindStorage;

  const memory = getMemories().find((m) => m.id === id);
  if (!memory) return;

  resetMemoryForm();

  AppState.editingMemoryId   = id;
  AppState.existingPhotoIds  = [];
  AppState.existingPhotoURLs = [];

  $('memoryModalTitle').textContent = 'Edit Memory';
  $('memoryModalSave').textContent  = 'Update Memory';
  $('memoryId').value               = id;
  $('memoryTitle').value            = memory.title;
  $('memoryDate').value             = memory.date;
  $('memoryCategory').value         = memory.category || '';
  $('memoryDescription').value      = memory.description || '';
  $('memoryLocation').value         = memory.location || '';
  $('memoryTags').value             = (memory.tags || []).join(', ');
  $('memoryFavorite').checked       = memory.favorite;

  // Pre-populate photo previews with existing photos
  const photos = await getPhotosByMemory(id);
  for (const { id: photoId, dataURL } of photos) {
    AppState.existingPhotoIds.push(photoId);
    AppState.existingPhotoURLs.push(dataURL);
    addPhotoPreview(dataURL, photoId, true);
  }

  openModal('memoryModalBackdrop');
}

function resetMemoryForm() {
  $('memoryForm').reset();
  $('memoryId').value             = '';
  $('titleError').textContent     = '';
  AppState.editingMemoryId        = null;
  AppState.pendingPhotoFiles      = [];
  AppState.pendingPhotoURLs       = [];
  AppState.existingPhotoIds       = [];
  AppState.existingPhotoURLs      = [];
  $('photoPreviewGrid').innerHTML = '';
  $('photoUploadPlaceholder').style.display = 'flex';
}

/** Adds a photo thumbnail to the preview grid in the memory form. */
function addPhotoPreview(dataURL, identifier, isExisting = false) {
  $('photoUploadPlaceholder').style.display = 'none';

  const item = document.createElement('div');
  item.className = 'photo-preview-item';
  item.dataset.identifier = identifier;

  item.innerHTML = `
    <img src="${dataURL}" alt="Preview" />
    <button class="photo-preview-remove" title="Remove photo" aria-label="Remove photo">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
        <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
      </svg>
    </button>
  `;

  item.querySelector('.photo-preview-remove').addEventListener('click', () => {
    if (isExisting) {
      const idx = AppState.existingPhotoIds.indexOf(identifier);
      if (idx !== -1) {
        AppState.existingPhotoIds.splice(idx, 1);
        AppState.existingPhotoURLs.splice(idx, 1);
      }
    } else {
      // identifier is the numeric index into the pending arrays
      const idx = parseInt(identifier, 10);
      AppState.pendingPhotoFiles.splice(idx, 1);
      AppState.pendingPhotoURLs.splice(idx, 1);
      rebuildPendingPreviews();
      return;
    }

    item.remove();
    if ($('photoPreviewGrid').children.length === 0) {
      $('photoUploadPlaceholder').style.display = 'flex';
    }
  });

  $('photoPreviewGrid').appendChild(item);
}

/**
 * Clears and re-renders pending photo previews from AppState.
 * Called after a pending photo is removed to keep indices in sync.
 */
function rebuildPendingPreviews() {
  const grid     = $('photoPreviewGrid');
  const toRemove = [...grid.querySelectorAll('[data-is-pending="true"]')];
  toRemove.forEach((el) => el.remove());

  AppState.pendingPhotoURLs.forEach((url, idx) => {
    const item = document.createElement('div');
    item.className = 'photo-preview-item';
    item.dataset.identifier = idx;
    item.dataset.isPending  = 'true';

    item.innerHTML = `
      <img src="${url}" alt="Preview" />
      <button class="photo-preview-remove" title="Remove photo" aria-label="Remove photo">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
          <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
        </svg>
      </button>
    `;

    item.querySelector('.photo-preview-remove').addEventListener('click', () => {
      AppState.pendingPhotoFiles.splice(idx, 1);
      AppState.pendingPhotoURLs.splice(idx, 1);
      rebuildPendingPreviews();
    });

    grid.appendChild(item);
  });

  if (grid.children.length === 0) {
    $('photoUploadPlaceholder').style.display = 'flex';
  }
}

/** Validates and stages photo files selected via input or drag-and-drop. */
async function handlePhotoFiles(files) {
  const { readFileAsDataURL } = window.RewindStorage;
  const MAX_SIZE = 10 * 1024 * 1024; // 10 MB

  for (const file of files) {
    if (!file.type.startsWith('image/')) {
      window.RewindUI.showToast(`"${file.name}" is not an image.`, 'error');
      continue;
    }
    if (file.size > MAX_SIZE) {
      window.RewindUI.showToast(`"${file.name}" exceeds 10 MB.`, 'error');
      continue;
    }

    try {
      const dataURL = await readFileAsDataURL(file);
      const index   = AppState.pendingPhotoFiles.length;
      AppState.pendingPhotoFiles.push(file);
      AppState.pendingPhotoURLs.push(dataURL);

      const item = document.createElement('div');
      item.className = 'photo-preview-item';
      item.dataset.identifier = index;
      item.dataset.isPending  = 'true';

      item.innerHTML = `
        <img src="${dataURL}" alt="Preview" />
        <button class="photo-preview-remove" title="Remove photo" aria-label="Remove photo">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>
      `;

      item.querySelector('.photo-preview-remove').addEventListener('click', () => {
        const idx = parseInt(item.dataset.identifier, 10);
        AppState.pendingPhotoFiles.splice(idx, 1);
        AppState.pendingPhotoURLs.splice(idx, 1);
        rebuildPendingPreviews();
      });

      $('photoPreviewGrid').appendChild(item);
      $('photoUploadPlaceholder').style.display = 'none';
    } catch {
      window.RewindUI.showToast(`Failed to read "${file.name}".`, 'error');
    }
  }
}

/** Reads the memory form and saves or updates the memory and its photos. */
async function saveMemoryFromForm() {
  const { createMemory, updateMemory, saveMemoryPhotos } = window.RewindMemories;
  const { deletePhotosByPrefix, savePhoto }              = window.RewindStorage;

  const title = $('memoryTitle').value.trim();
  if (!title) {
    $('titleError').textContent = 'Title is required.';
    $('memoryTitle').classList.add('error');
    $('memoryTitle').focus();
    return;
  }
  $('titleError').textContent = '';
  $('memoryTitle').classList.remove('error');

  const fields = {
    title,
    description: $('memoryDescription').value,
    date:        $('memoryDate').value,
    category:    $('memoryCategory').value,
    location:    $('memoryLocation').value,
    tags:        $('memoryTags').value,
    favorite:    $('memoryFavorite').checked,
  };

  const isEdit = Boolean(AppState.editingMemoryId);

  try {
    let memoryId;

    if (isEdit) {
      memoryId = AppState.editingMemoryId;

      // Clear all stored photos, then re-save kept + new photos in order
      await deletePhotosByPrefix(memoryId);

      let photoIndex = 0;
      for (let i = 0; i < AppState.existingPhotoIds.length; i++) {
        await savePhoto(`${memoryId}_${photoIndex}`, AppState.existingPhotoURLs[i]);
        photoIndex++;
      }

      const totalCount = await saveMemoryPhotos(memoryId, AppState.pendingPhotoFiles, photoIndex);
      updateMemory(memoryId, { ...fields, photoCount: totalCount });
    } else {
      const memory = createMemory(fields);
      memoryId     = memory.id;
      const count  = await saveMemoryPhotos(memoryId, AppState.pendingPhotoFiles, 0);
      if (count > 0) updateMemory(memoryId, { photoCount: count });
    }

    closeModal('memoryModalBackdrop');
    window.RewindUI.showToast(isEdit ? 'Memory updated!' : 'Memory saved!', 'success');
    populateCategoryFilter();
    renderPage(AppState.currentPage);

    // Keep dashboard stat counters current when editing from another page
    if (AppState.currentPage !== 'dashboard') {
      const stats = window.RewindMemories.getStats();
      $('statMemories').textContent   = stats.total;
      $('statPhotos').textContent     = stats.photos;
      $('statFavorites').textContent  = stats.favorites;
      $('statCategories').textContent = stats.categories;
    }

  } catch (err) {
    console.error('[Rewind] Save memory error:', err);
    window.RewindUI.showToast('Failed to save memory. Please try again.', 'error');
  }
}

/* ── View modal ──────────────────────────────────────────────── */

async function openViewModal(id) {
  const { getMemories, getPhotosByMemory }        = window.RewindStorage;
  const { formatDate, categoryClass, escapeHTML } = window.RewindUI;

  const memory = getMemories().find((m) => m.id === id);
  if (!memory) return;

  AppState.viewingMemoryId = id;

  // Update the category badge element in-place (avoids outerHTML replacement)
  const viewCatEl = $('viewCategory');
  if (memory.category) {
    viewCatEl.textContent   = memory.category;
    viewCatEl.className     = `view-modal-category cat--${categoryClass(memory.category)}`;
    viewCatEl.style.display = '';
  } else {
    viewCatEl.textContent   = '';
    viewCatEl.className     = 'view-modal-category';
    viewCatEl.style.display = 'none';
  }

  $('viewTitle').textContent = memory.title;
  $('viewDate').textContent  = formatDate(memory.date);

  const locEl = $('viewLocation');
  if (memory.location) {
    locEl.textContent   = memory.location;
    locEl.style.display = '';
  } else {
    locEl.style.display = 'none';
  }

  $('viewDescription').textContent = memory.description || '';

  const tagsEl = $('viewTags');
  tagsEl.innerHTML = '';
  (memory.tags || []).forEach((tag) => {
    const chip = document.createElement('span');
    chip.className   = 'tag-chip';
    chip.textContent = `#${tag}`;
    tagsEl.appendChild(chip);
  });

  $('viewFavoriteBtn').classList.toggle('active', memory.favorite);

  // Load photos, populate the carousel, and build the lightbox array
  const carousel = $('viewPhotosCarousel');
  carousel.innerHTML = '';
  AppState.lightboxPhotos = [];

  const photos = await getPhotosByMemory(id);
  for (const { dataURL } of photos) {
    const idx = AppState.lightboxPhotos.length;
    AppState.lightboxPhotos.push({ dataURL, caption: memory.title });

    const wrap = document.createElement('div');
    wrap.className = 'view-photo-item';
    wrap.innerHTML = `<img src="${dataURL}" alt="${escapeHTML(memory.title)}" loading="lazy" />`;
    wrap.addEventListener('click', () => openLightbox(idx));
    carousel.appendChild(wrap);
  }

  openModal('viewModalBackdrop');
}

/* ── Lightbox ────────────────────────────────────────────────── */

function openLightbox(index) {
  const photos = AppState.lightboxPhotos;
  if (!photos.length) return;

  AppState.lightboxIndex = Math.max(0, Math.min(index, photos.length - 1));
  updateLightboxImage();
  $('lightbox').classList.add('open');

  // Hide arrows when there is only one photo
  $('lightboxPrev').style.display = photos.length > 1 ? '' : 'none';
  $('lightboxNext').style.display = photos.length > 1 ? '' : 'none';
}

function closeLightbox() {
  $('lightbox').classList.remove('open');
}

function updateLightboxImage() {
  const photo = AppState.lightboxPhotos[AppState.lightboxIndex];
  if (!photo) return;
  $('lightboxImg').src             = photo.dataURL;
  $('lightboxImg').alt             = photo.caption || '';
  $('lightboxCaption').textContent = photo.caption || '';
}

function lightboxNext() {
  AppState.lightboxIndex = (AppState.lightboxIndex + 1) % AppState.lightboxPhotos.length;
  updateLightboxImage();
}

function lightboxPrev() {
  AppState.lightboxIndex =
    (AppState.lightboxIndex - 1 + AppState.lightboxPhotos.length) % AppState.lightboxPhotos.length;
  updateLightboxImage();
}

/* ── Delete / Trash ──────────────────────────────────────────── */

/** Opens the soft-delete confirm dialog (moves memory to the Recycle Bin). */
function confirmDelete(id) {
  AppState.pendingDeleteId = id;
  openModal('confirmModalBackdrop');
}

async function executeDelete() {
  if (!AppState.pendingDeleteId) return;
  try {
    await window.RewindMemories.trashMemory(AppState.pendingDeleteId);
    window.RewindUI.showToast('Moved to Recycle Bin.', 'info');
    closeModal('confirmModalBackdrop');
    closeModal('viewModalBackdrop');
    AppState.pendingDeleteId = null;
    populateCategoryFilter();
    renderPage(AppState.currentPage);
    updateTrashBadge();
  } catch (err) {
    console.error('[Rewind] Trash error:', err);
    window.RewindUI.showToast('Failed to move memory to trash.', 'error');
  }
}

/** Opens the permanent-delete confirm dialog for a trashed memory. */
function confirmPermDelete(id) {
  AppState.pendingPermDeleteId = id;
  openModal('permDeleteModalBackdrop');
}

async function executePermDelete() {
  if (!AppState.pendingPermDeleteId) return;
  try {
    await window.RewindMemories.permanentlyDelete(AppState.pendingPermDeleteId);
    window.RewindUI.showToast('Memory permanently deleted.', 'info');
    closeModal('permDeleteModalBackdrop');
    AppState.pendingPermDeleteId = null;
    renderTrash();
    updateTrashBadge();
  } catch (err) {
    console.error('[Rewind] Perm delete error:', err);
    window.RewindUI.showToast('Failed to permanently delete memory.', 'error');
  }
}

async function handleEmptyTrash() {
  if (!window.RewindStorage.getTrash().length) return;
  openModal('emptyTrashModalBackdrop');
}

async function executeEmptyTrash() {
  try {
    await window.RewindMemories.emptyTrash();
    window.RewindUI.showToast('Recycle Bin emptied.', 'info');
    closeModal('emptyTrashModalBackdrop');
    renderTrash();
    updateTrashBadge();
  } catch (err) {
    console.error('[Rewind] Empty trash error:', err);
    window.RewindUI.showToast('Failed to empty Recycle Bin.', 'error');
  }
}

async function handleRestoreMemory(id) {
  try {
    await window.RewindMemories.restoreMemory(id);
    window.RewindUI.showToast('Memory restored!', 'success');
    renderTrash();
    updateTrashBadge();
    populateCategoryFilter();
  } catch (err) {
    console.error('[Rewind] Restore error:', err);
    window.RewindUI.showToast('Failed to restore memory.', 'error');
  }
}

/** Updates the red count badge on the Recycle Bin nav item. */
function updateTrashBadge() {
  const count  = window.RewindStorage.getTrash().length;
  const badges = document.querySelectorAll('.trash-badge');
  badges.forEach((b) => {
    b.textContent   = count;
    b.style.display = count > 0 ? '' : 'none';
  });
}

/* ── Favorite toggle ─────────────────────────────────────────── */

function handleToggleFavorite(id) {
  const updated = window.RewindMemories.toggleFavorite(id);
  if (!updated) return;

  window.RewindUI.showToast(
    updated.favorite ? 'Added to favorites!' : 'Removed from favorites.',
    'success'
  );

  // Keep the view modal heart button in sync if it's currently open
  const favBtn = $('viewFavoriteBtn');
  if (AppState.viewingMemoryId === id && favBtn) {
    favBtn.classList.toggle('active', updated.favorite);
  }

  renderPage(AppState.currentPage);
}

/* ── Modal helpers ───────────────────────────────────────────── */

function openModal(backdropId) {
  const backdrop = $(backdropId);
  if (backdrop) {
    backdrop.classList.add('open');
    document.body.style.overflow = 'hidden';
  }
}

function closeModal(backdropId) {
  const backdrop = $(backdropId);
  if (backdrop) {
    backdrop.classList.remove('open');
    // Restore scrolling only when no other modal is still open
    if (!document.querySelector('.modal-backdrop.open')) {
      document.body.style.overflow = '';
    }
  }
}

/* ── Mobile sidebar ──────────────────────────────────────────── */

function openMobileSidebar() {
  $('sidebar').classList.add('mobile-open');
  $('sidebarOverlay').classList.add('active');
  document.body.style.overflow = 'hidden';
}

function closeMobileSidebar() {
  $('sidebar').classList.remove('mobile-open');
  $('sidebarOverlay').classList.remove('active');
  document.body.style.overflow = '';
}

/* ── Settings actions ────────────────────────────────────────── */

function handleExport() {
  const data = window.RewindMemories.exportMemories();
  const blob = new Blob([data], { type: 'application/json' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = `rewind-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  window.RewindUI.showToast('Memories exported!', 'success');
}

function handleImport(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const data  = JSON.parse(e.target.result);
      const count = window.RewindMemories.importMemories(data);
      window.RewindUI.showToast(
        `Imported ${count} new ${count === 1 ? 'memory' : 'memories'}.`,
        'success'
      );
      populateCategoryFilter();
      renderPage(AppState.currentPage);
    } catch (err) {
      window.RewindUI.showToast('Invalid backup file.', 'error');
    }
  };
  reader.readAsText(file);
}

async function handleClearAll() {
  if (!confirm('This will permanently delete ALL memories, photos, and the Recycle Bin. Are you sure?')) return;
  window.RewindStorage.saveMemories([]);
  window.RewindStorage.saveTrash([]);
  await window.RewindStorage.clearAllPhotos();
  window.RewindUI.showToast('All data cleared.', 'info');
  populateCategoryFilter();
  updateTrashBadge();
  renderPage(AppState.currentPage);
}

/* ── Event wiring ────────────────────────────────────────────── */

function wireEvents() {
  // Sidebar nav links
  document.querySelectorAll('.nav-item').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      navigateTo(el.dataset.page);
    });
  });

  // "View all →" links on the dashboard
  document.querySelectorAll('.section-link').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      if (el.dataset.page) navigateTo(el.dataset.page);
    });
  });

  $('createMemoryBtn').addEventListener('click', openCreateModal);
  $('timelineCreateBtn').addEventListener('click', openCreateModal);

  // Memory form modal
  $('memoryModalClose').addEventListener('click', () => closeModal('memoryModalBackdrop'));
  $('memoryModalCancel').addEventListener('click', () => closeModal('memoryModalBackdrop'));
  $('memoryModalSave').addEventListener('click', saveMemoryFromForm);
  $('memoryModalBackdrop').addEventListener('click', (e) => {
    if (e.target === $('memoryModalBackdrop')) closeModal('memoryModalBackdrop');
  });

  // Photo upload — click and drag-and-drop
  const uploadArea = $('photoUploadArea');
  const photoInput = $('photoInput');

  uploadArea.addEventListener('click', () => photoInput.click());
  photoInput.addEventListener('change', () => {
    if (photoInput.files.length) {
      handlePhotoFiles([...photoInput.files]);
      photoInput.value = ''; // reset so the same file can be re-added
    }
  });

  uploadArea.addEventListener('dragover',  (e) => { e.preventDefault(); uploadArea.classList.add('drag-over'); });
  uploadArea.addEventListener('dragleave', ()  => uploadArea.classList.remove('drag-over'));
  uploadArea.addEventListener('drop',      (e) => {
    e.preventDefault();
    uploadArea.classList.remove('drag-over');
    handlePhotoFiles([...e.dataTransfer.files]);
  });

  // View modal
  $('viewModalClose').addEventListener('click', () => closeModal('viewModalBackdrop'));
  $('viewModalBackdrop').addEventListener('click', (e) => {
    if (e.target === $('viewModalBackdrop')) closeModal('viewModalBackdrop');
  });
  $('viewFavoriteBtn').addEventListener('click', () => {
    if (AppState.viewingMemoryId) handleToggleFavorite(AppState.viewingMemoryId);
  });
  $('viewEditBtn').addEventListener('click', () => {
    if (AppState.viewingMemoryId) {
      closeModal('viewModalBackdrop');
      openEditModal(AppState.viewingMemoryId);
    }
  });
  $('viewDeleteBtn').addEventListener('click', () => {
    if (AppState.viewingMemoryId) confirmDelete(AppState.viewingMemoryId);
  });

  // Lightbox
  $('lightboxClose').addEventListener('click', closeLightbox);
  $('lightboxNext').addEventListener('click',  lightboxNext);
  $('lightboxPrev').addEventListener('click',  lightboxPrev);
  $('lightbox').addEventListener('click', (e) => {
    if (e.target === $('lightbox')) closeLightbox();
  });

  // Soft-delete confirm dialog
  $('confirmDelete').addEventListener('click', executeDelete);
  $('confirmCancel').addEventListener('click', () => closeModal('confirmModalBackdrop'));
  $('confirmModalBackdrop').addEventListener('click', (e) => {
    if (e.target === $('confirmModalBackdrop')) closeModal('confirmModalBackdrop');
  });

  // Permanent-delete confirm dialog
  $('permDeleteConfirm').addEventListener('click', executePermDelete);
  $('permDeleteCancel').addEventListener('click', () => closeModal('permDeleteModalBackdrop'));
  $('permDeleteModalBackdrop').addEventListener('click', (e) => {
    if (e.target === $('permDeleteModalBackdrop')) closeModal('permDeleteModalBackdrop');
  });

  // Empty-trash confirm dialog
  $('emptyTrashConfirm').addEventListener('click', executeEmptyTrash);
  $('emptyTrashCancel').addEventListener('click', () => closeModal('emptyTrashModalBackdrop'));
  $('emptyTrashModalBackdrop').addEventListener('click', (e) => {
    if (e.target === $('emptyTrashModalBackdrop')) closeModal('emptyTrashModalBackdrop');
  });

  $('emptyTrashBtn').addEventListener('click', handleEmptyTrash);

  $('themeToggle').addEventListener('click', () => {
    setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  });

  // Mobile sidebar
  $('mobileMenuBtn').addEventListener('click', openMobileSidebar);
  $('mobileCreateBtn').addEventListener('click', openCreateModal);
  $('sidebarOverlay').addEventListener('click', closeMobileSidebar);

  // Timeline filter controls
  $('timelineSearch').addEventListener('input',          () => renderTimeline());
  $('timelineCategoryFilter').addEventListener('change', () => renderTimeline());
  $('timelineSortOrder').addEventListener('change',      () => renderTimeline());
  $('timelineFavFilter').addEventListener('change',      () => renderTimeline());
  $('timelineSearch').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') renderTimeline();
  });

  // Settings
  $('exportBtn').addEventListener('click', handleExport);
  $('importFile').addEventListener('change', (e) => handleImport(e.target.files[0]));
  $('clearAllBtn').addEventListener('click', handleClearAll);

  // Global keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeLightbox();
      closeModal('memoryModalBackdrop');
      closeModal('viewModalBackdrop');
      closeModal('confirmModalBackdrop');
      closeModal('permDeleteModalBackdrop');
      closeModal('emptyTrashModalBackdrop');
      closeMobileSidebar();
    }
    if ($('lightbox').classList.contains('open')) {
      if (e.key === 'ArrowRight') lightboxNext();
      if (e.key === 'ArrowLeft')  lightboxPrev();
    }
  });
}

/* ── Boot ────────────────────────────────────────────────────── */

async function init() {
  initTheme();
  wireEvents();
  populateCategoryFilter();
  updateTrashBadge();
  navigateTo('dashboard');
}

// Public API used by inline onclick handlers in rendered HTML
window.RewindApp = {
  openCreateModal,
  openEditModal,
  openViewModal,
  confirmDelete,
  confirmPermDelete,
  handleToggleFavorite,
  handleRestoreMemory,
  openLightbox,
  navigateTo,
};

document.addEventListener('DOMContentLoaded', init);
