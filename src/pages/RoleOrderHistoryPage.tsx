import { useEffect, useState } from 'react';
import {
  getAllOrders,
  getCustomerOrders,
  getCustomers,
  getDemoSession,
  subscribeDemoData,
} from '../services/demoService';
import { getActiveUserForRole } from '../services/authService';
import { getPreorderMarket } from '../services/preorderService';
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
      const [session, customers, preorderMarket] = await Promise.all([
        getDemoSession(),
        getCustomers(),
        getPreorderMarket(role === 'BUYER' ? 'buyer' : 'seller').catch(() => null),
      ]);
      const lotById = new Map((preorderMarket?.lots ?? []).map(l => [l.id, l]));
      const cancelledPreorderRows: HistoryOrderRow[] = (preorderMarket?.orders ?? [])
        .filter(po => po.status === 'CANCELLED')
        .map(po => {
          const lot = lotById.get(po.lotId);
          const buyerName = customers.find(c => c.id === po.customerId)?.businessName || po.customerName || 'Khách hàng F&B';
          const reasonSuffix = po.cancelReason ? ` · Lý do: ${po.cancelReason}` : '';
          return {
            orderId: po.id,
            status: 'CANCELLED' as const,
            placedAt: po.depositedAt || po.cancelledAt,
            completedAt: po.cancelledAt || po.depositedAt,
            partySummary:
              role === 'BUYER'
                ? `Đặt trước · Nhà vườn: ${lot?.supplierName || 'Nhà Vườn Chú Sáu'}${reasonSuffix} · Đã hoàn 100% cọc`
                : `Đặt trước · Người mua: ${buyerName}${reasonSuffix} · Đã hoàn 100% cọc`,
            itemsSummary: `${po.quantityKg}kg ${lot?.productName || po.lotId} (Lô ${po.lotId})`,
            totalVnd: po.totalVnd,
          };
        });

      if (role === 'BUYER') {
        const activeBuyer = getActiveUserForRole('BUYER');
        const customerId = activeBuyer?.id || session.activeCustomerId || 'customer-1';
        const orders = await getCustomerOrders(customerId);
        const archived = orders.filter(o => isOrderArchived(o.id, o.status));
        const regularRows: HistoryOrderRow[] = archived.map(order => {
          const j = getOrderJourney(order.id, order.status, order.placedAt);
          const isCancelled = j.cancelledByTimeout || String(order.status).toUpperCase() === 'CANCELLED';
          const reason = order.cancelReason || j.cancelReason;
          const supNames = [...new Set(order.items.map(i => i.supplierName).filter(Boolean))];
          return {
            orderId: order.id,
            status: isCancelled ? 'CANCELLED' : 'DELIVERED',
            placedAt: order.placedAt,
            completedAt: order.cancelledAt || j.cancelledAt || j.milestones.DELIVERED?.completedAt || order.deliveredAt || order.placedAt,
            partySummary: `Nhà vườn: ${supNames.join(', ') || 'Nhà Vườn Chú Sáu'}${j.carrierName ? ` · ĐVVC: ${j.carrierName}` : ''}${isCancelled && reason ? ` · Lý do: ${reason}` : ''}`,
            itemsSummary: order.items.map(i => `${i.quantityKg}kg ${i.productName}`).join(', '),
            totalVnd: order.totalVnd,
          };
        });
        const seen = new Set(regularRows.map(r => r.orderId));
        setRows([...regularRows, ...cancelledPreorderRows.filter(r => !seen.has(r.orderId))]);
      } else {
        const allOrders = await getAllOrders();
        const archived = allOrders.filter(o => isOrderArchived(o.id, o.status));
        const regularRows: HistoryOrderRow[] = archived.map(order => {
          const j = getOrderJourney(order.id, order.status, order.placedAt);
          const buyer = customers.find(c => c.id === order.customerId)?.businessName || 'Khách hàng F&B';
          const isCancelled = j.cancelledByTimeout || String(order.status).toUpperCase() === 'CANCELLED';
          const reason = order.cancelReason || j.cancelReason;
          return {
            orderId: order.id,
            status: isCancelled ? 'CANCELLED' : 'DELIVERED',
            placedAt: order.placedAt,
            completedAt: order.cancelledAt || j.cancelledAt || j.milestones.DELIVERED?.completedAt || order.deliveredAt || order.placedAt,
            partySummary: `Người mua: ${buyer}${j.carrierName ? ` · ĐVVC: ${j.carrierName}` : ''}${j.assignedDriverName ? ` · Tài xế: ${j.assignedDriverName}` : ''}${isCancelled && reason ? ` · Lý do: ${reason}` : ''}`,
            itemsSummary: order.items.map(i => `${i.quantityKg}kg ${i.productName}`).join(', '),
            totalVnd: order.totalVnd,
          };
        });
        const seen = new Set(regularRows.map(r => r.orderId));
        setRows([...regularRows, ...cancelledPreorderRows.filter(r => !seen.has(r.orderId))]);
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
