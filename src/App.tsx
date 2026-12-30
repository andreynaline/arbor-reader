import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  BookPlus,
  Check,
  ChevronDown,
  DatabaseBackup,
  Download,
  ExternalLink,
  Info,
  Loader2,
  Moon,
  Play,
  Plus,
  Search,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import type {
  Book,
  BookMetaOverride,
  CityItem,
  ExternalRecommendation,
  IdeaItem,
  PageName,
  WishlistItem,
} from './types/library';
import {
  DEFAULT_BOOKS,
  DEFAULT_CATEGORIES,
  DEFAULT_CITIES,
  DEFAULT_IDEAS,
  DEFAULT_WISHLIST,
} from './lib/defaults';
import { type User } from 'firebase/auth';
import {
  cleanupLocalFileCache,
  deleteFileFromDB,
  exportNotesAndQuotes,
  getFileFromDB,
  getLocalCacheSummary,
  loadJSON,
  saveFileToDB,
  saveJSON,
  STORAGE_KEYS,
  toDateKey,
} from './lib/storage';
import { fetchMultiCategoryRecommendations } from './lib/recommendations';
import {
  buildRoyalLibSearchUrl,
  clampDailyGoal,
  clampYearlyGoal,
  getRoyalLibGenreUrl,
} from './lib/libraryUtils';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './lib/firebase';
import {
  cleanupOrphanDriveFiles,
  createDriveSyncFile,
  deleteDriveBookFile,
  deleteDriveSyncFile,
  downloadBookFileFromDrive,
  downloadDriveSyncFile,
  DRIVE_SYNC_FILENAME,
  DriveAuthError,
  findDriveSyncFile,
  listDriveBookFiles,
  updateDriveSyncFile,
  uploadBookFileToDrive,
  type DriveCloudFileMeta,
  type DriveSyncPayload,
} from './lib/driveSync';
import { AccountButton } from './components/AccountButton';
import { BookCover } from './components/BookCover';
import { WeatherWidget } from './components/WeatherWidget';
import { ReadingTimeWidget } from './components/ReadingTimeWidget';
import { ReaderView } from './components/ReaderView';
import { OliveDivider, OliveEmptySprig } from './components/OliveMotifs';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import {
  AddBookModal,
  BackupModal,
  BookDetailModal,
  CloudFilesModal,
  InProgressModal,
  ManageLibraryModal,
} from './components/LibraryModals';

function hydrateBooks(): Book[] {
  const customBooks = loadJSON<Book[]>(STORAGE_KEYS.customBooks, []);
  const deletedIds = loadJSON<string[]>(STORAGE_KEYS.deletedBookIds, []);
  const metaMap = loadJSON<Record<string, BookMetaOverride>>(STORAGE_KEYS.bookMetaMap, {});

  const merged: Book[] = [...customBooks];
  DEFAULT_BOOKS.forEach(db => {
    if (!merged.some(b => b.id === db.id)) merged.push({ ...db });
  });

  return merged
    .filter(b => !deletedIds.includes(b.id))
    .map(b => {
      const m = metaMap[b.id];
      return m
        ? {
            ...b,
            title: m.title ?? b.title,
            author: m.author ?? b.author,
            desc: m.desc ?? b.desc,
            gradient: m.gradient ?? b.gradient,
            genre: m.genre ?? b.genre,
            rating: typeof m.rating === 'number' ? m.rating : b.rating,
            progress: typeof m.progress === 'number' ? m.progress : b.progress,
            totalPages: typeof m.totalPages === 'number' ? m.totalPages : b.totalPages,
            finishedAt: m.finishedAt === null ? undefined : (m.finishedAt ?? b.finishedAt),
            fileName: m.fileName === null ? undefined : (m.fileName ?? b.fileName),
            driveFileId: m.driveFileId === null ? undefined : (m.driveFileId ?? b.driveFileId),
            coverUrl: m.coverUrl === null ? undefined : (m.coverUrl ?? b.coverUrl),
          }
        : b;
    });
}

export default function App() {
  const [activePage, setActivePage] = useState<PageName>('home');
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    localStorage.getItem(STORAGE_KEYS.theme) === 'dark' ? 'dark' : 'light'
  );
  const [searchQuery, setSearchQuery] = useState('');

  // Cities state (supports custom user-added cities persisted in localStorage)
  const [cities, setCities] = useState<CityItem[]>(() => {
    const saved = loadJSON<CityItem[]>(STORAGE_KEYS.cities, []);
    return saved.length > 0 ? saved : DEFAULT_CITIES;
  });
  const [activeCityId, setActiveCityId] = useState<string>(
    () => localStorage.getItem(STORAGE_KEYS.cityId) || DEFAULT_CITIES[0].id
  );
  const activeCity = useMemo(
    () => cities.find(c => c.id === activeCityId) || cities[0] || DEFAULT_CITIES[0],
    [cities, activeCityId]
  );

  // Library state
  const [books, setBooks] = useState<Book[]>(() => hydrateBooks());
  const [categories, setCategories] = useState<string[]>(() => {
    const saved = loadJSON<string[]>(STORAGE_KEYS.categories, DEFAULT_CATEGORIES);
    return saved.length ? saved : DEFAULT_CATEGORIES;
  });
  const [activeCategory, setActiveCategory] = useState<string>(
    () => localStorage.getItem(STORAGE_KEYS.activeCategory) || 'Все книги'
  );
  const [inProgressIds, setInProgressIds] = useState<string[]>(() =>
    loadJSON<string[]>(
      STORAGE_KEYS.inProgressIds,
      hydrateBooks()
        .filter(b => b.progress > 0 && b.progress < 100)
        .map(b => b.id)
    )
  );
  const [dismissedRecs, setDismissedRecs] = useState<string[]>(() =>
    loadJSON<string[]>(STORAGE_KEYS.dismissedRecs, [])
  );
  const [wishlist, setWishlist] = useState<WishlistItem[]>(() =>
    loadJSON<WishlistItem[]>(STORAGE_KEYS.wishlist, DEFAULT_WISHLIST)
  );
  const [ideas, setIdeas] = useState<IdeaItem[]>(() =>
    loadJSON<IdeaItem[]>(STORAGE_KEYS.ideas, DEFAULT_IDEAS)
  );

  // Reading tracker state
  const [dailyGoalMin, setDailyGoalMin] = useState<number>(
    () => clampDailyGoal(localStorage.getItem(STORAGE_KEYS.dailyGoal) || '') ?? 30
  );
  const [yearlyBookGoal, setYearlyBookGoal] = useState<number>(
    () => clampYearlyGoal(localStorage.getItem(STORAGE_KEYS.yearlyGoal) || '') ?? 12
  );
  const [siteHistory, setSiteHistory] = useState<Record<string, number>>(() =>
    loadJSON<Record<string, number>>(STORAGE_KEYS.siteHistory, {})
  );
  const [shelfSort, setShelfSort] = useState<'default' | 'title' | 'author' | 'rating' | 'progress'>('default');

  // Inline form toggles
  const [wishlistFormOpen, setWishlistFormOpen] = useState(false);
  const [wishlistDraft, setWishlistDraft] = useState('');
  const [ideaFormOpen, setIdeaFormOpen] = useState(false);
  const [ideaDraft, setIdeaDraft] = useState('');
  const [ideaBookId, setIdeaBookId] = useState('');
  const [externalRecs, setExternalRecs] = useState<ExternalRecommendation[]>([]);
  const [externalLoading, setExternalLoading] = useState(false);
  const [externalError, setExternalError] = useState('');
  const [externalSeed, setExternalSeed] = useState(0);

  // Modals
  const [backupOpen, setBackupOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [addBookOpen, setAddBookOpen] = useState(false);
  const [addBookInitialTitle, setAddBookInitialTitle] = useState('');
  const [inProgressOpen, setInProgressOpen] = useState(false);
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const selectedBook = useMemo(
    () => (selectedBookId ? books.find(b => b.id === selectedBookId) ?? null : null),
    [books, selectedBookId]
  );

  // Idle tracking ref for reading time (pause after 2 min of inactivity)
  const lastActivityRef = useRef<number>(Date.now());
  const handleUserActivity = useCallback(() => {
    lastActivityRef.current = Date.now();
  }, []);

  // Book opening request for ReaderView
  const [readerRequest, setReaderRequest] = useState<{
    bookId: string;
    title: string;
    author: string;
    genre: string;
    desc: string;
    seq: number;
  } | null>(null);

  // Personal Google Drive Auth & Sync state (zero Firestore load)
  const [user, setUser] = useState<User | null>(null);
  const [hasDriveToken, setHasDriveToken] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [driveSyncing, setDriveSyncing] = useState(false);
  const [syncError, setSyncError] = useState('');
  const [driveFileId, setDriveFileId] = useState<string | null>(null);
  const [driveLastModified, setDriveLastModified] = useState<string | null>(null);
  const [driveConfirm, setDriveConfirm] = useState<'overwrite' | 'delete' | null>(null);
  const [cloudBusyBookId, setCloudBusyBookId] = useState<string | null>(null);
  const [driveDeleteBookTarget, setDriveDeleteBookTarget] = useState<{
    bookId: string;
    fileName: string;
    driveFileId: string;
  } | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [autoSyncEnabled, setAutoSyncEnabled] = useState<boolean>(
    () => localStorage.getItem(STORAGE_KEYS.autoSyncDrive) !== 'false'
  );
  const [autoCleanupEnabled, setAutoCleanupEnabled] = useState<boolean>(
    () => localStorage.getItem(STORAGE_KEYS.autoCleanup) !== 'false'
  );
  const autoCleanupRef = useRef(autoCleanupEnabled);
  autoCleanupRef.current = autoCleanupEnabled;
  const lastDriveSweepRef = useRef(0);
  const [localCacheStats, setLocalCacheStats] = useState<{ count: number; totalBytes: number }>({
    count: 0,
    totalBytes: 0,
  });
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [cleanupNotice, setCleanupNotice] = useState('');
  const [readerSyncVersion, setReaderSyncVersion] = useState(0);
  const suppressDirtyRef = useRef(true);
  const dirtyVersionRef = useRef(0);
  const autoSavingRef = useRef(false);
  const hasUnsavedRef = useRef(false);
  hasUnsavedRef.current = hasUnsavedChanges;
  const driveFileIdRef = useRef<string | null>(null);
  driveFileIdRef.current = driveFileId;
  const [cloudFilesOpen, setCloudFilesOpen] = useState(false);
  const [cloudFiles, setCloudFiles] = useState<DriveCloudFileMeta[]>([]);
  const [cloudFilesLoading, setCloudFilesLoading] = useState(false);
  const [cloudFilesError, setCloudFilesError] = useState('');
  const [driveDeleteCloudFileTarget, setDriveDeleteCloudFileTarget] = useState<DriveCloudFileMeta | null>(null);

  const latestStateRef = useRef({
    books,
    categories,
    activeCategory,
    inProgressIds,
    dismissedRecs,
    dailyGoalMin,
    yearlyBookGoal,
    theme,
    activeCityId,
    wishlist,
    ideas,
    siteHistory,
    cities,
  });
  latestStateRef.current = {
    books,
    categories,
    activeCategory,
    inProgressIds,
    dismissedRecs,
    dailyGoalMin,
    yearlyBookGoal,
    theme,
    activeCityId,
    wishlist,
    ideas,
    siteHistory,
    cities,
  };

  const buildDrivePayload = useCallback((): DriveSyncPayload => {
    const st = latestStateRef.current;
    const deletedBookIds = loadJSON<string[]>(STORAGE_KEYS.deletedBookIds, []);
    // Do not include local-only IndexedDB fileName metadata in Drive JSON
    const cleanBooks: Book[] = st.books.map(b => {
      const copy: Book = {
        id: b.id,
        title: b.title,
        author: b.author,
        genre: b.genre,
        rating: b.rating,
        progress: b.progress,
        gradient: b.gradient,
        desc: b.desc,
      };
      if (typeof b.totalPages === 'number') copy.totalPages = b.totalPages;
      if (b.finishedAt) copy.finishedAt = b.finishedAt;
      if (b.coverUrl) copy.coverUrl = b.coverUrl;
      if (b.driveFileId) {
        copy.driveFileId = b.driveFileId;
        if (b.fileName) copy.fileName = b.fileName;
      }
      return copy;
    });
    return {
      version: 1,
      updatedAt: new Date().toISOString(),
      activeCategory: st.activeCategory,
      categories: st.categories,
      inProgressIds: st.inProgressIds,
      dismissedRecs: st.dismissedRecs,
      dailyGoalMin: st.dailyGoalMin,
      yearlyBookGoal: st.yearlyBookGoal,
      theme: st.theme,
      activeCityId: st.activeCityId,
      books: cleanBooks,
      deletedBookIds,
      wishlist: st.wishlist,
      ideas: st.ideas,
      siteHistory: st.siteHistory,
      cities: st.cities,
      reader: {
        abProgress: loadJSON<Record<string, { page: number; total: number; pct: number }>>(
          STORAGE_KEYS.abProgress,
          {}
        ),
        abNotes: loadJSON<Record<string, string>>(STORAGE_KEYS.abNotes, {}),
        abBookmarks: loadJSON<Record<string, boolean>>(STORAGE_KEYS.abBookmarks, {}),
        abBookmarkSnippets: loadJSON<Record<string, string>>(STORAGE_KEYS.abBookmarkSnippets, {}),
        abDrawings: loadJSON<Record<string, unknown>>(STORAGE_KEYS.abDrawings, {}),
        abPaper: localStorage.getItem(STORAGE_KEYS.abPaper) || undefined,
      },
    };
  }, []);

  const applyDrivePayload = useCallback((payload: DriveSyncPayload) => {
    if (!payload || typeof payload !== 'object') return;
    const localMeta = loadJSON<Record<string, BookMetaOverride>>(STORAGE_KEYS.bookMetaMap, {});
    const deletedIds = Array.isArray(payload.deletedBookIds) ? payload.deletedBookIds : [];
    const incomingBooks = Array.isArray(payload.books) ? payload.books : [];

    const mergedBooks: Book[] = incomingBooks.map(b => {
      const nextDriveId = b.driveFileId ?? localMeta[b.id]?.driveFileId;
      return {
        ...b,
        fileName: b.driveFileId
          ? (b.fileName ?? localMeta[b.id]?.fileName)
          : (localMeta[b.id]?.fileName ?? b.fileName),
        ...(nextDriveId ? { driveFileId: nextDriveId } : {}),
      };
    });
    DEFAULT_BOOKS.forEach(db => {
      if (!deletedIds.includes(db.id) && !mergedBooks.some(b => b.id === db.id)) {
        const lm = localMeta[db.id];
        mergedBooks.push({
          ...db,
          fileName: lm?.fileName ?? db.fileName,
          ...(lm?.driveFileId ? { driveFileId: lm.driveFileId } : {}),
        });
      }
    });

    const nextCategories =
      Array.isArray(payload.categories) && payload.categories.length > 0
        ? payload.categories
        : DEFAULT_CATEGORIES;
    const nextActiveCategory =
      payload.activeCategory === 'Все книги' || nextCategories.includes(payload.activeCategory)
        ? payload.activeCategory
        : 'Все книги';
    const nextCities =
      Array.isArray(payload.cities) && payload.cities.length > 0
        ? payload.cities
        : DEFAULT_CITIES;
    const nextActiveCityId = nextCities.some(c => c.id === payload.activeCityId)
      ? payload.activeCityId
      : nextCities[0].id;
    const nextWishlist = Array.isArray(payload.wishlist) ? payload.wishlist : [];
    const nextIdeas = Array.isArray(payload.ideas) ? payload.ideas : [];
    const nextHistory =
      payload.siteHistory && typeof payload.siteHistory === 'object' ? payload.siteHistory : {};
    const nextInProgress = Array.isArray(payload.inProgressIds) ? payload.inProgressIds : [];
    const nextDismissed = Array.isArray(payload.dismissedRecs) ? payload.dismissedRecs : [];
    const nextGoal = typeof payload.dailyGoalMin === 'number' ? payload.dailyGoalMin : 30;
    const nextYearlyGoal =
      typeof payload.yearlyBookGoal === 'number' && payload.yearlyBookGoal > 0
        ? payload.yearlyBookGoal
        : 12;
    const nextTheme: 'light' | 'dark' = payload.theme === 'dark' ? 'dark' : 'light';

    saveJSON(
      STORAGE_KEYS.customBooks,
      mergedBooks.filter(b => !DEFAULT_BOOKS.some(d => d.id === b.id))
    );
    saveJSON(STORAGE_KEYS.deletedBookIds, deletedIds);
    const nextMetaMap: Record<string, BookMetaOverride> = {};
    mergedBooks.forEach(b => {
      nextMetaMap[b.id] = {
        title: b.title,
        author: b.author,
        desc: b.desc,
        gradient: b.gradient,
        genre: b.genre,
        rating: b.rating,
        progress: b.progress,
        ...(typeof b.totalPages === 'number' ? { totalPages: b.totalPages } : {}),
        ...(b.finishedAt ? { finishedAt: b.finishedAt } : {}),
        ...(b.coverUrl ? { coverUrl: b.coverUrl } : {}),
        ...(b.fileName ? { fileName: b.fileName } : {}),
        ...(b.driveFileId ? { driveFileId: b.driveFileId } : {}),
      };
    });
    saveJSON(STORAGE_KEYS.bookMetaMap, nextMetaMap);
    saveJSON(STORAGE_KEYS.categories, nextCategories);
    localStorage.setItem(STORAGE_KEYS.activeCategory, nextActiveCategory);
    saveJSON(STORAGE_KEYS.inProgressIds, nextInProgress);
    saveJSON(STORAGE_KEYS.dismissedRecs, nextDismissed);
    localStorage.setItem(STORAGE_KEYS.dailyGoal, String(nextGoal));
    localStorage.setItem(STORAGE_KEYS.yearlyGoal, String(nextYearlyGoal));
    localStorage.setItem(STORAGE_KEYS.theme, nextTheme);
    saveJSON(STORAGE_KEYS.cities, nextCities);
    localStorage.setItem(STORAGE_KEYS.cityId, nextActiveCityId);
    saveJSON(STORAGE_KEYS.wishlist, nextWishlist);
    saveJSON(STORAGE_KEYS.ideas, nextIdeas);
    saveJSON(STORAGE_KEYS.siteHistory, nextHistory);

    if (payload.reader && typeof payload.reader === 'object') {
      if (payload.reader.abProgress) saveJSON(STORAGE_KEYS.abProgress, payload.reader.abProgress);
      if (payload.reader.abNotes) saveJSON(STORAGE_KEYS.abNotes, payload.reader.abNotes);
      if (payload.reader.abBookmarks) saveJSON(STORAGE_KEYS.abBookmarks, payload.reader.abBookmarks);
      if (payload.reader.abBookmarkSnippets) {
        saveJSON(STORAGE_KEYS.abBookmarkSnippets, payload.reader.abBookmarkSnippets);
      }
      if (payload.reader.abDrawings) saveJSON(STORAGE_KEYS.abDrawings, payload.reader.abDrawings);
      if (payload.reader.abPaper) localStorage.setItem(STORAGE_KEYS.abPaper, payload.reader.abPaper);
      setReaderSyncVersion(v => v + 1);
    }

    suppressDirtyRef.current = true;
    setBooks(mergedBooks);
    setCategories(nextCategories);
    setActiveCategory(nextActiveCategory);
    setInProgressIds(nextInProgress);
    setDismissedRecs(nextDismissed);
    setDailyGoalMin(nextGoal);
    setYearlyBookGoal(nextYearlyGoal);
    setTheme(nextTheme);
    setCities(nextCities);
    setActiveCityId(nextActiveCityId);
    setWishlist(nextWishlist);
    setIdeas(nextIdeas);
    setSiteHistory(nextHistory);
    setHasUnsavedChanges(false);
    latestStateRef.current = { ...latestStateRef.current, books: mergedBooks };
    return mergedBooks;
  }, []);

  const handleDriveErr = useCallback((error: unknown) => {
    if (error instanceof DriveAuthError) {
      clearAccessToken();
      setHasDriveToken(false);
      setSyncError(error.message);
      return;
    }
    setSyncError(error instanceof Error ? error.message : 'Ошибка работы с Google Диском');
  }, []);

  const connectAndSyncDrive = useCallback(
    async (accessToken: string) => {
      setDriveSyncing(true);
      setSyncError('');
      try {
        let syncedBooks: Book[] = latestStateRef.current.books;
        const existing = await findDriveSyncFile(accessToken);
        if (!existing) {
          const created = await createDriveSyncFile(accessToken, buildDrivePayload());
          setDriveFileId(created.id);
          setDriveLastModified(created.modifiedTime || new Date().toISOString());
          setHasUnsavedChanges(false);
        } else {
          setDriveFileId(existing.id);
          setDriveLastModified(existing.modifiedTime || null);
          const data = await downloadDriveSyncFile(accessToken, existing.id);
          const applied = applyDrivePayload(data);
          if (applied) syncedBooks = applied;
        }
        if (autoCleanupRef.current) {
          const now = Date.now();
          if (now - lastDriveSweepRef.current >= 10 * 60 * 1000) {
            lastDriveSweepRef.current = now;
            void cleanupOrphanDriveFiles(accessToken, syncedBooks, {
              graceMs: 10 * 60 * 1000,
            }).catch(() => {});
          }
          void cleanupLocalFileCache(syncedBooks)
            .then(() => getLocalCacheSummary().then(setLocalCacheStats))
            .catch(() => {});
        }
      } catch (err) {
        handleDriveErr(err);
      } finally {
        setDriveSyncing(false);
      }
    },
    [applyDrivePayload, buildDrivePayload, handleDriveErr]
  );

  // Track unsaved local changes whenever Drive is connected
  useEffect(() => {
    if (suppressDirtyRef.current) {
      suppressDirtyRef.current = false;
      return;
    }
    if (hasDriveToken) {
      dirtyVersionRef.current += 1;
      setHasUnsavedChanges(true);
    }
  }, [
    books,
    categories,
    inProgressIds,
    dismissedRecs,
    wishlist,
    ideas,
    dailyGoalMin,
    yearlyBookGoal,
    cities,
    hasDriveToken,
  ]);

  const handleReaderDataChange = useCallback(() => {
    if (getAccessToken()) {
      dirtyVersionRef.current += 1;
      setHasUnsavedChanges(true);
    }
  }, []);

  const handleToggleAutoSync = useCallback((enabled: boolean) => {
    setAutoSyncEnabled(enabled);
    localStorage.setItem(STORAGE_KEYS.autoSyncDrive, enabled ? 'true' : 'false');
  }, []);

  const handleToggleAutoCleanup = useCallback((enabled: boolean) => {
    setAutoCleanupEnabled(enabled);
    localStorage.setItem(STORAGE_KEYS.autoCleanup, enabled ? 'true' : 'false');
  }, []);

  // Gentle local cache cleanup shortly after startup
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (autoCleanupRef.current) {
        void cleanupLocalFileCache(latestStateRef.current.books)
          .then(() => getLocalCacheSummary().then(setLocalCacheStats))
          .catch(() => {});
      } else {
        void getLocalCacheSummary().then(setLocalCacheStats).catch(() => {});
      }
    }, 2500);
    return () => window.clearTimeout(t);
  }, []);

  const loadCloudFiles = useCallback(async () => {
    void getLocalCacheSummary().then(setLocalCacheStats).catch(() => {});
    const token = getAccessToken();
    if (!token) {
      setHasDriveToken(false);
      setCloudFilesError('Подключите Google Диск заново.');
      return;
    }
    setCloudFilesLoading(true);
    setCloudFilesError('');
    try {
      const files = await listDriveBookFiles(token);
      setCloudFiles(files);
    } catch (err) {
      handleDriveErr(err);
      setCloudFilesError(err instanceof Error ? err.message : 'Не удалось загрузить список файлов');
    } finally {
      setCloudFilesLoading(false);
    }
  }, [handleDriveErr]);

  const handleCleanupNow = useCallback(async () => {
    setCleanupBusy(true);
    setCleanupNotice('');
    setCloudFilesError('');
    let totalRemoved = 0;
    let totalFreed = 0;
    try {
      const localRes = await cleanupLocalFileCache(latestStateRef.current.books, {
        evictFinished: false,
        tempGraceMs: 24 * 60 * 60 * 1000,
      });
      totalRemoved += localRes.removedCount;
      totalFreed += localRes.freedBytes;

      const token = getAccessToken();
      if (token) {
        const driveRes = await cleanupOrphanDriveFiles(token, latestStateRef.current.books, {
          graceMs: 0,
        });
        totalRemoved += driveRes.removedIds.length;
        totalFreed += driveRes.freedBytes;
        const freshFiles = await listDriveBookFiles(token);
        setCloudFiles(freshFiles);
      }

      const freshStats = await getLocalCacheSummary();
      setLocalCacheStats(freshStats);

      if (totalRemoved === 0) {
        setCleanupNotice('Лишних файлов и кэша нет.');
      } else {
        const sizeLabel =
          totalFreed >= 1024 * 1024
            ? `${(totalFreed / (1024 * 1024)).toFixed(1)} МБ`
            : `${Math.max(1, Math.round(totalFreed / 1024))} КБ`;
        setCleanupNotice(`Очищено: ${totalRemoved} файл. (${sizeLabel})`);
      }
    } catch (err) {
      handleDriveErr(err);
      setCloudFilesError(err instanceof Error ? err.message : 'Ошибка очистки');
    } finally {
      setCleanupBusy(false);
    }
  }, [handleDriveErr]);

  const executeDeleteCloudFileFromManager = useCallback(async () => {
    const target = driveDeleteCloudFileTarget;
    if (!target) return;
    setDriveDeleteCloudFileTarget(null);
    const token = getAccessToken();
    if (!token) {
      setHasDriveToken(false);
      setCloudFilesError('Подключите Google Диск заново.');
      return;
    }
    setCloudFilesLoading(true);
    setCloudFilesError('');
    try {
      await deleteDriveBookFile(token, target.id);
      setCloudFiles(prev => prev.filter(f => f.id !== target.id));
      // Detach driveFileId from any book referencing the deleted file
      const linked = latestStateRef.current.books.filter(b => b.driveFileId === target.id);
      if (linked.length) {
        const metaMap = loadJSON<Record<string, BookMetaOverride>>(STORAGE_KEYS.bookMetaMap, {});
        linked.forEach(lb => {
          metaMap[lb.id] = { ...(metaMap[lb.id] || {}), driveFileId: null };
        });
        saveJSON(STORAGE_KEYS.bookMetaMap, metaMap);
        setBooks(prev =>
          prev.map(b => (b.driveFileId === target.id ? { ...b, driveFileId: undefined } : b))
        );
      }
    } catch (err) {
      handleDriveErr(err);
      setCloudFilesError(err instanceof Error ? err.message : 'Ошибка удаления файла');
    } finally {
      setCloudFilesLoading(false);
    }
  }, [driveDeleteCloudFileTarget, handleDriveErr]);

  // Subscribe to Firebase Auth state (token stays strictly in memory)
  useEffect(() => {
    return initAuth((nextUser, token) => {
      setUser(nextUser);
      setHasDriveToken(Boolean(token));
      setAuthReady(true);
      if (!nextUser) {
        setDriveFileId(null);
        setDriveLastModified(null);
      }
    });
  }, []);

  const handleSignIn = async () => {
    setSyncError('');
    try {
      const { user: signedInUser, accessToken } = await googleSignIn();
      setUser(signedInUser);
      setHasDriveToken(true);
      await connectAndSyncDrive(accessToken);
    } catch (err) {
      handleDriveErr(err);
    }
  };

  const handleSignOut = async () => {
    setSyncError('');
    setHasDriveToken(false);
    setDriveFileId(null);
    setDriveLastModified(null);
    await logout();
  };

  const executeSaveToDrive = useCallback(async () => {
    if (autoSavingRef.current) return;
    const token = getAccessToken();
    if (!token) {
      setHasDriveToken(false);
      setSyncError('Подключите Google Диск заново.');
      return;
    }
    const savingVersion = dirtyVersionRef.current;
    autoSavingRef.current = true;
    setDriveSyncing(true);
    setSyncError('');
    try {
      const payload = buildDrivePayload();
      const targetId = driveFileIdRef.current || (await findDriveSyncFile(token))?.id || null;
      const meta = targetId
        ? await updateDriveSyncFile(token, targetId, payload)
        : await createDriveSyncFile(token, payload);
      setDriveFileId(meta.id);
      driveFileIdRef.current = meta.id;
      setDriveLastModified(meta.modifiedTime || payload.updatedAt);
      if (dirtyVersionRef.current === savingVersion) {
        setHasUnsavedChanges(false);
      }
      if (autoCleanupRef.current) {
        const now = Date.now();
        if (now - lastDriveSweepRef.current >= 10 * 60 * 1000) {
          lastDriveSweepRef.current = now;
          void cleanupOrphanDriveFiles(token, latestStateRef.current.books, {
            graceMs: 10 * 60 * 1000,
          }).catch(() => {});
        }
      }
    } catch (err) {
      handleDriveErr(err);
    } finally {
      autoSavingRef.current = false;
      setDriveSyncing(false);
    }
  }, [buildDrivePayload, handleDriveErr]);

  // Debounced background auto-save to Google Drive (3s after last edit)
  useEffect(() => {
    if (!autoSyncEnabled || !hasDriveToken || !hasUnsavedChanges || driveSyncing) return;
    const t = window.setTimeout(() => {
      if (getAccessToken() && hasUnsavedRef.current && !autoSavingRef.current) {
        void executeSaveToDrive();
      }
    }, 3000);
    return () => window.clearTimeout(t);
  }, [autoSyncEnabled, hasDriveToken, hasUnsavedChanges, driveSyncing, executeSaveToDrive]);

  // Flush pending changes immediately when switching tabs / minimizing / locking screen
  useEffect(() => {
    const onVisibility = () => {
      if (
        document.visibilityState === 'hidden' &&
        autoSyncEnabled &&
        hasUnsavedRef.current &&
        getAccessToken() &&
        !autoSavingRef.current
      ) {
        void executeSaveToDrive();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [autoSyncEnabled, executeSaveToDrive]);

  const handleRequestSaveToDrive = async () => {
    const token = getAccessToken();
    if (!token) {
      setHasDriveToken(false);
      setSyncError('Подключите Google Диск заново.');
      return;
    }
    if (driveFileId && !autoSyncEnabled) {
      // Explicit confirmation before manually overwriting when auto-sync is disabled
      setDriveConfirm('overwrite');
    } else {
      await executeSaveToDrive();
    }
  };

  const handleLoadFromDrive = async () => {
    const token = getAccessToken();
    if (!token) {
      setHasDriveToken(false);
      setSyncError('Подключите Google Диск заново.');
      return;
    }
    setDriveSyncing(true);
    setSyncError('');
    try {
      const existing = driveFileId
        ? { id: driveFileId, name: DRIVE_SYNC_FILENAME, modifiedTime: driveLastModified || undefined }
        : await findDriveSyncFile(token);
      if (!existing) {
        setDriveFileId(null);
        setSyncError('Файл резервной копии на Диске не найден.');
        return;
      }
      setDriveFileId(existing.id);
      setDriveLastModified(existing.modifiedTime || null);
      const data = await downloadDriveSyncFile(token, existing.id);
      applyDrivePayload(data);
    } catch (err) {
      handleDriveErr(err);
    } finally {
      setDriveSyncing(false);
    }
  };

  const executeDeleteFromDrive = async () => {
    const token = getAccessToken();
    if (!token || !driveFileId) return;
    setDriveSyncing(true);
    setSyncError('');
    try {
      await deleteDriveSyncFile(token, driveFileId);
      setDriveFileId(null);
      setDriveLastModified(null);
    } catch (err) {
      handleDriveErr(err);
    } finally {
      setDriveSyncing(false);
    }
  };

  // Sync theme attribute on <html>
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem(STORAGE_KEYS.theme, theme);
  }, [theme]);

  // Listen to global activity while inside Reader to prevent idle timer drift
  useEffect(() => {
    if (activePage !== 'library') return;
    lastActivityRef.current = Date.now();
    const mark = () => {
      lastActivityRef.current = Date.now();
    };
    window.addEventListener('pointerdown', mark, { passive: true });
    window.addEventListener('keydown', mark, { passive: true });
    window.addEventListener('wheel', mark, { passive: true });
    window.addEventListener('touchstart', mark, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', mark);
      window.removeEventListener('keydown', mark);
      window.removeEventListener('wheel', mark);
      window.removeEventListener('touchstart', mark);
    };
  }, [activePage]);

  // Track reading seconds ONLY while on Reader page and tab is visible, pausing after 2 min idle.
  // Accumulates delta in a ref and flushes every 15s (and on hide/exit) to avoid re-rendering App every second.
  const pendingReadSecRef = useRef(0);
  const flushReadingTime = useCallback(() => {
    const secs = Math.floor(pendingReadSecRef.current);
    if (secs <= 0) return;
    pendingReadSecRef.current -= secs;
    const key = toDateKey(new Date());
    setSiteHistory(prev => {
      const next = { ...prev, [key]: (Number(prev[key]) || 0) + secs };
      saveJSON(STORAGE_KEYS.siteHistory, next);
      return next;
    });
  }, []);

  useEffect(() => {
    if (activePage !== 'library') return;
    const IDLE_LIMIT_MS = 120_000;
    const TICK_MS = 15_000;
    let lastTick = Date.now();
    lastActivityRef.current = lastTick;
    let timerId: number | null = null;

    const tick = () => {
      const now = Date.now();
      const elapsedSec = Math.min(20, Math.round((now - lastTick) / 1000));
      lastTick = now;
      if (document.hidden) return;
      if (now - lastActivityRef.current >= IDLE_LIMIT_MS) return;
      if (elapsedSec > 0) {
        pendingReadSecRef.current += elapsedSec;
        if (pendingReadSecRef.current >= 15) {
          flushReadingTime();
        }
      }
    };

    const startTimer = () => {
      if (timerId !== null || document.hidden) return;
      lastTick = Date.now();
      timerId = window.setInterval(tick, TICK_MS);
    };

    const stopTimer = () => {
      if (timerId !== null) {
        window.clearInterval(timerId);
        timerId = null;
      }
    };

    const onVis = () => {
      if (document.hidden) {
        stopTimer();
        flushReadingTime();
      } else {
        lastActivityRef.current = Date.now();
        startTimer();
      }
    };

    startTimer();
    document.addEventListener('visibilitychange', onVis);

    return () => {
      stopTimer();
      document.removeEventListener('visibilitychange', onVis);
      flushReadingTime();
    };
  }, [activePage, flushReadingTime]);

  // Lightweight global icon-tap spring feedback (zero timers, zero React re-renders, zero idle CPU)
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const onPointerClick = (ev: MouseEvent) => {
      const target = ev.target as Element | null;
      const control = target?.closest('button:not(:disabled), a');
      if (!control) return;
      const svg = control.querySelector(':scope > svg:not(.animate-spin)');
      if (!svg) return;
      svg.classList.remove('icon-tap-anim');
      void (svg as SVGElement).getBoundingClientRect();
      svg.classList.add('icon-tap-anim');
      svg.addEventListener(
        'animationend',
        () => svg.classList.remove('icon-tap-anim'),
        { once: true }
      );
    };
    document.addEventListener('click', onPointerClick, { passive: true });
    return () => document.removeEventListener('click', onPointerClick);
  }, []);

  // Global Escape handler for library modals
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setBackupOpen(false);
        setManageOpen(false);
        setAddBookOpen(false);
        setInProgressOpen(false);
        setSelectedBookId(null);
        setDriveConfirm(null);
        setDriveDeleteBookTarget(null);
        setCloudFilesOpen(false);
        setDriveDeleteCloudFileTarget(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /* City handlers */
  const handleSelectCity = (cityId: string) => {
    setActiveCityId(cityId);
    localStorage.setItem(STORAGE_KEYS.cityId, cityId);
  };

  const handleAddCity = (city: CityItem) => {
    setCities(prev => {
      const next = [city, ...prev];
      saveJSON(STORAGE_KEYS.cities, next);
      return next;
    });
    setActiveCityId(city.id);
    localStorage.setItem(STORAGE_KEYS.cityId, city.id);
  };

  const handleRemoveCity = (cityId: string) => {
    setCities(prev => {
      if (prev.length <= 1) return prev;
      const next = prev.filter(c => c.id !== cityId);
      saveJSON(STORAGE_KEYS.cities, next);
      if (activeCityId === cityId) {
        setActiveCityId(next[0].id);
        localStorage.setItem(STORAGE_KEYS.cityId, next[0].id);
      }
      return next;
    });
  };

  /* Book & Category handlers */
  const updateBookMeta = useCallback((bookId: string, patch: BookMetaOverride) => {
    const map = loadJSON<Record<string, BookMetaOverride>>(STORAGE_KEYS.bookMetaMap, {});
    const existing = map[bookId] || {};
    const nextPatch: BookMetaOverride = { ...patch };

    if (typeof patch.progress === 'number') {
      if (patch.progress >= 100 && patch.finishedAt === undefined && !existing.finishedAt) {
        nextPatch.finishedAt = new Date().toISOString();
      } else if (patch.progress < 100 && patch.finishedAt === undefined) {
        nextPatch.finishedAt = null;
      }
    }

    setBooks(prev =>
      prev.map(b => {
        if (b.id !== bookId) return b;
        return {
          ...b,
          title: nextPatch.title ?? b.title,
          author: nextPatch.author ?? b.author,
          desc: nextPatch.desc ?? b.desc,
          gradient: nextPatch.gradient ?? b.gradient,
          genre: nextPatch.genre ?? b.genre,
          rating: typeof nextPatch.rating === 'number' ? nextPatch.rating : b.rating,
          progress: typeof nextPatch.progress === 'number' ? nextPatch.progress : b.progress,
          totalPages: typeof nextPatch.totalPages === 'number' ? nextPatch.totalPages : b.totalPages,
          finishedAt: nextPatch.finishedAt === null ? undefined : (nextPatch.finishedAt ?? b.finishedAt),
          fileName: nextPatch.fileName === null ? undefined : (nextPatch.fileName ?? b.fileName),
          driveFileId: nextPatch.driveFileId === null ? undefined : (nextPatch.driveFileId ?? b.driveFileId),
          coverUrl: nextPatch.coverUrl === null ? undefined : (nextPatch.coverUrl ?? b.coverUrl),
        };
      })
    );

    const custom = loadJSON<Book[]>(STORAGE_KEYS.customBooks, []);
    if (custom.some(c => c.id === bookId)) {
      saveJSON(
        STORAGE_KEYS.customBooks,
        custom.map(c =>
          c.id === bookId
            ? {
                ...c,
                title: nextPatch.title ?? c.title,
                author: nextPatch.author ?? c.author,
                desc: nextPatch.desc ?? c.desc,
                gradient: nextPatch.gradient ?? c.gradient,
                genre: nextPatch.genre ?? c.genre,
                rating: typeof nextPatch.rating === 'number' ? nextPatch.rating : c.rating,
                progress: typeof nextPatch.progress === 'number' ? nextPatch.progress : c.progress,
                totalPages: typeof nextPatch.totalPages === 'number' ? nextPatch.totalPages : c.totalPages,
                finishedAt: nextPatch.finishedAt === null ? undefined : (nextPatch.finishedAt ?? c.finishedAt),
                fileName: nextPatch.fileName === null ? undefined : (nextPatch.fileName ?? c.fileName),
                driveFileId: nextPatch.driveFileId === null ? undefined : (nextPatch.driveFileId ?? c.driveFileId),
                coverUrl: nextPatch.coverUrl === null ? undefined : (nextPatch.coverUrl ?? c.coverUrl),
              }
            : c
        )
      );
    }

    map[bookId] = { ...existing, ...nextPatch };
    saveJSON(STORAGE_KEYS.bookMetaMap, map);
  }, []);

  const handleOpenBook = (book: Book) => {
    if (book.progress < 100) {
      setInProgressIds(prev => {
        const next = [book.id, ...prev.filter(id => id !== book.id)];
        saveJSON(STORAGE_KEYS.inProgressIds, next);
        return next;
      });
    }
    setReaderRequest(prev => ({
      bookId: book.id,
      title: book.title,
      author: book.author,
      genre: book.genre,
      desc: book.desc,
      seq: (prev?.seq ?? 0) + 1,
    }));
    setActivePage('library');
  };

  const handleAddBook = (book: Book, file?: File) => {
    setBooks(prev => [book, ...prev]);
    const custom = loadJSON<Book[]>(STORAGE_KEYS.customBooks, []);
    saveJSON(STORAGE_KEYS.customBooks, [book, ...custom]);
    if (file) {
      void getLocalCacheSummary().then(setLocalCacheStats).catch(() => {});
      if (getAccessToken()) {
        void uploadBlobToDriveForBook(book.id, file, file.name).catch(() => {});
      }
    }
  };

  const handleDeleteBook = (bookId: string) => {
    const targetBook = latestStateRef.current.books.find(b => b.id === bookId);
    setBooks(prev => prev.filter(b => b.id !== bookId));
    const custom = loadJSON<Book[]>(STORAGE_KEYS.customBooks, []).filter(b => b.id !== bookId);
    saveJSON(STORAGE_KEYS.customBooks, custom);
    const metaMap = loadJSON<Record<string, BookMetaOverride>>(STORAGE_KEYS.bookMetaMap, {});
    if (bookId in metaMap) {
      delete metaMap[bookId];
      saveJSON(STORAGE_KEYS.bookMetaMap, metaMap);
    }
    const deleted = loadJSON<string[]>(STORAGE_KEYS.deletedBookIds, []);
    if (!deleted.includes(bookId)) saveJSON(STORAGE_KEYS.deletedBookIds, [...deleted, bookId]);
    setInProgressIds(prev => {
      const next = prev.filter(id => id !== bookId);
      saveJSON(STORAGE_KEYS.inProgressIds, next);
      return next;
    });
    if (selectedBookId === bookId) setSelectedBookId(null);
    // Clean up local cached file immediately
    void deleteFileFromDB(bookId)
      .then(() => getLocalCacheSummary().then(setLocalCacheStats))
      .catch(() => {});
    // When auto-cleanup is enabled, remove the orphaned Drive file too
    if (autoCleanupRef.current && targetBook?.driveFileId) {
      const token = getAccessToken();
      if (token) {
        void deleteDriveBookFile(token, targetBook.driveFileId).catch(() => {});
      }
    }
  };

  const handleToggleFinished = useCallback(
    (book: Book) => {
      const isDone = (Number(book.progress) || 0) >= 100;
      if (isDone) {
        updateBookMeta(book.id, { progress: 0, finishedAt: null });
      } else {
        updateBookMeta(book.id, { progress: 100, finishedAt: new Date().toISOString() });
        setInProgressIds(prev => {
          const next = prev.filter(id => id !== book.id);
          saveJSON(STORAGE_KEYS.inProgressIds, next);
          return next;
        });
      }
    },
    [updateBookMeta]
  );

  const uploadBlobToDriveForBook = useCallback(
    async (bookId: string, blob: Blob, fileName: string) => {
      const token = getAccessToken();
      if (!token) {
        setHasDriveToken(false);
        throw new Error('Подключите Google Диск в меню аккаунта');
      }
      setCloudBusyBookId(bookId);
      setSyncError('');
      const previousDriveFileId = latestStateRef.current.books.find(b => b.id === bookId)?.driveFileId;
      try {
        const meta = await uploadBookFileToDrive(token, bookId, blob, fileName);
        updateBookMeta(bookId, { fileName, driveFileId: meta.id });
        // Remove superseded Drive copy automatically when replacing a book file
        if (autoCleanupRef.current && previousDriveFileId && previousDriveFileId !== meta.id) {
          void deleteDriveBookFile(token, previousDriveFileId).catch(() => {});
        }
      } catch (err) {
        handleDriveErr(err);
        throw err;
      } finally {
        setCloudBusyBookId(prev => (prev === bookId ? null : prev));
      }
    },
    [handleDriveErr, updateBookMeta]
  );

  const handleAttachBookFile = useCallback(
    async (book: Book, file: File) => {
      await saveFileToDB(book.id, file);
      updateBookMeta(book.id, { fileName: file.name });
      if (getAccessToken()) {
        await uploadBlobToDriveForBook(book.id, file, file.name);
      }
    },
    [updateBookMeta, uploadBlobToDriveForBook]
  );

  const handleUploadLocalFileToDrive = useCallback(
    async (book: Book) => {
      const rec = await getFileFromDB(book.id);
      if (!rec || !rec.blob) {
        throw new Error('Локальный файл не найден на этом устройстве');
      }
      await uploadBlobToDriveForBook(book.id, rec.blob, rec.name || book.fileName || 'book');
    },
    [uploadBlobToDriveForBook]
  );

  const handleDownloadFileFromDrive = useCallback(
    async (book: Book) => {
      const token = getAccessToken();
      if (!token) {
        setHasDriveToken(false);
        throw new Error('Подключите Google Диск в меню аккаунта');
      }
      if (!book.driveFileId) {
        throw new Error('Файл не загружен на Google Диск');
      }
      setCloudBusyBookId(book.id);
      setSyncError('');
      try {
        const blob = await downloadBookFileFromDrive(token, book.driveFileId);
        const fileName = book.fileName || 'book';
        const file = new File([blob], fileName, { type: blob.type || 'application/octet-stream' });
        await saveFileToDB(book.id, file);
      } catch (err) {
        handleDriveErr(err);
        throw err;
      } finally {
        setCloudBusyBookId(prev => (prev === book.id ? null : prev));
      }
    },
    [handleDriveErr]
  );

  const handleRequestCloudFile = useCallback(
    async (bookId: string): Promise<{ blob: Blob; name: string } | null> => {
      const book = latestStateRef.current.books.find(b => b.id === bookId);
      if (!book?.driveFileId) return null;
      const token = getAccessToken();
      if (!token) return null;
      setCloudBusyBookId(bookId);
      try {
        const blob = await downloadBookFileFromDrive(token, book.driveFileId);
        const name = book.fileName || 'book';
        const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
        await saveFileToDB(bookId, file);
        return { blob, name };
      } catch (err) {
        handleDriveErr(err);
        return null;
      } finally {
        setCloudBusyBookId(prev => (prev === bookId ? null : prev));
      }
    },
    [handleDriveErr]
  );

  const handleDetachBookFile = useCallback(
    async (book: Book) => {
      await deleteFileFromDB(book.id);
      if (book.driveFileId && getAccessToken()) {
        // Require explicit confirmation before deleting the cloud copy from Google Drive
        setDriveDeleteBookTarget({
          bookId: book.id,
          fileName: book.fileName || 'файл книги',
          driveFileId: book.driveFileId,
        });
        return;
      }
      updateBookMeta(book.id, { fileName: null, driveFileId: null });
    },
    [updateBookMeta]
  );

  const executeDeleteDriveBookFile = useCallback(async () => {
    const target = driveDeleteBookTarget;
    if (!target) return;
    setDriveDeleteBookTarget(null);
    const token = getAccessToken();
    if (!token) {
      setHasDriveToken(false);
      setSyncError('Подключите Google Диск заново.');
      return;
    }
    setCloudBusyBookId(target.bookId);
    setSyncError('');
    try {
      await deleteDriveBookFile(token, target.driveFileId);
      updateBookMeta(target.bookId, { fileName: null, driveFileId: null });
    } catch (err) {
      handleDriveErr(err);
    } finally {
      setCloudBusyBookId(prev => (prev === target.bookId ? null : prev));
    }
  }, [driveDeleteBookTarget, handleDriveErr, updateBookMeta]);

  const handleAttachFileToBook = useCallback(
    (bookId: string, fileName: string, file?: File) => {
      updateBookMeta(bookId, { fileName });
      if (file && getAccessToken()) {
        void uploadBlobToDriveForBook(bookId, file, fileName).catch(() => {});
      }
    },
    [updateBookMeta, uploadBlobToDriveForBook]
  );

  const handleSelectCategory = (cat: string) => {
    setActiveCategory(cat);
    localStorage.setItem(STORAGE_KEYS.activeCategory, cat);
  };

  const handleAddCategory = (cat: string) => {
    if (!categories.includes(cat)) {
      const next = [...categories, cat];
      setCategories(next);
      saveJSON(STORAGE_KEYS.categories, next);
    }
    handleSelectCategory(cat);
  };

  const handleDeleteCategory = (cat: string) => {
    if (categories.length <= 1) return;
    const next = categories.filter(c => c !== cat);
    const fallbackGenre = next[0];
    setCategories(next);
    saveJSON(STORAGE_KEYS.categories, next);
    // Reassign books that belonged to the deleted category so they never disappear
    const affectedIds = latestStateRef.current.books.filter(b => b.genre === cat).map(b => b.id);
    if (affectedIds.length > 0) {
      setBooks(prev => prev.map(b => (b.genre === cat ? { ...b, genre: fallbackGenre } : b)));
      const custom = loadJSON<Book[]>(STORAGE_KEYS.customBooks, []);
      if (custom.some(c => c.genre === cat)) {
        saveJSON(
          STORAGE_KEYS.customBooks,
          custom.map(c => (c.genre === cat ? { ...c, genre: fallbackGenre } : c))
        );
      }
      const metaMap = loadJSON<Record<string, BookMetaOverride>>(STORAGE_KEYS.bookMetaMap, {});
      affectedIds.forEach(id => {
        metaMap[id] = { ...(metaMap[id] || {}), genre: fallbackGenre };
      });
      saveJSON(STORAGE_KEYS.bookMetaMap, metaMap);
    }
    if (activeCategory === cat) handleSelectCategory(fallbackGenre);
  };

  const handleToggleInProgress = (bookId: string) => {
    setInProgressIds(prev => {
      const next = prev.includes(bookId) ? prev.filter(id => id !== bookId) : [bookId, ...prev];
      saveJSON(STORAGE_KEYS.inProgressIds, next);
      return next;
    });
  };

  /* Wishlist & Ideas handlers */
  const handleAddWishlist = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (wishlist.some(w => w.text.toLowerCase() === trimmed.toLowerCase())) return;
    const item: WishlistItem = { id: `w_${Date.now()}`, text: trimmed, done: false };
    setWishlist(prev => {
      const next = [item, ...prev];
      saveJSON(STORAGE_KEYS.wishlist, next);
      return next;
    });
  };

  const handleToggleWishlistDone = (id: string) => {
    setWishlist(prev => {
      const next = prev.map(w => (w.id === id ? { ...w, done: !w.done } : w));
      saveJSON(STORAGE_KEYS.wishlist, next);
      return next;
    });
  };

  const handleDeleteWishlist = (id: string) => {
    setWishlist(prev => {
      const next = prev.filter(w => w.id !== id);
      saveJSON(STORAGE_KEYS.wishlist, next);
      return next;
    });
  };

  const handleAddIdea = useCallback(
    (text: string, meta?: { bookId?: string; bookTitle?: string; page?: number }) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const newItem: IdeaItem = {
        id: `i_${Date.now()}`,
        text: trimmed,
        ...(meta?.bookId ? { bookId: meta.bookId } : {}),
        ...(meta?.bookTitle ? { bookTitle: meta.bookTitle } : {}),
        ...(typeof meta?.page === 'number' ? { page: meta.page } : {}),
      };
      setIdeas(prev => {
        const next = [newItem, ...prev];
        saveJSON(STORAGE_KEYS.ideas, next);
        return next;
      });
    },
    []
  );

  const handleDeleteIdea = (id: string) => {
    setIdeas(prev => {
      const next = prev.filter(i => i.id !== id);
      saveJSON(STORAGE_KEYS.ideas, next);
      return next;
    });
  };

  const handleUpdateBookProgress = useCallback(
    (bookId: string, pct: number, totalPages?: number) => {
      const patch: BookMetaOverride = { progress: pct };
      if (typeof totalPages === 'number' && totalPages > 0) patch.totalPages = totalPages;
      updateBookMeta(bookId, patch);
      if (pct >= 100) {
        setInProgressIds(prev => {
          const next = prev.filter(id => id !== bookId);
          saveJSON(STORAGE_KEYS.inProgressIds, next);
          return next;
        });
      }
    },
    [updateBookMeta]
  );

  const handleChangeDailyGoal = (mins: number) => {
    const safe = clampDailyGoal(mins);
    if (safe === null) return;
    setDailyGoalMin(safe);
    localStorage.setItem(STORAGE_KEYS.dailyGoal, String(safe));
  };

  const handleChangeYearlyGoal = (count: number) => {
    const safe = clampYearlyGoal(count);
    if (safe === null) return;
    setYearlyBookGoal(safe);
    localStorage.setItem(STORAGE_KEYS.yearlyGoal, String(safe));
  };

  // Filtered lists
  const q = searchQuery.trim().toLowerCase();
  const inProgressBooks = useMemo(
    () =>
      inProgressIds
        .map(id => books.find(b => b.id === id))
        .filter((b): b is Book => Boolean(b))
        .filter(b => (Number(b.progress) || 0) < 100),
    [inProgressIds, books]
  );
  const categoryBooks = useMemo(
    () =>
      books
        .filter(
          b =>
            (!q || b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q)) &&
            (activeCategory === 'Все книги' || b.genre === activeCategory)
        )
        .sort((a, b) => {
          if (shelfSort === 'title') return a.title.localeCompare(b.title, 'ru');
          if (shelfSort === 'author') return a.author.localeCompare(b.author, 'ru');
          if (shelfSort === 'rating') return (b.rating || 0) - (a.rating || 0);
          if (shelfSort === 'progress') return (Number(b.progress) || 0) - (Number(a.progress) || 0);
          return 0;
        }),
    [books, q, activeCategory, shelfSort]
  );

  // Combine all library categories + any book genres so new categories always appear in recommendations
  const allRecGenres = useMemo(() => {
    const set = new Set<string>();
    categories.forEach(c => {
      const t = c.trim();
      if (t && t !== 'Все книги') set.add(t);
    });
    books.forEach(b => {
      const t = (b.genre || '').trim();
      if (t && t !== 'Все книги') set.add(t);
    });
    return set.size > 0 ? Array.from(set) : [DEFAULT_CATEGORIES[0]];
  }, [categories, books]);

  const recGenresKey = useMemo(() => [...allRecGenres].sort().join('|'), [allRecGenres]);
  const externalAbortRef = useRef<AbortController | null>(null);
  const externalLoadedKeyRef = useRef<string>('');

  const loadExternalRecs = useCallback(
    async (seedOverride?: number, genresOverride?: string[]) => {
      externalAbortRef.current?.abort();
      const ctrl = new AbortController();
      externalAbortRef.current = ctrl;
      const seed = seedOverride ?? externalSeed;
      const targetGenres = genresOverride ?? allRecGenres;
      setExternalLoading(true);
      setExternalError('');
      try {
        const exclude = new Set(latestStateRef.current.books.map(b => b.title.toLowerCase()));
        const items = await fetchMultiCategoryRecommendations(targetGenres, exclude, seed, ctrl.signal);
        if (!ctrl.signal.aborted) {
          externalLoadedKeyRef.current = `${[...targetGenres].sort().join('|')}::${seed}`;
          setExternalRecs(items);
        }
      } catch {
        if (!ctrl.signal.aborted) {
          setExternalError('Не удалось загрузить подборку книг');
        }
      } finally {
        if (!ctrl.signal.aborted) {
          setExternalLoading(false);
        }
      }
    },
    [allRecGenres, externalSeed]
  );

  // Auto-load recommendations reliably (safe under React 19 StrictMode remounts)
  useEffect(() => {
    const fullKey = `${recGenresKey}::${externalSeed}`;
    if (externalLoadedKeyRef.current === fullKey && externalRecs.length > 0) return;
    void loadExternalRecs(externalSeed, allRecGenres);
    return () => {
      externalAbortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recGenresKey, externalSeed]);

  const handleAddExternalToLibrary = (rec: ExternalRecommendation) => {
    const newBook: Book = {
      id: `b_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      title: rec.title,
      author: rec.author,
      genre: categories.includes(rec.genre) ? rec.genre : categories[0],
      rating: 4,
      progress: 0,
      desc: rec.desc,
      gradient: rec.gradient,
      ...(rec.coverUrl ? { coverUrl: rec.coverUrl } : {}),
    };
    handleAddBook(newBook);
    setExternalRecs(prev => prev.filter(item => item.id !== rec.id));
  };

  const filteredWishlist = useMemo(
    () => (q ? wishlist.filter(w => w.text.toLowerCase().includes(q)) : wishlist),
    [wishlist, q]
  );
  const filteredIdeas = useMemo(
    () =>
      q
        ? ideas.filter(
            i =>
              i.text.toLowerCase().includes(q) ||
              (i.bookTitle || '').toLowerCase().includes(q)
          )
        : ideas,
    [ideas, q]
  );

  return (
    <div className="min-h-screen px-3 sm:px-5 lg:px-7 pt-3 sm:pt-4 pb-8 sm:pb-10">
      <div className="max-w-[1380px] mx-auto">
        {/* Topbar: clean non-overlapping rows on phones/tablets, crisp single row on desktop */}
        <header className="app-topbar flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 lg:gap-5 pb-3 sm:pb-3.5 lg:pb-4 mb-4 lg:mb-5 border-b border-[var(--border)]">
          {/* Mobile/Tablet Row 1: Brand + Nav left, Theme + Account right (zero collision even at 768px) */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between lg:justify-start gap-2 sm:gap-5 lg:gap-6 min-w-0">
            <div className="flex items-center justify-between gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setActivePage('home')}
                className="olive-brand-trigger inline-flex items-center gap-2.5 bg-transparent border-0 p-0 cursor-pointer whitespace-nowrap shrink-0"
                aria-label="Arbor — на главную"
              >
                <img
                  src="/logo-96.png"
                  alt="Arbor"
                  className="olive-brand-mark w-8 h-8 sm:w-[34px] sm:h-[34px] rounded-[9px] shadow-xs border border-[var(--border)] shrink-0 object-cover"
                />
                <span className="font-serif-book text-[20px] sm:text-[22px] font-bold tracking-[-0.02em] text-[var(--text)]">
                  Arbor
                </span>
              </button>

              {/* Mobile quick theme & account cluster */}
              <div className="flex sm:hidden items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setTheme(t => (t === 'dark' ? 'light' : 'dark'))}
                  className="smooth-press w-9 h-9 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)] inline-flex items-center justify-center cursor-pointer shrink-0"
                  title="Переключить тему"
                  aria-label="Переключить тему"
                >
                  {theme === 'dark' ? <Sun key="sun-m" className="w-4 h-4 icon-spin-pop" /> : <Moon key="moon-m" className="w-4 h-4 icon-spin-pop" />}
                </button>
                <AccountButton
                  user={user}
                  hasDriveToken={hasDriveToken}
                  authReady={authReady}
                  syncing={driveSyncing}
                  syncError={syncError}
                  lastModified={driveLastModified}
                  hasRemoteFile={Boolean(driveFileId)}
                  hasUnsavedChanges={hasUnsavedChanges}
                  autoSyncEnabled={autoSyncEnabled}
                  onToggleAutoSync={handleToggleAutoSync}
                  autoCleanupEnabled={autoCleanupEnabled}
                  onToggleAutoCleanup={handleToggleAutoCleanup}
                  onSignIn={handleSignIn}
                  onSignOut={handleSignOut}
                  onSaveToDrive={handleRequestSaveToDrive}
                  onLoadFromDrive={handleLoadFromDrive}
                  onDeleteFromDrive={async () => setDriveConfirm('delete')}
                  onOpenCloudFiles={() => {
                    setCleanupNotice('');
                    setCloudFilesOpen(true);
                    void loadCloudFiles();
                  }}
                />
              </div>
            </div>

            <nav className="flex items-center gap-5 sm:gap-4" aria-label="Навигация">
              <button
                type="button"
                onClick={() => setActivePage('home')}
                className={`py-1 text-[13.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 border-b-2 bg-transparent ${
                  activePage === 'home'
                    ? 'border-[var(--accent)] text-[var(--text)]'
                    : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                Главная
              </button>
              <button
                type="button"
                onClick={() => setActivePage('library')}
                className={`py-1 text-[13.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 border-b-2 bg-transparent ${
                  activePage === 'library'
                    ? 'border-[var(--accent)] text-[var(--text)]'
                    : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                Читалка
              </button>
            </nav>

            {/* Tablet-only Row 1 right cluster (theme + account) */}
            <div className="hidden sm:flex lg:hidden items-center gap-1.5 shrink-0 ml-auto">
              <button
                type="button"
                onClick={() => setTheme(t => (t === 'dark' ? 'light' : 'dark'))}
                className="w-9 h-9 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-subtle)] inline-flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                title="Переключить тему"
                aria-label="Переключить тему"
              >
                {theme === 'dark' ? <Sun key="sun-t" className="w-4 h-4 icon-spin-pop" /> : <Moon key="moon-t" className="w-4 h-4 icon-spin-pop" />}
              </button>
              <AccountButton
                user={user}
                hasDriveToken={hasDriveToken}
                authReady={authReady}
                syncing={driveSyncing}
                syncError={syncError}
                lastModified={driveLastModified}
                hasRemoteFile={Boolean(driveFileId)}
                hasUnsavedChanges={hasUnsavedChanges}
                autoSyncEnabled={autoSyncEnabled}
                onToggleAutoSync={handleToggleAutoSync}
                autoCleanupEnabled={autoCleanupEnabled}
                onToggleAutoCleanup={handleToggleAutoCleanup}
                onSignIn={handleSignIn}
                onSignOut={handleSignOut}
                onSaveToDrive={handleRequestSaveToDrive}
                onLoadFromDrive={handleLoadFromDrive}
                onDeleteFromDrive={async () => setDriveConfirm('delete')}
                onOpenCloudFiles={() => {
                  setCleanupNotice('');
                  setCloudFilesOpen(true);
                  void loadCloudFiles();
                }}
              />
            </div>
          </div>

          <div className="flex items-center gap-2 flex-1 lg:justify-end min-w-0">
            <div className="relative flex-1 lg:max-w-[270px] min-w-0">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Поиск книг, цитат..."
                className="lib-input w-full pl-9 pr-3 py-1.5 h-9"
              />
            </div>

            <WeatherWidget
              cities={cities}
              activeCity={activeCity}
              onSelectCity={handleSelectCity}
              onAddCity={handleAddCity}
              onRemoveCity={handleRemoveCity}
            />

            <PWAInstallButton />

            <button
              type="button"
              onClick={() => setBackupOpen(true)}
              className="w-9 h-9 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-subtle)] inline-flex items-center justify-center cursor-pointer shrink-0 transition-colors"
              title="Резервная копия и экспорт"
              aria-label="Резервная копия и экспорт"
            >
              <DatabaseBackup className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setTheme(t => (t === 'dark' ? 'light' : 'dark'))}
              className="hidden lg:inline-flex w-9 h-9 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-subtle)] items-center justify-center cursor-pointer shrink-0 transition-colors"
              title="Переключить тему"
              aria-label="Переключить тему"
            >
              {theme === 'dark' ? <Sun key="sun-d" className="w-4 h-4 icon-spin-pop" /> : <Moon key="moon-d" className="w-4 h-4 icon-spin-pop" />}
            </button>

            <div className="hidden lg:block shrink-0">
              <AccountButton
                user={user}
                hasDriveToken={hasDriveToken}
                authReady={authReady}
                syncing={driveSyncing}
                syncError={syncError}
                lastModified={driveLastModified}
                hasRemoteFile={Boolean(driveFileId)}
                hasUnsavedChanges={hasUnsavedChanges}
                autoSyncEnabled={autoSyncEnabled}
                onToggleAutoSync={handleToggleAutoSync}
                autoCleanupEnabled={autoCleanupEnabled}
                onToggleAutoCleanup={handleToggleAutoCleanup}
                onSignIn={handleSignIn}
                onSignOut={handleSignOut}
                onSaveToDrive={handleRequestSaveToDrive}
                onLoadFromDrive={handleLoadFromDrive}
                onDeleteFromDrive={async () => setDriveConfirm('delete')}
                onOpenCloudFiles={() => {
                  setCleanupNotice('');
                  setCloudFilesOpen(true);
                  void loadCloudFiles();
                }}
              />
            </div>
          </div>
        </header>

        {/* Home Dashboard */}
        {activePage === 'home' ? (
          <main className="flex flex-col gap-4 lg:gap-5 animate-page-enter">
            {/* 1. В процессе — Full-Width Spotlight Card */}
            <section className="lib-card p-4 sm:p-5 flex flex-col max-h-[360px]">
              <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
                <h2 className="font-serif-book text-[16px] font-bold tracking-[-0.01em] text-[var(--text)] m-0 inline-flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-[var(--text-muted)]" strokeWidth={1.75} />
                  В процессе
                  {inProgressBooks.length > 0 && (
                    <span className="font-sans text-[11.5px] font-medium text-[var(--text-muted)] tabular-nums">
                      {inProgressBooks.length}
                    </span>
                  )}
                </h2>
                <button
                  type="button"
                  onClick={() => setInProgressOpen(true)}
                  className="lib-btn-subtle px-2.5 py-1 rounded-[9px] text-[11.5px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  + Выбрать
                </button>
              </div>

              {inProgressBooks.length === 0 ? (
                <div className="py-8 flex flex-col items-center justify-center gap-2 text-[12.5px] text-[var(--text-muted)] text-center">
                  <OliveEmptySprig className="w-12 h-8" />
                  <span>Нажмите «+ Выбрать», чтобы начать чтение</span>
                </div>
              ) : (
                <div className="flex flex-col flex-1 min-h-0">
                  {/* Spotlight: first (most recently opened) book stays anchored at top */}
                  {(() => {
                    const lead = inProgressBooks[0];
                    const pct = Math.min(100, Number(lead.progress) || 0);
                    const isDone = pct >= 100;
                    return (
                      <div className="flex items-start gap-3.5 sm:gap-5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleOpenBook(lead)}
                          className="bg-transparent border-0 p-0 cursor-pointer transition-transform duration-200 hover:-translate-y-1 shrink-0"
                          aria-label={`Продолжить «${lead.title}»`}
                        >
                          <BookCover
                            title={lead.title}
                            author={lead.author}
                            gradient={lead.gradient}
                            coverUrl={lead.coverUrl}
                            size="sm"
                            hasFile={Boolean(lead.fileName)}
                            fileName={lead.fileName}
                            titleLines={4}
                          />
                        </button>
                        <div className="flex-1 min-w-0 flex flex-col justify-between min-h-[116px]">
                          <div>
                            <div className="text-[11px] font-medium text-[var(--text-muted)] mb-1 truncate">
                              {lead.genre}
                              <span className="mx-1.5" aria-hidden="true">·</span>
                              <span className="tabular-nums">{pct}% прочитано</span>
                            </div>
                            <h3
                              onClick={() => handleOpenBook(lead)}
                              className="font-serif-book text-[16px] sm:text-[18px] font-bold text-[var(--text)] m-0 leading-snug line-clamp-2 cursor-pointer hover:text-[var(--accent)] transition-colors"
                            >
                              {lead.title}
                            </h3>
                            <div className="text-[12px] sm:text-[12.5px] text-[var(--text-muted)] mt-0.5 truncate">
                              {lead.author}
                            </div>
                          </div>

                          <div className="mt-2.5 flex flex-col gap-2">
                            <div className="h-1.5 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                              <div
                                className="h-full rounded-full transition-[width] duration-300"
                                style={{
                                  width: `${pct}%`,
                                  background: isDone ? 'var(--success)' : 'var(--accent)',
                                }}
                              />
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleOpenBook(lead)}
                                className="px-3.5 sm:px-4 py-1.5 rounded-[9px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                              >
                                <Play className="w-3 h-3 fill-current" />
                                {isDone ? 'Перечитать' : 'Продолжить'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedBookId(lead.id)}
                                className="lib-btn-subtle px-2.5 sm:px-3 py-1.5 rounded-[9px] text-[12px] font-semibold cursor-pointer whitespace-nowrap"
                              >
                                О книге
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Remaining in-progress books scroll cleanly inside the card */}
                  {inProgressBooks.length > 1 && (
                    <div className="mt-3 pt-1 border-t border-[var(--border)] flex-1 min-h-0 flex flex-col divide-y divide-[var(--border)] overflow-y-auto overscroll-contain pr-1">
                      {inProgressBooks.slice(1).map(b => {
                        const pct = Math.min(100, Number(b.progress) || 0);
                        const isDone = pct >= 100;
                        return (
                          <div
                            key={b.id}
                            onClick={() => handleOpenBook(b)}
                            className="group flex items-center gap-3 py-2 cursor-pointer transition-colors shrink-0"
                          >
                            <BookCover
                              title={b.title}
                              author={b.author}
                              gradient={b.gradient}
                              coverUrl={b.coverUrl}
                              size="xs"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="text-[12.5px] sm:text-[13px] font-semibold text-[var(--text)] group-hover:text-[var(--accent)] transition-colors truncate">
                                {b.title}
                              </div>
                              <div className="flex items-center gap-2 mt-0.5">
                                <span className="text-[11px] text-[var(--text-muted)] truncate max-w-[200px]">
                                  {b.author}
                                </span>
                                <div className="flex-1 max-w-[140px] h-1 rounded-full bg-[var(--surface-subtle)] overflow-hidden hidden sm:block">
                                  <div
                                    className="h-full rounded-full"
                                    style={{
                                      width: `${pct}%`,
                                      background: isDone ? 'var(--success)' : 'var(--accent)',
                                    }}
                                  />
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                setSelectedBookId(b.id);
                              }}
                              className="w-7 h-7 rounded-[8px] inline-flex items-center justify-center text-[var(--text-muted)] opacity-70 sm:opacity-55 sm:group-hover:opacity-100 hover:text-[var(--text)] hover:bg-[var(--surface-subtle)] cursor-pointer shrink-0 transition-[background-color,color,opacity,transform] duration-150"
                              title="Карточка книги"
                              aria-label="Карточка книги"
                            >
                              <Info className="w-3.5 h-3.5" />
                            </button>
                            <span
                              className="text-[12px] font-semibold tabular-nums shrink-0 w-9 text-right"
                              style={{ color: isDone ? 'var(--success)' : 'var(--text-muted)' }}
                            >
                              {pct}%
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* 2. Все книги — Full-Width Bookshelf Carousel with Ledge */}
            <section className="lib-card p-4 sm:p-5 flex flex-col">
              <div className="flex items-center justify-between gap-2 flex-wrap mb-4">
                <button
                  type="button"
                  onClick={() => setManageOpen(true)}
                  className="font-serif-book inline-flex items-center gap-1.5 text-[16px] font-bold tracking-[-0.01em] text-[var(--text)] hover:text-[var(--accent)] transition-colors bg-transparent border-0 p-0 cursor-pointer min-w-0"
                >
                  <span className="truncate">
                    {activeCategory === 'Все книги' ? 'Все книги' : activeCategory}
                  </span>
                  <ChevronDown className="w-4 h-4 shrink-0 text-[var(--text-muted)]" />
                </button>
                <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                  <select
                    value={shelfSort}
                    onChange={e =>
                      setShelfSort(
                        e.target.value as 'default' | 'title' | 'author' | 'rating' | 'progress'
                      )
                    }
                    className="lib-input px-2 py-1 text-[11px] font-semibold"
                    aria-label="Сортировка полки"
                  >
                    <option value="default">По порядку</option>
                    <option value="rating">По оценке</option>
                    <option value="title">По названию</option>
                    <option value="author">По автору</option>
                    <option value="progress">По прогрессу</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setManageOpen(true)}
                    className="lib-btn-subtle px-2.5 py-1 rounded-[9px] text-[11.5px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Управление
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto pb-1">
                <div className="relative inline-flex gap-4 min-w-full pt-1 items-start">
                  <button
                    type="button"
                    onClick={() => setAddBookOpen(true)}
                    className="flex-none w-[114px] flex flex-col items-center cursor-pointer bg-transparent border-0 p-0 group transition-transform duration-200 hover:-translate-y-1.5"
                  >
                    <div className="w-[114px] h-[158px] rounded-[8px] border border-dashed border-[var(--border-strong)] bg-[var(--surface-subtle)] group-hover:border-[var(--accent)] group-hover:bg-[var(--accent-soft)] flex flex-col items-center justify-center gap-2 text-[var(--text-muted)] group-hover:text-[var(--accent)] transition-colors">
                      <Plus className="w-6 h-6" strokeWidth={1.6} />
                      <span className="text-[11px] font-semibold">Добавить</span>
                    </div>
                  </button>

                  {categoryBooks.map(b => (
                    <div
                      key={b.id}
                      onClick={() => setSelectedBookId(b.id)}
                      className="flex-none w-[114px] flex flex-col cursor-pointer group"
                    >
                      <div className="transition-transform duration-200 group-hover:-translate-y-1.5 active:scale-[0.98]">
                        <BookCover
                          title={b.title}
                          author={b.author}
                          gradient={b.gradient}
                          coverUrl={b.coverUrl}
                          size="md"
                          hasFile={Boolean(b.fileName)}
                          fileName={b.fileName}
                        />
                      </div>
                      <div className="mt-2.5">
                        <div className="text-[11.5px] font-semibold text-[var(--text)] leading-tight line-clamp-1">
                          {b.title}
                        </div>
                        <div className="text-[10.5px] text-[var(--text-muted)] mt-0.5 truncate tabular-nums">
                          {b.rating || 5}/5
                          {b.progress > 0 && b.progress < 100
                            ? ` · ${b.progress}%`
                            : b.progress >= 100
                              ? ' · прочитано'
                              : ''}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* 3. Рекомендации — Full-Width Discovery Shelf (Open Library + RoyalLib) */}
            <section className="lib-card p-4 sm:p-5 flex flex-col min-w-0">
              <div className="flex items-start justify-between gap-2 flex-wrap mb-4">
                <div className="flex flex-col gap-1 min-w-0">
                  <h2 className="font-serif-book text-[16px] font-bold tracking-[-0.01em] text-[var(--text)] m-0 leading-tight">
                    Рекомендации
                  </h2>
                  <div className="text-[11px] text-[var(--text-muted)] truncate">
                    {allRecGenres.length}{' '}
                    {allRecGenres.length === 1
                      ? 'категория'
                      : allRecGenres.length < 5
                        ? 'категории'
                        : 'категорий'}
                    <span className="mx-1" aria-hidden="true">·</span>
                    ссылки на RoyalLib
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <a
                    href={getRoyalLibGenreUrl(activeCategory)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="smooth-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[9px] border border-[var(--border)] bg-[var(--surface-subtle)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] hover:border-[var(--accent)]/25 text-[11.5px] font-semibold text-[var(--text)] no-underline whitespace-nowrap"
                    title="Открыть жанр на RoyalLib для скачивания книг"
                  >
                    RoyalLib
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      const nextSeed = externalSeed + 1;
                      setExternalSeed(nextSeed);
                    }}
                    disabled={externalLoading}
                    className="smooth-press lib-btn-subtle px-3 py-1.5 rounded-[9px] text-[11.5px] font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50 shrink-0"
                    title="Загрузить другие книги из всех категорий"
                  >
                    {externalLoading ? 'Загрузка...' : 'Ещё'}
                  </button>
                </div>
              </div>

              {externalLoading ? (
                <div className="flex-1 flex items-center justify-center gap-2 py-10 text-[12.5px] text-[var(--text-muted)]">
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
                  Подбираем книги из всех категорий...
                </div>
              ) : externalError ? (
                <div className="flex-1 flex flex-col items-center justify-center gap-2.5 py-8 text-center">
                  <span className="text-[12.5px] text-[var(--text-muted)]">{externalError}</span>
                  <button
                    type="button"
                    onClick={() => void loadExternalRecs(externalSeed, allRecGenres)}
                    className="smooth-press lib-btn-subtle px-3.5 py-1.5 rounded-[9px] text-[12px] font-semibold cursor-pointer"
                  >
                    Повторить
                  </button>
                </div>
              ) : externalRecs.length === 0 ? (
                <div className="flex-1 flex items-center justify-center py-8 text-[12.5px] text-[var(--text-muted)]">
                  Ничего нового не нашлось. Нажмите «Ещё».
                </div>
              ) : (
                <div className="flex gap-3.5 sm:gap-4 overflow-x-auto overscroll-x-contain pb-2 pt-1 flex-1 items-start">
                  {externalRecs.map(rec => {
                    const isSaved = wishlist.some(
                      w => w.text.toLowerCase() === rec.title.toLowerCase()
                    );
                    const royalLibHref =
                      rec.royalLibUrl || buildRoyalLibSearchUrl(rec.title, rec.author);
                    return (
                      <div key={rec.id} className="flex-none w-[118px] flex flex-col">
                        <div className="mb-2 smooth-lift" title={rec.desc}>
                          <BookCover
                            title={rec.title}
                            author={rec.author}
                            gradient={rec.gradient}
                            coverUrl={rec.coverUrl}
                            size="md"
                            footerLabel={rec.year ? String(rec.year) : undefined}
                          />
                        </div>
                        <div className="text-[11px] font-semibold text-[var(--text)] truncate text-center leading-tight">
                          {rec.title}
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)] truncate text-center leading-tight mt-0.5">
                          {rec.author}
                        </div>
                        <div className="text-[9.5px] text-[var(--text-muted)] opacity-75 truncate text-center mt-0.5 mb-1.5">
                          {rec.genre}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAddExternalToLibrary(rec)}
                          className="smooth-press w-full py-1.5 px-2 rounded-[8px] bg-[var(--accent-soft)] text-[var(--accent)] text-[10.5px] font-semibold cursor-pointer hover:bg-[var(--accent)] hover:text-[var(--accent-fg)] whitespace-nowrap"
                        >
                          В библиотеку
                        </button>
                        <a
                          href={royalLibHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="smooth-press mt-1 w-full py-1 px-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)] text-[var(--text)] text-[10px] font-semibold inline-flex items-center justify-center gap-1 no-underline whitespace-nowrap"
                          title={`Найти и скачать «${rec.title}» на RoyalLib`}
                        >
                          <Download className="w-2.5 h-2.5 shrink-0" />
                          RoyalLib
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            if (isSaved) {
                              const match = wishlist.find(
                                w => w.text.toLowerCase() === rec.title.toLowerCase()
                              );
                              if (match) handleDeleteWishlist(match.id);
                            } else {
                              handleAddWishlist(rec.title);
                            }
                          }}
                          className={`mt-1 w-full py-1 px-2 rounded-[8px] text-[10.5px] font-medium cursor-pointer transition-colors whitespace-nowrap bg-transparent border-0 ${
                            isSaved
                              ? 'text-[var(--success)]'
                              : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                          }`}
                        >
                          {isSaved ? 'В списке' : 'Хочу прочитать'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 4. Идеи и цитаты + Время и цели — Matching Side-by-Side Row */}
            <section className="grid grid-cols-1 md:grid-cols-2 gap-4 lg:gap-5 items-stretch min-w-0">
              {/* Left: Идеи и цитаты */}
              <div className="lib-card h-full min-h-[236px] p-4 sm:p-5 flex flex-col min-w-0">
                <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
                  <h2 className="font-serif-book text-[16px] font-bold tracking-[-0.01em] text-[var(--text)] m-0 inline-flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[var(--text-muted)]" strokeWidth={1.75} />
                    Идеи и цитаты
                  </h2>
                  <div className="flex items-center gap-1 shrink-0">
                    {ideas.length > 0 && (
                      <button
                        type="button"
                        onClick={() => exportNotesAndQuotes('md')}
                        className="lib-btn-subtle w-7 h-7 rounded-[9px] inline-flex items-center justify-center cursor-pointer"
                        title="Экспорт заметок и цитат (.md)"
                        aria-label="Экспорт цитат"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setIdeaFormOpen(v => !v)}
                      className="lib-btn-subtle px-2.5 py-1 rounded-[9px] text-[11.5px] font-semibold cursor-pointer whitespace-nowrap"
                    >
                      + Добавить
                    </button>
                  </div>
                </div>

                {ideaFormOpen && (
                  <form
                    onSubmit={e => {
                      e.preventDefault();
                      const linkedBook = books.find(b => b.id === ideaBookId);
                      handleAddIdea(
                        ideaDraft,
                        linkedBook
                          ? { bookId: linkedBook.id, bookTitle: linkedBook.title }
                          : undefined
                      );
                      setIdeaDraft('');
                      setIdeaBookId('');
                      setIdeaFormOpen(false);
                    }}
                    className="flex flex-col gap-1.5 mb-3 shrink-0"
                  >
                    <div className="flex gap-1.5">
                      <input
                        value={ideaDraft}
                        onChange={e => setIdeaDraft(e.target.value)}
                        placeholder="Мысль или цитата..."
                        className="lib-input flex-1 min-w-0 px-2.5 py-1.5 text-[12px]"
                        autoFocus
                      />
                      <button
                        type="submit"
                        className="px-3 py-1.5 rounded-[9px] bg-[var(--accent)] text-[var(--accent-fg)] text-[11.5px] font-semibold cursor-pointer"
                      >
                        ОК
                      </button>
                    </div>
                    <select
                      value={ideaBookId}
                      onChange={e => setIdeaBookId(e.target.value)}
                      className="lib-input px-2.5 py-1 text-[11px] text-[var(--text-muted)]"
                    >
                      <option value="">Без привязки к книге</option>
                      {books.map(b => (
                        <option key={b.id} value={b.id}>
                          {b.title}
                        </option>
                      ))}
                    </select>
                  </form>
                )}

                <div className="flex-1 min-h-0 flex flex-col max-h-[260px] overflow-y-auto pr-1">
                  {filteredIdeas.length === 0 ? (
                    <div className="flex-1 flex flex-col items-center justify-center gap-2 text-[12px] text-[var(--text-muted)] text-center py-6">
                      <OliveEmptySprig className="w-11 h-7" />
                      <span>Добавьте первую цитату</span>
                    </div>
                  ) : (
                    filteredIdeas.map((item, idx) => (
                      <React.Fragment key={item.id}>
                        <div className="group flex items-start gap-2.5 py-2.5 text-[12.5px]">
                          <div className="flex-1 min-w-0">
                            {(item.bookTitle || typeof item.page === 'number') && (
                              <div className="flex items-center gap-1.5 flex-wrap mb-1.5">
                                {item.bookTitle && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-bold leading-snug max-w-full">
                                    <BookOpen className="w-3 h-3 shrink-0" />
                                    <span className="truncate">{item.bookTitle}</span>
                                  </span>
                                )}
                                {typeof item.page === 'number' && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-[6px] bg-[var(--olive-fruit-soft)] text-[var(--olive-fruit)] text-[10.5px] font-bold tabular-nums">
                                    стр. {item.page}
                                  </span>
                                )}
                              </div>
                            )}
                            <div className="font-serif-book break-words text-[var(--text)] leading-relaxed text-[13px]">
                              «{item.text.trim().replace(/^[«»"“”']+|[«»"“”']+$/g, '')}»
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteIdea(item.id)}
                            aria-label="Удалить идею"
                            className="text-[var(--text-muted)] opacity-60 group-hover:opacity-100 hover:text-[var(--danger)] cursor-pointer p-1 shrink-0 transition-opacity rounded-[6px] hover:bg-[var(--danger-soft)]"
                            title="Удалить"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        {idx < filteredIdeas.length - 1 && <OliveDivider />}
                      </React.Fragment>
                    ))
                  )}
                </div>
              </div>

              {/* Right: Время и цели */}
              <ReadingTimeWidget
                dailyGoalMin={dailyGoalMin}
                siteHistory={siteHistory}
                books={books}
                yearlyBookGoal={yearlyBookGoal}
                onChangeDailyGoal={handleChangeDailyGoal}
                onChangeYearlyGoal={handleChangeYearlyGoal}
              />
            </section>

            {/* 5. Хочу прочитать — Full-Width Wishlist Card */}
            <section className="lib-card p-4 sm:p-5 flex flex-col min-w-0">
              <div className="flex items-start justify-between gap-2 mb-4">
                <div className="flex flex-col gap-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <Bookmark className="w-4 h-4 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                    <h2 className="font-serif-book text-[16px] font-bold tracking-[-0.01em] text-[var(--text)] m-0 leading-tight">
                      Хочу прочитать
                    </h2>
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] tabular-nums flex items-center gap-1.5">
                    <span>{wishlist.length} в списке</span>
                    {wishlist.some(w => w.done) && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[var(--success)] font-semibold">
                          {wishlist.filter(w => w.done).length} готово
                        </span>
                      </>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setWishlistFormOpen(v => !v)}
                  className={`px-3 py-1.5 rounded-[10px] text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                    wishlistFormOpen
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'lib-btn-subtle'
                  }`}
                >
                  {wishlistFormOpen ? 'Скрыть' : '+ Добавить'}
                </button>
              </div>

              {wishlistFormOpen && (
                <form
                  onSubmit={e => {
                    e.preventDefault();
                    handleAddWishlist(wishlistDraft);
                    setWishlistDraft('');
                    setWishlistFormOpen(false);
                  }}
                  className="flex gap-1.5 mb-3"
                >
                  <input
                    value={wishlistDraft}
                    onChange={e => setWishlistDraft(e.target.value)}
                    placeholder="Название книги..."
                    className="lib-input flex-1 min-w-0 px-3 py-1.5 text-[12.5px]"
                    autoFocus
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 rounded-[10px] bg-[var(--accent)] text-[var(--accent-fg)] text-[12px] font-semibold hover:bg-[var(--accent-hover)] cursor-pointer transition-colors"
                  >
                    ОК
                  </button>
                </form>
              )}

              <div className="flex-1 flex flex-col divide-y divide-[var(--border)] max-h-[260px] overflow-y-auto pr-1">
                {filteredWishlist.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center py-7 gap-1.5">
                    <OliveEmptySprig className="w-11 h-7 mb-0.5" />
                    <span className="text-[12.5px] font-semibold text-[var(--text-muted)]">
                      Список пока пуст
                    </span>
                    <span className="text-[11.5px] text-[var(--text-muted)] opacity-80">
                      Нажмите «Хочу прочитать» в рекомендациях или добавьте книгу вручную
                    </span>
                  </div>
                ) : (
                  filteredWishlist.map(item => {
                    const matchBook = books.find(
                      b => b.title.toLowerCase() === item.text.toLowerCase()
                    );
                    return (
                      <div
                        key={item.id}
                        className="group flex items-center gap-2.5 py-2.5 first:pt-1 last:pb-1 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleWishlistDone(item.id)}
                          role="checkbox"
                          aria-checked={item.done}
                          aria-label={`Отметить «${item.text}»`}
                          className={`w-5 h-5 rounded-full shrink-0 inline-flex items-center justify-center cursor-pointer transition-[background-color,border-color,color,transform] duration-150 border ${
                            item.done
                              ? 'bg-[var(--success)] border-[var(--success)] text-[var(--accent-fg)]'
                              : 'bg-transparent border-[var(--border-strong)] text-transparent hover:border-[var(--accent)]'
                          }`}
                        >
                          <Check className="w-3 h-3" strokeWidth={2.8} />
                        </button>

                        {matchBook && (
                          <span
                            className="w-1.5 h-6 rounded-full shrink-0"
                            style={{ background: matchBook.gradient }}
                            aria-hidden="true"
                          />
                        )}

                        <div
                          className={`flex-1 min-w-0 ${matchBook ? 'cursor-pointer' : ''}`}
                          onClick={() => {
                            if (matchBook) setSelectedBookId(matchBook.id);
                          }}
                        >
                          <div
                            className={`text-[12.5px] font-semibold leading-snug break-words transition-colors ${
                              item.done
                                ? 'line-through text-[var(--text-muted)] opacity-70'
                                : 'text-[var(--text)] group-hover:text-[var(--accent)]'
                            }`}
                          >
                            {item.text}
                          </div>
                          {matchBook && (
                            <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                              {matchBook.author}
                              <span className="mx-1" aria-hidden="true">
                                ·
                              </span>
                              {matchBook.genre}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0">
                          {matchBook ? (
                            <button
                              type="button"
                              onClick={() => handleOpenBook(matchBook)}
                              className="w-7 h-7 rounded-[9px] text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--accent-soft)] inline-flex items-center justify-center cursor-pointer transition-colors"
                              title="Читать"
                              aria-label={`Читать «${matchBook.title}»`}
                            >
                              <Play className="w-3 h-3 fill-current" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setAddBookInitialTitle(item.text);
                                setAddBookOpen(true);
                              }}
                              className="w-7 h-7 rounded-[9px] text-[var(--text-muted)] opacity-75 group-hover:opacity-100 hover:text-[var(--accent)] hover:bg-[var(--accent-soft)] inline-flex items-center justify-center cursor-pointer transition-colors"
                              title="Добавить в библиотеку"
                              aria-label={`Добавить «${item.text}» в библиотеку`}
                            >
                              <BookPlus className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteWishlist(item.id)}
                            className="w-7 h-7 rounded-[9px] text-[var(--text-muted)] opacity-60 group-hover:opacity-100 hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] inline-flex items-center justify-center cursor-pointer transition-[background-color,color,opacity,transform] duration-150"
                            title="Удалить из списка"
                            aria-label={`Удалить «${item.text}»`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          </main>
        ) : (
          <main className="animate-page-enter">
            <ReaderView
              activeBookRequest={readerRequest}
              ideas={ideas}
              appTheme={theme}
              onAddIdea={handleAddIdea}
              onDeleteIdea={handleDeleteIdea}
              onBackHome={() => setActivePage('home')}
              onUpdateBookProgress={handleUpdateBookProgress}
              onAttachFileToBook={handleAttachFileToBook}
              onRequestCloudFile={handleRequestCloudFile}
              readerSyncVersion={readerSyncVersion}
              onReaderDataChange={handleReaderDataChange}
              onUserActivity={handleUserActivity}
            />
          </main>
        )}
      </div>

      {/* Modals */}
      <BackupModal open={backupOpen} onClose={() => setBackupOpen(false)} />
      <CloudFilesModal
        open={cloudFilesOpen}
        onClose={() => setCloudFilesOpen(false)}
        files={cloudFiles}
        loading={cloudFilesLoading}
        error={cloudFilesError}
        books={books}
        localCacheStats={localCacheStats}
        cleanupBusy={cleanupBusy}
        cleanupNotice={cleanupNotice}
        onRefresh={() => void loadCloudFiles()}
        onCleanupNow={() => void handleCleanupNow()}
        onRequestDelete={f => setDriveDeleteCloudFileTarget(f)}
      />
      <BookDetailModal
        book={selectedBook}
        categories={categories}
        driveConnected={hasDriveToken}
        cloudBusyBookId={cloudBusyBookId}
        onClose={() => setSelectedBookId(null)}
        onRead={handleOpenBook}
        onUpdateMeta={updateBookMeta}
        onToggleFinished={handleToggleFinished}
        onDeleteBook={handleDeleteBook}
        onAttachFile={handleAttachBookFile}
        onDetachFile={handleDetachBookFile}
        onUploadLocalFileToDrive={handleUploadLocalFileToDrive}
        onDownloadFileFromDrive={handleDownloadFileFromDrive}
      />
      <ManageLibraryModal
        open={manageOpen}
        onClose={() => setManageOpen(false)}
        books={books}
        categories={categories}
        activeCategory={activeCategory}
        onSelectCategory={handleSelectCategory}
        onAddCategory={handleAddCategory}
        onDeleteCategory={handleDeleteCategory}
        onUpdateBookGenre={(id, genre) => updateBookMeta(id, { genre })}
        onUpdateBookRating={(id, rating) => updateBookMeta(id, { rating })}
        onDeleteBook={handleDeleteBook}
        onOpenAddBook={() => {
          setAddBookInitialTitle('');
          setAddBookOpen(true);
        }}
        onOpenBookDetail={b => setSelectedBookId(b.id)}
      />
      <AddBookModal
        open={addBookOpen}
        onClose={() => {
          setAddBookOpen(false);
          setAddBookInitialTitle('');
        }}
        categories={categories}
        activeCategory={activeCategory === 'Все книги' ? categories[0] || DEFAULT_CATEGORIES[0] : activeCategory}
        initialTitle={addBookInitialTitle}
        driveConnected={hasDriveToken}
        onAddBook={handleAddBook}
      />
      <InProgressModal
        open={inProgressOpen}
        onClose={() => setInProgressOpen(false)}
        books={books}
        inProgressIds={inProgressIds}
        onToggleInProgress={handleToggleInProgress}
      />

      {/* Explicit confirmation dialog before overwriting or deleting Google Drive sync file */}
      {driveConfirm && (
        <div
          className="fixed inset-0 z-[1100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-modal-backdrop"
          onClick={e => {
            if (e.target === e.currentTarget) setDriveConfirm(null);
          }}
        >
          <div
            className="w-full max-w-[400px] rounded-[22px] border border-[var(--border)] shadow-2xl p-6 flex flex-col gap-3 animate-modal-panel"
            style={{ background: 'var(--modal-bg)' }}
            role="alertdialog"
            aria-modal="true"
          >
            <h3 className="text-[16.5px] font-bold text-[var(--text)] m-0">
              {driveConfirm === 'overwrite'
                ? 'Обновить копию на Google Диске?'
                : 'Удалить копию с Google Диска?'}
            </h3>
            <p className="text-[13px] text-[var(--text-muted)] m-0 leading-relaxed">
              {driveConfirm === 'overwrite'
                ? `Текущий файл «${DRIVE_SYNC_FILENAME}» на вашем Google Диске будет заменён локальной библиотекой (книги, прогресс, полка «Прочитано», список, цитаты, города и время чтения).`
                : `Файл синхронизации «${DRIVE_SYNC_FILENAME}» будет навсегда удалён с вашего Google Диска. Данные в этом браузере останутся нетронутыми.`}
            </p>
            <div className="flex items-center justify-end gap-2 mt-2">
              <button
                type="button"
                onClick={() => setDriveConfirm(null)}
                className="lib-btn-subtle px-4 py-2 rounded-[10px] text-[12.5px] font-semibold cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={async () => {
                  const action = driveConfirm;
                  setDriveConfirm(null);
                  if (action === 'overwrite') {
                    await executeSaveToDrive();
                  } else {
                    await executeDeleteFromDrive();
                  }
                }}
                className={`px-4 py-2 rounded-[10px] text-[12.5px] font-semibold cursor-pointer ${
                  driveConfirm === 'delete'
                    ? 'bg-[var(--danger)] text-white hover:opacity-90'
                    : 'bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]'
                }`}
              >
                {driveConfirm === 'overwrite' ? 'Обновить' : 'Удалить'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Explicit confirmation dialog before deleting a book file from Google Drive */}
      {driveDeleteBookTarget && (
        <div
          className="fixed inset-0 z-[1100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-modal-backdrop"
          onClick={e => {
            if (e.target === e.currentTarget) setDriveDeleteBookTarget(null);
          }}
        >
          <div
            className="w-full max-w-[400px] rounded-[22px] border border-[var(--border)] shadow-2xl p-6 flex flex-col gap-3 animate-modal-panel"
            style={{ background: 'var(--modal-bg)' }}
            role="alertdialog"
            aria-modal="true"
          >
            <h3 className="text-[16.5px] font-bold text-[var(--text)] m-0">
              Удалить файл с Google Диска?
            </h3>
            <p className="text-[13px] text-[var(--text-muted)] m-0 leading-relaxed">
              Локальная копия «{driveDeleteBookTarget.fileName}» уже удалена с этого устройства. Удалить этот файл и с вашего Google Диска?
            </p>
            <div className="flex items-center justify-end gap-2 mt-2 flex-wrap">
              <button
                type="button"
                onClick={() => setDriveDeleteBookTarget(null)}
                className="lib-btn-subtle px-4 py-2 rounded-[10px] text-[12.5px] font-semibold cursor-pointer"
              >
                Оставить в облаке
              </button>
              <button
                type="button"
                onClick={() => void executeDeleteDriveBookFile()}
                className="px-4 py-2 rounded-[10px] text-white text-[12.5px] font-semibold cursor-pointer bg-[var(--danger)] hover:opacity-90"
              >
                Удалить с Диска
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Explicit confirmation dialog before deleting a file from CloudFilesModal */}
      {driveDeleteCloudFileTarget && (
        <div
          className="fixed inset-0 z-[1150] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-modal-backdrop"
          onClick={e => {
            if (e.target === e.currentTarget) setDriveDeleteCloudFileTarget(null);
          }}
        >
          <div
            className="w-full max-w-[400px] rounded-[22px] border border-[var(--border)] shadow-2xl p-6 flex flex-col gap-3 animate-modal-panel"
            style={{ background: 'var(--modal-bg)' }}
            role="alertdialog"
            aria-modal="true"
          >
            <h3 className="text-[16.5px] font-bold text-[var(--text)] m-0">
              Удалить файл с Google Диска?
            </h3>
            <p className="text-[13px] text-[var(--text-muted)] m-0 leading-relaxed">
              Файл «{driveDeleteCloudFileTarget.name}» будет навсегда удалён с вашего Google Диска. Локальные копии в браузере останутся нетронутыми.
            </p>
            <div className="flex items-center justify-end gap-2 mt-2">
              <button
                type="button"
                onClick={() => setDriveDeleteCloudFileTarget(null)}
                className="lib-btn-subtle px-4 py-2 rounded-[10px] text-[12.5px] font-semibold cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={() => void executeDeleteCloudFileFromManager()}
                className="px-4 py-2 rounded-[10px] text-white text-[12.5px] font-semibold cursor-pointer bg-[var(--danger)] hover:opacity-90"
              >
                Удалить
              </button>
            </div>
          </div>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
