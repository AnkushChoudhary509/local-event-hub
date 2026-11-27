import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import api, { API_BASE_URL } from '../api/api';
import socket from '../api/socket';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { useMeta } from '../context/MetaContext';
import { useSaved } from '../context/SavedContext';
import { useToast } from '../context/ToastContext';
import { directionsUrl, errMsg, googleCalendarUrl, rupees } from '../utils/format';
import { resolveImageUrl } from '../utils/imageUrl';
import AccessibilitySection from '../components/AccessibilitySection';
import CommentSection from '../components/CommentSection';
import Icon from '../components/Icon';
import MapView from '../components/MapView';
import Modal from '../components/Modal';
import VideoSection from '../components/VideoSection';

const REMINDERS = [30, 60, 180, 1440, 2880, 10080];
const REPORT_REASONS = ['fake', 'misleading', 'spam', 'inappropriate', 'other'];

function Reviews({ event, registered, onChanged }) {
  const { t, dateTime } = useI18n();
  const toast = useToast();
  const [data, setData] = useState({ items: [], average: 0, count: 0 });
  const [rating, setRating] = useState(5);
  const [text, setText] = useState('');
  const over = event.status === 'completed' || new Date(event.date) <= new Date();
  const load = useCallback(() => api.get(`/events/${event.id}/reviews`).then((r) => setData(r.data)).catch(() => {}), [event.id]);
  useEffect(() => { load(); }, [load]);

  async function submit(e) {
    e.preventDefault();
    try {
      await api.post(`/events/${event.id}/reviews`, { rating, text });
      toast(t('reviewThanks'));
      setText('');
      load();
      onChanged?.();
    } catch (err) { toast(errMsg(err), 'error'); }
  }
  return (
    <section className="panel">
      <h3>{t('reviews')} {data.count > 0 && <span className="stars">★ {data.average} <span className="faint">({data.count})</span></span>}</h3>
      {registered && over ? (
        <form onSubmit={submit} className="stack">
          <div className="star-pick" role="radiogroup" aria-label={t('rating')}>
            {[1, 2, 3, 4, 5].map((n) => <button type="button" key={n} className={n <= rating ? 'on' : ''} aria-label={`${n}`} onClick={() => setRating(n)}>★</button>)}
          </div>
          <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={t('reviewPlaceholder')} maxLength={1000} style={{ minHeight: 80 }} />
          <button className="btn btn-primary">{t('submitReview')}</button>
        </form>
      ) : <p className="hint">{t('reviewRule')}</p>}
      {data.items.map((r) => (
        <div key={r.id} className="review">
          <span className="avatar">{r.userName[0]?.toUpperCase()}</span>
          <div><b>{r.userName}</b> <span className="stars">{'★'.repeat(r.rating)}</span> <span className="faint" style={{ fontSize: 12 }}>{dateTime(r.createdAt)}</span>
            {r.text && <div style={{ overflowWrap: 'anywhere' }}>{r.text}</div>}</div>
        </div>
      ))}
    </section>
  );
}

function Menu({ label, icon, children }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const close = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  return (
    <div className="bell-wrap" ref={ref}>
      <button className="btn btn-outline" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name={icon} /> {label}</button>
      {open && <div className="dropdown" style={{ right: 'auto', left: 0, width: 230 }} onClick={() => setOpen(false)}>{children}</div>}
    </div>
  );
}

export default function EventDetail() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const navigate = useNavigate();
  const { user, isAdmin } = useAuth();
  const { t, evText, date, time, catName } = useI18n();
  const { categories } = useMeta();
  const { ids, toggle } = useSaved();
  const toast = useToast();
  const [event, setEvent] = useState(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(null); // saved item with reminder
  const [report, setReport] = useState(null);
  const bookRef = useRef(null);

  const load = useCallback(() => {
    api.get(`/events/${id}`).then((r) => setEvent(r.data)).catch((e) => setError(e.response?.status === 404 ? t('eventNotFound') : errMsg(e)));
  }, [id]); // eslint-disable-line
  useEffect(() => { setEvent(null); setError(''); load(); }, [load]);

  useEffect(() => {
    const onUpd = (ev) => ev.id === id && setEvent(ev);
    const onDel = (evId) => evId === id && setError(t('eventNotFound'));
    socket.on('event:updated', onUpd);
    socket.on('event:deleted', onDel);
    return () => { socket.off('event:updated', onUpd); socket.off('event:deleted', onDel); };
  }, [id]); // eslint-disable-line

  const isSaved = ids.has(id);
  // reminder settings for this event (only when saved)
  useEffect(() => {
    if (!user || !isSaved) { setSaved(null); return; }
    api.get('/saved').then((r) => setSaved(r.data.items.find((i) => i.event.id === id) || null)).catch(() => {});
  }, [user, isSaved, id]);

  useEffect(() => {
    if (event && sp.get('book') && bookRef.current) bookRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [event, sp]);

  if (error) return <main className="page"><div className="empty"><h3>{error}</h3><Link to="/explore" className="btn btn-primary">{t('navExplore')}</Link></div></main>;
  if (!event) return <main className="page"><div className="skeleton" style={{ height: 340 }} /></main>;

  const registered = Boolean(user && event.attendees.some((a) => a.id === user.id));
  const cancelled = event.status === 'cancelled';
  const hidden = !['published', 'completed', 'cancelled'].includes(event.status);
  const finished = event.status === 'completed' || (event.status === 'published' && new Date(event.endDate || event.date).getTime() < Date.now() - 3 * 3600e3);
  const soldOut = event.capacity > 0 && (event.ticketsSold || 0) >= event.capacity;
  const img = resolveImageUrl(event.imageUrl);
  const cat = categories.find((c) => c.slug === event.category);
  const paid = event.price > 0;
  const canEdit = user && (isAdmin || event.organizerId === user.id);
  const url = `${window.location.origin}/events/${event.id}`;
  const title = evText(event, 'title');
  const left = event.capacity > 0 ? Math.max(0, event.capacity - (event.ticketsSold || 0)) : null;
  const tiers = event.ticketTypes || [];

  async function like() {
    if (!user) { navigate('/login'); return; }
    try { setEvent((await api.post(`/events/${id}/like`)).data); } catch (err) { toast(errMsg(err), 'error'); }
  }
  async function setReminder(enabled, minutes) {
    try {
      const r = await api.put(`/saved/${id}`, { reminder: { enabled, minutesBefore: minutes } });
      setSaved((s) => ({ ...(s || {}), reminder: r.data.reminder }));
      toast(enabled ? t('reminderOn') : t('reminderOff'));
    } catch (err) { toast(errMsg(err), 'error'); }
  }
  async function share(kind) {
    const text = `${title} — ${url}`;
    if (kind === 'copy') { try { await navigator.clipboard.writeText(url); toast(t('linkCopied')); } catch { toast(url); } }
    else if (kind === 'native') { try { await navigator.share({ title, url }); } catch { /* cancelled */ } }
    else {
      const u = { whatsapp: `https://wa.me/?text=${encodeURIComponent(text)}`, facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`, x: `https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encodeURIComponent(url)}` }[kind];
      window.open(u, '_blank', 'noopener');
    }
  }
  async function sendReport() {
    try {
      await api.post(`/events/${id}/report`, report);
      toast(t('reportThanks'));
      setReport(null);
    } catch (err) { toast(errMsg(err), 'error'); }
  }

  const item = (icon, label, value) => value ? (
    <div className="info-item"><Icon name={icon} /><div><small>{label}</small>{value}</div></div>
  ) : null;

  return (
    <main className="page">
      {cancelled && <div className="cancelled-banner">{t('eventCancelledBanner')}</div>}
      {hidden && <div className="cancelled-banner">{t('statusBanner', { s: t(`status_${event.status}`) })}</div>}

      <section className="detail-hero">
        {img ? <img className="poster" src={img} alt={title} /> : <div className="poster-fallback" />}
        <div className="detail-hero-inner">
          <div className="tag-row">
            <span className="tag-gold">{cat ? catName(cat) : event.category}</span>
            {!paid && <span className="tag-solid">{t('freeEntry')}</span>}
            {event.studentDiscount && <span className="tag-solid gold">{t('studentDiscount')}</span>}
            {finished && <span className="tag-solid gold">{t('eventEnded')}</span>}
          </div>
          <h1>{title}</h1>
          <div className="meta-line">
            <span>{date(event.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
            <span>{time(event.date)}{event.endDate ? ` – ${time(event.endDate)}` : ''}</span>
            {event.ratingCount > 0 && <span className="stars">★ {event.ratingAvg} ({event.ratingCount})</span>}
          </div>
        </div>
      </section>

      <div className="detail-actions" ref={bookRef}>
        {!finished && !cancelled && (
          soldOut || hidden ? <button className="btn btn-primary" disabled><Icon name="ticket" /> {soldOut ? t('soldOut') : t('bookTickets')}</button>
            : <Link className="btn btn-primary" to={`/events/${event.id}/book`}><Icon name="ticket" /> {registered ? t('bk_bookMore') : paid ? t('bookTickets') : t('registerNow')}</Link>
        )}
        {registered && <Link className="btn btn-outline active-state" to="/tickets"><Icon name="check" /> {t('navTickets')}</Link>}
        {event.registrationUrl && !finished && !cancelled && (
          <a className="btn btn-book" href={event.registrationUrl} target="_blank" rel="noopener noreferrer"><Icon name="link" /> {t('officialLink')}</a>
        )}
        <button className={`btn btn-outline ${isSaved ? 'active-state' : ''}`} aria-pressed={isSaved} onClick={() => toggle(id)}><Icon name="bookmark" /> {isSaved ? t('saved') : t('save')}</button>
        <Menu label={t('share')} icon="share">
          <button className="notif" onClick={() => share('whatsapp')}><b>WhatsApp</b></button>
          <button className="notif" onClick={() => share('facebook')}><b>Facebook</b></button>
          <button className="notif" onClick={() => share('x')}><b>X (Twitter)</b></button>
          {typeof navigator.share === 'function' && <button className="notif" onClick={() => share('native')}><b>{t('moreShare')}</b></button>}
          <button className="notif" onClick={() => share('copy')}><b>{t('copyLink')}</b></button>
        </Menu>
        <Menu label={t('addToCalendar')} icon="calendar">
          <a className="notif" href={googleCalendarUrl(event)} target="_blank" rel="noopener noreferrer"><b>Google Calendar</b></a>
          <a className="notif" href={`${API_BASE_URL}/events/${event.id}/calendar.ics`} download><b>{t('downloadIcs')}</b></a>
        </Menu>
        <a className="btn btn-outline" href={directionsUrl(event)} target="_blank" rel="noopener noreferrer"><Icon name="navigation" /> {t('getDirections')}</a>
        {event.videos.length > 0 && <a className="btn btn-outline" href="#videos"><Icon name="play" /> {t('watchVideo')}</a>}
        <button className="btn btn-ghost" onClick={like}><Icon name="heart" /> {event.likes.length}</button>
      </div>

      <div className="detail-layout">
        <div className="stack">
          <section className="panel">
            <h3>{t('about')}</h3>
            <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{evText(event, 'description')}</p>
          </section>

          <section className="panel">
            <h3>{t('details')}</h3>
            <div className="info-grid">
              {item('calendar', t('date'), `${date(event.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}`)}
              {item('clock', t('timing'), `${time(event.date)}${event.endDate ? ` – ${time(event.endDate)}` : ` (${t('endNotSpecified')})`}`)}
              {item('pin', t('venue'), [event.location, event.address].filter(Boolean).join(' — '))}
              {item('map', t('cityLocality'), [event.city, event.locality].filter(Boolean).join(' · '))}
              {item('user', t('organizer'), <Link className="link" to={`/organizers/${event.organizerId}`}>{event.organizerName}</Link>)}
              {item('ticket', t('entryFee'), paid ? `${rupees(event.price)}${event.studentDiscount ? ` · ${t('studentDiscount')}` : ''}` : t('freeEntry'))}
              {item('alert', t('ageLimit'), event.ageRestriction || t('notSpecified'))}
              {item('user', t('capacity'), event.capacity > 0 ? t('seatsOf', { left, total: event.capacity }) : t('unlimited'))}
              {item('phone', t('contact'), event.contactPhone ? <a className="link" href={`tel:${event.contactPhone}`}>{event.contactName ? `${event.contactName} · ` : ''}{event.contactPhone}</a> : null)}
              {item('mail', t('email'), event.contactEmail ? <a className="link" href={`mailto:${event.contactEmail}`}>{event.contactEmail}</a> : null)}
            </div>
            {!event.contactPhone && !event.contactEmail && <p className="hint" style={{ marginTop: 12 }}>{t('contactNotSpecified')}</p>}
          </section>

          <AccessibilitySection accessibility={event.accessibility} />
          <VideoSection videos={event.videos} />

          {event.gallery?.length > 0 && (
            <section className="panel">
              <h3>{t('gallery')}</h3>
              <div className="gallery">
                {event.gallery.map((g) => <a key={g} href={resolveImageUrl(g)} target="_blank" rel="noopener noreferrer"><img src={resolveImageUrl(g)} alt="" loading="lazy" /></a>)}
              </div>
            </section>
          )}

          <Reviews event={event} registered={registered} onChanged={load} />
          <CommentSection event={event} onUpdated={setEvent} />
        </div>

        <aside>
          <div className="panel side-card">
            <h3>{t('location')}</h3>
            {event.lat != null ? <MapView className="small" events={[event]} /> : <p className="muted">{t('noMapLocation')}</p>}
            <p style={{ marginTop: 12 }}>{[event.location, event.address, event.city].filter(Boolean).join(', ')}</p>
            <a className="btn btn-outline btn-block" href={directionsUrl(event)} target="_blank" rel="noopener noreferrer"><Icon name="navigation" /> {t('getDirections')}</a>
          </div>

          {tiers.length > 0 && (
            <div className="panel side-card">
              <h3><Icon name="ticket" /> {t('bk_tiers')}</h3>
              {tiers.map((x) => <div className="sum-row" key={x.id}><span>{x.name}{x.description && <small className="faint"> · {x.description}</small>}</span><b>{x.price ? rupees(x.price) : t('free')}</b></div>)}
            </div>
          )}

          {isSaved && !finished && !cancelled && (
            <div className="panel side-card">
              <h3><Icon name="bell" /> {t('reminder')}</h3>
              <label className="check">
                <input type="checkbox" checked={Boolean(saved?.reminder?.enabled)} onChange={(e) => setReminder(e.target.checked, saved?.reminder?.minutesBefore || 1440)} /> {t('remindMe')}
              </label>
              <select style={{ marginTop: 10 }} value={saved?.reminder?.minutesBefore || 1440} disabled={!saved?.reminder?.enabled} onChange={(e) => setReminder(true, Number(e.target.value))} aria-label={t('remindBefore')}>
                {REMINDERS.map((m) => <option key={m} value={m}>{m < 60 ? `${m} ${t('minutes')}` : m < 1440 ? `${m / 60} ${t('hours')}` : `${m / 1440} ${t('days')}`}</option>)}
              </select>
              <p className="hint" style={{ marginTop: 8 }}>{t('reminderHint')}</p>
            </div>
          )}

          <div className="panel side-card">
            <h3>{t('attending', { n: event.registrationCount })}</h3>
            <div className="chips">{event.attendees.slice(0, 12).map((a) => <span key={a.id} className="chip">{a.name}</span>)}</div>
            {event.attendees.length === 0 && <p className="muted">{t('beFirst')}</p>}
          </div>

          <div className="side-card center">
            {canEdit && <Link className="btn btn-outline btn-block" style={{ marginBottom: 8 }} to={`/events/${event.id}/bookings`}><Icon name="list" /> {t('sb_title')}</Link>}
            {canEdit && <Link className="btn btn-outline btn-block" to={`/events/${event.id}/edit`}><Icon name="edit" /> {t('edit')}</Link>}
            {user && <button className="btn btn-ghost btn-sm" style={{ marginTop: 8 }} onClick={() => setReport({ reason: 'fake', details: '' })}><Icon name="flag" /> {t('reportEvent')}</button>}
          </div>
        </aside>
      </div>

      {report && (
        <Modal title={t('reportEvent')} onClose={() => setReport(null)} actions={<>
          <button className="btn btn-outline" onClick={() => setReport(null)}>{t('cancel')}</button>
          <button className="btn btn-danger" onClick={sendReport}>{t('submit')}</button>
        </>}>
          <div className="stack">
            <select value={report.reason} onChange={(e) => setReport({ ...report, reason: e.target.value })}>
              {REPORT_REASONS.map((r) => <option key={r} value={r}>{t(`reason_${r}`)}</option>)}
            </select>
            <textarea value={report.details} onChange={(e) => setReport({ ...report, details: e.target.value })} placeholder={t('reportDetails')} maxLength={1000} />
          </div>
        </Modal>
      )}
    </main>
  );
}
