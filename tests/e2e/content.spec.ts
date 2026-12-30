import { test, expect } from '@playwright/test';
import { checkA11y, checkLayout, settle, shot, signIn, watchErrors } from './helpers';

const stamp = Date.now();
const PHOTO = 'tests/e2e/fixtures/photo.png';

test.describe.configure({ mode: 'serial' });

test('contact form: a visitor sends a message, staff read it and mark it handled', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  await page.goto('/contact');
  await settle(page, 800);
  // Empty form: errors in words, focus on the first one.
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Enter your name.')).toBeVisible();
  await expect(page.getByLabel('Your name')).toBeFocused();
  await page.getByLabel('Your name').fill('Palesa Test');
  await page.getByLabel('Email').fill(`palesa${stamp}@example.com`);
  await page.getByLabel('About').selectOption('vendors');
  await page.getByLabel('Message', { exact: true }).fill(`Do you still have stall space for Summer Blow? (${stamp})`);
  await checkLayout(page, 'contact filled @390');
  await checkA11y(page, 'contact');
  await page.waitForTimeout(3200); // the form ignores anything sent within 3 seconds of opening (bots)
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByRole('heading', { name: /Message sent/ })).toBeVisible();
  await shot(page, 'contact-sent-phone', false);
  expect(errors).toEqual([]);
  await ctx.close();

  const staff = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const sp = await staff.newPage();
  await signIn(sp, 'manager@msb.test', undefined, '/dashboard/messages');
  await sp.goto('/dashboard/messages');
  const card = sp.locator('li', { hasText: `(${stamp})` });
  await expect(card).toBeVisible();
  await expect(card.getByText('Vendors and stalls')).toBeVisible();
  await expect(card.getByRole('link', { name: 'Reply by email' })).toHaveAttribute('href', /^mailto:palesa/);
  await card.getByRole('button', { name: 'Mark as handled' }).click();
  await expect(sp.getByText('Marked as handled.')).toBeVisible();
  await checkLayout(sp, 'messages @1280');
  await checkA11y(sp, 'messages');
  await shot(sp, 'dashboard-messages', false);
  await staff.close();
});

test('site content: an admin sets the notice, contact details and company details; the site shows them', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await signIn(page, 'admin@msb.test', undefined, '/dashboard/content');
  await page.goto('/dashboard/content');
  await settle(page, 1000);
  await page.getByLabel('Show the notice').check();
  await page.getByLabel('Notice', { exact: true }).fill('Test Night tickets are on sale now');
  await page.getByLabel('Link (optional)').fill('/events/demo-test-night-2026');
  await page.getByLabel('Link text').fill('Get tickets');
  await page.getByLabel('Email', { exact: true }).fill('hello@msb-test.co.za');
  await page.getByLabel('Registered name').fill('MSB Events Test (Pty) Ltd');
  // A bad link is refused in words.
  await page.getByLabel('Instagram').fill('instagram.com/msb');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Use the full https:// link.')).toBeVisible();
  await page.getByLabel('Instagram').fill('https://www.instagram.com/msbevents');
  await checkLayout(page, 'site content @1280');
  await checkA11y(page, 'site content');
  await shot(page, 'dashboard-site-content');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Saved. The site shows it straight away.')).toBeVisible();

  const visitor = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const v = await visitor.newPage();
  await v.goto('/');
  await settle(v, 1200);
  const notice = v.getByRole('region', { name: 'Notice' });
  await expect(notice).toContainText('Test Night tickets are on sale now');
  await expect(notice.getByRole('link', { name: 'Get tickets' })).toHaveAttribute('href', '/events/demo-test-night-2026');
  await expect(v.getByRole('contentinfo').getByRole('link', { name: 'hello@msb-test.co.za' })).toBeVisible();
  await expect(v.getByRole('contentinfo').getByRole('link', { name: 'Instagram' })).toHaveAttribute('href', 'https://www.instagram.com/msbevents');
  await checkLayout(v, 'home with notice @390');
  await v.goto('/terms');
  await settle(v, 800);
  await expect(v.getByText(/MSB Events Test \(Pty\) Ltd/)).toBeVisible();
  await expect(v.locator('article').getByText(/hello@msb-test.co.za/)).toBeVisible();
  await visitor.close();

  // Switch the notice off again so other tests see the usual pages.
  await page.getByLabel('Show the notice').uncheck();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Saved. The site shows it straight away.')).toBeVisible();
  await ctx.close();
});

test('gallery: staff add several photos at once under a season and event, describe, drag to reorder and refile them; visitors see them by season', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  const event = `Upload test ${stamp}`;
  await signIn(page, 'manager@msb.test', undefined, '/dashboard/gallery');
  await page.goto('/dashboard/gallery');
  await page.locator('#up-season').selectOption('2026');
  // The event is a real drop-down: MSB's events are offered, and "New name…" lets staff type another.
  await expect(page.locator('#up-event option', { hasText: /demo event/ }).first()).toBeAttached();
  await page.locator('#up-event').selectOption('__new__');
  await page.getByLabel('New event name').fill(event);
  await page.getByLabel('New event name').press('Enter');
  await expect(page.locator('#up-event')).toHaveValue(event);
  // Without Cloudinary the photos are shrunk and kept in the site's database.
  await page.getByLabel('Photos to add').setInputFiles([PHOTO, PHOTO]);
  await expect(page.getByText(`Added 2 photos to ${event} 2026. You can add what is in each photo below (optional).`)).toBeVisible({ timeout: 20000 });
  const album = page.locator('div.space-y-3', { has: page.locator('p.eyebrow', { hasText: event }) });
  await expect(album.locator('li')).toHaveCount(2);
  const first = album.locator('li').first();
  await expect(first.getByLabel('What is in the photo (optional)')).toHaveValue(`Photo from ${event} 2026`);
  await first.getByLabel('What is in the photo (optional)').fill('Lime and green stripes with a white circle');
  await first.getByLabel('What is in the photo (optional)').blur();
  await expect(page.getByText('Saved.').first()).toBeVisible();
  await expect(album.locator('li').first().locator('img')).toHaveAttribute('alt', 'Lime and green stripes with a white circle');
  // Drag it after the other photo of the same event with the mouse.
  const from = await album.locator('li').first().locator('.frame').boundingBox();
  const to = await album.locator('li').nth(1).locator('.frame').boundingBox();
  await page.mouse.move(from!.x + from!.width / 2, from!.y + from!.height / 2);
  await page.mouse.down();
  await page.mouse.move(from!.x + from!.width / 2 + 20, from!.y + from!.height / 2, { steps: 4 });
  await page.mouse.move(to!.x + to!.width / 2 + 10, to!.y + to!.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect(album.locator('li').nth(1).locator('img')).toHaveAttribute('alt', 'Lime and green stripes with a white circle');
  // And back again with the keyboard on the handle: Space, arrow, Space.
  await album.locator('li').nth(1).getByRole('button', { name: /Drag to move photo 2 of 2/ }).focus();
  await page.keyboard.press('Space');
  await page.waitForTimeout(250);
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(400);
  await page.keyboard.press('Space');
  await expect(album.locator('li').first().locator('img')).toHaveAttribute('alt', 'Lime and green stripes with a white circle');
  await page.mouse.move(from!.x + from!.width / 2 + 10, from!.y + from!.height / 2);
  await page.mouse.down();
  await page.mouse.move(from!.x + from!.width / 2 + 30, from!.y + from!.height / 2, { steps: 4 });
  await page.mouse.move(to!.x + to!.width / 2 + 10, to!.y + to!.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect(album.locator('li').nth(1).locator('img')).toHaveAttribute('alt', 'Lime and green stripes with a white circle');
  // Refile the other photo under the general set from its own drop-down; the event keeps one photo.
  await album.locator('li').first().getByLabel('Event').selectOption('MSB events');
  await expect(album.locator('li')).toHaveCount(1);
  // Visitors: the 2026 season holds the event, and the photo comes from the database.
  await page.goto('/gallery');
  await settle(page, 1500);
  const season = page.locator('section[aria-labelledby="season-2026"]');
  const album2 = season.getByRole('region', { name: event });
  await expect(album2.getByRole('heading', { name: event, level: 3 })).toBeVisible();
  const img = album2.getByRole('button', { name: 'Open photo: Lime and green stripes with a white circle' }).locator('img');
  await expect(img).toHaveAttribute('src', /^data:image\/(webp|jpeg);base64,/);
  // The season buttons show one season at a time.
  await page.getByRole('group', { name: 'Season' }).getByRole('button', { name: '2025' }).click();
  await expect(season).toBeHidden();
  await expect(page.locator('section[aria-labelledby="season-2025"]')).toBeVisible();
  await page.getByRole('group', { name: 'Season' }).getByRole('button', { name: 'All seasons' }).click();
  await expect(season).toBeVisible();
  expect(errors).toEqual([]);
  await ctx.close();
});

test('gallery dashboard: real event drop-down, touch drag on a phone, no sideways scroll at 1280/390/360', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, hasTouch: true });
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  await signIn(page, 'manager@msb.test', undefined, '/dashboard/gallery');
  await page.goto('/dashboard/gallery');
  await page.locator('#up-season').selectOption('2026');
  // Pick one of MSB's own events from the drop-down (no typing).
  const option = page.locator('#up-event optgroup[label="2026 events"] option').first();
  const name = (await option.getAttribute('value'))!;
  await page.locator('#up-event').selectOption(name);
  await page.getByLabel('Photos to add').setInputFiles([PHOTO, PHOTO, PHOTO]);
  await expect(page.getByText(new RegExp(`Added 3 photos to ${name.replace(/[()]/g, '\\$&')} 2026`))).toBeVisible({ timeout: 20000 });
  const album = page.locator('div.space-y-3', { has: page.locator('p.eyebrow', { hasText: name }) });
  const count = await album.locator('li').count();
  // Latest uploads first: this event is now the first in the 2026 season.
  await expect(page.locator('section[aria-labelledby="season-2026"] p.eyebrow').first()).toContainText(name);
  await album.locator('li').first().getByLabel('What is in the photo (optional)').fill(`Touch drag ${stamp}`);
  await album.locator('li').first().getByLabel('What is in the photo (optional)').blur();
  await expect(album.locator('li').first().locator('img')).toHaveAttribute('alt', `Touch drag ${stamp}`);
  await album.scrollIntoViewIfNeeded();
  await shot(page, 'dashboard-gallery-desktop', false);
  await checkLayout(page, 'dashboard gallery 1280');
  await checkA11y(page, 'dashboard gallery');

  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 844 });
    await settle(page, 300);
    await checkLayout(page, `dashboard gallery ${width}`);
  }
  await page.locator('#up-event').scrollIntoViewIfNeeded();
  await shot(page, 'dashboard-gallery-phone', false);

  // On a phone: press and hold the first photo, then drag it down onto the second.
  const first = album.locator('li').first().locator('.frame');
  await album.locator('li').first().evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await page.waitForTimeout(200);
  const a = (await first.boundingBox())!;
  const card = (await album.locator('li').first().boundingBox())!;
  const cdp = await ctx.newCDPSession(page);
  const point = (x: number, y: number) => [{ x: Math.round(x), y: Math.round(y), id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(a.x + a.width / 2, a.y + a.height / 2) });
  await page.waitForTimeout(400);
  const steps = 14;
  for (let i = 1; i <= steps; i++) {
    const y = Math.min(a.y + a.height / 2 + card.height * 0.8 * (i / steps), 830);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(a.x + a.width / 2, y) });
    await page.waitForTimeout(30);
  }
  await page.waitForTimeout(250);
  await shot(page, 'dashboard-gallery-drag-phone', false);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(album.locator('li').nth(1).locator('img')).toHaveAttribute('alt', `Touch drag ${stamp}`);
  await expect(album.locator('li')).toHaveCount(count);
  await shot(page, 'dashboard-gallery-360', false);

  // Select several photos and delete them together.
  await page.getByRole('button', { name: 'Select photos' }).click();
  await expect(page.getByRole('region', { name: 'Selected photos' })).toContainText('Tap photos to select them');
  await album.locator('li').nth(0).locator('.frame').click();
  await expect(album.getByLabel(/Select photo 1 of/)).toBeChecked();
  await album.locator('li').nth(1).locator('label:has(input[type=checkbox])').click();
  await expect(album.getByLabel(/Select photo 2 of/)).toBeChecked();
  await expect(page.getByRole('region', { name: 'Selected photos' })).toContainText('2 selected');
  await album.locator('li').nth(0).scrollIntoViewIfNeeded();
  await checkLayout(page, 'dashboard gallery selecting 360');
  await shot(page, 'dashboard-gallery-select-phone', false);
  await page.getByRole('region', { name: 'Selected photos' }).getByRole('button', { name: 'Delete 2' }).click();
  await page.getByRole('button', { name: 'Delete 2 photos' }).click();
  await expect(page.getByText('Deleted 2 photos.')).toBeVisible();
  await expect(album.locator('li')).toHaveCount(count - 2);
  await expect(page.getByRole('button', { name: 'Select photos' })).toBeVisible();
  // "Select all" ticks every photo in an event; "Unselect all" clears them again.
  await page.getByRole('button', { name: 'Select photos' }).click();
  await page.getByRole('button', { name: new RegExp(`^Select all photos in ${name.replace(/[()]/g, '\\$&')}`) }).click();
  await expect(page.getByRole('region', { name: 'Selected photos' })).toContainText(`${count - 2} selected`);
  await page.getByRole('button', { name: new RegExp(`^Unselect all photos in`) }).first().click();
  await expect(page.getByRole('region', { name: 'Selected photos' })).toContainText('Tap photos to select them');
  await page.getByRole('button', { name: 'Done' }).click();
  expect(errors).toEqual([]);
  await ctx.close();
});

test('news: staff write a draft, publish it with a photo, and it shows on the News page and the home page', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  await signIn(page, 'manager@msb.test', undefined, '/dashboard/news');
  await page.goto('/dashboard/news');
  await page.getByRole('link', { name: 'New post' }).click();
  await expect(page).toHaveURL(/\/dashboard\/news\/new$/);
  await expect(page.getByRole('heading', { name: 'New post' })).toBeVisible();
  await expect(page.locator('dialog[open]'), 'the editor is a page, like New event, not a dialog').toHaveCount(0);
  const dlg = page.locator('main');
  await dlg.getByLabel('Title').fill(`Test Night line-up ${stamp}`);
  await dlg.getByLabel('Summary (shown on the card)').fill('The full line-up for the demo night is out.');
  await dlg.getByLabel('Post').fill('First paragraph of the post.\n\nSecond paragraph, with the set times.');
  await dlg.locator('input[type=file]').setInputFiles(PHOTO);
  await expect(dlg.getByLabel('What is in the photo')).toBeVisible({ timeout: 15000 });
  await dlg.getByLabel('What is in the photo').fill('Stripes and a circle');
  await dlg.getByLabel('Link to an event (optional)').selectOption('demo-test-night-2026');
  await checkA11y(page, 'news editor');
  // The editor's panels fill the width the way Site content's do, and fit a phone.
  const widths = await page.evaluate(() => { const f = document.querySelector('main form')!.getBoundingClientRect().width; return [...document.querySelectorAll('main form .panel')].map((x) => Math.round(f - x.getBoundingClientRect().width)); });
  expect(widths.every((d) => d <= 1), `panels narrower than the editor by ${widths}`).toBe(true);
  await checkLayout(page, 'news editor @1280');
  await shot(page, 'dashboard-news-editor', false);
  for (const w of [390, 360]) { await page.setViewportSize({ width: w, height: 844 }); await page.waitForTimeout(300); await checkLayout(page, `news editor @${w}`); }
  await shot(page, 'dashboard-news-editor-phone', false);
  await page.setViewportSize({ width: 1280, height: 900 });
  await dlg.getByRole('button', { name: 'Save draft' }).click();
  await expect(page).toHaveURL(/\/dashboard\/news$/);
  await expect(page.getByText('Saved as a draft. Only staff can see it.')).toBeVisible();

  // A draft is not public.
  const visitor = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const v = await visitor.newPage();
  await v.goto('/news');
  await settle(v, 1200);
  await expect(v.getByText(`Test Night line-up ${stamp}`)).toHaveCount(0);

  await page.locator('li', { hasText: `Test Night line-up ${stamp}` }).getByRole('link', { name: /^Edit/ }).click();
  await expect(page.getByRole('heading', { name: 'Edit post' })).toBeVisible();
  await expect(page.getByLabel('Title')).toHaveValue(`Test Night line-up ${stamp}`);
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText('Published on the News page.')).toBeVisible();
  await checkLayout(page, 'news admin @1280');
  await shot(page, 'dashboard-news', false);

  await v.reload();
  await settle(v, 1500);
  await v.getByRole('link', { name: new RegExp(`Test Night line-up ${stamp}`) }).click();
  await expect(v.getByRole('heading', { level: 1, name: `Test Night line-up ${stamp}` })).toBeVisible();
  await expect(v.getByText('Second paragraph, with the set times.')).toBeVisible();
  // Laid out like its card: headline on the photo with the date pill; the linked event as a small card with Get tickets.
  await expect(v.locator('[data-post-header]').getByRole('heading', { level: 1 })).toBeVisible();
  await expect(v.locator('[data-post-header] .pill')).toBeVisible();
  await expect(v.locator('[data-post-event]')).toContainText('Test Night');
  await expect(v.getByRole('region', { name: 'Share this post' }).getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('href', /wa\.me/);
  await v.getByRole('button', { name: 'Show the whole photo' }).click();
  await expect(v.getByRole('dialog')).toBeVisible();
  await v.keyboard.press('Escape');
  await expect(v.getByRole('dialog')).toHaveCount(0);
  await checkLayout(v, 'news post @390');
  await checkA11y(v, 'news post');
  await shot(v, 'news-post-phone');
  await v.goto('/');
  await settle(v, 1500);
  await expect(v.getByRole('heading', { name: /Latest news/i })).toBeVisible();
  await visitor.close();
  expect(errors).toEqual([]);
  await ctx.close();
});

test('dashboard overview and site errors', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await signIn(page, 'super@msb.test', undefined, '/dashboard');
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/dashboard\/overview$/);
  await expect(page.getByRole('heading', { name: /Needs attention/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /New messages/ })).toBeVisible();
  await checkLayout(page, 'overview @1280');
  await checkA11y(page, 'overview');
  await shot(page, 'dashboard-overview', false);
  await page.goto('/dashboard/errors');
  await page.getByRole('button', { name: 'Send a test report' }).click();
  await expect(page.getByText('Test report from the dashboard')).toBeVisible({ timeout: 10000 });
  await checkLayout(page, 'site errors @1280');
  await ctx.close();
});

test('home gallery: the latest uploads by default, or up to 4 photos an admin chooses in Site content; no expand icons', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const newest = `Newest upload ${stamp}`;
  await signIn(page, 'admin@msb.test', undefined, '/dashboard/gallery');
  await page.goto('/dashboard/gallery');
  await page.locator('#up-season').selectOption('2026');
  await page.locator('#up-event').selectOption('__new__');
  await page.getByLabel('New event name').fill(`Home pick ${stamp}`);
  await page.getByLabel('New event name').press('Enter');
  await page.getByLabel('Photos to add').setInputFiles([PHOTO]);
  await expect(page.getByText(/Added 1 photo/)).toBeVisible({ timeout: 20000 });
  const album = page.locator('div.space-y-3', { has: page.locator('p.eyebrow', { hasText: `Home pick ${stamp}` }) });
  await album.locator('li').first().getByLabel('What is in the photo (optional)').fill(newest);
  await album.locator('li').first().getByLabel('What is in the photo (optional)').blur();
  await expect(page.getByText('Saved.').first()).toBeVisible();

  // Visitors: the newest upload leads the home gallery, with no expand icons on the photos.
  const visitor = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const v = await visitor.newPage();
  await v.goto('/');
  const teaser = v.locator('section[aria-labelledby=gallery-teaser]');
  const names = () => teaser.locator('.grid > button').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  await expect.poll(async () => (await names())[0]).toBe(`Open photo: ${newest}`);
  expect(await names()).toHaveLength(4);
  await expect(teaser.locator('.zoom-hint')).toHaveCount(0);

  // Site content: choose two photos; the rest fill with the latest uploads.
  await page.goto('/dashboard/content');
  const box = page.locator('section[aria-labelledby=sc-home-gallery]');
  await box.getByRole('radio', { name: 'Choose photos' }).click();
  // Choosing happens in a pop-up that fills the page between the menu bar and the save bar.
  await expect(box.getByRole('list', { name: 'Gallery photos to choose from' })).toHaveCount(0);
  await box.getByRole('button', { name: 'Choose from gallery' }).click();
  const dlg = page.getByRole('dialog', { name: 'Choose from the gallery' });
  const choices = dlg.getByRole('list', { name: 'Gallery photos to choose from' }).getByRole('button');
  const third = (await choices.nth(2).getAttribute('aria-label'))!.replace('Add to home gallery: ', '');
  const fourth = (await choices.nth(3).getAttribute('aria-label'))!.replace('Add to home gallery: ', '');
  await choices.nth(2).click();
  await choices.nth(3).click();
  await expect(dlg.getByText('2 of 4')).toBeVisible();
  for (const [w, h] of [[1280, 900], [390, 844]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(300);
    const [d, bar] = await Promise.all([dlg.boundingBox(), page.locator('header').first().boundingBox()]);
    expect(d!.y, `picker below the menu bar @${w}`).toBeGreaterThanOrEqual(bar!.y + bar!.height);
    expect(d!.y + d!.height, `picker above the bottom bar @${w}`).toBeLessThanOrEqual(h - 72);
    expect(d!.width, `picker uses the width @${w}`).toBeGreaterThan(Math.min(w - 40, 1100));
    await checkLayout(page, `home gallery picker @${w}`);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await dlg.getByRole('button', { name: 'Done' }).click();
  await expect(box.getByText('2 of 4')).toBeVisible();
  // Chosen photos come first in the order they were tapped; swap them with the arrows.
  const order = box.getByRole('list', { name: 'Photos on the home page' });
  await expect(order.locator('[data-home-photo=chosen]')).toHaveCount(2);
  await expect(order.locator('li').nth(0).locator('img')).toHaveAttribute('alt', third);
  await box.getByRole('button', { name: 'Move photo 2 earlier' }).click();
  await expect(order.locator('li').nth(0).locator('img')).toHaveAttribute('alt', fourth);
  await expect(box.getByText('Latest upload').first()).toBeVisible();
  await checkLayout(page, 'site content home gallery @1280');
  await box.screenshot({ path: 'docs/screenshots/dashboard-home-gallery.jpg', quality: 85 });
  await box.getByRole('button', { name: 'Save home gallery' }).click();
  await expect(page.getByText('Saved. The home page shows these photos straight away.')).toBeVisible();
  await expect.poll(async () => (await names()).slice(0, 3)).toEqual([`Open photo: ${fourth}`, `Open photo: ${third}`, `Open photo: ${newest}`]);
  await checkLayout(v, 'home gallery chosen @390');

  // Back to the latest uploads.
  await box.getByRole('radio', { name: 'Latest uploads' }).click();
  await box.getByRole('button', { name: 'Save home gallery' }).click();
  await expect(page.getByText('Saved. The home page shows these photos straight away.').first()).toBeVisible();
  await expect.poll(async () => (await names())[0]).toBe(`Open photo: ${newest}`);
  await Promise.all([ctx.close(), visitor.close()]);
});

test('news: photo cards with the date top right and the headline on the photo, 9 to a page with page numbers', async ({ browser }) => {
  // Eleven published posts straight into the test database (as the server, so no sign-in needed).
  const { initializeApp, getApps } = await import('firebase-admin/app');
  const { getFirestore, Timestamp } = await import('firebase-admin/firestore');
  process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
  const admin = getApps()[0] ?? initializeApp({ projectId: 'demo-msb-events' }, 'news-pages');
  const fs = getFirestore(admin);
  const base = Date.parse('2026-12-01T10:00:00+02:00');
  for (let i = 1; i <= 11; i++) {
    await fs.doc(`news/pages-${stamp}-${i}`).set({
      title: `Paged post ${i} ${stamp}`, summary: '', body: 'Body text for the paging test.', cover: i % 2 ? '/photos/festival-djs' : '',
      coverAlt: '', eventId: '', status: 'published', publishedAt: Timestamp.fromMillis(base + i * 60_000), createdBy: 'test', updatedAt: Timestamp.now(),
    });
  }
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto('/news');
  const list = page.getByRole('list', { name: /^News, page 1 of / });
  await expect(list).toBeVisible();
  const cards = list.locator('[data-news-card]');
  await expect(cards).toHaveCount(9);
  const pager = page.getByRole('navigation', { name: 'News pages' });
  await expect(pager.getByRole('link', { name: 'Page 1' })).toHaveAttribute('aria-current', 'page');
  await expect(pager.getByRole('link', { name: 'Previous page' })).toHaveAttribute('aria-disabled', 'true');

  // The date pill sits at the top right and the headline at the foot of the card, inside the photo.
  const first = cards.filter({ hasText: `Paged post 11 ${stamp}` });
  const [card, date, title] = await Promise.all([first.boundingBox(), first.locator('.pill').boundingBox(), first.getByRole('heading').boundingBox()]);
  expect(date!.x + date!.width).toBeGreaterThan(card!.x + card!.width - 24);
  expect(date!.y).toBeLessThan(card!.y + 24);
  expect(title!.y + title!.height).toBeGreaterThan(card!.y + card!.height - 32);
  expect(title!.y + title!.height).toBeLessThanOrEqual(card!.y + card!.height);
  await checkLayout(page, 'news cards @390');
  await checkA11y(page, 'news cards');
  await page.setViewportSize({ width: 360, height: 800 });
  await checkLayout(page, 'news cards @360');
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, 'news-cards-phone');

  // Page 2 is in the address, so it can be shared and the back button returns to it.
  await pager.getByRole('link', { name: 'Page 2' }).click();
  await expect(page).toHaveURL(/\/news\?page=2$/);
  await expect(page.getByRole('list', { name: /^News, page 2 of / })).toBeVisible();
  await expect(page.getByText(`Paged post 1 ${stamp}`, { exact: true })).toBeVisible();
  await page.getByRole('link', { name: new RegExp(`Paged post 1 ${stamp}`) }).click();
  await expect(page.getByRole('heading', { level: 1, name: `Paged post 1 ${stamp}` })).toBeVisible();
  // The post: More news shows three other posts, and All news returns to page 2.
  const more = page.getByRole('region', { name: 'More news' });
  await expect(more.locator('[data-news-card]')).toHaveCount(3);
  await expect(more.getByText(`Paged post 1 ${stamp}`, { exact: true })).toHaveCount(0);
  await checkLayout(page, 'news post with more news @390');
  await checkA11y(page, 'news post with more news');
  await page.setViewportSize({ width: 360, height: 800 });
  await checkLayout(page, 'news post @360');
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, 'news-post-cards-phone');
  await page.getByRole('link', { name: 'All news' }).first().click();
  await expect(page).toHaveURL(/\/news\?page=2$/);
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL(/\/news\?page=2$/);
  await expect(page.getByText(`Paged post 1 ${stamp}`, { exact: true })).toBeVisible();
  await page.getByRole('navigation', { name: 'News pages' }).getByRole('link', { name: 'Previous page' }).click();
  await expect(page).toHaveURL(/\/news$/);

  // A page number past the end shows the last page.
  await page.goto('/news?page=99');
  await expect(page.getByRole('navigation', { name: 'News pages' }).getByRole('link', { name: /^Page \d+$/ }).last()).toHaveAttribute('aria-current', 'page');

  const desk = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  const d = await desk.newPage();
  await d.goto('/news');
  await expect(d.locator('[data-news-card]')).toHaveCount(9);
  await checkLayout(d, 'news cards @1280');
  await shot(d, 'news-cards-desktop');
  await d.getByRole('link', { name: new RegExp(`Paged post 11 ${stamp}`) }).click();
  await expect(d.getByRole('heading', { level: 1, name: `Paged post 11 ${stamp}` })).toBeVisible();
  await checkLayout(d, 'news post @1280');
  await shot(d, 'news-post-desktop');
  await d.goto('/');
  await expect(d.locator('section[aria-labelledby=news-teaser] [data-news-card]')).toHaveCount(3);

  await Promise.all([...Array.from({ length: 11 }, (_, i) => fs.doc(`news/pages-${stamp}-${i + 1}`).delete())]);
  await Promise.all([ctx.close(), desk.close()]);
});

test('home slideshow editor: two rows of four numbered places, reorder and remove, upload from the device or choose from the gallery', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await signIn(page, 'admin@msb.test', undefined, '/dashboard/content');
  await page.goto('/dashboard/content');
  const box = page.locator('section[aria-labelledby=sc-slides]');
  const order = box.getByRole('list', { name: 'Slideshow order' });
  await expect(order.locator('li')).toHaveCount(8);
  const filled = order.locator('[data-slide]');
  const start = await filled.count();
  expect(start).toBeGreaterThan(1);
  await expect(box.getByText(`${start} of 8`)).toBeVisible();
  await expect(order.getByText('Empty')).toHaveCount(8 - start);
  // The long list of every gallery photo is gone from the page; it opens in a pop-up instead.
  await expect(page.getByText('Add photos from the gallery')).toHaveCount(0);

  // Move slide 2 to the front.
  const alt = (i: number) => filled.nth(i).locator('img').getAttribute('alt');
  const second = await alt(1);
  await box.getByRole('button', { name: 'Move slide 2 earlier' }).click();
  expect(await alt(0)).toBe(second);

  // Remove one, then add one from the gallery.
  await box.getByRole('button', { name: `Remove slide ${start}` }).click();
  await expect(filled).toHaveCount(start - 1);
  await box.getByRole('button', { name: 'Choose from gallery' }).click();
  const dlg = page.getByRole('dialog', { name: 'Choose from the gallery' });
  await expect(dlg).toBeVisible();
  await dlg.getByRole('button', { name: /^Add to slideshow/ }).first().click();
  await expect(dlg.getByText(`${start} of 8 chosen`)).toBeVisible();
  await checkLayout(page, 'slideshow gallery picker @1280');
  // The picker fills the page between the menu bar and the save bar, on a computer and a phone.
  for (const [w, h] of [[1280, 900], [390, 844]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(300);
    const [box2, bar] = await Promise.all([dlg.boundingBox(), page.locator('header').first().boundingBox()]);
    expect(box2!.y, `picker below the menu bar @${w}`).toBeGreaterThanOrEqual(bar!.y + bar!.height);
    expect(box2!.y + box2!.height, `picker above the save bar @${w}`).toBeLessThanOrEqual(h - 72);
    expect(box2!.width, `picker uses the width @${w}`).toBeGreaterThan(Math.min(w - 40, 1100));
  }
  await page.screenshot({ path: 'docs/screenshots/dashboard-slideshow-picker-phone.jpg', quality: 80 });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'docs/screenshots/dashboard-slideshow-picker-desktop.jpg', quality: 80 });
  await dlg.getByRole('button', { name: 'Done' }).click();
  await expect(filled).toHaveCount(start);

  // Upload from the device into the next empty place.
  await box.getByLabel('Upload slideshow photos from this device').setInputFiles([PHOTO]);
  await expect(filled).toHaveCount(start + 1, { timeout: 20000 });
  await expect(box.getByText(`${start + 1} of 8`)).toBeVisible();
  await checkLayout(page, 'slideshow editor @1280');
  await box.screenshot({ path: 'docs/screenshots/dashboard-slideshow-editor.jpg', quality: 85 });
  await page.setViewportSize({ width: 390, height: 844 });
  await checkLayout(page, 'slideshow editor @390');
  await page.setViewportSize({ width: 360, height: 800 });
  await checkLayout(page, 'slideshow editor @360');
  await page.setViewportSize({ width: 1280, height: 900 });

  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Saved. The site shows it straight away.')).toBeVisible();

  // The home slideshow now has the new number of photos and starts with the one moved to the front.
  const v = await ctx.newPage();
  await v.goto('/');
  const carousel = v.locator('section[aria-roledescription=carousel]');
  await expect(carousel.locator('[aria-roledescription=slide]')).toHaveCount(start + 1);
  await expect(carousel.getByRole('group', { name: `1 of ${start + 1}`, includeHidden: true }).locator('img')).toHaveAttribute('alt', second!);
  await v.close();

  // Put the original photos back for the other tests.
  await box.getByRole('button', { name: 'Use the original six photos' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Use original' }).click();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Saved. The site shows it straight away.').first()).toBeVisible();
  await ctx.close();
});
