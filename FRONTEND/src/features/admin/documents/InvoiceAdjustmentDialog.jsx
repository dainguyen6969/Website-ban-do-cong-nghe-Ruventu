import { useEffect, useId, useRef } from 'react';
import './InvoiceAdjustmentDialog.css';

export function InvoiceAdjustmentDialog({ title, wide, loading, children, footer, onClose }) {
  const dialog = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      className="invoice-adjustment-dialog"
      data-wide={wide || undefined}
      onCancel={(event) => {
        event.preventDefault();
        if (!loading) onClose();
      }}
    >
      <header>
        <h2 id={titleId}>{title}</h2>
        <button type="button" aria-label="Đóng" disabled={loading} onClick={onClose}>
          ×
        </button>
      </header>
      <div className="invoice-adjustment-body">{children}</div>
      {footer && <footer>{footer}</footer>}
    </dialog>
  );
}
