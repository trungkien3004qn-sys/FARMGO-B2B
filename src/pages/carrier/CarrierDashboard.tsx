import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Customer, DeliveryAddress, Order, Supplier } from '../../types';
import type { PortalSession } from '../../types/portalSession';
import {
  getAllOrders,
  getCustomers,
  getDeliveryAddresses,
  getSuppliers,
  subscribeDemoData,
} from '../../services/demoService';
import { getActiveUserForRole } from '../../services/authService';
import {
  DISPATCHABLE_DRIVERS,
  carrierAcceptAndAssignDriver,
  getOrderJourney,
  getRemainingCarrierWaitMs,
  isCarrierWaitExpired,
  isOrderArchived,
  subscribeOrderJourneys,
  syncAllJourneysFromBackend,
} from '../../services/orderJourneyService';
import { ErrorMessage, LoadingSpinner } from '../../components/shared/Feedback';
import { LucideIcon } from '../../components/shared/LucideIcon';
import { OrderJourneyTracker } from '../../components/shared/OrderJourneyTracker';
import { OrderHistoryList, type HistoryOrderRow } from '../../components/shared/OrderHistoryList';
import './carrier-dashboard.css';

type CarrierTab = 'pending' | 'dispatched' | 'history' | 'drivers';

const formatVnd = (n: number) => `${Math.round(n).toLocaleString('vi-VN')}đ`;

const formatCountdown = (ms: number) => {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

export function CarrierDashboard({
  session,
  onSignOut,
}: {
  session: PortalSession;
  onSignOut: () => void;
}) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [addresses, setAddresses] = useState<DeliveryAddress[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [activeTab, setActiveTab] = useState<CarrierTab>('pending');
  const [driverSelections, setDriverSelections] = useState<Record<string, string>>({});
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [journeyTick, setJourneyTick] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const activeCarrier = getActiveUserForRole('CARRIER');
  const carrierId = activeCarrier?.id || 'carrier-1';
  const carrierName = activeCarrier?.name || session.displayName || 'GHN Nông Sản Express';
  const carrierAddress =
    activeCarrier?.address || '212 Trần Thị Kỷ, Phường 10, Quận 10, TP.HCM';

  const showToast = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(prev => (prev === msg ? '' : prev)), 4500);
  };

  const loadData = async () => {
    try {
      setError('');
      const [allOrders, allCustomers, allSuppliers] = await Promise.all([
        getAllOrders(),
        getCustomers(),
        getSuppliers(),
      ]);
      const addrLists = await Promise.all(
        allCustomers.map(c => getDeliveryAddresses(c.id))
      );
      setOrders(allOrders);
      setCustomers(allCustomers);
      setAddresses(addrLists.flat());
      setSuppliers(allSuppliers);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được dữ liệu đơn hàng.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    void syncAllJourneysFromBackend();
    const unsubDemo = subscribeDemoData(() => void loadData());
    const unsubJourney = subscribeOrderJourneys(() => setJourneyTick(t => t + 1));
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      unsubDemo();
      unsubJourney();
      window.clearInterval(timer);
    };
  }, []);

  const enrichedOrders = useMemo(() => {
    return orders.map(order => {
      const journey = getOrderJourney(order.id, order.status, order.placedAt);
      const customer = customers.find(c => c.id === order.customerId);
      const address = addresses.find(a => a.id === order.deliveryAddressId);
      const supplierNames = [
        ...new Set(
          order.items.map(
            it =>
              it.supplierName ||
              suppliers.find(s => s.id === it.supplierId)?.name ||
              'Nhà vườn Gia Lai'
          )
        ),
      ];
      const totalKg = order.items.reduce((sum, it) => sum + it.quantityKg, 0);
      return {
        order,
        journey,
        customer,
        address,
        supplierNames,
        totalKg,
        isDispatched: Boolean(journey.milestones.CARRIER_DISPATCHED?.completed),
        isExpired: isCarrierWaitExpired(journey, nowMs),
        remainingMs: getRemainingCarrierWaitMs(journey, nowMs),
      };
    });
  }, [orders, customers, addresses, suppliers, journeyTick, nowMs]);

  const pendingOrders = enrichedOrders.filter(
    item =>
      Boolean(item.journey.milestones.SELLER_PACKING?.completed) &&
      !item.isDispatched &&
      !isOrderArchived(item.order.id, item.order.status)
  );
  // Mỗi ĐVVC chỉ thấy các đơn ĐANG VẬN HÀNH do CHÍNH MÌNH tiếp nhận (đơn hoàn thành/hủy tự chuyển sang Lịch sử)
  const dispatchedOrders = enrichedOrders.filter(
    item =>
      item.isDispatched &&
      !isOrderArchived(item.order.id, item.order.status) &&
      (item.journey.carrierId === carrierId || item.journey.carrierName === carrierName)
  );
  const historyOrders = enrichedOrders.filter(
    item =>
      isOrderArchived(item.order.id, item.order.status) &&
      (!item.isDispatched ||
        item.journey.carrierId === carrierId ||
        item.journey.carrierName === carrierName)
  );
  const historyRows: HistoryOrderRow[] = historyOrders.map(item => {
    const isCancelled =
      item.journey.cancelledByTimeout || String(item.order.status).toUpperCase() === 'CANCELLED';
    return {
      orderId: item.order.id,
      status: isCancelled ? 'CANCELLED' : 'DELIVERED',
      placedAt: item.order.placedAt,
      completedAt:
        item.journey.cancelledAt ||
        item.journey.milestones.DELIVERED?.completedAt ||
        item.order.deliveredAt ||
        item.order.placedAt,
      partySummary: `Mua: ${item.customer?.businessName || 'Khách hàng F&B'} · Vườn: ${item.supplierNames.join(', ')}${item.journey.assignedDriverName ? ` · Tài xế: ${item.journey.assignedDriverName}` : ''}`,
      itemsSummary: item.order.items.map(i => `${i.quantityKg}kg ${i.productName}`).join(', '),
      totalVnd: item.order.totalVnd,
    };
  });

  const handleDispatch = (orderId: string) => {
    const driverId = driverSelections[orderId] || DISPATCHABLE_DRIVERS[0].id;
    const driver =
      DISPATCHABLE_DRIVERS.find(d => d.id === driverId) || DISPATCHABLE_DRIVERS[0];
    try {
      carrierAcceptAndAssignDriver(orderId, {
        carrierId,
        carrierName,
        driverId: driver.id,
      });
      setJourneyTick(t => t + 1);
      showToast(
        `Đã tiếp nhận đơn #${orderId} & điều phối ${driver.name}. Đơn đã được gửi sang Cổng Nhà vườn!`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tiếp nhận đơn.');
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="carrier-shell">
      <header className="carrier-topbar">
        <div className="carrier-topbar-inner">
          <div className="carrier-brand">
            <span className="carrier-brand-icon">
              <LucideIcon name="truck" size={20} color="#ffffff" />
            </span>
            <div>
              <h1>{carrierName}</h1>
              <p>Cổng Đơn Vị Vận Chuyển (Điều phối đơn &amp; Phân công tài xế) · {carrierAddress}</p>
            </div>
          </div>

          <div className="carrier-topbar-actions">
            <Link to="/order-history" className="btn-secondary">
              <LucideIcon name="clipboardList" size={14} /> Lịch sử Hồ sơ
            </Link>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => void loadData()}
            >
              <LucideIcon name="refreshCw" size={14} /> Làm mới
            </button>
            <Link to="/login" className="btn-secondary">
              Đổi vai trò
            </Link>
            <button type="button" className="btn-primary" onClick={onSignOut}>
              Đăng xuất
            </button>
          </div>
        </div>
      </header>

      <main className="carrier-main">
        {error && <ErrorMessage message={error} />}
        {notice && (
          <div className="carrier-toast" role="status">
            <LucideIcon name="checkCircle" size={16} />
            <span>{notice}</span>
          </div>
        )}

        {/* KPI Cards */}
        <section className="carrier-kpi-grid">
          <article className="carrier-kpi-card is-amber">
            <span>Đơn chờ tiếp nhận (30 phút)</span>
            <strong>{pendingOrders.length}</strong>
            <small>Chỉ gửi sang Nhà vườn sau khi ĐVVC nhận</small>
          </article>
          <article className="carrier-kpi-card is-green">
            <span>Đơn đã điều phối tài xế</span>
            <strong>{dispatchedOrders.length}</strong>
            <small>Đang đồng bộ 7 mốc với Nhà vườn &amp; Tài xế</small>
          </article>
          <article className="carrier-kpi-card is-blue">
            <span>Đội ngũ tài xế sẵn sàng</span>
            <strong>{DISPATCHABLE_DRIVERS.length}</strong>
            <small>Xe tải lạnh &amp; xe tải nội thành</small>
          </article>
        </section>

        {/* Tabs */}
        <nav className="carrier-tabs" aria-label="Điều hướng cổng đơn vị vận chuyển">
          <button
            type="button"
            className={`carrier-tab ${activeTab === 'pending' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('pending')}
          >
            <LucideIcon name="clock" size={15} /> Đơn chờ tiếp nhận ({pendingOrders.length})
          </button>
          <button
            type="button"
            className={`carrier-tab ${activeTab === 'dispatched' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('dispatched')}
          >
            <LucideIcon name="truck" size={15} /> Đơn đã điều phối &amp; Theo dõi 7 mốc ({dispatchedOrders.length})
          </button>
          <button
            type="button"
            className={`carrier-tab ${activeTab === 'history' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('history')}
          >
            <LucideIcon name="clipboardList" size={15} /> Lịch sử đơn hàng ({historyOrders.length})
          </button>
          <button
            type="button"
            className={`carrier-tab ${activeTab === 'drivers' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('drivers')}
          >
            <LucideIcon name="user" size={15} /> Đội ngũ Tài xế ({DISPATCHABLE_DRIVERS.length})
          </button>
        </nav>

        {/* TAB 1: PENDING ORDERS WAITING FOR CARRIER */}
        {activeTab === 'pending' && (
          <section className="carrier-section">
            <div className="carrier-section-head">
              <div>
                <h2>Đơn hàng mới đang chờ Đơn vị vận chuyển tiếp nhận</h2>
                <p>
                  Chọn tài xế phù hợp và bấm <strong>Nhận đơn &amp; Điều phối</strong>. Ngay sau đó,
                  đơn hàng sẽ được gửi sang <strong>Cổng Nhà vườn</strong> để bắt đầu đóng gói.
                </p>
              </div>
            </div>

            {pendingOrders.length === 0 ? (
              <div className="carrier-empty">
                <LucideIcon name="checkCircle" size={32} color="#2e5b44" />
                <h3>Hiện không có đơn nào đang chờ tiếp nhận</h3>
                <p>
                  Khi Người mua F&amp;B đặt đơn mới, đơn sẽ xuất hiện ngay tại đây kèm đồng hồ đếm ngược 30 phút.
                </p>
              </div>
            ) : (
              <div className="carrier-order-list">
                {pendingOrders.map(item => {
                  const selectedDriver =
                    driverSelections[item.order.id] || DISPATCHABLE_DRIVERS[0].id;
                  return (
                    <article key={item.order.id} className="carrier-order-card">
                      <div className="carrier-order-head">
                        <div className="carrier-order-id">
                          <strong>#{item.order.id}</strong>
                          <span className={`carrier-wait-pill ${item.isExpired ? 'is-expired' : ''}`}>
                            <LucideIcon name="clock" size={13} />{' '}
                            {item.isExpired
                              ? 'Quá hạn 30 phút chờ'
                              : `Còn ${formatCountdown(item.remainingMs)} để nhận`}
                          </span>
                        </div>
                        <div className="carrier-order-money">
                          <span>Phí ship: <strong>{formatVnd(item.order.shippingFeeVnd)}</strong></span>
                          <span>Tổng đơn: <strong>{formatVnd(item.order.totalVnd)}</strong></span>
                        </div>
                      </div>

                      <div className="carrier-order-grid">
                        <div>
                          <small>Nhà vườn lấy hàng</small>
                          <p><strong>{item.supplierNames.join(', ')}</strong></p>
                        </div>
                        <div>
                          <small>Người mua nhận hàng</small>
                          <p><strong>{item.customer?.businessName || 'Khách hàng F&B'}</strong></p>
                          <span>{item.address?.address || 'TP. Hồ Chí Minh'}</span>
                        </div>
                        <div>
                          <small>Hàng hóa &amp; Khối lượng</small>
                          <p>
                            <strong>{item.totalKg.toLocaleString('vi-VN')} kg</strong> ·{' '}
                            {item.order.items.map(i => `${i.quantityKg}kg ${i.productName}`).join(', ')}
                          </p>
                        </div>
                      </div>

                      <div className="carrier-dispatch-bar">
                        <div className="carrier-select-group">
                          <label htmlFor={`carrier-driver-${item.order.id}`}>
                            Phân công tài xế:
                          </label>
                          <select
                            id={`carrier-driver-${item.order.id}`}
                            value={selectedDriver}
                            onChange={e =>
                              setDriverSelections(prev => ({
                                ...prev,
                                [item.order.id]: e.target.value,
                              }))
                            }
                          >
                            {DISPATCHABLE_DRIVERS.map(d => (
                              <option key={d.id} value={d.id}>
                                {d.name} · {d.vehiclePlate} ({d.routeArea})
                              </option>
                            ))}
                          </select>
                        </div>
                        <button
                          type="button"
                          className="btn-primary"
                          onClick={() => handleDispatch(item.order.id)}
                        >
                          <LucideIcon name="check" size={15} />
                          Nhận đơn &amp; Điều phối tài xế (Gửi Nhà vườn)
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TAB 2: DISPATCHED ORDERS & 7-MILESTONE TRACKING */}
        {activeTab === 'dispatched' && (
          <section className="carrier-section">
            <div className="carrier-section-head">
              <div>
                <h2>Đơn đã điều phối &amp; Giám sát hành trình 7 mốc</h2>
                <p>
                  Theo dõi trực tiếp tiến độ đóng gói của Nhà vườn, ảnh/video và tọa độ GPS từng mốc của Tài xế.
                </p>
              </div>
            </div>

            {dispatchedOrders.length === 0 ? (
              <div className="carrier-empty">
                <h3>Chưa có đơn hàng nào được điều phối</h3>
                <p>Hãy chuyển sang tab "Đơn chờ tiếp nhận" để nhận đơn và phân công tài xế.</p>
              </div>
            ) : (
              <div className="carrier-order-list">
                {dispatchedOrders.map(item => {
                  const isExpanded =
                    expandedOrderId === item.order.id ||
                    (expandedOrderId === null && dispatchedOrders[0]?.order.id === item.order.id);
                  return (
                    <article key={item.order.id} className="carrier-order-card">
                      <div className="carrier-order-head">
                        <div className="carrier-order-id">
                          <strong>#{item.order.id}</strong>
                          <span className="carrier-dispatched-pill">
                            <LucideIcon name="truck" size={13} />{' '}
                            {item.journey.assignedDriverName || 'Đã phân công tài xế'}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() =>
                            setExpandedOrderId(prev => (prev === item.order.id ? '' : item.order.id))
                          }
                        >
                          {isExpanded ? 'Ẩn hành trình 7 mốc' : 'Xem hành trình 7 mốc'}
                        </button>
                      </div>

                      <div className="carrier-order-grid">
                        <div>
                          <small>Nhà vườn</small>
                          <p><strong>{item.supplierNames.join(', ')}</strong></p>
                        </div>
                        <div>
                          <small>Người mua</small>
                          <p><strong>{item.customer?.businessName || 'Khách hàng F&B'}</strong></p>
                        </div>
                        <div>
                          <small>Khối lượng &amp; Tổng tiền</small>
                          <p>
                            <strong>{item.totalKg} kg</strong> · {formatVnd(item.order.totalVnd)}
                          </p>
                        </div>
                      </div>

                      {isExpanded && (
                        <OrderJourneyTracker
                          orderId={item.order.id}
                          role="CARRIER"
                          actorId={carrierId}
                          actorName={carrierName}
                          orderStatus={item.order.status}
                          placedAt={item.order.placedAt}
                          compact
                          onOrderUpdated={() => {
                            setJourneyTick(t => t + 1);
                            void loadData();
                          }}
                        />
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TAB 3: HISTORY LIST */}
        {activeTab === 'history' && (
          <section className="carrier-section">
            <OrderHistoryList
              rows={historyRows}
              title={`Lịch sử đơn hàng — ${carrierName}`}
              emptyMessage="Chưa có đơn hàng nào đã hoàn thành hoặc đã hủy."
            />
          </section>
        )}

        {/* TAB 4: DRIVERS ROSTER */}
        {activeTab === 'drivers' && (
          <section className="carrier-section">
            <div className="carrier-section-head">
              <div>
                <h2>Đội ngũ Tài xế trực thuộc Đơn vị vận chuyển</h2>
                <p>Danh sách tài xế sẵn sàng nhận lệnh điều phối tuyến nông sản B2B.</p>
              </div>
            </div>

            <div className="carrier-driver-grid">
              {DISPATCHABLE_DRIVERS.map(driver => {
                const assignedCount = dispatchedOrders.filter(
                  d => d.journey.assignedDriverId === driver.id
                ).length;
                return (
                  <article key={driver.id} className="carrier-driver-card">
                    <div className="carrier-driver-head">
                      <strong>{driver.name}</strong>
                      <span className="carrier-dispatched-pill">
                        {assignedCount} đơn đang phụ trách
                      </span>
                    </div>
                    <p>Phương tiện: <strong>{driver.vehiclePlate}</strong></p>
                    <p>Tuyến hoạt động: {driver.routeArea}</p>
                    <p>Email đăng nhập cổng Tài xế: <code>{driver.email}</code> (MK: 123456)</p>
                    <p>SĐT: {driver.phone}</p>
                  </article>
                );
              })}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
