import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../logic.js';

const hour = (t, o = {}) => ({ time: new Date(`2026-12-22T${t}Z`), temp: 5, mm: 0, code: 3, ...o });

test('slabé srážky nezapadnou', () => {
  assert.equal(L.precip(0, 61), 'slabě');
  assert.equal(L.precip(0, 3), '0 mm');
  assert.equal(L.precip(1.25, 61), '1,3 mm');
  assert.equal(L.withPrecip(3, 0.3, 4), 61);
  assert.equal(L.withPrecip(3, 0.3, -1), 71);
});

test('nula a mínus modře, plus červeně', () => {
  assert.equal(L.tempClass(0.4), 'cold');
  assert.equal(L.temp(-0.4), '0°');
  assert.equal(L.tempClass(0.5), 'warm');
  assert.equal(L.tempClass(-3), 'cold');
});

test('tříhodinový blok sečte srážky a přednost má déšť', () => {
  const r = L.threeHourly([hour('01:00', { mm: 0.2, code: 61 }), hour('02:00', { mm: 0.3, code: 63 }), hour('03:00')]);
  assert.equal(r.length, 1);
  assert.ok(Math.abs(r[0].mm - 0.5) < 1e-9);
  assert.equal(r[0].code, 63);
});

test('minulé hodiny a prázdný konec modelu se vynechají, čas je podle místa', () => {
  const f = L.parseForecast({
    utc_offset_seconds: 3600,
    hourly: { time: ['2026-12-22T10:00', '2026-12-22T11:00', '2026-12-22T12:00'], temperature_2m: [1, 2, null] },
    daily: { time: ['2026-12-22'], temperature_2m_max: [3] },
  }, Date.parse('2026-12-22T10:30Z'));
  assert.deepEqual(f.hourly.map((p) => p.temp), [2]);
  assert.equal(f.today, '2026-12-22');
});

test('směr větru a názvy dnů', () => {
  assert.equal(L.windDir(0), 'S');
  assert.equal(L.windDir(270), 'Z');
  assert.equal(L.windDir(359), 'S');
  assert.equal(L.dayLabel(new Date('2026-12-23T00:00Z'), '2026-12-22'), 'Zítra');
  assert.equal(L.dayLabel(new Date('2026-12-24T00:00Z'), '2026-12-22'), 'Čtvrtek 24. 12.');
});

test('neúplný poslední den se dopočítá z hodin', () => {
  const time = Array.from({ length: 24 }, (_, i) => `2026-12-26T${String(i).padStart(2, '0')}:00`);
  const make = (n) => L.parseForecast({
    hourly: { time, temperature_2m: time.map((_, i) => (i < n ? i + 5 : null)), precipitation: time.map(() => 0.1), weather_code: time.map(() => 3) },
    daily: { time: ['2026-12-26'], temperature_2m_max: [null] },
  }, Date.parse('2026-12-22T00:00Z')).daily;
  const [d] = make(20);
  assert.deepEqual([d.max, d.min, d.code, d.until], [24, 5, 61, '19:00']);
  assert.ok(Math.abs(d.mm - 2) < 1e-9);
  assert.equal(make(8).length, 0);
});

test('název obce: poloha se posílá zaokrouhlená, chybějící název nevadí', () => {
  assert.match(L.reverseUrl(50.3569912, 13.7966712), /latitude=50\.357&longitude=13\.797&/);
  assert.equal(L.parseReverse({ city: 'Louny', locality: 'X' }), 'Louny');
  assert.equal(L.parseReverse({ city: '', locality: 'Chožov' }), 'Chožov');
  assert.equal(L.parseReverse({}), null);
});
