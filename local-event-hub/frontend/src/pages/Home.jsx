import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../api/api';
import socket from '../api/socket';
import { useAuth } from '../context/AuthContext';
import { useMeta } from '../context/MetaContext';
import { useI18n } from '../i18n/I18nContext';
import EventCard, { BookedRing, bookedPct, CardSkeletons } from '../components/EventCard';
import Icon from '../components/Icon';
import { resolveImageUrl } from '../utils/imageUrl';

function Hero({ events, loading }) {
  const { t, evText, date, time } = useI18n();
  const navigate = useNavigate();
  const { isStaff } = useAuth();
  const [i, setI] = useState(0);
  useEffect(() => { setI(0); }, [events.length]);
  useEffect(() => {
    if (events.length < 2) return undefined;
    const timer = setInterval(() => setI((x) => (x + 1) % events.length), 7000);
    return () => clearInterval(timer);
  }, [events.length]);

  if (loading) return <section className="hero"><div className="hero-slide"><div className="skeleton" style={{ height: 300, maxWidth: 470 }} /></div></section>;
  if (!events.length) {
    return (
      <section className="hero">
        <div className="hero-slide hero-empty">
          <span className="tag-gold">{t('heroTag')}</span>
          <h1 className="hero-title">{t('noEventsYet')}</h1>
          <p className="muted">{t('noEventsHint')}</p>
          <Link to={isStaff ? '/create' : '/explore'} className="btn btn-primary">{isStaff ? t('createEvent') : t('navExplore')}</Link>
        </div>
      </section>
    );
  }
  const ev = events[i];
  const img = resolveImageUrl(ev.imageUrl);
  const pct = bookedPct(ev);
  const left = ev.capacity > 0 ? Math.max(0, ev.capacity - (ev.ticketsSold || 0)) : null;
  return (
    <section className="hero" aria-roledescription="carousel">
      <div className="hero-slide" key={ev.id}>
        {img ? <div className="hero-art" style={{ backgroundImage: `url(${img})` }} /> : <div className="hero-art placeholder"><span>♪</span></div>}
        <div className="hero-copy">
          <span className="tag-gold">{ev.price > 0 ? t('heroTag') : t('freeEntry')}</span>
          <h1 className="hero-title">{evText(ev, 'title')}</h1>
          <div className="hero-stats">
            {left !== null && <div className="hero-stat"><b>{left}</b><span>{t('spotLeft')}</span></div>}
            {left !== null && <div className="hero-divider" />}
            {pct !== null ? <div className="hero-stat pct"><b>{pct}%</b><span>{t('booked')}</span></div> : <div className="hero-stat"><b>{ev.price > 0 ? `₹${ev.price}` : t('free')}</b><span>{t('entryFee')}</span></div>}
            <button className="btn btn-primary" onClick={() => navigate(`/events/${ev.id}`)}>{t('getTicket')}</button>
          </div>
          <div className="hero-meta">
            <div className="row">
              <span><Icon name="calendar" />{date(ev.date)}</span>
              <span><Icon name="clock" />{time(ev.date)}{ev.endDate ? ` – ${time(ev.endDate)}` : ''}</span>
            </div>
            <span className="hero-venue"><Icon name="pin" />{[ev.location, ev.city].filter(Boolean).join(', ')}</span>
          </div>
        </div>
      </div>
      {events.length > 1 && (
        <>
          <div className="hero-arrows">
            <button className="arrow-btn" aria-label={t('prev')} onClick={() => setI((i - 1 + events.length) % events.length)}><Icon name="left" /></button>
            <button className="arrow-btn active" aria-label={t('next')} onClick={() => setI((i + 1) % events.length)}><Icon name="right" /></button>
          </div>
          <div className="hero-dots">
            {events.map((e, n) => <button key={e.id} className={n === i ? 'on' : ''} aria-label={`${n + 1}`} onClick={() => setI(n)} />)}
          </div>
        </>
      )}
    </section>
  );
}

const TABS = [
  { key: 'upcoming', params: { sort: 'upcoming' } },
  { key: 'trending', params: { sort: 'popular' } },
  { key: 'recent', params: { sort: 'newest' } },
  { key: 'free', params: { budget: 'free', sort: 'upcoming' } },
];

export default function Home() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { categories } = useMeta();
  const { catName } = useI18n();
  const [hero, setHero] = useState({ items: [], loading: true });
  const [tab, setTab] = useState('upcoming');
  const [list, setList] = useState({ items: [], loading: true, error: '' });
  const [rec, setRec] = useState([]);
  const [fresh, setFresh] = useState(false);

  useEffect(() => {
    api.get('/events/trending').then((r) => setHero({ items: r.data.items.slice(0, 5), loading: false })).catch(() => setHero({ items: [], loading: false }));
  }, []);

  useEffect(() => {
    setList((l) => ({ ...l, loading: true, error: '' }));
    const p = TABS.find((x) => x.key === tab).params;
    api.get('/events', { params: { ...p, limit: 8 } })
      .then((r) => setList({ items: r.data.items, loading: false, error: '' }))
      .catch(() => setList({ items: [], loading: false, error: t('loadFailed') }));
  }, [tab, fresh]); // eslint-disable-line

  useEffect(() => {
    if (!user) { setRec([]); return; }
    api.get('/events/recommended').then((r) => setRec(r.data.items.slice(0, 4))).catch(() => {});
  }, [user]);

  const [newCount, setNewCount] = useState(0);
  useEffect(() => {
    const onNew = () => setNewCount((n) => n + 1);
    socket.on('event:new', onNew);
    return () => socket.off('event:new', onNew);
  }, []);

  const budgets = [
    ['free', t('budgetFree')], ['u200', t('budgetU200')], ['u500', t('budgetU500')],
    ['u1000', t('budgetU1000')], ['1000-5000', t('budget1to5')], ['above5000', t('budgetAbove5')],
  ];

  return (
    <>
      <Hero events={hero.items} loading={hero.loading} />
      <main className="page">
        {newCount > 0 && (
          <div className="banner">
            <span>{t('newEventsAdded', { n: newCount })}</span>
            <button className="btn btn-teal btn-sm" onClick={() => { setNewCount(0); setFresh((f) => !f); }}>{t('refresh')}</button>
          </div>
        )}
        <section>
          <div className="section-head">
            <div><h2>{t('events')}</h2><p>{t('eventsSub')}</p></div>
            <div className="pill-row" role="tablist">
              {TABS.map((x) => <button key={x.key} role="tab" aria-selected={tab === x.key} className={`pill ${tab === x.key ? 'active' : ''}`} onClick={() => setTab(x.key)}>{t(`tab_${x.key}`)}</button>)}
            </div>
          </div>
          {list.loading ? <CardSkeletons n={4} /> : list.error ? <div className="empty"><p>{list.error}</p></div> : list.items.length === 0 ? (
            <div className="empty"><h3>{t('noMatch')}</h3><p>{t('noMatchHint')}</p></div>
          ) : (
            <div className="event-grid">{list.items.slice(0, 8).map((e, i) => <EventCard key={e.id} event={e} index={i} />)}</div>
          )}
          <div className="center" style={{ marginTop: 24 }}><Link to="/explore" className="btn btn-outline">{t('browseAll')}</Link></div>
        </section>

        {rec.length > 0 && (
          <section className="section">
            <div className="section-head"><div><h2>{t('forYou')}</h2><p>{t('forYouSub')}</p></div></div>
            <div className="event-grid">{rec.map((e, i) => <EventCard key={e.id} event={e} index={i} />)}</div>
          </section>
        )}

        <section className="section">
          <div className="section-head"><div><h2>{t('budgetTitle')}</h2><p>{t('budgetSub')}</p></div></div>
          <div className="pill-row">
            {budgets.map(([k, label]) => <Link key={k} to={`/explore?budget=${k}`} className="pill">{label}</Link>)}
            <Link to="/explore?student=true" className="pill">{t('studentDiscount')}</Link>
          </div>
        </section>

        {categories.length > 0 && (
          <section className="section">
            <div className="section-head"><div><h2>{t('categories')}</h2></div></div>
            <div className="pill-row">
              {categories.map((c) => <Link key={c.id} to={`/explore?category=${c.slug}`} className="pill">{catName(c)}</Link>)}
            </div>
          </section>
        )}
      </main>
    </>
  );
}
