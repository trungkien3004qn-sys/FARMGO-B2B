import { useState } from 'react';
import type { ProductListing, WholesalePriceTier } from '../../types';
import {
  GRADE_META,
  PRICE_STATUS_META,
  buildDefaultWholesaleTiers,
  evaluatePriceBand,
  resolveLotPriceStatus,
  respondToPriceReview,
} from '../../services/pricingService';
import { money } from '../../components/shared/useCatalog';
import { LucideIcon } from '../../components/shared/LucideIcon';

export type LotModalMode = 'DETAIL' | 'DISCUSSION_REPLY' | 'PRICE_REVISION';

export function LotPriceResponseModal({
  lot,
  mode,
  supplierId,
  onClose,
  onUpdated,
}: {
  lot: ProductListing | null;
  mode: LotModalMode;
  supplierId: string;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const initialPrice =
    mode === 'PRICE_REVISION'
      ? lot?.adminSuggestedPrice ?? lot?.proposedPricePerKg ?? lot?.publicPricePerKg ?? 20000
      : lot?.proposedPricePerKg ?? lot?.publicPricePerKg ?? 20000;

  const [priceText, setPriceText] = useState(String(initialPrice));
  const newPrice = Number(priceText) || 0;
  const [tiers, setTiers] = useState<WholesalePriceTier[]>(() =>
    lot?.wholesaleTiers && lot.wholesaleTiers.length > 0
      ? lot.wholesaleTiers
      : buildDefaultWholesaleTiers(initialPrice)
  );
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  if (!lot) return null;

  const status = resolveLotPriceStatus(lot);
  const statusMeta = PRICE_STATUS_META[status];
  const currentProposed = lot.proposedPricePerKg ?? lot.publicPricePerKg;
  const band = evaluatePriceBand(
    mode === 'PRICE_REVISION' ? newPrice : currentProposed,
    lot.referenceMinPrice,
    lot.referenceMaxPrice
  );
  const bandClass =
    band.position === 'ABOVE' ? 'is-above' : band.position === 'BELOW' ? 'is-below' : 'is-inrange';

  const handlePriceTextChange = (raw: string) => {
    const digits = raw.replace(/[^\d]/g, '');
    setPriceText(digits);
    const parsed = Number(digits);
    if (lot.wholesaleTiersEnabled && parsed >= 1000) {
      setTiers(buildDefaultWholesaleTiers(parsed));
    }
  };

  const handlePriceUpdate = (val: number) => {
    const safe = Math.max(1000, Math.round(val || 0));
    setPriceText(String(safe));
    if (lot.wholesaleTiersEnabled) {
      setTiers(buildDefaultWholesaleTiers(safe));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'DETAIL') {
      onClose();
      return;
    }
    setSaving(true);
    setError(undefined);
    try {
      await respondToPriceReview({
        supplierId,
        productId: lot.id,
        mode,
        message,
        proposedPricePerKg: mode === 'PRICE_REVISION' ? newPrice : undefined,
        wholesaleTiers: mode === 'PRICE_REVISION' && lot.wholesaleTiersEnabled ? tiers : undefined,
      });
      onUpdated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không gửi được phản hồi.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fg-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="lot-response-title">
      <form className="fg-modal-dialog is-narrow" onSubmit={handleSubmit}>
        <div className="fg-modal-header">
          <div>
            <h2 id="lot-response-title">
              {mode === 'DISCUSSION_REPLY' && `Thảo luận & Nêu lý do — ${lot.name} ${lot.lotCode || ''}`}
              {mode === 'PRICE_REVISION' && `Sửa giá theo yêu cầu — ${lot.name} ${lot.lotCode || ''}`}
              {mode === 'DETAIL' && `Chi tiết lô hàng — ${lot.name} ${lot.lotCode || ''}`}
            </h2>
            <p>
              {lot.originLabel || 'Gia Lai'} · {lot.grade ? GRADE_META[lot.grade].label : lot.variety || 'Chuẩn sỉ'}
            </p>
          </div>
          <button type="button" className="fg-modal-close" onClick={onClose} aria-label="Đóng">
            <LucideIcon name="x" size={16} />
          </button>
        </div>

        <div className="fg-modal-body">
          {error && <div className="fg-band-alert is-above" role="alert">{error}</div>}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <span className={`fg-status-badge tone-${statusMeta.tone}`}>{statusMeta.label}</span>
            <span style={{ fontSize: '0.84rem', color: '#475569' }}>
              Giá đề xuất hiện tại: <strong>{money(currentProposed)}/kg</strong>
              {lot.referenceMinPrice && lot.referenceMaxPrice
                ? ` · Khung: ${money(lot.referenceMinPrice)} – ${money(lot.referenceMaxPrice)}`
                : ''}
            </span>
          </div>

          {lot.adminPriceNote && (
            <div className="fg-band-alert is-below">
              <strong>Ghi chú từ Admin FARMGO:</strong>
              <div>{lot.adminPriceNote}</div>
              {lot.adminSuggestedPrice && (
                <div style={{ marginTop: 4 }}>
                  Mức Admin đề nghị: <strong>{money(lot.adminSuggestedPrice)}/kg</strong>
                </div>
              )}
            </div>
          )}

          {mode === 'PRICE_REVISION' && (
            <div className="fg-price-input-box">
              <label htmlFor="revise-price" style={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase' }}>
                Mức giá điều chỉnh mới (đ/kg) *
              </label>
              <div className="fg-stepper-row">
                <button type="button" className="fg-step-btn" onClick={() => handlePriceUpdate(newPrice - 500)}>
                  − 500đ
                </button>
                <div className={`fg-price-number-wrap ${bandClass}`}>
                  <input
                    id="revise-price"
                    type="text"
                    inputMode="numeric"
                    required
                    value={priceText}
                    placeholder="Nhập giá..."
                    onChange={e => handlePriceTextChange(e.target.value)}
                    onBlur={() => {
                      if (!priceText) return;
                      handlePriceUpdate(Number(priceText));
                    }}
                  />
                  <span className="fg-price-unit">đ/kg</span>
                </div>
                <button type="button" className="fg-step-btn" onClick={() => handlePriceUpdate(newPrice + 500)}>
                  + 500đ
                </button>
              </div>
              {lot.adminSuggestedPrice && (
                <button
                  type="button"
                  className="fg-btn-outline"
                  onClick={() => handlePriceUpdate(lot.adminSuggestedPrice!)}
                >
                  Áp dụng đúng mức Admin gợi ý ({money(lot.adminSuggestedPrice)}/kg)
                </button>
              )}
              <div className={`fg-band-alert ${bandClass}`}>
                <strong>{band.badgeText}</strong>
                {lot.referenceMinPrice && lot.referenceMaxPrice
                  ? ` (${money(lot.referenceMinPrice)} – ${money(lot.referenceMaxPrice)} / kg)`
                  : ''}
              </div>
              {lot.wholesaleTiersEnabled && (
                <div style={{ fontSize: '0.8rem', color: '#475569' }}>
                  Bậc giá sỉ cập nhật tự động:{' '}
                  {tiers.map(t => `${t.label}: ${money(t.pricePerKg)}`).join(' · ')}
                </div>
              )}
            </div>
          )}

          {mode !== 'DETAIL' && (
            <div className="fg-field">
              <label htmlFor="supplier-reply">
                {mode === 'DISCUSSION_REPLY'
                  ? 'Lý do định giá / giải trình chất lượng gửi Admin *'
                  : 'Ghi chú điều chỉnh gửi Admin *'}
              </label>
              <textarea
                id="supplier-reply"
                rows={3}
                required
                value={message}
                onChange={e => setMessage(e.target.value)}
                placeholder={
                  mode === 'DISCUSSION_REPLY'
                    ? 'VD: Hàng hái chọn tại vườn sáng nay, độ Brix cao, đạt chuẩn VietGAP và đóng thùng chống dập...'
                    : 'VD: Đã điều chỉnh giá về mức phù hợp khung thị trường tuần này để dễ chốt đơn sỉ.'
                }
              />
            </div>
          )}

          {lot.wholesaleTiersEnabled && lot.wholesaleTiers && lot.wholesaleTiers.length > 0 && mode === 'DETAIL' && (
            <div>
              <strong style={{ fontSize: '0.8rem', textTransform: 'uppercase', color: '#475569' }}>
                Bậc giá sỉ theo sản lượng
              </strong>
              <div className="fg-tier-grid" style={{ marginTop: 8 }}>
                {lot.wholesaleTiers.map(t => (
                  <div key={t.id} className="fg-tier-card">
                    <div className="fg-tier-card-top">
                      <span>{t.label}</span>
                      <span className="fg-tier-discount">{t.discountLabel}</span>
                    </div>
                    <strong style={{ fontSize: '1rem', color: '#15803d' }}>{money(t.pricePerKg)}/kg</strong>
                  </div>
                ))}
              </div>
            </div>
          )}

          {lot.priceDiscussion && lot.priceDiscussion.length > 0 && (
            <div>
              <strong style={{ fontSize: '0.8rem', textTransform: 'uppercase', color: '#475569' }}>
                Lịch sử trao đổi giá ({lot.priceDiscussion.length})
              </strong>
              <div className="fg-timeline" style={{ marginTop: 8 }}>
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
                    {entry.proposedPricePerKg && (
                      <div style={{ marginTop: 4, fontWeight: 700, fontSize: '0.78rem' }}>
                        Giá đề cập: {money(entry.proposedPricePerKg)}/kg
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="fg-modal-footer">
          <button type="button" className="fg-btn-outline" onClick={onClose} disabled={saving}>
            {mode === 'DETAIL' ? 'Đóng' : 'Hủy'}
          </button>
          {mode !== 'DETAIL' && (
            <button type="submit" className={mode === 'DISCUSSION_REPLY' ? 'fg-btn-discuss' : 'fg-btn-revise'} disabled={saving}>
              <LucideIcon name="arrowRight" size={14} />
              {saving ? 'Đang gửi...' : 'Gửi Admin xác nhận lại'}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
