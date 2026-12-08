import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { LucideIcon } from './LucideIcon';
import './order-history-list.css';

export interface HistoryOrderRow {
  orderId: string;
  status: 'DELIVERED' | 'CANCELLED';
  placedAt?: string;
  completedAt?: string;
  partySummary: string;
  itemsSummary: string;
  totalVnd?: number;
}

const formatDateTime = (iso?: string) => {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
};

const formatVnd = (amount?: number) =>
  typeof amount === 'number' ? `${new Intl.NumberFormat('vi-VN').format(amount)}đ` : '—';

export function OrderHistoryList({
  rows,
  title = 'Lịch sử đơn hàng đã hoàn thành / đã hủy',
  subtitle = 'Đơn hàng hoàn tất hoặc đã hủy được lưu gọn tại đây. Bấm "Xem hồ sơ" để tra cứu ảnh, video, GPS và biên bản 4 bên.',
  emptyMessage = 'Chưa có đơn hàng nào trong lịch sử.',
}: {
  rows: HistoryOrderRow[];
  title?: string;
  subtitle?: string;
  emptyMessage?: string;
}) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const kw = query.trim().toLowerCase();
    const sorted = [...rows].sort((a, b) =>
      (b.completedAt || b.placedAt || '').localeCompare(a.completedAt || a.placedAt || '')
    );
    if (!kw) return sorted;
    return sorted.filter(r =>
      [r.orderId, r.partySummary, r.itemsSummary].join(' ').toLowerCase().includes(kw)
    );
  }, [rows, query]);

  return (
    <section className="ohl-wrap" aria-label={title}>
      <div className="ohl-head">
        <div>
          <h3>
            <LucideIcon name="clipboardList" size={17} /> {title} ({rows.length})
          </h3>
          <p>{subtitle}</p>
        </div>
        <input
          type="search"
          className="ohl-search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Tìm theo mã đơn, đối tác, nông sản..."
        />
      </div>

      {filtered.length === 0 ? (
        <div className="ohl-empty">{emptyMessage}</div>
      ) : (
        <div className="ohl-list" role="list">
          {filtered.map(row => (
            <article key={row.orderId} className="ohl-row" role="listitem">
              <div className="ohl-code-col">
                <strong>#{row.orderId}</strong>
                <span className={`ohl-status ${row.status === 'CANCELLED' ? 'is-cancelled' : 'is-done'}`}>
                  {row.status === 'CANCELLED' ? 'Đã hủy' : 'Hoàn thành'}
                </span>
              </div>

              <div className="ohl-info-col">
                <strong title={row.itemsSummary}>{row.itemsSummary || 'Đơn hàng nông sản B2B'}</strong>
                <small title={row.partySummary}>{row.partySummary}</small>
              </div>

              <div className="ohl-info-col">
                <small>Đặt: {formatDateTime(row.placedAt)}</small>
                <small>
                  {row.status === 'CANCELLED' ? 'Hủy' : 'Hoàn tất'}: {formatDateTime(row.completedAt || row.placedAt)}
                </small>
              </div>

              <div className="ohl-amount">{formatVnd(row.totalVnd)}</div>

              <Link
                to={`/order-dossier/${encodeURIComponent(row.orderId)}`}
                className="ohl-dossier-btn"
              >
                <LucideIcon name="clipboardList" size={14} /> Xem hồ sơ ›
              </Link>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
