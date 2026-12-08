import { useMemo, useState } from 'react';
import * as api from '../../services/demoService';
import { getSupplierYieldSummary, reviewBusinessProfileLayer } from '../../services/governanceService';
import type { BusinessProfile, LayerReviewStatus } from '../../types';
import { useDemoData } from '../../components/shared/useDemoData';
import { ErrorMessage } from '../../components/shared/Feedback';

const approvalLabels = { DRAFT: 'Bản nháp', PENDING: 'Chờ duyệt', APPROVED: 'Đã duyệt', REJECTED: 'Cần bổ sung' };
const layerLabels: Record<LayerReviewStatus, string> = {
  PENDING: 'Chờ thẩm định',
  APPROVED: 'Đạt',
  REJECTED: 'Chưa đạt',
};
type RunAction = (action: () => Promise<unknown>) => Promise<boolean>;

function ApprovalRow({
  profile,
  busy,
  run,
  expanded,
  onToggle,
}: {
  profile: BusinessProfile;
  busy: boolean;
  run: RunAction;
  expanded: boolean;
  onToggle: () => void;
}) {
  const [note, setNote] = useState('');
  const [layer1Note, setLayer1Note] = useState(profile.layer1Note || '');
  const [layer2Note, setLayer2Note] = useState(profile.layer2Note || '');
  const [yieldInfo, setYieldInfo] = useState<Awaited<ReturnType<typeof getSupplierYieldSummary>> | null>(null);

  const handleToggle = () => {
    if (!expanded && profile.role === 'SUPPLIER') {
      void getSupplierYieldSummary(profile.id).then(setYieldInfo).catch(() => {});
    }
    onToggle();
  };

  const status = profile.legacy && !profile.submittedAt ? 'Dữ liệu cũ (chưa thẩm định)' : approvalLabels[profile.status];
  const docs = [
    profile.landUseDocImage && 'Quyền SD đất',
    profile.safetyCommitmentImage && 'TT 17/2018',
    profile.certificateImage && 'VSATTP',
    profile.vietGapImage && 'VietGAP',
  ].filter(Boolean) as string[];

  const isSupplier = profile.role === 'SUPPLIER';
  const l1Status: LayerReviewStatus = profile.layer1Status ?? (profile.status === 'APPROVED' ? 'APPROVED' : 'PENDING');
  const l2Status: LayerReviewStatus = profile.layer2Status ?? (profile.status === 'APPROVED' ? 'APPROVED' : 'PENDING');

  return (
    <>
      <tr className={expanded ? 'approval-table-row is-expanded' : 'approval-table-row'}>
        <td data-label="Tên nhà vườn / Quán F&B">
          <strong className="approval-business-name">{profile.businessName}</strong>
          <small className="approval-business-meta">{profile.phone}</small>
        </td>
        <td data-label="CCCD / MST">
          {profile.cccd ? `CCCD: ${profile.cccd}` : profile.taxCode || <span className="supplier-missing-value">Chưa khai</span>}
        </td>
        <td data-label="Loại hình & Đại diện">
          <strong>{isSupplier ? 'Nhà vườn / HTX' : 'Bên mua F&B'}</strong>
          <small className="approval-business-meta">{profile.contactName || 'Chưa có người đại diện'}</small>
        </td>
        <td data-label="Hồ sơ đính kèm">
          {docs.length ? (
            <span className="approval-doc-summary">{docs.join(' · ')}</span>
          ) : (
            <span className="supplier-missing-value">Chưa có tệp</span>
          )}
        </td>
        <td data-label="Trạng thái">
          <span className={`approval-table-status approval-status-${profile.status.toLowerCase()}`}>{status}</span>
          {isSupplier && (
            <small className="approval-business-meta">
              L1: {layerLabels[l1Status]} · L2: {layerLabels[l2Status]}
            </small>
          )}
        </td>
        <td data-label="Thao tác" className="approval-action-cell">
          <button
            className={profile.status === 'PENDING' ? 'btn-primary approval-open-button' : 'btn-secondary approval-open-button'}
            type="button"
            aria-expanded={expanded}
            onClick={handleToggle}
          >
            {expanded ? 'Đóng hồ sơ' : profile.status === 'PENDING' ? 'Thẩm định 4 lớp' : 'Xem hồ sơ'}
          </button>
        </td>
      </tr>

      {expanded && (
        <tr className="approval-expanded-row">
          <td colSpan={6}>
            <div className="approval-expanded-panel">
              <div className="approval-expanded-facts">
                <div>
                  <span>Địa chỉ</span>
                  <strong>{profile.address || 'Chưa khai địa chỉ'}</strong>
                </div>
                <div>
                  <span>Điện thoại</span>
                  <strong>{profile.phone}</strong>
                </div>
                {isSupplier && (
                  <>
                    <div>
                      <span>CCCD chủ vườn</span>
                      <strong>{profile.cccd || 'Chưa khai'}</strong>
                    </div>
                    <div>
                      <span>Tọa độ ghim</span>
                      <strong>
                        {profile.mapPin
                          ? `${profile.mapPin.lat.toFixed(4)}, ${profile.mapPin.lng.toFixed(4)} (${profile.mapPin.areaName || 'Gia Lai'})`
                          : 'Chưa ghim'}
                      </strong>
                    </div>
                    <div>
                      <span>Diện tích canh tác</span>
                      <strong>{profile.farmAreaHa !== undefined ? `${profile.farmAreaHa} ha` : 'Chưa khai'}</strong>
                    </div>
                    <div>
                      <span>Hẹn khảo sát / đối chiếu</span>
                      <strong>
                        {profile.surveyMethod === 'PHONE_VERIFY' ? 'Gọi điện đối chiếu' : 'Khảo sát thực tế'}
                        {profile.surveyDate ? ` (${profile.surveyDate} · ${profile.surveyTimeSlot || ''})` : ''}
                      </strong>
                    </div>
                  </>
                )}
              </div>

              {profile.rejectionReason && (
                <p className="approval-rejection-reason">Lý do yêu cầu bổ sung: {profile.rejectionReason}</p>
              )}

              {isSupplier && (
                <div className="fg-admin-layers-grid">
                  <section className="fg-admin-layer-box">
                    <header className="fg-row-between">
                      <strong>Lớp 1. Danh tính &amp; Vùng trồng</strong>
                      <span className={`fg-status-pill is-${l1Status.toLowerCase()}`}>{layerLabels[l1Status]}</span>
                    </header>
                    {profile.seasonalPlans && profile.seasonalPlans.length > 0 && (
                      <ul className="fg-admin-plan-list">
                        {profile.seasonalPlans.map((pl, idx) => (
                          <li key={idx}>
                            {pl.cropName} ({pl.seasonLabel}): <b>{pl.expectedKg.toLocaleString('vi-VN')} kg</b>
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="evidence-row">
                      {profile.farmPhotos?.map((src, i) => (
                        <img key={i} className="evidence-photo" src={src} alt={`Ảnh vườn ${i + 1}`} />
                      ))}
                      {profile.landUseDocImage && (
                        <img className="evidence-photo" src={profile.landUseDocImage} alt="Giấy tờ quyền sử dụng vườn" />
                      )}
                    </div>
                    <div className="approval-review-form">
                      <label>
                        Ghi chú thẩm định Lớp 1
                        <input
                          value={layer1Note}
                          onChange={e => setLayer1Note(e.target.value)}
                          placeholder="Nhập nhận xét thực địa hoặc lý do bổ sung Lớp 1"
                        />
                      </label>
                      <div className="action-row">
                        <button
                          type="button"
                          disabled={busy}
                          className="btn-primary"
                          onClick={() =>
                            void run(() =>
                              reviewBusinessProfileLayer({
                                id: profile.id,
                                layer: 1,
                                approved: true,
                                note: layer1Note || 'Đạt xác minh Lớp 1',
                              })
                            )
                          }
                        >
                          Duyệt Lớp 1
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          className="btn-secondary"
                          onClick={() =>
                            void run(() =>
                              reviewBusinessProfileLayer({
                                id: profile.id,
                                layer: 1,
                                approved: false,
                                note: layer1Note,
                              })
                            )
                          }
                        >
                          Không đạt Lớp 1
                        </button>
                      </div>
                    </div>
                  </section>

                  <section className="fg-admin-layer-box">
                    <header className="fg-row-between">
                      <strong>Lớp 2. Điều kiện sản xuất an toàn</strong>
                      <span className={`fg-status-pill is-${l2Status.toLowerCase()}`}>{layerLabels[l2Status]}</span>
                    </header>
                    <p>
                      Checkbox cam kết vật tư &amp; không tráo hàng:{' '}
                      <strong>{profile.safetyPledgeAccepted ? 'Đã tích cam kết' : 'Chưa tích'}</strong>
                    </p>
                    <div className="evidence-row">
                      {profile.safetyCommitmentImage && (
                        <img className="evidence-photo" src={profile.safetyCommitmentImage} alt="Bản cam kết TT 17/2018" />
                      )}
                      {profile.certificateImage && (
                        <img className="evidence-photo" src={profile.certificateImage} alt="Chứng nhận VSATTP" />
                      )}
                      {profile.vietGapImage && (
                        <img className="evidence-photo" src={profile.vietGapImage} alt="Chứng nhận VietGAP" />
                      )}
                    </div>
                    <div className="approval-review-form">
                      <label>
                        Ghi chú thẩm định Lớp 2
                        <input
                          value={layer2Note}
                          onChange={e => setLayer2Note(e.target.value)}
                          placeholder="Nhập nhận xét hoặc lý do yêu cầu bổ sung Lớp 2"
                        />
                      </label>
                      <div className="action-row">
                        <button
                          type="button"
                          disabled={busy}
                          className="btn-primary"
                          onClick={() =>
                            void run(() =>
                              reviewBusinessProfileLayer({
                                id: profile.id,
                                layer: 2,
                                approved: true,
                                note: layer2Note || 'Đạt xác minh Lớp 2',
                              })
                            )
                          }
                        >
                          Duyệt Lớp 2
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          className="btn-secondary"
                          onClick={() =>
                            void run(() =>
                              reviewBusinessProfileLayer({
                                id: profile.id,
                                layer: 2,
                                approved: false,
                                note: layer2Note,
                              })
                            )
                          }
                        >
                          Không đạt Lớp 2
                        </button>
                      </div>
                    </div>
                  </section>
                </div>
              )}

              {isSupplier && (
                <div className="fg-admin-layer34-summary">
                  <div>
                    <strong>Lớp 3 (Quyền đăng bán):</strong>{' '}
                    {l1Status === 'APPROVED' && l2Status === 'APPROVED'
                      ? 'Đã đạt đủ Lớp 1 và Lớp 2. Được phép đăng nông sản lên sàn.'
                      : 'Chưa đạt đủ cả Lớp 1 và Lớp 2. Chưa được phép tham gia đăng bán.'}
                  </div>
                  {yieldInfo && (
                    <div>
                      <strong>Lớp 4 (Trần sản lượng):</strong> Đang mở bán + đã xác nhận{' '}
                      {yieldInfo.totalCommittedKg.toLocaleString('vi-VN')} / {yieldInfo.maxCapKg.toLocaleString('vi-VN')} kg (
                      {yieldInfo.utilizationPercent}% trần vụ).
                    </div>
                  )}
                </div>
              )}

              {!isSupplier && profile.status === 'PENDING' && (
                <div className="approval-review-form">
                  <label>
                    Lý do / ghi chú
                    <input
                      value={note}
                      onChange={event => setNote(event.target.value)}
                      placeholder="Nhập ghi chú xét duyệt"
                    />
                  </label>
                  <div className="action-row">
                    <button
                      disabled={busy}
                      className="btn-primary"
                      onClick={() => void run(() => api.reviewBusinessProfile({ id: profile.id, approved: true, note }))}
                    >
                      Duyệt hồ sơ
                    </button>
                    <button
                      disabled={busy}
                      className="btn-secondary"
                      onClick={() => void run(() => api.reviewBusinessProfile({ id: profile.id, approved: false, note }))}
                    >
                      Từ chối &amp; yêu cầu bổ sung
                    </button>
                  </div>
                </div>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

export function ApprovalsPage() {
  const s = useDemoData(api.getBusinessProfiles);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [expandedId, setExpandedId] = useState<string>();
  const filtered = useMemo(
    () =>
      (s.data ?? [])
        .filter(profile => {
          const text = `${profile.businessName} ${profile.taxCode} ${profile.cccd || ''} ${profile.phone} ${profile.contactName}`.toLocaleLowerCase('vi');
          return text.includes(query.trim().toLocaleLowerCase('vi')) && (statusFilter === 'ALL' || profile.status === statusFilter);
        })
        .sort((a, b) => (a.status === 'PENDING' ? 0 : 1) - (b.status === 'PENDING' ? 0 : 1) || a.businessName.localeCompare(b.businessName, 'vi')),
    [query, s.data, statusFilter]
  );

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Duyệt hồ sơ &amp; Thẩm định 4 lớp</h1>
          <p>Thẩm định độc lập Lớp 1 (Danh tính &amp; Vùng trồng) và Lớp 2 (Sản xuất an toàn) trước khi cấp quyền đăng bán (Lớp 3).</p>
        </div>
      </div>
      {s.error && <ErrorMessage message={s.error} />}
      {s.data && (
        <section className="card approval-directory-card">
          <div className="approval-toolbar">
            <label className="sr-only" htmlFor="approval-search">
              Tìm doanh nghiệp
            </label>
            <input
              id="approval-search"
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="Tìm tên vườn, CCCD, MST, người đại diện..."
            />
            <label className="sr-only" htmlFor="approval-status-filter">
              Lọc trạng thái
            </label>
            <select id="approval-status-filter" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>
              <option value="ALL">Tất cả trạng thái</option>
              <option value="PENDING">Chờ duyệt</option>
              <option value="APPROVED">Đã duyệt</option>
              <option value="REJECTED">Cần bổ sung</option>
              <option value="DRAFT">Bản nháp</option>
            </select>
          </div>
          <div className="table-responsive approval-table-scroll">
            <table className="data-table approval-table">
              <thead>
                <tr>
                  <th>Tên nhà vườn / Quán F&amp;B</th>
                  <th>CCCD / MST</th>
                  <th>Loại hình &amp; Đại diện</th>
                  <th>Hồ sơ đính kèm</th>
                  <th>Trạng thái</th>
                  <th>Thao tác thẩm định</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(profile => (
                  <ApprovalRow
                    key={profile.id}
                    profile={profile}
                    busy={s.busy}
                    run={s.run}
                    expanded={expandedId === profile.id}
                    onToggle={() => setExpandedId(expandedId === profile.id ? undefined : profile.id)}
                  />
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={6} className="approval-table-empty">
                      Không tìm thấy hồ sơ phù hợp.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <footer className="approval-table-footer">
            <span>{filtered.length} hồ sơ hiển thị</span>
            <span>Không đạt Lớp 1 hoặc Lớp 2 sẽ không được đăng bán</span>
          </footer>
        </section>
      )}
    </>
  );
}
