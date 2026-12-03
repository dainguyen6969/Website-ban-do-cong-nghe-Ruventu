package com.example.dantruventu.Services.documents;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.example.dantruventu.Entity.NguoiDung;
import com.example.dantruventu.Error.AppException;
import com.example.dantruventu.Error.ErrorCode;
import com.example.dantruventu.Repository.documents.InvoiceReadRepository;
import com.example.dantruventu.Services.AdminRoleService;
import com.example.dantruventu.Services.printing.AdminPrintService;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class AdminInvoiceServiceTest {
  private final AdminRoleService roles = mock(AdminRoleService.class);
  private final InvoiceReadRepository invoices = mock(InvoiceReadRepository.class);
  private final AdminPrintService printing = mock(AdminPrintService.class);
  private final AdminInvoiceService service =
      new AdminInvoiceService(roles, invoices, printing, mock(InvoiceAdjustmentService.class));
  private final Object employee = new Object();

  @Test
  void viewerCannotDownloadEvenWhenInvoiceIdIsKnown() {
    when(roles.hasModuleAction(employee, "hoa_don", "xem")).thenReturn(true);
    assertThrows(AppException.class, () -> service.export(employee, "pdf", List.of(42L)));
    verifyNoInteractions(invoices, printing);
  }

  @Test
  void sourceScopeIsAppliedBeforeReadingAndCounting() {
    when(roles.hasModuleAction(employee, "hoa_don", "xem")).thenReturn(true);
    when(roles.hasModuleAction(employee, "bao_hanh", "xem")).thenReturn(true);
    var query =
        new InvoiceReadRepository.Query("", "", "", "", "", "", null, null, "DATE_DESC", 0, 10);
    service.list(
        employee, query, "", "", new InvoiceReadRepository.HistoryFilter("", "", "", ""), false);
    verify(invoices).list(List.of("WARRANTY"), query, "", "");
  }

  @Test
  void staleBillingFormCannotOverwriteNewerInformation() {
    var buyer = NguoiDung.builder().id(12L).build();
    when(roles.hasModuleAction(buyer, "hoa_don", "sua")).thenReturn(true);
    when(roles.hasModuleAction(buyer, "don_hang", "xem")).thenReturn(true);
    when(invoices.lockCompletedSale(42)).thenReturn(true);
    when(invoices.find("SALE", 42)).thenReturn(Map.of("party", "Original"));
    when(invoices.billing(42))
        .thenReturn(
            new InvoiceReadRepository.Billing(
                1,
                new InvoiceReadRepository.BillingInfo("Approved name", null, null, null),
                12L,
                "Previous"));
    var error =
        assertThrows(
            AppException.class,
            () ->
                service.updateBilling(
                    buyer,
                    42,
                    "02001245-9907-4c3e-a6c4-67ef8d60f427",
                    new AdminInvoiceService.BillingCommand(
                        0, "Buyer", null, null, null, "Correction", true)));
    assertEquals(ErrorCode.INVOICE_BILLING_CONFLICT, error.getErrorCode());
    verify(invoices, never())
        .appendBilling(anyLong(), anyLong(), anyString(), anyLong(), any(), any(), anyString());
  }

  @Test
  void rejectingOversizedExportDoesNotReadAnyRecords() {
    when(roles.hasModuleAction(employee, "hoa_don", "in")).thenReturn(true);
    assertThrows(
        AppException.class,
        () -> service.export(employee, "pdf", java.util.Collections.nCopies(21, 42L)));
    verifyNoInteractions(invoices, printing);
  }
}
