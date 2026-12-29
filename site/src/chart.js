// A small line chart: crosshair, tooltip, keyboard, labels at line ends.
import { shortDate, mediumDate } from './lib.js';
import { inr, pct } from './views.js';

const NS = 'http://www.w3.org/2000/svg';
const make = (name, attrs, parent, text) => {
  const n = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text != null) n.textContent = text;
  parent?.append(n);
  return n;
};
function ticks(lo, hi, want = 4) {
  const raw = (hi - lo) / want || 1, pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * pow).find((s) => s >= raw);
  const out = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-6; v += step) out.push(Number(v.toFixed(6)));
  return out;
}

export function draw(box, spec) {
  const series = spec.series.filter((s) => s.points.length);
  const all = series.flatMap((s) => s.points);
  box.replaceChildren();
  if (!all.length) { box.textContent = 'No rates in this period.'; return; }
  const fmt = spec.unit === 'pct' ? pct : (v) => inr(spec.metal === 'silver' ? v : Math.round(v), spec.metal === 'silver');
  const W = Math.max(280, box.clientWidth), H = box.classList.contains('tall') ? 380 : 280;
  const days = [...new Set(all.map((p) => p[0]))].sort((a, b) => a - b);
  const d0 = days[0], d1 = Math.max(days.at(-1), d0 + 1);
  let lo = Math.min(...all.map((p) => p[1])), hi = Math.max(...all.map((p) => p[1]));
  if (spec.zero) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
  const pad = (hi - lo || Math.abs(hi) * 0.02 || 1) * 0.08;
  if (!spec.zero || lo < 0) lo -= pad;
  hi += pad;

  const wide = W > 640 && series.length > 1;
  const M = { t: 12, r: wide ? 150 : 16, b: 28, l: 62 };
  const x = (d) => M.l + ((d - d0) / (d1 - d0)) * (W - M.l - M.r);
  const y = (v) => H - M.b - ((v - lo) / (hi - lo)) * (H - M.t - M.b);
  const cls = (s) => (s.market ? 'mk' : s.estimate ? 'est' : `s${s.slot}`);

  if (series.length > 1) {
    const legend = document.createElement('p');
    legend.className = 'legend';
    for (const s of series) {
      const item = document.createElement('span'), key = document.createElement('i');
      key.className = `line ${cls(s)}`;
      item.append(key, s.name);
      legend.append(item);
    }
    box.append(legend);
  }
  const svg = make('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, tabindex: 0, role: 'img', 'aria-label': `${box.getAttribute('aria-label')}, ${mediumDate(d0)} to ${mediumDate(days.at(-1))}. Use the arrow keys to read values.` }, box);
  for (const v of ticks(lo, hi)) {
    make('line', { x1: M.l, x2: W - M.r, y1: y(v), y2: y(v), class: 'grid' }, svg);
    make('text', { x: M.l - 8, y: y(v) + 4, 'text-anchor': 'end' }, svg, spec.unit === 'pct' ? `${v < 0 ? '−' : ''}${Math.abs(v)}%` : inr(v));
  }
  if (spec.zero) make('line', { x1: M.l, x2: W - M.r, y1: y(0), y2: y(0), class: 'zero' }, svg);
  const n = Math.min(Math.max(2, Math.floor((W - M.l - M.r) / 90)), days.length);
  for (let i = 0; i < n; i++) {
    const d = Math.round(d0 + ((d1 - d0) * i) / Math.max(1, n - 1));
    make('text', { x: x(d), y: H - 8, 'text-anchor': i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle' }, svg, shortDate(d));
  }
  const ends = [];
  for (const s of series) {
    let path = '', last = -Infinity;
    for (const [d, v] of s.points) {
      path += `${d - last > spec.gapDays ? 'M' : 'L'}${x(d).toFixed(1)} ${y(v).toFixed(1)}`;
      last = d;
    }
    make('path', { d: path, class: `ln ${cls(s)}` }, svg);
    if (s.estimate) continue;
    const [d, v] = s.points.at(-1);
    make('circle', { cx: x(d), cy: y(v), r: 4.5, class: `pt ${cls(s)}` }, svg);
    ends.push({ s, x: x(d), y: y(v) });
  }
  // Name lines at their ends only where the names have room. The legend always has them.
  ends.sort((a, b) => a.y - b.y);
  if (wide && ends.every((p, i) => !i || p.y - ends[i - 1].y > 16)) {
    for (const p of ends) make('text', { x: p.x + 10, y: p.y + 4, class: 'end' }, svg, p.s.name);
  }

  const cross = make('line', { y1: M.t, y2: H - M.b, class: 'cross', visibility: 'hidden' }, svg);
  const dots = series.map((s) => make('circle', { r: 4.5, class: `pt ${cls(s)}`, visibility: 'hidden' }, svg));
  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.hidden = true;
  tip.setAttribute('role', 'status');
  box.append(tip);
  const maps = series.map((s) => new Map(s.points));
  let at = days.length - 1;
  const show = (i) => {
    at = Math.max(0, Math.min(days.length - 1, i));
    const d = days[at], px = x(d);
    cross.setAttribute('x1', px); cross.setAttribute('x2', px); cross.setAttribute('visibility', 'visible');
    tip.replaceChildren();
    const head = document.createElement('p');
    head.textContent = mediumDate(d);
    tip.append(head);
    series.forEach((s, k) => {
      const v = maps[k].get(d);
      dots[k].setAttribute('visibility', v == null ? 'hidden' : 'visible');
      if (v == null) return;
      dots[k].setAttribute('cx', px); dots[k].setAttribute('cy', y(v));
      const row = document.createElement('p'), key = document.createElement('i'), num = document.createElement('strong');
      key.className = `line ${cls(s)}`;
      num.textContent = fmt(v);
      row.append(key, num, ` ${s.name}`);
      tip.append(row);
    });
    tip.hidden = false;
    const w = tip.offsetWidth;
    tip.style.left = `${Math.max(0, px + 14 + w > W ? px - w - 14 : px + 14)}px`;
    tip.style.top = `${svg.offsetTop + M.t}px`;
  };
  const hide = () => { tip.hidden = true; for (const n of [cross, ...dots]) n.setAttribute('visibility', 'hidden'); };
  svg.addEventListener('pointermove', (ev) => {
    const px = ev.clientX - svg.getBoundingClientRect().left;
    let best = 0;
    days.forEach((d, i) => { if (Math.abs(x(d) - px) < Math.abs(x(days[best]) - px)) best = i; });
    show(best);
  });
  svg.addEventListener('pointerleave', hide);
  svg.addEventListener('focus', () => svg.matches(':focus-visible') && show(at));
  svg.addEventListener('blur', hide);
  svg.addEventListener('keydown', (ev) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[ev.key];
    if (step) { ev.preventDefault(); show(at + step); } else if (ev.key === 'Escape') hide();
  });
}
