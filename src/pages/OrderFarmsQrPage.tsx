import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Order, Supplier } from '../types';
import { getAllOrders, getSuppliers } from '../services/demoService';
import { LoadingSpinner } from '../components/shared/Feedback';
import { LucideIcon } from '../components/shared/LucideIcon';
import { money } from '../components/shared/useCatalog';

interface FarmOrderGroup {
  supplierId: string;
  supplierName: string;
  regionLabel: string;
  address: string;
  phone: string;
  taxCode?: string;
  items: { productName: string; quantityKg: number; lineTotalVnd: number }[];
}

export function OrderFarmsQrPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const [loading, setLoading] = useState(true);
  const [order, setOrder] = useState<Order | null>(null);
  const [farms, setFarms] = useState<FarmOrderGroup[]>([]);

  useEffect(() => {
    let mounted = true;
    const cleanTarget = (orderId || '').replace(/^#/, '').trim().toLowerCase();

    Promise.all([getAllOrders(), getSuppliers()])
      .then(([allOrders, suppliers]) => {
        if (!mounted) return;
        const found =
          allOrders.find(o => {
            const cId = (o.id || '').replace(/^#/, '').trim().toLowerCase();
            const cCode = ((o as any).orderCode || '').replace(/^#/, '').trim().toLowerCase();
            return cId === cleanTarget || cCode === cleanTarget;
          }) || null;

        setOrder(found);

        if (found) {
          const grouped = new Map<string, FarmOrderGroup>();
          for (const item of found.items) {
            const supId = item.supplierId || 'supplier-1';
            const sup: Supplier | undefined = suppliers.find(s => s.id === supId);
            const existing = grouped.get(supId);
            if (existing) {
              existing.items.push({
                productName: item.productName,
                quantityKg: item.quantityKg,
                lineTotalVnd: item.lineTotalVnd,
              });
            } else {
              grouped.set(supId, {
                supplierId: supId,
                supplierName: sup?.name || item.supplierName || 'Nhà vườn FARMGO',
                regionLabel: sup?.regionLabel || 'Gia Lai',
                address: sup?.gardenAddress || 'Gia Lai, Việt Nam',
                phone: sup?.phone || 'Đang cập nhật',
                taxCode: sup?.taxCode,
                items: [
                  {
                    productName: item.productName,
                    quantityKg: item.quantityKg,
                    lineTotalVnd: item.lineTotalVnd,
                  },
                ],
              });
            }
          }
          setFarms([...grouped.values()]);
        } else {
          // Fallback: if scanned on another device without local orders, list verified farms
          setFarms(
            suppliers.slice(0, 3).map(sup => ({
              supplierId: sup.id,
              supplierName: sup.name,
              regionLabel: sup.regionLabel || 'Gia Lai',
              address: sup.gardenAddress,
              phone: sup.phone,
              taxCode: sup.taxCode,
              items: [],
            }))
          );
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [orderId]);

  if (loading) return <LoadingSpinner />;

  return (
    <section
      style={{
        maxWidth: '1120px',
        margin: '0 auto',
        padding: '24px 20px 56px',
        fontFamily: "'Epilogue', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
      }}
    >
      <div style={{ marginBottom: '16px', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
        <Link to="/customer/orders" className="btn-secondary">
          ← Quay lại đơn hàng
        </Link>
        <Link to="/customer" className="btn-secondary">
          Về chợ nông sản
        </Link>
      </div>

      <header
        style={{
          background: '#2e5b44',
          color: '#ffffff',
          borderRadius: '16px',
          padding: '22px 24px',
          marginBottom: '20px',
        }}
      >
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            fontSize: '0.76rem',
            fontWeight: 700,
            padding: '4px 10px',
            borderRadius: '999px',
            background: 'rgba(255,255,255,0.18)',
            marginBottom: '8px',
          }}
        >
          <LucideIcon name="qrCode" size={14} /> TRUY XUẤT NGUỒN GỐC NHÀ VƯỜN THEO ĐƠN HÀNG
        </span>
        <h1 style={{ margin: '0 0 6px', fontSize: '1.5rem', color: '#ffffff' }}>
          Danh sách Nhà vườn cung ứng cho đơn #{(order?.id || orderId || '').replace(/^#/, '')}
        </h1>
        <p style={{ margin: 0, color: 'rgba(255,255,255,0.9)', fontSize: '0.9rem' }}>
          Nhấn vào từng nhà vườn bên dưới để xem đầy đủ hồ sơ vùng trồng, chứng nhận an toàn, sản phẩm và thông tin liên hệ.
        </p>
      </header>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: '16px',
        }}
      >
        {farms.map(farm => (
          <article
            key={farm.supplierId}
            style={{
              background: '#ffffff',
              border: '1px solid #ded7cb',
              borderRadius: '14px',
              padding: '20px',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
              height: '100%',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.12rem', color: '#22261f' }}>
                  {farm.supplierName}
                </h2>
                <span style={{ fontSize: '0.82rem', color: '#2e5b44', fontWeight: 600 }}>
                  <LucideIcon name="mapPin" size={13} /> {farm.regionLabel}
                </span>
              </div>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  background: '#dcfce7',
                  color: '#166534',
                  padding: '3px 9px',
                  borderRadius: '999px',
                  whiteSpace: 'nowrap',
                }}
              >
                Đã xác thực
              </span>
            </div>

            <div style={{ fontSize: '0.85rem', color: '#4b5563', display: 'grid', gap: '4px' }}>
              <div><strong>Địa chỉ vườn:</strong> {farm.address}</div>
              <div><strong>Liên hệ:</strong> {farm.phone}</div>
              {farm.taxCode && <div><strong>MST / Mã số:</strong> {farm.taxCode}</div>}
            </div>

            {farm.items.length > 0 && (
              <div
                style={{
                  background: '#faf8f4',
                  border: '1px solid #ece6db',
                  borderRadius: '10px',
                  padding: '10px 12px',
                }}
              >
                <strong style={{ fontSize: '0.8rem', color: '#2e5b44', display: 'block', marginBottom: '6px' }}>
                  Sản phẩm trong đơn hàng này ({farm.items.length} mặt hàng):
                </strong>
                <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.84rem', color: '#22261f', display: 'grid', gap: '4px' }}>
                  {farm.items.map((it, idx) => (
                    <li key={idx}>
                      <strong>{it.productName}</strong> — {it.quantityKg.toLocaleString('vi-VN')} kg ({money(it.lineTotalVnd)})
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <Link
              to={`/farm/${farm.supplierId}`}
              className="btn-primary"
              style={{ width: '100%', marginTop: 'auto' }}
            >
              <LucideIcon name="leaf" size={15} /> Xem chi tiết Hồ sơ Nhà vườn ➔
            </Link>
          </article>
        ))}
      </div>
    </section>
  );
}
