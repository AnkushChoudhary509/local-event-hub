// Small formatting helpers shared by pages. Money is always shown in rupees.
export const HOUR = 3600 * 1000;

export function errMsg(err, fallback = 'Something went wrong') {
  return err?.response?.data?.message || (err?.request && !err?.response ? 'Cannot reach the server. Is the backend running?' : err?.message) || fallback;
}

export function localeFor(lang) {
  return lang === 'hi' ? 'hi-IN' : lang === 'pa' ? 'pa-IN' : 'en-IN';
}

export function fmtDate(d, lang = 'en', opts = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!d) return '';
  return new Date(d).toLocaleDateString(localeFor(lang), opts);
}
export function fmtTime(d, lang = 'en') {
  if (!d) return '';
  return new Date(d).toLocaleTimeString(localeFor(lang), { hour: 'numeric', minute: '2-digit' });
}
export function fmtDateTime(d, lang = 'en') {
  return `${fmtDate(d, lang)}, ${fmtTime(d, lang)}`;
}
export const rupees = (n) => `₹${Number(n).toLocaleString('en-IN')}`;

export function daysLeft(d) {
  return Math.ceil((new Date(d).getTime() - Date.now()) / (24 * HOUR));
}

// "2026-11-10T18:30" in the viewer's local time, for <input type="datetime-local">
export function toLocalInput(d) {
  if (!d) return '';
  const x = new Date(d);
  const pad = (n) => String(n).padStart(2, '0');
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}T${pad(x.getHours())}:${pad(x.getMinutes())}`;
}

export function googleCalendarUrl(ev) {
  const fmt = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const start = new Date(ev.date);
  const end = ev.endDate ? new Date(ev.endDate) : new Date(+start + 2 * HOUR);
  const p = new URLSearchParams({
    action: 'TEMPLATE',
    text: ev.title,
    dates: `${fmt(start)}/${fmt(end)}`,
    details: `${(ev.description || '').slice(0, 500)}\n${window.location.origin}/events/${ev.id}`,
    location: [ev.location, ev.address, ev.city].filter(Boolean).join(', '),
  });
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

export function directionsUrl(ev) {
  if (ev.lat != null && ev.lng != null) return `https://www.google.com/maps/dir/?api=1&destination=${ev.lat},${ev.lng}`;
  const q = [ev.location, ev.address, ev.city].filter(Boolean).join(', ');
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}`;
}

export const ytThumb = (id) => `https://img.youtube.com/vi/${id}/hqdefault.jpg`;
export const ytWatch = (id) => `https://www.youtube.com/watch?v=${id}`;
export const ytEmbed = (id) => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;
