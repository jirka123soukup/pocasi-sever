import * as L from './logic.js';

const FALLBACK = { lat: 50.7663, lon: 15.0543, name: 'Liberec', fallback: true };
// Adresa mezislužby webkamer (worker/index.js). Prázdná = tlačítko webkamer se neukáže.
const WEBCAM_API = location.hostname === 'localhost' ? '/webcams' : 'https://pocasi-webkamery.jirka123soukup.workers.dev/';
const STALE_MS = 30 * 60e3;
const $ = (id) => document.getElementById(id);

/** Texty vždy přes textContent – názvy míst přicházejí ze sítě. */
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  e.append(...kids.filter((k) => k !== null));
  return e;
}
function svg(tag, attrs, text) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}

const store = {
  get(key, def) { try { return JSON.parse(localStorage.getItem(key)) ?? def; } catch { return def; } },
  set(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* soukromý režim */ } },
};

const state = {
  manual: store.get('selected', null),
  favorites: store.get('favorites', []),
  place: null,
  tab: 0,
  tabs: L.HORIZONS.map((h) => {
    const saved = store.get(`model_${h.id}`, null);
    return { model: h.models.includes(saved) ? saved : h.models[0], forecast: null, loading: false, error: null, seq: 0, open: new Set() };
  }),
};
let refreshSeq = 0;
let lastRefresh = 0;

// ---------- data ----------

async function getJson(url) {
  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  } catch {
    throw new Error('Nepodařilo se připojit. Zkontroluj internet a zkus to znovu.');
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) throw new Error(body?.reason || `Server odpověděl chybou ${res.status}`);
  return body;
}

function locate() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude, name: null }),
      () => resolve(null),
      { timeout: 15000, maximumAge: 5 * 60e3 },
    );
  });
}

async function refresh() {
  const seq = ++refreshSeq;
  lastRefresh = Date.now();
  if (state.manual) {
    state.place = state.manual;
  } else {
    $('place-text').textContent = 'Zjišťuji polohu…';
    $('refresh').classList.add('busy');
    const found = await locate();
    if (seq !== refreshSeq) return;
    state.place = found ?? FALLBACK;
  }
  renderPlace();
  if (!state.manual && !state.place.fallback) nameCurrentPlace(seq);
  await Promise.all(L.HORIZONS.map((_, i) => load(i)));
}

/** Název se doplní, až dorazí; předpověď na něj nečeká a bez něj zůstanou souřadnice. */
async function nameCurrentPlace(seq) {
  const place = state.place;
  const name = await getJson(L.reverseUrl(place.lat, place.lon)).then(L.parseReverse, () => null);
  if (!name || seq !== refreshSeq || state.place !== place) return;
  place.name = name;
  renderPlace();
}

async function load(i) {
  const tab = state.tabs[i];
  const model = L.MODELS[tab.model];
  const { lat, lon } = state.place;
  const seq = ++tab.seq;
  tab.loading = true;
  tab.error = null;
  renderPage(i);
  try {
    const [root, meta] = await Promise.all([
      getJson(L.forecastUrl(lat, lon, L.HORIZONS[i], model)),
      getJson(`https://api.open-meteo.com/data/${model.meta}/static/meta.json`).catch(() => null),
    ]);
    if (seq !== tab.seq) return;
    tab.forecast = { ...L.parseForecast(root), run: meta?.last_run_initialisation_time ?? null, fetched: new Date() };
  } catch (e) {
    if (seq !== tab.seq) return;
    tab.error = e.message;
  }
  tab.loading = false;
  renderPage(i);
}

function selectPlace(place) {
  state.manual = place;
  store.set('selected', place);
  if (place) {
    state.favorites = [...state.favorites.filter((f) => !L.samePlace(f, place)), place];
    store.set('favorites', state.favorites);
  }
  state.tabs.forEach((t) => { t.forecast = null; t.error = null; t.seq++; t.open.clear(); });
  state.tabs.forEach((_, i) => renderPage(i));
  refresh();
}

// ---------- vykreslení ----------

function renderPlace() {
  const p = state.place;
  $('place-icon').textContent = state.manual ? '📍' : '🧭';
  $('place-text').textContent = p.name ?? 'Aktuální poloha';
  $('place-sub').textContent = state.manual ? p.region || 'Vybrané místo'
    : p.fallback ? 'Poloha nedostupná – zobrazuji Liberec'
      : `${p.name ? 'Aktuální poloha · ' : ''}${p.lat.toFixed(3)}° s. š., ${p.lon.toFixed(3)}° v. d.`;
}

const tempEl = (v, cls = '') => el('span', { class: `${L.tempClass(v)} ${cls}` }, L.temp(v));
const wetClass = (mm, code) => ((mm ?? 0) >= 0.1 || L.isPrecip(code) ? 'wet' : 'muted');
/** Emoji mlhy je na zařízeních Apple jen šedý čtverec, proto vlastní kresba: mrak nad pruhy. */
function fog() {
  const s = svg('svg', { class: 'fog', viewBox: '0 0 24 25', 'aria-hidden': 'true' });
  s.append(
    svg('path', { fill: 'currentColor', opacity: '.55', d: 'M7 13a4 4 0 0 1-.4-7.98A5.5 5.5 0 0 1 17.2 6.1 3.5 3.5 0 0 1 17.5 13z' }),
    svg('path', { fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', d: 'M3 16h13M19 16h2M6 19.5h15M4 23h11' }));
  return s;
}
const icon = (code, night) => el('span', { class: 'emo', role: 'img', 'aria-label': L.describe(code), title: L.describe(code) },
  code === 45 || code === 48 ? fog() : L.emoji(code, night));

function hourRow(p, gusts) {
  const code = L.hourCode(p);
  return el('div', { class: 'hour' },
    el('span', {}, L.hhmm(p.time)),
    icon(code, L.isNight(p)),
    tempEl(p.temp, 't'),
    el('span', { class: wetClass(p.mm, code) }, L.precip(p.mm, code)),
    el('span', { class: 'w' }, `${L.windDir(p.dir)} ${L.int(p.wind)}${gusts ? ` (${L.int(p.gusts)})` : ''} km/h`));
}

function chart(points, minStep, every, width) {
  if (points.length < 2) return null;
  const left = 20, top = 22, height = 170, bottom = height - 20;
  // Na širokém okně se graf roztáhne, na úzkém se posouvá
  const step = Math.max(minStep, (width - 40) / (points.length - 1));
  const w = (points.length - 1) * step + 40;
  const temps = points.map((p) => p.temp);
  const min = Math.min(...temps) - 1, max = Math.max(...temps) + 1;
  const rainMax = Math.max(4, ...points.map((p) => p.mm ?? 0));
  const y = (t) => bottom - (t - min) / (max - min) * (bottom - top);
  const s = svg('svg', { width: w, height, role: 'img', 'aria-label': `Graf teploty od ${L.temp(min + 1)} do ${L.temp(max - 1)} a srážek` });
  const line = [], labels = [];
  points.forEach((p, i) => {
    const x = left + i * step, h = p.time.getUTCHours(), mm = p.mm ?? 0;
    if (h % every === 0) {
      s.append(svg('line', { class: 'grid', x1: x, x2: x, y1: top, y2: bottom }));
      labels.push(svg('text', { class: 'axis', x, y: bottom + 14 }, h === 0 ? `${p.time.getUTCDate()}. ${p.time.getUTCMonth() + 1}.` : `${h}h`));
      labels.push(svg('text', { class: L.tempClass(p.temp), x, y: Math.max(11, y(p.temp) - 8) }, L.temp(p.temp)));
    }
    if (mm >= 0.1 || L.isPrecip(p.code)) {
      const bar = Math.max(3, mm / rainMax * (bottom - top) * 0.5);
      s.append(svg('rect', { class: 'bar', x: x - step * 0.4, y: bottom - bar, width: step * 0.8, height: bar }));
      if (mm >= 0.5 && h % every === every / 2) labels.push(svg('text', { class: 'mm', x, y: bottom - bar - 4 }, L.dec1(mm)));
    }
    line.push(`${x.toFixed(1)},${y(p.temp).toFixed(1)}`);
  });
  s.append(svg('polyline', { class: 'curve', points: line.join(' ') }), ...labels);
  return el('div', { class: 'chart' }, s);
}

function shortRange(f, width) {
  const n = f.hourly[0], code = L.hourCode(n);
  const days = groupBy(f.hourly);
  return [
    el('section', { class: 'now' }, icon(code, L.isNight(n)), el('div', {},
      tempEl(n.temp, 'big'),
      el('div', { class: 'what' }, L.describe(code)),
      el('p', {}, 'Pocitově ', tempEl(n.feels), ` · vlhkost ${L.int(n.humidity)} %`),
      el('p', {}, `Vítr ${L.windDir(n.dir)} ${L.int(n.wind)} km/h, nárazy ${L.int(n.gusts)} km/h`),
      el('p', { class: 'small' }, `Tlak ${L.int(n.pressure)} hPa${f.elevation === null ? '' : ` · model. výška ${L.int(f.elevation)} m`}`))),
    chart(f.hourly, 14, 6, width),
    el('div', { class: 'days' }, ...[...days.values()].map((hours) => el('section', {},
      el('h2', {}, L.dayLabel(hours[0].time, f.today)),
      ...hours.map((p) => hourRow(p, true))))),
  ];
}
function groupBy(hourly) {
  const m = new Map();
  hourly.forEach((p) => { const k = L.dateKey(p.time); m.set(k, [...(m.get(k) ?? []), p]); });
  return m;
}

function dailyRange(f, tab, width) {
  const three = L.threeHourly(f.hourly);
  const byDay = groupBy(three);
  return [
    chart(three, 16, 12, width),
    el('div', { class: 'cards' }, ...f.daily.map((d) => {
      const key = L.dateKey(d.date), code = L.dayCode(d);
      const card = el('details', { class: 'day' },
        el('summary', {},
          el('div', { class: 'top' }, icon(code),
            el('div', { class: 'name' }, el('b', {}, L.dayLabel(d.date, f.today)), el('div', { class: 'muted small' }, L.describe(code) + (d.until ? ` · data jen do ${d.until}` : ''))),
            el('div', { class: 'right' },
              el('div', { class: 'range' }, tempEl(d.max), ' / ', tempEl(d.min)),
              el('div', { class: wetClass(d.mm, code) }, L.precip(d.mm, code)))),
          el('div', { class: 'muted small' }, `Vítr do ${L.int(d.wind)} km/h, nárazy ${L.int(d.gusts)} km/h${d.sun === null ? '' : ` · slunce ${L.dec1(d.sun)} h`}`)),
        el('div', { class: 'hours' }, ...(byDay.get(key) ?? []).map((p) => hourRow(p, false))));
      card.open = tab.open.has(key);
      card.addEventListener('toggle', () => (card.open ? tab.open.add(key) : tab.open.delete(key)));
      return card;
    })),
  ];
}

function renderPage(i) {
  const h = L.HORIZONS[i], tab = state.tabs[i], model = L.MODELS[tab.model], f = tab.forecast;
  const inner = pages[i].querySelector('.inner');
  const chartX = inner.querySelector('.chart')?.scrollLeft ?? 0;
  const run = f?.run ? new Date(f.run * 1000) : null;
  const info = model.desc
    + (run ? ` · běh ${run.getUTCDate()}. ${run.getUTCMonth() + 1}. ${String(run.getUTCHours()).padStart(2, '0')} UTC` : '')
    + (model.maxHours < h.hours ? ` · dosah +${model.maxHours} h` : '');
  const kids = [
    el('div', { class: 'models', role: 'group', 'aria-label': 'Model' }, ...h.models.map((m) => el('button', {
      'aria-pressed': String(m === tab.model),
      onclick: () => {
        if (m === tab.model) return;
        tab.model = m;
        tab.forecast = null;
        store.set(`model_${h.id}`, m);
        if (state.place) load(i); else renderPage(i);
      },
    }, L.MODELS[m].label))),
    el('div', { class: 'muted small' }, info),
  ];
  if (f) {
    kids.push(el('div', { class: 'muted small' }, tab.loading ? 'Aktualizuji…'
      : `Aktualizováno ${f.fetched.toLocaleTimeString('cs', { hour: '2-digit', minute: '2-digit' })}`));
  }
  if (tab.error) kids.push(el('div', { class: 'error', role: 'alert' }, `⚠️ ${tab.error}`));
  if (f && !f.hourly.length) kids.push(el('p', { class: 'message' }, 'Model pro toto místo nevrátil žádná data.'));
  else if (f) kids.push(...(h.id === 'SHORT' ? shortRange(f, inner.clientWidth - 32) : dailyRange(f, tab, inner.clientWidth - 32)));
  else if (!tab.error) kids.push(el('p', { class: 'message muted' }, 'Načítám předpověď…'));
  kids.push(el('footer', {}, 'Data: ', el('a', { href: 'https://open-meteo.com/', target: '_blank', rel: 'noopener' }, 'Open-Meteo'),
    ' (CC BY 4.0), modely DWD ICON a ECMWF IFS. Název aktuální polohy: ', el('a', { href: 'https://www.bigdatacloud.com/', target: '_blank', rel: 'noopener' }, 'BigDataCloud'),
    '. Poloha se posílá jen zaokrouhlená: pro předpověď asi na 1 km, pro název obce asi na 100 m.'));
  inner.replaceChildren(...kids.filter(Boolean));
  const c = inner.querySelector('.chart');
  if (c) c.scrollLeft = chartX;
  $('refresh').classList.toggle('busy', state.tabs.some((t) => t.loading));
}

// ---------- záložky a přejíždění ----------

const pager = $('pager');
const pages = L.HORIZONS.map((h, i) => {
  const page = el('section', { class: 'page', id: `page-${i}`, role: 'tabpanel', 'aria-labelledby': `tab-${i}` },
    el('div', { class: 'pull' }), el('div', { class: 'inner' }));
  pager.append(page);
  $('tabs').append(el('button', {
    role: 'tab', id: `tab-${i}`, 'aria-controls': `page-${i}`,
    onclick: () => pager.scrollTo({ left: i * pager.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }),
  }, h.label));
  pullToRefresh(page);
  return page;
});
function markTab(i) {
  state.tab = i;
  [...$('tabs').children].forEach((b, j) => {
    b.setAttribute('aria-selected', String(i === j));
    b.tabIndex = i === j ? 0 : -1;
  });
  // Skryté stránky nesmí chytat klávesnici ani čtečku
  pages.forEach((p, j) => { p.inert = i !== j; });
}
pager.addEventListener('scroll', () => {
  const i = Math.round(pager.scrollLeft / pager.clientWidth);
  if (i !== state.tab && pages[i]) markTab(i);
}, { passive: true });
$('tabs').addEventListener('keydown', (e) => {
  const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  const next = d && $('tabs').children[state.tab + d];
  if (next) { next.focus(); next.click(); }
});

let width = innerWidth;
addEventListener('resize', () => {
  if (innerWidth === width) return; // na mobilu se mění jen výška (lišta prohlížeče)
  width = innerWidth;
  pager.scrollTo({ left: state.tab * pager.clientWidth, behavior: 'instant' });
  pages.forEach((_, i) => renderPage(i));
});

function pullToRefresh(page) {
  const bar = page.firstChild;
  let start = null, dy = 0;
  const reset = () => { start = null; dy = 0; bar.style.height = ''; };
  page.addEventListener('touchstart', (e) => {
    start = page.scrollTop <= 0 && e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    dy = 0;
  }, { passive: true });
  page.addEventListener('touchmove', (e) => {
    if (!start) return;
    const x = e.touches[0].clientX - start.x, y = e.touches[0].clientY - start.y;
    if (dy === 0 && (y < 8 || Math.abs(x) > y)) { if (Math.abs(x) > 8 || y < 0) start = null; return; }
    dy = y;
    bar.style.height = `${Math.max(0, Math.min(70, dy / 2))}px`;
    bar.textContent = dy > 110 ? 'Pusť pro obnovení' : 'Stáhni pro obnovení';
  }, { passive: true });
  page.addEventListener('touchend', () => { const go = start && dy > 110; reset(); if (go) refresh(); });
  page.addEventListener('touchcancel', reset);
}

// ---------- výběr místa ----------

const picker = $('picker'), query = $('query');
let searchSeq = 0, searchTimer;

function placeItem(p, selected, removable) {
  return el('div', { class: 'item' },
    el('button', { onclick: () => { picker.close(); selectPlace(p); } },
      el('span', {}, p ? p.name : '🧭 Aktuální poloha', selected ? ' ✓' : ''),
      p?.region ? el('span', { class: 'muted small' }, p.region) : null),
    removable ? el('button', {
      class: 'icon-btn', 'aria-label': `Odebrat ${p.name}`, onclick: () => {
        state.favorites = state.favorites.filter((f) => !L.samePlace(f, p));
        store.set('favorites', state.favorites);
        if (L.samePlace(state.manual, p)) selectPlace(null);
        showFavorites();
      },
    }, '🗑') : null);
}
function showFavorites() {
  $('picker-list').replaceChildren(placeItem(null, !state.manual, false),
    ...state.favorites.map((p) => placeItem(p, L.samePlace(p, state.manual), true)),
    ...(state.favorites.length ? [] : [el('p', { class: 'hint' }, 'Vyhledej místo a uloží se sem.')]));
}
const hint = (t) => $('picker-list').replaceChildren(el('p', { class: 'hint' }, t));

query.addEventListener('input', () => {
  clearTimeout(searchTimer);
  const q = query.value.trim(), seq = ++searchSeq;
  if (q.length < 2) return showFavorites();
  searchTimer = setTimeout(async () => {
    hint('Hledám…');
    try {
      const found = L.parsePlaces(await getJson(`https://geocoding-api.open-meteo.com/v1/search?count=15&language=cs&format=json&name=${encodeURIComponent(q)}`));
      if (seq !== searchSeq) return;
      if (found.length) $('picker-list').replaceChildren(...found.map((p) => placeItem(p, false, false)));
      else hint('Nic nenalezeno');
    } catch (e) { if (seq === searchSeq) hint(`⚠️ ${e.message}`); }
  }, 350);
});
$('place').addEventListener('click', () => { query.value = ''; searchSeq++; showFavorites(); picker.showModal(); });
$('picker-close').addEventListener('click', () => picker.close());
picker.addEventListener('click', (e) => { if (e.target === picker) picker.close(); });
picker.addEventListener('close', () => { clearTimeout(searchTimer); searchSeq++; });

// ---------- webkamery ----------

const cams = $('cams');
let camSeq = 0;

function showCamList() {
  $('cams-player').replaceChildren(); // zastaví přehrávač
  $('cams-player').hidden = true;
  $('cams-back').hidden = true;
  $('cams-list').hidden = false;
  $('cams-title').textContent = 'Webkamery v okolí';
}
function playCam(cam) {
  $('cams-title').textContent = cam.title;
  $('cams-player').replaceChildren(
    el('iframe', { src: cam.player, title: `Přehrávač: ${cam.title}`, allow: 'fullscreen', allowfullscreen: '' }),
    el('p', {}, cam.detail ? el('a', { href: cam.detail, target: '_blank', rel: 'noopener' }, 'Otevřít na Windy.com') : ''));
  $('cams-player').hidden = false;
  $('cams-list').hidden = true;
  $('cams-back').hidden = false;
  $('cams-back').focus();
}
async function openCams() {
  if (!state.place) return;
  const { lat, lon } = state.place, seq = ++camSeq, list = $('cams-list');
  const say = (t) => list.replaceChildren(el('p', { class: 'hint' }, t));
  showCamList();
  say('Hledám webkamery…');
  cams.showModal();
  try {
    const found = L.parseWebcams(await getJson(`${WEBCAM_API}?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`), lat, lon);
    if (seq !== camSeq) return;
    if (!found.length) return say('Do 50 km tu není žádná webkamera.');
    list.replaceChildren(...found.map((c) => el('button', { class: 'cam', onclick: () => playCam(c) },
      c.image ? el('img', { src: c.image, alt: '', loading: 'lazy', width: 400, height: 224 }) : el('span', { class: 'noimg' }, '📷'),
      el('span', {}, el('span', {}, c.title),
        el('span', { class: 'muted small' }, `${Math.round(c.km)} km${c.updated ? ` · ${L.ago(c.updated)}` : ''}`)))));
    list.scrollTop = 0;
  } catch (e) { if (seq === camSeq) say(`⚠️ ${e.message}`); }
}
$('webcams').hidden = !WEBCAM_API;
$('webcams').addEventListener('click', openCams);
$('cams-back').addEventListener('click', showCamList);
$('cams-close').addEventListener('click', () => cams.close());
cams.addEventListener('click', (e) => { if (e.target === cams) cams.close(); });
cams.addEventListener('close', () => { camSeq++; showCamList(); });

// ---------- start ----------

$('refresh').addEventListener('click', refresh);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && Date.now() - lastRefresh > STALE_MS) refresh();
});
markTab(0);
pages.forEach((_, i) => renderPage(i));
refresh();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
