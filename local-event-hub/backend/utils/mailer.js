// Email sender. With SMTP_* variables set it sends real mail through nodemailer.
// Without them it runs in "console" mode: messages are logged, NOT delivered,
// and the campaign records emailMode = 'console' so the UI can say so.
const nodemailer = require('nodemailer');

let transport = null;
let mode = 'console';

function init() {
  if (transport) return;
  if (process.env.SMTP_HOST) {
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: String(process.env.SMTP_SECURE || '').toLowerCase() === 'true',
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    });
    mode = 'smtp';
  } else {
    transport = nodemailer.createTransport({ jsonTransport: true });
    mode = 'console';
  }
}

function emailMode() {
  init();
  return mode;
}

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// `card` = { title, poster, dateLabel, venue, link } (all optional)
function renderHtml({ message, card, unsubscribeUrl }) {
  const c = card || {};
  return `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;background:#0f0f1e;color:#fff;border-radius:12px;overflow:hidden">
${c.poster ? `<img src="${esc(c.poster)}" alt="" style="width:100%;display:block">` : ''}
<div style="padding:20px">
${c.title ? `<h2 style="margin:0 0 8px">${esc(c.title)}</h2>` : ''}
${c.dateLabel ? `<p style="margin:4px 0;color:#c9c3ff">🗓 ${esc(c.dateLabel)}</p>` : ''}
${c.venue ? `<p style="margin:4px 0;color:#c9c3ff">📍 ${esc(c.venue)}</p>` : ''}
<p style="line-height:1.5">${esc(message).replace(/\n/g, '<br>')}</p>
${c.link ? `<p><a href="${esc(c.link)}" style="background:#f9484a;color:#fff;padding:10px 18px;border-radius:4px;text-decoration:none;display:inline-block">View &amp; register</a></p>` : ''}
${unsubscribeUrl ? `<p style="font-size:12px;color:#8b88a8">Don't want these emails? <a href="${esc(unsubscribeUrl)}" style="color:#8b88a8">Unsubscribe</a></p>` : ''}
</div></div>`;
}

async function sendEmail({ to, subject, message, card, unsubscribeUrl }) {
  init();
  const info = await transport.sendMail({
    from: process.env.MAIL_FROM || 'Local Event Hub <no-reply@localeventhub.local>',
    to,
    subject,
    text: `${message}${card?.link ? `\n\n${card.link}` : ''}${unsubscribeUrl ? `\n\nUnsubscribe: ${unsubscribeUrl}` : ''}`,
    html: renderHtml({ message, card, unsubscribeUrl }),
    headers: unsubscribeUrl ? { 'List-Unsubscribe': `<${unsubscribeUrl}>` } : undefined,
  });
  if (mode === 'console') {
    console.log(`[email:console] to=${to} subject="${subject}" (SMTP not configured, nothing delivered)`);
    return { simulated: true };
  }
  if (info.rejected && info.rejected.length) throw new Error(`Rejected: ${info.rejected.join(', ')}`);
  return { simulated: false };
}

module.exports = { sendEmail, emailMode };
