import { useCallback, useEffect, useState } from 'react';
import api from '../api/api';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { useMeta } from '../context/MetaContext';
import { useToast } from '../context/ToastContext';
import { errMsg } from '../utils/format';

const emptyForm = (isAdmin) => ({
  subject: '', message: '', eventId: '',
  channels: { email: true, inApp: true, whatsapp: false },
  audience: { all: isAdmin, city: '', locality: '', interests: [], registeredEventId: '' },
});

function CampaignCard({ c }) {
  const { t, dateTime } = useI18n();
  const [detail, setDetail] = useState(null);
  const s = c.stats || {};
  const done = (s.delivered || 0) + (s.failed || 0) + (s.skipped || 0);
  const pct = s.total ? Math.round((done / s.total) * 100) : c.status === 'done' ? 100 : 0;
  async function toggle() {
    if (detail) return setDetail(null);
    try { setDetail((await api.get(`/campaigns/${c.id}`)).data); } catch { /* ignore */ }
  }
  return (
    <div className="panel" style={{ marginBottom: 14 }}>
      <div className="row row-between">
        <div><b>{c.subject}</b><div className="hint">{c.createdByName} · {dateTime(c.createdAt)}</div></div>
        <span className={`status ${c.status === 'done' ? 'published' : c.status === 'failed' ? 'failed' : 'pending'}`}>{t(`camp_${c.status}`)}</span>
      </div>
      <div className="card-bar" style={{ margin: '12px 0' }}><i style={{ width: `${pct}%` }} /></div>
      <div className="campaign-stats">
        <span>{t('statTotal')}: <b>{s.total}</b></span>
        <span>{t('sent')}: <b>{s.sent}</b></span>
        <span style={{ color: 'var(--teal)' }}>{t('delivered')}: <b>{s.delivered}</b></span>
        <span style={{ color: 'var(--danger)' }}>{t('failed')}: <b>{s.failed}</b></span>
        <span className="muted">{t('skipped')}: <b>{s.skipped}</b></span>
        <button className="btn btn-ghost btn-sm" onClick={toggle}>{detail ? t('hide') : t('details')}</button>
      </div>
      {detail && (
        <div className="sub-block">
          <p style={{ whiteSpace: 'pre-wrap' }}>{detail.message}</p>
          <p className="hint">{t('channels')}: {Object.entries(detail.channels).filter(([, v]) => v).map(([k]) => k).join(', ')}</p>
          {detail.failureReasons?.length > 0 && <div className="form-error">{detail.failureReasons.join(' · ')}</div>}
        </div>
      )}
    </div>
  );
}

export default function Campaigns() {
  const { isAdmin } = useAuth();
  const { t, catName } = useI18n();
  const { categories, cities } = useMeta();
  const toast = useToast();
  const [f, setF] = useState(() => emptyForm(isAdmin));
  const [events, setEvents] = useState([]);
  const [list, setList] = useState({ items: [], emailMode: '', whatsappConfigured: false });
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState('');
  const [testResult, setTestResult] = useState(null);

  useEffect(() => {
    const url = isAdmin ? '/admin/events' : '/events/mine';
    api.get(url, { params: { limit: 100 } }).then((r) => setEvents(r.data.items.filter((e) => ['published', 'cancelled', 'completed'].includes(e.status)))).catch(() => {});
  }, [isAdmin]);
  const loadList = useCallback(() => api.get('/campaigns').then((r) => setList(r.data)).catch(() => {}), []);
  useEffect(() => { loadList(); }, [loadList]);
  // keep progress live while any campaign is still being sent
  const active = list.items.some((c) => ['queued', 'sending'].includes(c.status));
  useEffect(() => { if (!active) return undefined; const timer = setInterval(loadList, 3000); return () => clearInterval(timer); }, [active, loadList]);

  const setA = (patch) => { setF({ ...f, audience: { ...f.audience, ...patch } }); setPreview(null); };
  const setC = (k) => (e) => { setF({ ...f, channels: { ...f.channels, [k]: e.target.checked } }); setPreview(null); };
  const body = () => ({ ...f, audience: isAdmin ? f.audience : { ...f.audience, all: false } });
  const orgEvent = (id) => setF({ ...f, eventId: id, audience: { ...f.audience, registeredEventId: isAdmin ? f.audience.registeredEventId : id } });

  async function doPreview() {
    setBusy('preview');
    try { setPreview((await api.post('/campaigns/preview', body())).data); } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(''); }
  }
  async function doTest() {
    setBusy('test'); setTestResult(null);
    try { setTestResult((await api.post('/campaigns/test', body())).data.results); } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(''); }
  }
  async function send(e) {
    e.preventDefault();
    if (!window.confirm(t('confirmSend'))) return;
    setBusy('send');
    try { await api.post('/campaigns', body()); toast(t('campaignQueued')); setF(emptyForm(isAdmin)); setPreview(null); loadList(); }
    catch (er) { toast(errMsg(er), 'error'); } finally { setBusy(''); }
  }

  const selectedEvent = events.find((e) => e.id === f.eventId);
  const toggleInterest = (s) => setA({ interests: f.audience.interests.includes(s) ? f.audience.interests.filter((x) => x !== s) : [...f.audience.interests, s] });

  return (
    <main className="page">
      <h1 className="page-title">{t('navCampaigns')}</h1>
      <p className="page-sub">{isAdmin ? t('campSubAdmin') : t('campSubOrganizer')}</p>
      <div className="explore" style={{ gridTemplateColumns: 'minmax(0,1.1fr) minmax(0,1fr)' }}>
        <form className="panel stack" onSubmit={send}>
          <h3>{t('newCampaign')}</h3>
          <div className="field"><label htmlFor="cs">{t('subject')}</label><input id="cs" type="text" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} required minLength={3} maxLength={150} /></div>
          <div className="field"><label htmlFor="cm">{t('message')}</label><textarea id="cm" value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} required minLength={5} maxLength={2000} /></div>
          <div className="field"><label htmlFor="ce">{t('relatedEvent')}</label>
            <select id="ce" value={f.eventId} onChange={(e) => orgEvent(e.target.value)} required={!isAdmin}>
              <option value="">{isAdmin ? t('noneOptional') : t('chooseEvent')}</option>{events.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
            </select>
            <span className="hint">{t('eventCardHint')}</span></div>

          <div><label>{t('channels')}</label>
            <label className="check" style={{ marginTop: 6 }}><input type="checkbox" checked={f.channels.inApp} onChange={setC('inApp')} /> {t('prefInApp')}</label>
            <label className="check" style={{ marginTop: 6 }}><input type="checkbox" checked={f.channels.email} onChange={setC('email')} /> {t('prefEmail')} <span className="hint">({list.emailMode === 'smtp' ? 'SMTP' : t('emailConsoleMode')})</span></label>
            <label className="check" style={{ marginTop: 6, opacity: list.whatsappConfigured ? 1 : 0.5 }}><input type="checkbox" disabled={!list.whatsappConfigured} checked={f.channels.whatsapp} onChange={setC('whatsapp')} /> WhatsApp <span className="hint">({list.whatsappConfigured ? t('configured') : t('notConfigured')})</span></label>
          </div>

          {isAdmin ? (
            <div className="sub-block stack">
              <label>{t('audience')}</label>
              <label className="check"><input type="checkbox" checked={f.audience.all} onChange={(e) => setA({ all: e.target.checked })} /> {t('allMembers')}</label>
              <div className="form-grid">
                <div className="field"><label>{t('city')}</label><select value={f.audience.city} onChange={(e) => setA({ city: e.target.value, all: false })}><option value="">–</option>{cities.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}</select></div>
                <div className="field"><label>{t('locality')}</label><input type="text" value={f.audience.locality} onChange={(e) => setA({ locality: e.target.value, all: false })} /></div>
                <div className="field full"><label>{t('registeredFor')}</label><select value={f.audience.registeredEventId} onChange={(e) => setA({ registeredEventId: e.target.value, all: false })}><option value="">–</option>{events.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}</select></div>
              </div>
              <div><label>{t('interests')}</label><div className="chips" style={{ marginTop: 6 }}>{categories.map((c) => <button type="button" key={c.id} className={`chip ${f.audience.interests.includes(c.slug) ? 'active' : ''}`} onClick={() => { toggleInterest(c.slug); }}>{catName(c)}</button>)}</div></div>
            </div>
          ) : <p className="hint">{t('organizerAudienceHint')}</p>}

          {selectedEvent && <div className="access-item"><div><b>{selectedEvent.title}</b><span>{t('cardPreview')}</span></div></div>}

          {preview && <div className="form-ok">{t('previewResult', { total: preview.totalMembers, email: preview.email, inApp: preview.inApp, wa: preview.whatsapp })}</div>}
          {testResult && <div className="form-ok">{Object.entries(testResult).map(([k, v]) => <div key={k}>{k}: {v}</div>)}</div>}

          <div className="row">
            <button type="button" className="btn btn-outline" disabled={Boolean(busy)} onClick={doPreview}>{busy === 'preview' ? '…' : t('previewAudience')}</button>
            <button type="button" className="btn btn-outline" disabled={Boolean(busy)} onClick={doTest}>{busy === 'test' ? '…' : t('sendTest')}</button>
            <button className="btn btn-primary" disabled={Boolean(busy)}>{busy === 'send' ? '…' : t('sendCampaign')}</button>
          </div>
          <p className="hint">{t('campRespect')}</p>
        </form>
        <section>
          <h3>{t('campaignHistory')}</h3>
          {list.items.length === 0 ? <div className="empty">{t('nothingHere')}</div> : list.items.map((c) => <CampaignCard key={c.id} c={c} />)}
        </section>
      </div>
    </main>
  );
}
