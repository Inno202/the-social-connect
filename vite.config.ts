import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { createHash } from 'node:crypto';

/**
 * Runs before the first frame. It marks a fresh page load (<html data-booting>: titles are simply there, they rise in
 * only when you move between pages, so the app taking over from the pre-built page never cuts a rise short), and it
 * copies this device's signed-in hint (authHint in src/lib/auth.tsx) to <html data-auth>, so a pre-built page shows
 * the cart and profile buttons (not "Sign in") to a signed-in visitor straight away.
 * Allowed by the Content-Security-Policy through its hash, so no other inline script can run. If you change it, copy
 * the new hash into firebase.json too (it is in the CSP that the build writes into dist/index.html).
 */
const AUTH_HINT_SCRIPT =
  "document.documentElement.setAttribute('data-booting','');try{var v=localStorage.getItem('msb-signed-in')||sessionStorage.getItem('msb-signed-in');if(v==='user'||v==='staff')document.documentElement.setAttribute('data-auth',v)}catch(e){}";
const AUTH_HINT_HASH = `'sha256-${createHash('sha256').update(AUTH_HINT_SCRIPT).digest('base64')}'`;
function authHintScript(): Plugin {
  return { name: 'auth-hint', transformIndexHtml: (html) => html.replace('<!--auth-hint-->', `<script>${AUTH_HINT_SCRIPT}</script>`) };
}

/**
 * Hosts like GitHub Pages cannot send security headers, so the Content-Security-Policy goes in a
 * <meta> tag in production builds (firebase.json still sends it as a header if Firebase Hosting is used).
 */
function cspMeta(env: Record<string, string>): Plugin {
  const authDomain = env.VITE_FIREBASE_AUTH_DOMAIN || 'localhost';
  const emu = env.VITE_USE_EMULATORS === 'true';
  const local = emu ? ' http://127.0.0.1:* http://localhost:* ws://127.0.0.1:* ws://localhost:*' : '';
  const csp = [
    "default-src 'self'",
    `script-src 'self' ${AUTH_HINT_HASH} https://apis.google.com https://www.gstatic.com https://www.google.com`,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "img-src 'self' data: blob: https://res.cloudinary.com https://lh3.googleusercontent.com",
    `connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://${authDomain} https://api.cloudinary.com https://res.cloudinary.com https://www.google.com${local}`,
    // 'self': Google sign-in on the site's own address carries its result back through a hidden frame at /__/auth/iframe.
    `frame-src 'self' https://${authDomain} https://accounts.google.com https://www.google.com${emu ? ' http://127.0.0.1:* http://localhost:*' : ''}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    ...(emu ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
  return {
    name: 'csp-meta',
    apply: 'build',
    transformIndexHtml: (html) =>
      html.replace('<!--csp-->', `<meta http-equiv="Content-Security-Policy" content="${csp}" />\n    <meta name="referrer" content="strict-origin-when-cross-origin" />`),
  };
}

/**
 * Starts the main brand fonts downloading together with the page (preload), so on a refresh the text is drawn in the
 * right font from the first frame instead of a wider stand-in font that then jumps back (see src/fonts.css).
 */
function preloadFonts(base: string): Plugin {
  const wanted = /(barlow-condensed-latin-800-italic|barlow-latin-400-normal|barlow-latin-600-normal)[^/]*\.woff2$/;
  return {
    name: 'preload-fonts',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (html, ctx) => ({
        html,
        tags: Object.keys(ctx.bundle ?? {})
          .filter((f) => wanted.test(f))
          .sort()
          .map((f) => ({ tag: 'link', attrs: { rel: 'preload', href: `${base}${f}`, as: 'font', type: 'font/woff2', crossorigin: '' }, injectTo: 'head' as const })),
      }),
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env } as Record<string, string>;
  // "/" locally and on a custom domain; "/<repository>/" on GitHub Pages (set by the deploy workflow).
  const base = env.VITE_BASE || '/';
  // Release name for the error log: the commit on GitHub, the date locally.
  const release = (process.env.GITHUB_SHA || '').slice(0, 7) || `local-${new Date().toISOString().slice(0, 10)}`;
  return {
    base,
    define: { __RELEASE__: JSON.stringify(release) },
    plugins: [
      react(),
      tailwindcss(),
      cspMeta(env),
      authHintScript(),
      preloadFonts(base),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: null,
        manifest: {
          name: 'MSB Events',
          short_name: 'MSB Events',
          description: 'Events, tickets and photos from MSB Events, Matjhabeng.',
          theme_color: '#0B0B0C',
          background_color: '#0B0B0C',
          display: 'standalone',
          start_url: base,
          scope: base,
          icons: [
            { src: `${base}icon-192.png`, sizes: '192x192', type: 'image/png' },
            { src: `${base}icon-512.png`, sizes: '512x512', type: 'image/png' },
          ],
        },
        workbox: {
          // The app shell, the ticket pages and the posters are kept on the phone so tickets open without signal.
          globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2}'],
          globIgnores: ['brand/hero/**', 'posters/*.jpg', 'photos/**', '404.html', '__/**'],
          // Pages: newest from the network first, so a new release shows on the next visit;
          // the saved copy (or the app shell) is used only when there is no signal.
          navigateFallback: null,
          maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
          runtimeCaching: [
            {
              // The Google sign-in helper (/__/auth/) always comes straight from the network.
              urlPattern: ({ request, url }) => request.mode === 'navigate' && !url.pathname.startsWith('/__/'),
              handler: 'NetworkFirst',
              options: { cacheName: 'pages', networkTimeoutSeconds: 4, expiration: { maxEntries: 40 }, precacheFallback: { fallbackURL: `${base}index.html` } },
            },
            {
              urlPattern: ({ url }) => url.origin === 'https://res.cloudinary.com',
              handler: 'CacheFirst',
              options: { cacheName: 'images', expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 30 } },
            },
            {
              // The fonts the ticket PDF embeds: kept after the first download, so tickets can be saved again offline.
              urlPattern: ({ url }) => url.pathname.endsWith('.ttf'),
              handler: 'CacheFirst',
              options: { cacheName: 'pdf-fonts', expiration: { maxEntries: 6 } },
            },
            {
              urlPattern: ({ url }) => url.pathname.includes('/brand/') || url.pathname.includes('/photos/') || url.pathname.endsWith('.jpg'),
              handler: 'CacheFirst',
              options: { cacheName: 'local-images', expiration: { maxEntries: 120 } },
            },
          ],
        },
      }),
    ],
    server: { host: '127.0.0.1', port: 5173 },
    preview: { host: '127.0.0.1', port: 4173 },
    build: {
      chunkSizeWarningLimit: 900,
      rolldownOptions: {
        output: {
          // Big libraries in their own chunks. QR scanning (jsqr) and the PDF maker (jspdf) are only
          // imported by the scanner and on "Download PDF"; Firebase is shared by the live pages.
          advancedChunks: {
            groups: [
              { name: 'firebase', test: /node_modules[\\/](@firebase|firebase)[\\/]/ },
              { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/ },
            ],
          },
        },
      },
    },
  };
});
