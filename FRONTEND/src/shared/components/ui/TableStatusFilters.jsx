export default function TableStatusFilters({
  items,
  value,
  label,
  caption = 'Trạng thái',
  loading,
  onChange,
}) {
  return (
    <div className="admin-table-status-filters" role="group" aria-label={label}>
      <strong className="admin-table-status-caption">{caption}</strong>
      {items.map(({ key, text, count, tone, className }) => (
        <button
          key={key}
          type="button"
          className={['admin-table-status-filter', className].filter(Boolean).join(' ')}
          data-admin-status={tone}
          aria-pressed={value === key}
          disabled={loading}
          onClick={() => onChange(value === key ? '' : key)}
        >
          <span>{text}</span>
          <strong>{loading ? '—' : (count ?? '—')}</strong>
        </button>
      ))}
    </div>
  );
}
