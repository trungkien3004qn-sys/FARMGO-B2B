import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { API_BASE_URL } from '../services/apiClient';
import { getAllOrders, getCustomers, getDeliveryAddresses, getSuppliers } from '../services/demoService';
import {
  ORDER_MILESTONES,
  getOrderJourney,
  type OrderJourneyState,
} from '../services/orderJourneyService';
import { loadMediaObjectUrl, resolveMediaUrl, type StoredMediaMeta } from '../services/orderJourneyMedia';
import { LoadingSpinner } from '../components/shared/Feedback';
import { LucideIcon } from '../components/shared/LucideIcon';
import { SmartQrCode } from '../components/shared/SmartQrCode';
import './order-dossier.css';

interface DossierData {
  order: {
    id: string;
    orderCode: string;
    status: string;
    createdAt: string;
    deliveredAt: string | null;
    deliveryDate: string;
    deliverySlot: string;
    orderMode: string;
    shippingFeeVnd: number;
    discountVnd: number;
    totalVnd: number;
    subtotalVnd: number;
    escrowStatus: string;
    items: {
      productId: string;
      productName: string;
      supplierId: string;
      quantityKg: number;
      unitPriceVnd: number;
      subtotalVnd: number;
    }[];
  };
  buyer: {
    id: string;
    name: string;
    companyName: string;
    email: string;
    phone: string;
    address: string;
  } | null;
  suppliers: {
    id: string;
    name: string;
    contactName: string;
    companyName: string;
    email: string;
    phone: string;
    address: string;
    regionLabel: string;
    taxCode: string;
    items: {
      productId: string;
      productName: string;
      quantityKg: number;
      unitPriceVnd: number;
      subtotalVnd: number;
    }[];
  }[];
  carrier: {
    id: string;
    name: string;
    companyName: string;
    email: string;
    phone: string;
    address: string;
    acceptedAt: string | null;
  } | null;
  driver: {
    id: string;
    name: string;
    email: string;
    phone: string;
    vehiclePlate: string;
    address: string;
  } | null;
  journey: OrderJourneyState | null;
}

const formatVnd = (n: number) => `${Math.round(n || 0).toLocaleString('vi-VN')}đ`;
const formatDateTime = (iso?: string | null) => {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
};

function DossierMediaPreview({
  photos,
  videos,
}: {
  photos: StoredMediaMeta[];
  videos: StoredMediaMeta[];
}) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [lightbox, setLightbox] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const created: string[] = [];
    const all = [...photos, ...videos];
    if (!all.length) return;
    Promise.all(
      all.map(async m => {
        const direct = resolveMediaUrl(m.url);
        if (direct) return [m.id, direct] as const;
        const local = await loadMediaObjectUrl(m.id);
        if (local) created.push(local);
        return [m.id, local] as const;
      })
    ).then(entries => {
      if (!active) {
        created.forEach(u => URL.revokeObjectURL(u));
        return;
      }
      const next: Record<string, string> = {};
      for (const [id, u] of entries) if (u) next[id] = u;
      setUrls(next);
    });
    return () => {
      active = false;
      created.forEach(u => URL.revokeObjectURL(u));
    };
  }, [photos, videos]);

  if (!photos.length && !videos.length) return null;

  const getParty = (name: string): 'SELLER' | 'BUYER' | 'DRIVER' => {
    if (name.startsWith('[Nhà vườn]')) return 'SELLER';
    if (name.startsWith('[Người mua]')) return 'BUYER';
    return 'DRIVER';
  };
  const stripTag = (name: string) => name.replace(/^\[(Nhà vườn|Người mua|Tài xế)\]\s*/, '');

  const groups = (['SELLER', 'BUYER', 'DRIVER'] as const)
    .map(key => ({
      key,
      label:
        key === 'SELLER'
          ? 'Bằng chứng Nhà vườn'
          : key === 'BUYER'
            ? 'Bằng chứng Người mua'
            : 'Bằng chứng Tài xế',
      pList: photos.filter(p => getParty(p.name) === key),
      vList: videos.filter(v => getParty(v.name) === key),
    }))
    .filter(g => g.pList.length > 0 || g.vList.length > 0);

  return (
    <div className="dossier-media-wrap">
      {groups.map(group => (
        <div
          key={group.key}
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            marginBottom: groups.length > 1 ? '10px' : 0,
            padding: groups.length > 1 ? '10px 12px' : 0,
            borderRadius: groups.length > 1 ? '10px' : 0,
            background: groups.length > 1 ? '#f8fafc' : 'transparent',
            border: groups.length > 1 ? '1px solid #e2e8f0' : 'none',
          }}
        >
          <strong style={{ fontSize: '0.8rem', color: group.key === 'DRIVER' ? '#0f766e' : '#1d4ed8' }}>
            {group.label} ({group.pList.length} ảnh · {group.vList.length} video)
          </strong>
          {group.pList.length > 0 && (
            <div className="dossier-photo-row">
              {group.pList.map(p => {
                const src = urls[p.id];
                const clean = stripTag(p.name);
                return src ? (
                  <button
                    key={p.id}
                    type="button"
                    className="dossier-photo-btn"
                    onClick={() => setLightbox(src)}
                  >
                    <img src={src} alt={clean} />
                  </button>
                ) : (
                  <span key={p.id} className="dossier-media-chip">{clean}</span>
                );
              })}
            </div>
          )}
          {group.vList.length > 0 && (
            <div className="dossier-video-row">
              {group.vList.map(v => {
                const src = urls[v.id];
                const clean = stripTag(v.name);
                return src ? (
                  <div key={v.id} className="dossier-video-card">
                    <video src={src} controls preload="metadata" />
                    <small>{clean}</small>
                  </div>
                ) : (
                  <span key={v.id} className="dossier-media-chip">{clean}</span>
                );
              })}
            </div>
          )}
        </div>
      ))}
      {lightbox && (
        <div className="dossier-lightbox" onClick={() => setLightbox(null)}>
          <img src={lightbox} alt="Ảnh bằng chứng" onClick={e => e.stopPropagation()} />
        </div>
      )}
    </div>
  );
}

export function OrderDossierPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [dossier, setDossier] = useState<DossierData | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    const cleanId = (orderId || '').replace(/^#/, '').trim();
    if (!cleanId) {
      setLoading(false);
      return;
    }

    const load = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/journeys/dossier/${encodeURIComponent(cleanId)}`);
        if (res.ok) {
          const data = (await res.json()) as DossierData | null;
          if (mounted && data?.order) {
            setDossier(data);
            setLoading(false);
            return;
          }
        }
      } catch {
        // Fallback to local state below
      }

      // Offline / local fallback
      try {
        const [allOrders, customers, suppliers] = await Promise.all([
          getAllOrders(),
          getCustomers(),
          getSuppliers(),
        ]);
        const found = allOrders.find(
          o =>
            o.id.toLowerCase() === cleanId.toLowerCase() ||
            ((o as any).orderCode || '').toLowerCase() === cleanId.toLowerCase()
        );
        if (!found) {
          if (mounted) setError('Không tìm thấy hồ sơ cho mã đơn hàng này.');
          return;
        }
        const customer = customers.find(c => c.id === found.customerId);
        const addresses = await getDeliveryAddresses(found.customerId);
        const addr = addresses.find(a => a.id === found.deliveryAddressId);
        const journey = getOrderJourney(found.id, found.status, found.placedAt);
        const supIds = [...new Set(found.items.map(it => it.supplierId || 'supplier-1'))];

        if (mounted) {
          setDossier({
            order: {
              id: found.id,
              orderCode: (found as any).orderCode || found.id,
              status: found.status,
              createdAt: found.placedAt,
              deliveredAt: found.deliveredAt || null,
              deliveryDate: found.deliveryDate || '',
              deliverySlot: found.deliverySlot || 'MORNING',
              orderMode: found.checkoutOptions?.orderMode || 'SINGLE',
              shippingFeeVnd: found.shippingFeeVnd,
              discountVnd: (found.shippingDiscountVnd || 0) + (found.orderDiscountVnd || 0),
              totalVnd: found.totalVnd,
              subtotalVnd: found.subtotalVnd,
              escrowStatus: (found as any).escrowStatus || 'HELD',
              items: found.items.map(it => ({
                productId: it.productId,
                productName: it.productName,
                supplierId: it.supplierId || 'supplier-1',
                quantityKg: it.quantityKg,
                unitPriceVnd: it.unitPriceVnd,
                subtotalVnd: it.lineTotalVnd,
              })),
            },
            buyer: customer
              ? {
                  id: customer.id,
                  name: customer.businessName,
                  companyName: customer.businessName,
                  email: '',
                  phone: customer.phone,
                  address: addr?.address || 'Đường Xuân Diệu, P. Lê Lợi, TP. Quy Nhơn, Gia Lai',
                }
              : null,
            suppliers: supIds.map(sid => {
              const sup = suppliers.find(s => s.id === sid);
              const sItems = found.items.filter(it => (it.supplierId || 'supplier-1') === sid);
              return {
                id: sid,
                name: sup?.name || 'Nhà Vườn Chú Sáu',
                contactName: sup?.name || 'Nhà Vườn Chú Sáu',
                companyName: sup?.name || 'Nhà Vườn Chú Sáu',
                email: '',
                phone: sup?.phone || '',
                address: sup?.gardenAddress || 'Thôn 2, Xã Ia Băng, Tỉnh Gia Lai',
                regionLabel: sup?.regionLabel || 'Thôn 2, Xã Ia Băng, Tỉnh Gia Lai',
                taxCode: sup?.taxCode || '',
                items: sItems.map(it => ({
                  productId: it.productId,
                  productName: it.productName,
                  quantityKg: it.quantityKg,
                  unitPriceVnd: it.unitPriceVnd,
                  subtotalVnd: it.lineTotalVnd,
                })),
              };
            }),
            carrier: journey.carrierName
              ? {
                  id: journey.carrierId || 'carrier-1',
                  name: journey.carrierName,
                  companyName: journey.carrierName,
                  email: '',
                  phone: '',
                  address: '',
                  acceptedAt: journey.milestones.CARRIER_DISPATCHED?.completedAt || null,
                }
              : null,
            driver: journey.assignedDriverName
              ? {
                  id: journey.assignedDriverId || 'usr-driver-01',
                  name: journey.assignedDriverName,
                  email: journey.assignedDriverEmail || '',
                  phone: '',
                  vehiclePlate: journey.assignedVehiclePlate || '',
                  address: '',
                }
              : null,
            journey,
          });
        }
      } catch (err) {
        if (mounted) setError(err instanceof Error ? err.message : 'Lỗi tải hồ sơ đơn hàng.');
      } finally {
        if (mounted) setLoading(false);
      }
    };

    void load();
    return () => {
      mounted = false;
    };
  }, [orderId]);

  if (loading) return <LoadingSpinner />;

  if (error || !dossier) {
    return (
      <section className="dossier-page">
        <div className="dossier-empty">
          <h2>Không tìm thấy Hồ sơ Đơn hàng</h2>
          <p>{error || 'Mã đơn hàng chưa tồn tại hoặc đã bị xóa.'}</p>
          <div className="dossier-toolbar-actions">
            <button type="button" className="btn-secondary" onClick={() => navigate(-1)}>
              ← Quay lại
            </button>
            <Link to="/order-history" className="btn-primary">
              Mở Lịch sử Hồ sơ đơn hàng
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const { order, buyer, suppliers, carrier, driver, journey } = dossier;
  const totalKg = order.items.reduce((s, i) => s + i.quantityKg, 0);

  return (
    <section className="dossier-page">
      {/* Top Action Bar (hidden when printing PDF) */}
      <div className="dossier-toolbar no-print">
        <div className="dossier-toolbar-actions">
          <button type="button" className="btn-secondary" onClick={() => navigate(-1)}>
            ← Quay lại
          </button>
          <Link to="/order-history" className="btn-secondary">
            <LucideIcon name="clipboardList" size={14} /> Lịch sử Hồ sơ &amp; Truy xuất
          </Link>
        </div>
        <div className="dossier-toolbar-actions">
          <Link to={`/order-farms/${encodeURIComponent(order.orderCode)}`} className="btn-secondary">
            <LucideIcon name="qrCode" size={14} /> Trang QR Nhà vườn
          </Link>
          <button type="button" className="btn-primary" onClick={() => window.print()}>
            <LucideIcon name="externalLink" size={14} /> In / Xuất PDF Biên bản truy xuất
          </button>
        </div>
      </div>

      {/* Official Header */}
      <header className="dossier-hero">
        <div>
          <span className="dossier-eyebrow">
            <LucideIcon name="shieldCheck" size={14} /> HỒ SƠ ĐƠN HÀNG &amp; BIÊN BẢN TRUY XUẤT NGUỒN GỐC
          </span>
          <h1>Hồ sơ Đơn hàng #{order.orderCode}</h1>
          <p>
            Đặt lúc: <strong>{formatDateTime(order.createdAt)}</strong> · Lịch giao:{' '}
            <strong>
              {order.deliveryDate ? order.deliveryDate.split('-').reverse().join('/') : '—'} (
              {order.deliverySlot === 'AFTERNOON' ? '13:00–15:00' : '05:00–07:00'})
            </strong>
          </p>
        </div>
        <div className="dossier-hero-badges">
          <span className="dossier-pill">Trạng thái: {journey?.cancelledByTimeout ? 'ĐÃ HỦY (QUÁ HẠN ĐVVC)' : order.status}</span>
          <span className="dossier-pill">Tiền ký quỹ: {order.escrowStatus === 'SETTLED' ? 'Đã giải ngân' : 'Đang giữ ký quỹ'}</span>
        </div>
      </header>

      {/* Section 1: 4-Party Details Grid */}
      <section className="dossier-section">
        <h2>1. Thông tin 4 bên tham gia đơn hàng</h2>
        <div className="dossier-party-grid">
          <article className="dossier-party-card">
            <span className="dossier-party-tag is-buyer">Người mua (Doanh nghiệp F&amp;B)</span>
            <h3>{buyer?.name || 'Khách hàng F&B'}</h3>
            {buyer?.companyName && buyer.companyName !== buyer.name && <p>{buyer.companyName}</p>}
            <p><strong>SĐT:</strong> {buyer?.phone || '—'}</p>
            {buyer?.email && <p><strong>Email:</strong> {buyer.email}</p>}
            <p><strong>Địa chỉ nhận:</strong> {buyer?.address || '—'}</p>
          </article>

          <article className="dossier-party-card">
            <span className="dossier-party-tag is-carrier">Đơn vị vận chuyển (ĐVVC)</span>
            {carrier ? (
              <>
                <h3>{carrier.name}</h3>
                {carrier.companyName && carrier.companyName !== carrier.name && <p>{carrier.companyName}</p>}
                <p><strong>SĐT:</strong> {carrier.phone || '—'}</p>
                {carrier.email && <p><strong>Email:</strong> {carrier.email}</p>}
                <p><strong>Trụ sở:</strong> {carrier.address || '—'}</p>
                <p><strong>Tiếp nhận lúc:</strong> {formatDateTime(carrier.acceptedAt)}</p>
              </>
            ) : (
              <p className="dossier-muted">Đang chờ Đơn vị vận chuyển tiếp nhận đơn hàng.</p>
            )}
          </article>

          <article className="dossier-party-card">
            <span className="dossier-party-tag is-driver">Tài xế phụ trách tuyến</span>
            {driver ? (
              <>
                <h3>{driver.name}</h3>
                <p><strong>Phương tiện / Biển số:</strong> {driver.vehiclePlate || '—'}</p>
                <p><strong>SĐT:</strong> {driver.phone || '—'}</p>
                {driver.email && <p><strong>Email:</strong> {driver.email}</p>}
                {driver.address && <p><strong>Khu vực:</strong> {driver.address}</p>}
              </>
            ) : (
              <p className="dossier-muted">Chưa phân công tài xế.</p>
            )}
          </article>

          <article className="dossier-party-card">
            <span className="dossier-party-tag is-seller">
              Nhà vườn / HTX cung ứng ({suppliers.length})
            </span>
            <div className="dossier-supplier-list">
              {suppliers.map(sup => (
                <div key={sup.id} className="dossier-supplier-row">
                  <div>
                    <strong>{sup.name}</strong>
                    <p>{sup.address} {sup.phone ? `· ${sup.phone}` : ''}</p>
                  </div>
                  <Link to={`/farm/${sup.id}`} className="dossier-link no-print">
                    Hồ sơ vườn ›
                  </Link>
                </div>
              ))}
            </div>
          </article>
        </div>
      </section>

      {/* Section 2: Order Items & Financials + QR */}
      <section className="dossier-section">
        <h2>2. Chi tiết hàng hóa, tài chính &amp; Mã QR truy xuất</h2>
        <div className="dossier-order-layout">
          <div className="dossier-table-wrap">
            <table className="dossier-table">
              <thead>
                <tr>
                  <th>Sản phẩm</th>
                  <th>Nhà vườn</th>
                  <th>Số lượng</th>
                  <th>Đơn giá</th>
                  <th>Thành tiền</th>
                </tr>
              </thead>
              <tbody>
                {order.items.map((it, idx) => {
                  const sup = suppliers.find(s => s.id === it.supplierId);
                  return (
                    <tr key={`${it.productId}-${idx}`}>
                      <td><strong>{it.productName}</strong></td>
                      <td>{sup?.name || it.supplierId}</td>
                      <td>{it.quantityKg.toLocaleString('vi-VN')} kg</td>
                      <td>{formatVnd(it.unitPriceVnd)}/kg</td>
                      <td><strong>{formatVnd(it.subtotalVnd)}</strong></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <div className="dossier-totals">
              <div><span>Tổng khối lượng:</span><strong>{totalKg.toLocaleString('vi-VN')} kg</strong></div>
              <div><span>Tiền hàng:</span><strong>{formatVnd(order.subtotalVnd)}</strong></div>
              <div><span>Phí vận chuyển:</span><strong>{formatVnd(order.shippingFeeVnd)}</strong></div>
              {order.discountVnd > 0 && (
                <div><span>Giảm giá / Voucher:</span><strong>−{formatVnd(order.discountVnd)}</strong></div>
              )}
              <div className="is-grand">
                <span>Tổng thanh toán:</span>
                <strong>{formatVnd(order.totalVnd)}</strong>
              </div>
            </div>
          </div>

          <div className="dossier-qr-box">
            <SmartQrCode
              url={`${window.location.origin}/order-farms/${encodeURIComponent(order.orderCode)}`}
              farmName={`Đơn #${order.orderCode}`}
              size={170}
            />
            <small>Quét QR để mở danh sách Nhà vườn của đơn hàng này</small>
          </div>
        </div>
      </section>

      {/* Section 3: Full 7-Milestone Transport Log (collapses to 2 milestones if cancelled) */}
      <section className="dossier-section">
        {(() => {
          const isOrderCancelled = Boolean(
            journey?.cancelledByTimeout || String(order.status || '').toUpperCase() === 'CANCELLED'
          );
          if (isOrderCancelled) {
            const rawReason = (
              journey?.cancelReason ||
              'Quá thời gian chờ 30 phút chưa có Đơn vị vận chuyển tiếp nhận'
            )
              .replace(/^Đơn hàng đã bị hủy do\s*/i, '')
              .replace(/^Nhà vườn hủy đơn:\s*/i, '')
              .trim();
            const m1 = journey?.milestones?.SELLER_PACKING;
            const sellerPacked = Boolean(m1?.completed);
            return (
              <>
                <h2>3. Nhật ký đơn hàng (Đã hủy)</h2>
                <div className="dossier-timeline">
                  <article className="dossier-milestone is-done">
                    <div className="dossier-milestone-head">
                      <div>
                        <strong>Mốc 1: {sellerPacked ? ORDER_MILESTONES[0].title : 'Tiếp nhận đơn hàng'}</strong>
                        <p>
                          {sellerPacked
                            ? ORDER_MILESTONES[0].description
                            : 'Đơn hàng đã được khởi tạo và gửi tới Nhà vườn.'}
                        </p>
                      </div>
                      <span className="dossier-status-pill is-done">Đã hoàn tất</span>
                    </div>
                    <div className="dossier-milestone-body">
                      <div className="dossier-meta-strip">
                        <span>
                          <LucideIcon name="clock" size={13} />{' '}
                          <strong>{formatDateTime(m1?.completedAt || order.createdAt)}</strong>
                        </span>
                        {sellerPacked && m1?.completedBy && (
                          <span><LucideIcon name="user" size={13} /> {m1.completedBy}</span>
                        )}
                      </div>
                    </div>
                  </article>

                  <article
                    className="dossier-milestone"
                    style={{ borderColor: '#fca5a5', background: '#fef2f2' }}
                  >
                    <div className="dossier-milestone-head">
                      <div>
                        <strong style={{ color: '#b91c1c' }}>
                          Mốc 2: Đơn hàng đã bị hủy do {rawReason}
                        </strong>
                        <p>
                          Quy trình vận chuyển đã dừng lại. 100% tiền thanh toán / tiền ký quỹ đã được hoàn về Ví FarmGoPay.
                        </p>
                      </div>
                      <span
                        className="dossier-status-pill"
                        style={{ background: '#fee2e2', color: '#b91c1c', borderColor: '#fecaca' }}
                      >
                        Đã hủy
                      </span>
                    </div>
                    <div className="dossier-milestone-body">
                      <div className="dossier-meta-strip">
                        <span>
                          <LucideIcon name="clock" size={13} />{' '}
                          <strong>{formatDateTime(journey?.cancelledAt || order.createdAt)}</strong>
                        </span>
                        <span style={{ color: '#991b1b', fontWeight: 600 }}>
                          <LucideIcon name="alertTriangle" size={13} /> Lý do: {rawReason}
                        </span>
                      </div>
                    </div>
                  </article>
                </div>
              </>
            );
          }

          return (
            <>
        <h2>3. Nhật ký vận chuyển 7 mốc &amp; Bằng chứng Ảnh / Video / GPS</h2>
        <div className="dossier-timeline">
          {ORDER_MILESTONES.map(def => {
            const rec = journey?.milestones?.[def.key];
            const isDone = Boolean(rec?.completed);
            return (
              <article
                key={def.key}
                className={`dossier-milestone ${isDone ? 'is-done' : 'is-pending'}`}
              >
                <div className="dossier-milestone-head">
                  <div>
                    <strong>Mốc {def.stepNumber}: {def.title}</strong>
                    <p>{def.description}</p>
                  </div>
                  <span className={`dossier-status-pill ${isDone ? 'is-done' : ''}`}>
                    {isDone ? 'Đã xác nhận' : 'Chưa thực hiện'}
                  </span>
                </div>

                {isDone && rec && (
                  <div className="dossier-milestone-body">
                    <div className="dossier-meta-strip">
                      <span><LucideIcon name="clock" size={13} /> <strong>{formatDateTime(rec.completedAt)}</strong></span>
                      {rec.completedBy && <span><LucideIcon name="user" size={13} /> {rec.completedBy}</span>}
                      {rec.verifiedOtp && (
                        <span className="dossier-otp-tag">
                          <LucideIcon name="shieldCheck" size={13} /> Đồng xác nhận OTP #{rec.verifiedOtp}
                        </span>
                      )}
                      {rec.missingEvidence && (
                        <span className="dossier-warn-tag">
                          <LucideIcon name="alertTriangle" size={13} /> Thiếu ảnh/video bằng chứng
                        </span>
                      )}
                    </div>

                    {rec.note && <p className="dossier-note">Ghi chú: {rec.note}</p>}

                    {rec.gps && (
                      <div className="dossier-gps-row">
                        <span>
                          <LucideIcon name="mapPin" size={14} /> GPS:{' '}
                          <code>{rec.gps.lat.toFixed(6)}, {rec.gps.lng.toFixed(6)}</code> ·{' '}
                          <strong>🕒 {formatDateTime(rec.gps.capturedAt || rec.completedAt)}</strong> ·{' '}
                          <small>{rec.gps.label}</small>
                        </span>
                        <a
                          href={rec.gps.googleMapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="dossier-map-btn"
                        >
                          <LucideIcon name="externalLink" size={13} /> Xem trên Google Maps
                        </a>
                      </div>
                    )}

                    <DossierMediaPreview photos={rec.photos || []} videos={rec.videos || []} />
                  </div>
                )}
              </article>
            );
          })}
        </div>
            </>
          );
        })()}
      </section>
    </section>
  );
}
