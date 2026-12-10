import { Link, useSearchParams } from 'react-router-dom';
import { useEffect, useId, useRef, useState } from 'react';
import type { OrderStatus, ShipmentStatus } from '../../types';
import * as api from '../../services/demoService';
import * as preorderApi from '../../services/preorderService';
import { getOrderJourney, isCarrierAccepted, isOrderArchived, subscribeOrderJourneys, syncAllJourneysFromBackend } from '../../services/orderJourneyService';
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

function preorderStage(status: string, orderId: string): Stage {
  if (status === 'SELLER_CONFIRMED') {
    const j = getOrderJourney(orderId);
    if (
      j.milestones.DRIVER_ACCEPTED?.completed ||
      j.milestones.PICKED_UP?.completed ||
      j.milestones.IN_TRANSIT?.completed
    ) {
      return 'tracking';
    }
    return 'transport';
  }
  if (status === 'SELLER_ACCEPTED') return 'preparing';
  return 'pending';
}

const SELLER_CANCEL_REASONS = [
  'Hết hàng / không đủ tồn kho thực tế',
  'Ảnh hưởng thời tiết / sâu bệnh, không kịp thu hoạch',
  'Chất lượng lô hàng không đạt chuẩn B2B',
  'Không thể đáp ứng đúng khung giờ giao hàng',
];

function SellerCancelDialog({
  target,
  busy,
  onClose,
  onConfirm,
}: {
  target: { orderId: string; kind: 'regular' | 'preorder'; refundLabel: string };
  busy: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [selected, setSelected] = useState(SELLER_CANCEL_REASONS[0]);
  const [customReason, setCustomReason] = useState('');
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  const finalReason = selected === '__OTHER__' ? customReason.trim() : selected;

  return (
    <dialog
      ref={ref}
      className="seller-listing-dialog"
      aria-labelledby={titleId}
      style={{ maxWidth: '480px', width: '92vw' }}
      onCancel={e => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <header>
        <h2 id={titleId} style={{ color: '#b91c1c' }}>Hủy đơn hàng #{target.orderId}</h2>
        <button type="button" className="btn-secondary" aria-label="Đóng" disabled={busy} onClick={onClose}>×</button>
      </header>
      <div style={{ padding: '16px 20px', display: 'grid', gap: '12px' }}>
        <div
          style={{
            padding: '10px 12px',
            borderRadius: '10px',
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#991b1b',
            fontSize: '0.86rem',
            lineHeight: 1.45,
          }}
        >
          Khi xác nhận hủy, <b>{target.refundLabel}</b> sẽ được tự động hoàn 100% về Ví FarmGoPay của người mua và tồn kho/sản lượng sẽ được hoàn trả.
        </div>

        <fieldset disabled={busy} style={{ border: 'none', padding: 0, margin: 0, display: 'grid', gap: '8px' }}>
          <legend style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: '4px' }}>
            Chọn lý do hủy đơn (bắt buộc)
          </legend>
          {SELLER_CANCEL_REASONS.map(reason => (
            <label
              key={reason}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px 10px',
                borderRadius: '8px',
                border: selected === reason ? '1.5px solid #dc2626' : '1px solid #e2e8f0',
                background: selected === reason ? '#fff5f5' : '#fff',
                cursor: 'pointer',
                fontSize: '0.88rem',
              }}
            >
              <input
                type="radio"
                name="seller-cancel-reason"
                checked={selected === reason}
                onChange={() => {
                  setSelected(reason);
                  setLocalError('');
                }}
              />
              <span>{reason}</span>
            </label>
          ))}
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '8px 10px',
              borderRadius: '8px',
              border: selected === '__OTHER__' ? '1.5px solid #dc2626' : '1px solid #e2e8f0',
              background: selected === '__OTHER__' ? '#fff5f5' : '#fff',
              cursor: 'pointer',
              fontSize: '0.88rem',
            }}
          >
            <input
              type="radio"
              name="seller-cancel-reason"
              checked={selected === '__OTHER__'}
              onChange={() => {
                setSelected('__OTHER__');
                setLocalError('');
              }}
            />
            <span>Lý do khác (nhập cụ thể)</span>
          </label>
          {selected === '__OTHER__' && (
            <textarea
              rows={3}
              value={customReason}
              onChange={e => {
                setCustomReason(e.target.value);
                setLocalError('');
              }}
              placeholder="Nhập lý do hủy đơn gửi tới người mua..."
              style={{
                width: '100%',
                padding: '10px',
                borderRadius: '8px',
                border: '1px solid #cbd5e1',
                fontFamily: 'inherit',
                fontSize: '0.88rem',
              }}
              autoFocus
            />
          )}
        </fieldset>

        {localError && <ErrorMessage message={localError} />}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
          <button type="button" className="btn-secondary" disabled={busy} onClick={onClose}>
            Quay lại
          </button>
          <button
            type="button"
            disabled={busy || !finalReason}
            onClick={() => {
              if (!finalReason) {
                setLocalError('Vui lòng chọn hoặc nhập lý do hủy đơn.');
                return;
              }
              void onConfirm(finalReason);
            }}
            style={{
              padding: '9px 16px',
              borderRadius: '8px',
              border: '1px solid #dc2626',
              background: '#dc2626',
              color: '#fff',
              fontWeight: 700,
              cursor: busy || !finalReason ? 'not-allowed' : 'pointer',
              opacity: busy || !finalReason ? 0.6 : 1,
            }}
          >
            {busy ? 'Đang hủy...' : 'Xác nhận hủy đơn'}
          </button>
        </div>
      </div>
    </dialog>
  );
}

export function SellerOrders() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') === 'preorder' ? 'preorder' : 'regular';
  const [orderSourceTab, setOrderSourceTab] = useState<'regular' | 'preorder'>(initialTab);
  const [filter, setFilter] = useState<Stage | 'all' | 'cancelled'>('all');
  const [preorderFilter, setPreorderFilter] = useState<Stage | 'all' | 'cancelled'>('all');
  const [journeyRev, setJourneyRev] = useState(0);
  const [preorderNotice, setPreorderNotice] = useState('');
  const [cancelTarget, setCancelTarget] = useState<{
    orderId: string;
    kind: 'regular' | 'preorder';
    refundLabel: string;
  } | null>(null);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const toggleOrder = (orderId: string) =>
    setExpandedOrderId(prev => (prev === orderId ? null : orderId));

  useEffect(() => {
    const paramTab = searchParams.get('tab');
    if (paramTab === 'preorder') setOrderSourceTab('preorder');
    else if (paramTab === 'regular') setOrderSourceTab('regular');
  }, [searchParams]);

  const switchSourceTab = (next: 'regular' | 'preorder') => {
    setOrderSourceTab(next);
    setExpandedOrderId(null);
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
  const cancelledRows = allAcceptedRows.filter(
    row => row.order.status === 'CANCELLED' || getOrderJourney(row.order.id, row.order.status).cancelledByTimeout
  );
  const visible =
    filter === 'cancelled'
      ? cancelledRows
      : filter === 'all'
        ? rows
        : rows.filter(row => row.stage === filter);
  const activePreorders = (preorderMarket?.orders ?? [])
    .filter(po => po.status !== 'CANCELLED' && !isOrderArchived(po.id, po.status))
    .map(po => ({ po, stage: preorderStage(po.status, po.id) }));
  const cancelledPreorders = (preorderMarket?.orders ?? [])
    .filter(po => po.status === 'CANCELLED')
    .map(po => ({ po, stage: 'pending' as Stage }));
  const visiblePreorders =
    preorderFilter === 'cancelled'
      ? cancelledPreorders
      : preorderFilter === 'all'
        ? activePreorders
        : activePreorders.filter(item => item.stage === preorderFilter);
  const preorderLotsById = new Map((preorderMarket?.lots ?? []).map(l => [l.id, l]));
  const sellerActorName = suppliers.find(sup => sup.id === id)?.name || 'Nhà Vườn Chú Sáu';
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Xử lý đơn hàng B2B</h1>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => void s.refresh()}
            style={{
              cursor: 'pointer',
              padding: '8px 14px',
              borderRadius: '8px',
              border: '1px solid #16a34a',
              background: '#f0fdf4',
              color: '#15803d',
              fontWeight: 600,
              fontSize: '0.84rem',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <LucideIcon name="refreshCw" size={14} /> Làm mới
          </button>
        </div>
      </div>
      {s.error && <ErrorMessage message={s.error} />}
      {preorderNotice && (
        <div className="seller-panel" role="status" style={{ marginBottom: '12px', background: '#f0fdf4', borderColor: '#86efac', color: '#166534', fontWeight: 600 }}>
          {preorderNotice}
        </div>
      )}

      {/* 2 tab phân tách căn giữa: Lô đang bán & Lô đặt trước */}
      <div className="seller-order-source-tabs" role="tablist" aria-label="Loại đơn hàng">
        <button
          type="button"
          role="tab"
          aria-selected={orderSourceTab === 'regular'}
          onClick={() => switchSourceTab('regular')}
          className={orderSourceTab === 'regular' ? 'btn-primary' : 'btn-secondary'}
        >
          <LucideIcon name="package" size={15} /> Lô đang bán ({rows.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={orderSourceTab === 'preorder'}
          onClick={() => switchSourceTab('preorder')}
          className={orderSourceTab === 'preorder' ? 'btn-primary' : 'btn-secondary'}
        >
          <LucideIcon name="sprout" size={15} /> Lô đặt trước ({activePreorders.length})
        </button>
      </div>

      {orderSourceTab === 'preorder' ? (
        <>
          <div className="seller-order-filters" role="group" aria-label="Lọc đơn đặt trước theo tiến độ">
            {[
              { key: 'all' as const, label: 'Đang xử lý' },
              ...stages,
              { key: 'cancelled' as const, label: 'Đã hủy' },
            ].map(({ key, label }) => (
              <button
                key={key}
                type="button"
                aria-pressed={preorderFilter === key}
                onClick={() => setPreorderFilter(key)}
              >
                {label}{' '}
                <span>
                  {key === 'all'
                    ? activePreorders.length
                    : key === 'cancelled'
                      ? cancelledPreorders.length
                      : activePreorders.filter(item => item.stage === key).length}
                </span>
              </button>
            ))}
          </div>
          <p className="seller-order-count" role="status">
            {visiblePreorders.length} đơn đặt trước
          </p>
          {visiblePreorders.length === 0 && (
            <div className="seller-panel seller-empty">
              Chưa có đơn đặt trước nào trong mục này.
            </div>
          )}
          {visiblePreorders.map(({ po, stage }) => {
            const lot = preorderLotsById.get(po.lotId);
            const isPrepared = po.status === 'SELLER_CONFIRMED';
            const isAccepted = po.status === 'SELLER_ACCEPTED';
            const linkedOrder = orders.find(o => o.id === po.id);
            const customerName =
              customers.find(c => c.id === po.customerId)?.businessName ||
              po.customerName ||
              'Bốn Mùa – Four Seasons Quy Nhơn';
            const isCancelledPo = po.status === 'CANCELLED';
            const statusText = isCancelledPo
              ? 'Đã hủy'
              : stage === 'tracking'
                ? 'Đang giao hàng'
                : stage === 'transport'
                  ? 'Chờ vận chuyển'
                  : stage === 'preparing'
                    ? 'Đang chuẩn bị hàng'
                    : 'Chờ xác nhận';
            const isOpen = expandedOrderId === po.id;
            const harvestLabel = lot?.harvestDate
              ? `Thu hoạch ${lot.harvestDate.split('-').reverse().join('/')}`
              : `Lô ${po.lotId}`;
            return (
              <article
                className={`fg-ol-item ${isOpen ? 'is-open' : ''} ${isCancelledPo ? 'is-cancelled' : ''}`}
                key={po.id}
                aria-label={`Đơn đặt trước ${po.id}`}
                style={{ marginBottom: '8px' }}
              >
                <button
                  type="button"
                  className="fg-ol-summary"
                  aria-expanded={isOpen}
                  onClick={() => toggleOrder(po.id)}
                >
                  <div className="fg-ol-main">
                    <div className="fg-ol-top">
                      <span className="fg-ol-id">{po.id}</span>
                      <span className={`fg-ol-badge is-${isCancelledPo ? 'cancelled' : stage}`}>
                        {statusText}
                      </span>
                    </div>
                    <div className="fg-ol-meta">
                      <span className="fg-ol-product">
                        {quantity.format(po.quantityKg)} kg {lot?.productName || po.lotId}
                      </span>
                      <span className="fg-ol-sep">·</span>
                      <span>{customerName}</span>
                    </div>
                  </div>
                  <div className="fg-ol-right">
                    <div className="fg-ol-price-col">
                      <span className="fg-ol-price">{money(po.totalVnd)}</span>
                      <span className="fg-ol-date">{harvestLabel}</span>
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
                        <h3>Khách hàng</h3>
                        <p><b>{customerName}</b></p>
                        <p>Đường Xuân Diệu, P. Lê Lợi, TP. Quy Nhơn, Gia Lai</p>
                      </section>
                      <section>
                        <h3>Sản phẩm và số lượng</h3>
                        <ul>
                          <li>
                            <b>{lot?.productName || po.lotId} ({lot?.title || po.lotId})</b>
                            <span>{quantity.format(po.quantityKg)} kg · {money(po.totalVnd)}</span>
                          </li>
                        </ul>
                        <p style={{ marginTop: '6px', color: '#15803d', fontWeight: 600 }}>
                          Ký quỹ 10%: {money(po.depositVnd)}
                        </p>
                      </section>
                      <section>
                        <h3>Trạng thái xử lý</h3>
                        <p style={{ color: isCancelledPo ? '#b91c1c' : isPrepared ? '#15803d' : '#b45309', fontWeight: 600 }}>
                          {isCancelledPo
                            ? `Đơn hàng đã bị hủy${po.cancelReason ? ` do ${po.cancelReason}` : ''}`
                            : isPrepared
                              ? 'Đã chuyển ĐVVC điều phối giao hàng'
                              : isAccepted
                                ? 'Đang thu hoạch & chuẩn bị hàng'
                                : 'Đơn đặt trước mới, chờ xác nhận'}
                        </p>
                      </section>
                    </div>

                    <div className="fg-ol-actions">
                      <span className="fg-ol-actions-meta">
                        Mã đơn: <b>{po.id}</b> · Mã lô: <b>{po.lotId}</b>
                      </span>
                      <div className="fg-ol-actions-btns">
                        {!isCancelledPo && stage === 'pending' && (
                          <button
                            type="button"
                            className="btn-primary"
                            disabled={s.busy}
                            onClick={() => {
                              setPreorderNotice('');
                              void s.run(async () => {
                                await preorderApi.sellerAcceptPreorder(po.id);
                                await s.refresh();
                                setPreorderNotice(`Đã xác nhận đơn #${po.id}. Chuyển sang Đang chuẩn bị hàng.`);
                              });
                            }}
                          >
                            <LucideIcon name="check" size={14} /> Xác nhận đơn
                          </button>
                        )}
                        {stage === 'preparing' && (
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
                                setPreorderNotice(`Đã chuẩn bị xong hàng cho đơn #${po.id} và chuyển ĐVVC.`);
                              });
                            }}
                          >
                            <LucideIcon name="truck" size={14} /> Xác nhận đã chuẩn bị hàng
                          </button>
                        )}
                        {!isCancelledPo && (stage === 'pending' || stage === 'preparing') && (
                          <button
                            type="button"
                            disabled={s.busy}
                            onClick={() =>
                              setCancelTarget({
                                orderId: po.id,
                                kind: 'preorder',
                                refundLabel: `tiền cọc 10% (${money(po.depositVnd)})`,
                              })
                            }
                            style={{
                              padding: '8px 13px',
                              borderRadius: '8px',
                              border: '1px solid #fca5a5',
                              background: '#fef2f2',
                              color: '#b91c1c',
                              fontWeight: 600,
                              fontSize: '0.84rem',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                            }}
                          >
                            <LucideIcon name="x" size={14} /> Hủy đơn
                          </button>
                        )}
                      </div>
                    </div>

                    {(isPrepared || isCancelledPo) && (
                      <OrderJourneyTracker
                        orderId={po.id}
                        role="SELLER"
                        supplierId={lot?.supplierId || id}
                        actorName={sellerActorName}
                        orderStatus={isCancelledPo ? 'CANCELLED' : linkedOrder?.status || 'SUPPLIER_CONFIRMED'}
                        cancelReason={po.cancelReason}
                        cancelledAt={po.cancelledAt}
                        compact
                        onOrderUpdated={() => void s.refresh()}
                      />
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </>
      ) : (
      <>
      <div className="seller-order-filters" role="group" aria-label="Lọc đơn hàng theo tiến độ">
        {[
          { key: 'all' as const, label: 'Đang xử lý' },
          ...stages,
          { key: 'cancelled' as const, label: 'Đã hủy' },
        ].map(({ key, label }) => (
          <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
            {label}{' '}
            <span>
              {key === 'all'
                ? rows.length
                : key === 'cancelled'
                  ? cancelledRows.length
                  : rows.filter(row => row.stage === key).length}
            </span>
          </button>
        ))}
      </div>
      <p className="seller-order-count" role="status">
        {visible.length} {filter === 'cancelled' ? 'đơn hàng đã hủy' : 'đơn hàng đang xử lý'}
      </p>
      {!visible.length && <div className="seller-panel seller-empty">Chưa có đơn hàng nào đang xử lý trong mục này.</div>}
      {visible.map(({ order, shipment, confirmation, stage }) => {
        const items = order.items;
        const address = addresses.get(order.deliveryAddressId);
        const slot = order.deliverySlot === 'MORNING' ? '05:00–07:00' : order.deliverySlot === 'AFTERNOON' ? '13:00–15:00' : '';
        const isCancelledOrder =
          order.status === 'CANCELLED' || getOrderJourney(order.id, order.status).cancelledByTimeout;
        const canShowHandover = !isCancelledOrder && (stage === 'preparing' || stage === 'transport');
        const current = stages.find(item => item.key === stage)!;
        const statusLabel = isCancelledOrder
          ? 'Đã hủy'
          : stage === 'transport'
            ? shipment?.status === 'ASSIGNED' ? 'Đã phân công chuyến' : 'Đã tới điểm gom'
            : current.label;
        const isOpen = expandedOrderId === order.id;
        const totalKg = items.reduce((sum, item) => sum + item.quantityKg, 0);
        const firstItem = items[0];
        const customerName =
          customers.find(customer => customer.id === order.customerId)?.businessName ||
          'Bốn Mùa – Four Seasons Quy Nhơn';
        const dateLabel = order.deliveredAt
          ? `Giao ${dateTime.format(new Date(order.deliveredAt))}`
          : order.deliveryDate
            ? `${order.deliveryDate.split('-').reverse().join('/')}${slot ? ` · ${slot}` : ''}`
            : dateTime.format(new Date(order.placedAt));
        const badgeVariant = isCancelledOrder
          ? 'cancelled'
          : order.status === 'DELIVERED'
            ? 'done'
            : stage;
        return (
          <article
            className={`fg-ol-item ${isOpen ? 'is-open' : ''} ${isCancelledOrder ? 'is-cancelled' : ''}`}
            key={order.id}
            aria-label={`Đơn ${order.id}`}
            style={{ marginBottom: '8px' }}
          >
            <button
              type="button"
              className="fg-ol-summary"
              aria-expanded={isOpen}
              onClick={() => toggleOrder(order.id)}
            >
              <div className="fg-ol-main">
                <div className="fg-ol-top">
                  <span className="fg-ol-id">{order.id}</span>
                  <span className={`fg-ol-badge is-${badgeVariant}`}>{statusLabel}</span>
                </div>
                <div className="fg-ol-meta">
                  <span className="fg-ol-product">
                    {quantity.format(totalKg)} kg {firstItem?.productName || 'Nông sản B2B'}
                    {items.length > 1 ? ` (+${items.length - 1} món)` : ''}
                  </span>
                  <span className="fg-ol-sep">·</span>
                  <span>{customerName}</span>
                </div>
              </div>
              <div className="fg-ol-right">
                <div className="fg-ol-price-col">
                  <span className="fg-ol-price">{money(order.totalVnd)}</span>
                  <span className="fg-ol-date">{dateLabel}</span>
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
                    <h3>Khách hàng</h3>
                    <p><b>{customerName}</b></p>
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
                    {items.length > 1 && (
                      <p style={{ marginTop: '6px' }}>
                        Tổng <b>{quantity.format(totalKg)} kg</b> · <b>{money(items.reduce((sum, item) => sum + item.lineTotalVnd, 0))}</b>
                      </p>
                    )}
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
                      <p style={{ color: '#d97706', fontWeight: 600, fontSize: '0.85rem' }}>
                        ⏳ Đã đóng gói · Chờ tài xế nhận đơn trên sàn B2B Pool...
                      </p>
                    ) : confirmation?.vehiclePlate ? (
                      <p>Xe về điểm gom <b>{confirmation.vehiclePlate}</b></p>
                    ) : <p>Chưa có thông tin xe</p>}
                  </section>
                </div>

                <div className="fg-ol-actions">
                  <span className="fg-ol-actions-meta">
                    Mã đơn: <b>{order.id}</b> · Đặt lúc <time dateTime={order.placedAt}>{dateTime.format(new Date(order.placedAt))}</time>
                  </span>
                  <div className="fg-ol-actions-btns">
                    {canShowHandover && <HandoverButton orderId={order.id} />}
                    {!isCancelledOrder && stage === 'pending' && (
                      <button
                        className="btn-primary"
                        disabled={s.busy}
                        onClick={() => void s.run(() => api.confirmOrderDirectly(order.id, items[0]?.supplierId || id))}
                      >
                        <LucideIcon name="check" size={14} /> Xác nhận đơn hàng
                      </button>
                    )}
                    {!isCancelledOrder && (stage === 'pending' || stage === 'preparing') && !isCarrierAccepted(order.id, order.status) && (
                      <button
                        type="button"
                        disabled={s.busy}
                        onClick={() =>
                          setCancelTarget({
                            orderId: order.id,
                            kind: 'regular',
                            refundLabel: `toàn bộ tiền đơn hàng (${money(order.totalVnd)})`,
                          })
                        }
                        style={{
                          padding: '8px 13px',
                          borderRadius: '8px',
                          border: '1px solid #fca5a5',
                          background: '#fef2f2',
                          color: '#b91c1c',
                          fontWeight: 600,
                          fontSize: '0.84rem',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                        }}
                      >
                        <LucideIcon name="x" size={14} /> Hủy đơn
                      </button>
                    )}
                    {order.status === 'DELIVERED' && (
                      <span style={{ color: '#16a34a', fontWeight: 600, fontSize: '0.85rem' }}>
                        {(order as any).qcStatus === 'APPROVED' ? '✅ Đã nghiệm thu & Tiền đã về ví' : '📦 Đã giao tới quán · Chờ quán nghiệm thu'}
                      </span>
                    )}
                    <Link className="btn-secondary" to="/supplier/demand">Chi tiết cung ứng</Link>
                  </div>
                </div>

                <OrderJourneyTracker
                  orderId={order.id}
                  role="SELLER"
                  supplierId={items[0]?.supplierId || id}
                  actorName={suppliers.find(sup => sup.id === (items[0]?.supplierId || id))?.name || 'Nhà Vườn Chú Sáu'}
                  orderStatus={isCancelledOrder ? 'CANCELLED' : order.status}
                  placedAt={order.placedAt}
                  cancelReason={order.cancelReason}
                  cancelledAt={order.cancelledAt}
                  compact
                  onOrderUpdated={() => void s.refresh()}
                />
              </div>
            )}
          </article>
        );
      })}
      </>
      )}
      {cancelTarget && (
        <SellerCancelDialog
          target={cancelTarget}
          busy={s.busy}
          onClose={() => setCancelTarget(null)}
          onConfirm={async reason => {
            const currentTarget = cancelTarget;
            const ok = await s.run(async () => {
              if (currentTarget.kind === 'preorder') {
                await preorderApi.sellerCancelPreorder(currentTarget.orderId, reason);
              } else {
                await api.cancelOrderBySeller(currentTarget.orderId, reason);
              }
              await syncAllJourneysFromBackend();
              await s.refresh();
            });
            if (ok) {
              setCancelTarget(null);
              setPreorderNotice(
                `Đã hủy đơn #${currentTarget.orderId} (lý do: "${reason}"). Tiền đã tự động hoàn 100% về Ví FarmGoPay của người mua và chuyển sang Lịch sử.`
              );
            }
          }}
        />
      )}
    </>
  );
}
