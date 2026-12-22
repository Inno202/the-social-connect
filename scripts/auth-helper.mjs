// Copies Firebase's Google sign-in helper pages onto this site (Firebase's "self-host the helper code" option), so the
// Google account screen names msb.clientdev.co.za instead of <project>.firebaseapp.com. Runs in the publish workflow
// before the build. The files are fetched fresh each publish, so they always match what Firebase serves.
//
// They land in public/__/ (not committed), which Vite copies into the site. Only for a site served at the root of its
// own domain: the helper must live at /__/auth/. If anything goes wrong it removes what it wrote and the site keeps
// signing in through firebaseapp.com, exactly as before. On success it sets VITE_AUTH_HELPER=ok for the build.
import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const root = join(dirname(new URL(import.meta.url).pathname), '..');
const out = join(root, 'public', '__');
const base = process.env.VITE_BASE || '/';
const envFile = readFileSync(join(root, '.env.production'), 'utf8');
const authDomain = (envFile.match(/^VITE_FIREBASE_AUTH_DOMAIN=(.+)$/m)?.[1] || '').trim();
const val = (k) => (envFile.match(new RegExp(`^${k}=(.+)$`, 'm'))?.[1] || '').trim();
const projectId = val('VITE_FIREBASE_PROJECT_ID');
const note = (msg) => console.log(process.env.GITHUB_ACTIONS ? `::notice title=Google sign-in helper::${msg}` : msg);

// The helper's pages and scripts, as Firebase lists them for self-hosting. The list also names /__/firebase/init.json,
// but Firebase only serves that on projects that use Firebase Hosting, so it is written from the site's own public
// web config instead (the same values every page already carries).
const FILES = ['auth/handler', 'auth/handler.js', 'auth/experiments.js', 'auth/iframe', 'auth/iframe.js'];

/** Relative script links made absolute, so the page works however GitHub Pages serves the address. */
const absolute = (html) => html.replace(/\b(src|href)="(?!\/|https?:|data:)([^"]+)"/g, (_, a, p) => `${a}="/__/auth/${p}"`);

// The Google servers the sign-in page talks to before it can send the visitor on: connecting to them while its script
// is still loading saves a few round trips on a phone.
const HINTS = ['https://identitytoolkit.googleapis.com', 'https://www.googleapis.com', 'https://apis.google.com', 'https://accounts.google.com']
  .map((o) => `<link rel="preconnect" href="${o}" crossorigin>`).join('');
const withHints = (html) => (/<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + HINTS) : html.replace(/^(\s*<!doctype[^>]*>)?/i, (m) => m + HINTS));

async function main() {
  rmSync(out, { recursive: true, force: true });
  if (base !== '/') return note(`Skipped: the site is served under ${base}, and the helper must be at the root of a domain.`);
  if (!authDomain.endsWith('.firebaseapp.com') && !authDomain.endsWith('.web.app')) return note(`Skipped: no Firebase auth domain in .env.production.`);
  const got = {};
  for (const f of FILES) {
    const res = await fetch(`https://${authDomain}/__/${f}`, { redirect: 'follow' });
    if (!res.ok) throw new Error(`${f}: HTTP ${res.status}`);
    got[f] = await res.text();
  }
  // Sanity checks: the pages load their scripts, and init.json belongs to this project.
  if (!got['auth/handler'].includes('handler.js') || !got['auth/iframe'].includes('iframe.js')) throw new Error('the helper pages look different from expected');
  if (!projectId || !val('VITE_FIREBASE_API_KEY')) throw new Error('the Firebase web config is incomplete');
  got['firebase/init.json'] = JSON.stringify({ apiKey: val('VITE_FIREBASE_API_KEY'), appId: val('VITE_FIREBASE_APP_ID'), authDomain, projectId });
  for (const [f, body] of Object.entries(got)) {
    const isPage = f === 'auth/handler' || f === 'auth/iframe';
    // A page is written as name.html (GitHub Pages serves /name from it) and as name/index.html (the fallback).
    const targets = isPage ? [`${f}.html`, `${f}/index.html`] : [f];
    for (const t of targets) {
      mkdirSync(dirname(join(out, t)), { recursive: true });
      writeFileSync(join(out, t), isPage ? (f === 'auth/handler' ? withHints(absolute(body)) : absolute(body)) : body);
    }
  }
  if (process.env.GITHUB_ENV) appendFileSync(process.env.GITHUB_ENV, 'VITE_AUTH_HELPER=ok\n');
  note(`Copied ${FILES.length} files from ${authDomain} and wrote init.json, in /__/ on this site.`);
}

main().catch((e) => {
  rmSync(out, { recursive: true, force: true });
  console.log(`::warning title=Google sign-in helper::Not copied (${e.message}). Google sign-in keeps using ${authDomain}.`);
});
