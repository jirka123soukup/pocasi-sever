// Cloudflare Worker: vrátí webkamery v okolí, klíč Windy zůstává v tajné proměnné WINDY_API_KEY.
const ORIGINS = ['https://jirka123soukup.github.io'];
const APP_HEADER = 'X-Pocasi-App'; // posílá aplikace pro Android (nemá Origin)
const RADIUS_KM = 50;
const LIMIT = 30;

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') ?? '';
    const headers = { 'Content-Type': 'application/json; charset=utf-8', Vary: 'Origin' };
    const reply = (status, body, extra = {}) => new Response(JSON.stringify(body), { status, headers: { ...headers, ...extra } });

    const fromSite = ORIGINS.includes(origin);
    if (!fromSite && !(origin === '' && request.headers.has(APP_HEADER))) return reply(403, { reason: 'Přístup jen z Počasí Sever' });
    if (fromSite) headers['Access-Control-Allow-Origin'] = origin;
    if (request.method !== 'GET') return reply(405, { reason: 'Jen GET' });

    const q = new URL(request.url).searchParams;
    const lat = parseFloat(q.get('lat')), lon = parseFloat(q.get('lon'));
    if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return reply(400, { reason: 'Chybná poloha' });

    let res;
    try {
      res = await fetch('https://api.windy.com/webcams/api/v3/webcams'
        + `?nearby=${lat.toFixed(2)},${lon.toFixed(2)},${RADIUS_KM}&limit=${LIMIT}&include=images,location,urls,player&lang=cs`,
      { headers: { 'x-windy-api-key': env.WINDY_API_KEY } });
      if (!res.ok) throw new Error(String(res.status));
      const { webcams = [] } = await res.json();
      // Adresy náhledů platí jen asi 10 minut, proto krátká mezipaměť
      return reply(200, { webcams: webcams.filter((w) => w.status === 'active' && w.location).map((w) => ({
        id: w.webcamId, title: w.title, lat: w.location.latitude, lon: w.location.longitude, updated: w.lastUpdatedOn,
        image: w.images?.current?.preview ?? null, player: w.player?.day ?? null, detail: w.urls?.detail ?? null,
      })) }, { 'Cache-Control': 'private, max-age=300' });
    } catch {
      return reply(502, { reason: 'Windy teď neodpovídá, zkus to později' });
    }
  },
};
