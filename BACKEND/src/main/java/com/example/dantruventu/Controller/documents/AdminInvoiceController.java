package com.example.dantruventu.Controller.documents;

import com.example.dantruventu.DTO.Response.ApiResponse;
import com.example.dantruventu.Repository.documents.InvoiceReadRepository.HistoryFilter;
import com.example.dantruventu.Repository.documents.InvoiceReadRepository.Page;
import com.example.dantruventu.Repository.documents.InvoiceReadRepository.Query;
import com.example.dantruventu.Services.documents.AdminInvoiceService;
import com.example.dantruventu.Services.documents.AdminInvoiceService.BillingCommand;
import com.example.dantruventu.Services.documents.AdminInvoiceService.Detail;
import com.example.dantruventu.Services.documents.InvoiceAdjustmentService;
import com.example.dantruventu.Services.documents.InvoiceAdjustmentService.Command;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1/admin/invoices")
public class AdminInvoiceController {
  private final AdminInvoiceService invoices;
  private final InvoiceAdjustmentService adjustments;

  @GetMapping
  public ApiResponse<Page> list(
      @AuthenticationPrincipal Object actor,
      @RequestParam(defaultValue = "") String keyword,
      @RequestParam(defaultValue = "") String direction,
      @RequestParam(defaultValue = "") String type,
      @RequestParam(defaultValue = "") String effectiveness,
      @RequestParam(defaultValue = "") String payment,
      @RequestParam(defaultValue = "") String refund,
      @RequestParam(defaultValue = "") String creator,
      @RequestParam(defaultValue = "") String adjustment,
      @RequestParam(defaultValue = "") String requestStatus,
      @RequestParam(defaultValue = "") String invoiceType,
      @RequestParam(defaultValue = "") String historyCreator,
      @RequestParam(defaultValue = "") String historyReviewer,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
      @RequestParam(defaultValue = "DATE_DESC") String sort,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "10") int size,
      @RequestParam(defaultValue = "false") boolean history) {
    return ok(
        invoices.list(
            actor,
            new Query(
                keyword,
                direction,
                type,
                effectiveness,
                payment,
                refund,
                from,
                to,
                sort,
                page,
                size),
            creator,
            adjustment,
            new HistoryFilter(requestStatus, invoiceType, historyCreator, historyReviewer),
            history));
  }

  @GetMapping("/{kind}/{id}")
  public ApiResponse<Detail> detail(
      @AuthenticationPrincipal Object actor, @PathVariable String kind, @PathVariable long id) {
    return ok(invoices.detail(actor, kind, id));
  }

  @GetMapping("/{kind}/{id}/adjustment-requests")
  public ApiResponse<List<Map<String, Object>>> requests(
      @AuthenticationPrincipal Object actor, @PathVariable String kind, @PathVariable long id) {
    return ok(adjustments.list(actor, kind, id));
  }

  @PostMapping("/{kind}/{id}/adjustment-requests")
  public ApiResponse<Map<String, Object>> createRequest(
      @AuthenticationPrincipal Object actor,
      @PathVariable String kind,
      @PathVariable long id,
      @RequestHeader(value = "Idempotency-Key", required = false) String key,
      @Valid @RequestBody Command command) {
    return ok(adjustments.create(actor, kind, id, key, command));
  }

  @GetMapping("/adjustment-requests/{id}")
  public ApiResponse<Map<String, Object>> request(
      @AuthenticationPrincipal Object actor, @PathVariable long id) {
    return ok(adjustments.find(actor, id));
  }

  @PatchMapping("/adjustment-requests/{id}")
  public ApiResponse<Map<String, Object>> changeRequest(
      @AuthenticationPrincipal Object actor,
      @PathVariable long id,
      @Valid @RequestBody Command command) {
    return ok(adjustments.change(actor, id, command));
  }

  @PostMapping("/SALE/{id}/billing")
  public ApiResponse<Map<String, Long>> updateBilling(
      @AuthenticationPrincipal Object actor,
      @PathVariable long id,
      @RequestHeader("Idempotency-Key") String key,
      @Valid @RequestBody BillingCommand command) {
    return ok(Map.of("revision", invoices.updateBilling(actor, id, key, command)));
  }

  @GetMapping("/SALE/{id}/pdf")
  public ResponseEntity<byte[]> pdf(
      @AuthenticationPrincipal Object actor,
      @PathVariable long id,
      @RequestParam(defaultValue = "false") boolean download) {
    return file(
        invoices.pdf(actor, id),
        "hoa-don-ban-hang-" + id + ".pdf",
        MediaType.APPLICATION_PDF,
        download);
  }

  @GetMapping("/{kind}/{id}/adjustments/{eventCode}/pdf")
  public ResponseEntity<byte[]> adjustmentPdf(
      @AuthenticationPrincipal Object actor,
      @PathVariable String kind,
      @PathVariable long id,
      @PathVariable String eventCode,
      @RequestParam(defaultValue = "false") boolean download) {
    return file(
        invoices.adjustmentPdf(actor, kind, id, eventCode),
        "bien-ban-dieu-chinh-" + eventCode + ".pdf",
        MediaType.APPLICATION_PDF,
        download);
  }

  public record ExportRequest(String format, List<Long> ids) {}

  @PostMapping("/export")
  public ResponseEntity<byte[]> export(
      @AuthenticationPrincipal Object actor, @RequestBody ExportRequest request) {
    byte[] content = invoices.export(actor, request.format(), request.ids());
    boolean zip = "zip".equals(request.format());
    return file(
        content,
        zip ? "hoa-don.zip" : "hoa-don.pdf",
        zip ? MediaType.parseMediaType("application/zip") : MediaType.APPLICATION_PDF,
        true);
  }

  private static <T> ApiResponse<T> ok(T result) {
    return ApiResponse.<T>builder().status(200).message("Thành công").data(result).build();
  }

  private static ResponseEntity<byte[]> file(
      byte[] content, String name, MediaType type, boolean download) {
    var disposition = download ? ContentDisposition.attachment() : ContentDisposition.inline();
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .contentType(type)
        .header(HttpHeaders.CONTENT_DISPOSITION, disposition.filename(name).build().toString())
        .contentLength(content.length)
        .body(content);
  }
}
