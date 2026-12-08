import { useEffect, useState } from 'react';
import {
  getAllOrders,
  getCustomerOrders,
  getCustomers,
  getDemoSession,
  subscribeDemoData,
} from '../services/demoService';
import { getActiveUserForRole } from '../services/authService';
import {
  getOrderJourney,
  isOrderArchived,
  subscribeOrderJourneys,
  syncAllJourneysFromBackend,
} from '../services/orderJourneyService';
import { OrderHistoryList, type HistoryOrderRow } from '../components/shared/OrderHistoryList';
import { ErrorMessage, LoadingSpinner } from '../components/shared/Feedback';

export function RoleOrderHistoryPage({ role }: { role: 'BUYER' | 'SUPPLIER' | 'ADMIN' }) {
  const [rows, setRows] = useState<HistoryOrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadHistory = async () => {
    try {
      setError('');
      await syncAllJourneysFromBackend();
      const [session, customers] = await Promise.all([getDemoSession(), getCustomers()]);

      if (role === 'BUYER') {
        const activeBuyer = getActiveUserForRole('BUYER');
        const customerId = activeBuyer?.id || session.activeCustomerId || 'customer-1';
        const orders = await getCustomerOrders(customerId);
        const archived = orders.filter(o => isOrderArchived(o.id, o.status));
        setRows(
          archived.map(order => {
            const j = getOrderJourney(order.id, order.status, order.placedAt);
            const isCancelled = j.cancelledByTimeout || String(order.status).toUpperCase() === 'CANCELLED';
            const supNames = [...new Set(order.items.map(i => i.supplierName).filter(Boolean))];
            return {
              orderId: order.id,
              status: isCancelled ? 'CANCELLED' : 'DELIVERED',
              placedAt: order.placedAt,
              completedAt: j.cancelledAt || j.milestones.DELIVERED?.completedAt || order.deliveredAt || order.placedAt,
              partySummary: `Nhà vườn: ${supNames.join(', ') || 'Nhà Vườn Chú Sáu'}${j.carrierName ? ` · ĐVVC: ${j.carrierName}` : ''}`,
              itemsSummary: order.items.map(i => `${i.quantityKg}kg ${i.productName}`).join(', '),
              totalVnd: order.totalVnd,
            };
          })
        );
      } else {
        const allOrders = await getAllOrders();
        const archived = allOrders.filter(o => isOrderArchived(o.id, o.status));
        setRows(
          archived.map(order => {
            const j = getOrderJourney(order.id, order.status, order.placedAt);
            const buyer = customers.find(c => c.id === order.customerId)?.businessName || 'Khách hàng F&B';
            const isCancelled = j.cancelledByTimeout || String(order.status).toUpperCase() === 'CANCELLED';
            return {
              orderId: order.id,
              status: isCancelled ? 'CANCELLED' : 'DELIVERED',
              placedAt: order.placedAt,
              completedAt: j.cancelledAt || j.milestones.DELIVERED?.completedAt || order.deliveredAt || order.placedAt,
              partySummary: `Người mua: ${buyer}${j.carrierName ? ` · ĐVVC: ${j.carrierName}` : ''}${j.assignedDriverName ? ` · Tài xế: ${j.assignedDriverName}` : ''}`,
              itemsSummary: order.items.map(i => `${i.quantityKg}kg ${i.productName}`).join(', '),
              totalVnd: order.totalVnd,
            };
          })
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được lịch sử đơn hàng.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadHistory();
    const unsubJourney = subscribeOrderJourneys(() => void loadHistory());
    const unsubDemo = subscribeDemoData(() => void loadHistory());
    return () => {
      unsubJourney();
      unsubDemo();
    };
  }, [role]);

  if (loading) return <LoadingSpinner />;

  const titles = {
    BUYER: 'Lịch sử đơn hàng của bạn',
    SUPPLIER: 'Lịch sử đơn hàng Nhà vườn',
    ADMIN: 'Lịch sử đơn hàng toàn hệ thống',
  };

  return (
    <div style={{ padding: role === 'BUYER' ? '16px 0 32px' : 0 }}>
      {error && <ErrorMessage message={error} onRetry={() => void loadHistory()} />}
      <OrderHistoryList
        rows={rows}
        title={titles[role]}
        emptyMessage="Chưa có đơn hàng nào đã hoàn thành hoặc đã hủy."
      />
    </div>
  );
}
