import { useEffect, useState } from 'react';
import { AccessibleDialog } from './AccessibleDialog';
import { getAvailableAccounts, loginAccount, registerBasicAccount } from '../../services/authService';
import type { BackendUser } from '../../services/apiClient';

export function BuyerAuthModal({
  open,
  title = 'Đăng nhập để tiếp tục mua hàng',
  subtitle = 'Bạn có thể xem tự do toàn bộ nông sản. Vui lòng đăng nhập hoặc tạo tài khoản Bên mua để thêm vào giỏ và đặt đơn.',
  onClose,
  onSuccess,
}: {
  open: boolean;
  title?: string;
  subtitle?: string;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [tab, setTab] = useState<'quick' | 'login' | 'register'>('quick');
  const [accounts, setAccounts] = useState<BackendUser[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('123456');

  const [regName, setRegName] = useState('');
  const [regCompany, setRegCompany] = useState('');
  const [regTaxCode, setRegTaxCode] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regAddress, setRegAddress] = useState('');
  const [regPassword, setRegPassword] = useState('123456');

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoadingAccounts(true);
    setError('');
    getAvailableAccounts('BUYER')
      .then(res => {
        if (alive) setAccounts(res.accounts);
      })
      .finally(() => {
        if (alive) setLoadingAccounts(false);
      });
    return () => {
      alive = false;
    };
  }, [open]);

  if (!open) return null;

  const handleQuick = async (acc: BackendUser) => {
    setBusy(true);
    setError('');
    try {
      await loginAccount(acc.email, '123456', 'BUYER');
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng nhập chưa thành công.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await loginAccount(email, password, 'BUYER');
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Email hoặc mật khẩu chưa đúng.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await registerBasicAccount({
        email: regEmail,
        password: regPassword,
        name: regName,
        role: 'BUYER',
        companyName: regCompany,
        taxCode: regTaxCode,
        phone: regPhone,
        address: regAddress,
      });
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo tài khoản.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AccessibleDialog title={title} close={onClose}>
      <div className="fg-buyer-auth-modal">
        <header className="fg-modal-header">
          <div>
            <h2>{title}</h2>
            <p>{subtitle}</p>
          </div>
          <button type="button" className="btn-secondary fg-modal-close" aria-label="Đóng cửa sổ đăng nhập" onClick={onClose}>
            Đóng
          </button>
        </header>

        <div className="unified-auth-tabs" role="tablist" aria-label="Phương thức đăng nhập bên mua">
          <button type="button" role="tab" aria-selected={tab === 'quick'} aria-pressed={tab === 'quick'} onClick={() => { setTab('quick'); setError(''); }}>
            Tài khoản mẫu
          </button>
          <button type="button" role="tab" aria-selected={tab === 'login'} aria-pressed={tab === 'login'} onClick={() => { setTab('login'); setError(''); }}>
            Đăng nhập Email
          </button>
          <button type="button" role="tab" aria-selected={tab === 'register'} aria-pressed={tab === 'register'} onClick={() => { setTab('register'); setError(''); }}>
            Đăng ký nhanh
          </button>
        </div>

        {error && (
          <div className="fg-feedback is-error" role="alert">
            {error}
          </div>
        )}

        {tab === 'quick' && (
          <div className="fg-quick-buyer-list">
            {loadingAccounts ? (
              <p role="status">Đang tải danh sách tài khoản Bên mua...</p>
            ) : accounts.length === 0 ? (
              <p>Chưa có tài khoản mẫu. Hãy chuyển sang tab Đăng ký nhanh.</p>
            ) : (
              accounts.map(acc => (
                <article key={acc.id} className="fg-quick-buyer-row">
                  <div>
                    <strong>{acc.name}</strong>
                    <small>{acc.email}</small>
                  </div>
                  <button type="button" className="btn-primary" disabled={busy} onClick={() => void handleQuick(acc)}>
                    {busy ? 'Đang vào...' : 'Chọn & Mua'}
                  </button>
                </article>
              ))
            )}
          </div>
        )}

        {tab === 'login' && (
          <form className="unified-auth-form" onSubmit={e => void handleLogin(e)}>
            <label>
              Email Bên mua *
              <input
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="buyer1@farmgo.vn"
              />
            </label>
            <label>
              Mật khẩu *
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={e => setPassword(e.target.value)}
              />
            </label>
            <button type="submit" className="btn-primary" disabled={busy}>
              {busy ? 'Đang đăng nhập...' : 'Đăng nhập để mua'}
            </button>
          </form>
        )}

        {tab === 'register' && (
          <form className="unified-auth-form" onSubmit={e => void handleRegister(e)}>
            <div className="form-grid">
              <label>
                Họ tên người đại diện *
                <input required value={regName} onChange={e => setRegName(e.target.value)} placeholder="Họ và tên" />
              </label>
              <label>
                Tên quán / Doanh nghiệp F&amp;B
                <input value={regCompany} onChange={e => setRegCompany(e.target.value)} placeholder="Tên quán hoặc công ty" />
              </label>
              <label>
                Mã số thuế (MST) *
                <input required value={regTaxCode} onChange={e => setRegTaxCode(e.target.value)} placeholder="VD: 0312867172" />
              </label>
              <label>
                Email *
                <input type="email" required value={regEmail} onChange={e => setRegEmail(e.target.value)} placeholder="email@example.com" />
              </label>
              <label>
                Số điện thoại
                <input type="tel" value={regPhone} onChange={e => setRegPhone(e.target.value)} placeholder="0901234567" />
              </label>
            </div>
            <label>
              Địa chỉ nhận hàng
              <input value={regAddress} onChange={e => setRegAddress(e.target.value)} placeholder="Số nhà, đường, quận/huyện..." />
            </label>
            <label>
              Mật khẩu *
              <input type="password" required value={regPassword} onChange={e => setRegPassword(e.target.value)} />
            </label>
            <button type="submit" className="btn-primary" disabled={busy}>
              {busy ? 'Đang tạo tài khoản...' : 'Tạo tài khoản & Tiếp tục mua'}
            </button>
          </form>
        )}
      </div>
    </AccessibleDialog>
  );
}
