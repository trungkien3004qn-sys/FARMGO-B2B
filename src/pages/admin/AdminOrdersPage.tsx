import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import type { Customer, DeliveryAddress, Order, OrderStatus, Shipment } from '../../types';
import {
  getAllOrders,
  getCustomers,
  getDeliveryAddresses,
  getShipments,
  advanceOrderStatus,
  subscribeDemoData,
} from '../../services/demoService';
import { isOrderArchived, subscribeOrderJourneys, syncAllJourneysFromBackend } from '../../services/orderJourneyService';
import { StatusBadge } from '../../components/shared/StatusBadge';
import { OrderJourneyTracker } from '../../components/shared/OrderJourneyTracker';
import { LoadingSpinner, ErrorMessage } from '../../components/shared/Feedback';
import { EmptyState } from '../../components/shared/EmptyState';
import { LucideIcon } from '../../components/shared/LucideIcon';
import { CANONICAL_ACCOUNTS } from '../../constants/canonicalAccounts';

export function AdminOrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [addresses, setAddresses] = useState<DeliveryAddress[]>([]);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [journeyRev, setJourneyRev] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const loadData = async () => {
    try {
      setLoading(true);
      setError(null);
      const [ordList, shipList, custList] = await Promise.all([
        getAllOrders(),
        getShipments(),
        getCustomers(),
      ]);
      const addrLists = await Promise.all(custList.map(c => getDeliveryAddresses(c.id)));
      setOrders(ordList);
      setShipments(shipList);
      setCustomers(custList);
      setAddresses(addrLists.flat());
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi tải danh sách đơn hàng.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    void syncAllJourneysFromBackend();
    const unsubJourney = subscribeOrderJourneys(() => setJourneyRev(r => r + 1));
    const unsub = subscribeDemoData((event) => {
      if (event.type === 'DATA_CHANGED' || event.type === 'RESET') {
        loadData();
      }
    });
    return () => {
      unsub();
      unsubJourney();
    };
  }, []);

  const handleAdvanceStatus = async (orderId: string, nextStatus: OrderStatus) => {
    try {
      setError(null);
      await advanceOrderStatus(orderId, nextStatus);
      setActionMsg(`Đã chuyển trạng thái đơn #${orderId} sang ${nextStatus}`);
      setTimeout(() => setActionMsg(null), 3000);
      await loadData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Chuyển trạng thái thất bại.';
      setError(msg);
    }
  };

  void journeyRev;
  const activeOrders = orders.filter(o => !isOrderArchived(o.id, o.status));

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h1 style={{ margin: '0 0 4px 0', fontSize: '1.25rem' }}>Quản Lý Đơn Hàng Đang Xử Lý</h1>
          <span style={{ fontSize: '0.85rem', color: '#64748b' }}>
            Đang xử lý: <strong>{activeOrders.length} đơn</strong> (Đơn hoàn thành/đã hủy xem tại mục Lịch sử đơn hàng)
          </span>
        </div>
      </div>

      {loading && <LoadingSpinner />}
      {error && <ErrorMessage message={error} onRetry={loadData} />}
      {actionMsg && (
        <div style={{ background: '#dcfce7', border: '1px solid #86efac', color: '#166534', padding: '10px 16px', borderRadius: '8px', marginBottom: 16, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <LucideIcon name="checkCircle" size={16} /> {actionMsg}
        </div>
      )}

      {!loading && !error && activeOrders.length === 0 && (
        <EmptyState
          icon="package"
          title="Không có đơn hàng nào đang xử lý"
          description="Các đơn hàng đã hoàn thành hoặc đã hủy được chuyển tự động sang mục Lịch sử đơn hàng."
        />
      )}

      {!loading && !error && activeOrders.length > 0 && (
        <div className="fg-ol-list">
          {activeOrders.map(order => {
            const assignedShipment = shipments.find(s => s.orderIds.includes(order.id));
            const customer = customers.find(c => c.id === order.customerId);
            const addr = addresses.find(a => a.id === order.deliveryAddressId || a.customerId === order.customerId);
            const customerName = customer?.businessName || CANONICAL_ACCOUNTS.BUYER.name;
            const customerAddress = addr?.address || CANONICAL_ACCOUNTS.BUYER.address;
            const totalKg = order.items.reduce((sum, i) => sum + i.quantityKg, 0);
            const firstItem = order.items[0];
            const extraCount = Math.max(0, order.items.length - 1);
            const isOpen = expandedOrderId === order.id;
            const placedDate = order.placedAt
              ? new Date(order.placedAt).toLocaleDateString('vi-VN')
              : '—';

            return (
              <article
                key={order.id}
                className={`fg-ol-item ${isOpen ? 'is-open' : ''}`}
              >
                <button
                  type="button"
                  className="fg-ol-summary"
                  aria-expanded={isOpen}
                  onClick={() => setExpandedOrderId(prev => (prev === order.id ? null : order.id))}
                >
                  <div className="fg-ol-main">
                    <div className="fg-ol-top">
                      <span className="fg-ol-id">#{order.id}</span>
                      <StatusBadge status={order.status} />
                    </div>
                    <div className="fg-ol-meta">
                      <span className="fg-ol-product">
                        {totalKg.toLocaleString('vi-VN')} kg {firstItem?.productName || 'Nông sản'}
                        {extraCount > 0 ? ` (+${extraCount} món)` : ''}
                      </span>
                      <span className="fg-ol-sep">·</span>
                      <span>{customerName}</span>
                    </div>
                  </div>
                  <div className="fg-ol-right">
                    <div className="fg-ol-price-col">
                      <span className="fg-ol-price">{order.totalVnd.toLocaleString('vi-VN')}đ</span>
                      <span className="fg-ol-date">{placedDate}</span>
                    </div>
                    <span className="fg-ol-chevron" aria-hidden="true">
                      <LucideIcon name="chevronDown" size={16} />
                    </span>
                  </div>
                </button>

                {isOpen && (
                  <div className="fg-ol-body">
                    <div className="fg-ol-detail-grid">
                      <section>
                        <h3>Người mua</h3>
                        <p><b>{customerName}</b></p>
                        <p>{customerAddress}</p>
                      </section>
                      <section>
                        <h3>Mặt hàng ({order.items.length} món)</h3>
                        <ul>
                          {order.items.map(i => (
                            <li key={i.productId || i.productName}>
                              <b>{i.productName}</b>
                              <span>{i.quantityKg.toLocaleString('vi-VN')} kg · {i.lineTotalVnd.toLocaleString('vi-VN')}đ</span>
                            </li>
                          ))}
                        </ul>
                      </section>
                      <section>
                        <h3>Điều phối &amp; Tuyến</h3>
                        {assignedShipment ? (
                          <p>
                            <LucideIcon name="truck" size={13} /> <b>{assignedShipment.routeLabel}</b>
                          </p>
                        ) : (
                          <p>{order.status === 'PLACED' ? 'Chờ Nhà vườn & ĐVVC tiếp nhận' : 'Đang điều phối vận chuyển'}</p>
                        )}
                      </section>
                    </div>

                    <div className="fg-ol-actions">
                      <span className="fg-ol-actions-meta">Mã đơn: <b>#{order.id}</b></span>
                      <div className="fg-ol-actions-btns">
                        <Link
                          to={`/order-dossier/${encodeURIComponent(order.id)}`}
                          className="btn-secondary"
                        >
                          <LucideIcon name="clipboardList" size={13} /> Hồ sơ đơn
                        </Link>
                        {!assignedShipment && order.status === 'SUPPLIER_CONFIRMED' && (
                          <button
                            type="button"
                            className="btn-primary"
                            onClick={() => void handleAdvanceStatus(order.id, 'AT_HUB')}
                          >
                            <LucideIcon name="inbox" size={13} /> Xác nhận Nhập Hub
                          </button>
                        )}
                      </div>
                    </div>

                    <OrderJourneyTracker
                      orderId={order.id}
                      role="ADMIN"
                      actorName={CANONICAL_ACCOUNTS.ADMIN.name}
                      orderStatus={order.status}
                      placedAt={order.placedAt}
                      cancelReason={order.cancelReason}
                      cancelledAt={order.cancelledAt}
                      compact
                      onOrderUpdated={() => void loadData()}
                    />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
