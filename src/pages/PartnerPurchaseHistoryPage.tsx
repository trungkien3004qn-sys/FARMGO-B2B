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
  carrierName: string | null;
  driverName: string | null;
  completedSteps: number;
  totalSteps: number;
  photoCount: number;
  videoCount: number;
  gpsCount: number;
  hasMissingEvidence: boolean;
}

type StatusFilter = 'ALL' | 'ACTIVE' | 'DELIVERED' | 'CANCELLED';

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
  if (upper === 'DELIVERED') return { label: 'Đã giao hoàn tất', tone: 'done' };
  if (upper === 'CANCELLED') return { label: 'Đã hủy', tone: 'cancelled' };
  if (upper === 'TRANSIT' || upper === 'DISPATCHED') return { label: 'Đang vận chuyển', tone: 'active' };
  if (upper === 'CONFIRMED' || upper === 'SUPPLIER_CONFIRMED') return { label: 'Nhà vườn đã xác nhận', tone: 'active' };
  if (upper === 'AGGREGATED') return { label: 'Đã gom đơn', tone: 'active' };
  if (upper === 'PAID' || upper === 'PLACED') return { label: 'Đã thanh toán', tone: 'active' };
  return { label: status || 'Đang xử lý', tone: 'active' };
}

function getInitialPublicOrigin(): string {
  if (typeof window === 'undefined') return DEFAULT_PUBLIC_ORIGIN;
  const host = window.location.hostname;
  if (host === 'localhost' || host === '127.0.0.1') {
    return DEFAULT_PUBLIC_ORIGIN;
  }
  return window.location.origin;
}

async function fetchJsonWithFallback<T>(path: string): Promise<{ data: T; sourceBase: string }> {
  const candidates =
    API_BASE_URL === PROD_API_BASE ? [API_BASE_URL] : [API_BASE_URL, PROD_API_BASE];

  let lastError: Error | null = null;
  for (const base of candidates) {
    const isLocal = base.includes('localhost') || base.includes('127.0.0.1');
    const timeoutMs = isLocal ? 2000 : 25000;
    try {
      const res = await fetch(`${base}${path}`, {
        method: 'GET',
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        throw new Error(`Máy chủ trả về mã ${res.status}`);
      }
      const data = (await res.json()) as T;
      return { data, sourceBase: base };
    } catch (err) {
      lastError = err instanceof Error ? err : new Error('Không thể kết nối máy chủ');
    }
  }
  throw lastError || new Error('Không thể tải dữ liệu từ Supabase.');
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
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [publicOrigin, setPublicOrigin] = useState<string>(getInitialPublicOrigin);
  const [showQrModal, setShowQrModal] = useState(false);

  const loadFromSupabase = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const [historyRes, accountsRes] = await Promise.all([
        fetchJsonWithFallback<DossierHistoryRecord[]>('/journeys/dossiers/history'),
        fetchJsonWithFallback<BackendUser[]>('/auth/accounts').catch(() => ({
          data: [] as BackendUser[],
          sourceBase: API_BASE_URL,
        })),
      ]);

      if (seq !== requestSeqRef.current) return;
      setRecords(Array.isArray(historyRes.data) ? historyRes.data : []);
      setAccounts(Array.isArray(accountsRes.data) ? accountsRes.data : []);
      setLastSyncedAt(new Date().toISOString());
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể kết nối cơ sở dữ liệu Supabase. Vui lòng thử lại sau vài giây.'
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
      companyName: matched?.companyName || CANONICAL_ACCOUNTS.BUYER.name,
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
    return pairOrders.filter(order => {
      const upper = (order.status || '').toUpperCase();
      if (statusFilter === 'DELIVERED' && upper !== 'DELIVERED') return false;
      if (statusFilter === 'CANCELLED' && upper !== 'CANCELLED') return false;
      if (statusFilter === 'ACTIVE' && (upper === 'DELIVERED' || upper === 'CANCELLED')) return false;

      if (!q) return true;
      const haystack = normalizeText(
        [
          order.orderCode,
          order.itemSummary,
          order.carrierName || '',
          order.driverName || '',
          getStatusMeta(order.status).label,
        ].join(' ')
      );
      return haystack.includes(q);
    });
  }, [pairOrders, searchQuery, statusFilter]);

  const summary = useMemo(() => {
    const activeCount = pairOrders.filter(
      o => !['DELIVERED', 'CANCELLED'].includes((o.status || '').toUpperCase())
    ).length;
    const deliveredCount = pairOrders.filter(
      o => (o.status || '').toUpperCase() === 'DELIVERED'
    ).length;
    const totalKg = pairOrders.reduce((sum, o) => sum + (o.totalKg || 0), 0);
    const totalVnd = pairOrders.reduce((sum, o) => sum + (o.totalVnd || 0), 0);
    const latestOrderDate = pairOrders[0]?.createdAt || null;

    return {
      orderCount: pairOrders.length,
      activeCount,
      deliveredCount,
      totalKg,
      totalVnd,
      latestOrderDate,
    };
  }, [pairOrders]);

  const cleanOrigin = publicOrigin.trim().replace(/\/+$/, '') || DEFAULT_PUBLIC_ORIGIN;
  const qrTargetUrl = `${cleanOrigin}/partner-history/${encodeURIComponent(
    resolvedBuyerId
  )}/${encodeURIComponent(resolvedSupplierId)}`;

  const qrLabelTitle = `${buyerInfo.name} · ${supplierInfo.name}`;

  return (
    <section className="pph-page">
      <div className="pph-toolbar">
        <div className="pph-toolbar-left">
          <Link to="/order-history" className="btn-secondary pph-action-btn">
            <LucideIcon name="chevronLeft" size={16} /> Kho hồ sơ đơn hàng
          </Link>
          <Link to={`/farm/${encodeURIComponent(supplierInfo.id)}`} className="btn-secondary pph-action-btn">
            <LucideIcon name="leaf" size={15} /> Hồ sơ {supplierInfo.name}
          </Link>
        </div>
        <div className="pph-toolbar-right">
          <button
            type="button"
            className="btn-secondary pph-action-btn"
            onClick={() => void loadFromSupabase()}
            disabled={loading}
          >
            <LucideIcon name="refreshCw" size={15} /> {loading ? 'Đang đồng bộ...' : 'Đồng bộ Supabase'}
          </button>
          <button
            type="button"
            className="btn-primary pph-action-btn"
            onClick={() => setShowQrModal(true)}
          >
            <LucideIcon name="qrCode" size={16} /> Mở mã QR lớn / In tem
          </button>
        </div>
      </div>

      <div className="pph-top-layout">
        <header className="pph-hero-card">
          <div className="pph-source-row">
            <span className="pph-live-tag">
              <LucideIcon name="shieldCheck" size={14} /> Dữ liệu đối chiếu trực tiếp từ Supabase
            </span>
            {lastSyncedAt && (
              <span className="pph-sync-time">Cập nhật: {formatDateTime(lastSyncedAt)}</span>
            )}
          </div>

          <h1 className="pph-title">
            Lịch sử mua hàng: {buyerInfo.name} &amp; {supplierInfo.name}
          </h1>
          <p className="pph-lead">
            Trang truy xuất công khai dành cho đối tác F&amp;B và thực khách quét mã QR tại quán,
            hiển thị toàn bộ đơn hàng thực tế đã giao dịch giữa hai bên trên hệ thống FARMGO B2B.
          </p>

          <div className="pph-partners-strip">
            <div className="pph-partner-box">
              <span className="pph-partner-role">
                <LucideIcon name="store" size={14} /> Bên mua (F&amp;B)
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
                <LucideIcon name="leaf" size={14} /> Nhà cung ứng vùng trồng
              </span>
              <strong>{supplierInfo.name}</strong>
              <p className="pph-partner-meta">
                <LucideIcon name="mapPin" size={13} /> {supplierInfo.address}
              </p>
              <p className="pph-partner-meta">
                <LucideIcon name="phone" size={13} /> {supplierInfo.phone}
              </p>
            </div>
          </div>

          <dl className="pph-metrics-row" aria-label="Thống kê lịch sử mua hàng">
            <div className="pph-metric-item">
              <dt>Tổng đơn giao dịch</dt>
              <dd>{summary.orderCount} đơn</dd>
            </div>
            <div className="pph-metric-item">
              <dt>Tổng sản lượng</dt>
              <dd>{summary.totalKg.toLocaleString('vi-VN')} kg</dd>
            </div>
            <div className="pph-metric-item">
              <dt>Tổng giá trị</dt>
              <dd>{formatVnd(summary.totalVnd)}</dd>
            </div>
            <div className="pph-metric-item">
              <dt>Đơn gần nhất</dt>
              <dd className="pph-metric-date">
                {summary.latestOrderDate ? formatDateTime(summary.latestOrderDate) : 'Chưa có'}
              </dd>
            </div>
          </dl>
        </header>

        <aside className="pph-qr-panel" aria-label="Mã QR truy xuất lịch sử mua hàng">
          <div className="pph-qr-panel-head">
            <h2>Mã QR Lịch sử mua hàng</h2>
            <p>
              Quét bằng camera điện thoại hoặc Zalo để mở trực tiếp lịch sử nhập hàng của{' '}
              <strong>{buyerInfo.name}</strong> từ <strong>{supplierInfo.name}</strong>.
            </p>
          </div>

          <SmartQrCode
            url={qrTargetUrl}
            farmName={qrLabelTitle}
            size={210}
            badgeText="LỊCH SỬ MUA HÀNG ĐỐI TÁC"
            calloutTitle="QUÉT MÃ XEM LỊCH SỬ NHẬP NÔNG SẢN"
            calloutSubtitle={`Đối chiếu trực tiếp các đợt nhập hàng giữa ${buyerInfo.name} và ${supplierInfo.name} trên FARMGO.`}
            footerNote="Mã QR truy xuất minh bạch FARMGO B2B · Đồng bộ dữ liệu Supabase"
            printButtonLabel="In tem QR đặt tại quán"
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
        </aside>
      </div>

      <section className="pph-ledger-section" aria-label="Danh sách đơn hàng chi tiết">
        <div className="pph-ledger-header">
          <div>
            <h2>Nhật ký đơn hàng thực tế ({filteredOrders.length}/{pairOrders.length})</h2>
            <p>Mỗi đơn hàng đều gắn hồ sơ 7 mốc vận chuyển, ảnh/video bằng chứng và tọa độ GPS.</p>
          </div>
        </div>

        <div className="pph-controls">
          <div className="pph-search-wrap">
            <LucideIcon name="search" size={16} className="pph-search-icon" />
            <input
              type="search"
              className="pph-search-input"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Tìm theo mã đơn (FG-...), tên trái cây, tài xế hoặc trạng thái..."
              aria-label="Tìm kiếm đơn hàng"
            />
          </div>

          <div className="pph-filter-group" role="group" aria-label="Lọc theo trạng thái đơn hàng">
            {(
              [
                ['ALL', `Tất cả (${pairOrders.length})`],
                ['ACTIVE', `Đang xử lý (${summary.activeCount})`],
                ['DELIVERED', `Hoàn tất (${summary.deliveredCount})`],
                [
                  'CANCELLED',
                  `Đã hủy (${pairOrders.filter(o => (o.status || '').toUpperCase() === 'CANCELLED').length})`,
                ],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`pph-filter-btn ${statusFilter === key ? 'is-active' : ''}`}
                onClick={() => setStatusFilter(key)}
                aria-pressed={statusFilter === key}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {loading && pairOrders.length === 0 ? (
          <div className="pph-state-box">
            <LoadingSpinner text="Đang tải lịch sử mua hàng thật từ Supabase..." />
            <p className="pph-state-hint">
              Nếu máy chủ Render vừa khởi động lại, quá trình đồng bộ có thể mất khoảng 5 đến 10 giây.
            </p>
          </div>
        ) : error && pairOrders.length === 0 ? (
          <div className="pph-state-box is-error" role="alert">
            <LucideIcon name="alertTriangle" size={26} />
            <h3>Không thể tải lịch sử mua hàng</h3>
            <p>{error}</p>
            <button
              type="button"
              className="btn-primary pph-action-btn"
              onClick={() => void loadFromSupabase()}
            >
              <LucideIcon name="refreshCw" size={15} /> Thử kết nối lại
            </button>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="pph-state-box">
            <LucideIcon name="package" size={26} />
            <h3>Chưa tìm thấy đơn hàng phù hợp</h3>
            <p>
              {pairOrders.length === 0
                ? 'Hiện chưa có đơn hàng nào giữa hai đối tác này trên hệ thống Supabase.'
                : 'Không có đơn hàng nào khớp với từ khóa hoặc bộ lọc trạng thái bạn vừa chọn.'}
            </p>
            {(searchQuery || statusFilter !== 'ALL') && (
              <button
                type="button"
                className="btn-secondary pph-action-btn"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('ALL');
                }}
              >
                Xóa bộ lọc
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
                      <span className="pph-step-pill">
                        Tiến độ {order.completedSteps}/{order.totalSteps || 7} mốc
                      </span>
                    </div>

                    <p className="pph-order-items">
                      <strong>Nông sản ({order.totalKg.toLocaleString('vi-VN')} kg):</strong>{' '}
                      {order.itemSummary || 'Đang cập nhật danh mục hàng hóa'}
                    </p>

                    <div className="pph-order-meta-grid">
                      <span>
                        <LucideIcon name="calendar" size={14} /> Đặt lúc: {formatDateTime(order.createdAt)}
                      </span>
                      {order.deliveredAt && (
                        <span>
                          <LucideIcon name="checkCircle" size={14} /> Giao xong: {formatDateTime(order.deliveredAt)}
                        </span>
                      )}
                      <span>
                        <LucideIcon name="truck" size={14} />{' '}
                        {order.carrierName || 'Chờ điều phối ĐVVC'}
                        {order.driverName ? ` (${order.driverName})` : ''}
                      </span>
                    </div>

                    <div className="pph-evidence-row">
                      <span>
                        <LucideIcon name="camera" size={13} /> {order.photoCount} ảnh chứng từ
                      </span>
                      <span>
                        <LucideIcon name="mapPin" size={13} /> {order.gpsCount} mốc GPS
                      </span>
                      {order.videoCount > 0 && (
                        <span>{order.videoCount} video bàn giao</span>
                      )}
                    </div>
                  </div>

                  <div className="pph-order-side">
                    <div className="pph-order-amount">{formatVnd(order.totalVnd)}</div>
                    <Link
                      to={`/order-dossier/${encodeURIComponent(order.orderCode)}`}
                      className="btn-primary pph-order-cta"
                    >
                      <LucideIcon name="shieldCheck" size={15} /> Xem hồ sơ đơn
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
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
              <h3 id="pph-modal-title">Mã QR Lịch sử mua hàng đối tác</h3>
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
              Dán mã QR này tại quầy của <strong>{buyerInfo.name}</strong> để khách hàng hoặc quản lý
              quét và xem toàn bộ lịch sử nhập nông sản từ <strong>{supplierInfo.name}</strong>.
            </p>
            <SmartQrCode
              url={qrTargetUrl}
              farmName={qrLabelTitle}
              size={250}
              badgeText="LỊCH SỬ MUA HÀNG ĐỐI TÁC"
              calloutTitle="QUÉT MÃ XEM LỊCH SỬ NHẬP NÔNG SẢN"
              calloutSubtitle={`Đối chiếu trực tiếp các đợt nhập hàng giữa ${buyerInfo.name} và ${supplierInfo.name} trên FARMGO.`}
              footerNote="Mã QR truy xuất minh bạch FARMGO B2B · Đồng bộ dữ liệu Supabase"
              printButtonLabel="In tem QR A6"
              showDownloadButton
              downloadFileName={`qr-lich-su-${resolvedBuyerId}-${resolvedSupplierId}.png`}
            />
          </div>
        </div>
      )}
    </section>
  );
}
