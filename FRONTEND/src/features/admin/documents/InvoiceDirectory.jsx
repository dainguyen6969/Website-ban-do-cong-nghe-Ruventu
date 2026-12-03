import { useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CircleCheck,
  Clock,
  FileText,
  Wallet,
  XCircle,
} from 'lucide-react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { apiRequest } from '../../../auth/backendAuth';
import { hasAdminPermission, hasSystemAdminPermission } from '../../../auth/roleModel';
import AdminHelp from '../../../shared/components/ui/AdminHelp';
import AdminPageAction from '../../../shared/components/ui/AdminPageAction';
import FilterDropdown from '../../../shared/components/ui/FilterDropdown';
import { useAdminPermissions } from '../../../shared/components/ui/PermissionGate';
import TablePagination from '../../../shared/components/ui/TablePagination';
import { formatDateTimeVN } from '../../../shared/services/mutationUtils';
import { printWarrantyDocument } from '../warranty/components/warrantyPrint';
import { BillingChange, InvoiceBillingInfo } from './InvoiceBillingForm';
import InvoiceAdjustmentFlow, { InvoiceAdjustmentRequest } from './InvoiceAdjustmentFlow';
import {
  adjustmentActions,
  adjustmentControls,
  adjustmentStates,
  adjustmentTypes,
} from './invoiceAdjustments';
import {
  DirectoryFilterToolbar,
  DirectoryHeader,
  DirectoryRowMenu,
  DirectorySummaryCard,
  DirectoryTabs,
  ResultsTable,
} from './DocumentDirectoryLayout';
import useDocumentRequest from './useDocumentRequest';

const path = '/admin/chung-tu/hoa-don';
const api = '/api/v1/admin/invoices';
const labels = {
  ONLINE: 'Bán online',
  TAI_QUAY: 'Bán tại quầy',
  DON_CHO_HANG: 'Bán từ đơn chờ hàng',
  BAO_HANH: 'Bảo hành',
  NHA_CUNG_CAP: 'Nhà cung cấp',
  HIEU_LUC: 'Hiệu lực',
  HUY: 'Đã hủy',
  DA_GHI_NHAN: 'Đã ghi nhận',
  DA_THANH_TOAN: 'Đã thanh toán',
  CHUA_THANH_TOAN: 'Chưa thanh toán',
  THANH_TOAN_MOT_PHAN: 'Thanh toán một phần',
  KHONG_CAN_HOAN: 'Không cần hoàn',
  DA_HOAN: 'Đã hoàn',
  HOAN_MOT_PHAN: 'Hoàn một phần',
  CHO_HOAN: 'Chờ hoàn',
  DA_GHI_NHAN_HOAN: 'Đã ghi nhận hoàn',
  YES: 'Đã có điều chỉnh',
  NO: 'Chưa có điều chỉnh',
  DANG_DIEU_CHINH: 'Đang điều chỉnh',
  DA_DIEU_CHINH: 'Đã điều chỉnh',
  DA_DIEU_CHINH_DANG_XU_LY: 'Đã điều chỉnh, đang xử lý yêu cầu mới',
  SUA_THONG_TIN: 'Điều chỉnh thông tin',
  DUYET_MIEN_GIAM: 'Duyệt miễn giảm',
  AP_DUNG_BAO_GIA_DA_DUYET: 'Áp dụng báo giá đã duyệt',
  DUYET_CONG_NO: 'Duyệt công nợ',
};
const tones = {
  HIEU_LUC: 'green',
  HUY: 'red',
  DA_GHI_NHAN: 'green',
  DA_THANH_TOAN: 'green',
  CHUA_THANH_TOAN: 'amber',
  THANH_TOAN_MOT_PHAN: 'amber',
  DA_HOAN: 'green',
  HOAN_MOT_PHAN: 'amber',
  CHO_HOAN: 'amber',
  DA_GHI_NHAN_HOAN: 'blue',
  YES: 'blue',
  DANG_DIEU_CHINH: 'amber',
  DA_DIEU_CHINH: 'blue',
  DA_DIEU_CHINH_DANG_XU_LY: 'amber',
};
const filters = {
  type: ['Loại hóa đơn', ['ONLINE', 'TAI_QUAY', 'DON_CHO_HANG', 'BAO_HANH', 'NHA_CUNG_CAP']],
  effectiveness: ['Hiệu lực', ['HIEU_LUC', 'HUY', 'DA_GHI_NHAN']],
  payment: ['Thanh toán', ['CHUA_THANH_TOAN', 'THANH_TOAN_MOT_PHAN', 'DA_THANH_TOAN']],
  refund: [
    'Hoàn tiền',
    ['KHONG_CAN_HOAN', 'CHO_HOAN', 'HOAN_MOT_PHAN', 'DA_HOAN', 'DA_GHI_NHAN_HOAN'],
  ],
  adjustment: ['Điều chỉnh', ['YES', 'NO']],
};
const historyTypes = [
  'SUA_THONG_TIN',
  'TANG_GIA_TRI',
  'GIAM_GIA_TRI',
  'DIEU_CHINH_VAT',
  'MIEN_GIAM',
  'AP_DUNG_BAO_GIA_DA_DUYET',
  'DUYET_MIEN_GIAM',
  'DUYET_CONG_NO',
  'HUY',
];
const views = [
  ['', 'Tất cả'],
  ['OUT', 'Hóa đơn đầu ra'],
  ['IN', 'Hóa đơn đầu vào'],
  ['HISTORY', 'Lịch sử điều chỉnh'],
];
const empty = { items: [], summary: {}, creators: [], total: 0, page: 0, size: 10 };
const label = (value) =>
  labels[value] || adjustmentTypes[value]?.[0] || adjustmentStates[value]?.[0] || value || '—';
const money = (value) => (value == null ? '—' : `${Number(value).toLocaleString('vi-VN')}đ`);
const date = (value) => (value ? formatDateTimeVN(value) : '—');
const options = (values) => [['', 'Tất cả'], ...values.map((value) => [value, label(value)])];

function detailPath(kind, id, search, section) {
  const query = search.toString();
  return `${path}/${kind}/${id}${query ? `?${query}` : ''}${section ? `#${section}` : ''}`;
}

function sourcePath(kind, id) {
  if (kind === 'SALE') return `/admin/don-hang/danh-sach-don-hang/${id}`;
  if (kind === 'WARRANTY') return `/admin/bao-hanh/chi-tiet/${id}?muc=hoa-don`;
  return `/kho-hang/nhap-hang/${id}`;
}

function InvoiceReferences({ item }) {
  const references =
    item.kind === 'SUPPLIER'
      ? item.purchase_references
      : item.source_id && item.source_code
        ? [{ id: item.source_id, code: item.source_code }]
        : [];

  if (!references?.length) return item.purchase_codes || item.source_code || '—';

  return (
    <div className="invoice-reference-links">
      {references.map(({ id, code }) => (
        <Link
          key={id}
          className="invoice-reference-link"
          to={sourcePath(item.kind, id)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${code} (mở trong tab mới)`}
        >
          {code}
          <ArrowUpRight size={13} aria-hidden="true" />
        </Link>
      ))}
    </div>
  );
}

function Badge({ value }) {
  if (!value) return '—';
  return (
    <span data-admin-status={tones[value] || adjustmentStates[value]?.[1] || 'neutral'}>
      {label(value)}
    </span>
  );
}

function usePdf() {
  const [state, setState] = useState({});
  const open = async (url, name, mode, ids) => {
    if (state.loading) return;
    const popup = mode === 'preview' ? window.open('', '_blank') : null;
    if (mode === 'preview' && !popup) {
      setState({ error: 'Trình duyệt đã chặn cửa sổ xem PDF.' });
      return;
    }
    if (popup) {
      popup.opener = null;
      popup.document.title = 'Đang tải PDF';
    }
    setState({ loading: true });
    try {
      const request = { responseType: 'blob' };
      if (ids) {
        request.method = 'POST';
        request.body = JSON.stringify({ format: name.endsWith('.zip') ? 'zip' : 'pdf', ids });
      }
      const blob = await apiRequest(url, request);
      const file = URL.createObjectURL(blob);
      if (popup) {
        popup.location.replace(file);
      } else {
        const link = document.createElement('a');
        link.href = file;
        link.download = name;
        link.click();
      }
      window.setTimeout(() => URL.revokeObjectURL(file), 120000);
      setState({});
    } catch (error) {
      popup?.close();
      setState({ error: error.message });
    }
  };
  const printWarranty = async (ticketId, invoiceId) => {
    if (state.loading) return;
    setState({ loading: true });
    try {
      await printWarrantyDocument(ticketId, 'invoice', invoiceId);
      setState({});
    } catch (error) {
      setState({ error: error.message });
    }
  };
  return { ...state, open, printWarranty };
}

function InvoiceList() {
  const { access } = useAdminPermissions() || {};
  const [search, setSearch] = useSearchParams();
  const [keyword, setKeyword] = useState(search.get('keyword') || '');
  const [selected, setSelected] = useState({ key: '', ids: [] });
  const [revision, setRevision] = useState(0);
  const [adjusting, setAdjusting] = useState(null);
  const [adjustmentNotice, setAdjustmentNotice] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const pdf = usePdf();
  const view = views.some(([key]) => key === search.get('view')) ? search.get('view') : '';
  const history = view === 'HISTORY';
  const params = new URLSearchParams();
  const activeFilters = history
    ? [
        'keyword',
        'type',
        'invoiceType',
        'requestStatus',
        'historyCreator',
        'historyReviewer',
        'from',
        'to',
        'page',
        'size',
      ]
    : [
        'keyword',
        'type',
        'effectiveness',
        'payment',
        'refund',
        'creator',
        'adjustment',
        'from',
        'to',
        'sort',
        'page',
        'size',
      ];
  for (const key of activeFilters) if (search.has(key)) params.set(key, search.get(key));
  if (history) params.set('history', 'true');
  else if (view) params.set('direction', view);
  const query = params.toString();
  const state = useDocumentRequest(`${api}?${query}`, revision);
  const data = state.data || empty;
  const hasPrint = hasAdminPermission(access, 'hoa_don', 'in');
  const hasEdit = hasAdminPermission(access, 'hoa_don', 'sua');
  const canEditWarranty = hasEdit && hasSystemAdminPermission(access, 'bao_hanh', 'sua');
  const canReview = hasSystemAdminPermission(access, 'hoa_don', 'sua');

  const savedAdjustment = (result) => {
    setAdjusting(null);
    setAdjustmentNotice(
      result?.status && adjustmentStates[result.status]
        ? `Yêu cầu ${result.event_code || ''} · ${label(result.status)}`
        : 'Đã ghi nhận điều chỉnh hóa đơn.'
    );
    setRevision((value) => value + 1);
  };
  const printIds = hasPrint
    ? data.items.filter((item) => item.kind === 'SALE').map((item) => item.id)
    : [];
  const selectionKey = `${query}/${revision}`;
  const chosen = selected.key === selectionKey ? selected.ids : [];
  const all = printIds.length > 0 && printIds.every((id) => chosen.includes(id));
  const exportDisabled = !chosen.length || chosen.length > 20 || pdf.loading;
  const rangeInvalid =
    search.get('from') && search.get('to') && search.get('from') > search.get('to');
  const filterCount = activeFilters.filter(
    (key) => !['keyword', 'sort', 'page', 'size'].includes(key) && search.get(key)
  ).length;

  useEffect(() => {
    const close = (event) => {
      const menu = document.querySelector('.invoice-row-menu:popover-open');
      if (menu && event.target !== menu) menu.hidePopover();
    };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, []);

  const update = (fields, replace = false) => {
    setSearch(
      (current) => {
        const next = new URLSearchParams(current);
        if (!Object.hasOwn(fields, 'page')) next.delete('page');
        for (const [key, value] of Object.entries(fields)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next;
      },
      { replace }
    );
  };
  const setView = (next) => {
    setFilterOpen(false);
    const keep = new URLSearchParams();
    for (const key of ['keyword', 'from', 'to', 'size']) {
      if (search.has(key)) keep.set(key, search.get(key));
    }
    if (next) keep.set('view', next);
    setSearch(keep);
  };
  const reset = () => {
    setKeyword('');
    setSearch(view ? { view } : {});
  };

  const rowActions = (item) => {
    const sale = item.kind === 'SALE';
    const warranty = item.kind === 'WARRANTY';
    const activeWarranty = warranty && item.effectiveness === 'HIEU_LUC';
    const detail = (section) => detailPath(item.kind, item.id, search, section);
    const file = `${api}/SALE/${item.id}/pdf`;
    const name = `hoa-don-ban-hang-${item.id}.pdf`;
    const printReason = !hasPrint
      ? 'Tài khoản chưa có quyền in hóa đơn.'
      : pdf.loading
        ? 'Đang xử lý bản in.'
        : undefined;
    const pdfReason = printReason || (!sale ? 'Loại hóa đơn này chưa có mẫu PDF.' : undefined);
    return [
      [
        { label: 'Xem chi tiết', to: detail('information') },
        { label: 'Xem chứng từ tham chiếu', to: detail('references') },
        {
          label: `Xem lịch sử điều chỉnh (${item.adjustment_history_count ?? item.adjustment_count ?? 0})`,
          to: detail('history'),
        },
      ],
      [
        {
          label: 'Điều chỉnh hóa đơn',
          onClick: () => setAdjusting({ invoice: item }),
          reason: !hasEdit
            ? 'Tài khoản chưa có quyền điều chỉnh.'
            : item.effectiveness === 'HUY'
              ? 'Hóa đơn đã hủy.'
              : undefined,
        },
        ...(!warranty
          ? [
              {
                label: 'Thay thế hóa đơn',
                reason: 'Chưa có nghiệp vụ thay thế cho loại hóa đơn này.',
              },
            ]
          : []),
        {
          label: 'Hủy hóa đơn',
          danger: true,
          onClick: () =>
            setAdjusting({ invoice: item, initialType: 'WARRANTY', initialWarrantyAction: 'HUY' }),
          reason:
            activeWarranty && canEditWarranty
              ? undefined
              : warranty && !activeWarranty
                ? 'Hóa đơn đã hủy.'
                : warranty && !canEditWarranty
                  ? 'Tài khoản chưa có quyền hủy hóa đơn.'
                  : 'Loại hóa đơn này chưa hỗ trợ hủy từ danh sách.',
        },
      ],
      [
        {
          label: 'Xem trước PDF',
          reason: pdfReason,
          onClick: () => pdf.open(file, name, 'preview'),
        },
        {
          label: 'In hóa đơn',
          reason:
            printReason || (!sale && !warranty ? 'Chưa có mẫu in cho hóa đơn đầu vào.' : undefined),
          onClick: () =>
            warranty ? pdf.printWarranty(item.source_id, item.id) : pdf.open(file, name, 'preview'),
        },
        {
          label: 'Tải xuống PDF',
          reason: pdfReason,
          onClick: () => pdf.open(`${file}?download=true`, name, 'download'),
        },
      ],
    ];
  };

  const historyActions = (item) => {
    const original = detailPath(item.kind, item.invoice_id, search, 'information');
    const pdfPath = `${api}/${item.kind}/${item.invoice_id}/adjustments/${encodeURIComponent(item.event_code)}/pdf`;
    const pdfName = `bien-ban-dieu-chinh-${item.event_code}.pdf`;
    const request = Boolean(item.is_request);
    const canEditRequest =
      hasEdit &&
      (canReview || String(item.author_id ?? '') === String(access?.nguoi_dung_id ?? ''));
    const controls = request
      ? adjustmentControls(item.status, {
          edit: canEditRequest,
          review: canReview,
          cancel: canEditRequest,
        })
      : [];
    return [
      [
        ...controls.map((action) => ({
          label:
            item.status === 'YEU_CAU_BO_SUNG' && action === 'SUBMIT'
              ? 'Gửi lại phê duyệt'
              : adjustmentActions[action],
          onClick: () => setAdjusting({ requestId: item.id, action }),
        })),
        request
          ? {
              label: 'Xem chi tiết điều chỉnh',
              onClick: () => setAdjusting({ requestId: item.id }),
            }
          : {
              label: 'Xem chi tiết điều chỉnh',
              to: detailPath(item.kind, item.invoice_id, search, `event-${item.event_code}`),
            },
        { label: `Mở hóa đơn gốc (${item.invoice_code})`, to: original },
        ...(hasPrint && (item.status === 'DA_AP_DUNG' || !request)
          ? [
              {
                label: 'In biên bản điều chỉnh',
                onClick: () => pdf.open(pdfPath, pdfName, 'preview'),
              },
              {
                label: 'Tải PDF biên bản',
                onClick: () => pdf.open(`${pdfPath}?download=true`, pdfName, 'download'),
              },
            ]
          : []),
      ],
    ];
  };

  useEffect(() => {
    if (keyword.trim() === (search.get('keyword') || '')) return;
    const timer = setTimeout(() => {
      setSearch(
        (current) => {
          const next = new URLSearchParams(current);
          next.delete('page');
          if (keyword.trim()) next.set('keyword', keyword.trim());
          else next.delete('keyword');
          return next;
        },
        { replace: true }
      );
    }, 300);
    return () => clearTimeout(timer);
  }, [keyword, search, setSearch]);

  const changeSort = (field, direction) =>
    update({
      sort:
        search.get('sort') === `${field}_${direction}`
          ? `${field}_${direction === 'ASC' ? 'DESC' : 'ASC'}`
          : `${field}_${direction}`,
    });
  const sortable = (field, text, initial, className) => {
    const sort = search.get('sort') || 'DATE_DESC';
    const active = sort.startsWith(field);
    return (
      <th
        key={field}
        className={className}
        aria-sort={active ? (sort.endsWith('ASC') ? 'ascending' : 'descending') : 'none'}
      >
        <button
          className="invoice-sort"
          onClick={() => changeSort(field, active ? sort.split('_')[1] : initial)}
        >
          {text}
          {active ? (sort.endsWith('ASC') ? ' ↑' : ' ↓') : ''}
        </button>
      </th>
    );
  };
  const tabs = views.map(([key, title]) => [
    key,
    key === 'HISTORY' && data.historyCount > 0 ? `${title} (${data.historyCount})` : title,
  ]);

  const headers = history
    ? [
        'Mã điều chỉnh',
        'Hóa đơn gốc',
        'Tham chiếu',
        'Loại điều chỉnh',
        'Chênh lệch',
        'Ngày lập',
        'Người lập',
        'Người duyệt',
        'Trạng thái',
        'Thao tác',
      ].map((value) => (
        <th key={value} className={value === 'Chênh lệch' ? 'invoice-number' : undefined}>
          {value}
        </th>
      ))
    : [
        ...(hasPrint
          ? [
              <th key="select">
                <input
                  type="checkbox"
                  aria-label="Chọn bản in trên trang"
                  checked={all}
                  disabled={!printIds.length}
                  onChange={() => setSelected({ key: selectionKey, ids: all ? [] : printIds })}
                />
              </th>,
            ]
          : []),
        sortable('CODE', 'Mã hóa đơn', 'ASC'),
        <th key="type">Loại hóa đơn</th>,
        <th key="ref">Tham chiếu</th>,
        <th key="party">Khách hàng / Nhà cung cấp</th>,
        <th key="tax">Mã số thuế</th>,
        sortable('DATE', 'Ngày lập', 'DESC'),
        sortable('AMOUNT', 'Tổng tiền', 'DESC', 'invoice-number'),
        <th className="invoice-number" key="paid">
          Đã thanh toán
        </th>,
        <th className="invoice-number" key="outstanding">
          Còn phải thanh toán
        </th>,
        <th key="payment">Trạng thái thanh toán</th>,
        <th key="refund">Hoàn tiền</th>,
        <th key="adjustment">Điều chỉnh</th>,
        <th key="creator">Người lập</th>,
        <th key="status">Trạng thái hóa đơn</th>,
        <th key="actions">Thao tác</th>,
      ];

  return (
    <main className="invoice-page invoice-list-page admin-list-page">
      <DirectoryHeader
        breadcrumb="Quản lý hóa đơn"
        title="Quản lý hóa đơn"
        help="Hóa đơn bán hàng nội bộ lấy từ đơn đã hoàn tất. Hóa đơn nhà cung cấp và bảo hành dùng hồ sơ tại nghiệp vụ nguồn."
      >
        <AdminPageAction
          variant="utility"
          icon="reload"
          onClick={() => setRevision((value) => value + 1)}
        >
          Làm mới
        </AdminPageAction>
      </DirectoryHeader>

      {history ? (
        <section className="invoice-summary" aria-label="Tổng quan điều chỉnh">
          {[
            ['Tổng số yêu cầu', 'slate', FileText, Object.keys(adjustmentStates)],
            ['Đã áp dụng', 'green', CircleCheck, ['DA_AP_DUNG']],
            [
              'Đang xử lý',
              'amber',
              Clock,
              ['BAN_NHAP', 'CHO_PHE_DUYET', 'YEU_CAU_BO_SUNG', 'DA_PHE_DUYET'],
            ],
            ['Đã từ chối / hủy yêu cầu', 'red', XCircle, ['TU_CHOI', 'HUY_YEU_CAU']],
          ].map(([title, tone, icon, keys]) => (
            <DirectorySummaryCard
              key={title}
              title={title}
              tone={tone}
              icon={icon}
              value={
                state.data
                  ? keys
                      .reduce((sum, key) => sum + Number(data.summary[key] ?? 0), 0)
                      .toLocaleString('vi-VN')
                  : '—'
              }
            />
          ))}
        </section>
      ) : (
        <section className="invoice-summary" aria-label="Tổng quan hóa đơn">
          <DirectorySummaryCard
            title="Tổng hóa đơn"
            tone="slate"
            icon={FileText}
            value={state.data ? data.total.toLocaleString('vi-VN') : '—'}
          />
          <DirectorySummaryCard
            title="Giá trị đầu ra hiệu lực"
            tone="green"
            icon={ArrowUpRight}
            value={money(data.summary.outbound)}
          />
          <DirectorySummaryCard
            title="Giá trị đầu vào đã ghi nhận"
            tone="blue"
            icon={ArrowDownLeft}
            value={money(data.summary.inbound)}
          />
          <DirectorySummaryCard
            title="Còn phải thu đã đối soát"
            tone="amber"
            icon={Wallet}
            value={money(data.summary.receivable)}
            help={[
              'Chỉ cộng các hóa đơn có số liệu đối soát.',
              Number(data.summary.unknown_receivable) > 0 &&
                `${data.summary.unknown_receivable} hóa đơn đầu ra chưa có số đối soát.`,
              Number(data.summary.unknown_payable) > 0 &&
                `${data.summary.unknown_payable} hóa đơn đầu vào chưa phân bổ tiền.`,
            ]
              .filter(Boolean)
              .join(' ')}
          />
        </section>
      )}

      <section className="invoice-filters" aria-label="Bộ lọc hóa đơn">
        <DirectoryTabs list={tabs} current={view} onChange={setView} ariaLabel="Nhóm hóa đơn" />
        <DirectoryFilterToolbar
          keyword={keyword}
          onSearch={setKeyword}
          searchLabel="Tìm kiếm hóa đơn"
          placeholder={
            history
              ? 'Tìm mã điều chỉnh, hóa đơn gốc, tham chiếu…'
              : 'Tìm mã hóa đơn, tham chiếu, đối tượng…'
          }
          filterOpen={filterOpen}
          setFilterOpen={setFilterOpen}
          filterCount={filterCount}
          onReset={reset}
        >
          {(history
            ? [
                ['type', ['Loại điều chỉnh', historyTypes]],
                ['invoiceType', filters.type],
                ['requestStatus', ['Trạng thái', Object.keys(adjustmentStates)]],
              ]
            : Object.entries(filters)
          ).map(([key, [title, values]]) => (
            <FilterDropdown
              key={key}
              label={title}
              options={options(values)}
              value={search.get(key) || ''}
              onSelect={(value) => update({ [key]: value })}
            />
          ))}
          {history ? (
            [
              ['historyCreator', 'Người lập', data.creators],
              ['historyReviewer', 'Người duyệt', data.reviewers],
            ].map(([key, title, people]) => (
              <FilterDropdown
                key={key}
                label={title}
                value={search.get(key) || ''}
                options={[
                  ['', 'Tất cả'],
                  ['UNKNOWN', 'Chưa ghi nhận'],
                  ...(people || []).map(({ id, name }) => [id, name]),
                ]}
                onSelect={(value) => update({ [key]: value })}
              />
            ))
          ) : (
            <FilterDropdown
              label="Người lập"
              value={search.get('creator') || ''}
              options={[
                ['', 'Tất cả'],
                ['UNKNOWN', 'Hệ thống / Không có thông tin'],
                ...data.creators.map(({ id, name }) => [id, name]),
              ]}
              onSelect={(value) => update({ creator: value })}
            />
          )}
          {[
            ['from', 'Từ ngày'],
            ['to', 'Đến ngày'],
          ].map(([key, text]) => (
            <label className="admin-toolbar-field" key={key}>
              {text}
              <input
                type="date"
                value={search.get(key) || ''}
                aria-invalid={Boolean(rangeInvalid)}
                onChange={(event) => update({ [key]: event.target.value })}
              />
            </label>
          ))}
        </DirectoryFilterToolbar>
        {rangeInvalid && (
          <p className="invoice-error" role="alert">
            Từ ngày phải trước hoặc bằng đến ngày.
          </p>
        )}
      </section>

      <section className="invoice-results admin-list-body">
        {adjustmentNotice && (
          <p className="invoice-success" role="status">
            {adjustmentNotice}
          </p>
        )}
        {!history && hasPrint && (
          <div className="invoice-bulk" role="group" aria-label="Xuất hóa đơn đã chọn">
            <span className="admin-heading-with-help">
              <strong>
                Đã chọn <span>{chosen.length}</span> hóa đơn
              </strong>
              <AdminHelp>
                Chọn tối đa 20 hóa đơn bán hàng nội bộ từ trang đang xem. Mở bản PDF để in bằng
                trình duyệt.
              </AdminHelp>
            </span>
            <div className="admin-page-actions">
              <AdminPageAction
                variant="primary"
                icon="print"
                disabled={exportDisabled}
                onClick={() => pdf.open(`${api}/export`, 'hoa-don.pdf', 'preview', chosen)}
              >
                In đã chọn
              </AdminPageAction>
              <AdminPageAction
                variant="utility"
                icon="download"
                disabled={exportDisabled}
                onClick={() => pdf.open(`${api}/export`, 'hoa-don.pdf', 'download', chosen)}
              >
                Gộp PDF
              </AdminPageAction>
              <AdminPageAction
                variant="utility"
                icon="download"
                disabled={exportDisabled}
                onClick={() => pdf.open(`${api}/export`, 'hoa-don.zip', 'download', chosen)}
              >
                Tải ZIP
              </AdminPageAction>
            </div>
          </div>
        )}
        {chosen.length > 20 && (
          <p className="invoice-error" role="status">
            Mỗi lần in hoặc tải tối đa 20 hóa đơn.
          </p>
        )}
        {pdf.error && (
          <p className="invoice-error" role="alert">
            {pdf.error}
          </p>
        )}
        <ResultsTable
          headers={headers}
          loading={state.loading}
          error={rangeInvalid ? '' : state.error}
          emptyText={
            history ? 'Không tìm thấy điều chỉnh phù hợp.' : 'Không tìm thấy hóa đơn phù hợp.'
          }
        >
          {data.items.map((item) =>
            history ? (
              <tr key={item.event_code}>
                <td>
                  {item.is_request ? (
                    <button
                      type="button"
                      className="invoice-code invoice-event-code"
                      onClick={() => setAdjusting({ requestId: item.id })}
                    >
                      {item.event_code}
                    </button>
                  ) : (
                    <strong>{item.event_code}</strong>
                  )}
                </td>
                <td>
                  <Link
                    className="invoice-code"
                    to={detailPath(item.kind, item.invoice_id, search)}
                  >
                    {item.invoice_code}
                  </Link>
                </td>
                <td className="invoice-reference">
                  <InvoiceReferences item={item} />
                </td>
                <td>
                  <div className="admin-heading-with-help">
                    <span>{label(item.action)}</span>
                    {item.reason && <AdminHelp>{item.reason}</AdminHelp>}
                  </div>
                </td>
                <td className="invoice-number">
                  {item.amount_change > 0 && '+'}
                  {money(item.amount_change)}
                  {item.is_request && item.status !== 'DA_AP_DUNG' && (
                    <small>
                      {['HUY_YEU_CAU', 'TU_CHOI'].includes(item.status)
                        ? 'Không áp dụng'
                        : 'Chưa áp dụng'}
                    </small>
                  )}
                </td>
                <td className="invoice-date">{date(item.event_date)}</td>
                <td>{item.author || '—'}</td>
                <td>{item.approver || '—'}</td>
                <td>
                  <Badge value={item.status || 'DA_AP_DUNG'} />
                </td>
                <td>
                  <div className="invoice-row-actions">
                    {item.is_request ? (
                      item.status === 'DA_PHE_DUYET' && canReview ? (
                        <AdminPageAction
                          compact
                          variant="primary"
                          onClick={() => setAdjusting({ requestId: item.id, action: 'APPLY' })}
                        >
                          Áp dụng
                        </AdminPageAction>
                      ) : (
                        <button
                          type="button"
                          className="admin-table-view-action"
                          onClick={() => setAdjusting({ requestId: item.id })}
                        >
                          {['HUY_YEU_CAU', 'TU_CHOI'].includes(item.status)
                            ? 'Tra cứu'
                            : 'Chi tiết'}
                        </button>
                      )
                    ) : (
                      <Link
                        className="admin-table-view-action"
                        to={detailPath(
                          item.kind,
                          item.invoice_id,
                          search,
                          `event-${item.event_code}`
                        )}
                      >
                        Chi tiết
                      </Link>
                    )}
                    <DirectoryRowMenu
                      code={item.event_code}
                      entity="yêu cầu"
                      vertical
                      groups={historyActions(item)}
                    />
                  </div>
                </td>
              </tr>
            ) : (
              <tr
                key={`${item.kind}-${item.id}`}
                className={
                  item.kind === 'SALE' && chosen.includes(item.id) ? 'is-selected' : undefined
                }
              >
                {hasPrint && (
                  <td>
                    {item.kind === 'SALE' && (
                      <input
                        type="checkbox"
                        aria-label={`Chọn ${item.code}`}
                        checked={chosen.includes(item.id)}
                        onChange={(event) =>
                          setSelected({
                            key: selectionKey,
                            ids: event.target.checked
                              ? [...chosen, item.id]
                              : chosen.filter((id) => id !== item.id),
                          })
                        }
                      />
                    )}
                  </td>
                )}
                <td>
                  <Link className="invoice-code" to={detailPath(item.kind, item.id, search)}>
                    {item.code}
                  </Link>
                  <small>{item.kind === 'SUPPLIER' ? 'Đầu vào' : 'Đầu ra'}</small>
                </td>
                <td>{label(item.subtype)}</td>
                <td className="invoice-reference">
                  <InvoiceReferences item={item} />
                </td>
                <td>
                  <strong>{item.party || '—'}</strong>
                </td>
                <td className="invoice-reference">{item.tax_id || '—'}</td>
                <td className="invoice-date">{date(item.issued_at)}</td>
                <td className="invoice-number">
                  <strong>
                    {money(
                      item.financial_adjustment_amount != null ? item.effective_amount : item.amount
                    )}
                  </strong>
                  {Number(item.financial_adjustment_amount) !== 0 &&
                    item.financial_adjustment_amount != null && (
                      <small>
                        <s>{money(item.amount)}</s>
                      </small>
                    )}
                </td>
                <td className="invoice-number">{money(item.paid)}</td>
                <td
                  className={`invoice-number${item.outstanding > 0 ? ' invoice-outstanding' : ''}`}
                >
                  {item.kind === 'SUPPLIER' ? 'Chưa phân bổ' : money(item.outstanding)}
                </td>
                <td>
                  <Badge value={item.payment} />
                </td>
                <td>
                  <Badge value={item.refund} />
                </td>
                <td>
                  <Badge
                    value={
                      item.pending_adjustment_count > 0
                        ? item.applied_adjustment_count > 0
                          ? 'DA_DIEU_CHINH_DANG_XU_LY'
                          : 'DANG_DIEU_CHINH'
                        : (item.applied_adjustment_count ?? item.adjustment_count) > 0
                          ? 'DA_DIEU_CHINH'
                          : 'NO'
                    }
                  />
                  <small>
                    Đã áp dụng: {item.applied_adjustment_count ?? item.adjustment_count ?? 0} lần
                  </small>
                </td>
                <td>{item.creator || '—'}</td>
                <td>
                  <Badge value={item.effectiveness} />
                </td>
                <td>
                  <div className="invoice-row-actions">
                    <DirectoryRowMenu code={item.code} entity="hóa đơn" groups={rowActions(item)} />
                  </div>
                </td>
              </tr>
            )
          )}
        </ResultsTable>
        <div className="admin-table-footer">
          <p>
            Hiển thị {data.items.length} trên tổng số {data.total.toLocaleString('vi-VN')}{' '}
            {history ? 'điều chỉnh' : 'hóa đơn'}
          </p>
          <TablePagination
            showSummary={false}
            totalItems={data.total}
            currentPage={data.page + 1}
            pageSize={data.size}
            idPrefix="invoice"
            pageSizeOptions={[10, 20, 50]}
            onPageChange={(page) => update({ page: page - 1 })}
            onPageSizeChange={(size) => update({ size, page: 0 })}
          />
        </div>
      </section>
      {adjusting?.invoice && (
        <InvoiceAdjustmentFlow
          invoice={adjusting.invoice}
          source={
            adjusting.invoice.source_id
              ? sourcePath(adjusting.invoice.kind, adjusting.invoice.source_id)
              : undefined
          }
          typeLabel={label(adjusting.invoice.subtype)}
          canDirect={canReview}
          canEditWarranty={canEditWarranty}
          initialType={adjusting.initialType}
          initialWarrantyAction={adjusting.initialWarrantyAction}
          onClose={() => setAdjusting(null)}
          onSaved={savedAdjustment}
        />
      )}
      {adjusting?.requestId && (
        <InvoiceAdjustmentRequest
          key={adjusting.requestId}
          id={adjusting.requestId}
          initialAction={adjusting.action}
          invoiceLink={(row) => detailPath(row.kind, row.invoice_id, search, 'information')}
          onClose={() => setAdjusting(null)}
          onSaved={savedAdjustment}
        />
      )}
    </main>
  );
}

function InvoiceDetail({ kind, id }) {
  const { access } = useAdminPermissions() || {};
  const { hash } = useLocation();
  const [adjusting, setAdjusting] = useState(() =>
    hash === '#billing' ? { initialType: 'SUA_THONG_TIN' } : null
  );
  const [savedNotice, setSavedNotice] = useState('');
  const [search] = useSearchParams();
  const [tab, setTab] = useState(() => {
    if (hash === '#references') return 'references';
    if (
      hash === '#history' ||
      hash.startsWith('#event-') ||
      (!hash && search.get('view') === 'HISTORY')
    )
      return 'history';
    return 'information';
  });
  const [revision, setRevision] = useState(0);
  const state = useDocumentRequest(
    `${api}/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`,
    revision
  );
  const pdf = usePdf();
  const detail = state.data;
  const record = detail?.invoice;
  const earliest = detail?.adjustments.findLast(
    (event) => event.before_amount != null && (!event.status || event.status === 'DA_AP_DUNG')
  );
  const originalAmount = earliest?.before_amount ?? record?.amount;
  const href = `${path}${search.size ? `?${search}` : ''}`;
  const references =
    kind === 'SUPPLIER'
      ? detail?.references
      : record?.source_id && [{ id: record.source_id, code: record.source_code }];
  const pdfPath = `${api}/SALE/${id}/pdf`;
  const canEdit = hasAdminPermission(access, 'hoa_don', 'sua') && record?.effectiveness !== 'HUY';
  const savedAdjustment = (result) => {
    setSavedNotice(
      result?.status && adjustmentStates[result.status]
        ? `Yêu cầu ${result.event_code || ''} · ${label(result.status)}`
        : 'Đã ghi nhận điều chỉnh hóa đơn.'
    );
    setAdjusting(null);
    setRevision((value) => value + 1);
  };
  useEffect(() => {
    if (detail && (hash.startsWith('#event-') || hash === '#billing')) {
      document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'nearest' });
    }
  }, [detail, hash]);

  return (
    <main className="invoice-page">
      <DirectoryHeader
        breadcrumb="Quản lý hóa đơn"
        title={record ? `Hóa đơn ${record.code}` : 'Chi tiết hóa đơn'}
      >
        <AdminPageAction as={Link} to={href} icon="back" compact>
          Danh sách hóa đơn
        </AdminPageAction>
        {record && canEdit && (
          <AdminPageAction variant="primary" compact icon="edit" onClick={() => setAdjusting({})}>
            Điều chỉnh hóa đơn
          </AdminPageAction>
        )}
        {kind === 'WARRANTY' && record && hasAdminPermission(access, 'hoa_don', 'in') && (
          <AdminPageAction
            variant="utility"
            icon="print"
            disabled={pdf.loading}
            onClick={() => pdf.printWarranty(record.source_id, record.id)}
          >
            Xem bản in bảo hành
          </AdminPageAction>
        )}
        {detail?.canPrint && (
          <>
            <AdminPageAction
              variant="utility"
              icon="print"
              disabled={pdf.loading}
              onClick={() => pdf.open(pdfPath, `hoa-don-${id}.pdf`, 'preview')}
            >
              Xem và in PDF
            </AdminPageAction>
            <AdminPageAction
              variant="utility"
              icon="download"
              disabled={pdf.loading}
              onClick={() => pdf.open(`${pdfPath}?download=true`, `hoa-don-${id}.pdf`, 'download')}
            >
              Tải PDF
            </AdminPageAction>
          </>
        )}
      </DirectoryHeader>
      {state.loading && (
        <p role="status" className="invoice-detail-body">
          Đang tải hóa đơn…
        </p>
      )}
      {state.error && (
        <div className="invoice-detail-body" role="alert">
          <p>{state.error}</p>
          <AdminPageAction
            variant="utility"
            icon="reload"
            onClick={() => setRevision((value) => value + 1)}
          >
            Thử lại
          </AdminPageAction>
        </div>
      )}
      {pdf.error && (
        <p className="invoice-error" role="alert">
          {pdf.error}
        </p>
      )}
      {savedNotice && (
        <p className="invoice-success" role="status">
          {savedNotice}
        </p>
      )}
      {record && (
        <>
          <section className="invoice-summary invoice-detail-summary" aria-label="Số tiền hóa đơn">
            <div>
              <span>Giá trị gốc</span>
              <strong>{money(originalAmount)}</strong>
              <Badge value={record.effectiveness} />
            </div>
            <div>
              <span>Giá trị hiệu lực / ghi nhận</span>
              <strong>{money(record.effective_amount)}</strong>
            </div>
            <div>
              <span>Đã thu / trả</span>
              <strong>{money(record.paid)}</strong>
              <Badge value={record.payment} />
            </div>
            <div>
              <span>Còn phải thu / trả</span>
              <strong>{kind === 'SUPPLIER' ? 'Chưa phân bổ' : money(record.outstanding)}</strong>
            </div>
            <div>
              <span>Đã hoàn</span>
              <strong>{money(record.refunded)}</strong>
              <Badge value={record.refund} />
            </div>
            <div>
              <span>Còn phải hoàn</span>
              <strong>{money(record.remaining_refund)}</strong>
            </div>
          </section>
          <div className="invoice-detail-body">
            <DirectoryTabs
              list={[
                ['information', 'Thông tin'],
                ['references', 'Chứng từ liên quan'],
                ['payments', 'Thanh toán'],
                ['history', 'Lịch sử điều chỉnh'],
              ]}
              current={tab}
              onChange={setTab}
              ariaLabel="Chi tiết hóa đơn"
            />
            {tab === 'information' && (
              <section className="invoice-panel">
                <h2>Thông tin hóa đơn</h2>
                <dl className="invoice-facts">
                  <div>
                    <dt>Loại</dt>
                    <dd>{label(record.subtype)}</dd>
                  </div>
                  <div>
                    <dt>Đối tượng</dt>
                    <dd>{record.party || '—'}</dd>
                  </div>
                  <div>
                    <dt>Ngày lập</dt>
                    <dd>{date(record.issued_at)}</dd>
                  </div>
                  <div>
                    <dt>Người lập</dt>
                    <dd>{record.creator || 'Hệ thống / Không có thông tin'}</dd>
                  </div>
                  <div>
                    <dt>Hồ sơ nguồn</dt>
                    <dd>
                      {record.source_id ? (
                        <Link to={sourcePath(kind, record.source_id)}>{record.source_code}</Link>
                      ) : (
                        record.source_code || '—'
                      )}
                    </dd>
                  </div>
                </dl>
                {(detail.billing || record.buyer_name || record.company_name) && (
                  <section id="billing" className="invoice-billing">
                    <header className="admin-page-heading">
                      <div className="admin-heading-with-help">
                        <h2>Thông tin xuất hóa đơn nội bộ</h2>
                        <AdminHelp>
                          Thông tin lưu theo phiên bản và đi vào PDF tại Quản lý hóa đơn. Giá trị,
                          thu/chi và đơn nguồn giữ theo nghiệp vụ gốc.
                        </AdminHelp>
                      </div>
                    </header>
                    <InvoiceBillingInfo
                      info={{
                        buyerName: record.buyer_name,
                        companyName: record.company_name,
                        taxId: record.tax_id,
                        address: record.address,
                        email: record.email,
                        ...detail.billing?.info,
                      }}
                    />
                  </section>
                )}
                {kind === 'WARRANTY' && references?.length > 0 && (
                  <AdminPageAction
                    as={Link}
                    to={sourcePath(kind, record.source_id)}
                    compact
                    icon="open"
                  >
                    Mở nghiệp vụ hóa đơn bảo hành
                  </AdminPageAction>
                )}
                <ResultsTable
                  headers={[
                    'Nội dung',
                    'Số lượng',
                    'Đơn giá',
                    'Thành tiền',
                    kind === 'SUPPLIER'
                      ? 'Phiếu nhập'
                      : kind === 'WARRANTY'
                        ? 'Phiên bản báo giá'
                        : 'Chiết khấu',
                  ].map((value) => (
                    <th key={value}>{value}</th>
                  ))}
                  embedded
                  emptyText="Chưa có dòng hàng được ghi nhận."
                >
                  {detail.lines.map((line, index) => (
                    <tr key={line.id ?? index}>
                      <td>{line.description}</td>
                      <td>{line.quantity}</td>
                      <td className="invoice-number">{money(line.unit_price)}</td>
                      <td className="invoice-number">{money(line.amount)}</td>
                      <td>{line.receipt_code || line.quote_version || money(line.discount)}</td>
                    </tr>
                  ))}
                </ResultsTable>
              </section>
            )}
            {tab === 'references' && (
              <section className="invoice-panel">
                <h2>Chứng từ liên quan</h2>
                {references?.length ? (
                  <ul>
                    {references.map((ref) => (
                      <li key={ref.id}>
                        <Link to={sourcePath(kind, ref.id)}>{ref.code}</Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>Chưa có hồ sơ nguồn được liên kết.</p>
                )}
              </section>
            )}
            {tab === 'payments' && (
              <section className="invoice-panel">
                <h2>Lịch sử thanh toán</h2>
                {kind === 'SUPPLIER' ? (
                  <p>
                    Thanh toán đang được ghi nhận theo đơn nhập. Xem các đơn nhập đã liên kết để đối
                    chiếu.
                  </p>
                ) : !detail.canViewCashbook ? (
                  <p>Tài khoản chưa được cấp quyền xem chứng từ sổ quỹ.</p>
                ) : (
                  <ResultsTable
                    headers={['Mã phiếu', 'Loại', 'Số tiền', 'Ghi nhận', 'Phương thức'].map(
                      (value) => (
                        <th key={value}>{value}</th>
                      )
                    )}
                    embedded
                    emptyText="Chưa có phiếu thu hoặc chi đã ghi nhận."
                  >
                    {detail.transactions.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <Link
                            to={`/admin/so-quy-tien-mat/${item.type === 'THU' ? 'phieu-thu' : 'phieu-chi'}/${item.id}`}
                          >
                            {item.code}
                          </Link>
                        </td>
                        <td>{item.type === 'THU' ? 'Thu' : 'Chi'}</td>
                        <td className="invoice-number">{money(item.amount)}</td>
                        <td>{date(item.recorded_at)}</td>
                        <td>{item.method || '—'}</td>
                      </tr>
                    ))}
                  </ResultsTable>
                )}
              </section>
            )}
            {tab === 'history' && (
              <section className="invoice-panel">
                <div className="admin-heading-with-help">
                  <h2>Lịch sử điều chỉnh</h2>
                  <AdminHelp>
                    Điều chỉnh chỉ cập nhật nghĩa vụ hoặc thông tin hóa đơn khi đã áp dụng.
                  </AdminHelp>
                </div>
                {detail.adjustments.length === 0 && <p>Chưa có điều chỉnh được ghi nhận.</p>}
                {detail.adjustments.map((item) => (
                  <article
                    id={`event-${item.event_code}`}
                    className="invoice-event"
                    key={item.event_code}
                  >
                    <h3>
                      {label(item.action)} <Badge value={item.status || 'DA_AP_DUNG'} />
                    </h3>
                    <p>
                      {date(item.event_date)} ·{' '}
                      {item.author || 'Không có thông tin người thực hiện'}
                    </p>
                    {item.is_request && (
                      <AdminPageAction compact onClick={() => setAdjusting({ requestId: item.id })}>
                        Chi tiết điều chỉnh
                      </AdminPageAction>
                    )}
                    {item.action === 'SUA_THONG_TIN' && !item.is_request && (
                      <BillingChange
                        before={{
                          buyerName: item.before_buyer_name,
                          taxId: item.before_tax_id,
                          address: item.before_address,
                          email: item.before_email,
                        }}
                        after={{
                          buyerName: item.buyer_name,
                          taxId: item.tax_id,
                          address: item.address,
                          email: item.email,
                        }}
                      />
                    )}
                    <dl className="invoice-facts">
                      {item.action !== 'SUA_THONG_TIN' && (
                        <>
                          <div>
                            <dt>Trước</dt>
                            <dd>{money(item.before_amount)}</dd>
                          </div>
                          <div>
                            <dt>Sau</dt>
                            <dd>{money(item.after_amount)}</dd>
                          </div>
                        </>
                      )}
                      {item.reason && (
                        <div>
                          <dt>Lý do</dt>
                          <dd>{item.reason}</dd>
                        </div>
                      )}
                      {item.basis && (
                        <div>
                          <dt>Căn cứ</dt>
                          <dd>{item.basis}</dd>
                        </div>
                      )}
                    </dl>
                  </article>
                ))}
              </section>
            )}
          </div>
        </>
      )}
      {record && canEdit && adjusting && !adjusting.requestId && (
        <InvoiceAdjustmentFlow
          invoice={record}
          typeLabel={label(record.subtype)}
          initialType={adjusting.initialType}
          source={record.source_id ? sourcePath(record.kind, record.source_id) : undefined}
          canDirect={hasSystemAdminPermission(access, 'hoa_don', 'sua')}
          canEditWarranty={hasSystemAdminPermission(access, 'bao_hanh', 'sua')}
          onClose={() => setAdjusting(null)}
          onSaved={savedAdjustment}
        />
      )}
      {adjusting?.requestId && (
        <InvoiceAdjustmentRequest
          key={adjusting.requestId}
          id={adjusting.requestId}
          invoiceLink={(row) => detailPath(row.kind, row.invoice_id, search, 'information')}
          onClose={() => setAdjusting(null)}
          onSaved={savedAdjustment}
        />
      )}
    </main>
  );
}

export default function InvoiceDirectory() {
  const { kind, id } = useParams();
  return kind && id ? <InvoiceDetail key={`${kind}-${id}`} kind={kind} id={id} /> : <InvoiceList />;
}
