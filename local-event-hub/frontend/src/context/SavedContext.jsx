import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/api';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import { useI18n } from '../i18n/I18nContext';
import { errMsg } from '../utils/format';

const Ctx = createContext({ ids: new Set(), toggle: async () => {} });

export function SavedProvider({ children }) {
  const { user } = useAuth();
  const toast = useToast();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [ids, setIds] = useState(new Set());

  useEffect(() => {
    if (!user) { setIds(new Set()); return; }
    api.get('/saved/ids').then((r) => setIds(new Set(r.data.ids))).catch(() => {});
  }, [user]);

  const toggle = useCallback(async (eventId) => {
    if (!user) { toast(t('loginToSave'), 'error'); navigate('/login'); return; }
    const was = ids.has(eventId);
    const next = new Set(ids);
    was ? next.delete(eventId) : next.add(eventId);
    setIds(next); // optimistic
    try {
      if (was) await api.delete(`/saved/${eventId}`);
      else await api.put(`/saved/${eventId}`, {});
      toast(was ? t('removedSaved') : t('savedOk'));
    } catch (err) {
      setIds(ids); // roll back
      toast(errMsg(err), 'error');
    }
  }, [user, ids, toast, t, navigate]);

  return <Ctx.Provider value={{ ids, toggle, setIds }}>{children}</Ctx.Provider>;
}
export const useSaved = () => useContext(Ctx);
