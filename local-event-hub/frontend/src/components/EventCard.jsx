import { Link, useNavigate } from 'react-router-dom';
import { useI18n } from '../i18n/I18nContext';
import { useMeta } from '../context/MetaContext';
import { useSaved } from '../context/SavedContext';
import { rupees } from '../utils/format';
import { resolveImageUrl } from '../utils/imageUrl';
import Icon from './Icon';

export function BookedRing({ pct }) {
  const { t } = useI18n();
  const r = 24, c = 2 * Math.PI * r;
  const color = pct >= 90 ? 'var(--accent)' : pct >= 60 ? 'var(--gold)' : 'var(--teal)';
  return (
    <div className="ring" aria-label={`${pct}%`}>
      <svg width="58" height="58" viewBox="0 0 58 58">
        <circle className="track" cx="29" cy="29" r={r} fill="none" strokeWidth="3" />
        <circle className="val" cx="29" cy="29" r={r} fill="none" strokeWidth="3" stroke={color} strokeDasharray={c} strokeDashoffset={c - (c * pct) / 100} strokeLinecap="round" />
      </svg>
      <div><b>{pct}%</b><small>{t('booked')}</small></div>
    </div>
  );
}

export const soldOf = (ev) => ev.ticketsSold || 0;
export const bookedPct = (ev) => (ev.capacity > 0 ? Math.min(100, Math.round((soldOf(ev) / ev.capacity) * 100)) : null);

export default function EventCard({ event: ev, index = 0 }) {
  const { t, evText, date, catName } = useI18n();
  const { categories } = useMeta();
  const { ids, toggle } = useSaved();
  const navigate = useNavigate();
  const saved = ids.has(ev.id);
  const img = resolveImageUrl(ev.imageUrl);
  const pct = bookedPct(ev);
  const cat = categories.find((c) => c.slug === ev.category);
  const cancelled = ev.status === 'cancelled';
  const paid = ev.price > 0;
  const to = `/events/${ev.id}`;
  const left = ev.capacity > 0 ? Math.max(0, ev.capacity - soldOf(ev)) : null;

  function book() {
    navigate(`${to}/book`);
  }

  return (
    <article className={`event-card ${cancelled ? 'cancelled' : ''}`} style={{ '--i': index }}>
      <Link to={to} className="card-thumb" aria-label={evText(ev, 'title')}>
        {img ? <img src={img} alt="" loading="lazy" /> : <div className="thumb-fallback"><span>♪</span></div>}
        <div className="card-tags">
          {cancelled && <span className="tag-solid red">{t('cancelled')}</span>}
          {!paid && !cancelled && <span className="tag-solid">{t('freeEntry')}</span>}
          {['college-fest', 'cultural'].includes(ev.category) && <span className="tag-solid gold">{cat ? catName(cat) : ev.category}</span>}
          {ev.studentDiscount && <span className="tag-solid gold">{t('studentDiscount')}</span>}
        </div>
      </Link>
      <button className={`icon-btn card-save ${saved ? 'on' : ''}`} aria-label={saved ? t('unsave') : t('save')} aria-pressed={saved} onClick={() => toggle(ev.id)}>
        <Icon name="bookmark" />
      </button>
      <div className="card-bar"><i style={{ width: `${pct ?? 100}%` }} /></div>
      <div className="card-body">
        <h3><Link to={to}>{evText(ev, 'title')}</Link></h3>
        <div className="card-date">{date(ev.date)}</div>
        <div className="card-lines">
          <span><Icon name="pin" /><em>{[ev.location, ev.city].filter(Boolean).join(', ')}</em></span>
          {left !== null && <span><Icon name="ticket" /><em>{left > 0 ? t('seatsLeft', { n: left }) : t('soldOut')}</em></span>}
          <span className="price-line"><Icon name="calendar" /><em><b>{paid ? rupees(ev.price) : t('free')}</b>{ev.distanceKm != null ? ` · ${ev.distanceKm} km` : ''}</em></span>
        </div>
        {pct !== null ? <BookedRing pct={pct} /> : (
          <div className={`price-badge ${paid ? '' : 'free'}`}>{paid ? rupees(ev.price) : t('free')}</div>
        )}
      </div>
      <div className="card-actions">
        <button className="btn btn-book" disabled={cancelled || left === 0} onClick={book}>{paid ? t('bookNow') : t('register')}</button>
        <Link className="btn btn-outline" to={to}>{t('explore')}</Link>
      </div>
    </article>
  );
}

export function CardSkeletons({ n = 8 }) {
  return (
    <div className="event-grid" aria-busy="true">
      {Array.from({ length: n }, (_, i) => <div key={i} className="skeleton sk-card" />)}
    </div>
  );
}
