// Runs in the visitor's browser: redraws the page when a choice changes, and draws the charts.
import * as L from './lib.js';
import * as V from './views.js';
import { CITIES } from './cities.js';
import { draw } from './chart.js';

const root = document.documentElement, main = document.getElementById('main');
const boot = JSON.parse(document.getElementById('boot').textContent);
const model = await (await fetch(boot.data)).json();
const REMEMBER = ['city', 'metal', 'karat', 'unit'];
const ALLOWED = {
  city: ['', ...CITIES.map((c) => c.id)], metal: L.METALS, karat: L.KARATS, unit: ['1', '8', '10'],
  range: Object.keys(V.RANGES), show: ['inr', 'pct', 'rate'],
};
let saved = {};
try { saved = JSON.parse(localStorage.getItem('rates') ?? '{}') ?? {}; } catch { /* private browsing */ }

// "/brand/tanishq/" on the real site, "#brand-tanishq" in the one-page preview.
const toHash = (path) => (path === '/' ? '#today' : `#${path.replace(/^\/|\/$/g, '').replaceAll('/', '-')}`);
const ctx = { ...boot, link: boot.preview ? toHash : (p) => p };
function route() {
  const parts = boot.preview ? location.hash.slice(1).split('-') : location.pathname.split('/').filter(Boolean);
  const [view = 'home', ...rest] = parts;
  const id = rest.join('-');
  if (view === 'brand' && Object.values(model.brands).some((b) => b.slug === id)) return { view, id };
  if (view === 'day' && /^\d{4}-\d\d-\d\d$/.test(id) && L.toDay(id) >= V.firstDay(model) && L.toDay(id) <= model.latest) return { view, day: L.toDay(id) };
  if (['compare', 'patterns', 'days', 'brands', 'about'].includes(view)) return { view };
  return { view: 'home' };
}

let state;
function start() {
  const query = boot.preview ? {} : Object.fromEntries(new URLSearchParams(location.search));
  state = { ...V.DEFAULTS, ...route() };
  for (const from of [saved, query]) for (const [k, ok] of Object.entries(ALLOWED)) if (ok.includes(from[k])) state[k] = from[k];
  if (state.view !== 'compare' && state.show === 'rate') state.show = 'inr';
  if (['home', 'compare', 'patterns'].includes(state.view) && !['24K', '22K', '18K'].includes(state.karat)) state.karat = '22K';
  if (state.view === 'compare' && query.brands) {
    const known = new Set(Object.values(model.brands).map((b) => b.slug));
    state.brands = query.brands.split(',').filter((s) => known.has(s)).slice(0, V.MAX_COMPARE);
  }
}

let page;
function charts() {
  for (const box of main.querySelectorAll('[data-chart]')) if (page.charts?.[box.dataset.chart]) draw(box, page.charts[box.dataset.chart]);
}
function render() {
  const focus = document.activeElement?.id;
  page = V.VIEWS[state.view](model, state, ctx);
  main.innerHTML = state.view === 'home' ? V.withArt(page.html) : page.html;
  if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
  charts();
  age();
}
/** Say so plainly if the newest rates are old. */
function age() {
  const el = document.getElementById('as-of');
  if (!el) return;
  const today = Math.floor((Date.now() + 5.5 * 36e5) / 864e5), old = today - model.latest;
  if (old > 1) el.append(` (${old} days old: newer rates haven’t come in)`);
}
function remember() {
  saved = { ...saved, ...Object.fromEntries(REMEMBER.map((k) => [k, state[k]])) };
  try { localStorage.setItem('rates', JSON.stringify(saved)); } catch { /* private browsing */ }
  if (boot.preview || !['compare', 'brand'].includes(state.view)) return;
  const q = new URLSearchParams();
  for (const k of ['metal', 'karat', 'range', 'show']) if (state[k] !== V.DEFAULTS[k]) q.set(k, state[k]);
  if (state.brands) q.set('brands', state.brands.filter(Boolean).join(','));
  history.replaceState(null, '', q.size ? `?${q}` : location.pathname);
}

main.addEventListener('change', (ev) => {
  const { name, value, checked } = ev.target;
  if (name === 'brands') {
    // Keep every other brand's colour: empty the slot, or fill the first empty one.
    const slots = [...V.compareSlots(model, state)];
    if (checked) { const free = slots.indexOf(null); if (free < 0) slots.push(value); else slots[free] = value; }
    else slots[slots.indexOf(value)] = null;
    state.brands = slots;
  } else if (name in ALLOWED) state[name] = value;
  else return;
  remember();
  render();
});
main.addEventListener('click', (ev) => {
  if (ev.target.id !== 'open-day') return;
  const input = document.getElementById('go-day');
  if (!input.value || !input.reportValidity()) return;
  const to = ctx.link(`/day/${input.value}/`);
  if (boot.preview) location.hash = to; else location.href = to;
});
let width = main.clientWidth;
new ResizeObserver(() => { if (main.clientWidth !== width) { width = main.clientWidth; charts(); } }).observe(main);
if (boot.preview) {
  addEventListener('hashchange', () => {
    start(); render(); scrollTo(0, 0);
    for (const a of document.querySelectorAll('header nav a')) a.toggleAttribute('aria-current', a.getAttribute('href') === (location.hash || '#today'));
  });
}
start();
render();
root.dataset.ready = '1';
