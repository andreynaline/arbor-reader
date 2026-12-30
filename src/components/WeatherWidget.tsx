import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Coffee,
  Home,
  Loader2,
  MapPin,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { CityItem, GeocodingResult, WeatherConditionKind, WeatherSnapshot } from '../types/library';
import { formatCityTime } from '../lib/storage';
import {
  describeAqi,
  describeWeatherCode,
  evaluateOutdoorReading,
  fetchCityWeatherAndAqi,
  formatTemp,
  searchCitiesGeocoding,
} from '../lib/weather';

interface WeatherWidgetProps {
  cities: CityItem[];
  activeCity: CityItem;
  onSelectCity: (cityId: string) => void;
  onAddCity: (city: CityItem) => void;
  onRemoveCity: (cityId: string) => void;
}

function WeatherGlyph({ kind, className = 'w-5 h-5' }: { kind: WeatherConditionKind; className?: string }) {
  switch (kind) {
    case 'clear-day':
      return <Sun className={className} style={{ color: '#f59e0b' }} strokeWidth={1.8} />;
    case 'clear-night':
      return <Moon className={className} style={{ color: '#6366f1' }} strokeWidth={1.8} />;
    case 'partly-cloudy-day':
      return <CloudSun className={className} style={{ color: '#f59e0b' }} strokeWidth={1.8} />;
    case 'partly-cloudy-night':
      return <CloudMoon className={className} style={{ color: '#818cf8' }} strokeWidth={1.8} />;
    case 'fog':
      return <CloudFog className={className} style={{ color: '#64748b' }} strokeWidth={1.8} />;
    case 'drizzle':
      return <CloudDrizzle className={className} style={{ color: '#0ea5e9' }} strokeWidth={1.8} />;
    case 'rain':
      return <CloudRain className={className} style={{ color: '#2563eb' }} strokeWidth={1.8} />;
    case 'snow':
      return <CloudSnow className={className} style={{ color: '#38bdf8' }} strokeWidth={1.8} />;
    case 'storm':
      return <CloudLightning className={className} style={{ color: '#6366f1' }} strokeWidth={1.8} />;
    default:
      return <Cloud className={className} style={{ color: '#64748b' }} strokeWidth={1.8} />;
  }
}

export const WeatherWidget: React.FC<WeatherWidgetProps> = React.memo(({
  cities,
  activeCity,
  onSelectCity,
  onAddCity,
  onRemoveCity,
}) => {
  const [weatherMap, setWeatherMap] = useState<Record<string, WeatherSnapshot>>({});
  const [loadingIds, setLoadingIds] = useState<Record<string, boolean>>({});
  const [panelOpen, setPanelOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GeocodingResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');

  const [, setClockTick] = useState(0);
  const anchorRef = useRef<HTMLDivElement | null>(null);

  const loadCityWeather = useCallback(async (city: CityItem) => {
    setLoadingIds(prev => ({ ...prev, [city.id]: true }));
    const data = await fetchCityWeatherAndAqi(city);
    setWeatherMap(prev => ({ ...prev, [city.id]: data }));
    setLoadingIds(prev => ({ ...prev, [city.id]: false }));
  }, []);

  useEffect(() => {
    if (!weatherMap[activeCity.id]) {
      void loadCityWeather(activeCity);
    }
  }, [activeCity, loadCityWeather, weatherMap]);

  useEffect(() => {
    const REFRESH_MS = 30 * 60 * 1000;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      void loadCityWeather(activeCity);
    }, REFRESH_MS);
    const onVis = () => {
      if (document.hidden) return;
      const snap = weatherMapRef.current[activeCity.id];
      if (!snap || Date.now() - snap.updatedAt > REFRESH_MS) {
        void loadCityWeather(activeCity);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [activeCity, loadCityWeather]);

  const weatherMapRef = useRef(weatherMap);
  weatherMapRef.current = weatherMap;

  useEffect(() => {
    if (!panelOpen) return;
    const now = Date.now();
    cities.forEach(city => {
      const existing = weatherMapRef.current[city.id];
      if (!existing || now - existing.updatedAt > 10 * 60 * 1000) {
        void loadCityWeather(city);
      }
    });
    const timer = window.setInterval(() => {
      if (!document.hidden) setClockTick(t => t + 1);
    }, 60000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelOpen, cities.length]);

  useEffect(() => {
    if (!panelOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (anchorRef.current && !anchorRef.current.contains(e.target as Node)) {
        setPanelOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setPanelOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey, true);
    };
  }, [panelOpen]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setSearching(false);
      setSearchError('');
      return;
    }
    let cancelled = false;
    setSearching(true);
    setSearchError('');
    const timeoutId = window.setTimeout(async () => {
      try {
        const results = await searchCitiesGeocoding(q);
        if (!cancelled) {
          setSearchResults(results);
          setSearching(false);
        }
      } catch {
        if (!cancelled) {
          setSearchError('Не удалось найти города');
          setSearchResults([]);
          setSearching(false);
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, [searchQuery]);

  const activeWeather = weatherMap[activeCity.id];
  const isRefreshingActive = Boolean(loadingIds[activeCity.id]);
  const weatherDesc = describeWeatherCode(activeWeather?.weatherCode ?? null, activeWeather?.isDay ?? true);
  const aqiInfo = describeAqi(activeWeather?.aqi ?? null);
  const comfort = useMemo(() => evaluateOutdoorReading(activeWeather), [activeWeather]);

  const isCityAlreadySaved = useCallback(
    (res: GeocodingResult) =>
      cities.some(
        c =>
          c.name.toLowerCase() === res.name.toLowerCase() &&
          Math.abs(c.lat - res.latitude) < 0.25 &&
          Math.abs(c.lon - res.longitude) < 0.25
      ),
    [cities]
  );

  const handleAddGeocodedCity = (res: GeocodingResult) => {
    if (isCityAlreadySaved(res)) return;
    const newCity: CityItem = {
      id: `city_${res.id || Date.now()}`,
      name: res.name,
      country: res.country,
      admin1: res.admin1,
      lat: res.latitude,
      lon: res.longitude,
      tz: res.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      isCustom: true,
    };
    onAddCity(newCity);
    void loadCityWeather(newCity);
    setSearchQuery('');
    setSearchResults([]);
  };

  const comfortToneStyles = {
    good: { color: 'var(--success)', iconBg: 'var(--success-soft)', bar: '#16a34a' },
    moderate: { color: 'var(--warning)', iconBg: 'var(--warning-soft)', bar: '#d97706' },
    poor: { color: 'var(--danger)', iconBg: 'var(--danger-soft)', bar: '#dc2626' },
  }[comfort.tone];

  const ComfortIcon = comfort.tone === 'good' ? BookOpen : comfort.tone === 'moderate' ? Coffee : Home;

  return (
    <div ref={anchorRef} className="relative shrink-0">
      {/* Compact square-like outdoor reading badge next to search */}
      <button
        type="button"
        onClick={() => setPanelOpen(v => !v)}
        aria-expanded={panelOpen}
        title={`${activeCity.name}: ${formatTemp(activeWeather?.temp ?? null)}, US AQI ${activeWeather?.aqi ?? '--'}. ${comfort.summary}`}
        className={`smooth-press h-9 max-w-[140px] sm:max-w-[230px] px-2 sm:px-2.5 rounded-[10px] border inline-flex items-center gap-1.5 sm:gap-2 cursor-pointer ${
          panelOpen
            ? 'border-[var(--accent)] bg-[var(--surface)]'
            : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)]'
        }`}
      >
        <span
          className="w-6 h-6 rounded-[7px] flex items-center justify-center shrink-0"
          style={{ backgroundColor: comfortToneStyles.iconBg, color: comfortToneStyles.color }}
        >
          <ComfortIcon className="w-3.5 h-3.5" strokeWidth={2.1} />
        </span>
        <span
          className="hidden sm:inline text-[11.5px] font-bold truncate leading-tight"
          style={{ color: comfortToneStyles.color }}
        >
          {comfort.verdict}
        </span>
        <span className="text-[11px] font-bold tabular-nums text-[var(--text-muted)] shrink-0">
          {comfort.score}/5
        </span>
      </button>

      {/* Compact Popover Panel with Weather Summary + City List */}
      {panelOpen && (
        <div
          className="absolute right-0 top-[44px] z-[80] w-[312px] max-w-[calc(100vw-24px)] rounded-[18px] border border-[var(--border-strong)] shadow-2xl overflow-hidden flex flex-col max-h-[420px] animate-popover"
          style={{ background: 'var(--modal-bg)' }}
          role="dialog"
          aria-label="Погода и чтение на улице"
        >
          {/* Current City Compact Snapshot */}
          <div className={`p-3 border-b border-[var(--border)] ${weatherDesc.washClass}`}>
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <MapPin className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                <span className="text-[13px] font-bold text-[var(--text)] truncate">{activeCity.name}</span>
              </div>
              <button
                type="button"
                onClick={() => void loadCityWeather(activeCity)}
                className="w-6.5 h-6.5 rounded-[8px] inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-subtle)] cursor-pointer shrink-0"
                title="Обновить погоду"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingActive ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <div className="grid grid-cols-[auto_1px_minmax(0,1fr)] gap-3 items-center mb-2">
              <div className="flex items-center gap-1.5">
                <span className="text-[24px] font-extrabold leading-none tabular-nums text-[var(--text)]">
                  {formatTemp(activeWeather?.temp ?? null)}
                </span>
                <WeatherGlyph kind={weatherDesc.kind} className="w-5 h-5 shrink-0" />
              </div>
              <div className="bg-[var(--border)] self-stretch my-0.5" />
              <div className="flex flex-col gap-1 min-w-0">
                <div className="flex items-baseline justify-between gap-1.5">
                  <span className="text-[13px] font-bold tabular-nums text-[var(--text)]">
                    {activeWeather?.aqi ?? '--'} <span className="text-[10px] font-semibold text-[var(--text-muted)]">AQI</span>
                  </span>
                  <span className="text-[10.5px] font-bold truncate" style={{ color: aqiInfo.color }}>
                    {aqiInfo.shortLabel}
                  </span>
                </div>
                <div
                  className="relative h-[4px] w-full rounded-full"
                  style={{
                    background:
                      'linear-gradient(90deg, #16a34a 0%, #eab308 32%, #f97316 58%, #dc2626 80%, #7c3aed 100%)',
                  }}
                >
                  {activeWeather?.aqi != null && (
                    <div
                      className="absolute top-1/2 w-[9px] h-[9px] rounded-full bg-white border-[2px] shadow-sm"
                      style={{
                        left: `${aqiInfo.percent}%`,
                        transform: 'translate(-50%, -50%)',
                        borderColor: aqiInfo.color,
                      }}
                    />
                  )}
                </div>
              </div>
            </div>

            <div className="text-[11px] leading-snug text-[var(--text-muted)]">
              {comfort.summary}
            </div>
          </div>

          {/* Search & Add City */}
          <div className="p-2.5 border-b border-[var(--border)] shrink-0">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Добавить город..."
                className="lib-input w-full pl-8 pr-7 py-1.5 text-[12px]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-1.5 w-5 h-5 rounded-full inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {searchQuery.trim().length >= 2 && (
              <div className="mt-2 rounded-[11px] border border-[var(--border)] bg-[var(--surface-subtle)] overflow-hidden">
                {searching && (
                  <div className="px-2.5 py-2 flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Поиск...</span>
                  </div>
                )}
                {!searching && searchError && (
                  <div className="px-2.5 py-2 text-[11.5px] text-[var(--danger)]">{searchError}</div>
                )}
                {!searching && !searchError && searchResults.length === 0 && (
                  <div className="px-2.5 py-2 text-[11.5px] text-[var(--text-muted)]">Не найдено</div>
                )}
                {!searching && searchResults.length > 0 && (
                  <div className="divide-y divide-[var(--border)] max-h-[140px] overflow-y-auto">
                    {searchResults.map(res => {
                      const saved = isCityAlreadySaved(res);
                      const subtitle = [res.admin1, res.country].filter(Boolean).join(', ');
                      return (
                        <div
                          key={res.id}
                          className="px-2.5 py-1.5 flex items-center justify-between gap-2 hover:bg-[var(--surface-hover)]"
                        >
                          <div className="min-w-0">
                            <div className="text-[12px] font-semibold text-[var(--text)] truncate">{res.name}</div>
                            {subtitle && (
                              <div className="text-[10px] text-[var(--text-muted)] truncate">{subtitle}</div>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={saved}
                            onClick={() => handleAddGeocodedCity(res)}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-[7px] text-[11px] font-semibold shrink-0 ${
                              saved
                                ? 'bg-[var(--success-soft)] text-[var(--success)] cursor-default'
                                : 'bg-[var(--accent)] text-[var(--accent-fg)] hover:opacity-90 cursor-pointer'
                            }`}
                          >
                            {saved ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Saved Cities */}
          <div className="p-2 overflow-y-auto flex-1 flex flex-col gap-1.5">
            {cities.map(city => {
              const snap = weatherMap[city.id];
              const isActive = city.id === activeCity.id;
              const desc = describeWeatherCode(snap?.weatherCode ?? null, snap?.isDay ?? true);
              const cAqi = describeAqi(snap?.aqi ?? null);
              const localTime = formatCityTime(city.tz);
              const canDelete = cities.length > 1;

              return (
                <div
                  key={city.id}
                  onClick={() => {
                    onSelectCity(city.id);
                    setPanelOpen(false);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectCity(city.id);
                      setPanelOpen(false);
                    }
                  }}
                  className={`group rounded-[12px] px-2.5 py-2 flex items-center justify-between gap-2 cursor-pointer transition-[background-color,border-color,transform] duration-150 border ${desc.tileClass} ${
                    isActive
                      ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                      : 'border-[var(--border)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[12.5px] font-bold text-[var(--text)] truncate">{city.name}</span>
                      {isActive && <Check className="w-3.5 h-3.5 shrink-0 text-[var(--accent)]" strokeWidth={2.5} />}
                    </div>
                    <div className="flex items-center gap-1.5 text-[10.5px] text-[var(--text-muted)] tabular-nums mt-0.5 truncate">
                      <span>{localTime}</span>
                      {snap?.aqi != null && (
                        <>
                          <span aria-hidden="true" className="opacity-45">·</span>
                          <span className="font-semibold" style={{ color: cAqi.color }}>
                            AQI {snap.aqi}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <WeatherGlyph kind={desc.kind} className="w-4 h-4" />
                    <span className="text-[15px] font-extrabold tabular-nums text-[var(--text)] min-w-[34px] text-right">
                      {formatTemp(snap?.temp ?? null)}
                    </span>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          onRemoveCity(city.id);
                        }}
                        className="w-6 h-6 rounded-[7px] inline-flex items-center justify-center text-[var(--text-muted)] opacity-55 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 hover:opacity-100 hover:bg-red-500/12 hover:text-[var(--danger)] transition-[background-color,color,opacity,transform] duration-150 cursor-pointer"
                        title={`Удалить ${city.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
});
