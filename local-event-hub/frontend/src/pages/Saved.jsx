import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { API_BASE_URL } from '../api/api';
import { useI18n } from '../i18n/I18nContext';
import { useSaved } from '../context/SavedContext';
import { useToast } from '../context/ToastContext';
import EventCard, { CardSkeletons } from '../components/EventCard';
import Icon from '../components/Icon';
import { errMsg, googleCalendarUrl } from '../utils/format';

export default function Saved() {
  const { t, dateTime } = useI18n();
  const { setIds } = useSaved();
  const toast = useToast();
  const [state, setState] = useState({ items: [], loading: true, error: '' });

  useEffect(() => {
    api.get('/saved')
      .then((r) => setState({ items: r.data.items, loading: false, error: '' }))
      .catch((e) => setState({ items: [], loading: false, error: errMsg(e) }));
  }, []);

  async function remove(id) {
    try {
      await api.delete(`/saved/${id}`);
      setState((s) => ({ ...s, items: s.items.filter((i) => i.event.id !== id) }));
      setIds((prev) => { const n = new Set(prev); n.delete(id); return n; });
      toast(t('removedSaved'));
    } catch (e) { toast(errMsg(e), 'error'); }
  }

  return (
    <main className="page">
      <h1 className="page-title">{t('navSaved')}</h1>
      <p className="page-sub">{t('savedSub')}</p>
      {state.loading ? <CardSkeletons n={4} /> : state.error ? <div className="form-error">{state.error}</div> : state.items.length === 0 ? (
        <div className="empty"><h3>{t('nothingSaved')}</h3><p>{t('nothingSavedHint')}</p><Link to="/explore" className="btn btn-primary">{t('navExplore')}</Link></div>
      ) : (
        <div className="event-grid">
          {state.items.map(({ event, reminder }, i) => (
            <div key={event.id}>
              <EventCard event={event} index={i} />
              <div className="panel" style={{ padding: 12, marginTop: 8, display: 'grid', gap: 8 }}>
                {reminder?.enabled && <span className="hint"><Icon name="bell" /> {t('reminderSet', { when: dateTime(new Date(new Date(event.date).getTime() - reminder.minutesBefore * 60000)) })}</span>}
                <div className="actions">
                  <a className="btn btn-outline btn-sm" href={googleCalendarUrl(event)} target="_blank" rel="noopener noreferrer"><Icon name="calendar" /> Google</a>
                  <a className="btn btn-outline btn-sm" href={`${API_BASE_URL}/events/${event.id}/calendar.ics`} download><Icon name="download" /> ICS</a>
                  <button className="btn btn-danger btn-sm" onClick={() => remove(event.id)}><Icon name="trash" /> {t('remove')}</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
