import { useRef } from 'react';
import AdminPageAction from '../../../shared/components/ui/AdminPageAction';
import { getInvoiceValueImpact, isInvoiceValueDecrease } from './invoiceValueImpact';
import './InvoiceValueFields.css';

const money = (value) =>
  value == null ? '—' : `${Number(value).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}đ`;

export default function InvoiceValueFields({ type, invoiceLines, value, onChange, disabled }) {
  const extra = useRef({ key: 0, focus: false });
  const decrease = isInvoiceValueDecrease(type);
  const vat = type === 'DIEU_CHINH_VAT';
  const canAdd = type === 'TANG_GIA_TRI';
  const rows = invoiceLines.map((line) => ({
    ...line,
    old: line.effective_amount ?? line.net ?? line.amount,
    index: value.findIndex((change) => change.lineId === line.id),
  }));

  if (canAdd) {
    value.forEach((change, index) => {
      if (change.lineId == null) rows.push({ old: 0, index, extra: true, ...change });
    });
  }

  const update = (row, fields) => {
    if (row.index < 0) {
      onChange([...value, { lineId: row.id, description: row.description, ...fields }]);
    } else {
      onChange(
        value.map((change, index) => (index === row.index ? { ...change, ...fields } : change))
      );
    }
  };

  return (
    <section className="invoice-value-fields">
      <h3>Chi tiết điều chỉnh giá trị</h3>
      <div
        className="admin-table-scroll invoice-value-table"
        tabIndex={0}
        role="region"
        aria-label="Các dòng điều chỉnh giá trị"
      >
        <table className="admin-data-table">
          <thead>
            <tr>
              <th scope="col">Sản phẩm / dịch vụ</th>
              <th scope="col">Giá trị cũ</th>
              <th scope="col">Điều chỉnh (+/−)</th>
              <th scope="col">Giá trị sau</th>
            </tr>
          </thead>
          <tbody>
            {!rows.length && (
              <tr>
                <td colSpan={4}>Hóa đơn chưa có dòng hàng.</td>
              </tr>
            )}
            {rows.map((row) => {
              const change = value[row.index];
              const old = row.old == null ? null : Number(row.old);
              const adjusted =
                old == null ? null : old + (decrease ? -1 : 1) * (change?.amount || 0);
              return (
                <tr key={row.extra ? `extra-${row.clientKey ?? `saved-${row.index}`}` : row.id}>
                  <td>
                    {row.extra ? (
                      <div className="invoice-value-extra">
                        <input
                          aria-label="Tên hạng mục bổ sung"
                          placeholder="Tên hạng mục"
                          value={change.description}
                          required={Boolean(change.amount)}
                          maxLength={255}
                          disabled={disabled}
                          ref={(input) => {
                            if (
                              input &&
                              extra.current.focus &&
                              row.clientKey === extra.current.key
                            ) {
                              input.focus();
                              extra.current.focus = false;
                            }
                          }}
                          onChange={(event) => update(row, { description: event.target.value })}
                        />
                        <button
                          type="button"
                          aria-label={`Xóa hạng mục ${change.description || 'bổ sung'}`}
                          disabled={disabled}
                          onClick={() => onChange(value.filter((_, index) => index !== row.index))}
                        >
                          ×
                        </button>
                      </div>
                    ) : (
                      row.description
                    )}
                  </td>
                  <td>{money(row.old)}</td>
                  <td>
                    <div className="invoice-value-number">
                      {!vat && <span aria-hidden="true">{decrease ? '−' : '+'}</span>}
                      <input
                        aria-label={`${decrease ? 'Giảm' : vat ? 'Điều chỉnh VAT' : 'Tăng'} giá trị ${row.description || 'hạng mục bổ sung'}`}
                        type="number"
                        inputMode={vat ? 'text' : 'decimal'}
                        min={vat ? (old == null ? undefined : -old) : 0}
                        max={decrease ? (old ?? undefined) : undefined}
                        step="0.01"
                        placeholder="0"
                        value={change?.amount || ''}
                        disabled={disabled}
                        onChange={(event) =>
                          update(row, { amount: event.target.valueAsNumber || 0 })
                        }
                      />
                    </div>
                  </td>
                  <td>{money(adjusted)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {canAdd && (
        <AdminPageAction
          icon="add"
          compact
          disabled={disabled}
          onClick={() => {
            extra.current.key += 1;
            extra.current.focus = true;
            onChange([
              ...value,
              { lineId: null, clientKey: extra.current.key, description: '', amount: 0 },
            ]);
          }}
        >
          Thêm hạng mục điều chỉnh hợp lệ
        </AdminPageAction>
      )}
    </section>
  );
}

export function InvoiceValueImpact({ invoice, type, value }) {
  const impact = getInvoiceValueImpact(invoice, type, value);
  const supplier = invoice.kind === 'SUPPLIER';
  return (
    <section className="invoice-value-impact" aria-live="polite">
      <h3>Đối soát giá trị và công nợ</h3>
      <dl>
        <div>
          <dt>Giá trị trước điều chỉnh</dt>
          <dd>{money(impact.before)}</dd>
        </div>
        <div>
          <dt>Chênh lệch</dt>
          <dd className="invoice-value-delta">
            {impact.delta > 0 && '+'}
            {money(impact.delta)}
          </dd>
        </div>
        <div>
          <dt>Giá trị sau điều chỉnh</dt>
          <dd>{money(impact.after)}</dd>
        </div>
        <div>
          <dt>{supplier ? 'Phải trả' : 'Phải thu'} trước điều chỉnh</dt>
          <dd>{money(impact.beforeDue)}</dd>
        </div>
        <div>
          <dt>{supplier ? 'Phải trả' : 'Phải thu'} sau điều chỉnh</dt>
          <dd>{money(impact.afterDue)}</dd>
        </div>
        <div>
          <dt>{supplier ? 'Cần nhận hoàn' : 'Cần hoàn'} trước điều chỉnh</dt>
          <dd>{money(impact.beforeRefund)}</dd>
        </div>
        <div>
          <dt>{supplier ? 'Cần nhận hoàn' : 'Cần hoàn'} sau điều chỉnh</dt>
          <dd>{money(impact.afterRefund)}</dd>
        </div>
      </dl>
    </section>
  );
}
