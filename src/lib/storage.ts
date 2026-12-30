import type { Book, StoredFileRecord } from '../types/library';

export const STORAGE_KEYS = {
  theme: 'ml_theme',
  dailyGoal: 'ml_daily_goal_min',
  yearlyGoal: 'ml_yearly_book_goal',
  autoSyncDrive: 'ml_auto_sync_drive',
  autoCleanup: 'ml_auto_cleanup',
  fileLastAccess: 'ml_file_last_access',
  cityId: 'ml_city_id',
  cities: 'ml_cities_v1',
  customBooks: 'ml_custom_books',
  bookMetaMap: 'ml_book_meta_map',
  deletedBookIds: 'ml_deleted_book_ids',
  dismissedRecs: 'ml_dismissed_recs',
  wishlist: 'ml_wishlist',
  ideas: 'ml_ideas',
  categories: 'ml_categories',
  activeCategory: 'ml_active_category',
  inProgressIds: 'ml_in_progress_ids',
  siteHistory: 'ml_site_history_v1',
  abProgress: 'ml_ab_progress',
  abNotes: 'ml_ab_notes',
  abBookmarks: 'ml_ab_bookmarks',
  abBookmarkSnippets: 'ml_ab_bookmark_snippets',
  abDrawings: 'ml_ab_drawings',
  abPaper: 'ml_ab_paper',
  readerZoom: 'ml_reader_zoom',
  readerFontSize: 'ml_reader_font_size',
  readerFontFamily: 'ml_reader_font_family',
  readerLineHeight: 'ml_reader_line_height',
  readerWidth: 'ml_reader_width',
  markerColor: 'ml_marker_color',
  markerWidth: 'ml_marker_width',
} as const;

export function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function saveJSON(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn('Storage write failed:', err);
  }
}

export function getCityNow(timeZone?: string): Date {
  const now = new Date();
  if (!timeZone) return now;
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(now);
    const get = (type: string) => Number(parts.find(p => p.type === type)?.value ?? 0);
    const hour = get('hour') === 24 ? 0 : get('hour');
    return new Date(get('year'), get('month') - 1, get('day'), hour, get('minute'), get('second'));
  } catch {
    return now;
  }
}

export function formatUtcOffset(timeZone: string): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'shortOffset',
    });
    const tzPart = formatter.formatToParts(new Date()).find(p => p.type === 'timeZoneName')?.value;
    if (tzPart) return tzPart.replace('GMT', 'UTC');
  } catch {
    // ignore
  }
  return '';
}

export function formatCityTime(timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('ru-RU', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());
  } catch {
    return '--:--';
  }
}

export function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/* IndexedDB helpers for reader book files */
const FILE_DB_NAME = 'ml_files_db';
const FILE_STORE_NAME = 'books_files';

function openFilesDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error('IndexedDB недоступен'));
      return;
    }
    const req = indexedDB.open(FILE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(FILE_STORE_NAME)) {
        req.result.createObjectStore(FILE_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export type StoredFileMeta = Omit<StoredFileRecord, 'blob'>;

export const LAST_READER_FILE_KEY = '__last_reader_file__';

export function markFileAccessed(id: string): void {
  const map = loadJSON<Record<string, number>>(STORAGE_KEYS.fileLastAccess, {});
  map[id] = Date.now();
  saveJSON(STORAGE_KEYS.fileLastAccess, map);
}

export function forgetFileAccess(id: string): void {
  const map = loadJSON<Record<string, number>>(STORAGE_KEYS.fileLastAccess, {});
  if (id in map) {
    delete map[id];
    saveJSON(STORAGE_KEYS.fileLastAccess, map);
  }
}

export async function saveFileToDB(id: string, file: File): Promise<void> {
  try {
    const db = await openFilesDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(FILE_STORE_NAME, 'readwrite');
      tx.objectStore(FILE_STORE_NAME).put({
        id,
        name: file.name,
        type: file.type || '',
        size: file.size,
        blob: file,
        savedAt: Date.now(),
      } satisfies StoredFileRecord);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    markFileAccessed(id);
  } catch {
    // ignore storage errors
  }
}

export function exportNotesAndQuotes(format: 'md' | 'txt'): void {
  const ideas = loadJSON<{ text: string; bookTitle?: string; page?: number }[]>(STORAGE_KEYS.ideas, []);
  const notes = loadJSON<Record<string, string>>(STORAGE_KEYS.abNotes, {});
  const bookmarks = loadJSON<Record<string, boolean>>(STORAGE_KEYS.abBookmarks, {});
  const snippets = loadJSON<Record<string, string>>(STORAGE_KEYS.abBookmarkSnippets, {});

  const lines: string[] = [];
  const isMd = format === 'md';
  lines.push(isMd ? '# Arbor — Цитаты, заметки и закладки' : 'ARBOR — ЦИТАТЫ, ЗАМЕТКИ И ЗАКЛАДКИ');
  lines.push(
    isMd
      ? `_Экспортировано: ${new Date().toLocaleDateString('ru-RU')}_`
      : `Экспортировано: ${new Date().toLocaleDateString('ru-RU')}`
  );
  lines.push('');

  lines.push(isMd ? '## Идеи и цитаты' : '=== ИДЕИ И ЦИТАТЫ ===');
  if (ideas.length === 0) {
    lines.push('Пока нет записей.');
  } else {
    ideas.forEach(item => {
      const meta = [item.bookTitle, item.page ? `стр. ${item.page}` : ''].filter(Boolean).join(', ');
      if (isMd) {
        lines.push(`- ${item.text}${meta ? ` _(${meta})_` : ''}`);
      } else {
        lines.push(`• ${item.text}${meta ? ` (${meta})` : ''}`);
      }
    });
  }
  lines.push('');

  const noteEntries = Object.entries(notes).filter(([, val]) => (val || '').trim().length > 0);
  lines.push(isMd ? '## Заметки к страницам' : '=== ЗАМЕТКИ К СТРАНИЦАМ ===');
  if (noteEntries.length === 0) {
    lines.push('Пока нет заметок.');
  } else {
    noteEntries.sort(([a], [b]) => a.localeCompare(b)).forEach(([key, val]) => {
      const sep = key.lastIndexOf('::p');
      const book = sep >= 0 ? key.slice(0, sep) : key;
      const pagePart = sep >= 0 ? key.slice(sep + 3) : '0';
      const pageNum = Number(pagePart) + 1;
      const header = `${book} — стр. ${Number.isFinite(pageNum) && pageNum > 0 ? pageNum : 1}`;
      lines.push(isMd ? `### ${header}\n${val.trim()}\n` : `[${header}]\n${val.trim()}\n`);
    });
  }
  lines.push('');

  const bmKeys = Object.keys(bookmarks).filter(k => bookmarks[k]);
  lines.push(isMd ? '## Закладки' : '=== ЗАКЛАДКИ ===');
  if (bmKeys.length === 0) {
    lines.push('Пока нет закладок.');
  } else {
    bmKeys.sort().forEach(key => {
      const sep = key.lastIndexOf('::p');
      const book = sep >= 0 ? key.slice(0, sep) : key;
      const pagePart = sep >= 0 ? key.slice(sep + 3) : '0';
      const pageNum = Number(pagePart) + 1;
      const snip = (snippets[key] || '').trim();
      const label = `${book} — стр. ${Number.isFinite(pageNum) && pageNum > 0 ? pageNum : 1}`;
      lines.push(isMd ? `- **${label}**${snip ? `: «${snip}»` : ''}` : `• ${label}${snip ? `: «${snip}»` : ''}`);
    });
  }

  const blob = new Blob([lines.join('\n')], {
    type: isMd ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `arbor-notes-${new Date().toISOString().slice(0, 10)}.${format}`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function getFileFromDB(id: string): Promise<StoredFileRecord | null> {
  try {
    const db = await openFilesDB();
    const rec = await new Promise<StoredFileRecord | null>((resolve, reject) => {
      const req = db.transaction(FILE_STORE_NAME, 'readonly').objectStore(FILE_STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as StoredFileRecord) || null);
      req.onerror = () => reject(req.error);
    });
    if (rec) markFileAccessed(id);
    return rec;
  } catch {
    return null;
  }
}

export async function deleteFileFromDB(id: string): Promise<void> {
  try {
    const db = await openFilesDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(FILE_STORE_NAME, 'readwrite');
      tx.objectStore(FILE_STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    forgetFileAccess(id);
  } catch {
    // ignore storage errors
  }
}

export async function listFileMetaFromDB(): Promise<StoredFileMeta[]> {
  try {
    const db = await openFilesDB();
    return await new Promise<StoredFileMeta[]>((resolve, reject) => {
      const items: StoredFileMeta[] = [];
      const req = db.transaction(FILE_STORE_NAME, 'readonly').objectStore(FILE_STORE_NAME).openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          resolve(items);
          return;
        }
        const val = cursor.value as StoredFileRecord;
        items.push({
          id: val.id,
          name: val.name,
          type: val.type,
          size: Number(val.size) || (val.blob ? val.blob.size : 0),
          savedAt: Number(val.savedAt) || 0,
        });
        cursor.continue();
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function getLocalCacheSummary(): Promise<{ count: number; totalBytes: number }> {
  const metas = await listFileMetaFromDB();
  return {
    count: metas.length,
    totalBytes: metas.reduce((sum, m) => sum + (Number(m.size) || 0), 0),
  };
}

export async function cleanupLocalFileCache(
  books: Book[],
  opts?: {
    maxCachedBytes?: number;
    maxCachedCloudBooks?: number;
    evictFinished?: boolean;
    tempGraceMs?: number;
  }
): Promise<{ removedCount: number; freedBytes: number }> {
  const maxCachedBytes = opts?.maxCachedBytes ?? 100 * 1024 * 1024;
  const maxCachedCloudBooks = opts?.maxCachedCloudBooks ?? 12;
  const evictFinished = opts?.evictFinished ?? false;
  const tempGraceMs = opts?.tempGraceMs ?? 7 * 24 * 60 * 60 * 1000;

  const metas = await listFileMetaFromDB();
  const accessMap = loadJSON<Record<string, number>>(STORAGE_KEYS.fileLastAccess, {});
  const bookMap = new Map(books.map(b => [b.id, b]));
  const now = Date.now();

  const toDelete = new Map<string, number>();
  const keepCloudEntries: Array<{ id: string; size: number; lastAccess: number }> = [];
  let keptTotalBytes = 0;

  for (const meta of metas) {
    const lastAccess = Number(accessMap[meta.id]) || meta.savedAt || 0;
    const size = Number(meta.size) || 0;

    if (meta.id === LAST_READER_FILE_KEY) {
      if (now - lastAccess >= tempGraceMs) {
        toDelete.set(meta.id, size);
      } else {
        keptTotalBytes += size;
      }
      continue;
    }

    const book = bookMap.get(meta.id);
    // Delete orphans (deleted books or detached file entries)
    if (!book || (!book.fileName && !book.driveFileId)) {
      toDelete.set(meta.id, size);
      continue;
    }

    // Never evict local-only files that aren't backed up to Google Drive
    if (!book.driveFileId) {
      keptTotalBytes += size;
      continue;
    }

    // Never remove finished books automatically; only when explicitly requested
    const isFinished = (Number(book.progress) || 0) >= 100;
    if (isFinished) {
      if (evictFinished) {
        toDelete.set(meta.id, size);
      } else {
        keptTotalBytes += size;
      }
      continue;
    }

    keptTotalBytes += size;
    keepCloudEntries.push({ id: meta.id, size, lastAccess });
  }

  // LRU eviction for unfinished cloud-backed cached copies if still over cache budget
  if (keptTotalBytes > maxCachedBytes || keepCloudEntries.length > maxCachedCloudBooks) {
    keepCloudEntries.sort((a, b) => a.lastAccess - b.lastAccess);
    let remainingCount = keepCloudEntries.length;
    for (const entry of keepCloudEntries) {
      if (keptTotalBytes <= maxCachedBytes && remainingCount <= maxCachedCloudBooks) break;
      toDelete.set(entry.id, entry.size);
      keptTotalBytes -= entry.size;
      remainingCount -= 1;
    }
  }

  let removedCount = 0;
  let freedBytes = 0;
  for (const [id, size] of toDelete.entries()) {
    await deleteFileFromDB(id);
    removedCount += 1;
    freedBytes += size;
  }

  // Prune stale access map keys
  const existingIds = new Set(metas.map(m => m.id).filter(id => !toDelete.has(id)));
  const nextAccess: Record<string, number> = {};
  let accessChanged = false;
  for (const [id, ts] of Object.entries(accessMap)) {
    if (existingIds.has(id)) {
      nextAccess[id] = ts;
    } else {
      accessChanged = true;
    }
  }
  if (accessChanged) {
    saveJSON(STORAGE_KEYS.fileLastAccess, nextAccess);
  }

  return { removedCount, freedBytes };
}

export async function compressCoverImage(file: File, maxW = 280, maxH = 420): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Не удалось прочитать изображение'));
    reader.readAsDataURL(file);
  });
  return await new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const ratio = Math.min(maxW / Math.max(1, img.width), maxH / Math.max(1, img.height), 1);
      const w = Math.max(1, Math.round(img.width * ratio));
      const h = Math.max(1, Math.round(img.height * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Ошибка обработки изображения'));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => reject(new Error('Файл не является изображением'));
    img.src = dataUrl;
  });
}
