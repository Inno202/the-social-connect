import { jsPDF } from 'jspdf';
import { qrDataUrl } from './qr';
import { asset, posterSrc } from './data';
import { ensureMedia } from './media';
import { longDate, rands } from './format';
import type { Ticket } from './types';

type RGB = [number, number, number];
const INK: RGB = [11, 11, 12];
const SOFT: RGB = [85, 85, 90];
const LINE: RGB = [208, 208, 202];
const LIME: RGB = [163, 230, 53];
const LOGO_RATIO = 304 / 132;

/** The ticket strip: 210 x 80 mm (A4 wide), poster on the left, details in the middle, a black tear-off stub with the QR. */
const W = 210;
const H = 80;
const STUB = 56;

async function fetchBlob(url: string): Promise<Blob | null> {
  try {
    const res = await fetch(url, { mode: 'cors' });
    return res.ok ? await res.blob() : null;
  } catch {
    return null;
  }
}
const toDataUrl = (blob: Blob) =>
  new Promise<string | null>((done) => {
    const r = new FileReader();
    r.onload = () => done(typeof r.result === 'string' ? r.result : null);
    r.onerror = () => done(null);
    r.readAsDataURL(blob);
  });

/**
 * The poster panel as a JPEG, with the panel's width / height ratio.
 * The panel takes the poster's own shape (from 7:10 portrait up to square), so the poster fills it exactly: never
 * cropped, no bars. A poster outside that range (very tall, or landscape) is shown whole in the middle of a soft,
 * blurred and darkened copy of itself, instead of black bars.
 */
async function posterPanel(url: string): Promise<{ data: string; ratio: number } | null> {
  const blob = await fetchBlob(url);
  if (!blob) return null;
  try {
    const bmp = await createImageBitmap(blob);
    const own = bmp.width / bmp.height;
    const ratio = Math.min(1, Math.max(0.7, own));
    const ph = 960; // about 300 dpi at 80 mm
    const pw = Math.round(ph * ratio);
    const c = document.createElement('canvas');
    c.width = pw;
    c.height = ph;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    if (Math.abs(own - ratio) < 0.005) {
      ctx.drawImage(bmp, 0, 0, pw, ph);
    } else {
      // Backdrop: the poster covering the panel, blurred by drawing it tiny and scaling it back up (works in every
      // browser), then darkened so the poster in front stands out.
      const cover = Math.max(pw / bmp.width, ph / bmp.height);
      const tiny = document.createElement('canvas');
      tiny.width = 24;
      tiny.height = Math.max(1, Math.round((24 * ph) / pw));
      const tctx = tiny.getContext('2d')!;
      const cw = bmp.width * cover;
      const chh = bmp.height * cover;
      tctx.drawImage(bmp, ((pw - cw) / 2) * (24 / pw), ((ph - chh) / 2) * (24 / pw), cw * (24 / pw), chh * (24 / pw));
      ctx.drawImage(tiny, 0, 0, pw, ph);
      ctx.fillStyle = 'rgba(11, 11, 12, 0.45)';
      ctx.fillRect(0, 0, pw, ph);
      const fit = Math.min(pw / bmp.width, ph / bmp.height);
      const dw = bmp.width * fit;
      const dh = bmp.height * fit;
      ctx.drawImage(bmp, (pw - dw) / 2, (ph - dh) / 2, dw, dh);
    }
    return { data: c.toDataURL('image/jpeg', 0.88), ratio };
  } catch {
    return null;
  }
}

type Face = readonly [family: string, style: string];

/** The site's own fonts, embedded so the ticket looks like the website. Falls back to the built-in PDF fonts. */
async function brandFonts(doc: jsPDF): Promise<{ title: Face; text: Face; strong: Face }> {
  const files = [
    ['BarlowCondensed-ExtraBoldItalic.ttf', 'BarlowCondensed', 'italic'],
    ['Barlow-Regular.ttf', 'Barlow', 'normal'],
    ['Barlow-SemiBold.ttf', 'Barlow', 'bold'],
  ] as const;
  const loaded = await Promise.all(
    files.map(async ([file, family, style]) => {
      const blob = await fetchBlob(asset(`/fonts/${file}`));
      const url = blob && (await toDataUrl(blob));
      if (!url) return false;
      try {
        doc.addFileToVFS(file, url.slice(url.indexOf(',') + 1));
        doc.addFont(file, family, style);
        return true;
      } catch {
        return false;
      }
    }),
  );
  const ok = loaded.every(Boolean);
  return {
    title: ok ? ['BarlowCondensed', 'italic'] : ['helvetica', 'bolditalic'],
    text: ok ? ['Barlow', 'normal'] : ['helvetica', 'normal'],
    strong: ok ? ['Barlow', 'bold'] : ['helvetica', 'bold'],
  };
}

/** One line of text, shortened with "…" if it is wider than `max`. */
function fitLine(doc: jsPDF, text: string, max: number): string {
  if (doc.getTextWidth(text) <= max) return text;
  let s = text;
  while (s.length > 1 && doc.getTextWidth(`${s}…`) > max) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

/** Ticket PDF: the landscape ticket strip (poster, details and holder, QR stub). */
export async function ticketPdf(t: Ticket): Promise<Blob> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [H, W], compress: true });
  doc.setProperties({ title: `${t.eventTitle} ticket`, author: 'MSB Events' });
  const [fonts, poster, black, white, qr] = await Promise.all([
    brandFonts(doc),
    t.poster ? posterPanel(posterSrc(t.poster, 'jpg') || posterSrc(t.poster)) : Promise.resolve(null),
    fetchBlob(asset('/brand/msb-logo-black.png')).then((b) => (b ? toDataUrl(b) : null)),
    fetchBlob(asset('/brand/msb-logo-white.png')).then((b) => (b ? toDataUrl(b) : null)),
    qrDataUrl(t.id, 600),
  ]);
  const font = (f: Face, size: number, color: RGB) => {
    doc.setFont(f[0], f[1]);
    doc.setFontSize(size);
    doc.setTextColor(...color);
  };

  // ---- Poster panel (left, full height) ----
  const pw = poster ? H * poster.ratio : 60;
  if (poster) {
    doc.addImage(poster.data, 'JPEG', 0, 0, pw, H);
    // A hairline edge, so a poster on a white background still reads as its own panel.
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.25);
    doc.line(pw, 0, pw, H);
  } else {
    doc.setFillColor(...INK);
    doc.rect(0, 0, pw, H, 'F');
    if (white) doc.addImage(white, 'PNG', (pw - 36) / 2, (H - 36 / LOGO_RATIO) / 2, 36, 36 / LOGO_RATIO);
  }

  // ---- Details (middle) ----
  const sx = W - STUB; // where the stub starts
  const x = pw + 8;
  const mw = sx - 7 - x;
  if (black) doc.addImage(black, 'PNG', x, 7, 5.2 * LOGO_RATIO, 5.2);

  font(fonts.title, 21, INK);
  const words = doc.splitTextToSize(t.eventTitle.toUpperCase(), mw) as string[];
  const title = words.slice(0, 2);
  if (words.length > 2) title[1] = fitLine(doc, words.slice(1).join(' '), mw);
  let y = 22.5;
  doc.text(title, x, y, { lineHeightFactor: 0.98 });
  y += (title.length - 1) * 7.3 + 6.6;

  font(fonts.strong, 10.5, INK);
  doc.text(fitLine(doc, longDate(t.eventStartsAt), mw), x, y);
  y += 5;
  if (t.venue) {
    font(fonts.text, 9.5, SOFT);
    doc.text(fitLine(doc, t.venue, mw), x, y);
  }

  // Ticket, price and holder: labels over values, in two columns.
  const field = (label: string, value: string, fx: number, fy: number, w: number, note = '') => {
    font(fonts.strong, 6.5, SOFT);
    doc.text(label.toUpperCase(), fx, fy, { charSpace: 0.35 });
    font(fonts.strong, 10, INK);
    doc.text(fitLine(doc, value, w), fx, fy + 4.6);
    if (note) {
      font(fonts.text, 9, SOFT);
      doc.text(fitLine(doc, note, w), fx, fy + 8.9);
    }
  };
  const gy = 47.5;
  const priceW = 20;
  // A seat (VIP tables) goes on its own line under the ticket type.
  field('Ticket', t.typeName, x, gy, mw - priceW - 4, t.seatLabel);
  field('Price', rands(t.price), x + mw - priceW, gy, priceW);
  field(t.seatLabel ? 'Guest' : 'Holder', t.holderName, x, gy + 14, mw);

  // Ticket code, for the door staff if the QR cannot be read.
  doc.setDrawColor(...LINE);
  doc.setLineWidth(0.25);
  doc.line(x, H - 10.5, sx - 7, H - 10.5);
  font(fonts.strong, 6.5, SOFT);
  doc.text('TICKET CODE', x, H - 5.6, { charSpace: 0.35 });
  const codeX = x + doc.getTextWidth('TICKET CODE') + 0.35 * 10 + 3;
  doc.setFont('courier', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...INK);
  doc.text(t.id, codeX, H - 5.6);

  // ---- Stub (right): black, with tear-off notches and a dashed tear line ----
  doc.setFillColor(...INK);
  doc.rect(sx, 0, STUB, H, 'F');
  doc.setDrawColor(...LINE);
  doc.setLineWidth(0.35);
  doc.setLineDashPattern([1.2, 1.4], 0);
  doc.line(sx - 0.2, 6, sx - 0.2, H - 6);
  doc.setLineDashPattern([], 0);
  doc.setFillColor(255, 255, 255);
  doc.circle(sx, 0, 3.6, 'F');
  doc.circle(sx, H, 3.6, 'F');

  const cx = sx + STUB / 2;
  font(fonts.title, 13, LIME);
  doc.text('ADMIT ONE', cx, 13, { align: 'center', charSpace: 0.5 });
  const QR = 38;
  const qy = 18.5;
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(cx - QR / 2 - 2.5, qy - 2.5, QR + 5, QR + 5, 2.5, 2.5, 'F');
  doc.addImage(qr, 'PNG', cx - QR / 2, qy, QR, QR);
  font(fonts.strong, 7.5, [255, 255, 255]);
  doc.text('SCAN AT THE GATE', cx, qy + QR + 9, { align: 'center', charSpace: 0.45 });
  font(fonts.text, 6.8, [190, 190, 186]);
  doc.text('One entry per QR code. Keep it private.', cx, qy + QR + 13.5, { align: 'center' });

  return doc.output('blob');
}

export async function downloadTicket(t: Ticket) {
  await ensureMedia(t.poster);
  const blob = await ticketPdf(t);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `msb-ticket-${t.eventTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}-${t.id.slice(-6)}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
