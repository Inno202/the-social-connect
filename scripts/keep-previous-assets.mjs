// Run after `npm run build`, before uploading dist/ to GitHub Pages.
//
// Someone may still have the previous version open. That version asks for its own script files, whose names change
// with every build, and publishing replaces the whole site, so without this those files would be gone and the next
// page they open would fail. This downloads the live release's files (listed in its assets-manifest.json) into
// dist/assets, never overwriting the new ones, and writes this release's own list, so each publish keeps exactly one
// release back and the folder never grows beyond two releases. If the live site cannot be reached, it carries on.
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DIST = 'dist';
const ASSETS = join(DIST, 'assets');
const origin = (process.env.VITE_SITE_ORIGIN || 'https://inno202.github.io').replace(/\/$/, '');
const base = (process.env.VITE_BASE || '/').replace(/\/?$/, '/');
const live = `${origin}${base}`;

if (!existsSync(ASSETS)) {
  console.error('keep-previous-assets: run the build first (dist/assets is missing).');
  process.exit(1);
}
const current = readdirSync(ASSETS, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name);
writeFileSync(join(DIST, 'assets-manifest.json'), JSON.stringify({ files: current }, null, 1));

const get = async (url) => {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' });
    return r.ok ? r : null;
  } finally { clearTimeout(t); }
};

let previous = [];
try {
  const r = await get(`${live}assets-manifest.json`);
  if (r) previous = (await r.json()).files ?? [];
  else console.warn('keep-previous-assets: the live site has no assets-manifest.json yet (first publish with this script).');
} catch (e) {
  console.warn(`keep-previous-assets: could not read the live site (${e.message}); publishing without the previous release.`);
}

let kept = 0;
mkdirSync(ASSETS, { recursive: true });
for (const name of previous) {
  if (!/^[\w.-]+$/.test(name) || current.includes(name)) continue; // only plain file names, never overwrite new files
  try {
    const r = await get(`${live}assets/${name}`);
    if (!r) continue;
    writeFileSync(join(ASSETS, name), Buffer.from(await r.arrayBuffer()));
    kept++;
  } catch { /* a missing old file is not worth failing the publish for */ }
}
console.log(`keep-previous-assets: ${current.length} files in this release, ${kept} kept from the previous one.`);
