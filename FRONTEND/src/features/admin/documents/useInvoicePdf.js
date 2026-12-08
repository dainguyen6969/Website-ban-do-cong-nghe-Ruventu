import { useState } from 'react';
import { apiRequest } from '../../../auth/backendAuth';
import { printWarrantyDocument } from '../warranty/components/warrantyPrint';

export default function useInvoicePdf() {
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
