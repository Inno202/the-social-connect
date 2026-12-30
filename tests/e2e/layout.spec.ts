import { test, expect, type Browser } from '@playwright/test';
import { WIDTHS, heightFor, checkA11y, checkLayout, loadLazy, settle, shot, signIn, watchErrors } from './helpers';

/** Every public page, at every width: layout rules + accessibility. */
const PUBLIC = [
  ['/', 'home'],
  ['/events', 'events'],
  ['/events?show=past', 'events-past'],
  ['/events/spring-blow-2026', 'event-page'],
  ['/events/soulful-blow-december-2026', 'event-page-tables'],
  ['/events/demo-test-night-2026', 'event-page-demo'],
  ['/events/demo-test-night-2026/tickets', 'tickets'],
  ['/gallery', 'gallery'],
  ['/news', 'news'],
  ['/contact', 'contact'],
  ['/about', 'about'],
  ['/vendors', 'vendors'],
  ['/terms', 'terms'],
  ['/privacy', 'privacy'],
  ['/cookies', 'cookies'],
  ['/account', 'sign-in'],
  ['/account?mode=signup', 'sign-up'],
  ['/cart', 'cart-empty'],
  ['/no-such-page', 'not-found'],
] as const;

const SHOT_PAGES = new Set(['home', 'events', 'event-page', 'tickets', 'gallery', 'news', 'contact', 'about', 'vendors', 'terms', 'sign-in', 'sign-up', 'not-found']);

test.describe.configure({ mode: 'serial' });

for (const w of WIDTHS) {
  test(`public pages at ${w}px: layout rules and accessibility`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: heightFor(w) }, deviceScaleFactor: w === 390 || w === 1280 ? 2 : 1 });
    const page = await ctx.newPage();
    const errors = watchErrors(page);
    for (const [path, name] of PUBLIC) {
      await page.goto(path);
      await settle(page, 1000);
      await checkLayout(page, `${path} @${w}`);
      await checkA11y(page, `${path} @${w}`);
      if ((w === 390 || w === 1280) && SHOT_PAGES.has(name)) {
        await loadLazy(page);
        await shot(page, `${name}-${w === 390 ? 'phone' : 'desktop'}`);
      }
    }
    expect(errors).toEqual([]);
    await ctx.close();
  });
}

test('200% browser zoom (a 1280px window shows 640 CSS px): nothing scrolls sideways or gets cut off', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 640, height: 450 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  for (const [path] of PUBLIC) {
    await page.goto(path);
    await settle(page, 800);
    await checkLayout(page, `${path} @200%`);
  }
  await ctx.close();
});

test('larger text setting on the phone (root text 125%): pages still fit', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    // Emulates a phone set to larger text: the browser's default size grows from 16px to 20px.
    document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = 'clamp(109.375%, calc(1.5vw + 78.125%), 125%)'; });
  });
  for (const path of ['/', '/events', '/events/spring-blow-2026', '/account?mode=signup', '/terms']) {
    await page.goto(path);
    await settle(page, 800);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${path} with larger text`).toBe(0);
    const fs = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    expect(fs).toBeGreaterThan(17);
  }
  await ctx.close();
});

test('button group and chip group at 360px', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto('/events');
  await settle(page, 800);
  await page.locator('[data-chips]').first().screenshot({ path: 'docs/screenshots/group-chips-360.png' });
  await page.goto('/no-such-page');
  await settle(page, 600);
  await page.locator('.even-row').first().screenshot({ path: 'docs/screenshots/group-buttons-360.png' });
  await page.goto('/events/demo-test-night-2026');
  await settle(page, 800);
  await page.locator('[role=tablist]').screenshot({ path: 'docs/screenshots/group-tabs-360.png' });
  await page.goto('/account?mode=signup');
  await settle(page, 600);
  await shot(page, 'sign-up-360');
  await ctx.close();
});

async function rolePages(browser: Browser, email: string, paths: string[], tag: string) {
  for (const w of WIDTHS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: heightFor(w) }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errors = watchErrors(page);
    await signIn(page, email);
    for (const p of paths) {
      await page.goto(p);
      await settle(page, 1200);
      await checkLayout(page, `${tag} ${p} @${w}`);
      if (p.startsWith('/dashboard/')) {
        // Every panel in a dashboard area fills the width of the area (as Site content's do): none stop part-way.
        const short = await page.evaluate(() => {
          const area = document.querySelector('main [data-dash-area]') as HTMLElement | null;
          if (!area) return ['no dashboard area'];
          const cs = getComputedStyle(area); const full = area.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
          return [...area.querySelectorAll('.panel')].filter((el) => {
            const parent = el.parentElement!;
            // Only panels stacked straight down the page (not cards in a grid or a row).
            const d = getComputedStyle(parent).display;
            if (d === 'grid' || d === 'flex' && getComputedStyle(parent).flexDirection === 'row') return false;
            if (el.closest('dialog, li, [data-chips]')) return false;
            return full - el.getBoundingClientRect().width > 2;
          }).map((el) => `${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)} ${Math.round(el.getBoundingClientRect().width)}/${Math.round(full)}`);
        });
        expect(short, `${tag} ${p} @${w}: panels that stop part-way`).toEqual([]);
      }
    }
    expect(errors).toEqual([]);
    await ctx.close();
  }
}

test('signed in as each role, at every width', async ({ browser }) => {
  test.setTimeout(240_000);
  await rolePages(browser, 'super@msb.test', ['/dashboard/events', '/dashboard/events/demo-test-night-2026', '/dashboard/events/new', '/dashboard/news/new', '/dashboard/reports', '/dashboard/gallery', '/dashboard/overview', '/dashboard/vendors', '/dashboard/notify', '/dashboard/news', '/dashboard/messages', '/dashboard/content', '/dashboard/errors', '/dashboard/users', '/dashboard/activity', '/profile', '/tickets', '/vendors'], 'super admin');
  await rolePages(browser, 'admin@msb.test', ['/dashboard/events', '/dashboard/reports', '/dashboard/gallery'], 'admin');
  await rolePages(browser, 'manager@msb.test', ['/dashboard/events', '/dashboard/gallery', '/dashboard/vendors', '/dashboard/notify'], 'event manager');
  await rolePages(browser, 'finance@msb.test', ['/dashboard/reports', '/scan'], 'finance');
  await rolePages(browser, 'scanner@msb.test', ['/dashboard', '/scan'], 'scanner');
});

test('dashboard and staff form dialog screenshots, and dialogs never touch the screen edge', async ({ browser }) => {
  for (const [w, tag] of [[1280, 'desktop'], [390, 'phone'], [360, '360']] as const) {
    const ctx = await browser.newContext({ viewport: { width: w, height: heightFor(w) }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await signIn(page, 'super@msb.test', undefined, '/dashboard/events');
    await settle(page, 1200);
    if (tag !== '360') await shot(page, `dashboard-${tag}`, false);
    await page.goto('/dashboard/events/demo-test-night-2026');
    await settle(page, 1200);
    await page.getByRole('button', { name: 'Edit VIP table for 4' }).click();
    const dlg = page.locator('dialog[open]');
    await expect(dlg).toBeVisible();
    await page.waitForTimeout(400);
    const b = await dlg.boundingBox();
    expect(b!.x).toBeGreaterThanOrEqual(15.5);
    expect(w - (b!.x + b!.width)).toBeGreaterThanOrEqual(15.5);
    // Save and Cancel stay visible while the body scrolls.
    await expect(dlg.getByRole('button', { name: 'Save ticket type' })).toBeInViewport();
    await checkLayout(page, `ticket type dialog @${w}`);
    await shot(page, `staff-dialog-${tag}`, false);
    await page.keyboard.press('Escape');
    await expect(dlg).toBeHidden();
    await ctx.close();
  }
});

test('the phone back button closes an open viewer, dialog or menu before leaving the page', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto('/gallery');
  await settle(page, 800);
  await page.getByRole('button', { name: /Open photo/ }).first().click();
  await expect(page.getByRole('dialog', { name: 'Photo viewer' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('dialog', { name: 'Photo viewer' })).toBeHidden();
  expect(new URL(page.url()).pathname).toBe('/gallery');
  await page.getByRole('button', { name: 'Open menu' }).click();
  await expect(page.locator('#mobile-nav')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#mobile-nav')).toBeHidden();
  expect(new URL(page.url()).pathname).toBe('/gallery');
  // Closing with the X does not leave an extra step behind.
  await page.getByRole('button', { name: /Open photo/ }).first().click();
  await page.getByRole('button', { name: 'Close viewer' }).click();
  await page.waitForTimeout(300);
  expect(new URL(page.url()).pathname).toBe('/gallery');
  await ctx.close();
});

test('home and events page: event posters are exactly the size of the gallery photos, at every width', async ({ browser }) => {
  for (const w of WIDTHS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: heightFor(w) } });
    const page = await ctx.newPage();
    await page.goto('/');
    await settle(page, 1200);
    const r = await page.evaluate(() => {
      const box = (el: Element) => { const b = el.getBoundingClientRect(); return [Math.round(b.width * 10) / 10, Math.round(b.height * 10) / 10]; };
      return {
        events: [...document.querySelectorAll('section[aria-labelledby=upcoming] [data-card] > div:first-child')].map(box),
        gallery: [...document.querySelectorAll('section[aria-labelledby=gallery-teaser] .grid > button')].map(box),
      };
    });
    expect(r.events.length, `@${w}`).toBeGreaterThan(0);
    for (const e of r.events) expect(e, `event poster vs gallery photo @${w}`).toEqual(r.gallery[0]);
    await page.goto('/events');
    await settle(page, 1000);
    const ev = await page.evaluate(() => [...document.querySelectorAll('[data-card-grid] [data-card] > div:first-child')].map((el) => { const b = el.getBoundingClientRect(); return [Math.round(b.width * 10) / 10, Math.round(b.height * 10) / 10]; }));
    expect(ev.length, `events page @${w}`).toBeGreaterThan(0);
    for (const e of ev) expect(e, `events page card vs home card @${w}`).toEqual(r.gallery[0]);
    await ctx.close();
  }
});

test('nav bar: Home, Events, News, Gallery, About, Become a vendor, Contact; Sign in as a menu item until signed in, then Ticket history, cart, profile and Sign out', async ({ browser }) => {
  const NAV = ['Home', 'Events', 'News', 'Gallery', 'About', 'Become a vendor', 'Contact'];
  const SIGNED_IN = ['Home', 'Events', 'Ticket history', 'News', 'Gallery', 'About', 'Become a vendor', 'Contact'];
  const desk = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const d = await desk.newPage();
  await d.goto('/');
  await settle(d, 800);
  const main = d.getByRole('navigation', { name: 'Main' });
  await expect(main.getByRole('link')).toHaveText(NAV);
  await expect(main.getByRole('link', { name: 'Home', exact: true })).toHaveAttribute('aria-current', 'page');
  const banner = d.getByRole('banner');
  const signIn = banner.getByRole('link', { name: 'Sign in' });
  await expect(signIn).toBeVisible();
  await expect(banner.getByRole('link', { name: /^Cart/ })).toHaveCount(0);
  await expect(banner.getByRole('link', { name: 'Profile' })).toHaveCount(0);
  // Sign in sits on the far right of the bar.
  const sb = (await signIn.boundingBox())!;
  expect(1280 - (sb.x + sb.width)).toBeLessThan(40);
  await d.goto('/events/spring-blow-2026');
  await expect(main.getByRole('link', { name: 'Events', exact: true })).toHaveAttribute('aria-current', 'page');
  await signInPage(d, 'manager@msb.test');
  await d.goto('/');
  await settle(d, 800);
  await expect(banner.getByRole('link', { name: 'Sign in' })).toHaveCount(0);
  await expect(banner.getByRole('link', { name: /^Cart/ })).toBeVisible();
  await expect(banner.getByRole('link', { name: 'Profile' })).toBeVisible();
  await expect(main.getByRole('link')).toHaveText([...SIGNED_IN, 'Dashboard']);
  await checkLayout(d, 'header signed in @1280');
  await desk.close();
  const phone = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const p = await phone.newPage();
  await p.goto('/');
  await settle(p, 800);
  // On a phone Sign in is not in the bar: it is the last item in the menu.
  await expect(p.getByRole('banner').getByRole('link', { name: 'Sign in' })).toHaveCount(0);
  await p.getByRole('button', { name: 'Open menu' }).click();
  await expect(p.locator('#mobile-nav').getByRole('link')).toHaveText([...NAV, 'Sign in']);
  await shot(p, 'menu-phone', false);
  await phone.close();
  // Signed in on a phone: cart and profile are icons in the bar, not menu items.
  const phone2 = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const p2 = await phone2.newPage();
  await signInPage(p2, 'scanner@msb.test');
  // Open the menu only once sign-in has landed on its page (a page change closes the menu).
  await p2.waitForURL(/\/tickets$/);
  await expect(p2.getByRole('banner').getByRole('link', { name: 'Profile' })).toBeVisible();
  await p2.getByRole('button', { name: 'Open menu' }).click();
  await expect(p2.locator('#mobile-nav')).toBeVisible();
  await expect(p2.locator('#mobile-nav').getByRole('link', { name: /Cart|Profile|Sign in/ })).toHaveCount(0);
  await expect(p2.locator('#mobile-nav').getByRole('link', { name: 'Ticket history' })).toBeVisible();
  await expect(p2.getByRole('banner').getByRole('link', { name: 'Profile' })).toBeVisible();
  await checkLayout(p2, 'menu signed in @360');
  // Signed in, the menu ends with Sign out (where Sign in was); after the question it signs out and goes home.
  const out = p2.locator('#mobile-nav').getByRole('button', { name: 'Sign out' });
  await expect(out).toBeVisible();
  await p2.screenshot({ path: 'test-results/menu-signout-360.png' });
  // It asks first: Cancel keeps you signed in, Sign out signs out.
  await out.click();
  const ask = p2.locator('dialog[open]');
  await expect(ask.getByRole('heading', { name: 'Sign out?' })).toBeVisible();
  await p2.screenshot({ path: 'test-results/signout-question-360.png' });
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(p2.getByRole('banner').getByRole('link', { name: 'Profile' })).toBeVisible();
  await p2.getByRole('button', { name: 'Open menu' }).click();
  await out.click();
  await ask.getByRole('button', { name: 'Sign out' }).click();
  await expect(p2).toHaveURL(/\/$/);
  await expect(p2.getByRole('banner').getByRole('link', { name: 'Profile' })).toHaveCount(0);
  await p2.getByRole('button', { name: 'Open menu' }).click();
  await expect(p2.locator('#mobile-nav').getByRole('link').last()).toHaveText('Sign in');
  await phone2.close();
});

async function signInPage(page: import('@playwright/test').Page, email: string) {
  await signIn(page, email, undefined, '/tickets');
}

test('cart and profile icons turn lime on their own pages, on a touch phone as well as with a mouse', async ({ browser }) => {
  const LIME = 'rgb(163, 230, 53)';
  const WHITE = 'rgb(255, 255, 255)';
  // The touch phone has no hover, which is where the lime once went missing (the rule sat with the mouse-only styles).
  for (const touch of [true, false]) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: touch, isMobile: touch });
    const page = await ctx.newPage();
    await signIn(page, 'admin@msb.test', undefined, '/cart');
    expect(await page.evaluate(() => matchMedia('(hover: hover)').matches), `hover @touch=${touch}`).toBe(!touch);
    const bar = page.getByRole('banner');
    const cart = bar.getByRole('link', { name: /^Cart/ });
    const profile = bar.getByRole('link', { name: 'Profile' });
    await expect(cart).toHaveAttribute('aria-current', 'page');
    await expect(cart).toHaveCSS('color', LIME);
    await expect(profile).toHaveCSS('color', WHITE);
    if (touch) await profile.tap(); else await profile.click();
    await page.waitForURL((u) => u.pathname === '/profile');
    await expect(profile).toHaveAttribute('aria-current', 'page');
    await expect(profile).toHaveCSS('color', LIME);
    await expect(cart).toHaveCSS('color', WHITE);
    // No background behind the lit icon, only the lime lines.
    await page.mouse.move(0, 400);
    await expect(profile).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await page.goto('/');
    await expect(bar.getByRole('link', { name: 'Profile' })).toHaveCSS('color', WHITE);
    await expect(bar.getByRole('link', { name: /^Cart/ })).toHaveCSS('color', WHITE);
    await ctx.close();
  }
});

test('every page uses the full page width on a computer, like the dashboard (no narrow centred column)', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  // Each page's content area (.wrap) must be the full page width, and its text must not stop at a narrow measure.
  const check = async (path: string, name: string) => {
    await page.goto(path);
    await settle(page, 900);
    const r = await page.evaluate(() => {
      const wraps = [...document.querySelectorAll<HTMLElement>('main .wrap, main .wrap-read')].filter((e) => e.offsetParent !== null);
      const narrow = wraps.filter((e) => e.getBoundingClientRect().width < window.innerWidth - 1).map((e) => `${e.className} ${Math.round(e.getBoundingClientRect().width)}px`);
      const limited = [...document.querySelectorAll<HTMLElement>('main p, main h1, main h2, main ul, main form, main section, main article')]
        .filter((e) => e.offsetParent !== null && !e.closest('dialog, [role=dialog], .band, [data-news-card], [data-card], .frame'))
        .filter((e) => { const m = getComputedStyle(e).maxWidth; return m !== 'none' && parseFloat(m) < 900; })
        .map((e) => `${e.tagName.toLowerCase()}.${e.className.split(' ').slice(0, 3).join('.')} max ${getComputedStyle(e).maxWidth}`);
      return { count: wraps.length, narrow, limited };
    });
    expect(r.count, `${name}: has a page container`).toBeGreaterThan(0);
    expect(r.narrow, `${name}: content area narrower than the page`).toEqual([]);
    expect(r.limited, `${name}: text held to a narrow column`).toEqual([]);
  };
  for (const [path, name] of PUBLIC) if (name !== 'sign-in' && name !== 'sign-up') await check(path, name);
  await page.goto('/news');
  await settle(page, 900);
  const post = page.locator('[data-news-card]').first();
  if (await post.count()) { await post.click(); await page.waitForURL(/\/news\/.+/); await check(page.url().replace(/^https?:\/\/[^/]+/, ''), 'news post'); }
  await signIn(page, 'super@msb.test', undefined, '/tickets');
  for (const [path, name] of [['/tickets', 'ticket history'], ['/profile', 'profile'], ['/cart', 'cart']] as const) await check(path, name);
  await ctx.close();
});
