import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import api from '../api/api';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { useToast } from '../context/ToastContext';
import Icon from '../components/Icon';
import TicketCard from '../components/TicketCard';
import { downloadFile, blobErrMsg } from '../utils/download';
import { errMsg, rupees } from '../utils/format';

const BANKS = ['State Bank of India', 'HDFC Bank', 'ICICI Bank', 'Axis Bank', 'Punjab National Bank', 'Test Bank (always fails)'];
const WALLETS = ['Paytm', 'PhonePe', 'Amazon Pay'];
const STEPS = ['tickets', 'details', 'pay', 'done'];

function Steps({ step }) {
  const { t } = useI18n();
  return (
    <ol className="steps" aria-label={t('bk_title')}>
      {STEPS.map((s, i) => (
        <li key={s} className={i < step ? 'done' : i === step ? 'on' : ''} aria-current={i === step ? 'step' : undefined}>
          <span>{i < step ? <Icon name="check" /> : i + 1}</span>{t(`bk_step_${s}`)}
        </li>
      ))}
    </ol>
  );
}

function Countdown({ expiresAt, onEnd }) {
  const { t } = useI18n();
  const [left, setLeft] = useState(() => Math.max(0, Math.round((expiresAt - Date.now()) / 1000)));
  useEffect(() => {
    const id = setInterval(() => {
      const l = Math.max(0, Math.round((expiresAt - Date.now()) / 1000));
      setLeft(l);
      if (l === 0) { clearInterval(id); onEnd(); }
    }, 1000);
    return () => clearInterval(id);
  }, [expiresAt]); // eslint-disable-line
  const mm = String(Math.floor(left / 60)).padStart(2, '0'), ss = String(left % 60).padStart(2, '0');
  return <div className={`hold-timer ${left < 60 ? 'urgent' : ''}`} role="timer"><Icon name="clock" /> {t('bk_holdTimer', { time: `${mm}:${ss}` })}</div>;
}

export default function Booking() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t, evText, dateTime } = useI18n();
  const toast = useToast();
  const [event, setEvent] = useState(null);
  const [av, setAv] = useState(null);
  const [error, setError] = useState('');
  const [step, setStep] = useState(0);
  const [qty, setQty] = useState({});
  const [holders, setHolders] = useState([]);
  const [code, setCode] = useState('');
  const [quote, setQuote] = useState(null);
  const [couponMsg, setCouponMsg] = useState('');
  const [booking, setBooking] = useState(null);
  const [expired, setExpired] = useState(false);
  const [busy, setBusy] = useState(false);
  const [payErr, setPayErr] = useState('');
  const [method, setMethod] = useState('upi');
  const [pay, setPay] = useState({ upiId: '', number: '', expiry: '', cvv: '', name: '', bank: '', wallet: '' });
  const expiresAt = useRef(0);

  const loadAv = useCallback(() => api.get(`/bookings/availability/${id}`).then((r) => setAv(r.data)), [id]);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const ev = (await api.get(`/events/${id}`)).data;
        if (!alive) return;
        setEvent(ev);
        await loadAv();
        const resume = sp.get('resume');
        if (resume) {
          const b = (await api.get(`/bookings/${resume}`)).data;
          if (b.status === 'pending' && b.eventId === id) {
            setBooking(b); expiresAt.current = Date.now() + b.secondsLeft * 1000; setStep(2);
          }
        }
      } catch (e) { if (alive) setError(e.response?.status === 404 ? t('eventNotFound') : errMsg(e)); }
    })();
    return () => { alive = false; };
  }, [id]); // eslint-disable-line

  const items = av ? av.types.filter((x) => (qty[x.id] || 0) > 0).map((x) => ({ typeId: x.id, qty: qty[x.id] })) : [];
  const count = items.reduce((s, i) => s + i.qty, 0);
  const subtotal = av ? av.types.reduce((s, x) => s + (qty[x.id] || 0) * x.price, 0) : 0;
  const total = quote ? quote.total : subtotal;

  // keep the price in step with the selection (and coupon) via the server's own calculation
  useEffect(() => {
    if (!count || step > 1) { setQuote(null); return; }
    const h = setTimeout(() => {
      api.post('/bookings/quote', { eventId: id, items, couponCode: code.trim() || undefined })
        .then((r) => { setQuote(r.data); setCouponMsg(r.data.couponError || (r.data.couponCode ? t('bk_couponApplied', { code: r.data.couponCode }) : '')); })
        .catch((e) => setCouponMsg(errMsg(e)));
    }, 250);
    return () => clearTimeout(h);
  }, [JSON.stringify(items), code, step]); // eslint-disable-line

  useEffect(() => { // names array follows the number of tickets
    const names = [];
    for (let i = 0; i < count; i++) names.push(holders[i] ?? (i === 0 ? user?.name || '' : ''));
    if (names.length !== holders.length) setHolders(names);
  }, [count]); // eslint-disable-line

  if (error) return <main className="page"><div className="empty"><h3>{error}</h3><Link className="btn btn-primary" to="/explore">{t('navExplore')}</Link></div></main>;
  if (!event || !av) return <main className="page"><div className="skeleton" style={{ height: 320 }} /></main>;
  if (!av.canBook && step < 3) {
    return <main className="page"><div className="empty"><h3>{t('bk_cannotBook', { reason: av.reason })}</h3><Link className="btn btn-primary" to={`/events/${id}`}>{event.title}</Link></div></main>;
  }

  const setQ = (tid, v, max) => setQty((q) => {
    const others = Object.entries(q).filter(([k]) => k !== tid).reduce((s, [, n]) => s + n, 0);
    const cap = Math.min(max ?? 99, av.maxPerBooking - others);
    return { ...q, [tid]: Math.max(0, Math.min(v, cap)) };
  });

  async function createHold() {
    setBusy(true); setPayErr('');
    try {
      const r = await api.post('/bookings', { eventId: id, items, couponCode: code.trim() || undefined, holders });
      setBooking(r.data);
      expiresAt.current = Date.now() + r.data.secondsLeft * 1000;
      setExpired(false);
      setStep(r.data.status === 'confirmed' ? 3 : 2);
    } catch (e) { toast(errMsg(e), 'error'); loadAv().catch(() => {}); } finally { setBusy(false); }
  }

  async function payNow(e) {
    e.preventDefault();
    setBusy(true); setPayErr('');
    try {
      const body = { method };
      if (method === 'upi') body.upiId = pay.upiId;
      if (method === 'card') body.card = { number: pay.number, expiry: pay.expiry, cvv: pay.cvv, name: pay.name };
      if (method === 'netbanking') body.bank = pay.bank;
      if (method === 'wallet') body.wallet = pay.wallet;
      const r = await api.post(`/bookings/${booking.id}/pay`, body);
      setPay((p) => ({ ...p, number: '', cvv: '', expiry: '' }));
      setBooking(r.data); setStep(3);
    } catch (err) {
      const d = err.response?.data;
      setPayErr(errMsg(err) + (d?.attemptsLeft != null ? ` (${t('bk_attemptsLeft', { n: d.attemptsLeft })})` : ''));
      if (err.response?.status === 410 || d?.attemptsLeft === 0) setExpired(true);
    } finally { setBusy(false); }
  }

  async function download() {
    try { await downloadFile(`/bookings/${booking.id}/ticket.pdf`, `tickets-${booking.bookingCode}.pdf`); } catch (e) { toast(await blobErrMsg(e), 'error'); }
  }

  function restart() { setExpired(false); setBooking(null); setStep(0); setPayErr(''); loadAv().catch(() => {}); }
  const field = (k) => ({ value: pay[k], onChange: (e) => setPay({ ...pay, [k]: e.target.value }) });
  const money = (n) => (n === 0 ? t('free') : rupees(n));

  const Summary = (
    <aside className="panel summary">
      <h3>{t('bk_summary')}</h3>
      <p className="sum-event">{evText(event, 'title')}<br /><small className="muted">{dateTime(event.date)}</small></p>
      {(step >= 2 && booking ? booking.items : quote?.items || []).map((it) => (
        <div className="sum-row" key={it.typeId}><span>{it.qty} × {it.name}</span><b>{money(it.qty * it.price)}</b></div>
      ))}
      {count === 0 && step < 2 && <p className="hint">{t('bk_selectOne')}</p>}
      {(() => {
        const s = step >= 2 && booking ? booking : quote;
        if (!s || (step < 2 && !count)) return null;
        return (<>
          <div className="sum-row"><span>{t('bk_subtotal')}</span><span>{money(s.subtotal)}</span></div>
          {s.discount > 0 && <div className="sum-row good"><span>{t('bk_discount')} {s.couponCode && `(${s.couponCode})`}</span><span>− {rupees(s.discount)}</span></div>}
          <div className="sum-row total"><span>{t('bk_total')}</span><b>{money(s.total)}</b></div>
        </>);
      })()}
    </aside>
  );

  return (
    <main className="page">
      <h1 className="page-title">{t('bk_title')}</h1>
      <Steps step={step} />

      {step === 0 && (
        <div className="book-layout">
          <section className="panel">
            <h3>{t('bk_choose')}</h3>
            <div className="tiers">
              {av.types.map((x) => {
                const n = qty[x.id] || 0;
                return (
                  <div key={x.id} className={`tier ${x.soldOut ? 'sold' : ''} ${n ? 'picked' : ''}`}>
                    <div>
                      <b>{x.name}</b>
                      {x.description && <p className="muted">{x.description}</p>}
                      <small className="faint">{x.soldOut ? t('bk_tierSoldOut') : x.remaining !== null ? t('bk_left', { n: x.remaining }) : ''}</small>
                    </div>
                    <div className="tier-price"><b>{money(x.price)}</b>{x.price > 0 && <small>{t('bk_perTicket')}</small>}</div>
                    <div className="stepper" role="group" aria-label={x.name}>
                      <button type="button" aria-label="−" disabled={x.soldOut || n === 0} onClick={() => setQ(x.id, n - 1, x.remaining)}>−</button>
                      <output aria-live="polite">{n}</output>
                      <button type="button" aria-label="+" disabled={x.soldOut || (x.remaining !== null && n >= x.remaining) || count >= av.maxPerBooking} onClick={() => setQ(x.id, n + 1, x.remaining)}>+</button>
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="hint">{t('bk_maxPer', { n: av.maxPerBooking })}</p>
            <div className="wizard-actions"><Link className="btn btn-outline" to={`/events/${id}`}>{t('cancel')}</Link>
              <button className="btn btn-primary" disabled={!count || !quote} onClick={() => setStep(1)}>{t('bk_continue')}</button></div>
          </section>
          {Summary}
        </div>
      )}

      {step === 1 && (
        <div className="book-layout">
          <section className="panel">
            <h3>{t('bk_attendees')}</h3>
            <p className="hint">{t('bk_attendeeHint')}</p>
            <div className="stack">
              {(() => { let n = 0; return items.flatMap((it) => {
                const name = av.types.find((x) => x.id === it.typeId).name;
                return Array.from({ length: it.qty }, () => { const i = n++; return (
                  <div className="field" key={i}><label htmlFor={`h${i}`}>{t('bk_ticketN', { n: i + 1, type: name })}</label>
                    <input id={`h${i}`} value={holders[i] ?? ''} maxLength={60} placeholder={t('bk_holderPh')} onChange={(e) => setHolders((h) => h.map((v, j) => (j === i ? e.target.value : v)))} /></div>
                ); });
              }); })()}
            </div>
            <div className="coupon">
              <label htmlFor="cpn">{t('bk_coupon')}</label>
              <div className="row"><input id="cpn" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder={t('bk_couponPh')} maxLength={20} autoComplete="off" />
                {code && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCode('')}>{t('remove')}</button>}</div>
              {couponMsg && <span className={quote?.couponError ? 'form-error' : 'hint ok'} role="status">{couponMsg}</span>}
            </div>
            <div className="wizard-actions"><button className="btn btn-outline" onClick={() => setStep(0)}>{t('bk_back')}</button>
              <button className="btn btn-primary" disabled={busy} onClick={createHold}>{busy ? t('pleaseWait') : total === 0 ? t('bk_confirmFree') : t('bk_continue')}</button></div>
          </section>
          {Summary}
        </div>
      )}

      {step === 2 && booking && (
        <div className="book-layout">
          <section className="panel">
            {expired ? (
              <div className="empty"><h3>{t('bk_holdExpired')}</h3><button className="btn btn-primary" onClick={restart}>{t('bk_startAgain')}</button></div>
            ) : (<>
              <Countdown expiresAt={expiresAt.current} onEnd={() => setExpired(true)} />
              <h3>{t('bk_payWith')}</h3>
              <div className="pay-methods" role="tablist">
                {['upi', 'card', 'netbanking', 'wallet'].map((m) => (
                  <button key={m} type="button" role="tab" aria-selected={method === m} className={method === m ? 'on' : ''} onClick={() => { setMethod(m); setPayErr(''); }}>{t(`bk_${m}`)}</button>
                ))}
              </div>
              <form onSubmit={payNow} className="stack" autoComplete="off">
                {method === 'upi' && <div className="field"><label htmlFor="upi">{t('bk_upiId')}</label><input id="upi" {...field('upiId')} placeholder="name@okbank" required /></div>}
                {method === 'card' && (<>
                  <div className="field"><label htmlFor="cn">{t('bk_cardNumber')}</label><input id="cn" inputMode="numeric" autoComplete="off" maxLength={23} placeholder="4242 4242 4242 4242" value={pay.number} onChange={(e) => setPay({ ...pay, number: e.target.value.replace(/[^\d ]/g, '').replace(/(\d{4})(?=\d)/g, '$1 ').slice(0, 23) })} required /></div>
                  <div className="form-grid">
                    <div className="field"><label htmlFor="ce">{t('bk_cardExpiry')}</label><input id="ce" inputMode="numeric" placeholder="12/30" maxLength={5} value={pay.expiry} onChange={(e) => { let v = e.target.value.replace(/[^\d]/g, '').slice(0, 4); if (v.length > 2) v = `${v.slice(0, 2)}/${v.slice(2)}`; setPay({ ...pay, expiry: v }); }} required /></div>
                    <div className="field"><label htmlFor="cv">{t('bk_cardCvv')}</label><input id="cv" type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={pay.cvv} onChange={(e) => setPay({ ...pay, cvv: e.target.value.replace(/\D/g, '') })} required /></div>
                  </div>
                  <div className="field"><label htmlFor="cname">{t('bk_cardName')}</label><input id="cname" {...field('name')} maxLength={60} required /></div>
                </>)}
                {method === 'netbanking' && <div className="field"><label htmlFor="bank">{t('bk_chooseBank')}</label>
                  <select id="bank" {...field('bank')} required><option value="">—</option>{BANKS.map((b) => <option key={b}>{b}</option>)}</select></div>}
                {method === 'wallet' && <div className="field"><label htmlFor="wal">{t('bk_chooseWallet')}</label>
                  <select id="wal" {...field('wallet')} required><option value="">—</option>{WALLETS.map((b) => <option key={b}>{b}</option>)}</select></div>}
                {payErr && <div className="form-error" role="alert">{payErr}</div>}
                <p className="mock-note"><Icon name="alert" /> {t('bk_mockNotice')}</p>
                <p className="hint">{t('bk_testHint')}</p>
                <div className="wizard-actions"><button type="button" className="btn btn-outline" disabled={busy} onClick={() => { setStep(1); setPayErr(''); }}>{t('bk_back')}</button>
                  <button className="btn btn-primary" disabled={busy}>{busy ? t('bk_processing') : t('bk_payNow', { amount: rupees(booking.total) })}</button></div>
              </form>
            </>)}
          </section>
          {Summary}
        </div>
      )}

      {step === 3 && booking && (
        <section className="success">
          <div className="success-head"><span className="success-icon"><Icon name="check" /></span>
            <div><h2>{t('bk_success')}</h2><p className="muted">{t('bk_successSub')}</p>
              <p><b>{t('bk_bookingCode')}:</b> <span className="mono">{booking.bookingCode}</span>
                {booking.payment?.txnId && <> · <b>{t('bk_txn')}:</b> <span className="mono">{booking.payment.txnId}</span></>}
                {booking.payment?.method && <> · {t('bk_paidVia', { m: booking.payment.reference || booking.payment.method })}</>}</p></div></div>
          <div className="wizard-actions left">
            <button className="btn btn-primary" onClick={download}><Icon name="download" /> {t('bk_download')}</button>
            <button className="btn btn-outline" onClick={() => navigate(`/tickets/${booking.id}`)}>{t('bk_viewTickets')}</button>
          </div>
          <div className="tickets">{booking.tickets.map((tk, i) => <TicketCard key={tk.code} ticket={tk} booking={booking} index={i} total={booking.tickets.length} />)}</div>
        </section>
      )}
    </main>
  );
}
