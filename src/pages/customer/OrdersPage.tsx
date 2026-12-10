import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import type { Order } from '../../types';
import {
  getBusinessProfiles,
  getClaims,
  getDemoClock,
  getDemoSession,
  getCustomerOrders,
} from '../../services/demoService';
import { getPreorderMarket } from '../../services/preorderService';
import { getActiveUserForRole } from '../../services/authService';
import { StatusBadge } from '../../components/shared/StatusBadge';
import { OrderJourneyTracker } from '../../components/shared/OrderJourneyTracker';
import { getOrderJourney, isOrderArchived, subscribeOrderJourneys, syncAllJourneysFromBackend } from '../../services/orderJourneyService';
import { LoadingSpinner, ErrorMessage } from '../../components/shared/Feedback';
import { LucideIcon } from '../../components/shared/LucideIcon';
import { money } from '../../components/shared/useCatalog';
import { useDemoData } from '../../components/shared/useDemoData';
import { OrderDetailContent } from './OrderDetailPage';
import { canClaim } from './orderClaimEligibility';
import type { PreorderStatus } from '../../types/preorder';
import './buyer-orders.css';

const fullDate = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const preorderStatusLabels: Record<PreorderStatus, string> = {
  PENDING: 'Chờ xác nhận',
  CONFIRMED: 'Chờ đặt cọc',
  DEPOSITED: 'Chờ nhà vườn xác nhận',
  SELLER_ACCEPTED: 'Đang chuẩn bị hàng',
  SELLER_CONFIRMED: 'Chờ vận chuyển',
  CANCELLED: 'Đã hủy bởi Nhà vườn',
};

type FilterKey = 'all' | 'pending' | 'pickup' | 'shipping' | 'refund' | 'cancelled';

const orderFilters: { key: FilterKey; label: string; statuses: Order['status'][] | null }[] = [
  { key: 'all', label: '1. Đang xử lý', statuses: null },
  { key: 'pending', label: '2. Chờ xác nhận', statuses: ['PLACED', 'AGGREGATED'] },
  { key: 'pickup', label: '3. Chờ lấy hàng', statuses: ['SUPPLIER_CONFIRMED'] },
  { key: 'shipping', label: '4. Chờ giao hàng', statuses: ['AT_HUB', 'DISPATCHED'] },
  { key: 'refund', label: '5. Trả hàng / Hoàn tiền', statuses: [] },
  { key: 'cancelled', label: '6. Đã hủy', statuses: ['CANCELLED'] },
];

function normalizeSearch(value: string) {
  return value
    .toLocaleLowerCase('vi')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/#/g, '')
    .trim();
}

export function OrdersPage() {
  const [detailId, setDetailId] = useState<string>();
  const [expandedJourneyId, setExpandedJourneyId] = useState<string | null>(null);
  const [journeyRev, setJourneyRev] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    void syncAllJourneysFromBackend();
    return subscribeOrderJourneys(() => setJourneyRev(r => r + 1));
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!detailId || !dialog) return;
    const trigger = document.activeElement;
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    dialog.showModal();
    root.style.overflow = 'hidden';
    return () => {
      if (dialog.open) dialog.close();
      root.style.overflow = previousOverflow;
      if (trigger instanceof HTMLElement) trigger.focus({ preventScroll: true });
    };
  }, [detailId]);

  function openDetail(event: MouseEvent<HTMLAnchorElement>, id: string) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    setDetailId(id);
  }

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState(orderFilters[0]);
  const searchInput = useRef<HTMLInputElement>(null);
  const clearSearch = () => {
    setQuery('');
    searchInput.current?.focus();
  };

  const s = useDemoData(async () => {
    const session = await getDemoSession();
    const activeBuyer = getActiveUserForRole('BUYER');
    const customerId = activeBuyer?.id || session.activeCustomerId || 'customer-1';
    const [orders, now, claims, profiles, preorderMarket] = await Promise.all([
      getCustomerOrders(customerId),
      getDemoClock(),
      getClaims(),
      getBusinessProfiles().catch(() => []),
      getPreorderMarket('buyer').catch(() => ({ lots: [], orders: [] })),
    ]);
    const profile = profiles.find(p => p.id === customerId);
    return {
      customerId,
      activeBuyer,
      profile,
      orders,
      now,
      claims,
      preorderLots: preorderMarket.lots,
      preorders: preorderMarket.orders,
      isBuyer: session.role === 'CUSTOMER',
    };
  });

  const { data, error } = s;

  void journeyRev;
  const claimedOrderIds = new Set((data?.claims ?? []).map(c => c.orderId));
  const keyword = normalizeSearch(query);
  const activeOrders = (data?.orders ?? []).filter(order => !isOrderArchived(order.id, order.status));
  const cancelledOrders = (data?.orders ?? []).filter(
    order => order.status === 'CANCELLED' || getOrderJourney(order.id, order.status).cancelledByTimeout
  );

  const sourceList = filter.key === 'cancelled' ? cancelledOrders : activeOrders;
  const visibleOrders =
    sourceList.filter(order => {
      if (filter.key === 'cancelled') {
        // already filtered to cancelledOrders
      } else if (filter.key === 'refund') {
        if (!claimedOrderIds.has(order.id)) return false;
      } else if (filter.statuses && !filter.statuses.includes(order.status)) {
        return false;
      }
      if (!keyword) return true;
      return [
        order.id,
        ...order.items.flatMap(item => [item.productName, item.supplierName ?? '']),
      ].some(value => normalizeSearch(value).includes(keyword));
    }) ?? [];

  const businessName =
    data?.activeBuyer?.name ||
    data?.profile?.businessName ||
    data?.activeBuyer?.companyName ||
    'Khách hàng Doanh nghiệp F&B';
  const contactName = data?.profile?.contactName || data?.activeBuyer?.name || 'Quản lý thu mua';
  const phone = data?.profile?.phone || data?.activeBuyer?.phone || '028 7108 2828';
  const taxCode = data?.profile?.taxCode || data?.activeBuyer?.taxCode || 'Chưa cập nhật';
  const avatarChar = (businessName.trim()[0] || 'F').toUpperCase();

  const totalOrderSpendVnd = (data?.orders ?? []).filter(o => o.status !== 'CANCELLED').reduce((sum, o) => sum + o.totalVnd, 0);
  const totalPreorderSpendVnd = (data?.preorders ?? []).filter(p => p.status !== 'CANCELLED').reduce((sum, p) => sum + p.depositVnd, 0);
  const totalSpendVnd = totalOrderSpendVnd + totalPreorderSpendVnd;

  return (
    <div className="buyer-orders buyer-history-overview">
      {error && <ErrorMessage message={error} onRetry={() => window.location.reload()} />}
      {!data && !error && <LoadingSpinner />}

      {data && (
        <>
          {/* 1. Header Hồ sơ F&B */}
          <section className="buyer-ov-profile-card" aria-label="Thông tin tài khoản F&B">
            <div className="buyer-ov-profile-left">
              <div className="buyer-ov-avatar" aria-hidden="true">
                {avatarChar}
              </div>
              <div className="buyer-ov-identity">
                <h1>{businessName}</h1>
                <p className="buyer-ov-meta">
                  <span>Đại diện: {contactName}</span>
                  <span className="meta-sep">|</span>
                  <span>SĐT: {phone}</span>
                  <span className="meta-sep">|</span>
                  <span>
                    MST: <strong>{taxCode}</strong>
                  </span>
                </p>
                <span className="buyer-ov-verified-badge">Đã xác minh GPKD B2B</span>
              </div>
            </div>
            <div className="buyer-ov-profile-actions">
              <Link className="btn-ov-outline" to="/customer/profile">
                Sửa hồ sơ / MST
              </Link>
              <Link className="btn-ov-outline" to="/login">
                Đổi Tư Cách
              </Link>
            </div>
          </section>

          {/* 2. 3 Thẻ KPI Tổng Quan */}
          <section className="buyer-ov-kpi-grid" aria-label="Tổng quan lịch sử mua hàng">
            <article className="buyer-ov-kpi-card">
              <span className="kpi-label">TỔNG SỐ ĐƠN ĐÃ ĐẶT</span>
              <strong className="kpi-value">{data.orders.length} Đơn</strong>
            </article>
            <article className="buyer-ov-kpi-card is-highlight">
              <span className="kpi-label">TỔNG SỐ ĐƠN ĐÃ ĐẶT TRƯỚC</span>
              <strong className="kpi-value">{data.preorders.length} Đơn</strong>
              <Link to="/customer/preorders" className="kpi-sublink">
                Xem hợp đồng cọc →
              </Link>
            </article>
            <article className="buyer-ov-kpi-card">
              <span className="kpi-label">TỔNG CHI PHÍ ĐÃ ĐẶT</span>
              <strong className="kpi-value is-money">{money(totalSpendVnd)}</strong>
            </article>
          </section>

          {/* 3. Danh Sách Đơn Đã Đặt Trước */}
          <section className="buyer-ov-preorders-card" aria-label="Danh sách đơn đã đặt trước">
            <header className="buyer-ov-section-head">
              <h2>
                <LucideIcon name="clipboardList" size={18} color="#15803d" /> Danh Sách Đơn Đã Đặt Trước ( {data.preorders.length} )
              </h2>
              <Link to="/customer/preorders" className="buyer-ov-section-link">
                Quản lý đặt trước →
              </Link>
            </header>

            {data.preorders.length === 0 ? (
              <div className="buyer-ov-preorder-empty">
                <span>Bạn chưa có đơn đặt trước nông sản theo mùa vụ.</span>
                <Link to="/customer/preorders">Khám phá lô thu hoạch sắp tới →</Link>
              </div>
            ) : (
              <div className="buyer-ov-preorder-list">
                {data.preorders.map(po => {
                  const lot = data.preorderLots.find(l => l.id === po.lotId);
                  return (
                    <Link
                      key={po.id}
                      to={`/customer/preorders?order=${encodeURIComponent(po.id)}`}
                      className="buyer-ov-preorder-row"
                    >
                      <div className="preorder-row-main">
                        <strong>
                          <span className="preorder-lot-code">{lot?.id || po.id}</span> — {lot?.productName || 'Nông sản đặt trước'} ({po.quantityKg.toLocaleString('vi-VN')} kg)
                        </strong>
                        <span>
                          Nhà vườn: {lot?.supplierName || 'Nhà vườn liên kết FARMGO'} |{' '}
                          {po.status === 'CANCELLED' ? (
                            <span style={{ color: '#b91c1c' }}>
                              Đã hoàn cọc {money(po.depositVnd)}{po.cancelReason ? ` · Lý do: ${po.cancelReason}` : ''}
                            </span>
                          ) : (
                            <>Cọc: <strong>{money(po.depositVnd)}</strong></>
                          )}
                        </span>
                      </div>
                      <span
                        className="preorder-status-pill"
                        style={po.status === 'CANCELLED' ? { background: '#fee2e2', color: '#b91c1c' } : undefined}
                      >
                        {preorderStatusLabels[po.status] || po.status}
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>

          {/* 4. Lịch Sử Mua Hàng & Đơn Hàng */}
          <section className="buyer-ov-history-card" aria-label="Lịch sử mua hàng và đơn hàng">
            <header className="buyer-ov-history-head">
              <h2>
                <LucideIcon name="clock" size={18} color="#15803d" /> Lịch Sử Mua Hàng &amp; Đơn Hàng
              </h2>
              <div className="buyer-ov-history-tools">
                <div className="buyer-ov-search">
                  <input
                    id="buyer-order-search"
                    ref={searchInput}
                    type="search"
                    placeholder="Tìm mã đơn, nông sản, nhà vườn..."
                    value={query}
                    onChange={event => setQuery(event.target.value)}
                  />
                  {query && (
                    <button type="button" onClick={clearSearch}>
                      Xóa
                    </button>
                  )}
                </div>
                <Link className="btn-ov-new-order" to="/customer/catalog">
                  + Đặt thêm đơn
                </Link>
              </div>
            </header>

            <div className="buyer-ov-filter-pills" role="group" aria-label="Trạng thái đơn hàng">
              {orderFilters.map(option => (
                <button
                  key={option.key}
                  type="button"
                  className={`buyer-ov-pill ${option.key === filter.key ? 'is-active' : ''}`}
                  aria-pressed={option.key === filter.key}
                  onClick={() => setFilter(option)}
                >
                  {option.label}
                  {option.key === 'all' && ` (${activeOrders.length})`}
                  {option.key === 'cancelled' && ` (${cancelledOrders.length})`}
                </button>
              ))}
            </div>

            {visibleOrders.length === 0 ? (
              <div className="buyer-ov-empty">
                <p>
                  {!data.orders.length && !keyword && filter.key === 'all'
                    ? 'Bạn chưa có đơn hàng nào.'
                    : 'Không tìm thấy đơn hàng phù hợp bộ lọc.'}
                </p>
                {query && (
                  <button type="button" className="btn-ov-outline" onClick={clearSearch}>
                    Xóa từ khóa
                  </button>
                )}
                {!data.orders.length && !keyword && filter.key === 'all' && (
                  <Link className="btn-ov-new-order" to="/customer/catalog">
                    Khám phá chợ nông sản
                  </Link>
                )}
              </div>
            ) : (
              <div className="fg-ol-list">
                {visibleOrders.map(order => {
                  const totalKg = order.items.reduce((sum, i) => sum + i.quantityKg, 0);
                  const firstItem = order.items[0];
                  const extraCount = Math.max(0, order.items.length - 1);
                  const supplierNames = [
                    ...new Set(order.items.map(i => i.supplierName).filter(Boolean)),
                  ];
                  const supplierLabel =
                    supplierNames.length > 0 ? supplierNames.join(', ') : 'Nhà Vườn Chú Sáu';
                  const placedDate = order.placedAt
                    ? fullDate.format(new Date(order.placedAt))
                    : '—';
                  const detailPath = `/customer/orders/${order.id}`;
                  const totalSaved =
                    (order.shippingDiscountVnd ?? 0) + (order.orderDiscountVnd ?? 0);
                  const isOpen = expandedJourneyId === order.id;
                  const isCancelled = order.status === 'CANCELLED';
                  const deliveryLabel = order.deliveryDate
                    ? `Giao ${order.deliveryDate.split('-').reverse().join('/')} · ${order.deliverySlot === 'AFTERNOON' ? '13:00–15:00' : '05:00–07:00'}`
                    : placedDate;

                  return (
                    <article
                      className={`fg-ol-item ${isOpen ? 'is-open' : ''} ${isCancelled ? 'is-cancelled' : ''}`}
                      key={order.id}
                    >
                      <button
                        type="button"
                        className="fg-ol-summary"
                        aria-expanded={isOpen}
                        onClick={() =>
                          setExpandedJourneyId(prev => (prev === order.id ? null : order.id))
                        }
                      >
                        <div className="fg-ol-main">
                          <div className="fg-ol-top">
                            <span className="fg-ol-id">{order.id.toUpperCase()}</span>
                            <StatusBadge status={order.status} />
                          </div>
                          <div className="fg-ol-meta">
                            <span className="fg-ol-product">
                              {totalKg.toLocaleString('vi-VN')} kg {firstItem?.productName || 'Nông sản B2B'}
                              {extraCount > 0 ? ` (+${extraCount} món)` : ''}
                            </span>
                            <span className="fg-ol-sep">·</span>
                            <span>{supplierLabel}</span>
                          </div>
                        </div>
                        <div className="fg-ol-right">
                          <div className="fg-ol-price-col">
                            <span className="fg-ol-price">{money(order.totalVnd)}</span>
                            <span className="fg-ol-date">{deliveryLabel}</span>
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
                              <h3>Nhà vườn</h3>
                              <p><b>{supplierLabel}</b></p>
                              <p>Đặt ngày: {placedDate}</p>
                            </section>
                            <section>
                              <h3>Sản phẩm ({order.items.length} món)</h3>
                              <ul>
                                {order.items.map(item => (
                                  <li key={item.productId || item.productName}>
                                    <b>{item.productName}</b>
                                    <span>{item.quantityKg.toLocaleString('vi-VN')} kg · {money(item.lineTotalVnd)}</span>
                                  </li>
                                ))}
                              </ul>
                            </section>
                            <section>
                              <h3>Giao nhận &amp; Thanh toán</h3>
                              <p>{deliveryLabel}</p>
                              <p>Tổng cộng: <b>{money(order.totalVnd)}</b></p>
                              {totalSaved > 0 && (
                                <p style={{ color: '#15803d', fontWeight: 600 }}>
                                  Voucher giảm -{money(totalSaved)}
                                </p>
                              )}
                            </section>
                          </div>

                          <div className="fg-ol-actions">
                            <span className="fg-ol-actions-meta">
                              Mã đơn: <b>{order.id.toUpperCase()}</b>
                            </span>
                            <div className="fg-ol-actions-btns">
                              {data.isBuyer && canClaim(order, data.claims, data.now) && (
                                <Link
                                  className="btn-ov-outline is-sm"
                                  to={`/customer/claims?orderId=${encodeURIComponent(order.id)}`}
                                >
                                  Gửi khiếu nại
                                </Link>
                              )}
                              <Link
                                className="btn-ov-detail"
                                to={detailPath}
                                aria-haspopup="dialog"
                                onClick={event => openDetail(event, order.id)}
                              >
                                Xem chi tiết đơn ›
                              </Link>
                            </div>
                          </div>

                          <OrderJourneyTracker
                            orderId={order.id}
                            role="BUYER"
                            actorName={businessName}
                            orderStatus={order.status}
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
              </div>
            )}
          </section>
        </>
      )}

      {detailId && (
        <dialog
          ref={dialogRef}
          className="buyer-detail-dialog"
          aria-labelledby="buyer-detail-title"
          onCancel={event => {
            event.preventDefault();
            setDetailId(undefined);
          }}
          onClick={event => {
            if (event.target === event.currentTarget) setDetailId(undefined);
          }}
        >
          <div className="buyer-detail-shell">
            <header className="buyer-detail-dialog-header">
              <h2 id="buyer-detail-title">Thông tin đơn hàng</h2>
              <button
                type="button"
                className="btn-secondary"
                autoFocus
                onClick={() => setDetailId(undefined)}
              >
                Đóng
              </button>
            </header>
            <div className="buyer-detail-scroll">
              <OrderDetailContent id={detailId} />
            </div>
          </div>
        </dialog>
      )}
    </div>
  );
}
