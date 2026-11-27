import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../api/api';
import { useAuth } from '../context/AuthContext';
import { useI18n, LANGUAGES } from '../i18n/I18nContext';
import { useMeta } from '../context/MetaContext';
import { useToast } from '../context/ToastContext';
import { errMsg } from '../utils/format';

export default function Profile() {
  const { user, setUser } = useAuth();
  const { t, catName, lang, setLang } = useI18n();
  const { categories, cities } = useMeta();
  const toast = useToast();
  const [sp] = useSearchParams();
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user) setF({ name: user.name, phone: user.phone || '', city: user.city || '', locality: user.locality || '', interests: user.interests || [], prefs: { email: true, inApp: true, whatsapp: false, ...user.prefs } });
  }, [user]);
  if (!f) return null;

  const toggleInterest = (s) => setF({ ...f, interests: f.interests.includes(s) ? f.interests.filter((x) => x !== s) : [...f.interests, s] });
  const pref = (k) => (e) => setF({ ...f, prefs: { ...f.prefs, [k]: e.target.checked } });

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.put('/auth/profile', { ...f, language: lang });
      setUser(res.data.user);
      toast(t('profileSaved'));
    } catch (err) { toast(errMsg(err), 'error'); } finally { setBusy(false); }
  }

  return (
    <main className="page page-narrow">
      <h1 className="page-title">{t('profile')}</h1>
      <p className="page-sub">{sp.get('welcome') ? t('welcomeProfile') : user.email}</p>
      <form className="panel stack" onSubmit={save}>
        <div className="form-grid">
          <div className="field"><label htmlFor="n">{t('name')}</label><input id="n" type="text" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></div>
          <div className="field"><label htmlFor="p">{t('phone')}</label><input id="p" type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
          <div className="field"><label htmlFor="c">{t('city')}</label>
            <input id="c" type="text" list="city-list" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} />
            <datalist id="city-list">{cities.map((c) => <option key={c.name} value={c.name} />)}</datalist></div>
          <div className="field"><label htmlFor="l">{t('locality')}</label><input id="l" type="text" value={f.locality} onChange={(e) => setF({ ...f, locality: e.target.value })} /></div>
          <div className="field full"><label htmlFor="lg">{t('language')}</label>
            <select id="lg" value={lang} onChange={(e) => setLang(e.target.value)}>{LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}</select></div>
        </div>
        <div>
          <label>{t('interests')}</label>
          <div className="chips" style={{ marginTop: 8 }}>
            {categories.map((c) => <button type="button" key={c.id} className={`chip ${f.interests.includes(c.slug) ? 'active' : ''}`} aria-pressed={f.interests.includes(c.slug)} onClick={() => toggleInterest(c.slug)}>{catName(c)}</button>)}
          </div>
        </div>
        <div className="sub-block">
          <label>{t('notifPrefs')}</label>
          <label className="check" style={{ marginTop: 8 }}><input type="checkbox" checked={f.prefs.inApp} onChange={pref('inApp')} /> {t('prefInApp')}</label>
          <label className="check" style={{ marginTop: 8 }}><input type="checkbox" checked={f.prefs.email} onChange={pref('email')} /> {t('prefEmail')}</label>
          <label className="check" style={{ marginTop: 8 }}><input type="checkbox" checked={f.prefs.whatsapp} onChange={pref('whatsapp')} /> {t('prefWhatsapp')}</label>
          <p className="hint">{t('prefHint')}</p>
        </div>
        <div><button className="btn btn-primary" disabled={busy}>{busy ? t('pleaseWait') : t('saveChanges')}</button></div>
      </form>
    </main>
  );
}
