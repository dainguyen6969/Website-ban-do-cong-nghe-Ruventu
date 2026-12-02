import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../../../auth/backendAuth';
import AdminHelp from '../../../shared/components/ui/AdminHelp';
import AdminPageAction from '../../../shared/components/ui/AdminPageAction';
import { InvoiceAdjustmentDialog } from './InvoiceAdjustmentDialog';
import InvoiceValueFields, { InvoiceValueImpact } from './InvoiceValueFields';
import WarrantyInvoiceAdjustment from './WarrantyInvoiceAdjustment';
import {
  adjustmentActions,
  adjustmentControls,
  adjustmentStates,
  adjustmentTypes,
  invoiceAdjustmentMoney as money,
} from './invoiceAdjustments';

const api = '/api/v1/admin/invoices';
const information = [
  ['buyerName', 'buyer_name', 'Tên người mua', 200],
  ['companyName', 'company_name', 'Tên doanh nghiệp', 200],
  ['taxId', 'tax_id', 'Mã số thuế', 40],
  ['address', 'address', 'Địa chỉ', 255],
  ['email', 'email', 'Email', 254],
];

function useAdjustmentResource(url) {
  const [state, setState] = useState({});
  useEffect(() => {
    if (!url) return undefined;
    const controller = new AbortController();
    apiRequest(url, { signal: controller.signal })
      .then((data) => setState({ url, data }))
      .catch((error) => {
        if (!controller.signal.aborted) setState({ url, error: error.message });
      });
    return () => controller.abort();
  }, [url]);
  return state.url === url ? state : {};
}

function AdjustmentSummary({ invoice, source, info, children }) {
  return (
    <div className="invoice-adjustment-summary">
      <div>
        <small>Hóa đơn gốc</small>
        <strong>{invoice.code}</strong>
      </div>
      <div>
        <small>Tham chiếu</small>
        {source ? (
          <Link to={source} target="_blank" rel="noreferrer">
            {invoice.purchase_codes || invoice.source_code} ↗
          </Link>
        ) : (
          invoice.purchase_codes || invoice.source_code || '—'
        )}
      </div>
      {children || (
        <div>
          <small>{info ? 'Giá trị giữ nguyên' : 'Giá trị hiện tại'}</small>
          <strong className="invoice-adjustment-amount">
            {money(invoice.effective_amount ?? invoice.amount)}
          </strong>
        </div>
      )}
    </div>
  );
}

export default function InvoiceAdjustmentFlow({
  invoice,
  source,
  typeLabel,
  canDirect,
  canEditWarranty,
  initialType,
  initialWarrantyAction,
  onClose,
  onSaved,
}) {
  const warranty = invoice.kind === 'WARRANTY';
  const choices = warranty
    ? ['WARRANTY', 'SUA_THONG_TIN']
    : Object.keys(adjustmentTypes).filter((key) => key !== 'WARRANTY');
  const [picked, setPicked] = useState(warranty && canEditWarranty ? 'WARRANTY' : 'SUA_THONG_TIN');
  const [type, setType] = useState(initialType);
  const detail = useAdjustmentResource(
    type && type !== 'WARRANTY' ? `${api}/${invoice.kind}/${invoice.id}` : null
  );

  if (type === 'WARRANTY')
    return (
      <WarrantyInvoiceAdjustment
        invoice={invoice}
        initialAction={initialWarrantyAction}
        onClose={onClose}
        onSaved={onSaved}
      />
    );

  if (type && detail.data) {
    return (
      <AdjustmentForm
        invoice={{ ...invoice, ...detail.data.invoice }}
        invoiceDetail={detail.data}
        source={source}
        initialType={type}
        canDirect={canDirect}
        onClose={onClose}
        onSaved={onSaved}
      />
    );
  }

  return (
    <InvoiceAdjustmentDialog
      title="Điều chỉnh hóa đơn"
      onClose={onClose}
      footer={
        <>
          <AdminPageAction compact onClick={onClose}>
            Hủy
          </AdminPageAction>
          <AdminPageAction
            compact
            variant="primary"
            disabled={Boolean(type) && !detail.error}
            onClick={() => setType(type ? null : picked)}
          >
            {detail.error ? 'Chọn lại' : 'Tiếp tục'}
          </AdminPageAction>
        </>
      }
    >
      <AdjustmentSummary invoice={invoice} source={source} />
      {detail.error && (
        <p role="alert" className="invoice-error">
          {detail.error}
        </p>
      )}
      {type && !detail.error ? (
        <p role="status">Đang tải hóa đơn…</p>
      ) : (
        <>
          <div className="admin-heading-with-help">
            <h3>Hình thức điều chỉnh được hỗ trợ ({typeLabel})</h3>
            <AdminHelp>
              Thay thế và hủy hóa đơn phụ thuộc vào điều kiện của nghiệp vụ nguồn.
            </AdminHelp>
          </div>
          <div
            role="radiogroup"
            aria-label="Hình thức điều chỉnh"
            className="invoice-adjustment-choices"
          >
            {choices
              .filter((key) => key !== 'WARRANTY' || canEditWarranty)
              .map((key) => (
                <label className="invoice-adjustment-choice" key={key}>
                  <input
                    type="radio"
                    name="adjustment-type"
                    value={key}
                    checked={picked === key}
                    onChange={() => setPicked(key)}
                  />
                  <span>
                    <strong>
                      {warranty && key === 'SUA_THONG_TIN'
                        ? 'Điều chỉnh thông tin xuất hóa đơn'
                        : adjustmentTypes[key][0]}
                    </strong>
                    <small>{adjustmentTypes[key][1]}</small>
                  </span>
                </label>
              ))}
          </div>
        </>
      )}
    </InvoiceAdjustmentDialog>
  );
}

function AdjustmentForm({
  invoice,
  invoiceDetail,
  source,
  initialType,
  request,
  initialSubmit,
  canDirect,
  onClose,
  onSaved,
}) {
  const [type, setType] = useState(initialType);
  const info = type === 'SUA_THONG_TIN';
  const current = Object.fromEntries(
    information.map(([key, column]) => [
      key,
      invoiceDetail.billing?.info?.[key] ??
        invoice[column] ??
        (key === 'buyerName' ? invoice.party : ''),
    ])
  );
  const [values, setValues] = useState(() =>
    request
      ? Object.fromEntries(information.map(([key, column]) => [key, request[column] ?? '']))
      : current
  );
  const [lines, setLines] = useState(request?.lines || []);
  const [reason, setReason] = useState(request?.reason || '');
  const [basis, setBasis] = useState(request?.basis || '');
  const [attachments, setAttachments] = useState(request?.attachments || []);
  const [confirmed, setConfirmed] = useState(false);
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const key = useRef(null);
  const fileInput = useRef(null);
  const blocked = saving || uploading;
  const emailValid =
    !values.email?.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim());

  const submit = async (mode) => {
    if (blocked) return;
    setError('');
    const edited = Object.fromEntries(
      information.map(([name]) => [name, values[name]?.trim() || ''])
    );
    const changes = lines
      .filter((line) => Number(line.amount) !== 0)
      .map(({ lineId, description, amount }) => ({ lineId, description, amount }));
    if (mode !== 'DRAFT') {
      if (!reason.trim() || (!info && !basis.trim())) {
        setError('Nhập lý do và căn cứ bắt buộc trước khi gửi.');
        return;
      }
      if (!confirmed) {
        setError('Xác nhận nội dung điều chỉnh trước khi gửi.');
        return;
      }
      if (
        info &&
        (!edited.buyerName ||
          !emailValid ||
          !information.some(([name]) => edited[name] !== (current[name] || '')))
      ) {
        setError('Nhập tên người mua, email hợp lệ và ít nhất một thông tin thay đổi.');
        return;
      }
      if (
        !info &&
        (!changes.length || changes.some((line) => !line.lineId && !line.description?.trim()))
      ) {
        setError('Nhập chênh lệch và tên hạng mục bổ sung hợp lệ.');
        return;
      }
    }
    setSaving(true);
    try {
      const payload = {
        type,
        ...edited,
        reason: reason.trim(),
        basis: basis.trim(),
        attachments,
        confirmed,
        lines: info ? [] : changes,
      };
      const url = request
        ? `${api}/adjustment-requests/${request.id}`
        : `${api}/${invoice.kind}/${invoice.id}/adjustment-requests`;
      key.current ??= crypto.randomUUID();
      const result = await apiRequest(url, {
        method: request ? 'PATCH' : 'POST',
        headers: { 'Idempotency-Key': key.current },
        body: JSON.stringify(
          request
            ? {
                ...payload,
                revision: request.revision,
                action: mode === 'DRAFT' ? 'SAVE' : 'SUBMIT',
              }
            : { ...payload, mode, revision: invoice.applied_adjustment_count }
        ),
      });
      onSaved(result);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setSaving(false);
    }
  };

  const addAttachments = async (event) => {
    const files = [...event.target.files];
    event.target.value = '';
    if (!files.length) return;
    if (files.length + attachments.length > 5) {
      setError('Tối đa 5 tệp đính kèm.');
      return;
    }
    setUploading(true);
    setError('');
    try {
      for (const file of files) {
        const payload = new FormData();
        payload.append('file', file);
        const uploaded = await apiRequest(
          `/api/v1/admin/invoice-adjustment-files/${invoice.kind}/${invoice.id}`,
          { method: 'POST', body: payload }
        );
        setAttachments((currentFiles) => [...currentFiles, uploaded.url]);
      }
    } catch (cause) {
      setError(cause.message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <InvoiceAdjustmentDialog
      title={`${info ? 'Điều chỉnh thông tin hóa đơn' : 'Điều chỉnh giá trị hóa đơn'} · ${invoice.code}`}
      wide={info ? true : 'value'}
      loading={blocked}
      onClose={onClose}
      footer={
        <>
          <AdminPageAction compact disabled={blocked} onClick={onClose}>
            Hủy
          </AdminPageAction>
          <AdminPageAction compact disabled={blocked} onClick={() => setPreview((open) => !open)}>
            {preview ? 'Ẩn xem trước' : 'Xem trước'}
          </AdminPageAction>
          <AdminPageAction compact disabled={blocked} onClick={() => submit('DRAFT')}>
            Lưu bản nháp
          </AdminPageAction>
          <AdminPageAction
            compact
            variant={initialSubmit ? 'primary' : 'operation'}
            disabled={blocked}
            onClick={() => submit('SUBMIT')}
          >
            {request?.status === 'YEU_CAU_BO_SUNG' ? 'Gửi lại phê duyệt' : 'Gửi phê duyệt'}
          </AdminPageAction>
          {!request && canDirect && (
            <AdminPageAction
              compact
              variant="primary"
              disabled={blocked}
              onClick={() => submit('DIRECT')}
            >
              Áp dụng trực tiếp
            </AdminPageAction>
          )}
        </>
      }
    >
      <AdjustmentSummary invoice={invoice} source={source} info={info}>
        {!info && (
          <label>
            Loại điều chỉnh{' '}
            <select
              aria-label="Loại điều chỉnh"
              value={type}
              disabled={blocked || Boolean(request)}
              onChange={(event) => {
                setType(event.target.value);
                setLines([]);
                setConfirmed(false);
              }}
            >
              {Object.entries(adjustmentTypes)
                .filter(([value]) => !['SUA_THONG_TIN', 'WARRANTY'].includes(value))
                .map(([value, [text]]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
            </select>
          </label>
        )}
      </AdjustmentSummary>
      {info ? (
        <table className="invoice-adjustment-information">
          <thead>
            <tr>
              <th>Nội dung</th>
              <th>Thông tin hiện tại</th>
              <th>Thông tin điều chỉnh</th>
            </tr>
          </thead>
          <tbody>
            {information.map(([name, , text, limit]) => (
              <tr key={name}>
                <th scope="row">{text}</th>
                <td>{current[name] || 'Chưa ghi nhận'}</td>
                <td>
                  <input
                    aria-label={text}
                    maxLength={limit}
                    type={name === 'email' ? 'email' : 'text'}
                    value={values[name] || ''}
                    disabled={blocked}
                    onChange={(event) => {
                      setValues({ ...values, [name]: event.target.value });
                      setConfirmed(false);
                    }}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <InvoiceValueFields
          type={type}
          invoiceLines={invoiceDetail.lines}
          value={lines}
          disabled={blocked}
          onChange={(next) => {
            setLines(next);
            setConfirmed(false);
          }}
        />
      )}
      <div className="invoice-adjustment-fields">
        <label>
          <span>
            Lý do điều chỉnh <b className="invoice-adjustment-required">*</b>
          </span>
          <textarea
            rows={2}
            maxLength={1000}
            value={reason}
            disabled={blocked}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
        <label>
          <span>Căn cứ điều chỉnh {!info && <b className="invoice-adjustment-required">*</b>}</span>
          <textarea
            rows={2}
            maxLength={1000}
            value={basis}
            disabled={blocked}
            onChange={(event) => setBasis(event.target.value)}
          />
        </label>
        {!info && (
          <label>
            Tham chiếu nghiệp vụ
            <input value={invoice.purchase_codes || invoice.source_code || '—'} readOnly />
          </label>
        )}
        <div className="invoice-adjustment-attachments">
          <input
            ref={fileInput}
            type="file"
            aria-label="Tệp đính kèm"
            accept="application/pdf,image/jpeg,image/png,image/webp"
            multiple
            hidden
            onChange={addAttachments}
          />
          <div>
            <AdminPageAction
              compact
              icon="add"
              disabled={blocked || attachments.length >= 5}
              onClick={() => fileInput.current.click()}
            >
              {uploading ? 'Đang tải…' : 'Tải lên tệp đính kèm'}
            </AdminPageAction>
          </div>
          {attachments.map((url, index) => (
            <div className="invoice-adjustment-attachment-row" key={url}>
              <Attachment url={url} label={`Tệp đính kèm ${index + 1}`} />
              <button
                type="button"
                disabled={blocked}
                onClick={() => setAttachments(attachments.filter((value) => value !== url))}
              >
                Bỏ tệp
              </button>
            </div>
          ))}
        </div>
      </div>
      {!info && <InvoiceValueImpact invoice={invoice} type={type} value={lines} />}
      {preview && (
        <section className="invoice-adjustment-preview">
          <h3>Xem trước tác động {info ? 'điều chỉnh thông tin' : 'điều chỉnh giá trị'}</h3>
          {info ? (
            <p>
              {information
                .filter(([name]) => (values[name] || '') !== (current[name] || ''))
                .map(
                  ([name, , text]) => `${text}: ${current[name] || '—'} → ${values[name] || '—'}`
                )
                .join(' · ') || 'Chưa có thông tin thay đổi.'}{' '}
              Giá trị giữ nguyên {money(invoice.effective_amount ?? invoice.amount)}.
            </p>
          ) : (
            <p>
              Chỉ yêu cầu đã áp dụng mới cập nhật giá trị và nghĩa vụ của hóa đơn. Giao dịch thu,
              hoàn và tồn kho tiếp tục theo chứng từ nguồn.
            </p>
          )}
        </section>
      )}
      <label className="invoice-adjustment-confirm">
        <input
          type="checkbox"
          checked={confirmed}
          disabled={blocked}
          onChange={(event) => setConfirmed(event.target.checked)}
        />
        Tôi xác nhận nội dung điều chỉnh chính xác và hiểu thao tác{' '}
        {info
          ? 'giữ nguyên tổng giá trị, thanh toán và tồn kho.'
          : 'chỉ cập nhật nghĩa vụ hóa đơn khi được áp dụng.'}
      </label>
      {error && (
        <p role="alert" className="invoice-error">
          {error}
        </p>
      )}
    </InvoiceAdjustmentDialog>
  );
}

function Attachment({ url, label }) {
  const [error, setError] = useState('');
  const download = async () => {
    try {
      if (
        !/^\/api\/v1\/admin\/invoice-adjustment-files\/(SALE|WARRANTY|SUPPLIER)\/\d+\/[\da-f-]{36}$/.test(
          url
        )
      )
        throw new Error('Đường dẫn tệp đính kèm không hợp lệ.');
      const blob = await apiRequest(url, { responseType: 'blob' });
      const href = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = href;
      const extension =
        {
          'application/pdf': '.pdf',
          'image/png': '.png',
          'image/jpeg': '.jpg',
          'image/webp': '.webp',
        }[blob.type] || '';
      link.download = `${label}${extension}`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(href), 120000);
    } catch (cause) {
      setError(cause.message);
    }
  };
  return (
    <>
      <button type="button" className="invoice-attachment-link" onClick={download}>
        {label}
      </button>
      {error && <span role="alert">{error}</span>}
    </>
  );
}

export function InvoiceAdjustmentRequest({ id, initialAction, invoiceLink, onClose, onSaved }) {
  const endpoint = `${api}/adjustment-requests/${id}`;
  const request = useAdjustmentResource(endpoint);
  const row = request.data;
  const invoice = useAdjustmentResource(row ? `${api}/${row.kind}/${row.invoice_id}` : null);
  const [action, setAction] = useState(initialAction || '');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const permissions = { edit: row?.can_edit, review: row?.can_review, cancel: row?.can_cancel };
  const controls = adjustmentControls(row?.status, permissions);

  if ((action === 'EDIT' || action === 'SUBMIT') && controls.includes(action) && invoice.data) {
    return (
      <AdjustmentForm
        invoice={invoice.data.invoice}
        invoiceDetail={invoice.data}
        initialType={row.type || row.action}
        request={row}
        initialSubmit={action === 'SUBMIT'}
        onClose={onClose}
        onSaved={onSaved}
      />
    );
  }

  const needsNote = ['REQUEST_CHANGES', 'REJECT', 'CANCEL'].includes(action);
  const confirmAction = async () => {
    if (saving || !controls.includes(action)) return;
    if (needsNote && !note.trim()) {
      setError('Nhập lý do xử lý yêu cầu.');
      return;
    }
    setSaving(true);
    try {
      const result = await apiRequest(endpoint, {
        method: 'PATCH',
        body: JSON.stringify({ action, note: note.trim(), revision: row.revision }),
      });
      onSaved(result);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setSaving(false);
    }
  };

  const status = adjustmentStates[row?.status];
  return (
    <InvoiceAdjustmentDialog
      title={
        row
          ? `${action && controls.includes(action) ? adjustmentActions[action] : 'Chi tiết điều chỉnh'} · ${row.event_code}`
          : 'Chi tiết điều chỉnh'
      }
      wide
      loading={saving}
      onClose={onClose}
      footer={
        <>
          <AdminPageAction compact disabled={saving} onClick={onClose}>
            Đóng
          </AdminPageAction>
          {action && controls.includes(action) && !['EDIT', 'SUBMIT'].includes(action) ? (
            <AdminPageAction compact variant="primary" disabled={saving} onClick={confirmAction}>
              Xác nhận
            </AdminPageAction>
          ) : (
            controls.map((value) => (
              <AdminPageAction
                key={value}
                compact
                variant={value === 'APPLY' ? 'primary' : 'secondary'}
                disabled={saving}
                onClick={() => {
                  setAction(value);
                  setNote('');
                  setError('');
                }}
              >
                {value === 'SUBMIT' && row?.status === 'YEU_CAU_BO_SUNG'
                  ? 'Gửi lại phê duyệt'
                  : adjustmentActions[value]}
              </AdminPageAction>
            ))
          )}
        </>
      }
    >
      {(request.error || error || invoice.error) && (
        <p role="alert" className="invoice-error">
          {request.error || error || invoice.error}
        </p>
      )}
      {row ? (
        <>
          <div className="invoice-adjustment-summary">
            <div>
              <small>Hóa đơn gốc</small>
              <Link to={invoiceLink(row)}>{row.invoice_code} ↗</Link>
            </div>
            <div>
              <small>Tham chiếu</small>
              {row.source_code || '—'}
            </div>
            <div>
              <small>Trạng thái</small>
              <span data-admin-status={status?.[1] || 'neutral'}>{status?.[0] || row.status}</span>
            </div>
          </div>
          <dl className="invoice-facts">
            <div>
              <dt>Loại điều chỉnh</dt>
              <dd>{adjustmentTypes[row.type || row.action]?.[0] || row.action}</dd>
            </div>
            <div>
              <dt>Giá trị chênh lệch</dt>
              <dd>{money(row.amount_change)}</dd>
            </div>
            <div>
              <dt>Người lập</dt>
              <dd>{row.author || '—'}</dd>
            </div>
            <div>
              <dt>Người duyệt</dt>
              <dd>{row.approver || '—'}</dd>
            </div>
            <div>
              <dt>Lý do điều chỉnh</dt>
              <dd>{row.reason || '—'}</dd>
            </div>
            <div>
              <dt>Căn cứ điều chỉnh</dt>
              <dd>{row.basis || '—'}</dd>
            </div>
            {row.note && (
              <div>
                <dt>Ghi chú xử lý</dt>
                <dd>{row.note}</dd>
              </div>
            )}
          </dl>
          {(row.type || row.action) === 'SUA_THONG_TIN' ? (
            <dl className="invoice-facts">
              {information.map(([, column, text]) => (
                <div key={column}>
                  <dt>{text}</dt>
                  <dd>{row[column] || '—'}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <ul>
              {row.lines?.map((line, index) => (
                <li key={`${line.lineId}-${index}`}>
                  {line.description || `Hạng mục ${line.lineId}`} · {money(line.amount)}
                </li>
              ))}
            </ul>
          )}
          {row.attachments?.map((url, index) => (
            <Attachment key={url} label={`Tệp đính kèm ${index + 1}`} url={url} />
          ))}
          {action && controls.includes(action) && !['EDIT', 'SUBMIT'].includes(action) && (
            <label className="invoice-adjustment-review-note">
              {needsNote ? 'Lý do xử lý *' : 'Ghi chú xử lý'}
              <textarea
                maxLength={1000}
                rows={2}
                value={note}
                disabled={saving}
                onChange={(event) => setNote(event.target.value)}
              />
            </label>
          )}
        </>
      ) : (
        !request.error && <p role="status">Đang tải chi tiết điều chỉnh…</p>
      )}
    </InvoiceAdjustmentDialog>
  );
}
