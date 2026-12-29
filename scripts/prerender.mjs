// Writes static HTML for the public pages so they load fast and can be indexed.
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dist = join(process.cwd(), 'dist');

// ---- Live content, read through Firestore's public REST address (what any visitor can read) ----
// Saved site content and published news are baked into the pages, so they appear without a flash of the defaults
// and news posts get their own pages for search and link previews. If the database cannot be reached (or this is
// a local test build against the emulators), the built-in defaults are used and the build still succeeds.
function loadEnvFile(name) {
  try {
    return Object.fromEntries(readFileSync(join(process.cwd(), name), 'utf8').split('\n').filter((l) => /^\s*[A-Z_]+=/.test(l)).map((l) => {
      const i = l.indexOf('=');
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    }));
  } catch { return {}; }
}
const envFile = { ...loadEnvFile('.env.production'), ...loadEnvFile('.env') };
const projectId = process.env.VITE_FIREBASE_PROJECT_ID || envFile.VITE_FIREBASE_PROJECT_ID;
const apiKey = process.env.VITE_FIREBASE_API_KEY || envFile.VITE_FIREBASE_API_KEY;
const offline = process.env.VITE_USE_EMULATORS === 'true' || process.env.PRERENDER_OFFLINE === '1' || !projectId;
const REST = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;

/** Firestore REST values ({ stringValue: 'x' }, { mapValue: {...} }, ...) to plain JSON. */
function plain(v) {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(plain);
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, plain(x)]));
  return null;
}
async function rest(url, init) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(`${url}${url.includes('?') ? '&' : '?'}key=${apiKey}`, { ...init, signal: ctl.signal });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(t); }
}
let liveContent = null;
let liveNews = [];
if (!offline) {
  try {
    const d = await rest(`${REST}/content/site`);
    if (d) liveContent = plain({ mapValue: { fields: d.fields ?? {} } });
    console.log(liveContent ? 'Baked the saved site content into the pages.' : 'No saved site content yet: using the defaults.');
  } catch (e) { console.warn(`Could not read the site content (${e.message}): using the defaults.`); }
  try {
    const rows = await rest(`${REST}:runQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'news' }], where: { fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: { stringValue: 'published' } } }, limit: 200 } }),
    });
    liveNews = (rows ?? []).filter((r) => r.document).map((r) => ({ id: r.document.name.split('/').pop(), ...plain({ mapValue: { fields: r.document.fields ?? {} } }) }));
    console.log(`Baked ${liveNews.length} published news posts into the pages.`);
  } catch (e) { console.warn(`Could not read the news (${e.message}): news pages load live in the browser.`); }
}
// Live event posters: photos uploaded in the dashboard live in the database (media/<id>), which a visitor's browser
// has to fetch after the page opens. Copy them into files now, so the pages show the real poster straight away.
const liveMedia = { files: {}, posters: {} };
// The live published events with their ticket types: the pages start from these (src/lib/data.ts, bakedEvents), so
// an event edited, added or deleted in the dashboard shows the same on the pre-built page as on the live one.
let liveEvents = null;
if (!offline) {
  try {
    const rows = await rest(`${REST}:runQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'events' }], where: { fieldFilter: { field: { fieldPath: 'status' }, op: 'IN', value: { arrayValue: { values: [{ stringValue: 'published' }, { stringValue: 'cancelled' }] } } } }, limit: 300 } }),
    });
    const events = (rows ?? []).filter((r) => r.document).map((r) => ({ id: r.document.name.split('/').pop(), poster: plain(r.document.fields?.poster) }));
    const full = [];
    for (const r of (rows ?? []).filter((x) => x.document)) {
      const id = r.document.name.split('/').pop();
      if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) continue;
      const t = await rest(`${REST}/events/${id}/ticketTypes?pageSize=100`);
      const ticketTypes = (t?.documents ?? []).map((d) => ({ id: d.name.split('/').pop(), ...plain({ mapValue: { fields: d.fields ?? {} } }) }));
      full.push({ id, ...plain({ mapValue: { fields: r.document.fields ?? {} } }), ticketTypes });
    }
    liveEvents = full;
    console.log(`Baked ${full.length} live events (with their ticket types) into the pages.`);
    mkdirSync(join(dist, 'media'), { recursive: true });
    for (const ev of events) {
      if (typeof ev.poster !== 'string' || !ev.poster) continue;
      const m = /^media\/([A-Za-z0-9]{20})$/.exec(ev.poster);
      if (!m) { liveMedia.posters[ev.id] = ev.poster; continue; }
      const id = m[1];
      if (!liveMedia.files[id]) {
        try {
          const d = await rest(`${REST}/media/${id}`);
          const data = plain(d?.fields?.data);
          const x = typeof data === 'string' ? /^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(data) : null;
          if (!x) continue;
          const ext = x[1] === 'jpeg' ? 'jpg' : x[1];
          writeFileSync(join(dist, 'media', `${id}.${ext}`), Buffer.from(x[2], 'base64'));
          liveMedia.files[id] = { path: `/media/${id}.${ext}`, w: Number(plain(d.fields.w)) || 0, h: Number(plain(d.fields.h)) || 0 };
        } catch (e) { console.warn(`Could not copy the poster for ${ev.id} (${e.message}): it loads live in the browser.`); continue; }
      }
      liveMedia.posters[ev.id] = ev.poster;
    }
    console.log(`Copied ${Object.keys(liveMedia.files).length} uploaded posters into files; ${Object.keys(liveMedia.posters).length} live posters set on the pages.`);
  } catch (e) { console.warn(`Could not read the events (${e.message}): uploaded posters load live in the browser.`); }
}
globalThis.__MSB_MEDIA__ = liveMedia;
globalThis.__MSB_CONTENT__ = liveContent;
globalThis.__MSB_NEWS__ = liveNews;
globalThis.__MSB_EVENTS__ = liveEvents;
const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c');
const { render, head, SITE, PUBLIC_ROUTES } = await import(pathToFileURL(join(process.cwd(), 'dist-ssr', 'entry-server.js')).href);
const template = readFileSync(join(dist, 'index.html'), 'utf8');
// GitHub Pages serves 404.html for unknown paths: the app then opens the right page (cart, tickets, dashboard).
// Pages that are not pre-rendered (cart, tickets, dashboard, new news posts) are served from 404.html: keep them out of search.
const mediaBlock = `<script type="application/json" id="msb-media">${json(liveMedia)}</script>`;
writeFileSync(join(dist, '404.html'), template.replace('<!--head-->', '<meta name="robots" content="noindex" />').replace('</body>', `<script type="application/json" id="msb-events">${json(liveEvents)}</script>${mediaBlock}</body>`));
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
let n = 0;
const routes = [...PUBLIC_ROUTES, ...liveNews.filter((n) => /^[A-Za-z0-9_-]{1,60}$/.test(n.id)).map((n) => `/news/${n.id}`)];
const dataBlocks = `<script type="application/json" id="msb-content">${json(liveContent)}</script><script type="application/json" id="msb-news">${json(liveNews)}</script><script type="application/json" id="msb-events">${json(liveEvents)}</script>${mediaBlock}`;
for (const route of routes) {
  const h = head(route);
  const html = template
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(h.title)}</title>`)
    .replace(/<meta name="description"[^>]*>\s*/, '')
    .replace('<!--head-->', h.html)
    .replace('<!--app-->', render(route))
    .replace('</body>', `${dataBlocks}</body>`);
  const dir = route === '/' ? dist : join(dist, route);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), html);
  n++;
}
// Sitemap of the public pages, and a robots file that keeps private pages out of search results.
// Note: on a github.io project address search engines only read robots.txt at the domain root, so it takes
// effect once the site has its own domain; submit sitemap.xml in Google Search Console meanwhile.
const today = new Date().toISOString().slice(0, 10);
writeFileSync(
  join(dist, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${routes.map((r) => `  <url><loc>${SITE}${r === '/' ? '/' : `${r}/`}</loc><lastmod>${today}</lastmod></url>`).join('\n')}\n</urlset>\n`,
);
writeFileSync(
  join(dist, 'robots.txt'),
  ['User-agent: *', ...['/dashboard', '/scan', '/cart', '/checkout', '/profile', '/tickets', '/account', '/claim'].map((p) => `Disallow: ${new URL(SITE).pathname.replace(/\/$/, '')}${p}`), '', `Sitemap: ${SITE}/sitemap.xml`, ''].join('\n'),
);
rmSync(join(process.cwd(), 'dist-ssr'), { recursive: true, force: true });
console.log(`Pre-rendered ${n} public pages.`);
