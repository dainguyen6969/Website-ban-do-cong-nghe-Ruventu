export const isInvoiceValueDecrease = (type) => type === 'GIAM_GIA_TRI' || type === 'MIEN_GIAM';

const cents = (value) => (value == null ? null : Math.round(Number(value) * 100));
const amount = (value) => (value == null ? null : value / 100);

export function getInvoiceValueImpact(invoice, type, value) {
  const before = cents(
    invoice.effective_amount === undefined ? invoice.amount : invoice.effective_amount
  );
  const direction = isInvoiceValueDecrease(type) ? -1 : 1;
  const delta = direction * value.reduce((total, row) => total + (cents(row.amount) ?? 0), 0);
  const after = before == null ? null : before + delta;
  const paid = cents(invoice.paid);
  const refunded = cents(invoice.refunded ?? (invoice.kind === 'SALE' ? 0 : null));
  const netPaid = paid == null || refunded == null ? null : paid - refunded;
  const balance = (total) => (total == null || netPaid == null ? null : total - netPaid);
  const beforeBalance = balance(before);
  const afterBalance = balance(after);

  return {
    before: amount(before),
    after: amount(after),
    delta: amount(delta) || 0,
    beforeDue: amount(
      cents(invoice.outstanding) ?? (beforeBalance == null ? null : Math.max(0, beforeBalance))
    ),
    afterDue: amount(afterBalance == null ? null : Math.max(0, afterBalance)),
    beforeRefund: amount(
      cents(invoice.remaining_refund) ??
        (beforeBalance == null ? null : Math.max(0, -beforeBalance))
    ),
    afterRefund: amount(afterBalance == null ? null : Math.max(0, -afterBalance)),
  };
}
