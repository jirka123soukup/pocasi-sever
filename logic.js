// Pravidla převzatá z androidové aplikace Počasí Sever (Models.kt, WeatherCodes.kt, ForecastContent.kt).

export const MODELS = {
  ICON_D2: { api: 'icon_d2', meta: 'dwd_icon_d2', label: 'ICON-D2', desc: 'DWD, 2,2 km, aktualizace po 3 h', maxHours: 48 },
  ICON_EU: { api: 'icon_eu', meta: 'dwd_icon_eu', label: 'ICON-EU', desc: 'DWD, 7 km, aktualizace po 3 h', maxHours: 120 },
  ICON_GLOBAL: { api: 'icon_global', meta: 'dwd_icon', label: 'ICON Global', desc: 'DWD, 13 km, aktualizace po 6 h', maxHours: 180 },
  ECMWF_IFS: { api: 'ecmwf_ifs025', meta: 'ecmwf_ifs025', label: 'ECMWF IFS', desc: 'ECMWF, 25 km, až 15 dní', maxHours: 360 },
};

export const HORIZONS = [
  { id: 'SHORT', label: '48 hodin', hours: 48, models: ['ICON_D2', 'ICON_EU'] },
  { id: 'MEDIUM', label: '5 dní', hours: 120, models: ['ICON_EU', 'ICON_GLOBAL'] },
  { id: 'LONG', label: '8 dní', hours: 192, models: ['ICON_GLOBAL', 'ECMWF_IFS'] },
];

const HOURLY = ['temperature_2m', 'apparent_temperature', 'precipitation', 'weather_code', 'wind_speed_10m',
  'wind_gusts_10m', 'wind_direction_10m', 'pressure_msl', 'relative_humidity_2m'];
const DAILY = ['weather_code', 'temperature_2m_max', 'temperature_2m_min', 'precipitation_sum',
  'wind_speed_10m_max', 'wind_gusts_10m_max', 'sunshine_duration'];

export function forecastUrl(lat, lon, horizon, model) {
  const range = horizon.id === 'SHORT'
    ? `forecast_hours=${horizon.hours}&forecast_days=3`
    : `forecast_days=${Math.ceil(horizon.hours / 24)}`;
  // Soukromí: na server jde poloha zaokrouhlená na ~1 km
  return `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}`
    + `&models=${model.api}&timezone=auto&${range}&hourly=${HOURLY.join(',')}&daily=${DAILY.join(',')}&wind_speed_unit=kmh`;
}

/** Místní čas místa předpovědi je uložený v UTC složkách Date, aby nezáležel na pásmu prohlížeče. */
const local = (s) => new Date(s.length === 10 ? `${s}T00:00Z` : `${s}Z`);
export const dateKey = (d) => d.toISOString().slice(0, 10);

export function parseForecast(root, nowMs = Date.now()) {
  if (root.error) throw new Error(root.reason || 'Chyba API');
  const offset = (root.utc_offset_seconds || 0) * 1000;
  const placeNow = nowMs + offset;
  const h = root.hourly || { time: [] };
  const d = root.daily || { time: [] };
  const at = (o, key, i) => o[key]?.[i] ?? null;
  const hourly = h.time.map((t, i) => ({
    time: local(t),
    temp: at(h, 'temperature_2m', i),
    feels: at(h, 'apparent_temperature', i),
    mm: at(h, 'precipitation', i),
    code: at(h, 'weather_code', i),
    wind: at(h, 'wind_speed_10m', i),
    gusts: at(h, 'wind_gusts_10m', i),
    dir: at(h, 'wind_direction_10m', i),
    pressure: at(h, 'pressure_msl', i),
    humidity: at(h, 'relative_humidity_2m', i),
  })).filter((p) => p.time.getTime() > placeNow - 3600e3 && p.temp !== null);
  const daily = d.time.map((t, i) => ({
    date: local(t),
    code: at(d, 'weather_code', i),
    max: at(d, 'temperature_2m_max', i),
    min: at(d, 'temperature_2m_min', i),
    mm: at(d, 'precipitation_sum', i),
    wind: at(d, 'wind_speed_10m_max', i),
    gusts: at(d, 'wind_gusts_10m_max', i),
    sun: at(d, 'sunshine_duration', i) === null ? null : at(d, 'sunshine_duration', i) / 3600,
  })).map((x) => (x.max === null ? partialDay(x.date, hourly) : x)).filter(Boolean);
  return { hourly, daily, elevation: root.elevation ?? null, today: dateKey(new Date(placeNow)) };
}

/** Den, kde model končí před půlnocí, API nesečte: dopočítá se z hodin, pokud jich je aspoň 12. */
function partialDay(date, hourly) {
  const hours = hourly.filter((p) => dateKey(p.time) === dateKey(date));
  if (hours.length < 12) return null;
  const vals = (k) => hours.map((p) => p[k]).filter((v) => v !== null);
  const max = (k) => (vals(k).length ? Math.max(...vals(k)) : null);
  const wet = hours.map(hourCode).filter(isPrecip);
  return {
    date,
    code: wet.length ? Math.max(...wet) : (hours.find((p) => p.time.getUTCHours() === 12) ?? hours[0]).code,
    max: max('temp'), min: Math.min(...vals('temp')),
    mm: vals('mm').length ? vals('mm').reduce((a, b) => a + b, 0) : null,
    wind: max('wind'), gusts: max('gusts'), sun: null,
    until: hhmm(hours.at(-1).time),
  };
}

export function emoji(code, night = false) {
  switch (code) {
    case 0: return night ? '🌙' : '☀️';
    case 1: return night ? '🌙' : '🌤️';
    case 2: return '⛅';
    case 3: return '☁️';
    case 45: case 48: return '🌫️';
    case 51: case 53: case 55: case 56: case 57: return '🌦️';
    case 61: case 63: case 65: case 80: case 81: case 82: return '🌧️';
    case 66: case 67: return '🌨️';
    case 71: case 73: case 75: case 77: case 85: case 86: return '❄️';
    case 95: case 96: case 99: return '⛈️';
    default: return '·';
  }
}

const DESCRIPTIONS = {
  0: 'Jasno', 1: 'Skoro jasno', 2: 'Polojasno', 3: 'Zataženo', 45: 'Mlha', 48: 'Mlha s námrazou',
  51: 'Slabé mrholení', 53: 'Mrholení', 55: 'Silné mrholení', 56: 'Mrznoucí mrholení', 57: 'Mrznoucí mrholení',
  61: 'Slabý déšť', 63: 'Déšť', 65: 'Silný déšť', 66: 'Mrznoucí déšť', 67: 'Mrznoucí déšť',
  71: 'Slabé sněžení', 73: 'Sněžení', 75: 'Silné sněžení', 77: 'Sněhová zrna',
  80: 'Slabé přeháňky', 81: 'Přeháňky', 82: 'Silné přeháňky', 85: 'Sněhové přeháňky', 86: 'Silné sněhové přeháňky',
  95: 'Bouřka', 96: 'Bouřka s kroupami', 99: 'Bouřka s kroupami',
};
export const describe = (code) => DESCRIPTIONS[code] ?? '—';

export const isPrecip = (code) => code !== null && code >= 51;

/** Model občas hlásí srážky jen v množství a kód nechá na oblačnosti: pak platí množství. */
export function withPrecip(code, mm, temp) {
  if (isPrecip(code) || (mm ?? 0) < 0.1) return code;
  return (temp ?? 1) <= 0 ? 71 : 61;
}
export const hourCode = (p) => withPrecip(p.code, p.mm, p.temp);
export const dayCode = (d) => withPrecip(d.code, d.mm, d.max);
export const isNight = (p) => p.time.getUTCHours() < 6 || p.time.getUTCHours() >= 20;

/** Vzorky po 3 h; srážky se sčítají za předchozí 3 hodiny a déšť v kterékoli z nich má přednost. */
export function threeHourly(hourly) {
  return hourly.flatMap((p, i) => {
    if (p.time.getUTCHours() % 3 !== 0) return [];
    const win = hourly.slice(Math.max(0, i - 2), i + 1);
    const mms = win.map((w) => w.mm).filter((v) => v !== null);
    const wet = win.map(hourCode).filter(isPrecip);
    return [{
      ...p,
      mm: mms.length ? mms.reduce((a, b) => a + b, 0) : null,
      code: wet.length ? Math.max(...wet) : p.code,
    }];
  });
}

const DIRS = ['S', 'SV', 'V', 'JV', 'J', 'JZ', 'Z', 'SZ'];
export const windDir = (deg) => (deg === null ? '' : DIRS[Math.floor(((deg % 360) + 22) / 45) % 8]);

export const int = (v) => (v === null ? '–' : String(Math.round(v) + 0));
export const temp = (v) => (v === null ? '–' : `${int(v)}°`);
/** Nad nulou červeně, nula a méně modře (podle zaokrouhlené hodnoty). */
export const tempClass = (v) => (v === null ? '' : Math.round(v) <= 0 ? 'cold' : 'warm');
export const dec1 = (v) => v.toFixed(1).replace('.', ',');
export function precip(mm, code) {
  if (mm === null) return '–';
  if (mm < 0.1) return isPrecip(code) ? 'slabě' : '0 mm';
  return `${dec1(mm)} mm`;
}

const WEEKDAYS = ['Neděle', 'Pondělí', 'Úterý', 'Středa', 'Čtvrtek', 'Pátek', 'Sobota'];
export function dayLabel(date, today) {
  const diff = Math.round((date - local(today)) / 86400e3);
  if (diff === 0) return 'Dnes';
  if (diff === 1) return 'Zítra';
  return `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()}. ${date.getUTCMonth() + 1}.`;
}
export const hhmm = (d) => d.toISOString().slice(11, 16);

export function parsePlaces(json) {
  return (json.results || [])
    .map((r) => {
      const cz = r.country_code === 'CZ';
      const admin = r.admin1 && (cz && !/(Praha|kraj)$/i.test(r.admin1) && !/^Kraj /i.test(r.admin1) ? `${r.admin1} kraj` : r.admin1);
      return { cz, name: r.name, lat: r.latitude, lon: r.longitude, region: [admin, r.country].filter(Boolean).join(', ') };
    })
    .sort((a, b) => b.cz - a.cz)
    .map(({ cz, ...p }) => p);
}
export function distanceKm(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const a = Math.sin((lat2 - lat1) * rad / 2) ** 2
    + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin((lon2 - lon1) * rad / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}
/** Adresy ze sítě se pustí dál, jen když míří na Windy. */
const windyUrl = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && /(^|\.)windy\.com$/.test(x.hostname) ? x.href : null; } catch { return null; } };
export function parseWebcams(json, lat, lon) {
  return (json.webcams || [])
    .map((w) => ({
      title: w.title || 'Webkamera', km: distanceKm(lat, lon, w.lat, w.lon), updated: Date.parse(w.updated) || null,
      image: windyUrl(w.image), player: windyUrl(w.player), detail: windyUrl(w.detail),
    }))
    .filter((w) => w.player && Number.isFinite(w.km))
    .sort((a, b) => a.km - b.km);
}
export function ago(ms, now = Date.now()) {
  const min = Math.max(0, Math.round((now - ms) / 60e3));
  if (min < 1) return 'právě teď';
  if (min < 60) return `před ${min} min`;
  if (min < 48 * 60) return `před ${Math.round(min / 60)} h`;
  return `před ${Math.round(min / 1440)} dny`;
}

/** Název obce k aktuální poloze; na dohledání stačí přesnost asi 100 m. */
export const reverseUrl = (lat, lon) =>
  `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&localityLanguage=cs`;
export const parseReverse = (json) => json.city || json.locality || null;

export const samePlace = (a, b) => !!a && !!b && Math.abs(a.lat - b.lat) < 0.001 && Math.abs(a.lon - b.lon) < 0.001;
