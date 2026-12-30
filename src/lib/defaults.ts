import type { Book, CityItem, IdeaItem, WishlistItem } from '../types/library';

export const COVER_GRADIENTS: string[] = [
  'linear-gradient(145deg, #2b2135, #573b56)',
  'linear-gradient(145deg, #1f3447, #3f6078)',
  'linear-gradient(145deg, #4f2822, #7d4338)',
  'linear-gradient(145deg, #755628, #a98143)',
  'linear-gradient(145deg, #1f3c33, #3c695a)',
  'linear-gradient(145deg, #2e3238, #585f69)',
];

export const DEFAULT_BOOKS: Book[] = [
  {
    id: 'b1',
    title: 'Мастер и Маргарита',
    author: 'Михаил Булгаков',
    genre: 'Классика',
    rating: 5,
    progress: 64,
    gradient: 'linear-gradient(145deg, #2b2135, #573b56)',
    desc: 'Философский роман о добре и зле, любви и творчестве в Москве 1930-х годов.',
  },
  {
    id: 'b2',
    title: '1984',
    author: 'Джордж Оруэлл',
    genre: 'Антиутопия',
    rating: 5,
    progress: 100,
    gradient: 'linear-gradient(145deg, #262523, #524e4a)',
    desc: 'Знаменитый роман-предупреждение о тоталитаризме, слежке и свободе мысли.',
  },
  {
    id: 'b3',
    title: 'Маленький принц',
    author: 'Антуан де Сент-Экзюпери',
    genre: 'Притча',
    rating: 5,
    progress: 0,
    gradient: 'linear-gradient(145deg, #1f3447, #3f6078)',
    desc: 'Трогательная философская сказка о дружбе, ответственности и настоящей красоте.',
  },
  {
    id: 'b4',
    title: 'Преступление и наказание',
    author: 'Фёдор Достоевский',
    genre: 'Классика',
    rating: 5,
    progress: 28,
    gradient: 'linear-gradient(145deg, #4f2822, #7d4338)',
    desc: 'Психологическая драма о нравственном выборе, вине и пути к искуплению.',
  },
  {
    id: 'b5',
    title: 'Алхимик',
    author: 'Пауло Коэльо',
    genre: 'Философия',
    rating: 4,
    progress: 0,
    gradient: 'linear-gradient(145deg, #755628, #a98143)',
    desc: 'История о поиске своей судьбы, мечте и умении слышать собственное сердце.',
  },
  {
    id: 'b6',
    title: 'Убийство в Восточном экспрессе',
    author: 'Агата Кристи',
    genre: 'Детектив',
    rating: 5,
    progress: 0,
    gradient: 'linear-gradient(145deg, #1f3c33, #3c695a)',
    desc: 'Загадочное преступление в застрявшем в снегах поезде.',
  },
  {
    id: 'b7',
    title: 'Три товарища',
    author: 'Эрих Мария Ремарк',
    genre: 'Роман',
    rating: 5,
    progress: 0,
    gradient: 'linear-gradient(145deg, #33404f, #627387)',
    desc: 'Пронзительная история о настоящей дружбе, любви и надежде.',
  },
  {
    id: 'b8',
    title: 'О дивный новый мир',
    author: 'Олдос Хаксли',
    genre: 'Антиутопия',
    rating: 4,
    progress: 0,
    gradient: 'linear-gradient(145deg, #274447, #4e7578)',
    desc: 'Классическая антиутопия об обществе потребления.',
  },
];

export const DEFAULT_CATEGORIES: string[] = [
  'Художественная литература',
  'Классика',
  'Антиутопия',
  'Роман',
  'Философия',
  'Детектив',
  'Притча',
  'Психология',
];

export const DEFAULT_WISHLIST: WishlistItem[] = [
  { id: 'w1', text: 'Три товарища', done: false },
];

export const DEFAULT_IDEAS: IdeaItem[] = [
  { id: 'i1', text: '«Мы в ответе за тех, кого приручили.»' },
];

export const DEFAULT_CITIES: CityItem[] = [
  { id: 'yerevan', name: 'Ереван', country: 'Армения', lat: 40.1792, lon: 44.4991, tz: 'Asia/Yerevan' },
  { id: 'moscow', name: 'Москва', country: 'Россия', lat: 55.7558, lon: 37.6173, tz: 'Europe/Moscow' },
  { id: 'spb', name: 'Санкт-Петербург', country: 'Россия', lat: 59.9343, lon: 30.3351, tz: 'Europe/Moscow' },
  { id: 'tbilisi', name: 'Тбилиси', country: 'Грузия', lat: 41.7151, lon: 44.8271, tz: 'Asia/Tbilisi' },
  { id: 'almaty', name: 'Алматы', country: 'Казахстан', lat: 43.222, lon: 76.8512, tz: 'Asia/Almaty' },
  { id: 'minsk', name: 'Минск', country: 'Беларусь', lat: 53.9006, lon: 27.559, tz: 'Europe/Minsk' },
  { id: 'dubai', name: 'Дубай', country: 'ОАЭ', lat: 25.2048, lon: 55.2708, tz: 'Asia/Dubai' },
];

export const WEEKDAYS_SHORT = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
export const MONTHS_RU = [
  'январь',
  'февраль',
  'март',
  'апрель',
  'май',
  'июнь',
  'июль',
  'август',
  'сентябрь',
  'октябрь',
  'ноябрь',
  'декабрь',
];
