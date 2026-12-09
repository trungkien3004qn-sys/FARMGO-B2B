import { useEffect, useMemo, useState } from 'react';
import type { Commodity, LotGrade, MarketPriceSnapshot, ReferencePriceBand, WholesalePriceTier } from '../../types';
import {
  CERTIFICATION_OPTIONS,
  DEFAULT_LOT_DEPOSIT_RATE,
  GRADE_META,
  buildDefaultWholesaleTiers,
  calculateLotDepositVnd,
  evaluatePriceBand,
  getMarketPriceFeed,
  getReferencePriceBands,
  roundTo500,
  submitLotPricing,
} from '../../services/pricingService';
import { money } from '../../components/shared/useCatalog';
import { LucideIcon } from '../../components/shared/LucideIcon';
import { prepareProductPhoto } from '../../components/shared/prepareProductPhoto';

const COMMODITY_IMAGES: Record<string, string> = {
  'ca-chua-gia-lai': '/product-photos/tomato.webp',
  'mit-gia-lai': '/product-photos/jackfruit.webp',
  'xa-lach-gia-lai': '/product-photos/lettuce.webp',
  'bo-gia-lai': '/product-photos/avocado-034.webp',
  'khoai-lang-gia-lai': '/product-photos/sweet-potato.webp',
  'xoai-gia-lai': '/product-photos/mango-cat-hoa-loc.webp',
  'thanh-long-gia-lai': '/product-photos/dragon-fruit.webp',
  'cam-gia-lai': '/product-photos/orange.webp',
  'chanh-day-gia-lai': '/product-photos/passion-fruit.webp',
  'ot-gia-lai': '/product-photos/chili.webp',
};

function ripenessLabel(pct: number): string {
  if (pct >= 92) return `${pct}% - Chín rộ, giao ngay`;
  if (pct >= 80) return `${pct}% - Hái vừa chuẩn`;
  return `${pct}% - Chín tới, dễ vận chuyển xa`;
}

export function SetLotPricingModal({
  open,
  supplierId,
  defaultRegion,
  commodities,
  initialCommodityId,
  onClose,
  onSubmitted,
}: {
  open: boolean;
  supplierId: string;
  defaultRegion: string;
  commodities: Commodity[];
  initialCommodityId?: string;
  onClose: () => void;
  onSubmitted: () => void;
}) {
  const [bands, setBands] = useState<ReferencePriceBand[]>([]);
  const [marketSnapshots, setMarketSnapshots] = useState<MarketPriceSnapshot[]>([]);
  const [commodityId, setCommodityId] = useState(initialCommodityId || 'mit-gia-lai');
  const [name, setName] = useState('Mít');
  const [originLabel, setOriginLabel] = useState(defaultRegion || 'Gia Lai / Tây Nguyên');
  const [grade, setGrade] = useState<LotGrade>('GRADE_1');
  const [refMinText, setRefMinText] = useState('15000');
  const [refMaxText, setRefMaxText] = useState('22000');
  const [priceText, setPriceText] = useState('18500');
  const [totalKgText, setTotalKgText] = useState('100');
  const [ripenessPercent, setRipenessPercent] = useState(85);
  const [autoCalcTiers, setAutoCalcTiers] = useState(true);
  const [tiersEnabled, setTiersEnabled] = useState(true);
  const [tiers, setTiers] = useState<WholesalePriceTier[]>(() => buildDefaultWholesaleTiers(18500));
  const [tierPriceTexts, setTierPriceTexts] = useState<string[]>(() =>
    buildDefaultWholesaleTiers(18500).map(t => String(t.pricePerKg))
  );
  const [certifications, setCertifications] = useState<string[]>([]);
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string>('');
  const [lotDepositConfirmed, setLotDepositConfirmed] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  const refMin = Number(refMinText) || 0;
  const refMax = Number(refMaxText) || 0;
  const proposedPrice = Number(priceText) || 0;
  const totalKg = Number(totalKgText) || 0;
  const totalLotValueVnd = Math.max(0, Math.round(totalKg) * Math.round(proposedPrice));
  const lotDepositVnd = calculateLotDepositVnd(totalKg, proposedPrice, DEFAULT_LOT_DEPOSIT_RATE);

  const onlyDigits = (raw: string) => raw.replace(/[^\d]/g, '');

  const syncTiersFromPrice = (base: number) => {
    const computed = buildDefaultWholesaleTiers(Math.max(1000, base));
    setTiers(prev =>
      prev.map((tier, idx) => ({
        ...tier,
        pricePerKg: computed[idx]?.pricePerKg ?? Math.max(1000, base),
      }))
    );
    setTierPriceTexts(computed.map(t => String(t.pricePerKg)));
  };

  useEffect(() => {
    if (!open) return;
    if (initialCommodityId) {
      setCommodityId(initialCommodityId);
      const found = commodities.find(c => c.id === initialCommodityId);
      if (found) setName(found.name);
    }
    void Promise.all([getReferencePriceBands(), getMarketPriceFeed()])
      .then(([loadedBands, marketFeed]) => {
        setBands(loadedBands);
        setMarketSnapshots(marketFeed.snapshots || []);
      })
      .catch(() => {});
  }, [open, initialCommodityId]);

  const activeBand = useMemo(
    () => bands.find(b => b.commodityId === commodityId && b.grade === grade),
    [bands, commodityId, grade]
  );

  const activeMarket = useMemo(
    () => marketSnapshots.find(m => m.commodityId === commodityId),
    [marketSnapshots, commodityId]
  );

  const gradeMarketPrice = activeMarket
    ? roundTo500(activeMarket.marketPriceVnd * GRADE_META[grade].factor)
    : undefined;

  useEffect(() => {
    if (!activeBand) return;
    setRefMinText(String(activeBand.minPricePerKg));
    setRefMaxText(String(activeBand.maxPricePerKg));
    setPriceText(String(activeBand.suggestedPricePerKg));
    if (autoCalcTiers) {
      syncTiersFromPrice(activeBand.suggestedPricePerKg);
    }
  }, [activeBand?.commodityId, activeBand?.grade]);

  const handleCommodityChange = (nextId: string) => {
    setCommodityId(nextId);
    const found = commodities.find(c => c.id === nextId);
    if (found) setName(found.name);
    const band = bands.find(b => b.commodityId === nextId && b.grade === grade);
    if (band) {
      setOriginLabel(band.regionLabel);
      setRefMinText(String(band.minPricePerKg));
      setRefMaxText(String(band.maxPricePerKg));
      setPriceText(String(band.suggestedPricePerKg));
      if (autoCalcTiers) syncTiersFromPrice(band.suggestedPricePerKg);
    }
  };

  const handlePriceTextChange = (raw: string) => {
    const digits = onlyDigits(raw);
    setPriceText(digits);
    const parsed = Number(digits);
    if (autoCalcTiers && parsed >= 1000) {
      syncTiersFromPrice(parsed);
    }
  };

  const handleStepPrice = (delta: number) => {
    const next = Math.max(500, proposedPrice + delta);
    setPriceText(String(next));
    if (autoCalcTiers) {
      syncTiersFromPrice(next);
    }
  };

  const handleToggleAutoCalc = (checked: boolean) => {
    setAutoCalcTiers(checked);
    if (checked && proposedPrice >= 1000) {
      syncTiersFromPrice(proposedPrice);
    }
  };

  const toggleCert = (cert: string) => {
    setCertifications(prev =>
      prev.includes(cert) ? prev.filter(c => c !== cert) : [...prev, cert]
    );
  };

  const bandCheck = evaluatePriceBand(proposedPrice, refMin, refMax);
  const suggestedMid = Math.round((refMin + refMax) / 2 / 500) * 500;
  const bandClass =
    bandCheck.position === 'ABOVE'
      ? 'is-above'
      : bandCheck.position === 'BELOW'
      ? 'is-below'
      : 'is-inrange';

  if (!open) return null;

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoBusy(true);
    setError(undefined);
    try {
      const prepared = await prepareProductPhoto(file);
      setUploadedImageUrl(prepared);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xử lý hình ảnh sản phẩm.');
    } finally {
      setPhotoBusy(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lotDepositConfirmed) {
      setError('Vui lòng xác nhận cam kết đặt cọc 10% cho cả lô nông sản trước khi gửi duyệt.');
      return;
    }
    setSaving(true);
    setError(undefined);
    try {
      await submitLotPricing({
        supplierId,
        commodityId,
        name,
        originLabel,
        grade,
        proposedPricePerKg: proposedPrice,
        referenceMinPrice: refMin,
        referenceMaxPrice: refMax,
        totalKg,
        ripenessPercent,
        wholesaleTiersEnabled: tiersEnabled,
        wholesaleTiers: tiers,
        certifications,
        imageUrl: uploadedImageUrl || COMMODITY_IMAGES[commodityId] || '/product-photos/avocado-034.webp',
        lotDepositRate: DEFAULT_LOT_DEPOSIT_RATE,
        lotDepositConfirmed: true,
      });
      setUploadedImageUrl('');
      setLotDepositConfirmed(false);
      onSubmitted();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đăng lô nông sản.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fg-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="set-lot-modal-title">
      <form className="fg-modal-dialog" onSubmit={handleSubmit}>
        <div className="fg-modal-header">
          <div>
            <h2 id="set-lot-modal-title">
              <LucideIcon name="plus" size={18} /> Đăng Lô Nông Sản Mới Lên Hệ Thống FARMGO
            </h2>
            <p>Nông dân chủ động định giá theo sản lượng và số ký; hệ thống chỉ gợi ý neo giá tham chiếu vùng.</p>
          </div>
          <button type="button" className="fg-modal-close" onClick={onClose} aria-label="Đóng">
            <LucideIcon name="x" size={16} />
          </button>
        </div>

        <div className="fg-modal-body">
          {error && (
            <div className="fg-band-alert is-above" role="alert">
              {error}
            </div>
          )}

          <div className="fg-form-grid-3">
            <div className="fg-field">
              <label htmlFor="lot-commodity">Chọn loại trái cây / nông sản</label>
              <select
                id="lot-commodity"
                value={commodityId}
                onChange={e => handleCommodityChange(e.target.value)}
              >
                {commodities.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="fg-field">
              <label htmlFor="lot-name">Tên nông sản đăng bán (tự điền) *</label>
              <input
                id="lot-name"
                type="text"
                required
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="VD: Mít Thái siêu sớm"
              />
            </div>

            <div className="fg-field">
              <label htmlFor="lot-origin">Khu vực thu hoạch (Thôn, Xã/Phường, Tỉnh) *</label>
              <input
                id="lot-origin"
                type="text"
                required
                value={originLabel}
                onChange={e => setOriginLabel(e.target.value)}
                placeholder="VD: Xã Ia Băng, Tỉnh Gia Lai"
              />
            </div>
          </div>

          <div className="fg-lot-photo-upload">
            <div className="fg-lot-photo-preview">
              <img
                src={uploadedImageUrl || COMMODITY_IMAGES[commodityId] || '/product-photos/avocado-034.webp'}
                alt={name || 'Ảnh lô nông sản'}
              />
            </div>
            <div className="fg-lot-photo-controls">
              <strong>Hình ảnh thực tế lô nông sản</strong>
              <p>
                {uploadedImageUrl
                  ? 'Đã tải ảnh thực tế của lô hàng. Ảnh sẽ hiển thị trên chợ B2B sau khi Admin duyệt.'
                  : 'Tải ảnh thật tại vườn (JPG, PNG, WEBP) để tăng tỷ lệ duyệt nhanh và thu hút quán F&B.'}
              </p>
              <div className="fg-lot-photo-actions">
                <label className="fg-lot-photo-btn">
                  <LucideIcon name="camera" size={14} />
                  {photoBusy ? 'Đang tải ảnh...' : uploadedImageUrl ? 'Đổi ảnh khác' : 'Tải ảnh sản phẩm lên'}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={photoBusy || saving}
                    onChange={e => void handlePhotoChange(e)}
                    hidden
                  />
                </label>
                {uploadedImageUrl && (
                  <button
                    type="button"
                    className="fg-btn-outline"
                    onClick={() => setUploadedImageUrl('')}
                  >
                    Dùng ảnh mẫu mặc định
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="fg-field">
            <label>Phân loại chất lượng lô hàng *</label>
            <div className="fg-grade-grid" role="radiogroup" aria-label="Phân loại chất lượng lô hàng">
              {(['GRADE_1', 'GRADE_2', 'GRADE_3'] as LotGrade[]).map(key => {
                const meta = GRADE_META[key];
                const selected = grade === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={`fg-grade-card${selected ? ' is-selected' : ''}`}
                    onClick={() => setGrade(key)}
                  >
                    <div className="fg-grade-head">
                      <span>{meta.label}</span>
                      <input type="radio" readOnly checked={selected} tabIndex={-1} />
                    </div>
                    <p className="fg-grade-desc">
                      <strong>Đặc trưng:</strong> {meta.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="fg-form-grid-2">
            <div className="fg-ref-box">
              <div className="fg-ref-head">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <LucideIcon name="mapPin" size={14} /> Gợi ý giá vùng
                </span>
                <span className="fg-ref-tag">Tham chiếu neo giá</span>
              </div>

              <div className="fg-ref-range-box">
                <div style={{ fontSize: '0.78rem', color: '#475569' }}>• {originLabel}</div>
                <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#0f172a', marginTop: 2 }}>
                  {name || 'Nông sản'} • {GRADE_META[grade].shortLabel}
                </div>
                <div className="fg-ref-range-value">
                  {money(refMin)} – {money(refMax)} / kg
                </div>
                {activeMarket && gradeMarketPrice && (
                  <div
                    style={{
                      fontSize: '0.76rem',
                      color: '#334155',
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      borderRadius: 8,
                      padding: '7px 9px',
                      marginBottom: 10,
                      lineHeight: 1.45,
                    }}
                  >
                    <div>
                      Giá thị trường hôm nay:{' '}
                      <strong style={{ color: '#0f172a' }}>{money(gradeMarketPrice)}/kg</strong>{' '}
                      <strong
                        style={{
                          color:
                            activeMarket.changePercent > 0
                              ? '#dc2626'
                              : activeMarket.changePercent < 0
                              ? '#15803d'
                              : '#64748b',
                        }}
                      >
                        ({activeMarket.changePercent > 0 ? `+${activeMarket.changePercent}%` : `${activeMarket.changePercent}%`})
                      </strong>
                    </div>
                    <div style={{ color: '#64748b', fontSize: '0.72rem' }}>
                      Nguồn: {activeMarket.sourceName}
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  className="fg-ref-apply-btn"
                  onClick={() => {
                    const target = gradeMarketPrice ?? suggestedMid;
                    setPriceText(String(target));
                    if (autoCalcTiers) syncTiersFromPrice(target);
                  }}
                >
                  Dùng mức gợi ý ({money(gradeMarketPrice ?? suggestedMid)}/kg)
                </button>
              </div>

              <div className="fg-ref-disclaimer">
                Tổng hợp từ vựa, HTX &amp; đơn mua F&amp;B. Chỉ mang tính gợi ý neo giá, không ép buộc; chứng chỉ là tùy chọn không bắt buộc.
              </div>
            </div>

            <div className="fg-price-input-box">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <label htmlFor="lot-price" style={{ fontSize: '0.74rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase' }}>
                  Giá đề xuất bán (đ/kg) *
                </label>
                <div className="fg-ref-inline">
                  <span>Khung tham chiếu:</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={refMinText}
                    onChange={e => setRefMinText(onlyDigits(e.target.value))}
                    onBlur={() => {
                      const val = Math.max(1000, Number(refMinText) || 1000);
                      setRefMinText(String(val));
                      if (refMax > 0 && refMax < val) setRefMaxText(String(val));
                    }}
                    aria-label="Giá sàn tham chiếu"
                  />
                  <span>–</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={refMaxText}
                    onChange={e => setRefMaxText(onlyDigits(e.target.value))}
                    onBlur={() => {
                      const minVal = Math.max(1000, Number(refMinText) || 1000);
                      const val = Math.max(minVal, Number(refMaxText) || minVal);
                      setRefMaxText(String(val));
                    }}
                    aria-label="Giá trần tham chiếu"
                  />
                  <span>đ/kg</span>
                </div>
              </div>

              <div className="fg-stepper-row">
                <button
                  type="button"
                  className="fg-step-btn"
                  onClick={() => handleStepPrice(-500)}
                >
                  − 500đ
                </button>
                <div className={`fg-price-number-wrap ${bandClass}`}>
                  <input
                    id="lot-price"
                    type="text"
                    inputMode="numeric"
                    required
                    value={priceText}
                    placeholder="Nhập giá..."
                    onChange={e => handlePriceTextChange(e.target.value)}
                    onBlur={() => {
                      if (!priceText) return;
                      const safe = Math.max(500, Number(priceText) || 0);
                      setPriceText(String(safe));
                      if (autoCalcTiers) syncTiersFromPrice(safe);
                    }}
                  />
                  <span className="fg-price-unit">đ/kg</span>
                </div>
                <button
                  type="button"
                  className="fg-step-btn"
                  onClick={() => handleStepPrice(500)}
                >
                  + 500đ
                </button>
              </div>

              <div className={`fg-band-alert ${bandClass}`}>
                <div className="fg-band-alert-head">
                  <span>
                    {bandCheck.position === 'IN_RANGE' && `✓ Nằm trong khung tham chiếu (${money(refMin)} – ${money(refMax)} / kg)`}
                    {bandCheck.position === 'ABOVE' && `⚠ Vượt ngưỡng +${bandCheck.deltaPercent}% (${money(refMin)} – ${money(refMax)} / kg)`}
                    {bandCheck.position === 'BELOW' && `⚠ Thấp hơn ngưỡng ${bandCheck.deltaPercent}% (${money(refMin)} – ${money(refMax)} / kg)`}
                  </span>
                  <span className={`fg-color-tag ${bandClass}`}>
                    {bandCheck.position === 'IN_RANGE' ? 'Màu Xanh lá' : bandCheck.position === 'ABOVE' ? 'Màu Đỏ' : 'Màu Vàng'}
                  </span>
                </div>
                <div>
                  {bandCheck.position === 'IN_RANGE' &&
                    'Cảnh báo trạng thái: Giá bạn nhập nằm trong mức đề xuất. Khi đăng, tên lô sẽ hiển thị màu Xanh lá.'}
                  {bandCheck.position === 'ABOVE' &&
                    'Cảnh báo trạng thái: Giá cao hơn khung đề xuất. Khi đăng, tên lô sẽ hiển thị màu Đỏ và Admin có thể yêu cầu thảo luận.'}
                  {bandCheck.position === 'BELOW' &&
                    'Cảnh báo trạng thái: Giá thấp hơn khung đề xuất. Khi đăng, tên lô sẽ hiển thị màu Vàng để Admin kiểm tra chất lượng.'}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr', gap: 12, alignItems: 'center' }}>
                <div className="fg-field">
                  <label htmlFor="lot-total-kg">Tổng sản lượng lô hàng (kg) *</label>
                  <input
                    id="lot-total-kg"
                    type="text"
                    inputMode="numeric"
                    required
                    value={totalKgText}
                    onChange={e => setTotalKgText(onlyDigits(e.target.value))}
                    onBlur={() => {
                      if (!totalKgText) return;
                      setTotalKgText(String(Math.max(1, Number(totalKgText) || 1)));
                    }}
                  />
                </div>
                <div className="fg-field">
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem' }}>
                    <label htmlFor="lot-ripeness">Độ chín trái</label>
                    <strong style={{ color: '#b45309' }}>{ripenessLabel(ripenessPercent)}</strong>
                  </div>
                  <input
                    id="lot-ripeness"
                    type="range"
                    min={50}
                    max={100}
                    step={5}
                    value={ripenessPercent}
                    onChange={e => setRipenessPercent(Number(e.target.value))}
                    style={{ accentColor: '#16a34a', padding: 0, border: 'none' }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="fg-tiers-section">
            <div className="fg-tiers-head">
              <div>
                <strong style={{ fontSize: '0.84rem', textTransform: 'uppercase', color: '#0f172a' }}>
                  Bậc giá sỉ theo sản lượng (gợi ý tự động)
                </strong>
                <p style={{ margin: '2px 0 0', fontSize: '0.78rem', color: '#64748b' }}>
                  Nông dân chủ động bật/tắt áp dụng bậc giá theo số ký và tự điều chỉnh giá từng bậc.
                </p>
              </div>
              <div className="fg-tiers-toggles">
                <label className={`fg-toggle-chip${autoCalcTiers ? ' is-on' : ''}`}>
                  <input
                    type="checkbox"
                    checked={autoCalcTiers}
                    onChange={e => handleToggleAutoCalc(e.target.checked)}
                  />
                  Tự tính theo giá gốc
                </label>
                <label className={`fg-toggle-chip${tiersEnabled ? ' is-on' : ''}`}>
                  <input
                    type="checkbox"
                    checked={tiersEnabled}
                    onChange={e => setTiersEnabled(e.target.checked)}
                  />
                  Bật bán theo bậc ký (Nông dân set giá)
                </label>
              </div>
            </div>

            {tiersEnabled && (
              <div className="fg-tier-grid">
                {tiers.map((tier, idx) => (
                  <div
                    key={tier.id}
                    className={`fg-tier-card${idx === 1 ? ' is-mid' : idx === 2 ? ' is-high' : ''}`}
                  >
                    <div className="fg-tier-card-top">
                      <span>{tier.label}</span>
                      <span className="fg-tier-discount">{tier.discountLabel}</span>
                    </div>
                    <div className="fg-tier-input-row">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={tierPriceTexts[idx] ?? String(tier.pricePerKg)}
                        onChange={e => {
                          const digits = onlyDigits(e.target.value);
                          setAutoCalcTiers(false);
                          setTierPriceTexts(prev => prev.map((v, i) => (i === idx ? digits : v)));
                          const val = Number(digits) || 0;
                          setTiers(prev =>
                            prev.map((t, i) => (i === idx ? { ...t, pricePerKg: val } : t))
                          );
                        }}
                        onBlur={() => {
                          const raw = tierPriceTexts[idx];
                          if (!raw) return;
                          const safe = Math.max(500, Number(raw) || 500);
                          setTierPriceTexts(prev => prev.map((v, i) => (i === idx ? String(safe) : v)));
                          setTiers(prev =>
                            prev.map((t, i) => (i === idx ? { ...t, pricePerKg: safe } : t))
                          );
                        }}
                      />
                      <span style={{ fontSize: '0.76rem', color: '#64748b' }}>đ/kg</span>
                    </div>
                    <div className="fg-tier-label-row">
                      <span>Mức ký:</span>
                      <input
                        type="text"
                        value={tier.label}
                        onChange={e =>
                          setTiers(prev =>
                            prev.map((t, i) => (i === idx ? { ...t, label: e.target.value } : t))
                          )
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="fg-cert-section">
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <strong style={{ fontSize: '0.82rem', textTransform: 'uppercase', color: '#0f172a' }}>
                Chứng chỉ canh tác / chất lượng (nếu có — không bắt buộc)
              </strong>
              <span style={{ fontSize: '0.76rem', color: '#15803d', fontWeight: 600 }}>
                Không chọn chứng chỉ vẫn đăng bán bình thường
              </span>
            </div>
            <div className="fg-cert-pills">
              <button
                type="button"
                className={`fg-cert-pill${certifications.length === 0 ? ' is-selected' : ''}`}
                onClick={() => setCertifications([])}
              >
                Không chọn chứng chỉ (vẫn đăng bán bình thường)
              </button>
              {CERTIFICATION_OPTIONS.map(cert => (
                <button
                  key={cert}
                  type="button"
                  className={`fg-cert-pill${certifications.includes(cert) ? ' is-selected' : ''}`}
                  onClick={() => toggleCert(cert)}
                >
                  {cert}
                </button>
              ))}
            </div>
          </div>
          <div className="fg-lot-deposit-box" role="region" aria-label="Đặt cọc cam kết cho cả lô hàng">
            <div className="fg-lot-deposit-head">
              <strong>
                <LucideIcon name="shieldCheck" size={16} /> Đặt cọc cam kết cho cả lô nông sản (10%)
              </strong>
              <span className="fg-lot-deposit-badge">Bắt buộc khi đăng lô mới</span>
            </div>
            <div className="fg-lot-deposit-grid">
              <div>
                <span>Tổng sản lượng cả lô</span>
                <strong>{totalKg.toLocaleString('vi-VN')} kg</strong>
              </div>
              <div>
                <span>Tổng giá trị cả lô (tạm tính)</span>
                <strong>{money(totalLotValueVnd)}</strong>
              </div>
              <div>
                <span>Tiền đặt cọc cả lô (10%)</span>
                <strong className="fg-lot-deposit-amount">{money(lotDepositVnd)}</strong>
              </div>
            </div>
            <label className="fg-lot-deposit-check">
              <input
                type="checkbox"
                checked={lotDepositConfirmed}
                onChange={e => setLotDepositConfirmed(e.target.checked)}
              />
              <span>
                Tôi xác nhận đặt cọc cam kết <strong>{money(lotDepositVnd)}</strong> (10% tổng giá trị cả lô) để đảm bảo nguồn hàng đúng sản lượng &amp; chất lượng khi Admin duyệt mở bán (giao dịch ký quỹ mô phỏng demo).
              </span>
            </label>
          </div>
        </div>

        <div className="fg-modal-footer">
          <button type="button" className="fg-btn-outline" onClick={onClose} disabled={saving}>
            Hủy
          </button>
          <button type="submit" className="fg-btn-approve" disabled={saving || !lotDepositConfirmed}>
            <LucideIcon name="arrowRight" size={14} />
            {saving ? 'Đang gửi...' : `Xác Nhận Đặt Cọc ${money(lotDepositVnd)} & Đăng Lô`}
          </button>
        </div>
      </form>
    </div>
  );
}
