import { useI18n } from '../i18n/I18nContext';

export default function Pagination({ page, pages, onChange }) {
  const { t } = useI18n();
  if (pages <= 1) return null;
  const nums = [];
  for (let i = 1; i <= pages; i++) if (i === 1 || i === pages || Math.abs(i - page) <= 1) nums.push(i);
  const withGaps = nums.flatMap((n, i) => (i && n - nums[i - 1] > 1 ? ['…' + n, n] : [n]));
  return (
    <nav className="pagination" aria-label="Pagination">
      <button disabled={page <= 1} onClick={() => onChange(page - 1)}>{t('prev')}</button>
      {withGaps.map((n) =>
        typeof n === 'string' ? <span key={n} className="faint">…</span> :
        <button key={n} className={n === page ? 'on' : ''} aria-current={n === page ? 'page' : undefined} onClick={() => onChange(n)}>{n}</button>
      )}
      <button disabled={page >= pages} onClick={() => onChange(page + 1)}>{t('next')}</button>
    </nav>
  );
}
