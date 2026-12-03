package com.example.dantruventu.Controller.documents;

import com.example.dantruventu.DTO.Response.ApiResponse;
import com.example.dantruventu.Error.AppException;
import com.example.dantruventu.Error.ErrorCode;
import com.example.dantruventu.Services.AdminRoleService;
import com.example.dantruventu.Services.documents.AdminInvoiceService;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1/admin/invoice-adjustment-files")
public class InvoiceAdjustmentFileController {
  private static final String PATH = "/api/v1/admin/invoice-adjustment-files/";
  private static final int MAX_BYTES = 5 * 1024 * 1024;

  private final AdminInvoiceService invoices;
  private final AdminRoleService roles;
  private final JdbcTemplate jdbc;

  @PostMapping("/{kind}/{invoiceId}")
  public ApiResponse<Map<String, String>> upload(
      @AuthenticationPrincipal Object actor,
      @PathVariable String kind,
      @PathVariable long invoiceId,
      @RequestParam("file") MultipartFile file)
      throws IOException {
    if (!roles.hasModuleAction(actor, "hoa_don", "sua"))
      throw new AppException(ErrorCode.FORBIDDEN);
    invoices.detail(actor, kind, invoiceId);
    if (file.isEmpty() || file.getSize() > MAX_BYTES) {
      throw new AppException(
          ErrorCode.INVALID_PARAM, "Tệp đính kèm cần có dung lượng từ 1 byte đến 5 MB.");
    }
    var bytes = file.getBytes();
    String mediaType = verifiedType(bytes);
    String id = UUID.randomUUID().toString();
    jdbc.update(
        """
        INSERT INTO rv_invoice_adjustment_file (id, invoice_kind, invoice_id, content_type, payload, created_at)
        VALUES (?,?,?,?,?,CURRENT_TIMESTAMP(6))
        """,
        id,
        kind,
        invoiceId,
        mediaType,
        bytes);
    return ApiResponse.<Map<String, String>>builder()
        .status(200)
        .message("Đã lưu tệp đính kèm")
        .data(Map.of("url", PATH + kind + "/" + invoiceId + "/" + id))
        .build();
  }

  @GetMapping("/{kind}/{invoiceId}/{id}")
  public ResponseEntity<byte[]> download(
      @AuthenticationPrincipal Object actor,
      @PathVariable String kind,
      @PathVariable long invoiceId,
      @PathVariable UUID id) {
    invoices.detail(actor, kind, invoiceId);
    return jdbc.query(
        """
        SELECT content_type, payload FROM rv_invoice_adjustment_file WHERE id=? AND invoice_kind=? AND invoice_id=?
        """,
        rs -> {
          if (!rs.next())
            throw new AppException(ErrorCode.NOT_FOUND, "Không tìm thấy tệp đính kèm.");
          var bytes = rs.getBytes("payload");
          return ResponseEntity.ok()
              .cacheControl(CacheControl.noStore())
              .contentType(MediaType.parseMediaType(rs.getString("content_type")))
              .contentLength(bytes.length)
              .header(
                  HttpHeaders.CONTENT_DISPOSITION,
                  ContentDisposition.attachment().build().toString())
              .header("X-Content-Type-Options", "nosniff")
              .body(bytes);
        },
        id.toString(),
        kind,
        invoiceId);
  }

  static String verifiedType(byte[] bytes) {
    if (bytes.length >= 12) {
      var header = new String(bytes, 0, 12, StandardCharsets.ISO_8859_1);
      if (header.startsWith("%PDF-")) return "application/pdf";
      if (header.startsWith("\u0089PNG\r\n\u001a\n")) return "image/png";
      if (header.startsWith("\u00ff\u00d8\u00ff")) return "image/jpeg";
      if (header.startsWith("RIFF") && header.endsWith("WEBP")) return "image/webp";
    }
    throw new AppException(ErrorCode.INVALID_PARAM, "Chọn tệp PDF, JPG, PNG hoặc WEBP hợp lệ.");
  }
}
