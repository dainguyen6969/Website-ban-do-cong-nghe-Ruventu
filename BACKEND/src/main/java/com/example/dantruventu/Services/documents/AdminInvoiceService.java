package com.example.dantruventu.Services.documents;

import com.example.dantruventu.Entity.NguoiDung;
import com.example.dantruventu.Error.AppException;
import com.example.dantruventu.Error.ErrorCode;
import com.example.dantruventu.Repository.documents.InvoiceReadRepository;
import com.example.dantruventu.Repository.documents.InvoiceReadRepository.Billing;
import com.example.dantruventu.Repository.documents.InvoiceReadRepository.BillingInfo;
import com.example.dantruventu.Repository.documents.InvoiceReadRepository.HistoryFilter;
import com.example.dantruventu.Repository.documents.InvoiceReadRepository.Page;
import com.example.dantruventu.Repository.documents.InvoiceReadRepository.Query;
import com.example.dantruventu.Services.AdminRoleService;
import com.example.dantruventu.Services.printing.AdminPrintService;
import com.example.dantruventu.Services.printing.AdminPrintService.Kind;
import com.example.dantruventu.Services.printing.PrintDocument;
import com.example.dantruventu.Services.printing.PrintDocument.Section;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import lombok.RequiredArgsConstructor;
import org.apache.pdfbox.io.RandomAccessReadBuffer;
import org.apache.pdfbox.multipdf.PDFMergerUtility;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class AdminInvoiceService {
  private static final String MODULE = "hoa_don";
  private static final int MAX_EXPORT = 20;
  private final AdminRoleService roles;
  private final InvoiceReadRepository invoices;
  private final AdminPrintService printing;
  private final InvoiceAdjustmentService adjustments;

  public record Detail(
      Map<String, Object> invoice,
      List<Map<String, Object>> references,
      List<Map<String, Object>> lines,
      List<Map<String, Object>> transactions,
      List<Map<String, Object>> adjustments,
      boolean canPrint,
      boolean canViewCashbook,
      boolean canEditBilling,
      BillingView billing) {}

  public record BillingView(long revision, BillingInfo info) {}

  public record BillingCommand(
      @Min(0) long revision,
      @NotBlank @Size(max = 200) String buyerName,
      @Size(max = 40) String taxId,
      @Size(max = 255) String address,
      @Email @Size(max = 254) String email,
      @NotBlank @Size(max = 1000) String reason,
      boolean confirmed) {}

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Page list(
      Object actor,
      Query query,
      String creator,
      String adjustment,
      HistoryFilter filters,
      boolean history) {
    require(actor, "xem");
    validate(query);
    if (!List.of("", "YES", "NO").contains(adjustment)) throw invalid();
    var kinds = allowedKinds(actor);
    if (history) {
      if (filters.invoiceType().length() > 40) throw invalid();
      if (!filters.status().isEmpty()) {
        try {
          InvoiceAdjustmentService.Status.valueOf(filters.status());
        } catch (IllegalArgumentException e) {
          throw invalid();
        }
      }
      return invoices.history(kinds, query, adjustmentAction(query.type()), filters);
    }
    return invoices.list(kinds, query, creator, adjustment);
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Detail detail(Object actor, String kind, long id) {
    require(actor, "xem");
    var invoice = requireInvoice(actor, kind, id);
    boolean supplier = "SUPPLIER".equals(kind);
    boolean sale = "SALE".equals(kind);
    var billing = sale ? billingView(id, invoice) : null;
    boolean cashbook = roles.hasModuleAction(actor, "so_quy", "xem");
    return new Detail(
        invoice,
        supplier ? invoices.references(id) : List.of(),
        adjustments.currentLines(kind, id),
        cashbook && !supplier ? invoices.transactions(kind, id) : List.of(),
        invoices.adjustments(kind, id),
        sale && roles.hasModuleAction(actor, MODULE, "in"),
        cashbook,
        sale && roles.hasModuleAction(actor, MODULE, "sua"),
        billing);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public long updateBilling(Object actor, long id, String key, BillingCommand command) {
    require(actor, "sua");
    if (!(actor instanceof NguoiDung user)
        || user.getId() == null
        || !roles.hasModuleAction(actor, "don_hang", "xem")) {
      throw new AppException(ErrorCode.FORBIDDEN);
    }
    if (id <= 0
        || command == null
        || !command.confirmed()
        || command.revision() < 0
        || command.buyerName() == null
        || command.buyerName().isBlank()
        || command.reason() == null
        || command.reason().isBlank()) throw invalid();
    String requestKey;
    try {
      requestKey = UUID.fromString(key).toString();
      if (!requestKey.equalsIgnoreCase(key)) throw invalid();
    } catch (IllegalArgumentException | NullPointerException e) {
      throw invalid();
    }
    if (!invoices.lockCompletedSale(id))
      throw new AppException(ErrorCode.NOT_FOUND, "Không tìm thấy hóa đơn.");
    var proposed =
        new BillingInfo(
            clean(command.buyerName()),
            clean(command.taxId()),
            clean(command.address()),
            clean(command.email()));
    String reason = clean(command.reason());
    var replay = invoices.billingByRequest(id, requestKey);
    if (replay != null) {
      if (Objects.equals(replay.actorId(), user.getId())
          && replay.revision() - 1 == command.revision()
          && replay.info().equals(proposed)
          && replay.reason().equals(reason)) return replay.revision();
      throw new AppException(ErrorCode.INVOICE_BILLING_CONFLICT);
    }

    var record = invoices.find("SALE", id);
    var current = billingView(id, record);
    if (current.revision() != command.revision())
      throw new AppException(ErrorCode.INVOICE_BILLING_CONFLICT);
    if (current.info().equals(proposed))
      throw new AppException(ErrorCode.INVALID_DATA, "Nhập thông tin thay đổi.");
    long next = current.revision() + 1;
    invoices.appendBilling(id, next, requestKey, user.getId(), current.info(), proposed, reason);
    return next;
  }

  private BillingView billingView(long id, Map<String, Object> invoice) {
    Billing billing = invoices.billing(id);
    return billing == null
        ? new BillingView(0, new BillingInfo((String) invoice.get("party"), null, null, null))
        : new BillingView(billing.revision(), billing.info());
  }

  private static String clean(String value) {
    return value == null || value.isBlank() ? null : value.strip();
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public byte[] pdf(Object actor, long orderId) {
    require(actor, "in");
    requireInvoice(actor, "SALE", orderId);
    return renderSale(orderId);
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public byte[] adjustmentPdf(Object actor, String kind, long invoiceId, String eventCode) {
    require(actor, "xem");
    require(actor, "in");
    var invoice = requireInvoice(actor, kind, invoiceId);
    var event =
        invoices.adjustments(kind, invoiceId).stream()
            .filter(
                row ->
                    eventCode.equals(row.get("event_code"))
                        && "DA_AP_DUNG".equals(row.get("status")))
            .findFirst()
            .orElseThrow(
                () -> new AppException(ErrorCode.NOT_FOUND, "Không có điều chỉnh đã áp dụng."));
    var rows = new ArrayList<List<String>>();
    rows.add(List.of("Hóa đơn gốc", String.valueOf(invoice.get("code"))));
    for (var field :
        List.of(
            List.of("source_code", "Tham chiếu"), List.of("event_date", "Thời điểm lập"),
            List.of("author", "Người lập"), List.of("approver", "Người duyệt"),
            List.of("reason", "Lý do"), List.of("basis", "Căn cứ"),
            List.of("before_amount", "Giá trị trước (đ)"),
                List.of("after_amount", "Giá trị sau (đ)"),
            List.of("amount_change", "Chênh lệch (đ)"),
                List.of("before_buyer_name", "Tên người mua trước"),
            List.of("buyer_name", "Tên người mua sau"), List.of("tax_id", "Mã số thuế"),
            List.of("address", "Địa chỉ"), List.of("email", "Email"))) {
      var value = event.get(field.getFirst());
      if (value != null && !value.toString().isBlank())
        rows.add(List.of(field.getLast(), value.toString()));
    }
    return printing.renderAdjustment(
        new PrintDocument(
            "BIÊN BẢN ĐIỀU CHỈNH HÓA ĐƠN NỘI BỘ",
            eventCode,
            List.of(new Section("ĐIỀU CHỈNH ĐÃ ÁP DỤNG", List.of("Nội dung", "Thông tin"), rows)),
            List.of(),
            List.of("Người lập", "Người duyệt"),
            false));
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public byte[] export(Object actor, String format, List<Long> ids) {
    require(actor, "in");
    if (!("pdf".equals(format) || "zip".equals(format))
        || ids == null
        || ids.isEmpty()
        || ids.size() > MAX_EXPORT
        || ids.stream().anyMatch(id -> id == null || id <= 0)) throw invalid();

    var uniqueIds = new ArrayList<>(new LinkedHashSet<>(ids));
    for (Long id : uniqueIds) requireInvoice(actor, "SALE", id);
    try (var output = new ByteArrayOutputStream()) {
      if ("zip".equals(format)) {
        try (var zip = new ZipOutputStream(output)) {
          for (Long id : uniqueIds) {
            zip.putNextEntry(new ZipEntry("hoa-don-ban-hang-" + id + ".pdf"));
            zip.write(renderSale(id));
            zip.closeEntry();
          }
        }
      } else {
        var merger = new PDFMergerUtility();
        var sources = new ArrayList<RandomAccessReadBuffer>();
        try {
          for (Long id : uniqueIds) {
            var source = new RandomAccessReadBuffer(renderSale(id));
            sources.add(source);
            merger.addSource(source);
          }
          merger.setDestinationStream(output);
          merger.mergeDocuments(null);
        } finally {
          for (var source : sources) source.close();
        }
      }
      return output.toByteArray();
    } catch (IOException e) {
      throw new AppException(ErrorCode.PRINT_SALES_INVOICE_PDF_FAILED);
    }
  }

  private byte[] renderSale(long id) {
    Billing billing = invoices.billing(id);
    var invoice = invoices.find("SALE", id);
    var rows = new ArrayList<List<String>>();
    if (billing != null) {
      var info = billing.info();
      rows.add(List.of("Người mua / đơn vị", optional(info.buyerName())));
      if (invoice.get("company_name") instanceof String company)
        rows.add(List.of("Tên đơn vị", company));
      rows.add(List.of("Mã số thuế", optional(info.taxId())));
      rows.add(List.of("Địa chỉ hóa đơn", optional(info.address())));
      rows.add(List.of("Email hóa đơn", optional(info.email())));
      rows.add(List.of("Phiên bản thông tin", String.valueOf(billing.revision())));
    }
    if (invoice.get("financial_adjustment_amount") != null) {
      rows.add(
          List.of(
              "Giá trị điều chỉnh đã áp dụng", money(invoice.get("financial_adjustment_amount"))));
      rows.add(
          List.of("Giá trị hóa đơn nội bộ sau điều chỉnh", money(invoice.get("effective_amount"))));
      rows.add(List.of("Còn phải thu sau điều chỉnh", money(invoice.get("outstanding"))));
      rows.add(List.of("Còn phải hoàn sau điều chỉnh", money(invoice.get("remaining_refund"))));
    }
    if (rows.isEmpty()) return printing.render(Kind.SALES_INVOICE, id);
    return printing.renderSalesInvoice(
        id,
        new Section("THÔNG TIN HÓA ĐƠN NỘI BỘ HIỆN HÀNH", List.of("Nội dung", "Thông tin"), rows));
  }

  private static String money(Object value) {
    return value == null ? "Chưa xác định" : value + " ₫";
  }

  private static String optional(String value) {
    return value == null ? "Chưa lưu" : value;
  }

  private Map<String, Object> requireInvoice(Object actor, String kind, long id) {
    if (id <= 0 || !List.of("SALE", "WARRANTY", "SUPPLIER").contains(kind)) throw invalid();
    if (!allowedKinds(actor).contains(kind)) throw new AppException(ErrorCode.FORBIDDEN);
    var invoice = invoices.find(kind, id);
    if (invoice == null) throw new AppException(ErrorCode.NOT_FOUND, "Không tìm thấy hóa đơn.");
    return invoice;
  }

  private List<String> allowedKinds(Object actor) {
    var kinds = new ArrayList<String>(3);
    if (roles.hasModuleAction(actor, "don_hang", "xem")) kinds.add("SALE");
    if (roles.hasModuleAction(actor, "bao_hanh", "xem")) kinds.add("WARRANTY");
    if (roles.hasModuleAction(actor, "nhap_hang", "xem")) kinds.add("SUPPLIER");
    return kinds;
  }

  private void require(Object actor, String action) {
    if (!roles.hasModuleAction(actor, MODULE, action)) throw new AppException(ErrorCode.FORBIDDEN);
  }

  private static void validate(Query query) {
    if (query.page() < 0
        || !List.of(10, 20, 50).contains(query.size())
        || query.keyword().length() > 160) throw invalid();
  }

  private static String adjustmentAction(String action) {
    if (!List.of(
            "",
            "AP_DUNG_BAO_GIA_DA_DUYET",
            "HUY",
            "DUYET_MIEN_GIAM",
            "DUYET_CONG_NO",
            "SUA_THONG_TIN",
            "TANG_GIA_TRI",
            "GIAM_GIA_TRI",
            "DIEU_CHINH_VAT",
            "MIEN_GIAM")
        .contains(action)) throw invalid();
    return action;
  }

  private static AppException invalid() {
    return new AppException(ErrorCode.INVALID_DATA, "Yêu cầu quản lý hóa đơn không hợp lệ.");
  }
}
