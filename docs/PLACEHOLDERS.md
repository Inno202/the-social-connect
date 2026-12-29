
## Event photos (added 25 November 2026)

49 photos supplied by MSB Events are in `public/photos` (originals in `reference/photos`). They go into the gallery database like the posters: an admin presses **Load MSB events** in Dashboard → Events, and can then remove any of them in Dashboard → Gallery. Page title bands (Events, Gallery, About, Become a vendor, Cart, Ticket history, Profile, legal pages) use some of these photos as backgrounds.
Labels come only from what is visible in the photos:
- **Fun Walk 2025**: the shirts say "MSB Fun Walk & Family Day 2025".
- **Soulful Blow 2026** and **Spring Blow 2026 activations**: the photos carry those logos.
- **Summer Blow**: the stage banners read Summer Blow / MSB. Year not known.
- **Spring Blow, Soulful Blow and Spin Blow (car spinning)**: the event is inferred from the scene. Year not known.
- **"MSB events"**: performer, DJ and crowd shots whose event and year are not known.

Please send the correct event and year for any undated photo, along with artist names if you want captions to name performers.

## Switches waiting on you (27 November 2026)

- **reCAPTCHA site key** for App Check (free): see docs/DECISIONS.md, "App Check".
- **Cloudinary**: set up (cloud `dpvkfc93p`, preset `msbevents`, folder `msbmedia`). Lock the preset to JPG/PNG/WebP and 8 MB in the Cloudinary console.
- **Google Search Console:** add the property `https://msb.clientdev.co.za/` and submit `https://msb.clientdev.co.za/sitemap.xml`.
- **Paid items left for later, as agreed:** payments, ticket emails, Blaze plan / Cloud Functions (server queue and
  sharded counters), backups, Firebase Hosting, custom domain, Wallet passes, SMS two-step login for staff.

## Filled in from the dashboard now (21 December 2026)

Contact email and phone, WhatsApp, social links, the registered company name and number, address, Information Officer
and their email, the ticket-record retention period and the refund policy are all set in **Dashboard → Site content**.
Until they are filled in, the Terms and Privacy policy show yellow markers saying what is missing.
