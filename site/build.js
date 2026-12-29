// Writes the whole website into site/dist. No packages needed: node site/build.js
//   --preview   also needs one argument, a folder: writes a single-page copy for reviewing
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as L from './src/lib.js';
import * as V from './src/views.js';

const here = dirname(fileURLToPath(import.meta.url)), data = join(here, '..', 'data');
const read = (...p) => readFileSync(join(...p), 'utf8');
const config = JSON.parse(read(here, 'config.json'));
const sources = JSON.parse(read(data, 'sources.json'));
const csv = Object.fromEntries(readdirSync(join(data, 'rates')).filter((f) => f.endsWith('.csv')).sort().map((f) => [f.slice(0, -4), read(data, 'rates', f)]));
const world = existsSync(join(data, 'benchmarks', 'world.csv')) && existsSync(join(data, 'import_duty.json'))
  ? { csv: read(data, 'benchmarks', 'world.csv'), duty: JSON.parse(read(data, 'import_duty.json')) } : null;
const model = L.buildModel(csv, sources, JSON.parse(read(data, 'status.json')), world);
if (!Object.keys(model.brands).length || !model.market.url) throw new Error('No brand or market rates found in data/');
const history = L.historyCsv(csv, sources), rows = history.split('\n').length - 2;

const previewAt = process.argv.indexOf('--preview');
const preview = previewAt > 0, out = preview ? process.argv[previewAt + 1] : join(here, 'dist');
if (!out) throw new Error('Give a folder after --preview');
rmSync(join(out, 'assets'), { recursive: true, force: true });
if (!preview) rmSync(out, { recursive: true, force: true });
const put = (path, text) => { const p = join(out, path); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); };
cpSync(join(here, 'src'), join(out, 'assets'), { recursive: true });

const base = preview ? '' : '/';
const boot = { data: `${base}assets/rates.json`, preview, rows, config };
const toHash = (p) => (p === '/' ? '#today' : `#${p.replace(/^\/|\/$/g, '').replaceAll('/', '-')}`);
const ctx = { ...boot, link: preview ? toHash : (p) => p };
put('assets/rates.json', JSON.stringify(model));

const paths = [];
function page(path, view, extra = {}, file = `${path}index.html`) {
  const p = V.VIEWS[view](model, { ...V.DEFAULTS, ...extra }, ctx);
  const title = path === '/' ? `${config.name}: ${p.title}` : `${p.title} | ${config.name}`;
  const url = config.url.replace(/\/$/, '');
  put(file.replace(/^\//, ''), `<!DOCTYPE html>
<html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${V.e(preview ? config.name : title)}</title>${preview ? '<meta name="claude:search" content="A website comparing what Indian jewellery brands charge for gold, silver and platinum with the IBJA market rate. Pick a metal, purity and city, open any past day or brand, and compare brands on a chart. Pink and white, with gold bangles. A gold price comparison and history site.">' : ''}
<meta name="description" content="${V.e(p.description)}"><meta property="og:title" content="${V.e(title)}"><meta property="og:description" content="${V.e(p.description)}">
${url && !preview ? `<link rel="canonical" href="${url}${path}">` : ''}<link rel="icon" href="${base}assets/icon.svg"><link rel="stylesheet" href="${base}assets/style.css"></head>
<body>${V.header(ctx, path)}<main id="main">${view === 'home' ? V.withArt(p.html) : p.html}</main>${V.footer(model, ctx)}
<script type="application/json" id="boot">${JSON.stringify(boot).replace(/</g, '\\u003c')}</script><script type="module" src="${base}assets/app.js"></script></body></html>`);
  paths.push(path);
}

page('/', 'home');
if (!preview) {
  for (const view of ['compare', 'patterns', 'days', 'brands', 'about']) page(`/${view}/`, view);
  for (const b of L.brandList(model)) page(`/brand/${b.slug}/`, 'brand', { id: b.slug });
  for (let d = V.firstDay(model); d <= model.latest; d++) page(`/day/${L.toIso(d)}/`, 'day', { day: d });
  put('data/all-rates.csv', '\ufeff' + history); // the mark at the start makes Excel read ₹ and dashes correctly
  put('404.html', `<!DOCTYPE html><html lang="en-IN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Page not found</title><link rel="stylesheet" href="/assets/style.css">${V.header(ctx, '')}<main id="main"><section class="band"><div class="wrap"><h1>That page doesn’t exist</h1><p class="lede">If you were looking for a date, we may not have rates that far back.</p><p><a class="btn" href="/">See today’s rates</a></p></div></section></main>`);
  put('robots.txt', `User-agent: *\nAllow: /\n${config.url ? `Sitemap: ${config.url.replace(/\/$/, '')}/sitemap.xml\n` : ''}`);
  if (config.url) put('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map((p) => `<url><loc>${config.url.replace(/\/$/, '')}${p}</loc></url>`).join('')}</urlset>`);
}
console.log(`${paths.length} pages, ${rows} rates, latest ${L.toIso(model.latest)} -> ${out}`);
