import type { ExternalRecommendation } from '../types/library';
import { COVER_GRADIENTS } from './defaults';
import { buildFallbackRecommendations, buildRoyalLibSearchUrl } from './libraryUtils';

const GENRE_TO_QUERY: Record<string, string> = {
  'Художественная литература': 'subject:fiction',
  'Классика': 'subject:classic literature',
  'Антиутопия': 'subject:dystopia',
  'Роман': 'subject:romance',
  'Философия': 'subject:philosophy',
  'Детектив': 'subject:mystery detective',
  'Притча': 'subject:fables allegory',
  'Психология': 'subject:psychology',
  'Фантастика': 'subject:science fiction',
  'Научная фантастика': 'subject:science fiction',
  'Фэнтези': 'subject:fantasy',
  'Бизнес': 'subject:business',
  'История': 'subject:history',
  'Научпоп': 'subject:popular science',
  'Наука': 'subject:science',
  'Саморазвитие': 'subject:self-help',
  'Биография': 'subject:biography',
  'Мемуары': 'subject:autobiography',
  'Поэзия': 'subject:poetry',
  'Триллер': 'subject:thriller',
  'Ужасы': 'subject:horror',
  'Приключения': 'subject:adventure',
  'Юмор': 'subject:humor',
  'Искусство': 'subject:art',
  'Медицина': 'subject:medicine',
  'Экономика': 'subject:economics',
  'Программирование': 'subject:programming',
  'Кулинария': 'subject:cooking',
};

interface OpenLibraryDoc {
  key?: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
}

const recsCache = new Map<string, { ts: number; items: ExternalRecommendation[] }>();
const CACHE_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 6500;

function normalizeGenreQuery(genre: string): string {
  const trimmed = genre.trim();
  if (!trimmed) return 'subject:classic literature';
  const direct = GENRE_TO_QUERY[trimmed];
  if (direct) return direct;
  const lower = trimmed.toLowerCase();
  for (const [k, v] of Object.entries(GENRE_TO_QUERY)) {
    if (k.toLowerCase() === lower) return v;
  }
  return trimmed;
}

function createTimedSignal(parent?: AbortSignal): { signal: AbortSignal; cleanup: () => void } {
  const ctrl = new AbortController();
  const timer = globalThis.setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
  const onParentAbort = () => ctrl.abort();
  if (parent) {
    if (parent.aborted) ctrl.abort();
    else parent.addEventListener('abort', onParentAbort, { once: true });
  }
  return {
    signal: ctrl.signal,
    cleanup: () => {
      globalThis.clearTimeout(timer);
      if (parent) parent.removeEventListener('abort', onParentAbort);
    },
  };
}

async function fetchSingleCategory(
  genre: string,
  limit: number,
  offset: number,
  seed: number,
  signal?: AbortSignal
): Promise<ExternalRecommendation[]> {
  const query = normalizeGenreQuery(genre);
  const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&sort=editions&limit=${limit}&offset=${offset}&fields=key,title,author_name,first_publish_year,cover_i`;

  const timed = createTimedSignal(signal);
  try {
    const res = await fetch(url, { signal: timed.signal });
    if (!res.ok) throw new Error(`Open Library error (${res.status})`);
    const data = (await res.json()) as { docs?: OpenLibraryDoc[] };
    const docs = Array.isArray(data.docs) ? data.docs : [];

    const results: ExternalRecommendation[] = [];
    for (let i = 0; i < docs.length; i++) {
      const doc = docs[i];
      const title = (doc.title || '').trim();
      const author = (doc.author_name?.[0] || 'Неизвестный автор').trim();
      if (!title || title.length > 68) continue;
      const gradient = COVER_GRADIENTS[(i + seed + title.length) % COVER_GRADIENTS.length];
      const year = doc.first_publish_year;
      const coverUrl =
        typeof doc.cover_i === 'number' && doc.cover_i > 0
          ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`
          : undefined;
      results.push({
        id: `ext_${(doc.key || `${genre}_${title}`).replace(/[^a-z0-9]/gi, '_')}`,
        title,
        author,
        genre,
        year,
        desc: year
          ? `Издана впервые в ${year} г. Категория: ${genre}. Можно найти и скачать на RoyalLib.`
          : `Категория: ${genre}. Можно найти и скачать на RoyalLib.`,
        gradient,
        coverUrl,
        royalLibUrl: buildRoyalLibSearchUrl(title, author),
        source: 'openlibrary',
      });
    }
    return results;
  } finally {
    timed.cleanup();
  }
}

export async function fetchExternalRecommendations(
  genre: string,
  excludeTitles: Set<string>,
  seed = 0,
  signal?: AbortSignal
): Promise<ExternalRecommendation[]> {
  return fetchMultiCategoryRecommendations([genre], excludeTitles, seed, signal);
}

/**
 * Fetches recommendations from ALL library categories using Open Library (sorted by popularity/editions),
 * attaches direct RoyalLib search/download links to every book, and falls back gracefully to
 * a curated classics catalog with RoyalLib links if the external API is unreachable.
 */
export async function fetchMultiCategoryRecommendations(
  genres: string[],
  excludeTitles: Set<string>,
  seed = 0,
  signal?: AbortSignal
): Promise<ExternalRecommendation[]> {
  const uniqueGenres = Array.from(
    new Set(
      genres
        .map(g => g.trim())
        .filter(g => g.length > 0 && g !== 'Все книги')
    )
  );
  const effectiveGenres = uniqueGenres.length > 0 ? uniqueGenres : ['Художественная литература'];

  const rotatedGenres =
    seed > 0 && effectiveGenres.length > 1
      ? [
          ...effectiveGenres.slice(seed % effectiveGenres.length),
          ...effectiveGenres.slice(0, seed % effectiveGenres.length),
        ]
      : effectiveGenres;

  const cacheKey = `${[...effectiveGenres].sort().join('|')}::${seed}`;
  const cached = recsCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    const filtered = cached.items.filter(item => !excludeTitles.has(item.title.toLowerCase()));
    if (filtered.length > 0) return filtered;
  }

  // Cap concurrent requests politely so Open Library stays fast and responsive
  const MAX_CATS_PER_BATCH = 6;
  const batchGenres =
    rotatedGenres.length > MAX_CATS_PER_BATCH
      ? rotatedGenres.slice(0, MAX_CATS_PER_BATCH)
      : rotatedGenres;

  const perCategoryLimit = batchGenres.length === 1 ? 18 : batchGenres.length <= 4 ? 8 : 6;
  const offset = (seed % 5) * 6;

  const settled = await Promise.allSettled(
    batchGenres.map((genre, idx) =>
      fetchSingleCategory(genre, perCategoryLimit, offset, seed + idx, signal)
    )
  );

  if (signal?.aborted) return [];

  const buckets: ExternalRecommendation[][] = [];
  for (const s of settled) {
    if (s.status === 'fulfilled' && s.value.length > 0) {
      buckets.push(s.value);
    }
  }

  // Round-robin interleave so recommendations mix every category evenly
  const seen = new Set<string>();
  const combined: ExternalRecommendation[] = [];
  const targetMax = Math.max(14, Math.min(26, batchGenres.length * 4));
  let round = 0;
  let progressed = true;

  while (progressed && combined.length < targetMax) {
    progressed = false;
    for (const bucket of buckets) {
      if (round < bucket.length) {
        progressed = true;
        const item = bucket[round];
        const norm = item.title.toLowerCase();
        if (!seen.has(norm)) {
          seen.add(norm);
          combined.push(item);
          if (combined.length >= targetMax) break;
        }
      }
    }
    round += 1;
  }

  // Blend in curated Russian/RoyalLib classics if Open Library returned nothing or errored
  if (combined.length === 0) {
    return buildFallbackRecommendations(effectiveGenres, excludeTitles, seed);
  }

  recsCache.set(cacheKey, { ts: Date.now(), items: combined });
  if (recsCache.size > 16) {
    const oldestKey = recsCache.keys().next().value;
    if (oldestKey) recsCache.delete(oldestKey);
  }

  const filtered = combined.filter(item => !excludeTitles.has(item.title.toLowerCase()));
  return filtered.length > 0
    ? filtered
    : buildFallbackRecommendations(effectiveGenres, excludeTitles, seed);
}
