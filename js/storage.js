// storage.js — All data persistence for Rewind.
// Memory metadata → LocalStorage. Photo blobs → IndexedDB.

'use strict';

/* ── LocalStorage keys ───────────────────────────────────────── */

const MEMORIES_KEY = 'rewind_memories';
const TRASH_KEY    = 'rewind_trash';
const SETTINGS_KEY = 'rewind_settings';

/** Returns the saved memories array, or [] on failure. */
function getMemories() {
  try {
    const raw = localStorage.getItem(MEMORIES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.error('[Rewind] Failed to load memories:', err);
    return [];
  }
}

/** Persists the full memories array. */
function saveMemories(memories) {
  try {
    localStorage.setItem(MEMORIES_KEY, JSON.stringify(memories));
  } catch (err) {
    console.error('[Rewind] Failed to save memories:', err);
    throw err;
  }
}

/** Returns the trashed memories array, or [] on failure. */
function getTrash() {
  try {
    const raw = localStorage.getItem(TRASH_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/** Persists the trash array. */
function saveTrash(trash) {
  try {
    localStorage.setItem(TRASH_KEY, JSON.stringify(trash));
  } catch (err) {
    console.error('[Rewind] Failed to save trash:', err);
    throw err;
  }
}

/** Returns the settings object, or {} on failure. */
function getSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

/** Persists the settings object. */
function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (err) {
    console.error('[Rewind] Failed to save settings:', err);
  }
}

/* ── IndexedDB ───────────────────────────────────────────────── */

const DB_NAME    = 'RewindPhotoDB';
const DB_VERSION = 1;
const STORE_NAME = 'photos';

let _db = null;

/** Opens (or reuses) the IndexedDB connection. Returns Promise<IDBDatabase>. */
function openDB() {
  if (_db) return Promise.resolve(_db);

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        // Photo keys follow the format `${memoryId}_${index}`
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
 * Saves a photo to IndexedDB.
 * @param {string} id      - Key, e.g. `memoryId_0`
 * @param {string} dataURL - Base64 data URL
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
 * Retrieves a single photo by id.
 * @returns {Promise<string|null>} Data URL, or null if not found.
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
 * Deletes all photos whose key starts with the given prefix.
 * @param {string} prefix - e.g. a memoryId or `trash_${memoryId}`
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
          if (String(cursor.key).startsWith(prefix)) cursor.delete();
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
 * Returns all photos for a memory, sorted by index.
 * @param {string} memoryId
 * @returns {Promise<{ id, dataURL }[]>}
 */
async function getPhotosByMemory(memoryId) {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx      = db.transaction(STORE_NAME, 'readonly');
      const store   = tx.objectStore(STORE_NAME);
      const req     = store.openCursor();
      const results = [];
      req.onsuccess = (event) => {
        const cursor = event.target.result;
        if (cursor) {
          if (String(cursor.key).startsWith(memoryId + '_')) results.push(cursor.value);
          cursor.continue();
        } else {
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
 * Returns all photos grouped by memory prefix.
 * Keys in the returned map follow the pattern used by each memory:
 * active photos use `memoryId`, trash photos use `trash_${memoryId}`.
 * @returns {Promise<Map<string, { id, dataURL }[]>>}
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
          // Strip the trailing `_index` to get the memory prefix
          const lastUnderscore = record.id.lastIndexOf('_');
          const memId = record.id.substring(0, lastUnderscore);
          if (!map.has(memId)) map.set(memId, []);
          map.get(memId).push(record);
        }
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

/** Deletes every record in the photos store. */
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
 * Copies all photos from one prefix to another.
 * Used to move photos between active and trash namespaces.
 * @param {string} fromPrefix
 * @param {string} toPrefix
 */
async function copyPhotosByPrefix(fromPrefix, toPrefix) {
  try {
    const db = await openDB();

    // Read matching records first, then write under the new prefix
    const records = await new Promise((resolve, reject) => {
      const tx    = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req   = store.openCursor();
      const found = [];
      req.onsuccess = (event) => {
        const cursor = event.target.result;
        if (cursor) {
          if (String(cursor.key).startsWith(fromPrefix + '_')) found.push({ ...cursor.value });
          cursor.continue();
        } else {
          resolve(found);
        }
      };
      req.onerror = (e) => reject(e.target.error);
    });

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

/** Reads a File as a base64 data URL. */
function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload  = (e) => resolve(e.target.result);
    reader.onerror = ()  => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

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
