import { useEffect, useMemo, useState } from 'react';
import type {
  AdminPriceDecision,
  LotGrade,
  PriceApprovalStatus,
  PriceBandPosition,
  ProductListing,
  ReferencePriceBand,
} from '../../types';
import {
  GRADE_META,
  PRICE_STATUS_META,
  evaluatePriceBand,
  getAllPricingLots,
  getReferencePriceBands,
  resolveLotPriceStatus,
  reviewProductPrice,
  subscribeDemoData,
  updateReferencePriceBand,
} from '../../services/demoService';
import { HubProductGallery } from '../../components/shared/HubProductPhotos';
import { ErrorMessage, LoadingSpinner } from '../../components/shared/Feedback';
import { money } from '../../components/shared/useCatalog';
import { LucideIcon } from '../../components/shared/LucideIcon';
import { MarketPriceMonitorPanel } from './MarketPriceMonitorPanel';
import '../supplier/seller-pricing.css';

type AdminLot = ProductListing & { supplierName: string; supplierRegion: string };
type AdminView = 'APPROVALS' | 'MARKET_MONITOR' | 'REFERENCE_BANDS' | 'GALLERY';
type StatusFilter = 'ACTION_NEEDED' | 'ALL' | PriceApprovalStatus;

function AdminReviewModal({
  lot,
  onClose,
  onSaved,
}: {
  lot: AdminLot | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const currentProposed = lot?.proposedPricePerKg ?? lot?.publicPricePerKg ?? 20000;
  const [decision, setDecision] = useState<AdminPriceDecision>('APPROVE_AND_LIST');
  const [finalPriceText, setFinalPriceText] = useState(String(currentProposed));
  const [suggestedPriceText, setSuggestedPriceText] = useState(
    String(
      lot?.referenceMinPrice && lot?.referenceMaxPrice
        ? Math.round((lot.referenceMinPrice + lot.referenceMaxPrice) / 2 / 500) * 500
        : currentProposed
    )
  );
  const finalPrice = Number(finalPriceText) || 0;
  const suggestedPrice = Number(suggestedPriceText) || 0;
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  if (!lot) return null;

  const status = resolveLotPriceStatus(lot);
  const statusMeta = PRICE_STATUS_META[status];
  const band = evaluatePriceBand(currentProposed, lot.referenceMinPrice, lot.referenceMaxPrice);
  const bandClass =
    band.position === 'ABOVE' ? 'is-above' : band.position === 'BELOW' ? 'is-below' : 'is-inrange';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(undefined);
    try {
      await reviewProductPrice({
        productId: lot.id,
        decision,
        note,
        finalPricePerKg:
          decision === 'APPROVE_AND_LIST' || decision === 'APPROVE_ONLY' ? finalPrice : undefined,
        suggestedPricePerKg: decision === 'REQUEST_REVISION' ? suggestedPrice : undefined,
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không xử lý được quyết định duyệt giá.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fg-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="admin-review-title">
      <form className="fg-modal-dialog is-narrow" onSubmit={handleSubmit}>
        <div className="fg-modal-header">
          <div>
            <h2 id="admin-review-title">
              Thẩm định giá — {lot.name} {lot.lotCode || ''}
            </h2>
            <p>
              {lot.supplierName} · {lot.originLabel || lot.supplierRegion} ·{' '}
              {lot.grade ? GRADE_META[lot.grade].label : lot.variety || 'Chuẩn sỉ'}
            </p>
          </div>
          <button type="button" className="fg-modal-close" onClick={onClose} aria-label="Đóng">
            <LucideIcon name="x" size={16} />
          </button>
        </div>

        <div className="fg-modal-body">
          {error && <div className="fg-band-alert is-above" role="alert">{error}</div>}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <span className={`fg-status-badge tone-${statusMeta.tone}`}>{statusMeta.label}</span>
            <span className={`fg-band-chip ${bandClass}`} style={{ marginTop: 0 }}>
              {band.badgeText}
              {lot.referenceMinPrice && lot.referenceMaxPrice
                ? ` (${money(lot.referenceMinPrice)} – ${money(lot.referenceMaxPrice)})`
                : ''}
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
            <div className="fg-kpi-card" style={{ padding: 12 }}>
              <span className="fg-kpi-label">Giá nhà vườn gửi</span>
              <strong style={{ fontSize: '1.1rem', color: '#0f172a' }}>{money(currentProposed)}/kg</strong>
            </div>
            <div className="fg-kpi-card" style={{ padding: 12 }}>
              <span className="fg-kpi-label">Độ chín / Chứng chỉ</span>
              <strong style={{ fontSize: '0.92rem', color: '#0f172a' }}>
                {lot.ripenessPercent ?? 85}% · {lot.certifications?.length ? lot.certifications.join(', ') : 'Không'}
              </strong>
            </div>
            <div className="fg-kpi-card" style={{ padding: 12 }}>
              <span className="fg-kpi-label">Sản lượng lô</span>
              <strong style={{ fontSize: '1.1rem', color: '#0f172a' }}>
                {(lot.totalKg ?? lot.availableKg).toLocaleString('vi-VN')} kg
              </strong>
              {lot.lotDepositVnd != null && lot.lotDepositVnd > 0 && (
                <div style={{ marginTop: '4px', fontSize: '0.8rem', color: '#0f766e', fontWeight: 600 }}>
                  Đặt cọc cả lô ({Math.round((lot.lotDepositRate ?? 0.1) * 100)}%): {money(lot.lotDepositVnd)}
                </div>
              )}
            </div>
          </div>

          {lot.wholesaleTiersEnabled && lot.wholesaleTiers && lot.wholesaleTiers.length > 0 && (
            <div style={{ fontSize: '0.82rem', color: '#475569', background: '#f8fafc', padding: '10px 12px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
              <strong>Bậc giá sỉ nhà vườn đăng ký:</strong>{' '}
              {lot.wholesaleTiers.map(t => `${t.label}: ${money(t.pricePerKg)}`).join(' · ')}
            </div>
          )}

          {lot.priceDiscussion && lot.priceDiscussion.length > 0 && (
            <div>
              <strong style={{ fontSize: '0.78rem', textTransform: 'uppercase', color: '#475569' }}>
                Trao đổi gần đây ({lot.priceDiscussion.length})
              </strong>
              <div className="fg-timeline" style={{ marginTop: 6 }}>
                {lot.priceDiscussion.map(entry => (
                  <div
                    key={entry.id}
                    className={`fg-timeline-item ${entry.authorRole === 'ADMIN' ? 'is-admin' : 'is-supplier'}`}
                  >
                    <div className="fg-timeline-meta">
                      <strong>{entry.authorName}</strong>
                      <span>{new Date(entry.createdAt).toLocaleString('vi-VN')}</span>
                    </div>
                    <div>{entry.message}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="fg-field">
            <label htmlFor="admin-decision">Quyết định của Admin FARMGO *</label>
            <select
              id="admin-decision"
              value={decision}
              onChange={e => setDecision(e.target.value as AdminPriceDecision)}
            >
              <option value="APPROVE_AND_LIST">Duyệt giá &amp; Mở bán ngay trên Chợ Sỉ</option>
              <option value="APPROVE_ONLY">Duyệt giá (chờ nhà vườn tự bật mở bán)</option>
              <option value="REQUEST_DISCUSSION">Chuyển Chờ thảo luận (yêu cầu nhà vườn nêu lý do)</option>
              <option value="REQUEST_REVISION">Yêu cầu sửa giá (gửi mức giá đề nghị)</option>
              <option value="REJECT">Từ chối lô hàng</option>
            </select>
          </div>

          {(decision === 'APPROVE_AND_LIST' || decision === 'APPROVE_ONLY') && (
            <div className="fg-field">
              <label htmlFor="admin-final-price">Giá chốt công khai (đ/kg)</label>
              <input
                id="admin-final-price"
                type="text"
                inputMode="numeric"
                value={finalPriceText}
                onChange={e => setFinalPriceText(e.target.value.replace(/[^\d]/g, ''))}
                onBlur={() => {
                  if (!finalPriceText) return;
                  setFinalPriceText(String(Math.max(1000, Number(finalPriceText) || 1000)));
                }}
              />
            </div>
          )}

          {decision === 'REQUEST_REVISION' && (
            <div className="fg-field">
              <label htmlFor="admin-suggested-price">Mức giá Admin đề nghị nhà vườn điều chỉnh (đ/kg)</label>
              <input
                id="admin-suggested-price"
                type="text"
                inputMode="numeric"
                value={suggestedPriceText}
                onChange={e => setSuggestedPriceText(e.target.value.replace(/[^\d]/g, ''))}
                onBlur={() => {
                  if (!suggestedPriceText) return;
                  setSuggestedPriceText(String(Math.max(1000, Number(suggestedPriceText) || 1000)));
                }}
              />
            </div>
          )}

          <div className="fg-field">
            <label htmlFor="admin-note">
              {decision === 'APPROVE_AND_LIST' || decision === 'APPROVE_ONLY'
                ? 'Ghi chú duyệt (tùy chọn)'
                : 'Nội dung trao đổi / Lý do gửi nhà vườn *'}
            </label>
            <textarea
              id="admin-note"
              rows={3}
              required={decision !== 'APPROVE_AND_LIST' && decision !== 'APPROVE_ONLY'}
              value={note}
              onChange={e => setNote(e.target.value)}
              placeholder={
                decision === 'REQUEST_DISCUSSION'
                  ? 'VD: Giá đề xuất cao hơn khung vùng +12%, vui lòng cung cấp lý do giống/chất lượng.'
                  : decision === 'REQUEST_REVISION'
                  ? 'VD: Nguồn cung tuần này dồi dào, đề nghị điều chỉnh về quanh mức gợi ý để dễ chốt đơn sỉ.'
                  : decision === 'REJECT'
                  ? 'VD: Giá vượt trần quá cao và không có chứng nhận chất lượng tương ứng.'
                  : 'VD: Giá hợp lý, đạt chuẩn mở bán Chợ Sỉ.'
              }
            />
          </div>
        </div>

        <div className="fg-modal-footer">
          <button type="button" className="fg-btn-outline" onClick={onClose} disabled={saving}>
            Hủy
          </button>
          <button
            type="submit"
            className={
              decision === 'REJECT' || decision === 'REQUEST_DISCUSSION'
                ? 'fg-btn-discuss'
                : decision === 'REQUEST_REVISION'
                ? 'fg-btn-revise'
                : 'fg-btn-approve'
            }
            disabled={saving}
          >
            {saving ? 'Đang lưu...' : 'Xác nhận quyết định'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function PricingPage() {
  const [view, setView] = useState<AdminView>('APPROVALS');
  const [lots, setLots] = useState<AdminLot[]>([]);
  const [bands, setBands] = useState<ReferencePriceBand[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ACTION_NEEDED');
  const [bandFilter, setBandFilter] = useState<'ALL' | PriceBandPosition>('ALL');
  const [gradeFilter, setGradeFilter] = useState<LotGrade>('GRADE_1');
  const [search, setSearch] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [busyId, setBusyId] = useState('');
  const [reviewLot, setReviewLot] = useState<AdminLot | null>(null);
  const [editingBandKey, setEditingBandKey] = useState<string | null>(null);
  const [bandDraft, setBandDraft] = useState({ min: 20000, max: 30000, region: '' });
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let disposed = false;
    const load = async () => {
      try {
        const [allLots, allBands] = await Promise.all([
          getAllPricingLots(),
          getReferencePriceBands(),
        ]);
        if (!disposed) {
          setLots(allLots);
          setBands(allBands);
          setError(undefined);
        }
      } catch (err) {
        if (!disposed) {
          setError(err instanceof Error ? err.message : 'Không tải được dữ liệu duyệt giá.');
        }
      } finally {
        if (!disposed) setLoading(false);
      }
    };
    const unsub = subscribeDemoData(() => void load());
    void load();
    return () => {
      disposed = true;
      unsub();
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
    for (const l of lots) map[resolveLotPriceStatus(l)] += 1;
    return map;
  }, [lots]);

  const actionNeededCount = counts.PENDING_CONFIRMATION + counts.REVISION_SUBMITTED;
  const negotiatingCount = counts.NEED_DISCUSSION + counts.PRICE_REVISION_REQUESTED;
  const liveCount = counts.APPROVED + counts.ACTIVE_SELLING;

  const filteredLots = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('vi');
    return lots.filter(lot => {
      const st = resolveLotPriceStatus(lot);
      const matchesStatus =
        statusFilter === 'ALL'
          ? true
          : statusFilter === 'ACTION_NEEDED'
          ? st === 'PENDING_CONFIRMATION' || st === 'REVISION_SUBMITTED'
          : st === statusFilter;
      const price = lot.proposedPricePerKg ?? lot.publicPricePerKg;
      const band = evaluatePriceBand(price, lot.referenceMinPrice, lot.referenceMaxPrice);
      const matchesBand = bandFilter === 'ALL' || band.position === bandFilter;
      const matchesSearch =
        !q ||
        `${lot.name} ${lot.lotCode || ''} ${lot.supplierName} ${lot.originLabel || ''}`
          .toLocaleLowerCase('vi')
          .includes(q);
      return matchesStatus && matchesBand && matchesSearch;
    });
  }, [lots, statusFilter, bandFilter, search]);

  const handleQuickApprove = async (lot: AdminLot) => {
    setBusyId(lot.id);
    try {
      await reviewProductPrice({
        productId: lot.id,
        decision: 'APPROVE_AND_LIST',
        finalPricePerKg: lot.proposedPricePerKg ?? lot.publicPricePerKg,
        note: 'Admin duyệt nhanh & mở bán ngay trên Chợ Sỉ.',
      });
      setRevision(v => v + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không duyệt nhanh được lô hàng.');
    } finally {
      setBusyId('');
    }
  };

  const handleSaveBand = async (band: ReferencePriceBand) => {
    const key = `${band.commodityId}-${band.grade}`;
    setBusyId(key);
    try {
      await updateReferencePriceBand({
        commodityId: band.commodityId,
        grade: band.grade,
        minPricePerKg: bandDraft.min,
        maxPricePerKg: bandDraft.max,
        regionLabel: bandDraft.region,
      });
      setEditingBandKey(null);
      setRevision(v => v + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không cập nhật được khung giá tham chiếu.');
    } finally {
      setBusyId('');
    }
  };

  return (
    <>
      <div className="page-heading" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14, marginBottom: 18 }}>
        <div>
          <h1 style={{ margin: '0 0 4px' }}>Duyệt Giá Lô Hàng &amp; Khung Tham Chiếu Vùng</h1>
          <p style={{ margin: 0, color: '#64748b' }}>
            Kiểm soát giá đề xuất từ nhà vườn theo khung neo giá vùng, trao đổi/yêu cầu sửa giá và mở bán lên Chợ Sỉ.
          </p>
        </div>
        <div className="fg-tab-group">
          <button
            type="button"
            className={`fg-tab-btn${view === 'APPROVALS' ? ' is-active' : ''}`}
            onClick={() => setView('APPROVALS')}
          >
            Hàng chờ duyệt giá <span className="fg-tab-count">{actionNeededCount}</span>
          </button>
          <button
            type="button"
            className={`fg-tab-btn${view === 'MARKET_MONITOR' ? ' is-active' : ''}`}
            onClick={() => setView('MARKET_MONITOR')}
          >
            Theo dõi Giá Thị Trường
          </button>
          <button
            type="button"
            className={`fg-tab-btn${view === 'REFERENCE_BANDS' ? ' is-active' : ''}`}
            onClick={() => setView('REFERENCE_BANDS')}
          >
            Khung giá tham chiếu vùng
          </button>
          <button
            type="button"
            className={`fg-tab-btn${view === 'GALLERY' ? ' is-active' : ''}`}
            onClick={() => setView('GALLERY')}
          >
            Thư viện danh mục
          </button>
        </div>
      </div>

      {error && <ErrorMessage message={error} onRetry={() => setRevision(v => v + 1)} />}

      {loading ? (
        <LoadingSpinner />
      ) : view === 'GALLERY' ? (
        <HubProductGallery />
      ) : view === 'MARKET_MONITOR' ? (
        <MarketPriceMonitorPanel
          referenceBands={bands}
          onBandsUpdated={() => setRevision(v => v + 1)}
        />
      ) : view === 'REFERENCE_BANDS' ? (
        <section className="fg-lot-table-wrap">
          <div style={{ padding: '14px 16px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <strong>Cấu hình khung giá tham chiếu theo phân loại</strong>
            <div className="fg-tab-group">
              {(['GRADE_1', 'GRADE_2', 'GRADE_3'] as LotGrade[]).map(g => (
                <button
                  key={g}
                  type="button"
                  className={`fg-tab-btn${gradeFilter === g ? ' is-active' : ''}`}
                  onClick={() => setGradeFilter(g)}
                >
                  {GRADE_META[g].label}
                </button>
              ))}
            </div>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="fg-lot-table">
              <thead>
                <tr>
                  <th>Nông sản</th>
                  <th>Khu vực tham chiếu</th>
                  <th>Giá sàn (đ/kg)</th>
                  <th>Giá trần (đ/kg)</th>
                  <th>Gợi ý trung vị</th>
                  <th style={{ textAlign: 'center' }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {bands
                  .filter(b => b.grade === gradeFilter)
                  .map(b => {
                    const key = `${b.commodityId}-${b.grade}`;
                    const isEditing = editingBandKey === key;
                    return (
                      <tr key={key}>
                        <td><strong>{b.commodityName}</strong></td>
                        <td>
                          {isEditing ? (
                            <input
                              type="text"
                              value={bandDraft.region}
                              onChange={e => setBandDraft(d => ({ ...d, region: e.target.value }))}
                              style={{ padding: '5px 8px', border: '1px solid #cbd5e1', borderRadius: 6, width: '100%' }}
                            />
                          ) : (
                            b.regionLabel
                          )}
                        </td>
                        <td>
                          {isEditing ? (
                            <input
                              type="number"
                              step={500}
                              min={1000}
                              value={bandDraft.min}
                              onChange={e => setBandDraft(d => ({ ...d, min: Number(e.target.value) || 0 }))}
                              style={{ padding: '5px 8px', border: '1px solid #cbd5e1', borderRadius: 6, width: 110 }}
                            />
                          ) : (
                            money(b.minPricePerKg)
                          )}
                        </td>
                        <td>
                          {isEditing ? (
                            <input
                              type="number"
                              step={500}
                              min={1000}
                              value={bandDraft.max}
                              onChange={e => setBandDraft(d => ({ ...d, max: Number(e.target.value) || 0 }))}
                              style={{ padding: '5px 8px', border: '1px solid #cbd5e1', borderRadius: 6, width: 110 }}
                            />
                          ) : (
                            money(b.maxPricePerKg)
                          )}
                        </td>
                        <td><strong style={{ color: '#15803d' }}>{money(b.suggestedPricePerKg)}</strong></td>
                        <td style={{ textAlign: 'center' }}>
                          {isEditing ? (
                            <div style={{ display: 'inline-flex', gap: 6 }}>
                              <button
                                type="button"
                                className="fg-btn-approve"
                                disabled={busyId === key}
                                onClick={() => void handleSaveBand(b)}
                              >
                                Lưu
                              </button>
                              <button
                                type="button"
                                className="fg-btn-outline"
                                onClick={() => setEditingBandKey(null)}
                              >
                                Hủy
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="fg-btn-outline"
                              onClick={() => {
                                setEditingBandKey(key);
                                setBandDraft({
                                  min: b.minPricePerKg,
                                  max: b.maxPricePerKg,
                                  region: b.regionLabel,
                                });
                              }}
                            >
                              Sửa khung
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <>
          <section className="fg-pricing-kpis" aria-label="Thống kê duyệt giá Admin">
            <div className="fg-kpi-card is-amber">
              <span className="fg-kpi-label">Cần Admin duyệt ngay</span>
              <strong className="fg-kpi-value">{actionNeededCount} lô</strong>
              <span className="fg-kpi-sub">
                {counts.PENDING_CONFIRMATION} chờ xác nhận · {counts.REVISION_SUBMITTED} đã phản hồi
              </span>
            </div>
            <div className="fg-kpi-card is-rose">
              <span className="fg-kpi-label">Đang chờ nhà vườn phản hồi</span>
              <strong className="fg-kpi-value">{negotiatingCount} lô</strong>
              <span className="fg-kpi-sub">
                {counts.NEED_DISCUSSION} chờ thảo luận · {counts.PRICE_REVISION_REQUESTED} yêu cầu sửa giá
              </span>
            </div>
            <div className="fg-kpi-card is-emerald">
              <span className="fg-kpi-label">Đã duyệt &amp; đang bán</span>
              <strong className="fg-kpi-value">{liveCount} lô</strong>
              <span className="fg-kpi-sub">Hiển thị công khai trên Chợ Sỉ F&amp;B</span>
            </div>
            <div className="fg-kpi-card">
              <span className="fg-kpi-label">Tổng số lô toàn sàn</span>
              <strong className="fg-kpi-value">{lots.length} lô</strong>
              <span className="fg-kpi-sub">{counts.REJECTED} bị từ chối · {counts.SOLD_OUT} đã bán xong</span>
            </div>
          </section>

          <section className="fg-filter-card">
            <div className="fg-filter-row">
              <div className="fg-tab-group">
                {(
                  [
                    ['ACTION_NEEDED', 'Cần duyệt ngay', actionNeededCount],
                    ['PENDING_CONFIRMATION', 'Chờ xác nhận', counts.PENDING_CONFIRMATION],
                    ['REVISION_SUBMITTED', 'Chờ xác nhận yêu cầu', counts.REVISION_SUBMITTED],
                    ['NEED_DISCUSSION', 'Chờ thảo luận', counts.NEED_DISCUSSION],
                    ['PRICE_REVISION_REQUESTED', 'Yêu cầu sửa giá', counts.PRICE_REVISION_REQUESTED],
                    ['ACTIVE_SELLING', 'Đang đăng bán', counts.ACTIVE_SELLING],
                    ['REJECTED', 'Bị từ chối', counts.REJECTED],
                    ['ALL', 'Tất cả', lots.length],
                  ] as [StatusFilter, string, number][]
                ).map(([key, label, count]) => (
                  <button
                    key={key}
                    type="button"
                    className={`fg-tab-btn${statusFilter === key ? ' is-active' : ''}`}
                    onClick={() => setStatusFilter(key)}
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
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Tìm nông sản, mã lô, nhà vườn..."
                />
              </div>
            </div>

            <div className="fg-subfilter-row">
              <span>Lọc theo biên độ giá tham chiếu:</span>
              {(
                [
                  ['ALL', 'Tất cả khung', ''],
                  ['ABOVE', 'Đỏ: Vượt ngưỡng', 'is-orange'],
                  ['BELOW', 'Vàng: Thấp hơn ngưỡng', 'is-indigo'],
                  ['IN_RANGE', 'Xanh lá: Trong khung', 'is-green'],
                ] as ['ALL' | PriceBandPosition, string, string][]
              ).map(([key, label, cls]) => (
                <button
                  key={key}
                  type="button"
                  className={`fg-subpill ${cls}${bandFilter === key ? ' is-active' : ''}`}
                  onClick={() => setBandFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>

          <section className="fg-lot-table-wrap">
            <div style={{ overflowX: 'auto' }}>
              <table className="fg-lot-table">
                <thead>
                  <tr>
                    <th>Lô nông sản &amp; Nhà vườn</th>
                    <th>Giá đề xuất &amp; Khung tham chiếu</th>
                    <th>Trạng thái &amp; Ghi chú trao đổi</th>
                    <th>Độ chín &amp; Chứng chỉ</th>
                    <th>Sản lượng</th>
                    <th style={{ textAlign: 'center' }}>Xử lý của Admin</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLots.map(lot => {
                    const status = resolveLotPriceStatus(lot);
                    const statusMeta = PRICE_STATUS_META[status];
                    const price = lot.proposedPricePerKg ?? lot.publicPricePerKg;
                    const band = evaluatePriceBand(price, lot.referenceMinPrice, lot.referenceMaxPrice);
                    const bandClass =
                      band.position === 'ABOVE'
                        ? 'is-above'
                        : band.position === 'BELOW'
                        ? 'is-below'
                        : 'is-inrange';
                    const latestReply = lot.priceDiscussion?.[lot.priceDiscussion.length - 1];
                    const canQuickApprove =
                      status === 'PENDING_CONFIRMATION' || status === 'REVISION_SUBMITTED';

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
                              <span className={`fg-lot-name ${bandClass}`}>
                                {lot.name} • {lot.grade ? GRADE_META[lot.grade].shortLabel : lot.variety || 'Loại 1'}{' '}
                                {lot.lotCode ? `(${lot.lotCode})` : ''}
                              </span>
                              <div className="fg-lot-meta">
                                <strong>{lot.supplierName}</strong>
                              </div>
                              <div className="fg-lot-meta">
                                <LucideIcon name="mapPin" size={12} /> {lot.originLabel || lot.supplierRegion}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td>
                          <div className={`fg-price-main ${bandClass}`}>{money(price)}/kg</div>
                          {lot.wholesaleTiersEnabled && lot.wholesaleTiers && lot.wholesaleTiers.length > 0 && (
                            <div className="fg-tier-summary">
                              {lot.wholesaleTiers
                                .map(t => `${t.label.replace(/\s+/g, '')}: ${money(t.pricePerKg)}`)
                                .join(' | ')}
                            </div>
                          )}
                          {lot.referenceMinPrice && lot.referenceMaxPrice && (
                            <div className={`fg-band-chip ${bandClass}`}>
                              <span>{band.badgeText}</span>
                              <span>
                                ({money(lot.referenceMinPrice)} – {money(lot.referenceMaxPrice)} / kg)
                              </span>
                            </div>
                          )}
                        </td>

                        <td>
                          <span className={`fg-status-badge tone-${statusMeta.tone}`}>{statusMeta.label}</span>
                          <div className="fg-status-note">
                            {latestReply
                              ? `${latestReply.authorRole === 'SUPPLIER' ? 'Nhà vườn: ' : 'Admin: '}${latestReply.message}`
                              : lot.adminPriceNote || statusMeta.description}
                          </div>
                        </td>

                        <td>
                          <div className="fg-ripeness-badge">{lot.ripenessPercent ?? 85}% Chín</div>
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
                            <strong>{(lot.totalKg ?? lot.availableKg).toLocaleString('vi-VN')} kg</strong>
                            <div>Còn: {lot.availableKg.toLocaleString('vi-VN')} kg</div>
                          </div>
                        </td>

                        <td>
                          <div className="fg-action-col">
                            {canQuickApprove && (
                              <button
                                type="button"
                                className="fg-btn-approve"
                                disabled={busyId === lot.id}
                                onClick={() => void handleQuickApprove(lot)}
                              >
                                {busyId === lot.id ? 'Đang duyệt...' : 'Duyệt & Mở bán'}
                              </button>
                            )}
                            <button
                              type="button"
                              className="fg-btn-outline"
                              onClick={() => setReviewLot(lot)}
                            >
                              {canQuickApprove ? 'Thảo luận / Sửa / Từ chối' : 'Xem & Điều chỉnh'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {filteredLots.length === 0 && (
              <p style={{ textAlign: 'center', padding: '32px 16px', color: '#64748b', margin: 0 }}>
                Không có lô hàng nào phù hợp bộ lọc hiện tại.
              </p>
            )}
          </section>
        </>
      )}

      {reviewLot && (
        <AdminReviewModal
          lot={reviewLot}
          onClose={() => setReviewLot(null)}
          onSaved={() => setRevision(v => v + 1)}
        />
      )}
    </>
  );
}
