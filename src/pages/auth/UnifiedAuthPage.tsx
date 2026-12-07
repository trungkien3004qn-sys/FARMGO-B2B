import { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { getStoredUser } from '../../services/apiClient';
import type { BackendUser } from '../../services/apiClient';
import {
  getAvailableAccounts,
  loginAccount,
  registerBasicAccount,
  registerSupplierAccount,
  signOutAll,
  type AppRole,
} from '../../services/authService';
import { AppIcon, type AppIconName } from '../../components/shared/AppIcon';
import { SupplierOnboardingForm, type SupplierOnboardingSubmitPayload } from './SupplierOnboardingForm';

export function UnifiedAuthPage({
  initialRole,
  lockedRole = false,
  onAuthenticated,
}: {
  initialRole?: AppRole;
  lockedRole?: boolean;
  onAuthenticated?: (user: BackendUser) => void;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [accountRevision, setAccountRevision] = useState(0);
  const [accountsLoading, setAccountsLoading] = useState(true);
  const [accountsError, setAccountsError] = useState('');
  const [currentUser, setCurrentUser] = useState<BackendUser | null>(getStoredUser());
  const [selectedRole, setSelectedRole] = useState<AppRole>(initialRole ?? 'BUYER');
  const [authMode, setAuthMode] = useState<'quick' | 'login' | 'register'>(
    location.pathname === '/register' ? 'register' : 'quick'
  );
  const [accounts, setAccounts] = useState<BackendUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Form Đăng nhập thủ công
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('123456');

  // Form Đăng ký nhanh cho BUYER / DRIVER
  const [regName, setRegName] = useState('');
  const [regCompanyName, setRegCompanyName] = useState('');
  const [regTaxCode, setRegTaxCode] = useState('');
  const [regBusinessLicense, setRegBusinessLicense] = useState('');
  const [regLiabilityAgreed, setRegLiabilityAgreed] = useState(true);
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regAddress, setRegAddress] = useState('');
  const [regPassword, setRegPassword] = useState('123456');
  const [showRegPassword, setShowRegPassword] = useState(false);

  useEffect(() => {
    if (initialRole) setSelectedRole(initialRole);
  }, [initialRole]);

  useEffect(() => {
    let isMounted = true;
    setAccountsLoading(true);
    setAccountsError('');
    getAvailableAccounts()
      .then(res => {
        if (isMounted) {
          setAccounts(res.accounts);
        }
      })
      .catch(err => {
        if (isMounted) setAccountsError(err instanceof Error ? err.message : 'Không tải được danh sách tài khoản.');
      })
      .finally(() => {
        if (isMounted) setAccountsLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, [accountRevision]);

  const handleRedirectByRole = (user: BackendUser) => {
    if (onAuthenticated) {
      onAuthenticated(user);
      return;
    }
    if (user.role === 'SUPPLIER') {
      navigate('/supplier/orders', { replace: true });
    } else if (user.role === 'BUYER') {
      navigate('/customer', { replace: true });
    } else if (user.role === 'CARRIER') {
      navigate('/carrier', { replace: true });
    } else if (user.role === 'DRIVER') {
      navigate('/transport/dashboard', { replace: true });
    } else if (user.role === 'ADMIN') {
      navigate('/admin', { replace: true });
    }
  };

  const handleQuickLogin = async (acc: BackendUser) => {
    setLoading(true);
    setError(null);
    try {
      const res = await loginAccount(acc.email, '123456', lockedRole ? selectedRole : undefined);
      setCurrentUser(res.user);
      setSuccessMsg(`Đăng nhập thành công: ${res.user.name}`);
      handleRedirectByRole(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng nhập không thành công.');
    } finally {
      setLoading(false);
    }
  };

  const handleManualLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await loginAccount(loginEmail, loginPassword, lockedRole ? selectedRole : undefined);
      setCurrentUser(res.user);
      setSuccessMsg('Đăng nhập thành công. Đang chuyển hướng...');
      handleRedirectByRole(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Email hoặc mật khẩu không chính xác.');
    } finally {
      setLoading(false);
    }
  };

  const handleBasicRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedRole !== 'BUYER' && selectedRole !== 'DRIVER') return;
    if (selectedRole === 'DRIVER' && !regLiabilityAgreed) {
      setError('Vui lòng đồng ý với Quy chế Bồi thường & Cơ chế Ví Điện Tử FarmGo.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await registerBasicAccount({
        email: regEmail,
        password: regPassword,
        name: regName || regCompanyName,
        role: selectedRole,
        companyName: regCompanyName,
        taxCode: regTaxCode,
        businessLicense: selectedRole === 'DRIVER' ? regBusinessLicense : undefined,
        phone: regPhone,
        address: regAddress,
      });
      setCurrentUser(res.user);
      setAccountRevision(n => n + 1);
      setSuccessMsg(`Tạo tài khoản ${res.user.name} thành công.`);
      handleRedirectByRole(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tạo được tài khoản.');
    } finally {
      setLoading(false);
    }
  };

  const handleSupplierRegister = async (payload: SupplierOnboardingSubmitPayload) => {
    setLoading(true);
    setError(null);
    try {
      const res = await registerSupplierAccount({
        email: payload.email || '',
        password: payload.password || '123456',
        businessName: payload.businessName,
        contactName: payload.contactName,
        phone: payload.phone,
        cccd: payload.cccd,
        taxCode: payload.taxCode,
        address: payload.address,
        mapPin: payload.mapPin,
        farmAreaHa: payload.farmAreaHa,
        mainCrops: payload.mainCrops,
        seasonalPlans: payload.seasonalPlans,
        farmPhotos: payload.farmPhotos,
        landUseDocImage: payload.landUseDocImage,
        surveyMethod: payload.surveyMethod,
        surveyDate: payload.surveyDate,
        surveyTimeSlot: payload.surveyTimeSlot,
        safetyCommitmentImage: payload.safetyCommitmentImage,
        safetyPledgeAccepted: payload.safetyPledgeAccepted,
      });
      setCurrentUser(res.user);
      setAccountRevision(n => n + 1);
      setSuccessMsg('Đã gửi hồ sơ đăng ký bán qua 4 lớp. Đang chuyển vào cổng Nhà vườn để theo dõi trạng thái duyệt.');
      handleRedirectByRole(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể nộp hồ sơ đăng ký nhà vườn.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await signOutAll();
    setCurrentUser(null);
    setSuccessMsg('Đã đăng xuất.');
  };

  const roleAccounts = accounts.filter(acc => acc.role === selectedRole);

  const roleInfo: Record<AppRole, { title: string; desc: string }> = {
    BUYER: {
      title: 'Khách hàng doanh nghiệp F&B',
      desc: 'Khám phá nguồn nông sản tươi, so sánh giá công khai và đặt mua nguyên liệu trực tiếp từ nhà vườn.',
    },
    SUPPLIER: {
      title: 'Nhà vườn & Hợp tác xã nông sản',
      desc: 'Đăng nhập tài khoản Nhà vườn hoặc hoàn tất đăng ký xác minh 4 lớp (Danh tính & vùng trồng, Sản xuất an toàn, Chờ Admin duyệt, Trần sản lượng).',
    },
    CARRIER: {
      title: 'Đơn vị vận chuyển (Điều phối & Gán tài xế)',
      desc: 'Tiếp nhận đơn hàng mới trong thời gian chờ 30 phút, phân công tài xế chạy tuyến và chuyển đơn sang Nhà vườn đóng gói.',
    },
    DRIVER: {
      title: 'Tài xế giao nhận (Vận hành thực địa)',
      desc: 'Thực hiện các chuyến đã được ĐVVC điều phối, xác nhận từng mốc kèm ảnh, video, GPS và đồng xác nhận OTP.',
    },
    ADMIN: {
      title: 'Ban điều hành hệ thống sàn FARMGO',
      desc: 'Thẩm định hồ sơ nhà vườn 4 lớp, điều phối đơn hàng, kiểm soát sản lượng và đối soát ví Escrow.',
    },
  };

  const roles: { role: AppRole; icon: AppIconName; label: string; description: string }[] = [
    { role: 'BUYER', icon: 'building', label: 'Bên mua F&B', description: 'Đặt sỉ nông sản tươi' },
    { role: 'SUPPLIER', icon: 'leaf', label: 'Nhà vườn / HTX', description: 'Đăng bán & xác minh 4 lớp' },
    { role: 'CARRIER', icon: 'truck', label: 'Đơn vị vận chuyển', description: 'Nhận đơn & điều phối tài xế' },
    { role: 'DRIVER', icon: 'truck', label: 'Tài xế', description: 'Chạy tuyến & xác nhận mốc' },
    { role: 'ADMIN', icon: 'shield', label: 'Quản trị sàn', description: 'Thẩm định & đối soát' },
  ];

  return (
    <main className="unified-auth">
      <div className="unified-auth-inner">
        <header className="unified-auth-heading">
          <div className="fg-auth-top-bar">
            <Link to="/customer" aria-label="Về trang chợ nông sản">
              <img src="/farmgo-logo.png" alt="FARMGO" width={120} height={68} />
            </Link>
            <Link to="/customer" className="btn-secondary">
              Về trang mua hàng
            </Link>
          </div>
          <h1>{lockedRole && selectedRole === 'SUPPLIER' ? 'Đăng nhập cổng Nhà vườn' : 'Chọn không gian làm việc'}</h1>
          <p>
            {lockedRole && selectedRole === 'SUPPLIER'
              ? 'Vui lòng đăng nhập tài khoản Nhà vườn hoặc đăng ký hồ sơ xác minh 4 lớp trước khi truy cập trang quản lý bán hàng.'
              : 'Đăng nhập FARMGO theo vai trò của bạn trong chuỗi cung ứng nông sản.'}
          </p>
        </header>

        {currentUser && (!lockedRole || currentUser.role === selectedRole) && (
          <div className="unified-session">
            <span>
              Phiên hiện tại: <strong>{currentUser.name}</strong> ({currentUser.role})
            </span>
            <div className="action-row">
              <button className="btn-primary" type="button" onClick={() => handleRedirectByRole(currentUser)}>
                Tiếp tục làm việc
              </button>
              <button className="btn-secondary" type="button" onClick={() => void handleLogout()}>
                Đăng xuất
              </button>
            </div>
          </div>
        )}

        {currentUser && lockedRole && currentUser.role !== selectedRole && (
          <div className="fg-feedback" role="status">
            Bạn đang đăng nhập tài khoản <strong>{currentUser.name}</strong> ({currentUser.role}). Vui lòng đăng nhập tài khoản <strong>Nhà vườn</strong> để tiếp tục.
          </div>
        )}

        {error && (
          <div className="fg-feedback is-error" role="alert">
            {error}
          </div>
        )}
        {successMsg && (
          <p className="fg-feedback" role="status">
            {successMsg}
          </p>
        )}

        {!lockedRole && (
          <section aria-label="Chọn phân hệ" className="unified-role-grid">
            {roles.map(item => {
              const isSelected = selectedRole === item.role;
              return (
                <button
                  key={item.role}
                  type="button"
                  className="unified-role"
                  aria-pressed={isSelected}
                  onClick={() => {
                    setSelectedRole(item.role);
                    setError(null);
                    if (item.role === 'ADMIN' && authMode === 'register') setAuthMode('login');
                  }}
                >
                  {isSelected && (
                    <motion.div
                      layoutId="subsystem-active-highlight"
                      className="subsystem-active-highlight"
                      transition={{ type: 'spring', damping: 28, stiffness: 400 }}
                    />
                  )}
                  <AppIcon name={item.icon} />
                  <strong>{item.label}</strong>
                  <span>{item.description}</span>
                </button>
              );
            })}
          </section>
        )}

        <section className="unified-auth-panel" aria-labelledby="auth-role-title">
          <div className="unified-panel-heading">
            <h2 id="auth-role-title">{roleInfo[selectedRole].title}</h2>
            <p>{roleInfo[selectedRole].desc}</p>
          </div>

          <div className="unified-auth-tabs" role="group" aria-label="Cách đăng nhập">
            <button
              type="button"
              aria-pressed={authMode === 'quick'}
              onClick={() => {
                setAuthMode('quick');
                setError(null);
              }}
            >
              Tài khoản có sẵn
            </button>
            <button
              type="button"
              aria-pressed={authMode === 'login'}
              onClick={() => {
                setAuthMode('login');
                setError(null);
              }}
            >
              Đăng nhập bằng Email
            </button>
            {selectedRole !== 'ADMIN' && (
              <button
                type="button"
                aria-pressed={authMode === 'register'}
                onClick={() => {
                  setAuthMode('register');
                  setError(null);
                }}
              >
                {selectedRole === 'SUPPLIER' ? 'Đăng ký bán (4 lớp)' : 'Đăng ký mới'}
              </button>
            )}
          </div>

          {authMode === 'quick' && (
            <div aria-busy={accountsLoading}>
              {accountsLoading ? (
                <p role="status">Đang tải danh sách tài khoản...</p>
              ) : accountsError ? (
                <div className="fg-feedback is-error" role="alert">
                  <span>{accountsError}</span>
                  <button type="button" className="btn-secondary" onClick={() => setAccountRevision(n => n + 1)}>
                    Thử lại
                  </button>
                </div>
              ) : roleAccounts.length ? (
                <div className="unified-account-grid" key={selectedRole}>
                  {roleAccounts.map(acc => (
                    <article className="unified-account" key={`${acc.role}-${acc.id}-${acc.email}`}>
                      <h3>{acc.name}</h3>
                      {acc.companyName && <p>{acc.companyName}</p>}
                      <span>{acc.email}</span>
                      {acc.address && <small>{acc.address}</small>}
                      <button
                        className="btn-primary"
                        type="button"
                        disabled={loading}
                        onClick={() => void handleQuickLogin(acc)}
                      >
                        {loading ? 'Đang đăng nhập...' : 'Đăng nhập tài khoản'}
                      </button>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="fg-empty">
                  <h3>Chưa có tài khoản trong phân hệ này</h3>
                  <p>Chọn đăng nhập bằng email hoặc tạo tài khoản mới.</p>
                </div>
              )}
            </div>
          )}

          {authMode === 'login' && (
            <form className="unified-auth-form" onSubmit={e => void handleManualLogin(e)}>
              <label htmlFor="auth-email">
                Email tài khoản
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="username"
                  required
                  value={loginEmail}
                  onChange={e => setLoginEmail(e.target.value)}
                  placeholder="Nhập email tài khoản"
                />
              </label>
              <label htmlFor="auth-password">
                Mật khẩu
                <input
                  id="auth-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={loginPassword}
                  onChange={e => setLoginPassword(e.target.value)}
                />
              </label>
              <button type="submit" className="btn-primary" disabled={loading}>
                {loading ? 'Đang đăng nhập...' : 'Đăng nhập'}
              </button>
            </form>
          )}

          {authMode === 'register' && selectedRole === 'SUPPLIER' && (
            <SupplierOnboardingForm
              mode="register"
              busy={loading}
              error={error}
              onSubmit={handleSupplierRegister}
            />
          )}

          {authMode === 'register' && (selectedRole === 'BUYER' || selectedRole === 'DRIVER') && (
            <form className="unified-auth-form" onSubmit={e => void handleBasicRegister(e)}>
              <p className="unified-required-note">Các trường có dấu * là bắt buộc.</p>
              {selectedRole === 'DRIVER' && (
                <div className="carrier-preset-block">
                  <span className="carrier-preset-label">Chọn nhanh Hãng / Đơn vị vận chuyển</span>
                  <div className="carrier-preset-grid">
                    {[
                      'Giao Hàng Nhanh (GHN Express)',
                      'Giao Hàng Tiết Kiệm (GHTK)',
                      'Viettel Post Logistics',
                      'J&T Express Agriculture',
                    ].map(name => (
                      <button
                        key={name}
                        type="button"
                        className={`carrier-preset-btn ${regCompanyName === name ? 'is-selected' : ''}`}
                        onClick={() => {
                          setRegCompanyName(name);
                          if (!regName) setRegName(name);
                        }}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="form-grid">
                <label htmlFor="reg-name">
                  {selectedRole === 'DRIVER' ? 'Người đại diện / Tài xế chính *' : 'Họ tên người đại diện *'}
                  <input
                    id="reg-name"
                    autoComplete="name"
                    required
                    value={regName}
                    onChange={e => setRegName(e.target.value)}
                  />
                </label>
                <label htmlFor="reg-company">
                  {selectedRole === 'DRIVER' ? 'Tên Hãng / Đơn vị vận chuyển *' : 'Tên quán F&B / Doanh nghiệp'}
                  <input
                    id="reg-company"
                    autoComplete="organization"
                    required={selectedRole === 'DRIVER'}
                    value={regCompanyName}
                    onChange={e => setRegCompanyName(e.target.value)}
                    placeholder={selectedRole === 'DRIVER' ? 'VD: Giao Hàng Nhanh (GHN Express)' : 'VD: The Coffee House'}
                  />
                </label>
                <label htmlFor="reg-tax-code">
                  Mã số thuế (MST) *
                  <input
                    id="reg-tax-code"
                    required
                    value={regTaxCode}
                    onChange={e => setRegTaxCode(e.target.value)}
                    placeholder={selectedRole === 'DRIVER' ? 'VD: 0312984572' : 'VD: 0312867172'}
                  />
                </label>
                {selectedRole === 'DRIVER' && (
                  <label htmlFor="reg-biz-license">
                    Số Giấy Phép KD *
                    <input
                      id="reg-biz-license"
                      required
                      value={regBusinessLicense}
                      onChange={e => setRegBusinessLicense(e.target.value)}
                      placeholder="VD: GPKD-2026/TPHCM"
                    />
                  </label>
                )}
                <label htmlFor="reg-email">
                  Email đăng nhập *
                  <input
                    id="reg-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={regEmail}
                    onChange={e => setRegEmail(e.target.value)}
                  />
                </label>
                <label htmlFor="reg-phone">
                  Số điện thoại
                  <input
                    id="reg-phone"
                    type="tel"
                    autoComplete="tel"
                    value={regPhone}
                    onChange={e => setRegPhone(e.target.value)}
                  />
                </label>
              </div>
              <label htmlFor="reg-address">
                {selectedRole === 'DRIVER' ? 'Địa Chỉ Trụ Sở Cụ Thể (Gần vùng nông sản) *' : 'Địa chỉ'}
                <input
                  id="reg-address"
                  autoComplete="street-address"
                  required={selectedRole === 'DRIVER'}
                  value={regAddress}
                  onChange={e => setRegAddress(e.target.value)}
                  placeholder={selectedRole === 'DRIVER' ? '212 Trần Thị Kỷ, Phường 10, Quận 10, TP.HCM' : 'Số nhà, đường, quận/huyện...'}
                />
              </label>
              <label htmlFor="reg-password">
                Mật khẩu *
                <div className="fg-password-input-wrap">
                  <input
                    id="reg-password"
                    type={showRegPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={regPassword}
                    onChange={e => setRegPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="fg-password-toggle-btn"
                    onClick={() => setShowRegPassword(v => !v)}
                    aria-label={showRegPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  >
                    {showRegPassword ? 'Ẩn' : 'Hiện'}
                  </button>
                </div>
              </label>
              {selectedRole === 'DRIVER' && (
                <div className="carrier-liability-box">
                  <strong>Quy Định Trách Nhiệm Vận Chuyển &amp; Cơ Chế Ví FarmGo</strong>
                  <p>
                    Khi hàng giao đến bị hư hỏng, Admin FarmGo sẽ tạm ứng hoàn tiền cho người mua và tiến hành truy xuất dữ liệu bàn giao. Nếu xác định lỗi phát sinh trong quá trình vận chuyển, số tiền bồi thường sẽ được <strong>truy thu trực tiếp từ Ví Nhà Xe</strong> (có quyền phản bác kèm bằng chứng trong 24h).
                  </p>
                  <label className="carrier-liability-check">
                    <input
                      type="checkbox"
                      checked={regLiabilityAgreed}
                      onChange={e => setRegLiabilityAgreed(e.target.checked)}
                      required
                    />
                    <span>Tôi đồng ý với Quy chế Bồi thường &amp; Cơ chế Ví Điện Tử FarmGo.</span>
                  </label>
                </div>
              )}
              <button type="submit" className="btn-primary" disabled={loading}>
                {loading
                  ? 'Đang tạo tài khoản...'
                  : selectedRole === 'DRIVER'
                    ? 'Đăng Ký & Kích Hoạt Ví Nhà Xe →'
                    : 'Tạo tài khoản'}
              </button>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}
