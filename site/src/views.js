// Each page is a function: (model, state, ctx) => { title, description, html, charts }.
// The build calls them to write the pages, and the browser calls them again when a visitor
// changes a choice, so both always agree.
import * as L from './lib.js';
import { CITIES } from './cities.js';

export const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const whole = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const fine = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const num = (v, small = Math.abs(v) < 1000) => (small && Math.abs(v) % 1 > 0.004 ? fine : whole).format(Math.abs(v));
export const inr = (v, small) => `${v < 0 ? '−' : ''}₹${num(v, small)}`;
// Silver premiums are a few rupees, so paise matter there and nowhere else.
const gap = (v, metal) => (metal === 'silver' ? inr(v, true) : inr(Math.round(v)));
const signed = (v, metal) => (v > 0 ? '+' : '') + gap(v, metal);
export const pct = (v) => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`;
const METAL = { gold: 'Gold', silver: 'Silver', platinum: 'Platinum' };
const what = (metal, karat) => (metal === 'gold' ? `${karat} gold` : metal);
const SESSION = { am: 'morning', pm: 'evening' };
export const RANGES = { '1m': ['1 month', 31], '3m': ['3 months', 92], '6m': ['6 months', 183], '1y': ['1 year', 366], all: ['All', 1e6] };
export const DEFAULTS = { city: '', metal: 'gold', karat: '22K', unit: '1', range: 'all', show: 'inr', brands: null };
export const MAX_COMPARE = 6;

const join = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
const cityOf = (state) => CITIES.find((c) => c.id === state.city) ?? null;
const chart = (id, label, tall) => `<div class="chart${tall ? ' tall' : ''}" id="chart-${id}" data-chart="${id}" aria-label="${e(label)}"></div>`;
const time = (stamp) => {
  const [, h, m] = stamp.match(/T(\d\d):(\d\d)/) ?? [];
  return h ? `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}` : '';
};
const when = (stamp) => `${L.shortDate(L.toDay(stamp.slice(0, 10)))}, ${time(stamp)}`;

// ---------- controls ----------
const radios = (name, value, options, label) => `<fieldset class="seg"><legend>${label}</legend><div>${options.map(([v, text]) =>
  `<label><input type="radio" name="${name}" id="${name}-${v}" value="${v}"${v === value ? ' checked' : ''}><span>${text}</span></label>`).join('')}</div></fieldset>`;
const metalPick = (s, metals = L.METALS) => radios('metal', s.metal, metals.map((m) => [m, METAL[m]]), 'Metal');
const karatPick = (s, karats = ['24K', '22K', '18K']) => (s.metal === 'gold' ? radios('karat', s.karat, karats.map((k) => [k, k]), 'Purity') : '');
const cityPick = (s) => `<div class="field"><label for="city">City</label><select id="city" name="city"><option value="">All India</option>${CITIES.map((c) =>
  `<option value="${c.id}"${c.id === s.city ? ' selected' : ''}>${e(c.capital)}${c.capital === c.state ? '' : `, ${e(c.state)}`}</option>`).join('')}</select></div>`;

// ---------- shared pieces ----------
const brandLink = (ctx, b) => `<a href="${ctx.link(`/brand/${b.slug}/`)}">${e(b.name)}</a>`;
const dayLink = (ctx, d, text) => `<a href="${ctx.link(`/day/${L.toIso(d)}/`)}">${text ?? L.shortDate(d)}</a>`;
const move = (v, metal) => (v == null ? '<span class="quiet">no earlier rate</span>' : Math.abs(v) < 0.005 ? '<span class="quiet">no change</span>'
  : `<span class="move">${v > 0 ? '↑' : '↓'} ${gap(Math.abs(v), metal)}</span>`);
const marketName = (m, day) => (m ? `IBJA ${SESSION[m.session]} rate${m.day === day ? '' : `, ${L.shortDate(m.day)}`}` : '');

function usualText(row, metal) {
  if (!row.premium || !row.usual) return '';
  const diff = row.premium.inr - row.usual.inr;
  const near = Math.abs(diff) < Math.max(row.usual.inr * 0.1, metal === 'silver' ? 0.5 : 10);
  return near ? `About its usual ${gap(row.usual.inr, metal)}` : `${gap(Math.abs(diff), metal)} ${diff > 0 ? 'above' : 'below'} its usual ${gap(row.usual.inr, metal)}`;
}

const WHY = {
  unpublished: (m, k) => `doesn’t publish ${m === 'gold' ? k : m}`,
  'no-city': () => 'doesn’t list a rate for this city',
  'no-history': () => 'no record this far back',
};

/** The rate board: one row per brand, with its premium drawn as a bar and its usual level as a tick. */
function boardTable(model, ctx, state, data, day) {
  const { metal } = state, times = Number(state.unit) || 1;
  if (!data.rows.length) return '<p class="empty">No brand rates are recorded for this choice.</p>';
  const values = data.rows.flatMap((r) => [r.premium?.inr, r.usual?.inr]).filter((v) => v != null);
  const lo = Math.min(0, ...values), hi = Math.max(0, ...values), span = (hi - lo) * 1.04 || 1;
  const x = (v) => (((v - lo) / span) * 100).toFixed(1);
  const lowest = data.rows[0].rate;
  const body = data.rows.map((r) => {
    const p = r.premium;
    const bar = p ? `<div class="bar" aria-hidden="true"><i style="left:${x(Math.min(0, p.inr))}%;width:${(Math.abs(p.inr) / span * 100).toFixed(1)}%"></i>${
      r.usual ? `<b style="left:${x(r.usual.inr)}%"></b>` : ''}</div>` : '';
    return `<tr><th scope="row">${brandLink(ctx, r.brand)}${r.rate === lowest && data.rows.length > 1 ? '<em class="tag">Lowest</em>' : ''}
      ${r.brand.label ? `<small>${e(r.brand.label)}</small>` : ''}${r.picked.place ? `<small>${e(r.picked.place)}</small>` : ''}${!r.picked.place && r.brand.coverage && r.brand.coverage !== 'India' ? `<small>${e(r.brand.coverage)}</small>` : ''}${metal === 'gold' ? '' : `<small>${r.picked.purity === 'unstated' ? 'Purity not stated' : `${e(r.picked.purity)} purity`}</small>`}</th>
      <td class="rate">${inr(r.rate * times, r.rate < 1000)}<small>${move(r.change == null ? null : r.change * times, metal)}</small></td>
      <td class="prem">${p ? `${bar}<span><strong>${signed(p.inr * times, metal)}</strong> <span class="quiet">${pct(p.pct)}</span></span><small>${times === 1 ? usualText(r, metal) : usualText({ premium: { inr: p.inr * times }, usual: r.usual && { inr: r.usual.inr * times } }, metal)}</small>` : '<span class="quiet">No market rate to compare</span>'}</td></tr>`;
  }).join('');
  return `<table class="board"><thead><tr><th scope="col">Brand</th><th scope="col">Rate for ${times} g</th><th scope="col">Premium over market</th></tr></thead><tbody>${body}</tbody></table>`;
}

function missingNote(data, state, ctx) {
  if (!data.missing.length) return '';
  const lines = data.missing.map(({ brand, why, last }) => `<li>${brandLink(ctx, brand)}: ${why === 'stale'
    ? `not read since ${L.shortDate(brand.covered)}, when it was ${inr(last[1])}` : WHY[why](state.metal, state.karat)}</li>`);
  return `<details class="missing"><summary>${data.missing.length} ${data.missing.length === 1 ? 'brand has' : 'brands have'} no ${e(what(state.metal, state.karat))} rate here</summary><ul>${lines.join('')}</ul></details>`;
}

function headline(data, state, today) {
  const { rows } = data;
  if (!rows.length) return `No ${what(state.metal, state.karat)} rates here yet`;
  const low = rows.filter((r) => r.rate === rows[0].rate), p = rows[0].premium;
  const names = low.length > 3 ? `${low.length} brands` : join(low.map((r) => r.brand.name));
  const many = low.length > 1;
  const verb = rows.length === 1 ? 'sells' : `${many ? 'have' : 'has'} the lowest`;
  const over = p ? `, ${gap(Math.abs(p.inr), state.metal)} a gram ${p.inr < 0 ? 'under' : 'over'} the market` : '';
  if (rows.length === 1) return `${rows[0].brand.name} ${today ? 'charges' : 'charged'} ${inr(rows[0].rate)} for ${what(state.metal, state.karat)}${over}`;
  return `${names} ${today ? verb : 'had the lowest'} ${what(state.metal, state.karat)} rate${over}`;
}

// ---------- charts ----------
const rangeFrom = (model, state) => model.latest - (RANGES[state.range] ?? RANGES.all)[1];

function premiumChart(model, entries, state, from) {
  const inPct = state.show === 'pct';
  return {
    kind: 'line', zero: 'Market rate', unit: inPct ? 'pct' : 'inr', metal: state.metal, gapDays: 6,
    series: entries.map(({ brand, picked, slot }) => ({
      name: brand.name, slot,
      points: L.premiumDays(model, brand, picked, state.metal, from).map(([d, r, m]) => [d, inPct ? (r / m - 1) * 100 : r - m]),
    })),
  };
}
function rateChart(model, entries, state, from) {
  const began = Math.min(...entries.map((x) => x.brand.series[x.picked.key][0][0]));
  const purity = entries[0]?.picked.purity ?? state.karat;
  const days = [];
  for (let d = Math.max(from, model.market.sessions.pm[0] ?? 0); d <= model.latest; d++) {
    const m = L.marketOn(model, state.metal, purity, d);
    if (m) days.push([d, m.value]);
  }
  return {
    kind: 'line', unit: 'inr', metal: state.metal, gapDays: 6,
    series: [...entries.map(({ brand, picked, slot }) => {
      const list = brand.series[picked.key], start = Math.max(from, list[0][0]);
      const points = [];
      for (let d = start; d <= brand.covered; d++) points.push([d, L.lastAt(list, d)[1]]);
      return { name: brand.name, slot, points };
    }), { name: 'IBJA market rate', market: true, points: days },
    { name: 'World price plus import duty (estimate)', estimate: true, points: L.worldBefore(model, state.metal, purity, Math.max(from, began)) }].filter((s) => s.points.length || s.market),
  };
}

// ---------- pages ----------
export function home(model, state, ctx) {
  const day = model.latest, city = cityOf(state);
  const data = L.board(model, { ...state, city, day });
  const m = data.market;
  const prev = m && L.marketBefore(model, state.metal, state.metal === 'gold' ? state.karat : '999', m.day - 1);
  const times = Number(state.unit) || 1;
  const all = Object.values(model.brands), places = all.filter((b) => Object.keys(b.series).some((k) => !k.startsWith('all|')));
  const cityHint = places.length ? `${all.length - places.length} of ${all.length} brands post one rate for every city, so choosing a city only affects ${join(places.map((b) => b.name))}.`
    : 'Every brand tracked so far posts one rate everywhere, so the city doesn’t change these numbers yet.';
  const entries = data.rows.filter((r) => r.premium)
    .map((r) => ({ brand: r.brand, picked: r.picked, n: L.premiumDays(model, r.brand, r.picked, state.metal).length }))
    .filter((x) => x.n > 1).sort((a, b) => b.n - a.n).slice(0, 4).map((x, slot) => ({ ...x, slot }));
  const recent = [];
  for (let d = day - 1; d > day - 8; d--) {
    const b = L.board(model, { ...state, city, day: d });
    if (b.rows.length) recent.push(`<tr><th scope="row">${dayLink(ctx, d, `${L.weekdayName(d).slice(0, 3)}, ${L.shortDate(d)}`)}</th><td>${b.market?.day === d ? inr(b.market.value) : '<span class="quiet">no rate</span>'}</td><td>${inr(b.rows[0].rate)}</td><td>${b.rows.length > 1 ? inr(b.rows.at(-1).rate) : '<span class="quiet">only one brand</span>'}</td></tr>`);
  }
  const insights = findings(model, ctx).slice(0, 3);
  return {
    title: `Gold rate today: what jewellers charge over the market`,
    description: `Gold, silver and platinum rates at ${brandNames(model)}, compared with the IBJA market rate, with daily history.`,
    charts: entries.length ? { premium: premiumChart(model, entries, { ...state, show: 'inr' }, -Infinity) } : {},
    html: `
<section class="band hero"><div class="wrap">
  <p class="date" id="as-of" data-day="${day}">${L.weekdayName(day)}, ${L.longDate(day)}</p>
  <h1>${e(headline(data, state, true))}</h1>
  <form class="controls" onsubmit="return false">${cityPick(state)}${metalPick(state)}${karatPick(state)}${radios('unit', state.unit, [['1', '1 g'], ['8', '8 g'], ['10', '10 g']], 'Weight')}</form>
  <p class="hint" id="city-hint">${e(cityHint)}</p>
</div></section>
<section class="band lift"><div class="wrap">
  <div class="sheet">
    ${m ? `<div class="market"><p>Market rate for ${e(what(state.metal, state.karat))}<small>${marketName(m, day)}</small></p><p class="big">${inr(m.value * times, m.value < 1000)}<small>${move(prev && (m.value - prev.value) * times, state.metal)}${prev ? ` since ${L.shortDate(prev.day)}` : ''}</small></p></div>` : '<p class="empty">No recent market rate for this choice.</p>'}
    ${boardTable(model, ctx, state, data, day)}
    <p class="key"><span class="k-bar"></span>today’s premium <span class="k-tick"></span>its usual premium, the middle value of the last ${L.USUAL_DAYS} days${data.rows.some((r) => !r.usual) ? `. Brands without a mark have fewer than ${L.USUAL_MIN} market days on record` : ''}</p>
    ${missingNote(data, state, ctx)}
    <p class="quiet note">Making charges and GST are extra. ${state.metal === 'gold' ? '' : 'The market rate is for 999 purity. Brands that don’t state theirs may be selling a lower one, so treat these premiums as approximate. '}<a href="${ctx.link('/about/')}">How this works</a></p>
  </div>
</div></section>
${entries.length ? `<section class="band"><div class="wrap">
  <h2>How the ${e(what(state.metal, state.karat))} premium has moved</h2>
  <p class="lede">Rupees per gram that each brand charged over the IBJA rate for the same purity.</p>
  ${chart('premium', 'Premium over the market by brand')}
  <p><a class="go" href="${ctx.link('/compare/')}">Compare any brands and dates</a></p>
</div></section>` : ''}
${insights.length ? `<section class="band tint"><div class="wrap"><h2>What the history shows</h2><div class="finds">${insights.map((f) => `<article><p class="big">${f.big}</p><p>${f.text}</p></article>`).join('')}</div>
  <p><a class="go" href="${ctx.link('/patterns/')}">See all patterns</a></p></div></section>` : ''}
<section class="band"><div class="wrap two">
  <div><h2>Look up any day</h2><p class="lede">Every date since ${L.longDate(firstDay(model))} has its own page with all the rates we hold.</p>${dayPicker(model, day)}</div>
  <div class="scroll"><table class="plain"><caption>${e(what(state.metal, state.karat))}, ₹ per gram</caption><thead><tr><th scope="col">Day</th><th scope="col">Market</th><th scope="col">Lowest brand</th><th scope="col">Highest brand</th></tr></thead><tbody>${recent.join('')}</tbody></table></div>
</div></section>`,
  };
}

const brandNames = (model) => join(L.brandList(model).map((b) => b.name));
export const firstDay = (model) => Math.min(...[...Object.values(model.brands), model.market].flatMap((b) => Object.values(b.series).map((s) => s[0][0])));
const dayPicker = (model, day) => `<form class="controls" onsubmit="return false"><div class="field"><label for="go-day">Date</label><input type="date" id="go-day" name="go-day" min="${L.toIso(firstDay(model))}" max="${L.toIso(model.latest)}" value="${L.toIso(day)}"></div><button type="button" id="open-day">Open day</button></form>`;

export function day(model, state, ctx) {
  const d = state.day, first = firstDay(model);
  const parts = [], facts = [];
  for (const metal of L.METALS) {
    const cols = metal === 'gold' ? ['24K', '22K', '18K'] : ['999'];
    const boards = cols.map((karat) => L.board(model, { metal, karat, city: cityOf(state), day: d }));
    const sessions = cols.map((p) => ['am', 'pm'].map((s) => L.marketSession(model, metal, p, d, s)));
    const hasMarket = sessions.flat().some((v) => v != null);
    const brands = L.brandList(model).filter((b) => boards.some((x) => x.rows.some((r) => r.brand === b)));
    if (!hasMarket && !brands.length) continue;
    const head = metal === 'gold' ? cols : ['Rate'];
    const cell = (r) => (r ? `<td>${inr(r.rate)}<small>${r.premium ? `${signed(r.premium.inr, metal)}, ${pct(r.premium.pct)}` : 'no market rate'}</small><small>${move(r.change, metal)}</small></td>` : '<td><span class="quiet">–</span></td>');
    const market = ['am', 'pm'].map((s, i) => (sessions.some((x) => x[i] != null)
      ? `<tr class="mk"><th scope="row">IBJA ${SESSION[s]}</th>${sessions.map((x) => `<td>${x[i] == null ? '<span class="quiet">–</span>' : inr(x[i])}</td>`).join('')}</tr>` : '')).join('');
    const main = boards[metal === 'gold' ? 1 : 0];
    if (main.rows.length) {
      const [lo, hi] = [main.rows[0], main.rows.at(-1)];
      const name = metal === 'gold' ? '22K gold' : metal;
      const at = (v) => join(main.rows.filter((r) => r.rate === v).map((r) => brandLink(ctx, r.brand)));
      facts.push(lo.rate === hi.rate ? `<li><strong>${METAL[metal]}:</strong> ${at(lo.rate)} charged ${inr(lo.rate)} a gram${metal === 'gold' ? ' for 22K' : ''}.</li>`
        : `<li><strong>${METAL[metal]}:</strong> ${at(lo.rate)} had the lowest ${name} rate at ${inr(lo.rate)}, and ${at(hi.rate)} the highest at ${inr(hi.rate)}. The gap was ${gap(hi.rate - lo.rate, metal)} a gram.</li>`);
    }
    const stale = main.market && main.market.day !== d;
    parts.push(`<section class="band"><div class="wrap"><h2>${METAL[metal]}</h2>
      ${main.rows.length && stale ? `<p class="lede">IBJA published no rate this day. Premiums use its ${SESSION[main.market.session]} rate from ${L.longDate(main.market.day)}.</p>` : ''}
      <div class="scroll"><table class="plain wide"><caption>₹ per gram, premium over the market, and change from the day before</caption><thead><tr><th scope="col"></th>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead>
      <tbody>${market}${brands.map((b) => `<tr><th scope="row">${brandLink(ctx, b)}${b.label ? `<small>${e(b.label)}</small>` : ''}</th>${boards.map((x) => cell(x.rows.find((r) => r.brand === b))).join('')}</tr>`).join('')}</tbody></table></div></div></section>`);
  }
  return {
    title: `Gold, silver and platinum rates on ${L.longDate(d)}`,
    description: `What ${brandNames(model)} charged on ${L.longDate(d)}, with each brand’s premium over the IBJA market rate.`,
    html: `<section class="band hero slim"><div class="wrap"><p class="date">${L.weekdayName(d)}</p><h1>Rates on ${L.longDate(d)}</h1>
      <nav class="steps" aria-label="Other days">${d > first ? dayLink(ctx, d - 1, `← ${L.shortDate(d - 1)}`) : ''}${d < model.latest ? dayLink(ctx, d + 1, `${L.shortDate(d + 1)} →`) : ''}</nav>
      ${facts.length ? `<ul class="facts">${facts.join('')}</ul>` : ''}${dayPicker(model, d)}</div></section>
      ${parts.join('') || '<section class="band"><div class="wrap"><p class="empty">Nothing is recorded for this day.</p></div></section>'}`,
  };
}

export function days(model, state, ctx) {
  const first = firstDay(model), months = [];
  for (let d = model.latest; d >= first; d--) {
    const name = L.monthName(d);
    if (months.at(-1)?.name !== name) months.push({ name, days: [] });
    months.at(-1).days.unshift(d);
  }
  const known = new Set([...model.market.sessions.am, ...model.market.sessions.pm]);
  return {
    title: 'Rates for every day', description: `Open any day since ${L.longDate(first)} to see every brand’s gold, silver and platinum rate.`,
    html: `<section class="band hero slim"><div class="wrap"><h1>Every day on record</h1><p class="lede">Darker days have a market rate too, so they show each brand’s premium.</p>${dayPicker(model, model.latest)}</div></section>
    <section class="band"><div class="wrap months">${months.map((m) => `<div><h2>${m.name}</h2><div class="cal"><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span><span>S</span>${m.days.map((d, i) =>
      `<a href="${ctx.link(`/day/${L.toIso(d)}/`)}"${known.has(d) ? ' class="on"' : ''}${i ? '' : ` style="grid-column:${((L.weekday(d) + 6) % 7) + 1}"`} aria-label="${L.longDate(d)}">${Number(L.toIso(d).slice(8))}</a>`).join('')}</div></div>`).join('')}</div></section>`,
  };
}

export function brand(model, state, ctx) {
  const b = Object.values(model.brands).find((x) => x.slug === state.id), city = cityOf(state);
  const metals = L.METALS.filter((m) => Object.keys(b.series).some((k) => k.split('|')[1] === m));
  const metal = metals.includes(state.metal) ? state.metal : metals[0];
  const karats = L.KARATS.filter((k) => Object.keys(b.series).some((s) => s.split('|')[2] === k));
  const karat = karats.includes(state.karat) ? state.karat : karats[0];
  const s = { ...state, metal, karat };
  const picked = L.pick(b, metal, karat, city);
  const places = Object.keys(b.series).some((k) => !k.startsWith('all|'));
  const controls = `<form class="controls" onsubmit="return false">${places ? cityPick(s) : ''}${metals.length > 1 ? metalPick(s, metals) : ''}${karats.length > 1 ? karatPick(s, karats) : ''}</form>`;
  const top = (h, rest) => `<section class="band hero slim"><div class="wrap"><p class="date">${e(b.name)}</p><h1>${h}</h1>${controls}</div></section>${rest}`;
  const page = { title: `${b.name} gold rate today and history`, description: `${b.name}’s ${join(metals)} rate, its premium over the IBJA market rate, and how both have moved.` };
  if (picked.status !== 'ok') return { ...page, html: top(`No ${e(what(metal, karat))} rate for this city`, '') };

  const now = L.board({ ...model, brands: { [b.id]: b } }, { metal, karat, city, day: b.covered }).rows[0];
  const from = rangeFrom(model, s), h = L.habits(model, b, picked, metal, from, b.covered);
  const prem = h.prem.map(([d, r, m]) => ({ d, r, m, inr: r - m, pct: (r / m - 1) * 100 }));
  const list = b.series[picked.key];
  const entries = [{ brand: b, picked, slot: 0 }];
  const best = prem.length && prem.reduce((a, x) => (x.inr < a.inr ? x : a)), worst = prem.length && prem.reduce((a, x) => (x.inr > a.inr ? x : a));
  const rows = [];
  for (let d = b.covered; d > b.covered - 60 && d >= list[0][0]; d--) {
    const rate = L.lastAt(list, d)[1], before = L.rateAt(b, picked.key, d - 1), m = L.marketOn(model, metal, picked.purity, d);
    rows.push(`<tr><th scope="row">${dayLink(ctx, d)}</th><td>${inr(rate)}</td><td>${move(before == null ? null : rate - before, metal)}</td><td>${m ? inr(m.value) : '<span class="quiet">no rate</span>'}</td><td>${m ? `${signed(rate - m.value, metal)} <span class="quiet">${pct((rate / m.value - 1) * 100)}</span>` : ''}</td></tr>`);
  }
  const stat = (v, label) => `<div><dt>${label}</dt><dd>${v}</dd></div>`;
  const others = L.METALS.filter((m) => !metals.includes(m));
  return {
    ...page,
    charts: {
      rate: rateChart(model, entries, s, from),
      ...(prem.length > 1 ? { premium: premiumChart(model, entries, s, from) } : {}),
    },
    html: top(`${inr(now.rate)} a gram for ${e(what(metal, karat))}${now.premium ? `, ${gap(Math.abs(now.premium.inr), metal)} ${now.premium.inr < 0 ? 'under' : 'over'} the market` : ''}`, `
<section class="band"><div class="wrap">
  <dl class="stats">
    ${stat(now.premium ? `${signed(now.premium.inr, metal)} <small>${pct(now.premium.pct)}</small>` : '–', `Premium on ${L.shortDate(b.covered)}${now.market ? `, against the ${marketName(now.market, b.covered)}` : ''}`)}
    ${stat(now.usual ? `${signed(now.usual.inr, metal)} <small>${pct(now.usual.pct)}</small>` : 'Not enough history', now.usual ? `Usual premium, over ${now.usual.days} market days` : `Usual premium needs ${L.USUAL_MIN} market days`)}
    ${prem.length > 1 ? stat(signed(best.inr, metal), `Lowest premium, ${dayLink(ctx, best.d)}`) + stat(signed(worst.inr, metal), `Highest premium, ${dayLink(ctx, worst.d)}`) : ''}
    ${h.days > 9 ? stat(`${Math.round((h.ups + h.downs) / h.days * 100)}%`, `Days its rate changed: ${h.ups} up, ${h.downs} down`) : ''}
  </dl>
  <form class="controls" onsubmit="return false">${radios('range', s.range, Object.entries(RANGES).map(([k, [t]]) => [k, t]), 'Period')}${prem.length > 1 ? radios('show', s.show, [['inr', '₹'], ['pct', '%']], 'Premium in') : ''}</form>
  <h2>Its rate against the market</h2>${chart('rate', `${b.name} rate and IBJA market rate`)}
  ${L.worldBefore(model, metal, picked.purity, Math.max(from, list[0][0])).length ? '<p class="quiet note">Our IBJA record is shorter than this brand’s, so the earlier dotted line is an estimate: the world price plus import duty. It isn’t exact enough to work out a premium.</p>' : ''}
  ${prem.length > 1 ? `<h2>Its premium over the market</h2>${chart('premium', `${b.name} premium over the market`)}` : `<p class="lede">The premium chart appears once there are two days to compare. ${e(b.name)} was first recorded for ${e(what(metal, karat))} on ${L.longDate(list[0][0])}.</p>`}
</div></section>
<section class="band tint"><div class="wrap"><h2>Day by day</h2><div class="scroll"><table class="plain wide"><caption>${e(what(metal, karat))}, ₹ per gram, last ${rows.length} days</caption><thead><tr><th scope="col">Day</th><th scope="col">Rate</th><th scope="col">Change</th><th scope="col">Market</th><th scope="col">Premium</th></tr></thead><tbody>${rows.join('')}</tbody></table></div></div></section>
<section class="band"><div class="wrap"><h2>Where this comes from</h2><p class="lede">Read from <a href="${e(b.url)}" rel="noopener">${e(b.name)}’s own website</a> on ${when(b.read)}${b.published ? `. The brand’s page was last updated ${when(b.published)}` : ''}. ${e(b.note)}</p>
  ${others.length ? `<p class="lede">${e(b.name)}’s rate page doesn’t publish ${others.join(' or ')}.</p>` : ''}</div></section>`),
  };
}

export function brands(model, state, ctx) {
  return {
    title: 'Brands tracked', description: `Which jewellers are tracked, what each publishes, and how far back the record goes: ${brandNames(model)}.`,
    html: `<section class="band hero slim"><div class="wrap"><h1>Brands on the board</h1><p class="lede">Only rates read from a brand’s own website are listed. More brands are being added.</p></div></section>
    <section class="band"><div class="wrap"><table class="plain stack"><thead><tr><th scope="col">Brand</th><th scope="col">Publishes</th><th scope="col">History since</th><th scope="col">Last read</th><th scope="col">Source</th></tr></thead><tbody>${L.brandList(model).map((b) => {
      const keys = Object.keys(b.series).map((k) => k.split('|'));
      const ks = L.KARATS.filter((k) => keys.some((x) => x[2] === k));
      const m = L.METALS.filter((x) => keys.some((k) => k[1] === x)).map((x) => (x === 'gold' ? `gold (${ks.join(', ')})` : x));
      return `<tr><th scope="row">${brandLink(ctx, b)}</th><td data-l="Publishes">${join(m)}</td><td data-l="History since">${L.mediumDate(Math.min(...Object.values(b.series).map((s) => s[0][0])))}</td><td data-l="Last read">${when(b.read)}</td><td data-l="Source"><a href="${e(b.url)}" rel="noopener">${e(new URL(b.url).hostname.replace('www.', ''))}</a></td></tr>`;
    }).join('')}</tbody></table></div></section>`,
  };
}

/** Brands on the compare page, each holding a colour slot that never moves while selected. */
export function compareSlots(model, state) {
  if (state.brands) return state.brands;
  const ranked = L.brandList(model).map((b) => ({ b, p: L.pick(b, state.metal, state.karat, cityOf(state)) })).filter((x) => x.p.status === 'ok')
    .sort((x, y) => x.b.series[x.p.key][0][0] - y.b.series[y.p.key][0][0]);
  return ranked.slice(0, 4).map((x) => x.b.slug);
}

export function compare(model, state, ctx) {
  const city = cityOf(state), slots = compareSlots(model, state), from = rangeFrom(model, state);
  const chosen = slots.map((s, slot) => ({ brand: L.brandList(model).find((b) => b.slug === s), slot })).filter((x) => x.brand)
    .map((x) => ({ ...x, picked: L.pick(x.brand, state.metal, state.karat, city) }));
  const entries = chosen.filter((x) => x.picked.status === 'ok');
  const full = chosen.length >= MAX_COMPARE, view = state.show;
  const data = entries.map((x) => ({ ...x, list: x.brand.series[x.picked.key], prem: L.premiumDays(model, x.brand, x.picked, state.metal, from) }));
  const spec = !entries.length ? null : view === 'rate' ? rateChart(model, entries, state, from) : premiumChart(model, entries, state, from);
  const f = (v) => (view === 'pct' ? pct(v) : signed(v, state.metal));
  const val = ([, r, m]) => (view === 'pct' ? (r / m - 1) * 100 : r - m);
  const rows = data.map(({ brand: b, slot, prem, list }) => {
    const latest = L.lastAt(list, b.covered)[1], v = prem.map(val);
    return `<tr><th scope="row"><i class="dot s${slot}"></i>${brandLink(ctx, b)}</th><td>${inr(latest)}</td>${v.length ? `<td>${f(L.mean(v))}</td><td>${f(Math.min(...v))}</td><td>${f(Math.max(...v))}</td><td>${v.length}</td>` : '<td colspan="4" class="quiet">No market days in this period</td>'}</tr>`;
  }).join('');
  const sinceShared = data.length > 1 && Math.max(...data.map((x) => x.prem[0]?.[0] ?? Infinity));
  const uneven = data.some((x) => x.prem.length !== data[0].prem.length);
  return {
    title: 'Compare jewellers’ gold, silver and platinum rates', description: 'Put any brands on one chart and compare their rates and their premiums over the market.',
    charts: spec ? { compare: spec } : {},
    html: `<section class="band hero slim"><div class="wrap"><h1>Compare brands over time</h1>
      <form class="controls" onsubmit="return false">${cityPick(state)}${metalPick(state)}${karatPick(state)}</form>
      <fieldset class="chips"><legend>Brands, up to ${MAX_COMPARE}</legend>${L.brandList(model).map((b) => {
        const slot = slots.indexOf(b.slug), ok = L.pick(b, state.metal, state.karat, city).status === 'ok';
        return `<label><input type="checkbox" name="brands" id="b-${b.slug}" value="${b.slug}"${slot >= 0 ? ' checked' : ''}${(full && slot < 0) || (!ok && slot < 0) ? ' disabled' : ''}><span>${slot >= 0 && ok ? `<i class="dot s${slot}"></i>` : ''}${e(b.name)}${ok ? '' : ' (no rate)'}</span></label>`;
      }).join('')}</fieldset></div></section>
    <section class="band"><div class="wrap"><form class="controls" onsubmit="return false">${radios('range', state.range, Object.entries(RANGES).map(([k, [t]]) => [k, t]), 'Period')}${radios('show', view, [['inr', 'Premium ₹'], ['pct', 'Premium %'], ['rate', 'Rate']], 'Show')}</form>
      ${spec ? chart('compare', 'Selected brands over time', true) : '<p class="empty">Choose at least one brand that publishes this metal.</p>'}
      ${rows ? `<div class="scroll"><table class="plain wide"><caption>${e(what(state.metal, state.karat))}, per gram. Premiums are over the IBJA rate on days it was published.</caption><thead><tr><th scope="col">Brand</th><th scope="col">Latest rate</th><th scope="col">Average premium</th><th scope="col">Lowest</th><th scope="col">Highest</th><th scope="col">Market days</th></tr></thead><tbody>${rows}</tbody></table></div>` : ''}
      ${uneven && Number.isFinite(sinceShared) ? `<p class="quiet note">These brands’ records start on different dates, so their averages cover different days. All of them have rates from ${L.longDate(sinceShared)}.</p>` : ''}
    </div></section>`,
  };
}

/** Short facts worked out from the data each time the site is built. */
export function findings(model, ctx) {
  const out = [], metal = 'gold', karat = '22K', to = model.latest;
  const today = L.board(model, { metal, karat, city: null, day: to }).rows;
  const same = today.map((r) => today.filter((x) => x.rate === r.rate)).sort((a, b) => b.length - a.length)[0] ?? [];
  if (same.length > 2) out.push({ big: `${same.length} of ${today.length} brands`, text: `posted exactly the same 22K rate, ${inr(same[0].rate)} a gram, for ${dayLink(ctx, to)}: ${join(same.map((r) => brandLink(ctx, r.brand)))}.` });
  for (const p of L.lockstep(model, metal, karat)) {
    out.push(p.gap < 0.005
      ? { big: 'Identical', text: `${brandLink(ctx, p.lo)} and ${brandLink(ctx, p.hi)} posted the same 22K rate on all ${p.days} days we can compare, from ${L.shortDate(p.from)} to ${L.shortDate(p.to)}.` }
      : { big: inr(p.gap), text: `${brandLink(ctx, p.hi)}’s 22K rate was exactly this much a gram above ${brandLink(ctx, p.lo)}’s on all ${p.days} days we can compare, from ${L.shortDate(p.from)} to ${L.shortDate(p.to)}.` });
  }
  for (const b of L.brandList(model)) {
    const picked = L.pick(b, metal, karat);
    if (picked.status !== 'ok') continue;
    const h = L.habits(model, b, picked, metal, -Infinity, to);
    if (h.prem.length < 40) continue;
    const v = h.prem.map(([d, r, m]) => [d, r - m]), lo = v.reduce((a, x) => (x[1] < a[1] ? x : a)), hi = v.reduce((a, x) => (x[1] > a[1] ? x : a));
    out.push({ big: `${gap(lo[1], metal)} to ${gap(hi[1], metal)}`, text: `The range of ${brandLink(ctx, b)}’s 22K premium over ${v.length} market days. It was lowest on ${dayLink(ctx, lo[0])} and highest on ${dayLink(ctx, hi[0])}.` });
    out.push({ big: `${Math.round((h.ups + h.downs) / h.days * 100)}% of days`, text: `How often ${brandLink(ctx, b)} changed its 22K rate since ${L.longDate(h.start)}: up ${h.ups} times and down ${h.downs} times in ${h.days} days.` });
  }
  return out;
}

export function patterns(model, state, ctx) {
  const { metal, karat } = state, city = cityOf(state), to = model.latest, from = rangeFrom(model, state);
  const all = L.brandList(model).map((b) => ({ b, picked: L.pick(b, metal, karat, city) })).filter((x) => x.picked.status === 'ok')
    .map((x) => ({ ...x, h: L.habits(model, x.b, x.picked, metal, from, to) }));
  const ranked = all.filter((x) => x.h.prem.length >= L.USUAL_MIN).map((x) => ({ ...x, avg: L.mean(x.h.prem.map(([, r, m]) => r - m)), avgPct: L.mean(x.h.prem.map(([, r, m]) => (r / m - 1) * 100)) })).sort((a, b) => a.avg - b.avg);
  const few = all.filter((x) => x.h.prem.length < L.USUAL_MIN);
  const top = Math.max(...ranked.map((x) => Math.abs(x.avg)), 1e-9);
  const NAMES = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  const weekly = ranked.filter((x) => x.h.byWeekday.every((w) => w.n >= 6));
  const facts = metal === 'gold' && karat === '22K' ? findings(model, ctx) : [];
  const row = (label, v, max, text) => `<div class="hbar"><span>${label}</span><div><i style="width:${Math.max(0, v / max * 100).toFixed(1)}%"></i></div><strong>${text}</strong></div>`;
  return {
    title: 'Patterns in jewellers’ gold rates', description: 'Which brands charge the most over the market, whether the day of the week matters, and how often rates change.',
    html: `<section class="band hero slim"><div class="wrap"><h1>Patterns in each brand’s pricing</h1><form class="controls" onsubmit="return false">${metalPick(state)}${karatPick(state)}${radios('range', state.range, Object.entries(RANGES).map(([k, [t]]) => [k, t]), 'Period')}</form></div></section>
    ${facts.length ? `<section class="band tint"><div class="wrap"><h2>What stands out</h2><div class="finds">${facts.map((f) => `<article><p class="big">${f.big}</p><p>${f.text}</p></article>`).join('')}</div></div></section>` : ''}
    <section class="band"><div class="wrap two">
      <div><h2>Average premium</h2><p class="lede">${e(what(metal, karat))}, ₹ per gram over the market, lowest first. Each brand is averaged over the days we hold, which differ.</p>
      ${ranked.map((x) => row(`${brandLink(ctx, x.b)}<small>${x.h.prem.length} market days</small>`, x.avg, top, `${signed(x.avg, metal)} <small>${pct(x.avgPct)}</small>`)).join('') || '<p class="empty">No brand has enough history for this yet.</p>'}
      ${few.length ? `<p class="quiet note">Not ranked yet, because we hold fewer than ${L.USUAL_MIN} market days: ${join(few.map((x) => brandLink(ctx, x.b)))}.</p>` : ''}</div>
      <div><h2>How often rates change</h2><p class="lede">Out of every calendar day in the period, including weekends.</p>
      ${all.filter((x) => x.h.days >= L.USUAL_MIN).map((x) => row(`${brandLink(ctx, x.b)}<small>${x.h.ups} up, ${x.h.downs} down</small>`, x.h.ups + x.h.downs, x.h.days, `${Math.round((x.h.ups + x.h.downs) / x.h.days * 100)}%`)).join('') || '<p class="empty">No brand has enough history for this yet.</p>'}</div>
    </div></section>
    <section class="band"><div class="wrap"><h2>Does the day of the week matter?</h2><p class="lede">Average premium on each weekday. Small gaps between days are normal and don’t predict next week’s rate.</p>
      <div class="weeks">${weekly.map((x) => { const max = Math.max(...x.h.byWeekday.map((w) => Math.abs(w.inr))); return `<div><h3>${brandLink(ctx, x.b)}</h3>${x.h.byWeekday.map((w) => row(`${NAMES[w.w]}<small>${w.n} days</small>`, w.inr, max, signed(w.inr, metal))).join('')}</div>`; }).join('') || '<p class="empty">This needs at least 6 of each weekday for a brand.</p>'}</div></div></section>`,
  };
}

export function about(model, state, ctx) {
  const rows = ctx.rows ?? 0;
  return {
    title: 'How the rates and premiums work', description: 'Where every rate comes from, how the premium is worked out, and a free download of the full history.',
    html: `<section class="band hero slim"><div class="wrap"><h1>How this works</h1></div></section>
    <section class="band"><div class="wrap prose">
      <h2>The premium</h2><p>A brand’s premium is its rate per gram minus the market rate for the same purity. If a brand asks ₹11,655 for 22K and the market is at ₹11,405, the premium is ₹250, or 2.2%.</p>
      <p>Making charges and GST are added on top of a jeweller’s rate, so the premium isn’t the full cost of a piece. Making charges often matter more, so ask for them too.</p>
      <h2>The market rate</h2><p>We use the rate published by the <a href="${e(model.market.url)}" rel="noopener">India Bullion and Jewellers Association</a> (IBJA), before GST. It comes out twice each working day. We use the evening rate, or the morning one until the evening rate is out. We don’t have an MCX rate yet.</p>
      <p>Jewellers usually set their rate in the morning. If the market moves later that day, the premium changes even though the brand did nothing. That is why each brand is also shown against its own usual level.</p>
      <p>IBJA publishes nothing on weekends and holidays. On those days we show the last working day’s rate with its date, and leave the day out of every chart and average.</p>
      <p>For some past dates we hold only IBJA’s 999 and 916 gold rates. Its 750 and 585 rates are the 999 rate times that purity, so we work those out the same way.</p>
      ${model.world ? '<p>For dates before our IBJA record starts, rate charts show the world price in rupees plus the import duty of the day. It’s an estimate, on its own dotted line, and it never goes into a premium or an average. On days with both, it was typically about ₹50 a gram away from IBJA for 22K gold.</p>' : ''}
      <h2>The brand rates</h2><p>Rates are read from each brand’s own website and never estimated. Older rates come from the past-rates tables those sites publish, and are marked “history” in the download. If a site can’t be read, its brand drops off the day’s board until it can.</p>
      <p>A rate stays in force until the brand changes it, so a day with no new rate shows the last one.</p>
      <h2 id="download">Download everything</h2><p>All ${rows.toLocaleString('en-IN')} recorded rates in one file that opens in Excel or Google Sheets. It’s free to use. Please credit the brand or IBJA as the source of each rate.</p>
      <p>${ctx.preview ? '<span class="btn off">Download works on the live site</span>' : `<a class="btn" href="${ctx.link('/data/all-rates.csv')}" download>Download all rates (CSV)</a>`}</p>
      <p>The code and the raw files are <a href="${e(ctx.config.repository)}" rel="noopener">public on GitHub</a>.</p>
      <p class="quiet">This site isn’t connected to any jeweller or to IBJA. Check the rate with the shop before you buy.</p>
    </div></section>`,
  };
}

// ---------- page frame ----------
export const VIEWS = { home, day, days, brand, brands, compare, patterns, about };
const NAV = [['/', 'Today'], ['/compare/', 'Compare'], ['/patterns/', 'Patterns'], ['/days/', 'Days'], ['/brands/', 'Brands'], ['/about/', 'About']];
const BANGLES = `<svg class="bangles" viewBox="0 0 620 420" aria-hidden="true"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe08a"/><stop offset=".45" stop-color="#e8a91c"/><stop offset="1" stop-color="#a8640a"/></linearGradient></defs>${
  [[215, 270, 178, -16], [330, 215, 190, 8], [455, 165, 170, 28]].map(([x, y, r, t]) => `<g transform="translate(${x} ${y}) rotate(${t})"><ellipse cx="10" cy="16" rx="${r}" ry="${r * 0.72}" fill="none" stroke="#7a1036" stroke-opacity=".16" stroke-width="30"/><ellipse rx="${r}" ry="${r * 0.72}" fill="none" stroke="url(#g)" stroke-width="28"/><ellipse rx="${r}" ry="${r * 0.72}" fill="none" stroke="#fff3c4" stroke-width="3" stroke-dasharray="${r * 1.1} ${r * 4}" stroke-dashoffset="-${r * 2.6}" stroke-linecap="round"/><ellipse rx="${r}" ry="${r * 0.72}" fill="none" stroke="#8f5207" stroke-width="7" stroke-dasharray="1 17" stroke-linecap="round"/></g>`).join('')}</svg>`;

export const header = (ctx, path) => `<a class="skip" href="#main">Skip to the rates</a><header><div class="wrap"><a class="name" href="${ctx.link('/')}">${e(ctx.config.name)}</a><nav aria-label="Pages">${NAV.map(([p, t]) =>
  `<a href="${ctx.link(p)}"${p === path ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav></div></header>`;
export const footer = (model, ctx) => `<footer><div class="wrap"><p><strong>${e(ctx.config.name)}</strong><br>${e(ctx.config.tagline)}</p><p>${L.brandList(model).map((b) => brandLink(ctx, b)).join(' ')}</p><p><a href="${ctx.link('/about/')}">Download the data</a> <a href="${e(ctx.config.repository)}" rel="noopener">Code on GitHub</a></p></div></footer>`;
export const withArt = (html) => html.replace('<div class="wrap">', `${BANGLES}<div class="wrap">`);
