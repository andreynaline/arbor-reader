export interface Book {
  id: string;
  title: string;
  author: string;
  genre: string;
  rating: number;
  progress: number;
  gradient: string;
  desc: string;
  fileName?: string | null;
  driveFileId?: string | null;
  totalPages?: number;
  finishedAt?: string | null;
  coverUrl?: string | null;
}

export interface BookMetaOverride {
  title?: string;
  author?: string;
  desc?: string;
  gradient?: string;
  genre?: string;
  rating?: number;
  progress?: number;
  fileName?: string | null;
  driveFileId?: string | null;
  totalPages?: number;
  finishedAt?: string | null;
  coverUrl?: string | null;
}

export interface WishlistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface IdeaItem {
  id: string;
  text: string;
  bookId?: string;
  bookTitle?: string;
  page?: number;
}

export interface ExternalRecommendation {
  id: string;
  title: string;
  author: string;
  genre: string;
  year?: number;
  desc: string;
  gradient: string;
  coverUrl?: string | null;
  royalLibUrl?: string;
  source?: 'openlibrary' | 'royallib';
}

export interface CityItem {
  id: string;
  name: string;
  country?: string;
  admin1?: string;
  lat: number;
  lon: number;
  tz: string;
  isCustom?: boolean;
}

export type WeatherConditionKind =
  | 'clear-day'
  | 'clear-night'
  | 'partly-cloudy-day'
  | 'partly-cloudy-night'
  | 'cloudy'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'snow'
  | 'storm';

export interface WeatherSnapshot {
  cityId: string;
  temp: number | null;
  apparentTemp: number | null;
  humidity: number | null;
  windSpeed: number | null; // km/h from API, converted to m/s for display
  weatherCode: number | null;
  isDay: boolean;
  aqi: number | null;
  pm25: number | null;
  pm10: number | null;
  updatedAt: number;
  error?: boolean;
}

export interface GeocodingResult {
  id: number;
  name: string;
  country?: string;
  admin1?: string;
  latitude: number;
  longitude: number;
  timezone?: string;
}

export interface ReaderPage {
  chapter: string;
  text: string[];
}

export interface ActiveFileBook {
  title: string;
  meta: string;
  pages: ReaderPage[] | null;
}

export interface TocItem {
  title: string;
  page: number;
}

export interface StoredFileRecord {
  id: string;
  name: string;
  type: string;
  size: number;
  blob: Blob;
  savedAt: number;
}

export type PaperTheme = 'light' | 'sepia' | 'dark';
export type PageName = 'home' | 'library';
export type ReaderFontFamily = 'serif' | 'sans' | 'mono';
export type ReaderWidthPreset = 'narrow' | 'normal' | 'wide';
