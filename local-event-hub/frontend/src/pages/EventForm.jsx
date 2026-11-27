import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api, { uploadImage } from '../api/api';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { useMeta } from '../context/MetaContext';
import { useToast } from '../context/ToastContext';
import MapView from '../components/MapView';
import { errMsg, toLocalInput } from '../utils/format';
import { resolveImageUrl } from '../utils/imageUrl';
import Icon from '../components/Icon';

const ACCESS = [['wheelchair', 'acc_wheelchair'], ['accessibleWashroom', 'acc_washroom'], ['parking', 'acc_parking'], ['publicTransport', 'acc_transport'], ['seating', 'acc_seating'], ['familyFriendly', 'acc_family'], ['specialAssistance', 'acc_assist']];

const blank = () => ({
  title: '', description: '', category: 'community', city: '', locality: '', location: '', address: '', lat: '', lng: '',
  date: '', endDate: '', price: '0', capacity: '0', ticketTypes: [], studentDiscount: false, ageRestriction: '',
  contactName: '', contactPhone: '', contactEmail: '', registrationUrl: '', imageUrl: '', gallery: [], videos: [],
  accessibility: { wheelchair: 'unknown', accessibleWashroom: 'unknown', parking: 'unknown', publicTransport: 'unknown', seating: 'unknown', familyFriendly: 'unknown', specialAssistance: 'unknown', notes: '', verified: false },
  translations: { hi: { title: '', description: '' }, pa: { title: '', description: '' } },
  status: 'published',
});

export default function EventForm() {
  const { id } = useParams();
  const editing = Boolean(id);
  const { isAdmin } = useAuth();
  const { t, catName } = useI18n();
  const { categories, cities, reload } = useMeta();
  const toast = useToast();
  const navigate = useNavigate();
  const [f, setF] = useState(blank);
  const [loading, setLoading] = useState(editing);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!editing) return;
    api.get(`/events/${id}`).then((r) => {
      const e = r.data;
      const b = blank();
      setF({
        ...b, ...e,
        date: toLocalInput(e.date), endDate: toLocalInput(e.endDate),
        price: String(e.price ?? 0), capacity: String(e.capacity ?? 0),
        ticketTypes: (e.ticketTypes || []).map((x) => ({ id: x.id, name: x.name, price: String(x.price), quantity: String(x.quantity || 0), description: x.description || '' })),
        lat: e.lat ?? '', lng: e.lng ?? '',
        videos: (e.videos || []).map((v) => ({ title: v.title, url: v.url })),
        accessibility: { ...b.accessibility, ...e.accessibility },
        translations: { hi: { ...b.translations.hi, ...e.translations?.hi }, pa: { ...b.translations.pa, ...e.translations?.pa } },
      });
    }).catch((e) => setError(errMsg(e))).finally(() => setLoading(false));
  }, [id, editing]);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const setAcc = (k) => (e) => setF({ ...f, accessibility: { ...f.accessibility, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value } });
  const setTr = (lang, k) => (e) => setF({ ...f, translations: { ...f.translations, [lang]: { ...f.translations[lang], [k]: e.target.value } } });

  async function pickPoster(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try { setF((x) => ({ ...x, imageUrl: '' })); const url = await uploadImage(file); setF((x) => ({ ...x, imageUrl: url })); }
    catch (err) { toast(errMsg(err, t('uploadFailed')), 'error'); } finally { setUploading(false); e.target.value = ''; }
  }
  async function addGallery(e) {
    const files = [...(e.target.files || [])].slice(0, 12 - f.gallery.length);
    setUploading(true);
    try { const urls = []; for (const file of files) urls.push(await uploadImage(file)); setF((x) => ({ ...x, gallery: [...x.gallery, ...urls] })); }
    catch (err) { toast(errMsg(err, t('uploadFailed')), 'error'); } finally { setUploading(false); e.target.value = ''; }
  }
  function useMyLocation() {
    if (!navigator.geolocation) return toast(t('geoUnsupported'), 'error');
    navigator.geolocation.getCurrentPosition((p) => setF((x) => ({ ...x, lat: p.coords.latitude.toFixed(6), lng: p.coords.longitude.toFixed(6) })), () => toast(t('geoDenied'), 'error'));
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const payload = {
        title: f.title, description: f.description, category: f.category, city: f.city, locality: f.locality, location: f.location, address: f.address,
        lat: f.lat === '' ? '' : Number(f.lat), lng: f.lng === '' ? '' : Number(f.lng),
        date: f.date ? new Date(f.date).toISOString() : '', endDate: f.endDate ? new Date(f.endDate).toISOString() : '',
        price: f.price === '' ? 0 : Number(f.price), capacity: Number(f.capacity || 0), ticketTypes: f.ticketTypes, studentDiscount: f.studentDiscount, ageRestriction: f.ageRestriction,
        contactName: f.contactName, contactPhone: f.contactPhone, contactEmail: f.contactEmail, registrationUrl: f.registrationUrl,
        imageUrl: f.imageUrl, gallery: f.gallery, videos: f.videos.filter((v) => v.url.trim()),
        accessibility: f.accessibility, translations: f.translations,
      };
      if (isAdmin && ['published', 'unpublished'].includes(f.status) && !editing) payload.status = f.status;
      const res = editing ? await api.put(`/events/${id}`, payload) : await api.post('/events', payload);
      toast(!editing && res.data.status === 'pending' ? t('submittedForApproval') : t('eventSaved'));
      reload();
      navigate(res.data.status === 'pending' ? '/my-events' : `/events/${res.data.id}`);
    } catch (err) {
      setError(errMsg(err));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally { setBusy(false); }
  }

  if (loading) return <main className="page"><div className="skeleton" style={{ height: 300 }} /></main>;
  const picked = f.lat !== '' && f.lng !== '' && Number.isFinite(Number(f.lat)) ? [Number(f.lat), Number(f.lng)] : null;
  const city = cities.find((c) => c.name.toLowerCase() === f.city.toLowerCase());

  return (
    <main className="page page-narrow" style={{ maxWidth: 900 }}>
      <h1 className="page-title">{editing ? t('editEvent') : t('createEvent')}</h1>
      {!isAdmin && <p className="page-sub">{t('organizerNote')}</p>}
      {error && <div className="form-error" role="alert" style={{ marginBottom: 16 }}>{error}</div>}
      <form className="stack" onSubmit={submit}>
        <section className="panel">
          <h3>{t('basics')}</h3>
          <div className="form-grid">
            <div className="field full"><label htmlFor="t">{t('title')} *</label><input id="t" type="text" value={f.title} onChange={set('title')} required minLength={3} maxLength={150} /></div>
            <div className="field full"><label htmlFor="d">{t('description')} *</label><textarea id="d" value={f.description} onChange={set('description')} required minLength={10} maxLength={5000} /></div>
            <div className="field"><label htmlFor="cat">{t('category')} *</label>
              <select id="cat" value={f.category} onChange={set('category')}>{categories.map((c) => <option key={c.id} value={c.slug}>{catName(c)}</option>)}</select></div>
            <div className="field"><label htmlFor="ar">{t('ageLimit')}</label><input id="ar" type="text" value={f.ageRestriction} onChange={set('ageRestriction')} placeholder={t('ageExample')} /></div>
            <div className="field"><label htmlFor="sd">{t('startDateTime')} *</label><input id="sd" type="datetime-local" value={f.date} onChange={set('date')} required /></div>
            <div className="field"><label htmlFor="ed">{t('endDateTime')}</label><input id="ed" type="datetime-local" value={f.endDate} min={f.date} onChange={set('endDate')} /></div>
          </div>
        </section>

        <section className="panel">
          <h3>{t('venue')}</h3>
          <div className="form-grid">
            <div className="field"><label htmlFor="v">{t('venueName')} *</label><input id="v" type="text" value={f.location} onChange={set('location')} required /></div>
            <div className="field"><label htmlFor="ad">{t('fullAddress')}</label><input id="ad" type="text" value={f.address} onChange={set('address')} /></div>
            <div className="field"><label htmlFor="ci">{t('city')} *</label><input id="ci" type="text" list="cities" value={f.city} onChange={set('city')} required />
              <datalist id="cities">{cities.map((c) => <option key={c.name} value={c.name} />)}</datalist></div>
            <div className="field"><label htmlFor="lo">{t('locality')}</label><input id="lo" type="text" list="locs" value={f.locality} onChange={set('locality')} />
              <datalist id="locs">{(city?.localities || []).map((l) => <option key={l} value={l} />)}</datalist></div>
            <div className="field"><label htmlFor="la">{t('latitude')}</label><input id="la" type="number" step="any" value={f.lat} onChange={set('lat')} /></div>
            <div className="field"><label htmlFor="ln">{t('longitude')}</label><input id="ln" type="number" step="any" value={f.lng} onChange={set('lng')} /></div>
            <div className="full row">
              <button type="button" className="btn btn-outline btn-sm" onClick={useMyLocation}><Icon name="navigation" /> {t('useMyLocation')}</button>
              {picked && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setF({ ...f, lat: '', lng: '' })}>{t('clearPin')}</button>}
              <span className="hint">{t('pickOnMapHint')}</span>
            </div>
            <div className="full"><MapView className="small" events={[]} picked={picked} center={city?.lat != null ? [city.lat, city.lng] : null} onPick={(la, ln) => setF((x) => ({ ...x, lat: la.toFixed(6), lng: ln.toFixed(6) }))} /></div>
          </div>
        </section>

        <section className="panel">
          <h3>{t('ticketsPricing')}</h3>
          <div className="form-grid">
            <div className="field"><label htmlFor="pr">{t('entryFee')} (₹) *</label><input id="pr" type="number" min="0" step="1" value={f.price} onChange={set('price')} required /><span className="hint">{t('priceHint')}</span></div>
            <div className="field"><label htmlFor="cp">{t('capacity')}</label><input id="cp" type="number" min="0" step="1" value={f.capacity} onChange={set('capacity')} /><span className="hint">{t('capacityHint')}</span></div>
            <div className="full ticket-editor">
              <h4>{t('tt_title')}</h4>
              <p className="hint">{t('tt_hint')}</p>
              {f.ticketTypes.map((x, i) => {
                const up = (k) => (e) => setF({ ...f, ticketTypes: f.ticketTypes.map((y, j) => (j === i ? { ...y, [k]: e.target.value } : y)) });
                return (
                  <div className="tt-row" key={i}>
                    <input aria-label={t('tt_name')} placeholder={t('tt_name')} value={x.name} maxLength={50} onChange={up('name')} required />
                    <input aria-label={t('tt_price')} placeholder={t('tt_price')} type="number" min="0" value={x.price} onChange={up('price')} required />
                    <input aria-label={t('tt_qty')} placeholder={t('tt_qty')} type="number" min="0" value={x.quantity} onChange={up('quantity')} />
                    <input aria-label={t('tt_note')} placeholder={t('tt_note')} value={x.description} maxLength={120} onChange={up('description')} />
                    <button type="button" className="icon-btn" aria-label={t('remove')} onClick={() => setF({ ...f, ticketTypes: f.ticketTypes.filter((_, j) => j !== i) })}><Icon name="trash" /></button>
                  </div>
                );
              })}
              {f.ticketTypes.length < 6 && <button type="button" className="btn btn-outline btn-sm" onClick={() => setF({ ...f, ticketTypes: [...f.ticketTypes, { name: '', price: '', quantity: '0', description: '' }] })}>+ {t('tt_add')}</button>}
            </div>
            <label className="check full"><input type="checkbox" checked={f.studentDiscount} onChange={set('studentDiscount')} /> {t('studentDiscount')}</label>
            <div className="field full"><label htmlFor="ru">{t('registrationLink')}</label><input id="ru" type="url" placeholder="https://" value={f.registrationUrl} onChange={set('registrationUrl')} /></div>
          </div>
        </section>

        <section className="panel">
          <h3>{t('contact')}</h3>
          <div className="form-grid">
            <div className="field"><label htmlFor="cn">{t('contactName')}</label><input id="cn" type="text" value={f.contactName} onChange={set('contactName')} /></div>
            <div className="field"><label htmlFor="cph">{t('phone')}</label><input id="cph" type="tel" value={f.contactPhone} onChange={set('contactPhone')} /></div>
            <div className="field full"><label htmlFor="cem">{t('email')}</label><input id="cem" type="email" value={f.contactEmail} onChange={set('contactEmail')} /></div>
          </div>
        </section>

        <section className="panel">
          <h3>{t('images')}</h3>
          <div className="field">
            <label htmlFor="img">{t('poster')}</label>
            <input id="img" type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={pickPoster} />
            <span className="hint">{t('imageHint')}</span>
            {f.imageUrl && <img className="upload-preview" src={resolveImageUrl(f.imageUrl)} alt="" />}
          </div>
          <div className="field sub-block">
            <label htmlFor="gal">{t('gallery')} ({f.gallery.length}/12)</label>
            <input id="gal" type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif" onChange={addGallery} disabled={f.gallery.length >= 12} />
            <div className="gallery-edit">
              {f.gallery.map((g) => <div key={g}><img src={resolveImageUrl(g)} alt="" /><button type="button" aria-label={t('remove')} onClick={() => setF({ ...f, gallery: f.gallery.filter((x) => x !== g) })}>×</button></div>)}
            </div>
          </div>
          {uploading && <p className="hint">{t('uploading')}</p>}
        </section>

        <section className="panel">
          <h3>{t('videos')}</h3>
          <p className="hint" style={{ marginBottom: 10 }}>{t('videoHint')}</p>
          {f.videos.map((v, i) => (
            <div key={i} className="video-edit">
              <input type="text" value={v.title} placeholder={t('videoTitlePh')} list="vtitles" onChange={(e) => setF({ ...f, videos: f.videos.map((x, n) => (n === i ? { ...x, title: e.target.value } : x)) })} />
              <input type="url" value={v.url} placeholder="https://www.youtube.com/watch?v=…" onChange={(e) => setF({ ...f, videos: f.videos.map((x, n) => (n === i ? { ...x, url: e.target.value } : x)) })} />
              <button type="button" className="btn btn-danger btn-sm" onClick={() => setF({ ...f, videos: f.videos.filter((_, n) => n !== i) })} aria-label={t('remove')}><Icon name="trash" /></button>
            </div>
          ))}
          <datalist id="vtitles">{['Official Trailer', 'Previous Event Highlights', 'Artist Performance', 'Venue Preview'].map((x) => <option key={x} value={x} />)}</datalist>
          <button type="button" className="btn btn-outline btn-sm" disabled={f.videos.length >= 10} onClick={() => setF({ ...f, videos: [...f.videos, { title: '', url: '' }] })}>+ {t('addVideo')}</button>
        </section>

        <section className="panel">
          <h3>{t('accessibility')}</h3>
          <p className="hint" style={{ marginBottom: 12 }}>{t('accFormHint')}</p>
          <div className="form-grid">
            {ACCESS.map(([k, label]) => (
              <div className="field" key={k}><label htmlFor={`a-${k}`}>{t(label)}</label>
                <select id={`a-${k}`} value={f.accessibility[k]} onChange={setAcc(k)}>
                  <option value="unknown">{t('notSpecified')}</option><option value="yes">{t('available')}</option><option value="no">{t('notAvailable')}</option>
                </select></div>
            ))}
            <div className="field full"><label htmlFor="an">{t('notes')}</label><input id="an" type="text" maxLength={500} value={f.accessibility.notes} onChange={setAcc('notes')} /></div>
            {isAdmin ? <label className="check full"><input type="checkbox" checked={Boolean(f.accessibility.verified)} onChange={setAcc('verified')} /> {t('accMarkVerified')}</label>
              : <p className="hint full">{t('accAdminVerifies')}</p>}
          </div>
        </section>

        <section className="panel">
          <h3>{t('translations')}</h3>
          <details className="fold"><summary>हिन्दी (Hindi)</summary>
            <div className="stack"><input type="text" lang="hi" value={f.translations.hi.title} onChange={setTr('hi', 'title')} placeholder={t('title')} /><textarea lang="hi" value={f.translations.hi.description} onChange={setTr('hi', 'description')} placeholder={t('description')} /></div></details>
          <details className="fold" style={{ marginTop: 10 }}><summary>ਪੰਜਾਬੀ (Punjabi)</summary>
            <div className="stack"><input type="text" lang="pa" value={f.translations.pa.title} onChange={setTr('pa', 'title')} placeholder={t('title')} /><textarea lang="pa" value={f.translations.pa.description} onChange={setTr('pa', 'description')} placeholder={t('description')} /></div></details>
          <p className="hint" style={{ marginTop: 8 }}>{t('translationHint')}</p>
        </section>

        {isAdmin && !editing && (
          <section className="panel"><div className="field"><label htmlFor="st">{t('publishState')}</label>
            <select id="st" value={f.status} onChange={set('status')}><option value="published">{t('status_published')}</option><option value="unpublished">{t('status_unpublished')}</option></select></div></section>
        )}

        <div className="row">
          <button className="btn btn-primary" disabled={busy || uploading}>{busy ? t('pleaseWait') : editing ? t('saveChanges') : isAdmin ? t('publish') : t('submitForApproval')}</button>
          <button type="button" className="btn btn-outline" onClick={() => navigate(-1)}>{t('cancel')}</button>
        </div>
      </form>
    </main>
  );
}
