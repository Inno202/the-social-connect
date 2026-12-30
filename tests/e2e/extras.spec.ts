import { test, expect, type Browser } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';
import { checkA11y, checkLayout, settle, shot, signIn, watchErrors } from './helpers';

const stamp = Date.now();
const giver = { name: 'Neo Giver', email: `giver${stamp}@msb.test`, password: 'blow-2026-test' };
const friend = { name: 'Kea Friend', email: `friend${stamp}@msb.test`, password: 'blow-2026-test' };

async function signUp(browser: Browser, who: typeof giver, next: string) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  await page.goto(`/account?mode=signup&next=${encodeURIComponent(next)}`);
  await page.getByLabel('Your name').fill(who.name);
  await page.getByLabel('Email').fill(who.email);
  await page.getByLabel('Password', { exact: true }).fill(who.password);
  await page.locator('form button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/account'));
  await settle(page, 800);
  return { ctx, page };
}

test('event page: countdown, add to calendar, directions, WhatsApp and share', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  await page.goto('/events/demo-test-night-2026');
  await settle(page, 1000);
  await expect(page.getByText('Starts in')).toBeVisible();
  const wa = page.getByRole('link', { name: 'WhatsApp' });
  await expect(wa).toHaveAttribute('href', /^https:\/\/wa\.me\/\?text=/);
  await expect(page.getByRole('button', { name: 'Share' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Add it there' })).toHaveAttribute('href', /calendar\.google\.com/);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Add to calendar' }).click()]);
  mkdirSync('test-results', { recursive: true });
  await dl.saveAs('test-results/event.ics');
  const ics = readFileSync('test-results/event.ics', 'utf8');
  expect(ics).toContain('BEGIN:VCALENDAR');
  expect(ics).toContain('SUMMARY:MSB Test Night');
  await checkLayout(page, 'event page with actions @1280');
  await checkA11y(page, 'event page with actions');
  await page.setViewportSize({ width: 360, height: 740 });
  await settle(page, 400);
  await checkLayout(page, 'event page with actions @360');
  await shot(page, 'event-actions-phone');
  // Home has no countdown (the owner asked for it to go); the event page keeps its own.
  await page.goto('/');
  await settle(page, 1000);
  await expect(page.getByText('Next up')).toHaveCount(0);
  await expect(page.getByText('Starts in')).toHaveCount(0);
  await checkLayout(page, 'home without countdown @360');
  expect(errors).toEqual([]);
  await ctx.close();
});

test('notify me when tickets go on sale, and staff see and export the list', async ({ browser }) => {
  const { ctx, page } = await signUp(browser, { ...giver, email: `notify${stamp}@msb.test` }, '/events/demo-coming-soon-2026');
  const errors = watchErrors(page);
  await expect(page.getByText('Tickets coming soon')).toBeVisible();
  await page.getByRole('button', { name: 'Notify me when tickets go on sale' }).click();
  await expect(page.getByRole('button', { name: /You will be notified/ })).toHaveAttribute('aria-pressed', 'true');
  await checkA11y(page, 'notify me');
  expect(errors).toEqual([]);
  await ctx.close();

  const staff = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const sp = await staff.newPage();
  await signIn(sp, 'manager@msb.test', undefined, '/dashboard/notify');
  await sp.goto('/dashboard/notify');
  await settle(sp, 1200);
  await expect(sp.getByText(`notify${stamp}@msb.test`)).toBeVisible();
  const [dl] = await Promise.all([sp.waitForEvent('download'), sp.getByRole('button', { name: 'Export CSV' }).click()]);
  expect(dl.suggestedFilename()).toBe('notify-demo-coming-soon-2026.csv');
  await checkLayout(sp, 'notify lists @1280');
  await checkA11y(sp, 'notify lists');
  await shot(sp, 'dashboard-notify');
  await staff.close();
});

test('send a ticket to a friend: new QR code for them, the old ticket stops working', async ({ browser }) => {
  // The giver gets a free activation ticket.
  const a = await signUp(browser, giver, '/events/demo-test-activation-2026/tickets');
  await a.page.getByRole('button', { name: 'Add one Free ticket ticket' }).click();
  await a.page.getByRole('link', { name: 'View cart' }).click();
  await a.page.getByRole('button', { name: 'Checkout' }).click();
  await a.page.getByLabel('Everyone on these tickets is 18 or older.').check();
  await a.page.getByLabel(/I accept the/).check();
  await a.page.getByRole('button', { name: 'Continue' }).click();
  await a.page.getByRole('button', { name: 'Get my free tickets' }).click();
  await expect(a.page.getByText('1 ticket was added')).toBeVisible();
  await a.page.goto('/tickets');
  await settle(a.page, 1200);
  await a.page.locator('main ul li button[aria-label^="Open ticket"]').first().click();
  const dlg = a.page.locator('dialog[open]');
  const oldCode = (await dlg.locator('dd.font-mono').textContent())!.trim();
  await dlg.getByRole('button', { name: 'Send to a friend' }).click();
  await dlg.getByRole('button', { name: 'Make a transfer link' }).click();
  const link = (await dlg.getByLabel('Transfer link').textContent())!.trim();
  expect(link).toMatch(/\/claim\/[A-Za-z0-9]{28}$/);
  await checkA11y(a.page, 'transfer link');
  await shot(a.page, 'ticket-transfer-link', false);

  // The friend opens the link, signs up and claims it.
  const path = new URL(link).pathname;
  const b = await signUp(browser, friend, path);
  await expect(b.page.getByText('From Neo Giver')).toBeVisible();
  await checkLayout(b.page, 'claim @1280');
  await checkA11y(b.page, 'claim');
  await b.page.getByRole('button', { name: 'Add to my tickets' }).click();
  await b.page.waitForURL('**/tickets');
  await settle(b.page, 1200);
  await b.page.locator('main ul li button[aria-label^="Open ticket"]').first().click();
  const newCode = (await b.page.locator('dialog[open]').locator('dd.font-mono').textContent())!.trim();
  expect(newCode).not.toBe(oldCode);
  await expect(b.page.locator('dialog[open]').getByText('Kea Friend')).toBeVisible();

  // The giver's ticket now shows as sent, and the same link cannot be used again.
  await a.page.reload();
  await settle(a.page, 1200);
  // A sent ticket moves to Past in Ticket history.
  await a.page.getByRole('group', { name: 'Show tickets' }).getByRole('button', { name: /^Past/ }).click();
  await expect(a.page.getByText('Sent to a friend').first()).toBeVisible();
  await b.page.goto(path);
  await settle(b.page, 800);
  await expect(b.page.getByText('Link already used')).toBeVisible();
  await a.ctx.close();
  await b.ctx.close();
});

test('a busy checkout shows the waiting room instead of an error, and the buyer can leave the line', async ({ browser }) => {
  const a = await signUp(browser, { ...giver, email: `queue${stamp}@msb.test` }, '/events/demo-test-activation-2026/tickets');
  await a.page.getByRole('button', { name: 'Add one Free ticket ticket' }).click();
  await a.page.getByRole('link', { name: 'View cart' }).click();
  await a.page.getByRole('button', { name: 'Checkout' }).click();
  await a.page.getByLabel('Everyone on these tickets is 18 or older.').check();
  await a.page.getByLabel(/I accept the/).check();
  await a.page.getByRole('button', { name: 'Continue' }).click();
  // Cut the database connection so the purchase cannot get through, as when the database is overloaded.
  await a.ctx.setOffline(true);
  await a.page.getByRole('button', { name: 'Get my free tickets' }).click();
  const room = a.page.getByRole('alertdialog');
  await expect(room).toBeVisible({ timeout: 20000 });
  await expect(room.getByRole('heading', { name: /You are in the line/ })).toBeVisible();
  await a.page.setViewportSize({ width: 390, height: 844 });
  await a.page.waitForTimeout(600);
  await shot(a.page, 'waiting-room-phone', false);
  await checkA11y(a.page, 'waiting room');
  await room.getByRole('button', { name: 'Leave the line' }).click();
  await expect(room).toBeHidden({ timeout: 25000 });
  await a.ctx.setOffline(false);
  await expect(a.page.getByText(/You left the line/).first()).toBeVisible();
  await a.ctx.close();
});

test('a signed-in vendor follows their application on the vendor page: reply, stall fee and payment', async ({ browser }) => {
  const v = await signUp(browser, { name: 'Lindi Vendor', email: `vendor${stamp}@msb.test`, password: 'blow-2026-test' }, '/vendors');
  const page = v.page;
  await expect(page.getByRole('button', { name: 'Send application' })).toBeVisible();
  await page.getByLabel('Business or stall name').fill(`Lindi's Kota ${stamp}`);
  await page.getByLabel('Phone').fill('082 000 0000');
  await page.getByLabel('What you sell').selectOption('food');
  await page.getByLabel('Tell us about it').fill('Kotas and cold drinks, two people, own gazebo.');
  await page.getByRole('radio', { name: 'No' }).click();
  await page.getByLabel(/MSB Test Night/).check();
  await page.getByLabel(/MSB Events may keep these details/).check();
  await page.getByRole('button', { name: 'Send application' }).click();
  await expect(page.getByRole('heading', { name: /Application sent/ })).toBeVisible();
  await page.getByRole('button', { name: /Your applications/ }).click();
  const mine = page.locator('#my-applications');
  await expect(mine.getByText('Received')).toBeVisible();
  await expect(page).toHaveURL(/\/vendors$/);

  const staff = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const sp = await staff.newPage();
  await signIn(sp, 'manager@msb.test', undefined, '/dashboard/vendors');
  await sp.goto('/dashboard/vendors');
  const card = sp.locator('li', { hasText: `Lindi's Kota ${stamp}` });
  await card.getByLabel('Message (optional)').fill('Stall 12, set-up from 10:00. Pay by EFT using your reference.');
  await card.getByLabel('Stall fee in rand (optional)').fill('1500');
  await card.getByRole('button', { name: 'Approve' }).click();
  // Approving with a stall fee asks first, naming the fee.
  const ask = sp.locator('dialog[open]');
  await expect(ask).toContainText('stall fee of R1,500');
  await ask.getByRole('button', { name: 'Approve' }).click();
  await sp.getByRole('button', { name: 'Approved' }).click();
  const done = sp.locator('li', { hasText: `Lindi's Kota ${stamp}` });
  await expect(done.getByText('R1,500 · Not paid')).toBeVisible();
  await checkLayout(sp, 'vendors admin with reply @1280');
  await checkA11y(sp, 'vendors admin with reply');
  await shot(sp, 'dashboard-vendor-reply', false);

  // The vendor sees the reply and the fee on the vendor page.
  await page.goto('/vendors');
  await settle(page, 1200);
  await page.getByRole('button', { name: /Your applications \(1\)/ }).click();
  await expect(mine.getByText('Approved')).toBeVisible();
  await expect(mine.getByText('Stall 12, set-up from 10:00. Pay by EFT using your reference.')).toBeVisible();
  await expect(mine.getByText('R1,500')).toBeVisible();
  await expect(mine.getByText('Not paid yet')).toBeVisible();
  await expect(mine.getByText(/^V-[A-Z0-9]{6}$/)).toBeVisible();
  await checkLayout(page, 'your applications @1280');
  await checkA11y(page, 'your applications');

  // Staff mark it paid; the vendor sees Paid.
  await done.getByRole('button', { name: 'Mark as paid' }).click();
  await expect(done.getByText('R1,500 · Paid')).toBeVisible();
  await staff.close();
  await expect(mine.getByText('Paid', { exact: true })).toBeVisible({ timeout: 10000 });
  await page.setViewportSize({ width: 360, height: 740 });
  await settle(page, 400);
  await checkLayout(page, 'your applications @360');
  await shot(page, 'vendor-applications-phone');
  await v.ctx.close();
});

test('Remember me: the email is filled in next time, Not you? clears it, and unticked keeps the sign-in to this tab', async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  // Ticked (the default): signed in, then signed out: the form remembers who it was.
  await page.goto('/account?next=/profile');
  await expect(page.getByLabel('Remember me')).toBeChecked();
  await expect(page.getByText('Keeps you signed in on this device and fills in your email next time.')).toBeVisible();
  await page.getByLabel('Email').fill('manager@msb.test');
  await page.getByLabel('Password', { exact: true }).fill('msb-test-pass');
  await page.locator('form button[type=submit]').click();
  await page.waitForURL(/\/profile/);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Sign out' }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.goto('/account');
  await expect(page.getByText('Welcome back,')).toBeVisible();
  await expect(page.getByLabel('Email')).toHaveValue('manager@msb.test');
  await shot(page, 'account-remembered', false);
  // Not you? forgets it.
  await page.getByRole('button', { name: 'Not you?' }).click();
  await expect(page.getByLabel('Email')).toHaveValue('');
  await page.reload();
  await expect(page.getByText('Welcome back,')).toHaveCount(0);
  // Unticked: signed in for this tab only (a new tab is signed out), and nothing is remembered.
  await page.getByLabel('Remember me').uncheck();
  await expect(page.getByText('Keeps you signed in on this device')).toHaveCount(0);
  await page.getByLabel('Email').fill('manager@msb.test');
  await page.getByLabel('Password', { exact: true }).fill('msb-test-pass');
  await page.locator('form button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/account'));
  const other = await ctx.newPage();
  await other.goto('/profile');
  await expect(other).toHaveURL(/\/account/);
  await expect(other.getByText('Welcome back,')).toHaveCount(0);
  expect(errors).toEqual([]);
  await ctx.close();
});

test('promo codes: staff add one to an event, a buyer redeems it and checks out at the lower price', async ({ browser }) => {
  // Staff: add a 25% code in the event editor.
  const sctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const staff = await sctx.newPage();
  const staffErrors = watchErrors(staff);
  await signIn(staff, 'manager@msb.test', undefined, '/dashboard/events/demo-test-night-2026');
  await settle(staff, 1200);
  await expect(staff.getByText('No promo codes yet.')).toBeVisible();
  await staff.getByRole('button', { name: 'Add promo code' }).click();
  await staff.getByLabel('Code', { exact: true }).fill('blow-25');
  await expect(staff.getByLabel('Code', { exact: true })).toHaveValue('BLOW-25');
  await staff.getByLabel('Percent off each ticket').fill('25');
  await staff.getByLabel('Ticket limit').fill('5');
  // Measure once the dialog has finished settling in (it opens slightly scaled down).
  await staff.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  await checkLayout(staff, 'promo dialog @1280');
  await staff.getByRole('button', { name: 'Save promo code' }).click();
  await expect(staff.getByText(/BLOW-25 · 25% off/)).toBeVisible();
  await staff.getByRole('button', { name: 'Save event' }).click();
  await staff.waitForURL(/\/dashboard\/events$/);

  // Buyer: wrong code first, then the right one.
  const { ctx, page } = await signUp(browser, { ...giver, email: `promo${stamp}@msb.test` }, '/events/demo-test-night-2026/tickets');
  const errors = watchErrors(page);
  await page.getByRole('button', { name: 'Add one 2nd release ticket' }).click();
  await page.getByRole('button', { name: 'Redeem a promo code' }).click();
  await page.getByLabel('Promo code').fill('NOPE');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByText('We do not know the code NOPE. Check the spelling.')).toBeVisible();
  await page.getByLabel('Promo code').fill('blow-25');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByText('BLOW-25 applied', { exact: true })).toBeVisible();
  await expect(page.getByText('R150').first()).toBeVisible(); // R200 less 25%
  await checkLayout(page, 'tickets with promo @1280');
  await checkA11y(page, 'tickets with promo');
  await page.setViewportSize({ width: 360, height: 740 });
  await settle(page, 400);
  await checkLayout(page, 'tickets with promo @360');
  await shot(page, 'promo-tickets-phone');

  await page.goto('/cart');
  await settle(page, 800);
  await expect(page.getByText('You save R50', { exact: true })).toBeVisible();
  await checkLayout(page, 'cart with promo @360');
  await shot(page, 'promo-cart-phone');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole('button', { name: 'Checkout' }).click();
  await page.getByLabel('Everyone on these tickets is 18 or older.').check();
  await page.getByLabel(/I accept the/).check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('You save R50', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Confirm and get tickets' }).click();
  await expect(page.getByText('Your tickets are')).toBeVisible();

  // Staff: the report shows the code used once and R50 given.
  await staff.goto('/dashboard/reports');
  await settle(staff, 1500);
  await staff.locator('#rep-ev').selectOption('demo-test-night-2026');
  await settle(staff, 1200);
  const row = staff.getByRole('row', { name: /BLOW-25/ });
  await expect(row).toContainText('1 of 5');
  await expect(row).toContainText('R50');
  await checkLayout(staff, 'report with promo codes @1280');
  expect(errors).toEqual([]);
  expect(staffErrors).toEqual([]);
  await ctx.close();
  await sctx.close();
});

test('cart quantity wheel and slide-to-remove, and leaving Site content with unsaved changes', async ({ browser }) => {
  const buyer = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const b = await buyer.newPage();
  await b.addInitScript(() => localStorage.setItem('msb-cart-v1', JSON.stringify([{ eventId: 'demo-test-night-2026', typeId: 'r2', qty: 2 }])));
  await b.goto('/cart');
  // "Qty 2 ▾" opens a wheel: Remove, 1, 2 … Done only once the choice differs; Cancel changes nothing.
  const qty = b.getByRole('button', { name: /^Quantity: 2\. Change 2nd release/ });
  await qty.click();
  const sheet = b.locator('dialog[open]');
  const done = sheet.getByRole('button', { name: 'Done' });
  await expect(sheet.getByRole('option', { name: '2' })).toHaveAttribute('aria-selected', 'true');
  await expect(done).toBeDisabled();
  await sheet.getByRole('option', { name: '4' }).click();
  await expect(sheet.getByRole('option', { name: '4' })).toHaveAttribute('aria-selected', 'true');
  await done.click();
  await expect(sheet).toHaveCount(0);
  await expect(b.getByRole('button', { name: /^Quantity: 4\./ })).toBeVisible();
  await expect(b.getByText('R800').first()).toBeVisible();
  // Keyboard: arrow up twice, Enter.
  await b.getByRole('button', { name: /^Quantity: 4\./ }).click();
  await b.keyboard.press('ArrowUp');
  await b.keyboard.press('ArrowUp');
  await b.keyboard.press('Enter');
  await expect(b.getByRole('button', { name: /^Quantity: 2\./ })).toBeVisible();
  await b.getByRole('button', { name: /^Quantity: 2\./ }).click();
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(b.getByRole('button', { name: /^Quantity: 2\./ })).toBeVisible();
  // The bin is hidden until the line is slid left; sliding it back hides it again.
  const bin = b.getByRole('button', { name: 'Remove 2nd release from cart' });
  const row = b.locator('.swipe-slide').first();
  const slide = async (dx: number) => {
    const r = (await row.boundingBox())!;
    const y = r.y + r.height / 2, x = r.x + r.width - 40;
    await b.mouse.move(x, y); await b.mouse.down();
    for (let i = 1; i <= 8; i++) await b.mouse.move(x + (dx * i) / 8, y);
    await b.mouse.up();
  };
  await expect(bin).toHaveCount(0); // hidden from the accessibility tree while closed
  await slide(-140);
  await expect(bin).toBeVisible();
  await slide(140);
  await expect(bin).toHaveCount(0);
  await slide(-140);
  await bin.click();
  await expect(b.getByText('Your cart is empty')).toBeVisible();
  // Remove on the wheel takes a line out too.
  await b.reload(); // the start-up script puts the two tickets back
  await b.getByRole('button', { name: /^Quantity: 2\./ }).click();
  await sheet.getByRole('option', { name: 'Remove' }).click();
  await done.click();
  await expect(b.getByText('Your cart is empty')).toBeVisible();
  await buyer.close();

  // Site content: following a link with unsaved changes asks; Stay keeps the page and the change, Leave goes.
  const staff = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const s = await staff.newPage();
  await signIn(s, 'admin@msb.test', undefined, '/dashboard/content');
  await s.goto('/dashboard/content');
  await s.getByLabel('Notice', { exact: true }).fill('Gates open at 12:00');
  await s.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'News', exact: true }).click();
  const leave = s.locator('dialog[open]');
  await expect(leave.getByRole('heading', { name: 'Leave without saving?' })).toBeVisible();
  await leave.getByRole('button', { name: 'Stay' }).click();
  await expect(s).toHaveURL(/\/dashboard\/content/);
  await expect(s.getByLabel('Notice', { exact: true })).toHaveValue('Gates open at 12:00');
  await s.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'News', exact: true }).click();
  await leave.getByRole('button', { name: 'Leave' }).click();
  await expect(s).toHaveURL(/\/news$/);

  // Event editor: with nothing changed a link just goes; after a change it asks.
  await s.goto('/dashboard/events/demo-test-night-2026');
  await expect(s.locator('#title')).toHaveValue(/MSB Test Night/);
  await expect(s.getByText('3rd release').first()).toBeVisible(); // ticket types are in: the editor has finished loading
  await s.waitForTimeout(300); // promo codes load right after the ticket types
  await s.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Events', exact: true }).click();
  await expect(s).toHaveURL(/\/events$/);
  await expect(leave).toHaveCount(0);
  await s.goto('/dashboard/events/demo-test-night-2026');
  await expect(s.getByText('3rd release').first()).toBeVisible();
  await s.waitForTimeout(300);
  await s.locator('#title').fill('MSB Test Night (edited)');
  await s.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Events', exact: true }).click();
  await expect(leave.getByRole('heading', { name: 'Leave without saving?' })).toBeVisible();
  await leave.getByRole('button', { name: 'Stay' }).click();
  await expect(s).toHaveURL(/\/dashboard\/events\/demo-test-night-2026/);
  await staff.close();
});

test('most per order and a timed special: staff set them, buyers see the special with its end, the limit holds, checkout charges the special', async ({ browser }) => {
  // Staff: VIP table for 4 (R3,000): at most 2 per order, R2,500 until tomorrow.
  const sctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const staff = await sctx.newPage();
  const staffErrors = watchErrors(staff);
  await signIn(staff, 'manager@msb.test', undefined, '/dashboard/events/demo-test-night-2026');
  await settle(staff, 1500);
  await staff.getByRole('button', { name: 'Edit VIP table for 4' }).click();
  const dlg = staff.locator('dialog[open]');
  await dlg.getByLabel('Most per order').fill('2');
  await dlg.getByLabel('Run a timed special').check();
  // The special must be lower than the normal price, and have an end.
  await dlg.getByLabel('Special price (R)').fill('3500');
  await dlg.getByRole('button', { name: 'Save ticket type' }).click();
  await expect(dlg.getByText('The special must be lower than the normal price (R3,000).')).toBeVisible();
  await expect(dlg.getByText('Choose when the special ends.')).toBeVisible();
  await dlg.getByLabel('Special price (R)').fill('2500');
  const tomorrow = new Date(Date.now() + 2 * 3600e3 + 864e5).toISOString().slice(0, 10);
  await dlg.getByLabel('Ends on').fill(tomorrow);
  await dlg.getByLabel('At', { exact: true }).fill('20:00');
  await staff.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  await checkLayout(staff, 'ticket type with special @1280');
  await shot(staff, 'special-editor');
  await dlg.getByRole('button', { name: 'Save ticket type' }).click();
  await expect(staff.getByText(/up to 2 per order/)).toBeVisible();
  await expect(staff.getByText(/Special R2,500 until/)).toBeVisible();
  await staff.getByRole('button', { name: 'Save event' }).click();
  await staff.waitForURL(/\/dashboard\/events$/);

  // Buyer: the special price with the normal one crossed out, how long is left, and the limit.
  const { ctx, page } = await signUp(browser, { ...giver, email: `special${stamp}@msb.test` }, '/events/demo-test-night-2026/tickets');
  const errors = watchErrors(page);
  await settle(page, 1000);
  const card = page.locator('li').filter({ hasText: 'VIP table for 4' }).first();
  await expect(card.getByText('R2,500')).toBeVisible();
  await expect(card.locator('s')).toHaveText('R3,000');
  await expect(card.getByText(/Special price · ends in 1 day/)).toBeVisible();
  await expect(card.getByText('Up to 2 per order')).toBeVisible();
  await page.getByRole('button', { name: 'Add one VIP table for 4 table' }).click();
  await page.getByRole('button', { name: 'Add one more VIP table for 4 table' }).click();
  await expect(page.getByRole('button', { name: 'Add one more VIP table for 4 table' })).toBeDisabled();
  await checkLayout(page, 'tickets with special @1280');
  await page.setViewportSize({ width: 360, height: 740 });
  await settle(page, 400);
  await checkLayout(page, 'tickets with special @360');
  await card.scrollIntoViewIfNeeded();
  await shot(page, 'special-tickets-phone', false);

  // Cart: R2,500 each, R5,000 for two, R1,000 saved; the wheel stops at 2.
  await page.goto('/cart');
  await settle(page, 1000);
  await expect(page.getByText('R5,000').first()).toBeVisible();
  await expect(page.getByText('You save R1,000', { exact: true })).toBeVisible();
  await expect(page.getByText(/Special price · ends in/)).toBeVisible();
  await page.getByRole('button', { name: /^Quantity: 2\. Change VIP table for 4/ }).click();
  await expect(page.locator('dialog[open]').getByRole('option', { name: '3' })).toHaveCount(0);
  await page.locator('dialog[open]').getByRole('option', { name: '1' }).click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Done' }).click();
  await checkLayout(page, 'cart with special @360');
  await shot(page, 'special-cart-phone');

  // Checkout charges the special price (the database rules check it).
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole('button', { name: 'Checkout' }).click();
  await page.getByLabel('Everyone on these tickets is 18 or older.').check();
  await page.getByLabel(/I accept the/).check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText(/1 × R2,500 R3,000 special/)).toBeVisible();
  await page.getByRole('button', { name: 'Confirm and get tickets' }).click();
  await expect(page.getByText('Your tickets are')).toBeVisible();

  // Staff: switch both off again, so the demo event is as it was for other tests.
  await staff.goto('/dashboard/events/demo-test-night-2026');
  await settle(staff, 1500);
  await staff.getByRole('button', { name: 'Edit VIP table for 4' }).click();
  await dlg.getByLabel('Most per order').fill('');
  await dlg.getByLabel('Run a timed special').uncheck();
  await dlg.getByRole('button', { name: 'Save ticket type' }).click();
  await expect(staff.getByText(/Special R2,500/)).toHaveCount(0);
  await staff.getByRole('button', { name: 'Save event' }).click();
  await staff.waitForURL(/\/dashboard\/events$/);
  expect(errors).toEqual([]);
  expect(staffErrors).toEqual([]);
  await ctx.close();
  await sctx.close();
});

test('home (29 December 2026): gallery photos open in the viewer; the band under the calendar shows the next event, or the Summer Blow fallback when nothing is coming up', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  await page.goto('/');
  await settle(page, 1500);
  // A photo opens on the spot; only "Open the gallery" goes to the gallery page.
  await page.locator('#gallery-teaser').locator('xpath=ancestor::section[1]').getByRole('button', { name: /^Open photo/ }).first().click();
  await expect(page.getByRole('dialog', { name: 'Photo viewer' })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Photo viewer' })).toBeHidden();
  // The demo events are coming up, so the band shows the next one with "See event".
  const band = page.locator('section[aria-labelledby="feature-event"]');
  await expect(band).toBeVisible();
  await expect(band.getByRole('link', { name: 'See event' })).toHaveAttribute('href', /\/events\/demo-/);
  await expect(page.locator('#feature-none')).toBeHidden();
  await expect(page.getByRole('link', { name: 'See Summer Blow' })).toHaveCount(0);

  // With no event coming up (the clock moved past every event), the fallback shows with "See events".
  const later = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await later.addInitScript(() => {
    const shift = 3 * 365 * 864e5;
    const RealDate = Date;
    class Later extends RealDate {
      constructor(...a: unknown[]) { super(...((a.length ? a : [RealDate.now() + shift]) as [number])); }
      static now() { return RealDate.now() + shift; }
    }
    (globalThis as unknown as { Date: DateConstructor }).Date = Later as unknown as DateConstructor;
  });
  const p2 = await later.newPage();
  await p2.goto('/');
  await settle(p2, 1500);
  const none = p2.locator('#feature-none');
  await expect(none).toBeVisible();
  await expect(none.getByRole('heading', { name: /Matjhabeng Summer Blow/i })).toBeVisible();
  await expect(none.getByRole('link', { name: 'See events' })).toHaveAttribute('href', /\/events$/);
  await expect(p2.locator('section[aria-labelledby="feature-event"]')).toHaveCount(0);
  await later.close();
  expect(errors).toEqual([]);
  await ctx.close();
});

test('an admin closes vendor applications with a message, and opens them again', async ({ browser }) => {
  const adm = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  const a = await adm.newPage();
  await signIn(a, 'admin@msb.test', undefined, '/dashboard/vendors');
  await a.goto('/dashboard/vendors');
  const panel = a.locator('section', { has: a.getByRole('heading', { name: 'Applications', exact: true }) });
  await expect(panel.getByText('Open', { exact: true })).toBeVisible();
  await panel.getByLabel('Message while not open (optional)').fill('Applications for Summer Blow open on 1 March.');
  await panel.getByRole('button', { name: 'Close applications' }).click();
  await a.getByRole('button', { name: 'Close applications', exact: true }).last().click();
  await expect(a.getByText('Vendor applications are closed.')).toBeVisible();
  await expect(panel.getByText('Closed', { exact: true })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Open applications' })).toBeVisible();
  await checkLayout(a, 'vendors admin closed @1280');
  await panel.screenshot({ path: 'docs/screenshots/dashboard-vendors-closed.jpg', quality: 85 });

  // Visitors see the message and no form, signed in or not.
  const v = await signUp(browser, { name: 'Late Vendor', email: `late${stamp}@msb.test`, password: 'blow-2026-test' }, '/vendors');
  await v.page.setViewportSize({ width: 390, height: 844 });
  await expect(v.page.getByRole('heading', { name: 'Applications are closed' })).toBeVisible();
  await expect(v.page.getByText('Applications for Summer Blow open on 1 March.')).toBeVisible();
  await expect(v.page.getByRole('button', { name: 'Send application' })).toHaveCount(0);
  await checkLayout(v.page, 'vendors closed @390');
  await shot(v.page, 'vendors-closed-phone');
  const anon = await browser.newContext({ viewport: { width: 360, height: 844 } });
  const p = await anon.newPage();
  await p.goto('/vendors');
  await expect(p.getByRole('heading', { name: 'Applications are closed' })).toBeVisible();
  await expect(p.getByRole('heading', { name: 'Sign in to apply' })).toHaveCount(0);
  await checkLayout(p, 'vendors closed signed out @360');

  // Event managers see the setting but cannot change it.
  const mgr = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const m = await mgr.newPage();
  await signIn(m, 'manager@msb.test', undefined, '/dashboard/vendors');
  await m.goto('/dashboard/vendors');
  await expect(m.getByText('Only admins can open or close applications.')).toBeVisible();
  await expect(m.getByRole('button', { name: /Open applications|Close applications/ })).toHaveCount(0);
  await mgr.close();

  // Opening again brings the form back straight away for the visitor.
  await panel.getByRole('button', { name: 'Open applications' }).click();
  await expect(a.getByText('Vendor applications are open.')).toBeVisible();
  await expect(v.page.getByRole('button', { name: 'Send application' })).toBeVisible();
  await expect(p.getByRole('heading', { name: 'Sign in to apply' })).toBeVisible();

  // A time period: South African time in the date fields.
  const sa = (minutes: number) => new Date(Date.now() + minutes * 60_000 + 2 * 3600_000).toISOString().slice(0, 16);
  // The closing time must come after the opening time.
  await panel.getByLabel('Opens').fill(sa(3 * 24 * 60));
  await panel.getByLabel('Closes').fill(sa(2 * 24 * 60));
  await panel.getByRole('button', { name: 'Save changes' }).click();
  await expect(panel.getByText('The closing time must be after the opening time.')).toBeVisible();
  // Scheduled for later: the page says when applications open and close.
  await panel.getByLabel('Opens').fill(sa(2 * 24 * 60));
  await panel.getByLabel('Closes').fill(sa(5 * 24 * 60));
  await panel.getByLabel('Message while not open (optional)').fill('');
  await panel.getByRole('button', { name: 'Save changes' }).click();
  await expect(panel.getByText('Scheduled', { exact: true })).toBeVisible();
  await expect(panel.getByText(/Scheduled: opens by itself on/)).toBeVisible();
  await checkLayout(a, 'vendors admin scheduled @1280');
  await panel.screenshot({ path: 'docs/screenshots/dashboard-vendors-scheduled.jpg', quality: 85 });
  await expect(v.page.getByRole('heading', { name: 'Applications open soon' })).toBeVisible();
  await expect(v.page.getByText(/^Opens .+, closes .+\.$/)).toBeVisible();
  await expect(v.page.getByRole('button', { name: 'Send application' })).toHaveCount(0);
  await checkLayout(v.page, 'vendors scheduled @390');
  await shot(v.page, 'vendors-scheduled-phone');
  await expect(p.getByRole('link', { name: 'Sign in or create an account' })).toBeVisible();
  // Within the period: the form is back, with the closing time above it.
  await panel.getByLabel('Opens').fill(sa(-60));
  await panel.getByRole('button', { name: 'Save changes' }).click();
  await expect(panel.getByText('Open', { exact: true })).toBeVisible();
  await expect(v.page.getByRole('button', { name: 'Send application' })).toBeVisible();
  await expect(v.page.getByText(/Applications close/)).toBeVisible();
  // The period removed: open with no end, as before.
  await panel.getByRole('button', { name: 'Remove time period' }).click();
  await panel.getByRole('button', { name: 'Save changes' }).click();
  await expect(panel.getByText(/^Open: vendors can apply on the Become a vendor page\.$/)).toBeVisible();
  await expect(v.page.getByText(/Applications close/)).toHaveCount(0);
  await Promise.all([adm.close(), v.ctx.close(), anon.close()]);
});

test('home: the MSB calendar year turns over by itself at midnight on 1 January, even on a page left open', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-31T23:58:00+02:00') });
  await page.goto('/');
  const head = page.locator('#calendar');
  await expect(head).toContainText('2026');
  await page.clock.fastForward('03:00');
  await expect(head).toContainText('2027');
});

test('installed app: the MSB splash stays 5 to 10 seconds when the app is opened, cannot be skipped, not on refresh, never in a browser tab', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  // A browser tab: no splash at all.
  await page.goto('/');
  await expect(page.locator('#splash')).toHaveCount(0);
  // The installed app (display-mode: standalone). Chrome's test tools cannot pretend to be it, so the page is told.
  await page.addInitScript(() => { (window as { __msbAppTest?: boolean }).__msbAppTest = true; });
  await page.evaluate(() => sessionStorage.clear()); // a new app window
  const t0 = Date.now();
  await page.goto('/events');
  const splash = page.locator('#splash');
  await expect(splash).toBeVisible();
  // The logo sits where the phone's own splash puts it: 161px wide, in the middle; the bar is under it.
  const logo = await splash.locator('img').boundingBox();
  const bar = await splash.locator('i').boundingBox();
  expect(Math.round(logo!.width)).toBe(161);
  expect(Math.abs(logo!.x + logo!.width / 2 - 195)).toBeLessThan(1);
  expect(Math.abs(logo!.y + logo!.height / 2 - 422)).toBeLessThan(1);
  expect(bar!.y).toBeGreaterThan(logo!.y + logo!.height);
  // The bar fills as it goes.
  const fill = () => page.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector('#splash i')!, '::after').transform).a);
  const f1 = await fill();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'docs/screenshots/app-splash-phone.jpg', quality: 85 });
  const f2 = await fill();
  expect(f2, 'the bar moves').toBeGreaterThan(f1 + 0.05);
  // A tap does not skip it.
  await splash.click();
  await page.waitForTimeout(800);
  await expect(splash, 'a tap does not skip it').toBeVisible();
  await page.waitForTimeout(Math.max(0, 4000 - (Date.now() - t0)));
  await expect(splash, 'still up after 4 seconds').toBeVisible();
  await expect(splash).toHaveCount(0, { timeout: 7500 });
  expect(Date.now() - t0, 'gone between 5 and 10 seconds').toBeGreaterThanOrEqual(5000);
  expect(Date.now() - t0).toBeLessThan(11000);
  // A refresh never shows it, not even for a moment: the first script in <head> decides before anything is drawn.
  await page.reload({ waitUntil: 'commit' });
  await page.waitForSelector('#splash', { state: 'attached' });
  expect(await page.evaluate(() => document.documentElement.classList.contains('splash'))).toBe(false);
  await expect(page.locator('#splash')).toHaveCount(0);
  await expect(page.locator('#splash')).toHaveCount(0); // and it does not come back later
  await page.waitForTimeout(1500);
  await expect(page.locator('#splash')).toHaveCount(0);
  // The phone reloading a window that was last on screen over 30 seconds ago counts as opening the app.
  // (The page below was on screen for under 3 seconds, as when the phone brings the app back and reloads it.)
  await page.reload();
  await page.evaluate(() => sessionStorage.setItem('msb-last-seen', String(Date.now() - 60_000)));
  await page.reload();
  await expect(page.locator('#splash')).toBeVisible();
  await ctx.close();
  // Opening from the home screen (start address /?source=app) shows it even before the page knows it is the app,
  // and tidies the address.
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page2 = await ctx2.newPage();
  await page2.goto('/?source=app');
  await expect(page2.locator('#splash')).toBeVisible();
  await expect.poll(() => page2.url()).not.toContain('source=app');
  await page2.reload();
  await expect(page2.locator('#splash')).toHaveCount(0);
  await ctx2.close();
});

test('iPhone app: pull down at the top to refresh; the logo reloads Home; the area behind the page is black', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.addInitScript(() => { (window as { __msbPullTest?: boolean }).__msbPullTest = true; });
  await page.goto('/events');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // What an iPhone shows when the page is pulled past its top: black like the menu bar, not white.
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe('rgb(11, 11, 12)');
  const cdp = await ctx.newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 195, y }] });
  const ring = page.locator('.pull-refresh');
  // A short pull does nothing.
  await page.evaluate(() => { (window as { __before?: number }).__before = 1; });
  await touch('touchStart', 200); await touch('touchMove', 240); await touch('touchMove', 260); await touch('touchEnd', 260);
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => (window as { __before?: number }).__before)).toBe(1);
  // A long pull shows the ring turning lime, and letting go reloads the page.
  await touch('touchStart', 200);
  for (let y = 220; y <= 380; y += 20) await touch('touchMove', y);
  await expect(ring).toHaveClass(/ready/);
  await page.screenshot({ path: 'docs/screenshots/pull-refresh-phone.jpg', quality: 85 });
  const reloaded = page.waitForEvent('load');
  await touch('touchEnd', 380);
  await reloaded;
  expect(await page.evaluate(() => (window as { __before?: number }).__before)).toBeUndefined();
  // On Home, tapping the logo reloads Home; elsewhere it just goes to Home.
  await page.goto('/');
  await page.evaluate(() => { (window as { __before?: number }).__before = 1; });
  const again = page.waitForEvent('load');
  await page.getByRole('banner').getByRole('link', { name: 'MSB Events home' }).click();
  await again;
  expect(await page.evaluate(() => (window as { __before?: number }).__before)).toBeUndefined();
  await ctx.close();
});
