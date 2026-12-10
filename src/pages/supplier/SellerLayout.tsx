import { useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useDemoData } from '../../components/shared/useDemoData';
import * as api from '../../services/demoService';
import { getActiveUserForRole, signOutAll } from '../../services/authService';
import './seller.css';
import { AppIcon, type AppIconName } from '../../components/shared/AppIcon';
import { LucideIcon } from '../../components/shared/LucideIcon';

export function SellerLayout({ children }: { children: ReactNode }) {
  const state = useDemoData(async () => ({
    session: await api.getDemoSession(),
    suppliers: await api.getSuppliers(),
    profiles: await api.getBusinessProfiles(),
    orders: await api.getAllOrders(),
  }));
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [noticeOpen, setNoticeOpen] = useState(false);
  const navigate = useNavigate();
  const activeSellerUser = getActiveUserForRole('SUPPLIER');
  const activeSupplierId = activeSellerUser?.id || state.data?.session.activeSupplierId;
  const supplierOrders = (state.data?.orders ?? []).filter(
    order =>
      order.items.some(item => item.supplierId === activeSupplierId) &&
      order.status !== 'DELIVERED'
  );
  const supplier = state.data?.suppliers.find(item => item.id === activeSupplierId);
  const displaySupplierName = activeSellerUser?.name || supplier?.name || 'Nhà cung cấp';
  const displaySupplierRegion = activeSellerUser?.address || supplier?.regionLabel || 'Gia Lai';
  const profile = state.data?.profiles.find(item => item.id === activeSupplierId && item.role === 'SUPPLIER');
  const isLayerApproved =
    profile?.status === 'APPROVED' &&
    (!profile.layer1Status || profile.layer1Status === 'APPROVED') &&
    (!profile.layer2Status || profile.layer2Status === 'APPROVED');
  const links = [
    ['/supplier/orders', 'clipboardList', 'Xử lý đơn hàng'],
    ['/supplier/history', 'clock', 'Lịch sử đơn hàng'],
    ['/supplier/overview', 'barChart', 'Tổng quan & tài chính'],
    ['/supplier/wallet', 'creditCard', 'Ví FarmGoPay'],
    ['/supplier/products', 'package', 'Sản phẩm & báo giá'],
    ['/supplier/preorders', 'sprout', 'Đăng bán trước thu hoạch'],
    ['/supplier/quality', 'shieldCheck', 'Chất lượng & QC'],
    ['/supplier/claims', 'alertTriangle', 'Khiếu nại & bồi thường'],
    ['/supplier/messages', 'messageCircle', 'Tin nhắn khách hàng'],
    ['/supplier/reviews', 'star', 'Đánh giá & phản hồi'],
    ['/supplier/profile', 'building', 'Thông tin nhà vườn'],
  ];
  return <div className="seller-shell">
    <a className="portal-skip-link" href="#seller-main">Đến nội dung chính</a>
    <aside className="seller-sidebar" data-open={menuOpen}>
      <Link to="/supplier" className="seller-brand">
        <img src="/farmgo-logo.png" alt="FARMGO"/>
        <div><strong>FARMGO <em>Seller</em></strong><small>Cổng quản lý nhà cung cấp</small></div>
      </Link>
      <button className="portal-menu-toggle" type="button" aria-expanded={menuOpen} aria-controls="seller-navigation" onClick={() => setMenuOpen(open => !open)}>
        <AppIcon name={menuOpen ? 'close' : 'menu'}/>
        {menuOpen ? 'Đóng menu' : 'Điều hướng'}
      </button>
      <div className="seller-identity">
        <span>{displaySupplierName.charAt(0) || 'N'}</span>
        <div><strong>{displaySupplierName}</strong><small>● Tài khoản Nhà vườn</small></div>
      </div>
      <nav aria-label="Điều hướng seller" id="seller-navigation">
        {links.map(([to,icon,label]) => (
          <NavLink key={to} to={to} end={to === '/supplier'} onClick={() => setMenuOpen(false)}>
            <AppIcon name={icon as AppIconName} size={16}/>
            {label}
          </NavLink>
        ))}
      </nav>
      <footer className="seller-sidebar-footer">
        <div className="seller-sidebar-meta">
          Hệ thống FARMGO B2B<small>Nền tảng cung ứng nông sản</small>
        </div>
        <button
          type="button"
          className="seller-signout-btn"
          onClick={() => {
            void signOutAll().then(() => navigate('/login', { replace: true }));
          }}
        >
          <LucideIcon name="logOut" size={15} /> Đăng xuất
        </button>
      </footer>
    </aside>
    <div className="seller-workspace">
      <header className="seller-topbar">
        <form role="search" onSubmit={event => { event.preventDefault(); navigate(`/supplier/products?q=${encodeURIComponent(query.trim())}`); }}>
          <label className="sr-only" htmlFor="seller-search">Tìm sản phẩm hoặc mã SKU</label>
          <input id="seller-search" placeholder="Tìm sản phẩm, mã SKU, báo giá…" value={query} onChange={event => setQuery(event.target.value)}/>
          <button aria-label="Tìm kiếm"><LucideIcon name="search" size={16}/></button>
        </form>
        <button
          type="button"
          className="seller-notify"
          aria-expanded={noticeOpen}
          onClick={() => setNoticeOpen(open => !open)}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <LucideIcon name="bell" size={15}/> Thông báo đơn mới ({supplierOrders.length})
        </button>
        <Link className="seller-user" to="/supplier/profile">
          <span>{displaySupplierName.charAt(0) || 'N'}</span>
          <div><strong>{displaySupplierName}</strong><small>{displaySupplierRegion}</small></div>
        </Link>
      </header>
      {state.data && !isLayerApproved && (
        <div className="fg-seller-gate-banner" role="status">
          <div>
            <strong>
              {profile?.status === 'REJECTED'
                ? 'Hồ sơ Nhà vườn cần bổ sung để đạt Lớp 1 & Lớp 2'
                : 'Hồ sơ Nhà vườn đang chờ Admin thẩm định Lớp 1 & Lớp 2'}
            </strong>
            <p>
              Lớp 1 (Danh tính &amp; Vùng trồng): <b>{profile?.layer1Status || 'PENDING'}</b> · Lớp 2 (Sản xuất an toàn): <b>{profile?.layer2Status || 'PENDING'}</b>. Đạt cả 2 lớp mới được phép đăng sản phẩm lên bán (Lớp 3).
              {profile?.rejectionReason ? ` Lý do: ${profile.rejectionReason}` : ''}
            </p>
          </div>
          <Link to="/supplier/profile" className="btn-primary">
            Xem &amp; Cập nhật hồ sơ 4 lớp
          </Link>
        </div>
      )}
      {noticeOpen && <div className="seller-notice" role="status">
        <span>
          {supplierOrders.length > 0 ? (
            <>
              Hiện có <strong>{supplierOrders.length}</strong> đơn hàng đang xử lý (mới nhất: <strong>#{supplierOrders[0].id}</strong>).{' '}
              <Link to="/supplier/orders" onClick={() => setNoticeOpen(false)}>Mở danh sách đơn</Link>
            </>
          ) : (
            'Chưa có thông báo đơn mới cho nhà vườn trong phiên demo hiện tại.'
          )}
        </span>
        <button type="button" onClick={() => setNoticeOpen(false)} aria-label="Đóng thông báo"><LucideIcon name="x" size={14}/></button>
      </div>}
      {state.error && <p role="alert">{state.error}</p>}
      <div className="seller-content" id="seller-main" tabIndex={-1}>{children}</div>
      <footer className="seller-footer">
        <div><strong>FARMGO Seller</strong><span>Cổng quản lý nhà cung cấp</span></div>
        <small>© {new Date().getFullYear()} FARMGO B2B Gia Lai</small>
      </footer>
    </div>
  </div>;
}
