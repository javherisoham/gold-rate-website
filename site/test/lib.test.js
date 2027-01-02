import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/lib.js';
import * as V from '../src/views.js';
import { CITIES } from '../src/cities.js';

const HEAD = 'rate_date,city,metal,purity,inr_per_gram,session,published_at,origin,collected_at\n';
const row = (d, city, metal, purity, v, session = '', origin = 'live', at = `${d}T21:00:00+05:30`) => [d, city, metal, purity, v, session, '', origin, at].join(',');
// 24 Dec 2026 is a Thursday. IBJA is closed on the 25th to 27th.
const ibja = HEAD + [
  row('2026-12-23', 'all', 'gold', '999', 10000, 'pm'), row('2026-12-23', 'all', 'gold', '916', 9160, 'pm'), row('2026-12-23', 'all', 'platinum', '999', 5000, 'pm'),
  row('2026-12-24', 'all', 'gold', '999', 11000, 'am'), row('2026-12-24', 'all', 'gold', '999', 12000, 'pm'), row('2026-12-24', 'all', 'gold', '916', 10992, 'pm'),
  row('2026-12-28', 'all', 'gold', '999', 10000, 'am'), row('2026-12-28', 'all', 'gold', '916', 9160, 'am'),
].join('\n');
const north = HEAD + [row('2026-12-23', 'all', 'gold', '22K', 9300), row('2026-12-24', 'all', 'gold', '22K', 11000), row('2026-12-24', 'all', 'gold', '22K', 11100, '', 'live', '2026-12-24T22:00:00+05:30')].join('\n');
const south = HEAD + [row('2026-12-23', 'Kerala', 'gold', '22K', 9400), row('2026-12-23', 'Tamil Nadu', 'gold', '22K', 9500)].join('\n');
const model = L.buildModel({ ibja, north, south }, {
  ibja: { name: 'IBJA', url: 'https://ibjarates.com/' }, north: { name: 'North', url: 'https://n.example/' }, south: { name: 'South <b>', url: 'https://s.example/' },
}, { north: { last_success: '2026-12-28T10:00:00+05:30' }, ibja: { last_success: '2026-12-28T10:00:00+05:30' } });
const D = L.toDay, { north: N, south: S } = model.brands;
const city = (id) => CITIES.find((c) => c.id === id);

test('there are 36 states and union territories', () => assert.equal(CITIES.length, 36));

test('dates survive a round trip', () => {
  assert.equal(L.toIso(D('2026-12-24')), '2026-12-24');
  assert.equal(L.weekday(D('2026-12-24')), 4);
});

test('evening market rate wins, morning is the fallback', () => {
  assert.deepEqual(L.marketOn(model, 'gold', '24K', D('2026-12-24')), { value: 12000, day: D('2026-12-24'), session: 'pm' });
  assert.equal(L.marketOn(model, 'gold', '22K', D('2026-12-28')).session, 'am');
});

test('no market rate is invented for closed days', () => {
  assert.equal(L.marketOn(model, 'gold', '22K', D('2026-12-26')), null);
  assert.equal(L.marketBefore(model, 'gold', '22K', D('2026-12-26')).day, D('2026-12-24'));
});

test('an unchanged metal still has a rate on an open day', () => assert.equal(L.marketOn(model, 'platinum', 'unstated', D('2026-12-24')).value, 5000));

test('18K uses 750 fineness, and 9K has no market rate', () => {
  assert.equal(L.marketOn(model, 'gold', '18K', D('2026-12-23')).value, 7500);
  assert.equal(L.marketOn(model, 'gold', '9K', D('2026-12-23')), null);
});

test('the last same-day revision counts, and carries until we last looked', () => {
  const k = L.pick(N, 'gold', '22K').key;
  assert.equal(L.rateAt(N, k, D('2026-12-24')), 11100);
  assert.equal(L.rateAt(N, k, D('2026-12-28')), 11100);
  assert.equal(L.rateAt(N, k, D('2026-12-29')), null);
  assert.equal(L.rateAt(N, k, D('2026-12-22')), null);
});

test('premiums skip closed days', () => {
  const days = L.premiumDays(model, N, L.pick(N, 'gold', '22K'), 'gold').map(([d, r, m]) => [L.toIso(d), r - m]);
  assert.deepEqual(days, [['2026-12-23', 140], ['2026-12-24', 108], ['2026-12-28', 1940]]);
});

test('cities match by state, and are never guessed', () => {
  assert.equal(L.pick(S, 'gold', '22K', city('kerala')).place, 'Kerala');
  assert.equal(L.pick(S, 'gold', '22K', city('goa')).status, 'no-city');
  assert.equal(L.pick(N, 'gold', '22K', city('goa')).status, 'ok');
  assert.equal(L.pick(N, 'silver', '22K').status, 'unpublished');
});

test('a brand that has not been read lately leaves the board', () => {
  const b = L.board(model, { metal: 'gold', karat: '22K', city: null, day: model.latest });
  assert.deepEqual(b.rows.map((r) => r.brand.id), ['north']);
  assert.equal(b.missing.find((m) => m.brand.id === 'south').why, 'stale');
});

test('every page renders, with names escaped', () => {
  const ctx = { link: (p) => p, config: { name: 'x', tagline: '', repository: '' }, rows: 1 };
  for (const metal of L.METALS) for (const karat of ['24K', '22K', '18K']) for (const c of ['', 'goa', 'kerala']) for (const [name, view] of Object.entries(V.VIEWS)) {
    for (const id of name === 'brand' ? ['north', 'south'] : ['']) {
      const { html } = view(model, { ...V.DEFAULTS, metal, karat, city: c, id, day: D('2026-12-26') }, ctx);
      assert.ok(html.includes('<h1>'));
      assert.doesNotMatch(html, /undefined|NaN|Infinity|South <b>/, `${name} ${metal} ${karat} ${c}`);
    }
  }
});

test('silver compares 999 before other purities', () => {
  const b = { series: { 'all|silver|925|': [[1, 1]], 'all|silver|unstated|': [[1, 1]], 'all|silver|999|': [[1, 1]] } };
  assert.equal(L.pick(b, 'silver').purity, '999');
});

test('the world estimate adds the duty of the day, stops where IBJA starts, and stays out of premiums', () => {
  const csv = HEAD + [row('2026-12-20', 'all', 'gold', '999', 1000), row('2026-12-21', 'all', 'gold', '999', 1000), row('2026-12-24', 'all', 'gold', '999', 1000)].join('\n');
  const m = { ...model, world: L.worldPlusDuty(csv, [{ from: '2026-01-01', percent: 6 }, { from: '2026-12-21', percent: 15 }]) };
  assert.deepEqual(L.worldBefore(m, 'gold', '24K', 0), [[D('2026-12-20'), 1060], [D('2026-12-21'), 1150]]);
  assert.equal(L.marketOn(m, 'gold', '24K', D('2026-12-21')), null);
});
