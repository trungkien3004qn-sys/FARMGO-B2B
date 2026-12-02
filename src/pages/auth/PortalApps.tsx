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
import './portal-auth.css';

function resolvePortalSession(portal: PortalName): PortalSession | null {
  const requiredRole = portal === 'admin' ? 'ADMIN' : 'DRIVER';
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
    navigate('/admin/login', { replace: true });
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

  const register = async (displayName: string, account: string, password: string) => {
    try {
      await registerBasicAccount({
        email: account,
        password,
        name: displayName,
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
    navigate('/transport/login', { replace: true });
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
  onRegister?: (displayName: string, account: string, password: string) => Promise<void> | void;
}) {
  const isTransport = portal === 'transport';
  const [displayName, setDisplayName] = useState('');
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('123456');
  const [confirmPassword, setConfirmPassword] = useState('');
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
    setBusy(true);
    try {
      if (registering) {
        await onRegister?.(displayName, account, password);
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
              <label>
                Tên hiển thị
                <input
                  autoComplete="name"
                  value={displayName}
                  onChange={event => setDisplayName(event.target.value)}
                  placeholder="Tên tài xế hoặc đội xe"
                  required
                />
              </label>
            )}
            <label>
              {isTransport ? 'Email tài khoản vận chuyển' : 'Email quản trị'}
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
              Mật khẩu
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
              <label>
                Nhập lại mật khẩu
                <input
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={event => setConfirmPassword(event.target.value)}
                  placeholder="Nhập lại mật khẩu"
                  required
                />
              </label>
            )}
            {(error || localError) && (
              <p className="auth-error" role="alert">
                {localError || error}
              </p>
            )}
            <button className="auth-submit" type="submit" disabled={busy}>
              {busy ? 'Đang xử lý...' : registering ? 'Tạo tài khoản vận chuyển' : 'Đăng nhập vào cổng'}
            </button>
          </form>
          <div className="auth-demo-note">
            <span>i</span>
            <p>
              {isTransport
                ? 'Khi chạy không có máy chủ backend, tài khoản được xác thực mô phỏng trong trình duyệt.'
                : 'Phiên đăng nhập quản trị phục vụ kiểm thử điều phối và duyệt hồ sơ 4 lớp.'}
            </p>
          </div>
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
