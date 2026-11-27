import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useI18n, LANGUAGES } from '../i18n/I18nContext';
import api from '../api/api';
import Icon from './Icon';

function Bell() {
  const { t, dateTime } = useI18n();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState({ items: [], unread: 0 });
  const box = useRef(null);

  const load = () => api.get('/notifications').then((r) => setData(r.data)).catch(() => {});
  useEffect(() => {
    load();
    const timer = setInterval(load, 45000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const close = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  async function openItem(n) {
    setOpen(false);
    if (!n.read) { await api.post(`/notifications/${n.id}/read`).catch(() => {}); load(); }
    if (n.eventId) navigate(`/events/${n.eventId}`);
  }
  async function readAll() {
    await api.post('/notifications/read-all').catch(() => {});
    load();
  }

  return (
    <div className="bell-wrap" ref={box}>
      <button className="icon-btn" aria-label={t('notifications')} onClick={() => { setOpen(!open); if (!open) load(); }}>
        <Icon name="bell" />
        {data.unread > 0 && <span className="bell-count">{data.unread > 9 ? '9+' : data.unread}</span>}
      </button>
      {open && (
        <div className="dropdown">
          <div className="dropdown-head">
            <span>{t('notifications')}</span>
            {data.unread > 0 && <button className="btn btn-ghost btn-sm" onClick={readAll}>{t('markAllRead')}</button>}
          </div>
          <div className="notif-list">
            {data.items.length === 0 && <p className="muted center" style={{ padding: 20, margin: 0 }}>{t('noNotifications')}</p>}
            {data.items.map((n) => (
              <button key={n.id} className={`notif ${n.read ? '' : 'unread'}`} onClick={() => openItem(n)}>
                <b>{n.title}</b>
                <span>{n.body}</span>
                <small>{dateTime(n.createdAt)}</small>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function Navbar() {
  const { user, logout, isAdmin, isStaff } = useAuth();
  const { t, lang, setLang } = useI18n();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const navigate = useNavigate();
  useEffect(() => { setOpen(false); }, [loc.pathname]);

  function changeLang(code) {
    setLang(code);
    if (user) api.put('/auth/profile', { language: code }).catch(() => {});
  }
  const cls = ({ isActive }) => (isActive ? 'active' : '');

  return (
    <header className={`navbar ${open ? 'open' : ''}`}>
      <div className="nav-inner">
        <Link to="/" className="brand" aria-label="Local Event Hub">
          <span className="brand-mark">♪</span>
          <span>Local<b>Hub</b></span>
        </Link>
        <button className="icon-btn nav-toggle" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon name={open ? 'x' : 'menu'} />
        </button>
        <nav className="nav-links" aria-label="Main">
          <NavLink to="/" end className={cls}>{t('navHome')}</NavLink>
          <NavLink to="/explore" className={cls}>{t('navExplore')}</NavLink>
          <NavLink to="/explore?budget=free" className={() => ''}>{t('navFree')}</NavLink>
          {user && <NavLink to="/saved" className={cls}>{t('navSaved')}</NavLink>}
          {user && <NavLink to="/tickets" className={cls}>{t('navTickets')}</NavLink>}
          {isStaff && <NavLink to="/my-events" className={cls}>{t('navMyEvents')}</NavLink>}
          {isStaff && <NavLink to="/campaigns" className={cls}>{t('navCampaigns')}</NavLink>}
          {isAdmin && <NavLink to="/admin" className={cls}>{t('navDashboard')}</NavLink>}
        </nav>
        <div className="nav-actions">
          <select className="lang-select" value={lang} onChange={(e) => changeLang(e.target.value)} aria-label={t('language')}>
            {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>
          {user ? (
            <>
              <Bell />
              <Link to="/profile" className="user-chip" title={t('profile')}>
                <span>{user.name}</span>
                {isStaff && <span className="role-badge">{t(`role_${user.role}`)}</span>}
              </Link>
              <button className="btn btn-outline btn-sm" onClick={() => { logout(); navigate('/'); }}>{t('logout')}</button>
            </>
          ) : (
            <>
              <Link to="/login" className="nav-login">{t('login')}</Link>
              <Link to="/register" className="pill-signup">{t('signup')}</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
