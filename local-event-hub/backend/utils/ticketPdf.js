// Builds the downloadable PDF ticket (one page per valid ticket) with a QR code.
// Uses the built-in Helvetica font, so only Latin text can be printed: other scripts become "?".
const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const mongoose = require('mongoose');
const Image = require('../models/Image');

const latin = (s) =>
  String(s ?? '')
    .replace(/₹/g, 'Rs. ')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x20-\x7E -ÿ–—•…]/g, '?');

const fmtDate = (d) => latin(new Date(d).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
const fmtTime = (d) => latin(new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }));

async function loadPoster(imageUrl) {
  const m = /^\/api\/images\/([a-f0-9]{24})$/i.exec(imageUrl || '');
  if (!m || !mongoose.Types.ObjectId.isValid(m[1])) return null;
  const img = await Image.findById(m[1]);
  if (!img || !['image/jpeg', 'image/png'].includes(img.contentType)) return null; // pdfkit reads only JPEG/PNG
  return img.data;
}

async function buildTicketPdf(booking, event) {
  const tickets = booking.tickets.filter((t) => !t.void);
  const poster = await loadPoster(event.imageUrl);
  const doc = new PDFDocument({ size: 'A4', margin: 0, info: { Title: `Tickets ${booking.bookingCode}`, Author: 'Local Event Hub' } });
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  const done = new Promise((resolve, reject) => { doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject); });

  const W = doc.page.width;
  const NAVY = '#0b0b24', PURPLE = '#6a2fd6', CORAL = '#f9484a', TEAL = '#2fd6a6', GOLD = '#e0b84a', INK = '#161632', GREY = '#6b6b85';

  for (let i = 0; i < tickets.length; i++) {
    const t = tickets[i];
    if (i > 0) doc.addPage();
    // header band
    doc.rect(0, 0, W, 120).fill(NAVY);
    doc.rect(0, 120, W, 5).fill(PURPLE);
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(22).text('Local', 40, 40, { continued: true }).fillColor(GOLD).text('Hub');
    doc.fillColor('#c9c3ff').font('Helvetica').fontSize(10).text('E-TICKET', 40, 72, { characterSpacing: 2 });
    doc.fillColor('#c9c3ff').fontSize(10).text(`Ticket ${i + 1} of ${tickets.length}`, 0, 48, { width: W - 40, align: 'right' });
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(12).text(latin(booking.bookingCode), 0, 66, { width: W - 40, align: 'right' });

    let y = 150;
    if (poster) {
      try { doc.image(poster, 40, y, { fit: [W - 80, 190], align: 'center', valign: 'center' }); y += 205; } catch { /* unsupported image: skip */ }
    }
    doc.fillColor(INK).font('Helvetica-Bold').fontSize(24).text(latin(event.title), 40, y, { width: W - 80 });
    y = doc.y + 6;
    doc.fillColor(PURPLE).font('Helvetica-Bold').fontSize(12).text(latin(t.typeName).toUpperCase(), 40, y);
    y = doc.y + 16;

    const row = (label, value) => {
      doc.fillColor(GREY).font('Helvetica').fontSize(8.5).text(label.toUpperCase(), 40, y, { characterSpacing: 1 });
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(12.5).text(latin(value) || '-', 40, y + 12, { width: 300 });
      y = doc.y + 12;
    };
    row('Date', fmtDate(event.date));
    row('Time', `${fmtTime(event.date)}${event.endDate ? ' - ' + fmtTime(event.endDate) : ''}`);
    row('Venue', [event.location, event.address, event.city].filter(Boolean).join(', '));
    row('Ticket holder', t.holderName);
    row('Price', booking.total > 0 ? `Rs. ${Math.round(((booking.items.find((x) => x.typeId === t.typeId) || {}).price || 0))}` : 'Free entry');

    // QR block
    const qr = await QRCode.toBuffer(t.code, { margin: 1, width: 400, errorCorrectionLevel: 'M' });
    const qx = W - 40 - 190;
    const qy = 150 + (poster ? 205 : 0) + 8;
    doc.roundedRect(qx - 10, qy - 10, 210, 250, 8).fill('#f3f1ff');
    doc.image(qr, qx, qy, { width: 190, height: 190 });
    doc.fillColor(INK).font('Helvetica-Bold').fontSize(10).text(latin(t.code), qx - 10, qy + 200, { width: 210, align: 'center', characterSpacing: 1 });
    doc.fillColor(GREY).font('Helvetica').fontSize(8).text('Show this code at the entrance', qx - 10, qy + 218, { width: 210, align: 'center' });

    // footer
    const fy = doc.page.height - 120;
    doc.moveTo(40, fy).lineTo(W - 40, fy).dash(4, { space: 4 }).strokeColor('#c8c4e8').stroke().undash();
    doc.fillColor(GREY).font('Helvetica').fontSize(8.5)
      .text('This ticket is valid for one person and one entry. Keep the QR code private: whoever shows it first is admitted.', 40, fy + 14, { width: W - 80 })
      .text(`Booked by ${latin(booking.userName)}  |  Payment: ${booking.total > 0 ? 'Mock gateway (demo, no real money)' : 'Not required'}`, 40, fy + 40, { width: W - 80 })
      .text('Organizer: ' + latin(event.organizerName) + (event.contactPhone ? '  |  Contact: ' + latin(event.contactPhone) : ''), 40, fy + 54, { width: W - 80 });
    doc.rect(0, doc.page.height - 12, W, 12).fill(NAVY);
    doc.rect(0, doc.page.height - 12, W * 0.35, 12).fill(TEAL);
    doc.rect(W * 0.35, doc.page.height - 12, W * 0.1, 12).fill(CORAL);
  }
  if (!tickets.length) doc.font('Helvetica').fontSize(14).fillColor(INK).text('This booking has no valid tickets.', 40, 60);
  doc.end();
  return done;
}

async function qrDataUrl(text) {
  return QRCode.toDataURL(text, { margin: 1, width: 300, errorCorrectionLevel: 'M' });
}

module.exports = { buildTicketPdf, qrDataUrl };
