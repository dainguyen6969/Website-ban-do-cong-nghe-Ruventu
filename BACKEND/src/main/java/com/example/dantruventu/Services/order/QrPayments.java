package com.example.dantruventu.Services.order;

import static com.example.dantruventu.Services.order.sales.SalesSupport.conflict;
import static com.example.dantruventu.Services.order.sales.SalesSupport.inputMoney;
import static com.example.dantruventu.Services.order.sales.SalesSupport.invalid;
import static com.example.dantruventu.Services.order.sales.SalesSupport.notFound;

import com.example.dantruventu.Entity.NguoiDung;
import com.example.dantruventu.Enum.TrangThaiCoBanEnum;
import com.example.dantruventu.Error.AppException;
import com.example.dantruventu.Error.ErrorCode;
import com.example.dantruventu.Repository.NguoiDungRepository;
import com.example.dantruventu.Services.order.sales.SalesContext;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.util.UriComponentsBuilder;
import tools.jackson.databind.JsonNode;

@Service
@RequiredArgsConstructor
public class QrPayments {

  private static final String WAIT = "CHO_CHUYEN_KHOAN";
  private static final String PAID = "DA_GHI_NHAN";
  private static final String REVIEW = "CAN_DOI_SOAT";

  private static final Pattern CODE =
      Pattern.compile("(?i)(?<![a-z0-9])RVT[0-9a-f]{16}(?![a-z0-9])");

  private final JdbcTemplate jdbc;
  private final PlatformTransactionManager transactions;
  private final AdminOrderService orders;
  private final SalesContext context;
  private final NguoiDungRepository users;

  @Value("${SEPAY_ACCOUNT:}")
  private String account;

  @Value("${SEPAY_BANK:}")
  private String bank;

  @Value("${SEPAY_WEBHOOK_KEY:}")
  private String secret;

  public record View(String token, String code, BigDecimal amount, String qrUrl, String status) {}

  private void requireReady() {
    if (!account.matches("[0-9]+") || !bank.matches("[A-Za-z0-9]+") || secret.length() < 32) {
      throw conflict("Cửa hàng chưa cấu hình thanh toán QR");
    }
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public View create(Long orderId, BigDecimal requested) {
    requireReady();
    NguoiDung actor = context.actor();
    var terms = orders.waitingQrTerms(orderId, requested);

    var previous =
        one(
            """
          SELECT token, code, amount, status FROM rv_payment_qr
          WHERE order_id = ? AND received_before = ?
          """,
            orderId,
            terms.received());
    if (previous != null) {
      if (requested != null && requested.compareTo((BigDecimal) previous.get("amount")) != 0) {
        throw conflict("Đã cấp một QR cho lượt thu này với số tiền khác");
      }
      return view(previous);
    }

    String token = UUID.randomUUID().toString();
    String code =
        "RVT"
            + UUID.randomUUID()
                .toString()
                .replace("-", "")
                .substring(0, 16)
                .toUpperCase(Locale.ROOT);

    jdbc.update(
        """
          INSERT INTO rv_payment_qr
            (token, code, order_id, actor_id, amount, order_total, received_before, status)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          """,
        token,
        code,
        orderId,
        actor.getId(),
        terms.amount(),
        terms.total(),
        terms.received(),
        WAIT);

    return status(orderId, UUID.fromString(token));
  }

  public View status(Long orderId, UUID token) {
    var row =
        one(
            """
          SELECT token, code, amount, status FROM rv_payment_qr
          WHERE order_id = ? AND token = ?
          """,
            orderId,
            token.toString());

    if (row == null) throw notFound("Không tìm thấy lượt QR");
    return view(row);
  }

  public void receive(String authorization, JsonNode body) {
    requireReady();
    if (authorization == null
        || !MessageDigest.isEqual(
            ("Apikey " + secret).getBytes(StandardCharsets.UTF_8),
            authorization.getBytes(StandardCharsets.UTF_8))) {
      throw new AppException(ErrorCode.UNAUTHORIZED);
    }

    if (!"in".equals(body.path("transferType").asText())
        || !account.equals(body.path("accountNumber").asText())) {
      return;
    }

    var codes = new HashSet<String>();
    CODE.matcher(body.path("code").asText("") + " " + body.path("content").asText(""))
        .results()
        .forEach(match -> codes.add(match.group().toUpperCase(Locale.ROOT)));
    if (codes.size() != 1) return;

    var id = body.path("id");
    var transfer = body.path("transferAmount");
    if (!id.isIntegralNumber()
        || !id.canConvertToLong()
        || id.longValue() <= 0
        || !transfer.isNumber()) {
      throw invalid("Dữ liệu giao dịch SePay không hợp lệ");
    }
    BigDecimal amount = inputMoney(transfer.decimalValue());
    if (amount.signum() <= 0) throw invalid("Số tiền nhận phải lớn hơn 0");

    OffsetDateTime at;
    try {
      at =
          LocalDateTime.parse(
                  body.path("transactionDate").asText(),
                  DateTimeFormatter.ofPattern("uuuu-MM-dd HH:mm:ss"))
              .atZone(ZoneId.of("Asia/Ho_Chi_Minh"))
              .toOffsetDateTime();
    } catch (java.time.format.DateTimeParseException error) {
      throw invalid("Ngày giao dịch SePay không hợp lệ");
    }

    String code = codes.iterator().next();
    var tx = new TransactionTemplate(transactions);
    tx.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);

    try {
      tx.executeWithoutResult(s -> apply(code, id.longValue(), amount, at, null));
    } catch (AppException error) {
      if (!error.getErrorCode().getStatus().is4xxClientError()) throw error;
      tx.executeWithoutResult(s -> apply(code, id.longValue(), amount, at, error.getMessage()));
    }
  }

  private void apply(String code, long id, BigDecimal amount, OffsetDateTime at, String error) {
    var row = one("SELECT * FROM rv_payment_qr WHERE code = ? FOR UPDATE", code);
    if (row == null) return;

    jdbc.update(
        """
          INSERT INTO rv_payment_qr_event (sepay_id, code, amount, result)
          VALUES (?, ?, ?, 'NEW')
          ON DUPLICATE KEY UPDATE sepay_id = sepay_id
          """,
        id,
        code,
        amount);

    var event =
        one("SELECT code, result FROM rv_payment_qr_event WHERE sepay_id = ? FOR UPDATE", id);
    if (!code.equals(event.get("code")) || !"NEW".equals(event.get("result"))) return;

    boolean pending = WAIT.equals(row.get("status"));
    String result = REVIEW;
    String note = error;

    if (note == null && !pending) note = "Lượt QR đã xử lý";
    if (note == null && amount.compareTo((BigDecimal) row.get("amount")) != 0) {
      note = "Số tiền nhận khác số tiền trên QR";
    }

    if (note == null) {
      var actor =
          users
              .findByIdWithVaiTro(((Number) row.get("actor_id")).longValue())
              .filter(user -> user.getTrangThai() == TrangThaiCoBanEnum.HOAT_DONG)
              .orElseThrow(() -> conflict("Nhân viên lập QR không còn hoạt động"));

      orders.confirmWaitingQr(
          ((Number) row.get("order_id")).longValue(),
          (BigDecimal) row.get("order_total"),
          (BigDecimal) row.get("received_before"),
          amount,
          at,
          "SEPAY-" + id,
          actor);
      result = PAID;
    }

    if (pending) {
      jdbc.update("UPDATE rv_payment_qr SET status = ? WHERE code = ?", result, code);
    }
    jdbc.update(
        "UPDATE rv_payment_qr_event SET result = ?, note = ? WHERE sepay_id = ?",
        result,
        note == null ? null : note.substring(0, Math.min(note.length(), 255)),
        id);
  }

  private Map<String, Object> one(String sql, Object... values) {
    return jdbc.queryForList(sql, values).stream().findFirst().orElse(null);
  }

  private View view(Map<String, Object> row) {
    String code = (String) row.get("code");
    BigDecimal amount = (BigDecimal) row.get("amount");
    String url =
        UriComponentsBuilder.fromUriString("https://vietqr.app/img")
            .queryParam("acc", account)
            .queryParam("bank", bank)
            .queryParam("amount", amount.toPlainString())
            .queryParam("des", code)
            .build()
            .toUriString();

    return new View((String) row.get("token"), code, amount, url, (String) row.get("status"));
  }
}
