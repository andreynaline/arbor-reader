import type { ExternalRecommendation, IdeaItem } from '../types/library';
import { COVER_GRADIENTS } from './defaults';

/**
 * Pure utility helpers for book covers, RoyalLib links, reading goals,
 * reader notes index, and return-page jump state.
 */

export const ROYAL_LIB_GENRE_SLUGS: Record<string, string> = {
  'Художественная литература': 'proza',
  'Классика': 'klassicheskaya_proza',
  'Антиутопия': 'nauchnaya_fantastika',
  'Роман': 'roman',
  'Философия': 'filosofiya',
  'Детектив': 'detektivi_i_trilleri',
  'Притча': 'klassicheskaya_proza',
  'Психология': 'psihologiya',
  'Фантастика': 'fantastika',
  'Научная фантастика': 'nauchnaya_fantastika',
  'Фэнтези': 'fentezi',
  'Бизнес': 'biznes',
  'История': 'istoriya',
  'Научпоп': 'nauka_obrazovanie',
  'Наука': 'nauka_obrazovanie',
  'Саморазвитие': 'psihologiya',
  'Биография': 'biografii_i_memuari',
  'Мемуары': 'biografii_i_memuari',
  'Поэзия': 'poeziya',
  'Триллер': 'triller',
  'Ужасы': 'ugasi',
  'Приключения': 'priklyucheniya',
  'Юмор': 'yumor',
  'Искусство': 'iskusstvo_i_dizayn',
  'Медицина': 'meditsina',
  'Экономика': 'ekonomika',
  'Программирование': 'programmirovanie',
  'Кулинария': 'kulinariya',
};

export function buildRoyalLibSearchUrl(title: string, author?: string): string {
  const cleanTitle = (title || '').trim();
  const cleanAuthor = (author || '')
    .replace(/Неизвестный автор/i, '')
    .trim();
  const query = [cleanTitle, cleanAuthor].filter(Boolean).join(' ').trim();
  return `https://royallib.com/search/?by=author_title&to=100&q=${encodeURIComponent(query || 'классика')}`;
}

export function getRoyalLibGenreUrl(genre?: string): string {
  const trimmed = (genre || '').trim();
  if (!trimmed || trimmed === 'Все книги') {
    return 'https://royallib.com/genres.html';
  }
  const slug =
    ROYAL_LIB_GENRE_SLUGS[trimmed] ||
    Object.entries(ROYAL_LIB_GENRE_SLUGS).find(
      ([k]) => k.toLowerCase() === trimmed.toLowerCase()
    )?.[1];
  return slug ? `https://royallib.com/genre/${slug}/` : buildRoyalLibSearchUrl(trimmed);
}

/**
 * Computes responsive font size and line clamp for BookCover so long titles
 * (or long single words) never overflow outside the cover bounds.
 */
export function getCoverTitleMetrics(
  title: string,
  size: 'xs' | 'sm' | 'md' | 'lg',
  requestedLines: 2 | 3 | 4 = 3
): { fontSizePx: number; lineClamp: 2 | 3 | 4; breakAll: boolean } {
  const clean = (title || '').trim();
  const len = clean.length;
  const maxWordLen = clean
    .split(/\s+/)
    .reduce((max, w) => Math.max(max, w.length), 0);

  const base =
    size === 'sm' ? 9 : size === 'lg' ? 10.5 : size === 'md' ? 11.5 : 8;

  let scale = 1;
  if (len > 48) scale = 0.72;
  else if (len > 36) scale = 0.78;
  else if (len > 26) scale = 0.85;
  else if (len > 18) scale = 0.91;

  if (maxWordLen >= 16) scale = Math.min(scale, 0.74);
  else if (maxWordLen >= 12) scale = Math.min(scale, 0.82);

  const fontSizePx = Math.max(size === 'sm' ? 6.8 : 7.8, Number((base * scale).toFixed(1)));
  const lineClamp: 2 | 3 | 4 = len > 28 && requestedLines < 4 ? 4 : requestedLines;
  const breakAll = maxWordLen >= 18;

  return { fontSizePx, lineClamp, breakAll };
}

export function clampDailyGoal(raw: string | number): number | null {
  const num = typeof raw === 'number' ? raw : parseInt(String(raw).trim(), 10);
  if (!Number.isFinite(num) || Number.isNaN(num)) return null;
  const rounded = Math.round(num);
  if (rounded < 1) return null;
  return Math.min(720, rounded);
}

export function clampYearlyGoal(raw: string | number): number | null {
  const num = typeof raw === 'number' ? raw : parseInt(String(raw).trim(), 10);
  if (!Number.isFinite(num) || Number.isNaN(num)) return null;
  const rounded = Math.round(num);
  if (rounded < 1) return null;
  return Math.min(500, rounded);
}

export interface PageNoteEntry {
  page: number; // 0-indexed
  hasBm: boolean;
  snippet: string;
  note: string;
}

export function buildPageNotesList(
  bookKey: string,
  bookmarksMap: Record<string, boolean>,
  notesMap: Record<string, string>,
  bookmarkSnippets: Record<string, string>
): PageNoteEntry[] {
  const prefix = `${bookKey}::p`;
  const keys = Array.from(
    new Set([
      ...Object.keys(bookmarksMap).filter(k => k.startsWith(prefix) && bookmarksMap[k]),
      ...Object.keys(notesMap).filter(k => k.startsWith(prefix) && (notesMap[k] || '').trim().length > 0),
    ])
  );
  return keys
    .map(k => ({
      page: parseInt(k.slice(prefix.length), 10) || 0,
      hasBm: Boolean(bookmarksMap[k]),
      snippet: (bookmarkSnippets[k] || '').trim(),
      note: (notesMap[k] || '').trim(),
    }))
    .sort((a, b) => a.page - b.page);
}

export function filterBookIdeas(ideas: IdeaItem[], bookId: string | null, bookTitle?: string): IdeaItem[] {
  if (!bookId && !bookTitle) return ideas;
  const normTitle = (bookTitle || '').trim().toLowerCase();
  return ideas.filter(it => {
    if (bookId && it.bookId === bookId) return true;
    if (normTitle && (it.bookTitle || '').trim().toLowerCase() === normTitle) return true;
    return false;
  });
}

/**
 * Curated fallback pool of timeless works (with direct RoyalLib links)
 * used ONLY when the live Open Library API is unreachable or blocked.
 */
export function buildFallbackRecommendations(
  genres: string[],
  excludeTitles: Set<string>,
  seed = 0
): ExternalRecommendation[] {
  const pool: Array<{ title: string; author: string; genre: string; year: number; desc: string }> = [
    {
      title: 'Идиот',
      author: 'Фёдор Достоевский',
      genre: 'Классика',
      year: 1869,
      desc: 'Роман о князе Мышкине — попытка изобразить «положительно прекрасного человека» в мире страстей.',
    },
    {
      title: 'Мы',
      author: 'Евгений Замятин',
      genre: 'Антиутопия',
      year: 1924,
      desc: 'Родоначальник мировой антиутопии о Едином Государстве и цене внутренней свободы.',
    },
    {
      title: 'Портрет Дориана Грея',
      author: 'Оскар Уайльд',
      genre: 'Классика',
      year: 1890,
      desc: 'Философский роман о красоте, пороке и совести, запечатлённой на холсте.',
    },
    {
      title: 'Мартин Иден',
      author: 'Джек Лондон',
      genre: 'Роман',
      year: 1909,
      desc: 'История упорного самообразования, творческого взлёта и разочарования.',
    },
    {
      title: 'Собачье сердце',
      author: 'Михаил Булгаков',
      genre: 'Художественная литература',
      year: 1925,
      desc: 'Острая сатира о научном эксперименте и природе человеческой личности.',
    },
    {
      title: 'Размышления',
      author: 'Марк Аврелий',
      genre: 'Философия',
      year: 180,
      desc: 'Личные дневниковые записи римского императора и стоика о долге, спокойствии и разуме.',
    },
    {
      title: 'Десять негритят',
      author: 'Агата Кристи',
      genre: 'Детектив',
      year: 1939,
      desc: 'Классический герметичный детектив на уединённом острове.',
    },
    {
      title: 'Человек в поисках смысла',
      author: 'Виктор Франкл',
      genre: 'Психология',
      year: 1946,
      desc: 'Психологическая книга о логотерапии и силе человеческого духа.',
    },
    {
      title: '451° по Фаренгейту',
      author: 'Рэй Брэдбери',
      genre: 'Антиутопия',
      year: 1953,
      desc: 'Роман-предупреждение о мире, где запрещены и сжигаются книги.',
    },
    {
      title: 'Скотный двор',
      author: 'Джордж Оруэлл',
      genre: 'Притча',
      year: 1945,
      desc: 'Сатирическая повесть-притча о перерождении революционных идеалов.',
    },
    {
      title: 'Гордость и предубеждение',
      author: 'Джейн Остин',
      genre: 'Роман',
      year: 1813,
      desc: 'Тонкий роман нравов о характере, искренности и поспешных суждениях.',
    },
    {
      title: 'Братья Карамазовы',
      author: 'Фёдор Достоевский',
      genre: 'Философия',
      year: 1880,
      desc: 'Вершинный роман о вере, сомнениях, свободе воли и нравственном выборе.',
    },
    {
      title: 'Приключения Шерлока Холмса',
      author: 'Артур Конан Дойл',
      genre: 'Детектив',
      year: 1892,
      desc: 'Знаменитые расследования лондонского сыщика и доктора Ватсона.',
    },
    {
      title: 'Анна Каренина',
      author: 'Лев Толстой',
      genre: 'Классика',
      year: 1878,
      desc: 'Эпическая история любви, семьи и поиска смысла жизни в России XIX века.',
    },
    {
      title: 'Старик и море',
      author: 'Эрнест Хемингуэй',
      genre: 'Притча',
      year: 1952,
      desc: 'Лаконичная притча о стойкости, достоинстве и поединке с судьбой.',
    },
    {
      title: 'Пикник на обочине',
      author: 'Аркадий и Борис Стругацкие',
      genre: 'Фантастика',
      year: 1972,
      desc: 'Культовая фантастическая повесть о Зоне, сталкерах и человеческих желаниях.',
    },
  ];

  const cleanGenres = genres.map(g => g.trim()).filter(g => g && g !== 'Все книги');
  const preferred = pool.filter(item =>
    cleanGenres.length === 0 ? true : cleanGenres.includes(item.genre)
  );
  const rest = pool.filter(item => !preferred.includes(item));
  const ordered = [...preferred, ...rest].filter(
    item => !excludeTitles.has(item.title.toLowerCase())
  );
  const rotated =
    seed > 0 && ordered.length > 1
      ? [
          ...ordered.slice((seed * 3) % ordered.length),
          ...ordered.slice(0, (seed * 3) % ordered.length),
        ]
      : ordered;

  return rotated.map((item, idx) => ({
    id: `rl_fb_${seed}_${idx}_${item.title.replace(/[^a-zа-я0-9]/gi, '_')}`,
    title: item.title,
    author: item.author,
    genre: cleanGenres.includes(item.genre) ? item.genre : cleanGenres[0] || item.genre,
    year: item.year,
    desc: `${item.desc} Доступно на RoyalLib.`,
    gradient: COVER_GRADIENTS[(idx + seed + item.title.length) % COVER_GRADIENTS.length],
    royalLibUrl: buildRoyalLibSearchUrl(item.title, item.author),
    source: 'royallib',
  }));
}

interface PdfTextItemLike {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
  hasEOL?: boolean;
}

/**
 * Joins two consecutive wrapped PDF text lines into one smooth flowing paragraph,
 * merging word-wrap hyphens (e.g. "прекрас-" + "ный" -> "прекрасный") while
 * preserving real dashes ("он —" + "человек").
 */
function joinWrappedLines(prev: string, next: string): string {
  const cleanPrev = prev.trimEnd();
  const cleanNext = next.trimStart();
  if (!cleanPrev) return cleanNext;
  if (!cleanNext) return cleanPrev;

  // Hyphenated word wrap: letter followed by hyphen/soft-hyphen at line end, continued by lowercase letter
  if (/[A-Za-zА-Яа-яЁё][-\u00AD\u2010]$/.test(cleanPrev) && /^[a-zа-яё]/.test(cleanNext)) {
    return cleanPrev.slice(0, -1) + cleanNext;
  }
  return `${cleanPrev} ${cleanNext}`;
}

function medianOf(values: number[], fallback: number): number {
  if (values.length === 0) return fallback;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Extracts structured paragraphs from a PDF.js getTextContent() result without
 * breaking mid-sentence wrapped lines on large-font or loosely leaded books.
 * Uses adaptive baseline clustering, median line spacing, red-line indentation,
 * short trailing lines, and word-wrap de-hyphenation.
 */
export function extractPdfPageParagraphs(textContent: { items?: unknown[] } | null | undefined): string[] {
  const fallbackMsg = 'На этой странице нет извлекаемого текста (возможно, это скан).';
  const rawItems = Array.isArray(textContent?.items) ? (textContent!.items as PdfTextItemLike[]) : [];
  if (!rawItems.length) return [fallbackMsg];

  interface Fragment {
    x: number;
    y: number;
    width: number;
    height: number;
    str: string;
    spaceBefore: boolean;
  }

  const fragments: Fragment[] = [];
  let pendingSpace = false;
  for (const raw of rawItems) {
    if (typeof raw?.str !== 'string') continue;
    const str = raw.str.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
    if (!str) continue;
    if (!str.trim()) {
      pendingSpace = true;
      continue;
    }
    const t = Array.isArray(raw.transform) ? raw.transform : [];
    const x = Number(t[4]) || 0;
    const y = Number(t[5]) || 0;
    const scaleY = Math.abs(Number(t[3]) || 0);
    const height = Number(raw.height) > 0 ? Number(raw.height) : scaleY > 0 ? scaleY : 12;
    const width = Math.max(0, Number(raw.width) || 0);
    fragments.push({ x, y, width, height, str, spaceBefore: pendingSpace });
    pendingSpace = false;
  }

  if (!fragments.length) return [fallbackMsg];

  const medianFontH = medianOf(
    fragments.map(f => f.height).filter(h => h >= 4 && h <= 64),
    12
  );
  // Adaptive baseline tolerance handles italics, bold, superscripts, and slight PDF jitter
  const baselineTolerance = Math.max(2.5, Math.min(8, medianFontH * 0.42));

  // Cluster fragments into visual horizontal lines by baseline Y
  const lineBuckets: Array<{ ySum: number; count: number; y: number; items: Fragment[] }> = [];
  for (const frag of fragments) {
    const existing = lineBuckets.find(b => Math.abs(b.y - frag.y) <= baselineTolerance);
    if (existing) {
      existing.items.push(frag);
      existing.ySum += frag.y;
      existing.count += 1;
      existing.y = existing.ySum / existing.count;
    } else {
      lineBuckets.push({ ySum: frag.y, count: 1, y: frag.y, items: [frag] });
    }
  }

  // Sort lines top-to-bottom (PDF coordinate Y increases upward)
  lineBuckets.sort((a, b) => b.y - a.y);

  const lines = lineBuckets
    .map(bucket => {
      bucket.items.sort((a, b) => a.x - b.x);
      let text = '';
      let prevRight = bucket.items[0].x;
      for (let i = 0; i < bucket.items.length; i++) {
        const it = bucket.items[i];
        const clean = it.str.replace(/\s+/g, ' ');
        if (i === 0) {
          text = clean.trimStart();
        } else {
          const gapX = it.x - prevRight;
          const needsSpace =
            !/\s$/.test(text) &&
            !/^\s/.test(clean) &&
            (it.spaceBefore || gapX > Math.max(1.2, medianFontH * 0.14));
          text += (needsSpace ? ' ' : '') + clean;
        }
        prevRight = Math.max(prevRight, it.x + it.width);
      }
      const trimmed = text.replace(/\s+/g, ' ').trim();
      const firstX = bucket.items[0].x;
      const last = bucket.items[bucket.items.length - 1];
      const rightX = Math.max(...bucket.items.map(it => it.x + it.width), last.x);
      return {
        y: bucket.y,
        x: firstX,
        rightX,
        width: Math.max(0, rightX - firstX),
        text: trimmed,
      };
    })
    .filter(l => l.text.length > 0);

  if (!lines.length) return [fallbackMsg];

  // Compute vertical line-to-line gaps and find the normal leading (median gap)
  const rawGaps: number[] = [];
  for (let i = 1; i < lines.length; i++) {
    const gap = lines[i - 1].y - lines[i].y;
    if (gap > medianFontH * 0.5 && gap < medianFontH * 3.8) {
      rawGaps.push(gap);
    }
  }
  const normalGap = medianOf(rawGaps, medianFontH * 1.45);

  // Estimate body left margin and typical line width for indent / short-last-line detection
  const leftXs = lines.map(l => l.x);
  const sortedLefts = [...leftXs].sort((a, b) => a - b);
  const bodyLeftX = sortedLefts[Math.min(sortedLefts.length - 1, Math.floor(sortedLefts.length * 0.25))];
  const lineWidths = lines.map(l => l.width).filter(w => w > 0);
  const sortedWidths = [...lineWidths].sort((a, b) => a - b);
  const bodyWidth =
    sortedWidths.length >= 3
      ? sortedWidths[Math.floor(sortedWidths.length * 0.75)]
      : medianOf(lineWidths, 0);

  const paragraphs: string[] = [];
  let current = lines[0].text;
  let prevLine = lines[0];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    const gap = prevLine.y - line.y;
    const prevEndsSentence = /[.!?…»"”)\]]$/.test(prevLine.text);
    const hasLargeGap = gap > normalGap * 1.38;
    const hasModerateGapAfterSentence = prevEndsSentence && gap > normalGap * 1.18;
    const isIndented =
      line.x - bodyLeftX >= Math.max(8, medianFontH * 0.85) &&
      (prevEndsSentence || /^[—–\-«"“A-ZА-ЯЁ0-9]/.test(line.text));
    const isDialogueStart =
      prevEndsSentence && /^[—–]\s+/.test(line.text) && prevLine.x <= bodyLeftX + medianFontH * 0.5;
    const isShortLastLine =
      prevEndsSentence &&
      bodyWidth > medianFontH * 14 &&
      prevLine.width > 0 &&
      prevLine.width < bodyWidth * 0.7;

    if (
      hasLargeGap ||
      hasModerateGapAfterSentence ||
      isIndented ||
      isDialogueStart ||
      isShortLastLine
    ) {
      paragraphs.push(current);
      current = line.text;
    } else {
      current = joinWrappedLines(current, line.text);
    }
    prevLine = line;
  }

  if (current) paragraphs.push(current);
  return paragraphs.length > 0 ? paragraphs : [fallbackMsg];
}

