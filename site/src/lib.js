// The numbers behind every page. Runs both in the build and in the visitor's browser.
// Days are whole numbers (days since 1 Jan 1970), so no time zone can shift a date.

export const MARKET = 'ibja';
const NOT_BRANDS = new Set([MARKET, 'mcx']);
export const METALS = ['gold', 'silver', 'platinum'];
export const KARATS = ['24K', '22K', '18K', '14K', '9K'];
// IBJA's own 916, 750 and 585 rates are exactly its 999 rate times the fineness.
const FINENESS = { '24K': 999, '22K': 916, '18K': 750, '14K': 585 };
export const USUAL_DAYS = 90;
export const USUAL_MIN = 10;

export const toDay = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 864e5;
};
export const toIso = (day) => new Date(day * 864e5).toISOString().slice(0, 10);
export const weekday = (day) => (day + 4) % 7; // 0 is Sunday
const intl = (opts) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...opts });
const LONG = intl({ day: 'numeric', month: 'long', year: 'numeric' });
const SHORT = intl({ day: 'numeric', month: 'short' });
const MEDIUM = intl({ day: 'numeric', month: 'short', year: 'numeric' });
const WEEKDAY = intl({ weekday: 'long' });
const MONTH = intl({ month: 'long', year: 'numeric' });
const at = (f) => (day) => f.format(new Date(day * 864e5));
export const longDate = at(LONG), shortDate = at(SHORT), mediumDate = at(MEDIUM);
export const weekdayName = at(WEEKDAY), monthName = at(MONTH);

export const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function parseCsv(text) {
  const [head, ...lines] = text.trim().split(/\r?\n/).map((line) =>
    [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map((m) => m[1].replace(/^"|"$/g, '').replace(/""/g, '"')));
  return lines.map((cells) => Object.fromEntries(head.map((h, i) => [h, cells[i] ?? ''])));
}

/** Turn the collector's files into one small object that the browser can also load. */
export function buildModel(csvBySource, sources, status = {}, world = null) {
  const model = { brands: {}, market: { series: {}, sessions: { am: [], pm: [] } }, latest: 0 };
  for (const [id, text] of Object.entries(csvBySource)) {
    const rows = parseCsv(text);
    if (!rows.length || ((NOT_BRANDS.has(id) || sources[id]?.kind === 'benchmark') && id !== MARKET)) continue;
    rows.sort((a, b) => a.rate_date.localeCompare(b.rate_date) || a.collected_at.localeCompare(b.collected_at));
    const series = {};
    for (const r of rows) {
      const key = [r.city, r.metal, r.purity, ...(id === MARKET ? [r.session] : [])].join('|');
      const list = (series[key] ??= []);
      const point = [toDay(r.rate_date), Number(r.inr_per_gram)];
      if (list.at(-1)?.[0] === point[0]) list[list.length - 1] = point; // a same-day revision replaces
      else list.push(point);
    }
    const read = [status[id]?.last_success, ...rows.map((r) => r.collected_at)].filter(Boolean).sort().at(-1);
    // A rate stays in force until we last looked. After that we don't know.
    const covered = Math.max(toDay(read.slice(0, 10)), toDay(rows.at(-1).rate_date));
    const info = sources[id] ?? { name: id };
    const published = rows.findLast((r) => r.published_at)?.published_at ?? '';
    if (id === MARKET) {
      for (const s of ['am', 'pm']) {
        model.market.sessions[s] = [...new Set(rows.filter((r) => r.session === s).map((r) => toDay(r.rate_date)))];
      }
      Object.assign(model.market, { name: info.name, url: info.url, series, covered, read });
    } else {
      model.brands[id] = { id, slug: slug(id), name: info.name, url: info.url, note: info.note ?? '', label: info.label ?? '', coverage: info.coverage ?? '', series, covered, read, published };
      model.latest = Math.max(model.latest, covered);
    }
  }
  if (world) model.world = worldPlusDuty(world.csv, world.duty);
  return model;
}

/**
 * World price plus the import duty of the day: a rough stand-in for the Indian market before
 * IBJA's record starts. It misses IBJA by about ₹50 a gram on a typical day, too much for
 * daily premiums, so it is only ever drawn as its own labelled line.
 */
export function worldPlusDuty(text, duty) {
  const steps = duty.map((d) => [toDay(d.from), d.percent]).sort((a, b) => a[0] - b[0]);
  const out = {};
  for (const r of parseCsv(text)) {
    const day = toDay(r.rate_date), step = lastAt(steps, day);
    if (r.purity === '999' && step) (out[r.metal] ??= []).push([day, Math.round(Number(r.inr_per_gram) * (100 + step[1])) / 100]);
  }
  for (const list of Object.values(out)) list.sort((a, b) => a[0] - b[0]);
  return out;
}

/** The estimate for one purity, for days before the market record starts. */
export function worldBefore(model, metal, purity, from) {
  const list = model.world?.[metal], first = marketStart(model, metal);
  if (!list || (metal === 'gold' && !(purity in FINENESS))) return [];
  const f = FINENESS[purity] ?? (Number(purity) || 999), share = f === 999 ? 1 : f / 1000;
  return list.filter(([d]) => d >= from && d < first).map(([d, v]) => [d, v * share]);
}
const marketStart = (model, metal) => Math.min(...Object.entries(model.market.series).filter(([k]) => k.split('|')[1] === metal).map(([, s]) => s[0][0]));

/** Last [day, value] on or before a day. */
export function lastAt(list, day) {
  let lo = 0, hi = (list?.length ?? 0) - 1, found = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid][0] <= day) { found = list[mid]; lo = mid + 1; } else hi = mid - 1;
  }
  return found;
}

export const brandList = (model) => Object.values(model.brands).sort((a, b) => a.name.localeCompare(b.name));

/**
 * The series a brand has for a metal and karat in a city.
 * Brands with one national rate use "all". Others must list the city or its state.
 */
export function pick(brand, metal, karat, city) {
  const options = Object.keys(brand.series).map((k) => k.split('|'))
    .filter(([, m, p]) => m === metal && (metal !== 'gold' || p === karat));
  if (!options.length) return { status: 'unpublished' };
  // Where a brand lists several purities, compare like with like: 999, then unstated, then the finest.
  const order = (p) => (p === '999' ? 1e4 : p === 'unstated' ? 5e3 : Number(p) || 0);
  if (metal !== 'gold') options.sort((a, b) => order(b[2]) - order(a[2]));
  let hit = options.find(([c]) => c === 'all');
  if (!hit && city) {
    const names = [city.capital, city.state, ...(city.also ?? [])].map(slug);
    hit = options.find(([c]) => names.includes(slug(c)));
    if (!hit) return { status: 'no-city' };
  }
  hit ??= options[0]; // all India chosen, but the brand prices by place: show a real one, labelled
  return { status: 'ok', key: hit.join('|'), purity: hit[2], place: hit[0] === 'all' ? null : hit[0] };
}

export function rateAt(brand, key, day) {
  if (day > brand.covered) return null;
  return lastAt(brand.series[key], day)?.[1] ?? null;
}

const sessionSets = new WeakMap();
function sessionDays(model) {
  if (!sessionSets.has(model)) {
    sessionSets.set(model, { am: new Set(model.market.sessions.am), pm: new Set(model.market.sessions.pm) });
  }
  return sessionSets.get(model);
}

/** IBJA's rate from one session on one day, or null if it published none. */
export function marketSession(model, metal, purity, day, session) {
  if (!sessionDays(model)[session].has(day)) return null;
  const fineness = FINENESS[purity] ?? (/^\d{3}$/.test(purity) ? Number(purity) : 999);
  if (metal === 'gold' && !(purity in FINENESS) && !/^\d{3}$/.test(purity)) return null;
  const value = (p) => lastAt(model.market.series[`all|${metal}|${p}|${session}`], day);
  const own = value(fineness);
  const pure = value(999);
  if (own && (!pure || own[0] >= pure[0])) return own[1];
  return pure ? (fineness === 999 ? pure[1] : (pure[1] * fineness) / 1000) : null;
}

/** The market rate for a day: evening if published, otherwise morning. */
export function marketOn(model, metal, purity, day) {
  for (const session of ['pm', 'am']) {
    const value = marketSession(model, metal, purity, day, session);
    if (value != null) return { value, day, session };
  }
  return null;
}

/** As above, but on days without a market rate, the last working day's, with its date. */
export function marketBefore(model, metal, purity, day, reach = 7) {
  for (let d = day; d >= day - reach; d--) {
    const m = marketOn(model, metal, purity, d);
    if (m) return m;
  }
  return null;
}

export const premium = (rate, market) => ({ inr: rate - market, pct: (rate / market - 1) * 100 });

/** [day, rate, market] for each day the market published a rate and the brand had one. */
export function premiumDays(model, brand, picked, metal, from = -Infinity, to = Infinity) {
  const list = brand.series[picked.key];
  if (!list) return [];
  const sets = sessionDays(model);
  const days = [...new Set([...sets.pm, ...sets.am])].sort((a, b) => a - b);
  const out = [];
  for (const day of days) {
    if (day < from || day > to || day < list[0][0] || day > brand.covered) continue;
    const m = marketOn(model, metal, picked.purity, day);
    if (m) out.push([day, lastAt(list, day)[1], m.value]);
  }
  return out;
}

export const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
export function median(a) {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** A brand's normal premium: the middle value over the 90 days before `day`. */
export function usualPremium(model, brand, picked, metal, day) {
  const days = premiumDays(model, brand, picked, metal, day - USUAL_DAYS, day - 1);
  if (days.length < USUAL_MIN) return null;
  return {
    inr: median(days.map(([, r, m]) => r - m)),
    pct: median(days.map(([, r, m]) => (r / m - 1) * 100)),
    days: days.length,
  };
}

/** Every brand's position for one metal on one day, cheapest first. */
export function board(model, { metal, karat, city, day }) {
  const rows = [], missing = [];
  for (const brand of brandList(model)) {
    const picked = pick(brand, metal, karat, city);
    if (picked.status !== 'ok') { missing.push({ brand, why: picked.status }); continue; }
    const rate = rateAt(brand, picked.key, day);
    if (rate == null) {
      const last = lastAt(brand.series[picked.key], day);
      missing.push({ brand, why: last ? 'stale' : 'no-history', last, picked });
      continue;
    }
    const before = rateAt(brand, picked.key, day - 1);
    const market = marketBefore(model, metal, picked.purity, day);
    rows.push({
      brand, picked, rate, market,
      change: before == null ? null : rate - before,
      premium: market && premium(rate, market.value),
      usual: usualPremium(model, brand, picked, metal, day),
    });
  }
  rows.sort((a, b) => a.rate - b.rate || a.brand.name.localeCompare(b.brand.name));
  return { rows, missing, market: marketBefore(model, metal, metal === 'gold' ? karat : '999', day) };
}

/** Pairs of brands whose rates kept exactly the same distance on every shared day. */
export function lockstep(model, metal, karat, minDays = 20) {
  const list = brandList(model).map((b) => ({ b, p: pick(b, metal, karat) })).filter((x) => x.p.status === 'ok');
  const out = [];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const [x, y] = [list[i], list[j]];
    const sx = x.b.series[x.p.key], sy = y.b.series[y.p.key];
    const from = Math.max(sx[0][0], sy[0][0]), to = Math.min(x.b.covered, y.b.covered);
    if (to - from + 1 < minDays) continue;
    const gap = lastAt(sx, from)[1] - lastAt(sy, from)[1];
    let same = true;
    for (let d = from; same && d <= to; d++) same = Math.abs(lastAt(sx, d)[1] - lastAt(sy, d)[1] - gap) < 0.005;
    if (!same) continue;
    const [hi, lo] = gap >= 0 ? [x.b, y.b] : [y.b, x.b];
    out.push({ hi, lo, gap: Math.abs(gap), from, to, days: to - from + 1 });
  }
  return out;
}

/** How a brand's rate moved over a period of calendar days. */
export function habits(model, brand, picked, metal, from, to) {
  const list = brand.series[picked.key];
  const start = Math.max(from, list[0][0]), end = Math.min(to, brand.covered);
  let ups = 0, downs = 0, days = 0;
  for (let d = start + 1; d <= end; d++) {
    const move = lastAt(list, d)[1] - lastAt(list, d - 1)[1];
    days++; if (move > 0) ups++; else if (move < 0) downs++;
  }
  const prem = premiumDays(model, brand, picked, metal, start, end);
  const byWeekday = [1, 2, 3, 4, 5].map((w) => {
    const v = prem.filter(([d]) => weekday(d) === w).map(([, r, m]) => r - m);
    return { w, n: v.length, inr: v.length ? mean(v) : null };
  });
  return { start, end, days, ups, downs, prem, byWeekday };
}

/** One tidy table of everything, for the download. */
export function historyCsv(csvBySource, sources) {
  const lines = ['date,source,type,place,metal,purity,session,inr_per_gram,origin,collected_at'];
  const rows = Object.entries(csvBySource).flatMap(([id, text]) => parseCsv(text).map((r) => ({ id, ...r })));
  rows.sort((a, b) => a.rate_date.localeCompare(b.rate_date) || a.id.localeCompare(b.id));
  const cell = (s) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  for (const r of rows) {
    lines.push([r.rate_date, sources[r.id]?.name ?? r.id, NOT_BRANDS.has(r.id) ? 'market' : 'brand', r.city === 'all' ? 'India' : r.city,
      r.metal, r.purity, r.session, r.inr_per_gram, r.origin, r.collected_at].map((c) => cell(String(c))).join(','));
  }
  return lines.join('\n') + '\n';
}
