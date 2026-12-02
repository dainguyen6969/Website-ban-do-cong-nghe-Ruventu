-- Run with mysql (without --force) on the isolated invoice preview database.
USE ruventu_invoice_preview;
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TEMPORARY TABLE qa_invoice_checks (ok INT NOT NULL CHECK (ok = 1));
START TRANSACTION;

SET @base_time = DATE_SUB(NOW(), INTERVAL 1 HOUR);
SET @template_ticket = (SELECT phieu_bao_hanh_id FROM hoa_don_bao_hanh WHERE ma_hoa_don = 'HDBH-1');
SET @actor = (SELECT nhan_vien_id FROM phieu_bao_hanh WHERE id = @template_ticket);
SET @variant = (SELECT phien_ban_id FROM chi_tiet_don_hang WHERE don_hang_id = (SELECT don_hang_id FROM phieu_bao_hanh WHERE id = @template_ticket) ORDER BY id LIMIT 1);
INSERT INTO qa_invoice_checks VALUES (@template_ticket IS NOT NULL AND @actor IS NOT NULL AND @variant IS NOT NULL);

CREATE TEMPORARY TABLE qa_warranty (
  case_id INT PRIMARY KEY, scenario VARCHAR(100), amount INT, paid INT, refunded INT, status VARCHAR(20)
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
INSERT INTO qa_warranty VALUES
  (1, 'Chưa thanh toán', 240000, 0, 0, 'HIEU_LUC'),
  (2, 'Thanh toán một phần', 450000, 150000, 0, 'HIEU_LUC'),
  (3, 'Đã thanh toán', 320000, 320000, 0, 'HIEU_LUC'),
  (4, 'Đã hủy, chờ hoàn', 540000, 540000, 0, 'HUY'),
  (5, 'Đã hủy, hoàn một phần', 850000, 850000, 300000, 'HUY'),
  (6, 'Đã hủy, đã hoàn đủ', 270000, 270000, 270000, 'HUY');

INSERT INTO phieu_bao_hanh (ma_phieu, ly_do_bao_hanh, tinh_trang_tiep_nhan, ten_nguoi_lien_he,
  sdt_nguoi_lien_he, don_hang_id, nhan_vien_id, thiet_bi_id, trang_thai_xu_ly, trang_thai_bao_gia)
SELECT CONCAT('QA-BH-', q.case_id), 'Dữ liệu thử hiển thị hóa đơn', 'Thiết bị mẫu',
  CONCAT('QA: ', q.scenario), '0900000000', p.don_hang_id, @actor, p.thiet_bi_id, 'DANG_KIEM_TRA', 'DONG_Y'
FROM qa_warranty q JOIN phieu_bao_hanh p ON p.id = @template_ticket
WHERE NOT EXISTS (SELECT 1 FROM phieu_bao_hanh x WHERE x.ma_phieu = CONCAT('QA-BH-', q.case_id));

INSERT INTO chi_tiet_phi_bao_hanh (phieu_bao_hanh_id, phien_ban_bao_gia, noi_dung, so_luong, don_gia_khach, thanh_tien_khach)
SELECT p.id, 1, 'Phí dịch vụ bảo hành (QA)', 1, q.amount, q.amount
FROM qa_warranty q JOIN phieu_bao_hanh p ON p.ma_phieu = CONCAT('QA-BH-', q.case_id)
WHERE NOT EXISTS (SELECT 1 FROM chi_tiet_phi_bao_hanh f WHERE f.phieu_bao_hanh_id = p.id);

INSERT INTO hoa_don_bao_hanh (ma_hoa_don, ngay_tao, phien_ban_bao_gia, tong_tien, trang_thai, nguoi_lap_id, phieu_bao_hanh_id)
SELECT CONCAT('QA-HD-BH-', q.case_id), DATE_SUB(@base_time, INTERVAL q.case_id HOUR), 1, q.amount, q.status, @actor, p.id
FROM qa_warranty q JOIN phieu_bao_hanh p ON p.ma_phieu = CONCAT('QA-BH-', q.case_id)
WHERE NOT EXISTS (SELECT 1 FROM hoa_don_bao_hanh i WHERE i.ma_hoa_don = CONCAT('QA-HD-BH-', q.case_id));

INSERT INTO so_quy_thu_chi (ma_phieu, loai_phieu, loai_thu_chi_id, nhom_nguoi_nop_nhan, ten_nguoi_nop_nhan,
  ma_chung_tu_tham_chieu, so_tien, phuong_thuc_thanh_toan, mo_ta, ngay_ghi_nhan, nguoi_tao_id,
  nguon_tao, trang_thai, hoa_don_bao_hanh_id, phieu_bao_hanh_id)
SELECT CONCAT('QA-', t.loai_phieu, '-BH-', q.case_id), t.loai_phieu, t.id, 'KHACH_HANG', p.ten_nguoi_lien_he,
  i.ma_hoa_don, IF(t.loai_phieu = 'THU', q.paid, q.refunded), 'TIEN_MAT', 'Chứng từ thử hiển thị hóa đơn',
  DATE_ADD(i.ngay_tao, INTERVAL IF(t.loai_phieu = 'THU', 1, 2) MINUTE), @actor, 'TU_DONG', 'DA_GHI_NHAN', i.id, p.id
FROM qa_warranty q JOIN hoa_don_bao_hanh i ON i.ma_hoa_don = CONCAT('QA-HD-BH-', q.case_id)
JOIN phieu_bao_hanh p ON p.id = i.phieu_bao_hanh_id
JOIN loai_thu_chi t ON (t.ma_loai = 'THU_BAO_HANH' AND q.paid > 0) OR (t.ma_loai = 'CHI_HOAN_BAO_HANH' AND q.refunded > 0)
WHERE NOT EXISTS (SELECT 1 FROM so_quy_thu_chi v WHERE v.ma_phieu = CONCAT('QA-', t.loai_phieu, '-BH-', q.case_id));

INSERT INTO lich_su_bao_hanh (phieu_bao_hanh_id, nguoi_thuc_hien_id, loai_su_kien, noi_dung, ngay_tao, du_lieu_chi_tiet)
SELECT i.phieu_bao_hanh_id, @actor, 'DIEU_CHINH_HOA_DON_BAO_HANH', 'Điều chỉnh hóa đơn mẫu (QA)',
  DATE_ADD(i.ngay_tao, INTERVAL 90 SECOND),
  JSON_OBJECT('dieu_chinh_hoa_don', JSON_OBJECT(
    'hanh_dong', IF(q.status = 'HUY', 'HUY', 'DUYET_MIEN_GIAM'), 'ly_do', q.scenario,
    'hoa_don_truoc', JSON_OBJECT('id', i.id, 'trang_thai', 'HIEU_LUC', 'tong_tien', q.amount + IF(q.case_id = 2, 50000, 0),
      'khoan_phai_thu_hieu_luc', q.amount + IF(q.case_id = 2, 50000, 0)),
    'hoa_don_sau', JSON_OBJECT('id', i.id, 'trang_thai', q.status, 'tong_tien', q.amount,
      'khoan_phai_thu_hieu_luc', IF(q.status = 'HUY', 0, q.amount)),
    'phe_duyet_mien_giam', IF(q.case_id = 2, JSON_OBJECT('nguoi_phe_duyet_id', @actor, 'so_tien', 50000), NULL)))
FROM qa_warranty q JOIN hoa_don_bao_hanh i ON i.ma_hoa_don = CONCAT('QA-HD-BH-', q.case_id)
WHERE (q.case_id = 2 OR q.status = 'HUY') AND NOT EXISTS (SELECT 1 FROM lich_su_bao_hanh h
  WHERE h.phieu_bao_hanh_id = i.phieu_bao_hanh_id AND h.loai_su_kien = 'DIEU_CHINH_HOA_DON_BAO_HANH');

CREATE TEMPORARY TABLE qa_sale (case_id INT PRIMARY KEY, amount INT);
INSERT INTO qa_sale VALUES (1, 549000), (2, 2380000), (3, 7850000);
INSERT INTO don_hang (ma_don_hang, loai_don_hang, phuong_thuc_thanh_toan, ten_nguoi_nhan, ghi_chu, ngay_tao,
  ngay_hoan_thanh, tong_tien_hang, tong_thanh_toan, trang_thai_don_hang, trang_thai_dong_goi,
  trang_thai_thanh_toan, trang_thai_xuat_kho, nhan_vien_id)
SELECT CONCAT('QA-HD-BAN-', q.case_id), IF(q.case_id = 2, 'ONLINE', 'TAI_QUAY'), 'TIEN_MAT',
  CONCAT('Khách thử hóa đơn ', q.case_id), 'Dữ liệu thử hiển thị hóa đơn', DATE_SUB(@base_time, INTERVAL q.case_id DAY),
  DATE_SUB(@base_time, INTERVAL q.case_id DAY), q.amount, q.amount, 'HOAN_THANH', 'DA_DONG_GOI',
  'DA_THANH_TOAN', 'DA_XUAT_KHO', @actor
FROM qa_sale q WHERE NOT EXISTS (SELECT 1 FROM don_hang o WHERE o.ma_don_hang = CONCAT('QA-HD-BAN-', q.case_id));

INSERT INTO chi_tiet_don_hang (don_hang_id, phien_ban_id, so_luong, don_gia, thanh_tien, tien_chiet_khau, thanh_toan_dong)
SELECT o.id, @variant, 1, q.amount, q.amount, 0, q.amount
FROM qa_sale q JOIN don_hang o ON o.ma_don_hang = CONCAT('QA-HD-BAN-', q.case_id)
WHERE NOT EXISTS (SELECT 1 FROM chi_tiet_don_hang d WHERE d.don_hang_id = o.id);

INSERT INTO rv_internal_invoice_billing (order_id, revision, request_key, actor_id, before_buyer_name,
  buyer_name, tax_id, address, reason, created_at)
SELECT o.id, 1, UUID(), @actor, o.ten_nguoi_nhan, CONCAT('Doanh nghiệp mẫu QA ', q.case_id),
  CONCAT('000000000', q.case_id), 'Địa chỉ mẫu QA', 'Kiểm tra lịch sử đổi thông tin và mã số thuế',
  DATE_ADD(o.ngay_hoan_thanh, INTERVAL 30 MINUTE)
FROM qa_sale q JOIN don_hang o ON o.ma_don_hang = CONCAT('QA-HD-BAN-', q.case_id)
WHERE q.case_id <= 2 AND NOT EXISTS (SELECT 1 FROM rv_internal_invoice_billing b WHERE b.order_id = o.id);

CREATE TEMPORARY TABLE qa_supplier AS
SELECT l.id AS line_id, p.nha_cung_cap_id AS supplier_id, d.gia_nhap AS amount
FROM rv_receipt_line l JOIN rv_receipt r ON r.id = l.receipt_id
JOIN don_nhap_hang p ON p.id = r.purchase_id
JOIN chi_tiet_don_nhap d ON d.id = l.purchase_line_id
WHERE l.quantity > 0 AND d.gia_nhap > 0
  AND NOT EXISTS (SELECT 1 FROM rv_supplier_document_line a JOIN rv_supplier_document s ON s.id = a.document_id
    WHERE a.receipt_line_id = l.id AND s.kind = 'HOA_DON' AND s.external_number NOT LIKE 'QA-HD-NCC-UI-%')
ORDER BY l.id LIMIT 4;
INSERT INTO qa_invoice_checks SELECT COUNT(*) = 4 FROM qa_supplier;

INSERT INTO rv_supplier_document (supplier_id, kind, external_number, number_key, issued_date, total_amount, revision, actor_id, created_at)
SELECT q.supplier_id, 'HOA_DON', CONCAT('QA-HD-NCC-UI-', q.line_id), CONCAT('qa-hd-ncc-ui-', q.line_id),
  DATE_SUB(CURRENT_DATE, INTERVAL MOD(q.line_id, 6) DAY), q.amount, 1, @actor, @base_time
FROM qa_supplier q WHERE NOT EXISTS (SELECT 1 FROM rv_supplier_document s WHERE s.external_number = CONCAT('QA-HD-NCC-UI-', q.line_id));

INSERT INTO rv_supplier_document_line (document_id, receipt_line_id, quantity, amount, actor_id, created_at)
SELECT s.id, q.line_id, 1, q.amount, @actor, @base_time
FROM qa_supplier q JOIN rv_supplier_document s ON s.external_number = CONCAT('QA-HD-NCC-UI-', q.line_id)
WHERE NOT EXISTS (SELECT 1 FROM rv_supplier_document_line l WHERE l.document_id = s.id AND l.receipt_line_id = q.line_id);

INSERT INTO qa_invoice_checks
SELECT COUNT(*) = 6 FROM hoa_don_bao_hanh WHERE ma_hoa_don LIKE 'QA-HD-BH-%' UNION ALL
SELECT COUNT(*) = 7 FROM so_quy_thu_chi WHERE ma_phieu LIKE 'QA-%-BH-%' UNION ALL
SELECT COUNT(*) = 3 FROM don_hang WHERE ma_don_hang LIKE 'QA-HD-BAN-%' UNION ALL
SELECT COUNT(*) = 4 FROM rv_supplier_document_line l JOIN rv_supplier_document s ON s.id = l.document_id
  WHERE s.external_number LIKE 'QA-HD-NCC-UI-%' UNION ALL
SELECT COUNT(*) = 4 FROM lich_su_bao_hanh h JOIN phieu_bao_hanh p ON p.id = h.phieu_bao_hanh_id
  WHERE p.ma_phieu LIKE 'QA-BH-%' AND h.loai_su_kien = 'DIEU_CHINH_HOA_DON_BAO_HANH';
COMMIT;
