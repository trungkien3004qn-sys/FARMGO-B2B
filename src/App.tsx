import { Suspense, lazy, useEffect, useState } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { RealUserHeader } from './components/shared/RealUserHeader';
import { LoadingSpinner } from './components/shared/Feedback';
import { getStoredUser } from './services/apiClient';
import { getActiveUserForRole, subscribeAuth } from './services/authService';
import { hydrateSharedStateFromBackend } from './services/syncClient';
import { syncAllJourneysFromBackend } from './services/orderJourneyService';
import { syncAllPricingLotsFromBackend } from './services/pricingService';
import {
  hydrateBuyerWalletFromDb,
  hydrateDriverWalletFromDb,
  hydrateSupplierWalletFromDb,
} from './services/walletService';
import { hydrateProductReviewsFromDb } from './mocks/productReviews';

const SupplierDashboard = lazy(() =>
  import('./pages/supplier/SupplierDashboard').then(m => ({ default: m.SupplierDashboard }))
);
const CustomerMarketplace = lazy(() =>
  import('./pages/customer/CustomerMarketplace').then(m => ({ default: m.CustomerMarketplace }))
);
const AdminPortalApp = lazy(() =>
  import('./pages/auth/PortalApps').then(m => ({ default: m.AdminPortalApp }))
);
const CarrierPortalApp = lazy(() =>
  import('./pages/auth/PortalApps').then(m => ({ default: m.CarrierPortalApp }))
);
const TransportPortalApp = lazy(() =>
  import('./pages/auth/PortalApps').then(m => ({ default: m.TransportPortalApp }))
);
const FarmBioPage = lazy(() =>
  import('./pages/FarmBioPage').then(m => ({ default: m.FarmBioPage }))
);
const OrderFarmsQrPage = lazy(() =>
  import('./pages/OrderFarmsQrPage').then(m => ({ default: m.OrderFarmsQrPage }))
);
const OrderDossierPage = lazy(() =>
  import('./pages/OrderDossierPage').then(m => ({ default: m.OrderDossierPage }))
);
const OrderHistoryArchivePage = lazy(() =>
  import('./pages/OrderHistoryArchivePage').then(m => ({ default: m.OrderHistoryArchivePage }))
);
const PartnerPurchaseHistoryPage = lazy(() =>
  import('./pages/PartnerPurchaseHistoryPage').then(m => ({ default: m.PartnerPurchaseHistoryPage }))
);
const UnifiedAuthPage = lazy(() =>
  import('./pages/auth/UnifiedAuthPage').then(m => ({ default: m.UnifiedAuthPage }))
);

function RouteFallback() {
  return (
    <div style={{ padding: '48px 16px', display: 'flex', justifyContent: 'center' }}>
      <LoadingSpinner text="Đang tải cổng làm việc..." />
    </div>
  );
}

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

  // Tự động đồng bộ dữ liệu từ Supabase PostgreSQL (bỏ qua trên /login và /register để tăng tốc màn hình đầu)
  const isAuthRoute = location.pathname === '/login' || location.pathname === '/register';
  useEffect(() => {
    if (isAuthRoute) return;
    const runGlobalSync = (force = false) => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void hydrateSharedStateFromBackend(force);
      void syncAllJourneysFromBackend(force);
      void syncAllPricingLotsFromBackend();
      void hydrateProductReviewsFromDb(force);
      const user = getStoredUser();
      if (user?.role === 'BUYER') {
        void hydrateBuyerWalletFromDb(user.id);
      } else if (user?.role === 'SUPPLIER') {
        void hydrateSupplierWalletFromDb(user.id);
      } else if (user?.role === 'DRIVER') {
        void hydrateDriverWalletFromDb(user.id);
      }
    };
    runGlobalSync(true);
    const timer = setInterval(() => runGlobalSync(false), 20000);
    return () => clearInterval(timer);
  }, [isAuthRoute]);

  // 1. Trang Đăng nhập / Đăng ký chung
  if (location.pathname === '/login' || location.pathname === '/register') {
    return (
      <Suspense fallback={<RouteFallback />}>
        <UnifiedAuthPage />
      </Suspense>
    );
  }

  // 2a. Trang công khai quét QR lịch sử mua hàng đối tác (không hiện header đăng nhập / tài xế)
  if (location.pathname.startsWith('/partner-history')) {
    return (
      <div className="app-container">
        <main className="app-main">
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/partner-history/:buyerId/:supplierId" element={<PartnerPurchaseHistoryPage />} />
              <Route path="/partner-history" element={<PartnerPurchaseHistoryPage />} />
            </Routes>
          </Suspense>
        </main>
      </div>
    );
  }

  // 2b. Trang Farm Bio, QR Nhà vườn, Hồ sơ Đơn hàng & Lịch sử truy xuất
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
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/farm/:supplierId" element={<FarmBioPage />} />
              <Route path="/farm" element={<FarmBioPage />} />
              <Route path="/order-farms/:orderId" element={<OrderFarmsQrPage />} />
              <Route path="/order-dossier/:orderId" element={<OrderDossierPage />} />
              <Route path="/order-history" element={<OrderHistoryArchivePage />} />
            </Routes>
          </Suspense>
        </main>
      </div>
    );
  }

  // 3. Phân hệ Đơn vị vận chuyển & Tài xế: luôn yêu cầu đăng nhập đúng vai trò trước khi vào dashboard
  if (
    location.pathname.startsWith('/admin') ||
    location.pathname.startsWith('/carrier') ||
    location.pathname.startsWith('/transport')
  ) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/admin/*" element={<AdminPortalApp />} />
          <Route path="/carrier/*" element={<CarrierPortalApp />} />
          <Route path="/transport/*" element={<TransportPortalApp />} />
          <Route path="*" element={<Navigate to="/customer" replace />} />
        </Routes>
      </Suspense>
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
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<Navigate to={getDefaultRoute()} replace />} />
            <Route path="/login" element={<UnifiedAuthPage />} />
            <Route path="/register" element={<UnifiedAuthPage />} />
            <Route path="/supplier/*" element={<SupplierPortalGate />} />
            <Route path="/customer/*" element={<CustomerMarketplace />} />
            <Route path="*" element={<Navigate to="/customer" replace />} />
          </Routes>
        </Suspense>
      </main>
    </div>
  );
}
