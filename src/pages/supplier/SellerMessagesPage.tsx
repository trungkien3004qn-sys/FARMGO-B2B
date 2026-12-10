import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  fetchSupplierChatMessages,
  sendChatMessageToBackend,
  type RemoteChatMessage,
} from '../../services/syncClient';
import { getActiveUserForRole } from '../../services/authService';
import { CANONICAL_ACCOUNTS } from '../../constants/canonicalAccounts';
import { LucideIcon } from '../../components/shared/LucideIcon';
import { LoadingSpinner } from '../../components/shared/Feedback';

interface ThreadSummary {
  conversationKey: string;
  customerId: string;
  customerName: string;
  productId: string | null;
  messages: RemoteChatMessage[];
  lastMessage: RemoteChatMessage;
}

const QUICK_REPLIES = [
  'Dạ hàng đang có sẵn tại vườn, thu hoạch sáng sớm mai ạ!',
  'Độ chín đạt chuẩn B2B, giao lạnh trong ngày cho quán ạ.',
  'Quán cứ đặt đơn trực tiếp trên sàn, nhà vườn xác nhận ngay nhé!',
];

export function SellerMessagesPage() {
  const activeSeller = getActiveUserForRole('SUPPLIER');
  const supplierId = activeSeller?.id || CANONICAL_ACCOUNTS.SUPPLIER.id;
  const sellerName = activeSeller?.name || CANONICAL_ACCOUNTS.SUPPLIER.name;

  const [messages, setMessages] = useState<RemoteChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const historyRef = useRef<HTMLDivElement>(null);

  const loadMessages = useCallback(async () => {
    try {
      const remote = await fetchSupplierChatMessages(supplierId);
      if (Array.isArray(remote)) {
        setMessages(remote);
        setError('');
      }
    } catch {
      setError('Không thể tải tin nhắn từ máy chủ. Đang thử lại...');
    } finally {
      setLoading(false);
    }
  }, [supplierId]);

  useEffect(() => {
    void loadMessages();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void loadMessages();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [loadMessages]);

  const threads = useMemo<ThreadSummary[]>(() => {
    const map = new Map<string, RemoteChatMessage[]>();
    for (const msg of messages) {
      const list = map.get(msg.conversationKey) || [];
      list.push(msg);
      map.set(msg.conversationKey, list);
    }
    const result: ThreadSummary[] = [];
    for (const [conversationKey, list] of map.entries()) {
      const sorted = [...list].sort((a, b) => a.sentAt - b.sentAt);
      const buyerMsg = sorted.find(m => m.senderRole === 'BUYER');
      const lastMessage = sorted[sorted.length - 1];
      result.push({
        conversationKey,
        customerId: lastMessage.customerId,
        customerName: buyerMsg?.senderName || CANONICAL_ACCOUNTS.BUYER.name,
        productId: lastMessage.productId ?? null,
        messages: sorted,
        lastMessage,
      });
    }
    return result.sort((a, b) => b.lastMessage.sentAt - a.lastMessage.sentAt);
  }, [messages]);

  const activeThread = useMemo(() => {
    if (selectedKey) {
      const found = threads.find(t => t.conversationKey === selectedKey);
      if (found) return found;
    }
    return threads[0] || null;
  }, [threads, selectedKey]);

  useEffect(() => {
    if (historyRef.current) {
      historyRef.current.scrollTop = historyRef.current.scrollHeight;
    }
  }, [activeThread?.messages.length, activeThread?.conversationKey]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeThread || !draft.trim() || sending) return;
    const text = draft.trim();
    const sentAt = Date.now();
    const optimistic: RemoteChatMessage = {
      id: `local-${sentAt}`,
      conversationKey: activeThread.conversationKey,
      customerId: activeThread.customerId,
      supplierId,
      productId: activeThread.productId,
      senderRole: 'SUPPLIER',
      senderName: sellerName,
      text,
      sentAt,
    };
    setDraft('');
    setMessages(prev => [...prev, optimistic]);
    setSending(true);
    try {
      await sendChatMessageToBackend({
        conversationKey: optimistic.conversationKey,
        customerId: optimistic.customerId,
        supplierId: optimistic.supplierId,
        productId: optimistic.productId,
        senderRole: 'SUPPLIER',
        senderName: sellerName,
        text,
        sentAt,
      });
      await loadMessages();
    } catch {
      setError('Gửi tin nhắn chưa thành công, vui lòng thử lại.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div className="page-heading" style={{ marginBottom: '4px' }}>
        <div>
          <h1>Tin nhắn với Người mua</h1>
          <p>Đọc và phản hồi trực tiếp mọi câu hỏi từ quán F&amp;B / khách mua sỉ (đồng bộ 2 chiều qua Supabase).</p>
        </div>
        <button type="button" className="btn-secondary" onClick={() => void loadMessages()}>
          <LucideIcon name="refreshCw" size={14} /> Làm mới
        </button>
      </div>

      {error && (
        <div className="fg-feedback is-error" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <LoadingSpinner text="Đang tải hộp thư tin nhắn..." />
      ) : threads.length === 0 ? (
        <div className="seller-panel seller-empty">
          <LucideIcon name="messageCircle" size={36} color="#94a3b8" />
          <h2 style={{ margin: '10px 0 4px' }}>Chưa có tin nhắn nào từ Người mua</h2>
          <p style={{ margin: 0, color: '#64748b' }}>
            Khi khách hàng bấm &ldquo;Chat với người bán&rdquo; trên trang sản phẩm hoặc gian hàng, hội thoại sẽ hiển thị tại đây.
          </p>
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 290px), 1fr))',
            gap: '14px',
            alignItems: 'start',
          }}
        >
          {/* Danh sách hội thoại */}
          <div className="seller-panel" style={{ padding: '12px', marginBottom: 0 }}>
            <h2 style={{ margin: '0 0 10px', fontSize: '0.96rem' }}>
              Hội thoại ({threads.length})
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {threads.map(thread => {
                const isSelected = activeThread?.conversationKey === thread.conversationKey;
                const lastTime = new Date(thread.lastMessage.sentAt).toLocaleString('vi-VN', {
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                });
                return (
                  <button
                    key={thread.conversationKey}
                    type="button"
                    onClick={() => setSelectedKey(thread.conversationKey)}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      border: isSelected ? '1.5px solid #166534' : '1px solid #e2e8f0',
                      background: isSelected ? '#f0fdf4' : '#ffffff',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '3px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'center' }}>
                      <strong style={{ fontSize: '0.88rem', color: '#0f172a' }}>{thread.customerName}</strong>
                      <small style={{ fontSize: '0.72rem', color: '#64748b', whiteSpace: 'nowrap' }}>{lastTime}</small>
                    </div>
                    <span
                      style={{
                        fontSize: '0.8rem',
                        color: '#475569',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {thread.lastMessage.senderRole === 'SUPPLIER' ? 'Bạn: ' : ''}
                      {thread.lastMessage.text}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Khung chat chi tiết */}
          {activeThread && (
            <div
              className="seller-panel"
              style={{
                padding: '14px',
                marginBottom: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
              }}
            >
              <div style={{ borderBottom: '1px solid #e2e8f0', paddingBottom: '10px' }}>
                <strong style={{ fontSize: '0.98rem', color: '#14532d' }}>{activeThread.customerName}</strong>
                <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '2px' }}>
                  {activeThread.productId ? `Hỏi về sản phẩm #${activeThread.productId}` : 'Trao đổi trực tiếp tại gian hàng'}
                </div>
              </div>

              <div
                ref={historyRef}
                style={{
                  maxHeight: '360px',
                  minHeight: '220px',
                  overflowY: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  padding: '6px 4px',
                  background: '#f8faf9',
                  borderRadius: '10px',
                  border: '1px solid #e5ede7',
                }}
              >
                {activeThread.messages.map((msg, idx) => {
                  const isMine = msg.senderRole === 'SUPPLIER';
                  return (
                    <div
                      key={(msg.id || msg.sentAt) + '-' + idx}
                      style={{
                        alignSelf: isMine ? 'flex-end' : 'flex-start',
                        maxWidth: '82%',
                        padding: '8px 12px',
                        borderRadius: '12px',
                        background: isMine ? '#166534' : '#ffffff',
                        color: isMine ? '#ffffff' : '#0f172a',
                        border: isMine ? 'none' : '1px solid #dce5de',
                        fontSize: '0.86rem',
                        lineHeight: 1.45,
                      }}
                    >
                      <div style={{ fontSize: '0.7rem', opacity: 0.78, marginBottom: '2px', fontWeight: 700 }}>
                        {isMine ? sellerName : msg.senderName || activeThread.customerName}
                      </div>
                      <div>{msg.text}</div>
                      <div style={{ fontSize: '0.68rem', opacity: 0.72, marginTop: '3px', textAlign: 'right' }}>
                        {new Date(msg.sentAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {QUICK_REPLIES.map(text => (
                  <button
                    key={text}
                    type="button"
                    className="btn-secondary"
                    style={{ fontSize: '0.76rem', padding: '5px 9px' }}
                    onClick={() => setDraft(text)}
                  >
                    {text}
                  </button>
                ))}
              </div>

              <form onSubmit={e => void handleSend(e)} style={{ display: 'flex', gap: '8px', alignItems: 'flex-end' }}>
                <textarea
                  rows={2}
                  value={draft}
                  onChange={e => setDraft(e.target.value)}
                  placeholder="Nhập phản hồi gửi cho Người mua..."
                  onKeyDown={e => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      e.currentTarget.form?.requestSubmit();
                    }
                  }}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    padding: '9px 11px',
                    borderRadius: '9px',
                    border: '1px solid #cbd5e1',
                    fontFamily: 'inherit',
                    fontSize: '0.88rem',
                    resize: 'vertical',
                  }}
                />
                <button type="submit" className="btn-primary" disabled={!draft.trim() || sending}>
                  {sending ? 'Đang gửi...' : 'Gửi'}
                </button>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
