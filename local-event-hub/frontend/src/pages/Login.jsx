import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../api/api';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { errMsg } from '../utils/format';

export default function Login() {
  const { login } = useAuth();
  const { t, setLang } = useI18n();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await api.post('/auth/login', form);
      login(res.data.token, res.data.user);
      if (res.data.user.language) setLang(res.data.user.language);
      navigate('/');
    } catch (err) {
      setError(errMsg(err, t('loginFailed')));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <form className="auth-card" onSubmit={submit}>
        <h2>{t('welcomeBack')}</h2>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="field"><label htmlFor="em">{t('email')}</label><input id="em" type="email" required autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
        <div className="field"><label htmlFor="pw">{t('password')}</label><input id="pw" type="password" required autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></div>
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? t('pleaseWait') : t('login')}</button>
        <p className="auth-switch">{t('noAccount')} <Link to="/register">{t('signup')}</Link></p>
      </form>
    </main>
  );
}
