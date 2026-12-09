import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { Commodity, MarketPriceSnapshot, PriceApprovalStatus, ProductListing, ReferencePriceBand } from '../../types';
import {
  getBusinessProfiles,
  getCommodities,
  getDemoSession,
  getMarketPriceFeed,
  getReferencePriceBands,
  getSupplierListings,
  getSupplierYieldSummary,
  getSuppliers,
  subscribeDemoData,
  deleteProduct,
  toggleApprovedLotSelling,
  GRADE_META,
  PRICE_STATUS_META,
  evaluatePriceBand,
  resolveLotPriceStatus,
  roundTo500,
} from '../../services/demoService';
import type { SupplierYieldSummary } from '../../services/governanceService';
import { LoadingSpinner, ErrorMessage } from '../../components/shared/Feedback';
import { money } from '../../components/shared/useCatalog';
import { LucideIcon } from '../../components/shared/LucideIcon';
import { SetLotPricingModal } from './SetLotPricingModal';
import { LotPriceResponseModal, type LotModalMode } from './LotPriceResponseModal';
import './seller-pricing.css';

type MainTab =
  | 'ALL'
  | 'PENDING_CONFIRMATION'
  | 'NEED_DISCUSSION'
  | 'APPROVED'
  | 'REJECTED';

type ExtendedFilter =
  | 'ALL_8'
  | 'PRICE_REVISION_REQUESTED'
  | 'REVISION_SUBMITTED'
  | 'ACTIVE_SELLING'
  | 'SOLD_OUT';

export function ListingsPage() {
  const [params] = useSearchParams();
  const [mainTab, setMainTab] = useState<MainTab>('ALL');
  const [extFilter, setExtFilter] = useState<ExtendedFilter>('ALL_8');
  const [searchTerm, setSearchTerm] = useState(params.get('q') || '');

  const [listings, setListings] = useState<ProductListing[]>([]);
  const [commodities, setCommodities] = useState<Commodity[]>([]);
  const [marketSnapshots, setMarketSnapshots] = useState<MarketPriceSnapshot[]>([]);
  const [referenceBands, setReferenceBands] = useState<ReferencePriceBand[]>([]);
  const [showMarketStrip, setShowMarketStrip] = useState(true);
  const [selectedCommodityForNew, setSelectedCommodityForNew] = useState<string | undefined>();
  const [supplierId, setSupplierId] = useState('supplier-1');
  const [supplierName, setSupplierName] = useState('');
  const [supplierRegion, setSupplierRegion] = useState('Gia Lai / Tây Nguyên');
  const [canSell, setCanSell] = useState(true);
  const [gateMessage, setGateMessage] = useState('');
  const [yieldSummary, setYieldSummary] = useState<SupplierYieldSummary>();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState('');
  const [revision, setRevision] = useState(0);

  const [createOpen, setCreateOpen] = useState(false);
  const [responseModal, setResponseModal] = useState<{ lot: ProductListing; mode: LotModalMode } | null>(null);

  useEffect(() => {
    let disposed = false;
    let request = 0;
    const load = async () => {
      const current = ++request;
      try {
        const session = await getDemoSession();
        const activeId = session.activeSupplierId || 'supplier-1';
        const [products, suppliers, comms, profiles, yieldInfo, marketFeed, bands] = await Promise.all([
          getSupplierListings(activeId),
          getSuppliers(),
          getCommodities(),
          getBusinessProfiles(),
          getSupplierYieldSummary(activeId),
          getMarketPriceFeed(),
          getReferencePriceBands(),
        ]);
        if (!disposed && current === request) {
          const prof = profiles.find(p => p.id === activeId && p.role === 'SUPPLIER');
          const approved =
            Boolean(prof) &&
            prof?.status === 'APPROVED' &&
            (!prof.layer1Status || prof.layer1Status === 'APPROVED') &&
            (!prof.layer2Status || prof.layer2Status === 'APPROVED');
          const sup = suppliers.find(item => item.id === activeId);
          setSupplierId(activeId);
          setSupplierName(sup?.name || 'Nhà vườn đối tác');
          setSupplierRegion(sup?.regionLabel || 'Gia Lai / Tây Nguyên');
          setCanSell(approved);
          setGateMessage(
            approved
              ? ''
              : prof?.status === 'REJECTED'
              ? `Hồ sơ chưa đạt (${prof.rejectionReason || 'cần bổ sung'}). Vui lòng cập nhật ở Hồ sơ nhà vườn.`
              : 'Hồ sơ đang chờ Admin duyệt Lớp 1 & Lớp 2 trước khi được phép đăng lô bán (Lớp 3).'
          );
          setYieldSummary(yieldInfo);
          setCommodities(comms);
          setListings(products);
          setMarketSnapshots(marketFeed.snapshots || []);
          setReferenceBands(bands);
          setError(undefined);
        }
      } catch (err) {
        if (!disposed && current === request) {
          setError(err instanceof Error ? err.message : 'Không tải được danh sách lô hàng.');
        }
      } finally {
        if (!disposed && current === request) setLoading(false);
      }
    };

    const unsubscribe = subscribeDemoData(event => {
      if (event.type === 'SESSION_CHANGED' || event.type === 'RESET') {
        setListings([]);
        setLoading(true);
      }
      void load();
    });
    void load();
    return () => {
      disposed = true;
      unsubscribe();
    };
  }, [revision]);

  const counts = useMemo(() => {
    const map: Record<PriceApprovalStatus, number> = {
      PENDING_CONFIRMATION: 0,
      NEED_DISCUSSION: 0,
      PRICE_REVISION_REQUESTED: 0,
      REVISION_SUBMITTED: 0,
      APPROVED: 0,
      ACTIVE_SELLING: 0,
      SOLD_OUT: 0,
      REJECTED: 0,
    };
    for (const item of listings) {
      map[resolveLotPriceStatus(item)] += 1;
    }
    return map;
  }, [listings]);

  const kpiNeedSupplier = counts.NEED_DISCUSSION + counts.PRICE_REVISION_REQUESTED;
  const kpiWaitingAdmin = counts.PENDING_CONFIRMATION + counts.REVISION_SUBMITTED;
  const kpiApprovedGroup = counts.APPROVED + counts.ACTIVE_SELLING + counts.SOLD_OUT;

  const filteredListings = useMemo(() => {
    const q = searchTerm.trim().toLocaleLowerCase('vi');
    return listings.filter(item => {
      const status = resolveLotPriceStatus(item);
      let matchesTab = true;
      if (mainTab !== 'ALL') {
        matchesTab = status === mainTab;
      } else if (extFilter !== 'ALL_8') {
        matchesTab = status === extFilter;
      }
      const matchesQuery =
        !q ||
        `${item.name} ${item.lotCode || ''} ${item.id} ${item.originLabel || ''}`
          .toLocaleLowerCase('vi')
          .includes(q);
      return matchesTab && matchesQuery;
    });
  }, [listings, mainTab, extFilter, searchTerm]);

  const handleToggleSelling = async (lot: ProductListing) => {
    const status = resolveLotPriceStatus(lot);
    setBusy(lot.id);
    try {
      await toggleApprovedLotSelling(supplierId, lot.id, status !== 'ACTIVE_SELLING');
      setRevision(v => v + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không cập nhật được trạng thái mở bán.');
    } finally {
      setBusy('');
    }
  };

  const handleDelete = async (lot: ProductListing) => {
    if (!window.confirm(`Xóa lô "${lot.name} ${lot.lotCode || ''}" khỏi danh sách?`)) return;
    setBusy(lot.id);
    try {
      await deleteProduct(lot.id);
      setRevision(v => v + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không xóa được lô hàng.');
    } finally {
      setBusy('');
    }
  };

  return (
    <>
      <div className="page-heading" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16, marginBottom: 18 }}>
        <div>
          <h1 style={{ fontSize: '1.6rem', fontWeight: 800, color: '#0f172a', margin: '0 0 4px' }}>
            Quản Lý Lô Hàng &amp; Trạng Thái Duyệt FARMGO
          </h1>
          <p style={{ color: '#64748b', margin: 0, fontSize: '0.9rem' }}>
            {supplierName} · Nông dân chủ động set giá theo bậc sỉ, gửi Admin FARMGO xét duyệt trước khi mở bán trên Chợ Sỉ.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Link to="/supplier/new" className="fg-btn-outline">
            Form chi tiết cũ
          </Link>
          {canSell ? (
            <button type="button" className="fg-btn-approve" onClick={() => setCreateOpen(true)}>
              <LucideIcon name="plus" size={16} /> Đăng Lô Nông Sản Mới
            </button>
          ) : (
            <Link to="/supplier/profile" className="fg-btn-outline">
              Hoàn tất duyệt Lớp 1 &amp; 2 để mở bán
            </Link>
          )}
        </div>
      </div>

      {!loading && !canSell && (
        <div className="fg-feedback is-error" role="alert">
          {gateMessage}
        </div>
      )}

      {/* 4 KPI Summary Cards */}
      <section className="fg-pricing-kpis" aria-label="Tổng quan trạng thái lô hàng">
        <div className="fg-kpi-card">
          <span className="fg-kpi-label">Tổng số lô hàng</span>
          <strong className="fg-kpi-value">{listings.length} lô</strong>
          <span className="fg-kpi-sub">Đầy đủ 8 trạng thái trong mục Tất cả</span>
        </div>
        <div className="fg-kpi-card is-rose">
          <span className="fg-kpi-label">Cần nhà vườn phản hồi giá</span>
          <strong className="fg-kpi-value">{kpiNeedSupplier} lô</strong>
          <span className="fg-kpi-sub">Chờ thảo luận &amp; Yêu cầu sửa giá</span>
        </div>
        <div className="fg-kpi-card is-amber">
          <span className="fg-kpi-label">Đang chờ Admin duyệt</span>
          <strong className="fg-kpi-value">{kpiWaitingAdmin} lô</strong>
          <span className="fg-kpi-sub">Chờ xác nhận &amp; Chờ xác nhận yêu cầu</span>
        </div>
        <div className="fg-kpi-card is-emerald">
          <span className="fg-kpi-label">Đã duyệt / Đang bán / Đã bán</span>
          <strong className="fg-kpi-value">{kpiApprovedGroup} lô</strong>
          <span className="fg-kpi-sub">Lô hàng đạt chuẩn &amp; đang giao dịch</span>
        </div>
      </section>

      {/* Color Legend Bar */}
      <div className="fg-legend-bar">
        <div className="fg-legend-items">
          <strong>Màu tên lô (tại Chờ xác nhận &amp; Chờ thảo luận):</strong>
          <span className="fg-legend-pill is-above">
            <span className="fg-dot is-above" /> Đỏ: Cao hơn mức đề xuất
          </span>
          <span className="fg-legend-pill is-below">
            <span className="fg-dot is-below" /> Vàng: Thấp hơn mức đề xuất
          </span>
          <span className="fg-legend-pill is-inrange">
            <span className="fg-dot is-inrange" /> Xanh lá: Nằm trong mức đề xuất
          </span>
        </div>
        {canSell && (
          <button type="button" className="fg-btn-approve" onClick={() => setCreateOpen(true)}>
            <LucideIcon name="plus" size={15} /> Đăng Lô Nông Sản Mới
          </button>
        )}
      </div>

      {!loading && yieldSummary && (
        <section className="fg-yield-panel" aria-label="Kiểm soát trần sản lượng Lớp 4" style={{ marginBottom: 16 }}>
          <div className="fg-row-between">
            <div>
              <strong>Kiểm soát trần sản lượng mùa vụ (Lớp 4)</strong>
              <p>
                Diện tích: {yieldSummary.farmAreaHa} ha · Trần tối đa: <strong>{yieldSummary.maxCapKg.toLocaleString('vi-VN')} kg</strong> · Đang mở bán: {yieldSummary.activeListingsKg.toLocaleString('vi-VN')} kg · Còn được đăng: <strong>{yieldSummary.remainingCapKg.toLocaleString('vi-VN')} kg</strong>
              </p>
            </div>
            <span className={`fg-status-pill is-${yieldSummary.isExceeded ? 'rejected' : yieldSummary.isNearCap ? 'pending' : 'approved'}`}>
              {yieldSummary.utilizationPercent}% trần vụ
            </span>
          </div>
        </section>
      )}

      {error && <ErrorMessage message={error} onRetry={() => setRevision(v => v + 1)} />}

      {/* Market Suggested Price Strip for Seller */}
      {!loading && marketSnapshots.length > 0 && (
        <section className="fg-filter-card" aria-label="Giá gợi ý thị trường hôm nay">
          <div className="fg-filter-row">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: '0.9rem', color: '#0f172a' }}>
                Giá gợi ý thị trường hôm nay
              </strong>
              <span className="fg-status-badge tone-green">Nguồn: thitruongnongsan.gov.vn &amp; Admin FARMGO</span>
            </div>
            <button
              type="button"
              className="fg-btn-outline"
              onClick={() => setShowMarketStrip(prev => !prev)}
            >
              {showMarketStrip ? 'Thu gọn bảng giá' : `Xem ${marketSnapshots.length} mặt hàng`}
            </button>
          </div>

          {showMarketStrip && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(215px, 1fr))',
                gap: 10,
              }}
            >
              {marketSnapshots.slice(0, 8).map(snap => {
                const band = referenceBands.find(
                  b => b.commodityId === snap.commodityId && b.grade === 'GRADE_1'
                );
                return (
                  <div
                    key={snap.commodityId}
                    style={{
                      border: '1px solid #e2e8f0',
                      borderRadius: 10,
                      padding: '10px 12px',
                      background: '#f8fafc',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <strong style={{ fontSize: '0.86rem', color: '#0f172a' }}>{snap.commodityName}</strong>
                      <span
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          color:
                            snap.changePercent > 0
                              ? '#dc2626'
                              : snap.changePercent < 0
                              ? '#15803d'
                              : '#64748b',
                        }}
                      >
                        {snap.changePercent > 0 ? `+${snap.changePercent}%` : `${snap.changePercent}%`}
                      </span>
                    </div>
                    <div style={{ fontSize: '1rem', fontWeight: 800, color: '#15803d' }}>
                      {money(snap.marketPriceVnd)}/kg
                    </div>
                    {band && (
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                        Khung Loại 1: {money(band.minPricePerKg)} – {money(band.maxPricePerKg)}
                      </div>
                    )}
                    {canSell && (
                      <button
                        type="button"
                        className="fg-btn-outline"
                        style={{ marginTop: 4, padding: '5px 8px', fontSize: '0.74rem' }}
                        onClick={() => {
                          setSelectedCommodityForNew(snap.commodityId);
                          setCreateOpen(true);
                        }}
                      >
                        + Đăng lô theo giá này
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Filter Bar */}
      <section className="fg-filter-card" aria-label="Bộ lọc trạng thái lô hàng">
        <div className="fg-filter-row">
          <div className="fg-tab-group">
            {(
              [
                ['ALL', 'Tất cả', listings.length],
                ['PENDING_CONFIRMATION', 'Chờ xác nhận', counts.PENDING_CONFIRMATION],
                ['NEED_DISCUSSION', 'Chờ thảo luận', counts.NEED_DISCUSSION],
                ['APPROVED', 'Đã xác nhận', counts.APPROVED],
                ['REJECTED', 'Bị từ chối', counts.REJECTED],
              ] as [MainTab, string, number][]
            ).map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                className={`fg-tab-btn${mainTab === key ? ' is-active' : ''}`}
                onClick={() => {
                  setMainTab(key);
                  if (key !== 'ALL') setExtFilter('ALL_8');
                }}
              >
                {label} <span className="fg-tab-count">{count}</span>
              </button>
            ))}
          </div>

          <div className="fg-search-box">
            <span className="fg-search-icon">
              <LucideIcon name="search" size={15} />
            </span>
            <input
              type="search"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder="Tìm tên nông sản hoặc mã lô (#3, #7...)"
              aria-label="Tìm tên nông sản hoặc mã lô"
            />
          </div>
        </div>

        <div className="fg-subfilter-row">
          <span>Các trạng thái mở rộng trong mục Tất cả:</span>
          {(
            [
              ['ALL_8', 'Tất cả 8 trạng thái', ''],
              ['PRICE_REVISION_REQUESTED', `Yêu cầu sửa giá (${counts.PRICE_REVISION_REQUESTED})`, 'is-orange'],
              ['REVISION_SUBMITTED', `Chờ xác nhận yêu cầu (${counts.REVISION_SUBMITTED})`, 'is-indigo'],
              ['ACTIVE_SELLING', `Đang đăng bán (${counts.ACTIVE_SELLING})`, 'is-green'],
              ['SOLD_OUT', `Đã bán xong (${counts.SOLD_OUT})`, 'is-slate'],
            ] as [ExtendedFilter, string, string][]
          ).map(([key, label, toneClass]) => (
            <button
              key={key}
              type="button"
              className={`fg-subpill ${toneClass}${mainTab === 'ALL' && extFilter === key ? ' is-active' : ''}`}
              onClick={() => {
                setMainTab('ALL');
                setExtFilter(key);
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="fg-lock-note">
          <LucideIcon name="lock" size={13} />
          Trạng thái duyệt do <strong>Admin FARMGO</strong> xử lý; nhà vườn phản hồi tại <em>Chờ thảo luận</em> &amp; <em>Yêu cầu sửa giá</em>.
        </div>
      </section>

      {loading ? (
        <LoadingSpinner />
      ) : (
        <section className="fg-lot-table-wrap">
          <div style={{ overflowX: 'auto' }}>
            <table className="fg-lot-table">
              <thead>
                <tr>
                  <th>Lô nông sản, vùng &amp; phân loại</th>
                  <th>Giá đề xuất bán &amp; khung gợi ý</th>
                  <th>Trạng thái duyệt FARMGO</th>
                  <th>Độ chín &amp; chứng chỉ</th>
                  <th>Sản lượng (Tổng / Bán / Còn)</th>
                  <th style={{ textAlign: 'center' }}>Thao tác nhà vườn</th>
                </tr>
              </thead>
              <tbody>
                {filteredListings.map(lot => {
                  const status = resolveLotPriceStatus(lot);
                  const statusMeta = PRICE_STATUS_META[status];
                  const displayPrice = lot.proposedPricePerKg ?? lot.publicPricePerKg;
                  const band = evaluatePriceBand(displayPrice, lot.referenceMinPrice, lot.referenceMaxPrice);
                  const showColoredName =
                    status === 'PENDING_CONFIRMATION' ||
                    status === 'NEED_DISCUSSION' ||
                    status === 'PRICE_REVISION_REQUESTED' ||
                    status === 'REVISION_SUBMITTED';
                  const colorClass = showColoredName
                    ? band.position === 'ABOVE'
                      ? 'is-above'
                      : band.position === 'BELOW'
                      ? 'is-below'
                      : 'is-inrange'
                    : 'is-neutral';
                  const bandClass =
                    band.position === 'ABOVE'
                      ? 'is-above'
                      : band.position === 'BELOW'
                      ? 'is-below'
                      : 'is-inrange';

                  const totalKg = lot.totalKg ?? lot.availableKg;
                  const soldKg = lot.soldKg ?? Math.max(0, totalKg - lot.availableKg);

                  return (
                    <tr key={lot.id}>
                      <td>
                        <div className="fg-lot-identity">
                          <img
                            className="fg-lot-thumb"
                            src={lot.imageUrl || '/product-photos/avocado-034.webp'}
                            alt={lot.name}
                            onError={e => {
                              (e.currentTarget as HTMLImageElement).src = '/product-photos/avocado-034.webp';
                            }}
                          />
                          <div>
                            <span className={`fg-lot-name ${colorClass}`}>
                              {lot.name} • {lot.grade ? GRADE_META[lot.grade].shortLabel : lot.variety || 'Loại 1'}{' '}
                              {lot.lotCode ? `(${lot.lotCode})` : ''}
                            </span>
                            <div className="fg-lot-meta">
                              <LucideIcon name="mapPin" size={12} /> {lot.originLabel || 'Gia Lai / Tây Nguyên'}
                            </div>
                            {lot.priceSubmittedAt && (
                              <div className="fg-lot-meta">
                                {new Date(lot.priceSubmittedAt).toLocaleString('vi-VN', {
                                  day: '2-digit',
                                  month: '2-digit',
                                  year: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      <td>
                        <div style={{ fontSize: '0.76rem', color: '#64748b' }}>Giá đề xuất bán:</div>
                        <div className={`fg-price-main ${bandClass}`}>{money(displayPrice)}/kg</div>
                        {lot.wholesaleTiersEnabled && lot.wholesaleTiers && lot.wholesaleTiers.length > 0 && (
                          <div className="fg-tier-summary">
                            {lot.wholesaleTiers
                              .map(t => `${t.label.replace(/\s+/g, '')}: ${money(t.pricePerKg)}`)
                              .join(' | ')}
                          </div>
                        )}
                        {lot.referenceMinPrice && lot.referenceMaxPrice && (
                          <div className={`fg-band-chip ${bandClass}`}>
                            <span>
                              {band.position === 'IN_RANGE' ? '✓ ' : '⚠ '}
                              {band.badgeText}
                            </span>
                            <span>
                              ({money(lot.referenceMinPrice)} – {money(lot.referenceMaxPrice)} / kg)
                            </span>
                          </div>
                        )}
                        {(() => {
                          const snap = marketSnapshots.find(m => m.commodityId === lot.commodityId);
                          if (!snap) return null;
                          const factor = lot.grade ? GRADE_META[lot.grade].factor : 1;
                          const suggested = roundTo500(snap.marketPriceVnd * factor);
                          return (
                            <div style={{ fontSize: '0.73rem', color: '#475569', marginTop: 5 }}>
                              Gợi ý thị trường: <strong>{money(suggested)}/kg</strong>{' '}
                              <span
                                style={{
                                  fontWeight: 700,
                                  color: snap.changePercent > 0 ? '#dc2626' : snap.changePercent < 0 ? '#15803d' : '#64748b',
                                }}
                              >
                                ({snap.changePercent > 0 ? `+${snap.changePercent}%` : `${snap.changePercent}%`})
                              </span>
                            </div>
                          );
                        })()}
                      </td>

                      <td>
                        <span className={`fg-status-badge tone-${statusMeta.tone}`}>
                          {statusMeta.label}
                        </span>
                        <div className={`fg-status-note${status === 'NEED_DISCUSSION' || status === 'REJECTED' ? ' is-alert' : ''}`}>
                          {lot.adminPriceNote || statusMeta.description}
                        </div>
                      </td>

                      <td>
                        <div className="fg-ripeness-badge">
                          {lot.ripenessPercent ?? 85}% Chín
                        </div>
                        <div className="fg-cert-list">
                          {lot.certifications && lot.certifications.length > 0 ? (
                            lot.certifications.map(cert => (
                              <span key={cert} className="fg-cert-badge">
                                ● {cert}
                              </span>
                            ))
                          ) : (
                            <span style={{ fontSize: '0.76rem', color: '#94a3b8' }}>Không chứng chỉ</span>
                          )}
                        </div>
                      </td>

                      <td>
                        <div className="fg-qty-stack">
                          <div>Tổng: <strong>{totalKg.toLocaleString('vi-VN')} kg</strong></div>
                          <div>Bán: <strong>{soldKg.toLocaleString('vi-VN')} kg</strong></div>
                          <div>Còn: <strong>{lot.availableKg.toLocaleString('vi-VN')} kg</strong></div>
                          {lot.lotDepositVnd != null && lot.lotDepositVnd > 0 && (
                            <div style={{ color: '#0f766e', fontWeight: 600 }}>
                              Cọc lô ({Math.round((lot.lotDepositRate ?? 0.1) * 100)}%): <strong>{money(lot.lotDepositVnd)}</strong>
                            </div>
                          )}
                        </div>
                      </td>

                      <td>
                        <div className="fg-action-col">
                          {status === 'NEED_DISCUSSION' && (
                            <button
                              type="button"
                              className="fg-btn-discuss"
                              onClick={() => setResponseModal({ lot, mode: 'DISCUSSION_REPLY' })}
                            >
                              Thảo luận &amp; Nêu lý do
                            </button>
                          )}

                          {status === 'PRICE_REVISION_REQUESTED' && (
                            <button
                              type="button"
                              className="fg-btn-revise"
                              onClick={() => setResponseModal({ lot, mode: 'PRICE_REVISION' })}
                            >
                              Sửa giá theo yêu cầu
                            </button>
                          )}

                          {(status === 'PENDING_CONFIRMATION' || status === 'REVISION_SUBMITTED') && (
                            <span className="fg-locked-label">
                              <LucideIcon name="lock" size={12} /> Duyệt bởi Admin
                            </span>
                          )}

                          {(status === 'APPROVED' || status === 'ACTIVE_SELLING') && (
                            <button
                              type="button"
                              className={status === 'ACTIVE_SELLING' ? 'fg-btn-outline' : 'fg-btn-approve'}
                              disabled={busy === lot.id}
                              onClick={() => void handleToggleSelling(lot)}
                            >
                              {busy === lot.id ? '...' : status === 'ACTIVE_SELLING' ? 'Tạm ẩn khỏi sàn' : 'Mở bán ngay'}
                            </button>
                          )}

                          <button
                            type="button"
                            className="fg-btn-outline"
                            onClick={() => setResponseModal({ lot, mode: 'DETAIL' })}
                          >
                            Xem chi tiết
                          </button>

                          {status === 'REJECTED' && (
                            <button
                              type="button"
                              className="fg-btn-outline"
                              style={{ color: '#dc2626', borderColor: '#fecaca' }}
                              disabled={busy === lot.id}
                              onClick={() => void handleDelete(lot)}
                            >
                              Xóa lô
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {filteredListings.length === 0 && (
            <p style={{ textAlign: 'center', padding: '32px 16px', color: '#64748b', margin: 0 }}>
              Không có lô nông sản nào khớp với bộ lọc hiện tại.
            </p>
          )}
        </section>
      )}

      <SetLotPricingModal
        open={createOpen}
        supplierId={supplierId}
        defaultRegion={supplierRegion}
        commodities={commodities}
        initialCommodityId={selectedCommodityForNew}
        onClose={() => {
          setCreateOpen(false);
          setSelectedCommodityForNew(undefined);
        }}
        onSubmitted={() => setRevision(v => v + 1)}
      />

      {responseModal && (
        <LotPriceResponseModal
          lot={responseModal.lot}
          mode={responseModal.mode}
          supplierId={supplierId}
          onClose={() => setResponseModal(null)}
          onUpdated={() => setRevision(v => v + 1)}
        />
      )}
    </>
  );
}
