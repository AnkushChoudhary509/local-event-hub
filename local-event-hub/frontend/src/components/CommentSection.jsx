import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/api';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { useToast } from '../context/ToastContext';
import { errMsg } from '../utils/format';

export default function CommentSection({ event, onUpdated }) {
  const { user } = useAuth();
  const { t, dateTime } = useI18n();
  const toast = useToast();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try {
      const res = await api.post(`/events/${event.id}/comments`, { text });
      onUpdated(res.data);
      setText('');
    } catch (err) {
      toast(errMsg(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel">
      <h3>{t('comments')} ({event.comments.length})</h3>
      {user ? (
        <form className="comment-form" onSubmit={submit}>
          <input type="text" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('writeComment')} maxLength={1000} />
          <button className="btn btn-primary" disabled={busy || !text.trim()}>{t('post')}</button>
        </form>
      ) : (
        <p className="muted"><Link className="link" to="/login">{t('login')}</Link> {t('toComment')}</p>
      )}
      {[...event.comments].reverse().map((c) => (
        <div key={c.id} className="comment-item">
          <span className="avatar">{c.userName[0]?.toUpperCase()}</span>
          <div>
            <b>{c.userName}</b> <span className="faint" style={{ fontSize: 12 }}>{dateTime(c.createdAt)}</span>
            <div style={{ overflowWrap: 'anywhere' }}>{c.text}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
