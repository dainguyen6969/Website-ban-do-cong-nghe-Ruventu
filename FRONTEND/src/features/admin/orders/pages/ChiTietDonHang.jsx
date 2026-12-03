import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import AdminLink from '../../../../shared/components/ui/AdminLink';
import DetailTablePagination from '../../../../shared/components/ui/DetailTablePagination';
import LoadingSpinner from '../../../../shared/components/ui/LoadingSpinner';
import useDetailTablePagination from '../../../../hooks/useDetailTablePagination';
import {
  approveOrder,
  cancelOrder,
  canEditOnlineOrder,
  confirmOrderPayment,
  createWaitingOrderQr,
  getWaitingOrderQr,
  confirmPickup,
  dateTime,
  exportOrder,
  getOrderScreen,
  getOrderOptions,
  getSerialRequirements,
  label,
  money,
  refundOrder,
  setPackingStatus,
  startFulfillment,
  startOrderDelivery,
  setDeliveryStatus,
  paymentSource,
  isWaitingCodSettlement,
  orderDisplayStatus,
  getPackingSerials,
  savePackingSerials,
  cancelBeforeHandover,
  counterExchangeOrder,
  completeCounterInspection,
} from '../api/orderApi';

import DocumentPanel from '../../documents/DocumentPanel';
import { subscribeAdminRealtime } from '../api/orderRealtime';
import OrderRefundPanel from '../components/OrderRefundPanel';
import { OrderStateBadge } from './DanhSachDonHang';
import './ChiTietDonHang.css';
import OrderModal from '../components/OrderModal';
import StartDeliveryDialog from '../components/StartDeliveryDialog';
import ExportOrderDialog from '../components/ExportOrderDialog';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  errorMessage,
  inputFromApiTime,
  nowLocalInput,
  toApiDateTime,
  withIdempotency,
} from '../../../../shared/services/mutationUtils';
import {
  OrderLineAmount,
  OrderLineNotice,
  OrderPromotionSummary,
} from '../../../../shared/components/ui/OrderSaleDetails';
import { canExport, exportPayload } from '../components/exportSelection';
import SoldDevices from '../../../../shared/components/ui/SoldDevices';
import ComboContents from '../../../../shared/components/ui/ComboContents';
import { ShipmentReturnDialog } from '../../shipping/pages/QuanLyGiaoHang';
import { FormDropdown } from '../../../../shared/components/ui/FilterDropdown';

import { hasAdminPermission, hasSystemAdminPermission } from '../../../../auth/roleModel';
import { useAdminPermissions } from '../../../../shared/components/ui/PermissionGate';
import AdminPageAction from '../../../../shared/components/ui/AdminPageAction';
import { Boxes, ClipboardList, CreditCard, History, ShieldCheck, Truck } from 'lucide-react';

const detailGroups = [
  ['overview', 'Tổng quan', ClipboardList, 'order-products order-promotions order-notes'],
  ['payment', 'Thanh toán và hoàn tiền', CreditCard, 'order-payment'],
  ['warehouse', 'Kho và nguồn hàng', Boxes, 'order-warehouse order-documents'],
  ['delivery', 'Giao hàng', Truck, 'order-delivery'],
  ['warranty', 'Thiết bị và bảo hành', ShieldCheck, 'order-warranty'],
  ['history', 'Lịch sử', History, 'order-history'],
];

function OrderProductImage({ item }) {
  const [failedUrl, setFailedUrl] = useState(null);
  return item.anh_dai_dien && failedUrl !== item.anh_dai_dien ? (
    <img
      src={item.anh_dai_dien}
      alt={item.ten_phien_ban || item.ten_san_pham}
      loading="lazy"
      onError={() => setFailedUrl(item.anh_dai_dien)}
    />
  ) : (
    <span className="order-product-no-image">Chưa có ảnh</span>
  );
}

function createOrderScreenReader({ fetchScreen, canApply, onData, onStatus }) {
  let disposed = false;
  let controller = null;
  let sequence = 0;
  let timer;
  let queued = false;
  let signature = '';

  const status = {
    refreshing: false,
    pending: false,
    error: '',
    updatedAt: null,
  };

  const publish = (patch) => {
    if (disposed) return;
    Object.assign(status, patch);
    onStatus({ ...status });
  };

  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void refresh(), 250);
  };

  async function refresh({ force = false } = {}) {
    if (disposed) return false;

    if (!force && !canApply()) {
      queued = true;
      publish({ pending: true });
      return false;
    }

    if (controller && !force) {
      queued = true;
      publish({ pending: true });
      return false;
    }

    controller?.abort();
    clearTimeout(timer);
    queued = false;

    const current = new AbortController();
    controller = current;
    const ticket = ++sequence;

    publish({
      refreshing: true,
      pending: false,
      error: '',
    });

    try {
      const next = await fetchScreen(current.signal);

      if (disposed || current.signal.aborted || ticket !== sequence) {
        return false;
      }

      if (!force && !canApply()) {
        queued = true;
        publish({ pending: true });
        return false;
      }

      const nextSignature = JSON.stringify(next, (_key, value) =>
        value && typeof value === 'object' && !Array.isArray(value)
          ? Object.fromEntries(
              Object.keys(value)
                .sort()
                .map((key) => [key, value[key]])
            )
          : value
      );

      if (nextSignature !== signature) {
        onData(next);
        signature = nextSignature;
      }

      publish({
        updatedAt: Date.now(),
        error: '',
        pending: queued,
      });

      return true;
    } catch (error) {
      if (!disposed && !current.signal.aborted && ticket === sequence) {
        publish({ error: errorMessage(error) });
      }

      return false;
    } finally {
      if (!disposed && ticket === sequence) {
        controller = null;
        publish({ refreshing: false });

        if (queued && canApply()) schedule();
      }
    }
  }

  return {
    refresh,

    request() {
      if (disposed) return;
      queued = true;
      publish({ pending: true });
      schedule();
    },

    resume() {
      if (!disposed && queued && canApply() && !controller) {
        schedule();
      }
    },

    cancel() {
      clearTimeout(timer);
      ++sequence;
      controller?.abort();
      controller = null;
      queued = false;

      publish({
        refreshing: false,
        pending: false,
      });
    },

    dispose() {
      disposed = true;
      ++sequence;
      clearTimeout(timer);
      controller?.abort();
      controller = null;
    },
  };
}

export default function ChiTietDonHang() {
  const { orderId } = useParams();

  return <OrderDetailView key={orderId} orderId={orderId} />;
}

function OrderDetailView({ orderId }) {
  const actionBusy = useRef(false);
  const cashAttempt = useRef(null);
  const orderAttempt = useRef(null);
  const readerRef = useRef(null);
  const editingRef = useRef(false);
  const refundEditing = useRef(false);
  const documentEditing = useRef(false);
  const navigate = useNavigate();

  const access = useAdminPermissions()?.access;

  const canOperateOrder = hasSystemAdminPermission(access, 'don_hang', 'sua');

  const canCreateDelivery =
    hasAdminPermission(access, 'giao_hang', 'xem') &&
    hasAdminPermission(access, 'giao_hang', 'them');

  const { state: locationState } = useLocation();
  const orderListReturn = locationState?.orderListReturn;

  const backToOrderList = () =>
    navigate('/admin/don-hang/danh-sach-don-hang', {
      state: orderListReturn ? { orderListReturn } : undefined,
      replace: Boolean(orderListReturn),
    });

  const [screen, setScreen] = useState({
    don_hang: null,
    lich_su: [],
    hoan_tien: null,
  });

  const order = screen.don_hang;
  const history = screen.lich_su;

  const [isCancelOpen, setIsCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [dialog, setDialog] = useState(null);

  const [waitingQr, setWaitingQr] = useState(null);
  const [waitingQrAmount, setWaitingQrAmount] = useState('');

  const [detailGroup, setDetailGroup] = useState('overview');

  const [options, setOptions] = useState({
    warehouses: [],
    partners: [],
  });

  const [state, setState] = useState({
    loading: true,
    busy: false,
    error: '',
    notice: '',
  });

  const [sync, setSync] = useState({
    refreshing: false,
    pending: false,
    error: '',
    updatedAt: null,
  });

  const canUseDialog = dialog?.type === 'startDelivery' ? canCreateDelivery : canOperateOrder;
  editingRef.current = Boolean((canUseDialog && dialog) || (canOperateOrder && isCancelOpen));

  const load = useCallback(() => readerRef.current?.refresh(), []);

  const waitingQrToken = waitingQr?.token;
  const waitingQrStatus = waitingQr?.status;

  useEffect(() => {
    if (!canOperateOrder || !waitingQrToken || waitingQrStatus !== 'CHO_CHUYEN_KHOAN') return;

    const controller = new AbortController();
    let timer;

    const check = async () => {
      try {
        const next = await getWaitingOrderQr(orderId, waitingQrToken, controller.signal);
        if (controller.signal.aborted) return;

        setWaitingQr(next);
        if (next.status === 'DA_GHI_NHAN') {
          setWaitingQrAmount('');
          void load();
        } else if (next.status === 'CHO_CHUYEN_KHOAN') {
          timer = setTimeout(check, 3000);
        }
      } catch {
        if (!controller.signal.aborted) timer = setTimeout(check, 5000);
      }
    };

    void check();

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [canOperateOrder, orderId, waitingQrToken, waitingQrStatus, load]);

  const onRefundEditing = useCallback((value) => {
    refundEditing.current = value;

    if (!value) {
      readerRef.current?.resume();
    }
  }, []);

  const onDocumentEditing = useCallback((value) => {
    documentEditing.current = value;

    if (!value) {
      readerRef.current?.resume();
    }
  }, []);

  useEffect(() => {
    const optionsController = new AbortController();

    const reader = createOrderScreenReader({
      fetchScreen: async (signal) => {
        const value = await getOrderScreen(orderId, signal);

        if (String(value?.don_hang?.id) !== String(orderId) || !Array.isArray(value?.lich_su)) {
          throw new Error('Dữ liệu chi tiết đơn hàng không hợp lệ.');
        }

        return value;
      },

      canApply: () =>
        !actionBusy.current &&
        !editingRef.current &&
        !refundEditing.current &&
        !documentEditing.current,

      onData: (value) => {
        setScreen(value);
        setState((current) => ({
          ...current,
          loading: false,
        }));
      },

      onStatus: (value) => {
        setSync(value);

        if (value.error) {
          setState((current) => ({
            ...current,
            loading: false,
          }));
        }
      },
    });

    readerRef.current = reader;
    void reader.refresh();

    getOrderOptions(optionsController.signal)
      .then(setOptions)
      .catch(() => {});

    const unsubscribe = subscribeAdminRealtime((event) => {
      if (event.type === 'ready') {
        reader.request();
      } else if (event.type === 'order-changed' && String(event.orderId) === String(orderId)) {
        reader.request();
      }
    });

    const refreshVisible = () => {
      if (document.visibilityState === 'visible') {
        reader.request();
      }
    };

    const poll = setInterval(refreshVisible, 30000);

    window.addEventListener('focus', refreshVisible);
    document.addEventListener('visibilitychange', refreshVisible);

    return () => {
      reader.dispose();
      unsubscribe();
      optionsController.abort();
      clearInterval(poll);

      window.removeEventListener('focus', refreshVisible);
      document.removeEventListener('visibilitychange', refreshVisible);

      if (readerRef.current === reader) {
        readerRef.current = null;
      }
    };
  }, [orderId]);

  useEffect(() => {
    readerRef.current?.resume();
  }, [dialog, isCancelOpen, state.busy, canOperateOrder, canUseDialog]);

  const products = useDetailTablePagination(order?.san_pham || []);
  const waitingPagination = useDetailTablePagination(order?.giu_hang_cho_hang || []);
  const receiptsPagination = useDetailTablePagination(order?.doi_soat_thanh_toan?.phieu_thu || []);
  const counterDevicesPagination = useDetailTablePagination(order?.thiet_bi_hien_hanh || []);

  const run = async (work, allowed = canOperateOrder) => {
    if (!allowed || actionBusy.current) return;

    const reader = readerRef.current;
    actionBusy.current = true;
    reader?.cancel();

    setState((current) => ({
      ...current,
      busy: true,
      error: '',
      notice: '',
    }));

    try {
      await work();
      setDialog(null);

      await reader?.refresh({ force: true });

      setState((current) => ({
        ...current,
        notice: 'Thao tác đã được ghi nhận.',
      }));
    } catch (error) {
      setState((current) => ({
        ...current,
        error: errorMessage(error),
      }));

      reader?.request();
    } finally {
      actionBusy.current = false;

      setState((current) => ({
        ...current,
        busy: false,
      }));

      reader?.resume();
    }
  };

  useEffect(() => {
    if (!isCancelOpen) return undefined;
    const close = (event) => {
      if (event.key === 'Escape') setIsCancelOpen(false);
    };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [isCancelOpen]);

  if (state.loading) {
    return <LoadingSpinner text="Đang tải thông tin đơn hàng..." fullPage />;
  }
  if (!order)
    return (
      <section className="admin-order-detail admin-order-not-found">
        <h1>KHÔNG THỂ TẢI ĐƠN HÀNG</h1>
        <p>{state.error || sync.error}</p>

        <button type="button" disabled={sync.refreshing} onClick={load}>
          THỬ LẠI
        </button>
        <button type="button" onClick={backToOrderList}>
          QUAY LẠI DANH SÁCH
        </button>
      </section>
    );

  const open = (type, title, fields = {}) => {
    const allowed = type === 'startDelivery' ? canCreateDelivery : canOperateOrder;
    if (!allowed || refundEditing.current || documentEditing.current) return;

    setState((current) => ({ ...current, error: '' }));
    editingRef.current = true;
    setDialog({ type, title, confirmed: false, ...fields });
  };

  const approve = () => open('approve', 'DUYỆT ĐƠN');
  const fulfillment = () => open('fulfillment', 'BẮT ĐẦU ĐÓNG GÓI');

  const openCounterExchange = (device) => {
    const original = (order.thiet_bi_da_giao || []).find(
      (item) => String(item.thiet_bi_id) === String(device.thiet_bi_goc_id)
    );

    const exchangeCount = Array.isArray(device.chuoi_thay_the) ? device.chuoi_thay_the.length : 0;

    open(
      'counterExchange',
      exchangeCount > 0 ? 'GHI NHẬN LỖI THIẾT BỊ THAY THẾ' : 'ĐỔI 1-1 LỖI TẠI QUẦY',
      {
        deviceId: device.thiet_bi_id,
        deviceLabel: original?.ten_san_pham || 'Phiên bản #' + device.phien_ban_id,
        oldTracking: device.ma_theo_doi,
        oldSerial: device.so_serial,
        serialManaged: device.so_serial_id != null,
        exchangeCount,
        newSerial: '',
        newIdentification: '',
        reason: '',
        contactName: order.ten_khach_hang || '',
        contactPhone: order.so_dien_thoai_khach_hang || order.sdt_nguoi_nhan || '',
      }
    );
  };

  const sendOrderOperation = (kind, body) => {
    const scope = `order:${order.id}:${kind}`;

    return withIdempotency(orderAttempt, scope, body, (key, payload) => {
      switch (kind) {
        case 'counterExchange':
          return counterExchangeOrder(order.id, key, payload);

        case 'fulfillment':
          return startFulfillment(order.id, key, payload);

        case 'packingSerials':
          return savePackingSerials(order.id, key, payload);

        case 'export':
          return exportOrder(order.id, key, payload);

        case 'cancel':
          return cancelOrder(order.id, key, payload);

        case 'pickup':
          return confirmPickup(order.id, key, payload);

        case 'deliveryStatus':
          return setDeliveryStatus(payload.deliveryId, key, payload.request);

        case 'cancelBeforeHandover':
          return cancelBeforeHandover(order.id, key, payload);

        case 'completeCounterInspection':
          return completeCounterInspection(order.id, key, payload);

        default:
          throw new Error('Thao tác không hợp lệ.');
      }
    });
  };

  const retryOrderOperation = () => {
    const pending = orderAttempt.current;

    if (!pending) return;

    const kind = pending.scope.split(':').at(-1);

    return run(() => sendOrderOperation(kind, pending.body));
  };

  const cancel = () =>
    run(async () => {
      if (orderAttempt.current) {
        const pending = orderAttempt.current;

        if (pending.scope !== `order:${order.id}:cancel`) {
          throw new Error('Hãy xử lý yêu cầu đang chờ kết quả trước.');
        }

        await sendOrderOperation('cancel', pending.body);
      } else {
        await sendOrderOperation('cancel', {
          ly_do: cancelReason.trim(),
        });
      }

      setIsCancelOpen(false);
      setCancelReason('');
    });

  const openSerialAllocation = async (type) => {
    if (!canOperateOrder) return;

    if (
      actionBusy.current ||
      refundEditing.current ||
      documentEditing.current ||
      orderAttempt.current ||
      cashAttempt.current
    ) {
      return;
    }

    const reader = readerRef.current;
    actionBusy.current = true;
    reader?.cancel();

    try {
      setState((current) => ({
        ...current,
        busy: true,
        error: '',
      }));

      const [requirements, saved] = await Promise.all([
        getSerialRequirements(order.id),
        getPackingSerials(order.id),
      ]);

      const warehouseId = Number(requirements.kho_hang_id);
      const lines = requirements.items || [];

      if (!Number.isSafeInteger(warehouseId) || warehouseId <= 0) {
        throw new Error('Chưa xác định được kho của đơn.');
      }

      if (Number(saved.kho_hang_id) !== warehouseId) {
        throw new Error('Kho của phân bổ đóng gói không khớp kho của đơn.');
      }

      if (!lines.length) {
        throw new Error('Đơn chưa có căn cứ hàng vật lý.');
      }

      const savedGroups = new Map(
        (saved.items || []).flatMap((line) =>
          (line.serials || []).map((group) => [
            `${line.chi_tiet_don_hang_id}:${group.phien_ban_id}`,
            group.serial_ids || [],
          ])
        )
      );

      const groups = lines.flatMap((line) =>
        (line.serial_requirements || [])
          .filter((requirement) => Number(requirement.so_luong_can_serial) > 0)
          .map((requirement) => ({
            ...requirement,
            so_luong_can_serial: Number(requirement.so_luong_can_serial),
            lineId: line.chi_tiet_don_hang_id,
            name:
              [requirement.ten_san_pham, requirement.ten_phien_ban].filter(Boolean).join(' · ') ||
              `Phiên bản #${requirement.phien_ban_id}`,
            selected:
              savedGroups.get(`${line.chi_tiet_don_hang_id}:${requirement.phien_ban_id}`) || [],
          }))
      );

      if (type === 'export') {
        if (!canExport(warehouseId, groups)) {
          throw new Error(
            'Phân bổ serial đóng gói chưa đầy đủ. ' + 'Hãy kiểm tra lại phần đóng gói.'
          );
        }

        open('export', 'XÁC NHẬN XUẤT KHO', {
          exportBody: exportPayload(warehouseId, lines, groups),
          serialCount: groups.reduce((total, group) => total + group.selected.length, 0),
        });

        return;
      }

      if (!groups.length) {
        throw new Error(
          'Đơn không có hàng quản lý serial. ' + 'Bạn có thể chọn HOÀN TẤT ĐÓNG GÓI.'
        );
      }

      open('packingSerials', 'SERIAL ĐÓNG GÓI', {
        warehouseId,
        requirements: lines,
        groups,
        savedSerials: saved.serial_da_giu || [],
        defectIds: [],
        defectReason: '',
      });
    } catch (error) {
      setState((current) => ({
        ...current,
        error: errorMessage(error),
      }));
    } finally {
      actionBusy.current = false;

      setState((current) => ({
        ...current,
        busy: false,
      }));

      reader?.resume();
    }
  };

  const packingSerials = () => openSerialAllocation('packingSerials');

  const warehouseExport = () => openSerialAllocation('export');

  const orderNeedsSerial = (order.san_pham || []).some((item) => item.quan_ly_serial === true);

  const deliveries = order.phieu_giao_hang || [];

  const activeDeliveries = deliveries.filter(
    (item) => !['HUY_GIAO_HANG', 'DA_HOAN_HANG'].includes(item.trang_thai_giao_hang)
  );

  const activeDelivery = activeDeliveries.length === 1 ? activeDeliveries[0] : null;

  const isShipping = order.hinh_thuc_nhan_hang === 'GIAO_HANG';
  const isPickup = order.hinh_thuc_nhan_hang === 'NHAN_TAI_CUA_HANG';

  const openOnlineOrder =
    order.loai_don_hang === 'ONLINE' &&
    !['HUY_HANG', 'HOAN_THANH'].includes(order.trang_thai_don_hang);

  const handoverReasons = [
    order.trang_thai_don_hang !== 'CHO_LAY_HANG' && 'Đơn chưa ở trạng thái chờ lấy hàng.',
    order.trang_thai_dong_goi !== 'DA_DONG_GOI' && 'Chưa hoàn tất đóng gói.',
    order.trang_thai_xuat_kho !== 'DA_XUAT_KHO' && 'Chưa xuất kho.',
  ].filter(Boolean);

  const startDeliveryReasons = [
    ...handoverReasons,
    activeDeliveries.length > 1 && 'Có nhiều phiếu giao hiệu lực.',
    activeDelivery &&
      activeDelivery.trang_thai_giao_hang !== 'CHO_GIAO' &&
      'Phiếu giao đã được bàn giao.',
  ].filter(Boolean);

  const pickupReasons = [
    ...handoverReasons,
    Number(order.tong_thanh_toan) > 0 &&
      order.trang_thai_thanh_toan !== 'DA_THANH_TOAN' &&
      'Khách chưa thanh toán đủ.',
    activeDeliveries.length > 0 && 'Đơn đang có phiếu giao hàng hiệu lực.',
  ].filter(Boolean);

  const canStartDelivery = openOnlineOrder && isShipping && startDeliveryReasons.length === 0;

  const canConfirmPickup = openOnlineOrder && isPickup && pickupReasons.length === 0;

  const beginDelivery = () => open('startDelivery', 'BẮT ĐẦU GIAO HÀNG');
  const deliveryStatus = (target) => {
    if (!activeDelivery) return;

    open(
      'deliveryStatus',
      target === 'GIAO_THANH_CONG' ? 'XÁC NHẬN KHÁCH ĐÃ NHẬN HÀNG' : 'XÁC NHẬN ĐANG GIAO',
      {
        deliveryId: activeDelivery.id,
        target,
        cod: Number(activeDelivery.tien_thu_ho_cod || 0),
        codConfirmed: false,
      }
    );
  };

  const paymentContext = paymentSource(order);

  const waitingCod = isWaitingCodSettlement(order);

  const canPay = paymentContext?.nguon_thu === 'KHACH_HANG';

  const canCollectCod = (delivery) =>
    paymentContext?.nguon_thu === 'DOI_TAC_GIAO_HANG' &&
    Number(paymentContext.phieu_giao_hang_id) === Number(delivery.id);

  const payment = (delivery = null) => {
    const scope = delivery ? `order:${order.id}:cod:${delivery.id}` : `order:${order.id}:payment`;

    const pending = cashAttempt.current;

    if (pending && pending.scope !== scope) {
      setState((current) => ({
        ...current,
        error: 'Hãy hoàn tất thao tác tiền đang chờ kết quả trước.',
      }));
      return;
    }

    const previous = pending?.body;

    open('payment', delivery ? 'GHI NHẬN ĐỐI TÁC NỘP COD' : 'XÁC NHẬN NHẬN TIỀN KHÁCH HÀNG', {
      scope,
      source: delivery ? 'DOI_TAC_GIAO_HANG' : 'KHACH_HANG',
      deliveryId: delivery?.id || null,
      amount:
        previous?.so_tien_thanh_toan ??
        (delivery ? delivery.tien_thu_ho_cod : paymentContext?.so_tien_con_phai_thu),

      maxAmount: Number(delivery ? delivery.tien_thu_ho_cod : paymentContext?.so_tien_con_phai_thu),
      method:
        previous?.phuong_thuc_thanh_toan ||
        (delivery
          ? 'CHUYEN_KHOAN'
          : ['TIEN_MAT', 'CHUYEN_KHOAN', 'THE'].includes(order.phuong_thuc_thanh_toan)
            ? order.phuong_thuc_thanh_toan
            : 'CHUYEN_KHOAN'),
      occurredAt: previous ? inputFromApiTime(previous.ngay_thanh_toan) : nowLocalInput(),
      transaction: previous?.ma_giao_dich_thanh_toan || '',
      confirmed: Boolean(previous?.xac_nhan_da_nhan_tien),
    });
  };

  const retryCashOperation = () => {
    const pending = cashAttempt.current;
    if (!pending || actionBusy.current) return;

    return run(() =>
      withIdempotency(cashAttempt, pending.scope, pending.body, (key, payload) =>
        pending.scope === 'order:' + order.id + ':refund'
          ? refundOrder(order.id, key, payload)
          : confirmOrderPayment(order.id, key, payload)
      )
    );
  };

  const refund = () => {
    const scope = `order:${order.id}:refund`;
    const pending = cashAttempt.current;

    if (pending && pending.scope !== scope) {
      setState((current) => ({
        ...current,
        error: 'Hãy hoàn tất thao tác tiền đang chờ kết quả trước.',
      }));
      return;
    }

    const previous = pending?.body;

    open('refund', 'GHI NHẬN ĐÃ HOÀN TIỀN', {
      scope,
      method: previous?.phuong_thuc_hoan || 'CHUYEN_KHOAN',
      occurredAt: previous ? inputFromApiTime(previous.ngay_hoan_tien) : nowLocalInput(),
      transaction: previous?.ma_giao_dich || '',
      confirmed: Boolean(previous?.xac_nhan_da_hoan_tien),
    });
  };

  const submitAction = () => {
    if (orderAttempt.current) {
      return retryOrderOperation();
    }

    if (!dialog?.confirmed) return;

    run(() => {
      const { type, method, transaction } = dialog;

      if (type === 'payment') {
        const body = {
          nguon_thu: dialog.source,
          phuong_thuc_thanh_toan: method,
          so_tien_thanh_toan: Number(dialog.amount),
          ngay_thanh_toan: toApiDateTime(dialog.occurredAt),
          ma_giao_dich_thanh_toan: method === 'TIEN_MAT' ? null : transaction.trim(),
          xac_nhan_da_nhan_tien: true,
          ...(dialog.deliveryId
            ? {
                phieu_giao_hang_id: Number(dialog.deliveryId),
              }
            : {}),
        };

        return withIdempotency(cashAttempt, dialog.scope, body, (key, payload) =>
          confirmOrderPayment(order.id, key, payload)
        );
      }

      if (type === 'refund') {
        const body = {
          xac_nhan_da_hoan_tien: true,
          phuong_thuc_hoan: method,
          ngay_hoan_tien: toApiDateTime(dialog.occurredAt),
          ma_giao_dich: method === 'TIEN_MAT' ? null : transaction.trim(),
        };

        return withIdempotency(cashAttempt, dialog.scope, body, (key, payload) =>
          refundOrder(order.id, key, payload)
        );
      }

      if (type === 'completeCounterInspection') {
        return sendOrderOperation('completeCounterInspection', {
          xac_nhan: true,
        });
      }

      if (type === 'counterExchange') {
        return sendOrderOperation('counterExchange', {
          thiet_bi_id: Number(dialog.deviceId),
          so_serial_moi: dialog.serialManaged ? dialog.newSerial.trim() : null,
          dau_hieu_nhan_dang_moi: dialog.serialManaged ? null : dialog.newIdentification.trim(),
          ly_do: dialog.reason.trim(),
          ten_nguoi_lien_he: dialog.contactName.trim(),
          sdt_nguoi_lien_he: dialog.contactPhone.trim(),
          xac_nhan: true,
        });
      }

      if (type === 'approve') {
        return approveOrder(order.id);
      }

      if (type === 'pickup') {
        return sendOrderOperation('pickup', {
          xac_nhan_da_nhan_hang: true,
        });
      }

      if (type === 'packed' || type === 'cancelPacking') {
        return setPackingStatus(order.id, type === 'packed' ? 'DA_DONG_GOI' : 'HUY_DONG_GOI');
      }

      if (type === 'fulfillment') {
        return sendOrderOperation('fulfillment', {
          xac_nhan: true,
        });
      }

      if (type === 'deliveryStatus') {
        const requiresCod = dialog.target === 'GIAO_THANH_CONG' && Number(dialog.cod) > 0;

        if (requiresCod && !dialog.codConfirmed) {
          throw new Error('Phải xác nhận người giao đã thu đủ COD từ khách.');
        }

        return sendOrderOperation('deliveryStatus', {
          deliveryId: dialog.deliveryId,

          request: {
            trang_thai_giao_hang: dialog.target,

            ...(requiresCod
              ? {
                  xac_nhan_da_thu_cod: true,
                }
              : {}),
          },
        });
      }

      throw new Error('Thao tác không hợp lệ.');
    }, canUseDialog);
  };

  const waitingRows = Array.isArray(order.giu_hang_cho_hang) ? order.giu_hang_cho_hang : [];

  const waitingHasReceivedMoney =
    ['THANH_TOAN_MOT_PHAN', 'DA_THANH_TOAN'].includes(order.trang_thai_thanh_toan) &&
    order.doi_soat_thanh_toan?.co_du_can_cu === true &&
    Number(order.doi_soat_thanh_toan?.so_tien_thuc_thu) > 0 &&
    Number(order.doi_soat_thanh_toan?.so_tien_da_hoan) === 0;

  const waitingFullyReserved =
    waitingRows.length > 0 &&
    waitingRows.every((item) => {
      const needed = Number(item.so_luong_can);
      const held = Number(item.so_luong_da_giu);

      return (
        item.so_luong_can != null &&
        item.so_luong_da_giu != null &&
        Number.isSafeInteger(needed) &&
        needed > 0 &&
        Number.isSafeInteger(held) &&
        held === needed
      );
    });

  const counterDevices = Array.isArray(order.thiet_bi_hien_hanh) ? order.thiet_bi_hien_hanh : [];

  const counterInspectionClosed =
    Array.isArray(order.thiet_bi_da_ban) &&
    order.thiet_bi_da_ban.some((device) => device.kiem_tra_tai_quay_da_ket_thuc === true);

  const canCounterExchange =
    !counterInspectionClosed &&
    (order.loai_don_hang === 'TAI_QUAY' ||
      (order.loai_don_hang === 'ONLINE' && order.hinh_thuc_nhan_hang === 'NHAN_TAI_CUA_HANG')) &&
    order.trang_thai_don_hang === 'HOAN_THANH' &&
    order.trang_thai_thanh_toan === 'DA_THANH_TOAN' &&
    order.trang_thai_dong_goi === 'DA_DONG_GOI' &&
    order.trang_thai_xuat_kho === 'DA_XUAT_KHO' &&
    Boolean(order.ngay_hoan_thanh) &&
    order.can_xac_minh_lich_su !== true;

  const reservationExpired =
    order.da_giu_hang === true &&
    Boolean(order.han_giu_hang) &&
    new Date(order.han_giu_hang).getTime() <= Date.now();

  const paidWaitingApproval =
    order.loai_don_hang === 'ONLINE' &&
    order.trang_thai_don_hang === 'CHO_DUYET' &&
    ['THANH_TOAN_MOT_PHAN', 'DA_THANH_TOAN'].includes(order.trang_thai_thanh_toan);

  const beforeExport =
    order.trang_thai_xuat_kho === 'CHUA_XUAT_KHO' && order.trang_thai_don_hang !== 'HUY_HANG';

  const canCancelBeforeHandover =
    order.loai_don_hang === 'ONLINE' &&
    order.trang_thai_don_hang === 'CHO_LAY_HANG' &&
    order.trang_thai_dong_goi === 'DA_DONG_GOI' &&
    order.trang_thai_xuat_kho === 'DA_XUAT_KHO' &&
    !order.ngay_hoan_thanh &&
    deliveries.every((item) => ['CHO_GIAO', 'HUY_GIAO_HANG'].includes(item.trang_thai_giao_hang));

  const hasWarranty =
    counterDevices.length > 0 ||
    (order.thiet_bi_da_giao || []).length > 0 ||
    (order.thiet_bi_da_ban || []).length > 0 ||
    order.can_xac_minh_lich_su === true;
  const activeGroup = detailGroup === 'warranty' && !hasWarranty ? 'overview' : detailGroup;

  return (
    <section className="admin-order-detail" aria-busy={state.busy}>
      <header className="order-detail-hero">
        <div>
          <nav aria-label="Breadcrumb nội dung">
            <Link to="/admin/don-hang/danh-sach-don-hang">ĐƠN HÀNG</Link>
            <span>›</span>
            <Link to="/admin/don-hang/danh-sach-don-hang">DANH SÁCH ĐƠN HÀNG</Link>
            <span>›</span>
            <strong>{order.ma_don_hang}</strong>
          </nav>

          <div className="order-detail-heading">
            <h1>{order.ma_don_hang}</h1>
            <OrderStateBadge value={order.loai_don_hang} />
          </div>

          <p>{dateTime(order.ngay_tao)}</p>

          <p className="order-receive-method">
            {order.loai_don_hang === 'TAI_QUAY'
              ? 'BÁN TẠI QUẦY'
              : isShipping
                ? 'GIAO ĐẾN ĐỊA CHỈ KHÁCH HÀNG'
                : isPickup
                  ? 'KHÁCH NHẬN TẠI CỬA HÀNG'
                  : 'CHƯA XÁC ĐỊNH HÌNH THỨC NHẬN'}
          </p>

          <div className="order-detail-statuses">
            <OrderStateBadge value={orderDisplayStatus(order)} />
            <OrderStateBadge value={order.trang_thai_thanh_toan} />
            <OrderStateBadge value={order.trang_thai_dong_goi} />
            <OrderStateBadge value={order.trang_thai_xuat_kho} />
          </div>
        </div>

        <div className="order-detail-hero__actions admin-page-actions">
          {canEditOnlineOrder(order) && (
            <Action
              icon="edit"
              adminOnly={false}
              disabled={state.busy}
              click={() => navigate(`/admin/don-hang/dat-hang-online/${order.id}`)}
            >
              SỬA ĐƠN HÀNG
            </Action>
          )}

          {canCreateDelivery &&
            openOnlineOrder &&
            isShipping &&
            (!activeDelivery || activeDelivery.trang_thai_giao_hang === 'CHO_GIAO') && (
              <div className="order-handover-action">
                <AdminPageAction
                  compact
                  variant="operation"
                  icon="truck"
                  disabled={state.busy || !canStartDelivery}
                  onClick={beginDelivery}
                >
                  BẮT ĐẦU GIAO HÀNG
                </AdminPageAction>

                {!canStartDelivery && (
                  <small className="order-handover-warning" role="status">
                    {startDeliveryReasons.join(' ')}
                  </small>
                )}
              </div>
            )}

          {order.loai_don_hang === 'ONLINE' &&
            ['CHO_DUYET', 'CHO_HANG'].includes(order.trang_thai_don_hang) &&
            ['CHUA_THANH_TOAN', 'THANH_TOAN_MOT_PHAN', 'DA_THANH_TOAN'].includes(
              order.trang_thai_thanh_toan
            ) && (
              <Action icon="approve" disabled={state.busy} click={approve}>
                DUYỆT ĐƠN
              </Action>
            )}

          {openOnlineOrder && isPickup && (
            <div className="order-handover-action">
              <Action
                icon="approve"
                disabled={state.busy || !canConfirmPickup}
                click={() => open('pickup', 'XÁC NHẬN KHÁCH ĐÃ NHẬN TẠI CỬA HÀNG')}
              >
                XÁC NHẬN KHÁCH ĐÃ NHẬN
              </Action>

              {!canConfirmPickup && (
                <small className="order-handover-warning" role="status">
                  {pickupReasons.join(' ')}
                </small>
              )}
            </div>
          )}

          {openOnlineOrder &&
            isShipping &&
            activeDelivery?.trang_thai_giao_hang === 'DA_NHAN_HANG' && (
              <Action icon="truck" disabled={state.busy} click={() => deliveryStatus('DANG_GIAO')}>
                XÁC NHẬN ĐANG GIAO
              </Action>
            )}

          {openOnlineOrder &&
            isShipping &&
            activeDelivery?.trang_thai_giao_hang === 'DANG_GIAO' && (
              <Action
                icon="approve"
                disabled={state.busy}
                click={() => deliveryStatus('GIAO_THANH_CONG')}
              >
                KHÁCH ĐÃ NHẬN HÀNG
              </Action>
            )}

          {beforeExport &&
            order.loai_don_hang === 'ONLINE' &&
            ['CHO_DUYET', 'CHO_HANG', 'CHO_THANH_TOAN', 'CHO_DONG_GOI'].includes(
              order.trang_thai_don_hang
            ) && (
              <Action
                icon="cancel"
                danger
                disabled={state.busy}
                click={() => {
                  setState((s) => ({ ...s, error: '' }));
                  editingRef.current = true;
                  setIsCancelOpen(true);
                }}
              >
                HỦY ĐƠN HÀNG
              </Action>
            )}

          {canCancelBeforeHandover ? (
            <Action
              icon="cancel"
              danger
              disabled={state.busy || Boolean(orderAttempt.current)}
              click={() => open('cancelBeforeHandover', 'HỦY ĐƠN VÀ NHẬN LẠI HÀNG')}
            >
              HỦY ĐƠN VÀ NHẬN LẠI HÀNG
            </Action>
          ) : (
            order.loai_don_hang === 'ONLINE' &&
            order.trang_thai_xuat_kho === 'DA_XUAT_KHO' &&
            ['CHO_DONG_GOI', 'CHO_LAY_HANG', 'DANG_GIAO_HANG'].includes(
              order.trang_thai_don_hang
            ) && (
              <AdminPageAction compact variant="danger" icon="stop" disabled>
                ĐƠN ĐÃ XUẤT KHO - KHÔNG THỂ HỦY TRỰC TIẾP
              </AdminPageAction>
            )
          )}

          <AdminPageAction variant="utility" icon="back" onClick={backToOrderList}>
            Quay lại danh sách
          </AdminPageAction>
        </div>
      </header>

      {sync.error && (
        <p className="order-inline-warning order-sync-error" role="alert">
          Chưa đồng bộ được dữ liệu mới. Đang giữ thông tin của lần đọc trước. {sync.error}
        </p>
      )}

      {canCancelBeforeHandover && (
        <div className="order-cod-settlement">
          <strong>ĐÃ XUẤT KHO · CHƯA BÀN GIAO</strong>

          <p>
            Nếu khách hủy, dùng HỦY ĐƠN VÀ NHẬN LẠI HÀNG để kiểm tra và nhập lại hàng. Khoản hoàn
            tiền được xác định từ thực thu và ghi nhận riêng sau khi đã hoàn cho khách.
          </p>
        </div>
      )}

      {order.tiep_nhan?.thong_bao && (
        <div className="order-cod-settlement" role="status">
          <strong>
            {reservationExpired
              ? 'ĐÃ HẾT HẠN GIỮ TẠM'
              : paidWaitingApproval
                ? 'ĐÃ GHI NHẬN TIỀN — ĐANG XỬ LÝ'
                : order.tiep_nhan.nhan_giu_hang || 'TIẾP NHẬN VÀ GIỮ HÀNG'}
          </strong>

          <p>{order.tiep_nhan.thong_bao}</p>

          {order.han_giu_hang && <p>Giữ tạm đến: {dateTime(order.han_giu_hang)}.</p>}

          {order.tiep_nhan.han_xu_ly && (
            <p>
              {order.tiep_nhan.nhan_han_xu_ly}: {dateTime(order.tiep_nhan.han_xu_ly)}
              {order.tiep_nhan.qua_han_xu_ly && <strong> · QUÁ HẠN — CẦN NHÂN VIÊN XỬ LÝ</strong>}
            </p>
          )}

          {order.khuyen_mai?.trang_thai_ap_dung === 'DA_GIAI_PHONG' && (
            <p>
              Lượt ưu đãi cũ đã được giải phóng. Khi duyệt, hệ thống kiểm tra lại khả năng áp dụng;
              giá và quà của đơn chưa bị tự thay đổi.
            </p>
          )}
        </div>
      )}

      {order.loai_don_hang === 'ONLINE' && order.trang_thai_don_hang === 'CHO_HANG' && (
        <div className="order-cod-settlement" role="status">
          <strong>THEO DÕI HÀNG CỦA ĐƠN CHỜ HÀNG</strong>

          {canOperateOrder && canPay && order.phuong_thuc_thanh_toan === 'CHUYEN_KHOAN' && (
            <div className="order-operation-field">
              {(!waitingQr || waitingQr.status === 'DA_GHI_NHAN') && (
                <>
                  <label>
                    Số tiền chuyển khoản (đ)
                    <input
                      inputMode="numeric"
                      value={waitingQrAmount}
                      placeholder="Để trống để hệ thống tự tính"
                      onChange={(event) =>
                        setWaitingQrAmount(event.target.value.replace(/\D/g, ''))
                      }
                    />
                  </label>
                  <button
                    type="button"
                    className="order-action"
                    disabled={state.busy}
                    onClick={() =>
                      run(async () =>
                        setWaitingQr(await createWaitingOrderQr(order.id, waitingQrAmount))
                      )
                    }
                  >
                    TẠO QR CHUYỂN KHOẢN
                  </button>
                </>
              )}

              {waitingQr?.status === 'CHO_CHUYEN_KHOAN' && (
                <div>
                  <img src={waitingQr.qrUrl} width={220} alt="Mã QR chuyển khoản đơn chờ hàng" />
                  <p>
                    {money(waitingQr.amount)} · Nội dung {waitingQr.code}
                  </p>
                  <p role="status">Đang chờ ngân hàng báo có.</p>
                </div>
              )}

              {waitingQr?.status === 'DA_GHI_NHAN' && (
                <p role="status">Đã ghi nhận tiền chuyển khoản.</p>
              )}

              {waitingQr?.status === 'CAN_DOI_SOAT' && (
                <p role="alert">Cần đối soát giao dịch {waitingQr.code} trước khi thu tiếp.</p>
              )}
            </div>
          )}

          <Link
            className="order-action"
            to={`/admin/don-hang/cho-hang-can-xu-ly?order_id=${order.id}`}
          >
            LIÊN HỆ VÀ LỊCH XỬ LÝ
          </Link>

          {waitingHasReceivedMoney ? (
            waitingFullyReserved ? (
              <p>
                Đã giữ đủ hàng cho đơn. Nhân viên chọn DUYỆT ĐƠN để xác nhận thực hiện đơn hàng.
              </p>
            ) : (
              <p>
                Đơn đã nhận tiền. Hệ thống tự giữ số hàng đang có và tự giữ bổ sung khi hàng về. Đơn
                tiếp tục ở trạng thái CHỜ HÀNG cho đến khi nhân viên duyệt.
              </p>
            )
          ) : order.trang_thai_thanh_toan === 'CHUA_THANH_TOAN' ? (
            <p>
              Đơn chưa nhận tiền nên chưa tự giữ hàng. Sau khi ghi nhận thực nhận tiền cọc hoặc
              thanh toán, hệ thống sẽ tự kiểm tra và giữ hàng cho đơn.
            </p>
          ) : (
            <p>Chứng từ tiền cần được đối soát trước khi hệ thống tự giữ hàng cho đơn.</p>
          )}

          {waitingRows.length > 0 ? (
            <div style={{ overflowX: 'auto' }}>
              <table className="order-waiting-stock-table">
                <thead>
                  <tr>
                    <th>Sản phẩm / linh kiện</th>
                    <th>Cần</th>
                    <th>Đã giữ</th>
                    <th>Có thể bán</th>
                    <th>Chưa giữ</th>
                    <th>Cần nhập thêm</th>
                  </tr>
                </thead>

                <tbody>
                  {waitingRows.map((item) => (
                    <tr key={item.phien_ban_id}>
                      <td>
                        {item.ten_san_pham} · {item.ten_phien_ban}
                      </td>
                      <td>{item.so_luong_can ?? '—'}</td>
                      <td>{item.so_luong_da_giu ?? '—'}</td>
                      <td>{item.ton_co_the_ban ?? '—'}</td>
                      <td>{item.so_luong_con_can_giu ?? '—'}</td>
                      <td>{item.so_luong_thieu ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>Chưa tải được thông tin giữ hàng của đơn.</p>
          )}

          <p>Số liệu tự cập nhật định kỳ. Khi đủ hàng, chọn DUYỆT ĐƠN để xác nhận thực hiện đơn.</p>
        </div>
      )}

      {waitingCod && (
        <div className="order-cod-settlement-alert" role="status">
          <div className="order-cod-settlement-alert__badge">CHỜ NỘP COD</div>
          <div className="order-cod-settlement-alert__body">
            <strong>ĐÃ GIAO HÀNG — CHỜ ĐỐI TÁC VẬN CHUYỂN NỘP TIỀN COD</strong>
            <p>
              Khách đã nhận hàng và thanh toán COD cho đối tác giao hàng. Cửa hàng chưa ghi nhận
              thực nhận khoản tiền này nên đơn chưa hoàn thành.
            </p>
            <div className="order-cod-settlement-alert__guide">
              Vui lòng kiểm tra đối soát với đối tác giao hàng và bấm{' '}
              <strong>GHI NHẬN ĐỐI TÁC NỘP COD</strong> trong mục <strong>GIAO VẬN</strong> bên dưới
              khi đã nhận đủ tiền.
            </div>
          </div>
        </div>
      )}

      {state.error && (
        <p className="order-api-message order-api-message--error" role="alert">
          {state.error}
        </p>
      )}

      {orderAttempt.current && (
        <div className="order-pending-operation" role="status">
          <div>
            <strong>YÊU CẦU ĐANG CHỜ XÁC ĐỊNH KẾT QUẢ</strong>

            <p>Dữ liệu gửi được giữ nguyên. Bấm thử lại để gửi cùng mã yêu cầu.</p>
          </div>

          <button
            type="button"
            disabled={!canOperateOrder || state.busy}
            onClick={retryOrderOperation}
          >
            THỬ LẠI YÊU CẦU CŨ
          </button>
        </div>
      )}

      {cashAttempt.current && (
        <div className="order-pending-operation" role="status">
          <div>
            <strong>GIAO DỊCH TIỀN ĐANG CHỜ XÁC ĐỊNH KẾT QUẢ</strong>
            <p>Bấm thử lại để kiểm tra cùng yêu cầu đã gửi.</p>
          </div>

          <button
            type="button"
            disabled={!canOperateOrder || state.busy}
            onClick={retryCashOperation}
          >
            THỬ LẠI YÊU CẦU TIỀN
          </button>
        </div>
      )}

      <nav className="w-shell-tabs order-detail-tabs" aria-label="Các nhóm thông tin đơn hàng">
        {detailGroups
          .filter(([key]) => key !== 'warranty' || hasWarranty)
          .map(([key, title, Icon, controls]) => (
            <button
              type="button"
              key={key}
              aria-current={activeGroup === key ? 'page' : undefined}
              aria-controls={controls}
              onClick={() => setDetailGroup(key)}
            >
              <Icon size={16} aria-hidden="true" />
              {title}
            </button>
          ))}
      </nav>
      <div className="order-detail-content">
        <div className="order-detail-main">
          <Panel id="order-products" title="SẢN PHẨM TRONG ĐƠN" hidden={activeGroup !== 'overview'}>
            <div className="order-items-figma">
              <div
                className="order-record-scroll"
                tabIndex={0}
                role="region"
                aria-label="Sản phẩm và linh kiện trong đơn"
              >
                <table className="order-products-table order-items-figma__table order-record-table">
                  <colgroup>
                    <col className="order-items-figma__col-image" />
                    <col />
                    <col className="order-items-figma__col-barcode" />
                    <col className="order-items-figma__col-price" />
                    <col className="order-items-figma__col-quantity" />
                    <col className="order-items-figma__col-total" />
                  </colgroup>

                  <thead>
                    <tr>
                      <th>ẢNH</th>
                      <th>SẢN PHẨM / PHIÊN BẢN</th>
                      <th>MÃ VẠCH</th>
                      <th className="order-items-figma__number">ĐƠN GIÁ</th>
                      <th className="order-items-figma__number">SL</th>
                      <th className="order-items-figma__number">THÀNH TIỀN</th>
                    </tr>
                  </thead>

                  {(order.san_pham || []).map((item) => {
                    const isPc = item.loai_san_pham === 'BO_PC';

                    const productName = item.ten_san_pham || `Phiên bản #${item.phien_ban_id}`;

                    const variantName = String(item.ten_phien_ban || '').trim();

                    const showVariant =
                      variantName.length > 0 &&
                      variantName.toLocaleLowerCase('vi-VN') !==
                        String(productName).trim().toLocaleLowerCase('vi-VN');

                    const components = Array.isArray(item.thanh_phan) ? item.thanh_phan : [];

                    return (
                      <tbody key={item.chi_tiet_don_hang_id}>
                        <tr className={isPc ? 'order-items-figma__pc-row' : undefined}>
                          <td className="order-items-figma__photo">
                            <OrderProductImage item={item} />
                          </td>

                          <td>
                            <strong className="order-items-figma__name">{productName}</strong>

                            {showVariant && (
                              <span className="order-items-figma__variant">{variantName}</span>
                            )}

                            {isPc && (
                              <span className="order-items-figma__kind">
                                Bộ PC · {item.so_luong} bộ
                              </span>
                            )}

                            <OrderLineNotice item={item} />
                          </td>

                          <td className="order-items-figma__barcode">—</td>

                          <td className="order-items-figma__number">{money(item.don_gia)}</td>

                          <td className="order-items-figma__number">{item.so_luong}</td>

                          <td className="order-items-figma__number order-items-figma__amount">
                            <OrderLineAmount item={item} />
                          </td>
                        </tr>

                        {isPc && (
                          <tr className="order-items-figma__parts-row">
                            <td colSpan={6}>
                              <div className="order-items-figma__components">
                                <ComboContents items={components} order />
                              </div>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    );
                  })}
                </table>
              </div>
            </div>
          </Panel>

          <Panel
            id="order-promotions"
            title="KHUYẾN MẠI / ƯU ĐÃI"
            hidden={activeGroup !== 'overview'}
          >
            <OrderPromotionSummary order={order} showUsage />
          </Panel>
          <Panel id="order-notes" title="GHI CHÚ" hidden={activeGroup !== 'overview'}>
            <p className="order-note">{order.ghi_chu || 'Không có ghi chú.'}</p>
          </Panel>

          <Panel id="order-payment" title="THANH TOÁN" hidden={activeGroup !== 'payment'}>
            <dl className="order-detail-kv">
              <Info text="PHƯƠNG THỨC">{label(order.phuong_thuc_thanh_toan)}</Info>

              <Info text="TRẠNG THÁI">
                <OrderStateBadge value={order.trang_thai_thanh_toan} />
              </Info>

              <Info text="MÃ GIAO DỊCH GẦN NHẤT">{order.ma_giao_dich_thanh_toan || '—'}</Info>

              <Info text="ĐÃ THỰC THU">
                <span className="order-amount-text order-amount-text--received">
                  {order.doi_soat_thanh_toan?.co_du_can_cu === true &&
                  order.doi_soat_thanh_toan.so_tien_thuc_thu != null
                    ? money(order.doi_soat_thanh_toan.so_tien_thuc_thu)
                    : 'Chưa xác minh'}
                </span>
              </Info>

              {order.trang_thai_don_hang !== 'HUY_HANG' && (
                <Info text={waitingCod ? 'CHỜ ĐỐI TÁC NỘP COD' : 'CÒN PHẢI THU'}>
                  <span
                    className={
                      waitingCod
                        ? 'order-amount-text order-amount-text--cod'
                        : Number(order.doi_soat_thanh_toan?.so_tien_con_phai_thu) > 0
                          ? 'order-amount-text order-amount-text--due'
                          : ''
                    }
                  >
                    {order.doi_soat_thanh_toan?.co_du_can_cu === true &&
                    order.doi_soat_thanh_toan.so_tien_con_phai_thu != null
                      ? money(order.doi_soat_thanh_toan.so_tien_con_phai_thu)
                      : 'Chưa xác minh'}
                  </span>
                </Info>
              )}

              <Info text="ĐÃ HOÀN THEO ĐƠN HỦY">
                <span
                  className={
                    Number(order.doi_soat_thanh_toan?.so_tien_da_hoan) > 0
                      ? 'order-amount-text order-amount-text--refunded'
                      : ''
                  }
                >
                  {order.doi_soat_thanh_toan?.co_du_can_cu === true &&
                  order.doi_soat_thanh_toan.so_tien_da_hoan != null
                    ? money(order.doi_soat_thanh_toan.so_tien_da_hoan)
                    : 'Chưa xác minh'}
                </span>
              </Info>
            </dl>

            {order.doi_soat_thanh_toan?.co_du_can_cu !== true && (
              <p className="order-inline-warning" role="status">
                Chưa đủ căn cứ đối soát các khoản thu của đơn.
              </p>
            )}

            {order.doi_soat_thanh_toan?.co_du_can_cu === true &&
              order.doi_soat_thanh_toan.phieu_thu?.length > 0 && (
                <details className="order-collapsible-panel" open>
                  <summary className="order-collapsible-summary">
                    <span>Lịch sử thu tiền</span>
                    <span className="order-count-pill">
                      {order.doi_soat_thanh_toan.phieu_thu.length}
                    </span>
                  </summary>

                  <div
                    className="order-record-scroll"
                    tabIndex={0}
                    role="region"
                    aria-label="Bảng lịch sử thu tiền"
                  >
                    <table className="order-receipts-table order-record-table">
                      <thead>
                        <tr>
                          <th>MÃ PHIẾU THU</th>
                          <th>PHƯƠNG THỨC</th>
                          <th>THỜI GIAN GHI NHẬN</th>
                          <th className="align-right">SỐ TIỀN</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(order?.doi_soat_thanh_toan?.phieu_thu || []).map((receipt) => (
                          <tr key={receipt.id}>
                            <td>
                              <AdminLink
                                to={'/admin/so-quy-tien-mat/phieu-thu/' + receipt.id}
                                className="order-receipt-code"
                              >
                                {receipt.ma_phieu}
                              </AdminLink>
                            </td>
                            <td>
                              <span
                                className={`order-payment-method-badge order-payment-method-badge--${getPaymentMethodBadgeClass(receipt.phuong_thuc_thanh_toan)}`}
                              >
                                {label(receipt.phuong_thuc_thanh_toan)}
                              </span>
                            </td>
                            <td className="order-receipt-date">
                              {dateTime(receipt.ngay_ghi_nhan)}
                            </td>
                            <td className="align-right order-receipt-amount">
                              {money(receipt.so_tien)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              )}

            {canPay &&
              (order.trang_thai_don_hang === 'HUY_HANG' ? (
                <details className="order-collapsible-panel order-late-payment">
                  <summary className="order-collapsible-summary">Ghi nhận tiền đến muộn</summary>

                  <div className="order-late-payment__body">
                    <p>
                      Chỉ ghi nhận khi đã đối chiếu và xác nhận thực nhận tiền. Đơn vẫn ở trạng thái
                      đã hủy. Khoản cần hoàn cho khách được theo dõi bên dưới.
                    </p>

                    <Action
                      disabled={
                        state.busy || Boolean(orderAttempt.current) || Boolean(cashAttempt.current)
                      }
                      click={() => payment()}
                    >
                      GHI NHẬN TIỀN ĐẾN MUỘN
                    </Action>
                  </div>
                </details>
              ) : (
                <div className="order-panel-actions">
                  <Action
                    disabled={
                      state.busy || Boolean(orderAttempt.current) || Boolean(cashAttempt.current)
                    }
                    click={() => payment()}
                  >
                    GHI NHẬN THU TIỀN
                  </Action>
                </div>
              ))}

            <OrderRefundPanel
              order={order}
              data={screen.hoan_tien}
              canWrite={canOperateOrder}
              busy={state.busy || Boolean(orderAttempt.current) || Boolean(cashAttempt.current)}
              perform={run}
              onEditingChange={onRefundEditing}
            />
          </Panel>

          <Panel
            id="order-warehouse"
            title="ĐÓNG GÓI VÀ XUẤT KHO"
            hidden={activeGroup !== 'warehouse'}
          >
            <div className="order-fulfillment-grid">
              <div>
                <span>ĐÓNG GÓI</span>
                <OrderStateBadge value={order.trang_thai_dong_goi} />
              </div>
              <div>
                <span>XUẤT KHO</span>
                <OrderStateBadge value={order.trang_thai_xuat_kho} />
              </div>
            </div>
            {beforeExport &&
              order.loai_don_hang === 'ONLINE' &&
              order.trang_thai_don_hang === 'CHO_DONG_GOI' &&
              ['CHUA_DONG_GOI', 'HUY_DONG_GOI'].includes(order.trang_thai_dong_goi) && (
                <div className="order-panel-actions">
                  <Action disabled={state.busy} click={fulfillment}>
                    BẮT ĐẦU ĐÓNG GÓI
                  </Action>
                </div>
              )}
            {beforeExport && order.trang_thai_dong_goi === 'DANG_DONG_GOI' && (
              <div className="order-panel-actions">
                {orderNeedsSerial && (
                  <Action disabled={state.busy} click={packingSerials}>
                    CHỌN / ĐỔI SERIAL ĐÓNG GÓI
                  </Action>
                )}

                <Action disabled={state.busy} click={() => open('packed', 'HOÀN TẤT ĐÓNG GÓI')}>
                  HOÀN TẤT ĐÓNG GÓI
                </Action>

                <Action
                  secondary
                  disabled={state.busy}
                  click={() => open('cancelPacking', 'HỦY ĐÓNG GÓI')}
                >
                  HỦY ĐÓNG GÓI
                </Action>
              </div>
            )}
            {beforeExport && order.trang_thai_dong_goi === 'DA_DONG_GOI' && (
              <div className="order-panel-actions">
                <Action disabled={state.busy} click={warehouseExport}>
                  CHUẨN BỊ XUẤT KHO
                </Action>

                <Action
                  secondary
                  disabled={state.busy}
                  click={() => open('cancelPacking', 'HỦY ĐÓNG GÓI')}
                >
                  HỦY ĐÓNG GÓI
                </Action>
              </div>
            )}
          </Panel>
          <div id="order-documents" hidden={activeGroup !== 'warehouse'}>
            <DocumentPanel
              key={`order-${order.id}`}
              mode="order"
              id={order.id}
              canWrite={canOperateOrder}
              locked={
                state.busy ||
                Boolean(dialog) ||
                isCancelOpen ||
                Boolean(orderAttempt.current) ||
                Boolean(cashAttempt.current)
              }
              onEditingChange={onDocumentEditing}
            />
          </div>

          <Panel id="order-delivery" title="GIAO VẬN" hidden={activeGroup !== 'delivery'}>
            {deliveries.length ? (
              deliveries.map((item) => (
                <div key={item.id} className="order-delivery-item">
                  <dl className="order-detail-kv">
                    {deliveries.length > 1 && (
                      <Info text="MÃ PHIẾU">
                        <button
                          type="button"
                          className="order-shipment-link"
                          onClick={() => navigate(`/admin/don-hang/quan-ly-giao-hang/${item.id}`)}
                        >
                          {item.ma_phieu_giao_hang || `Phiếu #${item.id}`}
                        </button>
                      </Info>
                    )}

                    <Info text="ĐƠN VỊ VẬN CHUYỂN">
                      {item.ten_doi_tac_van_chuyen ||
                        options.partners.find(
                          (partner) => partner.id === item.doi_tac_van_chuyen_id
                        )?.ten_doi_tac ||
                        '—'}
                    </Info>

                    <Info text="MÃ VẬN ĐƠN">
                      <span className={item.ma_van_don ? 'order-tracking-num' : 'order-alert-text'}>
                        {item.ma_van_don || 'CHƯA CÓ MÃ VẬN ĐƠN'}
                      </span>
                    </Info>

                    <Info text="TRẠNG THÁI">{label(item.trang_thai_giao_hang)}</Info>

                    <Info text="PHÍ GIAO HÀNG">{money(order.phi_giao_hang)}</Info>

                    {((item.tien_thu_ho_cod != null && Number(item.tien_thu_ho_cod) > 0) ||
                      order.phuong_thuc_thanh_toan === 'COD') && (
                      <>
                        <Info text="TIỀN THU HỘ (COD)">
                          <strong className="order-cod-amount">
                            {money(
                              item.tien_thu_ho_cod != null
                                ? item.tien_thu_ho_cod
                                : order.tong_thanh_toan
                            )}
                          </strong>
                        </Info>
                        <Info text="ĐỐI SOÁT COD">
                          {order.da_ghi_nhan_thu_cod === true ? (
                            <span className="order-cod-status-badge order-cod-status-badge--success">
                              ĐÃ THU COD TỪ ĐỐI TÁC
                            </span>
                          ) : canCollectCod(item) ? (
                            <span className="order-cod-status-badge order-cod-status-badge--waiting">
                              CHỜ ĐỐI TÁC NỘP COD
                            </span>
                          ) : (
                            <span className="order-cod-status-badge order-cod-status-badge--neutral">
                              CHƯA ĐỐI SOÁT
                            </span>
                          )}
                        </Info>
                      </>
                    )}
                  </dl>

                  {canCollectCod(item) && (
                    <div className="order-cod-collection-box">
                      <div className="order-cod-collection-box__content">
                        <div className="order-cod-collection-box__title">
                          ĐỐI TÁC ĐÃ GIAO HÀNG — CẦN THU COD
                        </div>
                        <div className="order-cod-collection-box__amount-row">
                          <span>Số tiền COD cần nhận:</span>
                          <strong>
                            {money(
                              item.tien_thu_ho_cod || paymentContext?.so_tien_con_phai_thu || 0
                            )}
                          </strong>
                        </div>
                        <p className="order-cod-collection-box__desc">
                          Xác nhận khi đối tác giao hàng đã thực sự nộp số tiền thu hộ trên về quỹ
                          cửa hàng.
                        </p>
                      </div>
                      <div className="order-cod-collection-box__action">
                        <Action disabled={state.busy} click={() => payment(item)}>
                          GHI NHẬN ĐỐI TÁC NỘP COD
                        </Action>
                      </div>
                    </div>
                  )}
                </div>
              ))
            ) : (
              <dl className="order-detail-kv">
                <Info text="ĐƠN VỊ VẬN CHUYỂN">—</Info>
                <Info text="MÃ VẬN ĐƠN">—</Info>
                <Info text="PHÍ GIAO HÀNG">{money(order.phi_giao_hang)}</Info>
                {order.phuong_thuc_thanh_toan === 'COD' && (
                  <Info text="TIỀN THU HỘ (COD)">{money(order.tong_thanh_toan)}</Info>
                )}
              </dl>
            )}
          </Panel>

          {hasWarranty && (
            <Panel
              id="order-warranty"
              title="THIẾT BỊ VÀ BẢO HÀNH"
              hidden={activeGroup !== 'warranty'}
            >
              <div className="order-warranty">
                {counterInspectionClosed && (
                  <p className="order-note">
                    Đã kết thúc kiểm tra tại quầy. Lỗi phát sinh tiếp theo xử lý qua bảo hành.
                  </p>
                )}

                {canCounterExchange && counterDevices.length > 0 && (
                  <div className="order-panel-actions">
                    <Action
                      secondary
                      disabled={
                        state.busy || Boolean(orderAttempt.current) || Boolean(cashAttempt.current)
                      }
                      click={() => open('completeCounterInspection', 'KẾT THÚC KIỂM TRA TẠI QUẦY')}
                    >
                      KẾT THÚC KIỂM TRA TẠI QUẦY
                    </Action>
                  </div>
                )}

                {counterDevices.length > 0 && (
                  <>
                    <h3>Thiết bị hiện hành</h3>

                    <div
                      className="order-record-scroll"
                      tabIndex={0}
                      role="region"
                      aria-label="Bảng thiết bị hiện hành"
                    >
                      <table className="order-current-devices-table order-record-table">
                        <thead>
                          <tr>
                            <th>Mã theo dõi</th>
                            <th>Serial / nhận dạng</th>
                            <th>Số lần đã đổi</th>
                            <th>Thao tác</th>
                          </tr>
                        </thead>

                        <tbody>
                          {counterDevices.map((device) => {
                            const count = Array.isArray(device.chuoi_thay_the)
                              ? device.chuoi_thay_the.length
                              : 0;

                            return (
                              <tr key={device.thiet_bi_id}>
                                <td>{device.ma_theo_doi}</td>

                                <td>{device.so_serial || device.dau_hieu_nhan_dang || '-'}</td>

                                <td>{count}</td>

                                <td>
                                  {canCounterExchange ? (
                                    <Action
                                      disabled={
                                        state.busy ||
                                        Boolean(orderAttempt.current) ||
                                        Boolean(cashAttempt.current)
                                      }
                                      click={() => openCounterExchange(device)}
                                    >
                                      {count > 0
                                        ? 'GHI NHẬN LỖI VÀ ĐỔI TIẾP'
                                        : 'ĐỔI 1-1 LỖI TẠI QUẦY'}
                                    </Action>
                                  ) : (
                                    '—'
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}

                <details className="order-collapsible-panel order-original-devices">
                  <summary className="order-collapsible-summary">Thiết bị của lần xuất gốc</summary>
                  <SoldDevices order={order} />
                </details>

                <DeviceExchangeHistory order={order} />
              </div>
            </Panel>
          )}

          <Panel id="order-history" title="LỊCH SỬ XỬ LÝ" hidden={activeGroup !== 'history'}>
            {history.length ? (
              <ol className="order-timeline">
                {history.map((event) => (
                  <li className="order-timeline__item" key={event.id}>
                    <time dateTime={event.ngay_thuc_hien}>
                      {dateTime(event.ngay_thuc_hien, 'medium')}
                    </time>
                    <strong>{event.mo_ta}</strong>
                    <p>{event.nguoi_thuc_hien}</p>

                    <div className="order-detail-statuses">
                      <OrderStateBadge value={event.trang_thai_don_hang} />

                      <OrderStateBadge value={event.trang_thai_dong_goi} />

                      <OrderStateBadge value={event.trang_thai_xuat_kho} />

                      {event.trang_thai_giao_hang && (
                        <span className="order-history-delivery">
                          <span className="order-history-delivery__label">Giao hàng</span>

                          <OrderStateBadge value={event.trang_thai_giao_hang} />
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="order-note">Chưa có lịch sử xử lý được ghi nhận.</p>
            )}
          </Panel>
        </div>
        <aside className="order-detail-sidebar">
          <Panel title="KHÁCH HÀNG">
            <dl className="order-sidebar-kv">
              <Info text="HỌ TÊN">{order.ten_khach_hang || '—'}</Info>
              <Info text="SỐ ĐIỆN THOẠI">{order.so_dien_thoai_khach_hang || '—'}</Info>
            </dl>
          </Panel>
          <Panel title="NGƯỜI NHẬN">
            <dl className="order-sidebar-kv">
              <Info text="TÊN NGƯỜI NHẬN">{order.ten_nguoi_nhan || '—'}</Info>
              <Info text="SỐ ĐIỆN THOẠI">{order.sdt_nguoi_nhan || '—'}</Info>
              <Info text="ĐỊA CHỈ GIAO HÀNG">{order.dia_chi_giao_hang || '—'}</Info>
            </dl>
          </Panel>
          <Panel title="TỔNG KẾT">
            <dl className="order-summary">
              <Info text="TIỀN HÀNG">{money(order.tong_tien_hang)}</Info>
              <Info text="CHIẾT KHẤU">
                {order.tien_chiet_khau == null || Number(order.tien_chiet_khau) === 0
                  ? '—'
                  : money(order.tien_chiet_khau)}
              </Info>

              <Info text="VAT">
                {order.tong_tien_vat == null ? '—' : money(order.tong_tien_vat)}
              </Info>

              <Info text="PHÍ GIAO HÀNG">{money(order.phi_giao_hang)}</Info>
              <div className="order-summary-total">
                <dt>
                  {order.trang_thai_don_hang === 'HUY_HANG'
                    ? 'GIÁ TRỊ ĐƠN TRƯỚC KHI HỦY'
                    : 'TỔNG GIÁ TRỊ ĐƠN'}
                </dt>
                <dd>{money(order.tong_thanh_toan)}</dd>
              </div>
            </dl>
          </Panel>
        </aside>
      </div>
      {canOperateOrder && isCancelOpen && (
        <div
          className="order-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setIsCancelOpen(false);
          }}
        >
          <section
            className="order-cancel-modal"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="cancel-order-title"
          >
            <header>
              <h2 id="cancel-order-title">HỦY ĐƠN HÀNG</h2>
            </header>
            <div className="order-cancel-modal__body">
              <label htmlFor="cancel-reason">LÝ DO HỦY</label>
              <textarea
                id="cancel-reason"
                required
                maxLength={255}
                disabled={state.busy || Boolean(orderAttempt.current)}
                value={cancelReason}
                onChange={(event) => setCancelReason(event.target.value)}
                placeholder="Nhập lý do hủy đơn..."
                autoFocus
              />
            </div>
            {state.error && (
              <p className="order-api-message order-api-message--error" role="alert">
                {state.error}
              </p>
            )}
            <footer>
              <button
                type="button"
                className="order-action order-action--back"
                disabled={state.busy}
                onClick={() => setIsCancelOpen(false)}
              >
                QUAY LẠI
              </button>
              <button
                type="button"
                className="order-action order-action--confirm-cancel"
                disabled={state.busy || !cancelReason.trim()}
                onClick={cancel}
              >
                XÁC NHẬN HỦY ĐƠN
              </button>
            </footer>
          </section>
        </div>
      )}

      {!canUseDialog ? null : dialog?.type === 'cancelBeforeHandover' ? (
        <ShipmentReturnDialog
          delivery={{ id: order.id }}
          beforeHandover
          requirementsUrl={
            `/api/v1/admin/orders/${encodeURIComponent(order.id)}` +
            '/pre-handover-return-requirements'
          }
          busy={state.busy}
          error={state.error}
          close={() => {
            if (!state.busy && !orderAttempt.current) {
              setDialog(null);
            }
          }}
          submit={(_method, _suffix, body) => {
            if (orderAttempt.current) {
              return retryOrderOperation();
            }

            return run(() => sendOrderOperation('cancelBeforeHandover', body));
          }}
        />
      ) : dialog?.type === 'packingSerials' ? (
        <ExportOrderDialog
          mode="packing"
          order={order}
          dialog={dialog}
          setDialog={setDialog}
          warehouses={options.warehouses}
          busy={state.busy}
          error={state.error}
          submit={(body) => {
            if (orderAttempt.current) {
              return retryOrderOperation();
            }

            return run(() => sendOrderOperation('packingSerials', body));
          }}
        />
      ) : dialog?.type === 'export' ? (
        <OrderModal
          title="XÁC NHẬN XUẤT KHO"
          subtitle="XUẤT THEO PHÂN BỔ ĐÃ CHỐT KHI ĐÓNG GÓI"
          className="order-export-modal"
          showClose
          cancelLabel="HỦY"
          confirmLabel="XÁC NHẬN XUẤT KHO"
          close={() => setDialog(null)}
          busy={state.busy}
          error={state.error}
          disabled={!dialog.confirmed || !dialog.exportBody}
          submit={() => {
            if (orderAttempt.current) {
              return retryOrderOperation();
            }

            return run(() => sendOrderOperation('export', dialog.exportBody));
          }}
        >
          <p>
            Đơn hàng: <strong>{order.ma_don_hang}</strong>
          </p>

          <p>
            Số dòng hàng: <strong>{dialog.exportBody.items.length}</strong>
          </p>

          {dialog.serialCount > 0 && (
            <p>
              Số serial đã chốt: <strong>{dialog.serialCount}</strong>
            </p>
          )}

          <p>Hệ thống sử dụng phân bổ đã lưu khi đóng gói để xuất kho.</p>

          <label className="order-operation-confirm">
            <input
              type="checkbox"
              disabled={state.busy}
              checked={Boolean(dialog.confirmed)}
              onChange={(event) => {
                const checked = event.target.checked;

                setDialog((current) => ({
                  ...current,
                  confirmed: checked,
                }));
              }}
            />

            <span>Xác nhận xuất kho đơn hàng này.</span>
          </label>
        </OrderModal>
      ) : dialog?.type === 'startDelivery' ? (
        <StartDeliveryDialog
          key={order.id}
          order={order}
          defaultFee="0"
          busy={state.busy}
          error={state.error}
          close={() => setDialog(null)}
          submit={(partnerId, fee, tracking) =>
            run(() => startOrderDelivery(order.id, partnerId, fee, tracking), canCreateDelivery)
          }
        />
      ) : (
        dialog && (
          <OrderActionDialog
            dialog={dialog}
            setDialog={setDialog}
            order={order}
            busy={state.busy}
            error={state.error}
            submit={submitAction}
          />
        )
      )}
    </section>
  );
}

function ExchangeHistoryCard({ root, identity }) {
  const pagination = useDetailTablePagination(root?.chuoi_thay_the || []);

  return (
    <div className="order-exchange-root-card">
      <div className="order-subsection-bar">
        <div className="order-subsection-title">
          <span>LỊCH SỬ ĐỔI THIẾT BỊ — {root.so_serial || root.ma_theo_doi}</span>
        </div>
      </div>

      <div
        className="order-record-scroll"
        tabIndex={0}
        role="region"
        aria-label="Bảng lịch sử đổi thiết bị"
      >
        <table className="order-devices-table order-record-table">
          <thead>
            <tr>
              <th style={{ width: '48px' }}>LẦN</th>
              <th>THIẾT BỊ ĐƯỢC NHẬN LẠI</th>
              <th>THIẾT BỊ THAY THẾ</th>
              <th>PHIẾU XỬ LÝ</th>
              <th>BÀN GIAO / NHÂN VIÊN</th>
              <th>LÝ DO</th>
            </tr>
          </thead>

          <tbody>
            {(root?.chuoi_thay_the || []).map((edge, index) => {
              const isCurrent =
                root.thiet_bi_hien_hanh_id != null &&
                String(edge.thiet_bi_moi_id) === String(root.thiet_bi_hien_hanh_id);

              const isLast = index === (root.chuoi_thay_the || []).length - 1;

              const status = isCurrent
                ? 'Thiết bị hiện hành'
                : isLast && root.thiet_bi_cuoi_chuoi_da_tra === true
                  ? 'Đã nhận trả'
                  : isLast
                    ? 'Cần xác minh quyền hiện hành'
                    : 'Đã thay thế ở lần tiếp theo';

              return (
                <tr key={edge.phieu_bao_hanh_id}>
                  <td>
                    <span className="order-round-number">{edge.lan_doi}</span>
                  </td>

                  <td>{identity(edge.thiet_bi_cu)}</td>

                  <td>
                    {identity(edge.thiet_bi_moi)}
                    <span
                      className={`order-exchange-status-pill ${
                        isCurrent ? 'order-exchange-status-pill--current' : ''
                      }`}
                    >
                      {status}
                    </span>
                  </td>

                  <td>
                    <Link
                      to={'/admin/bao-hanh/chi-tiet/' + edge.phieu_bao_hanh_id}
                      className="order-warranty-link"
                    >
                      {edge.ma_phieu_bao_hanh || '#' + edge.phieu_bao_hanh_id}
                    </Link>
                  </td>

                  <td>
                    <div className="order-exchange-handover">
                      <span className="order-exchange-time">
                        {edge.ngay_ban_giao
                          ? dateTime(edge.ngay_ban_giao)
                          : 'Chưa ghi nhận thời điểm'}
                      </span>
                      <small className="order-exchange-staff">
                        {edge.nguoi_thuc_hien || 'Chưa ghi nhận nhân viên'}
                      </small>
                    </div>
                  </td>

                  <td>
                    <span className="order-exchange-reason">
                      {edge.ly_do || 'Chưa ghi nhận lý do'}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DeviceExchangeHistory({ order }) {
  const roots = (Array.isArray(order.thiet_bi_da_ban) ? order.thiet_bi_da_ban : []).filter(
    (device) => Array.isArray(device.chuoi_thay_the) && device.chuoi_thay_the.length
  );

  if (!roots.length && !order.can_xac_minh_lich_su) return null;

  const identity = (device) => (
    <div className="order-device-identity">
      <strong>{device?.so_serial || device?.dau_hieu_nhan_dang || '-'}</strong>
      <small className="order-device-code">{device?.ma_theo_doi || '—'}</small>
    </div>
  );

  return (
    <div className="order-exchange-history-wrapper">
      {order.can_xac_minh_lich_su === true && (
        <p role="alert" className="order-alert-text order-exchange-warning">
          Lịch sử thiết bị cần đối soát. Chỉ hiển thị các chuỗi đã xác minh được.
        </p>
      )}

      {roots.map((root) => (
        <div key={root.thiet_bi_id} className="order-exchange-root-card">
          <div className="order-subsection-bar">
            <div className="order-subsection-title">
              <span>LỊCH SỬ ĐỔI THIẾT BỊ — {root.so_serial || root.ma_theo_doi}</span>
            </div>
          </div>

          <div
            className="order-record-scroll"
            tabIndex={0}
            role="region"
            aria-label="Bảng lịch sử đổi thiết bị"
          >
            <table className="order-devices-table order-record-table">
              <thead>
                <tr>
                  <th style={{ width: '48px' }}>LẦN</th>
                  <th>THIẾT BỊ ĐƯỢC NHẬN LẠI</th>
                  <th>THIẾT BỊ THAY THẾ</th>
                  <th>PHIẾU XỬ LÝ</th>
                  <th>BÀN GIAO / NHÂN VIÊN</th>
                  <th>LÝ DO</th>
                </tr>
              </thead>

              <tbody>
                {root.chuoi_thay_the.map((edge, index) => {
                  const isCurrent =
                    root.thiet_bi_hien_hanh_id != null &&
                    String(edge.thiet_bi_moi_id) === String(root.thiet_bi_hien_hanh_id);

                  const isLast = index === root.chuoi_thay_the.length - 1;

                  const status = isCurrent
                    ? 'Thiết bị hiện hành'
                    : isLast && root.thiet_bi_cuoi_chuoi_da_tra === true
                      ? 'Đã nhận trả'
                      : isLast
                        ? 'Cần xác minh quyền hiện hành'
                        : 'Đã thay thế ở lần tiếp theo';

                  return (
                    <tr key={edge.phieu_bao_hanh_id}>
                      <td>
                        <span className="order-round-number">{edge.lan_doi}</span>
                      </td>

                      <td>{identity(edge.thiet_bi_cu)}</td>

                      <td>
                        {identity(edge.thiet_bi_moi)}
                        <span
                          className={`order-exchange-status-pill ${
                            isCurrent ? 'order-exchange-status-pill--current' : ''
                          }`}
                        >
                          {status}
                        </span>
                      </td>

                      <td>
                        <AdminLink
                          to={'/admin/bao-hanh/chi-tiet/' + edge.phieu_bao_hanh_id}
                          className="order-warranty-link"
                        >
                          {edge.ma_phieu_bao_hanh || '#' + edge.phieu_bao_hanh_id}
                        </AdminLink>
                      </td>

                      <td>
                        <div className="order-exchange-handover">
                          <span className="order-exchange-time">
                            {edge.ngay_ban_giao
                              ? dateTime(edge.ngay_ban_giao)
                              : 'Chưa ghi nhận thời điểm'}
                          </span>
                          <small className="order-exchange-staff">
                            {edge.nguoi_thuc_hien || 'Chưa ghi nhận nhân viên'}
                          </small>
                        </div>
                      </td>

                      <td>
                        <span className="order-exchange-reason">
                          {edge.ly_do || 'Chưa ghi nhận lý do'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}

function getPaymentMethodBadgeClass(method) {
  const m = String(method || '').toUpperCase();
  if (m === 'TIEN_MAT' || m.includes('TIỀN MẶT') || m.includes('TIEN MAT') || m === 'CASH')
    return 'cash';
  if (
    m === 'CHUYEN_KHOAN' ||
    m.includes('CHUYỂN KHOẢN') ||
    m.includes('CHUYEN KHOAN') ||
    m === 'BANK'
  )
    return 'bank';
  if (m === 'THE' || m.includes('THẺ') || m === 'CARD' || m === 'POS') return 'card';
  if (m.includes('COD')) return 'cod';
  if (m.includes('VNPAY') || m.includes('MOMO') || m.includes('ZALOPAY') || m.includes('VIETQR'))
    return 'ewallet';
  return 'default';
}

function Action({
  children,
  click,
  icon,
  danger = false,
  secondary = false,
  disabled = false,
  adminOnly = true,
}) {
  const access = useAdminPermissions()?.access;
  const allowed = adminOnly
    ? hasSystemAdminPermission(access, 'don_hang', 'sua')
    : hasAdminPermission(access, 'don_hang', 'sua');

  if (!allowed) return null;

  if (icon) {
    return (
      <AdminPageAction
        variant={danger ? 'danger' : secondary ? 'secondary' : 'operation'}
        icon={icon}
        disabled={disabled}
        onClick={click}
      >
        {children}
      </AdminPageAction>
    );
  }

  return (
    <button
      type="button"
      disabled={disabled}
      className={`order-action ${danger ? 'order-action--danger' : secondary ? 'order-action--secondary' : 'order-action--black'}`}
      onClick={click}
    >
      {children}
    </button>
  );
}
function Panel({ title, children, id, hidden }) {
  return (
    <section className="order-detail-panel" id={id} hidden={hidden}>
      <h2>
        <span />
        {title}
      </h2>
      {children}
    </section>
  );
}

function Info({ text, children }) {
  return (
    <div>
      <dt>{text}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function OrderActionDialog({ dialog, setDialog, order, busy, error, submit }) {
  const change = (key, value) =>
    setDialog((current) => ({
      ...current,
      [key]: value,
    }));

  const receiving = dialog.type === 'payment';
  const refunding = dialog.type === 'refund';
  const monetary = receiving || refunding;

  const field = (caption, key, type = 'text', extra = {}) => (
    <label className="order-operation-field">
      <span>{caption}</span>
      <input
        type={type}
        value={dialog[key] ?? ''}
        onChange={(event) => change(key, event.target.value)}
        {...extra}
      />
    </label>
  );

  return (
    <OrderModal
      title={dialog.title}
      close={() => setDialog(null)}
      busy={busy}
      submit={submit}
      error={error}
      disabled={
        !dialog.confirmed ||
        (receiving &&
          (!Number.isSafeInteger(Number(dialog.amount)) ||
            Number(dialog.amount) <= 0 ||
            Number(dialog.amount) > Number(dialog.maxAmount)))
      }
    >
      {dialog.type === 'approve' && (
        <p className="order-delivery-description">
          Xác nhận đã kiểm tra nhu cầu của khách và đồng ý thực hiện đơn. Hệ thống kiểm tra lại ưu
          đãi và tồn kho; đủ hàng thì giữ để đóng gói, thiếu hàng thì chuyển chờ hàng.
        </p>
      )}

      <p>{order.ma_don_hang}</p>

      {dialog.type === 'counterExchange' && dialog.exchangeCount > 0 && (
        <p className="order-alert-text">
          Thiết bị hiện hành đã qua {dialog.exchangeCount} lần đổi. Chỉ xác nhận khi chính thiết bị
          này vừa được kiểm tra và phát hiện lỗi tại quầy. Nhập lý do của lần lỗi mới; thao tác sẽ
          tạo thêm một phiếu và giữ lịch sử các lần cũ.
        </p>
      )}

      {dialog.type === 'completeCounterInspection' && (
        <p>
          Xác nhận đã kiểm tra và bàn giao các thiết bị hiện hành của đơn cho khách. Sau bước này,
          chức năng đổi lỗi tại quầy của đơn sẽ khóa; lỗi phát sinh tiếp theo xử lý qua bảo hành.
        </p>
      )}

      {dialog.type === 'counterExchange' && (
        <>
          <p>
            Thiết bị: <strong>{dialog.deviceLabel}</strong>
            {' — '}
            {dialog.oldTracking}
            {dialog.oldSerial ? ` — Serial: ${dialog.oldSerial}` : ''}
          </p>

          {dialog.serialManaged
            ? field('SERIAL THIẾT BỊ MỚI', 'newSerial', 'text', {
                required: true,
                maxLength: 100,
              })
            : field('DẤU HIỆU NHẬN DẠNG THIẾT BỊ MỚI', 'newIdentification', 'text', {
                required: true,
                maxLength: 255,
              })}

          {field('MÔ TẢ LỖI PHÁT HIỆN TẠI QUẦY', 'reason', 'text', {
            required: true,
            maxLength: 255,
          })}

          {field('TÊN NGƯỜI LIÊN HỆ', 'contactName', 'text', {
            required: true,
            maxLength: 100,
          })}

          {field('SỐ ĐIỆN THOẠI LIÊN HỆ', 'contactPhone', 'tel', {
            required: true,
            maxLength: 16,
            pattern: '\\+?[0-9]{8,15}',
          })}

          <p>
            Đơn và khoản thanh toán được giữ nguyên. Thiết bị mới tiếp tục mốc bảo hành của đơn gốc.
          </p>
        </>
      )}

      {receiving && order.trang_thai_don_hang === 'HUY_HANG' && (
        <p role="status" className="order-late-payment__notice">
          Khoản tiền được ghi nhận để xử lý hoàn cho khách. Đơn hàng vẫn giữ trạng thái đã hủy.
        </p>
      )}

      {monetary && (
        <div className="order-operation-monetary-card">
          {receiving && (
            <div className="order-operation-monetary-summary">
              <div className="order-operation-summary-row">
                <span>Nguồn thu:</span>
                <strong>
                  {dialog.source === 'KHACH_HANG' ? 'Khách hàng' : 'Đối tác giao hàng'}
                </strong>
              </div>

              <div className="order-operation-summary-row">
                <span>
                  {dialog.source === 'DOI_TAC_GIAO_HANG'
                    ? 'COD cần ghi nhận:'
                    : order.trang_thai_don_hang === 'HUY_HANG'
                      ? 'Giới hạn ghi nhận tiền đến muộn:'
                      : 'Còn phải thu:'}
                </span>
                <strong className="order-operation-amount-highlight">
                  {money(dialog.maxAmount)}
                </strong>
              </div>

              {field('SỐ TIỀN THỰC NHẬN LẦN NÀY (đ) *', 'amount', 'number', {
                required: true,
                min: 1,
                max: dialog.maxAmount,
                step: 1,
                disabled: busy || dialog.source === 'DOI_TAC_GIAO_HANG',
              })}
            </div>
          )}

          {refunding && (
            <div className="order-operation-refund-note">
              Số tiền hoàn do hệ thống xác định từ khoản đã thu.
            </div>
          )}

          <label className="order-operation-field">
            <span>PHƯƠNG THỨC *</span>
            <FormDropdown
              aria-label="PHƯƠNG THỨC"
              required
              value={dialog.method}
              onChange={(event) => change('method', event.target.value)}
            >
              {['TIEN_MAT', 'CHUYEN_KHOAN', 'THE'].map((method) => (
                <option key={method} value={method}>
                  {label(method)}
                </option>
              ))}
            </FormDropdown>
          </label>

          {field(
            refunding ? 'THỜI ĐIỂM HOÀN TIỀN *' : 'THỜI ĐIỂM NHẬN TIỀN *',
            'occurredAt',
            'datetime-local',
            { required: true }
          )}

          {dialog.method !== 'TIEN_MAT' &&
            field('MÃ GIAO DỊCH *', 'transaction', 'text', {
              required: true,
              maxLength: 255,
              pattern: '.*\\S.*',
            })}
        </div>
      )}

      {dialog.type === 'deliveryStatus' &&
        dialog.target === 'GIAO_THANH_CONG' &&
        Number(dialog.cod) > 0 && (
          <label className="order-operation-confirm">
            <input
              type="checkbox"
              disabled={busy}
              checked={Boolean(dialog.codConfirmed)}
              onChange={(event) => change('codConfirmed', event.target.checked)}
            />

            <span>
              Xác nhận người giao đã thu đủ <strong>{money(dialog.cod)}</strong> từ khách hàng.
            </span>
          </label>
        )}

      <label className="order-operation-confirm">
        <input
          type="checkbox"
          checked={dialog.confirmed}
          onChange={(event) => change('confirmed', event.target.checked)}
        />
        {dialog.type === 'counterExchange'
          ? 'Xác nhận lỗi phát hiện tại quầy, khách đồng ý đổi, cửa hàng đã nhận thiết bị lỗi và giao thiết bị mới'
          : refunding
            ? 'Xác nhận đã hoàn tiền cho khách'
            : receiving
              ? 'Xác nhận cửa hàng đã thực nhận số tiền trên'
              : 'Xác nhận thực hiện thao tác'}
      </label>
    </OrderModal>
  );
}
