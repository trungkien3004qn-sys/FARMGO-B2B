import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { API_BASE_URL } from '../services/apiClient';
import { getAllOrders, getCustomers, getSuppliers } from '../services/demoService';
import { getOrderJourney } from '../services/orderJourneyService';
import { LoadingSpinner } from '../components/shared/Feedback';
import { LucideIcon } from '../components/shared/LucideIcon';
import './order-dossier.css';

interface HistoryItem {
  orderCode: string;
  status: string;
  createdAt: string;
  deliveredAt: string | null;
  totalVnd: number;
  totalKg: number;
  itemSummary: string;
  buyerName: string;
  supplierNames: string[];
  carrierName: string | null;
  driverName: string | null;
  completedSteps: number;
  totalSteps: number;
  photoCount: number;
  videoCount: number;
  gpsCount: number;
  hasMissingEvidence: boolean;
}

type StatusFilter = 'ALL' | 'ACTIVE' | 'DELIVERED' | 'CANCELLED';

const formatVnd = (n: number) => `${Math.round(n || 0).toLocaleString('vi-VN')}đ`;
const formatDateTime = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString('vi-VN') : '—';

export function OrderHistoryArchivePage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [records, setRecords] = useState<HistoryItem[]>([]);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  const loadHistory = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/journeys/dossiers/history`);
      if (res.ok) {
        const list = (await res.json()) as HistoryItem[];
        if (Array.isArray(list)) {
          setRecords(list);
          setLoading(false);
          return;
        }
      }
    } catch {
      // Fallback to local
    }

    try {
      const [orders, customers, suppliers] = await Promise.all([
        getAllOrders(),
        getCustomers(),
        getSuppliers(),
      ]);
      const mapped: HistoryItem[] = orders.map(o => {
        const j = getOrderJourney(o.id, o.status, o.placedAt);
        const ms = Object.values(j.milestones || {});
        const buyer = customers.find(c => c.id === o.customerId);
        const supNames = [
          ...new Set(
            o.items.map(
              it =>
                it.supplierName ||
                suppliers.find(s => s.id === it.supplierId)?.name ||
                'Nhà vườn Gia Lai'
            )
          ),
        ];
        return {
          orderCode: (o as any).orderCode || o.id,
          status: j.cancelledByTimeout ? 'CANCELLED' : o.status,
          createdAt: o.placedAt,
          deliveredAt: o.deliveredAt || null,
          totalVnd: o.totalVnd,
          totalKg: o.items.reduce((s, i) => s + i.quantityKg, 0),
          itemSummary: o.items.map(i => `${i.quantityKg}kg ${i.productName}`).join(', '),
          buyerName: buyer?.businessName || o.customerId,
          supplierNames: supNames,
          carrierName: j.carrierName || null,
          driverName: j.assignedDriverName || null,
          completedSteps: ms.filter(m => m.completed).length,
          totalSteps: 7,
          photoCount: ms.reduce((s, m) => s + (m.photos?.length || 0), 0),
          videoCount: ms.reduce((s, m) => s + (m.videos?.length || 0), 0),
          gpsCount: ms.filter(m => Boolean(m.gps)).length,
          hasMissingEvidence: ms.some(m => Boolean(m.missingEvidence)),
        };
      });
      setRecords(mapped);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadHistory();
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return records.filter(r => {
      if (statusFilter === 'DELIVERED' && r.status !== 'DELIVERED') return false;
      if (statusFilter === 'CANCELLED' && r.status !== 'CANCELLED') return false;
      if (statusFilter === 'ACTIVE' && (r.status === 'DELIVERED' || r.status === 'CANCELLED')) {
        return false;
      }
      if (!q) return true;
      return [
        r.orderCode,
        r.buyerName,
        r.supplierNames.join(' '),
        r.carrierName || '',
        r.driverName || '',
        r.itemSummary,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [records, query, statusFilter]);

  return (
    <section className="dossier-page">
      <div className="dossier-toolbar">
        <button type="button" className="btn-secondary" onClick={() => navigate(-1)}>
          ← Quay lại
        </button>
        <div className="dossier-toolbar-actions">
          <Link to="/partner-history/customer-1/supplier-1" className="btn-primary">
            <LucideIcon name="qrCode" size={14} /> QR Lịch sử Bốn Mùa &amp; Chú Sáu
          </Link>
          <button type="button" className="btn-secondary" onClick={() => void loadHistory()}>
            <LucideIcon name="refreshCw" size={14} /> Làm mới
          </button>
        </div>
      </div>

      <header className="dossier-hero">
        <div>
          <span className="dossier-eyebrow">
            <LucideIcon name="clipboardList" size={14} /> KHO LƯU TRỮ LỊCH SỬ HỒ SƠ ĐƠN HÀNG
          </span>
          <h1>Lịch sử Hồ sơ &amp; Truy xuất Đơn hàng</h1>
          <p>
            Toàn bộ thông tin 4 bên, nhật ký 7 mốc, ảnh/video bằng chứng và tọa độ GPS của mọi đơn hàng được lưu trữ đầy đủ trên hệ thống FARMGO.
          </p>
        </div>
        <div className="dossier-hero-badges">
          <span className="dossier-pill">Tổng số hồ sơ lưu trữ: {records.length}</span>
        </div>
      </header>

      <div className="archive-controls">
        <input
          type="search"
          className="archive-search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Tìm theo Mã đơn (FG-...), Người mua, Nhà vườn, ĐVVC, Tài xế hoặc tên nông sản..."
        />
        <div className="archive-filter-row">
          {(
            [
              ['ALL', 'Tất cả'],
              ['ACTIVE', 'Đang vận hành'],
              ['DELIVERED', 'Hoàn tất'],
              ['CANCELLED', 'Đã hủy'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={statusFilter === key ? 'btn-primary' : 'btn-secondary'}
              onClick={() => setStatusFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : filtered.length === 0 ? (
        <div className="dossier-empty">
          <h3>Chưa có hồ sơ đơn hàng nào khớp bộ lọc</h3>
          <p>Các đơn hàng mới đặt sẽ tự động được lưu hồ sơ truy xuất tại đây.</p>
        </div>
      ) : (
        <div className="archive-list">
          {filtered.map(item => (
            <article key={item.orderCode} className="archive-card">
              <div className="archive-card-main">
                <div className="archive-card-top">
                  <strong>#{item.orderCode}</strong>
                  <span className={`dossier-status-pill ${item.status === 'DELIVERED' ? 'is-done' : ''}`}>
                    {item.status}
                  </span>
                  <span className="dossier-status-pill">
                    Tiến độ: {item.completedSteps}/{item.totalSteps} mốc
                  </span>
                  {item.hasMissingEvidence && (
                    <span className="dossier-warn-tag">Có mốc thiếu tư liệu</span>
                  )}
                </div>
                <p>
                  <strong>Người mua:</strong> {item.buyerName} · <strong>Nhà vườn:</strong>{' '}
                  {item.supplierNames.join(', ')}
                </p>
                <p>
                  <strong>ĐVVC:</strong> {item.carrierName || 'Chờ ĐVVC nhận'} ·{' '}
                  <strong>Tài xế:</strong> {item.driverName || 'Chưa gán'}
                </p>
                <p>
                  <strong>Hàng hóa ({item.totalKg} kg):</strong> {item.itemSummary} ·{' '}
                  <strong>{formatVnd(item.totalVnd)}</strong> · Đặt lúc {formatDateTime(item.createdAt)}
                </p>
                <div className="archive-evidence-strip">
                  <span>📷 {item.photoCount} ảnh</span>
                  <span>🎥 {item.videoCount} video</span>
                  <span>📍 {item.gpsCount} mốc GPS</span>
                </div>
              </div>

              <div className="dossier-toolbar-actions">
                <Link
                  to={`/order-dossier/${encodeURIComponent(item.orderCode)}`}
                  className="btn-primary"
                >
                  <LucideIcon name="shieldCheck" size={14} /> Mở Hồ sơ đơn hàng
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
