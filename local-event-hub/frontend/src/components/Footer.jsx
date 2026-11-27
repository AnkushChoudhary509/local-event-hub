import { Link } from 'react-router-dom';
import { useI18n } from '../i18n/I18nContext';

// Contact number comes from configuration; it is only shown when set.
const PHONE = import.meta.env.VITE_ADMIN_PHONE || '';

export default function Footer() {
  const { t } = useI18n();
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div>
          <div className="brand"><span className="brand-mark">♪</span><span>Local<b>Hub</b></span></div>
          <p style={{ marginTop: 12 }}>{t('footerAbout')}</p>
        </div>
        <div>
          <h4>{t('navExplore')}</h4>
          <Link to="/explore">{t('allEvents')}</Link>
          <Link to="/explore?budget=free">{t('freeEvents')}</Link>
          <Link to="/explore?category=college-fest">{t('collegeFests')}</Link>
          <Link to="/explore?view=map">{t('nearbyMap')}</Link>
        </div>
        <div>
          <h4>{t('account')}</h4>
          <Link to="/login">{t('login')}</Link>
          <Link to="/register">{t('signup')}</Link>
          <Link to="/saved">{t('navSaved')}</Link>
          <Link to="/profile">{t('profile')}</Link>
        </div>
        <div>
          <h4>{t('hostAnEvent')}</h4>
          <p>{t('hostText')}</p>
          {PHONE && <a href={`tel:${PHONE}`}>{t('callAdmin')}: {PHONE}</a>}
        </div>
      </div>
      <div className="footer-bottom">
        <span>© {new Date().getFullYear()} Local Event Hub</span>
        <span>{t('mapCredit')}</span>
      </div>
    </footer>
  );
}
