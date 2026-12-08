import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import type { Order, OrderStatus, Shipment } from '../../types';
import {
  getAllOrders,
  getShipments,
  advanceOrderStatus,
  subscribeDemoData,
} from '../../services/demoService';
import { isOrderArchived, subscribeOrderJourneys, syncAllJourneysFromBackend } from '../../services/orderJourneyService';
import { StatusBadge } from '../../components/shared/StatusBadge';
import { LoadingSpinner, ErrorMessage } from '../../components/shared/Feedback';
import { EmptyState } from '../../components/shared/EmptyState';
import { HubProductThumbnail } from '../../components/shared/HubProductPhotos';
import { LucideIcon } from '../../components/shared/LucideIcon';

export function AdminOrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [journeyRev, setJourneyRev] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const loadData = async () => {
    try {
      setLoading(true);
      setError(null);
      const [ordList, shipList] = await Promise.all([
        getAllOrders(),
        getShipments(),
      ]);
      setOrders(ordList);
      setShipments(shipList);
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
        <div className="card">
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Mã đơn</th>
                  <th>Khách hàng</th>
                  <th>Mặt hàng</th>
                  <th>Tổng tiền</th>
                  <th>Trạng thái</th>
                  <th>Thao tác Admin</th>
                </tr>
              </thead>
              <tbody>
                {activeOrders.map((order) => {
                  const assignedShipment = shipments.find((s) => s.orderIds.includes(order.id));

                  return (
                    <tr key={order.id}>
                      <td><strong>#{order.id}</strong></td>
                      <td>
                        <div><strong>{order.customerId}</strong></div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Đ/c: {order.deliveryAddressId}</div>
                      </td>
                      <td>
                        {order.items.map((i) => (
                          <div key={i.productId} className="hub-product-line" style={{ fontSize: '0.85rem' }}>
                            <HubProductThumbnail id={i.productId} name={i.productName} />
                            <span>{i.productName} × <strong>{i.quantityKg}kg</strong></span>
                          </div>
                        ))}
                      </td>
                      <td>
                        <strong>{order.totalVnd.toLocaleString('vi-VN')} đ</strong>
                      </td>
                      <td>
                        <StatusBadge status={order.status} />
                        {assignedShipment && (
                          <div style={{ fontSize: '0.75rem', color: '#0369a1', marginTop: 4, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <LucideIcon name="truck" size={13} /> Tuyến: {assignedShipment.routeLabel}
                          </div>
                        )}
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <Link
                            to={`/order-dossier/${encodeURIComponent(order.id)}`}
                            className="btn-secondary"
                            style={{ padding: '4px 10px', minHeight: '34px', fontSize: '0.8rem' }}
                          >
                            <LucideIcon name="clipboardList" size={13} /> Hồ sơ
                          </Link>
                          {assignedShipment ? (
                            <span style={{ fontSize: '0.75rem', color: '#64748b', display: 'inline-flex', alignItems: 'center', gap: '4px' }} title="Đơn đã gán chuyến; chuyển trạng thái qua màn hình Điều phối chuyến">
                              <LucideIcon name="lock" size={12} /> Khóa chuyển lẻ (Theo chuyến)
                            </span>
                          ) : order.status === 'SUPPLIER_CONFIRMED' ? (
                            <button
                              type="button"
                              className="btn-primary"
                              style={{ padding: '4px 8px', minHeight: '34px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                              onClick={() => handleAdvanceStatus(order.id, 'AT_HUB')}
                            >
                              <LucideIcon name="inbox" size={13} /> Xác nhận Nhập Hub
                            </button>
                          ) : order.status === 'PLACED' ? (
                            <span style={{ fontSize: '0.75rem', color: '#f59e0b' }}>
                              Chờ ĐVVC tiếp nhận
                            </span>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
