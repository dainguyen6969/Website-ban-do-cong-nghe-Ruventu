package com.example.dantruventu.Repository.documents;

import com.example.dantruventu.Error.AppException;
import com.example.dantruventu.Error.ErrorCode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
@RequiredArgsConstructor
public class InvoiceReadRepository {
  private final NamedParameterJdbcTemplate jdbc;

  private static final String WARRANTY_EVENTS =
      """
      SELECT 'WARRANTY' AS kind, CONCAT('BH-',h.id) AS event_code, h.id,
        h.ngay_tao AS event_date, h.noi_dung AS description,
        author.ho_ten AS author, w.id AS invoice_id, w.ma_hoa_don AS invoice_code,
        p.id AS source_id, p.ma_phieu AS source_code,
        JSON_UNQUOTE(JSON_EXTRACT(h.du_lieu_chi_tiet,'$.dieu_chinh_hoa_don.hanh_dong')) AS action,
        CAST(JSON_UNQUOTE(JSON_EXTRACT(h.du_lieu_chi_tiet,'$.dieu_chinh_hoa_don.hoa_don_truoc.tong_tien')) AS DECIMAL(19,2)) AS before_amount,
        CAST(JSON_UNQUOTE(JSON_EXTRACT(h.du_lieu_chi_tiet,'$.dieu_chinh_hoa_don.hoa_don_sau.tong_tien')) AS DECIMAL(19,2)) AS after_amount,
        CAST(JSON_UNQUOTE(JSON_EXTRACT(h.du_lieu_chi_tiet,'$.dieu_chinh_hoa_don.hoa_don_sau.khoan_phai_thu_hieu_luc')) AS DECIMAL(19,2))
          - CAST(JSON_UNQUOTE(JSON_EXTRACT(h.du_lieu_chi_tiet,'$.dieu_chinh_hoa_don.hoa_don_truoc.khoan_phai_thu_hieu_luc')) AS DECIMAL(19,2)) AS amount_change,
        NULLIF(JSON_UNQUOTE(JSON_EXTRACT(h.du_lieu_chi_tiet,'$.dieu_chinh_hoa_don.ly_do')), 'null') AS reason,
        NULLIF(JSON_UNQUOTE(JSON_EXTRACT(h.du_lieu_chi_tiet,'$.dieu_chinh_hoa_don.can_cu')), 'null') AS basis,
        NULL AS before_buyer_name, NULL AS before_tax_id, NULL AS before_address, NULL AS before_email,
        NULL AS buyer_name, NULL AS tax_id, NULL AS address, NULL AS email,
        approver.ho_ten AS approver, 'DA_AP_DUNG' AS status, 0 AS is_request,
        NULL AS company_name, NULL AS before_company_name, NULL AS revision,
        author.id AS author_id, approver.id AS approver_id
      FROM lich_su_bao_hanh h
      JOIN hoa_don_bao_hanh w ON w.phieu_bao_hanh_id = h.phieu_bao_hanh_id
        AND JSON_EXTRACT(h.du_lieu_chi_tiet,'$.dieu_chinh_hoa_don.hoa_don_sau.id') = w.id
      JOIN phieu_bao_hanh p ON p.id = w.phieu_bao_hanh_id
      LEFT JOIN nguoi_dung author ON author.id = h.nguoi_thuc_hien_id
      LEFT JOIN nguoi_dung approver ON approver.id = COALESCE(
        JSON_EXTRACT(h.du_lieu_chi_tiet,'$.dieu_chinh_hoa_don.phe_duyet_mien_giam.nguoi_phe_duyet_id'),
        JSON_EXTRACT(h.du_lieu_chi_tiet,'$.dieu_chinh_hoa_don.phe_duyet_cong_no.nguoi_phe_duyet_id'))
      WHERE h.loai_su_kien = 'DIEU_CHINH_HOA_DON_BAO_HANH'
      """;

  private static final String BILLING_EVENTS =
      """
      SELECT 'SALE' AS kind, CONCAT('TT-',b.id) AS event_code, b.id,
        b.created_at AS event_date, 'Điều chỉnh thông tin hóa đơn' AS description,
        author.ho_ten AS author, o.id AS invoice_id, o.ma_don_hang AS invoice_code,
        o.id AS source_id, o.ma_don_hang AS source_code, 'SUA_THONG_TIN' AS action,
        NULL AS before_amount, NULL AS after_amount, NULL AS amount_change, b.reason, NULL AS basis,
        b.before_buyer_name, b.before_tax_id, b.before_address, b.before_email,
        b.buyer_name, b.tax_id, b.address, b.email, NULL AS approver, 'DA_AP_DUNG', 0,
        NULL, NULL, NULL, author.id, NULL
      FROM rv_internal_invoice_billing b
      JOIN don_hang o ON o.id = b.order_id AND o.trang_thai_don_hang = 'HOAN_THANH'
      LEFT JOIN nguoi_dung author ON author.id = b.actor_id
      WHERE NOT EXISTS (SELECT 1 FROM rv_invoice_adjustment_request r
        WHERE r.kind = 'SALE' AND r.invoice_id = b.order_id AND r.billing_revision = b.revision)
      """;

  private static final String REQUEST_EVENTS =
      """
      SELECT r.kind, CONCAT('DC-',r.id), r.id, r.created_at, NULL, author.ho_ten,
        r.invoice_id, r.invoice_code, r.source_id, r.source_code, r.type, r.before_amount,
        r.after_amount, r.amount_change, r.reason, r.basis, r.before_buyer_name, r.before_tax_id,
        r.before_address, r.before_email, r.buyer_name, r.tax_id, r.address, r.email,
        approver.ho_ten, r.status, 1, r.company_name, r.before_company_name, r.revision,
        r.author_id, r.approver_id
      FROM rv_invoice_adjustment_request r
      LEFT JOIN nguoi_dung author ON author.id = r.author_id
      LEFT JOIN nguoi_dung approver ON approver.id = r.approver_id
      """;

  private static final String EVENTS =
      WARRANTY_EVENTS + " UNION ALL " + BILLING_EVENTS + " UNION ALL " + REQUEST_EVENTS;

  // Payment and refunds for warranties follow WarrantyFinanceCalculator. Bad source
  // data stays unknown in the directory rather than contributing to a balance.
  private static final String BASE =
      """
      WITH invoice_events AS (
      """
          + EVENTS
          + """
      ), event_counts AS (
        SELECT kind, invoice_id, COUNT(*) AS event_count,
          SUM(status = 'DA_AP_DUNG') AS applied_count,
          SUM(status IN ('CHO_PHE_DUYET','YEU_CAU_BO_SUNG','DA_PHE_DUYET')) AS pending_count
        FROM invoice_events GROUP BY kind, invoice_id
      ), financial_overlays AS (
        SELECT kind, invoice_id, SUM(amount_change) AS delta
        FROM rv_invoice_adjustment_request
        WHERE status = 'DA_AP_DUNG' AND type <> 'SUA_THONG_TIN'
        GROUP BY kind, invoice_id
      ), info_overlays AS (
        SELECT r.*, ROW_NUMBER() OVER (
          PARTITION BY kind, invoice_id ORDER BY applied_at DESC, id DESC
        ) AS position_in_invoice FROM rv_invoice_adjustment_request r
        WHERE status = 'DA_AP_DUNG' AND type = 'SUA_THONG_TIN'
      ), latest_billing AS (
        SELECT order_id, MAX(revision) AS revision FROM rv_internal_invoice_billing GROUP BY order_id
      ), warranty_cash AS (
        SELECT c.hoa_don_bao_hanh_id AS invoice_id,
          SUM(CASE WHEN c.loai_phieu = 'THU' THEN c.so_tien ELSE 0 END) AS paid,
          SUM(CASE WHEN c.loai_phieu = 'CHI' THEN c.so_tien ELSE 0 END) AS refunded,
          SUM(CASE WHEN c.loai_phieu IS NULL OR c.loai_phieu NOT IN ('THU','CHI')
            OR c.so_tien IS NULL OR c.so_tien <= 0
            OR (c.phieu_bao_hanh_id IS NOT NULL AND c.phieu_bao_hanh_id <> w.phieu_bao_hanh_id)
            THEN 1 ELSE 0 END) AS errors
        FROM so_quy_thu_chi c
        JOIN hoa_don_bao_hanh w ON w.id = c.hoa_don_bao_hanh_id
        WHERE c.trang_thai = 'DA_GHI_NHAN'
        GROUP BY c.hoa_don_bao_hanh_id
      ), warranty_values AS (
        SELECT w.*, COALESCE(c.paid,0) AS paid, COALESCE(c.refunded,0) AS refunded,
          CASE WHEN w.trang_thai = 'HIEU_LUC' THEN w.tong_tien ELSE 0 END AS effective,
          COALESCE(c.errors,0) = 0 AND COALESCE(c.paid,0) >= COALESCE(c.refunded,0)
            AND w.tong_tien >= 0 AND w.trang_thai IN ('HIEU_LUC','HUY') AS valid_amounts
        FROM hoa_don_bao_hanh w
        LEFT JOIN warranty_cash c ON c.invoice_id = w.id
      ), sales_refunds AS (
        SELECT c.don_hang_id AS order_id, SUM(c.so_tien) AS refunded
        FROM so_quy_thu_chi c
        JOIN loai_thu_chi t ON t.id = c.loai_thu_chi_id
        WHERE c.trang_thai = 'DA_GHI_NHAN' AND c.loai_phieu = 'CHI'
          AND t.ma_loai = 'CHI_HOAN_DON_HANG' AND c.don_hang_id IS NOT NULL
        GROUP BY c.don_hang_id
      ), invoice_sources AS (
        SELECT 'SALE' AS kind, o.id, o.ma_don_hang AS code,
          CASE WHEN wo.order_id IS NOT NULL THEN 'DON_CHO_HANG' ELSE o.loai_don_hang END AS subtype,
          COALESCE(bill.buyer_name, NULLIF(o.ten_nguoi_nhan,''), buyer.ho_ten, 'Khách lẻ') AS party,
          o.id AS source_id, o.ma_don_hang AS source_code,
          COALESCE(o.ngay_hoan_thanh,o.ngay_tao) AS issued_at, author.ho_ten AS creator,
          author.id AS creator_id, o.tong_thanh_toan AS amount, o.tong_thanh_toan AS effective_amount,
          CASE o.trang_thai_thanh_toan WHEN 'DA_THANH_TOAN' THEN o.tong_thanh_toan
            WHEN 'CHUA_THANH_TOAN' THEN 0 ELSE NULL END AS paid,
          CASE o.trang_thai_thanh_toan WHEN 'DA_THANH_TOAN' THEN 0
            WHEN 'CHUA_THANH_TOAN' THEN o.tong_thanh_toan ELSE NULL END AS outstanding,
          sr.refunded AS refunded, NULL AS remaining_refund, 'HIEU_LUC' AS effectiveness,
          o.trang_thai_thanh_toan AS payment,
          CASE WHEN sr.refunded > 0 THEN 'DA_GHI_NHAN_HOAN' ELSE NULL END AS refund,
          bill.tax_id, bill.address, bill.email
        FROM don_hang o
        LEFT JOIN latest_billing current_bill ON current_bill.order_id = o.id
        LEFT JOIN rv_internal_invoice_billing bill
          ON bill.order_id = o.id AND bill.revision = current_bill.revision
        LEFT JOIN nguoi_dung buyer ON buyer.id = o.khach_hang_id
        LEFT JOIN nguoi_dung author ON author.id = o.nhan_vien_id
        LEFT JOIN sales_refunds sr ON sr.order_id = o.id
        LEFT JOIN rv_waiting_order wo ON wo.order_id = o.id
        WHERE o.trang_thai_don_hang = 'HOAN_THANH' AND 'SALE' IN (:kinds)
        UNION ALL
        SELECT 'WARRANTY', w.id, w.ma_hoa_don, 'BAO_HANH', p.ten_nguoi_lien_he,
          p.id, p.ma_phieu, w.ngay_tao, author.ho_ten, author.id, w.tong_tien,
          CASE WHEN w.valid_amounts THEN w.effective END,
          CASE WHEN w.valid_amounts THEN w.paid END,
          CASE WHEN w.valid_amounts THEN GREATEST(w.effective - w.paid + w.refunded,0) END,
          CASE WHEN w.valid_amounts THEN w.refunded END,
          CASE WHEN w.valid_amounts THEN GREATEST(w.paid - w.effective - w.refunded,0) END,
          w.trang_thai,
          CASE WHEN w.valid_amounts AND w.trang_thai = 'HIEU_LUC' THEN
            CASE WHEN w.paid - w.refunded >= w.effective THEN 'DA_THANH_TOAN'
              WHEN w.paid > w.refunded THEN 'THANH_TOAN_MOT_PHAN' ELSE 'CHUA_THANH_TOAN' END END,
          CASE WHEN w.valid_amounts THEN
            CASE WHEN w.paid <= w.effective THEN 'KHONG_CAN_HOAN'
              WHEN w.paid - w.refunded <= w.effective THEN 'DA_HOAN'
              WHEN w.refunded > 0 THEN 'HOAN_MOT_PHAN' ELSE 'CHO_HOAN' END END,
          NULL, NULL, NULL
        FROM warranty_values w
        JOIN phieu_bao_hanh p ON p.id = w.phieu_bao_hanh_id
        LEFT JOIN nguoi_dung author ON author.id = w.nguoi_lap_id
        WHERE 'WARRANTY' IN (:kinds)
        UNION ALL
        SELECT 'SUPPLIER', s.id, s.external_number, 'NHA_CUNG_CAP', n.ten_nha_cung_cap,
          NULL, n.ma_nha_cung_cap, s.issued_date, author.ho_ten, author.id, s.total_amount,
          s.total_amount, NULL, NULL, NULL, NULL, 'DA_GHI_NHAN', NULL, NULL, NULL, NULL, NULL
        FROM rv_supplier_document s
        JOIN nha_cung_cap n ON n.id = s.supplier_id
        LEFT JOIN nguoi_dung author ON author.id = s.actor_id
        WHERE s.kind = 'HOA_DON' AND 'SUPPLIER' IN (:kinds)
      ), obligation AS (
        SELECT s.*, f.delta,
          s.effective_amount + COALESCE(f.delta, 0) AS revised_amount,
          s.paid - COALESCE(s.refunded, 0) AS net_paid
        FROM invoice_sources s LEFT JOIN financial_overlays f ON f.kind = s.kind AND f.invoice_id = s.id
      ), invoice_rows AS (
        SELECT i.kind, i.id, i.code, i.subtype,
          CASE WHEN i.kind <> 'SALE' AND a.id IS NOT NULL THEN a.buyer_name ELSE i.party END AS party,
          i.source_id, i.source_code, i.issued_at, i.creator, i.creator_id, i.amount,
          i.revised_amount AS effective_amount, i.paid, i.refunded, i.effectiveness,
          CASE WHEN i.kind = 'SALE' AND i.delta IS NOT NULL
            THEN GREATEST(i.revised_amount - i.net_paid,0) ELSE i.outstanding END AS outstanding,
          CASE WHEN i.kind = 'SALE' AND i.delta IS NOT NULL
            THEN GREATEST(i.net_paid - i.revised_amount,0) ELSE i.remaining_refund END AS remaining_refund,
          CASE WHEN i.kind = 'SALE' AND i.delta IS NOT NULL AND i.net_paid IS NOT NULL THEN
            CASE WHEN i.net_paid >= i.revised_amount THEN 'DA_THANH_TOAN'
              WHEN i.net_paid > 0 THEN 'THANH_TOAN_MOT_PHAN' ELSE 'CHUA_THANH_TOAN' END
            ELSE i.payment END AS payment,
          CASE WHEN i.kind = 'SALE' AND i.delta IS NOT NULL AND i.paid IS NOT NULL THEN
            CASE WHEN i.paid <= i.revised_amount THEN
                CASE WHEN i.refunded > 0 THEN 'DA_GHI_NHAN_HOAN' ELSE 'KHONG_CAN_HOAN' END
              WHEN i.net_paid <= i.revised_amount THEN 'DA_HOAN'
              WHEN i.refunded > 0 THEN 'HOAN_MOT_PHAN' ELSE 'CHO_HOAN' END
            ELSE i.refund END AS refund,
          COALESCE(e.applied_count,0) AS adjustment_count,
          COALESCE(e.applied_count,0) AS applied_adjustment_count,
          COALESCE(e.pending_count,0) AS pending_adjustment_count,
          COALESCE(e.event_count,0) AS adjustment_history_count,
          i.delta AS financial_adjustment_amount,
          CASE WHEN i.kind <> 'SALE' AND a.id IS NOT NULL THEN a.buyer_name ELSE i.party END AS buyer_name,
          a.company_name,
          CASE WHEN i.kind <> 'SALE' AND a.id IS NOT NULL THEN a.tax_id ELSE i.tax_id END AS tax_id,
          CASE WHEN i.kind <> 'SALE' AND a.id IS NOT NULL THEN a.address ELSE i.address END AS address,
          CASE WHEN i.kind <> 'SALE' AND a.id IS NOT NULL THEN a.email ELSE i.email END AS email
        FROM obligation i
        LEFT JOIN event_counts e ON e.kind = i.kind AND e.invoice_id = i.id
        LEFT JOIN info_overlays a ON a.kind = i.kind AND a.invoice_id = i.id AND a.position_in_invoice = 1
      )
      """;

  public record Query(
      String keyword,
      String direction,
      String type,
      String effectiveness,
      String payment,
      String refund,
      LocalDate from,
      LocalDate to,
      String sort,
      int page,
      int size) {}

  public record Page(
      List<Map<String, Object>> items,
      Map<String, Object> summary,
      List<Map<String, Object>> creators,
      List<Map<String, Object>> reviewers,
      long total,
      long historyCount,
      int page,
      int size) {}

  public Page list(List<String> kinds, Query query, String creator, String adjustment) {
    MapSqlParameterSource args = args(kinds);
    StringBuilder filter = new StringBuilder(" WHERE 1=1");
    addSearch(
        filter,
        args,
        query.keyword(),
        """
        (i.code LIKE :keyword ESCAPE '!' OR i.party LIKE :keyword ESCAPE '!'
          OR i.creator LIKE :keyword ESCAPE '!' OR i.source_code LIKE :keyword ESCAPE '!'
          OR i.tax_id LIKE :keyword ESCAPE '!'
          OR EXISTS (SELECT 1 FROM invoice_events e
            WHERE i.kind = e.kind AND e.invoice_id = i.id AND e.event_code LIKE :keyword ESCAPE '!')
          OR EXISTS (SELECT 1 FROM rv_supplier_document_line a
            JOIN rv_receipt_line l ON l.id = a.receipt_line_id
            JOIN rv_receipt r ON r.id = l.receipt_id
            JOIN don_nhap_hang p ON p.id = r.purchase_id
            WHERE i.kind = 'SUPPLIER' AND a.document_id = i.id
              AND (p.ma_don_nhap LIKE :keyword ESCAPE '!' OR r.code LIKE :keyword ESCAPE '!')))
        """);
    switch (query.direction()) {
      case "OUT" -> filter.append(" AND i.kind <> 'SUPPLIER'");
      case "IN" -> filter.append(" AND i.kind = 'SUPPLIER'");
      case "" -> {}
      default -> throw invalid();
    }
    equal(filter, args, "i.subtype", "type", query.type());
    equal(filter, args, "i.effectiveness", "effectiveness", query.effectiveness());
    equal(filter, args, "i.payment", "payment", query.payment());
    equal(filter, args, "i.refund", "refund", query.refund());
    if (!creator.isEmpty()) {
      if ("UNKNOWN".equals(creator)) filter.append(" AND i.creator_id IS NULL");
      else {
        try {
          args.addValue("creator", Long.parseLong(creator));
        } catch (NumberFormatException e) {
          throw invalid();
        }
        filter.append(" AND i.creator_id = :creator");
      }
    }
    if ("YES".equals(adjustment)) filter.append(" AND i.adjustment_count > 0");
    if ("NO".equals(adjustment)) filter.append(" AND i.adjustment_count = 0");
    dates(filter, args, "i.issued_at", query.from(), query.to());
    var summary =
        jdbc.queryForMap(
            BASE
                + """
        SELECT COUNT(*) AS total,
          SUM(CASE WHEN i.kind <> 'SUPPLIER' THEN i.effective_amount END) AS outbound,
          SUM(CASE WHEN i.kind = 'SUPPLIER' THEN i.effective_amount END) AS inbound,
          SUM(CASE WHEN i.kind <> 'SUPPLIER' THEN i.outstanding END) AS receivable,
          SUM(CASE WHEN i.kind <> 'SUPPLIER' AND i.outstanding IS NULL THEN 1 ELSE 0 END) AS unknown_receivable,
          SUM(CASE WHEN i.kind = 'SUPPLIER' AND i.outstanding IS NULL THEN 1 ELSE 0 END) AS unknown_payable,
          COALESCE(SUM(i.adjustment_history_count),0) AS history_count
        FROM invoice_rows i
        """
                + filter,
            args);
    long total = ((Number) summary.get("total")).longValue();
    int page = clampPage(query.page(), query.size(), total);
    args.addValue("limit", query.size()).addValue("offset", (long) page * query.size());
    var items =
        jdbc.queryForList(
            BASE
                + "SELECT i.* FROM invoice_rows i"
                + filter
                + " ORDER BY "
                + sort(query.sort())
                + ", i.kind ASC, i.id DESC LIMIT :limit OFFSET :offset",
            args);
    addPurchaseReferences(items, "id");
    var creators =
        jdbc.queryForList(
            BASE
                + """
        SELECT DISTINCT creator_id AS id, creator AS name FROM invoice_rows
        WHERE creator_id IS NOT NULL ORDER BY creator, creator_id
        """,
            args);
    return new Page(
        items,
        summary,
        creators,
        List.of(),
        total,
        ((Number) summary.get("history_count")).longValue(),
        page,
        query.size());
  }

  public record HistoryFilter(String status, String invoiceType, String creator, String reviewer) {}

  public Page history(List<String> kinds, Query query, String action, HistoryFilter history) {
    MapSqlParameterSource args = args(kinds);
    StringBuilder filter = new StringBuilder(" WHERE e.kind IN (:kinds)");
    addSearch(
        filter,
        args,
        query.keyword(),
        """
        (e.invoice_code LIKE :keyword ESCAPE '!' OR e.source_code LIKE :keyword ESCAPE '!'
          OR e.author LIKE :keyword ESCAPE '!' OR e.event_code LIKE :keyword ESCAPE '!')
        """);
    equal(filter, args, "e.action", "action", action);
    dates(filter, args, "e.event_date", query.from(), query.to());
    switch (query.direction()) {
      case "OUT" -> filter.append(" AND e.kind <> 'SUPPLIER'");
      case "IN" -> filter.append(" AND e.kind = 'SUPPLIER'");
      case "" -> {}
      default -> throw invalid();
    }
    if (!history.invoiceType().isEmpty()) {
      filter.append(
          """
          AND (e.kind = :invoiceType
            OR (e.kind = 'WARRANTY' AND :invoiceType = 'BAO_HANH')
            OR (e.kind = 'SUPPLIER' AND :invoiceType = 'NHA_CUNG_CAP')
            OR (e.kind = 'SALE' AND EXISTS (SELECT 1 FROM don_hang o
              LEFT JOIN rv_waiting_order w ON w.order_id = o.id
              WHERE o.id = e.invoice_id AND :invoiceType =
                CASE WHEN w.order_id IS NOT NULL THEN 'DON_CHO_HANG' ELSE o.loai_don_hang END)))
          """);
      args.addValue("invoiceType", history.invoiceType());
    }
    String people = " FROM (" + EVENTS + ") e WHERE e.kind IN (:kinds)";
    var creators =
        jdbc.queryForList(
            "SELECT DISTINCT author_id AS id, author AS name"
                + people
                + " AND author_id IS NOT NULL ORDER BY name, id",
            args);
    var reviewers =
        jdbc.queryForList(
            "SELECT DISTINCT approver_id AS id, approver AS name"
                + people
                + " AND approver_id IS NOT NULL ORDER BY name, id",
            args);
    person(filter, args, "e.author_id", "historyCreator", history.creator());
    person(filter, args, "e.approver_id", "historyReviewer", history.reviewer());
    var summary =
        jdbc.queryForMap(
            """
            SELECT COALESCE(SUM(e.status = 'BAN_NHAP'),0) AS BAN_NHAP,
              COALESCE(SUM(e.status = 'CHO_PHE_DUYET'),0) AS CHO_PHE_DUYET,
              COALESCE(SUM(e.status = 'YEU_CAU_BO_SUNG'),0) AS YEU_CAU_BO_SUNG,
              COALESCE(SUM(e.status = 'DA_PHE_DUYET'),0) AS DA_PHE_DUYET,
              COALESCE(SUM(e.status = 'DA_AP_DUNG'),0) AS DA_AP_DUNG,
              COALESCE(SUM(e.status = 'TU_CHOI'),0) AS TU_CHOI,
              COALESCE(SUM(e.status = 'HUY_YEU_CAU'),0) AS HUY_YEU_CAU
            FROM (
            """
                + EVENTS
                + ") e"
                + filter,
            args);
    equal(filter, args, "e.status", "requestStatus", history.status());
    String from = " FROM (" + EVENTS + ") e" + filter;
    long total = jdbc.queryForObject("SELECT COUNT(*)" + from, args, Long.class);
    int page = clampPage(query.page(), query.size(), total);
    args.addValue("limit", query.size()).addValue("offset", (long) page * query.size());
    var items =
        jdbc.queryForList(
            "SELECT e.*"
                + from
                + " ORDER BY e.event_date DESC, e.kind, e.id DESC LIMIT :limit OFFSET :offset",
            args);
    addPurchaseReferences(items, "invoice_id");
    return new Page(items, summary, creators, reviewers, total, total, page, query.size());
  }

  public Map<String, Object> find(String kind, long id) {
    var results =
        jdbc.queryForList(
            BASE + "SELECT * FROM invoice_rows WHERE id = :id",
            args(List.of(kind)).addValue("id", id));
    return results.isEmpty() ? null : results.getFirst();
  }

  private static final String PURCHASE_REFERENCE_JOIN =
      """
        FROM rv_supplier_document_line a
        JOIN rv_receipt_line l ON l.id = a.receipt_line_id
        JOIN rv_receipt r ON r.id = l.receipt_id
        JOIN don_nhap_hang p ON p.id = r.purchase_id
        """;

  public List<Map<String, Object>> references(long id) {
    return jdbc.queryForList(
        "SELECT DISTINCT p.id, p.ma_don_nhap AS code "
            + PURCHASE_REFERENCE_JOIN
            + " WHERE a.document_id = :id ORDER BY p.id",
        new MapSqlParameterSource("id", id));
  }

  private void addPurchaseReferences(List<Map<String, Object>> items, String invoiceColumn) {
    var suppliers = items.stream().filter(item -> "SUPPLIER".equals(item.get("kind"))).toList();
    if (suppliers.isEmpty()) return;
    var ids =
        suppliers.stream()
            .map(item -> ((Number) item.get(invoiceColumn)).longValue())
            .distinct()
            .toList();
    var byInvoice = new HashMap<Long, List<Map<String, Object>>>();
    for (var row :
        jdbc.queryForList(
            "SELECT DISTINCT a.document_id, p.id, p.ma_don_nhap AS code "
                + PURCHASE_REFERENCE_JOIN
                + " WHERE a.document_id IN (:ids) ORDER BY a.document_id, p.ma_don_nhap, p.id",
            new MapSqlParameterSource("ids", ids))) {
      long documentId = ((Number) row.get("document_id")).longValue();
      byInvoice
          .computeIfAbsent(documentId, key -> new ArrayList<>())
          .add(Map.of("id", row.get("id"), "code", row.get("code")));
    }
    for (var item : suppliers) {
      var references =
          byInvoice.getOrDefault(((Number) item.get(invoiceColumn)).longValue(), List.of());
      item.put("purchase_references", references);
      item.put(
          "purchase_codes",
          references.isEmpty()
              ? null
              : references.stream()
                  .map(reference -> (String) reference.get("code"))
                  .collect(Collectors.joining(", ")));
    }
  }

  public List<Map<String, Object>> lines(String kind, long id) {
    String sql =
        switch (kind) {
          case "SALE" ->
              """
          SELECT d.id, v.ten_phien_ban AS description, d.so_luong AS quantity, d.don_gia AS unit_price,
            d.thanh_tien AS amount, d.tien_chiet_khau AS discount, d.thanh_toan_dong AS net
          FROM chi_tiet_don_hang d JOIN phien_ban_san_pham v ON v.id = d.phien_ban_id
          WHERE d.don_hang_id = :id ORDER BY d.id
          """;
          case "SUPPLIER" ->
              """
          SELECT a.id, v.ten_phien_ban AS description, a.quantity, NULL AS unit_price,
            a.amount, r.code AS receipt_code
          FROM rv_supplier_document_line a JOIN rv_receipt_line l ON l.id = a.receipt_line_id
          JOIN rv_receipt r ON r.id = l.receipt_id
          JOIN phien_ban_san_pham v ON v.id = l.variant_id
          WHERE a.document_id = :id ORDER BY r.id, a.id
          """;
          case "WARRANTY" ->
              """
          SELECT f.id, f.noi_dung AS description, f.so_luong AS quantity,
            f.don_gia_khach AS unit_price, f.thanh_tien_khach AS amount, f.phien_ban_bao_gia AS quote_version
          FROM hoa_don_bao_hanh w JOIN chi_tiet_phi_bao_hanh f
            ON f.phieu_bao_hanh_id = w.phieu_bao_hanh_id AND f.phien_ban_bao_gia = w.phien_ban_bao_gia
          WHERE w.id = :id ORDER BY f.id
          """;
          default -> throw invalid();
        };
    return jdbc.queryForList(sql, new MapSqlParameterSource("id", id));
  }

  public List<Map<String, Object>> transactions(String kind, long id) {
    String source = "WARRANTY".equals(kind) ? "c.hoa_don_bao_hanh_id" : "c.don_hang_id";
    return jdbc.queryForList(
        """
        SELECT c.id, c.ma_phieu AS code, c.loai_phieu AS type, c.so_tien AS amount,
          c.ngay_ghi_nhan AS recorded_at, c.phuong_thuc_thanh_toan AS method
        FROM so_quy_thu_chi c WHERE c.trang_thai = 'DA_GHI_NHAN' AND
        """
            + " "
            + source
            + " = :id ORDER BY c.ngay_ghi_nhan DESC, c.id DESC",
        new MapSqlParameterSource("id", id));
  }

  public List<Map<String, Object>> adjustments(String kind, long id) {
    return jdbc.queryForList(
        "SELECT e.* FROM ("
            + EVENTS
            + ") e WHERE e.kind = :kind AND e.invoice_id = :id ORDER BY e.event_date DESC, e.id DESC",
        new MapSqlParameterSource("id", id).addValue("kind", kind));
  }

  public record BillingInfo(String buyerName, String taxId, String address, String email) {}

  public record Billing(long revision, BillingInfo info, Long actorId, String reason) {}

  public Billing billing(long id) {
    return billingBy(id, " ORDER BY revision DESC LIMIT 1", null);
  }

  public Billing billingByRequest(long id, String key) {
    return billingBy(id, " AND request_key = :key", key);
  }

  private Billing billingBy(long id, String where, String key) {
    var rows =
        jdbc.query(
            """
        SELECT revision, buyer_name, tax_id, address, email, actor_id, reason
        FROM rv_internal_invoice_billing WHERE order_id = :id
        """
                + where,
            new MapSqlParameterSource("id", id).addValue("key", key),
            (rs, row) ->
                new Billing(
                    rs.getLong("revision"),
                    new BillingInfo(
                        rs.getString("buyer_name"),
                        rs.getString("tax_id"),
                        rs.getString("address"),
                        rs.getString("email")),
                    rs.getLong("actor_id"),
                    rs.getString("reason")));
    return rows.isEmpty() ? null : rows.getFirst();
  }

  public boolean lockCompletedSale(long id) {
    return !jdbc.queryForList(
            """
        SELECT id FROM don_hang WHERE id = :id AND trang_thai_don_hang = 'HOAN_THANH' FOR UPDATE
        """,
            new MapSqlParameterSource("id", id),
            Long.class)
        .isEmpty();
  }

  public void appendBilling(
      long id,
      long revision,
      String key,
      long actorId,
      BillingInfo before,
      BillingInfo after,
      String reason) {
    jdbc.update(
        """
        INSERT INTO rv_internal_invoice_billing
          (order_id, revision, request_key, actor_id, before_buyer_name, before_tax_id, before_address,
           before_email, buyer_name, tax_id, address, email, reason, created_at)
        VALUES (:id,:revision,:key,:actor,:beforeName,:beforeTax,:beforeAddress,:beforeEmail,
          :name,:tax,:address,:email,:reason,:createdAt)
        """,
        new MapSqlParameterSource("id", id)
            .addValue("revision", revision)
            .addValue("key", key)
            .addValue("actor", actorId)
            .addValue("beforeName", before.buyerName())
            .addValue("beforeTax", before.taxId())
            .addValue("beforeAddress", before.address())
            .addValue("beforeEmail", before.email())
            .addValue("name", after.buyerName())
            .addValue("tax", after.taxId())
            .addValue("address", after.address())
            .addValue("email", after.email())
            .addValue("reason", reason)
            .addValue(
                "createdAt", java.time.LocalDateTime.now(java.time.ZoneId.of("Asia/Ho_Chi_Minh"))));
  }

  private static MapSqlParameterSource args(List<String> kinds) {
    return new MapSqlParameterSource("kinds", kinds.isEmpty() ? List.of("NONE") : kinds);
  }

  private static void equal(
      StringBuilder filter, MapSqlParameterSource args, String column, String name, String value) {
    if (value.isEmpty()) return;
    filter.append(" AND ").append(column).append(" = :").append(name);
    args.addValue(name, value);
  }

  private static void person(
      StringBuilder filter, MapSqlParameterSource args, String column, String name, String value) {
    if (value.isEmpty()) return;
    if ("UNKNOWN".equals(value)) {
      filter.append(" AND ").append(column).append(" IS NULL");
      return;
    }
    try {
      long id = Long.parseLong(value);
      if (id <= 0) throw invalid();
      filter.append(" AND ").append(column).append(" = :").append(name);
      args.addValue(name, id);
    } catch (NumberFormatException e) {
      throw invalid();
    }
  }

  private static void addSearch(
      StringBuilder filter, MapSqlParameterSource args, String keyword, String predicate) {
    if (keyword.isBlank()) return;
    filter.append(" AND ").append(predicate);
    args.addValue(
        "keyword",
        "%" + keyword.strip().replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%");
  }

  private static void dates(
      StringBuilder filter,
      MapSqlParameterSource args,
      String column,
      LocalDate from,
      LocalDate to) {
    if (from != null && to != null && from.isAfter(to)) throw invalid();
    if (from != null) {
      filter.append(" AND ").append(column).append(" >= :dateFrom");
      args.addValue("dateFrom", from);
    }
    if (to != null) {
      filter.append(" AND ").append(column).append(" < DATE_ADD(:dateTo, INTERVAL 1 DAY)");
      args.addValue("dateTo", to);
    }
  }

  private static String sort(String value) {
    return switch (value) {
      case "DATE_DESC", "" -> "i.issued_at DESC";
      case "DATE_ASC" -> "i.issued_at ASC";
      case "CODE_ASC" -> "i.code ASC";
      case "CODE_DESC" -> "i.code DESC";
      case "AMOUNT_ASC" -> "i.amount ASC";
      case "AMOUNT_DESC" -> "i.amount DESC";
      default -> throw invalid();
    };
  }

  private static int clampPage(int page, int size, long total) {
    return (int) Math.min(page, total == 0 ? 0 : (total - 1) / size);
  }

  private static AppException invalid() {
    return new AppException(ErrorCode.INVALID_DATA, "Bộ lọc hóa đơn không hợp lệ.");
  }
}
