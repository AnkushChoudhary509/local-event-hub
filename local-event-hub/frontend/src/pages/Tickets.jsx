import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api from '../api/api';
import { useI18n } from '../i18n/I18nContext';
import { useToast } from '../context/ToastContext';
import Icon from '../components/Icon';
import Modal from '../components/Modal';
import TicketCard, { StatusPill } from '../components/TicketCard';
import { downloadFile, blobErrMsg } from '../utils/download';
import { errMsg, rupees } from '../utils/format';
import { resolveImageUrl } from '../utils/imageUrl';

export default function MyTickets() {
  const { t, date, time } = useI18n();
  const [d, setD] = useState({ items: [], loading: true, error: '' });
  useEffect(() => { api.get('/bookings/mine').then((r) => setD({ items: r.data.items, loading: false, error: '' })).catch((e) => setD({ items: [], loading: false, error: errMsg(e) })); }, []);
  const now = Date.now();
  const shown = d.items.filter((b) => b.status !== 'pending' || b.secondsLeft > 0).filter((b) => !(b.status === 'expired' && true));
  const upcoming = shown.filter((b) => b.status === 'confirmed' && new Date(b.event.date).getTime() >= now - 3 * 3600e3 || (b.status === 'pending' && b.secondsLeft > 0));
  const past = shown.filter((b) => !upcoming.includes(b));
  const Row = ({ b }) => {
    const img = resolveImageUrl(b.event.imageUrl);
    return (
      <Link to={`/tickets/${b.id}`} className="booking-row">
        {img ? <img src={img} alt="" loading="lazy" /> : <div className="thumb-fallback"><span>♪</span></div>}
        <div><b>{b.event.title}</b>
          <div className="muted">{date(b.event.date)} · {time(b.event.date)}</div>
          <div className="faint">{t('mt_tickets', { n: b.quantity })} · {b.total ? rupees(b.total) : t('free')} · <span className="mono">{b.bookingCode}</span></div></div>
        <StatusPill status={b.status} />
      </Link>
    );
  };
  return (
    <main className="page">
      <h1 className="page-title">{t('mt_title')}</h1>
      <p className="page-sub">{t('mt_sub')}</p>
      {d.loading ? <div className="skeleton" style={{ height: 160 }} /> : d.error ? <div className="form-error">{d.error}</div> : shown.length === 0 ? (
        <div className="empty"><h3>{t('mt_empty')}</h3><p>{t('mt_emptyHint')}</p><Link className="btn btn-primary" to="/explore">{t('navExplore')}</Link></div>
      ) : (<>
        {upcoming.length > 0 && <><h3>{t('mt_upcoming')}</h3><div className="stack">{upcoming.map((b) => <Row key={b.id} b={b} />)}</div></>}
        {past.length > 0 && <><h3 style={{ marginTop: 28 }}>{t('mt_past')}</h3><div className="stack">{past.map((b) => <Row key={b.id} b={b} />)}</div></>}
      </>)}
    </main>
  );
}

export function TicketView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { t, dateTime } = useI18n();
  const toast = useToast();
  const [b, setB] = useState(null);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.get(`/bookings/${id}`).then((r) => setB(r.data)).catch((e) => setError(e.response?.status === 404 ? t('mt_notFound') : errMsg(e))), [id]); // eslint-disable-line
  useEffect(() => { load(); }, [load]);

  async function download() {
    try { await downloadFile(`/bookings/${id}/ticket.pdf`, `tickets-${b.bookingCode}.pdf`); } catch (e) { toast(await blobErrMsg(e), 'error'); }
  }
  async function cancel() {
    setBusy(true);
    try { setB((await api.post(`/bookings/${id}/cancel`)).data); toast(t('mt_cancelledOk')); setConfirm(false); }
    catch (e) { toast(errMsg(e), 'error'); setConfirm(false); } finally { setBusy(false); }
  }
  if (error) return <main className="page"><div className="empty"><h3>{error}</h3><Link className="btn btn-primary" to="/tickets">{t('mt_title')}</Link></div></main>;
  if (!b) return <main className="page"><div className="skeleton" style={{ height: 300 }} /></main>;
  const confirmed = b.status === 'confirmed';
  return (
    <main className="page">
      <p><Link className="link" to="/tickets">← {t('mt_title')}</Link></p>
      <div className="section-head" style={{ marginTop: 0 }}>
        <div><h1 className="page-title">{b.event.title}</h1>
          <p className="muted">{dateTime(b.event.date)} · {[b.event.location, b.event.city].filter(Boolean).join(', ')}</p></div>
        <StatusPill status={b.status} />
      </div>
      <div className="panel booking-meta">
        <div><small>{t('bk_bookingCode')}</small><b className="mono">{b.bookingCode}</b></div>
        <div><small>{t('bk_total')}</small><b>{b.total ? rupees(b.total) : t('free')}</b></div>
        {b.payment?.method && <div><small>{t('mt_paymentMethod')}</small><b>{b.payment.reference || b.payment.method}</b></div>}
        {b.payment?.txnId && <div><small>{t('bk_txn')}</small><b className="mono">{b.payment.txnId}</b></div>}
      </div>
      {b.payment?.status === 'refunded' && <p className="mock-note"><Icon name="check" /> {t('mt_refund', { amount: rupees(b.total) })}</p>}
      <div className="wizard-actions left">
        {confirmed && <button className="btn btn-primary" onClick={download}><Icon name="download" /> {t('bk_download')}</button>}
        {b.status === 'pending' && b.secondsLeft > 0 && <button className="btn btn-primary" onClick={() => navigate(`/events/${b.eventId}/book?resume=${b.id}`)}>{t('mt_resume')}</button>}
        {b.canCancel && <button className="btn btn-danger" onClick={() => setConfirm(true)}>{t('mt_cancelBooking')}</button>}
        {!b.event.removed && <Link className="btn btn-outline" to={`/events/${b.eventId}`}>{t('viewDetails')}</Link>}
      </div>
      {confirmed && b.canCancel && b.cancelDeadline && <p className="hint">{t('mt_cancelUntil', { d: dateTime(b.cancelDeadline) })}</p>}
      {confirmed && !b.canCancel && !b.tickets.some((x) => x.checkedInAt) && <p className="hint">{t('mt_cantCancel')}</p>}
      <div className="tickets">{b.tickets.map((tk, i) => <TicketCard key={tk.code} ticket={tk} booking={b} index={i} total={b.tickets.length} />)}</div>
      {confirm && <Modal title={t('mt_cancelBooking')} onClose={() => setConfirm(false)} actions={<>
        <button className="btn btn-outline" onClick={() => setConfirm(false)}>{t('mt_keepBooking')}</button>
        <button className="btn btn-danger" disabled={busy} onClick={cancel}>{t('mt_cancelBooking')}</button></>}><p>{t('mt_cancelConfirm')}</p></Modal>}
    </main>
  );
}
