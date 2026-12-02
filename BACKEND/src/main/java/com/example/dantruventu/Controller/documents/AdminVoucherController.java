package com.example.dantruventu.Controller.documents;

import com.example.dantruventu.DTO.Response.ApiResponse;
import com.example.dantruventu.Error.AppException;
import com.example.dantruventu.Error.ErrorCode;
import com.example.dantruventu.Repository.documents.VoucherDirectoryRepository;
import com.example.dantruventu.Repository.documents.VoucherDirectoryRepository.Voucher;
import com.example.dantruventu.Services.AdminRoleService;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1/admin/documents/vouchers")
public class AdminVoucherController {
  private final VoucherDirectoryRepository vouchers;
  private final AdminRoleService roles;

  @GetMapping
  public ApiResponse<List<Voucher>> list(@AuthenticationPrincipal Object actor) {
    if (!roles.hasModuleAction(actor, "hoa_don", "xem")) {
      throw new AppException(ErrorCode.FORBIDDEN);
    }
    return ApiResponse.<List<Voucher>>builder()
        .status(200)
        .message("Thành công")
        .data(vouchers.samples())
        .build();
  }
}
