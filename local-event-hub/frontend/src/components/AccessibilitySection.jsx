import { useI18n } from '../i18n/I18nContext';
import Icon from './Icon';

const ITEMS = [
  ['wheelchair', 'wheelchair', 'acc_wheelchair'],
  ['accessibleWashroom', 'droplet', 'acc_washroom'],
  ['parking', 'car', 'acc_parking'],
  ['publicTransport', 'bus', 'acc_transport'],
  ['seating', 'seat', 'acc_seating'],
  ['familyFriendly', 'family', 'acc_family'],
  ['specialAssistance', 'help', 'acc_assist'],
];

// Only admin-verified answers are shown as confirmed. Everything else says "Not specified".
export default function AccessibilitySection({ accessibility = {} }) {
  const { t } = useI18n();
  const verified = Boolean(accessibility.verified);
  return (
    <section className="panel">
      <h3>{t('accessibility')}</h3>
      <p className={`verify-note ${verified ? 'form-ok' : 'muted'}`} style={verified ? undefined : { margin: '0 0 14px' }}>
        {verified ? t('accVerified') : t('accNotVerified')}
      </p>
      <div className="access-grid">
        {ITEMS.map(([key, icon, label]) => {
          const raw = accessibility[key] || 'unknown';
          const v = verified ? raw : 'unknown';
          return (
            <div key={key} className={`access-item ${v === 'unknown' ? '' : v}`}>
              <Icon name={icon} />
              <div>
                <b>{t(label)}</b>
                <span>{v === 'yes' ? t('available') : v === 'no' ? t('notAvailable') : t('notSpecified')}</span>
              </div>
            </div>
          );
        })}
      </div>
      {verified && accessibility.notes && <p style={{ marginTop: 14 }}><b>{t('notes')}:</b> {accessibility.notes}</p>}
    </section>
  );
}
