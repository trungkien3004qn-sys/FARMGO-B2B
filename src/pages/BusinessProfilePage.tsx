import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as api from '../services/demoService';
import { changeUserPassword, getActiveUserForRole, signOutAll, updateStoredUserProfile } from '../services/authService';
import { CANONICAL_ACCOUNTS } from '../constants/canonicalAccounts';
import { getBuyerWallet } from '../services/walletService';
import type { BusinessProfile } from '../types';
import { useDemoData } from '../components/shared/useDemoData';
import { ErrorMessage, LoadingSpinner } from '../components/shared/Feedback';
import { LucideIcon } from '../components/shared/LucideIcon';
import { money } from '../components/shared/useCatalog';
import './business-profile.css';

type ProfileTab = 'info' | 'addresses' | 'vat';

interface SavedAddressItem {
  id: string;
  label: string;
  address: string;
  contactPhone: string;
  isDefault: boolean;
}

const ADDR_STORAGE_KEY = 'farmgo_buyer_addresses_v2';
const EXTRA_PROFILE_KEY = 'farmgo_buyer_extra_profile_v2';

export function BusinessProfilePage() {
  const navigate = useNavigate();
  const activeBuyer = getActiveUserForRole('BUYER');
  const [activeTab, setActiveTab] = useState<ProfileTab>('info');

  const state = useDemoData(async () => {
    const session = await api.getDemoSession();
    const customerId = activeBuyer?.id || session.activeCustomerId || 'customer-1';
    const [profiles, orders, addresses] = await Promise.all([
      api.getBusinessProfiles(),
      api.getCustomerOrders(customerId),
      api.getDeliveryAddresses(customerId),
    ]);
    return { session, customerId, profiles, orders, addresses };
  });

  const [form, setForm] = useState<BusinessProfile>();
  const [businessType, setBusinessType] = useState('Chuỗi Cà phê & Trà sữa');
  const [businessLicense, setBusinessLicense] = useState('GPKD-5901286717/SKHĐT-GL');
  const [vatEmail, setVatEmail] = useState('ketoan@farmgo.vn');
  const [oldPass, setOldPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');

  const [addrList, setAddrList] = useState<SavedAddressItem[]>([]);

  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState('');
  const [saveError, setSaveError] = useState('');

  const customerId = state.data?.customerId || activeBuyer?.id || 'customer-1';
  const current = state.data?.profiles.find(p => p.id === customerId);

  useEffect(() => {
    if (!state.data) return;
    try {
      const savedExtra = JSON.parse(localStorage.getItem(EXTRA_PROFILE_KEY) || 'null');
      if (savedExtra?.businessType) setBusinessType(savedExtra.businessType);
      if (savedExtra?.businessLicense) setBusinessLicense(savedExtra.businessLicense);
      if (savedExtra?.vatEmail) setVatEmail(savedExtra.vatEmail);
    } catch {
      /* ignore */
    }

    const sanitizeAddress = (raw?: string) => {
      if (!raw || raw.includes('Cao Thắng') || raw.includes('Nguyễn Tất Thành')) return '';
      return raw.trim();
    };
    const canonicalName =
      activeBuyer?.name || current?.businessName || CANONICAL_ACCOUNTS.BUYER.name;
    const canonicalAddress =
      sanitizeAddress(activeBuyer?.address) ||
      sanitizeAddress(current?.address) ||
      CANONICAL_ACCOUNTS.BUYER.address;
    const canonicalPhone = activeBuyer?.phone || current?.phone || CANONICAL_ACCOUNTS.BUYER.phone;

    if (current) {
      setForm({
        ...current,
        businessName: canonicalName,
        contactName: canonicalName,
        address: canonicalAddress,
        phone: canonicalPhone,
      });
    } else {
      setForm({
        id: activeBuyer?.id || customerId,
        businessName: canonicalName,
        taxCode: activeBuyer?.taxCode || CANONICAL_ACCOUNTS.BUYER.taxCode,
        contactName: canonicalName,
        address: canonicalAddress,
        phone: canonicalPhone,
        role: 'CUSTOMER',
        status: 'APPROVED',
        legacy: false,
      });
    }

    // Xóa cache địa chỉ cũ trong localStorage để luôn đồng bộ 1 địa chỉ duy nhất từ tài khoản
    try {
      localStorage.removeItem(ADDR_STORAGE_KEY);
    } catch {
      /* ignore */
    }
    setAddrList([
      {
        id: state.data.addresses?.[0]?.id || `addr-${customerId}`,
        label: canonicalName,
        address: canonicalAddress,
        contactPhone: canonicalPhone,
        isDefault: true,
      },
    ]);
  }, [current, activeBuyer, state.data, customerId]);

  const showSuccess = (msg: string) => {
    setSaveError('');
    setSuccess(msg);
    setTimeout(() => setSuccess(''), 3500);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setSaveError('');
    try {
      await api.saveBusinessProfile({
        id: form.id,
        changes: {
          businessName: form.businessName,
          taxCode: form.taxCode,
          contactName: form.businessName,
          address: form.address,
        },
      });
      updateStoredUserProfile({
        name: form.businessName,
        address: form.address,
        phone: form.phone,
        taxCode: form.taxCode,
      });
      setAddrList([
        {
          id: addrList[0]?.id || `addr-${customerId}`,
          label: form.businessName,
          address: form.address,
          contactPhone: form.phone || CANONICAL_ACCOUNTS.BUYER.phone,
          isDefault: true,
        },
      ]);
      localStorage.setItem(
        EXTRA_PROFILE_KEY,
        JSON.stringify({ businessType, businessLicense, vatEmail })
      );
      showSuccess('Đã lưu và đồng bộ tên & địa chỉ chuẩn của tài khoản trên toàn hệ thống!');
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : 'Không lưu được hồ sơ. Hãy thử lại.');
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oldPass.trim()) {
      setSaveError('Vui lòng nhập mật khẩu hiện tại.');
      return;
    }
    if (newPass.length < 6) {
      setSaveError('Mật khẩu mới phải có tối thiểu 6 ký tự.');
      return;
    }
    if (newPass !== confirmPass) {
      setSaveError('Xác nhận mật khẩu mới chưa khớp.');
      return;
    }
    setSaving(true);
    setSaveError('');
    try {
      const res = await changeUserPassword({ oldPassword: oldPass, newPassword: newPass });
      setOldPass('');
      setNewPass('');
      setConfirmPass('');
      showSuccess(res.message);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Đổi mật khẩu thất bại.');
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    await signOutAll();
    navigate('/login', { replace: true });
  };

  if (!state.data && !state.error) return <LoadingSpinner />;

  const wallet = getBuyerWallet(customerId);
  const totalOrders = state.data?.orders.length ?? 0;
  const totalSpend = (state.data?.orders ?? []).reduce((s, o) => s + o.totalVnd, 0);
  const displayName = form?.businessName || activeBuyer?.name || CANONICAL_ACCOUNTS.BUYER.name;

  return (
    <section className="bp-shell">
      {/* Top Enterprise Summary Hero */}
      <header className="bp-hero">
        <div className="bp-hero-left">
          <span className="bp-avatar" aria-hidden="true">
            {(displayName.trim()[0] || 'H').toUpperCase()}
          </span>
          <div>
            <h1>{displayName}</h1>
            <div className="bp-hero-meta">
              <span className="bp-verified-pill">
                <LucideIcon name="shieldCheck" size={13} /> Doanh nghiệp F&amp;B đã xác thực
              </span>
              <span>{activeBuyer?.email || 'buyer1@farmgo.vn'}</span>
              <span>· Khu vực: Gia Lai</span>
            </div>
          </div>
        </div>

        <div className="bp-hero-stats">
          <div className="bp-stat-box">
            <small>Số dư Ví FarmGoPay</small>
            <strong>{money(wallet.balanceVnd)}</strong>
          </div>
          <div className="bp-stat-box">
            <small>Tổng đơn hàng</small>
            <strong>{totalOrders} đơn</strong>
          </div>
          <div className="bp-stat-box">
            <small>Tổng chi tiêu</small>
            <strong>{money(totalSpend)}</strong>
          </div>
        </div>
      </header>

      {/* Tabs */}
      <div className="bp-tabs" role="tablist" aria-label="Quản lý hồ sơ bên mua">
        <button
          type="button"
          className={`bp-tab-btn ${activeTab === 'info' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('info')}
        >
          <LucideIcon name="building" size={15} /> Thông tin doanh nghiệp
        </button>
        <button
          type="button"
          className={`bp-tab-btn ${activeTab === 'addresses' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('addresses')}
        >
          <LucideIcon name="mapPin" size={15} /> Sổ địa chỉ nhận hàng ({addrList.length})
        </button>
        <button
          type="button"
          className={`bp-tab-btn ${activeTab === 'vat' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('vat')}
        >
          <LucideIcon name="shieldCheck" size={15} /> Hóa đơn VAT &amp; Bảo mật
        </button>
        <button
          type="button"
          className="bp-tab-btn"
          style={{ marginLeft: 'auto', color: '#b91c1c', borderColor: '#fecaca' }}
          onClick={() => void handleLogout()}
        >
          <LucideIcon name="logOut" size={15} /> Đăng xuất
        </button>
      </div>

      {state.error && <ErrorMessage message={state.error} />}
      {saveError && <ErrorMessage message={saveError} />}
      {success && <p className="fg-feedback" role="status">{success}</p>}

      {/* TAB 1: THÔNG TIN DOANH NGHIỆP */}
      {activeTab === 'info' && form && (
        <form className="bp-card" onSubmit={e => void handleSaveProfile(e)}>
          <div className="bp-card-head">
            <div>
              <h2>Thông tin doanh nghiệp F&amp;B</h2>
              <p>Thông tin định danh dùng trên hợp đồng cung ứng và hồ sơ vận chuyển 4 bên.</p>
            </div>
          </div>

          <div className="bp-grid">
            <label className="bp-field">
              Tên quán / Doanh nghiệp *
              <input
                required
                value={form.businessName}
                onChange={e => setForm({ ...form, businessName: e.target.value })}
              />
            </label>
            <label className="bp-field">
              Loại hình kinh doanh F&amp;B
              <select value={businessType} onChange={e => setBusinessType(e.target.value)}>
                <option value="Chuỗi Cà phê & Trà sữa">Chuỗi Cà phê &amp; Trà sữa</option>
                <option value="Nhà hàng / Quán ăn">Nhà hàng / Quán ăn</option>
                <option value="Khách sạn / Resort">Khách sạn / Resort</option>
                <option value="Bếp ăn công nghiệp / Trường học">Bếp ăn công nghiệp / Trường học</option>
              </select>
            </label>
            <label className="bp-field">
              Người đại diện thu mua *
              <input
                required
                value={form.contactName || ''}
                onChange={e => setForm({ ...form, contactName: e.target.value })}
              />
            </label>
            <label className="bp-field">
              Số điện thoại liên hệ *
              <input
                type="tel"
                required
                value={form.phone || ''}
                onChange={e => setForm({ ...form, phone: e.target.value })}
              />
            </label>
            <label className="bp-field">
              Email tài khoản
              <input type="email" value={activeBuyer?.email || 'buyer1@farmgo.vn'} readOnly />
            </label>
            <label className="bp-field">
              Số Giấy phép kinh doanh
              <input
                value={businessLicense}
                onChange={e => setBusinessLicense(e.target.value)}
                placeholder="VD: GPKD-5901286717/SKHĐT-GL"
              />
            </label>
            <label className="bp-field is-full">
              Địa chỉ trụ sở / Chi nhánh chính (Gia Lai) *
              <input
                required
                value={form.address || ''}
                onChange={e => setForm({ ...form, address: e.target.value })}
              />
            </label>
          </div>

          <div className="bp-actions-end">
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? 'Đang lưu...' : 'Lưu thông tin doanh nghiệp'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 2: ĐỊA CHỈ NHẬN HÀNG DUY NHẤT */}
      {activeTab === 'addresses' && form && (
        <form className="bp-card" onSubmit={e => void handleSaveProfile(e)}>
          <div className="bp-card-head">
            <div>
              <h2>Địa chỉ giao nhận chuẩn của tài khoản</h2>
              <p>Mỗi tài khoản dùng thống nhất 1 địa chỉ duy nhất trên Hồ sơ, Đặt hàng và Hồ sơ vận chuyển.</p>
            </div>
          </div>

          <div className="bp-addr-list">
            {addrList.map(item => (
              <article key={item.id} className="bp-addr-item is-default">
                <div>
                  <strong style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {item.label}
                    <span style={{ fontSize: '0.72rem', background: '#15803d', color: '#fff', padding: '2px 8px', borderRadius: '999px' }}>
                      Địa chỉ duy nhất
                    </span>
                  </strong>
                  <p style={{ margin: '4px 0 2px', fontSize: '0.85rem', color: '#334155' }}>{item.address}</p>
                  <small style={{ color: '#64748b' }}>SĐT nhận hàng: {item.contactPhone}</small>
                </div>
              </article>
            ))}
          </div>

          <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '16px' }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '0.94rem' }}>Cập nhật địa chỉ nhận hàng</h3>
            <div className="bp-grid">
              <label className="bp-field is-full">
                Địa chỉ nhận hàng duy nhất *
                <input
                  required
                  value={form.address}
                  onChange={e => setForm({ ...form, address: e.target.value })}
                  placeholder="VD: Đường Xuân Diệu, P. Lê Lợi, TP. Quy Nhơn, Gia Lai"
                />
              </label>
            </div>
            <div className="bp-actions-end" style={{ marginTop: '12px' }}>
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? 'Đang đồng bộ...' : 'Lưu & Đồng bộ địa chỉ'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* TAB 3: HÓA ĐƠN VAT & BẢO MẬT */}
      {activeTab === 'vat' && form && (
        <>
          <form className="bp-card" onSubmit={e => void handleSaveProfile(e)}>
            <div className="bp-card-head">
              <div>
                <h2>Thông tin xuất Hóa đơn VAT điện tử</h2>
                <p>Hệ thống tự động điền thông tin này khi bạn yêu cầu xuất hóa đơn đỏ B2B.</p>
              </div>
            </div>
            <div className="bp-grid">
              <label className="bp-field">
                Tên pháp nhân trên hóa đơn *
                <input
                  required
                  value={form.businessName}
                  onChange={e => setForm({ ...form, businessName: e.target.value })}
                />
              </label>
              <label className="bp-field">
                Mã số thuế (MST) *
                <input
                  required
                  value={form.taxCode}
                  onChange={e => setForm({ ...form, taxCode: e.target.value })}
                />
              </label>
              <label className="bp-field">
                Email nhận hóa đơn điện tử *
                <input
                  type="email"
                  required
                  value={vatEmail}
                  onChange={e => setVatEmail(e.target.value)}
                />
              </label>
              <label className="bp-field">
                Địa chỉ ghi trên hóa đơn
                <input
                  value={form.address || ''}
                  onChange={e => setForm({ ...form, address: e.target.value })}
                />
              </label>
            </div>
            <div className="bp-actions-end">
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? 'Đang lưu...' : 'Lưu thông tin VAT'}
              </button>
            </div>
          </form>

          <form className="bp-card" onSubmit={handleChangePassword}>
            <div className="bp-card-head">
              <div>
                <h2>Đổi mật khẩu đăng nhập</h2>
                <p>Bảo mật tài khoản mua hàng và Ví FarmGoPay của doanh nghiệp.</p>
              </div>
            </div>
            <div className="bp-grid">
              <label className="bp-field is-full">
                Mật khẩu hiện tại *
                <input
                  type="password"
                  required
                  value={oldPass}
                  onChange={e => setOldPass(e.target.value)}
                  placeholder="Nhập mật khẩu hiện tại"
                />
              </label>
              <label className="bp-field">
                Mật khẩu mới *
                <input
                  type="password"
                  required
                  value={newPass}
                  onChange={e => setNewPass(e.target.value)}
                  placeholder="Tối thiểu 6 ký tự"
                />
              </label>
              <label className="bp-field">
                Nhập lại mật khẩu mới *
                <input
                  type="password"
                  required
                  value={confirmPass}
                  onChange={e => setConfirmPass(e.target.value)}
                  placeholder="Xác nhận mật khẩu mới"
                />
              </label>
            </div>
            <div className="bp-actions-end">
              <button type="submit" className="btn-primary">
                Cập nhật mật khẩu
              </button>
            </div>
          </form>
        </>
      )}
    </section>
  );
}
