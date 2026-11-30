import { lazy, Suspense, useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import '../styles/index.css';
import '../typography/buttonTypography.css';
import useMockAuth from '../auth/useMockAuth';
import LoadingSpinner from '../shared/components/ui/LoadingSpinner';
import PosPaymentQRPage from '../features/admin/sales/pages/PosPaymentQRPage';

import { hasAdminPermission } from '../auth/roleModel';
import {
  AdminPermissionsProvider,
  useAdminPermissions,
} from '../shared/components/ui/PermissionGate';

const AdminApp = lazy(() => import('./AdminApp'));
const StorefrontApp = lazy(() => import('../storefront/App'));

function ProtectedPosQrPage() {
  const permissions = useAdminPermissions();

  if (!permissions?.pathReady) {
    return (
      <LoadingSpinner
        text="Đang kiểm tra quyền bán hàng..."
        fullscreen
        size="lg"
      />
    );
  }

  const { access } = permissions;

  const canCheckout =
    hasAdminPermission(access, 'ban_hang_pos', 'xem') &&
    hasAdminPermission(access, 'ban_hang_pos', 'them');

  if (!canCheckout) {
    return <Navigate to="/admin" replace />;
  }

  return <PosPaymentQRPage />;
}

export default function App() {
  const { pathname } = useLocation();
  const { currentAccount } = useMockAuth();

  const isPosQrRoute =
    pathname === '/admin/pos-qr' ||
    pathname === '/pos-qr';

  const isAdminRoute =
    isPosQrRoute ||
    pathname === '/admin' ||
    pathname.startsWith('/admin/') ||
    pathname === '/kho-hang' ||
    pathname.startsWith('/kho-hang/');

  const pageTitle =
    isAdminRoute && currentAccount?.id
      ? 'Ruventu Admin - Quản trị hệ thống'
      : 'Ruventu - PC, LAPTOP & linh kiện công nghệ chính hãng';

  useEffect(() => {
    document.title = pageTitle;
  }, [pageTitle]);

  if (isAdminRoute && !currentAccount?.id) {
    return <Navigate to="/login" replace state={{ from: pathname }} />;
  }

  if (isPosQrRoute) {
    return (
      <AdminPermissionsProvider account={currentAccount}>
        <ProtectedPosQrPage />
      </AdminPermissionsProvider>
    );
  }

  return (
    <Suspense
      fallback={
        <LoadingSpinner
          text={isAdminRoute ? 'Đang tải trang quản trị…' : 'Đang tải trang…'}
          fullscreen
          size="lg"
        />
      }
    >
      {isAdminRoute ? <AdminApp /> : <StorefrontApp />}
    </Suspense>
  );
}
