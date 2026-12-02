import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AdminPageAction from '../../../shared/components/ui/AdminPageAction';
import { nowLocalInput, withIdempotency } from '../../../shared/services/mutationUtils';
import {
  getWarranty,
  getWarrantyHistoryDetail,
  mutateWarranty,
  warrantyError,
} from '../warranty/api/warrantyApi';
import { actionBody, actions, fieldLabels } from '../warranty/data/warrantyActions';
import { displayDate, money } from '../warranty/data/warrantyContract';
import { InvoiceAdjustmentDialog } from './InvoiceAdjustmentDialog';
import './WarrantyInvoiceAdjustment.css';

const APPLY = 'AP_DUNG_BAO_GIA_DA_DUYET';
const WAIVE = 'DUYET_MIEN_GIAM';
const DEBT = 'DUYET_CONG_NO';
const CANCEL = 'HUY';
const operations = new Map(
  [APPLY, WAIVE, DEBT, CANCEL].map((key) => [
    key,
    actions.find((item) => item.key === `INVOICE_${key}`),
  ])
);
const amountFields = { [WAIVE]: 'so_tien_mien_giam', [DEBT]: 'so_tien_cong_no_toi_da' };
const historySize = 25;
const sameId = (value, id) => value != null && id != null && String(value) === String(id);
const today = () => nowLocalInput().slice(0, 10);

function warrantyInvoicePayload(action, values, invoice, quote) {
  const body = actionBody(operations.get(action), { ...values, hoa_don_id: invoice.id });
  if (action === APPLY && !sameId(quote?.phien_ban, body.phien_ban_bao_gia)) {
    throw new Error('Chọn phiên bản báo giá đã được duyệt mới nhất.');
  }
  if (action === WAIVE || action === DEBT) {
    const amount = body[amountFields[action]];
    const maximum = action === WAIVE ? invoice.tong_tien : invoice.con_phai_thu;
    const cents = amount * 100;
    if (amount <= 0) throw new Error('Nhập số tiền lớn hơn 0.');
    if (amount > Number(maximum)) throw new Error(`Số tiền không vượt quá ${money(maximum)}.`);
    if (Math.abs(cents - Math.round(cents)) > Math.max(1e-8, cents * Number.EPSILON)) {
      throw new Error('Số tiền có tối đa hai chữ số thập phân.');
    }
  }
  if (action === DEBT && body.han_thanh_toan < today()) {
    throw new Error('Hạn thanh toán phải từ ngày hôm nay.');
  }
  if (
    action === CANCEL &&
    (body.bang_chung_urls.length > 100 ||
      body.bang_chung_urls.some((url) => {
        if (!url.startsWith('/media/') || url.length > 2048 || url.includes('\\')) return true;
        const path = new URL(url, 'https://ruventu.invalid').pathname;
        return !path.startsWith('/media/') || path.length <= '/media/'.length;
      }))
  ) {
    throw new Error('Nhập tối đa 100 liên kết bằng chứng bắt đầu bằng /media/.');
  }
  return body;
}

async function recentInvoiceChanges(ticket, invoiceId, signal) {
  const changes = [];
  let history = ticket.lich_su;
  for (let page = 0; history; page += 1) {
    const adjustments = history.items.filter(
      (event) => event.loai_su_kien === 'DIEU_CHINH_HOA_DON_BAO_HANH'
    );
    for (let index = 0; index < adjustments.length && changes.length < 3; index += 3) {
      const batch = await Promise.all(
        adjustments
          .slice(index, index + 3)
          .map((event) => getWarrantyHistoryDetail(ticket.id, event.id, signal))
      );
      for (const event of batch) {
        const change = event.chi_tiet?.dieu_chinh_hoa_don;
        if (sameId(change?.hoa_don_sau?.id, invoiceId)) changes.push(event);
      }
    }
    if (changes.length >= 3 || page + 1 >= (history.pagination?.total_pages ?? 1)) break;
    history = (await getWarranty(ticket.id, page + 1, signal, historySize)).lich_su;
  }
  return changes.slice(0, 3);
}

export default function WarrantyInvoiceAdjustment({ invoice, initialAction, onClose, onSaved }) {
  const navigate = useNavigate();
  const formId = useId();
  const [action, setAction] = useState(() => {
    const key = initialAction?.replace(/^INVOICE_/, '');
    return operations.has(key) ? key : APPLY;
  });
  const [values, setValues] = useState({});
  const [confirmed, setConfirmed] = useState(false);
  const [ticket, setTicket] = useState(null);
  const [history, setHistory] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [historyError, setHistoryError] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const attempt = useRef(null);

  useEffect(() => {
    if (!invoice.source_id) return;
    const controller = new AbortController();
    const { signal } = controller;
    getWarranty(invoice.source_id, 0, signal, historySize).then(
      (detail) => {
        if (signal.aborted) return;
        if (!sameId(detail.id, invoice.source_id)) {
          setLoadError('Không tìm thấy phiếu bảo hành nguồn của hóa đơn này.');
          return;
        }
        setTicket(detail);
        recentInvoiceChanges(detail, invoice.id, signal).then(
          (changes) => {
            if (!signal.aborted) setHistory(changes);
          },
          () => {
            if (!signal.aborted) setHistoryError(true);
          }
        );
      },
      (cause) => {
        if (!signal.aborted) setLoadError(warrantyError(cause));
      }
    );
    return () => controller.abort();
  }, [invoice.id, invoice.source_id]);

  const active =
    sameId(ticket?.hoa_don?.id, invoice.id) && ticket.hoa_don.trang_thai === 'HIEU_LUC'
      ? ticket.hoa_don
      : null;
  const current = active ?? ticket?.hoa_don_da_huy?.find((item) => sameId(item.id, invoice.id));
  const device = ticket?.thiet_bi;
  const approved = (ticket?.bao_gia ?? [])
    .filter((item) => item.trang_thai === 'DONG_Y' && !item.da_huy)
    .reduce(
      (latest, item) =>
        !latest || Number(item.phien_ban) > Number(latest.phien_ban) ? item : latest,
      null
    );
  const quote =
    active && Number(approved?.phien_ban) >= Number(active.phien_ban_bao_gia) ? approved : null;
  const amountField = amountFields[action];
  const maximum = action === WAIVE ? active?.tong_tien : active?.con_phai_thu;
  const loading = Boolean(invoice.source_id && !ticket && !loadError);
  const locked = busy || uncertain;
  let blocker = '';
  if (!invoice.source_id) blocker = 'Hóa đơn chưa có phiếu bảo hành nguồn.';
  else if (ticket && !active)
    blocker = 'Hóa đơn đã chọn không còn hiệu lực trên phiếu bảo hành nguồn.';
  else if (active && action === APPLY && !quote)
    blocker = 'Phiếu bảo hành chưa có báo giá đã duyệt phù hợp.';
  else if (action === WAIVE && Number(maximum) <= 0)
    blocker = 'Hóa đơn không còn khoản có thể miễn giảm.';
  else if (action === DEBT && Number(maximum) <= 0) blocker = 'Hóa đơn không còn khoản phải thu.';

  const inputProps = (name) => ({
    name,
    required: true,
    value: values[name] ?? '',
    onChange: (event) => {
      setValues({ ...values, [name]: event.target.value });
      setConfirmed(false);
      setError('');
    },
  });

  const selectAction = (key) => {
    if (key === action || locked) return;
    setAction(key);
    setValues({});
    setConfirmed(false);
    setError('');
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!active || !confirmed || blocker || busy || attempt.current?.inFlight) return;
    setError('');
    setBusy(true);
    let result;
    try {
      const operation = operations.get(action);
      const payload =
        attempt.current?.body ?? warrantyInvoicePayload(action, values, active, quote);
      result = await withIdempotency(attempt, `${ticket.id}:${active.id}`, payload, (key, body) =>
        mutateWarranty(ticket.id, operation.endpoint, body, key, operation.method)
      );
    } catch (cause) {
      setUncertain(Boolean(attempt.current));
      setError(
        `${warrantyError(cause)}${attempt.current ? '\nChưa xác định kết quả lưu. Hãy thử lại cùng yêu cầu để tránh ghi trùng.' : ''}`
      );
      return;
    } finally {
      setBusy(false);
    }
    setUncertain(false);
    onSaved(result);
  };

  const textField = (name, placeholder, rows = 2) => (
    <label className="warranty-invoice-full-field">
      <span>
        {fieldLabels[name]} <span className="invoice-adjustment-required">*</span>
      </span>
      <textarea
        {...inputProps(name)}
        placeholder={placeholder}
        rows={rows}
        maxLength={name === 'bang_chung_urls' ? undefined : 16000}
      />
    </label>
  );

  return (
    <InvoiceAdjustmentDialog
      wide
      title={`Điều chỉnh hóa đơn bảo hành · ${invoice.code}`}
      loading={locked}
      onClose={onClose}
      footer={
        <>
          <div className="warranty-invoice-source-action">
            <AdminPageAction
              compact
              icon="open"
              disabled={!invoice.source_id || locked}
              onClick={() =>
                navigate(
                  `/admin/bao-hanh/chi-tiet/${encodeURIComponent(invoice.source_id)}?muc=hoa-don`
                )
              }
            >
              Mở phiếu bảo hành nguồn
            </AdminPageAction>
          </div>
          <AdminPageAction compact disabled={locked} onClick={onClose}>
            Đóng
          </AdminPageAction>
          <AdminPageAction
            type="submit"
            form={formId}
            variant="primary"
            disabled={!active || !confirmed || Boolean(blocker) || busy}
          >
            {busy ? 'Đang ghi nhận…' : uncertain ? 'Thử lại cùng yêu cầu' : 'Xác nhận thao tác'}
          </AdminPageAction>
        </>
      }
    >
      <dl className="invoice-adjustment-summary warranty-invoice-summary">
        <div>
          <dt>Hóa đơn bảo hành</dt>
          <dd>{current?.ma_hoa_don ?? invoice.code}</dd>
        </div>
        <div>
          <dt>Phiếu bảo hành nguồn</dt>
          <dd>{ticket?.ma_phieu ?? invoice.source_code ?? '—'}</dd>
        </div>
        <div>
          <dt>Thiết bị / Phiên bản</dt>
          <dd>
            {[device?.ten_san_pham, device?.ten_phien_ban].filter(Boolean).join(' · ') ||
              device?.ma_theo_doi ||
              '—'}
          </dd>
        </div>
        <div>
          <dt>Khoản phải thu hiện tại</dt>
          <dd>{money(current?.khoan_phai_thu_hieu_luc ?? invoice.amount)}</dd>
        </div>
        <div>
          <dt>Đã thu</dt>
          <dd>{money(current?.da_thu ?? invoice.paid)}</dd>
        </div>
        <div>
          <dt>Còn phải thu</dt>
          <dd className="invoice-adjustment-amount">
            {money(current?.con_phai_thu ?? invoice.outstanding)}
          </dd>
        </div>
      </dl>

      <div
        className="warranty-invoice-actions"
        role="group"
        aria-label="Thao tác điều chỉnh hóa đơn bảo hành"
      >
        {[...operations].map(([key, operation]) => (
          <button
            key={key}
            type="button"
            aria-pressed={key === action}
            disabled={locked}
            onClick={() => selectAction(key)}
          >
            {operation.label}
          </button>
        ))}
      </div>

      {loading && (
        <p className="warranty-invoice-message" role="status">
          Đang tải phiếu bảo hành nguồn…
        </p>
      )}
      {(loadError || blocker) && (
        <p className="invoice-error" role="alert">
          {loadError || blocker}
        </p>
      )}

      <form id={formId} className="warranty-invoice-form" onSubmit={submit}>
        <fieldset
          className="invoice-adjustment-fields"
          disabled={!active || Boolean(blocker) || locked}
        >
          {action === APPLY && (
            <label className="warranty-invoice-full-field">
              <span>
                Báo giá đã duyệt <span className="invoice-adjustment-required">*</span>
              </span>
              <select {...inputProps('phien_ban_bao_gia')}>
                <option value="">Chọn báo giá đã duyệt</option>
                {quote && (
                  <option value={quote.phien_ban}>
                    Phiên bản {quote.phien_ban} · {money(quote.tong_tien_khach)}
                  </option>
                )}
              </select>
            </label>
          )}
          {amountField && (
            <label className={action === WAIVE ? 'warranty-invoice-full-field' : undefined}>
              <span>
                {fieldLabels[amountField]} <span className="invoice-adjustment-required">*</span>
              </span>
              <input
                {...inputProps(amountField)}
                type="number"
                min="0.01"
                max={maximum}
                step="0.01"
                placeholder="0"
              />
            </label>
          )}
          {action === DEBT && (
            <label>
              <span>
                Hạn thanh toán <span className="invoice-adjustment-required">*</span>
              </span>
              <input {...inputProps('han_thanh_toan')} type="date" min={today()} />
            </label>
          )}
          {textField('ly_do', 'Nhập lý do thao tác')}
          {(action === WAIVE || action === CANCEL) &&
            textField('can_cu', 'Nhập căn cứ phê duyệt hoặc chứng từ liên quan')}
          {action === CANCEL && textField('bang_chung_urls', '/media/…', 3)}
        </fieldset>

        {action === CANCEL && (
          <p className="warranty-invoice-cancel-note">
            Hủy hóa đơn sẽ chấm dứt khoản phải thu. Số tiền đã thu còn lại sau khi trừ các khoản đã
            hoàn sẽ được theo dõi để hoàn cho khách.
          </p>
        )}

        <label className="invoice-adjustment-confirm">
          <input
            type="checkbox"
            checked={confirmed}
            disabled={!active || Boolean(blocker) || locked}
            onChange={(event) => setConfirmed(event.target.checked)}
          />
          <span>
            {action === CANCEL
              ? 'Tôi xác nhận hủy hóa đơn này và đã kiểm tra nghĩa vụ hoàn tiền.'
              : 'Tôi đã đối chiếu thông tin và xác nhận thực hiện thao tác này.'}
          </span>
        </label>
        {error && (
          <p className="invoice-error" role="alert">
            {error}
          </p>
        )}
      </form>

      <section className="warranty-invoice-history" aria-label="Lịch sử điều chỉnh gần đây">
        <h3>Lịch sử điều chỉnh gần đây</h3>
        {history?.length ? (
          <ul>
            {history.map((event) => (
              <li key={event.id}>
                <strong>{event.noi_dung}</strong>
                <span>
                  {displayDate(event.ngay_tao)}
                  {event.ten_nguoi_thuc_hien && ` · ${event.ten_nguoi_thuc_hien}`}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p role="status">
            {historyError || loadError
              ? 'Không tải được lịch sử điều chỉnh.'
              : history
                ? 'Chưa có thao tác điều chỉnh.'
                : invoice.source_id
                  ? 'Đang tải lịch sử điều chỉnh…'
                  : 'Chưa có phiếu bảo hành nguồn.'}
          </p>
        )}
      </section>
    </InvoiceAdjustmentDialog>
  );
}
