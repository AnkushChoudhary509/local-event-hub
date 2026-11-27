import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import api from '../api/api';
import { useI18n } from '../i18n/I18nContext';
import EventCard, { CardSkeletons } from '../components/EventCard';
import { errMsg } from '../utils/format';

export default function OrganizerProfile() {
  const { id } = useParams();
  const { t } = useI18n();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.get(`/organizers/${id}`).then((r) => setD(r.data)).catch((e) => setError(e.response?.status === 404 ? t('organizerNotFound') : errMsg(e)));
  }, [id]); // eslint-disable-line
  if (error) return <main className="page"><div className="empty"><h3>{error}</h3></div></main>;
  if (!d) return <main className="page"><CardSkeletons n={4} /></main>;
  return (
    <main className="page">
      <div className="row" style={{ marginBottom: 8 }}><span className="avatar" style={{ width: 56, height: 56, fontSize: 22 }}>{d.name[0]?.toUpperCase()}</span><div><h1 className="page-title" style={{ margin: 0 }}>{d.name}</h1><span className="muted">{t('organizer')}</span></div></div>
      <section className="section"><div className="section-head"><h2>{t('upcomingEvents')}</h2></div>
        {d.upcoming.length ? <div className="event-grid">{d.upcoming.map((e, i) => <EventCard key={e.id} event={e} index={i} />)}</div> : <div className="empty">{t('noUpcoming')}</div>}</section>
      <section className="section"><div className="section-head"><h2>{t('pastEvents')}</h2></div>
        {d.past.length ? <div className="event-grid">{d.past.map((e, i) => <EventCard key={e.id} event={e} index={i} />)}</div> : <div className="empty">{t('noPast')}</div>}</section>
    </main>
  );
}
