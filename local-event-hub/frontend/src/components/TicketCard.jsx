import { useI18n } from '../i18n/I18nContext';
import { rupees } from '../utils/format';

// One admission ticket with its QR code
export default function TicketCard({ ticket, booking, index, total }) {
  const { t, dateTime } = useI18n();
  const ev = booking.event;
  const state = ticket.void || booking.status === 'cancelled' ? 'void' : ticket.checkedInAt ? 'used' : 'valid';
  return (
    <article className={`ticket ${state}`}>
      <div className="ticket-main">
        <small className="ticket-n">{index + 1} / {total}</small>
        <h3>{ev.title}</h3>
        <p className="ticket-when">{dateTime(ev.date)}</p>
        <p className="muted">{[ev.location, ev.city].filter(Boolean).join(', ')}</p>
        <dl>
          <div><dt>{t('mt_holder')}</dt><dd>{ticket.holderName}</dd></div>
          <div><dt>{t('sb_type')}</dt><dd>{ticket.typeName}</dd></div>
          <div><dt>{t('mt_ticketCode')}</dt><dd className="mono">{ticket.code}</dd></div>
        </dl>
        <span className={`status ${state === 'valid' ? 'published' : state === 'used' ? 'completed' : 'cancelled'}`}>{t(state === 'valid' ? 'mt_valid' : state === 'used' ? 'mt_used' : 'mt_void')}</span>
      </div>
      <div className="ticket-qr">
        {ticket.qr && state !== 'void' ? <img src={ticket.qr} alt={`QR ${ticket.code}`} width="150" height="150" /> : <div className="qr-void" />}
        <small>{t('mt_showQr')}</small>
      </div>
    </article>
  );
}

export function StatusPill({ status }) {
  const { t } = useI18n();
  const cls = { confirmed: 'published', pending: 'pending', cancelled: 'cancelled', expired: 'unpublished', failed: 'rejected' }[status] || '';
  return <span className={`status ${cls}`}>{t(`st_${status}`)}</span>;
}

export { rupees };
