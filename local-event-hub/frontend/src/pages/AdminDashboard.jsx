import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/api';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { useMeta } from '../context/MetaContext';
import { useToast } from '../context/ToastContext';
import Modal from '../components/Modal';
import Pagination from '../components/Pagination';
import Icon from '../components/Icon';
import { errMsg, rupees } from '../utils/format';

const TABS = ['overview', 'events', 'approvals', 'bookings', 'coupons', 'registrations', 'users', 'reports', 'categories'];

function Stat({ label, value, tone = '', i = 0 }) {
  return <div className={`stat ${tone}`} style={{ '--i': i }}><small>{label}</small><b>{value ?? '–'}</b></div>;
}

function Overview() {
  const { t } = useI18n();
  const [s, setS] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { api.get('/admin/stats').then((r) => setS(r.data)).catch((e) => setErr(errMsg(e))); }, []);
  if (err) return <div className="form-error">{err}</div>;
  if (!s) return <div className="stat-grid">{Array.from({ length: 8 }, (_, i) => <div key={i} className="skeleton" style={{ height: 90 }} />)}</div>;
  const max = Math.max(1, ...s.byCategory.map((c) => c.count));
  return (
    <>
      <div className="stat-grid">
        <Stat i={0} label={t('statTotal')} value={s.totalEvents} />
        <Stat i={1} tone="good" label={t('statUpcoming')} value={s.upcomingEvents} />
        <Stat i={2} label={t('statCompleted')} value={s.completedEvents} />
        <Stat i={3} tone="bad" label={t('statCancelled')} value={s.cancelledEvents} />
        <Stat i={4} label={t('statUsers')} value={s.totalUsers} />
        <Stat i={5} label={t('statRegs')} value={s.totalRegistrations} />
        <Stat i={6} tone="warn" label={t('statPending')} value={s.pendingApprovals} />
        <Stat i={7} tone={s.openReports ? 'bad' : ''} label={t('statReports')} value={s.openReports} />
      </div>
      <div className="form-grid" style={{ marginTop: 24 }}>
        <div className="panel"><h3>{t('eventsByCategory')}</h3>
          {s.byCategory.map((c) => <div className="bar-row" key={c.slug}><span>{c.name}</span><div className="bar"><i style={{ width: `${(c.count / max) * 100}%` }} /></div><b>{c.count}</b></div>)}</div>
        <div className="panel"><h3>{t('topEvents')}</h3>
          {s.topEvents.length === 0 && <p className="muted">–</p>}
          {s.topEvents.map((e) => <div className="bar-row" key={e.id} style={{ gridTemplateColumns: '1fr auto' }}><Link className="link" to={`/events/${e.id}`}>{e.title}</Link><b>{e.registrations}{e.capacity ? ` / ${e.capacity}` : ''}</b></div>)}</div>
      </div>
    </>
  );
}

function EventsTab({ forcedStatus }) {
  const { t, dateTime } = useI18n();
  const toast = useToast();
  const [status, setStatus] = useState(forcedStatus || 'all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [d, setD] = useState({ items: [], pages: 1, total: 0, loading: true });
  const [confirm, setConfirm] = useState(null); // { type, event }
  const [reason, setReason] = useState('');

  const load = useCallback(() => {
    api.get('/admin/events', { params: { status: forcedStatus || status, search, page, limit: 15 } })
      .then((r) => setD({ ...r.data, loading: false })).catch((e) => { toast(errMsg(e), 'error'); setD((x) => ({ ...x, loading: false })); });
  }, [status, search, page, forcedStatus]); // eslint-disable-line
  useEffect(() => { const timer = setTimeout(load, search ? 300 : 0); return () => clearTimeout(timer); }, [load]); // eslint-disable-line

  async function setState(ev, next, extra = {}) {
    try { await api.patch(`/events/${ev.id}/status`, { status: next, ...extra }); toast(t('statusChanged')); load(); }
    catch (e) { toast(errMsg(e), 'error'); }
  }
  async function del(ev) {
    try { await api.delete(`/events/${ev.id}`); toast(t('eventDeleted')); load(); } catch (e) { toast(errMsg(e), 'error'); }
  }
  async function run() {
    const { type, event } = confirm;
    setConfirm(null);
    if (type === 'delete') await del(event);
    else if (type === 'cancel') await setState(event, 'cancelled', { reason });
    else if (type === 'complete') await setState(event, 'completed');
    setReason('');
  }

  return (
    <>
      <div className="toolbar">
        <input className="grow" type="search" placeholder={t('searchPlaceholder')} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        {!forcedStatus && (
          <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            {['all', 'published', 'pending', 'unpublished', 'rejected', 'cancelled', 'completed'].map((s) => <option key={s} value={s}>{s === 'all' ? t('allStatuses') : t(`status_${s}`)}</option>)}
          </select>
        )}
      </div>
      {d.loading ? <div className="skeleton" style={{ height: 200 }} /> : d.items.length === 0 ? <div className="empty">{t('nothingHere')}</div> : (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>{t('title')}</th><th>{t('date')}</th><th>{t('city')}</th><th>{t('entryFee')}</th><th>{t('statRegs')}</th><th>{t('status')}</th><th>{t('actions')}</th></tr></thead>
            <tbody>
              {d.items.map((e) => (
                <tr key={e.id}>
                  <td><div className="title-cell"><Link className="link" to={`/events/${e.id}`}>{e.title}</Link><div className="hint">{e.organizerName}</div></div></td>
                  <td>{dateTime(e.date)}</td><td>{e.city}</td><td>{e.price > 0 ? `₹${e.price}` : t('free')}</td>
                  <td>{e.registrationCount}{e.capacity ? `/${e.capacity}` : ''}</td>
                  <td><span className={`status ${e.status}`}>{t(`status_${e.status}`)}</span></td>
                  <td><div className="actions">
                    <Link className="btn btn-outline btn-sm" to={`/events/${e.id}/edit`}><Icon name="edit" /></Link>
                    {e.status === 'pending' && <><button className="btn btn-teal btn-sm" onClick={() => setState(e, 'published')}>{t('approve')}</button><button className="btn btn-danger btn-sm" onClick={() => setState(e, 'rejected')}>{t('reject')}</button></>}
                    {['unpublished', 'rejected'].includes(e.status) && <button className="btn btn-teal btn-sm" onClick={() => setState(e, 'published')}>{t('publish')}</button>}
                    {e.status === 'published' && <button className="btn btn-outline btn-sm" onClick={() => setState(e, 'unpublished')}>{t('unpublish')}</button>}
                    {e.status === 'published' && <button className="btn btn-outline btn-sm" onClick={() => setConfirm({ type: 'complete', event: e })}>{t('markCompleted')}</button>}
                    {['published', 'unpublished'].includes(e.status) && <button className="btn btn-danger btn-sm" onClick={() => setConfirm({ type: 'cancel', event: e })}>{t('cancelEvent')}</button>}
                    <button className="btn btn-danger btn-sm" aria-label={t('delete')} onClick={() => setConfirm({ type: 'delete', event: e })}><Icon name="trash" /></button>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} pages={d.pages} onChange={setPage} />
      {confirm && (
        <Modal title={t(`confirm_${confirm.type}`)} onClose={() => setConfirm(null)} actions={<>
          <button className="btn btn-outline" onClick={() => setConfirm(null)}>{t('cancel')}</button>
          <button className="btn btn-danger" onClick={run}>{t('confirm')}</button></>}>
          <p><b>{confirm.event.title}</b></p>
          <p className="muted">{t(`confirmText_${confirm.type}`)}</p>
          {confirm.type === 'cancel' && <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('cancelReason')} maxLength={200} />}
        </Modal>
      )}
    </>
  );
}

function RegistrationsTab() {
  const { t, dateTime } = useI18n();
  const [events, setEvents] = useState([]);
  const [eventId, setEventId] = useState('');
  const [page, setPage] = useState(1);
  const [d, setD] = useState({ items: [], pages: 1, total: 0, loading: true });
  useEffect(() => { api.get('/admin/events', { params: { limit: 100 } }).then((r) => setEvents(r.data.items)).catch(() => {}); }, []);
  useEffect(() => {
    setD((x) => ({ ...x, loading: true }));
    api.get('/admin/registrations', { params: { eventId, page, limit: 30 } }).then((r) => setD({ ...r.data, loading: false })).catch(() => setD((x) => ({ ...x, loading: false })));
  }, [eventId, page]);
  return (
    <>
      <div className="toolbar">
        <select className="grow" value={eventId} onChange={(e) => { setEventId(e.target.value); setPage(1); }}>
          <option value="">{t('allEvents')}</option>{events.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
        </select>
        <b>{d.total}</b>
      </div>
      {d.loading ? <div className="skeleton" style={{ height: 160 }} /> : d.items.length === 0 ? <div className="empty">{t('nothingHere')}</div> : (
        <div className="table-wrap"><table className="data"><thead><tr><th>{t('name')}</th><th>{t('email')}</th><th>{t('navExplore')}</th><th>{t('date')}</th></tr></thead>
          <tbody>{d.items.map((r) => <tr key={r.id}><td>{r.userName}</td><td className="muted">{r.email}</td><td>{r.eventTitle}</td><td>{dateTime(r.registeredAt)}</td></tr>)}</tbody></table></div>
      )}
      <p className="hint" style={{ marginTop: 8 }}>{t('emailMaskedHint')}</p>
      <Pagination page={page} pages={d.pages} onChange={setPage} />
    </>
  );
}

function UsersTab() {
  const { t, dateTime } = useI18n();
  const { user: me } = useAuth();
  const toast = useToast();
  const [role, setRole] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [d, setD] = useState({ items: [], pages: 1, loading: true });
  const load = useCallback(() => api.get('/admin/users', { params: { role, search, page, limit: 20 } }).then((r) => setD({ ...r.data, loading: false })).catch(() => setD((x) => ({ ...x, loading: false }))), [role, search, page]);
  useEffect(() => { const timer = setTimeout(load, search ? 300 : 0); return () => clearTimeout(timer); }, [load]); // eslint-disable-line
  async function setRole_(u, r) { try { await api.patch(`/admin/users/${u.id}/role`, { role: r }); toast(t('roleChanged')); load(); } catch (e) { toast(errMsg(e), 'error'); } }
  async function block(u) { try { await api.patch(`/admin/users/${u.id}/blocked`, { blocked: !u.blocked }); toast(t('userUpdated')); load(); } catch (e) { toast(errMsg(e), 'error'); } }
  return (
    <>
      <div className="toolbar">
        <input className="grow" type="search" placeholder={t('searchUsers')} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <select value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }}><option value="">{t('allRoles')}</option>{['user', 'organizer', 'admin'].map((r) => <option key={r} value={r}>{t(`role_${r}`)}</option>)}</select>
      </div>
      {d.loading ? <div className="skeleton" style={{ height: 160 }} /> : (
        <div className="table-wrap"><table className="data"><thead><tr><th>{t('name')}</th><th>{t('email')}</th><th>{t('city')}</th><th>{t('role')}</th><th>{t('joined')}</th><th>{t('actions')}</th></tr></thead>
          <tbody>{d.items.map((u) => (
            <tr key={u.id}><td>{u.name} {u.blocked && <span className="status rejected">{t('blocked')}</span>}</td><td>{u.email}</td><td>{u.city}</td>
              <td><select value={u.role} disabled={u.id === me.id} onChange={(e) => setRole_(u, e.target.value)} style={{ width: 130 }} aria-label={t('role')}>{['user', 'organizer', 'admin'].map((r) => <option key={r} value={r}>{t(`role_${r}`)}</option>)}</select></td>
              <td>{dateTime(u.createdAt)}</td>
              <td>{u.id !== me.id && <button className={`btn btn-sm ${u.blocked ? 'btn-teal' : 'btn-danger'}`} onClick={() => block(u)}>{u.blocked ? t('unblock') : t('block')}</button>}</td></tr>
          ))}</tbody></table></div>
      )}
      <Pagination page={page} pages={d.pages} onChange={setPage} />
    </>
  );
}

function ReportsTab({ onChange }) {
  const { t, dateTime } = useI18n();
  const toast = useToast();
  const [status, setStatus] = useState('open');
  const [items, setItems] = useState(null);
  const load = useCallback(() => api.get('/admin/reports', { params: { status } }).then((r) => setItems(r.data.items)).catch(() => setItems([])), [status]);
  useEffect(() => { load(); }, [load]);
  async function mark(r, s) { try { await api.patch(`/admin/reports/${r.id}`, { status: s }); load(); onChange?.(); } catch (e) { toast(errMsg(e), 'error'); } }
  async function unpublish(r) { try { await api.patch(`/events/${r.eventId}/status`, { status: 'unpublished' }); await mark(r, 'actioned'); toast(t('statusChanged')); } catch (e) { toast(errMsg(e), 'error'); } }
  return (
    <>
      <div className="toolbar"><select value={status} onChange={(e) => setStatus(e.target.value)}>{['open', 'dismissed', 'actioned'].map((s) => <option key={s} value={s}>{t(`report_${s}`)}</option>)}</select></div>
      {!items ? <div className="skeleton" style={{ height: 120 }} /> : items.length === 0 ? <div className="empty">{t('nothingHere')}</div> : (
        <div className="table-wrap"><table className="data"><thead><tr><th>{t('navExplore')}</th><th>{t('reason')}</th><th>{t('reportedBy')}</th><th>{t('date')}</th><th>{t('actions')}</th></tr></thead>
          <tbody>{items.map((r) => (
            <tr key={r.id}><td><Link className="link" to={`/events/${r.eventId}`}>{r.eventTitle}</Link></td>
              <td><b>{t(`reason_${r.reason}`)}</b><div className="hint">{r.details}</div></td><td>{r.userName}</td><td>{dateTime(r.createdAt)}</td>
              <td><div className="actions">
                {r.status === 'open' && <><button className="btn btn-danger btn-sm" onClick={() => unpublish(r)}>{t('unpublish')}</button><button className="btn btn-outline btn-sm" onClick={() => mark(r, 'dismissed')}>{t('dismiss')}</button></>}
                {r.status !== 'open' && <button className="btn btn-outline btn-sm" onClick={() => mark(r, 'open')}>{t('reopen')}</button>}
              </div></td></tr>
          ))}</tbody></table></div>
      )}
    </>
  );
}

function CategoriesTab() {
  const { t } = useI18n();
  const { reload } = useMeta();
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [nf, setNf] = useState({ name: '', hi: '', pa: '' });
  const load = useCallback(() => api.get('/admin/categories').then((r) => setItems(r.data.items)), []);
  useEffect(() => { load(); }, [load]);
  const done = () => { load(); reload(); };
  async function add(e) { e.preventDefault(); try { await api.post('/admin/categories', nf); setNf({ name: '', hi: '', pa: '' }); toast(t('categoryAdded')); done(); } catch (er) { toast(errMsg(er), 'error'); } }
  async function save(c) { try { await api.put(`/admin/categories/${c.id}`, { name: c.name, hi: c.names?.hi, pa: c.names?.pa }); toast(t('saved')); done(); } catch (er) { toast(errMsg(er), 'error'); } }
  async function toggle(c) { try { await api.put(`/admin/categories/${c.id}`, { active: !c.active }); done(); } catch (er) { toast(errMsg(er), 'error'); } }
  async function remove(c) { try { await api.delete(`/admin/categories/${c.id}`); toast(t('categoryDeleted')); done(); } catch (er) { toast(errMsg(er), 'error'); } }
  const edit = (c, k, v) => setItems(items.map((x) => (x.id === c.id ? (k === 'name' ? { ...x, name: v } : { ...x, names: { ...x.names, [k]: v } }) : x)));
  return (
    <>
      <form className="panel" onSubmit={add} style={{ marginBottom: 20 }}>
        <h3>{t('addCategory')}</h3>
        <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr 1fr auto', alignItems: 'end' }}>
          <div className="field"><label>English</label><input type="text" required value={nf.name} onChange={(e) => setNf({ ...nf, name: e.target.value })} /></div>
          <div className="field"><label>हिन्दी</label><input type="text" lang="hi" value={nf.hi} onChange={(e) => setNf({ ...nf, hi: e.target.value })} /></div>
          <div className="field"><label>ਪੰਜਾਬੀ</label><input type="text" lang="pa" value={nf.pa} onChange={(e) => setNf({ ...nf, pa: e.target.value })} /></div>
          <button className="btn btn-primary">{t('add')}</button>
        </div>
      </form>
      <div className="table-wrap"><table className="data"><thead><tr><th>Slug</th><th>English</th><th>हिन्दी</th><th>ਪੰਜਾਬੀ</th><th>{t('status')}</th><th>{t('actions')}</th></tr></thead>
        <tbody>{items.map((c) => (
          <tr key={c.id}><td className="muted">{c.slug}</td>
            <td><input type="text" value={c.name} onChange={(e) => edit(c, 'name', e.target.value)} /></td>
            <td><input type="text" lang="hi" value={c.names?.hi || ''} onChange={(e) => edit(c, 'hi', e.target.value)} /></td>
            <td><input type="text" lang="pa" value={c.names?.pa || ''} onChange={(e) => edit(c, 'pa', e.target.value)} /></td>
            <td><span className={`status ${c.active ? 'published' : 'unpublished'}`}>{c.active ? t('active') : t('inactive')}</span></td>
            <td><div className="actions"><button className="btn btn-teal btn-sm" onClick={() => save(c)}>{t('save')}</button><button className="btn btn-outline btn-sm" onClick={() => toggle(c)}>{c.active ? t('deactivate') : t('activate')}</button><button className="btn btn-danger btn-sm" onClick={() => remove(c)}><Icon name="trash" /></button></div></td></tr>
        ))}</tbody></table></div>
    </>
  );
}

function BookingsTab() {
  const { t, dateTime } = useI18n();
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [d, setD] = useState({ items: [], pages: 1, summary: null, loading: true });
  useEffect(() => {
    const h = setTimeout(() => api.get('/bookings/admin/list', { params: { status, search, page } }).then((r) => setD({ ...r.data, loading: false })).catch(() => setD((x) => ({ ...x, loading: false }))), search ? 300 : 0);
    return () => clearTimeout(h);
  }, [status, search, page]);
  const s = d.summary;
  return (
    <>
      {s && <div className="stat-grid">
        <Stat label={t('ad_confirmed')} value={s.confirmedBookings} />
        <Stat tone="good" label={t('sb_sold')} value={s.ticketsSold} />
        <Stat tone="warn" label={t('sb_revenue')} value={rupees(s.revenue)} />
        <Stat tone="bad" label={t('ad_refunded')} value={rupees(s.refunded)} />
      </div>}
      <div className="filter-row" style={{ margin: '16px 0' }}>
        <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="LH-…" aria-label={t('search')} />
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label={t('status')}>
          <option value="">{t('status')}: —</option>
          {['confirmed', 'pending', 'cancelled', 'expired', 'failed'].map((x) => <option key={x} value={x}>{t(`st_${x}`)}</option>)}
        </select>
      </div>
      {d.loading ? <div className="skeleton" style={{ height: 160 }} /> : d.items.length === 0 ? <div className="empty"><h3>{t('nothingHere')}</h3></div> : (
        <div className="table-wrap"><table className="data"><thead><tr><th>{t('bk_bookingCode')}</th><th>{t('navExplore')}</th><th>{t('sb_bookedBy')}</th><th>{t('mt_tickets', { n: '' })}</th><th>{t('bk_total')}</th><th>{t('status')}</th><th>{t('date')}</th></tr></thead>
          <tbody>{d.items.map((b) => (
            <tr key={b.id}><td className="mono"><Link className="link" to={`/tickets/${b.id}`}>{b.bookingCode}</Link></td><td className="title-cell">{b.event.title}</td><td>{b.userName}</td><td>{b.quantity}</td><td>{rupees(b.total)}</td><td><span className={`status ${b.status === 'confirmed' ? 'published' : b.status === 'pending' ? 'pending' : 'cancelled'}`}>{t(`st_${b.status}`)}</span></td><td>{dateTime(b.createdAt)}</td></tr>
          ))}</tbody></table></div>
      )}
      <Pagination page={page} pages={d.pages} onChange={setPage} />
    </>
  );
}

function CouponsTab() {
  const { t, date } = useI18n();
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [f, setF] = useState({ code: '', type: 'percent', value: '10', maxUses: '0', validUntil: '' });
  const load = useCallback(() => api.get('/coupons').then((r) => setItems(r.data.items)).catch((e) => toast(errMsg(e), 'error')), []); // eslint-disable-line
  useEffect(() => { load(); }, [load]);
  async function create(e) {
    e.preventDefault();
    try {
      await api.post('/coupons', { ...f, value: Number(f.value), maxUses: Number(f.maxUses || 0), validUntil: f.validUntil || null });
      toast(t('cp_created')); setF({ ...f, code: '' }); load();
    } catch (err) { toast(errMsg(err), 'error'); }
  }
  async function toggle(c) { try { await api.put(`/coupons/${c.id}`, { active: !c.active }); load(); } catch (err) { toast(errMsg(err), 'error'); } }
  async function del(c) { if (!window.confirm(t('cp_deleteConfirm'))) return; try { await api.delete(`/coupons/${c.id}`); load(); } catch (err) { toast(errMsg(err), 'error'); } }
  return (
    <>
      <form className="panel form-grid" onSubmit={create}>
        <div className="field"><label htmlFor="cc">{t('cp_code')}</label><input id="cc" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} maxLength={20} required /></div>
        <div className="field"><label htmlFor="ct">{t('cp_type')}</label><select id="ct" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}><option value="percent">{t('cp_percent')}</option><option value="flat">{t('cp_flat')}</option></select></div>
        <div className="field"><label htmlFor="cv">{t('cp_value')}</label><input id="cv" type="number" min="1" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} required /></div>
        <div className="field"><label htmlFor="cm">{t('cp_maxUses')}</label><input id="cm" type="number" min="0" value={f.maxUses} onChange={(e) => setF({ ...f, maxUses: e.target.value })} /></div>
        <div className="field"><label htmlFor="cu">{t('cp_validUntil')}</label><input id="cu" type="date" value={f.validUntil} onChange={(e) => setF({ ...f, validUntil: e.target.value })} /></div>
        <div className="field" style={{ justifyContent: 'flex-end' }}><button className="btn btn-primary">{t('cp_create')}</button></div>
      </form>
      {items.length === 0 ? <div className="empty"><h3>{t('nothingHere')}</h3></div> : (
        <div className="table-wrap" style={{ marginTop: 16 }}><table className="data"><thead><tr><th>{t('cp_code')}</th><th>{t('cp_value')}</th><th>{t('cp_used')}</th><th>{t('cp_validUntil')}</th><th>{t('status')}</th><th>{t('actions')}</th></tr></thead>
          <tbody>{items.map((c) => (
            <tr key={c.id}><td className="mono">{c.code}</td><td>{c.type === 'percent' ? `${c.value}%` : rupees(c.value)}</td><td>{c.used}{c.maxUses ? ` / ${c.maxUses}` : ''}</td><td>{c.validUntil ? date(c.validUntil) : '—'}</td>
              <td><span className={`status ${c.active ? 'published' : 'unpublished'}`}>{c.active ? t('active') : t('inactive')}</span></td>
              <td className="row"><button className="btn btn-outline btn-sm" onClick={() => toggle(c)}>{c.active ? t('deactivate') : t('activate')}</button><button className="btn btn-ghost btn-sm" onClick={() => del(c)}>{t('delete')}</button></td></tr>
          ))}</tbody></table></div>
      )}
    </>
  );
}

export default function AdminDashboard() {
  const { t } = useI18n();
  const [tab, setTab] = useState('overview');
  const [counts, setCounts] = useState({});
  const loadCounts = useCallback(() => api.get('/admin/stats').then((r) => setCounts({ approvals: r.data.pendingApprovals, reports: r.data.openReports })).catch(() => {}), []);
  useEffect(() => { loadCounts(); }, [loadCounts, tab]);
  return (
    <main className="page">
      <div className="section-head" style={{ marginTop: 0 }}>
        <div><h1 className="page-title">{t('navDashboard')}</h1><p className="page-sub" style={{ marginBottom: 0 }}>{t('dashSub')}</p></div>
        <div className="row"><Link to="/campaigns" className="btn btn-outline">{t('navCampaigns')}</Link><Link to="/create" className="btn btn-primary">{t('createEvent')}</Link></div>
      </div>
      <div className="tabs" role="tablist">
        {TABS.map((x) => (
          <button key={x} role="tab" aria-selected={tab === x} className={`tab ${tab === x ? 'on' : ''}`} onClick={() => setTab(x)}>
            {t(`tab_${x}`)}{x === 'approvals' && counts.approvals > 0 && <span className="count">{counts.approvals}</span>}{x === 'reports' && counts.reports > 0 && <span className="count">{counts.reports}</span>}
          </button>
        ))}
      </div>
      {tab === 'overview' && <Overview />}
      {tab === 'events' && <EventsTab />}
      {tab === 'approvals' && <EventsTab forcedStatus="pending" />}
      {tab === 'bookings' && <BookingsTab />}
      {tab === 'coupons' && <CouponsTab />}
      {tab === 'registrations' && <RegistrationsTab />}
      {tab === 'users' && <UsersTab />}
      {tab === 'reports' && <ReportsTab onChange={loadCounts} />}
      {tab === 'categories' && <CategoriesTab />}
    </main>
  );
}
