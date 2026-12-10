import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { API_BASE_URL, type BackendUser } from '../services/apiClient';
import { CANONICAL_ACCOUNTS } from '../constants/canonicalAccounts';
import { SmartQrCode } from '../components/shared/SmartQrCode';
import { LoadingSpinner } from '../components/shared/Feedback';
import { LucideIcon } from '../components/shared/LucideIcon';
import './partner-purchase-history.css';

const PROD_API_BASE = 'https://farmgo-b2b.onrender.com/api';
const DEFAULT_PUBLIC_ORIGIN = 'https://farmgo-b2-b.vercel.app';

interface DossierHistoryRecord {
  orderCode: string;
  status: string;
  createdAt: string;
  deliveredAt: string | null;
  totalVnd: number;
  totalKg: number;
  itemSummary: string;
  buyerName: string;
  supplierNames: string[];
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatVnd(amount: number): string {
  return `${Math.round(amount || 0).toLocaleString('vi-VN')}đ`;
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return 'Chưa cập nhật';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Chưa cập nhật';
  return parsed.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getStatusMeta(status: string): { label: string; tone: 'active' | 'done' | 'cancelled' } {
  const upper = (status || '').toUpperCase();
  if (upper === 'DELIVERED') return { label: 'Đã giao', tone: 'done' };
  if (upper === 'CANCELLED') return { label: 'Đã hủy', tone: 'cancelled' };
  if (upper === 'TRANSIT' || upper === 'DISPATCHED') return { label: 'Đang giao', tone: 'active' };
  if (upper === 'CONFIRMED' || upper === 'SUPPLIER_CONFIRMED') return { label: 'Đã xác nhận', tone: 'active' };
  if (upper === 'AGGREGATED') return { label: 'Đang chuẩn bị', tone: 'active' };
  if (upper === 'PAID' || upper === 'PLACED') return { label: 'Đã đặt mua', tone: 'active' };
  return { label: 'Đã đặt mua', tone: 'active' };
}

function getInitialPublicOrigin(): string {
  if (typeof window === 'undefined') return DEFAULT_PUBLIC_ORIGIN;
  const host = window.location.hostname;
  if (host === 'localhost' || host === '127.0.0.1') {
    return DEFAULT_PUBLIC_ORIGIN;
  }
  return window.location.origin;
}

async function fetchPublicJson<T>(path: string): Promise<T> {
  const candidates =
    API_BASE_URL === PROD_API_BASE ? [PROD_API_BASE] : [API_BASE_URL, PROD_API_BASE];

  let lastError: Error | null = null;
  for (const base of candidates) {
    const isLocal = base.includes('localhost') || base.includes('127.0.0.1');
    const maxAttempts = isLocal ? 1 : 2;
    const timeoutMs = isLocal ? 2000 : 25000;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const res = await fetch(`${base}${path}`, {
          method: 'GET',
          cache: 'no-store',
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) {
          throw new Error(`Máy chủ trả về mã ${res.status}`);
        }
        return (await res.json()) as T;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error('Không thể kết nối máy chủ');
      }
    }
  }
  throw lastError || new Error('Không thể tải lịch sử đơn hàng. Vui lòng thử lại.');
}

export function PartnerPurchaseHistoryPage() {
  const { buyerId, supplierId } = useParams<{ buyerId?: string; supplierId?: string }>();
  const resolvedBuyerId = buyerId || CANONICAL_ACCOUNTS.BUYER.id;
  const resolvedSupplierId = supplierId || CANONICAL_ACCOUNTS.SUPPLIER.id;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [records, setRecords] = useState<DossierHistoryRecord[]>([]);
  const [accounts, setAccounts] = useState<BackendUser[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const requestSeqRef = useRef(0);

  const [searchQuery, setSearchQuery] = useState('');
  const [publicOrigin, setPublicOrigin] = useState<string>(getInitialPublicOrigin);
  const [showQrModal, setShowQrModal] = useState(false);

  const loadFromSupabase = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const [historyData, accountsData] = await Promise.all([
        fetchPublicJson<DossierHistoryRecord[]>('/journeys/dossiers/history'),
        fetchPublicJson<BackendUser[]>('/auth/accounts').catch(() => [] as BackendUser[]),
      ]);

      if (seq !== requestSeqRef.current) return;
      setRecords(Array.isArray(historyData) ? historyData : []);
      setAccounts(Array.isArray(accountsData) ? accountsData : []);
      setLastSyncedAt(new Date().toISOString());
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể kết nối dữ liệu đơn hàng. Vui lòng bấm Thử lại.'
      );
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadFromSupabase();
  }, [loadFromSupabase]);

  useEffect(() => {
    if (!showQrModal) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowQrModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showQrModal]);

  const buyerInfo = useMemo(() => {
    const matched = accounts.find(
      acc => acc.id === resolvedBuyerId || (acc.role === 'BUYER' && resolvedBuyerId === 'quan-bon-mua')
    );
    return {
      id: matched?.id || resolvedBuyerId,
      name: matched?.name || CANONICAL_ACCOUNTS.BUYER.name,
      phone: matched?.phone || CANONICAL_ACCOUNTS.BUYER.phone,
      address: matched?.address || CANONICAL_ACCOUNTS.BUYER.address,
    };
  }, [accounts, resolvedBuyerId]);

  const supplierInfo = useMemo(() => {
    const matched = accounts.find(acc => acc.id === resolvedSupplierId);
    return {
      id: matched?.id || resolvedSupplierId,
      name: matched?.name || CANONICAL_ACCOUNTS.SUPPLIER.name,
      phone: matched?.phone || CANONICAL_ACCOUNTS.SUPPLIER.phone,
      address: matched?.address || CANONICAL_ACCOUNTS.SUPPLIER.address,
    };
  }, [accounts, resolvedSupplierId]);

  const pairOrders = useMemo(() => {
    const buyerNeedle = normalizeText(buyerInfo.name).split(' ').slice(0, 2).join(' ');
    const supplierNeedle = normalizeText(supplierInfo.name);

    return records
      .filter(record => {
        const recBuyer = normalizeText(record.buyerName || '');
        const recSuppliers = (record.supplierNames || []).map(name => normalizeText(name));

        const buyerMatches =
          !buyerNeedle ||
          recBuyer.includes(buyerNeedle) ||
          recBuyer.includes(normalizeText(buyerInfo.name)) ||
          recBuyer.includes('bon mua');

        const supplierMatches =
          !supplierNeedle ||
          recSuppliers.some(
            sup =>
              sup.includes(supplierNeedle) ||
              supplierNeedle.includes(sup) ||
              sup.includes('chu sau')
          );

        return buyerMatches && supplierMatches;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [records, buyerInfo.name, supplierInfo.name]);

  const filteredOrders = useMemo(() => {
    const q = normalizeText(searchQuery);
    if (!q) return pairOrders;
    return pairOrders.filter(order => {
      const haystack = normalizeText(
        [order.orderCode, order.itemSummary, getStatusMeta(order.status).label].join(' ')
      );
      return haystack.includes(q);
    });
  }, [pairOrders, searchQuery]);

  const summary = useMemo(() => {
    const totalKg = pairOrders.reduce((sum, o) => sum + (o.totalKg || 0), 0);
    const totalVnd = pairOrders.reduce((sum, o) => sum + (o.totalVnd || 0), 0);
    return {
      orderCount: pairOrders.length,
      totalKg,
      totalVnd,
    };
  }, [pairOrders]);

  const cleanOrigin = publicOrigin.trim().replace(/\/+$/, '') || DEFAULT_PUBLIC_ORIGIN;
  const qrTargetUrl = `${cleanOrigin}/partner-history/${encodeURIComponent(
    resolvedBuyerId
  )}/${encodeURIComponent(resolvedSupplierId)}`;
  const qrLabelTitle = `${buyerInfo.name} · ${supplierInfo.name}`;

  return (
    <div className="pph-shell">
      {/* Thanh thương hiệu tối giản cho trang công khai khi quét QR (không hiển thị tài khoản đăng nhập) */}
      <nav className="pph-brand-bar" aria-label="Thanh thương hiệu FARMGO">
        <div className="pph-brand-inner">
          <div className="pph-brand-left">
            <img src="/farmgo-logo.png" width={58} height={32} alt="FARMGO" />
            <span className="pph-brand-caption">Truy xuất nguồn gốc nông sản</span>
          </div>
          <div className="pph-brand-actions">
            <button
              type="button"
              className="pph-icon-btn"
              onClick={() => void loadFromSupabase()}
              disabled={loading}
              title="Cập nhật dữ liệu mới nhất"
              aria-label="Cập nhật dữ liệu mới nhất"
            >
              <LucideIcon name="refreshCw" size={16} />
            </button>
            <button
              type="button"
              className="pph-qr-pill-btn"
              onClick={() => setShowQrModal(true)}
            >
              <LucideIcon name="qrCode" size={15} /> Mã QR
            </button>
          </div>
        </div>
      </nav>

      <section className="pph-page">
        <header className="pph-header-card">
          <span className="pph-live-tag">
            <LucideIcon name="shieldCheck" size={14} /> Chứng nhận lịch sử nhập hàng FARMGO
          </span>

          <h1 className="pph-title">Lịch sử mua hàng của {buyerInfo.name}</h1>
          <p className="pph-subtitle">
            Nguồn nông sản cung ứng trực tiếp từ <strong>{supplierInfo.name}</strong> ({supplierInfo.address}).
          </p>

          <dl className="pph-metrics-row" aria-label="Tổng hợp mua hàng">
            <div className="pph-metric-item">
              <dt>Số đơn đã mua</dt>
              <dd>{summary.orderCount} đơn</dd>
            </div>
            <div className="pph-metric-item">
              <dt>Tổng khối lượng</dt>
              <dd>{summary.totalKg.toLocaleString('vi-VN')} kg</dd>
            </div>
            <div className="pph-metric-item">
              <dt>Tổng giá trị</dt>
              <dd>{formatVnd(summary.totalVnd)}</dd>
            </div>
          </dl>
        </header>

        <section className="pph-ledger-section" aria-label="Danh sách đơn hàng đã mua">
          <div className="pph-ledger-header">
            <h2>Tất cả đơn đã mua ({filteredOrders.length})</h2>
            {lastSyncedAt && (
              <span className="pph-sync-time">Cập nhật: {formatDateTime(lastSyncedAt)}</span>
            )}
          </div>

          <div className="pph-search-wrap">
            <LucideIcon name="search" size={16} className="pph-search-icon" />
            <input
              type="search"
              className="pph-search-input"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Tìm theo tên trái cây, rau củ hoặc mã đơn..."
              aria-label="Tìm kiếm đơn hàng"
            />
          </div>

          {loading && pairOrders.length === 0 ? (
            <div className="pph-state-box">
              <LoadingSpinner text="Đang tải danh sách đơn hàng đã mua..." />
              <p className="pph-state-hint">
                Đang đồng bộ trực tiếp từ cơ sở dữ liệu FARMGO, vui lòng đợi trong giây lát.
              </p>
            </div>
          ) : error && pairOrders.length === 0 ? (
            <div className="pph-state-box is-error" role="alert">
              <LucideIcon name="alertTriangle" size={26} />
              <h3>Chưa tải được lịch sử đơn hàng</h3>
              <p>{error}</p>
              <button
                type="button"
                className="btn-primary pph-action-btn"
                onClick={() => void loadFromSupabase()}
              >
                <LucideIcon name="refreshCw" size={15} /> Thử tải lại
              </button>
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="pph-state-box">
              <LucideIcon name="package" size={26} />
              <h3>Chưa có đơn hàng phù hợp</h3>
              <p>
                {pairOrders.length === 0
                  ? 'Hiện chưa có đơn hàng nào được ghi nhận giữa hai đối tác này.'
                  : 'Không có đơn hàng nào khớp với từ khóa bạn vừa nhập.'}
              </p>
              {searchQuery && (
                <button
                  type="button"
                  className="btn-secondary pph-action-btn"
                  onClick={() => setSearchQuery('')}
                >
                  Xem tất cả đơn
                </button>
              )}
            </div>
          ) : (
            <div className="pph-order-list">
              {filteredOrders.map(order => {
                const statusMeta = getStatusMeta(order.status);
                return (
                  <article key={order.orderCode} className="pph-order-card">
                    <div className="pph-order-main">
                      <div className="pph-order-top">
                        <strong className="pph-order-code">#{order.orderCode}</strong>
                        <span className={`pph-status-pill is-${statusMeta.tone}`}>
                          {statusMeta.label}
                        </span>
                      </div>

                      <p className="pph-order-items">
                        <strong>{order.totalKg.toLocaleString('vi-VN')} kg</strong> ·{' '}
                        {order.itemSummary || 'Nông sản tươi Gia Lai'}
                      </p>

                      <div className="pph-order-meta-grid">
                        <span>
                          <LucideIcon name="calendar" size={14} /> Ngày đặt: {formatDateTime(order.createdAt)}
                        </span>
                        {order.deliveredAt && (
                          <span>
                            <LucideIcon name="checkCircle" size={14} /> Ngày giao: {formatDateTime(order.deliveredAt)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="pph-order-side">
                      <div className="pph-order-amount">{formatVnd(order.totalVnd)}</div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section className="pph-partners-footer" aria-label="Thông tin đối tác">
          <div className="pph-partners-strip">
            <div className="pph-partner-box">
              <span className="pph-partner-role">
                <LucideIcon name="store" size={14} /> Nhà hàng / Quán (Bên mua)
              </span>
              <strong>{buyerInfo.name}</strong>
              <p className="pph-partner-meta">
                <LucideIcon name="mapPin" size={13} /> {buyerInfo.address}
              </p>
              <p className="pph-partner-meta">
                <LucideIcon name="phone" size={13} /> {buyerInfo.phone}
              </p>
            </div>

            <div className="pph-partner-box">
              <span className="pph-partner-role">
                <LucideIcon name="leaf" size={14} /> Nhà vườn cung ứng
              </span>
              <strong>{supplierInfo.name}</strong>
              <p className="pph-partner-meta">
                <LucideIcon name="mapPin" size={13} /> {supplierInfo.address}
              </p>
              <p className="pph-partner-meta">
                <LucideIcon name="phone" size={13} /> {supplierInfo.phone}
              </p>
              <Link
                to={`/farm/${encodeURIComponent(supplierInfo.id)}`}
                className="pph-farm-link"
              >
                Xem hồ sơ {supplierInfo.name} →
              </Link>
            </div>
          </div>
        </section>
      </section>

      {showQrModal && (
        <div
          className="pph-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pph-modal-title"
          onClick={() => setShowQrModal(false)}
        >
          <div className="pph-modal-card" onClick={e => e.stopPropagation()}>
            <div className="pph-modal-head">
              <h3 id="pph-modal-title">Mã QR Lịch sử mua hàng</h3>
              <button
                type="button"
                className="pph-modal-close"
                onClick={() => setShowQrModal(false)}
                aria-label="Đóng hộp thoại mã QR"
              >
                <LucideIcon name="x" size={18} />
              </button>
            </div>
            <p className="pph-modal-desc">
              Quét mã QR bằng điện thoại để xem lịch sử mua hàng của <strong>{buyerInfo.name}</strong> từ{' '}
              <strong>{supplierInfo.name}</strong>.
            </p>
            <SmartQrCode
              url={qrTargetUrl}
              farmName={qrLabelTitle}
              size={240}
              badgeText="LỊCH SỬ MUA HÀNG"
              calloutTitle="QUÉT MÃ XEM LỊCH SỬ MUA HÀNG"
              calloutSubtitle={`Nông sản cung ứng từ ${supplierInfo.name} cho ${buyerInfo.name}.`}
              footerNote="FARMGO B2B · Minh bạch nguồn gốc nông sản"
              printButtonLabel="In tem QR A6"
              showDownloadButton
              downloadFileName={`qr-lich-su-${resolvedBuyerId}-${resolvedSupplierId}.png`}
            />

            <div className="pph-origin-control">
              <label htmlFor="pph-origin-input">Tên miền công khai gắn vào mã QR:</label>
              <div className="pph-origin-row">
                <input
                  id="pph-origin-input"
                  type="url"
                  value={publicOrigin}
                  onChange={e => setPublicOrigin(e.target.value)}
                  placeholder={DEFAULT_PUBLIC_ORIGIN}
                />
                {cleanOrigin !== DEFAULT_PUBLIC_ORIGIN && (
                  <button
                    type="button"
                    className="btn-secondary pph-origin-reset"
                    onClick={() => setPublicOrigin(DEFAULT_PUBLIC_ORIGIN)}
                  >
                    Mặc định
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
