import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api from '../api/api';

const Ctx = createContext({ categories: [], cities: [], reload: () => {}, loaded: false });

// Categories and the cities/localities that really exist in the database
export function MetaProvider({ children }) {
  const [meta, setMeta] = useState({ categories: [], cities: [], loaded: false });
  const reload = useCallback(() => {
    api.get('/events/meta').then((r) => setMeta({ ...r.data, loaded: true })).catch(() => setMeta((m) => ({ ...m, loaded: true })));
  }, []);
  useEffect(reload, [reload]);
  return <Ctx.Provider value={{ ...meta, reload }}>{children}</Ctx.Provider>;
}
export const useMeta = () => useContext(Ctx);
