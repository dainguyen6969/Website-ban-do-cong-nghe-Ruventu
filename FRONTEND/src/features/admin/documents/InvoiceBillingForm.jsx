const fields = [
  ['buyerName', 'Tên người mua'],
  ['companyName', 'Tên doanh nghiệp'],
  ['taxId', 'Mã số thuế'],
  ['address', 'Địa chỉ hóa đơn'],
  ['email', 'Email hóa đơn'],
];

export function BillingChange({ before, after }) {
  return (
    <dl className="invoice-facts">
      {fields
        .filter(([key]) => (before[key] || '') !== (after[key] || ''))
        .map(([key, label]) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>
              {before[key] || '—'} → {after[key] || '—'}
            </dd>
          </div>
        ))}
    </dl>
  );
}

export function InvoiceBillingInfo({ info }) {
  return (
    <dl className="invoice-facts">
      {fields.map(([key, label]) => (
        <div key={key}>
          <dt>{label}</dt>
          <dd>{info[key] || '—'}</dd>
        </div>
      ))}
    </dl>
  );
}
