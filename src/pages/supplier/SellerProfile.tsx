import { useEffect, useState } from 'react';
import { useDemoData } from '../../components/shared/useDemoData';
import * as api from '../../services/demoService';
import { getActiveUserForRole, updateStoredUserProfile } from '../../services/authService';
import { API_BASE_URL } from '../../services/apiClient';
import { getSupplierYieldSummary, submitSupplierOnboarding } from '../../services/governanceService';
import { ErrorMessage, LoadingSpinner } from '../../components/shared/Feedback';
import { SmartQrCode } from '../../components/shared/SmartQrCode';
import { Link } from 'react-router-dom';
import { LucideIcon } from '../../components/shared/LucideIcon';
import { SupplierOnboardingForm, type SupplierOnboardingSubmitPayload } from '../auth/SupplierOnboardingForm';

interface FormState {
  farmName: string;
  tagline: string;
  ownerName: string;
  phone: string;
  taxCode: string;
  gardenAddress: string;
  vietGapCode: string;
  vietGapExpiry: string;
  hasVatInvoice: boolean;
  farmScale: string;
  altitude: string;
  foundedYear: string;
  story: string;
  facebookUrl: string;
  zaloUrl: string;
  tiktokUrl: string;
}

export function SellerProfile() {
  const [activeTab, setActiveTab] = useState<'onboarding' | 'legal' | 'bio'>('onboarding');
  const [editingOnboarding, setEditingOnboarding] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const activeSellerUser = getActiveUserForRole('SUPPLIER');
  const s = useDemoData(async () => {
    const session = await api.getDemoSession();
    const activeId = activeSellerUser?.id || session.activeSupplierId || 'supplier-1';
    const [profiles, suppliers, yieldSummary] = await Promise.all([
      api.getBusinessProfiles(),
      api.getSuppliers(),
      getSupplierYieldSummary(activeId),
    ]);
    return { session, activeId, profiles, suppliers, yieldSummary };
  });

  const resolvedSupplierId = s.data?.activeId || activeSellerUser?.id || 'supplier-1';
  const supplier = s.data?.suppliers.find(p => p.id === resolvedSupplierId);
  const profile = s.data?.profiles.find(p => p.id === resolvedSupplierId);
  const yieldSummary = s.data?.yieldSummary;

  const storageKey = `farmgo-seller-profile-${resolvedSupplierId}`;
  const [form, setForm] = useState<FormState | null>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
      if (saved && typeof saved.farmName === 'string') return saved as FormState;
    } catch {
      /* fallback to defaults */
    }
    return null;
  });

  const defaults: FormState = {
    farmName:
      activeSellerUser?.name ||
      supplier?.name ||
      profile?.businessName ||
      'Nhà Vườn Chú Sáu',
    tagline: 'Chuyên canh nông sản cao nguyên Gia Lai đạt chuẩn VietGAP cho chuỗi F&B',
    ownerName:
      profile?.contactName ||
      activeSellerUser?.name ||
      supplier?.name ||
      'Chủ vườn FARMGO',
    phone:
      activeSellerUser?.phone ||
      supplier?.phone ||
      profile?.phone ||
      '0918 234 567',
    taxCode:
      supplier?.taxCode ||
      profile?.taxCode ||
      'MST-5801456789',
    gardenAddress:
      activeSellerUser?.address ||
      supplier?.gardenAddress ||
      profile?.address ||
      'Gia Lai, Việt Nam',
    vietGapCode: 'VietGAP-BDL-2024-8839',
    vietGapExpiry: '2027',
    hasVatInvoice: true,
    farmScale: '15 Hecta',
    altitude: '1.500m so với mực nước biển',
    foundedYear: '2018',
    story: 'Tọa lạc tại vùng cao nguyên Xuân Thọ quanh năm sương mù mát lạnh, nông trại tận dụng nguồn nước suối đầu nguồn tự nhiên và phân bón hữu cơ vi sinh tuần hoàn từ bã cà phê FarmGo Xanh. Mỗi quả bơ, trái cà chua đều được tuyển chọn kỹ lưỡng để đạt tỷ lệ phần dùng được (Yield) cao nhất cho quán.',
    facebookUrl: 'https://facebook.com/nongsandalat.farmgo',
    zaloUrl: 'https://zalo.me/0918234567',
    tiktokUrl: 'https://tiktok.com/@vuonbodalat034',
  };

  const f = form ?? defaults;
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    void fetch(`${API_BASE_URL}/supplier-profiles`, { signal: AbortSignal.timeout(8000) })
      .then(res => (res.ok ? res.json() : null))
      .then((rows: any[] | null) => {
        if (!active || !Array.isArray(rows)) return;
        const remote = rows.find(r => r.userId === resolvedSupplierId);
        if (!remote) return;
        let parsedBio: Partial<FormState> = {};
        if (typeof remote.description === 'string' && remote.description.trim().startsWith('{')) {
          try {
            parsedBio = JSON.parse(remote.description);
          } catch {
            parsedBio = { story: remote.description };
          }
        } else if (remote.description) {
          parsedBio = { story: remote.description };
        }
        setForm(prev => {
          const base = prev ?? defaults;
          const merged: FormState = {
            ...base,
            ...parsedBio,
            farmName: remote.businessName || base.farmName,
            ownerName: remote.contactName || base.ownerName,
            phone: remote.phone || base.phone,
            taxCode: remote.taxCode || base.taxCode,
            gardenAddress: remote.address || base.gardenAddress,
          };
          try {
            localStorage.setItem(storageKey, JSON.stringify(merged));
          } catch {
            /* ignore */
          }
          return merged;
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [resolvedSupplierId, storageKey]);

  const handleSave = () => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(f));
      void fetch(`${API_BASE_URL}/supplier-profiles/${encodeURIComponent(supplier?.id || 'supplier-1')}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName: f.farmName,
          contactName: f.farmName,
          phone: f.phone,
          taxCode: f.taxCode,
          address: f.gardenAddress,
          description: JSON.stringify({
            tagline: f.tagline,
            story: f.story,
            farmScale: f.farmScale,
            altitude: f.altitude,
            foundedYear: f.foundedYear,
            vietGapCode: f.vietGapCode,
            vietGapExpiry: f.vietGapExpiry,
            facebookUrl: f.facebookUrl,
            zaloUrl: f.zaloUrl,
            tiktokUrl: f.tiktokUrl,
          }),
        }),
      }).catch(() => {});
      void api.saveBusinessProfile({
        id: supplier?.id || 'supplier-1',
        changes: {
          businessName: f.farmName,
          contactName: f.farmName,
          address: f.gardenAddress,
          taxCode: f.taxCode,
        },
      }).catch(() => {});
      updateStoredUserProfile({
        name: f.farmName,
        address: f.gardenAddress,
        phone: f.phone,
        taxCode: f.taxCode,
      });
      setMessage('Đã lưu cập nhật hồ sơ trang trại & mã QR thành công!');
      setTimeout(() => setMessage(''), 4000);
    } catch {
      setMessage('Không lưu được cập nhật. Vui lòng thử lại.');
    }
  };

  const update = (patch: Partial<FormState>) => {
    const next = { ...f, ...patch };
    setForm(next);
    setMessage('');
  };

  if (!s.data) return s.error ? <ErrorMessage message={s.error} /> : <LoadingSpinner />;

  const bioUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/farm/${s.data.session.activeSupplierId || 'sup-dalat-clean'}`
    : `http://localhost:5173/farm/${s.data.session.activeSupplierId || 'sup-dalat-clean'}`;

  return (
    <div className="seller-profile-wrapper">
      <section className="seller-panel seller-profile-farm">
        <div className="page-heading">
          <div>
            <h1>Hồ Sơ Nông Trại &amp; Định Danh Số</h1>
            <p>Thông tin và mã QR minh bạch giúp quán F&B và thực khách tìm hiểu về quy trình canh tác sạch.</p>
          </div>
          <div className="heading-actions">
            <Link to={`/farm/${s.data.session.activeSupplierId || 'sup-dalat-clean'}`} target="_blank" className="btn-secondary">
              <LucideIcon name="qrCode" size={14} /> Xem trang Bio di động ↗
            </Link>
            <button className="btn-primary" type="button" onClick={handleSave}>
              Lưu thay đổi
            </button>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="seller-profile-tabs" role="tablist">
          <button
            type="button"
            className={`profile-tab-btn ${activeTab === 'onboarding' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('onboarding')}
          >
            <LucideIcon name="shieldCheck" size={14} /> Thông tin đã đăng ký
          </button>
          <button
            type="button"
            className={`profile-tab-btn ${activeTab === 'bio' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('bio')}
          >
            <LucideIcon name="leaf" size={14} /> Hồ sơ số &amp; Tem QR Nhà Vườn
          </button>
          <button
            type="button"
            className={`profile-tab-btn ${activeTab === 'legal' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('legal')}
          >
            <LucideIcon name="building" size={14} /> Thông tin kinh doanh &amp; Pháp lý
          </button>
        </div>

        {message && <p role="status" className="farm-save-msg">{message}</p>}
        {s.error && <ErrorMessage message={s.error} />}

        {activeTab === 'onboarding' && (
          <div className="fg-seller-4layer-panel">
            <div className="fg-4layer-grid">
              <article className="fg-layer-status-card">
                <strong>Lớp 1. Danh tính &amp; Vùng trồng</strong>
                <span className={`fg-status-pill is-${(profile?.layer1Status || 'PENDING').toLowerCase()}`}>
                  {profile?.layer1Status === 'APPROVED' ? 'Đã đạt' : profile?.layer1Status === 'REJECTED' ? 'Cần bổ sung' : 'Chờ thẩm định'}
                </span>
                {profile?.layer1Note && <small>{profile.layer1Note}</small>}
              </article>
              <article className="fg-layer-status-card">
                <strong>Lớp 2. Sản xuất an toàn (TT 17/2018)</strong>
                <span className={`fg-status-pill is-${(profile?.layer2Status || 'PENDING').toLowerCase()}`}>
                  {profile?.layer2Status === 'APPROVED' ? 'Đã đạt' : profile?.layer2Status === 'REJECTED' ? 'Cần bổ sung' : 'Chờ thẩm định'}
                </span>
                {profile?.layer2Note && <small>{profile.layer2Note}</small>}
              </article>
              <article className="fg-layer-status-card">
                <strong>Lớp 3. Quyền đăng lên bán</strong>
                <span className={`fg-status-pill is-${profile?.status === 'APPROVED' ? 'approved' : 'pending'}`}>
                  {profile?.status === 'APPROVED' ? 'Được phép đăng bán' : 'Đang tạm khóa'}
                </span>
                <small>{profile?.status === 'APPROVED' ? 'Đạt đủ Lớp 1 và Lớp 2.' : 'Cần đạt cả Lớp 1 và Lớp 2.'}</small>
              </article>
              <article className="fg-layer-status-card">
                <strong>Lớp 4. Kiểm soát trần sản lượng</strong>
                <span className={`fg-status-pill is-${yieldSummary?.isExceeded ? 'rejected' : 'approved'}`}>
                  {yieldSummary ? `${yieldSummary.utilizationPercent}% trần vụ` : 'Đang tính'}
                </span>
                {yieldSummary && (
                  <small>
                    Đã cam kết {yieldSummary.totalCommittedKg.toLocaleString('vi-VN')} / {yieldSummary.maxCapKg.toLocaleString('vi-VN')} kg (Còn {yieldSummary.remainingCapKg.toLocaleString('vi-VN')} kg)
                  </small>
                )}
              </article>
            </div>

            {!editingOnboarding ? (
              <div
                style={{
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: '14px',
                  padding: '20px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '16px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.05rem', color: '#0f172a' }}>Hồ sơ Nhà vườn đã đăng ký</h3>
                    <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: '#64748b' }}>
                      Thông tin hồ sơ bạn đã nộp khi đăng ký đối tác cung ứng nông sản trên FARMGO.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => setEditingOnboarding(true)}
                  >
                    <LucideIcon name="clipboardList" size={14} /> Chỉnh sửa &amp; Nộp lại hồ sơ
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px' }}>
                  <div style={{ padding: '12px', background: '#f8fafc', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                    <small style={{ color: '#64748b', display: 'block' }}>Tên Nhà vườn / HTX</small>
                    <strong>{profile?.businessName || f.farmName}</strong>
                  </div>
                  <div style={{ padding: '12px', background: '#f8fafc', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                    <small style={{ color: '#64748b', display: 'block' }}>Người đại diện</small>
                    <strong>{profile?.contactName || f.ownerName}</strong>
                  </div>
                  <div style={{ padding: '12px', background: '#f8fafc', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                    <small style={{ color: '#64748b', display: 'block' }}>Số điện thoại</small>
                    <strong>{profile?.phone || f.phone}</strong>
                  </div>
                  <div style={{ padding: '12px', background: '#f8fafc', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                    <small style={{ color: '#64748b', display: 'block' }}>CCCD / Mã số thuế</small>
                    <strong>{profile?.cccd || '—'} · {profile?.taxCode || f.taxCode}</strong>
                  </div>
                  <div style={{ padding: '12px', background: '#f8fafc', borderRadius: '10px', border: '1px solid #e2e8f0', gridColumn: '1 / -1' }}>
                    <small style={{ color: '#64748b', display: 'block' }}>Địa chỉ vùng trồng</small>
                    <strong>{profile?.address || f.gardenAddress}</strong>
                  </div>
                  <div style={{ padding: '12px', background: '#f8fafc', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                    <small style={{ color: '#64748b', display: 'block' }}>Diện tích &amp; Sản lượng dự kiến</small>
                    <strong>
                      {profile?.farmAreaHa ? `${profile.farmAreaHa} ha` : f.farmScale} ·{' '}
                      {profile?.capacityKg ? `${profile.capacityKg.toLocaleString('vi-VN')} kg/năm` : '35.000 kg/năm'}
                    </strong>
                  </div>
                  <div style={{ padding: '12px', background: '#f8fafc', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                    <small style={{ color: '#64748b', display: 'block' }}>Hình thức khảo sát</small>
                    <strong>
                      {profile?.surveyMethod === 'PHONE_VERIFY' ? 'Xác minh qua điện thoại' : 'Khảo sát trực tiếp tại vườn'}
                      {profile?.surveyDate ? ` (${profile.surveyDate})` : ''}
                    </strong>
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '12px' }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setEditingOnboarding(false)}
                  >
                    ← Hủy chỉnh sửa
                  </button>
                </div>
                <SupplierOnboardingForm
                  mode="resubmit"
                  initialProfile={profile}
                  busy={submitting}
                  error={submitError}
                  onSubmit={async (payload: SupplierOnboardingSubmitPayload) => {
                    setSubmitting(true);
                    setSubmitError('');
                    try {
                      await submitSupplierOnboarding({
                        id: resolvedSupplierId,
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
                      setEditingOnboarding(false);
                      setMessage('Đã cập nhật hồ sơ và nộp lại cho Admin xét duyệt thành công.');
                    } catch (err) {
                      setSubmitError(err instanceof Error ? err.message : 'Không cập nhật được hồ sơ.');
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                />
              </div>
            )}
          </div>
        )}

        {/* TAB 1: SMART BIO-LINK & QR CODE */}
        {activeTab === 'bio' && (
          <div className="bio-tab-layout">
            {/* Left: Bio Settings Form */}
            <div className="bio-settings-col">
              <h3 className="section-subheading">1. Định danh &amp; Kênh Mạng Xã Hội</h3>
              
              <div className="form-grid">
                <label>
                  <span className="farm-field-label">Tên thương hiệu trang trại</span>
                  <input
                    type="text"
                    value={f.farmName}
                    onChange={e => update({ farmName: e.target.value })}
                  />
                </label>
                <label>
                  <span className="farm-field-label">Chủ nhiệm HTX / Đại diện</span>
                  <input
                    type="text"
                    value={f.ownerName}
                    onChange={e => update({ ownerName: e.target.value })}
                  />
                </label>
              </div>

              <label className="farm-field-full">
                <span className="farm-field-label">Khẩu hiệu / Giới thiệu một dòng (Tagline)</span>
                <input
                  type="text"
                  value={f.tagline}
                  onChange={e => update({ tagline: e.target.value })}
                  placeholder="Ví dụ: Chuyên canh Bơ sáp 034 đạt chuẩn VietGAP cho chuỗi F&B"
                />
              </label>

              <div className="form-grid">
                <label>
                  <span className="farm-field-label">Quy mô diện tích (Hecta)</span>
                  <input
                    type="text"
                    value={f.farmScale}
                    onChange={e => update({ farmScale: e.target.value })}
                    placeholder="VD: 15 Hecta"
                  />
                </label>
                <label>
                  <span className="farm-field-label">Độ cao / Thổ nhưỡng vùng trồng</span>
                  <input
                    type="text"
                    value={f.altitude}
                    onChange={e => update({ altitude: e.target.value })}
                    placeholder="VD: 1.500m so với mực nước biển"
                  />
                </label>
              </div>

              <h3 className="section-subheading" style={{ marginTop: 20 }}>2. Liên kết mạng xã hội (Tích hợp vào Mã QR)</h3>
              
              <div className="social-inputs-grid">
                <label>
                  <span className="farm-field-label"><LucideIcon name="messageCircle" size={14} /> Đường dẫn Zalo tư vấn (Zalo me / OA)</span>
                  <input
                    type="url"
                    value={f.zaloUrl}
                    onChange={e => update({ zaloUrl: e.target.value })}
                    placeholder="https://zalo.me/0918234567"
                  />
                </label>

                <label>
                  <span className="farm-field-label"><LucideIcon name="globe" size={14} /> Fanpage Facebook nhà vườn</span>
                  <input
                    type="url"
                    value={f.facebookUrl}
                    onChange={e => update({ facebookUrl: e.target.value })}
                    placeholder="https://facebook.com/nongsandalat.farmgo"
                  />
                </label>

                <label>
                  <span className="farm-field-label"><LucideIcon name="music" size={14} /> Kênh TikTok nhật ký nhà nông</span>
                  <input
                    type="url"
                    value={f.tiktokUrl}
                    onChange={e => update({ tiktokUrl: e.target.value })}
                    placeholder="https://tiktok.com/@vuonbodalat034"
                  />
                </label>

                <label>
                  <span className="farm-field-label"><LucideIcon name="phone" size={14} /> Hotline tư vấn quán</span>
                  <input
                    type="tel"
                    value={f.phone}
                    onChange={e => update({ phone: e.target.value })}
                    placeholder="0918 234 567"
                  />
                </label>
              </div>

              <label className="farm-field-full" style={{ marginTop: 12 }}>
                <span className="farm-field-label"><LucideIcon name="bookOpen" size={14} /> Câu chuyện vùng trồng &amp; Triết lý nông nghiệp sạch</span>
                <textarea
                  rows={4}
                  value={f.story}
                  onChange={e => update({ story: e.target.value })}
                  placeholder="Chia sẻ về nguồn nước, thổ nhưỡng, quy trình thu hái..."
                />
              </label>

              <div className="seller-actions" style={{ marginTop: 16 }}>
                <button className="btn-primary" type="button" onClick={handleSave}>
                  Lưu &amp; Cập nhật Mã QR
                </button>
              </div>
            </div>

            {/* Right: Smart QR & Print Label Card */}
            <div className="bio-qr-col">
              <div className="smart-qr-hero-card">
                <div className="qr-card-header">
                  <h3><LucideIcon name="qrCode" size={18} /> Mã QR Thông Minh Nhà Vườn</h3>
                  <span className="live-pill">Hồ sơ mô phỏng</span>
                </div>
                <p className="qr-card-desc">
                  Mã QR này tích hợp toàn bộ Facebook, Zalo, TikTok và hồ sơ vùng trồng của bạn.
                </p>

                <SmartQrCode
                  url={bioUrl}
                  farmName={f.farmName}
                  size={210}
                />

                <div className="qr-usage-guide">
                  <strong><LucideIcon name="lightbulb" size={15} /> Cách sử dụng hiệu quả:</strong>
                  <ul>
                    <li>Bấm nút <strong>"Tải tem in dán thùng hàng"</strong> ở trên để in tem khổ A6.</li>
                    <li>Dán tem lên từng sọt bơ, thùng carton giao đến quán cà phê/nhà hàng.</li>
                    <li>Chủ quán hoặc thực khách tại quán quét mã sẽ thấy câu chuyện và fanpage của vườn.</li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: LEGAL & TAX INFO */}
        {activeTab === 'legal' && (
          <div className="farm-profile-form">
            <div className="form-grid">
              <label>
                <span className="farm-field-label">Tên trang trại / nhà vườn</span>
                <input
                  type="text"
                  value={f.farmName}
                  onChange={e => update({ farmName: e.target.value })}
                  placeholder="Nhập tên trang trại / nhà vườn"
                />
              </label>
              <label>
                <span className="farm-field-label">Chủ hộ / Người đại diện</span>
                <input
                  type="text"
                  value={f.ownerName}
                  onChange={e => update({ ownerName: e.target.value })}
                  placeholder="Họ và tên người đại diện"
                />
              </label>
            </div>

            <div className="form-grid">
              <label>
                <span className="farm-field-label">Số điện thoại liên hệ pick-up</span>
                <input
                  type="tel"
                  value={f.phone}
                  onChange={e => update({ phone: e.target.value })}
                  placeholder="Số điện thoại đón xe hàng"
                />
              </label>
              <label>
                <span className="farm-field-label">Mã số thuế / MST hộ kinh doanh</span>
                <input
                  type="text"
                  value={f.taxCode}
                  onChange={e => update({ taxCode: e.target.value })}
                  placeholder="Mã số thuế đăng ký"
                />
              </label>
            </div>

            <label className="farm-address-field">
              <span className="farm-field-label">Địa chỉ chi tiết vườn (để xe tải tới lấy hàng)</span>
              <input
                type="text"
                value={f.gardenAddress}
                onChange={e => update({ gardenAddress: e.target.value })}
                placeholder="Địa chỉ cụ thể kèm hướng dẫn đường xe tải"
              />
            </label>

            <div className="farm-badges">
              <div className="farm-badge farm-badge-gap">
                <div className="farm-badge-header">
                  <div className="farm-badge-title">
                    <span className="farm-shield-icon" aria-hidden="true"><LucideIcon name="shieldCheck" size={18} /></span>
                    <strong>Chứng nhận VietGAP / GlobalGAP</strong>
                  </div>
                  <span className="farm-badge-tag">Thông tin khai báo</span>
                </div>
                <small>Mã số: {f.vietGapCode} (Hiệu lực đến {f.vietGapExpiry})</small>
              </div>

              <label className="farm-badge farm-badge-vat">
                <div className="farm-badge-header">
                  <input
                    type="checkbox"
                    checked={f.hasVatInvoice}
                    onChange={e => update({ hasVatInvoice: e.target.checked })}
                  />
                  <strong>Có Khả Năng Xuất Hóa Đơn VAT Điện Tử</strong>
                </div>
                <small>Thu hút các chuỗi nhà hàng lớn và khách sạn 5 sao đặt hàng sỉ.</small>
              </label>
            </div>

            <div className="seller-actions">
              <button className="btn-primary btn-save-farm" type="button" onClick={handleSave}>
                Lưu Cập Nhật Hồ Sơ
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
