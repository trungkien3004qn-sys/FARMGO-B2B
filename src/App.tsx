import { useEffect, useState } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { SupplierDashboard } from './pages/supplier/SupplierDashboard';
import { CustomerMarketplace } from './pages/customer/CustomerMarketplace';
import { AdminPortalApp, CarrierPortalApp, TransportPortalApp } from './pages/auth/PortalApps';
import { FarmBioPage } from './pages/FarmBioPage';
import { OrderFarmsQrPage } from './pages/OrderFarmsQrPage';
import { OrderDossierPage } from './pages/OrderDossierPage';
import { OrderHistoryArchivePage } from './pages/OrderHistoryArchivePage';
import { UnifiedAuthPage } from './pages/auth/UnifiedAuthPage';
import { RealUserHeader } from './components/shared/RealUserHeader';
import { getStoredUser } from './services/apiClient';
import { getActiveUserForRole, subscribeAuth } from './services/authService';

function SupplierPortalGate() {
  const [sellerUser, setSellerUser] = useState(() => getActiveUserForRole('SUPPLIER'));

  useEffect(() => {
    const sync = () => setSellerUser(getActiveUserForRole('SUPPLIER'));
    sync();
    return subscribeAuth(sync);
  }, []);

  if (!sellerUser) {
    return (
      <UnifiedAuthPage
        initialRole="SUPPLIER"
        lockedRole
        onAuthenticated={() => setSellerUser(getActiveUserForRole('SUPPLIER'))}
      />
    );
  }

  return <SupplierDashboard />;
}

export default function App() {
  const location = useLocation();
  const [currentUser, setCurrentUser] = useState(() => getStoredUser());

  useEffect(() => {
    const sync = () => setCurrentUser(getStoredUser());
    sync();
    return subscribeAuth(sync);
  }, []);

  // 1. Trang Đăng nhập / Đăng ký chung
  if (location.pathname === '/login' || location.pathname === '/register') {
    return <UnifiedAuthPage />;
  }

  // 2. Trang Farm Bio, QR Nhà vườn, Hồ sơ Đơn hàng & Lịch sử truy xuất
  if (
    location.pathname.startsWith('/farm') ||
    location.pathname.startsWith('/order-farms') ||
    location.pathname.startsWith('/order-dossier') ||
    location.pathname.startsWith('/order-history')
  ) {
    return (
      <div className="app-container">
        <RealUserHeader />
        <main className="app-main">
          <Routes>
            <Route path="/farm/:supplierId" element={<FarmBioPage />} />
            <Route path="/farm" element={<FarmBioPage />} />
            <Route path="/order-farms/:orderId" element={<OrderFarmsQrPage />} />
            <Route path="/order-dossier/:orderId" element={<OrderDossierPage />} />
            <Route path="/order-history" element={<OrderHistoryArchivePage />} />
          </Routes>
        </main>
      </div>
    );
  }

  // 3. Phân hệ Admin, Đơn vị vận chuyển & Tài xế: luôn yêu cầu đăng nhập đúng vai trò trước khi vào dashboard
  if (
    location.pathname.startsWith('/admin') ||
    location.pathname.startsWith('/carrier') ||
    location.pathname.startsWith('/transport')
  ) {
    return (
      <Routes>
        <Route path="/admin/*" element={<AdminPortalApp />} />
        <Route path="/carrier/*" element={<CarrierPortalApp />} />
        <Route path="/transport/*" element={<TransportPortalApp />} />
        <Route path="*" element={<Navigate to="/customer" replace />} />
      </Routes>
    );
  }

  // 4. Trang gốc "/" luôn chuyển thẳng sang trang mua (/customer); các phân hệ khác đi đúng vai trò nếu đã đăng nhập
  const getDefaultRoute = () => {
    if (currentUser?.role === 'SUPPLIER' && location.pathname === '/') return '/customer';
    return '/customer';
  };

  const isSellerApp = location.pathname.startsWith('/supplier') && Boolean(getActiveUserForRole('SUPPLIER'));
  const isCustomerApp = location.pathname.startsWith('/customer');

  return (
    <div className={`app-container ${isCustomerApp ? 'customer-app' : isSellerApp ? 'seller-app' : ''}`}>
      {!location.pathname.startsWith('/supplier') && !location.pathname.startsWith('/customer') && <RealUserHeader />}

      <main className="app-main">
        <Routes>
          <Route path="/" element={<Navigate to={getDefaultRoute()} replace />} />
          <Route path="/login" element={<UnifiedAuthPage />} />
          <Route path="/register" element={<UnifiedAuthPage />} />
          <Route path="/supplier/*" element={<SupplierPortalGate />} />
          <Route path="/customer/*" element={<CustomerMarketplace />} />
          <Route path="*" element={<Navigate to="/customer" replace />} />
        </Routes>
      </main>
    </div>
  );
}
