import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { setDemoRole } from '../../services/demoService';
import { getPortalSession, signOutDemoPortal } from '../../services/portalSessionService';
import {
  getActiveUserForRole,
  getAvailableAccounts,
  loginAccount,
  registerBasicAccount,
  signOutAll,
  subscribeAuth,
} from '../../services/authService';
import type { BackendUser } from '../../services/apiClient';
import type { PortalName, PortalSession } from '../../types/portalSession';
import { AdminDashboard } from '../admin/AdminDashboard';
import { TransportDashboard } from '../transport/TransportDashboard';
import { CarrierDashboard } from '../carrier/CarrierDashboard';
import { UnifiedAuthPage } from './UnifiedAuthPage';
import './portal-auth.css';

function resolvePortalSession(portal: PortalName): PortalSession | null {
  const requiredRole = portal === 'admin' ? 'ADMIN' : portal === 'carrier' ? 'CARRIER' : 'DRIVER';
  const authUser = getActiveUserForRole(requiredRole);
  if (!authUser) return null;
  const existing = getPortalSession(portal);
  if (existing && existing.account === authUser.email) return existing;
  return {
    portal,
    account: authUser.email,
    displayName: authUser.name,
    signedInAt: new Date().toISOString(),
  };
}

export function AdminPortalApp() {
  const [session, setSession] = useState<PortalSession | null | undefined>(() => resolvePortalSession('admin'));
  const [error, setError] = useState('');
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const sync = () => setSession(resolvePortalSession('admin'));
    sync();
    return subscribeAuth(sync);
  }, []);

  useEffect(() => {
    if (session) {
      void setDemoRole('ADMIN').catch(cause =>
        setError(cause instanceof Error ? cause.message : 'Không mở được phiên Admin.')
      );
    }
  }, [session]);

  const signIn = async (account: string, password: string) => {
    try {
      await loginAccount(account, password, 'ADMIN');
      setSession(resolvePortalSession('admin'));
      setError('');
      if (location.pathname === '/admin/login') {
        navigate('/admin', { replace: true });
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Đăng nhập Admin chưa thành công.');
    }
  };

  const signOut = async () => {
    signOutDemoPortal('admin');
    await signOutAll();
    setSession(null);
    navigate('/login', { replace: true });
  };

  if (session === undefined) return <PortalLoading />;
  if (!session) return <PortalLogin portal="admin" error={error} onSignIn={signIn} />;
  if (location.pathname === '/admin/login') return <Navigate to="/admin" replace />;

  return (
    <div className="isolated-portal isolated-admin">
      <AdminDashboard displayName={session.displayName} onSignOut={() => void signOut()} />
    </div>
  );
}

interface CarrierRegisterPayload {
  displayName: string;
  account: string;
  password: string;
  taxCode: string;
  businessLicense: string;
  address: string;
}

const PRESET_CARRIERS = [
  'Giao Hàng Nhanh (GHN Express)',
  'Giao Hàng Tiết Kiệm (GHTK)',
  'Viettel Post Logistics',
  'J&T Express Agriculture',
];

export function CarrierPortalApp() {
  const [session, setSession] = useState<PortalSession | null | undefined>(() =>
    resolvePortalSession('carrier')
  );
  const navigate = useNavigate();

  useEffect(() => {
    const sync = () => setSession(resolvePortalSession('carrier'));
    sync();
    return subscribeAuth(sync);
  }, []);

  const signOut = async () => {
    signOutDemoPortal('carrier');
    await signOutAll();
    setSession(null);
    navigate('/login', { replace: true });
  };

  if (session === undefined) return <PortalLoading />;
  if (!session) {
    return (
      <UnifiedAuthPage
        initialRole="CARRIER"
        lockedRole
        onAuthenticated={() => setSession(resolvePortalSession('carrier'))}
      />
    );
  }

  return (
    <div className="isolated-portal isolated-carrier">
      <CarrierDashboard session={session} onSignOut={() => void signOut()} />
    </div>
  );
}

export function TransportPortalApp() {
  const [session, setSession] = useState<PortalSession | null | undefined>(() => resolvePortalSession('transport'));
  const [error, setError] = useState('');
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const sync = () => setSession(resolvePortalSession('transport'));
    sync();
    return subscribeAuth(sync);
  }, []);

  const signIn = async (account: string, password: string) => {
    try {
      await loginAccount(account, password, 'DRIVER');
      setSession(resolvePortalSession('transport'));
      setError('');
      navigate('/transport/dashboard', { replace: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Đăng nhập Vận chuyển chưa thành công.');
    }
  };

  const register = async (payload: CarrierRegisterPayload) => {
    try {
      await registerBasicAccount({
        email: payload.account,
        password: payload.password,
        name: payload.displayName,
        companyName: payload.displayName,
        taxCode: payload.taxCode,
        businessLicense: payload.businessLicense,
        address: payload.address,
        role: 'DRIVER',
      });
      setSession(resolvePortalSession('transport'));
      setError('');
      navigate('/transport/dashboard', { replace: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Đăng ký tài khoản vận chuyển chưa thành công.');
    }
  };

  const signOut = async () => {
    signOutDemoPortal('transport');
    await signOutAll();
    setSession(null);
    navigate('/login', { replace: true });
  };

  if (session === undefined) return <PortalLoading />;
  if (!session) {
    return (
      <PortalLogin
        portal="transport"
        mode={location.pathname.endsWith('/register') ? 'register' : 'login'}
        error={error}
        onSignIn={signIn}
        onRegister={register}
      />
    );
  }
  if (location.pathname.endsWith('/login') || location.pathname.endsWith('/register') || location.pathname === '/transport') {
    return <Navigate to="/transport/dashboard" replace />;
  }

  return (
    <div className="isolated-portal isolated-transport">
      <TransportDashboard session={session} onSignOut={() => void signOut()} />
    </div>
  );
}

function PortalLogin({
  portal,
  mode = 'login',
  error,
  onSignIn,
  onRegister,
}: {
  portal: PortalName;
  mode?: 'login' | 'register';
  error: string;
  onSignIn: (account: string, password: string) => Promise<void> | void;
  onRegister?: (payload: CarrierRegisterPayload) => Promise<void> | void;
}) {
  const isTransport = portal === 'transport';
  const [displayName, setDisplayName] = useState('');
  const [taxCode, setTaxCode] = useState('');
  const [businessLicense, setBusinessLicense] = useState('');
  const [address, setAddress] = useState('212 Trần Thị Kỷ, Phường 10, Quận 10, TP.HCM');
  const [liabilityAgreed, setLiabilityAgreed] = useState(true);
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('123456');
  const [confirmPassword, setConfirmPassword] = useState('123456');
  const [localError, setLocalError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sampleAccounts, setSampleAccounts] = useState<BackendUser[]>([]);
  const registering = isTransport && mode === 'register';

  useEffect(() => {
    let alive = true;
    getAvailableAccounts(isTransport ? 'DRIVER' : 'ADMIN')
      .then(res => {
        if (alive) setSampleAccounts(res.accounts);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isTransport]);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLocalError('');
    if (registering && password !== confirmPassword) {
      setLocalError('Mật khẩu nhập lại chưa khớp.');
      return;
    }
    if (registering && !liabilityAgreed) {
      setLocalError('Vui lòng đồng ý với Quy chế Bồi thường & Cơ chế Ví Điện Tử FarmGo.');
      return;
    }
    setBusy(true);
    try {
      if (registering) {
        await onRegister?.({
          displayName,
          account,
          password,
          taxCode,
          businessLicense,
          address,
        });
      } else {
        await onSignIn(account, password);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className={`portal-auth-page ${isTransport ? 'auth-transport' : 'auth-admin'}`}>
      <header className="auth-portal-masthead">
        <Link to="/customer" className="auth-portal-brand">
          <img src="/farmgo-logo.png" alt="FARMGO" />
          <span>
            <strong>{isTransport ? 'Express LogiHub' : 'Trung tâm điều hành HQ'}</strong>
            <small>{isTransport ? 'Vận chuyển nông sản B2B' : 'Quản trị hệ thống'}</small>
          </span>
        </Link>
        <span className="auth-portal-demo">DỮ LIỆU MÔ PHỎNG</span>
      </header>
      <section className="auth-form-side">
        <div className="auth-form-wrap">
          <Link to="/customer" className="auth-mobile-brand">
            Quay về trang mua hàng
          </Link>
          {isTransport && (
            <div className="auth-mode-switch">
              <Link className={!registering ? 'active' : ''} to="/transport/login">
                Đăng nhập
              </Link>
              <Link className={registering ? 'active' : ''} to="/transport/register">
                Đăng ký nhà xe
              </Link>
            </div>
          )}
          <p className="auth-form-kicker">{isTransport ? 'CỔNG GIAO NHẬN' : 'KHU VỰC QUẢN TRỊ'}</p>
          <h2>{registering ? 'Tạo tài khoản vận chuyển' : isTransport ? 'Đăng nhập vận chuyển' : 'Đăng nhập Admin'}</h2>
          <p className="auth-form-description">
            {registering
              ? 'Tạo hồ sơ tài xế hoặc đơn vị vận tải để truy cập bảng điều phối chuyến giao.'
              : isTransport
              ? 'Vui lòng đăng nhập tài khoản Vận chuyển trước khi vào bảng điều phối chuyến.'
              : 'Vui lòng đăng nhập tài khoản Quản trị trước khi truy cập trung tâm điều hành.'}
          </p>

          {!registering && sampleAccounts.length > 0 && (
            <div className="fg-portal-quick-list">
              <span>Tài khoản mẫu có sẵn:</span>
              {sampleAccounts.map(acc => (
                <button
                  key={acc.id}
                  type="button"
                  className="btn-secondary fg-portal-quick-btn"
                  disabled={busy}
                  onClick={() => void onSignIn(acc.email, '123456')}
                >
                  Đăng nhập nhanh: {acc.name} ({acc.email})
                </button>
              ))}
            </div>
          )}

          <form className="auth-form" onSubmit={e => void submit(e)}>
            {registering && (
              <>
                <div className="carrier-preset-block">
                  <span className="carrier-preset-label">Chọn nhanh Hãng / Đơn vị vận chuyển</span>
                  <div className="carrier-preset-grid">
                    {PRESET_CARRIERS.map(name => (
                      <button
                        key={name}
                        type="button"
                        className={`carrier-preset-btn ${displayName === name ? 'is-selected' : ''}`}
                        onClick={() => setDisplayName(name)}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                </div>

                <label>
                  Tên Hãng / Đơn vị vận chuyển *
                  <input
                    autoComplete="organization"
                    value={displayName}
                    onChange={event => setDisplayName(event.target.value)}
                    placeholder="Nhập tên hãng vận chuyển..."
                    required
                  />
                </label>

                <div className="carrier-two-col">
                  <label>
                    Mã Số Thuế (MST) *
                    <input
                      value={taxCode}
                      onChange={event => setTaxCode(event.target.value)}
                      placeholder="Ví dụ: 0312984572"
                      required
                    />
                  </label>
                  <label>
                    Số Giấy Phép KD *
                    <input
                      value={businessLicense}
                      onChange={event => setBusinessLicense(event.target.value)}
                      placeholder="GPKD-2026/TPHCM"
                      required
                    />
                  </label>
                </div>

                <label>
                  Địa Chỉ Trụ Sở Cụ Thể (Gần vùng nông sản) *
                  <input
                    autoComplete="street-address"
                    value={address}
                    onChange={event => setAddress(event.target.value)}
                    placeholder="Số nhà, Tên đường, Phường/Xã, Quận/Huyện, Tỉnh/TP"
                    required
                  />
                </label>
              </>
            )}
            <label>
              {isTransport ? 'Email tài khoản vận chuyển *' : 'Email quản trị'}
              <input
                type="email"
                autoComplete="username"
                value={account}
                onChange={event => setAccount(event.target.value)}
                placeholder={isTransport ? 'driver@farmgo.vn' : 'admin@farmgo.vn'}
                required
              />
            </label>
            <label>
              Mật khẩu *
              <input
                type="password"
                autoComplete={registering ? 'new-password' : 'current-password'}
                value={password}
                onChange={event => setPassword(event.target.value)}
                placeholder="Nhập mật khẩu (mẫu: 123456)"
                required
              />
            </label>
            {registering && (
              <>
                <label>
                  Nhập lại mật khẩu *
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={event => setConfirmPassword(event.target.value)}
                    placeholder="Nhập lại mật khẩu"
                    required
                  />
                </label>

                <div className="carrier-liability-box">
                  <strong>Quy Định Trách Nhiệm Vận Chuyển &amp; Cơ Chế Ví FarmGo</strong>
                  <p>
                    Khi hàng giao đến bị hư hỏng, Admin FarmGo sẽ tạm ứng hoàn tiền cho người mua và tiến hành truy xuất dữ liệu bàn giao. Nếu xác định lỗi phát sinh trong quá trình vận chuyển, số tiền bồi thường sẽ được <strong>truy thu trực tiếp từ Ví Nhà Xe</strong> (có quyền phản bác kèm bằng chứng trong 24h).
                  </p>
                  <label className="carrier-liability-check">
                    <input
                      type="checkbox"
                      checked={liabilityAgreed}
                      onChange={e => setLiabilityAgreed(e.target.checked)}
                      required
                    />
                    <span>Tôi đồng ý với Quy chế Bồi thường &amp; Cơ chế Ví Điện Tử FarmGo.</span>
                  </label>
                </div>
              </>
            )}
            {(error || localError) && (
              <p className="auth-error" role="alert">
                {localError || error}
              </p>
            )}
            <button className="auth-submit" type="submit" disabled={busy}>
              {busy ? 'Đang xử lý...' : registering ? 'Đăng Ký & Kích Hoạt Ví Nhà Xe →' : 'Đăng nhập vào cổng'}
            </button>
          </form>
          {!isTransport && <p className="auth-no-register">Tài khoản Admin do hệ thống cấp, không mở đăng ký công khai.</p>}
          <Link to="/customer" className="auth-return-link">
            Quay về trang mua hàng
          </Link>
        </div>
      </section>
    </main>
  );
}

function PortalLoading() {
  return (
    <main className="portal-loading" role="status">
      Đang kiểm tra phiên đăng nhập...
    </main>
  );
}
