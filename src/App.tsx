import { useEffect, useState } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { SupplierDashboard } from './pages/supplier/SupplierDashboard';
import { CustomerMarketplace } from './pages/customer/CustomerMarketplace';
import { AdminPortalApp, TransportPortalApp } from './pages/auth/PortalApps';
import { FarmBioPage } from './pages/FarmBioPage';
import { UnifiedAuthPage } from './pages/auth/UnifiedAuthPage';
import { RealUserHeader } from './components/shared/RealUserHeader';
import { MotionScoreBadge } from './components/shared/MotionScoreBadge';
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
    return (
      <>
        <UnifiedAuthPage />
        <MotionScoreBadge />
      </>
    );
  }

  // 2. Trang Farm Bio công khai
  if (location.pathname.startsWith('/farm')) {
    return (
      <div className="app-container">
        <RealUserHeader />
        <main className="app-main">
          <Routes>
            <Route path="/farm/:supplierId" element={<FarmBioPage />} />
            <Route path="/farm" element={<FarmBioPage />} />
          </Routes>
        </main>
      </div>
    );
  }

  // 3. Phân hệ Admin & Vận chuyển: luôn yêu cầu đăng nhập đúng vai trò trước khi vào dashboard
  if (location.pathname.startsWith('/admin') || location.pathname.startsWith('/transport')) {
    return (
      <Routes>
        <Route path="/admin/*" element={<AdminPortalApp />} />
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
      <RealUserHeader />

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

      <MotionScoreBadge />
    </div>
  );
}
