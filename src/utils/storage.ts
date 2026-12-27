import { PatternProject } from '../types';

const DB_NAME = 'stitchstudio_db';
const DB_VERSION = 1;
const STORE_NAME = 'projects';
const CURRENT_KEY = 'autosave_current';
const THEME_KEY = 'stitchstudio_theme';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveAutosaveProject(project: PatternProject): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(project, CURRENT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Fallback to localStorage for tiny projects if IndexedDB is unavailable
    try {
      const slim = { ...project, sourceImageDataUrl: null };
      localStorage.setItem(CURRENT_KEY, JSON.stringify(slim));
    } catch {
      // Silently ignore quota overflow
    }
  }
}

export async function loadAutosaveProject(): Promise<PatternProject | null> {
  try {
    const db = await openDB();
    const res = await new Promise<PatternProject | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(CURRENT_KEY);
      req.onsuccess = () => resolve((req.result as PatternProject) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (res && res.width && res.height && Array.isArray(res.fullStitches)) {
      return res;
    }
  } catch {
    // fallback
  }

  try {
    const raw = localStorage.getItem(CURRENT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PatternProject;
      if (parsed && parsed.width && parsed.height && Array.isArray(parsed.fullStitches)) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

export function saveThemePreference(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}

export function loadThemePreference(): 'light' | 'dark' {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
  } catch {
    // ignore
  }
  return 'dark';
}
