import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFallbackRecommendations,
  buildPageNotesList,
  buildRoyalLibSearchUrl,
  clampDailyGoal,
  clampYearlyGoal,
  extractPdfPageParagraphs,
  filterBookIdeas,
  getCoverTitleMetrics,
  getRoyalLibGenreUrl,
} from './libraryUtils';
import type { IdeaItem } from '../types/library';

describe('RoyalLib URL builders', () => {
  it('encodes Cyrillic title and author for RoyalLib search', () => {
    const url = buildRoyalLibSearchUrl('Преступление и наказание', 'Фёдор Достоевский');
    assert.ok(url.startsWith('https://royallib.com/search/?by=author_title&to=100&q='));
    assert.ok(url.includes(encodeURIComponent('Преступление и наказание Фёдор Достоевский')));
  });

  it('strips "Неизвестный автор" and falls back when empty', () => {
    const noAuthor = buildRoyalLibSearchUrl('Мы', 'Неизвестный автор');
    assert.equal(
      noAuthor,
      `https://royallib.com/search/?by=author_title&to=100&q=${encodeURIComponent('Мы')}`
    );
    const empty = buildRoyalLibSearchUrl('   ', '');
    assert.equal(
      empty,
      `https://royallib.com/search/?by=author_title&to=100&q=${encodeURIComponent('классика')}`
    );
  });

  it('maps known genres (case-insensitive) to RoyalLib genre URLs', () => {
    assert.equal(getRoyalLibGenreUrl('Все книги'), 'https://royallib.com/genres.html');
    assert.equal(getRoyalLibGenreUrl('Классика'), 'https://royallib.com/genre/klassicheskaya_proza/');
    assert.equal(getRoyalLibGenreUrl('детектив'), 'https://royallib.com/genre/detektivi_i_trilleri/');
  });

  it('falls back to RoyalLib search for unknown genres', () => {
    const url = getRoyalLibGenreUrl('Редкий жанр');
    assert.ok(url.startsWith('https://royallib.com/search/?by=author_title&to=100&q='));
    assert.ok(url.includes(encodeURIComponent('Редкий жанр')));
  });
});

describe('getCoverTitleMetrics', () => {
  it('keeps larger font for short titles and shrinks for long titles', () => {
    const shortM = getCoverTitleMetrics('Мы', 'md', 3);
    const longM = getCoverTitleMetrics('Убийство в Восточном экспрессе', 'md', 3);
    assert.ok(longM.fontSizePx < shortM.fontSizePx);
    assert.equal(longM.lineClamp, 4);
    assert.equal(shortM.breakAll, false);
  });

  it('enables breakAll and shrinks font for very long single words', () => {
    const metrics = getCoverTitleMetrics('Достопримечательности', 'sm', 3);
    assert.equal(metrics.breakAll, true);
    assert.ok(metrics.fontSizePx <= 7.5);
  });
});

describe('goal clamping helpers', () => {
  it('accepts valid values, rounds decimals, and clamps upper bounds', () => {
    assert.equal(clampDailyGoal('42'), 42);
    assert.equal(clampDailyGoal(45.6), 46);
    assert.equal(clampDailyGoal(999), 720);
    assert.equal(clampYearlyGoal('18'), 18);
    assert.equal(clampYearlyGoal(1000), 500);
  });

  it('rejects empty, zero, negative, and NaN inputs', () => {
    assert.equal(clampDailyGoal(''), null);
    assert.equal(clampDailyGoal('0'), null);
    assert.equal(clampDailyGoal(-5), null);
    assert.equal(clampYearlyGoal('abc'), null);
    assert.equal(clampYearlyGoal(0), null);
  });
});

describe('buildPageNotesList', () => {
  it('merges bookmarks and non-empty notes, skips empty/false, and sorts ascending', () => {
    const entries = buildPageNotesList(
      'book1',
      { 'book1::p5': true, 'book1::p2': false, 'other::p1': true },
      { 'book1::p5': ' Важная мысль ', 'book1::p1': 'Начало', 'book1::p3': '   ' },
      { 'book1::p5': 'Фрагмент пятой страницы' }
    );
    assert.deepEqual(entries, [
      { page: 1, hasBm: false, snippet: '', note: 'Начало' },
      { page: 5, hasBm: true, snippet: 'Фрагмент пятой страницы', note: 'Важная мысль' },
    ]);
  });
});

describe('filterBookIdeas', () => {
  const ideas: IdeaItem[] = [
    { id: '1', bookId: 'b1', bookTitle: 'Преступление и наказание', text: 'A', page: 0 },
    { id: '2', bookId: 'b2', bookTitle: '1984', text: 'B', page: 3 },
    { id: '3', bookTitle: '1984', text: 'C', page: 5 },
  ];

  it('matches by bookId or case-insensitive bookTitle', () => {
    const matched = filterBookIdeas(ideas, 'b2', '1984');
    assert.deepEqual(matched.map(i => i.id), ['2', '3']);
    const titleOnly = filterBookIdeas(ideas, null, 'преступление и наказание');
    assert.deepEqual(titleOnly.map(i => i.id), ['1']);
  });
});

describe('buildFallbackRecommendations', () => {
  it('excludes owned titles, prioritizes matching genre, rotates on seed, and sets RoyalLib metadata', () => {
    const exclude = new Set(['идиот']);
    const recs0 = buildFallbackRecommendations(['Детектив'], exclude, 0);
    const recs1 = buildFallbackRecommendations(['Детектив'], exclude, 1);

    assert.ok(recs0.length > 5);
    assert.ok(recs0.every(r => r.title.toLowerCase() !== 'идиот'));
    assert.equal(recs0[0].genre, 'Детектив');
    assert.ok(recs0.every(r => r.source === 'royallib' && r.royalLibUrl?.startsWith('https://royallib.com/')));
    assert.notEqual(recs0[0].title, recs1[0].title);
  });
});

describe('extractPdfPageParagraphs', () => {
  it('keeps large-font loosely leaded wrapped sentences inside a single paragraph', () => {
    // 16pt font with 24pt line spacing (previously broke every line because gap > 20)
    const items = [
      { str: 'В этом большом романе автор подробно описывает', transform: [16, 0, 0, 16, 60, 700], width: 320, height: 16 },
      { str: 'осенний вечер в старом городе и долгую', transform: [16, 0, 0, 16, 60, 676], width: 315, height: 16 },
      { str: 'беседу двух друзей на набережной.', transform: [16, 0, 0, 16, 60, 652], width: 280, height: 16 },
    ];
    const paragraphs = extractPdfPageParagraphs({ items });
    assert.equal(paragraphs.length, 1);
    assert.equal(
      paragraphs[0],
      'В этом большом романе автор подробно описывает осенний вечер в старом городе и долгую беседу двух друзей на набережной.'
    );
  });

  it('joins hyphenated line breaks while preserving real dashes', () => {
    const items = [
      { str: 'Он видел прекрас-', transform: [12, 0, 0, 12, 50, 700], width: 260, height: 12 },
      { str: 'ный город —', transform: [12, 0, 0, 12, 50, 683], width: 255, height: 12 },
      { str: 'настоящую мечту.', transform: [12, 0, 0, 12, 50, 666], width: 240, height: 12 },
    ];
    const paragraphs = extractPdfPageParagraphs({ items });
    assert.equal(paragraphs.length, 1);
    assert.equal(paragraphs[0], 'Он видел прекрасный город — настоящую мечту.');
  });

  it('splits paragraphs on blank gaps and red-line indents after sentence end', () => {
    const items = [
      { str: 'Первое предложение первого абзаца длится ровно до конца строки,', transform: [12, 0, 0, 12, 50, 700], width: 340, height: 12 },
      { str: 'и завершается здесь.', transform: [12, 0, 0, 12, 50, 683], width: 120, height: 12 },
      { str: 'Второй абзац начинается с красной строки.', transform: [12, 0, 0, 12, 74, 666], width: 300, height: 12 },
      { str: 'Третий абзац отделён пустым отступом.', transform: [12, 0, 0, 12, 50, 632], width: 300, height: 12 },
    ];
    const paragraphs = extractPdfPageParagraphs({ items });
    assert.equal(paragraphs.length, 3);
    assert.equal(paragraphs[0], 'Первое предложение первого абзаца длится ровно до конца строки, и завершается здесь.');
    assert.equal(paragraphs[1], 'Второй абзац начинается с красной строки.');
    assert.equal(paragraphs[2], 'Третий абзац отделён пустым отступом.');
  });

  it('merges slightly jittered same-line fragments and preserves explicit spaces', () => {
    const items = [
      { str: 'Это', transform: [12, 0, 0, 12, 50, 700], width: 20, height: 12 },
      { str: ' ', transform: [12, 0, 0, 12, 70, 700], width: 4, height: 12 },
      { str: 'одно', transform: [12, 0, 0, 12, 74, 702.5], width: 28, height: 12 },
      { str: ' ', transform: [12, 0, 0, 12, 102, 700], width: 4, height: 12 },
      { str: 'предложение.', transform: [12, 0, 0, 12, 106, 699], width: 80, height: 12 },
    ];
    const paragraphs = extractPdfPageParagraphs({ items });
    assert.equal(paragraphs.length, 1);
    assert.equal(paragraphs[0], 'Это одно предложение.');
  });

  it('returns fallback message when no text is extractable', () => {
    const paragraphs = extractPdfPageParagraphs({ items: [{ str: '   ' }] });
    assert.equal(paragraphs.length, 1);
    assert.ok(paragraphs[0].includes('нет извлекаемого текста'));
  });
});
