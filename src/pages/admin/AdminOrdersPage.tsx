import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import type { Order, OrderStatus, Shipment } from '../../types';
import {
  getAllOrders,
  getCustomers,
  getShipments,
  advanceOrderStatus,
  subscribeDemoData,
} from '../../services/demoService';
import { getOrderJourney, isOrderArchived, subscribeOrderJourneys, syncAllJourneysFromBackend } from '../../services/orderJourneyService';
import { OrderHistoryList, type HistoryOrderRow } from '../../components/shared/OrderHistoryList';
import { StatusBadge } from '../../components/shared/StatusBadge';
import { LoadingSpinner, ErrorMessage } from '../../components/shared/Feedback';
import { EmptyState } from '../../components/shared/EmptyState';
import { HubProductThumbnail } from '../../components/shared/HubProductPhotos';
import { LucideIcon } from '../../components/shared/LucideIcon';

export function AdminOrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<{ id: string; businessName: string }[]>([]);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [adminTab, setAdminTab] = useState<'active' | 'history'>('active');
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
      setOrders(ordList);
      setShipments(shipList);
      setCustomers(custList);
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
  const archivedOrders = orders.filter(o => isOrderArchived(o.id, o.status));
  const historyRows: HistoryOrderRow[] = archivedOrders.map(order => {
    const j = getOrderJourney(order.id, order.status, order.placedAt);
    const buyerName = customers.find(c => c.id === order.customerId)?.businessName || order.customerId;
    const isCancelled = j.cancelledByTimeout || String(order.status).toUpperCase() === 'CANCELLED';
    return {
      orderId: order.id,
      status: isCancelled ? 'CANCELLED' : 'DELIVERED',
      placedAt: order.placedAt,
      completedAt: j.cancelledAt || j.milestones.DELIVERED?.completedAt || order.deliveredAt || order.placedAt,
      partySummary: `Người mua: ${buyerName}${j.carrierName ? ` · ĐVVC: ${j.carrierName}` : ''}${j.assignedDriverName ? ` · Tài xế: ${j.assignedDriverName}` : ''}`,
      itemsSummary: order.items.map(i => `${i.quantityKg}kg ${i.productName}`).join(', '),
      totalVnd: order.totalVnd,
    };
  });

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h1 style={{ margin: '0 0 4px 0', fontSize: '1.25rem' }}>Quản Lý Đơn Hàng Toàn Hệ Thống</h1>
          <span style={{ fontSize: '0.85rem', color: '#64748b' }}>
            Đang xử lý: <strong>{activeOrders.length} đơn</strong> · Lịch sử hoàn tất/hủy: <strong>{archivedOrders.length} đơn</strong>
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={adminTab === 'active' ? 'btn-primary' : 'btn-secondary'}
            onClick={() => setAdminTab('active')}
          >
            Đơn đang xử lý ({activeOrders.length})
          </button>
          <button
            type="button"
            className={adminTab === 'history' ? 'btn-primary' : 'btn-secondary'}
            onClick={() => setAdminTab('history')}
          >
            <LucideIcon name="clipboardList" size={14} /> Lịch sử đơn hàng ({archivedOrders.length})
          </button>
        </div>
      </div>

      {loading && <LoadingSpinner />}
      {error && <ErrorMessage message={error} onRetry={loadData} />}
      {actionMsg && (
        <div style={{ background: '#dcfce7', border: '1px solid #86efac', color: '#166534', padding: '10px 16px', borderRadius: '8px', marginBottom: 16, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <LucideIcon name="checkCircle" size={16} /> {actionMsg}
        </div>
      )}

      {!loading && !error && adminTab === 'history' && (
        <OrderHistoryList
          rows={historyRows}
          title="Lịch sử đơn hàng toàn hệ thống"
          emptyMessage="Chưa có đơn hàng nào đã hoàn thành hoặc đã hủy."
        />
      )}

      {!loading && !error && adminTab === 'active' && activeOrders.length === 0 && (
        <EmptyState
          icon="package"
          title="Không có đơn hàng nào đang xử lý"
          description="Các đơn hàng đã hoàn thành hoặc đã hủy được chuyển tự động sang mục Lịch sử đơn hàng."
        />
      )}

      {!loading && !error && adminTab === 'active' && activeOrders.length > 0 && (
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
