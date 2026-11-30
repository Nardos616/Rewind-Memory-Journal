/**
 * memories.js
 * Business-logic layer for memories.
 * Deals with CRUD, photo save/delete, search, filtering.
 */

'use strict';

/* ═══════════════════════ Helpers ═══════════════════════════ */

/** Generate a simple unique id string. */
function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/** Normalise a date string to ISO YYYY-MM-DD. */
function normaliseDate(dateStr) {
  if (!dateStr) return '';
  return dateStr.trim().slice(0, 10);
}

/** Parse comma-separated tags into a cleaned array. */
function parseTags(tagsStr) {
  if (!tagsStr) return [];
  return tagsStr
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
}

/* ═══════════════════════ CRUD ═══════════════════════════════ */

/**
 * Create a new memory object.
 * Does NOT persist photos — caller must call saveMemoryPhotos after.
 *
 * @param {object} fields
 * @returns {object} newly created memory
 */
function createMemory(fields) {
  const { getMemories, saveMemories } = window.RewindStorage;

  const memory = {
    id:          generateId(),
    title:       (fields.title        || '').trim(),
    description: (fields.description  || '').trim(),
    date:        normaliseDate(fields.date),
    category:    (fields.category     || '').trim(),
    location:    (fields.location     || '').trim(),
    tags:        parseTags(fields.tags),
    favorite:    Boolean(fields.favorite),
    photoCount:  0,          // updated after photos are saved
    createdAt:   new Date().toISOString(),
    updatedAt:   new Date().toISOString(),
  };

  const memories = getMemories();
  memories.push(memory);
  saveMemories(memories);

  return memory;
}

/**
 * Update an existing memory.
 * @param {string} id
 * @param {object} fields
 * @returns {object|null}
 */
function updateMemory(id, fields) {
  const { getMemories, saveMemories } = window.RewindStorage;
  const memories = getMemories();
  const index    = memories.findIndex((m) => m.id === id);
  if (index === -1) return null;

  const updated = {
    ...memories[index],
    title:       (fields.title        !== undefined) ? (fields.title       || '').trim()     : memories[index].title,
    description: (fields.description  !== undefined) ? (fields.description || '').trim()     : memories[index].description,
    date:        (fields.date         !== undefined) ? normaliseDate(fields.date)             : memories[index].date,
    category:    (fields.category     !== undefined) ? (fields.category    || '').trim()     : memories[index].category,
    location:    (fields.location     !== undefined) ? (fields.location    || '').trim()     : memories[index].location,
    tags:        (fields.tags         !== undefined) ? parseTags(fields.tags)                : memories[index].tags,
    favorite:    (fields.favorite     !== undefined) ? Boolean(fields.favorite)              : memories[index].favorite,
    photoCount:  (fields.photoCount   !== undefined) ? fields.photoCount                     : memories[index].photoCount,
    updatedAt:   new Date().toISOString(),
  };

  memories[index] = updated;
  saveMemories(memories);
  return updated;
}

/**
 * Move a memory to the trash (soft delete).
 * Photos are copied to a `trash_${id}` namespace; originals are removed.
 * @param {string} id
 */
async function trashMemory(id) {
  const {
    getMemories, saveMemories,
    getTrash, saveTrash,
    copyPhotosByPrefix, deletePhotosByPrefix,
  } = window.RewindStorage;

  const memories = getMemories();
  const index    = memories.findIndex((m) => m.id === id);
  if (index === -1) return;

  const memory = { ...memories[index], trashedAt: new Date().toISOString() };

  // Move metadata
  saveMemories(memories.filter((m) => m.id !== id));

  const trash = getTrash();
  trash.push(memory);
  saveTrash(trash);

  // Copy photos to trash namespace, then remove originals
  await copyPhotosByPrefix(id, `trash_${id}`);
  await deletePhotosByPrefix(id);
}

/**
 * Restore a trashed memory back to the active memories list.
 * @param {string} id
 */
async function restoreMemory(id) {
  const {
    getMemories, saveMemories,
    getTrash, saveTrash,
    copyPhotosByPrefix, deletePhotosByPrefix,
  } = window.RewindStorage;

  const trash = getTrash();
  const index = trash.findIndex((m) => m.id === id);
  if (index === -1) return;

  const memory = { ...trash[index] };
  delete memory.trashedAt;

  // Move metadata back
  saveTrash(trash.filter((m) => m.id !== id));

  const memories = getMemories();
  memories.push(memory);
  saveMemories(memories);

  // Copy photos back from trash namespace, remove trash copies
  await copyPhotosByPrefix(`trash_${id}`, id);
  await deletePhotosByPrefix(`trash_${id}`);
}

/**
 * Permanently delete a trashed memory and its photos.
 * @param {string} id
 */
async function permanentlyDelete(id) {
  const { getTrash, saveTrash, deletePhotosByPrefix } = window.RewindStorage;
  saveTrash(getTrash().filter((m) => m.id !== id));
  await deletePhotosByPrefix(`trash_${id}`);
}

/**
 * Empty the entire trash — delete all trashed memories and their photos.
 */
async function emptyTrash() {
  const { getTrash, saveTrash, deletePhotosByPrefix } = window.RewindStorage;
  const trash = getTrash();
  for (const m of trash) {
    await deletePhotosByPrefix(`trash_${m.id}`);
  }
  saveTrash([]);
}

/**
 * Hard-delete a memory from the active list and remove its photos.
 * (Kept for internal use; the UI always routes through trashMemory first.)
 * @param {string} id
 */
async function deleteMemory(id) {
  const { getMemories, saveMemories, deletePhotosByPrefix } = window.RewindStorage;
  saveMemories(getMemories().filter((m) => m.id !== id));
  await deletePhotosByPrefix(id);
}

/**
 * Toggle the favorite state of a memory.
 * @param {string} id
 * @returns {object|null}
 */
function toggleFavorite(id) {
  const { getMemories } = window.RewindStorage;
  const memory = getMemories().find((m) => m.id === id);
  if (!memory) return null;
  return updateMemory(id, { favorite: !memory.favorite });
}

/**
 * Save uploaded photo files to IndexedDB for a given memory.
 * Returns the number of photos saved.
 *
 * @param {string}   memoryId
 * @param {File[]}   files       - new File objects to add
 * @param {number}   startIndex  - index offset (for existing photos)
 */
async function saveMemoryPhotos(memoryId, files, startIndex = 0) {
  const { savePhoto, readFileAsDataURL } = window.RewindStorage;
  let count = startIndex;

  for (const file of files) {
    const dataURL = await readFileAsDataURL(file);
    await savePhoto(`${memoryId}_${count}`, dataURL);
    count++;
  }

  return count;
}

/* ═══════════════════════ Query ══════════════════════════════ */

/**
 * Filter and sort memories.
 *
 * @param {object} options
 *   query       - string search
 *   category    - string category name
 *   favOnly     - boolean
 *   sortOrder   - 'asc' | 'desc'
 *   dateFrom    - ISO date string
 *   dateTo      - ISO date string
 * @returns {object[]}
 */
function filterMemories(options = {}) {
  const { getMemories } = window.RewindStorage;
  let memories = getMemories();

  const {
    query     = '',
    category  = '',
    favOnly   = false,
    sortOrder = 'desc',
    dateFrom  = '',
    dateTo    = '',
  } = options;

  if (query) {
    const q = query.toLowerCase();
    memories = memories.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.tags.some((t) => t.includes(q)) ||
        m.location.toLowerCase().includes(q)
    );
  }

  if (category) {
    memories = memories.filter((m) => m.category === category);
  }

  if (favOnly) {
    memories = memories.filter((m) => m.favorite);
  }

  if (dateFrom) {
    memories = memories.filter((m) => m.date >= dateFrom);
  }

  if (dateTo) {
    memories = memories.filter((m) => m.date <= dateTo);
  }

  memories.sort((a, b) => {
    const diff = a.date.localeCompare(b.date);
    return sortOrder === 'asc' ? diff : -diff;
  });

  return memories;
}

/**
 * Return memories whose month-day matches today (any year).
 */
function getOnThisDay() {
  const { getMemories } = window.RewindStorage;
  const today   = new Date();
  const monthDay = `${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  return getMemories()
    .filter((m) => m.date.slice(5) === monthDay)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Return one random memory for "Memory of the Day".
 */
function getMemoryOfDay() {
  const { getMemories } = window.RewindStorage;
  const memories = getMemories();
  if (!memories.length) return null;

  // Seed by date so it stays stable all day
  const today = new Date();
  const seed  = today.getFullYear() * 10000 + (today.getMonth() + 1) * 100 + today.getDate();
  const index = seed % memories.length;
  return memories[index];
}

/**
 * Gather stats for the dashboard.
 */
function getStats() {
  const { getMemories } = window.RewindStorage;
  const memories = getMemories();

  const totalPhotos = memories.reduce((acc, m) => acc + (m.photoCount || 0), 0);
  const categories  = new Set(memories.map((m) => m.category).filter(Boolean));

  return {
    total:      memories.length,
    photos:     totalPhotos,
    favorites:  memories.filter((m) => m.favorite).length,
    categories: categories.size,
  };
}

/**
 * Return a summary of counts by category.
 * @returns {{ name, count }[]}
 */
function getCategoryCounts() {
  const { getMemories } = window.RewindStorage;
  const memories = getMemories();
  const map = {};

  for (const m of memories) {
    if (m.category) {
      map[m.category] = (map[m.category] || 0) + 1;
    }
  }

  return Object.entries(map)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
}

/**
 * Export memories as a JSON string (without photos, just metadata).
 */
function exportMemories() {
  const { getMemories } = window.RewindStorage;
  return JSON.stringify({ version: 1, memories: getMemories() }, null, 2);
}

/**
 * Import memories from parsed JSON (overwrite if same id, else append).
 * @param {object} data - parsed JSON object
 * @returns {number} count of imported memories
 */
function importMemories(data) {
  const { getMemories, saveMemories } = window.RewindStorage;

  if (!data || !Array.isArray(data.memories)) {
    throw new Error('Invalid backup format.');
  }

  const existing = getMemories();
  const existingIds = new Set(existing.map((m) => m.id));
  let count = 0;

  for (const m of data.memories) {
    if (!m.id || !m.title) continue;
    if (!existingIds.has(m.id)) {
      existing.push(m);
      count++;
    }
  }

  saveMemories(existing);
  return count;
}

// Expose globally
window.RewindMemories = {
  createMemory,
  updateMemory,
  deleteMemory,
  trashMemory,
  restoreMemory,
  permanentlyDelete,
  emptyTrash,
  toggleFavorite,
  saveMemoryPhotos,
  filterMemories,
  getOnThisDay,
  getMemoryOfDay,
  getStats,
  getCategoryCounts,
  exportMemories,
  importMemories,
  generateId,
};
