import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getStoredUser } from '../../services/apiClient';
import { signOutAll, subscribeAuth } from '../../services/authService';
import { LucideIcon } from './LucideIcon';

export function RealUserHeader() {
  const navigate = useNavigate();
  const [user, setUser] = useState(() => getStoredUser());

  useEffect(() => {
    const sync = () => setUser(getStoredUser());
    sync();
    return subscribeAuth(sync);
  }, []);

  async function logout() {
    await signOutAll();
    navigate('/login', { replace: true });
  }

  return (
    <header className="account-header">
      <Link
        className="account-brand"
        to={
          user?.role === 'SUPPLIER'
            ? '/supplier/orders'
            : user?.role === 'CARRIER'
            ? '/carrier'
            : user?.role === 'DRIVER'
            ? '/transport/dashboard'
            : user?.role === 'ADMIN'
            ? '/admin'
            : '/customer'
        }
      >
        <img src="/farmgo-logo.png" width={72} height={40} alt="FARMGO" />
        <span>Nền tảng nông sản B2B</span>
      </Link>

      <div className="account-actions">
        {user ? (
          <>
            <span className="account-name" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <LucideIcon name="user" size={15} />
              {user.name}
            </span>
            <button
              type="button"
              onClick={() => void logout()}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
            >
              <LucideIcon name="logOut" size={15} />
              Đăng xuất
            </button>
          </>
        ) : (
          <Link to="/login" style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <LucideIcon name="logIn" size={15} />
            Đăng nhập
          </Link>
        )}
      </div>
    </header>
  );
}
