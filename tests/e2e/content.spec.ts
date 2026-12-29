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

test('gallery: staff add several photos at once under a season and event, describe and reorder them; visitors see them by season', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  const event = `Upload test ${stamp}`;
  await signIn(page, 'manager@msb.test', undefined, '/dashboard/gallery');
  await page.goto('/dashboard/gallery');
  await page.locator('#up-season').selectOption('2026');
  await page.locator('#up-event').fill(event);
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
  // Move it after the other photo of the same event.
  await album.locator('li').first().getByRole('button', { name: 'Move later' }).click();
  await expect(album.locator('li').nth(1).locator('img')).toHaveAttribute('alt', 'Lime and green stripes with a white circle');
  await expect(album.locator('li').first().getByRole('button', { name: 'Move earlier' })).toBeDisabled();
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

test('news: staff write a draft, publish it with a photo, and it shows on the News page and the home page', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  await signIn(page, 'manager@msb.test', undefined, '/dashboard/news');
  await page.goto('/dashboard/news');
  await page.getByRole('button', { name: 'New post' }).click();
  const dlg = page.locator('dialog[open]');
  await dlg.getByLabel('Title').fill(`Test Night line-up ${stamp}`);
  await dlg.getByLabel('Summary (shown on the card)').fill('The full line-up for the demo night is out.');
  await dlg.getByLabel('Post').fill('First paragraph of the post.\n\nSecond paragraph, with the set times.');
  await dlg.locator('input[type=file]').setInputFiles(PHOTO);
  await expect(dlg.getByLabel('What is in the photo')).toBeVisible({ timeout: 15000 });
  await dlg.getByLabel('What is in the photo').fill('Stripes and a circle');
  await dlg.getByLabel('Link to an event (optional)').selectOption('demo-test-night-2026');
  await checkA11y(page, 'news editor');
  await dlg.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Saved as a draft. Only staff can see it.')).toBeVisible();

  // A draft is not public.
  const visitor = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const v = await visitor.newPage();
  await v.goto('/news');
  await settle(v, 1200);
  await expect(v.getByText(`Test Night line-up ${stamp}`)).toHaveCount(0);

  await page.locator('li', { hasText: `Test Night line-up ${stamp}` }).getByRole('button', { name: /^Edit/ }).click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText('Published on the News page.')).toBeVisible();
  await checkLayout(page, 'news admin @1280');
  await shot(page, 'dashboard-news', false);

  await v.reload();
  await settle(v, 1500);
  await v.getByRole('link', { name: new RegExp(`Test Night line-up ${stamp}`) }).click();
  await expect(v.getByRole('heading', { level: 1, name: `Test Night line-up ${stamp}` })).toBeVisible();
  await expect(v.getByText('Second paragraph, with the set times.')).toBeVisible();
  await expect(v.getByRole('link', { name: /See Test Night/ })).toBeVisible();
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
