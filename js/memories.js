// memories.js — Business logic for memories: CRUD, trash, search, filtering.

'use strict';

/* ── Helpers ─────────────────────────────────────────────────── */

/** Generates a unique id string. */
function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/** Trims a date string to ISO YYYY-MM-DD. */
function normaliseDate(dateStr) {
  if (!dateStr) return '';
  return dateStr.trim().slice(0, 10);
}

/** Splits a comma-separated tag string into a cleaned array. */
function parseTags(tagsStr) {
  if (!tagsStr) return [];
  return tagsStr
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
}

/* ── CRUD ────────────────────────────────────────────────────── */

/**
 * Creates and saves a new memory. Does not persist photos —
 * call saveMemoryPhotos afterwards to store them.
 * @param {object} fields
 * @returns {object} The new memory object.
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
    photoCount:  0, // updated after photos are saved
    createdAt:   new Date().toISOString(),
    updatedAt:   new Date().toISOString(),
  };

  const memories = getMemories();
  memories.push(memory);
  saveMemories(memories);

  return memory;
}

/**
 * Updates an existing memory's fields.
 * Only fields present in the `fields` argument are changed.
 * @param {string} id
 * @param {object} fields
 * @returns {object|null} Updated memory, or null if not found.
 */
function updateMemory(id, fields) {
  const { getMemories, saveMemories } = window.RewindStorage;
  const memories = getMemories();
  const index    = memories.findIndex((m) => m.id === id);
  if (index === -1) return null;

  const updated = {
    ...memories[index],
    title:       (fields.title        !== undefined) ? (fields.title       || '').trim()  : memories[index].title,
    description: (fields.description  !== undefined) ? (fields.description || '').trim()  : memories[index].description,
    date:        (fields.date         !== undefined) ? normaliseDate(fields.date)          : memories[index].date,
    category:    (fields.category     !== undefined) ? (fields.category    || '').trim()  : memories[index].category,
    location:    (fields.location     !== undefined) ? (fields.location    || '').trim()  : memories[index].location,
    tags:        (fields.tags         !== undefined) ? parseTags(fields.tags)             : memories[index].tags,
    favorite:    (fields.favorite     !== undefined) ? Boolean(fields.favorite)           : memories[index].favorite,
    photoCount:  (fields.photoCount   !== undefined) ? fields.photoCount                  : memories[index].photoCount,
    updatedAt:   new Date().toISOString(),
  };

  memories[index] = updated;
  saveMemories(memories);
  return updated;
}

/**
 * Moves a memory to the trash (soft delete).
 * Photos are copied to the `trash_${id}` namespace; originals are removed.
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

  saveMemories(memories.filter((m) => m.id !== id));

  const trash = getTrash();
  trash.push(memory);
  saveTrash(trash);

  await copyPhotosByPrefix(id, `trash_${id}`);
  await deletePhotosByPrefix(id);
}

/**
 * Restores a trashed memory back to the active list.
 * Photos are moved from `trash_${id}` back to the original `id` namespace.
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

  saveTrash(trash.filter((m) => m.id !== id));

  const memories = getMemories();
  memories.push(memory);
  saveMemories(memories);

  await copyPhotosByPrefix(`trash_${id}`, id);
  await deletePhotosByPrefix(`trash_${id}`);
}

/**
 * Permanently deletes a memory from the trash, including its photos.
 * @param {string} id
 */
async function permanentlyDelete(id) {
  const { getTrash, saveTrash, deletePhotosByPrefix } = window.RewindStorage;
  saveTrash(getTrash().filter((m) => m.id !== id));
  await deletePhotosByPrefix(`trash_${id}`);
}

/** Permanently deletes every item in the trash, including their photos. */
async function emptyTrash() {
  const { getTrash, saveTrash, deletePhotosByPrefix } = window.RewindStorage;
  const trash = getTrash();
  for (const m of trash) {
    await deletePhotosByPrefix(`trash_${m.id}`);
  }
  saveTrash([]);
}

/**
 * Hard-deletes a memory from the active list and removes its photos.
 * The UI routes deletions through trashMemory first; this is for internal use.
 * @param {string} id
 */
async function deleteMemory(id) {
  const { getMemories, saveMemories, deletePhotosByPrefix } = window.RewindStorage;
  saveMemories(getMemories().filter((m) => m.id !== id));
  await deletePhotosByPrefix(id);
}

/**
 * Toggles the favorite state of a memory.
 * @param {string} id
 * @returns {object|null} Updated memory, or null if not found.
 */
function toggleFavorite(id) {
  const { getMemories } = window.RewindStorage;
  const memory = getMemories().find((m) => m.id === id);
  if (!memory) return null;
  return updateMemory(id, { favorite: !memory.favorite });
}

/**
 * Saves uploaded photo files to IndexedDB for a memory.
 * @param {string} memoryId
 * @param {File[]} files       - New files to add.
 * @param {number} startIndex  - Index offset when appending to existing photos.
 * @returns {Promise<number>} Total photo count after saving.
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

/* ── Queries ─────────────────────────────────────────────────── */

/**
 * Filters and sorts memories.
 * @param {object} options
 *   query      - Text to search in title, description, tags, location.
 *   category   - Filter by category name.
 *   favOnly    - If true, return only favorites.
 *   sortOrder  - 'asc' | 'desc' (by date).
 *   dateFrom   - ISO date string lower bound.
 *   dateTo     - ISO date string upper bound.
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

  if (category) memories = memories.filter((m) => m.category === category);
  if (favOnly)  memories = memories.filter((m) => m.favorite);
  if (dateFrom) memories = memories.filter((m) => m.date >= dateFrom);
  if (dateTo)   memories = memories.filter((m) => m.date <= dateTo);

  memories.sort((a, b) => {
    const diff = a.date.localeCompare(b.date);
    return sortOrder === 'asc' ? diff : -diff;
  });

  return memories;
}

/** Returns memories whose month-day matches today's date, across all years. */
function getOnThisDay() {
  const { getMemories } = window.RewindStorage;
  const today    = new Date();
  const monthDay = `${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  return getMemories()
    .filter((m) => m.date.slice(5) === monthDay)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Returns one memory for "Memory of the Day".
 * The selection is seeded by today's date so it stays stable all day.
 */
function getMemoryOfDay() {
  const { getMemories } = window.RewindStorage;
  const memories = getMemories();
  if (!memories.length) return null;

  const today = new Date();
  const seed  = today.getFullYear() * 10000 + (today.getMonth() + 1) * 100 + today.getDate();
  return memories[seed % memories.length];
}

/** Returns dashboard stat counts. */
function getStats() {
  const { getMemories } = window.RewindStorage;
  const memories    = getMemories();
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
 * Returns memory counts grouped by category, sorted descending.
 * @returns {{ name: string, count: number }[]}
 */
function getCategoryCounts() {
  const { getMemories } = window.RewindStorage;
  const memories = getMemories();
  const map = {};

  for (const m of memories) {
    if (m.category) map[m.category] = (map[m.category] || 0) + 1;
  }

  return Object.entries(map)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
}

/** Exports memory metadata as a JSON string (photos are not included). */
function exportMemories() {
  const { getMemories } = window.RewindStorage;
  return JSON.stringify({ version: 1, memories: getMemories() }, null, 2);
}

/**
 * Imports memories from a parsed JSON backup.
 * Skips memories that already exist (matched by id).
 * @param {object} data - Parsed JSON object from a backup file.
 * @returns {number} Count of newly imported memories.
 */
function importMemories(data) {
  const { getMemories, saveMemories } = window.RewindStorage;

  if (!data || !Array.isArray(data.memories)) {
    throw new Error('Invalid backup format.');
  }

  const existing    = getMemories();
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
