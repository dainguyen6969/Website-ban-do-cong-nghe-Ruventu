package com.example.dantruventu.Services.documents;

import com.example.dantruventu.Entity.NguoiDung;
import com.example.dantruventu.Error.AppException;
import com.example.dantruventu.Error.ErrorCode;
import com.example.dantruventu.Repository.documents.InvoiceAdjustmentRepository;
import com.example.dantruventu.Repository.documents.InvoiceReadRepository;
import com.example.dantruventu.Repository.documents.InvoiceReadRepository.BillingInfo;
import com.example.dantruventu.Services.AdminRoleService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

@Service
@RequiredArgsConstructor
public class InvoiceAdjustmentService {
  public enum Type {
    SUA_THONG_TIN,
    TANG_GIA_TRI,
    GIAM_GIA_TRI,
    DIEU_CHINH_VAT,
    MIEN_GIAM
  }

  public enum Mode {
    DRAFT,
    SUBMIT,
    DIRECT
  }

  public enum Action {
    SAVE,
    SUBMIT,
    APPROVE,
    REQUEST_CHANGES,
    REJECT,
    APPLY,
    CANCEL
  }

  public enum Status {
    BAN_NHAP,
    CHO_PHE_DUYET,
    YEU_CAU_BO_SUNG,
    DA_PHE_DUYET,
    DA_AP_DUNG,
    TU_CHOI,
    HUY_YEU_CAU
  }

  public record Line(Long lineId, @Size(max = 255) String description, BigDecimal amount) {}

  public record Command(
      Type type,
      @Size(max = 200) String buyerName,
      @Size(max = 200) String companyName,
      @Size(max = 40) String taxId,
      @Size(max = 255) String address,
      @Email @Size(max = 254) String email,
      @Size(max = 1000) String reason,
      @Size(max = 1000) String basis,
      @Size(max = 10) List<@Size(max = 512) String> attachments,
      Boolean confirmed,
      @Size(max = 100) List<@Valid Line> lines,
      Mode mode,
      Action action,
      Long revision,
      @Size(max = 1000) String note) {}

  private static final List<String> INFO =
      List.of("buyer_name", "company_name", "tax_id", "address", "email");
  private static final Pattern UUID_TEXT =
      Pattern.compile("[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}", Pattern.CASE_INSENSITIVE);
  private static final TypeReference<List<Line>> LINES = new TypeReference<>() {};
  private static final TypeReference<List<String>> ATTACHMENTS = new TypeReference<>() {};
  private final AdminRoleService roles;
  private final InvoiceReadRepository invoices;
  private final InvoiceAdjustmentRepository requests;
  private final ObjectMapper mapper;

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public List<Map<String, Object>> list(Object actor, String kind, long invoiceId) {
    requireScope(actor, kind, invoiceId, "xem");
    requireInvoice(kind, invoiceId);
    return requests.list(kind, invoiceId).stream().map(row -> display(row, actor)).toList();
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Map<String, Object> find(Object actor, long id) {
    requireModule(actor, "xem");
    var row = requireRequest(id);
    requireScope(actor, text(row, "kind"), id(row, "invoice_id"), "xem");
    return display(row, actor);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Map<String, Object> create(
      Object actor, String kind, long invoiceId, String key, Command command) {
    requireScope(actor, kind, invoiceId, "sua");
    long author = actorId(actor);
    if (command.mode() == null || command.type() == null)
      throw invalid("Chọn loại và cách lưu điều chỉnh.");
    if (command.mode() == Mode.DIRECT && !roles.isSystemAdmin(actor)) throw forbidden();
    if (key != null && !UUID_TEXT.matcher(key).matches()) throw invalid("Mã yêu cầu không hợp lệ.");
    lockInvoice(kind, invoiceId);
    String hash = key == null ? null : hash(command);
    var replay = key == null ? null : requests.byKey(kind, invoiceId, key);
    if (replay != null) {
      if (id(replay, "author_id") != author || !hash.equals(replay.get("request_hash")))
        throw conflict();
      return display(replay, actor);
    }
    var invoice = requireInvoice(kind, invoiceId);
    if (command.revision() != null && command.revision() != id(invoice, "applied_adjustment_count"))
      throw conflict();
    var row = new HashMap<String, Object>();
    row.put("kind", kind);
    row.put("invoice_id", invoiceId);
    row.put("invoice_code", invoice.get("code"));
    row.put("source_id", invoice.get("source_id"));
    row.put("source_code", invoice.get("source_code"));
    row.put("author_id", author);
    row.put("created_at", now());
    row.put("approver_id", null);
    row.put("applied_by", null);
    row.put("applied_at", null);
    row.put("billing_revision", null);
    row.put("note", null);
    row.put("request_key", key);
    row.put("request_hash", hash);
    saveFields(row, command, kind, invoiceId);
    Status status =
        switch (command.mode()) {
          case DRAFT -> Status.BAN_NHAP;
          case SUBMIT -> Status.CHO_PHE_DUYET;
          case DIRECT -> Status.DA_AP_DUNG;
        };
    snapshot(row, invoice, status != Status.BAN_NHAP);
    row.put("status", status.name());
    if (status == Status.DA_AP_DUNG) apply(row, invoiceId, author, true);
    return display(requireRequest(requests.insert(row)), actor);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Map<String, Object> change(Object actor, long id, Command command) {
    requireModule(actor, "sua");
    long user = actorId(actor);
    if (command.action() == null || command.revision() == null || command.revision() <= 0)
      throw invalid("Yêu cầu phải có thao tác và phiên bản.");
    var reference = requireRequest(id);
    String kind = text(reference, "kind");
    long invoiceId = id(reference, "invoice_id");
    requireScope(actor, kind, invoiceId, "sua");
    lockInvoice(kind, invoiceId);
    var row = requests.lockRequest(id);
    if (row == null) throw notFound();
    boolean admin = roles.isSystemAdmin(actor);
    if (!admin && (id(row, "author_id") != user || reviewAction(command.action())))
      throw forbidden();
    if (id(row, "revision") != command.revision()) throw conflict();
    Status status = transition(status(row), command.action());
    String note = clean(command.note());
    switch (command.action()) {
      case SAVE, SUBMIT -> {
        if (command.type() != null) saveFields(row, command, kind, invoiceId);
        snapshot(row, requireInvoice(kind, invoiceId), command.action() == Action.SUBMIT);
      }
      case APPROVE, REQUEST_CHANGES, REJECT -> {
        if (command.action() != Action.APPROVE && note == null)
          throw invalid("Nhập lý do trước khi lưu quyết định.");
        row.put("approver_id", user);
      }
      case APPLY -> {
        var invoice = requireInvoice(kind, invoiceId);
        if (id(invoice, "applied_adjustment_count") != id(row, "base_applied_count")
            || !sameMoney(amount(invoice, "effective_amount"), amount(row, "before_amount"))) {
          throw conflict();
        }
        snapshot(row, invoice, true);
        apply(row, invoiceId, user, false);
      }
      case CANCEL -> {}
    }
    if (note != null) row.put("note", note);
    row.put("status", status.name());
    if (!requests.update(row)) throw conflict();
    return display(requireRequest(id), actor);
  }

  // Current line amounts are additional to the original source values returned by the detail API.
  public List<Map<String, Object>> currentLines(String kind, long invoiceId) {
    var lines = invoices.lines(kind, invoiceId);
    var balances = lineBalances(kind, invoiceId, lines);
    return lines.stream()
        .map(
            line -> {
              var current = new LinkedHashMap<>(line);
              current.put("effective_amount", balances.get(id(line, "id")));
              return (Map<String, Object>) current;
            })
        .toList();
  }

  private Map<Long, BigDecimal> lineBalances(
      String kind, long invoiceId, List<Map<String, Object>> lines) {
    var balances = new HashMap<Long, BigDecimal>();
    for (var line : lines) {
      var base = amount(line, "net");
      if (base == null) base = amount(line, "amount");
      if (base != null) balances.put(id(line, "id"), base);
    }
    for (var applied : requests.appliedLinePayloads(kind, invoiceId)) {
      Type type = Type.valueOf(text(applied, "type"));
      for (var line : lines(applied)) {
        if (line.lineId() != null)
          balances.computeIfPresent(
              line.lineId(), (key, value) -> value.add(signed(type, line.amount())));
      }
    }
    return balances;
  }

  private void saveFields(Map<String, Object> row, Command command, String kind, long id) {
    if (kind.equals("WARRANTY") && command.type() != Type.SUA_THONG_TIN)
      throw invalid("Chỉ được điều chỉnh thông tin trên hóa đơn bảo hành tại đây.");
    var attachments = command.attachments() == null ? List.<String>of() : command.attachments();
    String prefix = "/api/v1/admin/invoice-adjustment-files/" + kind + "/" + id + "/";
    if (attachments.stream()
        .anyMatch(
            url ->
                url == null
                    || !url.startsWith(prefix)
                    || !UUID_TEXT.matcher(url.substring(prefix.length())).matches())) {
      throw invalid("Tệp đính kèm không thuộc hóa đơn này.");
    }
    var files = attachments.stream().map(url -> url.substring(prefix.length())).distinct().toList();
    if (!files.isEmpty() && requests.attachmentCount(kind, id, files) != files.size())
      throw invalid("Tệp đính kèm không tồn tại hoặc không thuộc hóa đơn này.");
    var lines = command.lines() == null ? List.<Line>of() : command.lines();
    if (lines.stream().anyMatch(Objects::isNull)) throw invalid("Dòng điều chỉnh không hợp lệ.");
    row.put("type", command.type().name());
    row.put("buyer_name", clean(command.buyerName()));
    row.put("company_name", clean(command.companyName()));
    row.put("tax_id", clean(command.taxId()));
    row.put("address", clean(command.address()));
    row.put("email", clean(command.email()));
    row.put("reason", clean(command.reason()));
    row.put("basis", clean(command.basis()));
    row.put("confirmed", Boolean.TRUE.equals(command.confirmed()));
    row.put("lines_payload", mapper.writeValueAsString(lines));
    row.put("attachments_payload", mapper.writeValueAsString(attachments));
  }

  private void snapshot(Map<String, Object> row, Map<String, Object> invoice, boolean validate) {
    String kind = text(row, "kind");
    long invoiceId = id(row, "invoice_id");
    Type type = Type.valueOf(text(row, "type"));
    BigDecimal before = amount(invoice, "effective_amount");
    row.put("base_applied_count", id(invoice, "applied_adjustment_count"));
    row.put("before_amount", before);
    row.put("after_amount", before);
    row.put("amount_change", BigDecimal.ZERO);
    for (String field : INFO) row.put("before_" + field, invoice.get(field));
    if (!validate) return;
    if (!List.of("HIEU_LUC", "DA_GHI_NHAN").contains(invoice.get("effectiveness")))
      throw invalid("Hóa đơn không còn hiệu lực để điều chỉnh.");
    if (row.get("reason") == null || !confirmed(row))
      throw invalid("Cần nhập lý do và xác nhận điều chỉnh.");
    if (type == Type.SUA_THONG_TIN) {
      if (row.get("buyer_name") == null) throw invalid("Nhập tên người mua hoặc đơn vị.");
      if (INFO.stream()
          .allMatch(field -> Objects.equals(row.get(field), row.get("before_" + field))))
        throw invalid("Nhập thông tin thay đổi.");
      return;
    }
    var balances = lineBalances(kind, invoiceId, invoices.lines(kind, invoiceId));
    BigDecimal change = moneyChange(type, lines(row), before, balances);
    row.put("amount_change", change);
    row.put("after_amount", before.add(change));
  }

  private void apply(Map<String, Object> row, long invoiceId, long user, boolean direct) {
    row.put("applied_at", now());
    row.put("applied_by", user);
    if (direct) row.put("approver_id", user);
    if ("SALE".equals(row.get("kind")) && Type.SUA_THONG_TIN.name().equals(row.get("type"))) {
      var previous = invoices.billing(invoiceId);
      long next = previous == null ? 1 : previous.revision() + 1;
      invoices.appendBilling(
          invoiceId,
          next,
          UUID.randomUUID().toString(),
          user,
          billing(row, "before_"),
          billing(row, ""),
          text(row, "reason"));
      row.put("billing_revision", next);
    }
  }

  static BigDecimal moneyChange(
      Type type, List<Line> lines, BigDecimal invoice, Map<Long, BigDecimal> balances) {
    if (invoice == null || invoice.signum() < 0 || lines.isEmpty())
      throw invalid("Hóa đơn và dòng điều chỉnh phải có số tiền hợp lệ.");
    var seen = new HashSet<Long>();
    var total = BigDecimal.ZERO.setScale(2);
    for (var line : lines) {
      var amount = line.amount();
      if (amount == null
          || amount.signum() == 0
          || !fitsMoney(amount)
          || (type != Type.DIEU_CHINH_VAT && amount.signum() < 0))
        throw invalid("Số tiền điều chỉnh của từng dòng không hợp lệ.");
      BigDecimal change = signed(type, amount);
      if (line.lineId() == null) {
        if (clean(line.description()) == null)
          throw invalid("Nhập diễn giải cho dòng điều chỉnh chung.");
      } else {
        var balance = balances.get(line.lineId());
        if (!seen.add(line.lineId())
            || balance == null
            || !fitsMoney(balance.add(change))
            || balance.add(change).signum() < 0)
          throw invalid("Dòng điều chỉnh trùng, không thuộc hóa đơn hoặc vượt giá trị còn lại.");
      }
      total = total.add(change);
    }
    if (total.signum() == 0
        || !fitsMoney(total)
        || !fitsMoney(invoice.add(total))
        || invoice.add(total).signum() < 0)
      throw invalid("Tổng điều chỉnh không hợp lệ hoặc vượt giá trị hóa đơn.");
    return total;
  }

  private static boolean fitsMoney(BigDecimal value) {
    var normalized = value.stripTrailingZeros();
    return normalized.scale() <= 2 && normalized.precision() - normalized.scale() <= 17;
  }

  private static BigDecimal signed(Type type, BigDecimal amount) {
    return (type == Type.GIAM_GIA_TRI || type == Type.MIEN_GIAM ? amount.negate() : amount)
        .setScale(2);
  }

  static Status transition(Status current, Action action) {
    Status next =
        switch (action) {
          case SAVE -> editable(current) ? current : null;
          case SUBMIT -> editable(current) ? Status.CHO_PHE_DUYET : null;
          case APPROVE -> current == Status.CHO_PHE_DUYET ? Status.DA_PHE_DUYET : null;
          case REQUEST_CHANGES -> current == Status.CHO_PHE_DUYET ? Status.YEU_CAU_BO_SUNG : null;
          case REJECT -> current == Status.CHO_PHE_DUYET ? Status.TU_CHOI : null;
          case APPLY -> current == Status.DA_PHE_DUYET ? Status.DA_AP_DUNG : null;
          case CANCEL -> cancellable(current) ? Status.HUY_YEU_CAU : null;
        };
    if (next == null) throw conflict();
    return next;
  }

  private static boolean editable(Status status) {
    return status == Status.BAN_NHAP || status == Status.YEU_CAU_BO_SUNG;
  }

  private static boolean cancellable(Status status) {
    return editable(status) || status == Status.CHO_PHE_DUYET || status == Status.DA_PHE_DUYET;
  }

  private static boolean reviewAction(Action action) {
    return action == Action.APPROVE
        || action == Action.REQUEST_CHANGES
        || action == Action.REJECT
        || action == Action.APPLY;
  }

  private Map<String, Object> display(Map<String, Object> row, Object actor) {
    var result = new LinkedHashMap<>(row);
    result.put("lines", lines(row));
    result.put("attachments", mapper.readValue(text(row, "attachments_payload"), ATTACHMENTS));
    result.put("confirmed", confirmed(row));
    for (String field :
        List.of(
            "lines_payload",
            "attachments_payload",
            "request_key",
            "request_hash",
            "base_applied_count",
            "billing_revision")) result.remove(field);
    boolean writer = roles.hasModuleAction(actor, "hoa_don", "sua");
    boolean admin = writer && roles.isSystemAdmin(actor);
    boolean owner =
        actor instanceof NguoiDung user && Objects.equals(user.getId(), id(row, "author_id"));
    result.put("is_request", true);
    result.put("can_review", admin);
    result.put("can_edit", writer && (admin || owner) && editable(status(row)));
    result.put("can_cancel", writer && (admin || owner) && cancellable(status(row)));
    return result;
  }

  private List<Line> lines(Map<String, Object> row) {
    return mapper.readValue(text(row, "lines_payload"), LINES);
  }

  private Map<String, Object> requireRequest(long id) {
    if (id <= 0) throw invalid("Mã yêu cầu không hợp lệ.");
    var row = requests.find(id);
    if (row == null) throw notFound();
    return row;
  }

  private Map<String, Object> requireInvoice(String kind, long id) {
    var invoice = invoices.find(kind, id);
    if (invoice == null) throw notFound();
    return invoice;
  }

  private void lockInvoice(String kind, long id) {
    if (!requests.lockInvoice(kind, id)) throw notFound();
  }

  private void requireScope(Object actor, String kind, long id, String action) {
    requireModule(actor, action);
    if (id <= 0) throw invalid("Mã hóa đơn không hợp lệ.");
    String source =
        switch (kind) {
          case "SALE" -> "don_hang";
          case "WARRANTY" -> "bao_hanh";
          case "SUPPLIER" -> "nhap_hang";
          default -> throw invalid("Loại hóa đơn không hợp lệ.");
        };
    if (!roles.hasModuleAction(actor, source, "xem")) throw forbidden();
  }

  private void requireModule(Object actor, String action) {
    if (!roles.hasModuleAction(actor, "hoa_don", action)) throw forbidden();
  }

  private static long actorId(Object actor) {
    if (!(actor instanceof NguoiDung user) || user.getId() == null) throw forbidden();
    return user.getId();
  }

  private String hash(Command command) {
    try {
      return HexFormat.of()
          .formatHex(
              MessageDigest.getInstance("SHA-256").digest(mapper.writeValueAsBytes(command)));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  private static BillingInfo billing(Map<String, Object> row, String prefix) {
    return new BillingInfo(
        text(row, prefix + "buyer_name"),
        text(row, prefix + "tax_id"),
        text(row, prefix + "address"),
        text(row, prefix + "email"));
  }

  private static LocalDateTime now() {
    return LocalDateTime.now(ZoneId.of("Asia/Ho_Chi_Minh"));
  }

  private static Status status(Map<String, Object> row) {
    return Status.valueOf(text(row, "status"));
  }

  private static long id(Map<String, Object> row, String key) {
    return ((Number) row.get(key)).longValue();
  }

  private static String text(Map<String, Object> row, String key) {
    return (String) row.get(key);
  }

  private static BigDecimal amount(Map<String, Object> row, String key) {
    return (BigDecimal) row.get(key);
  }

  private static boolean sameMoney(BigDecimal first, BigDecimal second) {
    return first == null ? second == null : second != null && first.compareTo(second) == 0;
  }

  private static boolean confirmed(Map<String, Object> row) {
    Object value = row.get("confirmed");
    return Boolean.TRUE.equals(value) || (value instanceof Number flag && flag.intValue() == 1);
  }

  private static String clean(String value) {
    return value == null || value.isBlank() ? null : value.strip();
  }

  private static AppException invalid(String message) {
    return new AppException(ErrorCode.INVALID_DATA, message);
  }

  private static AppException conflict() {
    return new AppException(
        ErrorCode.CONFLICT, "Yêu cầu hoặc hóa đơn đã thay đổi. Vui lòng tải lại và đối chiếu.");
  }

  private static AppException forbidden() {
    return new AppException(ErrorCode.FORBIDDEN);
  }

  private static AppException notFound() {
    return new AppException(ErrorCode.NOT_FOUND, "Không tìm thấy hóa đơn hoặc yêu cầu điều chỉnh.");
  }
}
