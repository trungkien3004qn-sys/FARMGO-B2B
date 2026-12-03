import { useEffect, useRef, useState } from 'react';
import type { AutoPricingConfig, MarketPriceSnapshot, ReferencePriceBand } from '../../types';
import {
  GOV_MARKET_PORTAL_URL,
  applyMarketPricesToReferenceBands,
  buildSampleMarketCsv,
  getMarketPriceFeed,
  importMarketPriceCsv,
  roundTo500,
  syncMarketPricesFromGov,
  updateAutoPricingConfig,
} from '../../services/pricingService';
import { money } from '../../components/shared/useCatalog';
import { LucideIcon } from '../../components/shared/LucideIcon';
import { LoadingSpinner } from '../../components/shared/Feedback';

const SOURCE_LABELS: Record<string, { label: string; tone: string }> = {
  LIVE_FETCH: { label: 'Trực tiếp .gov.vn', tone: 'green' },
  CSV_IMPORT: { label: 'Import CSV', tone: 'indigo' },
  FALLBACK_SEED: { label: 'Bản tin dự phòng', tone: 'amber' },
};

export function MarketPriceMonitorPanel({
  referenceBands,
  onBandsUpdated,
}: {
  referenceBands: ReferencePriceBand[];
  onBandsUpdated: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(true);
  const [backendConnected, setBackendConnected] = useState(false);
  const [snapshots, setSnapshots] = useState<MarketPriceSnapshot[]>([]);
  const [config, setConfig] = useState<AutoPricingConfig>({
    id: 'default',
    bandSpreadPercent: 12,
    shockThresholdPercent: 10,
    autoApplyEnabled: false,
    lastSyncedAt: null,
  });

  const [spreadText, setSpreadText] = useState('12');
  const [shockText, setShockText] = useState('10');
  const [autoApply, setAutoApply] = useState(false);

  const [syncing, setSyncing] = useState(false);
  const [savingRule, setSavingRule] = useState(false);
  const [applyingId, setApplyingId] = useState('');
  const [notice, setNotice] = useState<{ tone: 'inrange' | 'below' | 'above'; text: string } | null>(null);

  const loadFeed = async () => {
    try {
      const res = await getMarketPriceFeed();
      setBackendConnected(res.backendConnected);
      setSnapshots(res.snapshots);
      setConfig(res.config);
      setSpreadText(String(res.config.bandSpreadPercent));
      setShockText(String(res.config.shockThresholdPercent));
      setAutoApply(res.config.autoApplyEnabled);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadFeed();
  }, []);

  const handleSync = async () => {
    setSyncing(true);
    setNotice(null);
    try {
      const res = await syncMarketPricesFromGov();
      setBackendConnected(res.backendConnected);
      setSnapshots(res.snapshots);
      setConfig(res.config);
      const autoNote =
        res.autoAppliedCount && res.autoAppliedCount > 0
          ? ` Đã tự động cập nhật khung giá cho ${res.autoAppliedCount} mặt hàng trong ngưỡng an toàn.`
          : '';
      setNotice({
        tone: res.fetchStatus === 'LIVE_OK' || res.fetchStatus === 'LIVE_PARTIAL' ? 'inrange' : 'below',
        text: `${res.message || 'Đã đồng bộ dữ liệu thị trường.'}${autoNote}`,
      });
      if (res.autoAppliedCount && res.autoAppliedCount > 0) {
        onBandsUpdated();
      }
    } catch (err) {
      setNotice({
        tone: 'above',
        text: err instanceof Error ? err.message : 'Không thể đồng bộ giá thị trường.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSyncing(true);
    setNotice(null);
    try {
      const text = await file.text();
      const res = await importMarketPriceCsv(text);
      setBackendConnected(res.backendConnected);
      setSnapshots(res.snapshots);
      setConfig(res.config);
      const autoNote =
        res.autoAppliedCount && res.autoAppliedCount > 0
          ? ` Đã tự động áp dụng cho ${res.autoAppliedCount} mặt hàng an toàn.`
          : '';
      setNotice({
        tone: res.matchedCount > 0 ? 'inrange' : 'below',
        text: `${res.message || ''}${autoNote}`,
      });
      if (res.autoAppliedCount && res.autoAppliedCount > 0) {
        onBandsUpdated();
      }
    } catch (err) {
      setNotice({
        tone: 'above',
        text: err instanceof Error ? err.message : 'Lỗi đọc file CSV.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleDownloadSampleCsv = () => {
    const blob = new Blob(['\uFEFF' + buildSampleMarketCsv()], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'thitruongnongsan-mau.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveConfig = async (nextAutoApply?: boolean) => {
    setSavingRule(true);
    try {
      const spreadVal = Math.min(35, Math.max(3, Number(spreadText) || 12));
      const shockVal = Math.min(40, Math.max(2, Number(shockText) || 10));
      const autoVal = nextAutoApply !== undefined ? nextAutoApply : autoApply;
      setSpreadText(String(spreadVal));
      setShockText(String(shockVal));
      setAutoApply(autoVal);

      const res = await updateAutoPricingConfig({
        bandSpreadPercent: spreadVal,
        shockThresholdPercent: shockVal,
        autoApplyEnabled: autoVal,
      });
      setBackendConnected(res.backendConnected);
      setConfig(res.config);
      setNotice({
        tone: 'inrange',
        text: `Đã lưu quy tắc: Biên độ ±${res.config.bandSpreadPercent}%, ngưỡng sốc giá ±${res.config.shockThresholdPercent}%, Auto-set ${res.config.autoApplyEnabled ? 'BẬT' : 'TẮT'}.`,
      });
    } finally {
      setSavingRule(false);
    }
  };

  const handleApplyOne = async (commodityId: string, commodityName: string) => {
    setApplyingId(commodityId);
    try {
      await applyMarketPricesToReferenceBands({ commodityIds: [commodityId], onlySafe: false });
      onBandsUpdated();
      setNotice({
        tone: 'inrange',
        text: `Đã cập nhật khung giá tham chiếu (Loại 1, 2, 3) cho "${commodityName}". Nhà vườn sẽ thấy khung mới ngay khi đăng lô.`,
      });
    } finally {
      setApplyingId('');
    }
  };

  const handleApplyAllSafe = async () => {
    setApplyingId('ALL_SAFE');
    try {
      const res = await applyMarketPricesToReferenceBands({ onlySafe: true });
      onBandsUpdated();
      setNotice({
        tone: res.skippedShockCount > 0 ? 'below' : 'inrange',
        text: `Đã áp dụng khung giá mới cho ${res.appliedCount} mặt hàng trong ngưỡng an toàn${
          res.skippedShockCount > 0
            ? ` (giữ lại ${res.skippedShockCount} mặt hàng biến động sốc > ±${config.shockThresholdPercent}% để Admin duyệt tay)`
            : ''
        }.`,
      });
    } finally {
      setApplyingId('');
    }
  };

  if (loading) return <LoadingSpinner />;

  const activeSpread = Math.min(35, Math.max(3, Number(spreadText) || config.bandSpreadPercent)) / 100;
  const shockLimit = Math.min(40, Math.max(2, Number(shockText) || config.shockThresholdPercent));
  const shockCount = snapshots.filter(s => Math.abs(s.changePercent) > shockLimit).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Connection & Sync Action Bar */}
      <section className="fg-filter-card" style={{ marginBottom: 0 }}>
        <div className="fg-filter-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span className={`fg-status-badge ${backendConnected ? 'tone-green' : 'tone-amber'}`}>
              ● {backendConnected ? 'Backend NestJS + SQLite đang kết nối' : 'Chế độ cục bộ (chưa bật Backend)'}
            </span>
            <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
              Nguồn chuẩn: <strong>thitruongnongsan.gov.vn</strong>
              {config.lastSyncedAt
                ? ` · Đồng bộ gần nhất: ${new Date(config.lastSyncedAt).toLocaleString('vi-VN')}`
                : ''}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <a
              href={GOV_MARKET_PORTAL_URL}
              target="_blank"
              rel="noreferrer"
              className="fg-btn-outline"
            >
              <LucideIcon name="externalLink" size={14} /> Mở thitruongnongsan.gov.vn
            </a>
            <button type="button" className="fg-btn-outline" onClick={handleDownloadSampleCsv}>
              <LucideIcon name="download" size={14} /> Tải CSV mẫu
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              style={{ display: 'none' }}
              onChange={e => void handleCsvUpload(e)}
            />
            <button
              type="button"
              className="fg-btn-outline"
              disabled={syncing}
              onClick={() => fileRef.current?.click()}
            >
              Import CSV từ .gov.vn
            </button>
            <button
              type="button"
              className="fg-btn-approve"
              disabled={syncing}
              onClick={() => void handleSync()}
            >
              <LucideIcon name="refreshCw" size={14} />
              {syncing ? 'Đang đồng bộ...' : 'Đồng bộ qua Backend'}
            </button>
          </div>
        </div>

        {notice && (
          <div className={`fg-band-alert is-${notice.tone}`} role="status">
            {notice.text}
          </div>
        )}
      </section>

      {/* Auto-Pricing Rule Configuration */}
      <section className="fg-filter-card" style={{ marginBottom: 0 }}>
        <div className="fg-filter-row" style={{ alignItems: 'flex-end' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'flex-end' }}>
            <div className="fg-field" style={{ width: 175 }}>
              <label htmlFor="auto-spread">Biên độ khung (±%)</label>
              <input
                id="auto-spread"
                type="text"
                inputMode="numeric"
                value={spreadText}
                onChange={e => setSpreadText(e.target.value.replace(/[^\d]/g, ''))}
              />
            </div>

            <div className="fg-field" style={{ width: 195 }}>
              <label htmlFor="auto-shock">Ngưỡng cảnh báo sốc giá (±%)</label>
              <input
                id="auto-shock"
                type="text"
                inputMode="numeric"
                value={shockText}
                onChange={e => setShockText(e.target.value.replace(/[^\d]/g, ''))}
              />
            </div>

            <label className={`fg-toggle-chip${autoApply ? ' is-on' : ''}`} style={{ height: 39 }}>
              <input
                type="checkbox"
                checked={autoApply}
                onChange={e => void handleSaveConfig(e.target.checked)}
              />
              Tự động áp dụng (Auto-set) khi đồng bộ
            </label>

            <button
              type="button"
              className="fg-btn-outline"
              style={{ height: 39 }}
              disabled={savingRule}
              onClick={() => void handleSaveConfig()}
            >
              {savingRule ? 'Đang lưu...' : 'Lưu quy tắc'}
            </button>
          </div>

          <button
            type="button"
            className="fg-btn-approve"
            style={{ height: 39 }}
            disabled={applyingId === 'ALL_SAFE'}
            onClick={() => void handleApplyAllSafe()}
          >
            {applyingId === 'ALL_SAFE'
              ? 'Đang áp dụng...'
              : `Áp dụng tất cả khung an toàn (${snapshots.length - shockCount}/${snapshots.length})`}
          </button>
        </div>

        <div className="fg-lock-note">
          <LucideIcon name="info" size={13} />
          Khung gợi ý tự tính: <strong>Sàn = Giá thị trường × (1 − {Math.round(activeSpread * 100)}%)</strong>,{' '}
          <strong>Trần = Giá thị trường × (1 + {Math.round(activeSpread * 100)}%)</strong> cho Loại 1; tự quy đổi Loại 2 (82%) &amp; Loại 3 (65%).
          {shockCount > 0 && (
            <strong style={{ color: '#b91c1c' }}>
              {' '}Hiện có {shockCount} mặt hàng biến động mạnh (&gt; ±{shockLimit}%) cần Admin duyệt tay.
            </strong>
          )}
        </div>
      </section>

      {/* Market Price Comparison Table */}
      <section className="fg-lot-table-wrap">
        <div style={{ overflowX: 'auto' }}>
          <table className="fg-lot-table">
            <thead>
              <tr>
                <th>Nông sản &amp; Vùng</th>
                <th>Giá thị trường hôm nay</th>
                <th>Khung FARMGO hiện tại (Loại 1)</th>
                <th>Khung gợi ý mới (±{Math.round(activeSpread * 100)}%)</th>
                <th>Nguồn &amp; Cảnh báo</th>
                <th style={{ textAlign: 'center' }}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {snapshots.map(snap => {
                const currentBand = referenceBands.find(
                  b => b.commodityId === snap.commodityId && b.grade === 'GRADE_1'
                );
                const suggestedMin = roundTo500(snap.marketPriceVnd * (1 - activeSpread));
                const suggestedMax = Math.max(
                  suggestedMin + 500,
                  roundTo500(snap.marketPriceVnd * (1 + activeSpread))
                );
                const isShock = Math.abs(snap.changePercent) > shockLimit;
                const srcMeta = SOURCE_LABELS[snap.sourceMode] || SOURCE_LABELS.FALLBACK_SEED;
                const isChanged =
                  !currentBand ||
                  currentBand.minPricePerKg !== suggestedMin ||
                  currentBand.maxPricePerKg !== suggestedMax;

                return (
                  <tr key={snap.commodityId}>
                    <td>
                      <strong style={{ color: '#0f172a', display: 'block' }}>{snap.commodityName}</strong>
                      <span style={{ fontSize: '0.78rem', color: '#64748b' }}>{snap.regionLabel}</span>
                    </td>

                    <td>
                      <strong style={{ fontSize: '0.96rem', color: '#0f172a' }}>
                        {money(snap.marketPriceVnd)}/kg
                      </strong>
                      <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: 2 }}>
                        Hôm qua: {money(snap.previousPriceVnd)} ·{' '}
                        <strong
                          style={{
                            color:
                              snap.changePercent > 0
                                ? '#dc2626'
                                : snap.changePercent < 0
                                ? '#15803d'
                                : '#64748b',
                          }}
                        >
                          {snap.changePercent > 0 ? `+${snap.changePercent}%` : `${snap.changePercent}%`}
                        </strong>
                      </div>
                    </td>

                    <td>
                      {currentBand ? (
                        <>
                          <strong>
                            {money(currentBand.minPricePerKg)} – {money(currentBand.maxPricePerKg)}
                          </strong>
                          <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                            Gợi ý: {money(currentBand.suggestedPricePerKg)}/kg
                          </div>
                        </>
                      ) : (
                        <span style={{ color: '#94a3b8' }}>Mặc định</span>
                      )}
                    </td>

                    <td>
                      <strong style={{ color: '#15803d' }}>
                        {money(suggestedMin)} – {money(suggestedMax)}
                      </strong>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                        Gợi ý mới: {money(snap.marketPriceVnd)}/kg (tự tính Loại 2 &amp; 3)
                      </div>
                    </td>

                    <td>
                      <span className={`fg-status-badge tone-${srcMeta.tone}`}>{srcMeta.label}</span>
                      {isShock && (
                        <div style={{ marginTop: 6 }}>
                          <span className="fg-status-badge tone-red">
                            Cảnh báo sốc giá ({snap.changePercent > 0 ? '+' : ''}{snap.changePercent}%)
                          </span>
                        </div>
                      )}
                    </td>

                    <td style={{ textAlign: 'center' }}>
                      <button
                        type="button"
                        className={isShock ? 'fg-btn-revise' : isChanged ? 'fg-btn-approve' : 'fg-btn-outline'}
                        disabled={applyingId === snap.commodityId}
                        onClick={() => void handleApplyOne(snap.commodityId, snap.commodityName)}
                      >
                        {applyingId === snap.commodityId
                          ? 'Đang áp dụng...'
                          : isShock
                          ? 'Duyệt tay & Áp dụng'
                          : isChanged
                          ? 'Áp dụng 3 phân loại'
                          : 'Đã đồng bộ'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
