import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as api from '../services/demoService';
import { getActiveUserForRole, signOutAll } from '../services/authService';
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
  const [vatEmail, setVatEmail] = useState('ketoan.pleiku@farmgo.vn');
  const [oldPass, setOldPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');

  const [addrList, setAddrList] = useState<SavedAddressItem[]>([]);
  const [newAddrLabel, setNewAddrLabel] = useState('');
  const [newAddrText, setNewAddrText] = useState('');
  const [newAddrPhone, setNewAddrPhone] = useState('');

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

    if (current) {
      setForm({
        ...current,
        businessName: activeBuyer?.name || current.businessName,
        address: current.address || activeBuyer?.address || '302 Nguyễn Tất Thành, P. Phù Đổng, TP. Pleiku, Gia Lai',
        phone: activeBuyer?.phone || current.phone,
      });
    } else if (activeBuyer) {
      setForm({
        id: activeBuyer.id,
        businessName: activeBuyer.name,
        taxCode: activeBuyer.taxCode || '5901286717',
        contactName: activeBuyer.companyName || activeBuyer.name,
        address: activeBuyer.address || '302 Nguyễn Tất Thành, P. Phù Đổng, TP. Pleiku, Gia Lai',
        phone: activeBuyer.phone || '02693882828',
        role: 'CUSTOMER',
        status: 'APPROVED',
        legacy: false,
      });
    }

    try {
      const savedAddrs = JSON.parse(localStorage.getItem(ADDR_STORAGE_KEY) || 'null');
      if (Array.isArray(savedAddrs) && savedAddrs.length > 0) {
        setAddrList(savedAddrs);
      } else {
        const seeded: SavedAddressItem[] = (state.data.addresses || []).map((a, idx) => ({
          id: a.id,
          label: a.label,
          address: a.address,
          contactPhone: activeBuyer?.phone || '0269 388 2828',
          isDefault: idx === 0,
        }));
        if (seeded.length === 0) {
          seeded.push({
            id: 'addr-gl-1',
            label: activeBuyer?.name || 'Highlands Coffee – Vincom Plaza Pleiku',
            address: activeBuyer?.address || '302 Nguyễn Tất Thành, P. Phù Đổng, TP. Pleiku, Gia Lai',
            contactPhone: activeBuyer?.phone || '0269 388 2828',
            isDefault: true,
          });
        }
        setAddrList(seeded);
      }
    } catch {
      /* ignore */
    }
  }, [current, activeBuyer, state.data]);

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
          contactName: form.contactName,
          address: form.address,
        },
      });
      localStorage.setItem(
        EXTRA_PROFILE_KEY,
        JSON.stringify({ businessType, businessLicense, vatEmail })
      );
      showSuccess('Đã lưu thông tin hồ sơ doanh nghiệp & hóa đơn VAT thành công!');
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : 'Không lưu được hồ sơ. Hãy thử lại.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddAddress = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAddrLabel.trim() || !newAddrText.trim()) return;
    const next: SavedAddressItem[] = [
      ...addrList,
      {
        id: `addr-${Date.now()}`,
        label: newAddrLabel.trim(),
        address: newAddrText.trim(),
        contactPhone: newAddrPhone.trim() || form?.phone || '0269 388 2828',
        isDefault: addrList.length === 0,
      },
    ];
    setAddrList(next);
    localStorage.setItem(ADDR_STORAGE_KEY, JSON.stringify(next));
    setNewAddrLabel('');
    setNewAddrText('');
    setNewAddrPhone('');
    showSuccess('Đã thêm địa chỉ nhận hàng mới tại Gia Lai.');
  };

  const handleSetDefaultAddress = (id: string) => {
    const next = addrList.map(a => ({ ...a, isDefault: a.id === id }));
    setAddrList(next);
    localStorage.setItem(ADDR_STORAGE_KEY, JSON.stringify(next));
    showSuccess('Đã cập nhật địa chỉ giao hàng mặc định.');
  };

  const handleDeleteAddress = (id: string) => {
    const next = addrList.filter(a => a.id !== id);
    if (next.length > 0 && !next.some(a => a.isDefault)) next[0].isDefault = true;
    setAddrList(next);
    localStorage.setItem(ADDR_STORAGE_KEY, JSON.stringify(next));
    showSuccess('Đã xóa địa chỉ khỏi sổ địa chỉ.');
  };

  const handleChangePassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPass.length < 6) {
      setSaveError('Mật khẩu mới phải có tối thiểu 6 ký tự.');
      return;
    }
    if (newPass !== confirmPass) {
      setSaveError('Xác nhận mật khẩu mới chưa khớp.');
      return;
    }
    setOldPass('');
    setNewPass('');
    setConfirmPass('');
    showSuccess('Đã cập nhật mật khẩu tài khoản thành công.');
  };

  const handleLogout = async () => {
    await signOutAll();
    navigate('/login', { replace: true });
  };

  if (!state.data && !state.error) return <LoadingSpinner />;

  const wallet = getBuyerWallet(customerId);
  const totalOrders = state.data?.orders.length ?? 0;
  const totalSpend = (state.data?.orders ?? []).reduce((s, o) => s + o.totalVnd, 0);
  const displayName = form?.businessName || activeBuyer?.name || 'Khách hàng F&B Gia Lai';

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

      {/* TAB 2: SỔ ĐỊA CHỈ NHẬN HÀNG */}
      {activeTab === 'addresses' && (
        <div className="bp-card">
          <div className="bp-card-head">
            <div>
              <h2>Sổ địa chỉ giao nhận tại Gia Lai</h2>
              <p>Quản lý điểm nhận hàng của các chi nhánh / bếp trung tâm.</p>
            </div>
          </div>

          <div className="bp-addr-list">
            {addrList.map(item => (
              <article key={item.id} className={`bp-addr-item ${item.isDefault ? 'is-default' : ''}`}>
                <div>
                  <strong style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {item.label}
                    {item.isDefault && (
                      <span style={{ fontSize: '0.72rem', background: '#15803d', color: '#fff', padding: '2px 8px', borderRadius: '999px' }}>
                        Mặc định
                      </span>
                    )}
                  </strong>
                  <p style={{ margin: '4px 0 2px', fontSize: '0.85rem', color: '#334155' }}>{item.address}</p>
                  <small style={{ color: '#64748b' }}>SĐT nhận hàng: {item.contactPhone}</small>
                </div>
                <div className="bp-addr-actions">
                  {!item.isDefault && (
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => handleSetDefaultAddress(item.id)}
                    >
                      Đặt làm mặc định
                    </button>
                  )}
                  {addrList.length > 1 && (
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ color: '#b91c1c' }}
                      onClick={() => handleDeleteAddress(item.id)}
                    >
                      Xóa
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>

          <form onSubmit={handleAddAddress} style={{ borderTop: '1px solid #e2e8f0', paddingTop: '16px' }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '0.94rem' }}>+ Thêm địa chỉ chi nhánh mới</h3>
            <div className="bp-grid">
              <label className="bp-field">
                Tên chi nhánh / Điểm nhận *
                <input
                  required
                  value={newAddrLabel}
                  onChange={e => setNewAddrLabel(e.target.value)}
                  placeholder="VD: Highlands Coffee – Đường Hùng Vương, Pleiku"
                />
              </label>
              <label className="bp-field">
                SĐT người nhận
                <input
                  type="tel"
                  value={newAddrPhone}
                  onChange={e => setNewAddrPhone(e.target.value)}
                  placeholder="0269 388 xxxx"
                />
              </label>
              <label className="bp-field is-full">
                Địa chỉ chi tiết (Gia Lai) *
                <input
                  required
                  value={newAddrText}
                  onChange={e => setNewAddrText(e.target.value)}
                  placeholder="Số nhà, đường, phường/xã, TP. Pleiku, Gia Lai"
                />
              </label>
            </div>
            <div className="bp-actions-end" style={{ marginTop: '12px' }}>
              <button type="submit" className="btn-primary">
                Thêm địa chỉ
              </button>
            </div>
          </form>
        </div>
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
