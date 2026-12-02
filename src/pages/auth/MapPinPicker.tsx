import { useMemo } from 'react';
import type { MapPin } from '../../types/governance';

const GIA_LAI_PRESETS: Array<MapPin & { label: string; x: number; y: number }> = [
  { label: 'TP. Pleiku', areaName: 'TP. Pleiku, Gia Lai', lat: 13.9833, lng: 108.0001, x: 42, y: 38 },
  { label: 'Đak Đoa', areaName: 'Đak Đoa, Gia Lai', lat: 13.9985, lng: 108.1172, x: 52, y: 36 },
  { label: 'Chư Păh', areaName: 'Chư Păh, Gia Lai', lat: 14.132, lng: 107.943, x: 36, y: 24 },
  { label: 'Mang Yang', areaName: 'Mang Yang, Gia Lai', lat: 13.982, lng: 108.316, x: 65, y: 39 },
  { label: 'Kbang', areaName: 'Kbang, Gia Lai', lat: 14.145, lng: 108.609, x: 82, y: 23 },
  { label: 'Chư Sê', areaName: 'Chư Sê, Gia Lai', lat: 13.706, lng: 108.069, x: 48, y: 63 },
  { label: 'Chư Prông', areaName: 'Chư Prông, Gia Lai', lat: 13.662, lng: 107.882, x: 30, y: 66 },
  { label: 'Ia Grai', areaName: 'Ia Grai, Gia Lai', lat: 13.981, lng: 107.826, x: 25, y: 40 },
  { label: 'Kông Chro', areaName: 'Kông Chro, Gia Lai', lat: 13.729, lng: 108.567, x: 78, y: 60 },
  { label: 'Đak Pơ', areaName: 'Đak Pơ, Gia Lai', lat: 13.929, lng: 108.545, x: 76, y: 44 },
];

// Geographic bounding box roughly covering Gia Lai province for offline SVG projection
const LAT_MIN = 13.25;
const LAT_MAX = 14.45;
const LNG_MIN = 107.45;
const LNG_MAX = 108.85;

export function MapPinPicker({
  value,
  onChange,
}: {
  value?: MapPin;
  onChange: (pin: MapPin) => void;
}) {
  const pinPos = useMemo(() => {
    if (!value) return { x: 52, y: 36 };
    const x = Math.max(4, Math.min(96, ((value.lng - LNG_MIN) / (LNG_MAX - LNG_MIN)) * 100));
    const y = Math.max(6, Math.min(94, (1 - (value.lat - LAT_MIN) / (LAT_MAX - LAT_MIN)) * 100));
    return { x, y };
  }, [value]);

  const handleCanvasClick = (event: React.MouseEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const xRatio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const yRatio = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    const lng = Number((LNG_MIN + xRatio * (LNG_MAX - LNG_MIN)).toFixed(4));
    const lat = Number((LAT_MAX - yRatio * (LAT_MAX - LAT_MIN)).toFixed(4));
    onChange({
      lat,
      lng,
      areaName: value?.areaName || 'Gia Lai (Ghim trên bản đồ)',
    });
  };

  return (
    <div className="fg-map-picker">
      <div className="fg-map-header">
        <div>
          <strong>Vị trí ghim tọa độ vườn (Bản đồ mô phỏng vùng Gia Lai)</strong>
          <small>Chọn nhanh địa bàn hoặc bấm trực tiếp lên bản đồ để ghim tọa độ thực tế.</small>
        </div>
        {value && (
          <span className="fg-map-coords">
            Tọa độ: {value.lat.toFixed(4)}, {value.lng.toFixed(4)}
          </span>
        )}
      </div>

      <div className="fg-map-presets" role="group" aria-label="Địa bàn gợi ý tại Gia Lai">
        {GIA_LAI_PRESETS.map(preset => {
          const active = value?.areaName === preset.areaName;
          return (
            <button
              key={preset.label}
              type="button"
              className={`fg-map-preset-btn ${active ? 'is-active' : ''}`}
              onClick={() => onChange({ lat: preset.lat, lng: preset.lng, areaName: preset.areaName })}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      <div className="fg-map-canvas-wrap">
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="fg-map-svg"
          role="img"
          aria-label="Bản đồ tọa độ vùng trồng Gia Lai, bấm để ghim vị trí vườn"
          onClick={handleCanvasClick}
        >
          <rect x="0" y="0" width="100" height="100" fill="#eef5ec" />
          <path
            d="M15 24 L40 12 L75 16 L90 36 L85 68 L62 88 L30 82 L12 56 Z"
            fill="#dfeedb"
            stroke="#98bf94"
            strokeWidth="0.9"
          />
          <line x1="0" y1="50" x2="100" y2="50" stroke="#cddfcc" strokeWidth="0.4" strokeDasharray="2 2" />
          <line x1="50" y1="0" x2="50" y2="100" stroke="#cddfcc" strokeWidth="0.4" strokeDasharray="2 2" />
          {GIA_LAI_PRESETS.map(p => (
            <g key={p.label}>
              <circle cx={p.x} cy={p.y} r="1.4" fill="#526657" />
              <text x={p.x + 2} y={p.y + 1} fontSize="3.2" fill="#35503e">
                {p.label}
              </text>
            </g>
          ))}
          {value && (
            <g transform={`translate(${pinPos.x}, ${pinPos.y})`}>
              <circle cx="0" cy="0" r="3.2" fill="#a43d25" opacity="0.24" />
              <circle cx="0" cy="0" r="1.8" fill="#a43d25" stroke="#ffffff" strokeWidth="0.7" />
            </g>
          )}
        </svg>
      </div>

      <div className="form-grid fg-map-manual">
        <label>
          Vĩ độ (Latitude)
          <input
            type="number"
            step="0.0001"
            value={value?.lat ?? ''}
            placeholder="13.9833"
            onChange={e =>
              onChange({
                lat: Number(e.target.value) || 0,
                lng: value?.lng ?? 108.0001,
                areaName: value?.areaName || 'Gia Lai',
              })
            }
          />
        </label>
        <label>
          Kinh độ (Longitude)
          <input
            type="number"
            step="0.0001"
            value={value?.lng ?? ''}
            placeholder="108.0001"
            onChange={e =>
              onChange({
                lat: value?.lat ?? 13.9833,
                lng: Number(e.target.value) || 0,
                areaName: value?.areaName || 'Gia Lai',
              })
            }
          />
        </label>
      </div>
    </div>
  );
}
