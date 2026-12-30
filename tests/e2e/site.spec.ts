import { test, expect, chromium, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import QRCode from 'qrcode';
import { SHOTS, checkA11y, checkLayout, settle, shot, signIn, watchErrors } from './helpers';

const fan = { name: 'Lerato Test', email: `fan${Date.now()}@msb.test`, password: 'blow-2026-test' };
let ticketCode = '';
let ticketCode2 = '';
let tableCode = '';

test.describe.configure({ mode: 'serial' });

test('event line-up and gallery viewer', async ({ browser }) => {
  for (const [w, tag] of [[1280, 'desktop'], [390, 'phone']] as const) {
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await page.goto('/events/spring-blow-2026');
    await settle(page, 1000);
    await page.getByRole('tab', { name: 'Line up' }).click();
    await expect(page.getByRole('button', { name: /more$/ })).toBeVisible();
    await shot(page, `event-lineup-${tag}`, false);
    await page.goto('/events/soulful-blow-december-2026');
    await settle(page, 800);
    // Sold by Computicket: the button goes to their site until the event day, and is gone once it is over.
    if (Date.now() < Date.parse('2026-12-27T08:00:00+02:00')) await expect(page.getByRole('link', { name: 'Buy on Computicket' })).toHaveAttribute('href', /^https:\/\/www\.computicket\.com/);
    else await expect(page.getByRole('link', { name: 'Buy on Computicket' })).toHaveCount(0);
    await page.goto('/gallery');
    await settle(page, 800);
    await page.getByRole('button', { name: /Open photo/ }).first().click();
    const viewer = page.getByRole('dialog', { name: 'Photo viewer' });
    await expect(viewer).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(viewer.getByText(/^2 \/ \d+$/)).toBeVisible();
    await page.waitForTimeout(600);
    await shot(page, `gallery-viewer-${tag}`, false);
    await page.keyboard.press('Escape');
    await expect(viewer).toBeHidden();
    await ctx.close();
  }
});

async function phoneShot(page: Page, name: string, fullPage = true) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  await checkLayout(page, `${name} @390`);
  await shot(page, `${name}-phone`, fullPage);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.waitForTimeout(300);
  await checkLayout(page, `${name} @360`);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForTimeout(400);
}

test('sign up, buy general tickets and a VIP table, claim a free ticket, download a ticket', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = watchErrors(page);

  await page.goto('/account?mode=signup&next=/events/demo-test-night-2026/tickets');
  await page.getByLabel('Your name').fill(fan.name);
  await page.getByLabel('Email').fill(fan.email);
  await page.getByLabel('Password', { exact: true }).fill(fan.password);
  await page.locator('form button[type=submit]').click();
  await page.waitForURL('**/events/demo-test-night-2026/tickets');
  await settle(page, 1000);

  // Releases open in order; kids tickets are "coming soon".
  const r1 = page.locator('li', { hasText: '1st release' });
  await expect(r1.getByText('Sold out')).toBeVisible();
  await expect(page.locator('li', { hasText: '3rd release' }).getByText('Coming soon')).toBeVisible();
  await page.getByRole('button', { name: 'Add one 2nd release ticket' }).click();
  await page.getByRole('button', { name: 'Add one more 2nd release ticket' }).click();
  await page.getByRole('button', { name: 'Add one VIP table for 4 table' }).click();
  await expect(page.getByText('R3,400')).toBeVisible();
  await checkLayout(page, 'tickets @1280');
  await checkA11y(page, 'tickets');
  await page.getByRole('button', { name: 'VIP tables' }).click();
  await expect(page.getByText('Your account is ready.')).toBeHidden({ timeout: 8000 });
  await shot(page, 'tickets-vip-desktop', false);
  await phoneShot(page, 'tickets-vip', false);
  await page.getByRole('button', { name: 'All', exact: true }).click();

  await page.getByRole('link', { name: 'View cart' }).click();
  await settle(page);
  // One ticket per table: 2 general tickets + 1 VIP table = 3 tickets (the table lets 4 people in).
  await expect(page.getByText('3 tickets')).toBeVisible();
  await expect(page.getByText(/one ticket, admits 4/)).toBeVisible();
  await checkA11y(page, 'cart');
  await shot(page, 'cart-desktop');
  await phoneShot(page, 'cart');

  await page.getByRole('button', { name: 'Checkout' }).click();
  await expect(page.getByText('Details', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText(/Confirm that everyone on these tickets is 18/)).toBeVisible();
  // No guest names are asked for a VIP table (removed at the owner's request).
  await expect(page.getByRole('heading', { name: /VIP table for 4: guests/i })).toHaveCount(0);
  await expect(page.getByLabel(/^Guest \d/)).toHaveCount(0);
  await page.getByLabel('Everyone on these tickets is 18 or older.').check();
  await page.getByLabel(/I accept the/).check();
  await checkLayout(page, 'checkout details @1280');
  await shot(page, 'checkout-desktop');
  await page.setViewportSize({ width: 360, height: 740 });
  await page.waitForTimeout(400);
  await checkLayout(page, 'checkout details @360');
  await shot(page, 'checkout-360');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await shot(page, 'checkout-phone');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('No payment is taken.')).toBeVisible();
  await shot(page, 'checkout-pay-desktop', false);
  await page.getByRole('button', { name: 'Confirm and get tickets' }).click();
  await expect(page.getByRole('heading', { name: /Your tickets are ready/ })).toBeVisible();
  await expect(page.getByText('3 tickets were added')).toBeVisible();

  // Free activation ticket: same flow, R0, still a QR code.
  await page.goto('/events/demo-test-activation-2026');
  await page.getByRole('link', { name: 'Get free tickets' }).click();
  await page.getByRole('button', { name: 'Add one Free ticket ticket' }).click();
  await page.getByRole('link', { name: 'View cart' }).click();
  await page.getByRole('button', { name: 'Checkout' }).click();
  await page.getByLabel('Everyone on these tickets is 18 or older.').check();
  await page.getByLabel(/I accept the/).check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Get my free tickets' }).click();
  await expect(page.getByText('1 ticket was added')).toBeVisible();

  await page.getByRole('link', { name: 'View my tickets' }).click();
  await settle(page, 1500);
  const cards = page.locator('main ul li button[aria-label^="Open ticket"]');
  await expect(cards).toHaveCount(4);
  await expect(cards.first()).toContainText('Test Activation'); // newest first
  // Every card shows an arrow, so people see it opens.
  await expect(cards.locator('[data-open-arrow]')).toHaveCount(4);
  // Manage the history: Upcoming / Past / All with counts, and a search.
  const tabs = page.getByRole('group', { name: 'Show tickets' });
  await expect(tabs.getByRole('button', { name: 'Upcoming (4)' })).toHaveAttribute('aria-pressed', 'true');
  await tabs.getByRole('button', { name: 'Past (0)' }).click();
  await expect(cards).toHaveCount(0);
  await expect(page.getByText('No past tickets yet.')).toBeVisible();
  await tabs.getByRole('button', { name: 'All (4)' }).click();
  await expect(cards).toHaveCount(4);
  await page.getByLabel('Search your tickets').fill('activation');
  await expect(cards).toHaveCount(1);
  await page.getByLabel('Search your tickets').fill('nothing like this');
  await expect(page.getByText('No tickets match that search.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(cards).toHaveCount(4);
  await tabs.getByRole('button', { name: /^Upcoming/ }).click();
  await page.waitForTimeout(400); // let the chip finish changing colour before the contrast check
  await checkLayout(page, 'ticket history tools @1280');
  await checkA11y(page, 'my tickets');
  await shot(page, 'my-tickets-desktop');
  await phoneShot(page, 'my-tickets');

  // The table is ONE ticket that admits 4, with no guest names on it and nothing to add them with.
  await expect(page.locator('main ul li button', { hasText: 'Admits 4' })).toHaveCount(1);
  await page.locator('main ul li button', { hasText: 'Admits 4' }).click();
  const seat = page.locator('dialog[open]');
  await expect(seat.getByText('Guests', { exact: true })).toHaveCount(0);
  await expect(seat.getByRole('button', { name: /names/ })).toHaveCount(0);
  await expect(seat.getByText('4 people', { exact: true })).toBeVisible();
  tableCode = (await seat.locator('dd.font-mono').textContent())!.trim();
  // The ticket opens as a compact card, not a full-screen sheet.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  const tb = (await seat.boundingBox())!;
  expect(tb.height, 'ticket dialog height on a 390x844 phone').toBeLessThan(700);
  expect(tb.x).toBeGreaterThanOrEqual(15.5);
  await shot(page, 'ticket-open-phone', false);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForTimeout(300);
  // The table's PDF: one ticket, ADMIT FOUR, with no guest list.
  const [tablePdf] = await Promise.all([page.waitForEvent('download'), seat.getByRole('button', { name: /Download PDF/ }).click()]);
  mkdirSync('test-results', { recursive: true });
  await tablePdf.saveAs('test-results/ticket-table.pdf');
  await seat.getByRole('button', { name: 'Close' }).click();

  // Open a general ticket, read its code, download the PDF.
  await page.locator('main ul li button', { hasText: '2nd release' }).first().click();
  const modal = page.locator('dialog[open]');
  await expect(modal).toBeVisible();
  ticketCode = (await modal.locator('dd.font-mono').textContent())!.trim();
  expect(ticketCode).toMatch(/_\d+$/);
  await page.waitForTimeout(500);
  await shot(page, 'ticket-open-desktop', false);
  // Ticket list: the poster shows whole at its own shape, with no grey box or padding around it.
  // (The test events have no poster, so give this ticket a real 4:5-ish one, as the server would copy from the event.)
  {
    const { initializeApp, getApps } = await import('firebase-admin/app');
    const { getFirestore } = await import('firebase-admin/firestore');
    process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
    const admin = getApps().find((a) => a.name === 'ticket-poster') ?? initializeApp({ projectId: 'demo-msb-events' }, 'ticket-poster');
    await getFirestore(admin).doc(`tickets/${ticketCode}`).update({ poster: '/posters/calendar-2026' });
  }
  const poster = page.locator('main [data-ticket-poster] img').first();
  await expect(poster).toBeVisible();
  const fitted = await poster.evaluate((img: HTMLImageElement) => {
    const r = img.getBoundingClientRect(), box = img.parentElement!.parentElement!.getBoundingClientRect();
    return { ratio: Math.abs(r.width / r.height - img.naturalWidth / img.naturalHeight), w: Math.abs(r.width - box.width), h: Math.abs(r.height - box.height), bg: getComputedStyle(img.parentElement!.parentElement!).backgroundColor };
  });
  expect(fitted.ratio, 'poster keeps its own shape').toBeLessThan(0.02);
  expect(fitted.w + fitted.h, 'poster fills its place edge to edge').toBeLessThan(2);
  expect(fitted.bg, 'no grey box behind the poster').toBe('rgba(0, 0, 0, 0)');
  // The ticket stub: dark top with the event, the code under the QR, the date as "When", no name editing.
  await expect(modal.locator('[data-ticket-stub]')).toContainText('MSB Test Night');
  await expect(modal.getByText('When', { exact: true })).toBeVisible();
  await expect(modal.getByRole('button', { name: 'Change name' })).toHaveCount(0);
  expect(await modal.evaluate((d) => getComputedStyle(d).getPropertyValue('--notch-y')), 'notches sit at the foot of the dark top').toMatch(/^\d+px$/);
  // The opened ticket is a small card just under the menu bar that fits a phone screen without scrolling.
  for (const [w, h] of [[1280, 900], [390, 844], [360, 640]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(300);
    const [box, bar] = await Promise.all([modal.boundingBox(), page.locator('header').first().boundingBox()]);
    expect(box!.y, `ticket below the menu bar @${w}`).toBeGreaterThanOrEqual(bar!.y + bar!.height);
    expect(box!.y - (bar!.y + bar!.height), `ticket starts just under the menu bar @${w}`).toBeLessThan(24);
    expect(box!.width, `ticket card is narrow @${w}`).toBeLessThanOrEqual(370);
    if (h >= 844) expect(await modal.locator('.dialog-body').evaluate((el) => el.scrollHeight <= el.clientHeight + 1), `ticket fits without scrolling @${w}`).toBe(true);
    await checkLayout(page, `ticket card @${w}`);
    if (w === 390) await page.screenshot({ path: 'docs/screenshots/ticket-open-phone.jpg', quality: 82 });
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  const [download] = await Promise.all([page.waitForEvent('download'), modal.getByRole('button', { name: /Download PDF/ }).click()]);
  mkdirSync('test-results', { recursive: true });
  await download.saveAs('test-results/ticket.pdf');
  await modal.getByRole('button', { name: 'Close' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('main [data-ticket-poster]').first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'docs/screenshots/tickets-list-phone.jpg', quality: 82 });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator('main ul li button', { hasText: '2nd release' }).nth(1).click();
  ticketCode2 = (await page.locator('dialog[open]').locator('dd.font-mono').textContent())!.trim();
  expect(ticketCode2).not.toBe(ticketCode);
  await page.locator('dialog[open]').getByRole('button', { name: 'Close' }).click();
  execFileSync('pdftoppm', ['-png', '-r', '150', '-singlefile', 'test-results/ticket.pdf', `${SHOTS}/pdf-ticket`]);
  execFileSync('pdftoppm', ['-png', '-r', '150', '-singlefile', 'test-results/ticket-table.pdf', `${SHOTS}/pdf-ticket-table`]);
  // A table's ticket names how many it admits.
  expect(execFileSync('pdftotext', ['test-results/ticket-table.pdf', '-']).toString()).toMatch(/ADMIT FOUR/);
  expect(execFileSync('pdftotext', ['test-results/ticket-table.pdf', '-']).toString()).not.toMatch(/GUESTS/);
  expect(errors).toEqual([]);
  await ctx.close();
});

test('door scanner: admit with the camera, refuse the second scan, one camera only', async () => {
  test.skip(!ticketCode, 'needs the ticket from the purchase test');
  mkdirSync('test-results', { recursive: true });
  for (const [w, h, tag] of [[390, 844, 'phone'], [1280, 900, 'desktop']] as const) {
    const code = tag === 'phone' ? ticketCode : ticketCode2;
    writeFileSync(`test-results/qr-${tag}.png`, await QRCode.toBuffer(`MSB1:${code}`, { width: 360, margin: 3 }));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-loop', '1', '-i', `test-results/qr-${tag}.png`, '-t', '4', '-r', '15', '-vf', 'scale=360:360,pad=640:480:(ow-iw)/2:(oh-ih)/2:white,format=yuv420p', `test-results/qr-${tag}.y4m`]);
    const browser = await chromium.launch({
      executablePath: process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium',
      args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=test-results/qr-${tag}.y4m`],
    });
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, permissions: ['camera'] });
    await ctx.addInitScript(() => {
      const live: MediaStreamTrack[] = [];
      (window as unknown as { __liveTracks: () => number }).__liveTracks = () => live.filter((t) => t.readyState === 'live').length;
      const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async (c) => { const s = await orig(c); live.push(...s.getTracks()); return s; };
    });
    const page = await ctx.newPage();
    const errors = watchErrors(page);
    await signIn(page, 'scanner@msb.test', undefined, '/scan');
    await page.goto('/scan');
    await page.getByLabel('Event').selectOption('demo-test-night-2026');
    await page.waitForTimeout(800);
    await expect(page.getByLabel('Event'), 'the chosen event stays chosen after the list loads').toHaveValue('demo-test-night-2026');
    const result = page.getByTestId('scan-result');
    if (tag === 'phone') {
      await expect(result).toHaveAttribute('data-ok', 'true', { timeout: 20_000 });
      await expect(result).toContainText('Admit');
      await page.waitForTimeout(350);
      await shot(page, `scanner-admit-${tag}`, false);
      // Held in view: checked once only, so after the card slides away no new card appears.
      await expect(result).toBeHidden({ timeout: 6000 });
      await page.waitForTimeout(2500);
      await expect(result).toBeHidden();
      // Out of view for a moment, then back: refused as already scanned.
      await page.getByRole('button', { name: 'Type' }).click();
      await page.waitForTimeout(2000);
      await page.getByRole('button', { name: 'Camera' }).click();
      await expect(result).toHaveAttribute('data-ok', 'false', { timeout: 20_000 });
      await expect(result).toContainText('Already scanned');
      await page.waitForTimeout(350);
      await shot(page, `scanner-refuse-${tag}`, false);
      // Quick mode switches never leave more than one camera running.
      for (let i = 0; i < 4; i++) { await page.getByRole('button', { name: 'Type' }).click(); await page.getByRole('button', { name: 'Camera' }).click(); }
      await page.waitForTimeout(1500);
      expect(await page.evaluate(() => (window as unknown as { __liveTracks: () => number }).__liveTracks())).toBeLessThanOrEqual(1);
      await page.getByRole('button', { name: 'Type' }).click();
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => (window as unknown as { __liveTracks: () => number }).__liveTracks())).toBe(0);
      // Typed code for another event is refused as wrong event.
      await page.getByLabel('Event').selectOption('demo-test-activation-2026');
      await page.getByLabel('Ticket code').fill(ticketCode);
      await page.getByRole('button', { name: 'Check ticket' }).click();
      await expect(result).toContainText('Wrong event');
    } else {
      // Desktop: a second ticket is admitted, then the first (already used) ticket typed in is refused.
      await expect(result).toHaveAttribute('data-ok', 'true', { timeout: 20_000 });
      await page.waitForTimeout(350);
      await shot(page, `scanner-admit-${tag}`, false);
      await page.getByRole('button', { name: 'Type' }).click();
      await page.getByLabel('Ticket code').fill(ticketCode);
      await page.getByRole('button', { name: 'Check ticket' }).click();
      await expect(result).toHaveAttribute('data-ok', 'false');
      await expect(result).toContainText('Already scanned');
      await page.waitForTimeout(350);
      await shot(page, `scanner-refuse-${tag}`, false);
      // A VIP table: one code, the door says how many are coming in now; the rest can follow on the same code.
      const ask = page.getByTestId('scan-table');
      await page.getByLabel('Ticket code').fill(tableCode);
      await page.getByRole('button', { name: 'Check ticket' }).click();
      await expect(ask).toContainText('Table for 4');
      await expect(ask).not.toContainText('Guests:');
      await expect(page.getByTestId('table-count')).toHaveText('4');
      await expect(ask.getByRole('button', { name: 'One person more' })).toBeDisabled();
      await ask.getByRole('button', { name: 'One person fewer' }).click();
      await ask.getByRole('button', { name: 'One person fewer' }).click();
      await expect(ask).toContainText('The other 2 can come in later');
      await page.waitForTimeout(350);
      await shot(page, `scanner-table-${tag}`, false);
      await checkLayout(page, `scanner table @${w}`);
      await ask.getByRole('button', { name: 'Admit 2' }).click();
      await expect(result).toHaveAttribute('data-ok', 'true');
      await expect(result).toContainText('2 of 4 now in');
      await expect(page.getByText(/^\d+ of \d+ people in$/)).toBeVisible();
      await page.getByLabel('Ticket code').fill(tableCode);
      await page.getByRole('button', { name: 'Check ticket' }).click();
      await expect(ask).toContainText('2 of 4 already in');
      await expect(page.getByTestId('table-count')).toHaveText('2');
      await ask.getByRole('button', { name: 'Admit 2' }).click();
      await expect(result).toContainText('4 of 4 now in');
      await page.getByLabel('Ticket code').fill(tableCode);
      await page.getByRole('button', { name: 'Check ticket' }).click();
      await expect(result).toHaveAttribute('data-ok', 'false');
      await expect(result).toContainText('All 4 people on this table ticket are already in.');
    }
    await checkLayout(page, `scanner @${w}`);
    expect(errors).toEqual([]);
    await ctx.close();
    await browser.close();
  }
});

test('staff roles see only their own areas', async ({ browser }) => {
  const cases: [string, string[], string[]][] = [
    ['super@msb.test', ['Events', 'Reports', 'Gallery', 'Vendors', 'Users and roles', 'Activity'], []],
    ['admin@msb.test', ['Events', 'Reports', 'Gallery', 'Vendors'], ['Users and roles', 'Activity']],
    ['manager@msb.test', ['Events', 'Reports', 'Gallery', 'Vendors'], ['Users and roles', 'Activity']],
    ['finance@msb.test', ['Reports'], ['Events', 'Gallery', 'Vendors', 'Users and roles']],
    ['scanner@msb.test', [], ['Events', 'Reports', 'Gallery', 'Vendors']],
  ];
  for (const [email, yes, no] of cases) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await signIn(page, email);
    await settle(page, 1200);
    const nav = page.getByRole('navigation', { name: 'Dashboard' });
    for (const t of yes) await expect(nav.getByRole('link', { name: t, exact: true })).toBeVisible();
    for (const t of no) await expect(page.getByRole('navigation', { name: 'Dashboard' }).getByRole('link', { name: t, exact: true })).toHaveCount(0);
    if (email === 'scanner@msb.test') {
      await expect(page.getByRole('link', { name: 'Open door scanner' })).toBeVisible();
      await page.goto('/dashboard/users');
      await expect(page.getByText('This area is not part of your role.')).toBeVisible();
    }
    if (email === 'finance@msb.test') {
      await expect(page.getByRole('link', { name: 'Open door scanner' })).toHaveCount(0);
      await page.goto('/scan');
      await expect(page.getByText('The door scanner is for MSB door staff.')).toBeVisible();
    }
    if (email === 'super@msb.test') {
      await page.goto('/dashboard/events');
      await settle(page, 1200);
      await checkLayout(page, 'dashboard @1280');
      await checkA11y(page, 'dashboard events');
      await shot(page, 'dashboard-desktop', false);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(500);
      await checkLayout(page, 'dashboard @390');
      await shot(page, 'dashboard-phone', false);
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto('/dashboard/reports');
      await page.locator('#rep-ev').selectOption('demo-test-night-2026');
      await expect(page.getByText('Scanned in')).toBeVisible();
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export attendees (CSV)' }).click()]);
      await dl.saveAs('test-results/attendees.csv');
      await page.goto('/dashboard/activity');
      await expect(page.getByText(/scanned ticket in/i).first()).toBeVisible();
      await shot(page, 'dashboard-activity-desktop', false);
    }
    await ctx.close();
  }
  // A customer cannot open the dashboard.
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await signIn(page, fan.email, fan.password, '/dashboard');
  await expect(page.getByText('The dashboard is for MSB Events staff.')).toBeVisible();
  await ctx.close();
});

test('event staff can duplicate an event and add a ticket type in the staff dialog', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await signIn(page, 'manager@msb.test', undefined, '/dashboard/events');
  await page.getByRole('button', { name: 'Duplicate Test Activation (demo event)' }).click();
  await expect(page.getByRole('heading', { name: 'Edit event' })).toBeVisible();
  await expect(page.getByLabel('Title')).toHaveValue(/\(copy\)/);
  await page.getByRole('button', { name: 'Add ticket type' }).click();
  const dlg = page.locator('dialog[open]');
  await dlg.getByRole('button', { name: 'Save ticket type' }).click();
  await expect(dlg.getByText(/Name this ticket type/)).toBeVisible();
  await expect(dlg.getByLabel('Name')).toBeFocused();
  await dlg.getByLabel('Group').fill('VIP tables');
  await dlg.getByLabel('Name').fill('VIP table for 8');
  // Number fields: typed like a person does. Deleting the digits leaves the field empty (it used to snap back to 1,
  // so "8" became "18"), and leaving it empty puts the last number back.
  const admits = dlg.getByLabel('Admits');
  await admits.click();
  await page.keyboard.press('End');
  await page.keyboard.press('Backspace');
  await expect(admits).toHaveValue('');
  await page.keyboard.type('8');
  await expect(admits).toHaveValue('8');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Tab');
  await expect(admits).toHaveValue('8');
  const price = dlg.getByLabel('Price (R)');
  await price.click();
  await page.keyboard.press('End');
  await page.keyboard.press('Backspace');
  await expect(price).toHaveValue('');
  await page.keyboard.type('6500');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('000');
  await expect(price).toHaveValue('6000');
  await page.keyboard.type('x');
  await expect(price, 'letters are ignored').toHaveValue('6000');
  await dlg.getByRole('button', { name: 'Save ticket type' }).click();
  await expect(dlg).toBeHidden();
  await expect(page.getByText('VIP tables: VIP table for 8')).toBeVisible();
  await expect(page.getByText(/R6,000 · admits 8/)).toBeVisible();
  await page.getByRole('button', { name: 'Save event' }).click();
  await expect(page.getByText('Event saved.')).toBeVisible();
  await expect(page.getByText('Test Activation (demo event) (copy)')).toBeVisible();

  // Delete (29 December 2026): an event with tickets is refused; the unsold copy goes, after a confirmation.
  await page.goto('/dashboard/events');
  await page.getByRole('button', { name: 'Delete MSB Test Night (demo event)', exact: true }).click();
  let ask = page.locator('dialog[open]');
  await expect(ask.getByRole('heading', { name: 'Delete Test Night?' })).toBeVisible();
  await ask.getByRole('button', { name: 'Delete event' }).click();
  await expect(page.getByText(/has tickets sold or given out, so it cannot be deleted/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete MSB Test Night (demo event)', exact: true })).toBeVisible();
  const copy = 'Test Activation (demo event) (copy)';
  await page.getByRole('button', { name: `Delete ${copy}`, exact: true }).click();
  ask = page.locator('dialog[open]');
  await ask.getByRole('button', { name: 'Keep event' }).click();
  await expect(page.getByRole('button', { name: `Delete ${copy}`, exact: true })).toBeVisible();
  await page.getByRole('button', { name: `Delete ${copy}`, exact: true }).click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Delete event' }).click();
  await expect(page.getByText('Event deleted.')).toBeVisible();
  await expect(page.getByRole('button', { name: `Delete ${copy}`, exact: true })).toHaveCount(0);
  await ctx.close();
});

test('a vendor must sign in to apply, adds photos and can replace or remove them until sending; an event manager sees them and approves', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto('/');
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.locator('#mobile-nav').getByRole('link', { name: 'Become a vendor' }).click();
  await expect(page).toHaveURL(/\/vendors$/);
  // Signed out: no form, only a way to sign in.
  await expect(page.getByRole('heading', { name: 'Sign in to apply' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send application' })).toHaveCount(0);
  await checkLayout(page, 'vendor sign-in gate @390');
  await shot(page, 'vendors-signin-phone');
  await page.getByRole('link', { name: /Sign in or create an account/ }).click();
  await expect(page).toHaveURL(/\/account\?next=(%2F|\/)vendors/);
  await page.goto('/account?mode=signup&next=/vendors');
  await page.getByLabel('Your name').fill('Thabo Mokoena');
  await page.getByLabel('Email').fill(`thabo.vendor.${Date.now()}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill('blow-2026-test');
  await page.locator('form button[type=submit]').click();
  await page.waitForURL(/\/vendors$/);
  await settle(page, 800);

  // Empty form: errors in words, focus on the first one.
  await page.getByRole('button', { name: 'Send application' }).click();
  await expect(page.getByText('Enter your business or stall name.')).toBeVisible();
  await expect(page.getByLabel('Business or stall name')).toBeFocused();
  await page.getByLabel('Business or stall name').fill('Kasi Kota Kitchen');
  await page.getByLabel('Phone').fill('082 123 4567');
  await page.getByLabel('What you sell').selectOption('food');
  await page.getByLabel('Tell us about it').fill('Kotas, chips and cold drinks. 3 x 3 m gazebo.');
  await page.getByRole('radio', { name: 'Yes' }).click();

  // Photos: a wrong file type is refused in words; at most 5 are kept.
  const photosIn = page.locator('input[type=file][multiple]');
  await photosIn.setInputFiles({ name: 'flyer.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a') });
  await expect(page.getByText('flyer.gif: Use a JPG, PNG or WebP image.')).toBeVisible();
  const pics = ['festival-carpark-chair-md', 'festival-crowd-chairs-md', 'festival-aerial-queue-md', 'festival-dj-day-md', 'festival-dj-duo-md', 'festival-dj-cap-md'].map((n) => `public/photos/${n}.webp`);
  await photosIn.setInputFiles(pics);
  await expect(page.getByText(/only the first 5 were added/)).toBeVisible();
  await expect(page.getByRole('img', { name: /^Stall photo \d$/ })).toHaveCount(5);
  await expect(page.getByRole('button', { name: /Add photos|Add more/ })).toHaveCount(0);
  // Each photo has a small ⋮ menu inside it: remove two, replace one. Escape closes the menu.
  const menuFor = async (n: number) => { await page.getByRole('button', { name: `Options for photo ${n}` }).click(); return page.getByRole('menu', { name: `Photo ${n}` }); };
  let m = await menuFor(5);
  await expect(m.getByRole('menuitem', { name: 'Replace' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(m).toBeHidden();
  await expect(page.getByRole('button', { name: 'Options for photo 5' })).toBeFocused();
  m = await menuFor(5);
  await checkLayout(page, 'photo menu open @390');
  await page.waitForTimeout(400);
  await page.locator('#v-photos').locator('xpath=ancestor::section[1]').screenshot({ path: 'docs/screenshots/vendors-photo-menu-phone.jpg', quality: 85 });
  await m.getByRole('menuitem', { name: 'Remove' }).click();
  await (await menuFor(4)).getByRole('menuitem', { name: 'Remove' }).click();
  await expect(page.getByRole('img', { name: /^Stall photo \d$/ })).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Add more' })).toContainText('3 of 5');
  const before = await page.getByRole('img', { name: 'Stall photo 1' }).getAttribute('src');
  const chooser = page.waitForEvent('filechooser');
  await (await menuFor(1)).getByRole('menuitem', { name: 'Replace' }).click();
  await (await chooser).setFiles('public/photos/festival-crowd-denim-md.webp');
  await expect.poll(() => page.getByRole('img', { name: 'Stall photo 1' }).getAttribute('src')).not.toBe(before);
  await expect(page.getByRole('img', { name: /^Stall photo \d$/ })).toHaveCount(3);

  await page.getByLabel(/MSB Test Night/).check();
  await page.getByLabel(/MSB Events may keep these details/).check();
  await checkLayout(page, 'vendor form with photos @390');
  await shot(page, 'vendors-form-phone');
  for (const w of [360, 1280]) {
    await page.setViewportSize({ width: w, height: w < 500 ? 844 : 900 });
    await checkLayout(page, `vendor form with photos @${w}`);
  }
  await page.locator('#v-photos').scrollIntoViewIfNeeded();
  await shot(page, 'vendors-photos-desktop', false);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Send application' }).click();
  await expect(page.getByRole('heading', { name: /Application sent/i })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await shot(page, 'vendors-sent-phone', false);
  // The vendor sees their own photos under Your applications; they cannot be changed any more.
  await page.getByRole('button', { name: /Your applications/ }).click();
  const mine = page.locator('#my-applications');
  await expect(mine.getByRole('button', { name: /^Open Kasi Kota Kitchen: photo/ })).toHaveCount(3);
  await expect(mine.getByRole('button', { name: /Options for photo|Replace|Remove/ })).toHaveCount(0);
  await ctx.close();

  const staff = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  const s = await staff.newPage();
  await signIn(s, 'manager@msb.test', undefined, '/dashboard/vendors');
  await s.goto('/dashboard/vendors');
  const card = s.locator('li', { hasText: 'Kasi Kota Kitchen' }).first();
  await expect(card).toBeVisible();
  await expect(card).toContainText('MSB Test Night (demo event)');
  await expect(card).toContainText('Needed');
  await expect(card.getByRole('button', { name: /^Open Kasi Kota Kitchen: photo/ })).toHaveCount(3);
  // Event managers cannot delete applications; admins can.
  await expect(card.getByRole('button', { name: /Delete application/ })).toHaveCount(0);
  await shot(s, 'dashboard-vendors-desktop', false);
  await card.getByRole('button', { name: 'Open Kasi Kota Kitchen: photo 2 of 3' }).click();
  const viewer = s.getByRole('dialog', { name: 'Photo viewer' });
  await expect(viewer).toBeVisible();
  await expect(viewer.getByRole('img', { name: 'Kasi Kota Kitchen: photo 2 of 3' })).toBeVisible();
  await shot(s, 'dashboard-vendor-photo-viewer', false);
  await s.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
  await card.getByRole('button', { name: 'Approve' }).click();
  await expect(s.getByText('Kasi Kota Kitchen: approved.')).toBeVisible();
  await s.getByRole('button', { name: /^Approved/ }).click();
  await expect(s.locator('li', { hasText: 'Kasi Kota Kitchen' }).first()).toContainText('Approved');
  await staff.close();

  // An admin deletes the application together with its photos.
  const adm = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const a = await adm.newPage();
  await signIn(a, 'admin@msb.test', undefined, '/dashboard/vendors');
  await a.goto('/dashboard/vendors');
  await a.getByRole('button', { name: /^Approved/ }).click();
  await a.getByRole('button', { name: 'Delete application from Kasi Kota Kitchen' }).first().click();
  await a.getByRole('button', { name: 'Delete application', exact: true }).click();
  await expect(a.getByText('Application deleted.')).toBeVisible();
  await expect(a.locator('li', { hasText: 'Kasi Kota Kitchen' })).toHaveCount(0);
  await adm.close();
});

