// Shared admin layout component: Sidebar.
import { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  HiOutlineChevronDown,
  HiOutlineChevronUp,
  HiOutlineMenu,
  HiOutlineLogout,
  HiOutlineUser,
} from 'react-icons/hi';
import { canOpenAdminPath } from '../../../auth/roleModel';
import { useAdminPermissions } from '../ui/PermissionGate';
import './Sidebar.css';

const IconTongQuat = ({ size }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="square"
    strokeLinejoin="miter"
  >
    <rect x="4" y="4" width="6" height="6" />
    <rect x="14" y="4" width="6" height="6" />
    <rect x="4" y="14" width="6" height="6" />
    <rect x="14" y="14" width="6" height="6" />
  </svg>
);

const IconBanHang = ({ size }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="square"
    strokeLinejoin="miter"
  >
    <path d="M12 2v20M16 6H9a3 3 0 0 0 0 6h6a3 3 0 0 1 0 6H8" />
  </svg>
);

const IconSanPham = ({ size }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="square"
    strokeLinejoin="miter"
  >
    <polygon points="12 2 22 7.5 22 16.5 12 22 2 16.5 2 7.5" />
  </svg>
);

const IconDonHang = ({ size }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="square"
    strokeLinejoin="miter"
  >
    <path d="M5 2h10l4 4v16H5V2z" />
    <path d="M14 2v5h5" />
    <line x1="9" y1="12" x2="15" y2="12" />
    <line x1="9" y1="16" x2="15" y2="16" />
  </svg>
);

const IconKhachHangDoiTac = ({ size }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="square"
    strokeLinejoin="miter"
  >
    <circle cx="8" cy="7" r="4" />
    <path d="M2 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2" />
    <path d="M16 4l4 3-4 3" />
    <path d="M16 14l4 3v4" />
  </svg>
);

const IconNhanVien = ({ size }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="square"
    strokeLinejoin="miter"
  >
    <rect x="9" y="4" width="6" height="6" />
    <path d="M5 21v-4l3-4h8l3 4v4" />
  </svg>
);

const IconKhuyenMai = ({ size }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="square"
    strokeLinejoin="miter"
  >
    <path d="M2 2l9 0 11 11-9 9L2 11V2z" />
    <line x1="7" y1="7" x2="7.01" y2="7" />
  </svg>
);

const IconSoQuyTienMat = ({ size }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="square"
    strokeLinejoin="miter"
  >
    <rect x="2" y="3" width="20" height="14" />
    <path d="M8 21h8" />
    <path d="M12 17v4" />
  </svg>
);

const IconBaoCao = ({ size }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="square"
    strokeLinejoin="miter"
  >
    <rect x="4" y="12" width="4" height="8" />
    <rect x="10" y="4" width="4" height="16" />
    <rect x="16" y="8" width="4" height="12" />
    <path d="M2 22h20" />
  </svg>
);

const IconBaoHanh = ({ size }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="square"
    strokeLinejoin="miter"
  >
    <path d="M12 2L3 6v6c0 5 9 10 9 10s9-5 9-10V6L12 2z" />
  </svg>
);

const IconDanhMuc = ({ size }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="square"
    strokeLinejoin="miter"
  >
    <rect x="4" y="5" width="3" height="3" />
    <rect x="4" y="11" width="3" height="3" />
    <rect x="4" y="17" width="3" height="3" />
    <line x1="10" y1="6.5" x2="20" y2="6.5" />
    <line x1="10" y1="12.5" x2="20" y2="12.5" />
    <line x1="10" y1="18.5" x2="20" y2="18.5" />
  </svg>
);

const menuItems = [
  {
    id: 'tong-quat',
    label: 'Tổng quát',
    icon: IconTongQuat,
    path: '/admin/tong-quat',
    expandable: false,
  },
  {
    id: 'ban-hang',
    label: 'Bán hàng',
    icon: IconBanHang,
    path: '/admin/ban-hang',
    expandable: false,
  },
  {
    id: 'san-pham',
    label: 'Sản phẩm',
    icon: IconSanPham,
    path: '/admin/san-pham',
    expandable: true,
    subItems: [
      {
        id: 'danh-sach-san-pham',
        label: 'Danh sách sản phẩm',
        path: '/admin/san-pham/danh-sach-san-pham',
        activePaths: ['/admin/san-pham/them-san-pham', '/admin/san-pham/chi-tiet-san-pham'],
      },
      {
        id: 'quan-ly-kho',
        label: 'Quản lý kho',
        expandable: true,
        children: [
          {
            id: 'toan-bo-phien-ban',
            label: 'Quản lý phiên bản',
            path: '/kho-hang/quan-ly-phien-ban',
          },
          { id: 'danh-sach-serial', label: 'Danh sách Serial', path: '/kho-hang/danh-sach-serial' },
          { id: 'thu-hoi-hang', label: 'Thu hồi hàng', path: '/kho-hang/thu-hoi' },
          { id: 'combo-san-pham', label: 'Combo sản phẩm', path: '/kho-hang/combo-san-pham' },
          { id: 'nhap-hang', label: 'Nhập hàng', path: '/kho-hang/nhap-hang' },
          { id: 'kiem-hang', label: 'Kiểm hàng', path: '/kho-hang/kiem-hang' },
        ],
      },
    ],
  },
  {
    id: 'don-hang',
    label: 'Đơn hàng',
    icon: IconDonHang,
    path: '/admin/don-hang',
    expandable: true,
    badge: '0',
    subItems: [
      {
        id: 'danh-sach-don-hang',
        label: 'Danh sách đơn hàng',
        path: '/admin/don-hang/danh-sach-don-hang',
      },
      { id: 'dat-hang-online', label: 'Tạo đơn chờ hàng', path: '/admin/don-hang/dat-hang-online' },
      {
        id: 'quan-ly-giao-hang',
        label: 'Quản lý giao hàng',
        path: '/admin/don-hang/quan-ly-giao-hang',
        badge: '0',
      },
      { id: 'khach-tra-hang', label: 'Khách trả hàng', path: '/admin/don-hang/khach-tra-hang' },
    ],
  },
  {
    id: 'khach-hang-doi-tac',
    label: 'Khách hàng & Đối tác',
    icon: IconKhachHangDoiTac,
    path: '/admin/khach-hang-doi-tac',
    expandable: true,
    subItems: [
      { id: 'khach-hang', label: 'Khách hàng', path: '/admin/khach-hang-doi-tac/khach-hang' },
      { id: 'nha-cung-cap', label: 'Nhà cung cấp', path: '/admin/khach-hang-doi-tac/nha-cung-cap' },
      {
        id: 'doi-tac-van-chuyen',
        label: 'Đối tác vận chuyển',
        path: '/admin/khach-hang-doi-tac/doi-tac-van-chuyen',
      },
    ],
  },
  {
    id: 'nhan-vien',
    label: 'Nhân viên',
    icon: IconNhanVien,
    path: '/admin/nhan-vien',
    expandable: true,
    subItems: [
      {
        id: 'danh-sach-nhan-vien',
        label: 'Danh sách nhân viên',
        path: '/admin/nhan-vien/danh-sach',
      },
      { id: 'vai-tro-nhan-vien', label: 'Vai trò', path: '/admin/nhan-vien/vai-tro' },
    ],
  },
  {
    id: 'khuyen-mai',
    label: 'Khuyến mại',
    icon: IconKhuyenMai,
    path: '/admin/khuyen-mai',
    expandable: true,
    subItems: [
      {
        id: 'danh-sach-khuyen-mai',
        label: 'Danh sách khuyến mại',
        path: '/admin/khuyen-mai/danh-sach-khuyen-mai',
      },
      { id: 'tao-khuyen-mai', label: 'Tạo khuyến mại', path: '/admin/khuyen-mai/tao-khuyen-mai' },
    ],
  },
  {
    id: 'so-quy-tien-mat',
    label: 'Sổ quỹ tiền mặt',
    icon: IconSoQuyTienMat,
    path: '/admin/so-quy-tien-mat',
    expandable: true,
    subItems: [
      { id: 'tong-quan-quy', label: 'Tổng quan', path: '/admin/so-quy-tien-mat/tong-quan' },
      { id: 'phieu-thu', label: 'Phiếu thu', path: '/admin/so-quy-tien-mat/phieu-thu' },
      {
        id: 'loai-phieu-thu',
        label: 'Loại phiếu thu',
        path: '/admin/so-quy-tien-mat/loai-phieu-thu',
      },
      { id: 'phieu-chi', label: 'Phiếu chi', path: '/admin/so-quy-tien-mat/phieu-chi' },
      {
        id: 'loai-phieu-chi',
        label: 'Loại phiếu chi',
        path: '/admin/so-quy-tien-mat/loai-phieu-chi',
      },
      { id: 'so-quy', label: 'Sổ quỹ', path: '/admin/so-quy-tien-mat/so-quy' },
    ],
  },
  {
    id: 'chung-tu',
    label: 'Quản lý chứng từ',
    icon: IconDonHang,
    path: '/admin/chung-tu',
    expandable: true,
    subItems: [
      { id: 'hoa-don', label: 'Quản lý hóa đơn', path: '/admin/chung-tu/hoa-don' },
      { id: 'phieu', label: 'Quản lý phiếu', path: '/admin/chung-tu/phieu' },
    ],
  },
  {
    id: 'bao-cao',
    label: 'Báo cáo',
    icon: IconBaoCao,
    path: '/admin/bao-cao',
    expandable: false,
  },
  {
    id: 'bao-hanh',
    label: 'Bảo hành',
    icon: IconBaoHanh,
    path: '/admin/bao-hanh',
    expandable: true,
    subItems: [
      {
        id: 'danh-sach-bao-hanh',
        label: 'Danh sách phiếu bảo hành',
        path: '/admin/bao-hanh',
        exact: true,
        activePaths: [
          '/admin/bao-hanh/danh-sach',
          '/admin/bao-hanh/chi-tiet',
          /^\/admin\/bao-hanh\/\d+\/?$/,
        ],
      },
      {
        id: 'lap-phieu-bao-hanh',
        label: 'Lập phiếu bảo hành',
        path: '/admin/bao-hanh/lap-phieu',
        activePaths: ['/admin/bao-hanh/tao-moi'],
      },
    ],
  },
  {
    id: 'danh-muc',
    label: 'Danh mục',
    icon: IconDanhMuc,
    path: '/admin/danh-muc',
    expandable: true,
    subItems: [
      { id: 'tags', label: 'Tags', path: '/admin/danh-muc/tags' },
      {
        id: 'danh-muc-san-pham',
        label: 'Danh mục sản phẩm',
        path: '/admin/danh-muc/danh-muc-san-pham',
      },
      { id: 'thuong-hieu', label: 'Thương hiệu', path: '/admin/danh-muc/thuong-hieu' },
    ],
  },
];

function filterMenuByPermission(items, allowed) {
  return items.flatMap((item) => {
    const children = item.subItems ?? item.children;
    if (!children) return item.path && allowed(item.path) ? [item] : [];

    const visible = filterMenuByPermission(children, allowed);
    if (!visible.length) return [];

    const key = item.subItems ? 'subItems' : 'children';
    return [{ ...item, [key]: visible }];
  });
}

const shouldShowBadge = (badge) => {
  if (badge === undefined || badge === null || badge === false) return false;
  const num = Number(badge);
  if (!isNaN(num)) {
    return num > 0;
  }
  return String(badge).trim().length > 0 && badge !== '0';
};

const matchesMenuPath = (pathname, path, exact = false) => {
  if (!path) return false;
  const current = pathname.replace(/\/+$/, '') || '/';
  return current === path || (!exact && current.startsWith(`${path}/`));
};

const hasActivePath = (item, pathname) =>
  matchesMenuPath(pathname, item.path, item.exact) ||
  Boolean(
    item.activePaths?.some((pattern) =>
      typeof pattern === 'string' ? matchesMenuPath(pathname, pattern) : pattern.test(pathname)
    )
  ) ||
  Boolean(item.children?.some((child) => hasActivePath(child, pathname)));

const getMenuCurrent = (item, pathname) => {
  if (!hasActivePath(item, pathname)) return undefined;
  return matchesMenuPath(pathname, item.path, true) ? 'page' : 'location';
};

import useMockAuth from '../../../auth/useMockAuth';

export default function Sidebar({ collapsed, mobileOpen = false, onToggle, onNavigate }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { currentAccount } = useMockAuth();
  const [expandedMenus, setExpandedMenus] = useState([]);
  const showDetails = !collapsed || mobileOpen;

  const access = useAdminPermissions()?.access;
  const visibleMenuItems = filterMenuByPermission(menuItems, (path) =>
    canOpenAdminPath(access, path)
  );

  // Auto-expand menu if current route matches sub-item or section
  useEffect(() => {
    menuItems.forEach((item) => {
      if (item.subItems && item.subItems.length > 0) {
        const isSubActive =
          item.subItems.some((sub) => hasActivePath(sub, location.pathname)) ||
          matchesMenuPath(location.pathname, item.path);
        if (isSubActive) {
          setExpandedMenus((prev) => (prev.includes(item.id) ? prev : [...prev, item.id]));
        }
        item.subItems.forEach((sub) => {
          if (sub.children?.some((child) => hasActivePath(child, location.pathname))) {
            setExpandedMenus((prev) => (prev.includes(sub.id) ? prev : [...prev, sub.id]));
          }
        });
      }
    });
  }, [location.pathname]);

  const toggleMenu = (menuId) => {
    setExpandedMenus((prev) =>
      prev.includes(menuId) ? prev.filter((id) => id !== menuId) : [...prev, menuId]
    );
  };

  const isExpanded = (menuId) => expandedMenus.includes(menuId);

  const handleParentClick = (item) => {
    if (item.expandable && item.subItems?.length) {
      if (!showDetails) {
        setExpandedMenus((prev) => (prev.includes(item.id) ? prev : [...prev, item.id]));
        onToggle?.();
      } else {
        toggleMenu(item.id);
      }
      return;
    }

    navigate(item.path);
    onNavigate?.();
  };

  const handleSubClick = (subPath) => {
    navigate(subPath);
    onNavigate?.();
  };

  return (
    <aside
      id="admin-sidebar"
      className={`sidebar ${collapsed ? 'sidebar--collapsed' : ''} ${mobileOpen ? 'sidebar--mobile-open' : ''}`}
    >
      {/* Sidebar Header */}
      <div className="sidebar__header">
        <button
          className="sidebar__toggle"
          onClick={onToggle}
          aria-label="Toggle menu"
          id="sidebar-toggle"
        >
          <HiOutlineMenu size={22} />
        </button>
        {showDetails && (
          <div className="sidebar__brand">
            <span className="sidebar__logo">RUVENTU</span>
            <span className="sidebar__admin-badge">ADMIN</span>
          </div>
        )}
      </div>

      {/* Menu Items */}
      <nav className="sidebar__nav" role="navigation" aria-label="Menu chính">
        <ul className="sidebar__menu">
          {visibleMenuItems.map((item) => {
            const Icon = item.icon;
            // Check active parent item based on URL route
            const isDirectActive = matchesMenuPath(location.pathname, item.path, !item.expandable);
            const isChildActive = item.subItems?.some((sub) =>
              hasActivePath(sub, location.pathname)
            );
            const isActive = isDirectActive || isChildActive;
            const isMenuExpanded = isExpanded(item.id);

            return (
              <li
                key={item.id}
                className={`sidebar__menu-item ${isMenuExpanded ? 'sidebar__menu-item--expanded' : ''}`}
              >
                <button
                  className={`sidebar__menu-btn ${isActive ? 'sidebar__menu-btn--active' : ''} ${isMenuExpanded ? 'sidebar__menu-btn--expanded' : ''}`}
                  onClick={() => handleParentClick(item)}
                  id={`menu-${item.id}`}
                  title={showDetails ? undefined : item.label}
                  aria-expanded={item.expandable ? showDetails && isMenuExpanded : undefined}
                  aria-current={
                    item.expandable ? undefined : getMenuCurrent(item, location.pathname)
                  }
                  aria-label={showDetails ? undefined : item.label}
                >
                  <span className="sidebar__menu-icon">
                    <Icon size={20} />
                  </span>
                  {showDetails && (
                    <>
                      <span className="sidebar__menu-label">{item.label}</span>
                      {shouldShowBadge(item.badge) && (
                        <span className="sidebar__badge sidebar__badge--red">{item.badge}</span>
                      )}
                      {item.expandable && (
                        <span className="sidebar__chevron" aria-hidden="true">
                          <HiOutlineChevronDown size={14} />
                        </span>
                      )}
                    </>
                  )}
                </button>

                {/* Sub-items */}
                {/* Sub-items */}
                {item.expandable &&
                  item.subItems &&
                  item.subItems.length > 0 &&
                  isMenuExpanded &&
                  showDetails && (
                    <ul className="sidebar__submenu">
                      {item.subItems.map((sub) => {
                        const isSubExpanded = isExpanded(sub.id);
                        const isSubActive =
                          hasActivePath(sub, location.pathname) &&
                          (!sub.children?.length || !isSubExpanded);

                        return (
                          <li
                            key={sub.id}
                            className={`sidebar__submenu-item ${isSubExpanded ? 'sidebar__submenu-item--expanded' : ''}`}
                          >
                            <button
                              className={`sidebar__submenu-btn ${isSubActive ? 'sidebar__submenu-btn--active' : ''}`}
                              onClick={() => {
                                if (sub.children) {
                                  toggleMenu(sub.id);
                                } else {
                                  handleSubClick(sub.path);
                                }
                              }}
                              id={`submenu-${sub.id}`}
                              aria-expanded={sub.children?.length ? isSubExpanded : undefined}
                              aria-current={
                                sub.children?.length
                                  ? undefined
                                  : getMenuCurrent(sub, location.pathname)
                              }
                            >
                              <span className="sidebar__submenu-bullet" aria-hidden="true" />
                              <span className="sidebar__submenu-label">{sub.label}</span>
                              {sub.children && (
                                <span className="sidebar__submenu-chevron" aria-hidden="true">
                                  <HiOutlineChevronDown size={12} />
                                </span>
                              )}
                              {shouldShowBadge(sub.badge) && (
                                <span className="sidebar__badge sidebar__badge--red sidebar__badge--sm">
                                  {sub.badge}
                                </span>
                              )}
                            </button>
                            {sub.children && isSubExpanded && (
                              <ul className="sidebar__nested-submenu">
                                {sub.children.map((child) => (
                                  <li key={child.id}>
                                    <button
                                      className={`sidebar__nested-submenu-btn ${hasActivePath(child, location.pathname) ? 'sidebar__nested-submenu-btn--active' : ''}`}
                                      onClick={() => handleSubClick(child.path)}
                                    >
                                      <span
                                        className="sidebar__submenu-bullet"
                                        aria-hidden="true"
                                      />
                                      <span className="sidebar__submenu-label">{child.label}</span>
                                    </button>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Sidebar Footer */}
      <div className="sidebar__footer">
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
          const userEmail = user?.email || '';
          const userInitial = (displayName.trim().charAt(0) || 'A').toUpperCase();
          return (
            <div className="sidebar__user" title={displayName}>
              <div className="sidebar__avatar" aria-hidden="true">
                <span className="sidebar__avatar-initial">{userInitial}</span>
              </div>
              {showDetails && (
                <div className="sidebar__user-info">
                  <span className="sidebar__user-name">{displayName}</span>
                  <span className="sidebar__user-email">{userEmail}</span>
                </div>
              )}
            </div>
          );
        })()}
        <button
          type="button"
          className="sidebar__exit-btn"
          id="exit-to-portal"
          title="Về cổng khách hàng"
          onClick={() => navigate('/')}
        >
          <HiOutlineLogout size={18} />
          {showDetails && <span>Về cổng khách hàng</span>}
        </button>
      </div>
    </aside>
  );
}
