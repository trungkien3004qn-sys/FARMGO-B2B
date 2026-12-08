import { Link, useSearchParams } from 'react-router-dom';
import { useEffect, useId, useRef, useState } from 'react';
import type { OrderStatus, ShipmentStatus } from '../../types';
import * as api from '../../services/demoService';
import * as preorderApi from '../../services/preorderService';
import { isOrderArchived, subscribeOrderJourneys, syncAllJourneysFromBackend } from '../../services/orderJourneyService';
import { useDemoData } from '../../components/shared/useDemoData';
import { money } from '../../components/shared/useCatalog';
import { LoadingSpinner, ErrorMessage } from '../../components/shared/Feedback';
import { LucideIcon } from '../../components/shared/LucideIcon';
import { OrderJourneyTracker } from '../../components/shared/OrderJourneyTracker';
import './seller-order-card.css';

const dateTime = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh',
});
const quantity = new Intl.NumberFormat('vi-VN');
// Matches the four-digit code accepted by the transport pickup demo.
const pickupPin = '1234';

function HandoverButton({ orderId }: { orderId: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();

  return <>
    <button type="button" className="btn-primary seller-handover-button" onClick={() => dialog.current?.showModal()}>
      Hiện QR / PIN bàn giao xe
    </button>
    <dialog ref={dialog} className="seller-listing-dialog seller-handover-dialog" aria-labelledby={title}>
      <header>
        <h2 id={title}>QR / PIN bàn giao xe</h2>
        <button type="button" className="btn-secondary" aria-label="Đóng popup" onClick={() => dialog.current?.close()}>×</button>
      </header>
      <div className="seller-handover-content">
        <p>Mã đơn <b>{orderId}</b></p>
        <svg viewBox="0 0 24 24" width="92" height="92" aria-hidden="true">
          <path fill="currentColor" d="M2 2h8v8H2V2zm2 2v4h4V4H4zm10-2h8v8h-8V2zm2 2v4h4V4h-4zM2 14h8v8H2v-8zm2 2v4h4v-4zm14 0h4v4h-4v-4zm-4 4h4v4h-4v-4zm4-4h-4v-4h4v4zm0-6h4v2h-4v-2zm-6 0h2v4h-2v-4z" />
        </svg>
        <p>PIN bàn giao <b className="seller-handover-pin">{pickupPin}</b></p>
        <p>Nhập PIN tại mục Lấy hàng trên trang giao nhận. Hình QR chỉ dùng để minh họa thao tác quét.</p>
      </div>
    </dialog>
  </>;
}

const stages = [
  { key: 'pending', label: 'Chờ xác nhận' },
  { key: 'preparing', label: 'Đang soạn hàng / chuẩn bị' },
  { key: 'transport', label: 'Chờ vận chuyển' },
  { key: 'tracking', label: 'Đang giao hàng / tracking' },
] as const;

type Stage = typeof stages[number]['key'];

function orderStage(status: OrderStatus, shipment: ShipmentStatus | undefined, confirmed: boolean): Stage {
  if (status === 'DISPATCHED' || shipment === 'IN_TRANSIT') return 'tracking';
  if (status === 'AT_HUB' || shipment === 'ASSIGNED') return 'transport';
  if (confirmed || status === 'SUPPLIER_CONFIRMED') return 'preparing';
  return 'pending';
}

export function SellerOrders() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') === 'preorder' ? 'preorder' : 'regular';
  const [orderSourceTab, setOrderSourceTab] = useState<'regular' | 'preorder'>(initialTab);
  const [filter, setFilter] = useState<Stage | 'all'>('all');
  const [journeyRev, setJourneyRev] = useState(0);
  const [preorderNotice, setPreorderNotice] = useState('');
  const [expandedJourneyIds, setExpandedJourneyIds] = useState<Record<string, boolean>>({});
  const toggleJourney = (orderId: string) =>
    setExpandedJourneyIds(prev => ({ ...prev, [orderId]: prev[orderId] === undefined ? false : !prev[orderId] }));

  useEffect(() => {
    const paramTab = searchParams.get('tab');
    if (paramTab === 'preorder') setOrderSourceTab('preorder');
    else if (paramTab === 'regular') setOrderSourceTab('regular');
  }, [searchParams]);

  const switchSourceTab = (next: 'regular' | 'preorder') => {
    setOrderSourceTab(next);
    const nextParams = new URLSearchParams(searchParams);
    if (next === 'preorder') nextParams.set('tab', 'preorder');
    else nextParams.delete('tab');
    setSearchParams(nextParams, { replace: true });
  };

  useEffect(() => {
    void syncAllJourneysFromBackend();
    return subscribeOrderJourneys(() => setJourneyRev(r => r + 1));
  }, []);
  const s = useDemoData(async () => {
    const session = await api.getDemoSession();
    const [allOrders, customers, confirmations, shipments, demand, suppliers, preorderMarket] = await Promise.all([
      api.getAllOrders(), api.getCustomers(), api.getSupplierConfirmations(), api.getShipments(),
      api.getSupplierDemand(session.activeSupplierId!), api.getSuppliers(),
      preorderApi.getPreorderMarket('seller'),
    ]);
    // Nhà vườn nhận tất cả đơn mới ngay lập tức để xác nhận Mốc 1 trước khi chuyển sang ĐVVC
    const orders = allOrders;
    const customerIds = new Set(orders.map(order => order.customerId));
    const addressLists = await Promise.all(customers.filter(customer => customerIds.has(customer.id))
      .map(customer => api.getDeliveryAddresses(customer.id)));
    const addresses = new Map(addressLists.flat().map(address => [address.id, address]));
    return { session, allOrders, orders, customers, confirmations, shipments, demand, addresses, suppliers, preorderMarket };
  });
  if (!s.data) return s.error ? <ErrorMessage message={s.error} /> : <LoadingSpinner />;
  const { session, orders, customers, confirmations, shipments, addresses, suppliers, preorderMarket } = s.data;
  const id = session.activeSupplierId!;
  const confirmationByOrder = new Map(confirmations.filter(c => c.supplierId === id)
    .flatMap(confirmation => confirmation.orderIds.map(orderId => [orderId, confirmation] as const)));
  const shipmentByOrder = new Map(shipments.flatMap(shipment => shipment.orderIds.map(orderId => [orderId, shipment] as const)));
  const allAcceptedRows = orders
    .filter(order => !order.id.startsWith('FG-PH-'))
    .map(order => {
      const shipment = shipmentByOrder.get(order.id);
      const confirmation = confirmationByOrder.get(order.id);
      return { order, shipment, confirmation, stage: orderStage(order.status, shipment?.status, Boolean(confirmation)) };
    });
  void journeyRev;
  const rows = allAcceptedRows.filter(row => !isOrderArchived(row.order.id, row.order.status));
  const visible = filter === 'all' ? rows : rows.filter(row => row.stage === filter);
  const activePreorders = (preorderMarket?.orders ?? []).filter(po => !isOrderArchived(po.id));
  const preorderLotsById = new Map((preorderMarket?.lots ?? []).map(l => [l.id, l]));
  const sellerActorName = suppliers.find(sup => sup.id === id)?.name || 'Nhà Vườn Chú Sáu';
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Xử lý đơn hàng B2B</h1>
          <p>Tiếp nhận đơn từ các quán F&B và chuẩn bị đóng gói giao hàng.</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => void s.refresh()}
            style={{
              cursor: 'pointer',
              padding: '6px 12px',
              borderRadius: '8px',
              border: '1px solid #16a34a',
              background: '#f0fdf4',
              color: '#15803d',
              fontWeight: 600,
              fontSize: '0.82rem',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <LucideIcon name="refreshCw" size={14} /> Làm mới
          </button>
          <span className="seller-chip" style={{ background: '#dcfce7', color: '#15803d', fontWeight: 600 }}>
            ● Đồng bộ mô phỏng 3 bên (Demo)
          </span>
        </div>
      </div>
      {s.error && <ErrorMessage message={s.error} />}
      {preorderNotice && (
        <div className="seller-panel" role="status" style={{ marginBottom: '12px', background: '#f0fdf4', borderColor: '#86efac', color: '#166534', fontWeight: 600 }}>
          {preorderNotice}
        </div>
      )}

      {/* 2 tab phân tách: Lô đang bán & Lô đặt trước */}
      <div
        role="tablist"
        aria-label="Loại đơn hàng"
        style={{
          display: 'flex',
          gap: '10px',
          flexWrap: 'wrap',
          marginBottom: '16px',
          paddingBottom: '12px',
          borderBottom: '1px solid #e2e8f0',
        }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={orderSourceTab === 'regular'}
          onClick={() => switchSourceTab('regular')}
          className={orderSourceTab === 'regular' ? 'btn-primary' : 'btn-secondary'}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
        >
          <LucideIcon name="package" size={15} /> Lô đang bán ({rows.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={orderSourceTab === 'preorder'}
          onClick={() => switchSourceTab('preorder')}
          className={orderSourceTab === 'preorder' ? 'btn-primary' : 'btn-secondary'}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
        >
          <LucideIcon name="sprout" size={15} /> Lô đặt trước ({activePreorders.length})
        </button>
      </div>

      {orderSourceTab === 'preorder' ? (
        <>
          <p className="seller-order-count" role="status">
            {activePreorders.length} đơn đặt trước từ khách mua · Xác nhận đã chuẩn bị hàng để chuyển sang ĐVVC chạy quy trình 7 bước
          </p>
          {activePreorders.length === 0 && (
            <div className="seller-panel seller-empty">
              Chưa có đơn đặt trước nào cần xử lý. Bạn có thể mở lô mới tại mục <Link to="/supplier/preorders">Đăng bán trước thu hoạch</Link>.
            </div>
          )}
          {activePreorders.map(po => {
            const lot = preorderLotsById.get(po.lotId);
            const isPrepared = po.status === 'SELLER_CONFIRMED';
            const linkedOrder = orders.find(o => o.id === po.id);
            const customerName =
              customers.find(c => c.id === po.customerId)?.businessName ||
              po.customerName ||
              'Bốn Mùa – Four Seasons Quy Nhơn';
            return (
              <article className="seller-order seller-order-card seller-panel" key={po.id} aria-label={`Đơn đặt trước ${po.id}`}>
                <header className="seller-order-card-head">
                  <div className="seller-order-card-id">
                    <h2>{po.id}</h2>
                    <span
                      className="seller-order-status"
                      data-stage={isPrepared ? 'preparing' : 'pending'}
                    >
                      {isPrepared ? 'Đã chuẩn bị hàng · Đã chuyển ĐVVC' : 'Bước 0: Đang chuẩn bị hàng'}
                    </span>
                  </div>
                  {lot?.harvestDate && (
                    <p>Dự kiến thu hoạch <time dateTime={lot.harvestDate}>{lot.harvestDate.split('-').reverse().join('/')}</time></p>
                  )}
                </header>

                <div className="seller-order-card-grid">
                  <section>
                    <h3>Khách hàng đặt trước</h3>
                    <p><b>{customerName}</b></p>
                    <p>Đường Xuân Diệu, P. Lê Lợi, TP. Quy Nhơn, Gia Lai</p>
                  </section>
                  <section>
                    <h3>Lô nông sản đặt trước</h3>
                    <ul>
                      <li>
                        <b>{lot?.productName || po.lotId} ({lot?.title || po.lotId})</b>
                        <span>{quantity.format(po.quantityKg)} kg · {money(po.totalVnd)}</span>
                      </li>
                    </ul>
                    <p style={{ marginTop: '6px', color: '#15803d', fontWeight: 600 }}>
                      Tiền ký quỹ 10%: {money(po.depositVnd)} ({po.status === 'DEPOSITED' || isPrepared ? 'Đã ký quỹ' : 'Chờ ký quỹ'})
                    </p>
                  </section>
                  <section>
                    <h3>Tiến độ chuẩn bị &amp; giao vận</h3>
                    {isPrepared ? (
                      <p style={{ color: '#15803d', fontWeight: 600 }}>
                        ✅ Nhà vườn đã chuẩn bị xong hàng và chuyển sang Cổng ĐVVC (/carrier) để điều phối tài xế (7 mốc giao nhận).
                      </p>
                    ) : (
                      <p style={{ color: '#b45309', fontWeight: 600 }}>
                        ⏳ Nhà vườn đang chuẩn bị hàng (thu hoạch &amp; sơ chế). Bấm xác nhận khi hàng sẵn sàng bàn giao cho ĐVVC.
                      </p>
                    )}
                  </section>
                </div>

                <footer>
                  <span>Mã đơn đặt trước: <b>{po.id}</b> · Mã lô: <b>{po.lotId}</b></span>
                  <div className="seller-order-card-actions">
                    {!isPrepared ? (
                      <button
                        type="button"
                        className="btn-primary"
                        disabled={s.busy}
                        onClick={() => {
                          setPreorderNotice('');
                          void s.run(async () => {
                            await preorderApi.sellerConfirmPreorder(po.id);
                            await syncAllJourneysFromBackend();
                            await s.refresh();
                            setPreorderNotice(`Đã xác nhận chuẩn bị hàng xong cho đơn đặt trước #${po.id} và chuyển sang Đơn vị vận chuyển!`);
                          });
                        }}
                      >
                        <LucideIcon name="check" size={14} /> Xác nhận đã chuẩn bị hàng &amp; chuyển ĐVVC
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => toggleJourney(po.id)}
                      >
                        <LucideIcon name="truck" size={14} />{' '}
                        {expandedJourneyIds[po.id] === false ? 'Hiện hành trình 7 mốc' : 'Ẩn hành trình 7 mốc'}
                      </button>
                    )}
                    <Link className="btn-secondary" to="/supplier/preorders">Xem lô đăng bán trước</Link>
                  </div>
                </footer>

                {isPrepared && expandedJourneyIds[po.id] !== false && (
                  <OrderJourneyTracker
                    orderId={po.id}
                    role="SELLER"
                    supplierId={lot?.supplierId || id}
                    actorName={sellerActorName}
                    orderStatus={linkedOrder?.status || 'SUPPLIER_CONFIRMED'}
                    compact
                    onOrderUpdated={() => void s.refresh()}
                  />
                )}
              </article>
            );
          })}
        </>
      ) : (
      <>
      <div className="seller-order-filters" role="group" aria-label="Lọc đơn hàng theo tiến độ">
        {[{ key: 'all', label: 'Đang xử lý' } as const, ...stages].map(({ key, label }) => (
          <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
            {label} <span>{key === 'all' ? rows.length : rows.filter(row => row.stage === key).length}</span>
          </button>
        ))}
      </div>
      <p className="seller-order-count" role="status">{visible.length} đơn hàng đang xử lý</p>
      {!visible.length && <div className="seller-panel seller-empty">Chưa có đơn hàng nào đang xử lý trong mục này.</div>}
      {visible.map(({ order, shipment, confirmation, stage }) => {
        const items = order.items;
        const address = addresses.get(order.deliveryAddressId);
        const slot = order.deliverySlot === 'MORNING' ? '05:00–07:00' : order.deliverySlot === 'AFTERNOON' ? '13:00–15:00' : '';
        const canShowHandover = stage === 'preparing' || stage === 'transport';
        const current = stages.find(item => item.key === stage)!;
        const statusLabel = stage === 'transport'
          ? shipment?.status === 'ASSIGNED' ? 'Đã phân công chuyến' : 'Đã tới điểm gom'
          : current.label;
        return (
          <article className="seller-order seller-order-card seller-panel" key={order.id} aria-label={`Đơn ${order.id}`}>
            <header className="seller-order-card-head">
              <div className="seller-order-card-id">
                <h2>{order.id}</h2>
                <span className="seller-order-status" data-stage={stage}>{statusLabel}</span>
              </div>
              {order.deliveredAt ? (
                <p>Đã giao <time dateTime={order.deliveredAt}>{dateTime.format(new Date(order.deliveredAt))}</time></p>
              ) : order.deliveryDate && (
                <p>Lịch giao <time dateTime={order.deliveryDate}>{order.deliveryDate.split('-').reverse().join('/')}</time>{slot && ` · ${slot}`}</p>
              )}
            </header>
            <div className="seller-order-card-grid">
              <section>
                <h3>Khách hàng</h3>
                <p><b>{customers.find(customer => customer.id === order.customerId)?.businessName || 'Bốn Mùa – Four Seasons Quy Nhơn'}</b></p>
                <p>{address?.address || 'Đường Xuân Diệu, P. Lê Lợi, TP. Quy Nhơn, Gia Lai'}</p>
              </section>
              <section>
                <h3>Sản phẩm và số lượng</h3>
                <ul>
                  {items.map(item => (
                    <li key={item.productId || Math.random()}>
                      <b>{item.productName}</b>
                      <span>{quantity.format(item.quantityKg)} kg · {money(item.lineTotalVnd)}</span>
                    </li>
                  ))}
                </ul>
                {items.length > 1 && <p>Tổng <b>{quantity.format(items.reduce((sum, item) => sum + item.quantityKg, 0))} kg</b> · <b>{money(items.reduce((sum, item) => sum + item.lineTotalVnd, 0))}</b></p>}
              </section>
              <section>
                <h3>Tài xế và phương tiện</h3>
                {shipment?.driverName ? (
                  <>
                    <p><b>🚗 {shipment.driverName}</b></p>
                    {shipment.vehiclePlate && <p>Biển số: {shipment.vehiclePlate}</p>}
                    {shipment.trackingLabel && <p style={{ color: '#0284c7', fontSize: '0.85rem' }}>{shipment.trackingLabel}</p>}
                  </>
                ) : stage === 'preparing' ? (
                  <p style={{ color: '#d97706', fontWeight: 600, fontSize: '0.9rem' }}>
                    ⏳ Đã đóng gói · Chờ tài xế nhận đơn trên sàn B2B Pool...
                  </p>
                ) : confirmation?.vehiclePlate ? (
                  <p>Xe về điểm gom <b>{confirmation.vehiclePlate}</b></p>
                ) : <p>Chưa có thông tin xe</p>}
              </section>
            </div>
            <footer>
              <span>Mã đơn: <b>{order.id}</b> · Đặt lúc <time dateTime={order.placedAt}>{dateTime.format(new Date(order.placedAt))}</time></span>
              <div className="seller-order-card-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => toggleJourney(order.id)}
                >
                  <LucideIcon name="truck" size={14} />{' '}
                  {expandedJourneyIds[order.id] === false ? 'Hiện hành trình 7 mốc' : 'Ẩn hành trình 7 mốc'}
                </button>
                {canShowHandover && <HandoverButton orderId={order.id} />}
                {stage === 'pending' && (
                  <button
                    className="btn-primary"
                    disabled={s.busy}
                    onClick={() => void s.run(() => api.confirmOrderDirectly(order.id, items[0]?.supplierId || id))}
                  >
                    <LucideIcon name="check" size={14} /> Xác nhận đơn hàng
                  </button>
                )}
                {order.status === 'DELIVERED' && (
                  <span style={{ color: '#16a34a', fontWeight: 600, fontSize: '0.85rem' }}>
                    {(order as any).qcStatus === 'APPROVED' ? '✅ Đã nghiệm thu & Tiền đã về ví' : '📦 Đã giao tới quán · Chờ quán nghiệm thu'}
                  </span>
                )}
                <Link className="btn-secondary" to="/supplier/demand">Chi tiết cung ứng</Link>
              </div>
            </footer>
            {expandedJourneyIds[order.id] !== false && (
              <OrderJourneyTracker
                orderId={order.id}
                role="SELLER"
                supplierId={items[0]?.supplierId || id}
                actorName={suppliers.find(sup => sup.id === (items[0]?.supplierId || id))?.name || 'Nhà vườn FARMGO'}
                orderStatus={order.status}
                compact
                onOrderUpdated={() => void s.refresh()}
              />
            )}
          </article>
        );
      })}
      </>
      )}
    </>
  );
}
