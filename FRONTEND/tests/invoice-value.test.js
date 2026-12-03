import test from 'node:test';
import assert from 'node:assert/strict';
import { getInvoiceValueImpact } from '../src/features/admin/documents/invoiceValueImpact.js';

test('a discount crossing the net amount paid clears the debt and shows a prospective refund', () => {
  const invoice = {
    kind: 'WARRANTY',
    effective_amount: 1000,
    paid: 900,
    refunded: 100,
    outstanding: 200,
    remaining_refund: 0,
  };
  assert.deepEqual(getInvoiceValueImpact(invoice, 'MIEN_GIAM', [{ amount: 300 }]), {
    before: 1000,
    after: 700,
    delta: -300,
    beforeDue: 200,
    afterDue: 0,
    beforeRefund: 0,
    afterRefund: 100,
  });
});

test('signed VAT preserves two decimals and supplier settlement remains unknown', () => {
  const invoice = { kind: 'SUPPLIER', effective_amount: '100.10', paid: null, refunded: null };
  assert.deepEqual(
    getInvoiceValueImpact(invoice, 'DIEU_CHINH_VAT', [{ amount: -0.3 }, { amount: 0.1 }]),
    {
      before: 100.1,
      after: 99.9,
      delta: -0.2,
      beforeDue: null,
      afterDue: null,
      beforeRefund: null,
      afterRefund: null,
    }
  );
});
