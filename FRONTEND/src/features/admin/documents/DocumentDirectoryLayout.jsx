import { useEffect, useId, useRef } from 'react';
import { ChevronDown, Ellipsis, EllipsisVertical, SlidersHorizontal } from 'lucide-react';
import { HiOutlineSearch } from 'react-icons/hi';
import { Link } from 'react-router-dom';
import AdminHelp from '../../../shared/components/ui/AdminHelp';
import AdminPageAction from '../../../shared/components/ui/AdminPageAction';
import './InvoiceDirectory.css';

export function DirectorySummaryCard({ title, tone, icon: Icon, value, help }) {
  return (
    <div className="invoice-summary-card" data-tone={tone}>
      <span className="invoice-summary-icon" aria-hidden="true">
        <Icon size={19} />
      </span>
      <div className="invoice-summary-card-copy">
        <span className="admin-heading-with-help">
          {title}
          {help && <AdminHelp>{help}</AdminHelp>}
        </span>
        <strong>{value}</strong>
      </div>
    </div>
  );
}

export function DirectoryHeader({ title, breadcrumb, children, help }) {
  return (
    <header className="admin-page-heading invoice-heading">
      <div>
        <div className="invoice-breadcrumb">
          Quản lý chứng từ <span aria-hidden="true">›</span>{' '}
          <span className="invoice-breadcrumb-current">{breadcrumb}</span>
        </div>
        <div className="admin-heading-with-help">
          <h1>{title}</h1>
          {help && <AdminHelp>{help}</AdminHelp>}
        </div>
      </div>
      {children && <div className="admin-page-actions">{children}</div>}
    </header>
  );
}

export function DirectoryTabs({ list, current, onChange, ariaLabel }) {
  return (
    <nav className="invoice-tabs" aria-label={ariaLabel}>
      {list.map(([key, text]) => (
        <AdminPageAction
          key={key}
          compact
          variant={key === current ? 'primary' : 'secondary'}
          aria-pressed={key === current}
          onClick={() => onChange(key)}
        >
          {text}
        </AdminPageAction>
      ))}
    </nav>
  );
}

export function ResultsTable({ headers, children, emptyText, loading, error, embedded = false }) {
  return (
    <div
      className={`admin-table-scroll invoice-table-scroll${embedded ? ' admin-table-scroll--embedded' : ''}`}
      tabIndex={0}
      role="region"
      aria-label="Bảng kết quả"
    >
      <table
        className={`admin-data-table invoice-table${embedded ? ' admin-data-table--records' : ''}`}
        aria-busy={Boolean(loading)}
      >
        <thead>
          <tr>{headers}</tr>
        </thead>
        <tbody>
          {loading || error || !children?.length ? (
            <tr>
              <td colSpan={headers.length} className="invoice-table-message">
                {loading ? 'Đang tải dữ liệu…' : error || emptyText}
              </td>
            </tr>
          ) : (
            children
          )}
        </tbody>
      </table>
    </div>
  );
}

export function DirectoryFilterToolbar({
  keyword,
  onSearch,
  searchLabel,
  placeholder,
  filterOpen,
  setFilterOpen,
  filterCount,
  onReset,
  children,
}) {
  const filterToolbar = useRef(null);
  const filterTrigger = useRef(null);
  const filterId = useId();

  useEffect(() => {
    if (!filterOpen) return undefined;
    const closeOutside = (event) => {
      if (!filterToolbar.current?.contains(event.target)) setFilterOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [filterOpen, setFilterOpen]);

  return (
    <div
      className="invoice-filter-toolbar"
      ref={filterToolbar}
      onKeyDownCapture={(event) => {
        if (
          filterOpen &&
          event.key === 'Escape' &&
          !event.target.closest('.filter-dropdown-container--open')
        ) {
          event.preventDefault();
          event.stopPropagation();
          setFilterOpen(false);
          filterTrigger.current?.focus();
        }
      }}
    >
      <label className="admin-toolbar-search invoice-search">
        <HiOutlineSearch aria-hidden="true" size={17} />
        <input
          type="search"
          value={keyword}
          maxLength={160}
          aria-label={searchLabel}
          onChange={(event) => onSearch(event.target.value)}
          placeholder={placeholder}
        />
      </label>
      <AdminPageAction
        ref={filterTrigger}
        variant={filterOpen ? 'operation' : 'utility'}
        compact
        aria-expanded={filterOpen}
        aria-controls={filterId}
        onClick={() => setFilterOpen(!filterOpen)}
      >
        <SlidersHorizontal size={14} aria-hidden="true" /> Bộ lọc
        {filterCount > 0 && (
          <span className="invoice-filter-count" aria-label={`${filterCount} bộ lọc đang áp dụng`}>
            {filterCount}
          </span>
        )}
        <ChevronDown size={14} aria-hidden="true" />
      </AdminPageAction>
      <AdminPageAction variant="utility" compact onClick={onReset}>
        Đặt lại
      </AdminPageAction>
      <div
        id={filterId}
        className="invoice-filter-controls"
        aria-label="Điều kiện lọc"
        role="group"
        hidden={!filterOpen}
      >
        {children}
      </div>
    </div>
  );
}

export function positionDirectoryPopover(
  { currentTarget: menu, newState },
  trigger,
  align = 'end'
) {
  if (newState === 'closed' || !trigger) {
    menu.style.removeProperty('inset');
    return;
  }
  const { top, bottom, left, right } = trigger.getBoundingClientRect();
  const { width, height } = menu.getBoundingClientRect();
  const below = window.innerHeight - bottom;
  const y = below < height + 4 && top > below ? top - height - 4 : bottom + 4;
  const x = Math.max(
    8,
    Math.min(align === 'start' ? left : right - width, window.innerWidth - width - 8)
  );
  menu.style.inset = `${Math.max(8, Math.min(y, window.innerHeight - height - 8))}px auto auto ${x}px`;
}

export function DirectoryRowMenu({ code, entity, vertical = false, groups }) {
  const id = useId();
  const trigger = useRef(null);
  const Icon = vertical ? EllipsisVertical : Ellipsis;

  return (
    <>
      <button
        ref={trigger}
        className="admin-table-view-action invoice-menu-trigger"
        type="button"
        aria-label={`Thao tác ${entity} ${code}`}
        popoverTarget={id}
      >
        <Icon size={16} aria-hidden="true" />
      </button>
      <div
        id={id}
        popover="auto"
        className="invoice-row-menu"
        role="group"
        aria-label={`Thao tác ${code}`}
        onToggle={(event) => positionDirectoryPopover(event, trigger.current)}
      >
        {groups.map((group) => (
          <div key={group[0].label}>
            {group.map(({ label: name, to, onClick, reason, danger }) => {
              const close = (event) => event.currentTarget.closest('[popover]').hidePopover();
              if (to)
                return (
                  <Link key={name} to={to} data-danger={danger || undefined} onClick={close}>
                    {name}
                  </Link>
                );
              return (
                <button
                  key={name}
                  type="button"
                  data-danger={danger || undefined}
                  aria-disabled={Boolean(reason)}
                  aria-label={reason ? `${name}. ${reason}` : undefined}
                  title={reason}
                  onClick={
                    reason
                      ? undefined
                      : (event) => {
                          close(event);
                          onClick();
                        }
                  }
                >
                  {name}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </>
  );
}
