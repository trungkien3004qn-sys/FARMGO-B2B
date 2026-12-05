import { useState } from 'react';
import type { MapPin } from '../../types/governance';
import { LucideIcon } from '../../components/shared/LucideIcon';

export function MapPinPicker({
  value,
  onChange,
}: {
  value?: MapPin;
  onChange: (pin: MapPin) => void;
}) {
  const lat = value?.lat ?? 13.9985;
  const lng = value?.lng ?? 108.1172;
  const areaName = value?.areaName || 'Xã Ia Băng, Tỉnh Gia Lai';

  const [locating, setLocating] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);

  const handleLocateGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setFeedback({
        tone: 'warn',
        text: 'Thiết bị chưa hỗ trợ lấy GPS tự động. Nhân viên khảo sát sẽ hỗ trợ ghim vị trí khi đến vườn.',
      });
      return;
    }
    setLocating(true);
    setFeedback(null);
    navigator.geolocation.getCurrentPosition(
      pos => {
        const nextLat = Number(pos.coords.latitude.toFixed(5));
        const nextLng = Number(pos.coords.longitude.toFixed(5));
        onChange({
          lat: nextLat,
          lng: nextLng,
          areaName: 'Vị trí GPS đã lấy trực tiếp tại vườn',
        });
        setFeedback({
          tone: 'ok',
          text: 'Đã lấy vị trí thành công tại nơi bạn đang đứng!',
        });
        setLocating(false);
      },
      () => {
        setFeedback({
          tone: 'warn',
          text: 'Chưa mở quyền vị trí trên thiết bị. Vui lòng bật định vị (GPS) trên điện thoại/trình duyệt và thử lại.',
        });
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const googleMapsUrl = `https://www.google.com/maps?q=${lat},${lng}`;

  return (
    <div className="fg-farmer-loc-box">
      <div className="fg-farmer-loc-head">
        <strong>Định vị vị trí vườn tự động (GPS)</strong>
        <small>Khi đang đứng tại vườn, chỉ cần bấm 1 nút bên dưới — hệ thống tự lưu ngầm để tài xế và nhân viên khảo sát tìm đường đến vườn.</small>
      </div>

      <div className="fg-farmer-loc-panel">
        <button
          type="button"
          className="fg-farmer-gps-cta"
          disabled={locating}
          onClick={handleLocateGps}
        >
          <LucideIcon name="mapPin" size={16} />
          {locating ? 'Đang lấy vị trí từ thiết bị...' : 'Lấy vị trí tôi đang đứng tại vườn'}
        </button>
      </div>

      {feedback && (
        <p className={`fg-farmer-loc-feedback ${feedback.tone === 'warn' ? 'is-warn' : 'is-ok'}`} role="status">
          {feedback.text}
        </p>
      )}

      <div className="fg-farmer-loc-summary">
        <div className="fg-farmer-loc-summary-left">
          <span className="fg-farmer-loc-check" aria-hidden="true">
            <LucideIcon name="checkCircle" size={18} color="#15803d" />
          </span>
          <div>
            <strong>Vị trí vườn đã ghi nhận: {areaName}</strong>
            <small>Hệ thống đã tự động lưu điểm định vị cho bộ phận khảo sát &amp; xe tải đến vườn.</small>
          </div>
        </div>
        <a href={googleMapsUrl} target="_blank" rel="noreferrer" className="fg-farmer-gmaps-link">
          Kiểm tra trên Google Maps ↗
        </a>
      </div>
    </div>
  );
}
