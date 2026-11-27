import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../api/api';
import { useI18n } from '../i18n/I18nContext';
import { useToast } from '../context/ToastContext';
import { downloadFile, blobErrMsg } from '../utils/download';
import { errMsg, rupees } from '../utils/format';

export default function EventBookings() {
  const { id } = useParams();
  const { t, dateTime } = useI18n();
  const toast = useToast();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [code, setCode] = useState('');
  const [last, setLast] = useState(null);
  const load = useCallback(() => api.get(`/bookings/event/${id}`).then((r) => setD(r.data)).catch((e) => setError(errMsg(e))), [id]);
  useEffect(() => { load(); }, [load]);

  async function checkin(e, c = code, undo = false) {
    e?.preventDefault();
    try {
      const r = await api.post('/bookings/checkin', { code: c, undo });
      setLast({ ok: true, undo, ...r.data, code: c });
      if (!undo) setCode('');
      load();
    } catch (err) { setLast({ ok: false, message: errMsg(err) }); }
  }
  async function csv() {
    try { await downloadFile(`/bookings/event/${id}`, `bookings-${id}.csv`, { format: 'csv' }); } catch (e) { toast(await blobErrMsg(e), 'error'); }
  }
  if (error) return <main className="page"><div className="form-error">{error}</div></main>;
  if (!d) return <main className="page"><div className="skeleton" style={{ height: 240 }} /></main>;
  const s = d.summary;
  return (
    <main className="page">
      <p><Link className="link" to={`/events/${id}`}>← {d.event.title}</Link></p>
      <div className="section-head" style={{ marginTop: 0 }}>
        <div><h1 className="page-title">{t('sb_title')}</h1><p className="page-sub" style={{ marginBottom: 0 }}>{t('sb_sub')}</p></div>
        <button className="btn btn-outline" onClick={csv}>{t('sb_export')}</button>
      </div>
      <div className="stat-grid">
        <div className="stat"><small>{t('sb_bookings')}</small><b>{s.confirmedBookings}</b></div>
        <div className="stat good"><small>{t('sb_sold')}</small><b>{s.ticketsSold}</b></div>
        <div className="stat"><small>{t('sb_checkedIn')}</small><b>{s.checkedIn}</b></div>
        <div className="stat warn"><small>{t('sb_revenue')}</small><b>{rupees(s.revenue)}</b></div>
      </div>
      <section className="panel" style={{ marginTop: 20 }}>
        <h3>{t('sb_checkin')}</h3>
        <form className="row" onSubmit={checkin}>
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase().trim())} placeholder={t('sb_codePh')} aria-label={t('sb_codePh')} maxLength={14} autoFocus />
          <button className="btn btn-primary" disabled={!code}>{t('sb_checkinBtn')}</button>
        </form>
        {last && (
          <div className={`checkin-result ${last.ok ? 'ok' : 'bad'}`} role="status">
            {last.ok ? <><b>{last.undo ? '↩' : '✓'} {t('sb_ok', { name: last.holderName })}</b> · {last.typeName}
              {!last.undo && <button className="btn btn-ghost btn-sm" onClick={() => checkin(null, last.code, true)}>{t('sb_undo')}</button>}</>
              : <><b>✗ {last.message}</b></>}
          </div>
        )}
      </section>
      {d.items.length === 0 ? <div className="empty"><h3>{t('sb_none')}</h3></div> : (
        <div className="table-wrap" style={{ marginTop: 20 }}><table className="data">
          <thead><tr><th>{t('bk_bookingCode')}</th><th>{t('mt_holder')}</th><th>{t('sb_type')}</th><th>{t('mt_ticketCode')}</th><th>{t('sb_bookedBy')}</th><th>{t('status')}</th></tr></thead>
          <tbody>{d.items.flatMap((b) => b.tickets.map((tk) => (
            <tr key={tk.code}><td className="mono">{b.bookingCode}</td><td>{tk.holderName}</td><td>{tk.typeName}</td><td className="mono">{tk.code}</td><td className="muted">{b.userName}</td>
              <td>{tk.void ? <span className="status cancelled">{t('mt_void')}</span> : tk.checkedInAt ? <span className="status completed" title={dateTime(tk.checkedInAt)}>{t('mt_used')}</span> : <span className="status published">{t('mt_valid')}</span>}</td></tr>
          )))}</tbody></table></div>
      )}
    </main>
  );
}
