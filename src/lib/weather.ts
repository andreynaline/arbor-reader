import type { CityItem, GeocodingResult, WeatherConditionKind, WeatherSnapshot } from '../types/library';

export interface WeatherDescription {
  label: string;
  kind: WeatherConditionKind;
  washClass: string;
  tileClass: string;
}

export function describeWeatherCode(code: number | null, isDay: boolean): WeatherDescription {
  if (code === null || Number.isNaN(code)) {
    return {
      label: 'Обновляем...',
      kind: 'cloudy',
      washClass: 'weather-wash-cloudy',
      tileClass: 'city-tile-cloudy',
    };
  }
  if (code === 0) {
    return isDay
      ? { label: 'Ясно', kind: 'clear-day', washClass: 'weather-wash-clear-day', tileClass: 'city-tile-clear-day' }
      : { label: 'Ясно', kind: 'clear-night', washClass: 'weather-wash-clear-night', tileClass: 'city-tile-clear-night' };
  }
  if (code === 1 || code === 2) {
    return isDay
      ? { label: code === 1 ? 'Преимущественно ясно' : 'Переменная облачность', kind: 'partly-cloudy-day', washClass: 'weather-wash-clear-day', tileClass: 'city-tile-clear-day' }
      : { label: code === 1 ? 'Преимущественно ясно' : 'Переменная облачность', kind: 'partly-cloudy-night', washClass: 'weather-wash-clear-night', tileClass: 'city-tile-clear-night' };
  }
  if (code === 3) {
    return { label: 'Пасмурно', kind: 'cloudy', washClass: 'weather-wash-cloudy', tileClass: 'city-tile-cloudy' };
  }
  if (code === 45 || code === 48) {
    return { label: 'Туман', kind: 'fog', washClass: 'weather-wash-cloudy', tileClass: 'city-tile-cloudy' };
  }
  if (code >= 51 && code <= 57) {
    return { label: 'Морось', kind: 'drizzle', washClass: 'weather-wash-rain', tileClass: 'city-tile-rain' };
  }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return { label: code >= 80 ? 'Ливень' : 'Дождь', kind: 'rain', washClass: 'weather-wash-rain', tileClass: 'city-tile-rain' };
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return { label: 'Снег', kind: 'snow', washClass: 'weather-wash-snow', tileClass: 'city-tile-snow' };
  }
  if (code >= 95) {
    return { label: 'Гроза', kind: 'storm', washClass: 'weather-wash-storm', tileClass: 'city-tile-storm' };
  }
  return { label: 'Облачно', kind: 'cloudy', washClass: 'weather-wash-cloudy', tileClass: 'city-tile-cloudy' };
}

export interface AqiInfo {
  label: string;
  shortLabel: string;
  color: string;
  softBg: string;
  percent: number;
}

export function describeAqi(aqi: number | null): AqiInfo {
  if (aqi === null || Number.isNaN(aqi)) {
    return {
      label: 'Нет данных',
      shortLabel: '—',
      color: 'var(--text-muted)',
      softBg: 'var(--surface-subtle)',
      percent: 0,
    };
  }
  const percent = Math.max(2, Math.min(98, (aqi / 200) * 100));
  if (aqi <= 50) {
    return { label: 'Хороший воздух', shortLabel: 'Хороший', color: '#16a34a', softBg: 'rgba(22, 163, 74, 0.12)', percent };
  }
  if (aqi <= 100) {
    return { label: 'Умеренный', shortLabel: 'Умеренный', color: '#d97706', softBg: 'rgba(217, 119, 6, 0.12)', percent };
  }
  if (aqi <= 150) {
    return { label: 'Чувствительным тяжело', shortLabel: 'Повышенный', color: '#ea580c', softBg: 'rgba(234, 88, 12, 0.12)', percent };
  }
  return { label: 'Нездоровый воздух', shortLabel: 'Плохой', color: '#dc2626', softBg: 'rgba(220, 38, 38, 0.12)', percent };
}

export interface ReadingComfort {
  score: number; // 1..5
  verdict: string;
  summary: string;
  tone: 'good' | 'moderate' | 'poor';
  factors: { label: string; ok: boolean }[];
}

export function evaluateOutdoorReading(snapshot: WeatherSnapshot | undefined): ReadingComfort {
  if (!snapshot || snapshot.temp === null) {
    return {
      score: 3,
      verdict: 'Оцениваем условия...',
      summary: 'Загружаем данные о погоде и качестве воздуха',
      tone: 'moderate',
      factors: [],
    };
  }

  const desc = describeWeatherCode(snapshot.weatherCode, snapshot.isDay);
  const windMs = snapshot.windSpeed !== null ? snapshot.windSpeed / 3.6 : 0;
  const feelsLike = snapshot.apparentTemp ?? snapshot.temp;
  const humidity = snapshot.humidity ?? 50;
  const aqi = snapshot.aqi;

  const isStorm = desc.kind === 'storm';
  const isRainOrSnow = desc.kind === 'rain' || desc.kind === 'snow';
  const isDrizzle = desc.kind === 'drizzle';
  const isFog = desc.kind === 'fog';

  let points = 0; // out of 10
  const factors: { label: string; ok: boolean }[] = [];

  // 1. Weather condition (0..2.5)
  if (isStorm) {
    factors.push({ label: 'гроза', ok: false });
  } else if (isRainOrSnow) {
    factors.push({ label: desc.label.toLowerCase(), ok: false });
  } else if (isDrizzle) {
    points += 0.5;
    factors.push({ label: 'морось', ok: false });
  } else if (isFog) {
    points += 1;
    factors.push({ label: 'туман', ok: false });
  } else if (desc.kind === 'cloudy') {
    points += 2;
    factors.push({ label: 'пасмурно', ok: true });
  } else {
    points += 2.5;
    factors.push({ label: desc.label.toLowerCase(), ok: true });
  }

  // 2. Apparent (feels-like) temperature (0..4)
  if (feelsLike >= 18 && feelsLike <= 25) {
    points += 4;
    factors.push({ label: 'тепло', ok: true });
  } else if ((feelsLike >= 15 && feelsLike <= 17) || (feelsLike >= 26 && feelsLike <= 28)) {
    points += 3;
    factors.push({ label: feelsLike < 18 ? 'свежо' : 'жарковато', ok: true });
  } else if ((feelsLike >= 11 && feelsLike <= 14) || (feelsLike >= 29 && feelsLike <= 31)) {
    points += 2;
    factors.push({ label: feelsLike < 15 ? 'прохладно' : 'жарко', ok: false });
  } else if (feelsLike >= 6 && feelsLike <= 10) {
    points += 1;
    factors.push({ label: 'холодно', ok: false });
  } else {
    factors.push({ label: feelsLike < 6 ? 'очень холодно' : 'сильная жара', ok: false });
  }

  // 3. Air quality (0..2)
  if (aqi !== null) {
    if (aqi <= 50) {
      points += 2;
      factors.push({ label: 'чистый воздух', ok: true });
    } else if (aqi <= 100) {
      points += 1;
      factors.push({ label: 'умеренный воздух', ok: false });
    } else {
      factors.push({ label: aqi > 150 ? 'очень грязный воздух' : 'плохой воздух', ok: false });
    }
  } else {
    points += 1;
  }

  // 4. Wind speed (0..1.5) — wind flips book pages
  if (windMs <= 3.5) {
    points += 1.5;
  } else if (windMs <= 6.5) {
    points += 1;
  } else if (windMs < 10) {
    points += 0.5;
    factors.push({ label: 'ветрено', ok: false });
  } else {
    factors.push({ label: 'сильный ветер', ok: false });
  }

  // 5. High humidity penalty (muggy/damp air)
  if (humidity >= 85) {
    points = Math.max(0, points - 0.5);
    factors.push({ label: 'сыро', ok: false });
  }

  // Compute raw score 1..5
  let score = Math.max(1, Math.min(5, Math.round(points / 2)));

  // Strict real-world hard caps
  if (isStorm || isRainOrSnow || (aqi !== null && aqi > 150) || feelsLike <= 5 || feelsLike >= 35) {
    score = 1;
  } else if (isDrizzle || windMs >= 10 || (aqi !== null && aqi > 100) || feelsLike <= 10 || feelsLike >= 31) {
    score = Math.min(score, 2);
  }
  if (!snapshot.isDay) {
    score = Math.min(score, 2);
    factors.unshift({ label: 'темно', ok: false });
  }

  // Accurate, contextual verdict & summary
  if (score === 5) {
    return {
      score,
      verdict: 'Отлично читать на улице',
      summary: 'Идеальная температура, чистый воздух и спокойный ветер — приятно читать в парке.',
      tone: 'good',
      factors,
    };
  }
  if (score === 4) {
    return {
      score,
      verdict: 'Хорошо читать на улице',
      summary: feelsLike < 18
        ? 'Свежо, но комфортно — можно устроиться на скамейке или террасе.'
        : feelsLike > 25
          ? 'Тепло и приятно — лучше выбрать место в тени.'
          : 'Хорошая погода и воздух для спокойного чтения на улице.',
      tone: 'good',
      factors,
    };
  }
  if (score === 3) {
    return {
      score,
      verdict: feelsLike < 15 ? 'Прохладно, лучше с пледом' : 'Сносно, лучше недолго',
      summary: windMs > 6.5
        ? 'Ветер может мешать страницам — выберите защищённое место.'
        : feelsLike < 15
          ? 'Прохладно — пригодится куртка, плед или горячий напиток.'
          : feelsLike > 28
            ? 'Жарковато — читать можно только в тени и с водой.'
            : 'Воздух или погода средние, комфорт ниже идеального.',
      tone: 'moderate',
      factors,
    };
  }

  // Score 1 or 2
  const verdict = isStorm
    ? 'Гроза — лучше дома'
    : isRainOrSnow || isDrizzle
      ? 'Осадки — лучше дома'
      : aqi !== null && aqi > 100
        ? 'Плохой воздух — дома лучше'
        : feelsLike <= 5
          ? 'Холодно — лучше дома'
          : feelsLike >= 31
            ? 'Сильная жара — лучше дома'
            : windMs >= 10
              ? 'Сильный ветер — лучше дома'
              : !snapshot.isDay
                ? 'Темно — лучше дома'
                : 'Лучше читать дома';

  const summary = !snapshot.isDay && !isRainOrSnow && !isStorm && feelsLike > 10 && (aqi === null || aqi <= 100)
    ? 'На улице темно — бумажную книгу удобнее читать дома или при хорошем освещении.'
    : isRainOrSnow || isDrizzle || isStorm
      ? 'На улице осадки — оставьте книгу в сухости и тепле.'
      : aqi !== null && aqi > 100
        ? 'Повышенный уровень загрязнения воздуха — безопаснее читать в помещении.'
        : feelsLike <= 10
          ? 'Слишком прохладно для комфортного чтения на улице.'
          : feelsLike >= 31
            ? 'Высокая температура — комфортнее читать в прохладном помещении.'
            : windMs >= 10
              ? 'Сильные порывы ветра будут переворачивать страницы.'
              : 'Условия на улице не располагают к спокойному чтению.';

  return {
    score,
    verdict,
    summary,
    tone: 'poor',
    factors,
  };
}

export function formatTemp(temp: number | null): string {
  if (temp === null || Number.isNaN(temp)) return '--°';
  const rounded = Math.round(temp);
  return `${rounded > 0 ? '+' : ''}${rounded}°`;
}

export async function fetchCityWeatherAndAqi(city: CityItem): Promise<WeatherSnapshot> {
  try {
    const [wRes, aRes] = await Promise.all([
      fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,is_day,weather_code,wind_speed_10m&timezone=${encodeURIComponent(city.tz)}`
      ),
      fetch(
        `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${city.lat}&longitude=${city.lon}&current=us_aqi,pm2_5,pm10`
      ),
    ]);

    const snapshot: WeatherSnapshot = {
      cityId: city.id,
      temp: null,
      apparentTemp: null,
      humidity: null,
      windSpeed: null,
      weatherCode: null,
      isDay: true,
      aqi: null,
      pm25: null,
      pm10: null,
      updatedAt: Date.now(),
    };

    if (wRes.ok) {
      const w = await wRes.json();
      const cur = w.current;
      if (cur) {
        snapshot.temp = typeof cur.temperature_2m === 'number' ? Math.round(cur.temperature_2m) : null;
        snapshot.apparentTemp = typeof cur.apparent_temperature === 'number' ? Math.round(cur.apparent_temperature) : null;
        snapshot.humidity = typeof cur.relative_humidity_2m === 'number' ? Math.round(cur.relative_humidity_2m) : null;
        snapshot.windSpeed = typeof cur.wind_speed_10m === 'number' ? Number(cur.wind_speed_10m) : null;
        snapshot.weatherCode = typeof cur.weather_code === 'number' ? cur.weather_code : null;
        snapshot.isDay = cur.is_day !== 0;
      }
    }

    if (aRes.ok) {
      const a = await aRes.json();
      const cur = a.current;
      if (cur) {
        snapshot.aqi = typeof cur.us_aqi === 'number' ? Math.round(cur.us_aqi) : null;
        snapshot.pm25 = typeof cur.pm2_5 === 'number' ? Number(cur.pm2_5.toFixed(1)) : null;
        snapshot.pm10 = typeof cur.pm10 === 'number' ? Number(cur.pm10.toFixed(1)) : null;
      }
    }

    return snapshot;
  } catch {
    return {
      cityId: city.id,
      temp: null,
      apparentTemp: null,
      humidity: null,
      windSpeed: null,
      weatherCode: null,
      isDay: true,
      aqi: null,
      pm25: null,
      pm10: null,
      updatedAt: Date.now(),
      error: true,
    };
  }
}

export async function searchCitiesGeocoding(query: string): Promise<GeocodingResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];
  const res = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(trimmed)}&count=6&language=ru&format=json`
  );
  if (!res.ok) throw new Error('Не удалось выполнить поиск городов');
  const data = await res.json();
  return Array.isArray(data.results) ? (data.results as GeocodingResult[]) : [];
}
