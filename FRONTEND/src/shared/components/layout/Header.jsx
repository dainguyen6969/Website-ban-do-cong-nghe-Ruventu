// Shared admin layout component: Header.
import { Link, useLocation } from 'react-router-dom';
import { HiOutlineMenu, HiOutlineUser } from 'react-icons/hi';
import NotificationBell from './NotificationBell';
import FontSwitcher from '../ui/FontSwitcher';
import './Header.css';

const routeTitleMap = {
  '/admin/tai-khoan': 'TRANG TÀI KHOẢN',
  '/admin/tong-quat': 'TỔNG QUÁT',
  '/admin/ban-hang': 'BÁN HÀNG',
  '/admin/san-pham': 'SẢN PHẨM',
  '/admin/don-hang': 'ĐƠN HÀNG',
  '/admin/khach-hang-doi-tac': 'KHÁCH HÀNG & ĐỐI TÁC',
  '/admin/nhan-vien': 'NHÂN VIÊN',
  '/admin/khuyen-mai': 'KHUYẾN MẠI',
  '/admin/so-quy-tien-mat': 'SỔ QUỸ TIỀN MẶT',
  '/admin/chung-tu': 'QUẢN LÝ CHỨNG TỪ',
  '/admin/bao-cao': 'BÁO CÁO',
  '/admin/bao-hanh': 'BẢO HÀNH',
  '/admin/danh-muc': 'DANH MỤC',
};

import useMockAuth from '../../../auth/useMockAuth';

const DAYS_VN = [
  'Ch\u1ee7 Nh\u1eadt',
  'Th\u1ee9 Hai',
  'Th\u1ee9 Ba',
  'Th\u1ee9 T\u01b0',
  'Th\u1ee9 N\u0103m',
  'Th\u1ee9 S\u00e1u',
  'Th\u1ee9 B\u1ea3y',
];
function getLiveDate() {
  const now = new Date();
  const d = String(now.getDate()).padStart(2, '0');
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return DAYS_VN[now.getDay()] + ', ' + d + '/' + m + '/' + now.getFullYear();
}

export default function Header({ onMenuToggle, isMenuOpen = false }) {
  const location = useLocation();
  const { currentAccount } = useMockAuth();

  // Find current top-level route title
  const currentPath = location.pathname;
  const isWarrantyCreate = ['/admin/bao-hanh/lap-phieu', '/admin/bao-hanh/tao-moi'].includes(
    currentPath
  );
  const isWarrantyDetail =
    !isWarrantyCreate &&
    currentPath !== '/admin/bao-hanh/danh-sach' &&
    /^\/admin\/bao-hanh\/(?:chi-tiet\/)?[^/]+$/.test(currentPath);
  const isInventoryDetail = currentPath.startsWith('/kho-hang/quan-ly-phien-ban/chi-tiet/');
  const isVersionManagement = currentPath === '/kho-hang/quan-ly-phien-ban';
  const isSerialDetail = currentPath.startsWith('/kho-hang/danh-sach-serial/');
  const isSerialList = currentPath === '/kho-hang/danh-sach-serial';
  const isComboPage = currentPath.startsWith('/kho-hang/combo-san-pham');
  const isComboCreate = currentPath === '/kho-hang/combo-san-pham/them-moi';
  const isComboDetail = isComboPage && !isComboCreate && currentPath !== '/kho-hang/combo-san-pham';
  const isPurchasePage = currentPath.startsWith('/kho-hang/nhap-hang');
  const isPurchaseCreate = currentPath === '/kho-hang/nhap-hang/tao-moi';
  const isPurchaseDetail =
    isPurchasePage && !isPurchaseCreate && currentPath !== '/kho-hang/nhap-hang';
  const isRecallPage =
    currentPath === '/kho-hang/thu-hoi' || currentPath.startsWith('/kho-hang/thu-hoi/');

  const isRecallDetail = isRecallPage && currentPath !== '/kho-hang/thu-hoi';
  const isStockCheckPage = currentPath.startsWith('/kho-hang/kiem-hang');
  const isStockCheckCreate =
    currentPath === '/kho-hang/kiem-hang/tao-moi' || currentPath.endsWith('/chinh-sua');
  const isStockCheckDetail =
    isStockCheckPage && currentPath !== '/kho-hang/kiem-hang' && !isStockCheckCreate;
  const isCustomerDetail = /^\/admin\/khach-hang-doi-tac\/khach-hang\/[^/]+$/.test(currentPath);
  const isEmployeeDetail =
    /^\/admin\/nhan-vien\/[^/]+$/.test(currentPath) &&
    !currentPath.endsWith('/danh-sach') &&
    !currentPath.endsWith('/vai-tro');
  const isRolePage = currentPath === '/admin/nhan-vien/vai-tro';
  const isSupplierPage = currentPath === '/admin/khach-hang-doi-tac/nha-cung-cap';
  const isShippingPartnerPage = currentPath === '/admin/khach-hang-doi-tac/doi-tac-van-chuyen';
  const isOrderDetail = /^\/admin\/don-hang\/danh-sach-don-hang\/[^/]+$/.test(currentPath);
  const isReturnPage = currentPath.startsWith('/admin/don-hang/khach-tra-hang');
  const isReturnCreate =
    currentPath.startsWith('/admin/don-hang/khach-tra-hang/lap-phieu') ||
    currentPath.includes('/admin/don-hang/khach-tra-hang/tao');
  const isReturnDetail =
    isReturnPage && !isReturnCreate && currentPath !== '/admin/don-hang/khach-tra-hang';
  const isProductDetail = currentPath.startsWith('/admin/san-pham/chi-tiet-san-pham/');
  const isProductCreate = currentPath.startsWith('/admin/san-pham/them-san-pham');
  const isCashbookPage = currentPath.startsWith('/admin/so-quy-tien-mat');
  const isDisbursementDetail = /^\/admin\/so-quy-tien-mat\/phieu-chi\/[^/]+$/.test(currentPath);
  const isReceiptDetail = /^\/admin\/so-quy-tien-mat\/phieu-thu\/[^/]+$/.test(currentPath);
  const isDisbursementCreate = currentPath === '/admin/so-quy-tien-mat/tao-phieu-chi';
  const isReceiptCreate = currentPath === '/admin/so-quy-tien-mat/tao-phieu-thu';
  const isReceiptDisbursementCreate = currentPath === '/admin/so-quy-tien-mat/tao-phieu-thu-chi';
  const isDisbursementList = currentPath === '/admin/so-quy-tien-mat/phieu-chi';
  const isReceiptList = currentPath === '/admin/so-quy-tien-mat/phieu-thu';
  const isCashbookOverview = currentPath === '/admin/so-quy-tien-mat/tong-quan';
  const isCashbookLedger = currentPath === '/admin/so-quy-tien-mat/so-quy';
  const isCategoryDetail = /^\/admin\/danh-muc\/danh-muc-san-pham\/[^/]+$/.test(currentPath);
  const isCategoryList = currentPath === '/admin/danh-muc/danh-muc-san-pham';
  let currentPageName = 'ĐƠN HÀNG';
  const isCreatePromotion = currentPath === '/admin/khuyen-mai/tao-khuyen-mai';
  const isPromoDetail = /^\/admin\/khuyen-mai\/chi-tiet-khuyen-mai\/[^/]+$/.test(currentPath);

  for (const [path, title] of Object.entries(routeTitleMap)) {
    if (currentPath.startsWith(path)) {
      currentPageName = title;
      break;
    }
  }

  return (
    <header className="header" role="banner">
      <div className="header__left">
        <button
          type="button"
          className="header__mobile-menu"
          onClick={onMenuToggle}
          aria-label={isMenuOpen ? 'Đóng menu điều hướng' : 'Mở menu điều hướng'}
          aria-expanded={isMenuOpen}
          aria-controls="admin-sidebar"
        >
          <HiOutlineMenu size={22} />
        </button>
        <nav className="header__breadcrumb" aria-label="Breadcrumb">
          <Link to="/admin/tong-quat" className="header__breadcrumb-item header__breadcrumb-item--muted">
            ADMIN
          </Link>
          <span className="header__breadcrumb-sep" aria-hidden="true">
            ›
          </span>
          {isWarrantyDetail || isWarrantyCreate ? (
            <>
              <Link to="/admin/bao-hanh/danh-sach" className="header__breadcrumb-item header__breadcrumb-item--muted">
                BẢO HÀNH
              </Link>
              <span className="header__breadcrumb-sep" aria-hidden="true">
                ›
              </span>
              <span className="header__breadcrumb-item header__breadcrumb-item--active">
                {isWarrantyCreate ? 'LẬP PHIẾU BẢO HÀNH' : 'CHI TIẾT PHIẾU BẢO HÀNH'}
              </span>
            </>
          ) : isCategoryDetail ? (
            <>
              <Link to="/admin/danh-muc/danh-muc-san-pham" className="header__breadcrumb-item header__breadcrumb-item--muted">
                DANH MỤC SẢN PHẨM
              </Link>
              <span className="header__breadcrumb-sep" aria-hidden="true">
                ›
              </span>
              <span className="header__breadcrumb-item header__breadcrumb-item--active">
                CHI TIẾT DANH MỤC
              </span>
            </>
          ) : isCategoryList ? (
            <span className="header__breadcrumb-item header__breadcrumb-item--active">
              DANH MỤC SẢN PHẨM
            </span>
          ) : isOrderDetail ? (
            <>
              <Link to="/admin/don-hang/danh-sach-don-hang" className="header__breadcrumb-item header__breadcrumb-item--muted">
                ĐƠN HÀNG
              </Link>
              <span className="header__breadcrumb-sep" aria-hidden="true">
                ›
              </span>
              <span className="header__breadcrumb-item header__breadcrumb-item--active">
                CHI TIẾT ĐƠN HÀNG
              </span>
            </>
          ) : isShippingPartnerPage ? (
            <>
              <Link to="/admin/khach-hang-doi-tac/khach-hang" className="header__breadcrumb-item header__breadcrumb-item--muted">
                KHÁCH HÀNG &amp; ĐỐI TÁC
              </Link>
              <span className="header__breadcrumb-sep" aria-hidden="true">
                ›
              </span>
              {location.state?.partnerId && (
                <>
                  <Link to="/admin/khach-hang-doi-tac/doi-tac-van-chuyen" className="header__breadcrumb-item header__breadcrumb-item--muted">
                    ĐỐI TÁC VẬN CHUYỂN
                  </Link>
                  <span className="header__breadcrumb-sep" aria-hidden="true">
                    ›
                  </span>
                </>
              )}
              <span className="header__breadcrumb-item header__breadcrumb-item--active">
                {location.state?.partnerId ? 'CHI TIẾT ĐỐI TÁC VẬN CHUYỂN' : 'ĐỐI TÁC VẬN CHUYỂN'}
              </span>
            </>
          ) : isSupplierPage ? (
            <>
              <Link to="/admin/khach-hang-doi-tac/khach-hang" className="header__breadcrumb-item header__breadcrumb-item--muted">
                KHÁCH HÀNG &amp; ĐỐI TÁC
              </Link>
              <span className="header__breadcrumb-sep" aria-hidden="true">
                ›
              </span>
              {location.state?.supplierId && (
                <>
                  <Link to="/admin/khach-hang-doi-tac/nha-cung-cap" className="header__breadcrumb-item header__breadcrumb-item--muted">
                    NHÀ CUNG CẤP
                  </Link>
                  <span className="header__breadcrumb-sep" aria-hidden="true">
                    ›
                  </span>
                </>
              )}
              <span className="header__breadcrumb-item header__breadcrumb-item--active">
                {location.state?.supplierId ? 'CHI TIẾT NHÀ CUNG CẤP' : 'NHÀ CUNG CẤP'}
              </span>
            </>
          ) : isRolePage ? (
            <span className="header__breadcrumb-item header__breadcrumb-item--active">VAI TRÒ</span>
          ) : isEmployeeDetail ? (
            <>
              <Link to="/admin/nhan-vien/danh-sach" className="header__breadcrumb-item header__breadcrumb-item--muted">
                NHÂN VIÊN
              </Link>
              <span className="header__breadcrumb-sep" aria-hidden="true">
                ›
              </span>
              <span className="header__breadcrumb-item header__breadcrumb-item--active">
                CHI TIẾT NHÂN VIÊN
              </span>
            </>
          ) : isCustomerDetail ? (
            <>
              <Link to="/admin/khach-hang-doi-tac/khach-hang" className="header__breadcrumb-item header__breadcrumb-item--muted">
                KHÁCH HÀNG &amp; ĐỐI TÁC
              </Link>
              <span className="header__breadcrumb-sep" aria-hidden="true">
                ›
              </span>
              <span className="header__breadcrumb-item header__breadcrumb-item--active">
                CHI TIẾT KHÁCH HÀNG
              </span>
            </>
          ) : isStockCheckPage ? (
            <>
              <Link to="/kho-hang/ton-kho" className="header__breadcrumb-item header__breadcrumb-item--muted">
                KHO HÀNG
              </Link>
              <span className="header__breadcrumb-sep" aria-hidden="true">
                ›
              </span>
              {isStockCheckCreate || isStockCheckDetail ? (
                <Link to="/kho-hang/kiem-hang" className="header__breadcrumb-item header__breadcrumb-item--muted">
                  KIỂM HÀNG
                </Link>
              ) : (
                <span className="header__breadcrumb-item header__breadcrumb-item--active">
                  KIỂM HÀNG
                </span>
              )}
              {(isStockCheckCreate || isStockCheckDetail) && (
                <>
                  <span className="header__breadcrumb-sep" aria-hidden="true">
                    ›
                  </span>
                  <span className="header__breadcrumb-item header__breadcrumb-item--active">
                    {isStockCheckCreate ? 'TẠO PHIẾU KIỂM HÀNG' : 'CHI TIẾT PHIẾU KIỂM HÀNG'}
                  </span>
                </>
              )}
            </>
          ) : isRecallPage ? (
            <>
              <Link to="/kho-hang/ton-kho" className="header__breadcrumb-item header__breadcrumb-item--muted">
                KHO HÀNG
              </Link>
              <span className="header__breadcrumb-sep" aria-hidden="true">
                ›
              </span>
              <span className="header__breadcrumb-item header__breadcrumb-item--active">
                {isRecallDetail ? 'CHI TIẾT THU HỒI' : 'THU HỒI HÀNG'}
              </span>
            </>
          ) : isComboPage ? (
            <>
              <Link to="/kho-hang/ton-kho" className="header__breadcrumb-item header__breadcrumb-item--muted">
                KHO HÀNG
              </Link>
              <span className="header__breadcrumb-sep" aria-hidden="true">
                ›
              </span>
              {isComboCreate || isComboDetail ? (
                <Link to="/kho-hang/combo-san-pham" className="header__breadcrumb-item header__breadcrumb-item--muted">
                  COMBO SẢN PHẨM
                </Link>
              ) : (
                <span className="header__breadcrumb-item header__breadcrumb-item--active">
                  COMBO SẢN PHẨM
                </span>
              )}
              {(isComboCreate || isComboDetail) && (
                <>
                  <span className="header__breadcrumb-sep" aria-hidden="true">
                    ›
                  </span>
                  <span className="header__breadcrumb-item header__breadcrumb-item--active">
                    {isComboCreate ? 'THÊM COMBO SẢN PHẨM' : 'CHI TIẾT COMBO'}
                  </span>
                </>
              )}
            </>
          ) : isPurchasePage ? (
            <>
              <Link to="/kho-hang/ton-kho" className="header__breadcrumb-item header__breadcrumb-item--muted">
                KHO HÀNG
              </Link>
              <span className="header__breadcrumb-sep" aria-hidden="true">
                ›
              </span>
              {isPurchaseCreate || isPurchaseDetail ? (
                <Link to="/kho-hang/nhap-hang" className="header__breadcrumb-item header__breadcrumb-item--muted">
                  NHẬP HÀNG
                </Link>
              ) : (
                <span className="header__breadcrumb-item header__breadcrumb-item--active">
                  NHẬP HÀNG
                </span>
              )}
              {(isPurchaseCreate || isPurchaseDetail) && (
                <>
                  <span className="header__breadcrumb-sep" aria-hidden="true">
                    ›
                  </span>
                  <span className="header__breadcrumb-item header__breadcrumb-item--active">
                    {isPurchaseCreate ? 'TẠO ĐƠN NHẬP HÀNG' : 'CHI TIẾT ĐƠN NHẬP HÀNG'}
                  </span>
                </>
              )}
            </>
          ) : isSerialDetail ? (
            <>
              <Link to="/kho-hang/danh-sach-serial" className="header__breadcrumb-item header__breadcrumb-item--muted">
                DANH SÁCH SERIAL
              </Link>
              <span className="header__breadcrumb-sep" aria-hidden="true">
                ›
              </span>
              <span className="header__breadcrumb-item header__breadcrumb-item--active">
                CHI TIẾT SERIAL
              </span>
            </>
          ) : isSerialList ? (
            <>
              <Link to="/kho-hang/ton-kho" className="header__breadcrumb-item header__breadcrumb-item--muted">
                KHO HÀNG
              </Link>
              <span className="header__breadcrumb-sep" aria-hidden="true">
                ›
              </span>
              <span className="header__breadcrumb-item header__breadcrumb-item--active">
                DANH SÁCH SERIAL
              </span>
            </>
          ) : isInventoryDetail ? (
            <>
              <Link to="/kho-hang/quan-ly-phien-ban" className="header__breadcrumb-item header__breadcrumb-item--muted">
                QUẢN LÝ PHIÊN BẢN
              </Link>
              <span className="header__breadcrumb-sep" aria-hidden="true">
                ›
              </span>
              <span className="header__breadcrumb-item header__breadcrumb-item--active">
                CHI TIẾT TỒN KHO
              </span>
            </>
          ) : isVersionManagement ? (
            <>
              <Link to="/kho-hang/ton-kho" className="header__breadcrumb-item header__breadcrumb-item--muted">
                KHO HÀNG
              </Link>
              <span className="header__breadcrumb-sep" aria-hidden="true">
                ›
              </span>
              <span className="header__breadcrumb-item header__breadcrumb-item--active">
                QUẢN LÝ PHIÊN BẢN
              </span>
            </>
          ) : isPromoDetail ? (
            <>
              <Link to="/admin/khuyen-mai/danh-sach" className="header__breadcrumb-item header__breadcrumb-item--muted">
                KHUYẾN MẠI
              </Link>
              <span className="header__breadcrumb-sep" aria-hidden="true">
                ›
              </span>
              <span className="header__breadcrumb-item header__breadcrumb-item--active">
                CHI TIẾT KHUYẾN MẠI
              </span>
            </>
          ) : isCreatePromotion ? (
            <>
              <Link to="/admin/khuyen-mai/danh-sach" className="header__breadcrumb-item header__breadcrumb-item--muted">
                KHUYẾN MẠI
              </Link>
              <span className="header__breadcrumb-sep" aria-hidden="true">
                ›
              </span>
              <span className="header__breadcrumb-item header__breadcrumb-item--active">
                TẠO KHUYẾN MẠI
              </span>
            </>
          ) : isReturnPage ? (
            <>
              <Link to="/admin/don-hang/danh-sach-don-hang" className="header__breadcrumb-item header__breadcrumb-item--muted">
                ĐƠN HÀNG
              </Link>
              <span className="header__breadcrumb-sep" aria-hidden="true">
                ›
              </span>
              {isReturnDetail || isReturnCreate ? (
                <>
                  <Link to="/admin/don-hang/khach-tra-hang" className="header__breadcrumb-item header__breadcrumb-item--muted">
                    KHÁCH TRẢ HÀNG
                  </Link>
                  <span className="header__breadcrumb-sep" aria-hidden="true">
                    ›
                  </span>
                  <span className="header__breadcrumb-item header__breadcrumb-item--active">
                    {isReturnCreate ? 'LẬP PHIẾU TRẢ HÀNG' : 'CHI TIẾT PHIẾU TRẢ HÀNG'}
                  </span>
                </>
              ) : (
                <span className="header__breadcrumb-item header__breadcrumb-item--active">
                  KHÁCH TRẢ HÀNG
                </span>
              )}
            </>
          ) : isProductDetail || isProductCreate ? (
            <>
              <Link to="/admin/san-pham/danh-sach-san-pham" className="header__breadcrumb-item header__breadcrumb-item--muted">
                SẢN PHẨM
              </Link>
              <span className="header__breadcrumb-sep" aria-hidden="true">
                ›
              </span>
              <span className="header__breadcrumb-item header__breadcrumb-item--active">
                {isProductCreate ? 'THÊM SẢN PHẨM' : 'CHI TIẾT SẢN PHẨM'}
              </span>
            </>
          ) : isCashbookPage ? (
            <>
              <Link to="/admin/so-quy-tien-mat/so-quy" className="header__breadcrumb-item header__breadcrumb-item--muted">
                SỔ QUỸ TIỀN MẶT
              </Link>
              <span className="header__breadcrumb-sep" aria-hidden="true">
                ›
              </span>
              {isDisbursementDetail ? (
                <>
                  <Link to="/admin/so-quy-tien-mat/phieu-chi" className="header__breadcrumb-item header__breadcrumb-item--muted">
                    PHIẾU CHI
                  </Link>
                  <span className="header__breadcrumb-sep" aria-hidden="true">
                    ›
                  </span>
                  <span className="header__breadcrumb-item header__breadcrumb-item--active">
                    CHI TIẾT PHIẾU CHI
                  </span>
                </>
              ) : isReceiptDetail ? (
                <>
                  <Link to="/admin/so-quy-tien-mat/phieu-thu" className="header__breadcrumb-item header__breadcrumb-item--muted">
                    PHIẾU THU
                  </Link>
                  <span className="header__breadcrumb-sep" aria-hidden="true">
                    ›
                  </span>
                  <span className="header__breadcrumb-item header__breadcrumb-item--active">
                    CHI TIẾT PHIẾU THU
                  </span>
                </>
              ) : isDisbursementCreate ? (
                <>
                  <Link to="/admin/so-quy-tien-mat/phieu-chi" className="header__breadcrumb-item header__breadcrumb-item--muted">
                    PHIẾU CHI
                  </Link>
                  <span className="header__breadcrumb-sep" aria-hidden="true">
                    ›
                  </span>
                  <span className="header__breadcrumb-item header__breadcrumb-item--active">
                    TẠO PHIẾU CHI
                  </span>
                </>
              ) : isReceiptCreate ? (
                <>
                  <Link to="/admin/so-quy-tien-mat/phieu-thu" className="header__breadcrumb-item header__breadcrumb-item--muted">
                    PHIẾU THU
                  </Link>
                  <span className="header__breadcrumb-sep" aria-hidden="true">
                    ›
                  </span>
                  <span className="header__breadcrumb-item header__breadcrumb-item--active">
                    TẠO PHIẾU THU
                  </span>
                </>
              ) : isReceiptDisbursementCreate ? (
                <span className="header__breadcrumb-item header__breadcrumb-item--active">
                  TẠO PHIẾU THU / CHI
                </span>
              ) : isDisbursementList ? (
                <span className="header__breadcrumb-item header__breadcrumb-item--active">
                  PHIẾU CHI
                </span>
              ) : isReceiptList ? (
                <span className="header__breadcrumb-item header__breadcrumb-item--active">
                  PHIẾU THU
                </span>
              ) : isCashbookOverview ? (
                <span className="header__breadcrumb-item header__breadcrumb-item--active">
                  TỔNG QUAN QUỸ
                </span>
              ) : (
                <span className="header__breadcrumb-item header__breadcrumb-item--active">
                  SỔ QUỸ
                </span>
              )}
            </>
          ) : (
            <span className="header__breadcrumb-item header__breadcrumb-item--active">
              {currentPageName}
            </span>
          )}
        </nav>
      </div>

      <div className="header__right">
        {/* Date */}
        <div className="header__group">
          <span className="header__date">{getLiveDate()}</span>
        </div>

        <div className="header__divider" aria-hidden="true" />

        {/* Font switcher and notification bell */}
        <div className="header__group header__utilities">
          <FontSwitcher variant="admin" />
          <NotificationBell key={currentAccount?.id} />
        </div>

        <div className="header__divider" aria-hidden="true" />

        {/* User info */}
        {(() => {
          const user =
            currentAccount ||
            (() => {
              try {
                return JSON.parse(localStorage.getItem('user') || 'null');
              } catch {
                return null;
              }
            })();
          const displayName = user?.name || user?.ho_ten || user?.hoTen || user?.email || 'Admin';
          const userInitial = (displayName.trim().charAt(0) || 'A').toUpperCase();
          return (
            <Link
              to="/admin/tai-khoan"
              className="header__group header__user"
              aria-label="Mở trang tài khoản"
            >
              <div
                className="header__user-avatar"
                aria-label={`Tài khoản ${displayName}`}
                title={displayName}
              >
                <span className="header__user-initial">{userInitial}</span>
              </div>
              <span className="header__user-name">{displayName}</span>
            </Link>
          );
        })()}

        {/* Red accent bar */}
        <div className="header__accent-bar" aria-hidden="true" />
      </div>
    </header>
  );
}
