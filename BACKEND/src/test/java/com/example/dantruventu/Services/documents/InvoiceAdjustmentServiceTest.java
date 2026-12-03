package com.example.dantruventu.Services.documents;

import static com.example.dantruventu.Services.documents.InvoiceAdjustmentService.Action.*;
import static com.example.dantruventu.Services.documents.InvoiceAdjustmentService.Status.*;
import static com.example.dantruventu.Services.documents.InvoiceAdjustmentService.Type.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.example.dantruventu.Entity.NguoiDung;
import com.example.dantruventu.Error.AppException;
import com.example.dantruventu.Error.ErrorCode;
import com.example.dantruventu.Repository.documents.InvoiceAdjustmentRepository;
import com.example.dantruventu.Repository.documents.InvoiceReadRepository;
import com.example.dantruventu.Services.AdminRoleService;
import com.example.dantruventu.Services.documents.InvoiceAdjustmentService.Command;
import com.example.dantruventu.Services.documents.InvoiceAdjustmentService.Line;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

class InvoiceAdjustmentServiceTest {
  private final AdminRoleService roles = mock(AdminRoleService.class);
  private final InvoiceReadRepository invoices = mock(InvoiceReadRepository.class);
  private final InvoiceAdjustmentRepository requests = mock(InvoiceAdjustmentRepository.class);
  private final InvoiceAdjustmentService service =
      new InvoiceAdjustmentService(roles, invoices, requests, new ObjectMapper());

  @Test
  void approvalDoesNotApplyAndTerminalStatesCannotBeReopened() {
    assertEquals(DA_PHE_DUYET, InvoiceAdjustmentService.transition(CHO_PHE_DUYET, APPROVE));
    assertThrows(
        AppException.class, () -> InvoiceAdjustmentService.transition(CHO_PHE_DUYET, APPLY));
    assertEquals(DA_AP_DUNG, InvoiceAdjustmentService.transition(DA_PHE_DUYET, APPLY));
    assertThrows(AppException.class, () -> InvoiceAdjustmentService.transition(DA_AP_DUNG, APPLY));
    assertThrows(AppException.class, () -> InvoiceAdjustmentService.transition(TU_CHOI, SUBMIT));
  }

  @Test
  void reductionUsesRemainingLineBalanceAndNeverMakesInvoiceNegative() {
    var invoice = new BigDecimal("100.00");
    var balances = Map.of(1L, new BigDecimal("25.00"));
    assertEquals(
        new BigDecimal("-20.00"),
        InvoiceAdjustmentService.moneyChange(
            GIAM_GIA_TRI, List.of(new Line(1L, null, new BigDecimal("20"))), invoice, balances));
    assertThrows(
        AppException.class,
        () ->
            InvoiceAdjustmentService.moneyChange(
                GIAM_GIA_TRI,
                List.of(new Line(1L, null, new BigDecimal("26"))),
                invoice,
                balances));
    assertThrows(
        AppException.class,
        () ->
            InvoiceAdjustmentService.moneyChange(
                MIEN_GIAM,
                List.of(new Line(null, "Miễn giảm", new BigDecimal("101"))),
                invoice,
                balances));
  }

  @Test
  void changedInvoiceCannotApplyAnEarlierApprovedRequest() {
    var actor = NguoiDung.builder().id(9L).build();
    when(roles.hasModuleAction(actor, "hoa_don", "sua")).thenReturn(true);
    when(roles.hasModuleAction(actor, "don_hang", "xem")).thenReturn(true);
    when(roles.isSystemAdmin(actor)).thenReturn(true);
    when(requests.find(3L)).thenReturn(Map.of("kind", "SALE", "invoice_id", 42L));
    when(requests.lockInvoice("SALE", 42L)).thenReturn(true);
    when(requests.lockRequest(3L))
        .thenReturn(Map.of("revision", 3L, "status", "DA_PHE_DUYET", "base_applied_count", 0L));
    when(invoices.find("SALE", 42L))
        .thenReturn(Map.of("applied_adjustment_count", 1L, "effective_amount", BigDecimal.TEN));
    var command =
        new Command(
            null, null, null, null, null, null, null, null, null, null, null, null, APPLY, 3L,
            null);

    var error = assertThrows(AppException.class, () -> service.change(actor, 3L, command));

    assertEquals(ErrorCode.CONFLICT, error.getErrorCode());
    verify(requests, never()).update(any());
  }

  @Test
  void employeeCannotApplyDirectlyEvenWithInvoiceEditPermission() {
    var employee = NguoiDung.builder().id(11L).build();
    when(roles.hasModuleAction(employee, "hoa_don", "sua")).thenReturn(true);
    when(roles.hasModuleAction(employee, "nhap_hang", "xem")).thenReturn(true);
    var command =
        new Command(
            TANG_GIA_TRI,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            InvoiceAdjustmentService.Mode.DIRECT,
            null,
            null,
            null);

    var error =
        assertThrows(
            AppException.class, () -> service.create(employee, "SUPPLIER", 7L, null, command));

    assertEquals(ErrorCode.FORBIDDEN, error.getErrorCode());
    verifyNoInteractions(invoices, requests);
  }
}
