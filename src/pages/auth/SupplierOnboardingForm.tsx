import { useState } from 'react';
import { commodities } from '../../mocks/seed';
import { prepareProductPhoto } from '../../components/shared/prepareProductPhoto';
import type { BusinessProfile, MapPin, SeasonalCropPlan, SurveyMethod } from '../../types/governance';
import { MapPinPicker } from './MapPinPicker';

export interface SupplierOnboardingSubmitPayload {
  email?: string;
  password?: string;
  businessName: string;
  contactName: string;
  phone: string;
  cccd: string;
  taxCode: string;
  address: string;
  mapPin: MapPin;
  farmAreaHa: number;
  mainCrops: string[];
  seasonalPlans: SeasonalCropPlan[];
  farmPhotos: string[];
  landUseDocImage: string;
  surveyMethod: SurveyMethod;
  surveyDate: string;
  surveyTimeSlot: string;
  safetyCommitmentImage?: string;
  safetyPledgeAccepted: boolean;
}

const SAMPLE_FARM_PHOTO = '/banners/farmgo-fruit.webp';
const SAMPLE_DOC_PHOTO = '/banners/farmgo-connection.jpg';
const SAMPLE_COMMITMENT_PHOTO = '/banners/farmgo-market.jpg';

const MONTH_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

export function SupplierOnboardingForm({
  mode,
  initialProfile,
  busy,
  error,
  onSubmit,
}: {
  mode: 'register' | 'resubmit';
  initialProfile?: BusinessProfile;
  busy?: boolean;
  error?: string | null;
  onSubmit: (payload: SupplierOnboardingSubmitPayload) => Promise<void> | void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('123456');
  const [showPassword, setShowPassword] = useState(false);

  // Lớp 1
  const [contactName, setContactName] = useState(initialProfile?.contactName ?? '');
  const [businessName, setBusinessName] = useState(initialProfile?.businessName ?? '');
  const [phone, setPhone] = useState(initialProfile?.phone ?? '');
  const [cccd, setCccd] = useState(initialProfile?.cccd ?? '');
  const [taxCode, setTaxCode] = useState(initialProfile?.taxCode ?? '');
  const [address, setAddress] = useState(initialProfile?.address ?? '');
  const [mapPin, setMapPin] = useState<MapPin>(
    initialProfile?.mapPin ?? { lat: 13.9985, lng: 108.1172, areaName: 'Xã Ia Băng, Tỉnh Gia Lai' }
  );
  const [farmAreaText, setFarmAreaText] = useState<string>(
    initialProfile?.farmAreaHa !== undefined ? String(initialProfile.farmAreaHa) : '2'
  );
  const parsedFarmAreaHa = Number(farmAreaText.replace(',', '.').trim());
  const [mainCrops, setMainCrops] = useState<string[]>(
    initialProfile?.mainCrops?.length ? initialProfile.mainCrops : ['bo-gia-lai']
  );
  const [seasonalPlans, setSeasonalPlans] = useState<SeasonalCropPlan[]>(
    initialProfile?.seasonalPlans?.length
      ? initialProfile.seasonalPlans
      : [
          {
            cropId: 'bo-gia-lai',
            cropName: 'Bơ',
            seasonLabel: 'Vụ chính Gia Lai (T5-T10)',
            expectedKg: 10000,
            months: [5, 6, 7, 8, 9, 10],
          },
        ]
  );
  const [farmPhotos, setFarmPhotos] = useState<string[]>(initialProfile?.farmPhotos ?? []);
  const [landUseDocImage, setLandUseDocImage] = useState(initialProfile?.landUseDocImage ?? '');
  const [surveyMethod, setSurveyMethod] = useState<SurveyMethod>(initialProfile?.surveyMethod ?? 'FIELD_SURVEY');
  const [surveyDate, setSurveyDate] = useState(() => {
    if (initialProfile?.surveyDate) return initialProfile.surveyDate;
    const d = new Date();
    d.setDate(d.getDate() + 2);
    return d.toISOString().slice(0, 10);
  });
  const [surveyTimeSlot, setSurveyTimeSlot] = useState(initialProfile?.surveyTimeSlot ?? '08:30 - 11:00');

  // Lớp 2
  const [safetyCommitmentImage, setSafetyCommitmentImage] = useState(initialProfile?.safetyCommitmentImage ?? '');
  const [safetyPledgeAccepted, setSafetyPledgeAccepted] = useState(Boolean(initialProfile?.safetyPledgeAccepted));

  const [photoError, setPhotoError] = useState('');
  const [localError, setLocalError] = useState('');

  const toggleCrop = (cropId: string, cropName: string) => {
    setMainCrops(prev => {
      const exists = prev.includes(cropId);
      const next = exists ? prev.filter(id => id !== cropId) : [...prev, cropId];
      if (!exists && !seasonalPlans.some(pl => pl.cropId === cropId)) {
        setSeasonalPlans(plans => [
          ...plans,
          { cropId, cropName, seasonLabel: 'Vụ chính', expectedKg: 5000, months: [5, 6, 7, 8, 9] },
        ]);
      } else if (exists) {
        setSeasonalPlans(plans => (plans.length > 1 ? plans.filter(pl => pl.cropId !== cropId) : plans));
      }
      return next;
    });
  };

  const updatePlan = (index: number, patch: Partial<SeasonalCropPlan>) => {
    setSeasonalPlans(plans => plans.map((pl, i) => (i === index ? { ...pl, ...patch } : pl)));
  };

  const togglePlanMonth = (index: number, month: number) => {
    setSeasonalPlans(plans =>
      plans.map((pl, i) => {
        if (i !== index) return pl;
        const exists = pl.months.includes(month);
        const nextMonths = exists ? pl.months.filter(m => m !== month) : [...pl.months, month].sort((a, b) => a - b);
        return { ...pl, months: nextMonths.length ? nextMonths : [month] };
      })
    );
  };

  const handleUpload = async (file: File | undefined, onDone: (dataUrl: string) => void) => {
    if (!file) return;
    setPhotoError('');
    try {
      const prepared = await prepareProductPhoto(file);
      onDone(prepared);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Không xử lý được ảnh tải lên.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    if (mode === 'register' && (!email.trim() || !password)) {
      setLocalError('Vui lòng nhập email và mật khẩu để tạo tài khoản nhà vườn.');
      return;
    }
    if (!contactName.trim() || !/^\d{12}$/.test(cccd.replace(/\s/g, ''))) {
      setLocalError('Vui lòng nhập họ tên chủ vườn và số CCCD gồm đúng 12 chữ số.');
      return;
    }
    if (!/^0\d{8,10}$/.test(phone.replace(/[\s.]/g, ''))) {
      setLocalError('Số điện thoại phải gồm 9-11 chữ số bắt đầu bằng 0.');
      return;
    }
    if (!address.trim() || !Number.isFinite(parsedFarmAreaHa) || parsedFarmAreaHa <= 0) {
      setLocalError('Vui lòng nhập địa chỉ vườn và diện tích canh tác hợp lệ (> 0 ha).');
      return;
    }
    if (mainCrops.length === 0 || seasonalPlans.length === 0) {
      setLocalError('Vui lòng chọn ít nhất 1 loại cây trồng chủ lực và khai báo sản lượng dự kiến.');
      return;
    }
    if (farmPhotos.length === 0 || !landUseDocImage) {
      setLocalError('Vui lòng cung cấp ít nhất 1 ảnh thực tế vườn và ảnh giấy tờ sử dụng/khai thác vườn.');
      return;
    }
    if (!safetyPledgeAccepted) {
      setLocalError('Bạn phải tích vào hộp cam kết sản xuất an toàn (Lớp 2) trước khi gửi hồ sơ.');
      return;
    }

    await onSubmit({
      email: email.trim(),
      password,
      businessName: businessName.trim() || contactName.trim(),
      contactName: contactName.trim(),
      phone: phone.trim(),
      cccd: cccd.replace(/\s/g, ''),
      taxCode: taxCode.trim(),
      address: address.trim(),
      mapPin,
      farmAreaHa: parsedFarmAreaHa,
      mainCrops,
      seasonalPlans,
      farmPhotos,
      landUseDocImage,
      surveyMethod,
      surveyDate,
      surveyTimeSlot,
      safetyCommitmentImage: safetyCommitmentImage || undefined,
      safetyPledgeAccepted,
    });
  };

  return (
    <form className="fg-onboarding-form" onSubmit={e => void handleSubmit(e)}>
      <div className="fg-onboarding-banner">
        <strong>Quy trình xác nhận Nhà vườn qua 4 lớp</strong>
        <p>
          Hồ sơ cần đạt đủ Lớp 1 (Danh tính &amp; Vùng trồng) và Lớp 2 (Sản xuất an toàn) trước khi Admin phê duyệt cho phép đăng bán (Lớp 3) và áp trần sản lượng tự động (Lớp 4).
        </p>
      </div>

      {mode === 'register' && (
        <fieldset className="fg-layer-card">
          <legend>Thông tin tài khoản đăng nhập</legend>
          <div className="form-grid">
            <label>
              Email đăng nhập *
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="vuon@example.com"
              />
            </label>
            <label>
              Mật khẩu *
              <div className="fg-password-input-wrap">
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu đăng nhập"
                />
                <button
                  type="button"
                  className="fg-password-toggle-btn"
                  onClick={() => setShowPassword(v => !v)}
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                >
                  {showPassword ? 'Ẩn' : 'Hiện'}
                </button>
              </div>
            </label>
          </div>
        </fieldset>
      )}

      <fieldset className="fg-layer-card">
        <legend>Lớp 1. Xác minh danh tính và vùng trồng</legend>
        <div className="form-grid">
          <label>
            Họ tên chủ vườn *
            <input
              required
              autoComplete="name"
              value={contactName}
              onChange={e => setContactName(e.target.value)}
              placeholder="Nguyễn Văn A"
            />
          </label>
          <label>
            Tên trang trại / Hợp tác xã
            <input
              autoComplete="organization"
              value={businessName}
              onChange={e => setBusinessName(e.target.value)}
              placeholder="Nhà vườn / HTX..."
            />
          </label>
          <label>
            Số điện thoại *
            <input
              type="tel"
              required
              autoComplete="tel"
              value={phone}
              onChange={e => setPhone(e.target.value)}
              placeholder="0912345678"
            />
          </label>
          <label>
            Số CCCD (12 chữ số) *
            <input
              required
              inputMode="numeric"
              maxLength={12}
              value={cccd}
              onChange={e => setCccd(e.target.value)}
              placeholder="064090001234"
            />
          </label>
          <label>
            Diện tích canh tác (hecta) *
            <input
              type="text"
              inputMode="decimal"
              required
              value={farmAreaText}
              onChange={e => {
                const raw = e.target.value;
                if (/^[0-9]*[.,]?[0-9]*$/.test(raw)) {
                  setFarmAreaText(raw);
                }
              }}
              placeholder="VD: 2.5"
            />
          </label>
          <label>
            Mã số thuế (nếu có)
            <input value={taxCode} onChange={e => setTaxCode(e.target.value)} placeholder="MST hộ kinh doanh / HTX" />
          </label>
        </div>

        <label className="fg-field-block">
          Địa chỉ vườn chi tiết (Thôn, Xã/Phường, Tỉnh) *
          <input
            required
            autoComplete="street-address"
            value={address}
            onChange={e => setAddress(e.target.value)}
            placeholder="Thôn, Xã/Phường, Tỉnh (VD: Thôn 3, Xã Ia Băng, Tỉnh Gia Lai)"
          />
        </label>

        <MapPinPicker value={mapPin} onChange={setMapPin} />

        <div className="fg-field-block">
          <span className="fg-field-title">Loại cây trồng chủ lực (chọn từ danh mục nông sản Gia Lai) *</span>
          <div className="fg-crop-chips">
            {commodities.map(crop => {
              const selected = mainCrops.includes(crop.id);
              return (
                <button
                  key={crop.id}
                  type="button"
                  aria-pressed={selected}
                  className={`fg-crop-chip ${selected ? 'is-selected' : ''}`}
                  onClick={() => toggleCrop(crop.id, crop.name)}
                >
                  {crop.name}
                </button>
              );
            })}
          </div>
        </div>

        <div className="fg-field-block">
          <div className="fg-row-between">
            <span className="fg-field-title">Sản lượng dự kiến theo từng mùa vụ (cơ sở thiết lập trần Lớp 4) *</span>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                const firstId = mainCrops[0] || 'bo-gia-lai';
                const firstCrop = commodities.find(c => c.id === firstId);
                setSeasonalPlans(prev => [
                  ...prev,
                  {
                    cropId: firstId,
                    cropName: firstCrop?.name || 'Bơ',
                    seasonLabel: `Vụ bổ sung ${prev.length + 1}`,
                    expectedKg: 5000,
                    months: [5, 6, 7, 8],
                  },
                ]);
              }}
            >
              + Thêm mùa vụ
            </button>
          </div>
          <div className="fg-season-list">
            {seasonalPlans.map((plan, idx) => (
              <div key={`${plan.cropId}-${idx}`} className="fg-season-card">
                <div className="form-grid">
                  <label>
                    Cây trồng
                    <select
                      value={plan.cropId}
                      onChange={e => {
                        const found = commodities.find(c => c.id === e.target.value);
                        updatePlan(idx, { cropId: e.target.value, cropName: found?.name || e.target.value });
                      }}
                    >
                      {commodities.map(c => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Tên mùa vụ
                    <input
                      value={plan.seasonLabel}
                      onChange={e => updatePlan(idx, { seasonLabel: e.target.value })}
                      placeholder="VD: Vụ chính T5-T9"
                    />
                  </label>
                  <label>
                    Sản lượng dự kiến (kg)
                    <input
                      type="number"
                      min={100}
                      step={100}
                      value={plan.expectedKg}
                      onChange={e => updatePlan(idx, { expectedKg: Number(e.target.value) || 0 })}
                    />
                  </label>
                  {seasonalPlans.length > 1 && (
                    <div className="fg-season-remove-wrap">
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => setSeasonalPlans(prev => prev.filter((_, i) => i !== idx))}
                      >
                        Xóa vụ này
                      </button>
                    </div>
                  )}
                </div>
                <div className="fg-months-row">
                  <span>Tháng thu hoạch:</span>
                  {MONTH_OPTIONS.map(m => {
                    const on = plan.months.includes(m);
                    return (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={on}
                        className={`fg-month-btn ${on ? 'is-on' : ''}`}
                        onClick={() => togglePlanMonth(idx, m)}
                      >
                        T{m}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="form-grid">
          <div className="fg-upload-box">
            <span className="fg-field-title">Hình ảnh thực tế vườn *</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={e =>
                void handleUpload(e.target.files?.[0], dataUrl => setFarmPhotos(prev => [...prev.slice(-2), dataUrl]))
              }
            />
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setFarmPhotos(prev => (prev.includes(SAMPLE_FARM_PHOTO) ? prev : [...prev, SAMPLE_FARM_PHOTO]))}
            >
              Dùng ảnh vườn mẫu (mô phỏng)
            </button>
            {farmPhotos.length > 0 && (
              <div className="fg-thumb-strip">
                {farmPhotos.map((src, i) => (
                  <img key={i} src={src} alt={`Ảnh thực tế vườn ${i + 1}`} className="fg-upload-thumb" />
                ))}
              </div>
            )}
          </div>

          <div className="fg-upload-box">
            <span className="fg-field-title">Giấy tờ quyền sử dụng / khai thác vườn *</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={e => void handleUpload(e.target.files?.[0], setLandUseDocImage)}
            />
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setLandUseDocImage(SAMPLE_DOC_PHOTO)}
            >
              Dùng giấy tờ đất mẫu (mô phỏng)
            </button>
            {landUseDocImage && (
              <img src={landUseDocImage} alt="Giấy tờ quyền sử dụng vườn" className="fg-upload-thumb" />
            )}
          </div>
        </div>

        <div className="form-grid">
          <label>
            Hình thức hẹn FARMGO đối chiếu thông tin *
            <select value={surveyMethod} onChange={e => setSurveyMethod(e.target.value as SurveyMethod)}>
              <option value="FIELD_SURVEY">Hẹn FARMGO khảo sát thực tế tại vườn</option>
              <option value="PHONE_VERIFY">Hẹn gọi điện thoại / video đối chiếu</option>
            </select>
          </label>
          <label>
            Ngày hẹn *
            <input type="date" required value={surveyDate} onChange={e => setSurveyDate(e.target.value)} />
          </label>
          <label>
            Khung giờ hẹn *
            <select value={surveyTimeSlot} onChange={e => setSurveyTimeSlot(e.target.value)}>
              <option value="08:30 - 11:00">Buổi sáng (08:30 - 11:00)</option>
              <option value="14:00 - 17:00">Buổi chiều (14:00 - 17:00)</option>
            </select>
          </label>
        </div>
      </fieldset>

      <fieldset className="fg-layer-card">
        <legend>Lớp 2. Xác minh điều kiện sản xuất an toàn</legend>
        <div className="fg-upload-box">
          <span className="fg-field-title">Bản cam kết sản xuất an toàn theo Thông tư 17/2018/TT-BNNPTNT (nếu đã có)</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={e => void handleUpload(e.target.files?.[0], setSafetyCommitmentImage)}
          />
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setSafetyCommitmentImage(SAMPLE_COMMITMENT_PHOTO)}
          >
            Đính kèm ảnh cam kết TT 17/2018 mẫu (mô phỏng)
          </button>
          {safetyCommitmentImage && (
            <img src={safetyCommitmentImage} alt="Bản cam kết sản xuất an toàn TT 17/2018" className="fg-upload-thumb" />
          )}
        </div>

        <label className="fg-pledge-checkbox">
          <input
            type="checkbox"
            checked={safetyPledgeAccepted}
            onChange={e => setSafetyPledgeAccepted(e.target.checked)}
          />
          <span>
            <strong>Cam kết bắt buộc:</strong> Tôi cam kết sử dụng vật tư đúng danh mục, tuân thủ thời gian cách ly; chịu phạt và khóa tài khoản vĩnh viễn nếu tráo hàng trôi nổi.
          </span>
        </label>
      </fieldset>

      {(photoError || localError || error) && (
        <div className="fg-feedback is-error" role="alert">
          {photoError || localError || error}
        </div>
      )}

      <div className="action-row">
        <button type="submit" className="btn-primary" disabled={busy}>
          {busy ? 'Đang gửi hồ sơ...' : mode === 'register' ? 'Gửi hồ sơ đăng ký bán (Chờ duyệt Lớp 1 & 2)' : 'Cập nhật hồ sơ & Nộp xét duyệt lại'}
        </button>
      </div>
    </form>
  );
}
