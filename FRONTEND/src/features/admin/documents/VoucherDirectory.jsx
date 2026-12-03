import { useEffect, useId, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  CircleCheck,
  CircleX,
  Clock,
  FileText,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import AdminPageAction from '../../../shared/components/ui/AdminPageAction';
import FilterDropdown from '../../../shared/components/ui/FilterDropdown';
import TablePagination from '../../../shared/components/ui/TablePagination';
import TableStatusFilters from '../../../shared/components/ui/TableStatusFilters';
import { formatDateTimeVN, nowLocalInput } from '../../../shared/services/mutationUtils';
import {
  DirectoryFilterToolbar,
  DirectoryHeader,
  DirectoryRowMenu,
  DirectorySummaryCard,
  positionDirectoryPopover,
  ResultsTable,
} from './DocumentDirectoryLayout';
import useDocumentRequest from './useDocumentRequest';
import './InvoiceAdjustmentDialog.css';
import './VoucherDirectory.css';

const groups = [
  ['BAN_HANG', 'Bán hàng', 'green'],
  ['KHO_HANG', 'Kho hàng', 'blue'],
  ['NHAP_HANG', 'Nhập hàng', 'cyan'],
  ['GIAO_HANG', 'Giao hàng', 'indigo'],
  ['TRA_HANG', 'Trả hàng', 'orange'],
  ['BAO_HANH', 'Bảo hành', 'purple'],
  ['SO_QUY', 'Sổ quỹ', 'teal'],
  ['NHA_CUNG_CAP', 'Nhà cung cấp', 'neutral'],
];
const summary = [
  ['Tổng số phiếu', 'slate', FileText, 'Theo phạm vi nhóm và bộ lọc đang xem.'],
  ['Phiếu hôm nay', 'blue', Clock, 'Phát sinh trong ngày hiện tại.'],
  ['Có thể in', 'green', CircleCheck, 'Đủ dữ liệu, mẫu in và quyền in.'],
  ['Chưa thể in', 'red', CircleX, 'Chưa đủ dữ liệu, mẫu in hoặc quyền.'],
];
const columns = [
  'Mã phiếu',
  'Loại phiếu',
  'Tham chiếu',
  'Đối tượng',
  'Ngày lập',
  'Người lập',
  'Giá trị',
  'Trạng thái phiếu',
  'Khả năng in',
  'Thao tác',
];
const printOptions = [
  ['CAN_PRINT', 'Có thể in'],
  ['CANNOT_PRINT', 'Chưa thể in'],
];
const dates = [
  ['from', 'Từ ngày'],
  ['to', 'Đến ngày'],
];
const pageSizes = [10, 20, 50];
const api = '/api/v1/admin/documents/vouchers';
const groupNames = Object.fromEntries(groups);
const referenceSourceRoutes = {
  ORDER: '/admin/don-hang/danh-sach-don-hang',
  DELIVERY: '/admin/don-hang/quan-ly-giao-hang',
  PURCHASE: '/kho-hang/nhap-hang',
  INVENTORY_CHECK: '/kho-hang/kiem-hang',
  WARRANTY: '/admin/bao-hanh/chi-tiet',
  RECEIPT: '/admin/so-quy-tien-mat/phieu-thu',
  DISBURSEMENT: '/admin/so-quy-tien-mat/phieu-chi',
};
const amountText = (amount) =>
  amount == null ? 'Không phát sinh' : `${amount.toLocaleString('vi-VN')}đ`;
const searchText = (value) =>
  value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
const uniqueOptions = (rows, key, labelKey = key) => [
  ...new Map(rows.map((row) => [row[key], row[labelKey]])),
];

function VoucherStatus({ row, print = false }) {
  return print ? (
    <span data-admin-status={row.printIssue ? 'amber' : 'green'}>
      {row.printIssue || 'Có thể in'}
    </span>
  ) : (
    <span data-admin-status={row.tone}>{row.status}</span>
  );
}

function VoucherReferences({ references, onOpen, compact = false }) {
  const id = useId();
  const trigger = useRef(null);
  const visible = compact ? references.slice(0, 2) : references;
  const additional = compact ? references.slice(2) : [];
  const renderReference = (reference) => {
    const { code, source } = reference;
    const closePopover = (event) => event.currentTarget.closest('[popover]')?.hidePopover();
    if (
      source &&
      Object.hasOwn(referenceSourceRoutes, source.kind) &&
      /^[1-9]\d*$/.test(source.id)
    ) {
      return (
        <Link
          key={code}
          to={`${referenceSourceRoutes[source.kind]}/${source.id}`}
          target="_blank"
          rel="noopener noreferrer"
          className="voucher-reference-link"
          aria-label={`${code} (mở trang nguồn trong tab mới)`}
          onClick={closePopover}
        >
          <span>{code}</span>
          <ArrowUpRight size={13} aria-hidden="true" />
        </Link>
      );
    }
    return (
      <button
        key={code}
        type="button"
        className="voucher-reference-link"
        aria-haspopup="dialog"
        onClick={(event) => {
          closePopover(event);
          onOpen(reference);
        }}
      >
        <span>{code}</span>
        <FileText size={13} aria-hidden="true" />
      </button>
    );
  };

  if (!references.length) return '—';

  return (
    <div className="voucher-reference-list">
      {visible.map(renderReference)}
      {additional.length > 0 && (
        <>
          <button type="button" ref={trigger} className="voucher-reference-more" popoverTarget={id}>
            +{additional.length} tham chiếu
          </button>
          <div
            id={id}
            popover="auto"
            className="invoice-row-menu voucher-reference-popover"
            role="group"
            aria-label="Tham chiếu bổ sung"
            onToggle={(event) => positionDirectoryPopover(event, trigger.current, 'start')}
          >
            <div className="voucher-reference-list">{additional.map(renderReference)}</div>
          </div>
        </>
      )}
    </div>
  );
}

function VoucherDialog({ title, children, onClose }) {
  const titleId = useId();
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  const close = () => {
    dialog.current.close();
    onClose();
  };

  return (
    <dialog
      ref={dialog}
      className="invoice-adjustment-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <header>
        <h2 id={titleId}>{title}</h2>
        <button type="button" aria-label="Đóng" onClick={close}>
          ×
        </button>
      </header>
      <div className="invoice-adjustment-body">{children}</div>
    </dialog>
  );
}

function VoucherDetails({ row, onClose, onReference }) {
  return (
    <VoucherDialog title={`Phiếu ${row.code}`} onClose={onClose}>
      <div className="invoice-adjustment-summary voucher-detail-fields">
        <div>
          <small>Loại phiếu</small>
          <strong>{row.typeLabel}</strong>
        </div>
        <div>
          <small>Đối tượng</small>
          <strong>{row.party}</strong>
        </div>
        <div>
          <small>Giá trị</small>
          <strong>{amountText(row.amount)}</strong>
        </div>
        <div>
          <small>Trạng thái phiếu</small>
          <VoucherStatus row={row} />
        </div>
        <div>
          <small>Ngày lập</small>
          <strong>{formatDateTimeVN(row.issuedAt)}</strong>
        </div>
        <div>
          <small>Người lập</small>
          <strong>{row.creator}</strong>
        </div>
        <div>
          <small>Khả năng in</small>
          <VoucherStatus row={row} print />
        </div>
        <div className="voucher-detail-references">
          <small>Tham chiếu</small>
          <VoucherReferences
            references={row.references}
            onOpen={(reference) => onReference(row, reference)}
          />
        </div>
      </div>
    </VoucherDialog>
  );
}

function VoucherReferenceDetails({ owner, reference, onClose, onReference }) {
  return (
    <VoucherDialog title={`Tham chiếu ${reference.code}`} onClose={onClose}>
      <div className="invoice-adjustment-summary voucher-detail-fields">
        <div>
          <small>Phiếu liên quan</small>
          <VoucherReferences
            references={[{ code: owner.code, detail: owner.code }]}
            onOpen={(item) => onReference(owner, item)}
          />
        </div>
        <div>
          <small>Loại phiếu liên quan</small>
          <strong>{owner.typeLabel}</strong>
        </div>
        {owner.partyNote && (
          <div className="voucher-detail-references">
            <small>Ghi chú phiếu liên quan</small>
            <span>{owner.partyNote}</span>
          </div>
        )}
      </div>
    </VoucherDialog>
  );
}

export default function VoucherDirectory() {
  const [query, setQuery] = useSearchParams();
  const [filterOpen, setFilterOpen] = useState(false);
  const [activeReference, setActiveReference] = useState(null);
  const [revision, setRevision] = useState(0);
  const state = useDocumentRequest(api, revision);
  const records = state.data || [];
  const [selection, setSelection] = useState({ key: '', codes: [] });
  useEffect(() => {
    const closeReferences = (event) => {
      const popover = document.querySelector('.voucher-reference-popover:popover-open');
      if (popover && !popover.contains(event.target instanceof Node ? event.target : null)) {
        popover.hidePopover();
      }
    };
    window.addEventListener('scroll', closeReferences, true);
    window.addEventListener('resize', closeReferences);
    return () => {
      window.removeEventListener('scroll', closeReferences, true);
      window.removeEventListener('resize', closeReferences);
    };
  }, []);
  const group = groups.find(([key]) => key === query.get('group'))?.[0] ?? '';
  const groupRows = group ? records.filter((row) => row.group === group) : records;
  const filters = [
    ['type', 'Loại phiếu', uniqueOptions(groupRows, 'type', 'typeLabel')],
    ['status', 'Trạng thái', uniqueOptions(groupRows, 'status')],
    ['creator', 'Người lập', uniqueOptions(groupRows, 'creator')],
    ['print', 'Khả năng in', printOptions],
  ];
  const filterCount = [...filters, ...dates].filter(([key]) => query.get(key)).length;
  const from = query.get('from');
  const to = query.get('to');
  const invalidRange = Boolean(from && to && from > to);
  const keyword = query.get('keyword') || '';
  const detail = records.find(({ code }) => code === query.get('detail'));
  const referenceCode = activeReference?.reference.detail || activeReference?.reference.code;
  const visibleVoucher = activeReference
    ? records.find(({ code }) => code === referenceCode)
    : detail;
  const openReference = (owner, reference) => setActiveReference({ owner, reference });
  const sortAscending = query.get('sort') === 'asc';
  const terms = searchText(keyword).trim().split(/\s+/).filter(Boolean);
  const printFilter = query.get('print');
  const candidates = invalidRange
    ? []
    : records.filter((row) => {
        if ((from && row.date < from) || (to && row.date > to)) return false;
        const text = searchText(
          [
            row.code,
            row.typeLabel,
            row.party,
            row.creator,
            ...row.references.map(({ code }) => code),
          ].join(' ')
        );
        return terms.every((term) => text.includes(term));
      });
  const matches = candidates.filter((row) => {
    if (group && row.group !== group) return false;
    if (['type', 'status', 'creator'].some((key) => query.get(key) && row[key] !== query.get(key)))
      return false;
    if (printFilter === 'CAN_PRINT') return !row.printIssue;
    if (printFilter === 'CANNOT_PRINT') return Boolean(row.printIssue);
    return true;
  });
  const groupCounts = new Map();
  for (const row of candidates) groupCounts.set(row.group, (groupCounts.get(row.group) ?? 0) + 1);
  const groupItems = groups.map(([key, text, tone]) => ({
    key,
    text,
    tone,
    count: key === group ? matches.length : (groupCounts.get(key) ?? 0),
  }));
  matches.sort(
    (left, right) =>
      (sortAscending
        ? left.issuedAt.localeCompare(right.issuedAt)
        : right.issuedAt.localeCompare(left.issuedAt)) || left.code.localeCompare(right.code)
  );
  const size = Number(query.get('size'));
  const pageSize = pageSizes.includes(size) ? size : pageSizes[0];
  const page = Math.min(
    Math.max(1, Number.parseInt(query.get('page'), 10) || 1),
    Math.max(1, Math.ceil(matches.length / pageSize))
  );
  const start = (page - 1) * pageSize;
  const rows = matches.slice(start, start + pageSize);
  const today = nowLocalInput().slice(0, 10);
  const summaryValues = [
    matches.length,
    matches.filter((row) => row.date === today).length,
    matches.filter((row) => !row.printIssue).length,
    matches.filter((row) => row.printIssue).length,
  ];
  const tableParams = new URLSearchParams(query);
  tableParams.delete('detail');
  const tableKey = tableParams.toString();
  const selectedCodes = selection.key === tableKey ? selection.codes : [];

  const update = (key, value, replace = false) => {
    const next = new URLSearchParams(tableParams);
    if (key !== 'page') next.delete('page');
    if (value) next.set(key, value);
    else next.delete(key);
    setSelection({ key: '', codes: [] });
    setQuery(next, { replace });
  };
  const changeGroup = (value) => {
    const next = new URLSearchParams(tableParams);
    for (const key of ['type', 'status', 'creator', 'print', 'page']) next.delete(key);
    if (value) next.set('group', value);
    else next.delete('group');
    setSelection({ key: '', codes: [] });
    setFilterOpen(false);
    setQuery(next);
  };
  const detailLocation = (value) => {
    const next = new URLSearchParams(tableParams);
    next.set('detail', value);
    return `?${next}`;
  };

  return (
    <main className="invoice-page invoice-list-page admin-list-page">
      <DirectoryHeader
        title="Quản lý phiếu"
        breadcrumb="Quản lý phiếu"
        help="Quản lý và tra cứu chứng từ nghiệp vụ trên toàn hệ thống."
      >
        {records.length > 0 && <span data-admin-status="blue">Dữ liệu kiểm thử</span>}
      </DirectoryHeader>

      <section className="invoice-summary" aria-label="Tổng quan phiếu">
        {summary.map(([title, tone, icon, help], index) => (
          <DirectorySummaryCard
            key={title}
            title={title}
            tone={tone}
            icon={icon}
            value={state.data ? summaryValues[index].toLocaleString('vi-VN') : '—'}
            help={help}
          />
        ))}
      </section>

      <section className="invoice-filters" aria-label="Bộ lọc phiếu">
        <DirectoryFilterToolbar
          keyword={keyword}
          onSearch={(value) => update('keyword', value, true)}
          searchLabel="Tìm kiếm phiếu"
          placeholder="Tìm mã phiếu, tham chiếu, đối tượng, người lập…"
          filterOpen={filterOpen}
          setFilterOpen={setFilterOpen}
          filterCount={filterCount}
          onReset={() => {
            setSelection({ key: '', codes: [] });
            setQuery(group ? { group } : {});
          }}
        >
          {filters.map(([key, title, options]) => (
            <FilterDropdown
              key={key}
              label={title}
              options={[['', key === 'status' ? 'Không lọc trạng thái' : 'Tất cả'], ...options]}
              value={query.get(key) || ''}
              onSelect={(value) => update(key, value)}
            />
          ))}
          {dates.map(([key, label]) => (
            <label className="admin-toolbar-field" key={key}>
              {label}
              <input
                type="date"
                value={query.get(key) || ''}
                aria-invalid={invalidRange}
                onChange={(event) => update(key, event.target.value)}
              />
            </label>
          ))}
        </DirectoryFilterToolbar>
        {invalidRange && (
          <p className="invoice-error" role="alert">
            Từ ngày phải trước hoặc bằng đến ngày.
          </p>
        )}
      </section>

      <section className="invoice-results admin-list-body" aria-label="Danh sách phiếu">
        <div className="invoice-bulk" role="group" aria-label="Xuất phiếu đã chọn">
          <strong>
            Đã chọn <span>{selectedCodes.length}</span> phiếu
          </strong>
          <div className="admin-page-actions">
            <AdminPageAction
              variant="primary"
              icon="print"
              compact
              disabled
              title="Chưa kết nối dịch vụ in phiếu"
            >
              In đã chọn
            </AdminPageAction>
            <AdminPageAction
              variant="utility"
              icon="download"
              compact
              disabled
              title="Chưa kết nối dịch vụ xuất PDF"
            >
              Tải PDF <ChevronDown size={14} aria-hidden="true" />
            </AdminPageAction>
            <AdminPageAction
              variant="utility"
              icon="reload"
              compact
              onClick={() => {
                setSelection({ key: '', codes: [] });
                setRevision((value) => value + 1);
              }}
            >
              Làm mới
            </AdminPageAction>
          </div>
        </div>
        <ResultsTable
          headers={[
            <th key="select">
              <input
                type="checkbox"
                aria-label="Chọn tất cả phiếu trên trang"
                disabled={!rows.length}
                checked={rows.length > 0 && selectedCodes.length === rows.length}
                onChange={(event) =>
                  setSelection({
                    key: tableKey,
                    codes: event.target.checked ? rows.map(({ code }) => code) : [],
                  })
                }
              />
            </th>,
            ...columns.map((column) => (
              <th
                key={column}
                scope="col"
                className={column === 'Giá trị' ? 'invoice-number' : undefined}
                aria-sort={
                  column === 'Ngày lập' ? (sortAscending ? 'ascending' : 'descending') : undefined
                }
              >
                {column === 'Ngày lập' ? (
                  <button
                    type="button"
                    className="invoice-sort"
                    onClick={() => update('sort', sortAscending ? '' : 'asc')}
                    disabled={!records.length}
                  >
                    Ngày lập{' '}
                    {sortAscending ? (
                      <ArrowUp size={12} aria-hidden="true" />
                    ) : (
                      <ArrowDown size={12} aria-hidden="true" />
                    )}
                  </button>
                ) : (
                  column
                )}
              </th>
            )),
          ]}
          loading={state.loading}
          error={state.error}
          emptyText="Không tìm thấy phiếu phù hợp."
        >
          {rows.map((row) => (
            <tr
              key={row.code}
              className={selectedCodes.includes(row.code) ? 'is-selected' : undefined}
            >
              <td>
                <input
                  type="checkbox"
                  aria-label={`Chọn phiếu ${row.code}`}
                  checked={selectedCodes.includes(row.code)}
                  onChange={(event) =>
                    setSelection({
                      key: tableKey,
                      codes: event.target.checked
                        ? [...selectedCodes, row.code]
                        : selectedCodes.filter((code) => code !== row.code),
                    })
                  }
                />
              </td>
              <td>
                <Link className="invoice-code" to={detailLocation(row.code)}>
                  {row.code}
                </Link>
                <small>{groupNames[row.group]}</small>
              </td>
              <td>{row.typeLabel}</td>
              <td className="invoice-reference">
                <VoucherReferences
                  references={row.references}
                  onOpen={(reference) => openReference(row, reference)}
                  compact
                />
              </td>
              <td>
                {row.party}
                {row.partyNote && <small>{row.partyNote}</small>}
              </td>
              <td className="invoice-date">{formatDateTimeVN(row.issuedAt)}</td>
              <td>{row.creator}</td>
              <td className="invoice-number">{amountText(row.amount)}</td>
              <td>
                <VoucherStatus row={row} />
              </td>
              <td>
                <VoucherStatus row={row} print />
              </td>
              <td>
                <div className="invoice-row-actions">
                  <DirectoryRowMenu
                    code={row.code}
                    entity="phiếu"
                    groups={[[{ label: 'Xem chi tiết', to: detailLocation(row.code) }]]}
                  />
                </div>
              </td>
            </tr>
          ))}
        </ResultsTable>
        <footer className="admin-table-footer voucher-table-footer">
          <TableStatusFilters
            items={groupItems}
            value={group}
            label="Lọc theo nhóm phiếu"
            caption="Nhóm phiếu"
            loading={state.loading}
            onChange={changeGroup}
          />
          <div className="admin-table-footer voucher-pagination">
            <p>
              Hiển thị {rows.length ? `${start + 1}–${start + rows.length}` : '0'} trên tổng số{' '}
              {matches.length.toLocaleString('vi-VN')} phiếu
            </p>
            <TablePagination
              showSummary={false}
              totalItems={matches.length}
              currentPage={page}
              pageSize={pageSize}
              idPrefix="voucher"
              pageSizeOptions={pageSizes}
              onPageChange={(value) => update('page', value > 1 ? value : '')}
              onPageSizeChange={(value) => update('size', value)}
            />
          </div>
        </footer>
      </section>
      {visibleVoucher && (
        <VoucherDetails
          key={`${visibleVoucher.code}:${Boolean(activeReference)}`}
          row={visibleVoucher}
          onReference={openReference}
          onClose={() => {
            if (activeReference) setActiveReference(null);
            else setQuery(tableParams, { replace: true });
          }}
        />
      )}
      {activeReference && !visibleVoucher && (
        <VoucherReferenceDetails
          {...activeReference}
          onReference={openReference}
          onClose={() => setActiveReference(null)}
        />
      )}
    </main>
  );
}
