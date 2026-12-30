# Decisions

Choices made while building, so they can be changed later. Everything visual is in tokens in `src/index.css`.

## Look

- **Colours.** Black `#0B0B0C`, white `#FFFFFF`, light grey `#F3F3F1` for frames and placeholders, soft text `#55555A`, lines `#E4E4E0`. One accent: lime `#A3E635`, used only on black (buttons on dark, the active tab, chips, the cart count, highlights). Lime on white is 1.5:1, so it is never used for text on white.
- **Accent text on white** uses the Summer Blow leaf green: `#4A8A0E` for large text such as event titles and heading accents (4.3:1, passes AA for large text), and a deeper `#3B6E0B` for small text such as dates and links (6.1:1). Errors `#B42318`.
- **Fonts.** Headings: Barlow Condensed ExtraBold Italic (800), in capitals, short, in the spirit of the posters. Reading text and interface: Barlow (400 to 700). Both from Google Fonts.
- **Where the Bokamoso style was overridden on purpose:** you asked for slanted capital headings, so headings are italic and upper case (Bokamoso says upright, sentence case, no italics). Reading text stays upright with no italics anywhere. Inner page headers are solid black bands instead of photo bands, because there are no event photos yet.
- **Event colours stay on the posters.** The site frame is black, white and lime; posters bring the colour. When an event has no poster (Spin Blow 2026) a plain block in its poster colour (blue `#1D4FBF`) shows the name, with black or white text chosen for contrast.
- **Logo.** The MSB Events logo you supplied (white lettering on blue) has had the blue removed. It ships as a transparent white version (header, footer, app icons, ticket PDF without a poster) and a black version (ticket PDF), in `public/brand/msb-logo-*.png`, with the original kept in `reference/brand/`.
- **Hero slideshow.** No crowd or stage photos were supplied. Until they are, the slides are crops of the artist line-ups from your Spring Blow and Soulful Blow 2026 posters and the MSB Weekend 2024 poster (`public/brand/hero-*.webp`). No text or buttons are placed on the slides; only pause and dots.
- **Gallery.** Until event photos arrive, it shows your posters, grouped by event and year.

## Events and categories

- **Chips:** Upcoming, Festivals, Activations, Family, Past. Comedy events count as Festivals in the chips (there is no separate Comedy chip).
- **Categories stored:** festival, activation, family, comedy. Each event page shows one category pill.
- **Past:** an event moves to Past 12 hours after it starts. For an event over several days (MSB Weekend 2024) it is 12 hours after the start of the last day.
- **Today is 24 November 2026**, so the Fun Walk, the September Blow events and the activations are already in Past. Upcoming are Summer Blow (26 December) and Soulful Blow (27 December).
- **18+ events:** all Blow-branded events (including the activations) are marked 18+ and show "No under 18s. Drink responsibly. Alcohol is not for sale to persons under 18." The Fun Walk is not. Please confirm (see open questions).
- **Times:** shown in SAST. Where only the date is known, the page says "Times to be announced" (12:00 is stored internally only for sorting).
- **Selling:** Spring Blow and Soulful Blow (September) and the December Soulful Blow VIP tables are set to "Buy on Computicket". The Computicket links are the Computicket home page until you send the exact event links. The activations and the Fun Walk are set to sell on this site (both are past now). Summer Blow and Spin Blow are "Tickets coming soon".
- **"From R…"** uses the cheapest ticket on sale now; if nothing is on sale here it uses the listed prices (so Spring Blow shows "From R200", the December Soulful Blow shows "Tables from R3,000").

## Tickets

- **One order per ticket type**, issued in one database transaction with the tickets, the sold counter and the buyer's per-event count, so numbers cannot drift.
- **Per-account limit:** tickets for 20 people per event, where a VIP table counts the people it admits (so two 8-seat tables plus four general tickets fit).
- **VIP tables** issue **one ticket per table** that admits all its seats (since 22 December 2026, see below). Guest names are optional and go on that one ticket. Tables bought before then keep one ticket per seat ("Seat 2 of 4"), and those still scan as before.
- **Releases** open in order: a release with "Opens after" set goes on sale when that release sells out. "Coming soon" can also be set by hand.
- **Gate price** is shown for information only.
- **Promo codes:** the row is shown but switched off ("Coming soon"). Future feature.
- **QR code** contains `MSB1:` plus the ticket code. The code is printed under the QR for typing at the door.
- **Cart** lives in the browser (local storage), so it is per device.

## Testing data

- Two **demo events** exist only in the local test database (`node scripts/seed.mjs --demo`): "MSB Test Night (demo event)" with releases, VIP tables and children's tickets, and "Test Activation (demo event)" with free tickets. They exist because every real 2026 event is either past or sold on Computicket, so there was nothing real to buy on this site. Their prices are test values, not MSB prices. The screenshots of the tickets step, cart, my tickets and the PDF use them.
- The PDF screenshot shows the black "MSB" block on the left because the demo event has no poster. A real event's ticket shows its poster there.

## Live setup (24 November 2026)

- **Firebase project** `msbevents-74e03`; web config in `.env.production` (public). Google Analytics left out: the Privacy policy promises no tracking.
- **Sign-in:** email and password, and Google (popup). A first Google sign-in creates a customer profile automatically. Google accounts have no password section; deleting the account asks Google to confirm.
- **No database indexes needed:** ticket lists are sorted in the browser and ticket types are read per event, so a fresh Firestore works after publishing the rules.
- **Hosting:** GitHub Pages, published only by running the workflow by hand. First at `inno202.github.io/<repository>/`; from 22 December 2026 at its own address, `msb.clientdev.co.za` (see that date below). The build reads the address from Settings → Pages.
- **Live content:** the 9 events and the poster gallery are loaded with the dashboard's "Load MSB events" button, not with a script, so no admin keys are ever needed.

## Responsive system (25 November 2026)

The Bokamoso rules applied across the whole site. Everything shared is in `src/index.css`.

- **Root font:** `clamp(87.5%, calc(1.2vw + 62.5%), 100%)`. At the default text size this is exactly `clamp(14px, 1.2vw + 10px, 16px)`; written in % so a phone set to larger text still makes the site bigger (the px version would ignore that setting).
- **Readable floor:** with the scaled root, Tailwind's `text-sm` would be about 12.5px on a 360px phone, which breaks "nothing people read below 14px". `text-sm` is therefore `max(14px, .875rem)` and `text-xs` is `max(12px, .75rem)`; button text and form labels have the same floor. `text-xs` is used only for eyebrow labels (decoration); badges such as Sold out, Valid and Past moved up to `text-sm` because they carry information.
- **Fields:** `font-size: max(16px, 1rem)` so iPhones never zoom in, while still growing with the phone's text setting.
- **Buttons:** `.btn` plus one variant: `btn-primary`, `btn-accent` (lime; was `btn-lime`), `btn-outline`, `btn-ghost` (quiet actions like "Forgot password"), `btn-danger`, `btn-danger-solid`, and on dark: `btn-light`, `btn-outline-light`, `btn-ghost-light`. Filters, tabs and segmented toggles use `btn-chip` / `btn-chip-light` (48px tall, black with lime when on). Medium weight (500).
- **Icon buttons:** `.icon-btn` (44 x 44) plus `icon-btn-dark`, `-ghost`, `-ghost-light`, `-glass` (on photos), `-light`, `-danger`. The home slideshow's play / pause is the one exception: a small `.slide-ctl` (24 x 28px, 30 x 44px to tap) beside dots that only show which photo is on; see 21 December 2026, evening.
- **Icons in text buttons removed** (Download, Plus, Upload, scanner icon, external-link icon); only the forward arrow remains. Exception: "Continue with Google" keeps Google's mark, because Google's branding rules ask for it.
- **Cards that are tap targets** (poster, gallery photo, ticket) are buttons styled as `.tap-card`, not `.btn`: they are cards.
- **"This event is over" / "Tickets coming soon"** are status lines (`.status-bar`), not disabled buttons.
- **Radius:** one token `--radius-xl` (24px) for panels, frames, bands, dialogs and the hero; inner items use `.r-in` (radius minus padding). The hero and page bands went from 32px to 24px to stay in one family.
- **Type scale:** `.t-hero` (5xl / md:7xl), `.t-title` (4xl / sm:5xl / md:6xl), `.t-section` (3xl / md:4xl), `.t-card` (2xl), `.t-card-lg` (2xl / md:3xl), `.t-lead`. The event title, which sits in a half-width column, uses the plain-page steps without the md step (4xl / sm:5xl). Headings keep the slanted capital poster style you asked for, at line height 1.02.
- **Sign in / create account** became a plain page (no black band) with a centred card, as the rules ask for short forms.
- **Checkout:** form (3/5) beside the order summary (2/5) on desktop; on phones the form comes first and the summary follows it, so the main button is reached without scrolling past the order.
- **Staff forms in dialogs:** ticket types and gallery photos are added and edited in a native dialog (up to 42rem, scrolls inside, Save / Cancel always visible). The event itself stays a full page because it has many sections.
- **Dialogs** keep a 16px gap from the screen edge on every phone (`calc(100% - 32px)`, in px so the gap does not shrink with the root font).
- **Back button:** closes the photo viewer, any dialog (confirmations, tickets, staff forms) and the phone menu before leaving the page.
- **Door scanner** fills one screen (`100dvh`) and the camera square fits the smaller of width and height via a size container.
- **Images:** posters in 400 / 640 / 1000px versions, hero photos in 640 / 1024 / 1600px, all with `srcset`, `sizes` and real width and height; only the first hero photo is high priority; slideshow photos load only when their turn is near.
- **Chunks:** Firebase in its own chunk (the public pages need it for live events, so it still loads there); the PDF maker loads only on "Download PDF"; the QR reader only on the scanner. The My tickets page went from 437 KB to 36 KB.
- **Service worker:** pages are fetched from the network first (4 second limit), falling back to the saved copy or the app shell offline, so a new release shows on the next visit.
- **Fonts:** Barlow Condensed 800 italic only (700 was unused) and Barlow 400 to 700.

## 27 November 2026: launch polish

- **Search and sharing.** Each pre-rendered page gets its own title, description, canonical link and Open Graph / Twitter
  tags (event pages use the event poster as the share picture). Event pages carry schema.org `Event` data (date, venue,
  prices, availability, line-up) and Home carries `Organization` data, so Google can show events in search. The build
  writes `sitemap.xml` and `robots.txt`. On a `github.io` project address search engines only read `robots.txt` at
  the domain root, so it took effect once the site had its own domain (`msb.clientdev.co.za`); submit `sitemap.xml`
  in Google Search Console. The address comes from Settings → Pages when publishing (`VITE_SITE_ORIGIN` in
  `.env.production` is only for local builds).
- **Event page.** Add to calendar (an `.ics` file for any calendar app, plus a Google Calendar link), Directions (Google
  Maps), WhatsApp and native Share, and a countdown. Without a published end time the calendar entry ends when it
  starts (no made-up end time); events with times to be announced become all-day entries. Home shows a countdown to
  the next event under "Upcoming events".
- **Notify me.** On events whose tickets are coming soon, a signed-in person can join a notify list (name and account
  email, enforced by the rules). Staff see the lists in Dashboard → Notify lists, export a CSV and clear a list once
  they have told people. No emails are sent by the site.
- **Ticket transfer.** An owner makes a one-time link (28 random characters, valid 7 days, cancellable). The friend signs
  in and claims it: in one transaction they get a new ticket with a new id (so a new QR code), the old ticket is
  cancelled and the link is used up. A screenshot of the old QR code no longer gets in. The rules check every copied
  field, so nothing can be changed on the way. Known limits: the friend's copy does not count towards the friend's
  20-ticket limit (the sender's count is not reduced either), and a door phone that is offline and cached the old
  ticket earlier could still show it as valid until it reconnects.
- **Busy sale moments: the waiting room.** When many people check out at once, a purchase that fails because the
  database is busy is tried again automatically after a growing, random wait (1.5 s, 3 s, 6 s, 12 s, then about 20 s,
  each ±50%), for up to 4 minutes, behind a playful full-screen "You are in the line" screen. Real problems (sold
  out, limit reached) show straight away and are never retried. This spreads retries out so the site does not fall
  over, but it runs in the browser: it is not a server-enforced line.
- **Sold counters (sharding): planned, not built.** Firestore handles about one sustained write per second on a
  single document, and each ticket type has one `sold` counter. Splitting the counter into shards was considered,
  but the security rules could not then check the exact total and the release order within Firestore's limit on
  document reads per rule, so the strict checks (never oversell, 20 per account, releases in order) would be lost.
  The plan for when payments are connected (which needs the Blaze plan and Cloud Functions anyway): tickets are issued
  by a server function after the payment provider confirms payment; buyers join a server queue (a `queue` document
  per buyer, admitted in order by the function); the function keeps sharded counters plus a reservation with a
  10-minute hold, so the browser never writes counters at all. Until then the waiting room above covers busy moments.
- **App Check (bot protection).** Already wired in code: it switches on when `VITE_RECAPTCHA_SITE_KEY` is set. To turn
  it on: Google Cloud console → reCAPTCHA → create a v3 key for the site's addresses (now `msb.clientdev.co.za`); Firebase console → App Check →
  register the web app with that key; put the site key in `.env.production`; publish; watch the App Check metrics for
  a few days, then press Enforce for Cloud Firestore and Authentication.
- **Fonts** are served from the site (Fontsource packages, latin letters only); Google Fonts is no longer contacted, and
  the CSP no longer allows it.
- **Server headers.** GitHub Pages does not send an `X-Powered-By` header, and its `Server` header says only
  `GitHub.com` with no software version. GitHub controls these headers and no site hosted there can remove or
  change them. If the site moves to Firebase Hosting or its own server: Firebase Hosting also sends no
  `X-Powered-By` (the security headers are already in `firebase.json`); on nginx use `server_tokens off;` (and
  `more_clear_headers Server;` with the headers-more module); on Apache use `ServerTokens Prod`, `ServerSignature Off`
  and `Header unset X-Powered-By`; on Express use `app.disable('x-powered-by')`.
- **Vendors follow their applications, on the vendor page.** A vendor who applies while signed in sees a "Your
  applications" button on the Become a vendor page (no separate page) with each application's status (Received,
  Approved, Not this time), an optional message from staff (up to 500 characters) and, when approved, a stall fee with a
  payment reference (`V-` and six characters) and whether it is paid. Staff write the message and fee in Dashboard →
  Vendors and press Mark as paid once the money arrives. The site takes no payment: fees are paid outside it (EFT or
  cash) until a payment provider is connected. The rules let a vendor read only their own applications and never change
  them; only event staff write the status, message, fee and paid flag. Applications sent without an account are not
  linked to anyone; staff can still record a fee for them but must tell them by phone or email. No email is sent.

## 21 December 2026: features from the Bokamoso and TMF NCE sites

Compared with the Bokamoso Arts Institute and TMF NCE sites, MSB Events now also has:

- **Site content in the dashboard** (from both): one document, `content/site`, edited in Dashboard → Site content by
  super admins and admins: a site-wide notice under the menu, contact details, social links, the company details the
  Terms and Privacy policy need (the yellow "to add" markers disappear as they are filled in), the About text,
  partners (with optional links) and the home slideshow (picked from the gallery). Every field has a built-in default
  (today's wording). The build bakes the saved copy into the pre-rendered pages; browsers then follow the live copy.
  Lists cannot be checked item by item in Firestore rules, so they are size-capped there and every item is checked
  again in the browser before it is shown (text only, https links only).
- **News** (from TMF NCE): drafts and published posts with a cover photo and an optional linked event; a News page,
  post pages and "Latest news" on Home. Published posts are public; drafts only for event staff.
- **Contact page and Messages inbox** (from TMF NCE): a hidden field and a 3-second minimum catch bots; the rules
  check lengths, the email, the topic and that nothing extra is sent. Staff reply by email or WhatsApp and mark
  messages handled; admins delete them.
- **Photo uploads without Cloudinary** (from Bokamoso): Firebase Storage needs the paid plan, so photos are shrunk in
  the browser (1600 px, about 700 KB, WebP or JPEG) and stored as their own Firestore document `media/<id>`. Firestore's
  free allowance (1 GB) holds about a thousand such photos. Removing a gallery item does not delete the stored photo
  (it may also be in the slideshow or a post); remove unused ones in the Firebase console if space ever matters.
  When Cloudinary is set up, uploads go there instead. Stored photos cannot be share pictures for link previews.
- **Gallery sorting and events (dashboard):** photos are sorted by dragging (dnd-kit): mouse after 6 px, touch after a
  short press (so the page still scrolls), keyboard on the handle (Space, arrows, Space). A drag only moves a photo
  within its event; the event keeps its set of order numbers (`moveTo` in `src/lib/gallery.ts`). The event is a real
  `<select>`, not a type-ahead list (Android Chrome often hides those): the chosen season's events first (title without
  the year), then other events and existing albums, the general set, and "New name…" to type one.
- **Editors are pages, not dialogs:** writing a news post opens its own page (/dashboard/news/new, or the post's id),
  laid out like New event: back link, title, panels, Publish / Save draft / Cancel at the foot, and leaving with unsaved
  writing asks first. Small sub-forms inside an editor (a ticket type, a promo code) stay dialogs.
- **Dashboard panels fill the width:** every panel stacked down a dashboard page spans the page, as Site content's do
  (the event editor's form was capped at 768 px). The layout test checks this on every dashboard page at every width.
- **No sideways sliding:** html and body use overflow-x: clip (body keeps hidden as a fallback), which stops a finger
  swipe panning the page and keeps sticky bars working. A phone browser set to "Desktop version" still lays the page
  out wide and lets it be panned; that setting lives in the browser.
- **Deleting several photos:** "Select photos" puts a tick box on every photo (tapping a photo ticks it, and dragging
  is off meanwhile), with "Select all" per event and a bar at the bottom: "N selected", Clear, Delete N. One
  confirmation, then one database batch (400 at a time), one activity log entry. As with single deletes, a photo
  stored on Cloudinary stays there; only its gallery entry goes.
- **Latest uploads first:** new gallery photos are numbered below every existing one, so they show at the top of their
  event, and their event moves to the top of its season (the general set stays last). Photos already in the gallery
  keep the order they had.
- **Cloudinary folders:** uploads go to `msbmedia/` (VITE_CLOUDINARY_FOLDER) in subfolders the site picks per photo:
  `events/<event>`, `gallery/<season>/<album>`, `news`, `site/calendar`, `site/featured` (`src/lib/cloudinary.ts`,
  `mediaFolder`). The site sends `asset_folder` (dynamic folder mode). For unsigned uploads a folder set in the preset
  wins over the request, so the preset's Asset folder is left empty; the preset still limits formats and size. Moving
  an event or album later does not move its old photos in Cloudinary; their links keep working.
- **Waiting list** (from Bokamoso): a sold-out event offers "Join the waiting list"; entries share the notify list with
  `kind: "waitlist"`, and staff can copy all emails for a BCC message.
- **Site error log** (from Bokamoso): unexpected failures (a crashed page, checkout, upload, form) are reported in a
  short, personal-detail-free form (`error_log`, append-only, super admins read) and shown in Dashboard → Site errors,
  with a test button.
- **Dashboard overview** (from TMF NCE): what needs attention (new vendor applications, messages, list sign-ups, news
  drafts, site errors), the next events and shortcuts by role. Counts use server-side count queries.
- **No double orders** (from Bokamoso's queue): each cart line gets its order id before the first try, and the checkout
  transaction first looks for that order, so a retry after an unclear failure never issues tickets twice. The rules
  let a signed-in person look up an order id that does not exist yet (nothing to read), never someone else's order.
- **New releases** (from both): a page part that fails to load after a release makes the page reload once onto the new
  version, and a crashed page shows a friendly "Reload" screen (reported to the error log) instead of a blank page.
- **Shared door phones** (from Bokamoso): "Remember me" on sign-in; staff who untick it are
  signed out after 30 minutes without use.
- **Cookie notice and install offer** (from Bokamoso): a one-time notice at the top of the footer (not a consent
  choice: nothing optional is stored; if analytics are ever added it must become a real opt-in), and an "Add to home
  screen" offer on My tickets.
- **Not taken over:** automatic publishing on every change and on a timer, Lighthouse and Dependabot workflows (left
  for the owner to decide), BAI's content-access approvals and per-event currencies, and TMF's file storage (paid plan).

## 21 December 2026: polish after review

- **Ticket PDF** is now phone-shaped (105 mm wide, about 2 : 1 tall) instead of a 210 x 80 mm strip: a black header
  with the logo and "Admit one", the event poster across the full width at its own shape (never cropped, no black bars;
  very tall or very wide posters are limited to 4:5 and 16:10 and still shown whole), the event details, then the ticket,
  price, holder and code beside a 40 mm QR code, and a footer with the gate rules. The whole ticket fits one phone screen
  and still prints on one page.
- **Footer** follows the TMF NCE footer: centred logo, the pages in one row, contact details on one line, round social
  icons (drawn inline, no third-party requests), the age notice, then a bar with the copyright, Back to top and the
  policies. Partners now appear only on the home page.
- **Sign in** is no longer a button in the bar: it is the last item in the phone menu, and a plain link at the far right
  on desktop (where there is no menu button). Signed in, the cart and profile icons stay in the bar.
- **Sign-in form:** "Remember me" (no extra text) beside "Forgot password?", the Sign in button, then "Sign in with
  Google" under it.
- **Site content → Home slideshow:** the chosen slides are listed as rows with their photo, number and description, with
  buttons to move each one earlier or later or remove it (also for the six original photos, which are not in the gallery).
  The thumbnails now load on the GitHub Pages address (they were missing the site's base path).

## 21 December 2026 (later): refresh flash, ticket strip, yearly calendar, gallery by season

- **No more flash on refresh.** React replaces the pre-built page rather than taking it over, so three things changed on
  screen a moment after every refresh: headings were drawn in a stand-in font and then jumped to Barlow Condensed;
  signed-in visitors saw "Sign in" until Firebase answered; and page titles rose in twice. Now the fonts have their own
  rules (`src/fonts.css`: the heading font waits up to a few hundred milliseconds instead of showing a stand-in, body
  text swaps only if it is ready almost at once) and the three main files are preloaded. A small note on the device
  (`msb-signed-in`: "user" or "staff", nothing else) is read by a tiny script in the page head before anything is
  drawn; the pre-built pages carry both header versions and show the right one at once. The script is allowed by the
  security policy by its exact hash (`vite.config.ts`, `firebase.json`). Page titles stand still on a fresh load and
  rise in when you move between pages (so the takeover never cuts a rise short), the first photo is drawn with the
  page (no black blink), and the events and gallery show the built-in copy until the live list arrives, instead of
  grey placeholders.
- **Ticket PDF back to the strip** (210 x 80 mm), refined: the poster panel at its own shape (limited to between 7:10
  and square; posters outside that are shown whole on a blurred, darkened copy of themselves), the brand fonts embedded
  (Barlow, SIL Open Font License, in `public/fonts/`), the title in the heading font, ticket / price / holder fields, the
  code along the bottom, and a black stub with a tear line, notches, "Admit one" in lime and the QR code in a white
  box. Files are compressed (about 70 to 270 KB).
- **The MSB calendar by year.** Site content keeps up to three years (`calendars`: year, up to 24 event ids, optional
  poster). The home page shows the South African year, so it moves to 2027 at midnight on 1 January; with nothing set
  for that year it says "The 2027 calendar will be updated soon". Next year's calendar can be set ahead. The database
  rules check the years, sizes and poster links. Pre-built pages carry the year they were built in, so republish once
  in early January (visitors' browsers switch on their own either way).
- **Gallery the TMF NCE way.** An upload bar with the season, the event (suggesting existing ones) and "Add photos" for
  several at once (up to 30). Photos are listed by season, then event; each one's description, event and season save
  as soon as you leave the field, and arrows move it earlier or later within its event. Visitors get season buttons
  ("All seasons", each year, "More photos" for photos whose season is not known) and "Season 2026" sections with the
  events inside. The stored fields did not change, so no rule change was needed.
- **Cart and profile icons** turn lime (the lines of the icon, with a soft glow; no background) while you are on those pages; the cart stays lit through
  checkout.

## 21 December 2026 (evening): a smaller slideshow indicator, icons lit on phones

- **The slideshow indicator on the home photos is about a fifth of its old size.** It was a 315 x 44px pill of 44px
  buttons that covered nearly the whole width of the photo on a phone (86% at 390px, 93% at 360px). It first became a
  176 x 28px pill of 24px dot buttons; then, at the owner's choice, the dots became display-only: they show which photo
  is on (6px dots, a short white bar for the current one) but are no longer buttons, so a photo can't be picked by
  tapping its dot. The pill is now 111 x 28px (about a third of the photo's width on a phone, 9% on a computer) and keeps
  its width while the photos change. The one control left is play / pause: a small solid icon whose tap area reaches
  past the pill, 30 x 44px. Screen readers still hear each photo as "n of N", and the dots are hidden from them. The
  pill sits in the photo's corner with its curve following the photo's (set in by the corner radius minus its own). The
  layout tests check the pause button's tap area instead of the usual 44 x 44 for this one control.
- **Cart and profile icons now turn lime on phones and tablets too.** The rule sat with the styles meant only for
  devices with a mouse (the hover styles), so it worked on a computer and never on a touch screen. It now stands on its
  own, and a test checks it on a touch phone (no hover) as well as with a mouse; the test fails on the old stylesheet.
- **Database rules:** the owner published the rules with the MSB calendar on 21 December 2026, so Site content saves
  the calendar along with everything else (the "Saved, except the MSB calendar" warning was only for the old rules).

## 22 December 2026: the site's own address, msb.clientdev.co.za

- **The address.** The owner added a CNAME record at xneelo: `msb` (TTL 1200) to `inno202.github.io.`, on the same
  domain as the BAI (`bai.clientdev.co.za`) and TMF NCE (`tmf.clientdev.co.za`) sites, so the site moves to
  **https://msb.clientdev.co.za**, served from the root. GitHub sends the old `inno202.github.io/the-social-connect/...`
  addresses there, keeping the rest of the path.
- **The publish follows Settings → Pages.** The workflow reads the address GitHub serves (`actions/configure-pages`)
  and builds for it: base `/` and origin `https://msb.clientdev.co.za` once the domain is saved there, the github.io
  path before. So a publish never mismatches the address, whichever is set. The origin is always written with https
  (GitHub reports http for a custom domain until "Enforce HTTPS" is ticked). No `public/CNAME` file: with a GitHub
  Actions publish GitHub ignores it; the domain lives in Settings → Pages only. The repository variable `SITE_BASE`
  can still override the path.
- **After each publish the run notes what the live address answers** (https and http, the status, and which script
  file the page loads) and where the old github.io address sends visitors, because the address can't be opened from
  the build sandbox. The check never fails a publish: just after a domain change GitHub may still be issuing the
  certificate.
- **Switched on 22 December 2026.** The owner saved the domain in Settings → Pages and the first publish built for
  `https://msb.clientdev.co.za/`; https answered at once with the new build. Plain http still returned GitHub's cached
  copy of the previous build for a few minutes (GitHub keeps pages for up to 10 minutes); ticking Enforce HTTPS sends
  every http visit to https.
- **What stays the same:** ticket QR codes hold only `MSB1:` and the ticket code, so issued tickets keep scanning;
  ticket transfer links and the password-reset email use the page's own address; stored photos and posters use paths,
  not full addresses. Sitemap, robots file, canonical links, share links and the app manifest now use the new address.
- **Settings the owner changes (Firebase and Google, not in code):** add `msb.clientdev.co.za` to Firebase →
  Authentication → Settings → Authorized domains (Google sign-in refuses other addresses), to the reCAPTCHA key used by
  App Check (otherwise the bot check fails there), and to the API key's website restrictions if they were set; then save
  the domain in GitHub → Settings → Pages, publish straight away, and tick Enforce HTTPS once it is offered.

## 22 December 2026 (later): one ticket per VIP table, number fields, the countdown

- **One ticket per VIP table.** Buying an 8-seat table used to issue 8 tickets, one per seat. Now it issues **one
  ticket with one QR code** that admits 8. "Admits" on the ticket type is the table's number of seats. Two tables in
  one order are two tickets ("Table 1 of 2", "Table 2 of 2"). The ticket stays in the name of the buyer.
- **Guest names are optional.** Checkout has a name field per seat, grouped by table. The names are printed on the
  table's PDF under the strip ("Guests (3 of 8)"), shown to door staff, and can be added or changed in My tickets
  until everyone on the table is in. The database rules allow only the holder name and the guest list to change, and
  at most as many names (of up to 80 characters each) as the table has seats. The opened ticket in My tickets shows
  Admits, the holder and the guests, each with its button beside it, so it stays a compact card on a phone (707 px
  tall on a 390 × 844 screen with four long guest names, against 770 px before; a normal ticket is 620 px).
- **At the door a table can come in together or a few at a time.** Scanning a table opens a card with "Coming in
  now" set to everyone still to come. Staff can lower it (say 5 of 8), and the others come in later on the same code.
  When the last person is in, the ticket is marked used and another scan says "All 8 people on this table ticket are
  already in." The database rules allow the number let in only to go up, never past the table's seats, and mark the
  ticket used exactly when it is full. The scanner's header counts people in, not tickets.
- **Limits count people.** The 20-per-account limit and the order's ticket count still count people (a table for 8
  counts 8). The "sold" counter and the online allocation of a table type count tables, as before. Reports show
  tickets issued, people scanned in and people still to arrive. The attendee CSV has Admits, People in and Guests
  columns.
- **Sending a table to a friend** passes on the whole table, its size and guest names. It works only before any of
  its guests have come in, and the same applies to the claim link.
- **Old tickets are left as they are.** Tables bought earlier keep their seat-by-seat tickets, and those scan one
  person each as before. Nothing was migrated.
- **Safe in either order.** The new rules have to be published in the Firebase console. Until they are, the site
  still sells tables but issues them seat by seat, as today: the first try is refused by the old rules and checkout
  retries the old way. After they are, a page still running the previous version is refused when it buys a table,
  until it is reloaded (the next visit loads the new version, because pages come from the network first). Normal tickets work the same under both.
- **Number fields** (price, admits, online allocation, order, gate price) were browser number inputs that put the
  smallest allowed value back the moment the field was emptied, so deleting "1" and typing "8" gave "18". They are
  now plain text fields with the number keypad on phones. While you type they take digits only, so the field can be
  empty for a moment. Leaving a field empty puts the last number back, except the gate price, which may stay empty.
- **The countdown** (Next up on the home page, Starts in on an event page) is three equal boxes. On a phone they fill
  the width of the card, so they always sit centred. On a computer the home card keeps them beside the title.


## 22 December 2026 (evening): the Summer Blow poster on the home page

- **The poster fills its frame, as on the event page.** The home feature used to show the Summer Blow picture in a
  square white box with padding, set to fit inside it. That suited the first picture (a square logo on white), but the
  real line-up poster is portrait, so it showed small with white bars beside it. It now shows whole, at its own shape,
  edge to edge in a rounded photo frame: across the card on a phone, and beside the text on a computer (at most 384 px
  wide, so the band stays balanced). A tap still opens the Summer Blow page. While an uploaded poster is loading, the
  frame shows a dark block of poster shape.

## 22 December 2026 (evening): the new logo, smaller

- **New logo.** The owner sent the MSB Events logo on a blue background. The white lettering was cut out of the
  background into two transparent images at a sharper size than before (522 × 200 px): white for the black menu bar,
  footer and the ticket PDF's dark panel, black for light backgrounds (the PDF's white panel). No blue is used.
- **Smaller.** The owner found the logo too big. In the menu bar it is now 26 px tall on a phone and 32 px on a computer
  (it was 40 px), and 40 px in the footer (it was 56 px). The tap area stays 44 px tall.
- **Sharp at any size (later the same evening).** The cut-out picture looked soft and smudged on a phone, because the
  owner's file is a small, compressed JPEG and phones blow pictures up 3×. The lettering was traced into a vector image
  (`public/brand/msb-logo-white.svg` and `-black.svg`), which the browser draws crisp at any size or zoom. The ticket PDF
  still needs pictures, so it uses PNGs made from the vector at 1044 × 396 px.

## 22 December 2026 (night): no poster flash, skeletons, 404 page, waiting room

- **The poster flash.** The owner saw the Summer Blow page show the built-in logo, then a green "SUMMER BLOW" block,
  then the real poster. Cause: the pre-built page used the built-in poster (the logo); the live event then pointed
  to the uploaded poster, which lives in the database and had to be fetched, and while it came the page showed the
  "poster coming soon" block. Fix, in two parts:
  - **Built in at publish.** The publish step now reads the live events, copies each uploaded poster out of the
    database into a file (`/media/<id>.webp`) and lists them in the page. The pre-built pages and the app show the
    real poster from the first frame, with no database wait. A poster uploaded after the last publish still loads
    live, through the skeleton below, until the next publish.
  - **One loading state.** While a poster is still on its way, every place shows the same skeleton: a soft
    shimmering block with the Matjhabeng Summer Blow logo, pulsing (for Summer Blow; other events show the plain
    shimmer). The logo is drawn in the page (traced into a vector), so it needs no download. The coloured name block
    now only shows for an event that truly has no poster. The skeleton also sits behind a poster while it downloads,
    and keeps the poster's shape when it has been seen before (remembered in the browser; Cookie policy updated).
- **Skeletons.** The shared loading block now shimmers (still for people who ask for less motion). Opening a page
  whose code is still arriving (tickets, cart, account, dashboard) shows a page-shaped skeleton instead of a spinner.
- **404 page.** Redesigned as a dark card with a large lime 404, "This page is not here", See events and Back to
  home buttons and quick links. A tickets page for an event that does not exist now shows it too.
- **Traffic waiting room.** If the database refuses because it is too busy while someone opens an event or its
  tickets, the page used to say "page not found". It now shows "You are in the line" (the same playful screen as
  the checkout line) and tries again by itself after a short, growing, random wait, opening the page once there is
  room. Checkout already had its line. This is a friendly retry in the browser, not a server-enforced queue: the
  free Firebase plan's daily database limits still apply, and a real queue would need paid server functions.
- **Nightly republish (added later the same night, see below).** A schedule on the publish workflow (so posters uploaded in the day are
  built in overnight) was held back at first, then added on the owner's go-ahead.

## 22 December 2026 (late night): Remember me you can see, and a nightly rebuild

- **Remember me.** It already decided whether you stay signed in (ticked: on this device until you sign out;
  unticked: until the browser closes, and staff after 30 minutes without use), but nothing showed it. Now, when
  ticked, it also remembers the email address you signed in with (and whether with Google) in this browser only:
  the sign-in form greets you ("Welcome back, …") with the email filled in, and "Not you?" clears it for a shared
  phone. A line under the box says what ticking or unticking does. It now applies when creating an account too.
  Unticking, "Not you?" or deleting the account removes the remembered email. Cookie policy updated.
- **Nightly rebuild.** On the owner's go-ahead the publish workflow now also runs every night at 03:17 South African
  time, so posters, site content and news saved in the dashboard during the day are built into the pages.

## Promo codes (22 December 2026)

- **Where staff make them:** Dashboard → Events → edit an event → "How tickets are sold" → Promo codes (shown when tickets are sold on this site). A code is a percentage or a rand amount off each ticket, optionally limited to some ticket types, a number of tickets and a last day, and can be switched off. Codes are saved with the event. A code that was used cannot be deleted or renamed (it holds the discount total for the report); switch it off instead.
- **Where buyers use them:** "Redeem a promo code" on the tickets step (it replaced the "Coming soon" row), and "Have a promo code?" on each event in the cart. The code is checked at once, discounted prices show with the full price struck through, and the cart and checkout show the saving. One code per event, kept with the cart on this device and checked again whenever the cart or checkout opens.
- **Stored at** `events/{eventId}/promoCodes/{CODE}` (the code is the document id). Anyone who knows a code can look it up; only staff and finance can list them.
- **The browser is not trusted:** the Firestore rules recompute the discounted price of every order (whole rands, rounded in the buyer's favour, never below free), check the code is on, not ended, covers that ticket type and has room, and require the code's `used` and `given` counters to move by exactly that order in the same transaction. Orders keep `promo` and `fullPrice`; tickets carry the price paid. Covered by 8 rule tests (forged discounts, faked counters, used-up, ended and switched-off codes, who can list and edit) and one browser test (staff create → buyer redeems → checkout → report).
- **Reports** list each code's uses and discount given, and "Ticket value" subtracts promo discounts.
- **Rules go live in either order:** until the new `firestore.rules` are published, the editor says promo codes cannot be loaded and buying without a code works as before.
- No money is taken yet, so a code only changes the recorded price; the Terms say so and describe how codes work.

## Google sign-in on the site's own address (22 December 2026)

- Google's account screen names the address the Firebase sign-in helper runs on. It used to say
  msbevents-74e03.firebaseapp.com; it now says msb.clientdev.co.za.
- How: Firebase's "self-host the helper code" option. Each publish (`scripts/auth-helper.mjs`, run by the workflow before
  the build) copies the helper pages and scripts fresh from firebaseapp.com to `/__/auth/` on the site. Firebase's list
  also names `/__/firebase/init.json`, but this project has no Firebase Hosting, so the original answers "not found"
  for it; the copy leaves it out too (a hand-written one named firebaseapp.com and made the helper stall on the way
  back from Google). The service worker never caches `/__/`. The workflow's live check reports that the pages answer.
- The site signs in through its own address only when all of these hold: `VITE_AUTH_ON_SITE=true` in `.env.production`,
  the helper was copied in that publish, and the page is open on msb.clientdev.co.za. Otherwise it uses firebaseapp.com
  as before, so a failed copy never breaks sign-in.
- Needed once in Google Cloud (done by the owner): the "Web client (auto created by Google Service)" OAuth client has
  `https://msb.clientdev.co.za` as a JavaScript origin and `https://msb.clientdev.co.za/__/auth/handler` as a redirect
  URI. If Google ever shows "redirect_uri_mismatch", check those, or set `VITE_AUTH_ON_SITE=false` and publish.
- Optional: Google Auth Platform → Branding (app name "MSB Events", logo, privacy and terms links) lets Google show the
  name instead of the address once Google has verified the branding.
- Google names only the main domain of the sign-in address, so its screen says "clientdev.co.za" (it drops "msb.").
  Showing "MSB Events" instead needs Google's branding check (Google Auth Platform → Branding, with clientdev.co.za
  verified in Google Search Console).
- Speed: while the sign-in page is open it prefetches Firebase's sign-in script (`/__/auth/handler.js`) from the site,
  so the Google sign-in tab starts from the phone's saved copy, and the helper page starts connecting to Google's
  servers before its script finishes loading.
- The site's security policy allows frames from the site itself (`frame-src 'self'`): on the site's own address,
  Firebase carries the Google result back to the page through a hidden frame at `/__/auth/iframe`. Without it the
  sign-in tab stalled after choosing an account and the page said "Google sign-in was closed before it finished".
  Setting `VITE_AUTH_ON_SITE=false` in `.env.production` goes back to firebaseapp.com.

## Ticket history in the menu (22 December 2026)

- The menu item for `/tickets` is "Ticket history" (was "Tickets"), and it only shows when signed in: signed out,
  "Tickets" read like a way to buy tickets. Buying stays on Events and each event page. The page itself is named
  "Ticket history" too, and the Terms and Privacy policy name it that way. The footer leaves it out.

## Confirmation questions styled like the phone's own (22 December 2026)

- `confirmAction` (Empty cart, Delete, Cancel event…) opens a compact box in the phone's own font and weights
  (`system-ui`: Roboto on Android, San Francisco on iPhone): a medium-weight title, regular message, rounder corners,
  no icon, close button or divider, and plain text buttons on the right (the action in red when it deletes).
  Sizes are fixed in pixels so they match the phone's pop-ups instead of the site's smaller phone text scale.
  Tapping outside, the back button and Escape still cancel; Cancel has the focus when it opens.
- Where a question is needed (22 December 2026): anything that takes effect at once and cannot simply be undone
  asks first. Added: removing a ticket type from the cart, cancelling a transfer link ("Keep link"), declining a
  vendor, approving a vendor with a stall fee (the fee is named), and "Use the original six photos". The way out
  says what it keeps where plain "Cancel" would be confusing ("Keep event", "Keep link", "Keep editing", "Stay").
- Unsaved changes: Site content and the event editor ask "Leave without saving?" before following a link inside the
  site, and closing or reloading the tab gets the browser's own question (`src/lib/useUnsavedGuard.ts`). A news post
  with unsaved writing asks "Discard your changes?" when it is closed. The phone's back button cannot be stopped by a
  page, so it is not covered. Edits inside the event editor only count once the event, ticket types and promo codes
  have loaded (well under a second).
- Cart lines work like a phone shop's bag (23 December 2026). "Qty 3 ▾" opens a scrolling wheel in a bottom sheet
  (Remove, 1, 2 …; Done only once the choice changes), and sliding a line left shows a bin behind it. Both are already
  two deliberate steps, so neither asks again. The wheel stops at the tickets step's limit (10 a line, never more than
  are left, only while that release is on sale). The bin is hidden from screen readers and the keyboard until the
  line is open; the wheel's Remove is the way in for them and for desktop users. "Change tickets" stays for adding other
  ticket types. Empty cart still asks first.
- "Something went wrong" after coming back to the site (23 December 2026): the offline database copy was shared
  between tabs, and that sharing can break when a phone pauses the tab for a few minutes (the database client stops
  with "INTERNAL ASSERTION FAILED", and because it has stopped, the error log could not record it either). Now one tab
  keeps the offline copy and any other tab uses memory. As a safety net, if the database client still stops, the page
  quietly reloads once when it is next on screen, and the error screen does the same instead of showing the error.
- Phone menu Sign out (23 December 2026): signed in, the menu ends with Sign out where Sign in was (arrow out of a
  door; Sign in has the arrow going in). It is white like other items so it does not look like the current page, and
  it asks "Sign out?" first (Cancel or Sign out), then signs out, goes to Home and says "You are signed out".
  Profile keeps its own Sign out, which asks the same question.
- Most per order and timed specials (23 December 2026). Each ticket type can have "Most per order" (1 to 20 since a later change the same day; empty
  means the usual 10) and a timed special (a lower price and an end date and time, South African time). Buyers see the
  special price, the normal price crossed out and "Special price · ends in …", which ticks down and switches back to
  the normal price on its own. The database rules enforce both: an order over the limit is refused, and an order is
  accepted only at the special price before the end and the normal price after it, by the server's clock (a buyer's
  phone clock cannot extend a special). A promo code comes off the special price. Savings lines now read "You save R…"
  because they include specials. Rules and site can go live in either order: unset options are left out of the saved
  ticket type, so the old rules still accept it, and a special can only be saved once the new rules are live.
- Most per order can be 1 to 20 (23 December 2026, at the owner's request; empty still means 10). That matches the
  per-account limit of 20 people per event, which stays as it was: a VIP table still counts the people it admits, so a
  limit above 2 on an 8-seat table can never be reached by one account.
- No poster colour (24 December 2026, at the owner's request). The event editor no longer asks for a poster colour.
  An event without a poster shows the same soft grey block as the poster loading state, held still, with the faded
  Summer Blow logo. At the owner's request every event now uses that faded logo, while its poster loads too. Saved events still carry a posterColor of #0B0B0C so they stay valid under the
  database rules, which therefore did not change.
- Past events flashing on refresh (29 December 2026). Root cause: the service worker answered "/" with the copy of
  the home page saved on the phone when the site was last updated (days earlier, while Summer Blow was still coming
  up), and that copy showed until the live data replaced it. Three fixes: the service worker no longer answers page
  addresses from its saved copy (pages always come from the network first, and the saved copy is only for offline);
  every page now carries the live events baked in at publish time (the daily rebuild keeps them current); and a tiny
  script hides any card, "Next up" link or featured band whose event has ended before the page is first painted, so
  even an old saved page never shows a past event as upcoming.
- Featured band under the MSB calendar (29 December 2026). It shows the next upcoming event (or the one chosen in Site
  content) with "See event", which goes to that event. With nothing coming up it shows the fallback: by default
  "Matjhabeng Summer Blow" with the green Summer Blow logo and "See events", which goes to all events. The event
  choice, the text beside it and the fallback heading, text and picture are edited in Site content ("Featured band").
  If the database rules are not yet published, saving Site content still saves everything else and says so.
- Home gallery photos open in the photo viewer (29 December 2026); only "Open the gallery" goes to the gallery page.
- Deleting events (29 December 2026). Event staff can delete an event from the Events list (bin icon, confirmation
  "Delete …?", Keep event / Delete event). Its ticket types and promo codes go with it. An event with any ticket sold
  or given out, or a promo code used, is refused with "cancel it instead", because those tickets still need the event
  to be scanned in. The dashboard checks this first; the database rules also refuse to delete a ticket type that has
  sold, so the delete fails as a whole. (Before, only a super admin could delete, and there was no button.)
- Consistent dashboard lists (29 December 2026). Events and News rows use icon-only buttons in the same order (View on
  the site, Edit, then Duplicate and Cancel for events, then Delete in red), and the icons line up in columns even when
  a row lacks one. The status label sits under the title and date in both. One set of status colours is used
  everywhere: needs attention (new message, new vendor application, fee not paid) black with lime text; live or dealt
  with (published, approved, handled, paid) green with white text; set aside (draft, past, declined) grey; cancelled
  red. So a handled message is now green and white, like an approved vendor. Every delete or remove icon is the same
  red bin. Messages have the bin next to the label, with Reply and Mark as handled as equal buttons below.
- Super admins are seen only by super admins (29 December 2026). The Users page was already super admin only; now
  the database rules also stop an admin from reading a super admin's account.
- Photo descriptions are optional everywhere (29 December 2026). News no longer asks for one (the post's title is used
  instead), and the gallery says "(optional)" (an empty one falls back to "Photo from <event> <year>").
- Stall applications need an account and can carry up to 5 photos (30 December 2026). Signed-out visitors see a
  "Sign in to apply" box instead of the form; the database rules refuse applications without the applicant's own
  account (older ones sent without an account stay readable by staff). Photos are shrunk on the phone (at most 1280 px,
  about 210 KB each) and kept in the page until Send, so they can be replaced or removed until then. They are saved
  privately under `vendorApplications/<id>/photos/0..4` straight after the application: the rules allow only the
  applicant to add them, only while the application is new and less than 30 minutes old, never to change them, and
  only event staff and the applicant to see them. They are stored in the database because Cloudinary uploads are public
  and Firebase Storage needs the paid plan. Admins (not event managers) can now delete an application from the
  dashboard; its photos are deleted first. If the photos cannot be saved (for example before the new rules are
  published), the application is still sent and the vendor is told to send the photos another way.
- Stall photo options in a ⋮ menu (30 December 2026). Instead of Replace and Remove buttons under each photo, a small
  round ⋮ sits in the photo's top-right corner (drawn at 32 px, inside a 44 px tap area) and opens a two-item menu,
  Replace and Remove (in red), kept compact at the owner's request: 14px text and 36px rows (the layout check allows
  menu items down to 32 x 24px, above the WCAG 2.2 minimum of 24 x 24px). The menu works by keyboard (arrows, Escape returns to the ⋮) and closes on a tap
  elsewhere.
- Admins open and close vendor applications (30 December 2026). Dashboard → Vendors starts with an Applications panel
  (Open or Closed) where super admins and admins close applications, with an optional message of up to 300 characters
  shown on the Become a vendor page, and open them again; event managers see the setting but cannot change it. Closing
  asks for confirmation; both are recorded in the activity log. The setting lives in `content/vendors` (separate from
  `content/site`, so the Site content editor and its rules are untouched), and the database rules refuse new
  applications while it says closed. With no setting saved, applications are open. While closed, the public page shows
  "Applications are closed" with the message instead of the sign-in box or the form; signed-in vendors still see their
  earlier applications, and the page switches back as soon as an admin opens applications.
- A time period for vendor applications (30 December 2026). The Applications panel also takes an optional Opens and
  Closes date and time (South African time, UTC+2; either may be left empty). Applications then open and close by
  themselves: the pill reads Scheduled, Open, Period ended or Closed. Before the opening time the Become a vendor page
  says "Applications open soon" with the opening and closing times; during the period a dark band above the form
  shows the closing time; after it, "Applications are closed" with the date. The page re-checks every 15 seconds, so it
  switches on time without a refresh, and the database rules check the same times (`opensAt`, `closesAt` in
  `content/vendors`), so an application cannot be sent outside the period. Close applications still overrides any
  period. Photos already on an application can be added for 30 minutes after sending, even if the period ends.
- No countdown on Home (30 December 2026). The owner asked for the "Next up" strip with its countdown to go from the
  Upcoming events section; the posters now follow the heading directly. Event pages keep their own countdown.
- Home gallery: latest uploads, or four chosen photos (30 December 2026). The Gallery section on Home shows the four
  latest uploads (event posters left out, since they already show above). New gallery photos record their upload time
  (`createdAt`, set by the server, never changed); older photos without one count as older, in gallery order. In Site
  content → Home gallery an admin can switch to "Choose photos" and tap up to four, in order; empty places fill with the
  latest uploads, and a deleted photo simply drops out. The choice lives in `content/homeGallery` with its own Save
  button, so it does not touch the rest of Site content. The expand icons on those four photos are gone (the owner's
  request); tapping a photo still opens it full screen. If the live rules are older, uploads still work without the
  upload time.
- News as photo cards, 9 to a page (30 December 2026). At the owner's request (after a design they liked), each news
  card is now the cover photo alone: the date in a small dark pill at the top right and the headline at the foot of the
  photo, over a dark fade so it reads on bright daytime photos too. The summary is no longer on the card (it still opens
  the post page), which saves the white block under every photo. A post with no cover shows "MSB" on black. Cards are
  4:5 on phones and slightly less tall (5:6) three to a row on computers. The News page shows 9 posts a page (fills
  three rows of three; 10 would leave one alone) with page numbers underneath, shown only when there is more than one
  page; the page is in the address (/news?page=2) so the back button and shared links keep it. Home's "Latest news"
  uses the same cards.
- News post page matches the cards (30 December 2026). A post opens the way its card looks: the cover as a large
  rounded header (4:5 on phones, at most about two-thirds of the screen; 16:9 on computers) with the date pill top right
  and the headline at its foot over the same dark fade. The header crops the photo, so tapping it shows the whole photo
  in the full-screen viewer. Then the summary as a larger opening line, the text, WhatsApp and Share buttons, the
  linked event as a small card (poster, date, price, "Get tickets", or "See the event" once it is over) instead of a
  plain button, and "More news": three other posts as the same photo cards. "All news" returns to the page of the list
  the reader came from (passed along when a card is opened from /news?page=N).
- The headline on a news post's photo header is the same size as on the News cards on phones (owner's request), so a post looks
  like its card opened up.
  On tablets and computers, where the header is much wider, it steps up (3xl, then 4xl) so it does not look lost.
- Full-width pages, text aligned left (30 December 2026). The owner wants every page to use the whole width, like
  Dashboard → Vendors, with no narrow centred column (Become a vendor, Ticket history, Cart, Profile, Checkout, the
  ticket step, news posts, the claim page, legal pages) and no text that stops partway across (`.t-lead` and
  `.prose-w` no longer limit line length). Text is aligned left everywhere, as on About; only the 404 band keeps its
  centred message. The sign-in page keeps its small centred form on purpose (a sign-in box stretched across a computer
  screen is harder to use). A browser test checks every page at 1280px for a narrower content area or held-in text.
- MSB calendar year (30 December 2026). Home works the year out from South African time on every visit and now also
  re-checks it each minute, so a page left open over midnight on 1 January turns over by itself. The publish
  workflow also runs at 00:05 on 1 January, so the pre-built home page has the new year from the start (otherwise
  it would wait for the 03:17 nightly build).
- Home slideshow editor (30 December 2026). The long grid of every gallery photo is gone from Site content. The
  slideshow shows as eight numbered places in two rows of four (two to a row on phones), with move earlier, move
  later and remove under each photo and dashed "Empty" places, plus a short note on how the order works. Photos are
  added with "Upload from device" (several at once, into the free places) or "Choose from gallery", a pop-up with the
  gallery, newest first. Uploads are kept at gallery size in `site/slideshow`.
- The slideshow's "Choose from the gallery" pop-up fills the page between the menu bar and the save bar at the bottom
  (the menu bar stays undimmed), instead of a box that covered both; photos show 3 / 4 / 6 to a row (owner's request).
- The home gallery's "Choose photos" works the same way (owner's request): the long inline grid is gone; the four
  numbered places show with move earlier / later / take out under each chosen photo ("Latest upload" marks places
  filled automatically), and "Choose from gallery" opens the same full-page pop-up between the menu bar and the
  bottom bar.
- Opened ticket (Ticket history) is a small card just under the menu bar (owner's request: it was too big): 23rem
  wide, close button in the corner, status beside the date, QR 168px (still scans easily), a pencil button for
  "Change name", the code on one line. It fits a phone screen without scrolling. In the ticket list the poster now
  shows whole at its own shape (square, 4:5 or tall) with no grey box or padding around it.
- App icon and splash screen (30 December 2026). The first icons were a blurry enlarged picture of the logo. They are
  now drawn from the logo file (`public/brand/msb-logo-white.svg`) on the site's near-black, at 48, 180, 192 and
  512px, plus "maskable" 192/512 versions with the logo inside Android's safe area so round icon shapes do not clip
  it. The manifest icon links carry `?v=2` so phones that already installed the app notice the change.
- Opened ticket as a ticket stub (owner's pick, option C of four mock-ups): a dark top with the poster, status and
  event; two half-circle notches cut out where it meets the white (a CSS mask, so the page shows through); the QR with
  its code underneath; then Ticket | Price and Holder | When ("Mon 1 Feb 2027"). Changing the holder's name from the
  ticket was removed at the owner's request (VIP tables keep their optional guest names). The database rule that
  allowed the rename is left as it is, so nothing breaks for anyone with the site open; it is simply no longer used.
- VIP table guest names removed (owner's request, 30 December 2026): checkout no longer asks for them, the opened
  ticket has no Guests row or "Add / Change names", and the PDF, the door scanner and the sales report (CSV) no
  longer show them. A table is still one ticket with one QR code that admits everyone. Privacy no longer lists guest
  names as something collected. The database rules still accept the optional field, so older tickets that have names
  keep working; nothing shows them any more.
- Ticket history (30 December 2026, owner's request): every ticket card has an arrow on the right so people see it
  opens. The list can be sorted with Upcoming / Past / All tabs with counts (Upcoming: still valid for an event to
  come; Past: used, sent to a friend, cancelled or the event is over). It starts on Upcoming when there is one,
  otherwise on All. With more than three tickets a search box filters by event, ticket type or name.
- Hiding old tickets was added and then removed on the same day at the owner's request (30 December 2026): Ticket
  history keeps the arrows, the Upcoming / Past / All tabs and the search, with no hide or Hidden tab. The database
  rule and the Privacy line for it were taken out again too, so the rules match what was live before.
- Installed-app splash (30 December 2026, owner's request for a 5 to 10 second splash while the app refreshes and
  updates). The phone's own splash screen cannot be timed (Chrome drops it at the first paint), so the page shows a
  matching one: black, the MSB logo and a small lime loading bar. It appears only in the installed app (CSS
  `display-mode: standalone`; never in a browser tab), on opening or refreshing. It stays at least 5 seconds; if a
  new version is downloading it waits for it and reloads onto it underneath, up to 10 seconds in all (counted across
  that reload); a tap skips it, so nobody is kept waiting at the gate. `src/lib/splash.ts`; the browser test turns it
  on with a window flag because Chrome's test tools cannot pretend to be the installed app.
- Installed-app opening screen, revised the same day (owner: "work like the Nike and Capitec loading screens"). The
  logo now has the same size and place as the phone's own splash (Android 12+ draws a 192dp icon view showing the
  middle two thirds of the maskable icon, so the logo is 161px wide and centred), so there is no jump between the
  two; a lime bar under it fills as the app loads (it moves even with the phone's animations turned down). It cannot
  be skipped: it waits for the page, fonts, the pictures on screen, no loading placeholders left on screen and any
  new version, for at least 5 and at most 10 seconds (the cap keeps a weak signal at the gate from locking people out
  of their tickets). It shows only when the app is opened: a refresh shows the loading placeholders instead.
- Opening screen fixes (owner: a refresh flashed it for a split second and skipped the loading placeholders; the
  first open showed Home, then the opening screen, then Home). Two causes: the decision was made by the app's code,
  which runs after the first frame, so on a refresh it was drawn and then removed; and on a cold start the phone may
  not yet report app mode when the first frame is drawn, so the screen was missing at first and then appeared after
  the reload onto the new version. Now the first script in <head> decides before anything is drawn, using the home
  screen start address (`start_url: /?source=app`, with `id: /` so the installed app stays the same app) as well as
  app mode, and the page only reloads onto a new version while the opening screen is up. The address is tidied back
  to `/` afterwards. The script's new hash is in the built CSP and copied into firebase.json.
- Opening screen and iPhone refresh (owner, 30 December 2026). Android still showed Home for a moment: that is the
  phone bringing back the app's last screen and then reloading it, so "opening" is now judged by whether this app
  window was on screen in the last 30 seconds (sessionStorage msb-last-seen, written only after 3 seconds on screen),
  not by the kind of page load. A refresh of a page you were looking at shows the loading placeholders; a reload by
  the phone after the app was away shows the opening screen. The first moment of Home that Android itself draws when
  it brings the app back cannot be changed by the site.
  iPhone home-screen apps have no refresh: pulling down only showed white above the menu bar. Now the area behind
  the page is black (html background), pulling down from the top shows a round refresh button that turns lime and
  reloads on release (src/lib/pullRefresh.ts, iPhone app only; Android has Chrome's own), and tapping the logo while
  on Home reloads Home.
