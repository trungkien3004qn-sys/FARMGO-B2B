import { refundBuyerWallet } from './walletService';
import { refundClaim } from './financeService';
import {
  hydrateSharedStateFromBackend,
  pushClaimToBackend,
  pushProfileToBackend,
  pushQualityReviewToBackend,
} from './syncClient';
import type * as T from '../types/index';
import type { DemoState } from '../mocks/seed';
import { mutate, readState } from '../store/demoStore';

export function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw Object.assign(new Error(message), { code: 'VALIDATION_ERROR' });
}
export function entity<T extends { id: string }>(rows: T[], id: string): T {
  const row = rows.find(r => r.id === id); check(row, 'Không tìm thấy dữ liệu.'); return row;
}
export function actor(s: DemoState, role: T.Role, id?: string) {
  check(s.session.role === role && (role === 'ADMIN' || (role === 'SUPPLIER' ? s.session.activeSupplierId : s.session.activeCustomerId) === id), 'Hãy chuyển sang đúng tài khoản demo để thực hiện.');
}
export function eligible(s: DemoState, id: string): boolean {
  const p = s.profiles.find(p => p.id === id);
  return !!p && (p.status === 'APPROVED' || (p.legacy && p.status === 'DRAFT' && !p.submittedAt));
}
export function visible(s: DemoState, p: T.ProductListing): boolean {
  if (p.active === false) return false;
  if (
    p.priceApprovalStatus &&
    p.priceApprovalStatus !== 'ACTIVE_SELLING' &&
    p.priceApprovalStatus !== 'APPROVED'
  ) {
    return false;
  }
  const qc = s.qualityReviews?.find(q => q.productId === p.id);
  if (qc && qc.status === 'REJECTED') return false;
  return true;
}
export function photo(value: string) {
  check(typeof value === 'string' && value.length <= 450000 && /^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(value), 'Chọn ảnh JPG, PNG hoặc WebP đã nén (tối đa 450.000 ký tự).');
}
function nonblank(value: unknown): value is string { return typeof value === 'string' && value.trim().length > 0; }
export async function getBusinessProfiles() {
  await hydrateSharedStateFromBackend();
  return readState().profiles;
}

export function isSupplierApprovedToSell(s: DemoState, supplierId: string): { ok: boolean; reason?: string } {
  const p = s.profiles.find(row => row.id === supplierId && row.role === 'SUPPLIER');
  if (!p) return { ok: false, reason: 'Chưa có hồ sơ nhà vườn. Vui lòng hoàn tất đăng ký 4 lớp.' };
  if (p.layer1Status === 'REJECTED') {
    return { ok: false, reason: `Hồ sơ Lớp 1 (Danh tính & vùng trồng) chưa đạt: ${p.layer1Note || p.rejectionReason || 'Cần bổ sung hồ sơ.'}` };
  }
  if (p.layer2Status === 'REJECTED') {
    return { ok: false, reason: `Hồ sơ Lớp 2 (Sản xuất an toàn) chưa đạt: ${p.layer2Note || p.rejectionReason || 'Cần bổ sung hồ sơ.'}` };
  }
  if (p.status !== 'APPROVED' || (p.layer1Status && p.layer1Status !== 'APPROVED') || (p.layer2Status && p.layer2Status !== 'APPROVED')) {
    return { ok: false, reason: 'Hồ sơ nhà vườn đang chờ Admin thẩm định Lớp 1 & Lớp 2. Đạt cả 2 lớp mới được phép đăng bán.' };
  }
  return { ok: true };
}

export interface SupplierOnboardingInput {
  id: string;
  businessName: string;
  contactName: string;
  phone: string;
  cccd: string;
  taxCode?: string;
  address: string;
  mapPin: T.MapPin;
  farmAreaHa: number;
  mainCrops: string[];
  seasonalPlans: T.SeasonalCropPlan[];
  farmPhotos: string[];
  landUseDocImage: string;
  surveyMethod: T.SurveyMethod;
  surveyDate: string;
  surveyTimeSlot: string;
  safetyCommitmentImage?: string;
  safetyPledgeAccepted: boolean;
}

const CROP_YIELD_KG_PER_HA: Record<string, number> = {
  'bo-gia-lai': 12000,
  'sau-rieng-gia-lai': 14000,
  'xoai-gia-lai': 15000,
  'chuoi-gia-lai': 32000,
  'chanh-day-gia-lai': 22000,
  'thanh-long-gia-lai': 25000,
  'cam-gia-lai': 18000,
  'buoi-gia-lai': 16000,
  'dua-thom-gia-lai': 28000,
  'ca-chua-gia-lai': 35000,
  'xa-lach-gia-lai': 20000,
  'khoai-lang-gia-lai': 22000,
  'khoai-tay-gia-lai': 24000,
};

export function computeCropMaxCapKg(profile: T.BusinessProfile | undefined, cropId?: string): number {
  if (!profile) return 5000;
  const area = Number(profile.farmAreaHa) > 0 ? Number(profile.farmAreaHa) : 1;
  const plans = profile.seasonalPlans ?? [];
  if (cropId) {
    const matched = plans.filter(pl => pl.cropId === cropId || pl.cropName.toLowerCase() === cropId.toLowerCase());
    if (matched.length > 0) {
      const plannedSum = matched.reduce((sum, pl) => sum + Math.max(0, Number(pl.expectedKg) || 0), 0);
      const agronomyCap = Math.round(area * (CROP_YIELD_KG_PER_HA[cropId] ?? 18000));
      return Math.min(plannedSum, agronomyCap) || plannedSum;
    }
  }
  if (plans.length > 0) {
    return plans.reduce((sum, pl) => sum + Math.max(0, Number(pl.expectedKg) || 0), 0);
  }
  return Number(profile.capacityKg) > 0 ? Number(profile.capacityKg) : Math.round(area * 18000);
}

export interface SupplierYieldSummary {
  supplierId: string;
  farmAreaHa: number;
  maxCapKg: number;
  activeListingsKg: number;
  confirmedOrdersKg: number;
  totalCommittedKg: number;
  remainingCapKg: number;
  utilizationPercent: number;
  isExceeded: boolean;
  isNearCap: boolean;
  declaredMonths: number[];
  currentMonth: number;
  isCurrentMonthInSeason: boolean;
  perCrop: Array<{
    cropId: string;
    cropName: string;
    seasonLabel: string;
    months: number[];
    capKg: number;
    activeKg: number;
    orderedKg: number;
    remainingKg: number;
  }>;
}

export function computeSupplierYieldSummary(s: DemoState, supplierId: string): SupplierYieldSummary {
  const profile = s.profiles.find(p => p.id === supplierId && p.role === 'SUPPLIER');
  const plans = profile?.seasonalPlans ?? [];
  const supplierProducts = s.products.filter(p => p.supplierId === supplierId);
  const activeListingsKg = supplierProducts.filter(p => p.active !== false).reduce((sum, p) => sum + (Number(p.availableKg) || 0), 0);
  const confirmedOrdersKg = s.orders.reduce((sum, order) => {
    const qty = order.items
      .filter(it => (s.products.find(p => p.id === it.productId)?.supplierId || it.supplierId) === supplierId)
      .reduce((acc, it) => acc + (Number(it.quantityKg) || 0), 0);
    return sum + qty;
  }, 0);

  const maxCapKg = computeCropMaxCapKg(profile);
  const totalCommittedKg = activeListingsKg + confirmedOrdersKg;
  const remainingCapKg = Math.max(0, maxCapKg - totalCommittedKg);
  const utilizationPercent = maxCapKg > 0 ? Math.min(200, Math.round((totalCommittedKg / maxCapKg) * 100)) : 0;
  const declaredMonths = [...new Set(plans.flatMap(pl => pl.months ?? []))].sort((a, b) => a - b);
  const currentMonth = new Date(s.demoNow).getMonth() + 1;
  const isCurrentMonthInSeason = declaredMonths.length === 0 || declaredMonths.includes(currentMonth);

  const perCrop = plans.map(pl => {
    const capKg = computeCropMaxCapKg(profile, pl.cropId);
    const activeKg = supplierProducts
      .filter(p => p.active !== false && (p.commodityId === pl.cropId || p.id === pl.cropId || p.name.toLowerCase().includes(pl.cropName.toLowerCase())))
      .reduce((sum, p) => sum + (Number(p.availableKg) || 0), 0);
    const orderedKg = s.orders.reduce((sum, order) => {
      return sum + order.items
        .filter(it => {
          const prod = s.products.find(p => p.id === it.productId);
          const ownerId = prod?.supplierId || it.supplierId;
          if (ownerId !== supplierId) return false;
          return it.productId === pl.cropId || prod?.commodityId === pl.cropId || it.productName.toLowerCase().includes(pl.cropName.toLowerCase());
        })
        .reduce((acc, it) => acc + (Number(it.quantityKg) || 0), 0);
    }, 0);
    return {
      cropId: pl.cropId,
      cropName: pl.cropName,
      seasonLabel: pl.seasonLabel,
      months: pl.months,
      capKg,
      activeKg,
      orderedKg,
      remainingKg: Math.max(0, capKg - activeKg - orderedKg),
    };
  });

  return {
    supplierId,
    farmAreaHa: Number(profile?.farmAreaHa) || 1,
    maxCapKg,
    activeListingsKg,
    confirmedOrdersKg,
    totalCommittedKg,
    remainingCapKg,
    utilizationPercent,
    isExceeded: totalCommittedKg > maxCapKg,
    isNearCap: maxCapKg > 0 && totalCommittedKg / maxCapKg >= 0.85,
    declaredMonths,
    currentMonth,
    isCurrentMonthInSeason,
    perCrop,
  };
}

export async function getSupplierYieldSummary(supplierId: string): Promise<SupplierYieldSummary> {
  return computeSupplierYieldSummary(readState(), supplierId);
}

export function validateSupplierListingGate(
  s: DemoState,
  supplierId: string,
  opts: { productId?: string; commodityId?: string; availableKg: number; active: boolean; seasonMonths?: number[] }
): { moderationStatus: 'APPROVED' | 'WARNING' | 'PENDING_MODERATION'; moderationNote?: string } {
  const approval = isSupplierApprovedToSell(s, supplierId);
  check(approval.ok, approval.reason || 'Hồ sơ nhà vườn chưa được phép đăng bán.');

  if (!opts.active) return { moderationStatus: 'APPROVED' };

  const summary = computeSupplierYieldSummary(s, supplierId);
  const existingProduct = opts.productId ? s.products.find(p => p.id === opts.productId) : undefined;
  const previousActiveKg = existingProduct && existingProduct.active !== false ? existingProduct.availableKg : 0;
  const deltaKg = Math.max(0, opts.availableKg - previousActiveKg);
  const projectedTotal = summary.totalCommittedKg + deltaKg;

  if (projectedTotal > summary.maxCapKg) {
    throw Object.assign(
      new Error(
        `Chặn đăng bán (Lớp 4): Tổng sản lượng mở bán + đơn đã xác nhận (${projectedTotal.toLocaleString('vi-VN')} kg) vượt trần mùa vụ (${summary.maxCapKg.toLocaleString('vi-VN')} kg). Còn lại tối đa ${summary.remainingCapKg.toLocaleString('vi-VN')} kg.`
      ),
      { code: 'VALIDATION_ERROR' }
    );
  }

  const targetMonths = opts.seasonMonths?.length ? opts.seasonMonths : summary.declaredMonths;
  if (targetMonths.length > 0 && !targetMonths.includes(summary.currentMonth)) {
    return {
      moderationStatus: 'PENDING_MODERATION',
      moderationNote: `Cảnh báo trái mùa (tháng ${summary.currentMonth} ngoài lịch vụ ${targetMonths.join(', ')}): gắn nhãn chờ kiểm duyệt trước khi hiển thị.`,
    };
  }

  if (summary.maxCapKg > 0 && projectedTotal / summary.maxCapKg >= 0.85) {
    return {
      moderationStatus: 'WARNING',
      moderationNote: `Cảnh báo Lớp 4: Đã sử dụng ${Math.round((projectedTotal / summary.maxCapKg) * 100)}% trần sản lượng mùa vụ.`,
    };
  }

  return { moderationStatus: 'APPROVED' };
}

export function reconcileSupplierYieldAfterOrder(s: DemoState, supplierId: string) {
  const summary = computeSupplierYieldSummary(s, supplierId);
  if (summary.totalCommittedKg <= summary.maxCapKg) return;
  let excess = summary.totalCommittedKg - summary.maxCapKg;
  // Tự động tạm khóa kiểm duyệt các lô mở bán mới nhất nếu vượt trần sau khi có đơn xác nhận
  for (let i = s.products.length - 1; i >= 0 && excess > 0; i--) {
    const prod = s.products[i];
    if (prod.supplierId === supplierId && prod.active !== false) {
      prod.active = false;
      prod.moderationStatus = 'PENDING_MODERATION';
      prod.moderationNote = `Tự động khóa trần sản lượng (Lớp 4): lũy kế vượt trần ${summary.maxCapKg.toLocaleString('vi-VN')} kg sau khi xác nhận đơn.`;
      excess -= prod.availableKg;
    }
  }
}

export async function submitSupplierOnboarding(input: SupplierOnboardingInput): Promise<T.BusinessProfile> {
  return mutate('DATA_CHANGED', s => {
    check(nonblank(input.contactName), 'Vui lòng nhập họ tên chủ vườn.');
    check(/^0\d{8,10}$/.test(input.phone.replace(/[\s.]/g, '')), 'Số điện thoại chủ vườn phải có 9–11 chữ số bắt đầu bằng 0.');
    check(/^\d{12}$/.test(input.cccd.replace(/\s/g, '')), 'Số CCCD phải gồm đúng 12 chữ số.');
    check(nonblank(input.address), 'Vui lòng nhập địa chỉ vườn chi tiết.');
    check(input.mapPin && Number.isFinite(input.mapPin.lat) && Number.isFinite(input.mapPin.lng), 'Vui lòng ghim vị trí tọa độ vườn trên bản đồ.');
    check(Number.isFinite(input.farmAreaHa) && input.farmAreaHa > 0, 'Diện tích canh tác phải lớn hơn 0 ha.');
    check(Array.isArray(input.mainCrops) && input.mainCrops.length > 0, 'Chọn ít nhất 1 loại cây trồng chủ lực.');
    check(Array.isArray(input.seasonalPlans) && input.seasonalPlans.length > 0 && input.seasonalPlans.every(pl => pl.expectedKg > 0), 'Khai báo ít nhất 1 mùa vụ kèm sản lượng dự kiến (> 0 kg).');
    check(Array.isArray(input.farmPhotos) && input.farmPhotos.length > 0, 'Cần tối thiểu 1 hình ảnh thực tế vườn.');
    check(nonblank(input.landUseDocImage), 'Cần tải giấy tờ chứng minh quyền sử dụng hoặc khai thác vườn.');
    check(input.surveyMethod === 'FIELD_SURVEY' || input.surveyMethod === 'PHONE_VERIFY', 'Chọn hình thức khảo sát/đối chiếu.');
    check(nonblank(input.surveyDate) && nonblank(input.surveyTimeSlot), 'Chọn ngày và khung giờ hẹn khảo sát hoặc gọi điện đối chiếu.');
    check(input.safetyPledgeAccepted === true, 'Bắt buộc tích hộp cam kết sản xuất an toàn (Lớp 2) để nộp hồ sơ.');

    const totalSeasonalKg = input.seasonalPlans.reduce((sum, pl) => sum + Math.round(pl.expectedKg), 0);
    const existingIdx = s.profiles.findIndex(p => p.id === input.id);
    const nextProfile: T.BusinessProfile = {
      id: input.id,
      role: 'SUPPLIER',
      businessName: input.businessName.trim() || input.contactName.trim(),
      contactName: input.contactName.trim(),
      phone: input.phone.trim(),
      taxCode: input.taxCode?.trim() || '',
      address: input.address.trim(),
      capacityKg: totalSeasonalKg,
      cccd: input.cccd.replace(/\s/g, ''),
      mapPin: input.mapPin,
      farmAreaHa: Number(input.farmAreaHa),
      mainCrops: input.mainCrops,
      seasonalPlans: input.seasonalPlans,
      farmPhotos: input.farmPhotos,
      landUseDocImage: input.landUseDocImage,
      surveyMethod: input.surveyMethod,
      surveyDate: input.surveyDate,
      surveyTimeSlot: input.surveyTimeSlot,
      safetyCommitmentImage: input.safetyCommitmentImage || undefined,
      safetyPledgeAccepted: true,
      layer1Status: 'PENDING',
      layer1Note: undefined,
      layer2Status: 'PENDING',
      layer2Note: undefined,
      status: 'PENDING',
      legacy: false,
      rejectionReason: undefined,
      submittedAt: s.demoNow,
      reviewedAt: undefined,
    };
    if (existingIdx >= 0) s.profiles[existingIdx] = { ...s.profiles[existingIdx], ...nextProfile };
    else s.profiles.push(nextProfile);

    const supIdx = s.suppliers.findIndex(sup => sup.id === input.id);
    const supRecord = {
      id: input.id,
      name: nextProfile.businessName,
      phone: nextProfile.phone,
      gardenAddress: nextProfile.address,
      taxCode: nextProfile.taxCode,
      regionLabel: input.mapPin.areaName || 'Gia Lai',
    };
    if (supIdx >= 0) s.suppliers[supIdx] = { ...s.suppliers[supIdx], ...supRecord };
    else s.suppliers.push(supRecord);

    pushProfileToBackend(nextProfile);
    return nextProfile;
  });
}

export async function reviewBusinessProfileLayer(input: { id: string; layer: 1 | 2; approved: boolean; note: string }) {
  return mutate('DATA_CHANGED', s => {
    actor(s, 'ADMIN');
    const p = entity(s.profiles, input.id);
    check(p.role === 'SUPPLIER', 'Thẩm định 2 lớp chỉ áp dụng cho hồ sơ Nhà vườn.');
    check(typeof input.approved === 'boolean' && (input.approved || nonblank(input.note)), 'Nhập lý do yêu cầu bổ sung hoặc từ chối.');
    const layerStatus: T.LayerReviewStatus = input.approved ? 'APPROVED' : 'REJECTED';
    if (input.layer === 1) {
      p.layer1Status = layerStatus;
      p.layer1Note = input.note.trim() || undefined;
    } else {
      p.layer2Status = layerStatus;
      p.layer2Note = input.note.trim() || undefined;
    }

    const l1 = p.layer1Status ?? 'PENDING';
    const l2 = p.layer2Status ?? 'PENDING';
    if (l1 === 'APPROVED' && l2 === 'APPROVED') {
      p.status = 'APPROVED';
      p.rejectionReason = undefined;
    } else if (l1 === 'REJECTED' || l2 === 'REJECTED') {
      p.status = 'REJECTED';
      const reasons = [
        l1 === 'REJECTED' ? `Lớp 1: ${p.layer1Note || 'Chưa đạt'}` : '',
        l2 === 'REJECTED' ? `Lớp 2: ${p.layer2Note || 'Chưa đạt'}` : '',
      ].filter(Boolean);
      p.rejectionReason = reasons.join(' | ');
    } else {
      p.status = 'PENDING';
    }
    p.reviewedAt = s.demoNow;
    pushProfileToBackend(p);
    return p;
  });
}
export async function registerDemoBusiness(input: { role: T.BusinessRole; phone: string; otp: string }): Promise<T.BusinessProfile> {
  return mutate('SESSION_CHANGED', s => {
    check(['CUSTOMER', 'SUPPLIER'].includes(input.role) && /^0\d{9}$/.test(input.phone) && input.otp === '000000', 'SĐT 10 chữ số, OTP demo là 000000.');
    check(!s.profiles.some(p => p.role === input.role && p.phone === input.phone), 'SĐT đã đăng ký vai trò này; hãy đăng nhập.');
    const id = `${input.role === 'CUSTOMER' ? 'customer' : 'supplier'}-${s.nextId++}-registered`;
    const p: T.BusinessProfile = { id, role: input.role, phone: input.phone, businessName: 'Doanh nghiệp demo mới', taxCode: '', contactName: '', address: '', status: 'DRAFT', legacy: false };
    s.profiles.push(p);
    if (p.role === 'SUPPLIER') { s.suppliers.push({ id, name: p.businessName, phone: p.phone, gardenAddress: '' }); s.session.activeSupplierId = id; }
    else {
      const addressId = `address-${s.nextId++}-registered`;
      s.customers.push({ id, businessName: p.businessName, phone: p.phone, deliveryAddressIds: [addressId] });
      s.addresses.push({ id: addressId, customerId: id, label: 'Địa chỉ doanh nghiệp demo', address: '', deliveryZone: 'DEMO_30000' }); s.session.activeCustomerId = id;
    }
    s.session.role = p.role; return p;
  });
}
export async function loginDemo(input: { role: T.BusinessRole; phone: string; otp: string }) {
  return mutate('SESSION_CHANGED', s => {
    check(input.otp === '000000' && /^0\d{9}$/.test(input.phone), 'OTP demo là 000000; SĐT phải có 10 chữ số.');
    const p = s.profiles.find(p => p.role === input.role && p.phone === input.phone); check(p, 'Chưa có tài khoản demo này.');
    s.session.role = p.role; if (p.role === 'SUPPLIER') s.session.activeSupplierId = p.id; else s.session.activeCustomerId = p.id;
    return s.session;
  });
}
export async function saveBusinessProfile(input: { id: string; changes: Partial<Pick<T.BusinessProfile, 'businessName' | 'taxCode' | 'contactName' | 'address' | 'capacityKg' | 'certificateImage' | 'vietGapImage'>> }) {
  return mutate('DATA_CHANGED', s => {
    const p = entity(s.profiles, input.id); actor(s, p.role, p.id);
    const allowed = ['businessName', 'taxCode', 'contactName', 'address', 'capacityKg', 'certificateImage', 'vietGapImage'];
    check(input.changes && Object.keys(input.changes).length && Object.keys(input.changes).every(k => allowed.includes(k)), 'Trường hồ sơ không hợp lệ.');
    for (const [key, value] of Object.entries(input.changes)) {
      if (key === 'capacityKg') check(Number.isSafeInteger(value) && Number(value) > 0, 'Năng lực cung ứng phải là kg nguyên dương.');
      else { check(typeof value === 'string', 'Thông tin hồ sơ phải là văn bản.'); if ((key === 'certificateImage' || key === 'vietGapImage') && value) photo(value); }
    }
    Object.assign(p, input.changes); p.status = 'DRAFT';
    if (p.role === 'SUPPLIER') Object.assign(entity(s.suppliers, p.id), { name: p.businessName, taxCode: p.taxCode, gardenAddress: p.address });
    else { Object.assign(entity(s.customers, p.id), { businessName: p.businessName, taxCode: p.taxCode }); s.addresses.filter(a => a.customerId === p.id).forEach(a => { a.address = p.address; }); }
    pushProfileToBackend(p);
    return p;
  });
}
export async function submitBusinessProfile(id: string) {
  return mutate('DATA_CHANGED', s => {
    const p = entity(s.profiles, id); actor(s, p.role, id);
    check(p.status === 'DRAFT' || p.status === 'REJECTED', 'Hồ sơ không ở trạng thái có thể nộp.');
    check([p.businessName, p.taxCode, p.contactName, p.address].every(nonblank), 'Điền tên doanh nghiệp, MST, người liên hệ và địa chỉ.');
    if (p.role === 'SUPPLIER') { check(Number.isSafeInteger(p.capacityKg) && p.capacityKg! > 0 && p.certificateImage, 'NCC cần năng lực cung ứng và ảnh VSATTP demo.'); photo(p.certificateImage!); }
    p.status = 'PENDING'; p.legacy = false; p.submittedAt = s.demoNow; p.rejectionReason = undefined; pushProfileToBackend(p); return p;
  });
}
export async function reviewBusinessProfile(input: { id: string; approved: boolean; note: string }) {
  return mutate('DATA_CHANGED', s => {
    actor(s, 'ADMIN'); const p = entity(s.profiles, input.id); check(p.status === 'PENDING' || p.status === 'REJECTED', 'Chỉ xét hồ sơ chờ duyệt.');
    check(typeof input.approved === 'boolean' && (input.approved || nonblank(input.note)), 'Nhập lý do từ chối.');
    p.status = input.approved ? 'APPROVED' : 'REJECTED';
    if (p.role === 'SUPPLIER') {
      p.layer1Status = input.approved ? 'APPROVED' : 'REJECTED';
      p.layer2Status = input.approved ? 'APPROVED' : 'REJECTED';
      if (!input.approved) {
        p.layer1Note = input.note.trim();
        p.layer2Note = input.note.trim();
      }
    }
    p.reviewedAt = s.demoNow; p.rejectionReason = input.approved ? undefined : input.note.trim(); pushProfileToBackend(p); return p;
  });
}
export async function getQualityReviews() {
  await hydrateSharedStateFromBackend();
  return readState().qualityReviews;
}
export async function submitProductQC(input: { productId: string; grade: 'A' | 'B'; yieldPercent?: number; brix?: number }) {
  return mutate('DATA_CHANGED', s => {
    const p = entity(s.products, input.productId); actor(s, 'SUPPLIER', p.supplierId);
    check(['A', 'B'].includes(input.grade), 'Phân hạng phải là A hoặc B.');
    if (input.yieldPercent !== undefined) check(Number.isFinite(input.yieldPercent) && input.yieldPercent > 0 && input.yieldPercent <= 100, 'Yield trong khoảng (0, 100].');
    if (input.brix !== undefined) check(Number.isFinite(input.brix) && input.brix >= 0 && input.brix <= 100, 'Brix trong khoảng 0–100.');
    const previous = s.qualityReviews.find(q => q.productId === p.id);
    const q: T.QualityReview = { ...input, supplierId: p.supplierId, revision: (previous?.revision ?? 0) + 1, status: 'PENDING', submittedAt: s.demoNow };
    s.qualityReviews = s.qualityReviews.filter(q => q.productId !== p.id); s.qualityReviews.push(q); p.legacy = false; pushQualityReviewToBackend(q); return q;
  });
}
export async function reviewProductQC(input: { productId: string; approved: boolean; note: string }) {
  return mutate('DATA_CHANGED', s => {
    actor(s, 'ADMIN'); const q = s.qualityReviews.find(q => q.productId === input.productId); check(q && q.status === 'PENDING', 'QC không ở trạng thái chờ duyệt.');
    check(typeof input.approved === 'boolean' && nonblank(input.note), 'Nhập ghi chú QC.');
    if (input.approved) check(q.yieldPercent !== undefined && q.yieldPercent > 0 && q.yieldPercent <= 100, 'Cần Yield hợp lệ để duyệt QC.');
    q.status = input.approved ? 'APPROVED' : 'REJECTED'; q.note = input.note.trim(); q.reviewedAt = s.demoNow; pushQualityReviewToBackend(q); return q;
  });
}
export function calculateTrueCost(price: number, kg: number, qc?: T.QualityReview) {
  if (!qc || qc.status !== 'APPROVED' || !qc.yieldPercent || !Number.isFinite(price) || price < 0 || !Number.isFinite(kg) || kg < 0) return null;
  return { costPerUsableKg: price / (qc.yieldPercent / 100), usableKg: kg * qc.yieldPercent / 100 };
}
export async function getDemoClock() { return readState().demoNow; }
export async function advanceDemoClock(minutes: number) {
  return mutate('DATA_CHANGED', s => { actor(s, 'ADMIN'); check(Number.isSafeInteger(minutes) && minutes > 0 && minutes <= 525600, 'Tua từ 1 đến 525600 phút.'); const value = Date.parse(s.demoNow) + minutes * 60000; check(Number.isFinite(value), 'Thời gian không hợp lệ.'); s.demoNow = new Date(value).toISOString(); return s.demoNow; });
}
export const openClaim = (c: T.Claim) => ['OPEN', 'RESPONDED'].includes(c.status);
export async function getClaims() {
  await hydrateSharedStateFromBackend();
  const s = readState(); return s.claims.filter(c => s.session.role === 'ADMIN' || (s.session.role === 'CUSTOMER' ? c.customerId === s.session.activeCustomerId : c.supplierId === s.session.activeSupplierId));
}
export async function submitClaim(input: { orderId: string; supplierId: string; lines: T.ClaimLine[]; reason: string; images: string[] }) {
  return mutate('DATA_CHANGED', s => {
    const o = entity(s.orders, input.orderId); actor(s, 'CUSTOMER', o.customerId);
    check(o.status === 'DELIVERED' && o.deliveredAt && Date.parse(s.demoNow) >= Date.parse(o.deliveredAt) && Date.parse(s.demoNow) < Date.parse(o.deliveredAt) + 7200000, 'Chỉ gửi trong 2 giờ kể từ khi giao thành công; đơn cũ thiếu giờ nhận không hỗ trợ hồi tố.');
    check(!s.claims.some(c => c.orderId === o.id && c.supplierId === input.supplierId && openClaim(c)), 'Đơn/NCC đã có khiếu nại đang mở.');
    check(nonblank(input.reason) && Array.isArray(input.images) && input.images.length <= 3, 'Nhập lý do và tối đa ba ảnh.'); input.images.forEach(photo);
    check(Array.isArray(input.lines) && input.lines.length > 0 && new Set(input.lines.map(l => l.productId)).size === input.lines.length, 'Chọn sản phẩm, không trùng dòng.');
    for (const line of input.lines) {
      const item = o.items.find(i => i.productId === line.productId && i.supplierId === input.supplierId); check(item && Number.isSafeInteger(line.quantityKg) && line.quantityKg > 0, 'Sản phẩm/NCC hoặc kg khiếu nại không hợp lệ.');
      const reserved = s.claims.filter(c => c.orderId === o.id && (openClaim(c) || c.status === 'APPROVED')).reduce((sum, c) => sum + (c.status === 'APPROVED' ? c.approvedLines ?? [] : c.lines).filter(l => l.productId === line.productId).reduce((n, l) => n + l.quantityKg, 0), 0);
      check(reserved + line.quantityKg <= item.quantityKg, 'Kg khiếu nại và đã hoàn vượt kg mua.');
    }
    const c: T.Claim = { ...input, id: `claim-${s.nextId++}`, customerId: o.customerId, submittedAt: s.demoNow, status: 'OPEN' }; s.claims.push(c); pushClaimToBackend(c); return c;
  });
}
export async function respondToClaim(input: { claimId: string; response: string }) {
  return mutate('DATA_CHANGED', s => { const c = entity(s.claims, input.claimId); actor(s, 'SUPPLIER', c.supplierId); check(openClaim(c) && nonblank(input.response), 'Chỉ phản hồi khiếu nại mở, nội dung không rỗng.'); c.response = input.response.trim(); c.status = 'RESPONDED'; pushClaimToBackend(c); return c; });
}
export function resolveClaim(s: DemoState, input: { claimId: string; approved: boolean; lines?: T.ClaimLine[]; note: string }) {
  actor(s, 'ADMIN'); const c = entity(s.claims, input.claimId);
  if (!openClaim(c)) { check(c.status === (input.approved ? 'APPROVED' : 'REJECTED') && c.decisionNote === input.note && (!input.approved || JSON.stringify(c.approvedLines) === JSON.stringify(input.lines)), 'Hồ sơ đã có quyết định khác.'); return c; }
  check(typeof input.approved === 'boolean' && nonblank(input.note), 'Nhập ghi chú quyết định.');
  let refund = 0;
  if (input.approved) {
    check(input.lines?.length && new Set(input.lines.map(l => l.productId)).size === input.lines.length, 'Nhập kg được duyệt.');
    const order = entity(s.orders, c.orderId);
    for (const line of input.lines) { const requested = c.lines.find(l => l.productId === line.productId); check(requested && Number.isSafeInteger(line.quantityKg) && line.quantityKg > 0 && line.quantityKg <= requested.quantityKg, 'Kg duyệt vượt yêu cầu.'); refund += line.quantityKg * order.items.find(i => i.productId === line.productId)!.unitPriceVnd; }
    check(Number.isSafeInteger(refund), 'Số tiền hoàn không hợp lệ.'); c.approvedLines = input.lines;
  }
  c.status = input.approved ? 'APPROVED' : 'REJECTED'; c.refundVnd = refund; c.decisionNote = input.note; c.decidedAt = s.demoNow; return c;
}
export async function decideClaim(input: { claimId: string; approved: boolean; lines?: T.ClaimLine[]; note: string }) {
  return mutate('DATA_CHANGED', s => {
    const c = resolveClaim(s, input);
    refundClaim(s, c);
    if (c.status === 'APPROVED' && c.refundVnd && c.refundVnd > 0) {
      try {
        refundBuyerWallet(c.customerId, c.orderId, c.refundVnd, `Bồi thường khiếu nại #${c.id}`);
      } catch (err) {
        console.error('Không thể tự động hoàn ví:', err);
      }
    }
    pushClaimToBackend(c);
    return c;
  });
}

