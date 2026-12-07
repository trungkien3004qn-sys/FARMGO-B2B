import { useRef, useState } from 'react';
import { LucideIcon } from '../../components/shared/LucideIcon';
import './carrier-partner-register.css';

export interface CarrierPartnerRegisterPayload {
  companyName: string;
  taxCode: string;
  phone: string;
  address: string;
  representativeName: string;
  vehicleTypes: string[];
  vehicleCount: string;
  operatingArea: string;
  capabilities: string[];
  businessLicenseFileName?: string;
  vehicleDocFileNames: string[];
  email: string;
  password: string;
}

const VEHICLE_TYPE_OPTIONS = [
  'Xe van chở hàng',
  'Xe tải nhỏ (500 kg – 1,5 tấn)',
  'Xe tải thùng kín',
  'Xe tải mát / xe tải lạnh',
];

const CAPABILITY_OPTIONS = [
  'Giao hàng nội tỉnh Gia Lai',
  'Giao hàng liên tỉnh',
  'Nhận ghép đơn theo tuyến',
  'Nhận vận chuyển theo chuyến riêng',
];

export function CarrierPartnerRegisterForm({
  busy = false,
  error,
  onSubmit,
}: {
  busy?: boolean;
  error?: string | null;
  onSubmit: (payload: CarrierPartnerRegisterPayload) => Promise<void> | void;
}) {
  const [companyName, setCompanyName] = useState('');
  const [taxCode, setTaxCode] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [representativeName, setRepresentativeName] = useState('');

  const [vehicleTypes, setVehicleTypes] = useState<string[]>([]);
  const [vehicleCount, setVehicleCount] = useState('');
  const [operatingArea, setOperatingArea] = useState('');
  const [capabilities, setCapabilities] = useState<string[]>([]);

  const [businessLicenseFileName, setBusinessLicenseFileName] = useState('');
  const [vehicleDocFileNames, setVehicleDocFileNames] = useState<string[]>([]);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [localError, setLocalError] = useState('');

  const licenseInputRef = useRef<HTMLInputElement>(null);
  const vehicleDocsInputRef = useRef<HTMLInputElement>(null);

  const toggleItem = (list: string[], setList: (next: string[]) => void, value: string) => {
    setList(list.includes(value) ? list.filter(v => v !== value) : [...list, value]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    if (!companyName.trim()) {
      setLocalError('Vui lòng nhập Tên công ty / Hộ kinh doanh.');
      return;
    }
    if (!phone.trim()) {
      setLocalError('Vui lòng nhập Số điện thoại liên hệ.');
      return;
    }
    if (!address.trim()) {
      setLocalError('Vui lòng nhập Địa chỉ trụ sở / Bãi xe.');
      return;
    }
    if (!representativeName.trim()) {
      setLocalError('Vui lòng nhập Họ và tên người đại diện.');
      return;
    }
    if (!email.trim()) {
      setLocalError('Vui lòng nhập Email đăng nhập.');
      return;
    }
    if (password.length < 6) {
      setLocalError('Mật khẩu phải có tối thiểu 6 ký tự.');
      return;
    }
    if (password !== confirmPassword) {
      setLocalError('Mật khẩu xác nhận không khớp.');
      return;
    }

    await onSubmit({
      companyName: companyName.trim(),
      taxCode: taxCode.trim(),
      phone: phone.trim(),
      address: address.trim(),
      representativeName: representativeName.trim(),
      vehicleTypes,
      vehicleCount: vehicleCount.trim(),
      operatingArea: operatingArea.trim(),
      capabilities,
      businessLicenseFileName: businessLicenseFileName || undefined,
      vehicleDocFileNames,
      email: email.trim(),
      password,
    });
  };

  return (
    <form className="cpr-form" onSubmit={e => void handleSubmit(e)}>
      <header className="cpr-header">
        <div className="cpr-brand">FARMGO</div>
        <h3>ĐĂNG KÝ ĐỐI TÁC VẬN CHUYỂN</h3>
        <p>Kết nối vận tải – Đồng hành cùng nông sản Việt</p>
      </header>

      {/* I. THÔNG TIN ĐƠN VỊ VẬN CHUYỂN */}
      <section className="cpr-section">
        <h4>I. THÔNG TIN ĐƠN VỊ VẬN CHUYỂN</h4>
        <label className="cpr-field">
          Tên công ty / Hộ kinh doanh *
          <input
            type="text"
            value={companyName}
            onChange={e => setCompanyName(e.target.value)}
            placeholder="Nhập tên đơn vị vận chuyển"
            required
          />
        </label>

        <div className="cpr-two-col">
          <label className="cpr-field">
            Mã số thuế (nếu có)
            <input
              type="text"
              value={taxCode}
              onChange={e => setTaxCode(e.target.value)}
              placeholder="Nhập mã số thuế"
            />
          </label>
          <label className="cpr-field">
            Số điện thoại *
            <input
              type="tel"
              value={phone}
              onChange={e => setPhone(e.target.value)}
              placeholder="Nhập số điện thoại"
              required
            />
          </label>
        </div>

        <label className="cpr-field">
          Địa chỉ trụ sở / Bãi xe *
          <input
            type="text"
            value={address}
            onChange={e => setAddress(e.target.value)}
            placeholder="Nhập địa chỉ"
            required
          />
        </label>

        <label className="cpr-field">
          Người đại diện *
          <input
            type="text"
            value={representativeName}
            onChange={e => setRepresentativeName(e.target.value)}
            placeholder="Họ và tên người đại diện"
            required
          />
        </label>
      </section>

      {/* II. THÔNG TIN PHƯƠNG TIỆN */}
      <section className="cpr-section">
        <h4>II. THÔNG TIN PHƯƠNG TIỆN</h4>

        <div className="cpr-check-group">
          <span className="cpr-check-group-label">Loại phương tiện cung cấp</span>
          {VEHICLE_TYPE_OPTIONS.map(option => (
            <label key={option} className="cpr-check-item">
              <input
                type="checkbox"
                checked={vehicleTypes.includes(option)}
                onChange={() => toggleItem(vehicleTypes, setVehicleTypes, option)}
              />
              <span>{option}</span>
            </label>
          ))}
        </div>

        <label className="cpr-field">
          Số lượng phương tiện
          <input
            type="number"
            min={1}
            value={vehicleCount}
            onChange={e => setVehicleCount(e.target.value)}
            placeholder="Nhập số lượng xe"
          />
        </label>

        <label className="cpr-field">
          Khu vực hoạt động
          <input
            type="text"
            value={operatingArea}
            onChange={e => setOperatingArea(e.target.value)}
            placeholder="Ví dụ: Pleiku, Chư Sê, An Khê..."
          />
        </label>

        <div className="cpr-check-group">
          <span className="cpr-check-group-label">Khả năng vận chuyển</span>
          {CAPABILITY_OPTIONS.map(option => (
            <label key={option} className="cpr-check-item">
              <input
                type="checkbox"
                checked={capabilities.includes(option)}
                onChange={() => toggleItem(capabilities, setCapabilities, option)}
              />
              <span>{option}</span>
            </label>
          ))}
        </div>
      </section>

      {/* III. HỒ SƠ XÁC MINH */}
      <section className="cpr-section">
        <h4>III. HỒ SƠ XÁC MINH</h4>

        <div className="cpr-field">
          <span>Giấy đăng ký kinh doanh (nếu có)</span>
          <button
            type="button"
            className="cpr-upload-box"
            onClick={() => licenseInputRef.current?.click()}
          >
            <LucideIcon name="clipboardList" size={20} />
            <span>Tải lên giấy đăng ký kinh doanh</span>
            {businessLicenseFileName && (
              <span className="cpr-upload-files">Đã chọn: {businessLicenseFileName}</span>
            )}
          </button>
          <input
            ref={licenseInputRef}
            type="file"
            accept="image/*,.pdf"
            hidden
            onChange={e => {
              const file = e.target.files?.[0];
              if (file) setBusinessLicenseFileName(file.name);
            }}
          />
        </div>

        <div className="cpr-field">
          <span>Giấy tờ phương tiện / hình ảnh xe</span>
          <button
            type="button"
            className="cpr-upload-box"
            onClick={() => vehicleDocsInputRef.current?.click()}
          >
            <LucideIcon name="camera" size={20} />
            <span>Tải lên hình ảnh và giấy tờ xe</span>
            {vehicleDocFileNames.length > 0 && (
              <span className="cpr-upload-files">
                Đã chọn {vehicleDocFileNames.length} tệp: {vehicleDocFileNames.join(', ')}
              </span>
            )}
          </button>
          <input
            ref={vehicleDocsInputRef}
            type="file"
            accept="image/*,.pdf"
            multiple
            hidden
            onChange={e => {
              const files = Array.from(e.target.files || []);
              if (files.length) setVehicleDocFileNames(files.map(f => f.name));
            }}
          />
        </div>
      </section>

      {/* IV. THÔNG TIN ĐĂNG NHẬP */}
      <section className="cpr-section">
        <h4>IV. THÔNG TIN ĐĂNG NHẬP</h4>

        <label className="cpr-field">
          Email đăng nhập *
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="Nhập email"
            required
          />
        </label>

        <label className="cpr-field">
          Mật khẩu *
          <input
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            placeholder="Tạo mật khẩu"
            required
          />
        </label>

        <label className="cpr-field">
          Xác nhận mật khẩu *
          <input
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={e => setConfirmPassword(e.target.value)}
            placeholder="Nhập lại mật khẩu"
            required
          />
        </label>
      </section>

      {(localError || error) && (
        <p className="cpr-error" role="alert">
          {localError || error}
        </p>
      )}

      <button type="submit" className="cpr-submit-btn" disabled={busy}>
        {busy ? 'ĐANG GỬI HỒ SƠ ĐĂNG KÝ...' : 'GỬI ĐĂNG KÝ ĐỐI TÁC'}
      </button>

      <p className="cpr-footnote">
        Sau khi gửi, hồ sơ sẽ được FARMGO kiểm tra và xác minh trước khi kích hoạt tài khoản.
      </p>
    </form>
  );
}
