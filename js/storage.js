/**
 * storage.js
 * Handles all data persistence for Rewind.
 *
 * - Memory metadata (title, date, description, etc.) → LocalStorage
 * - Photo blobs (ArrayBuffer/base64) → IndexedDB
 */

'use strict';

/* ═══════════════════════ LocalStorage ═══════════════════════ */

const MEMORIES_KEY = 'rewind_memories';
const TRASH_KEY    = 'rewind_trash';
const SETTINGS_KEY = 'rewind_settings';

/** Return all saved memories. Always returns an array. */
function getMemories() {
  try {
    const raw = localStorage.getItem(MEMORIES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.error('[Rewind] Failed to load memories:', err);
    return [];
  }
}

/** Persist the full memories array. */
function saveMemories(memories) {
  try {
    localStorage.setItem(MEMORIES_KEY, JSON.stringify(memories));
  } catch (err) {
    console.error('[Rewind] Failed to save memories:', err);
    throw err;
  }
}

/** Return all trashed memories. Always returns an array. */
function getTrash() {
  try {
    const raw = localStorage.getItem(TRASH_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/** Persist the trash array. */
function saveTrash(trash) {
  try {
    localStorage.setItem(TRASH_KEY, JSON.stringify(trash));
  } catch (err) {
    console.error('[Rewind] Failed to save trash:', err);
    throw err;
  }
}

/** Return app settings object. */
function getSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

/** Persist settings. */
function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (err) {
    console.error('[Rewind] Failed to save settings:', err);
  }
}

/* ═══════════════════════ IndexedDB ═══════════════════════════ */

const DB_NAME    = 'RewindPhotoDB';
const DB_VERSION = 1;
const STORE_NAME = 'photos';

let _db = null;

/** Open (or reuse) the IndexedDB connection. Returns a Promise<IDBDatabase>. */
function openDB() {
  if (_db) return Promise.resolve(_db);

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        // keyPath is a string id we assign: `${memoryId}_${index}`
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };

    request.onsuccess = (event) => {
      _db = event.target.result;
      resolve(_db);
    };

    request.onerror = (event) => {
      console.error('[Rewind] IndexedDB open error:', event.target.error);
      reject(event.target.error);
    };
  });
}

/**
 * Save a photo to IndexedDB.
 * @param {string} id   - Unique key e.g. `memoryId_0`
 * @param {string} dataURL - base64 data URL of the image
 */
async function savePhoto(id, dataURL) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx    = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req   = store.put({ id, dataURL });
    req.onsuccess = () => resolve();
    req.onerror   = (e) => reject(e.target.error);
  });
}

/**
 * Retrieve a single photo by id.
 * @returns {Promise<string|null>} data URL or null
 */
async function getPhoto(id) {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx    = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req   = store.get(id);
      req.onsuccess = () => resolve(req.result ? req.result.dataURL : null);
      req.onerror   = (e) => reject(e.target.error);
    });
  } catch {
    return null;
  }
}

/**
 * Delete all photos whose id starts with a given prefix (e.g. a memoryId).
 * @param {string} prefix
 */
async function deletePhotosByPrefix(prefix) {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx    = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req   = store.openCursor();
      req.onsuccess = (event) => {
        const cursor = event.target.result;
        if (cursor) {
          if (String(cursor.key).startsWith(prefix)) {
            cursor.delete();
          }
          cursor.continue();
        } else {
          resolve();
        }
      };
      req.onerror = (e) => reject(e.target.error);
    });
  } catch (err) {
    console.error('[Rewind] deletePhotosByPrefix error:', err);
  }
}

/**
 * Retrieve all photos for a memory (by memoryId prefix).
 * Returns array of { id, dataURL } sorted by index.
 */
async function getPhotosByMemory(memoryId) {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx    = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req   = store.openCursor();
      const results = [];
      req.onsuccess = (event) => {
        const cursor = event.target.result;
        if (cursor) {
          if (String(cursor.key).startsWith(memoryId + '_')) {
            results.push(cursor.value);
          }
          cursor.continue();
        } else {
          // Sort by the numeric suffix
          results.sort((a, b) => {
            const ai = parseInt(a.id.split('_').pop(), 10);
            const bi = parseInt(b.id.split('_').pop(), 10);
            return ai - bi;
          });
          resolve(results);
        }
      };
      req.onerror = (e) => reject(e.target.error);
    });
  } catch {
    return [];
  }
}

/**
 * Retrieve ALL photos in the DB, grouped by memory.
 * Returns Map<memoryId, [{ id, dataURL }]>
 */
async function getAllPhotos() {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx    = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req   = store.getAll();
      req.onsuccess = () => {
        const map = new Map();
        for (const record of req.result) {
          // id format: `${memoryId}_${index}`
          const lastUnderscore = record.id.lastIndexOf('_');
          const memId = record.id.substring(0, lastUnderscore);
          if (!map.has(memId)) map.set(memId, []);
          map.get(memId).push(record);
        }
        // Sort each group by index
        for (const [, arr] of map) {
          arr.sort((a, b) => {
            const ai = parseInt(a.id.split('_').pop(), 10);
            const bi = parseInt(b.id.split('_').pop(), 10);
            return ai - bi;
          });
        }
        resolve(map);
      };
      req.onerror = (e) => reject(e.target.error);
    });
  } catch {
    return new Map();
  }
}

/** Delete every record in the photos store (used in "Clear All"). */
async function clearAllPhotos() {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx    = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req   = store.clear();
      req.onsuccess = () => resolve();
      req.onerror   = (e) => reject(e.target.error);
    });
  } catch (err) {
    console.error('[Rewind] clearAllPhotos error:', err);
  }
}

/**
 * Copy all photos whose id starts with `fromPrefix` to new keys starting with `toPrefix`.
 * Used when moving a memory into or out of the trash.
 * @param {string} fromPrefix
 * @param {string} toPrefix
 */
async function copyPhotosByPrefix(fromPrefix, toPrefix) {
  try {
    const db = await openDB();
    // Collect records first, then write them
    const records = await new Promise((resolve, reject) => {
      const tx    = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req   = store.openCursor();
      const found = [];
      req.onsuccess = (event) => {
        const cursor = event.target.result;
        if (cursor) {
          if (String(cursor.key).startsWith(fromPrefix + '_')) {
            found.push({ ...cursor.value });
          }
          cursor.continue();
        } else {
          resolve(found);
        }
      };
      req.onerror = (e) => reject(e.target.error);
    });

    // Write with new prefix
    const writeTx    = db.transaction(STORE_NAME, 'readwrite');
    const writeStore = writeTx.objectStore(STORE_NAME);
    for (const record of records) {
      const suffix = record.id.slice(fromPrefix.length); // e.g. '_0'
      writeStore.put({ id: toPrefix + suffix, dataURL: record.dataURL });
    }
    await new Promise((resolve, reject) => {
      writeTx.oncomplete = resolve;
      writeTx.onerror    = (e) => reject(e.target.error);
    });
  } catch (err) {
    console.error('[Rewind] copyPhotosByPrefix error:', err);
  }
}

/** Read a File object as a base64 data URL. */
function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload  = (e) => resolve(e.target.result);
    reader.onerror = ()  => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

// Expose API globally
window.RewindStorage = {
  getMemories,
  saveMemories,
  getTrash,
  saveTrash,
  getSettings,
  saveSettings,
  savePhoto,
  getPhoto,
  deletePhotosByPrefix,
  copyPhotosByPrefix,
  getPhotosByMemory,
  getAllPhotos,
  clearAllPhotos,
  readFileAsDataURL,
};
