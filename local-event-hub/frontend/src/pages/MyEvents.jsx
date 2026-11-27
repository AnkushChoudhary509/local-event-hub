import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/api';
import { useI18n } from '../i18n/I18nContext';
import { errMsg } from '../utils/format';

// Events created by the signed-in organizer/admin, in any status
export default function MyEvents() {
  const { t, dateTime } = useI18n();
  const [d, setD] = useState({ items: [], loading: true, error: '' });
  useEffect(() => { api.get('/events/mine').then((r) => setD({ items: r.data.items, loading: false, error: '' })).catch((e) => setD({ items: [], loading: false, error: errMsg(e) })); }, []);
  return (
    <main className="page">
      <div className="section-head" style={{ marginTop: 0 }}>
        <div><h1 className="page-title">{t('navMyEvents')}</h1><p className="page-sub" style={{ marginBottom: 0 }}>{t('myEventsSub')}</p></div>
        <Link className="btn btn-primary" to="/create">{t('createEvent')}</Link>
      </div>
      {d.loading ? <div className="skeleton" style={{ height: 160 }} /> : d.error ? <div className="form-error">{d.error}</div> : d.items.length === 0 ? <div className="empty"><h3>{t('nothingHere')}</h3></div> : (
        <div className="table-wrap"><table className="data"><thead><tr><th>{t('title')}</th><th>{t('date')}</th><th>{t('status')}</th><th>{t('statRegs')}</th><th>{t('actions')}</th></tr></thead>
          <tbody>{d.items.map((e) => (
            <tr key={e.id}><td className="title-cell"><Link className="link" to={`/events/${e.id}`}>{e.title}</Link></td><td>{dateTime(e.date)}</td>
              <td><span className={`status ${e.status}`}>{t(`status_${e.status}`)}</span></td><td>{e.ticketsSold || 0}{e.capacity ? `/${e.capacity}` : ''}</td>
              <td className="row"><Link className="btn btn-ghost btn-sm" to={`/events/${e.id}/bookings`}>{t('sb_manage')}</Link>{!['cancelled', 'completed'].includes(e.status) && <Link className="btn btn-outline btn-sm" to={`/events/${e.id}/edit`}>{t('edit')}</Link>}</td></tr>
          ))}</tbody></table></div>
      )}
    </main>
  );
}
