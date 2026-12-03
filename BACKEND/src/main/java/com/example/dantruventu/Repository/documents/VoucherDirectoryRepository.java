package com.example.dantruventu.Repository.documents;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

@Repository
@RequiredArgsConstructor
public class VoucherDirectoryRepository {
  private static final TypeReference<List<Reference>> REFERENCES = new TypeReference<>() {};
  private static final ZoneOffset VIETNAM_OFFSET = ZoneOffset.ofHours(7);
  private final JdbcTemplate jdbc;
  private final ObjectMapper mapper;

  public record Reference(String code, String detail, Source source) {}

  public record Source(String kind, Long id) {}

  public record Voucher(
      String code,
      String group,
      String type,
      String typeLabel,
      String party,
      String partyNote,
      String date,
      String issuedAt,
      String creator,
      BigDecimal amount,
      String status,
      String tone,
      String printIssue,
      List<Reference> references) {}

  public List<Voucher> samples() {
    return jdbc.query(
        """
        SELECT code, group_code, type_code, type_label, party, party_note, issued_at, creator,
               amount, status_label, status_tone, print_issue, references_payload
        FROM rv_voucher_directory_sample
        ORDER BY issued_at DESC, code
        """,
        (row, index) -> {
          var time = row.getObject("issued_at", LocalDateTime.class);
          return new Voucher(
              row.getString("code"),
              row.getString("group_code"),
              row.getString("type_code"),
              row.getString("type_label"),
              row.getString("party"),
              row.getString("party_note"),
              time.toLocalDate().toString(),
              time.atOffset(VIETNAM_OFFSET).toString(),
              row.getString("creator"),
              row.getBigDecimal("amount"),
              row.getString("status_label"),
              row.getString("status_tone"),
              row.getString("print_issue"),
              mapper.readValue(row.getString("references_payload"), REFERENCES));
        });
  }
}
