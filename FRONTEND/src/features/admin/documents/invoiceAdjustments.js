export const adjustmentStates = {
  BAN_NHAP: ['Bản nháp', 'neutral'],
  CHO_PHE_DUYET: ['Chờ phê duyệt', 'amber'],
  YEU_CAU_BO_SUNG: ['Yêu cầu bổ sung', 'amber'],
  DA_PHE_DUYET: ['Đã phê duyệt', 'blue'],
  DA_AP_DUNG: ['Đã áp dụng', 'green'],
  TU_CHOI: ['Đã từ chối', 'red'],
  HUY_YEU_CAU: ['Đã hủy yêu cầu', 'neutral'],
};

export const adjustmentActions = {
  EDIT: 'Chỉnh sửa bản nháp',
  SUBMIT: 'Gửi phê duyệt',
  APPROVE: 'Phê duyệt',
  REQUEST_CHANGES: 'Yêu cầu bổ sung',
  REJECT: 'Từ chối',
  APPLY: 'Áp dụng điều chỉnh',
  CANCEL: 'Hủy yêu cầu',
};

export function adjustmentControls(status, { edit, review, cancel }) {
  if (status === 'BAN_NHAP' || status === 'YEU_CAU_BO_SUNG') {
    return [...(edit ? ['EDIT', 'SUBMIT'] : []), ...(cancel ? ['CANCEL'] : [])];
  }
  if (status === 'CHO_PHE_DUYET' && review) return ['APPROVE', 'REQUEST_CHANGES', 'REJECT'];
  if (status === 'DA_PHE_DUYET' && review) return ['APPLY'];
  return [];
}

export const adjustmentTypes = {
  SUA_THONG_TIN: [
    'Điều chỉnh thông tin',
    'Sửa tên người mua, tên doanh nghiệp, mã số thuế, địa chỉ hoặc email xuất hóa đơn.',
  ],
  TANG_GIA_TRI: [
    'Điều chỉnh tăng giá trị',
    'Tăng giá trị hóa đơn khi có căn cứ nghiệp vụ bổ sung hợp lệ.',
  ],
  GIAM_GIA_TRI: [
    'Điều chỉnh giảm giá trị',
    'Giảm giá trị theo chứng từ trả hàng hoặc chiết khấu có căn cứ.',
  ],
  DIEU_CHINH_VAT: ['Điều chỉnh VAT', 'Điều chỉnh sai sót về thuế GTGT khi có đầy đủ căn cứ.'],
  MIEN_GIAM: [
    'Miễn giảm chi phí',
    'Miễn hoặc giảm chi phí dịch vụ được cấp có thẩm quyền phê duyệt.',
  ],
  WARRANTY: [
    'Điều chỉnh nghĩa vụ hóa đơn bảo hành (Cơ chế Bảo hành)',
    'Áp dụng báo giá đã duyệt, duyệt miễn giảm, duyệt công nợ hoặc hủy hóa đơn theo phiếu bảo hành.',
  ],
};

export function invoiceAdjustmentMoney(value) {
  return value == null ? '—' : `${Number(value).toLocaleString('vi-VN')}đ`;
}
