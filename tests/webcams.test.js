import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../logic.js';
import worker from '../worker/index.js';

const SITE = 'https://jirka123soukup.github.io';
const ask = (q, origin = SITE) => worker.fetch(new Request(`https://w.example/?${q}`, { headers: { Origin: origin } }), { WINDY_API_KEY: 'tajny' });

test('mezislužba: jen z webu, jen platná poloha, klíč se nevrací', async (t) => {
  let sent;
  t.mock.method(globalThis, 'fetch', async (url, o) => {
    sent = { url, key: o.headers['x-windy-api-key'] };
    return Response.json({ webcams: [
      { webcamId: 1, title: 'A', status: 'active', location: { latitude: 50, longitude: 14 }, player: { day: 'https://webcams.windy.com/p' } },
      { webcamId: 2, title: 'B', status: 'inactive', location: { latitude: 50, longitude: 14 } }] });
  });
  assert.equal((await ask('lat=50&lon=14', 'https://jinde.cz')).status, 403);
  assert.equal((await ask('lat=x&lon=14')).status, 400);
  assert.equal(sent, undefined);
  const r = await ask('lat=50.35699&lon=13.79667');
  const text = await r.text();
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), SITE);
  assert.match(sent.url, /nearby=50\.36,13\.80,50&/);
  assert.equal(sent.key, 'tajny');
  assert.ok(!text.includes('tajny'));
  assert.deepEqual(JSON.parse(text).webcams.map((w) => w.id), [1]);
});

test('mezislužba: pustí aplikaci, cizí web s její hlavičkou ne', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ webcams: [] }));
  const go = (headers) => worker.fetch(new Request('https://w.example/?lat=50&lon=14', { headers }), { WINDY_API_KEY: 'k' });
  assert.equal((await go({ 'X-Pocasi-App': '2.1' })).status, 200);
  assert.equal((await go({})).status, 403);
  assert.equal((await go({ 'X-Pocasi-App': '2.1', Origin: 'https://jinde.cz' })).status, 403);
});

test('kamery seřazené podle vzdálenosti, cizí adresy neprojdou', () => {
  const cam = (title, lat, player = 'https://webcams.windy.com/p') => ({ title, lat, lon: 14, player });
  const r = L.parseWebcams({ webcams: [cam('daleko', 50.4), cam('blízko', 50.1), cam('zlá', 50, 'https://windy.com.zly.cz/'), cam('js', 50, 'javascript:1')] }, 50, 14);
  assert.deepEqual(r.map((c) => c.title), ['blízko', 'daleko']);
  assert.ok(Math.abs(r[0].km - 11.1) < 0.1);
  assert.equal(L.ago(0, 5 * 60e3), 'před 5 min');
});
