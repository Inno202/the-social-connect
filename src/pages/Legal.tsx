import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { PageHero } from '../components/Layout';
import { useTitle } from '../lib/useTitle';
import { useSiteContent } from '../lib/content';

export const LEGAL_UPDATED = '30 December 2026';

/** Visible marker for details MSB Events still has to supply before launch. */
function ToAdd({ children }: { children: ReactNode }) {
  return <mark className="bg-lime/40 text-ink px-1 rounded">[{children}]</mark>;
}

/** A detail from Dashboard → Site content, or a marker saying what is still missing. */
function Filled({ value, missing }: { value: string; missing: string }) {
  return value ? <>{value}</> : <ToAdd>{missing}</ToAdd>;
}

/** "Name (reg. no. 123)", from the company details in Site content. */
function companyLine(c: { legalName: string; regNo: string }) {
  return c.legalName ? `${c.legalName}${c.regNo ? ` (registration number ${c.regNo})` : ''}` : '';
}

function Doc({ title, children }: { title: string; children: ReactNode }) {
  useTitle(title);
  return (
    <>
      <PageHero title={title} photo="/photos/soulfulblow-aerial-sunset" position="center" />
      <article className="legal wrap-read py-12 md:py-16 space-y-6 text-lg leading-relaxed">
        <p className="text-sm num">Last updated {LEGAL_UPDATED}</p>
        {children}
      </article>
    </>
  );
}

export function Terms() {
  const { company, contact } = useSiteContent();
  const reach = [contact.email, contact.phone].filter(Boolean).join(', ');
  return (
    <Doc title="Terms">
      <p>
        These terms apply to the MSB Events website and to tickets issued on it. MSB Events is an events company in Matjhabeng (Welkom), Free
        State, South Africa{company.legalName ? <>, trading through <Filled value={companyLine(company)} missing="" /></> : <> (<ToAdd>MSB Events to add its registered name in Dashboard → Site content</ToAdd>)</>}. Contact: <Filled value={reach} missing="MSB Events to add its email and phone number in Dashboard → Site content" />.
      </p>

      <h2>Accounts</h2>
      <ul>
        <li>You need an account to get tickets here. You can sign up with your email and a password, or with your Google account. Keep your sign-in to yourself; you are responsible for tickets issued to your account.</li>
        <li>You can change your name and password, or delete your account, on the Profile page.</li>
      </ul>

      <h2>Tickets</h2>
      <ul>
        <li><strong>No payments are taken on this site at the moment.</strong> Checkout issues tickets without charging you. If paid checkout is switched on later, these terms will be updated first.</li>
        <li>Each ticket has its own QR code. A normal ticket admits one person once. A ticket that has been fully used cannot be used again, so do not share or copy it.</li>
        <li>A VIP table is sold per table and comes as one ticket, with one QR code that admits everyone at the table (for example 4 or 8 people). The table can come in together or a few at a time on that same code, up to the number it admits. Guest names are optional: names you add are printed on the ticket and shown to the door team, and you can add or change them, and the name on the ticket, in Ticket history until the whole table is in. Only enter the names of people who have agreed to it. Tables bought before 22 December 2026 keep their one ticket per seat.</li>
        <li>Free tickets (for example at activations) work the same way and are still scanned at the door.</li>
        <li>Releases open in order and can sell out. A gate price shown on an event is for information only and is not sold online.</li>
        <li>One account can get tickets for up to 20 people for one event; a VIP table counts as the number of people it admits. A ticket type can also have a limit on how many can be bought in one order (up to 20; 10 unless a different limit is shown beside it).</li>
        <li>Timed specials: MSB Events may sell a ticket type at a lower price until a set time. The ticket shows the special price, the normal price and how long is left. The price you pay is the one in force when your tickets are issued: once the special has ended, the normal price applies, and checkout tells you if it ended while you were checking out. A promo code comes off the special price.</li>
        <li>You can send an unused ticket to a friend with a one-time transfer link from Ticket history (a VIP table can be sent until any of its guests have come in). When your friend claims it, they get a new ticket in their name with a new QR code and your ticket is cancelled, so your old QR code no longer works. A link works once and expires after 7 days; you can cancel it until it is used. Only send tickets to people you know: MSB Events cannot get back a ticket you sent by mistake.</li>
        <li>When many people buy at the same moment, checkout may show a waiting screen and try again automatically. Your cart stays saved; leaving the waiting screen does not issue tickets.</li>
        <li>MSB Events plans to sell paid tickets on this site. That will only start once a payment provider is connected and these terms are updated.</li>
        <li>Promo codes: MSB Events may give out codes for an event. A code takes a percentage or a rand amount off each ticket it covers (never below free), and the site shows the discounted price before you confirm. A code can be limited to some ticket types, to a number of tickets or to a last day, and can be switched off at any time; it only counts once your tickets are issued. One code per event per checkout. Codes cannot be swapped for cash, and a ticket bought with a code is the same ticket as any other.</li>
      </ul>

      <h2>Tickets sold by other sellers</h2>
      <p>
        Some events are sold by another seller, such as Computicket. The "Buy on…" button takes you to that seller's site. No ticket is issued on
        this site, and the seller's own terms, fees and refund policy apply to that purchase.
      </p>

      <h2 id="refunds">Refunds</h2>
      <p>
        No money is taken on this site at present, so there is nothing to refund for tickets issued here.{' '}
        {company.refundPolicy ? 'The refund policy for paid tickets:' : <>MSB Events will publish its refund policy before any paid tickets are sold on this site: <ToAdd>MSB Events to add its refund policy in Dashboard → Site content</ToAdd>.</>}{' '}
        Nothing in these terms limits your rights under the Consumer Protection Act.
      </p>
      {company.refundPolicy && <p className="whitespace-pre-line">{company.refundPolicy}</p>}

      <h2>Vendors</h2>
      <p>
        You need an account to apply on the Become a vendor page. Any photos you add must be your own or ones you may share, and
        must show your own stall, food or products. MSB Events may close applications at times or open them only for a set period; while they are not open, no new
        applications can be sent. Applying does not reserve a space. MSB Events contacts vendors directly to confirm stall space, fees and
        set-up for each event.
      </p>

      <h2>Age, alcohol and safety</h2>
      <ul>
        <li>Events marked 18+ have no entry for under 18s, and you may be asked to prove your age at the gate.</li>
        <li>Drink responsibly. Alcohol is not for sale to persons under 18.</li>
        <li>Each event's house rules (for example "No cooler boxes") are shown on its page and apply at the gate.</li>
      </ul>

      <h2>Changes to events</h2>
      <p>
        Line-ups, times and venues can change. Changes are shown on the event page. If an event is cancelled, its page and your tickets show this,
        and cancelled tickets cannot be scanned in.
      </p>

      <h2>Using the site</h2>
      <p>Do not try to forge tickets, change prices or get into staff areas. Staff access is limited by role and every staff action is logged.</p>

      <p>See also the <Link className="link" to="/privacy">Privacy policy</Link> and <Link className="link" to="/cookies">Cookie policy</Link>.</p>
    </Doc>
  );
}

export function Privacy() {
  const { company, contact } = useSiteContent();
  const privacyEmail = company.infoOfficerEmail || contact.email;
  return (
    <Doc title="Privacy">
      <p>
        This policy explains what personal information the MSB Events website collects and why, as required by the Protection of Personal
        Information Act (POPIA). The responsible party is MSB Events
        {company.legalName ? <>, {companyLine(company)}</> : ''}
        {company.address ? <>, {company.address}</> : ''}
        {company.infoOfficer ? <>. Information Officer: {company.infoOfficer}{company.infoOfficerEmail ? <> (<a href={`mailto:${company.infoOfficerEmail}`} className="link">{company.infoOfficerEmail}</a>)</> : ''}</> : ''}
        {!company.legalName || !company.address || !company.infoOfficer || !company.infoOfficerEmail ? <> <ToAdd>MSB Events to complete its registered name, address and Information Officer in Dashboard → Site content</ToAdd></> : ''}.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>Your account:</strong> your name and email address. If you sign up with a password, it is stored only by Google Firebase Authentication in hashed form; we never see it. If you sign in with Google, Google shares your name and email address with us (we do not use your Google photo or contacts).</li>
        <li><strong>Contact messages:</strong> if you send a message on the Contact page, your name, email, phone number (if you give one), the topic and your message, so MSB Events can reply. Only MSB event staff can read messages.</li>
        <li><strong>Site errors:</strong> if a page fails for an unexpected reason, a short technical report: the kind of problem, the page, your browser family (for example "Chrome on Android"), the site version and, if you are signed in, your account id. Email addresses, phone numbers and form contents are removed before it is sent. Only the site's super administrators can read these reports, which help fix problems quickly.</li>
        <li><strong>Guest names:</strong> names you add for a VIP table (optional) are stored on the table's ticket, printed on its PDF and shown to door staff when the ticket is scanned.</li>
        <li><strong>Your tickets and orders:</strong> the event, ticket type, quantity, the price (and any promo code used, with the full price), the name on the ticket (your account name), the date issued, and whether and when the ticket was scanned at the door (for a VIP table, how many of its guests have come in).</li>
        <li><strong>Ticket transfers:</strong> when you make a transfer link we store the ticket's details and your name, so your friend sees who sent it. After a claim we keep a note on both tickets of where they came from.</li>
        <li><strong>Notify lists:</strong> if you tap "Notify me when tickets go on sale", we store your name, account email and the event, so MSB Events can tell you when tickets open. You can undo it on the event page at any time.</li>
        <li><strong>Vendor applications:</strong> if you apply to sell at an event, your business name, contact person, phone number, email, what you sell, the events you chose, whether you need electricity, any link you give and up to 5 photos if you add them. You need an account to apply, and the application is linked to it so you can see its status, any message from MSB Events and any stall fee on the Become a vendor page. Photos are made smaller on your device before they are sent and can be replaced or removed until you send the application; after that they cannot be changed, and only MSB event staff and you can see them; staff can add a short message, set a stall fee and record when it is paid. Stall fees are paid outside this site (for example by EFT), using the reference shown.</li>
        <li><strong>Staff:</strong> for staff accounts, their role and a log of actions taken in the dashboard (for example editing an event or scanning a ticket).</li>
      </ul>
      <p>We do not collect card or bank details: no payments are taken on this site. We do not use analytics, advertising or tracking tools.</p>

      <h2>Why we use it</h2>
      <ul>
        <li>To issue your tickets, show them to you, and check them at the gate.</li>
        <li>To limit how many tickets one account can hold and to stop forged or copied tickets.</li>
        <li>To give event staff attendee lists and counts for the events they run.</li>
        <li>To contact vendors about stall space, fees and set-up. To decide on applications with the photos you send. Only MSB event staff and the vendor who applied can see an application and its photos.</li>
        <li>To tell people on a notify list when tickets go on sale. Only MSB event staff can see these lists.</li>
        <li>To answer messages sent on the Contact page, and to find and fix problems on the site.</li>
      </ul>

      <h2>Who handles it for us</h2>
      <ul>
        <li><strong>Google Firebase</strong> (Authentication and Cloud Firestore) stores accounts, tickets and orders. Data may be stored outside South Africa.</li>
        <li><strong>Google sign-in</strong>, if you choose it, handles signing you in with your Google account.</li>
        <li><strong>GitHub Pages</strong> hosts the website files; like any web host, it receives your browser's IP address when pages load.</li>
        <li><strong>Cloudinary</strong> stores the photos staff upload: event posters, gallery photos, news photos and pictures on the home page.</li>
        <li><strong>Google reCAPTCHA</strong> (through Firebase App Check), when switched on, checks that sign-ups and checkouts come from real people.</li>
        <li><strong>Outside ticket sellers</strong> such as Computicket handle their own sales under their own privacy policies. We receive nothing from them through this site.</li>
        <li>The Google Maps, Google Calendar and WhatsApp buttons on an event page only contact those services if you tap them.</li>
        <li>The site's fonts are served from this website itself, not from a font service.</li>
      </ul>

      <h2>How long we keep it</h2>
      <p>
        Your account is kept until you delete it. Ticket and order records are kept after an event for our event records and to answer questions
        about entry, for <Filled value={company.retention} missing="MSB Events to set a retention period in Dashboard → Site content" />. Vendor applications and their photos are kept while MSB Events plans its events and
        deleted on request; deleting an application also deletes its photos. A notify-list or waiting-list entry is kept until tickets go on sale (or come back) for that event or you remove it, whichever comes first. Contact messages are kept while MSB Events deals with them and deleted on request. Site error reports cannot be changed once sent and are kept until MSB Events clears old reports (in the Firebase console).
      </p>

      <h2>Your rights</h2>
      <ul>
        <li>You can correct your name and delete your account on the Profile page, and change the names on your tickets on the Ticket history page. Deleting your account removes your profile and sign-in. Ticket records stay linked to the account for event records unless you ask us to remove them.</li>
        <li>You may ask what information we hold about you, ask us to correct or delete it, or object to how we use it, by contacting {privacyEmail ? <a href={`mailto:${privacyEmail}`} className="link">{privacyEmail}</a> : <ToAdd>MSB Events privacy email</ToAdd>}.</li>
        <li>You may complain to the Information Regulator (South Africa) at inforegulator.org.za.</li>
      </ul>

      <h2>Children</h2>
      <p>Most MSB events are for people aged 18 and over. Family events such as the MSB Fun Walk can include children's tickets, which an adult gets in their own account.</p>

      <h2>Security</h2>
      <p>Data travels over HTTPS. Database rules let people read only their own tickets and let staff see only what their role needs.</p>
    </Doc>
  );
}

export function Cookies() {
  return (
    <Doc title="Cookies">
      <p>The MSB Events website does not use advertising or analytics cookies, and it does not track you across other sites.</p>
      <h2>What is stored on your device</h2>
      <ul>
        <li><strong>Sign-in:</strong> Firebase Authentication keeps you signed in using your browser's storage (IndexedDB). The site also notes in your browser's storage that you are signed in, and whether as staff, so the right menu shows the moment a page opens; that note holds no name, email address or password. Signing out removes both. If you sign in with Google, Google's own sign-in window may use Google cookies.</li>
        <li><strong>Cart:</strong> the tickets in your cart, and any promo code you applied, are kept in your browser's local storage until you check out, remove them or empty the cart.</li>
        <li><strong>Offline tickets:</strong> your tickets, and the site itself, are saved on your device (IndexedDB and a service worker cache) so they open at the gate without signal. Door staff devices keep the ticket list of the event they are scanning for the same reason.</li>
        <li><strong>Bot protection:</strong> when switched on, Google reCAPTCHA may set its own cookies to tell people from bots.</li>
        <li><strong>Small settings:</strong> that you closed the cookie notice or the "add to home screen" offer, whether you ticked "Remember me" (and, if you did, the email address you signed in with and whether you used Google, so the sign-in form is filled in for you next time; "Not you?" on the sign-in page removes it), a copy of the site's wording (contact details, partners, the MSB calendar) so pages open without signal, and the shape (width and height) of event posters you have seen, so their loading placeholder already has the right shape next time. These stay in your browser's local storage and are never sent to anyone.</li>
      </ul>
      <p>These are all needed for the site to work, so there is no consent banner. You can clear them at any time in your browser settings; you will then need to sign in again.</p>
    </Doc>
  );
}
