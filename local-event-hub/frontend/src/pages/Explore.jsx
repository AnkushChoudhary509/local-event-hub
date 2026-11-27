import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../api/api';
import { useI18n } from '../i18n/I18nContext';
import { useMeta } from '../context/MetaContext';
import { useToast } from '../context/ToastContext';
import EventCard, { CardSkeletons } from '../components/EventCard';
import MapView from '../components/MapView';
import Pagination from '../components/Pagination';
import Icon from '../components/Icon';

const BUDGETS = ['free', 'u200', 'u500', 'u1000', '1000-5000', 'above5000'];
const BUDGET_KEY = { free: 'budgetFree', u200: 'budgetU200', u500: 'budgetU500', u1000: 'budgetU1000', '1000-5000': 'budget1to5', above5000: 'budgetAbove5' };

export default function Explore() {
  const { t, catName } = useI18n();
  const { categories, cities } = useMeta();
  const toast = useToast();
  const [sp, setSp] = useSearchParams();
  const [data, setData] = useState({ items: [], total: 0, pages: 1, loading: true, error: '' });
  const [showFilters, setShowFilters] = useState(false);
  const [q, setQ] = useState(sp.get('search') || '');
  const [locating, setLocating] = useState(false);

  const get = (k, d = '') => sp.get(k) ?? d;
  const view = get('view', 'list');
  const page = Math.max(1, parseInt(get('page', '1'), 10) || 1);
  const lat = get('lat'), lng = get('lng');
  const near = lat !== '' && lng !== '';
  const cats = get('category') ? get('category').split(',') : [];
  const city = cities.find((c) => c.name.toLowerCase() === get('city').toLowerCase());

  function setParams(changes, resetPage = true) {
    const next = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(changes)) (v === '' || v === null || v === undefined || v === false) ? next.delete(k) : next.set(k, String(v));
    if (resetPage) next.delete('page');
    setSp(next, { replace: true });
  }

  // search box -> URL after a short pause
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return undefined; }
    const timer = setTimeout(() => setParams({ search: q.trim() }), 400);
    return () => clearTimeout(timer);
  }, [q]); // eslint-disable-line

  const query = sp.toString();
  useEffect(() => {
    let cancelled = false;
    setData((d) => ({ ...d, loading: true, error: '' }));
    const params = Object.fromEntries(sp.entries());
    delete params.view;
    params.limit = view === 'map' ? 48 : 12;
    if (near && !params.radius) params.radius = 25;
    if (!params.sort) params.sort = near ? 'distance' : 'upcoming';
    api.get('/events', { params })
      .then((r) => !cancelled && setData({ ...r.data, loading: false, error: '' }))
      .catch(() => !cancelled && setData({ items: [], total: 0, pages: 1, loading: false, error: t('loadFailed') }));
    return () => { cancelled = true; };
  }, [query]); // eslint-disable-line

  function toggleCat(slug) {
    const next = cats.includes(slug) ? cats.filter((c) => c !== slug) : [...cats, slug];
    setParams({ category: next.join(',') });
  }

  function locate() {
    if (!navigator.geolocation) return toast(t('geoUnsupported'), 'error');
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setParams({ lat: pos.coords.latitude.toFixed(5), lng: pos.coords.longitude.toFixed(5), radius: get('radius', '25'), sort: 'distance', city: '', locality: '' });
      },
      () => { setLocating(false); toast(t('geoDenied'), 'error'); },
      { enableHighAccuracy: false, timeout: 10000 }
    );
  }

  const clearAll = () => { setQ(''); setSp({}, { replace: true }); };
  const hasFilters = [...sp.keys()].some((k) => !['view', 'page'].includes(k));

  const chips = [];
  const addChip = (label, keys) => chips.push({ label, keys });
  if (get('search')) addChip(`“${get('search')}”`, ['search']);
  cats.forEach((c) => addChip(catName(categories.find((x) => x.slug === c)) || c, ['category:' + c]));
  if (get('city')) addChip(get('city'), ['city', 'locality']);
  if (get('locality')) addChip(get('locality'), ['locality']);
  if (get('from') || get('to')) addChip(`${get('from') || '…'} → ${get('to') || '…'}`, ['from', 'to']);
  if (get('budget')) addChip(t(BUDGET_KEY[get('budget')] || 'budgetFree'), ['budget']);
  if (get('minPrice') || get('maxPrice')) addChip(`₹${get('minPrice') || 0} – ${get('maxPrice') ? '₹' + get('maxPrice') : '∞'}`, ['minPrice', 'maxPrice']);
  if (get('student') === 'true') addChip(t('studentDiscount'), ['student']);
  if (near) addChip(`${t('nearMe')} (${get('radius', '25')} km)`, ['lat', 'lng', 'radius']);
  if (get('when') === 'past') addChip(t('pastEvents'), ['when']);

  function removeChip(c) {
    const changes = {};
    for (const k of c.keys) {
      if (k.startsWith('category:')) { changes.category = cats.filter((x) => x !== k.slice(9)).join(','); }
      else { changes[k] = ''; if (k === 'search') setQ(''); }
    }
    setParams(changes);
  }

  const mapCenter = useMemo(() => (near ? [Number(lat), Number(lng)] : city?.lat != null ? [city.lat, city.lng] : null), [near, lat, lng, city]);
  const withCoords = data.items.filter((e) => e.lat != null && e.lng != null);
  const localities = city?.localities || [];

  const filters = (
    <aside className={`filters ${showFilters ? 'open' : ''}`} aria-label={t('filters')}>
      <div className="filter-group">
        <h4>{t('search')}</h4>
        <div className="search-box"><Icon name="search" /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('searchPlaceholder')} /></div>
      </div>
      <div className="filter-group">
        <h4>{t('location')}</h4>
        <div className="stack">
          <select value={get('city')} onChange={(e) => setParams({ city: e.target.value, locality: '', lat: '', lng: '', radius: '' })} aria-label={t('city')}>
            <option value="">{t('allCities')}</option>
            {cities.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
          </select>
          <select value={get('locality')} disabled={!localities.length} onChange={(e) => setParams({ locality: e.target.value })} aria-label={t('locality')}>
            <option value="">{t('allLocalities')}</option>
            {localities.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
          <button className={`btn btn-sm ${near ? 'btn-teal' : 'btn-outline'}`} onClick={near ? () => setParams({ lat: '', lng: '', radius: '', sort: '' }) : locate} disabled={locating}>
            <Icon name="navigation" /> {locating ? t('locating') : near ? t('stopNear') : t('useMyLocation')}
          </button>
          {near && (
            <select value={get('radius', '25')} onChange={(e) => setParams({ radius: e.target.value })} aria-label={t('radius')}>
              {[5, 10, 25, 50, 100, 250].map((r) => <option key={r} value={r}>{t('withinKm', { n: r })}</option>)}
            </select>
          )}
          <p className="hint">{t('locationPrivacy')}</p>
        </div>
      </div>
      <div className="filter-group">
        <h4>{t('category')}</h4>
        <div className="chips">
          {categories.map((c) => <button key={c.id} className={`chip ${cats.includes(c.slug) ? 'active' : ''}`} aria-pressed={cats.includes(c.slug)} onClick={() => toggleCat(c.slug)}>{catName(c)}</button>)}
        </div>
      </div>
      <div className="filter-group">
        <h4>{t('date')}</h4>
        <div className="filter-two">
          <input type="date" value={get('from')} onChange={(e) => setParams({ from: e.target.value })} aria-label={t('from')} />
          <input type="date" value={get('to')} min={get('from')} onChange={(e) => setParams({ to: e.target.value })} aria-label={t('to')} />
        </div>
      </div>
      <div className="filter-group">
        <h4>{t('budget')}</h4>
        <div className="chips">
          {BUDGETS.map((b) => <button key={b} className={`chip ${get('budget') === b ? 'active' : ''}`} aria-pressed={get('budget') === b} onClick={() => setParams({ budget: get('budget') === b ? '' : b, minPrice: '', maxPrice: '' })}>{t(BUDGET_KEY[b])}</button>)}
        </div>
        <div className="filter-two" style={{ marginTop: 10 }}>
          <input type="number" min="0" placeholder={t('minPrice')} value={get('minPrice')} onChange={(e) => setParams({ minPrice: e.target.value, budget: '' })} aria-label={t('minPrice')} />
          <input type="number" min="0" placeholder={t('maxPrice')} value={get('maxPrice')} onChange={(e) => setParams({ maxPrice: e.target.value, budget: '' })} aria-label={t('maxPrice')} />
        </div>
        <label className="check" style={{ marginTop: 10 }}>
          <input type="checkbox" checked={get('student') === 'true'} onChange={(e) => setParams({ student: e.target.checked })} /> {t('studentDiscount')}
        </label>
      </div>
      <div className="filter-group">
        <label className="check"><input type="checkbox" checked={get('when') === 'past'} onChange={(e) => setParams({ when: e.target.checked ? 'past' : '' })} /> {t('pastEvents')}</label>
      </div>
      {hasFilters && <button className="btn btn-outline btn-block" onClick={clearAll}>{t('clearAll')}</button>}
    </aside>
  );

  return (
    <main className="page">
      <h1 className="page-title">{t('navExplore')}</h1>
      <p className="page-sub">{t('exploreSub')}</p>
      <div className="explore">
        {filters}
        <section>
          <div className="results-head">
            <div className="row">
              <button className="btn btn-outline btn-sm filters-toggle" onClick={() => setShowFilters(!showFilters)}><Icon name="filter" /> {t('filters')}</button>
              <b>{data.loading ? '…' : t('resultsCount', { n: data.total })}</b>
            </div>
            <div className="row">
              <select className="sort-select" value={get('sort', near ? 'distance' : 'upcoming')} onChange={(e) => setParams({ sort: e.target.value })} aria-label={t('sortBy')}>
                <option value="upcoming">{t('sort_upcoming')}</option>
                <option value="newest">{t('sort_newest')}</option>
                <option value="popular">{t('sort_popular')}</option>
                <option value="priceLow">{t('sort_priceLow')}</option>
                <option value="priceHigh">{t('sort_priceHigh')}</option>
                {near && <option value="distance">{t('sort_distance')}</option>}
              </select>
              <div className="view-toggle" role="group" aria-label={t('view')}>
                <button className={view === 'list' ? 'on' : ''} onClick={() => setParams({ view: '' }, false)}><Icon name="list" /> {t('listView')}</button>
                <button className={view === 'map' ? 'on' : ''} onClick={() => setParams({ view: 'map' }, false)}><Icon name="map" /> {t('mapView')}</button>
              </div>
            </div>
          </div>
          {chips.length > 0 && (
            <div className="active-filters">
              {chips.map((c, i) => <span key={i} className="chip">{c.label}<button aria-label={t('remove')} onClick={() => removeChip(c)}><Icon name="x" /></button></span>)}
              <button className="btn btn-ghost btn-sm" onClick={clearAll}>{t('clearAll')}</button>
            </div>
          )}

          {data.loading ? <CardSkeletons n={6} /> : data.error ? (
            <div className="empty"><h3>{data.error}</h3></div>
          ) : data.items.length === 0 ? (
            <div className="empty">
              <h3>{t('noMatch')}</h3>
              <p>{t('noMatchHint')}</p>
              {hasFilters && <button className="btn btn-primary" onClick={clearAll}>{t('clearAll')}</button>}
            </div>
          ) : view === 'map' ? (
            <>
              <MapView events={data.items} center={mapCenter} me={near ? [Number(lat), Number(lng)] : null} />
              {withCoords.length < data.items.length && <p className="hint" style={{ marginTop: 10 }}>{t('someNoCoords', { n: data.items.length - withCoords.length })}</p>}
              {data.total > data.items.length && <p className="hint">{t('mapLimit', { n: data.items.length, total: data.total })}</p>}
            </>
          ) : (
            <>
              <div className="event-grid">{data.items.map((e, i) => <EventCard key={e.id} event={e} index={i} />)}</div>
              <Pagination page={page} pages={data.pages} onChange={(p) => { setParams({ page: p }, false); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
            </>
          )}
        </section>
      </div>
    </main>
  );
}
