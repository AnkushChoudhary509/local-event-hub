import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../api/api';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { errMsg } from '../utils/format';

export default function Register() {
  const { login } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await api.post('/auth/register', form);
      login(res.data.token, res.data.user);
      navigate('/profile?welcome=1');
    } catch (err) {
      setError(errMsg(err, t('registerFailed')));
    } finally {
      setBusy(false);
    }
  }
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <main className="auth-page">
      <form className="auth-card" onSubmit={submit}>
        <h2>{t('createAccount')}</h2>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="field"><label htmlFor="nm">{t('name')}</label><input id="nm" type="text" required autoComplete="name" value={form.name} onChange={set('name')} /></div>
        <div className="field"><label htmlFor="em">{t('email')}</label><input id="em" type="email" required autoComplete="email" value={form.email} onChange={set('email')} /></div>
        <div className="field"><label htmlFor="pw">{t('password')}</label><input id="pw" type="password" required minLength={6} autoComplete="new-password" value={form.password} onChange={set('password')} /><span className="hint">{t('passwordHint')}</span></div>
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? t('pleaseWait') : t('signup')}</button>
        <p className="auth-switch">{t('haveAccount')} <Link to="/login">{t('login')}</Link></p>
      </form>
    </main>
  );
}
