import { jsPDF } from 'jspdf';
import { qrDataUrl } from './qr';
import { asset, posterSrc } from './data';
import { ensureMedia } from './media';
import { longDate, rands } from './format';
import type { Ticket } from './types';

/** The poster re-encoded as a JPEG at its own shape (never cropped), with its width / height ratio. */
async function posterJpeg(url: string, widthPx = 1000): Promise<{ data: string; ratio: number } | null> {
  try {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) return null;
    const bmp = await createImageBitmap(await res.blob());
    const w = Math.min(widthPx, bmp.width);
    const h = Math.round((w * bmp.height) / bmp.width);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF'; // behind any transparent parts
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bmp, 0, 0, w, h);
    return { data: c.toDataURL('image/jpeg', 0.88), ratio: bmp.width / bmp.height };
  } catch {
    return null;
  }
}

/** Loads a local PNG (keeps its transparency) as a data URL for the PDF. */
async function pngData(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((done) => {
      const r = new FileReader();
      r.onload = () => done(typeof r.result === 'string' ? r.result : null);
      r.onerror = () => done(null);
      r.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}
const LOGO_RATIO = 304 / 132;
const INK: [number, number, number] = [11, 11, 12];
const SOFT: [number, number, number] = [85, 85, 90];
const LIME: [number, number, number] = [163, 230, 53];

/**
 * Ticket PDF shaped like a phone screen (105 mm wide, about 2 : 1 tall), so the whole ticket shows on one screen at
 * the gate and still prints on one page: a black header with the logo, the event poster across the full width at its
 * own shape (never cropped, no bars), the event details, then the holder and ticket details beside a large QR code.
 */
export async function ticketPdf(t: Ticket): Promise<Blob> {
  const W = 105;
  const PAD = 7;
  const HEAD = 14;
  const poster = t.poster ? await posterJpeg(posterSrc(t.poster, 'jpg') || posterSrc(t.poster)) : null;
  // The poster at its own shape, kept between landscape 16:10 and portrait 4:5 so the page stays phone-shaped.
  const ratio = poster ? Math.min(1.6, Math.max(0.8, poster.ratio)) : 0;
  const posterH = poster ? W / ratio : 0;

  // Measure the title first, so the page is exactly as tall as the ticket.
  const probe = new jsPDF({ unit: 'mm', format: [W, 200] });
  probe.setFont('helvetica', 'bolditalic');
  probe.setFontSize(18);
  const title = probe.splitTextToSize(t.eventTitle.toUpperCase(), W - PAD * 2).slice(0, 3) as string[];
  const titleH = title.length * 7.4;
  const eventH = PAD + titleH + 2 + 6 + (t.venue ? 5.5 : 0) + PAD - 2;
  const QR = 40;
  const lowerH = PAD + QR + 9 + PAD;
  const FOOT = 11;
  const H = HEAD + posterH + eventH + lowerH + FOOT;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [W, H] });
  doc.setProperties({ title: `${t.eventTitle} ticket`, author: 'MSB Events' });

  // Header: black band with the logo, and "Admit one".
  doc.setFillColor(...INK);
  doc.rect(0, 0, W, HEAD, 'F');
  const white = await pngData(asset('/brand/msb-logo-white.png'));
  if (white) doc.addImage(white, 'PNG', PAD, (HEAD - 7) / 2, 7 * LOGO_RATIO, 7);
  doc.setTextColor(...LIME);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('ADMIT ONE', W - PAD, HEAD / 2 + 1.4, { align: 'right', charSpace: 0.6 });

  // Poster, full width at its own shape. If its shape had to be limited, the whole poster still shows, centred.
  let y = HEAD;
  if (poster) {
    doc.setFillColor(...INK);
    doc.rect(0, y, W, posterH, 'F');
    const fitW = Math.min(W, posterH * poster.ratio);
    const fitH = fitW / poster.ratio;
    doc.addImage(poster.data, 'JPEG', (W - fitW) / 2, y + (posterH - fitH) / 2, fitW, fitH);
    y += posterH;
  }

  // Event: title, date, venue.
  y += PAD;
  doc.setTextColor(...INK);
  doc.setFont('helvetica', 'bolditalic');
  doc.setFontSize(18);
  doc.text(title, PAD, y + 5.6);
  y += titleH + 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(longDate(t.eventStartsAt), PAD, y + 4);
  y += 6;
  if (t.venue) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...SOFT);
    doc.text((doc.splitTextToSize(t.venue, W - PAD * 2) as string[]).slice(0, 1), PAD, y + 4);
    y += 5.5;
  }
  y += PAD - 2;

  // Tear line.
  doc.setDrawColor(200, 200, 196);
  doc.setLineWidth(0.3);
  doc.setLineDashPattern([1.6, 1.4], 0);
  doc.line(PAD, y, W - PAD, y);
  doc.setLineDashPattern([], 0);

  // Lower part: details on the left, the QR code on the right.
  const top = y + PAD;
  const qx = W - PAD - QR;
  const colW = qx - PAD - 5;
  let ly = top;
  const row = (label: string, value: string, mono = false) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...SOFT);
    doc.text(label.toUpperCase(), PAD, ly + 2.5, { charSpace: 0.3 });
    doc.setFont(mono ? 'courier' : 'helvetica', mono ? 'normal' : 'bold');
    doc.setFontSize(mono ? 7.5 : 10.5);
    doc.setTextColor(...INK);
    const lines = (doc.splitTextToSize(value, colW) as string[]).slice(0, 2);
    doc.text(lines, PAD, ly + 7.2);
    ly += 7.2 + (lines.length - 1) * 4.4 + 4.6;
  };
  row('Ticket', `${t.typeName}${t.seatLabel ? `, ${t.seatLabel}` : ''}`);
  row('Price', rands(t.price));
  row(t.seatLabel ? 'Guest' : 'Holder', t.holderName);
  row('Ticket code', t.id, true);

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...INK);
  doc.setLineWidth(0.5);
  doc.roundedRect(qx - 1.5, top - 1.5, QR + 3, QR + 3, 2, 2, 'FD');
  const qr = await qrDataUrl(t.id, 600);
  doc.addImage(qr, 'PNG', qx, top, QR, QR);
  doc.setTextColor(...INK);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('SCAN AT THE GATE', qx + QR / 2, top + QR + 6.5, { align: 'center', charSpace: 0.4 });

  // Footer: the rules that matter at the gate.
  doc.setFillColor(...INK);
  doc.rect(0, H - FOOT, W, FOOT, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.text('One entry per QR code: the first scan gets in. Keep it private.', W / 2, H - FOOT + 4.6, { align: 'center' });
  doc.setTextColor(...LIME);
  doc.text('Show it on your phone or bring it printed.', W / 2, H - FOOT + 8.2, { align: 'center' });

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
