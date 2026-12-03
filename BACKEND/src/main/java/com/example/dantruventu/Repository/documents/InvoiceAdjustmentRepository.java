package com.example.dantruventu.Repository.documents;

import com.example.dantruventu.Error.AppException;
import com.example.dantruventu.Error.ErrorCode;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

@Repository
@RequiredArgsConstructor
public class InvoiceAdjustmentRepository {
  private final NamedParameterJdbcTemplate jdbc;

  private static final String REQUESTS =
      """
      SELECT r.*, CONCAT('DC-',r.id) AS event_code, r.type AS action, r.created_at AS event_date,
        author.ho_ten AS author, approver.ho_ten AS approver, applier.ho_ten AS applier
      FROM rv_invoice_adjustment_request r
      LEFT JOIN nguoi_dung author ON author.id = r.author_id
      LEFT JOIN nguoi_dung approver ON approver.id = r.approver_id
      LEFT JOIN nguoi_dung applier ON applier.id = r.applied_by
      """;

  public List<Map<String, Object>> list(String kind, long id) {
    return jdbc.queryForList(
        REQUESTS
            + "WHERE r.kind = :kind AND r.invoice_id = :id ORDER BY r.created_at DESC, r.id DESC",
        Map.of("kind", kind, "id", id));
  }

  public Map<String, Object> find(long id) {
    return first(jdbc.queryForList(REQUESTS + "WHERE r.id = :id", Map.of("id", id)));
  }

  public Map<String, Object> lockRequest(long id) {
    return first(
        jdbc.queryForList(
            "SELECT * FROM rv_invoice_adjustment_request WHERE id = :id FOR UPDATE",
            Map.of("id", id)));
  }

  public Map<String, Object> byKey(String kind, long id, String key) {
    return first(
        jdbc.queryForList(
            REQUESTS + "WHERE r.kind = :kind AND r.invoice_id = :id AND r.request_key = :key",
            Map.of("kind", kind, "id", id, "key", key)));
  }

  public boolean lockInvoice(String kind, long id) {
    String sql =
        switch (kind) {
          case "SALE" -> "SELECT id FROM don_hang WHERE id = :id";
          case "SUPPLIER" ->
              "SELECT id FROM rv_supplier_document WHERE id = :id AND kind = 'HOA_DON'";
          case "WARRANTY" -> "SELECT id FROM hoa_don_bao_hanh WHERE id = :id";
          default -> throw new AppException(ErrorCode.INVALID_DATA);
        };
    return !jdbc.queryForList(sql + " FOR UPDATE", Map.of("id", id), Long.class).isEmpty();
  }

  public List<Map<String, Object>> appliedLinePayloads(String kind, long id) {
    return jdbc.queryForList(
        """
        SELECT type, lines_payload FROM rv_invoice_adjustment_request
        WHERE kind = :kind AND invoice_id = :id AND status = 'DA_AP_DUNG'
          AND type <> 'SUA_THONG_TIN'
        """,
        Map.of("kind", kind, "id", id));
  }

  public long attachmentCount(String kind, long id, List<String> fileIds) {
    return jdbc.queryForObject(
        """
        SELECT COUNT(*) FROM rv_invoice_adjustment_file
        WHERE invoice_kind = :kind AND invoice_id = :id AND id IN (:files)
        """,
        Map.of("kind", kind, "id", id, "files", fileIds),
        Long.class);
  }

  public long insert(Map<String, Object> row) {
    var key = new GeneratedKeyHolder();
    jdbc.update(
        """
        INSERT INTO rv_invoice_adjustment_request
          (kind, invoice_id, invoice_code, source_id, source_code, type, status, revision,
           author_id, approver_id, applied_by, created_at, applied_at, base_applied_count,
           billing_revision, before_amount, after_amount, amount_change, before_buyer_name,
           before_company_name, before_tax_id, before_address, before_email, buyer_name,
           company_name, tax_id, address, email, reason, basis, note, confirmed, lines_payload,
           attachments_payload, request_key, request_hash)
        VALUES (:kind, :invoice_id, :invoice_code, :source_id, :source_code, :type, :status, 1,
          :author_id, :approver_id, :applied_by, :created_at, :applied_at, :base_applied_count,
          :billing_revision, :before_amount, :after_amount, :amount_change, :before_buyer_name,
          :before_company_name, :before_tax_id, :before_address, :before_email, :buyer_name,
          :company_name, :tax_id, :address, :email, :reason, :basis, :note, :confirmed,
          :lines_payload, :attachments_payload, :request_key, :request_hash)
        """,
        new MapSqlParameterSource(row),
        key,
        new String[] {"id"});
    return java.util.Objects.requireNonNull(key.getKey(), "Thiếu mã điều chỉnh vừa tạo")
        .longValue();
  }

  public boolean update(Map<String, Object> row) {
    return jdbc.update(
            """
            UPDATE rv_invoice_adjustment_request SET
              revision = revision + 1, status = :status, type = :type, note = :note,
              approver_id = :approver_id, applied_by = :applied_by, applied_at = :applied_at,
              base_applied_count = :base_applied_count, billing_revision = :billing_revision,
              before_amount = :before_amount, after_amount = :after_amount, amount_change = :amount_change,
              before_buyer_name = :before_buyer_name, before_company_name = :before_company_name,
              before_tax_id = :before_tax_id, before_address = :before_address, before_email = :before_email,
              buyer_name = :buyer_name, company_name = :company_name, tax_id = :tax_id,
              address = :address, email = :email, reason = :reason, basis = :basis, confirmed = :confirmed,
              lines_payload = :lines_payload, attachments_payload = :attachments_payload
            WHERE id = :id AND revision = :revision
            """,
            row)
        == 1;
  }

  private static Map<String, Object> first(List<Map<String, Object>> rows) {
    return rows.isEmpty() ? null : rows.getFirst();
  }
}
