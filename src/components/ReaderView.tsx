import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  BookOpenText,
  ChevronLeft,
  ChevronRight,
  Contrast,
  CornerUpLeft,
  Eraser,
  FileText,
  FolderOpen,
  Highlighter,
  ListTree,
  Maximize2,
  Minimize2,
  NotebookPen,
  PanelLeft,
  PanelLeftClose,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ActiveFileBook,
  IdeaItem,
  PaperTheme,
  ReaderFontFamily,
  ReaderPage,
  ReaderWidthPreset,
  TocItem,
} from '../types/library';
import { getFileFromDB, loadJSON, saveFileToDB, saveJSON, STORAGE_KEYS } from '../lib/storage';
import { buildPageNotesList, extractPdfPageParagraphs } from '../lib/libraryUtils';

declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    pdfjsLib?: any;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    JSZip?: any;
  }
}

interface ReaderViewProps {
  activeBookRequest: { bookId: string; title: string; author: string; genre: string; desc: string; seq: number } | null;
  ideas: IdeaItem[];
  appTheme?: 'light' | 'dark';
  onAddIdea: (text: string, meta?: { bookId?: string; bookTitle?: string; page?: number }) => void;
  onDeleteIdea: (id: string) => void;
  onBackHome: () => void;
  onUpdateBookProgress: (bookId: string, pct: number, totalPages?: number) => void;
  onAttachFileToBook: (bookId: string, fileName: string, file?: File) => void;
  onRequestCloudFile?: (bookId: string) => Promise<{ blob: Blob; name: string } | null>;
  readerSyncVersion?: number;
  onReaderDataChange?: () => void;
  onUserActivity: () => void;
}

const HIGHLIGHTER_COLORS = [
  'rgba(255, 224, 102, 0.55)',
  'rgba(52, 199, 89, 0.45)',
  'rgba(0, 122, 255, 0.42)',
  'rgba(255, 59, 48, 0.45)',
];

const MARKER_WIDTH_PRESETS = [
  { id: 'thin', label: 'Тонкий', norm: 0.012, dotPx: 6 },
  { id: 'medium', label: 'Средний', norm: 0.022, dotPx: 10 },
  { id: 'thick', label: 'Толстый', norm: 0.036, dotPx: 14 },
] as const;

const FONT_FAMILY_CSS: Record<ReaderFontFamily, string> = {
  serif: "'Literata', Georgia, serif",
  sans: "'Manrope', -apple-system, BlinkMacSystemFont, sans-serif",
  mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
};

const WIDTH_PRESET_BASE: Record<ReaderWidthPreset, { single: number; spread: number }> = {
  narrow: { single: 580, spread: 430 },
  normal: { single: 720, spread: 500 },
  wide: { single: 860, spread: 580 },
};

interface MarkerPoint {
  x: number;
  y: number;
}

interface MarkerStroke {
  color: string;
  width: number;
  points: MarkerPoint[];
}

type PageDrawing = MarkerStroke[] | string;

function getStrokes(entry: PageDrawing | undefined): MarkerStroke[] {
  return Array.isArray(entry) ? entry : [];
}

function drawStrokePath(
  ctx: CanvasRenderingContext2D,
  stroke: MarkerStroke,
  w: number,
  h: number
): void {
  const pts = stroke.points;
  if (!pts.length) return;
  const pxWidth = Math.max(2, stroke.width * w);
  ctx.save();
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.lineWidth = pxWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x * w, pts[0].y * h, pxWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(pts[0].x * w, pts[0].y * h);
  if (pts.length === 2) {
    ctx.lineTo(pts[1].x * w, pts[1].y * h);
  } else {
    for (let i = 1; i < pts.length - 1; i++) {
      const midX = ((pts[i].x + pts[i + 1].x) / 2) * w;
      const midY = ((pts[i].y + pts[i + 1].y) / 2) * h;
      ctx.quadraticCurveTo(pts[i].x * w, pts[i].y * h, midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x * w, last.y * h);
  }
  ctx.stroke();
  ctx.restore();
}

function pointToSegmentDist(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function strokeIntersectsEraser(
  stroke: MarkerStroke,
  center: MarkerPoint,
  eraserRadius: number
): boolean {
  const pts = stroke.points;
  if (!pts.length) return false;
  const hitRadius = eraserRadius + stroke.width * 0.5;
  if (pts.length === 1) {
    return Math.hypot(center.x - pts[0].x, center.y - pts[0].y) <= hitRadius;
  }
  for (let i = 0; i < pts.length - 1; i++) {
    if (pointToSegmentDist(center.x, center.y, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y) <= hitRadius) {
      return true;
    }
  }
  return false;
}

function renderDrawingToCanvas(
  canvas: HTMLCanvasElement,
  entry: PageDrawing | undefined,
  activeStroke: MarkerStroke | null,
  dprScale = 1
): void {
  const cssW = canvas.clientWidth || canvas.parentElement?.clientWidth || 1;
  const cssH = canvas.clientHeight || canvas.parentElement?.clientHeight || 1;
  const scale = Math.max(1, Math.min(2, (window.devicePixelRatio || 1) * dprScale));
  const targetW = Math.max(1, Math.round(cssW * scale));
  const targetH = Math.max(1, Math.round(cssH * scale));
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, targetW, targetH);

  const drawAll = () => {
    const strokes = getStrokes(entry);
    for (const s of strokes) {
      drawStrokePath(ctx, s, targetW, targetH);
    }
    if (activeStroke) {
      drawStrokePath(ctx, activeStroke, targetW, targetH);
    }
  };

  if (typeof entry === 'string' && entry.startsWith('data:image')) {
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);
      if (activeStroke) drawStrokePath(ctx, activeStroke, targetW, targetH);
    };
    img.src = entry;
    return;
  }

  drawAll();
}

interface TextPageSheetProps {
  page: ReaderPage;
  pageIdx: number;
  baseWidth: number;
  visualScale: number;
  fontSize: number;
  fontFamily: ReaderFontFamily;
  lineHeight: number;
  searchQuery: string;
  drawMode: boolean;
  drawTool: 'marker' | 'eraser';
  drawColor: string;
  drawWidth: number;
  paperTheme: PaperTheme;
  drawingEntry: PageDrawing | undefined;
  showDivider?: boolean;
  onCommitStroke: (pageIdx: number, stroke: MarkerStroke) => void;
  onReplaceStrokes: (pageIdx: number, nextStrokes: MarkerStroke[], prevStrokes: MarkerStroke[]) => void;
}

const TextPageSheet: React.FC<TextPageSheetProps> = ({
  page,
  pageIdx,
  baseWidth,
  visualScale,
  fontSize,
  fontFamily,
  lineHeight,
  searchQuery,
  drawMode,
  drawTool,
  drawColor,
  drawWidth,
  paperTheme,
  drawingEntry,
  showDivider,
  onCommitStroke,
  onReplaceStrokes,
}) => {
  const innerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeStrokeRef = useRef<MarkerStroke | null>(null);
  const erasingWorkingRef = useRef<MarkerStroke[] | null>(null);
  const erasingStartRef = useRef<MarkerStroke[] | null>(null);
  const erasedAnyRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const drawingRef = useRef(false);
  const [naturalHeight, setNaturalHeight] = useState(420);

  // Clean up any pending animation frame on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // Track natural unscaled height of the text page so outer scaled box matches exactly
  useEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    const update = () => {
      const h = el.offsetHeight || el.scrollHeight || 420;
      setNaturalHeight(prev => (Math.abs(prev - h) > 1 ? h : prev));
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [page, baseWidth, fontSize, fontFamily, lineHeight, searchQuery]);

  // Re-render normalized vector strokes cleanly whenever strokes, height, or zoom change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderDrawingToCanvas(canvas, drawingEntry, activeStrokeRef.current, visualScale);
  }, [drawingEntry, naturalHeight, baseWidth, visualScale]);

  const scheduleCanvasRedraw = (canvas: HTMLCanvasElement, entry: PageDrawing | undefined, stroke: MarkerStroke | null) => {
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      renderDrawingToCanvas(canvas, entry, stroke, visualScale);
    });
  };

  const getNormPt = (e: React.PointerEvent<HTMLCanvasElement>): MarkerPoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    const w = rect.width || 1;
    const h = rect.height || 1;
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / w)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / h)),
    };
  };

  const eraseAt = (canvas: HTMLCanvasElement, pt: MarkerPoint) => {
    const working = erasingWorkingRef.current;
    if (!working || !working.length) return;
    const radius = Math.max(0.018, drawWidth * 1.4);
    const remaining = working.filter(s => !strokeIntersectsEraser(s, pt, radius));
    if (remaining.length !== working.length) {
      erasedAnyRef.current = true;
      erasingWorkingRef.current = remaining;
      scheduleCanvasRedraw(canvas, remaining, null);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawMode || e.button > 0) return;
    e.preventDefault();
    e.stopPropagation();
    drawingRef.current = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const pt = getNormPt(e);
    if (drawTool === 'eraser') {
      const startStrokes = getStrokes(drawingEntry);
      erasingStartRef.current = startStrokes;
      erasingWorkingRef.current = [...startStrokes];
      erasedAnyRef.current = false;
      eraseAt(e.currentTarget, pt);
      return;
    }
    activeStrokeRef.current = {
      color: drawColor,
      width: drawWidth,
      points: [pt],
    };
    renderDrawingToCanvas(e.currentTarget, drawingEntry, activeStrokeRef.current, visualScale);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawMode || !drawingRef.current) return;
    e.preventDefault();
    const pt = getNormPt(e);
    if (drawTool === 'eraser') {
      eraseAt(e.currentTarget, pt);
      return;
    }
    if (!activeStrokeRef.current) return;
    const pts = activeStrokeRef.current.points;
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) > 0.003) {
      pts.push(pt);
      scheduleCanvasRedraw(e.currentTarget, drawingEntry, activeStrokeRef.current);
    }
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (drawTool === 'eraser') {
      const startStrokes = erasingStartRef.current;
      const working = erasingWorkingRef.current;
      erasingStartRef.current = null;
      erasingWorkingRef.current = null;
      if (erasedAnyRef.current && startStrokes && working) {
        erasedAnyRef.current = false;
        onReplaceStrokes(pageIdx, working, startStrokes);
      }
      return;
    }
    const stroke = activeStrokeRef.current;
    activeStrokeRef.current = null;
    if (stroke && stroke.points.length > 0) {
      onCommitStroke(pageIdx, stroke);
    } else {
      renderDrawingToCanvas(e.currentTarget, drawingEntry, null, visualScale);
    }
  };

  return (
    <div
      className="relative shrink-0"
      style={{
        width: `${Math.ceil(baseWidth * visualScale)}px`,
        height: `${Math.ceil(naturalHeight * visualScale)}px`,
      }}
    >
      <div
        ref={innerRef}
        className={`relative box-border ${showDivider ? 'pr-6 border-r border-[var(--border)]' : ''}`}
        style={{
          width: `${baseWidth}px`,
          fontSize: `${fontSize}px`,
          fontFamily: FONT_FAMILY_CSS[fontFamily],
          lineHeight,
          transform: `scale(${visualScale})`,
          transformOrigin: 'top left',
        }}
      >
        <div className={drawMode ? 'select-none' : ''}>
          {page.chapter && (
            <p className="font-bold mb-4" style={{ color: 'var(--accent)' }}>
              {renderHighlightedText(page.chapter, searchQuery)}
            </p>
          )}
          {page.text.map((para, i) => (
            <p key={i} className="mb-4">
              {renderHighlightedText(para, searchQuery)}
            </p>
          ))}
        </div>

        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          className={`absolute inset-0 w-full h-full z-10 touch-none ${
            drawMode
              ? drawTool === 'eraser'
                ? 'pointer-events-auto cursor-cell'
                : 'pointer-events-auto cursor-crosshair'
              : 'pointer-events-none'
          }`}
          style={{
            mixBlendMode: paperTheme === 'dark' ? 'normal' : 'multiply',
          }}
        />
      </div>
    </div>
  );
};

function paginateText(rawText: string): ReaderPage[] {
  const cleaned = String(rawText || '').replace(/\r\n/g, '\n').trim();
  if (!cleaned) return [{ chapter: '', text: ['Файл пуст.'] }];
  const paragraphs = cleaned.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
  const pages: ReaderPage[] = [];
  let current: string[] = [];
  let charCount = 0;
  paragraphs.forEach(p => {
    if (charCount + p.length > 1600 && current.length) {
      pages.push({ chapter: '', text: current });
      current = [];
      charCount = 0;
    }
    current.push(p.replace(/\n/g, ' '));
    charCount += p.length;
  });
  if (current.length) pages.push({ chapter: '', text: current });
  return pages;
}

function renderHighlightedText(text: string, query: string): React.ReactNode {
  const q = query.trim();
  if (!q) return text;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
  return parts.map((part, idx) =>
    part.toLowerCase() === q.toLowerCase() ? (
      <mark key={idx} className="ab-hit">
        {part}
      </mark>
    ) : (
      part
    )
  );
}

/**
 * Safely highlights all case-insensitive occurrences of `query` inside PDF.js
 * `.textLayer > span` elements (including matches spanning adjacent spans)
 * without using innerHTML.
 */
function applyPdfHighlights(container: HTMLElement, query: string): number {
  const rawQuery = query.trim().replace(/\s+/g, ' ');
  const qLower = rawQuery.toLowerCase();
  const layers = container.querySelectorAll<HTMLElement>('.textLayer');
  let hitCount = 0;

  layers.forEach(layer => {
    const spans = Array.from(layer.querySelectorAll<HTMLSpanElement>('span'));
    if (!spans.length) return;

    // Ensure original text is saved and reset before applying new highlights
    const origTexts = spans.map(span => {
      if (span.dataset.origText === undefined) {
        span.dataset.origText = span.textContent || '';
      }
      return span.dataset.origText;
    });

    if (!qLower) {
      spans.forEach((span, idx) => {
        if (span.querySelector('mark')) {
          span.textContent = origTexts[idx];
        }
      });
      return;
    }

    // Build concatenated virtual text across spans so multi-span words/phrases match
    const ranges: { spanIdx: number; start: number; end: number }[] = [];
    let full = '';
    origTexts.forEach((txt, idx) => {
      if (!txt) return;
      if (full.length > 0 && !/\s$/.test(full) && !/^\s/.test(txt)) {
        // Keep exact span indices separate from synthetic space separator
        full += ' ';
      }
      const start = full.length;
      full += txt;
      ranges.push({ spanIdx: idx, start, end: full.length });
    });

    const fullLower = full.toLowerCase();
    const matchRanges: { start: number; end: number }[] = [];
    let pos = 0;
    while (pos <= fullLower.length - qLower.length) {
      const found = fullLower.indexOf(qLower, pos);
      if (found === -1) break;
      matchRanges.push({ start: found, end: found + qLower.length });
      pos = found + Math.max(1, qLower.length);
    }
    hitCount += matchRanges.length;

    // Map global match ranges onto each span's local character offsets
    const perSpanHits = new Map<number, { start: number; end: number }[]>();
    if (matchRanges.length > 0) {
      for (const r of ranges) {
        const localHits: { start: number; end: number }[] = [];
        for (const m of matchRanges) {
          if (m.end <= r.start) continue;
          if (m.start >= r.end) break;
          localHits.push({
            start: Math.max(0, m.start - r.start),
            end: Math.min(r.end - r.start, m.end - r.start),
          });
        }
        if (localHits.length > 0) {
          perSpanHits.set(r.spanIdx, localHits);
        }
      }
    }

    spans.forEach((span, idx) => {
      const orig = origTexts[idx];
      const hits = perSpanHits.get(idx);
      if (!hits || !hits.length) {
        if (span.querySelector('mark')) {
          span.textContent = orig;
        }
        return;
      }
      span.textContent = '';
      let cursor = 0;
      for (const h of hits) {
        if (h.start > cursor) {
          span.appendChild(document.createTextNode(orig.slice(cursor, h.start)));
        }
        const mark = document.createElement('mark');
        mark.className = 'ab-pdf-hit';
        mark.textContent = orig.slice(h.start, h.end);
        span.appendChild(mark);
        cursor = h.end;
      }
      if (cursor < orig.length) {
        span.appendChild(document.createTextNode(orig.slice(cursor)));
      }
    });
  });

  return hitCount;
}

export const ReaderView: React.FC<ReaderViewProps> = ({
  activeBookRequest,
  ideas,
  appTheme,
  onAddIdea,
  onDeleteIdea,
  onBackHome,
  onUpdateBookProgress,
  onAttachFileToBook,
  onRequestCloudFile,
  readerSyncVersion = 0,
  onReaderDataChange,
  onUserActivity,
}) => {
  const [activeBookId, setActiveBookId] = useState<string | null>(null);
  const [activeFileBook, setActiveFileBook] = useState<ActiveFileBook | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [activePdfDoc, setActivePdfDoc] = useState<any>(null);
  const [currentPage, setCurrentPage] = useState(0);

  const [zoom, setZoom] = useState<number>(() => {
    const raw = Number(localStorage.getItem(STORAGE_KEYS.readerZoom));
    if (!Number.isFinite(raw) || raw <= 0) return 1;
    return Math.min(2.5, Math.max(0.5, raw));
  });
  const [fontSize] = useState<number>(() => Number(localStorage.getItem(STORAGE_KEYS.readerFontSize)) || 17);
  const fontFamily: ReaderFontFamily = 'serif';
  const lineHeight = 1.78;
  const widthPreset: ReaderWidthPreset = 'normal';

  // PDF vs extracted plain-text view mode
  const [pdfViewMode, setPdfViewMode] = useState<'pdf' | 'text'>('pdf');
  const [pdfExtractedPages, setPdfExtractedPages] = useState<Record<number, ReaderPage>>({});
  const [pdfTextExtracting, setPdfTextExtracting] = useState(false);

  // Return-to-page jump history (when clicking a bookmark, note, or chapter)
  const [returnPage, setReturnPage] = useState<number | null>(null);

  // Left navigation sidebar (pages preview & chapters)
  const [leftNavOpen, setLeftNavOpen] = useState(false);
  const [leftNavTab, setLeftNavTab] = useState<'pages' | 'toc'>('pages');

  const [spreadMode, setSpreadMode] = useState(false);
  const [paperTheme, setPaperTheme] = useState<PaperTheme>(() => {
    if (appTheme === 'dark') return 'dark';
    return (localStorage.getItem(STORAGE_KEYS.abPaper) as PaperTheme) || 'light';
  });
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Sync reader paper background automatically with app dark/light mode toggles
  const prevAppThemeRef = useRef<'light' | 'dark' | undefined>(appTheme);
  useEffect(() => {
    if (!appTheme || prevAppThemeRef.current === appTheme) return;
    prevAppThemeRef.current = appTheme;
    if (appTheme === 'dark') {
      setPaperTheme('dark');
      localStorage.setItem(STORAGE_KEYS.abPaper, 'dark');
    } else if (paperTheme === 'dark') {
      setPaperTheme('light');
      localStorage.setItem(STORAGE_KEYS.abPaper, 'light');
    }
  }, [appTheme, paperTheme]);

  // Search
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState<number[]>([]);
  const [searchCursor, setSearchCursor] = useState(0);

  // Drawing / Highlighter / Eraser (persisted color & thickness, vector strokes keyed by `${bookKey}::p${pageIdx}`)
  const [drawMode, setDrawMode] = useState(false);
  const [drawTool, setDrawTool] = useState<'marker' | 'eraser'>('marker');
  const [drawColor, setDrawColor] = useState<string>(
    () => localStorage.getItem(STORAGE_KEYS.markerColor) || HIGHLIGHTER_COLORS[0]
  );
  const [drawWidth, setDrawWidth] = useState<number>(
    () => Number(localStorage.getItem(STORAGE_KEYS.markerWidth)) || MARKER_WIDTH_PRESETS[1].norm
  );
  const [drawingsMap, setDrawingsMap] = useState<Record<string, PageDrawing>>(() =>
    loadJSON(STORAGE_KEYS.abDrawings, {})
  );
  const [undoDepth, setUndoDepth] = useState(0);
  const drawUndoStackRef = useRef<Array<{ key: string; prev: MarkerStroke[] | undefined }>>([]);
  const [stageWidth, setStageWidth] = useState(860);

  // Notes, Bookmarks, Ideas, Chapters drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'toc' | 'note' | 'ideas' | 'bookmarks'>('note');
  const [tocItems, setTocItems] = useState<TocItem[]>([]);
  const [notesMap, setNotesMap] = useState<Record<string, string>>(() =>
    loadJSON(STORAGE_KEYS.abNotes, {})
  );
  const [bookmarksMap, setBookmarksMap] = useState<Record<string, boolean>>(() =>
    loadJSON(STORAGE_KEYS.abBookmarks, {})
  );
  const [bookmarkSnippets, setBookmarkSnippets] = useState<Record<string, string>>(() =>
    loadJSON(STORAGE_KEYS.abBookmarkSnippets, {})
  );
  const [progressMap, setProgressMap] = useState<Record<string, { page: number; total: number; pct: number }>>(() =>
    loadJSON(STORAGE_KEYS.abProgress, {})
  );
  const [ideaDraft, setIdeaDraft] = useState('');

  // Reload reader annotations/progress when cloud sync restores fresh data from Google Drive
  useEffect(() => {
    if (!readerSyncVersion) return;
    setNotesMap(loadJSON(STORAGE_KEYS.abNotes, {}));
    setBookmarksMap(loadJSON(STORAGE_KEYS.abBookmarks, {}));
    setBookmarkSnippets(loadJSON(STORAGE_KEYS.abBookmarkSnippets, {}));
    setProgressMap(loadJSON(STORAGE_KEYS.abProgress, {}));
    const freshDrawings = loadJSON<Record<string, PageDrawing>>(STORAGE_KEYS.abDrawings, {});
    drawingsMapRef.current = freshDrawings;
    setDrawingsMap(freshDrawings);
    const savedPaper = localStorage.getItem(STORAGE_KEYS.abPaper);
    if (savedPaper === 'light' || savedPaper === 'sepia' || savedPaper === 'dark') {
      setPaperTheme(savedPaper);
    }
  }, [readerSyncVersion]);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const paperRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pdfTextCacheRef = useRef<Map<number, string>>(new Map());
  const restoredRef = useRef(false);
  const wheelStateRef = useRef({
    lastEventAt: 0,
    lastTurnAt: 0,
    accumX: 0,
    accumY: 0,
    lastDirY: 0,
    lastDirX: 0,
    turnedInGesture: false,
    edgePauseUntil: 0,
  });
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const searchQueryRef = useRef(searchQuery);
  searchQueryRef.current = searchQuery;
  const drawModeRef = useRef(drawMode);
  drawModeRef.current = drawMode;
  const drawToolRef = useRef(drawTool);
  drawToolRef.current = drawTool;
  const drawColorRef = useRef(drawColor);
  drawColorRef.current = drawColor;
  const drawWidthRef = useRef(drawWidth);
  drawWidthRef.current = drawWidth;
  const drawingsMapRef = useRef(drawingsMap);
  drawingsMapRef.current = drawingsMap;
  const lastDrawnPageRef = useRef<number | null>(null);
  const noteSaveTimerRef = useRef<number | null>(null);
  const pendingNotesRef = useRef<Record<string, string> | null>(null);
  const lastActivitySentRef = useRef(0);
  const handleThrottledActivity = useCallback(() => {
    const now = Date.now();
    if (now - lastActivitySentRef.current >= 1000) {
      lastActivitySentRef.current = now;
      onUserActivity();
    }
  }, [onUserActivity]);

  // Destroy PDF.js document on change/unmount and flush pending notes & fullscreen class
  const activePdfDocRef = useRef<any>(null);
  useEffect(() => {
    const prevDoc = activePdfDocRef.current;
    activePdfDocRef.current = activePdfDoc;
    if (prevDoc && prevDoc !== activePdfDoc && typeof prevDoc.destroy === 'function') {
      void prevDoc.destroy().catch(() => {});
    }
  }, [activePdfDoc]);

  useEffect(() => {
    const flushNotes = () => {
      if (noteSaveTimerRef.current !== null) {
        window.clearTimeout(noteSaveTimerRef.current);
        noteSaveTimerRef.current = null;
      }
      if (pendingNotesRef.current) {
        saveJSON(STORAGE_KEYS.abNotes, pendingNotesRef.current);
        pendingNotesRef.current = null;
        onReaderDataChange?.();
      }
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') flushNotes();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      flushNotes();
      document.body.classList.remove('reader-fullscreen-active');
      const doc = activePdfDocRef.current;
      if (doc && typeof doc.destroy === 'function') {
        void doc.destroy().catch(() => {});
      }
    };
  }, [onReaderDataChange]);

  const totalPages = activePdfDoc ? activePdfDoc.numPages : activeFileBook?.pages?.length || 0;
  const navStateRef = useRef({ currentPage, spreadMode, totalPages });
  navStateRef.current = { currentPage, spreadMode, totalPages };
  const bookKey = activeFileBook ? activeFileBook.title : activeBookId || 'default';
  const bookKeyRef = useRef(bookKey);
  bookKeyRef.current = bookKey;
  const pageKey = `${bookKey}::p${currentPage}`;

  const saveProgress = useCallback(
    (bKey: string, page: number, total: number, bId: string | null) => {
      if (!total) return;
      const pct = Math.min(100, Math.round(((page + 1) / total) * 100));
      let changed = false;
      setProgressMap(prev => {
        const existing = prev[bKey];
        if (existing && existing.page === page && existing.total === total && existing.pct === pct) {
          return prev;
        }
        changed = true;
        const next = { ...prev, [bKey]: { page, total, pct } };
        saveJSON(STORAGE_KEYS.abProgress, next);
        return next;
      });
      if (changed) {
        onReaderDataChange?.();
        if (bId) onUpdateBookProgress(bId, pct, total);
      }
    },
    [onReaderDataChange, onUpdateBookProgress]
  );

  const pushUndoSnapshot = useCallback((key: string, prev: MarkerStroke[] | undefined) => {
    drawUndoStackRef.current.push({ key, prev: prev ? [...prev] : undefined });
    if (drawUndoStackRef.current.length > 25) {
      drawUndoStackRef.current.shift();
    }
    setUndoDepth(drawUndoStackRef.current.length);
  }, []);

  const commitStroke = useCallback(
    (pageIdx: number, stroke: MarkerStroke) => {
      const k = `${bookKeyRef.current}::p${pageIdx}`;
      lastDrawnPageRef.current = pageIdx;
      setDrawingsMap(prev => {
        const existing = getStrokes(prev[k]);
        pushUndoSnapshot(k, existing);
        const next: Record<string, PageDrawing> = {
          ...prev,
          [k]: [...existing, stroke],
        };
        drawingsMapRef.current = next;
        saveJSON(STORAGE_KEYS.abDrawings, next);
        return next;
      });
      onReaderDataChange?.();
    },
    [onReaderDataChange, pushUndoSnapshot]
  );

  const replaceStrokes = useCallback(
    (pageIdx: number, nextStrokes: MarkerStroke[], prevStrokes: MarkerStroke[]) => {
      const k = `${bookKeyRef.current}::p${pageIdx}`;
      lastDrawnPageRef.current = pageIdx;
      pushUndoSnapshot(k, prevStrokes);
      setDrawingsMap(prev => {
        const next: Record<string, PageDrawing> = { ...prev };
        if (nextStrokes.length === 0) delete next[k];
        else next[k] = nextStrokes;
        drawingsMapRef.current = next;
        saveJSON(STORAGE_KEYS.abDrawings, next);
        return next;
      });
      onReaderDataChange?.();
    },
    [onReaderDataChange, pushUndoSnapshot]
  );

  // Track stage width for responsive base scaling on narrow viewports
  useEffect(() => {
    const el = paperRef.current || stageRef.current;
    if (!el) return;
    const update = () => {
      if (el.clientWidth > 0) setStageWidth(el.clientWidth);
    };
    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isFullscreen, drawerOpen, leftNavOpen]);

  // Configure PDF.js worker once available
  useEffect(() => {
    const configure = () => {
      if (window.pdfjsLib && !window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc =
          'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      }
    };
    configure();
    const t = window.setTimeout(configure, 800);
    return () => window.clearTimeout(t);
  }, []);

  const loadPdfBlob = useCallback(
    async (blob: Blob, name: string, bId: string | null) => {
      if (!window.pdfjsLib) throw new Error('PDF.js ещё загружается');
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      const buf = await blob.arrayBuffer();
      const doc = await window.pdfjsLib.getDocument({ data: buf }).promise;
      pdfTextCacheRef.current.clear();
      setPdfExtractedPages({});
      setPdfViewMode('pdf');
      setReturnPage(null);
      setActivePdfDoc(doc);
      setActiveBookId(bId);
      setActiveFileBook({
        title: name,
        meta: `PDF · ${doc.numPages} стр. · ${(blob.size / 1024 / 1024).toFixed(2)} МБ`,
        pages: null,
      });
      setTocItems([]);
      // Extract PDF outline / chapters asynchronously
      void (async () => {
        try {
          const outline = await doc.getOutline();
          if (!Array.isArray(outline) || !outline.length) return;
          const items: TocItem[] = [];
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const walk = async (nodes: any[], depth = 0) => {
            for (const node of nodes) {
              if (items.length >= 150) break;
              let pageIdx = -1;
              try {
                const dest =
                  typeof node.dest === 'string'
                    ? await doc.getDestination(node.dest)
                    : node.dest;
                if (Array.isArray(dest) && dest[0]) {
                  pageIdx = await doc.getPageIndex(dest[0]);
                }
              } catch {
                pageIdx = -1;
              }
              const title = String(node.title || '').trim();
              if (title && pageIdx >= 0 && pageIdx < doc.numPages) {
                items.push({
                  title: depth > 0 ? `${'  '.repeat(Math.min(depth, 2))}${title}` : title,
                  page: pageIdx,
                });
              }
              if (Array.isArray(node.items) && node.items.length) {
                await walk(node.items, depth + 1);
              }
            }
          };
          await walk(outline);
          if (items.length) setTocItems(items);
        } catch {
          // PDF has no readable outline
        }
      })();
      const saved = loadJSON<Record<string, { page: number }>>(STORAGE_KEYS.abProgress, {})[name];
      setCurrentPage(saved ? Math.min(doc.numPages - 1, saved.page || 0) : 0);
    },
    []
  );

  const loadEpubBlob = useCallback(async (blob: Blob, name: string, bId: string | null) => {
    if (!window.JSZip) throw new Error('JSZip ещё загружается');
    const zip = await window.JSZip.loadAsync(blob);
    const htmlFiles = Object.keys(zip.files)
      .filter(k => /\.(xhtml|html|htm)$/i.test(k))
      .sort();
    const pages: ReaderPage[] = [];
    const toc: TocItem[] = [];
    for (const path of htmlFiles) {
      const content = await zip.files[path].async('string');
      const doc = new DOMParser().parseFromString(content, 'text/html');
      const title = doc.querySelector('h1, h2, title')?.textContent?.trim() || '';
      const text = (doc.body?.innerText || '').trim();
      if (!text) continue;
      const chunks = paginateText(text);
      if (title) {
        chunks[0].chapter = title;
        toc.push({ title, page: pages.length });
      }
      pages.push(...chunks);
    }
    setActivePdfDoc(null);
    setActiveBookId(bId);
    setTocItems(toc);
    const safePages = pages.length ? pages : [{ chapter: '', text: ['Не удалось извлечь текст из EPUB.'] }];
    setActiveFileBook({ title: name, meta: `EPUB · ${safePages.length} стр.`, pages: safePages });
    const saved = loadJSON<Record<string, { page: number }>>(STORAGE_KEYS.abProgress, {})[name];
    setCurrentPage(saved ? Math.min(safePages.length - 1, saved.page || 0) : 0);
  }, []);

  const handleOpenFile = useCallback(
    async (file: File) => {
      const ext = (file.name.split('.').pop() || '').toLowerCase();
      const targetBookId = activeBookId;
      const displayTitle = targetBookId && activeFileBook ? activeFileBook.title : file.name;
      setActivePdfDoc(null);

      if (ext === 'pdf') {
        try {
          await loadPdfBlob(file, displayTitle, targetBookId);
        } catch {
          setActiveFileBook({
            title: file.name,
            meta: 'Ошибка PDF',
            pages: [{ chapter: 'Не удалось открыть PDF', text: ['Попробуйте выбрать файл снова.'] }],
          });
        }
      } else if (ext === 'epub') {
        try {
          await loadEpubBlob(file, displayTitle, targetBookId);
        } catch {
          setActiveFileBook({
            title: file.name,
            meta: 'Ошибка EPUB',
            pages: [{ chapter: 'Не удалось открыть EPUB', text: ['Проверьте целостность файла.'] }],
          });
        }
      } else {
        const rawText = await file.text();
        let extracted = rawText;
        if (ext === 'fb2' || ext === 'xml' || ext === 'html' || ext === 'htm') {
          const doc = new DOMParser().parseFromString(rawText, 'text/html');
          extracted = (doc.body ? doc.body.innerText : rawText) || rawText;
        }
        const pages = paginateText(extracted);
        // Auto-detect chapter headings for TXT / MD / FB2
        const headingRe = /^(#{1,3}\s+.+|(глава|часть|раздел|книга|том|пролог|эпилог|chapter|part|prologue|epilogue)\b.{0,80})$/i;
        const detectedToc: TocItem[] = [];
        pages.forEach((pg, idx) => {
          if (detectedToc.length >= 120) return;
          for (const line of pg.text) {
            const clean = line.trim();
            if (clean.length >= 2 && clean.length <= 90 && headingRe.test(clean)) {
              detectedToc.push({ title: clean.replace(/^#{1,3}\s+/, ''), page: idx });
              break;
            }
          }
        });
        setTocItems(detectedToc);
        setActiveFileBook({
          title: displayTitle,
          meta: `Формат: ${ext.toUpperCase() || 'TXT'} · ${pages.length} стр. · ${(file.size / 1024).toFixed(1)} КБ`,
          pages,
        });
        const saved = loadJSON<Record<string, { page: number }>>(STORAGE_KEYS.abProgress, {})[displayTitle];
        setCurrentPage(saved ? Math.min(pages.length - 1, saved.page || 0) : 0);
      }

      if (targetBookId) {
        await saveFileToDB(targetBookId, file);
        onAttachFileToBook(targetBookId, file.name, file);
      } else {
        saveFileToDB('__last_reader_file__', file).catch(() => {});
      }
    },
    [activeBookId, activeFileBook, loadEpubBlob, loadPdfBlob, onAttachFileToBook]
  );

  // Restore last opened file on first mount (if no explicit book requested)
  useEffect(() => {
    if (restoredRef.current || activeBookRequest) return;
    restoredRef.current = true;
    void (async () => {
      const rec = await getFileFromDB('__last_reader_file__');
      if (!rec?.blob) return;
      const ext = (rec.name.split('.').pop() || '').toLowerCase();
      try {
        if (ext === 'pdf' && window.pdfjsLib) await loadPdfBlob(rec.blob, rec.name, null);
        else if (ext === 'epub' && window.JSZip) await loadEpubBlob(rec.blob, rec.name, null);
        else if (ext !== 'pdf' && ext !== 'epub') {
          const pages = paginateText(await rec.blob.text());
          setActiveFileBook({
            title: rec.name,
            meta: `Формат: ${ext.toUpperCase() || 'TXT'} (сохранено)`,
            pages,
          });
          const saved = loadJSON<Record<string, { page: number }>>(STORAGE_KEYS.abProgress, {})[rec.name];
          setCurrentPage(saved ? Math.min(pages.length - 1, saved.page || 0) : 0);
        }
      } catch {
        // ignore restore errors
      }
    })();
  }, [activeBookRequest, loadEpubBlob, loadPdfBlob]);

  // Open requested book from Home dashboard
  useEffect(() => {
    if (!activeBookRequest) return;
    restoredRef.current = true;
    void (async () => {
      let rec: { blob: Blob; name: string } | null = await getFileFromDB(activeBookRequest.bookId);
      if (!rec?.blob && onRequestCloudFile) {
        try {
          const cloudFile = await onRequestCloudFile(activeBookRequest.bookId);
          if (cloudFile) {
            rec = cloudFile;
          }
        } catch {
          // fallback to summary text if offline or unauthorized
        }
      }
      const lower = (rec?.name || '').toLowerCase();
      try {
        if (rec?.blob && lower.endsWith('.pdf') && window.pdfjsLib) {
          await loadPdfBlob(rec.blob, activeBookRequest.title, activeBookRequest.bookId);
          return;
        }
        if (rec?.blob && lower.endsWith('.epub') && window.JSZip) {
          await loadEpubBlob(rec.blob, activeBookRequest.title, activeBookRequest.bookId);
          return;
        }
        if (rec?.blob && !lower.endsWith('.pdf') && !lower.endsWith('.epub')) {
          const rawText = await rec.blob.text();
          let extracted = rawText;
          if (/\.(fb2|xml|html|htm)$/i.test(lower)) {
            const doc = new DOMParser().parseFromString(rawText, 'text/html');
            extracted = (doc.body ? doc.body.innerText : rawText) || rawText;
          }
          const pages = paginateText(extracted);
          setActivePdfDoc(null);
          setActiveBookId(activeBookRequest.bookId);
          setActiveFileBook({
            title: activeBookRequest.title,
            meta: `${activeBookRequest.author} · ${pages.length} стр.`,
            pages,
          });
          const saved = loadJSON<Record<string, { page: number }>>(STORAGE_KEYS.abProgress, {})[
            activeBookRequest.title
          ];
          setCurrentPage(saved ? Math.min(pages.length - 1, saved.page || 0) : 0);
          return;
        }
      } catch {
        // fallback to summary text
      }
      setActivePdfDoc(null);
      setActiveBookId(activeBookRequest.bookId);
      const pages: ReaderPage[] = [
        { chapter: 'Описание', text: [activeBookRequest.desc || 'Описание отсутствует.'] },
      ];
      setActiveFileBook({
        title: activeBookRequest.title,
        meta: `${activeBookRequest.author} · ${activeBookRequest.genre}`,
        pages,
      });
      const saved = loadJSON<Record<string, { page: number }>>(STORAGE_KEYS.abProgress, {})[
        activeBookRequest.title
      ];
      setCurrentPage(saved ? Math.min(pages.length - 1, saved.page || 0) : 0);
    })();
  }, [activeBookRequest, loadEpubBlob, loadPdfBlob, onRequestCloudFile]);

  // Save reading progress on page change
  useEffect(() => {
    if (totalPages > 0) {
      saveProgress(bookKey, currentPage, totalPages, activeBookId);
    }
  }, [bookKey, currentPage, totalPages, activeBookId, saveProgress]);

  // Lazily extract structured text for current PDF page(s) when reading in Text mode
  useEffect(() => {
    if (!activePdfDoc || pdfViewMode !== 'text') {
      setPdfTextExtracting(false);
      return;
    }
    let cancelled = false;
    const targets =
      spreadMode && currentPage + 1 < activePdfDoc.numPages
        ? [currentPage, currentPage + 1]
        : [currentPage];
    const missing = targets.filter(p => !pdfExtractedPages[p]);
    if (!missing.length) return;

    setPdfTextExtracting(true);
    void (async () => {
      try {
        const updates: Record<number, ReaderPage> = {};
        for (const pIdx of missing) {
          if (cancelled) return;
          const page = await activePdfDoc.getPage(pIdx + 1);
          const content = await page.getTextContent();
          const paragraphs = extractPdfPageParagraphs(content);
          const flat = paragraphs.join(' ').replace(/\s+/g, ' ');
          pdfTextCacheRef.current.set(pIdx + 1, flat);
          updates[pIdx] = {
            chapter: `Стр. ${pIdx + 1}`,
            text: paragraphs,
          };
        }
        if (!cancelled && Object.keys(updates).length > 0) {
          setPdfExtractedPages(prev => ({ ...prev, ...updates }));
        }
      } catch {
        // ignore extraction errors
      } finally {
        if (!cancelled) setPdfTextExtracting(false);
      }
    })();

    return () => {
      cancelled = true;
      setPdfTextExtracting(false);
    };
  }, [activePdfDoc, pdfViewMode, currentPage, spreadMode, pdfExtractedPages]);

  // Render PDF page(s) when in PDF view mode
  useEffect(() => {
    const paper = paperRef.current;
    if (!activePdfDoc || !paper || pdfViewMode !== 'pdf') return;
    let cancelled = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let activeRenderTask: any = null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let activeTextLayerTask: any = null;

    const isCancelledError = (err: unknown): boolean => {
      if (!err || typeof err !== 'object') return false;
      const e = err as { name?: string; message?: string };
      return (
        e.name === 'RenderingCancelledException' ||
        e.name === 'AbortException' ||
        /rendering cancelled/i.test(String(e.message || ''))
      );
    };

    const clearPdfNodes = () => {
      paper.querySelectorAll('[data-pdf-page]').forEach(el => el.remove());
    };

    void (async () => {
      try {
        clearPdfNodes();
        const pNum = currentPage + 1;
        const pagesToRender = spreadMode && pNum < activePdfDoc.numPages ? [pNum, pNum + 1] : [pNum];
      const gap = pagesToRender.length === 2 ? 24 : 0;
      const availW = Math.max(220, ((paper.clientWidth || 820) - 64 - gap) / pagesToRender.length);
      const availH = Math.max(300, (paper.clientHeight || 560) - 32);

      const rowWrap = document.createElement('div');
      rowWrap.dataset.pdfPage = 'row';
      rowWrap.style.display = 'flex';
      rowWrap.style.flexDirection = 'row';
      rowWrap.style.alignItems = 'flex-start';
      rowWrap.style.gap = '24px';
      rowWrap.style.margin = '0 auto';
      rowWrap.style.flexShrink = '0';
      paper.appendChild(rowWrap);

      for (const num of pagesToRender) {
        if (cancelled) return;
        const page = await activePdfDoc.getPage(num);
        if (cancelled) return;
        const baseVp = page.getViewport({ scale: 1 });
        const fitScale = Math.min(availW / baseVp.width, availH / baseVp.height);
        const cssScale = fitScale * zoom;
        const cssVp = page.getViewport({ scale: cssScale });
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const renderVp = page.getViewport({ scale: cssScale * dpr });

        const wrap = document.createElement('div');
        wrap.dataset.pdfPage = String(num);
        wrap.style.position = 'relative';
        wrap.style.margin = '0';
        wrap.style.boxShadow = '0 4px 18px rgba(0,0,0,0.1)';
        wrap.style.borderRadius = '4px';
        wrap.style.overflow = 'hidden';
        wrap.style.background = paperTheme === 'dark' ? '#0b0b0d' : '#fff';
        wrap.style.flexShrink = '0';
        wrap.style.width = `${Math.floor(cssVp.width)}px`;
        wrap.style.height = `${Math.floor(cssVp.height)}px`;

        const canvas = document.createElement('canvas');
        canvas.style.display = 'block';
        canvas.style.width = '100%';
        canvas.style.height = '100%';
        if (paperTheme === 'dark') {
          canvas.style.filter = 'invert(0.92) hue-rotate(180deg)';
        } else if (paperTheme === 'sepia') {
          canvas.style.filter = 'sepia(0.22)';
        }
        canvas.width = Math.floor(renderVp.width);
        canvas.height = Math.floor(renderVp.height);

        const textLayer = document.createElement('div');
        textLayer.className = 'textLayer';
        textLayer.style.setProperty('--scale-factor', String(cssVp.scale));

        // Page-anchored drawing canvas: scrolls & scales with this exact PDF page
        const pageIdx = num - 1;
        const drawCanvas = document.createElement('canvas');
        drawCanvas.dataset.drawPage = String(pageIdx);
        drawCanvas.style.position = 'absolute';
        drawCanvas.style.inset = '0';
        drawCanvas.style.width = '100%';
        drawCanvas.style.height = '100%';
        drawCanvas.style.zIndex = '5';
        drawCanvas.style.touchAction = 'none';
        drawCanvas.style.mixBlendMode = 'multiply';
        drawCanvas.style.pointerEvents = drawModeRef.current ? 'auto' : 'none';
        drawCanvas.style.cursor = drawModeRef.current
          ? drawToolRef.current === 'eraser'
            ? 'cell'
            : 'crosshair'
          : 'default';

        let localDrawing = false;
        let localStroke: MarkerStroke | null = null;
        let localEraseStart: MarkerStroke[] | null = null;
        let localEraseWorking: MarkerStroke[] | null = null;
        let localErasedAny = false;
        let localRaf: number | null = null;

        const scheduleLocalRedraw = (entry: PageDrawing | undefined, active: MarkerStroke | null) => {
          if (localRaf !== null) return;
          localRaf = requestAnimationFrame(() => {
            localRaf = null;
            renderDrawingToCanvas(drawCanvas, entry, active, 1);
          });
        };

        const getNormPt = (ev: PointerEvent): MarkerPoint => {
          const rect = drawCanvas.getBoundingClientRect();
          return {
            x: Math.max(0, Math.min(1, (ev.clientX - rect.left) / (rect.width || 1))),
            y: Math.max(0, Math.min(1, (ev.clientY - rect.top) / (rect.height || 1))),
          };
        };

        const eraseLocalAt = (pt: MarkerPoint) => {
          if (!localEraseWorking || !localEraseWorking.length) return;
          const radius = Math.max(0.018, drawWidthRef.current * 1.4);
          const remaining = localEraseWorking.filter(s => !strokeIntersectsEraser(s, pt, radius));
          if (remaining.length !== localEraseWorking.length) {
            localErasedAny = true;
            localEraseWorking = remaining;
            scheduleLocalRedraw(remaining, null);
          }
        };

        drawCanvas.addEventListener('pointerdown', ev => {
          if (!drawModeRef.current || ev.button > 0) return;
          ev.preventDefault();
          ev.stopPropagation();
          localDrawing = true;
          try {
            drawCanvas.setPointerCapture(ev.pointerId);
          } catch {
            // ignore
          }
          const pt = getNormPt(ev);
          const k = `${bookKeyRef.current}::p${pageIdx}`;
          if (drawToolRef.current === 'eraser') {
            const startStrokes = getStrokes(drawingsMapRef.current[k]);
            localEraseStart = startStrokes;
            localEraseWorking = [...startStrokes];
            localErasedAny = false;
            eraseLocalAt(pt);
            return;
          }
          localStroke = {
            color: drawColorRef.current,
            width: drawWidthRef.current,
            points: [pt],
          };
          renderDrawingToCanvas(drawCanvas, drawingsMapRef.current[k], localStroke, 1);
        });

        drawCanvas.addEventListener('pointermove', ev => {
          if (!drawModeRef.current || !localDrawing) return;
          ev.preventDefault();
          const pt = getNormPt(ev);
          if (drawToolRef.current === 'eraser') {
            eraseLocalAt(pt);
            return;
          }
          if (!localStroke) return;
          const last = localStroke.points[localStroke.points.length - 1];
          if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) > 0.003) {
            localStroke.points.push(pt);
            const k = `${bookKeyRef.current}::p${pageIdx}`;
            scheduleLocalRedraw(drawingsMapRef.current[k], localStroke);
          }
        });

        const endLocalStroke = (ev: PointerEvent) => {
          if (!localDrawing) return;
          localDrawing = false;
          if (localRaf !== null) {
            cancelAnimationFrame(localRaf);
            localRaf = null;
          }
          try {
            drawCanvas.releasePointerCapture(ev.pointerId);
          } catch {
            // ignore
          }
          if (drawToolRef.current === 'eraser') {
            const startStrokes = localEraseStart;
            const working = localEraseWorking;
            localEraseStart = null;
            localEraseWorking = null;
            if (localErasedAny && startStrokes && working) {
              localErasedAny = false;
              replaceStrokes(pageIdx, working, startStrokes);
            }
            return;
          }
          const finished = localStroke;
          localStroke = null;
          if (finished && finished.points.length > 0) {
            commitStroke(pageIdx, finished);
          } else {
            const k = `${bookKeyRef.current}::p${pageIdx}`;
            renderDrawingToCanvas(drawCanvas, drawingsMapRef.current[k], null, 1);
          }
        };

        drawCanvas.addEventListener('pointerup', endLocalStroke);
        drawCanvas.addEventListener('pointercancel', endLocalStroke);

        wrap.appendChild(canvas);
        wrap.appendChild(textLayer);
        wrap.appendChild(drawCanvas);
        rowWrap.appendChild(wrap);

        // Immediately replay any saved strokes for this page at the current zoom scale
        renderDrawingToCanvas(
          drawCanvas,
          drawingsMapRef.current[`${bookKeyRef.current}::p${pageIdx}`],
          null,
          1
        );

        const ctx = canvas.getContext('2d');
        if (ctx) {
          if (cancelled) return;
          activeRenderTask = page.render({ canvasContext: ctx, viewport: renderVp });
          await activeRenderTask.promise;
          activeRenderTask = null;
        }
        if (cancelled) return;
        const textContent = await page.getTextContent();
        if (cancelled) return;
        pdfTextCacheRef.current.set(
          num,
          textContent.items
            .map((it: { str: string }) => it.str)
            .join(' ')
            .replace(/\s+/g, ' ')
        );
        if (window.pdfjsLib?.renderTextLayer) {
          activeTextLayerTask = window.pdfjsLib.renderTextLayer({
            textContentSource: textContent,
            container: textLayer,
            viewport: cssVp,
            textDivs: [],
          });
          await activeTextLayerTask.promise;
          activeTextLayerTask = null;
        }
        if (cancelled) return;
        if (searchQueryRef.current.trim()) {
          applyPdfHighlights(wrap, searchQueryRef.current);
        }
      }

      if (!cancelled && searchQueryRef.current.trim()) {
        const firstHit = paper.querySelector('mark.ab-pdf-hit');
        firstHit?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
      } catch (err) {
        if (!cancelled && !isCancelledError(err)) {
          console.error('PDF render error:', err);
        }
      }
    })();

    return () => {
      cancelled = true;
      try {
        activeRenderTask?.cancel?.();
      } catch {
        // ignore cancel errors
      }
      try {
        activeTextLayerTask?.cancel?.();
      } catch {
        // ignore cancel errors
      }
      activeRenderTask = null;
      activeTextLayerTask = null;
      clearPdfNodes();
    };
  }, [activePdfDoc, pdfViewMode, paperTheme, currentPage, spreadMode, zoom, isFullscreen, drawerOpen, leftNavOpen, commitStroke, replaceStrokes]);

  // Keep PDF overlay canvases synced with drawMode and drawingsMap updates (without re-rendering PDF)
  useEffect(() => {
    const paper = paperRef.current;
    if (!paper || !activePdfDoc) return;
    const canvases = paper.querySelectorAll<HTMLCanvasElement>('canvas[data-draw-page]');
    canvases.forEach(canvas => {
      canvas.style.pointerEvents = drawMode ? 'auto' : 'none';
      canvas.style.cursor = drawMode ? (drawTool === 'eraser' ? 'cell' : 'crosshair') : 'default';
      const pIdx = Number(canvas.dataset.drawPage);
      if (!Number.isNaN(pIdx)) {
        renderDrawingToCanvas(
          canvas,
          drawingsMap[`${bookKey}::p${pIdx}`],
          null,
          1
        );
      }
    });
  }, [activePdfDoc, bookKey, drawMode, drawTool, drawingsMap, zoom]);

  // Immediate highlight update for PDF & text hits on the currently visible page(s)
  useEffect(() => {
    const paper = paperRef.current;
    if (!paper) return;
    if (activePdfDoc) {
      applyPdfHighlights(paper, searchQuery);
    }
    if (searchQuery.trim()) {
      const frame = requestAnimationFrame(() => {
        const hit = paper.querySelector('mark.ab-pdf-hit, mark.ab-hit');
        hit?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [searchQuery, searchCursor, currentPage, activePdfDoc, spreadMode]);

  // Search rebuild
  useEffect(() => {
    const q = searchQuery.trim().replace(/\s+/g, ' ').toLowerCase();
    if (!q) {
      setSearchMatches([]);
      setSearchCursor(0);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const matches: number[] = [];
      if (activePdfDoc) {
        for (let p = 1; p <= activePdfDoc.numPages; p++) {
          if (cancelled) return;
          let txt = pdfTextCacheRef.current.get(p);
          if (txt === undefined) {
            try {
              const page = await activePdfDoc.getPage(p);
              const content = await page.getTextContent();
              const extracted: string = content.items
                .map((it: { str: string }) => it.str)
                .join(' ')
                .replace(/\s+/g, ' ');
              txt = extracted;
              pdfTextCacheRef.current.set(p, extracted);
            } catch {
              txt = '';
            }
          }
          if (txt && txt.toLowerCase().includes(q)) matches.push(p - 1);
        }
      } else if (activeFileBook?.pages) {
        activeFileBook.pages.forEach((p, idx) => {
          const hay = `${p.chapter || ''} ${(p.text || []).join(' ')}`.replace(/\s+/g, ' ').toLowerCase();
          if (hay.includes(q)) matches.push(idx);
        });
      }
      if (cancelled) return;
      setSearchMatches(matches);
      if (matches.length) {
        const onCurrentIdx = matches.findIndex(
          pg => pg === currentPage || (spreadMode && pg === currentPage + 1)
        );
        if (onCurrentIdx !== -1) {
          setSearchCursor(onCurrentIdx);
        } else {
          setSearchCursor(0);
          setCurrentPage(matches[0]);
        }
      } else {
        setSearchCursor(0);
      }
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, activePdfDoc, activeFileBook]);

  // Fullscreen management
  const exitFullscreen = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    setIsFullscreen(false);
    document.body.classList.remove('reader-fullscreen-active');
  }, []);

  const toggleFullscreen = () => {
    if (isFullscreen || document.fullscreenElement) {
      exitFullscreen();
    } else {
      setIsFullscreen(true);
      document.body.classList.add('reader-fullscreen-active');
      cardRef.current?.requestFullscreen?.().catch(() => {});
    }
  };

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement && isFullscreen) {
        setIsFullscreen(false);
        document.body.classList.remove('reader-fullscreen-active');
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [isFullscreen]);

  // Keyboard navigation & reading shortcuts (layout-independent via e.code)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyF') {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }
      if (e.key === 'Escape') {
        if (searchOpen) {
          setSearchOpen(false);
          return;
        }
        if (drawerOpen) {
          setDrawerOpen(false);
          return;
        }
        if (isFullscreen) {
          exitFullscreen();
          return;
        }
      }
      const el = document.activeElement as HTMLElement | null;
      const tag = (el?.tagName || '').toUpperCase();
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || el?.isContentEditable) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const step = spreadMode ? 2 : 1;
      if (e.key === 'ArrowLeft' && currentPage > 0) {
        setCurrentPage(p => Math.max(0, p - step));
      } else if (e.key === 'ArrowRight' && currentPage < totalPages - 1) {
        setCurrentPage(p => Math.min(totalPages - 1, p + step));
      } else if (e.code === 'KeyB') {
        toggleBookmarkRef.current();
      } else if (e.code === 'KeyT') {
        setDrawerOpen(prev => {
          if (prev && drawerTab === 'toc') return false;
          setDrawerTab('toc');
          return true;
        });
      } else if (e.code === 'KeyF') {
        toggleFullscreenRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [currentPage, drawerOpen, drawerTab, exitFullscreen, isFullscreen, searchOpen, spreadMode, totalPages]);

  // Reset vertical scroll when switching pages
  useEffect(() => {
    if (paperRef.current) {
      paperRef.current.scrollTop = 0;
    }
  }, [currentPage]);

  // Scroll wheel & trackpad page turning with gesture latch (prevents inertia runaway)
  useEffect(() => {
    const paper = paperRef.current;
    if (!paper) return;

    const GESTURE_GAP_MS = 180;
    const COOLDOWN_MS = 520;
    const EDGE_PAUSE_MS = 380;
    const VERT_THRESHOLD = 150;
    const HORIZ_THRESHOLD = 120;

    const normDelta = (val: number, mode: number) => {
      if (mode === 1) return val * 32; // DOM_DELTA_LINE
      if (mode === 2) return val * 400; // DOM_DELTA_PAGE
      return val;
    };

    const onWheel = (e: WheelEvent) => {
      if (drawModeRef.current) return;
      const dy = normDelta(e.deltaY, e.deltaMode);
      const dx = normDelta(e.deltaX, e.deltaMode);

      // Smooth pinch-to-zoom / Ctrl+Wheel zoom
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const deltaZoom = Math.max(-0.08, Math.min(0.08, -dy * 0.0035));
        if (Math.abs(deltaZoom) < 0.002) return;
        setZoom(prev => {
          const next = Math.max(0.4, Math.min(4.0, Number((prev + deltaZoom).toFixed(2))));
          localStorage.setItem(STORAGE_KEYS.readerZoom, String(next));
          return next;
        });
        return;
      }

      const { currentPage: page, spreadMode: spread, totalPages: total } = navStateRef.current;
      if (total <= 1) return;

      const now = Date.now();
      const ws = wheelStateRef.current;
      const dt = now - ws.lastEventAt;
      ws.lastEventAt = now;

      // Reset gesture state only after scrolling fully stops
      if (dt > GESTURE_GAP_MS) {
        ws.accumX = 0;
        ws.accumY = 0;
        ws.turnedInGesture = false;
      }

      const step = spread ? 2 : 1;
      const canScrollX = paper.scrollWidth > paper.clientWidth + 4;
      const canScrollY = paper.scrollHeight > paper.clientHeight + 4;
      const atTop = paper.scrollTop <= 2;
      const atBottom = paper.scrollTop + paper.clientHeight >= paper.scrollHeight - 2;

      // Horizontal trackpad swipe (only when not panning zoomed content horizontally)
      if (!canScrollX && Math.abs(dx) > 4 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        const canTurnRight = dx > 0 && page < total - 1;
        const canTurnLeft = dx < 0 && page > 0;
        if (canTurnRight || canTurnLeft) {
          e.preventDefault();
          if (ws.turnedInGesture || now - ws.lastTurnAt < COOLDOWN_MS) return;
          const dirX = dx > 0 ? 1 : -1;
          if (ws.lastDirX !== dirX) {
            ws.accumX = 0;
            ws.lastDirX = dirX;
          }
          ws.accumX += dx;
          if (Math.abs(ws.accumX) >= HORIZ_THRESHOLD) {
            ws.turnedInGesture = true;
            ws.lastTurnAt = now;
            ws.accumX = 0;
            ws.accumY = 0;
            setCurrentPage(p => (dirX > 0 ? Math.min(total - 1, p + step) : Math.max(0, p - step)));
          }
        }
        return;
      }

      // Vertical scroll inside a tall page: let browser scroll freely and pause briefly on reaching edge
      const scrollingDown = dy > 0;
      const scrollingUp = dy < 0;
      if (canScrollY && ((scrollingDown && !atBottom) || (scrollingUp && !atTop))) {
        ws.accumY = 0;
        ws.turnedInGesture = true;
        ws.edgePauseUntil = now + EDGE_PAUSE_MS;
        return;
      }

      // At vertical edge (or page fits vertically): accumulate deliberate gesture to turn one page
      const canTurnNext = scrollingDown && atBottom && page < total - 1;
      const canTurnPrev = scrollingUp && atTop && page > 0;
      if (!canTurnNext && !canTurnPrev) return;

      e.preventDefault();
      if (ws.turnedInGesture || now - ws.lastTurnAt < COOLDOWN_MS || now < ws.edgePauseUntil) {
        return;
      }

      const dirY = scrollingDown ? 1 : -1;
      if (ws.lastDirY !== dirY) {
        ws.accumY = 0;
        ws.lastDirY = dirY;
      }
      ws.accumY += dy;

      if (Math.abs(ws.accumY) >= VERT_THRESHOLD) {
        ws.turnedInGesture = true;
        ws.lastTurnAt = now;
        ws.accumY = 0;
        ws.accumX = 0;
        setCurrentPage(p => (dirY > 0 ? Math.min(total - 1, p + step) : Math.max(0, p - step)));
      }
    };

    paper.addEventListener('wheel', onWheel, { passive: false });
    return () => paper.removeEventListener('wheel', onWheel);
  }, []);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (drawMode || e.touches.length !== 1) return;
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (drawMode || !touchStartRef.current || totalPages <= 1) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStartRef.current.x;
    const dy = t.clientY - touchStartRef.current.y;
    touchStartRef.current = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    const now = Date.now();
    if (now - wheelStateRef.current.lastTurnAt < 380) return;
    wheelStateRef.current.lastTurnAt = now;
    const step = spreadMode ? 2 : 1;
    if (dx < 0 && currentPage < totalPages - 1) {
      setCurrentPage(p => Math.min(totalPages - 1, p + step));
    } else if (dx > 0 && currentPage > 0) {
      setCurrentPage(p => Math.max(0, p - step));
    }
  };

  const updateZoom = (next: number) => {
    const clamped = Math.max(0.4, Math.min(4.0, Number(next.toFixed(2))));
    setZoom(clamped);
    localStorage.setItem(STORAGE_KEYS.readerZoom, String(clamped));
  };

  const cyclePaperTheme = () => {
    const order: PaperTheme[] = ['light', 'sepia', 'dark'];
    const next = order[(order.indexOf(paperTheme) + 1) % order.length];
    setPaperTheme(next);
    localStorage.setItem(STORAGE_KEYS.abPaper, next);
  };

  const toggleBookmark = () => {
    const isAdding = !bookmarksMap[pageKey];
    let snippet = '';
    if (isAdding) {
      if (activePdfDoc) {
        snippet = (pdfTextCacheRef.current.get(currentPage + 1) || '').replace(/\s+/g, ' ').trim().slice(0, 96);
      } else if (activeFileBook?.pages?.[currentPage]) {
        const pg = activeFileBook.pages[currentPage];
        snippet = `${pg.chapter ? `${pg.chapter} ` : ''}${pg.text.join(' ')}`.replace(/\s+/g, ' ').trim().slice(0, 96);
      }
    }
    setBookmarksMap(prev => {
      const next = { ...prev };
      if (next[pageKey]) delete next[pageKey];
      else next[pageKey] = true;
      saveJSON(STORAGE_KEYS.abBookmarks, next);
      return next;
    });
    setBookmarkSnippets(prev => {
      const next = { ...prev };
      if (isAdding && snippet) next[pageKey] = snippet;
      else delete next[pageKey];
      saveJSON(STORAGE_KEYS.abBookmarkSnippets, next);
      return next;
    });
    onReaderDataChange?.();
  };
  const toggleBookmarkRef = useRef(toggleBookmark);
  toggleBookmarkRef.current = toggleBookmark;
  const toggleFullscreenRef = useRef(toggleFullscreen);
  toggleFullscreenRef.current = toggleFullscreen;

  const handleNoteChange = (val: string) => {
    setNotesMap(prev => {
      const next = { ...prev, [pageKey]: val };
      pendingNotesRef.current = next;
      return next;
    });
    if (noteSaveTimerRef.current !== null) {
      window.clearTimeout(noteSaveTimerRef.current);
    }
    noteSaveTimerRef.current = window.setTimeout(() => {
      noteSaveTimerRef.current = null;
      if (pendingNotesRef.current) {
        saveJSON(STORAGE_KEYS.abNotes, pendingNotesRef.current);
        pendingNotesRef.current = null;
        onReaderDataChange?.();
      }
    }, 400);
  };

  const handleUndoStroke = () => {
    const snap = drawUndoStackRef.current.pop();
    if (snap) {
      setUndoDepth(drawUndoStackRef.current.length);
      setDrawingsMap(prev => {
        const next: Record<string, PageDrawing> = { ...prev };
        if (!snap.prev || snap.prev.length === 0) delete next[snap.key];
        else next[snap.key] = snap.prev;
        drawingsMapRef.current = next;
        saveJSON(STORAGE_KEYS.abDrawings, next);
        return next;
      });
      onReaderDataChange?.();
      return;
    }
    // Fallback for strokes saved in a previous session
    const visiblePages = spreadMode && currentPage + 1 < totalPages ? [currentPage, currentPage + 1] : [currentPage];
    const preferred =
      lastDrawnPageRef.current !== null && visiblePages.includes(lastDrawnPageRef.current)
        ? lastDrawnPageRef.current
        : visiblePages[visiblePages.length - 1];
    const ordered = [preferred, ...visiblePages.filter(p => p !== preferred)];
    const targetPage = ordered.find(p => getStrokes(drawingsMap[`${bookKey}::p${p}`]).length > 0);
    if (targetPage === undefined) return;
    const k = `${bookKey}::p${targetPage}`;
    setDrawingsMap(prev => {
      const strokes = getStrokes(prev[k]);
      const next: Record<string, PageDrawing> = { ...prev };
      if (strokes.length <= 1) delete next[k];
      else next[k] = strokes.slice(0, -1);
      drawingsMapRef.current = next;
      saveJSON(STORAGE_KEYS.abDrawings, next);
      return next;
    });
    onReaderDataChange?.();
  };

  const handleClearDrawing = () => {
    const visiblePages = spreadMode && currentPage + 1 < totalPages ? [currentPage, currentPage + 1] : [currentPage];
    for (const p of visiblePages) {
      const k = `${bookKey}::p${p}`;
      const existing = getStrokes(drawingsMapRef.current[k]);
      if (existing.length > 0) pushUndoSnapshot(k, existing);
    }
    setDrawingsMap(prev => {
      const next: Record<string, PageDrawing> = { ...prev };
      for (const p of visiblePages) {
        delete next[`${bookKey}::p${p}`];
      }
      drawingsMapRef.current = next;
      saveJSON(STORAGE_KEYS.abDrawings, next);
      return next;
    });
    onReaderDataChange?.();
  };

  const hasUndoableStroke =
    undoDepth > 0 ||
    getStrokes(drawingsMap[`${bookKey}::p${currentPage}`]).length > 0 ||
    (spreadMode && getStrokes(drawingsMap[`${bookKey}::p${currentPage + 1}`]).length > 0);

  const hasAnyVisibleDrawing =
    Boolean(drawingsMap[`${bookKey}::p${currentPage}`]) ||
    (spreadMode && Boolean(drawingsMap[`${bookKey}::p${currentPage + 1}`]));

  const bookmarkItems = buildPageNotesList(bookKey, bookmarksMap, notesMap, bookmarkSnippets);
  const pageNoteItems = bookmarkItems.filter(it => it.note.length > 0);

  const jumpToPageWithReturn = (targetPage: number) => {
    const safeTarget = Math.max(0, Math.min(Math.max(0, totalPages - 1), targetPage));
    if (safeTarget === currentPage) return;
    setReturnPage(currentPage);
    setCurrentPage(safeTarget);
  };

  const handleReturnFromJump = () => {
    if (returnPage === null) return;
    const target = returnPage;
    setReturnPage(null);
    setCurrentPage(Math.max(0, Math.min(Math.max(0, totalPages - 1), target)));
  };

  const paperStyles = {
    light: { stageBg: '#ffffff', stageText: '#1d1d1f', wsBg: '#eceef2' },
    sepia: { stageBg: '#f8f1e3', stageText: '#3d3122', wsBg: '#e8dfd0' },
    dark: { stageBg: '#09090b', stageText: '#f5f5f5', wsBg: '#000000' },
  }[paperTheme];

  const handleIdeaSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = ideaDraft.trim();
    if (!trimmed) return;
    onAddIdea(trimmed, {
      bookId: activeBookId ?? undefined,
      bookTitle: activeFileBook?.title,
      page: totalPages > 0 ? currentPage + 1 : undefined,
    });
    setIdeaDraft('');
  };

  const handleGrabSelection = () => {
    const sel = String(window.getSelection()?.toString() || '').trim();
    if (sel) setIdeaDraft(`«${sel}»`);
  };

  void progressMap;

  return (
    <div
      ref={cardRef}
      onPointerMove={handleThrottledActivity}
      onPointerDown={handleThrottledActivity}
      onWheel={handleThrottledActivity}
      onKeyDown={handleThrottledActivity}
      className={`lib-card overflow-hidden flex flex-col ${
        isFullscreen
          ? 'fixed inset-0 z-[1500] w-screen h-screen rounded-none border-0'
          : 'h-[calc(100dvh-116px)] sm:h-[calc(100dvh-96px)] min-h-[500px]'
      }`}
    >
      {/* Top Toolbar */}
      <div className="flex items-center justify-between gap-2 flex-wrap px-3 sm:px-4 py-2 border-b border-[var(--border)] bg-[var(--surface)] shrink-0">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setLeftNavOpen(v => !v)}
            className={`w-8 h-8 rounded-[10px] border inline-flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
              leftNavOpen
                ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                : 'bg-[var(--surface-subtle)] text-[var(--text)] border-[var(--border)] hover:bg-[var(--surface-hover)]'
            }`}
            title={leftNavOpen ? 'Скрыть панель навигации' : 'Открыть панель навигации'}
            aria-label={leftNavOpen ? 'Скрыть панель навигации' : 'Открыть панель навигации'}
            aria-expanded={leftNavOpen}
          >
            {leftNavOpen ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeft className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              exitFullscreen();
              onBackHome();
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] text-[12px] font-semibold text-[var(--text)] hover:bg-[var(--surface-hover)] cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">На главную</span>
          </button>
          <div className="min-w-0">
            <h2 className="font-serif-book text-[14px] sm:text-[15px] font-bold text-[var(--text)] truncate m-0">
              {activeFileBook ? activeFileBook.title : 'Читалка'}
            </h2>
            <div className="text-[11px] sm:text-[11.5px] text-[var(--text-muted)] truncate">
              {activeFileBook ? activeFileBook.meta : 'Откройте книгу или файл для чтения'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-0.5 sm:pb-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.epub,.txt,.md,.fb2,.html,.htm,.xml,.json,.csv,.rtf"
            hidden
            onChange={e => {
              const f = e.target.files?.[0];
              if (f) void handleOpenFile(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[10px] text-[12px] font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] cursor-pointer whitespace-nowrap shrink-0"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Открыть файл</span>
          </button>

          {activePdfDoc && (
            <div
              className="inline-flex items-center p-0.5 rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] shrink-0"
              role="group"
              aria-label="Режим отображения PDF"
            >
              <button
                type="button"
                onClick={() => setPdfViewMode('pdf')}
                className={`px-2 py-1 rounded-[7px] text-[11px] font-bold cursor-pointer transition-colors whitespace-nowrap ${
                  pdfViewMode === 'pdf'
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)] shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
                title="Показать оригинальную PDF-страницу"
              >
                PDF
              </button>
              <button
                type="button"
                onClick={() => setPdfViewMode('text')}
                className={`px-2 py-1 rounded-[7px] text-[11px] font-bold cursor-pointer transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
                  pdfViewMode === 'text'
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)] shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
                title="Читать как обычный текст"
              >
                <FileText className="w-3 h-3" />
                Текст
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setSearchOpen(v => !v)}
            className={`w-8 h-8 rounded-[10px] border inline-flex items-center justify-center cursor-pointer shrink-0 ${
              searchOpen
                ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                : 'bg-[var(--surface-subtle)] text-[var(--text)] border-[var(--border)] hover:bg-[var(--surface-hover)]'
            }`}
            title="Поиск по книге"
          >
            <Search className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setSpreadMode(v => !v)}
            className={`w-8 h-8 rounded-[10px] border inline-flex items-center justify-center cursor-pointer shrink-0 ${
              spreadMode
                ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                : 'bg-[var(--surface-subtle)] text-[var(--text)] border-[var(--border)] hover:bg-[var(--surface-hover)]'
            }`}
            title="Режим разворота (2 страницы)"
          >
            <BookOpenText className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setDrawMode(v => !v)}
            className={`w-8 h-8 rounded-[10px] border inline-flex items-center justify-center cursor-pointer shrink-0 ${
              drawMode
                ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                : 'bg-[var(--surface-subtle)] text-[var(--text)] border-[var(--border)] hover:bg-[var(--surface-hover)]'
            }`}
            title="Маркер"
          >
            <Highlighter className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (drawerOpen && drawerTab === 'ideas') setDrawerOpen(false);
              else {
                setDrawerOpen(true);
                setDrawerTab('ideas');
              }
            }}
            className={`w-8 h-8 rounded-[10px] border inline-flex items-center justify-center cursor-pointer shrink-0 ${
              drawerOpen && drawerTab === 'ideas'
                ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                : 'bg-[var(--surface-subtle)] text-[var(--text)] border-[var(--border)] hover:bg-[var(--surface-hover)]'
            }`}
            title="Идеи и цитаты"
          >
            <Sparkles className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (drawerOpen && drawerTab === 'toc') setDrawerOpen(false);
              else {
                setDrawerOpen(true);
                setDrawerTab('toc');
              }
            }}
            className={`w-8 h-8 rounded-[10px] border inline-flex items-center justify-center cursor-pointer shrink-0 ${
              drawerOpen && drawerTab === 'toc'
                ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                : 'bg-[var(--surface-subtle)] text-[var(--text)] border-[var(--border)] hover:bg-[var(--surface-hover)]'
            }`}
            title="Оглавление / Главы (T)"
          >
            <ListTree className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (drawerOpen && drawerTab !== 'ideas' && drawerTab !== 'toc') setDrawerOpen(false);
              else {
                setDrawerOpen(true);
                setDrawerTab('note');
              }
            }}
            className={`w-8 h-8 rounded-[10px] border inline-flex items-center justify-center cursor-pointer shrink-0 ${
              drawerOpen && drawerTab !== 'ideas' && drawerTab !== 'toc'
                ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                : 'bg-[var(--surface-subtle)] text-[var(--text)] border-[var(--border)] hover:bg-[var(--surface-hover)]'
            }`}
            title="Заметки и закладки"
          >
            <NotebookPen className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={toggleBookmark}
            className={`w-8 h-8 rounded-[10px] border inline-flex items-center justify-center cursor-pointer shrink-0 ${
              bookmarksMap[pageKey]
                ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                : 'bg-[var(--surface-subtle)] text-[var(--text)] border-[var(--border)] hover:bg-[var(--surface-hover)]'
            }`}
            title="Закладка"
          >
            <Bookmark className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => updateZoom(zoom - 0.15)}
            className="px-2 h-8 rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] text-[12px] font-semibold text-[var(--text)] hover:bg-[var(--surface-hover)] cursor-pointer shrink-0"
            title="Уменьшить"
          >
            A−
          </button>
          <button
            type="button"
            onClick={() => updateZoom(1)}
            className="min-w-[48px] px-2 h-8 rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] text-[12px] font-semibold tabular-nums text-[var(--text)] hover:bg-[var(--surface-hover)] cursor-pointer shrink-0"
            title="Сбросить масштаб"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => updateZoom(zoom + 0.15)}
            className="px-2 h-8 rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] text-[12px] font-semibold text-[var(--text)] hover:bg-[var(--surface-hover)] cursor-pointer shrink-0"
            title="Увеличить"
          >
            A+
          </button>

          <button
            type="button"
            onClick={cyclePaperTheme}
            className="w-8 h-8 rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text)] hover:bg-[var(--surface-hover)] inline-flex items-center justify-center cursor-pointer shrink-0"
            title="Цвет страницы (светлая / сепия / чёрная)"
            aria-label="Переключить цвет страницы"
          >
            <Contrast className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="w-8 h-8 rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text)] hover:bg-[var(--surface-hover)] inline-flex items-center justify-center cursor-pointer shrink-0"
            title={isFullscreen ? 'Выйти из полноэкранного режима' : 'На весь экран'}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Search Bar */}
      {searchOpen && (
        <div className="flex items-center gap-2 px-4 py-2 bg-[var(--surface-subtle)] border-b border-[var(--border)] shrink-0">
          <input
            type="search"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && searchMatches.length) {
                e.preventDefault();
                const delta = e.shiftKey ? -1 : 1;
                const next = (searchCursor + delta + searchMatches.length) % searchMatches.length;
                setSearchCursor(next);
                setCurrentPage(searchMatches[next]);
              }
            }}
            placeholder="Найти слово или фразу в книге..."
            className="lib-input flex-1 px-3 py-1.5"
            autoFocus
          />
          <button
            type="button"
            onClick={() => {
              if (!searchMatches.length) return;
              const next = (searchCursor - 1 + searchMatches.length) % searchMatches.length;
              setSearchCursor(next);
              setCurrentPage(searchMatches[next]);
            }}
            className="w-7 h-7 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] inline-flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-[12px] tabular-nums text-[var(--text-muted)] whitespace-nowrap">
            {searchMatches.length ? `${searchCursor + 1} / ${searchMatches.length}` : '0'}
          </span>
          <button
            type="button"
            onClick={() => {
              if (!searchMatches.length) return;
              const next = (searchCursor + 1) % searchMatches.length;
              setSearchCursor(next);
              setCurrentPage(searchMatches[next]);
            }}
            className="w-7 h-7 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] inline-flex items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSearchMatches([]);
              setSearchOpen(false);
            }}
            className="w-7 h-7 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Highlighter & Eraser Bar */}
      {drawMode && (
        <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap px-4 py-2 bg-[var(--surface-subtle)] border-b border-[var(--border)] text-[12px] shrink-0 animate-page-enter">
          <div className="inline-flex items-center gap-1 p-0.5 rounded-[9px] bg-[var(--surface)] border border-[var(--border)]">
            <button
              type="button"
              onClick={() => setDrawTool('marker')}
              className={`smooth-press px-2 py-1 rounded-[7px] text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                drawTool === 'marker'
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
              title="Маркер"
            >
              <Highlighter className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Маркер</span>
            </button>
            <button
              type="button"
              onClick={() => setDrawTool('eraser')}
              className={`smooth-press px-2 py-1 rounded-[7px] text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                drawTool === 'eraser'
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
              title="Ластик (проведите по штриху, чтобы стереть)"
            >
              <Eraser className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Ластик</span>
            </button>
          </div>

          {drawTool === 'marker' && (
            <>
              <div className="w-px h-4 bg-[var(--border-strong)] mx-0.5 hidden sm:block" />
              {HIGHLIGHTER_COLORS.map(c => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    setDrawColor(c);
                    setDrawTool('marker');
                    localStorage.setItem(STORAGE_KEYS.markerColor, c);
                  }}
                  className={`w-5 h-5 rounded-full border-2 cursor-pointer transition-transform ${
                    drawColor === c ? 'border-[var(--text)] scale-110' : 'border-transparent'
                  }`}
                  style={{ background: c }}
                  aria-label="Выбрать цвет маркера"
                />
              ))}
            </>
          )}

          <div className="w-px h-4 bg-[var(--border-strong)] mx-0.5" />
          <div className="flex items-center gap-1" title={drawTool === 'eraser' ? 'Размер ластика' : 'Толщина маркера'}>
            {MARKER_WIDTH_PRESETS.map(p => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setDrawWidth(p.norm);
                  localStorage.setItem(STORAGE_KEYS.markerWidth, String(p.norm));
                }}
                title={drawTool === 'eraser' ? `Ластик: ${p.label}` : `Маркер: ${p.label}`}
                className={`smooth-press w-7 h-7 rounded-[8px] border inline-flex items-center justify-center cursor-pointer ${
                  Math.abs(drawWidth - p.norm) < 0.002
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border)] bg-[var(--surface)]'
                }`}
              >
                <span
                  className={`rounded-full ${drawTool === 'eraser' ? 'border border-[var(--text)] bg-transparent' : 'bg-[var(--text)]'}`}
                  style={{ width: `${p.dotPx}px`, height: `${p.dotPx}px` }}
                />
              </button>
            ))}
          </div>

          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              disabled={!hasUndoableStroke}
              onClick={handleUndoStroke}
              className="smooth-press px-2.5 py-1 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-[11.5px] font-semibold text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-40 cursor-pointer disabled:cursor-default"
            >
              Отменить
            </button>
            <button
              type="button"
              disabled={!hasAnyVisibleDrawing}
              onClick={handleClearDrawing}
              className="smooth-press px-2.5 py-1 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-[11.5px] font-semibold text-[var(--text)] hover:text-[var(--danger)] disabled:opacity-40 cursor-pointer disabled:cursor-default"
            >
              Очистить
            </button>
          </div>
        </div>
      )}

      {/* Return-to-previous-page banner after jumping to a bookmark, note, or chapter */}
      {returnPage !== null && returnPage !== currentPage && (
        <div className="flex items-center justify-between gap-2 px-4 py-1.5 bg-[var(--accent-soft)] border-b border-[var(--accent)]/25 text-[12px] shrink-0 animate-page-enter">
          <button
            type="button"
            onClick={handleReturnFromJump}
            className="inline-flex items-center gap-1.5 font-bold text-[var(--accent)] hover:underline cursor-pointer bg-transparent border-0 p-0"
          >
            <CornerUpLeft className="w-3.5 h-3.5 shrink-0" />
            Вернуться на стр. {returnPage + 1}
          </button>
          <button
            type="button"
            onClick={() => setReturnPage(null)}
            aria-label="Скрыть кнопку возврата"
            className="w-6 h-6 rounded-[7px] inline-flex items-center justify-center text-[var(--accent)] hover:bg-[var(--accent)]/10 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative" style={{ background: paperStyles.wsBg }}>
        {/* Left Navigation Panel (Page browser & Chapters) */}
        {leftNavOpen && (
          <aside
            className="animate-drawer-left-in w-[238px] max-w-[82vw] absolute md:relative left-0 top-0 bottom-0 z-20 border-r border-[var(--border-strong)] bg-[var(--modal-bg)] p-3 flex flex-col gap-2.5 shadow-2xl md:shadow-none shrink-0"
            aria-label="Навигация по страницам"
          >
            <div className="flex items-center gap-1.5">
              <div className="flex-1 grid grid-cols-2 gap-0.5 bg-[var(--surface-subtle)] p-1 rounded-[10px]">
                <button
                  type="button"
                  onClick={() => setLeftNavTab('pages')}
                  className={`py-1 text-[11px] font-semibold rounded-[7px] cursor-pointer transition-colors ${
                    leftNavTab === 'pages'
                      ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm'
                      : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  Страницы{totalPages > 0 ? ` (${totalPages})` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => setLeftNavTab('toc')}
                  className={`py-1 text-[11px] font-semibold rounded-[7px] cursor-pointer transition-colors ${
                    leftNavTab === 'toc'
                      ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm'
                      : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  Главы
                </button>
              </div>
              <button
                type="button"
                onClick={() => setLeftNavOpen(false)}
                aria-label="Закрыть панель навигации"
                className="w-7 h-7 rounded-[8px] border border-[var(--border)] bg-[var(--surface-subtle)] inline-flex items-center justify-center text-[var(--text)] cursor-pointer shrink-0 hover:bg-[var(--surface-hover)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {leftNavTab === 'pages' ? (
              <div className="flex-1 overflow-y-auto flex flex-col gap-1.5 pr-0.5">
                {totalPages === 0 ? (
                  <div className="text-[12px] text-[var(--text-muted)] text-center py-8">
                    Откройте книгу, чтобы просматривать страницы
                  </div>
                ) : (
                  Array.from({ length: totalPages }, (_, idx) => {
                    const key = `${bookKey}::p${idx}`;
                    const isActive =
                      idx === currentPage || (spreadMode && idx === currentPage + 1);
                    const hasBm = Boolean(bookmarksMap[key]);
                    const hasNote = Boolean((notesMap[key] || '').trim());
                    const pageObj = activePdfDoc
                      ? pdfExtractedPages[idx]
                      : activeFileBook?.pages?.[idx];
                    const previewText = pageObj
                      ? `${pageObj.chapter ? `${pageObj.chapter} — ` : ''}${pageObj.text.join(' ')}`
                          .replace(/\s+/g, ' ')
                          .trim()
                          .slice(0, 72)
                      : (pdfTextCacheRef.current.get(idx + 1) || '').slice(0, 72);

                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => jumpToPageWithReturn(idx)}
                        className={`text-left px-2.5 py-2 rounded-[10px] border transition-colors cursor-pointer flex flex-col gap-1 ${
                          isActive
                            ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)]'
                            : 'bg-[var(--surface-subtle)] border-transparent text-[var(--text)] hover:bg-[var(--surface-hover)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 w-full">
                          <span className="text-[11.5px] font-bold tabular-nums">
                            Стр. {idx + 1}
                          </span>
                          <span className="inline-flex items-center gap-1 shrink-0">
                            {hasBm && (
                              <Bookmark
                                className="w-3 h-3 fill-current text-[var(--accent)]"
                                aria-label="Закладка"
                              />
                            )}
                            {hasNote && (
                              <NotebookPen
                                className="w-3 h-3 text-[var(--warning)]"
                                aria-label="Есть заметка"
                              />
                            )}
                          </span>
                        </div>
                        {previewText ? (
                          <div className="text-[10.5px] leading-snug text-[var(--text-muted)] line-clamp-2 break-words">
                            {previewText}
                          </div>
                        ) : (
                          <div className="text-[10px] text-[var(--text-muted)] opacity-65">
                            {activePdfDoc ? 'PDF-страница' : 'Перейти'}
                          </div>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto flex flex-col gap-1 pr-0.5">
                {tocItems.length === 0 ? (
                  <div className="text-[12px] text-[var(--text-muted)] text-center py-6 leading-relaxed">
                    В этой книге не найдено оглавление или заголовки глав
                  </div>
                ) : (
                  tocItems.map((ch, idx) => {
                    const nextChPage = tocItems[idx + 1]?.page ?? totalPages;
                    const isCurrent = currentPage >= ch.page && currentPage < nextChPage;
                    return (
                      <button
                        key={`left-${ch.page}-${idx}`}
                        type="button"
                        onClick={() => jumpToPageWithReturn(ch.page)}
                        className={`text-left px-2.5 py-2 rounded-[10px] transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                          isCurrent
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'bg-[var(--surface-subtle)] text-[var(--text)] hover:bg-[var(--surface-hover)]'
                        }`}
                      >
                        <span className="text-[12px] font-semibold leading-snug break-words min-w-0">
                          {ch.title}
                        </span>
                        <span className="text-[10.5px] tabular-nums opacity-70 shrink-0 mt-0.5">
                          {ch.page + 1}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </aside>
        )}

        <div ref={stageRef} className="relative flex-1 overflow-hidden flex flex-col min-w-0" style={{ background: paperStyles.stageBg, color: paperStyles.stageText }}>
          <div
            ref={paperRef}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            className={`font-serif-book w-full h-full overflow-auto px-4 sm:px-8 py-5 sm:py-6 flex items-start ${
              spreadMode ? 'flex-row gap-6' : 'flex-col'
            }`}
          >
            {((!activePdfDoc && activeFileBook?.pages && activeFileBook.pages.length > 0) ||
              (activePdfDoc && pdfViewMode === 'text')) && (() => {
              const showRightCol = spreadMode;
              const baseW = showRightCol ? WIDTH_PRESET_BASE[widthPreset].spread : WIDTH_PRESET_BASE[widthPreset].single;
              const innerGap = 24;
              const availW = Math.max(240, stageWidth - 56);
              const totalBaseW = showRightCol ? baseW * 2 + innerGap : baseW;
              const fitScale = Math.min(1, availW / totalBaseW);
              const visualScale = fitScale * zoom;

              const leftPageData: ReaderPage = activePdfDoc
                ? pdfExtractedPages[currentPage] || {
                    chapter: `Стр. ${currentPage + 1}`,
                    text: [pdfTextExtracting ? 'Извлекаем текст страницы...' : 'Загрузка текста...'],
                  }
                : activeFileBook!.pages![currentPage];
              const hasSecondPage = activePdfDoc
                ? currentPage + 1 < activePdfDoc.numPages
                : Boolean(activeFileBook?.pages?.[currentPage + 1]);
              const rightPageData: ReaderPage | null = hasSecondPage
                ? activePdfDoc
                  ? pdfExtractedPages[currentPage + 1] || {
                      chapter: `Стр. ${currentPage + 2}`,
                      text: [pdfTextExtracting ? 'Извлекаем текст страницы...' : 'Загрузка текста...'],
                    }
                  : activeFileBook!.pages![currentPage + 1]
                : null;

              return (
                <div key={`${bookKey}-${currentPage}-${spreadMode}-${pdfViewMode}`} className="mx-auto flex items-start gap-6 shrink-0 animate-reader-page">
                  <TextPageSheet
                    page={leftPageData}
                    pageIdx={currentPage}
                    baseWidth={baseW}
                    visualScale={visualScale}
                    fontSize={fontSize}
                    fontFamily={fontFamily}
                    lineHeight={lineHeight}
                    searchQuery={searchQuery}
                    drawMode={drawMode}
                    drawTool={drawTool}
                    drawColor={drawColor}
                    drawWidth={drawWidth}
                    paperTheme={paperTheme}
                    drawingEntry={drawingsMap[`${bookKey}::p${currentPage}`]}
                    showDivider={showRightCol}
                    onCommitStroke={commitStroke}
                    onReplaceStrokes={replaceStrokes}
                  />
                  {showRightCol &&
                    (rightPageData ? (
                      <TextPageSheet
                        page={rightPageData}
                        pageIdx={currentPage + 1}
                        baseWidth={baseW}
                        visualScale={visualScale}
                        fontSize={fontSize}
                        fontFamily={fontFamily}
                        lineHeight={lineHeight}
                        searchQuery={searchQuery}
                        drawMode={drawMode}
                        drawTool={drawTool}
                        drawColor={drawColor}
                        drawWidth={drawWidth}
                        paperTheme={paperTheme}
                        drawingEntry={drawingsMap[`${bookKey}::p${currentPage + 1}`]}
                        onCommitStroke={commitStroke}
                        onReplaceStrokes={replaceStrokes}
                      />
                    ) : (
                      <div
                        className="shrink-0 min-h-[220px] flex flex-col items-center justify-center text-center px-6 py-12 rounded-[14px] border border-dashed border-[var(--border-strong)] opacity-60 font-sans"
                        style={{ width: `${Math.ceil(baseW * visualScale)}px` }}
                      >
                        <BookOpenText className="w-6 h-6 mb-2" />
                        <div className="text-[13px] font-semibold">
                          {totalPages === 1 ? 'Конец фрагмента' : 'Последняя страница'}
                        </div>
                        <div className="text-[11.5px] mt-1 max-w-[260px]">
                          {totalPages === 1
                            ? 'Чтобы читать книгу полностью на развороте, откройте её файл через «Открыть файл».'
                            : 'Вы дочитали до конца файла.'}
                        </div>
                      </div>
                    ))}
                </div>
              );
            })()}

            {!activePdfDoc && !activeFileBook && (
              <div className="m-auto flex flex-col items-center justify-center text-center gap-3 p-6 max-w-[420px]">
                <div className="w-14 h-14 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
                  <BookOpen className="w-7 h-7" />
                </div>
                <div className="font-sans text-[17px] font-bold">Откройте книгу</div>
                <div className="font-sans text-[13.5px] leading-relaxed opacity-75">
                  Загрузите PDF, EPUB, TXT, FB2, MD или HTML-файл, либо выберите книгу на главной странице.
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="font-sans inline-flex items-center gap-2 px-4 py-2.5 rounded-[12px] text-[13px] font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] cursor-pointer mt-1"
                >
                  <FolderOpen className="w-4 h-4" />
                  Выбрать файл
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Notes / Ideas / Bookmarks Drawer */}
        {drawerOpen && (
          <aside className="animate-drawer-in w-[312px] max-w-[90vw] absolute sm:relative right-0 top-0 bottom-0 z-20 border-l border-[var(--border-strong)] bg-[var(--modal-bg)] p-3.5 flex flex-col gap-2.5 shadow-xl sm:shadow-none shrink-0">
            <div className="flex items-center gap-1.5">
              <div className="flex-1 grid grid-cols-4 gap-0.5 bg-[var(--surface-subtle)] p-1 rounded-[10px]">
                {(
                  [
                    ['toc', 'Главы'],
                    ['note', 'Зам.'],
                    ['ideas', 'Идеи'],
                    ['bookmarks', 'Закл.'],
                  ] as const
                ).map(([tab, label]) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setDrawerTab(tab)}
                    className={`py-1 text-[10px] font-semibold rounded-[7px] cursor-pointer transition-colors ${
                      drawerTab === tab
                        ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm'
                        : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="w-7 h-7 rounded-[8px] border border-[var(--border)] bg-[var(--surface-subtle)] inline-flex items-center justify-center text-[var(--text)] cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {drawerTab === 'toc' && (
              <div className="flex-1 overflow-y-auto flex flex-col gap-1">
                {tocItems.length === 0 ? (
                  <div className="text-[12px] text-[var(--text-muted)] text-center py-6 leading-relaxed">
                    В этой книге не найдено оглавление или заголовки глав
                  </div>
                ) : (
                  tocItems.map((ch, idx) => {
                    const nextChPage = tocItems[idx + 1]?.page ?? totalPages;
                    const isCurrent = currentPage >= ch.page && currentPage < nextChPage;
                    return (
                      <button
                        key={`${ch.page}-${idx}`}
                        type="button"
                        onClick={() => jumpToPageWithReturn(ch.page)}
                        className={`text-left px-3 py-2 rounded-[10px] transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                          isCurrent
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'bg-[var(--surface-subtle)] text-[var(--text)] hover:bg-[var(--surface-hover)]'
                        }`}
                      >
                        <span className="text-[12px] font-semibold leading-snug break-words min-w-0">
                          {ch.title}
                        </span>
                        <span className="text-[10.5px] tabular-nums opacity-70 shrink-0 mt-0.5">
                          {ch.page + 1}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            )}

            {drawerTab === 'note' && (
              <div className="flex flex-col gap-2.5 flex-1 min-h-0">
                <div className="flex flex-col gap-1.5 shrink-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-bold text-[var(--text)]">
                      Заметка · стр. {currentPage + 1}
                    </span>
                    <span className="text-[10.5px] text-[var(--text-muted)]">автосохранение</span>
                  </div>
                  <textarea
                    value={notesMap[pageKey] || ''}
                    onChange={e => handleNoteChange(e.target.value)}
                    className="lib-input h-[112px] resize-y p-2.5 leading-relaxed text-[12.5px]"
                    placeholder="Допишите свои мысли, цитаты или пометки для этой страницы..."
                  />
                </div>

                <div className="border-t border-[var(--border-strong)] pt-2.5 flex flex-col flex-1 min-h-0 gap-1.5">
                  <div className="flex items-center justify-between text-[11.5px] font-bold text-[var(--text-muted)] shrink-0">
                    <span>Все заметки в книге</span>
                    <span className="tabular-nums">{pageNoteItems.length}</span>
                  </div>
                  <div className="flex-1 overflow-y-auto flex flex-col pr-0.5">
                    {pageNoteItems.length === 0 ? (
                      <div className="text-[11.5px] text-[var(--text-muted)] text-center py-5">
                        Заметок пока нет
                      </div>
                    ) : (
                      pageNoteItems.map((item, idx) => (
                        <button
                          key={`note-${item.page}`}
                          type="button"
                          onClick={() => jumpToPageWithReturn(item.page)}
                          className={`text-left py-2.5 px-2 transition-colors cursor-pointer ${
                            idx < pageNoteItems.length - 1
                              ? 'border-b border-[var(--border-strong)]'
                              : ''
                          } ${
                            item.page === currentPage
                              ? 'bg-[var(--accent-soft)] rounded-[8px]'
                              : 'hover:bg-[var(--surface-subtle)] rounded-[8px]'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 mb-1">
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded-[6px] bg-[var(--accent-soft)] text-[var(--accent)] text-[10.5px] font-bold tabular-nums">
                              Стр. {item.page + 1}
                            </span>
                            {item.page === currentPage && (
                              <span className="text-[10px] font-semibold text-[var(--text-muted)]">
                                текущая
                              </span>
                            )}
                          </div>
                          <div className="text-[12px] text-[var(--text)] leading-snug break-words line-clamp-3">
                            {item.note}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

            {drawerTab === 'ideas' && (
              <div className="flex flex-col gap-2.5 flex-1 min-h-0">
                <form onSubmit={handleIdeaSubmit} className="flex flex-col gap-1.5 shrink-0">
                  <textarea
                    value={ideaDraft}
                    onChange={e => setIdeaDraft(e.target.value)}
                    className="lib-input min-h-[76px] resize-y p-2.5"
                    placeholder="Запишите идею или цитату..."
                  />
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={handleGrabSelection}
                      className="flex-1 py-1.5 px-2 rounded-[9px] border border-[var(--border)] bg-[var(--surface-subtle)] text-[11.5px] font-semibold text-[var(--text)] hover:bg-[var(--surface-hover)] cursor-pointer"
                    >
                      Из выделения
                    </button>
                    <button
                      type="submit"
                      className="flex-1 py-1.5 px-2 rounded-[9px] text-[11.5px] font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] cursor-pointer"
                    >
                      + Добавить
                    </button>
                  </div>
                </form>
                <div className="flex-1 overflow-y-auto flex flex-col pr-0.5">
                  {ideas.length === 0 ? (
                    <div className="text-[12px] text-[var(--text-muted)] text-center py-6">
                      Добавьте первую идею или цитату
                    </div>
                  ) : (
                    ideas.map((it, idx) => {
                      const canJump =
                        typeof it.page === 'number' &&
                        it.page >= 1 &&
                        it.page <= totalPages &&
                        ((activeBookId && it.bookId === activeBookId) ||
                          (activeFileBook?.title &&
                            it.bookTitle?.toLowerCase() === activeFileBook.title.toLowerCase()));
                      return (
                        <div
                          key={it.id}
                          className={`flex items-start justify-between gap-2 py-2.5 px-1 text-[12px] ${
                            idx < ideas.length - 1
                              ? 'border-b border-[var(--border-strong)]'
                              : ''
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            {(it.bookTitle || (typeof it.page === 'number' && it.page >= 1)) && (
                              <div className="flex items-center gap-1.5 flex-wrap mb-1">
                                {it.bookTitle && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[6px] bg-[var(--accent-soft)] text-[var(--accent)] text-[10.5px] font-bold leading-snug max-w-full">
                                    <BookOpen className="w-2.5 h-2.5 shrink-0" />
                                    <span className="truncate">{it.bookTitle}</span>
                                  </span>
                                )}
                                {typeof it.page === 'number' &&
                                  it.page >= 1 &&
                                  (canJump ? (
                                    <button
                                      type="button"
                                      onClick={() => jumpToPageWithReturn(it.page! - 1)}
                                      className="inline-flex items-center px-1.5 py-0.5 rounded-[6px] bg-[var(--surface-subtle)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] border border-[var(--border-strong)] text-[10px] font-bold text-[var(--text-muted)] tabular-nums cursor-pointer"
                                      title={`Перейти на стр. ${it.page}`}
                                    >
                                      стр. {it.page}
                                    </button>
                                  ) : (
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-[6px] bg-[var(--surface-subtle)] border border-[var(--border-strong)] text-[10px] font-bold text-[var(--text-muted)] tabular-nums">
                                      стр. {it.page}
                                    </span>
                                  ))}
                              </div>
                            )}
                            <div className="font-serif-book break-words leading-relaxed">{it.text}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onDeleteIdea(it.id)}
                            aria-label="Удалить идею"
                            className="text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer shrink-0 p-1 rounded-[6px] hover:bg-[var(--danger-soft)]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {drawerTab === 'bookmarks' && (
              <div className="flex-1 overflow-y-auto flex flex-col pr-0.5">
                {bookmarkItems.length === 0 ? (
                  <div className="text-[12px] text-[var(--text-muted)] text-center py-6">
                    Нет закладок и заметок
                  </div>
                ) : (
                  bookmarkItems.map((item, idx) => (
                    <button
                      key={item.page}
                      type="button"
                      onClick={() => jumpToPageWithReturn(item.page)}
                      className={`text-left px-2.5 py-2.5 hover:bg-[var(--accent-soft)] transition-colors cursor-pointer rounded-[8px] ${
                        idx < bookmarkItems.length - 1
                          ? 'border-b border-[var(--border-strong)]'
                          : ''
                      }`}
                    >
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-[6px] bg-[var(--accent-soft)] text-[var(--accent)] text-[10.5px] font-bold tabular-nums">
                          Стр. {item.page + 1}
                        </span>
                        <span className="text-[11px] font-bold text-[var(--text)]">
                          {item.hasBm && item.note
                            ? 'Закладка и заметка'
                            : item.hasBm
                              ? 'Закладка'
                              : 'Заметка'}
                        </span>
                      </div>
                      {item.snippet && (
                        <div className="text-[11px] italic text-[var(--text-muted)] line-clamp-2 mt-1">
                          «{item.snippet}…»
                        </div>
                      )}
                      {item.note && (
                        <div className="text-[11.5px] text-[var(--text)] leading-snug line-clamp-3 mt-1 break-words">
                          {item.note}
                        </div>
                      )}
                    </button>
                  ))
                )}
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Footer with Progress Scrubber */}
      <div className="flex flex-col gap-1.5 px-4 py-2 border-t border-[var(--border)] bg-[var(--surface)] shrink-0">
        {totalPages > 1 && (
          <input
            type="range"
            min={0}
            max={totalPages - 1}
            value={currentPage}
            onChange={e => setCurrentPage(Number(e.target.value))}
            aria-label="Перемотка по страницам"
            className="w-full h-1.5 cursor-pointer"
            style={{ accentColor: 'var(--accent)' }}
          />
        )}
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={currentPage <= 0 || totalPages === 0}
            onClick={() => setCurrentPage(p => Math.max(0, p - (spreadMode ? 2 : 1)))}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] text-[12px] font-semibold text-[var(--text)] disabled:opacity-40 cursor-pointer disabled:cursor-default whitespace-nowrap"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            Предыдущая
          </button>

          <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--text-muted)] tabular-nums">
            {totalPages > 0 ? (
              <>
                <span>Стр.</span>
                <input
                  type="number"
                  min={1}
                  max={totalPages}
                  value={currentPage + 1}
                  onChange={e => {
                    const val = parseInt(e.target.value, 10);
                    if (!Number.isNaN(val)) {
                      setCurrentPage(Math.max(0, Math.min(totalPages - 1, val - 1)));
                    }
                  }}
                  className="lib-input w-14 py-1 text-center font-bold text-[12px] tabular-nums"
                />
                {spreadMode && currentPage + 1 < totalPages && (
                  <span>–{currentPage + 2}</span>
                )}
                <span>из {totalPages}</span>
              </>
            ) : (
              <span>Файл не открыт</span>
            )}
          </div>

          <button
            type="button"
            disabled={currentPage >= totalPages - 1 || totalPages === 0}
            onClick={() => setCurrentPage(p => Math.min(totalPages - 1, p + (spreadMode ? 2 : 1)))}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] text-[12px] font-semibold text-[var(--text)] disabled:opacity-40 cursor-pointer disabled:cursor-default whitespace-nowrap"
          >
            Следующая
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
