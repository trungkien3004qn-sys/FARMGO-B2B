import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { OrderStatus } from '../../types';
import { getAllOrders, getSuppliers } from '../../services/demoService';
import { SmartQrCode } from './SmartQrCode';
import {
  DISPATCHABLE_DRIVERS,
  EVIDENCE_WARNING_NOTE,
  ORDER_MILESTONES,
  buyerCancelExpiredOrder,
  buyerExtendCarrierWait,
  buyerGrantDeliveryConfirmation,
  carrierAcceptAndAssignDriver,
  driverConfirmMilestone,
  getCurrentMilestoneIndex,
  getOrderJourney,
  getRemainingCarrierWaitMs,
  isCarrierWaitExpired,
  sellerConfirmPacking,
  sellerGrantPickupConfirmation,
  subscribeOrderJourneys,
  syncOrderJourneyFromBackend,
  type MilestoneDefinition,
  type MilestoneRecord,
  type OrderJourneyState,
} from '../../services/orderJourneyService';
import { loadMediaObjectUrl, resolveMediaUrl, type StoredMediaMeta } from '../../services/orderJourneyMedia';
import { LucideIcon } from './LucideIcon';
import './order-journey-tracker.css';

export type JourneyViewerRole = 'BUYER' | 'CARRIER' | 'SELLER' | 'DRIVER' | 'ADMIN';

interface OrderJourneyTrackerProps {
  orderId: string;
  role: JourneyViewerRole;
  actorName?: string;
  actorId?: string;
  supplierId?: string;
  orderStatus?: OrderStatus;
  placedAt?: string;
  cancelReason?: string;
  cancelledAt?: string;
  compact?: boolean;
  onOrderUpdated?: () => void;
}

const formatTimestamp = (iso?: string) => {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
};

const formatCountdown = (ms: number) => {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

function getMediaPartyTag(name: string): { key: 'SELLER' | 'BUYER' | 'DRIVER'; label: string; cleanName: string } {
  if (name.startsWith('[Nhà vườn]')) {
    return { key: 'SELLER', label: 'Bằng chứng Nhà vườn', cleanName: name.replace(/^\[Nhà vườn\]\s*/, '') };
  }
  if (name.startsWith('[Người mua]')) {
    return { key: 'BUYER', label: 'Bằng chứng Người mua', cleanName: name.replace(/^\[Người mua\]\s*/, '') };
  }
  return { key: 'DRIVER', label: 'Bằng chứng Tài xế', cleanName: name.replace(/^\[Tài xế\]\s*/, '') };
}

function StoredMediaGallery({
  photos,
  videos,
}: {
  photos: StoredMediaMeta[];
  videos: StoredMediaMeta[];
}) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const created: string[] = [];
    const all = [...photos, ...videos];
    if (!all.length) return;

    Promise.all(
      all.map(async item => {
        const directUrl = resolveMediaUrl(item.url);
        if (directUrl) return [item.id, directUrl] as const;
        const url = await loadMediaObjectUrl(item.id);
        if (url) created.push(url);
        return [item.id, url] as const;
      })
    ).then(entries => {
      if (!active) {
        created.forEach(u => URL.revokeObjectURL(u));
        return;
      }
      const next: Record<string, string> = {};
      for (const [id, url] of entries) {
        if (url) next[id] = url;
      }
      setUrls(next);
    });

    return () => {
      active = false;
      created.forEach(u => URL.revokeObjectURL(u));
    };
  }, [photos, videos]);

  if (!photos.length && !videos.length) return null;

  const partiesOrder: Array<'SELLER' | 'BUYER' | 'DRIVER'> = ['SELLER', 'BUYER', 'DRIVER'];
  const grouped = partiesOrder
    .map(partyKey => {
      const pList = photos.filter(p => getMediaPartyTag(p.name).key === partyKey);
      const vList = videos.filter(v => getMediaPartyTag(v.name).key === partyKey);
      const label =
        partyKey === 'SELLER'
          ? 'Bằng chứng Nhà vườn'
          : partyKey === 'BUYER'
            ? 'Bằng chứng Người mua'
            : 'Bằng chứng Tài xế';
      return { partyKey, label, pList, vList };
    })
    .filter(g => g.pList.length > 0 || g.vList.length > 0);

  return (
    <div className="ojt-media-block">
      {grouped.map(group => (
        <div
          key={group.partyKey}
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            padding: grouped.length > 1 ? '10px 12px' : 0,
            borderRadius: grouped.length > 1 ? '10px' : 0,
            background: grouped.length > 1 ? '#f8fafc' : 'transparent',
            border: grouped.length > 1 ? '1px solid #e2e8f0' : 'none',
          }}
        >
          <span
            style={{
              fontSize: '0.78rem',
              fontWeight: 700,
              color: group.partyKey === 'DRIVER' ? '#0f766e' : '#1d4ed8',
            }}
          >
            {group.label} ({group.pList.length} ảnh · {group.vList.length} video)
          </span>

          {group.pList.length > 0 && (
            <div className="ojt-media-group">
              <span className="ojt-media-label">
                <LucideIcon name="camera" size={13} /> Ảnh xác thực ({group.pList.length})
              </span>
              <div className="ojt-photo-grid">
                {group.pList.map(photo => {
                  const src = urls[photo.id];
                  const cleanName = getMediaPartyTag(photo.name).cleanName;
                  return src ? (
                    <button
                      key={photo.id}
                      type="button"
                      className="ojt-photo-thumb"
                      onClick={() => setLightboxUrl(src)}
                      title={`Xem ảnh ${cleanName}`}
                    >
                      <img src={src} alt={cleanName} />
                    </button>
                  ) : (
                    <div key={photo.id} className="ojt-media-placeholder">
                      <span>{cleanName}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {group.vList.length > 0 && (
            <div className="ojt-media-group">
              <span className="ojt-media-label">
                <LucideIcon name="play" size={13} /> Video xác thực ({group.vList.length})
              </span>
              <div className="ojt-video-grid">
                {group.vList.map(video => {
                  const src = urls[video.id];
                  const cleanName = getMediaPartyTag(video.name).cleanName;
                  return src ? (
                    <div key={video.id} className="ojt-video-card">
                      <video src={src} controls preload="metadata" />
                      <small>{cleanName}</small>
                    </div>
                  ) : (
                    <div key={video.id} className="ojt-media-placeholder">
                      <span>{cleanName}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ))}

      {lightboxUrl && (
        <div
          className="ojt-lightbox"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxUrl(null)}
        >
          <div className="ojt-lightbox-inner" onClick={e => e.stopPropagation()}>
            <button
              type="button"
              className="ojt-lightbox-close"
              onClick={() => setLightboxUrl(null)}
              aria-label="Đóng ảnh"
            >
              ×
            </button>
            <img src={lightboxUrl} alt="Ảnh bằng chứng vận chuyển" />
          </div>
        </div>
      )}
    </div>
  );
}

function DriverMilestoneForm({
  orderId,
  def,
  record,
  driverName,
  onSuccess,
}: {
  orderId: string;
  def: MilestoneDefinition;
  record: MilestoneRecord;
  driverName: string;
  onSuccess: (updated: OrderJourneyState) => void;
}) {
  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [videoFiles, setVideoFiles] = useState<File[]>([]);
  const [allowMissingEvidence, setAllowMissingEvidence] = useState(false);
  const [otpInput, setOtpInput] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const photoInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  const isMissingEvidence = !photoFiles.length || !videoFiles.length;

  const coParty = def.requiresCoConfirmBy;
  const coState = record.coConfirm;
  const isLockedWaitingPartner = Boolean(coParty && !coState?.confirmed);

  if (isLockedWaitingPartner) {
    const partyName = coParty === 'SELLER' ? 'Người bán (Nhà vườn)' : 'Người mua (Quán F&B)';
    const actionText = coParty === 'SELLER' ? 'xác nhận bàn giao & cấp mã OTP' : 'xác nhận nhận hàng & cấp mã OTP';
    return (
      <div className="ojt-locked-box">
        <div className="ojt-locked-icon">
          <LucideIcon name="lock" size={18} />
        </div>
        <div>
          <strong>Đang chờ {partyName} đồng xác nhận</strong>
          <p>
            Để tránh tranh chấp hàng hóa, tài xế chỉ có thể xác nhận mốc này sau khi{' '}
            <b>{partyName}</b> bấm <b>"{actionText}"</b> trên giao diện của họ và cung cấp mã OTP 4 số.
          </p>
        </div>
      </div>
    );
  }

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).filter(f => f.type.startsWith('image/'));
    if (files.length) setPhotoFiles(prev => [...prev, ...files]);
    e.target.value = '';
  };

  const handleVideoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).filter(f => f.type.startsWith('video/'));
    if (files.length) setVideoFiles(prev => [...prev, ...files]);
    e.target.value = '';
  };

  const requiresEvidence = def.requiresDriverEvidence;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (requiresEvidence && isMissingEvidence && !allowMissingEvidence) {
      setError(
        'Bạn chưa tải đủ cả Ảnh và Video. Hãy tải thêm hoặc tích vào ô xác nhận tiếp tục dù thiếu tư liệu!'
      );
      return;
    }
    if (coParty && otpInput.trim().length !== 4) {
      setError('Vui lòng nhập đủ mã OTP 4 chữ số do đối tác cung cấp.');
      return;
    }
    setSubmitting(true);
    try {
      const updated = await driverConfirmMilestone(orderId, def.key, {
        driverName,
        photoFiles: requiresEvidence ? photoFiles : [],
        videoFiles: requiresEvidence ? videoFiles : [],
        allowMissingEvidence: requiresEvidence ? allowMissingEvidence : true,
        note,
        otpInput: otpInput.trim(),
      });
      setPhotoFiles([]);
      setVideoFiles([]);
      setAllowMissingEvidence(false);
      setOtpInput('');
      setNote('');
      onSuccess(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xác nhận mốc thất bại.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form className="ojt-driver-form" onSubmit={e => void handleSubmit(e)}>
      {requiresEvidence && (
        <div className="ojt-warning-note" role="alert">
          <LucideIcon name="alertTriangle" size={16} />
          <span>{EVIDENCE_WARNING_NOTE}</span>
        </div>
      )}

      {coParty && coState?.confirmed && (
        <div className="ojt-co-ready-banner">
          <div className="ojt-co-ready-text">
            <LucideIcon name="checkCircle" size={16} />
            <span>
              <strong>
                {coParty === 'SELLER' ? 'Người bán' : 'Người mua'} ({coState.confirmedBy})
              </strong>{' '}
              đã đồng xác nhận lúc {formatTimestamp(coState.confirmedAt)}. Nhập mã OTP 4 số để tiếp tục:
            </span>
          </div>
          <div className="ojt-otp-input-row">
            <label htmlFor={`otp-${orderId}-${def.key}`}>Mã OTP 4 số:</label>
            <input
              id={`otp-${orderId}-${def.key}`}
              type="text"
              inputMode="numeric"
              maxLength={4}
              value={otpInput}
              onChange={e => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="VD: 4829"
              className="ojt-otp-input"
              required
            />
          </div>
        </div>
      )}

      {requiresEvidence && (
        <div className="ojt-upload-grid">
          <div className="ojt-upload-box">
            <div className="ojt-upload-head">
              <span>
                <LucideIcon name="camera" size={14} /> Chụp / Tải Ảnh (tùy chọn)
              </span>
              <button
                type="button"
                className="ojt-btn-upload"
                onClick={() => photoInputRef.current?.click()}
              >
                + Chọn ảnh ({photoFiles.length})
              </button>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                multiple
                hidden
                onChange={handlePhotoChange}
              />
            </div>
            {photoFiles.length > 0 ? (
              <ul className="ojt-file-list">
                {photoFiles.map((f, idx) => (
                  <li key={`${f.name}-${idx}`}>
                    <span>{f.name}</span>
                    <button
                      type="button"
                      onClick={() => setPhotoFiles(prev => prev.filter((_, i) => i !== idx))}
                      aria-label="Xóa ảnh"
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="ojt-upload-hint">Chưa có ảnh nào (khuyến nghị up ảnh rõ tình trạng hàng).</p>
            )}
          </div>

          <div className="ojt-upload-box">
            <div className="ojt-upload-head">
              <span>
                <LucideIcon name="play" size={14} /> Quay / Tải Video (tùy chọn)
              </span>
              <button
                type="button"
                className="ojt-btn-upload"
                onClick={() => videoInputRef.current?.click()}
              >
                + Chọn video ({videoFiles.length})
              </button>
              <input
                ref={videoInputRef}
                type="file"
                accept="video/*"
                capture="environment"
                multiple
                hidden
                onChange={handleVideoChange}
              />
            </div>
            {videoFiles.length > 0 ? (
              <ul className="ojt-file-list">
                {videoFiles.map((f, idx) => (
                  <li key={`${f.name}-${idx}`}>
                    <span>{f.name}</span>
                    <button
                      type="button"
                      onClick={() => setVideoFiles(prev => prev.filter((_, i) => i !== idx))}
                      aria-label="Xóa video"
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="ojt-upload-hint">Chưa có video nào (khuyến nghị quay clip ngắn kiểm hàng).</p>
            )}
          </div>
        </div>
      )}

      {requiresEvidence && isMissingEvidence && (
        <label className="ojt-missing-check">
          <input
            type="checkbox"
            checked={allowMissingEvidence}
            onChange={e => setAllowMissingEvidence(e.target.checked)}
          />
          <span>
            Tôi xác nhận tiếp tục dù <strong>thiếu ảnh hoặc video bằng chứng</strong> (chấp nhận tự chịu rủi ro khi đối soát nếu hàng có thiệt hại).
          </span>
        </label>
      )}

      <div className="ojt-note-row">
        <input
          type="text"
          value={note}
          onChange={e => setNote(e.target.value)}
          placeholder={
            requiresEvidence
              ? 'Ghi chú tình trạng hàng / nhiệt độ thùng xe / điểm dừng (không bắt buộc)...'
              : 'Ghi chú thời gian dự kiến đến vườn (không bắt buộc)...'
          }
          className="ojt-note-input"
        />
      </div>

      {error && <p className="ojt-error-msg">{error}</p>}

      <button type="submit" className="ojt-btn-submit" disabled={submitting}>
        <LucideIcon name={requiresEvidence ? 'mapPin' : 'truck'} size={15} />
        {submitting
          ? requiresEvidence
            ? 'Đang lấy GPS thiết bị & lưu bằng chứng...'
            : 'Đang xác nhận xe đang đến...'
          : requiresEvidence
            ? `Xác nhận Mốc ${def.stepNumber}: ${def.shortTitle} (Tự lấy Giờ & GPS)`
            : `Xác nhận Mốc ${def.stepNumber}: ${def.shortTitle}`}
      </button>
    </form>
  );
}

function PartnerCoConfirmForm({
  orderId,
  party,
  actorName,
  onSuccess,
}: {
  orderId: string;
  party: 'SELLER' | 'BUYER';
  actorName: string;
  onSuccess: (updated: OrderJourneyState) => void;
}) {
  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [videoFiles, setVideoFiles] = useState<File[]>([]);
  const [allowMissingEvidence, setAllowMissingEvidence] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const photoInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  const requiresEvidence = party === 'SELLER';
  const isMissingEvidence = requiresEvidence && (!photoFiles.length || !videoFiles.length);
  const partyTitle = party === 'SELLER' ? 'Nhà vườn xác nhận bàn giao (Mốc 4)' : 'Người mua xác nhận nhận hàng (Mốc 6)';
  const submitLabel =
    party === 'SELLER'
      ? 'Xác nhận bàn giao, lưu Ảnh/Video & Cấp mã OTP cho tài xế'
      : 'Xác nhận đã nhận hàng & Cấp mã OTP cho tài xế';

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).filter(f => f.type.startsWith('image/'));
    if (files.length) setPhotoFiles(prev => [...prev, ...files]);
    e.target.value = '';
  };

  const handleVideoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).filter(f => f.type.startsWith('video/'));
    if (files.length) setVideoFiles(prev => [...prev, ...files]);
    e.target.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (isMissingEvidence && !allowMissingEvidence) {
      setError(
        'Bạn chưa tải đủ cả Ảnh và Video. Hãy tải thêm hoặc tích vào ô xác nhận tiếp tục dù thiếu tư liệu!'
      );
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        actorName,
        photoFiles: requiresEvidence ? photoFiles : [],
        videoFiles: requiresEvidence ? videoFiles : [],
        allowMissingEvidence: requiresEvidence ? allowMissingEvidence : true,
      };
      const res =
        party === 'SELLER'
          ? await sellerGrantPickupConfirmation(orderId, payload)
          : await buyerGrantDeliveryConfirmation(orderId, payload);
      setPhotoFiles([]);
      setVideoFiles([]);
      setAllowMissingEvidence(false);
      onSuccess(res.journey);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đồng xác nhận thất bại.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form className="ojt-driver-form" onSubmit={e => void handleSubmit(e)}>
      {requiresEvidence && (
        <>
          <div className="ojt-warning-note" role="alert">
            <LucideIcon name="alertTriangle" size={16} />
            <span>
              <strong>{partyTitle}:</strong> {EVIDENCE_WARNING_NOTE}
            </span>
          </div>

          <div className="ojt-upload-grid">
        <div className="ojt-upload-box">
          <div className="ojt-upload-head">
            <span>
              <LucideIcon name="camera" size={14} /> Chụp / Tải Ảnh đối chứng
            </span>
            <button
              type="button"
              className="ojt-btn-upload"
              onClick={() => photoInputRef.current?.click()}
            >
              + Chọn ảnh ({photoFiles.length})
            </button>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              multiple
              hidden
              onChange={handlePhotoChange}
            />
          </div>
          {photoFiles.length > 0 ? (
            <ul className="ojt-file-list">
              {photoFiles.map((f, idx) => (
                <li key={`${f.name}-${idx}`}>
                  <span>{f.name}</span>
                  <button
                    type="button"
                    onClick={() => setPhotoFiles(prev => prev.filter((_, i) => i !== idx))}
                    aria-label="Xóa ảnh"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="ojt-upload-hint">Chưa có ảnh nào (khuyến nghị up ảnh rõ tình trạng hàng bàn giao).</p>
          )}
        </div>

        <div className="ojt-upload-box">
          <div className="ojt-upload-head">
            <span>
              <LucideIcon name="play" size={14} /> Quay / Tải Video đối chứng
            </span>
            <button
              type="button"
              className="ojt-btn-upload"
              onClick={() => videoInputRef.current?.click()}
            >
              + Chọn video ({videoFiles.length})
            </button>
            <input
              ref={videoInputRef}
              type="file"
              accept="video/*"
              capture="environment"
              multiple
              hidden
              onChange={handleVideoChange}
            />
          </div>
          {videoFiles.length > 0 ? (
            <ul className="ojt-file-list">
              {videoFiles.map((f, idx) => (
                <li key={`${f.name}-${idx}`}>
                  <span>{f.name}</span>
                  <button
                    type="button"
                    onClick={() => setVideoFiles(prev => prev.filter((_, i) => i !== idx))}
                    aria-label="Xóa video"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="ojt-upload-hint">Chưa có video nào (khuyến nghị quay clip ngắn lúc bàn giao/nhận hàng).</p>
          )}
        </div>
      </div>

          {isMissingEvidence && (
            <label className="ojt-missing-check">
              <input
                type="checkbox"
                checked={allowMissingEvidence}
                onChange={e => setAllowMissingEvidence(e.target.checked)}
              />
              <span>
                Tôi xác nhận tiếp tục dù <strong>thiếu ảnh hoặc video bằng chứng</strong> (chấp nhận tự chịu rủi ro khi đối soát nếu hàng có thiệt hại).
              </span>
            </label>
          )}
        </>
      )}

      {error && <p className="ojt-error-msg">{error}</p>}

      <button type="submit" className="ojt-btn-submit" disabled={submitting}>
        <LucideIcon name="shieldCheck" size={15} />
        {submitting
          ? requiresEvidence
            ? 'Đang lấy GPS thiết bị, lưu ảnh/video & tạo OTP...'
            : 'Đang xác nhận nhận hàng & tạo mã OTP...'
          : submitLabel}
      </button>
    </form>
  );
}

export function OrderJourneyTracker({
  orderId,
  role,
  actorName,
  actorId,
  supplierId,
  orderStatus,
  placedAt,
  cancelReason: propCancelReason,
  cancelledAt: propCancelledAt,
  compact = false,
  onOrderUpdated,
}: OrderJourneyTrackerProps) {
  const [journey, setJourney] = useState<OrderJourneyState>(() =>
    getOrderJourney(orderId, orderStatus, placedAt)
  );
  const [selectedDriverId, setSelectedDriverId] = useState(DISPATCHABLE_DRIVERS[0].id);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [copiedOtp, setCopiedOtp] = useState('');
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [orderFarms, setOrderFarms] = useState<
    { supplierId: string; name: string; region: string; products: string[] }[]
  >([]);

  useEffect(() => {
    if (!qrModalOpen) return;
    let active = true;
    const cleanTarget = (orderId || '').replace(/^#/, '').trim().toLowerCase();
    Promise.all([getAllOrders(), getSuppliers()]).then(([allOrders, suppliers]) => {
      if (!active) return;
      const found = allOrders.find(o => {
        const cId = (o.id || '').replace(/^#/, '').trim().toLowerCase();
        const cCode = ((o as any).orderCode || '').replace(/^#/, '').trim().toLowerCase();
        return cId === cleanTarget || cCode === cleanTarget;
      });
      if (found && found.items.length > 0) {
        const map = new Map<string, { supplierId: string; name: string; region: string; products: string[] }>();
        for (const it of found.items) {
          const sid = it.supplierId || 'supplier-1';
          const sup = suppliers.find(s => s.id === sid);
          const entry = map.get(sid);
          const label = `${it.quantityKg}kg ${it.productName}`;
          if (entry) {
            entry.products.push(label);
          } else {
            map.set(sid, {
              supplierId: sid,
              name: sup?.name || it.supplierName || 'Nhà Vườn Chú Sáu',
              region: sup?.regionLabel || 'Thôn 2, Xã Ia Băng, Tỉnh Gia Lai',
              products: [label],
            });
          }
        }
        setOrderFarms([...map.values()]);
      } else {
        setOrderFarms(
          suppliers.slice(0, 3).map(s => ({
            supplierId: s.id,
            name: s.name,
            region: s.regionLabel || 'Thôn 2, Xã Ia Băng, Tỉnh Gia Lai',
            products: [],
          }))
        );
      }
    });
    return () => {
      active = false;
    };
  }, [qrModalOpen, orderId]);

  useEffect(() => {
    setJourney(getOrderJourney(orderId, orderStatus, placedAt));
    void syncOrderJourneyFromBackend(orderId).then(remote => {
      if (remote) setJourney(remote);
    });
    return subscribeOrderJourneys(() => {
      setJourney(getOrderJourney(orderId, orderStatus, placedAt));
    });
  }, [orderId, orderStatus, placedAt]);

  const isCancelled = Boolean(
    journey.cancelledByTimeout || String(orderStatus || '').toUpperCase() === 'CANCELLED'
  );
  const rawCancelReason = (
    journey.cancelReason ||
    propCancelReason ||
    'Quá thời gian chờ 30 phút chưa có Đơn vị vận chuyển tiếp nhận'
  )
    .replace(/^Đơn hàng đã bị hủy do\s*/i, '')
    .replace(/^Nhà vườn hủy đơn:\s*/i, '')
    .trim();
  const resolvedCancelledAt = journey.cancelledAt || propCancelledAt || journey.updatedAt;
  const sellerPacked = Boolean(journey.milestones.SELLER_PACKING?.completed);

  // Live 1-second countdown while waiting for Carrier acceptance (after Seller confirmed Mốc 1)
  const waitingForCarrier =
    !isCancelled &&
    sellerPacked &&
    !journey.milestones.CARRIER_DISPATCHED?.completed;

  useEffect(() => {
    if (!waitingForCarrier) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [waitingForCarrier]);

  const currentIdx = getCurrentMilestoneIndex(journey);
  const completedCount = ORDER_MILESTONES.filter(m => journey.milestones[m.key]?.completed).length;
  const allDone = completedCount === ORDER_MILESTONES.length;
  const remainingWaitMs = getRemainingCarrierWaitMs(journey, nowMs);
  const waitExpired = isCarrierWaitExpired(journey, nowMs);

  const handleCarrierAccept = () => {
    setActionError('');
    try {
      const updated = carrierAcceptAndAssignDriver(orderId, {
        carrierId: actorId || 'carrier-1',
        carrierName: actorName || 'Đội Xe Lạnh Cao Nguyên Gia Lai',
        driverId: selectedDriverId,
      });
      setJourney(updated);
      onOrderUpdated?.();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể tiếp nhận đơn.');
    }
  };

  const handleSellerPack = async () => {
    setBusy(true);
    setActionError('');
    try {
      const updated = await sellerConfirmPacking(
        orderId,
        actorName || 'Nhà Vườn Chú Sáu',
        supplierId || 'supplier-1'
      );
      setJourney(updated);
      onOrderUpdated?.();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Chưa thể xác nhận đóng gói.');
    } finally {
      setBusy(false);
    }
  };

  const copyOtp = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedOtp(code);
      setTimeout(() => setCopiedOtp(''), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className={`ojt-container ${compact ? 'is-compact' : ''}`}>
      <div className="ojt-header">
        <div>
          <span className="ojt-eyebrow">
            <LucideIcon name="truck" size={14} /> HÀNH TRÌNH ĐƠN HÀNG 7 MỐC · ĐỒNG BỘ 4 BÊN
          </span>
          <h3 className="ojt-title">
            Mã đơn <span>#{journey.orderId}</span>
          </h3>
          {journey.assignedDriverName && (
            <p className="ojt-assigned-meta">
              ĐVVC: <strong>{journey.carrierName}</strong> · Tài xế:{' '}
              <strong>{journey.assignedDriverName}</strong> ({journey.assignedVehiclePlate})
            </p>
          )}
        </div>
        <div className="ojt-progress-pill" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <Link
            to={`/order-dossier/${encodeURIComponent(journey.orderId)}`}
            className="ojt-btn-qr"
            style={{ textDecoration: 'none' }}
          >
            <LucideIcon name="clipboardList" size={14} /> Hồ sơ đơn hàng
          </Link>
          <button
            type="button"
            className="ojt-btn-qr"
            onClick={() => setQrModalOpen(true)}
          >
            <LucideIcon name="qrCode" size={14} /> QR Nhà vườn
          </button>
          {isCancelled ? (
            <span className="ojt-badge is-expired">
              <LucideIcon name="alertTriangle" size={14} /> Đã hủy đơn hàng
            </span>
          ) : allDone ? (
            <span className="ojt-badge is-done">
              <LucideIcon name="checkCircle" size={14} /> Hoàn tất 7/7 mốc
            </span>
          ) : waitingForCarrier ? (
            <span className={`ojt-badge ${waitExpired ? 'is-expired' : 'is-active'}`}>
              <LucideIcon name="clock" size={14} />{' '}
              {waitExpired
                ? 'Hết hạn chờ ĐVVC'
                : `Chờ ĐVVC nhận · Còn ${formatCountdown(remainingWaitMs)}`}
            </span>
          ) : (
            <span className="ojt-badge is-active">
              Mốc {currentIdx + 1}/7 · {ORDER_MILESTONES[currentIdx].shortTitle}
            </span>
          )}
        </div>
      </div>

      {/* Waiting for Carrier Countdown / Timeout Banner */}
      {waitingForCarrier && (
        <div className={`ojt-wait-banner ${waitExpired ? 'is-expired' : ''}`}>
          <div>
            <strong>
              {waitExpired
                ? '⚠️ Đã hết thời gian chờ 30 phút mà chưa có ĐVVC tiếp nhận!'
                : `⏳ Đang chờ Đơn vị vận chuyển tiếp nhận đơn (còn ${formatCountdown(remainingWaitMs)})`}
            </strong>
            <p>
              {waitExpired
                ? 'Bạn có thể hủy đơn để hoàn tiền ký quỹ hoặc gia hạn thêm 30 phút chờ ĐVVC nhận tuyến.'
                : 'Chỉ khi Đơn vị vận chuyển nhận đơn và điều phối tài xế, đơn hàng mới chính thức được gửi sang Nhà vườn để đóng gói.'}
            </p>
          </div>
          {role === 'BUYER' && waitExpired && (
            <div className="ojt-wait-actions">
              <button
                type="button"
                className="ojt-btn-danger"
                onClick={() => {
                  const updated = buyerCancelExpiredOrder(orderId);
                  setJourney(updated);
                  onOrderUpdated?.();
                }}
              >
                Hủy đơn &amp; Hoàn tiền
              </button>
              <button
                type="button"
                className="ojt-btn-primary"
                onClick={() => {
                  const updated = buyerExtendCarrierWait(orderId, 30);
                  setJourney(updated);
                  onOrderUpdated?.();
                }}
              >
                Gia hạn thêm 30 phút
              </button>
            </div>
          )}
        </div>
      )}

      {/* Shopee-style Horizontal Stepper (2 milestones if cancelled, 7 milestones normally) */}
      {isCancelled ? (
        <>
          <div className="ojt-stepper ojt-stepper-2" role="list" aria-label="Tiến độ đơn hàng đã hủy">
            <div role="listitem" className="ojt-step is-done">
              <div className="ojt-step-node">
                <LucideIcon name="check" size={14} />
              </div>
              <span className="ojt-step-label">
                {sellerPacked ? 'Nhà vườn duyệt' : 'Tiếp nhận đơn'}
              </span>
              <small className="ojt-step-time">
                {new Date(
                  journey.milestones.SELLER_PACKING?.completedAt || journey.placedAt || placedAt || Date.now()
                ).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
              </small>
            </div>
            <div role="listitem" className="ojt-step is-cancelled">
              <div className="ojt-step-node">
                <LucideIcon name="x" size={14} />
              </div>
              <span className="ojt-step-label">Đã hủy đơn</span>
              {resolvedCancelledAt && (
                <small className="ojt-step-time">
                  {new Date(resolvedCancelledAt).toLocaleTimeString('vi-VN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </small>
              )}
            </div>
          </div>

          <div className="ojt-timeline">
            <div className="ojt-item is-done">
              <div className="ojt-item-rail">
                <span className="ojt-dot">
                  <LucideIcon name="check" size={12} />
                </span>
                <span className="ojt-line is-cancelled" />
              </div>
              <div className="ojt-item-body">
                <div className="ojt-item-top">
                  <div>
                    <h4>
                      Mốc 1: {sellerPacked ? ORDER_MILESTONES[0].title : 'Tiếp nhận đơn hàng'}
                    </h4>
                    <p className="ojt-item-desc">
                      {sellerPacked
                        ? ORDER_MILESTONES[0].description
                        : 'Đơn hàng đã được khởi tạo và gửi tới Nhà vườn chờ xác nhận.'}
                    </p>
                  </div>
                  <span className="ojt-status-tag is-done">Đã hoàn tất</span>
                </div>
                <div className="ojt-meta-card">
                  <div className="ojt-meta-row">
                    <span>
                      <LucideIcon name="clock" size={13} />{' '}
                      <strong>
                        {formatTimestamp(
                          journey.milestones.SELLER_PACKING?.completedAt || journey.placedAt || placedAt
                        )}
                      </strong>
                    </span>
                    {sellerPacked && journey.milestones.SELLER_PACKING?.completedBy && (
                      <span>
                        <LucideIcon name="user" size={13} /> {journey.milestones.SELLER_PACKING.completedBy}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="ojt-item is-cancelled">
              <div className="ojt-item-rail">
                <span className="ojt-dot">
                  <LucideIcon name="x" size={12} />
                </span>
              </div>
              <div className="ojt-item-body">
                <div className="ojt-item-top">
                  <div>
                    <h4 style={{ color: '#b91c1c' }}>
                      Mốc 2: Đơn hàng đã bị hủy do {rawCancelReason}
                    </h4>
                    <p className="ojt-item-desc">
                      Quy trình vận chuyển đã dừng lại. 100% tiền thanh toán / tiền ký quỹ đã được hoàn tự động về Ví FarmGoPay của người mua.
                    </p>
                  </div>
                  <span className="ojt-status-tag is-cancelled">Đã hủy</span>
                </div>
                <div className="ojt-meta-card is-cancelled">
                  <div className="ojt-meta-row">
                    <span>
                      <LucideIcon name="clock" size={13} />{' '}
                      <strong>{formatTimestamp(resolvedCancelledAt)}</strong>
                    </span>
                    <span style={{ color: '#991b1b', fontWeight: 600 }}>
                      <LucideIcon name="alertTriangle" size={13} /> Lý do: {rawCancelReason}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </>
      ) : (
        <>
      {actionError && (
        <div className="fg-feedback is-error" role="alert" style={{ margin: '0 0 10px' }}>
          {actionError}
        </div>
      )}
      <div className="ojt-stepper ojt-stepper-7" role="list" aria-label="Tiến độ 7 mốc vận chuyển">
        {ORDER_MILESTONES.map((def, idx) => {
          const rec = journey.milestones[def.key];
          const isDone = rec?.completed;
          const isCurrent = !allDone && !journey.cancelledByTimeout && idx === currentIdx;
          return (
            <div
              key={def.key}
              role="listitem"
              className={`ojt-step ${isDone ? 'is-done' : isCurrent ? 'is-current' : 'is-upcoming'}`}
            >
              <div className="ojt-step-node">
                {isDone ? <LucideIcon name="check" size={14} /> : <span>{def.stepNumber}</span>}
              </div>
              <span className="ojt-step-label">{def.shortTitle}</span>
              {rec?.completedAt && (
                <small className="ojt-step-time">
                  {new Date(rec.completedAt).toLocaleTimeString('vi-VN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </small>
              )}
            </div>
          );
        })}
      </div>

      {/* Detailed Vertical Timeline (Shopee style) */}
      <div className="ojt-timeline">
        {ORDER_MILESTONES.map((def, idx) => {
          const rec = journey.milestones[def.key];
          const isDone = rec?.completed;
          const isCurrent = !allDone && !journey.cancelledByTimeout && idx === currentIdx;
          const prevDone = idx === 0 || journey.milestones[ORDER_MILESTONES[idx - 1].key]?.completed;

          const showSellerPackAction =
            role === 'SELLER' &&
            def.key === 'SELLER_PACKING' &&
            !isDone &&
            !journey.cancelledByTimeout;

          const showCarrierDispatchAction =
            role === 'CARRIER' &&
            def.key === 'CARRIER_DISPATCHED' &&
            !isDone &&
            Boolean(journey.milestones.SELLER_PACKING?.completed) &&
            !journey.cancelledByTimeout;

          const showSellerPickupCoConfirm =
            role === 'SELLER' &&
            def.key === 'PICKED_UP' &&
            !isDone &&
            journey.milestones.DRIVER_ACCEPTED?.completed;

          const showBuyerDeliveryCoConfirm =
            role === 'BUYER' &&
            def.key === 'DELIVERED' &&
            !isDone &&
            journey.milestones.IN_TRANSIT?.completed;

          const showDriverForm =
            role === 'DRIVER' &&
            def.actorRole === 'DRIVER' &&
            !isDone &&
            prevDone &&
            !journey.cancelledByTimeout;

          return (
            <div
              key={def.key}
              className={`ojt-item ${isDone ? 'is-done' : isCurrent ? 'is-current' : 'is-upcoming'}`}
            >
              <div className="ojt-item-rail">
                <span className="ojt-dot">
                  {isDone ? <LucideIcon name="check" size={12} /> : def.stepNumber}
                </span>
                {idx < ORDER_MILESTONES.length - 1 && <span className="ojt-line" />}
              </div>

              <div className="ojt-item-body">
                <div className="ojt-item-top">
                  <div>
                    <h4>
                      Mốc {def.stepNumber}: {def.title}
                    </h4>
                    <p className="ojt-item-desc">{def.description}</p>
                  </div>
                  {isDone ? (
                    <span className="ojt-status-tag is-done">Đã xác nhận</span>
                  ) : isCurrent ? (
                    <span className="ojt-status-tag is-current">Đang thực hiện</span>
                  ) : (
                    <span className="ojt-status-tag">Chờ tới mốc</span>
                  )}
                </div>

                {isDone && (
                  <div className="ojt-meta-card">
                    <div className="ojt-meta-row">
                      <span>
                        <LucideIcon name="clock" size={13} />{' '}
                        <strong>{formatTimestamp(rec.completedAt)}</strong>
                      </span>
                      {rec.completedBy && (
                        <span>
                          <LucideIcon name="user" size={13} /> {rec.completedBy}
                        </span>
                      )}
                      {rec.verifiedOtp && (
                        <span className="ojt-otp-verified-pill">
                          <LucideIcon name="shieldCheck" size={13} /> Đồng xác nhận OTP #{rec.verifiedOtp}
                        </span>
                      )}
                      {rec.missingEvidence && (
                        <span className="ojt-missing-pill">
                          <LucideIcon name="alertTriangle" size={13} /> Thiếu ảnh/video bằng chứng
                        </span>
                      )}
                    </div>

                    {rec.note && <p className="ojt-saved-note">Ghi chú: {rec.note}</p>}

                    {def.key !== 'DRIVER_ACCEPTED' && rec.gps && (
                      <div className="ojt-gps-bar">
                        <div className="ojt-gps-coords">
                          <LucideIcon name="mapPin" size={14} />
                          <span>
                            GPS: <code>{rec.gps.lat.toFixed(6)}, {rec.gps.lng.toFixed(6)}</code>
                            {' · '}
                            <strong style={{ color: '#0f172a' }}>
                              🕒 {formatTimestamp(rec.gps.capturedAt || rec.completedAt)}
                            </strong>
                            {' · '}
                            <small>{rec.gps.label}</small>
                          </span>
                        </div>
                        <a
                          href={rec.gps.googleMapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ojt-btn-map"
                        >
                          <LucideIcon name="externalLink" size={13} /> Xem trên Google Maps
                        </a>
                      </div>
                    )}

                    {def.key !== 'DRIVER_ACCEPTED' && (
                      <StoredMediaGallery photos={rec.photos || []} videos={rec.videos || []} />
                    )}
                  </div>
                )}

                {/* Pending Co-confirmation OTP display for Seller/Buyer + uploaded partner evidence */}
                {!isDone && def.requiresCoConfirmBy && rec.coConfirm?.confirmed && role !== 'DRIVER' && (
                  <div className="ojt-meta-card" style={{ marginTop: '10px' }}>
                    <div className="ojt-otp-display-box" style={{ marginTop: 0 }}>
                      <div>
                        <strong>
                          {def.requiresCoConfirmBy === 'SELLER'
                            ? '✅ Người bán đã xác nhận bàn giao cho tài xế'
                            : '✅ Người mua đã xác nhận nhận hàng'}
                        </strong>
                        <p>
                          Lúc <b>{formatTimestamp(rec.coConfirm.confirmedAt)}</b> · Đưa mã OTP 4 số này cho tài xế nhập kèm ảnh/video để hoàn tất mốc:
                        </p>
                      </div>
                      <div className="ojt-otp-code-wrap">
                        <span className="ojt-otp-code">{rec.coConfirm.otpCode}</span>
                        <button
                          type="button"
                          className="ojt-btn-copy"
                          onClick={() => void copyOtp(rec.coConfirm!.otpCode!)}
                        >
                          {copiedOtp === rec.coConfirm.otpCode ? 'Đã chép' : 'Sao chép OTP'}
                        </button>
                      </div>
                    </div>
                    {def.key !== 'DRIVER_ACCEPTED' && rec.gps && (
                      <div className="ojt-gps-bar">
                        <div className="ojt-gps-coords">
                          <LucideIcon name="mapPin" size={14} />
                          <span>
                            GPS: <code>{rec.gps.lat.toFixed(6)}, {rec.gps.lng.toFixed(6)}</code>
                            {' · '}
                            <strong style={{ color: '#0f172a' }}>
                              🕒 {formatTimestamp(rec.gps.capturedAt || rec.coConfirm.confirmedAt)}
                            </strong>
                            {' · '}
                            <small>{rec.gps.label}</small>
                          </span>
                        </div>
                        <a
                          href={rec.gps.googleMapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ojt-btn-map"
                        >
                          <LucideIcon name="externalLink" size={13} /> Xem trên Google Maps
                        </a>
                      </div>
                    )}
                    {def.requiresCoConfirmBy === 'SELLER' && (
                      <StoredMediaGallery photos={rec.photos || []} videos={rec.videos || []} />
                    )}
                  </div>
                )}

                {/* Action: Carrier accepts order & assigns driver (Mốc 1) */}
                {showCarrierDispatchAction && (
                  <div className="ojt-carrier-dispatch-box">
                    <label htmlFor={`driver-select-${orderId}`}>
                      Chọn tài xế điều phối cho đơn hàng này:
                    </label>
                    <div className="ojt-carrier-dispatch-row">
                      <select
                        id={`driver-select-${orderId}`}
                        value={selectedDriverId}
                        onChange={e => setSelectedDriverId(e.target.value)}
                        className="ojt-driver-select"
                      >
                        {DISPATCHABLE_DRIVERS.map(d => (
                          <option key={d.id} value={d.id}>
                            {d.name} — {d.vehiclePlate} ({d.routeArea})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="ojt-btn-primary"
                        onClick={handleCarrierAccept}
                      >
                        <LucideIcon name="check" size={15} />
                        Nhận đơn &amp; Điều phối tài xế (Mốc 2)
                      </button>
                    </div>
                  </div>
                )}

                {/* Action: Seller confirms packing (Mốc 2) */}
                {showSellerPackAction && (
                  <div className="ojt-action-bar">
                    <button
                      type="button"
                      className="ojt-btn-primary"
                      disabled={busy}
                      onClick={() => void handleSellerPack()}
                    >
                      <LucideIcon name="check" size={15} />
                      {busy ? 'Đang xác nhận...' : 'Xác nhận đơn & Đóng gói xong (Mốc 1)'}
                    </button>
                  </div>
                )}

                {/* Action: Seller co-confirms Pickup with Photo + Video & grants OTP (Mốc 4) */}
                {showSellerPickupCoConfirm && !rec.coConfirm?.confirmed && (
                  <PartnerCoConfirmForm
                    orderId={orderId}
                    party="SELLER"
                    actorName={actorName || 'Nhà Vườn Chú Sáu'}
                    onSuccess={updated => {
                      setJourney(updated);
                      onOrderUpdated?.();
                    }}
                  />
                )}

                {/* Action: Buyer co-confirms Delivery with Photo + Video & grants OTP (Mốc 6) */}
                {showBuyerDeliveryCoConfirm && !rec.coConfirm?.confirmed && (
                  <PartnerCoConfirmForm
                    orderId={orderId}
                    party="BUYER"
                    actorName={actorName || 'Người mua F&B'}
                    onSuccess={updated => {
                      setJourney(updated);
                      onOrderUpdated?.();
                    }}
                  />
                )}

                {/* Action: Driver confirms milestones 3, 4, 5, 6 */}
                {showDriverForm && (
                  <DriverMilestoneForm
                    orderId={orderId}
                    def={def}
                    record={rec}
                    driverName={actorName || journey.assignedDriverName || 'Tài xế FARMGO'}
                    onSuccess={updated => {
                      setJourney(updated);
                      onOrderUpdated?.();
                    }}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
        </>
      )}

      {qrModalOpen && (
        <div
          className="ojt-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="QR Nhà vườn theo đơn hàng"
          onClick={() => setQrModalOpen(false)}
        >
          <div className="ojt-qr-modal" onClick={e => e.stopPropagation()}>
            <div className="ojt-qr-modal-head">
              <div>
                <h3>QR Truy Xuất Nhà Vườn — Đơn #{journey.orderId}</h3>
                <p>Quét mã QR hoặc bấm trực tiếp vào từng nhà vườn bên dưới để xem hồ sơ vùng trồng.</p>
              </div>
              <button
                type="button"
                className="ojt-qr-close"
                onClick={() => setQrModalOpen(false)}
                aria-label="Đóng popup QR"
              >
                ×
              </button>
            </div>

            <div className="ojt-qr-modal-body">
              <div className="ojt-qr-left">
                <SmartQrCode
                  url={`${window.location.origin}/order-farms/${encodeURIComponent(journey.orderId)}`}
                  farmName={`Đơn hàng #${journey.orderId}`}
                  size={190}
                />
                <Link
                  to={`/order-farms/${encodeURIComponent(journey.orderId)}`}
                  className="ojt-btn-map"
                  style={{ width: '100%', justifyContent: 'center', marginTop: '10px' }}
                  onClick={() => setQrModalOpen(false)}
                >
                  <LucideIcon name="externalLink" size={13} /> Mở trang danh sách nhà vườn
                </Link>
              </div>

              <div className="ojt-qr-right">
                <h4>Nhà vườn có sản phẩm trong đơn ({orderFarms.length})</h4>
                <div className="ojt-qr-farm-list">
                  {orderFarms.map(farm => (
                    <Link
                      key={farm.supplierId}
                      to={`/farm/${farm.supplierId}`}
                      className="ojt-qr-farm-card"
                      onClick={() => setQrModalOpen(false)}
                    >
                      <div>
                        <strong>{farm.name}</strong>
                        <small>{farm.region}</small>
                        {farm.products.length > 0 && (
                          <p>{farm.products.join(' · ')}</p>
                        )}
                      </div>
                      <span className="ojt-qr-farm-go">Xem hồ sơ ›</span>
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
