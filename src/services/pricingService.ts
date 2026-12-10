import type * as T from '../types/index';
import type { DemoState } from '../mocks/seed';
import { mutate, readState } from '../store/demoStore';
import { validateSupplierListingGate } from './governanceService';
import { api } from './apiClient';

function fail(code: string, message: string): never {
  throw Object.assign(new Error(message), { code });
}

function check(cond: unknown, message: string, code = 'VALIDATION_ERROR'): asserts cond {
  if (!cond) fail(code, message);
}

export function roundTo500(value: number): number {
  return Math.max(1000, Math.round(value / 500) * 500);
}

export const DEFAULT_LOT_DEPOSIT_RATE = 0.1;

export function calculateLotDepositVnd(
  totalKg: number,
  pricePerKg: number,
  rate = DEFAULT_LOT_DEPOSIT_RATE
): number {
  const gross = Math.max(0, Math.round(totalKg) * Math.round(pricePerKg));
  return Math.round(gross * rate);
}

function buildLotMetaPayload(product: T.ProductListing) {
  return {
    lotCode: product.lotCode,
    commodityId: product.commodityId,
    variety: product.variety,
    grade: product.grade,
    ripenessPercent: product.ripenessPercent,
    certifications: product.certifications ?? [],
    totalKg: product.totalKg,
    soldKg: product.soldKg ?? 0,
    referenceMinPrice: product.referenceMinPrice,
    referenceMaxPrice: product.referenceMaxPrice,
    proposedPricePerKg: product.proposedPricePerKg,
    wholesaleTiersEnabled: product.wholesaleTiersEnabled,
    wholesaleTiers: product.wholesaleTiers ?? [],
    priceApprovalStatus: product.priceApprovalStatus,
    adminPriceNote: product.adminPriceNote,
    adminSuggestedPrice: product.adminSuggestedPrice,
    priceDiscussion: product.priceDiscussion ?? [],
    priceSubmittedAt: product.priceSubmittedAt,
    priceReviewedAt: product.priceReviewedAt,
    packagingLabel: product.packagingLabel,
    uses: product.uses,
    moderationStatus: product.moderationStatus,
    moderationNote: product.moderationNote,
    lotDepositVnd: product.lotDepositVnd,
    lotDepositRate: product.lotDepositRate,
    lotDepositStatus: product.lotDepositStatus,
  };
}

export async function syncLotToBackend(product: T.ProductListing, isNew = false): Promise<void> {
  const payload = {
    id: product.id,
    supplierId: product.supplierId,
    name: product.name,
    category: product.commodityId?.includes('rau') || product.commodityId?.includes('ca-chua') || product.commodityId?.includes('xa-lach') || product.commodityId?.includes('khoai') ? 'RAU_CU' : 'TRAI_CAY',
    unit: product.unit || 'kg',
    priceVnd: product.publicPricePerKg,
    stockKg: product.availableKg,
    origin: product.originLabel || 'Gia Lai',
    imageUrl: product.imageUrl || '/product-photos/avocado-034.webp',
    isActive: Boolean(product.active),
    lotMetaJson: JSON.stringify(buildLotMetaPayload(product)),
  };
  try {
    if (isNew) {
      await api.createProduct(payload);
    } else {
      try {
        await api.updateProduct(product.id, payload);
      } catch {
        await api.createProduct(payload);
      }
    }
  } catch {
    // Offline/demo fallback: keep local store state
  }
}

export async function syncAllPricingLotsFromBackend(): Promise<void> {
  try {
    const remoteProducts = await api.getProducts(undefined, true);
    if (!Array.isArray(remoteProducts) || remoteProducts.length === 0) return;
    mutate('DATA_CHANGED', state => {
      for (const bp of remoteProducts) {
        let meta: Record<string, any> = {};
        if (bp.lotMetaJson) {
          try {
            meta = JSON.parse(bp.lotMetaJson) || {};
          } catch {
            meta = {};
          }
        }
        const existingIdx = state.products.findIndex(p => p.id === bp.id);
        const merged: T.ProductListing = {
          ...(existingIdx >= 0 ? state.products[existingIdx] : {}),
          id: bp.id,
          supplierId: bp.supplierId,
          commodityId: meta.commodityId || (existingIdx >= 0 ? state.products[existingIdx].commodityId : undefined) || bp.id,
          name: bp.name,
          variety: meta.variety ?? (existingIdx >= 0 ? state.products[existingIdx].variety : undefined),
          unit: 'kg',
          availableKg: bp.stockKg,
          totalKg: meta.totalKg ?? (existingIdx >= 0 ? state.products[existingIdx].totalKg : bp.stockKg),
          soldKg: meta.soldKg ?? (existingIdx >= 0 ? state.products[existingIdx].soldKg : 0),
          publicPricePerKg: bp.priceVnd,
          proposedPricePerKg: meta.proposedPricePerKg ?? bp.priceVnd,
          referenceMinPrice: meta.referenceMinPrice ?? (existingIdx >= 0 ? state.products[existingIdx].referenceMinPrice : undefined),
          referenceMaxPrice: meta.referenceMaxPrice ?? (existingIdx >= 0 ? state.products[existingIdx].referenceMaxPrice : undefined),
          lotCode: meta.lotCode ?? (existingIdx >= 0 ? state.products[existingIdx].lotCode : undefined),
          grade: meta.grade ?? (existingIdx >= 0 ? state.products[existingIdx].grade : undefined),
          ripenessPercent: meta.ripenessPercent ?? (existingIdx >= 0 ? state.products[existingIdx].ripenessPercent : undefined),
          certifications: meta.certifications ?? (existingIdx >= 0 ? state.products[existingIdx].certifications : undefined),
          wholesaleTiersEnabled: meta.wholesaleTiersEnabled ?? (existingIdx >= 0 ? state.products[existingIdx].wholesaleTiersEnabled : undefined),
          wholesaleTiers: meta.wholesaleTiers ?? (existingIdx >= 0 ? state.products[existingIdx].wholesaleTiers : undefined),
          priceApprovalStatus: meta.priceApprovalStatus ?? (bp.isActive ? 'ACTIVE_SELLING' : 'PENDING_CONFIRMATION'),
          adminPriceNote: meta.adminPriceNote ?? (existingIdx >= 0 ? state.products[existingIdx].adminPriceNote : undefined),
          adminSuggestedPrice: meta.adminSuggestedPrice ?? (existingIdx >= 0 ? state.products[existingIdx].adminSuggestedPrice : undefined),
          priceDiscussion: meta.priceDiscussion ?? (existingIdx >= 0 ? state.products[existingIdx].priceDiscussion : []),
          priceSubmittedAt: meta.priceSubmittedAt ?? (existingIdx >= 0 ? state.products[existingIdx].priceSubmittedAt : undefined),
          priceReviewedAt: meta.priceReviewedAt ?? (existingIdx >= 0 ? state.products[existingIdx].priceReviewedAt : undefined),
          packagingLabel: meta.packagingLabel ?? (existingIdx >= 0 ? state.products[existingIdx].packagingLabel : 'Sọt / Thùng sỉ 10 kg'),
          uses: meta.uses ?? (existingIdx >= 0 ? state.products[existingIdx].uses : ['FRESH', 'JUICE']),
          originLabel: bp.origin || (existingIdx >= 0 ? state.products[existingIdx].originLabel : 'Gia Lai'),
          imageUrl: bp.imageUrl || (existingIdx >= 0 ? state.products[existingIdx].imageUrl : '/product-photos/avocado-034.webp'),
          active: Boolean(bp.isActive),
          moderationStatus: meta.moderationStatus ?? (existingIdx >= 0 ? state.products[existingIdx].moderationStatus : 'APPROVED'),
          moderationNote: meta.moderationNote ?? (existingIdx >= 0 ? state.products[existingIdx].moderationNote : undefined),
          lotDepositVnd: meta.lotDepositVnd ?? (existingIdx >= 0 ? state.products[existingIdx].lotDepositVnd : undefined),
          lotDepositRate: meta.lotDepositRate ?? (existingIdx >= 0 ? state.products[existingIdx].lotDepositRate : undefined),
          lotDepositStatus: meta.lotDepositStatus ?? (existingIdx >= 0 ? state.products[existingIdx].lotDepositStatus : undefined),
          legacy: false,
        };
        if (existingIdx >= 0) {
          state.products[existingIdx] = merged;
        } else {
          state.products.unshift(merged);
        }
      }
    });
  } catch {
    // Offline fallback
  }
}

export const GRADE_META: Record<T.LotGrade, { label: string; shortLabel: string; description: string; factor: number }> = {
  GRADE_1: {
    label: 'Loại 1 (Hàng tuyển chuẩn)',
    shortLabel: 'Loại 1',
    description: 'Trái to đều, mẫu mã đẹp, không sâu bệnh hay dập nát, độ ngọt/độ chín đồng đều, đạt chuẩn trưng bày & nhà hàng cao cấp.',
    factor: 1,
  },
  GRADE_2: {
    label: 'Loại 2 (Hàng xô chọn)',
    shortLabel: 'Loại 2',
    description: 'Kích cỡ trung bình hoặc không đồng đều nhẹ, vỏ có thể rám nắng nhẹ nhưng ruột/thịt quả tươi ngon, phù hợp bếp ăn & chế biến.',
    factor: 0.82,
  },
  GRADE_3: {
    label: 'Loại 3 (Hàng chế biến / Ép)',
    shortLabel: 'Loại 3',
    description: 'Trái nhỏ, chín rộ hoặc hình dáng méo nhẹ, thịt quả vẫn đảm bảo chất lượng, chuyên dùng làm nước ép, sinh tố, mứt hoặc sấy.',
    factor: 0.65,
  },
};

export const PRICE_STATUS_META: Record<T.PriceApprovalStatus, { label: string; description: string; tone: string }> = {
  PENDING_CONFIRMATION: {
    label: 'Chờ xác nhận',
    description: 'Đang chờ Quản trị viên FARMGO xét duyệt',
    tone: 'amber',
  },
  NEED_DISCUSSION: {
    label: 'Chờ thảo luận',
    description: 'Cần nhà vườn giải trình lý do chênh lệch giá',
    tone: 'rose',
  },
  PRICE_REVISION_REQUESTED: {
    label: 'Yêu cầu sửa giá',
    description: 'Admin đề nghị nhà vườn điều chỉnh lại mức giá',
    tone: 'orange',
  },
  REVISION_SUBMITTED: {
    label: 'Chờ xác nhận yêu cầu',
    description: 'Nhà vườn đã phản hồi, chờ Admin xác nhận lại',
    tone: 'indigo',
  },
  APPROVED: {
    label: 'Đã xác nhận',
    description: 'Admin đã duyệt giá, sẵn sàng mở bán trên sàn',
    tone: 'emerald',
  },
  ACTIVE_SELLING: {
    label: 'Đang đăng bán',
    description: 'Lô hàng đạt chuẩn & đang hiển thị trên Chợ Sỉ',
    tone: 'green',
  },
  SOLD_OUT: {
    label: 'Đã bán xong',
    description: 'Lô hàng đã bán hết sản lượng đăng ký',
    tone: 'slate',
  },
  REJECTED: {
    label: 'Bị từ chối',
    description: 'Lô hàng không đạt điều kiện giá / chất lượng',
    tone: 'red',
  },
};

export const CERTIFICATION_OPTIONS = [
  'VietGAP',
  'GlobalGAP',
  'OCOP',
  'Hữu cơ (Organic)',
  'Truy xuất QR',
] as const;

const DEFAULT_BASE_BANDS: Record<string, { min: number; max: number; region: string }> = {
  'ca-chua-gia-lai': { min: 24000, max: 31000, region: 'Đà Lạt / Lâm Đồng' },
  'mit-gia-lai': { min: 15000, max: 22000, region: 'Gia Lai / Tây Nguyên' },
  'xa-lach-gia-lai': { min: 18000, max: 25000, region: 'Đà Lạt / Lâm Đồng' },
  'bo-gia-lai': { min: 38000, max: 49000, region: 'Đắk Lắk / Tây Nguyên' },
  'khoai-lang-gia-lai': { min: 21000, max: 26000, region: 'Tà Nung / Lâm Đồng' },
  'xoai-gia-lai': { min: 28000, max: 38000, region: 'Chư Sê / Gia Lai' },
  'thanh-long-gia-lai': { min: 18000, max: 26000, region: 'Gia Lai / Tây Nguyên' },
  'cam-gia-lai': { min: 20000, max: 28000, region: 'Gia Lai / Tây Nguyên' },
  'chanh-day-gia-lai': { min: 22000, max: 32000, region: 'Đak Đoa / Gia Lai' },
  'sau-rieng-gia-lai': { min: 65000, max: 85000, region: 'Chư Sê / Gia Lai' },
  'chuoi-gia-lai': { min: 12000, max: 18000, region: 'Gia Lai / Tây Nguyên' },
  'dua-leo-gia-lai': { min: 12000, max: 18000, region: 'Pleiku / Gia Lai' },
  'ot-gia-lai': { min: 32000, max: 45000, region: 'Đak Đoa / Gia Lai' },
  'khoai-tay-gia-lai': { min: 18000, max: 25000, region: 'Pleiku / Gia Lai' },
  'buoi-gia-lai': { min: 25000, max: 36000, region: 'Chư Sê / Gia Lai' },
};

export function calculateWholesaleDiscountPercent(quantityKg: number): number {
  if (!Number.isFinite(quantityKg) || quantityKg < 10) return 0;
  return Math.min(15, 1 + Math.floor((quantityKg - 10) / 5));
}

export function calculateWholesaleUnitPrice(basePricePerKg: number, quantityKg: number): number {
  const safeBase = Math.max(0, Math.round(basePricePerKg));
  const discountPct = calculateWholesaleDiscountPercent(quantityKg);
  if (discountPct <= 0) return safeBase;
  return Math.round(safeBase * (1 - discountPct / 100));
}

export function buildDefaultWholesaleTiers(basePrice: number): T.WholesalePriceTier[] {
  const safeBase = Math.max(1000, Math.round(basePrice));
  const save10 = safeBase - calculateWholesaleUnitPrice(safeBase, 10);
  const save40 = safeBase - calculateWholesaleUnitPrice(safeBase, 40);
  const save80 = safeBase - calculateWholesaleUnitPrice(safeBase, 80);
  return [
    {
      id: 'tier-1',
      label: 'Từ 10 kg',
      minKg: 10,
      maxKg: 39,
      discountLabel: `Giảm ${save10.toLocaleString('vi-VN')}đ/kg`,
      pricePerKg: calculateWholesaleUnitPrice(safeBase, 10),
    },
    {
      id: 'tier-2',
      label: 'Từ 40 kg',
      minKg: 40,
      maxKg: 79,
      discountLabel: `Giảm ${save40.toLocaleString('vi-VN')}đ/kg`,
      pricePerKg: calculateWholesaleUnitPrice(safeBase, 40),
    },
    {
      id: 'tier-3',
      label: 'Từ 80 kg trở lên',
      minKg: 80,
      discountLabel: `Giảm ${save80.toLocaleString('vi-VN')}đ/kg`,
      pricePerKg: calculateWholesaleUnitPrice(safeBase, 80),
    },
  ];
}

export function evaluatePriceBand(
  pricePerKg: number,
  minPrice?: number,
  maxPrice?: number
): { position: T.PriceBandPosition; deltaPercent: number; badgeText: string } {
  if (!minPrice || !maxPrice || minPrice <= 0 || maxPrice <= 0) {
    return {
      position: 'IN_RANGE',
      deltaPercent: 0,
      badgeText: 'Chưa có khung tham chiếu',
    };
  }
  if (pricePerKg > maxPrice) {
    const pct = Number((((pricePerKg - maxPrice) / maxPrice) * 100).toFixed(1));
    return {
      position: 'ABOVE',
      deltaPercent: pct,
      badgeText: `Vượt ngưỡng +${pct}%`,
    };
  }
  if (pricePerKg < minPrice) {
    const pct = Number((((minPrice - pricePerKg) / minPrice) * 100).toFixed(1));
    return {
      position: 'BELOW',
      deltaPercent: -pct,
      badgeText: `Thấp hơn ngưỡng -${pct}%`,
    };
  }
  return {
    position: 'IN_RANGE',
    deltaPercent: 0,
    badgeText: 'Trong khung tham chiếu',
  };
}

export function resolveLotPriceStatus(product: T.ProductListing): T.PriceApprovalStatus {
  if (product.priceApprovalStatus) return product.priceApprovalStatus;
  if (product.availableKg <= 0) return 'SOLD_OUT';
  return product.active !== false ? 'ACTIVE_SELLING' : 'APPROVED';
}

export function resolveReferenceBand(
  state: DemoState,
  commodityId: string,
  grade: T.LotGrade = 'GRADE_1'
): T.ReferencePriceBand {
  const saved = state.referencePriceBands?.find(
    b => b.commodityId === commodityId && b.grade === grade
  );
  if (saved) return saved;

  const commodity = state.commodities.find(c => c.id === commodityId);
  const base = DEFAULT_BASE_BANDS[commodityId] || { min: 20000, max: 30000, region: 'Gia Lai / Tây Nguyên' };
  const factor = GRADE_META[grade].factor;
  const minPricePerKg = roundTo500(base.min * factor);
  const maxPricePerKg = roundTo500(base.max * factor);
  const suggestedPricePerKg = roundTo500((minPricePerKg + maxPricePerKg) / 2);

  return {
    commodityId,
    commodityName: commodity?.name || commodityId,
    regionLabel: base.region,
    grade,
    minPricePerKg,
    maxPricePerKg,
    suggestedPricePerKg,
    updatedAt: state.demoNow,
  };
}

export async function getReferencePriceBands(): Promise<T.ReferencePriceBand[]> {
  const state = readState();
  const grades: T.LotGrade[] = ['GRADE_1', 'GRADE_2', 'GRADE_3'];
  const list: T.ReferencePriceBand[] = [];
  for (const c of state.commodities) {
    for (const g of grades) {
      list.push(resolveReferenceBand(state, c.id, g));
    }
  }
  return list;
}

export async function updateReferencePriceBand(
  input: T.UpdateReferenceBandInput
): Promise<T.ReferencePriceBand> {
  check(Number.isFinite(input.minPricePerKg) && input.minPricePerKg > 0, 'Giá sàn tham chiếu phải lớn hơn 0.');
  check(
    Number.isFinite(input.maxPricePerKg) && input.maxPricePerKg >= input.minPricePerKg,
    'Giá trần tham chiếu phải lớn hơn hoặc bằng giá sàn.'
  );

  return mutate('DATA_CHANGED', state => {
    const existing = resolveReferenceBand(state, input.commodityId, input.grade);
    const updated: T.ReferencePriceBand = {
      ...existing,
      regionLabel: input.regionLabel?.trim() || existing.regionLabel,
      minPricePerKg: Math.round(input.minPricePerKg),
      maxPricePerKg: Math.round(input.maxPricePerKg),
      suggestedPricePerKg: roundTo500((input.minPricePerKg + input.maxPricePerKg) / 2),
      updatedAt: state.demoNow,
    };
    const bands = state.referencePriceBands ? [...state.referencePriceBands] : [];
    const idx = bands.findIndex(
      b => b.commodityId === input.commodityId && b.grade === input.grade
    );
    if (idx >= 0) bands[idx] = updated;
    else bands.push(updated);
    state.referencePriceBands = bands;
    return updated;
  });
}

export async function submitLotPricing(input: T.SubmitLotPricingInput): Promise<T.ProductListing> {
  check(input.name.trim().length > 0, 'Tên nông sản đăng bán không được để trống.');
  check(input.originLabel.trim().length > 0, 'Khu vực thu hoạch không được để trống.');
  check(Number.isFinite(input.proposedPricePerKg) && input.proposedPricePerKg > 0, 'Giá đề xuất phải lớn hơn 0.');
  check(Number.isFinite(input.totalKg) && input.totalKg > 0, 'Tổng sản lượng lô hàng phải lớn hơn 0 kg.');
  check(
    Number.isFinite(input.referenceMinPrice) &&
      Number.isFinite(input.referenceMaxPrice) &&
      input.referenceMaxPrice >= input.referenceMinPrice,
    'Khung giá tham chiếu không hợp lệ.'
  );

  const sanitizedTiers = input.wholesaleTiersEnabled
    ? input.wholesaleTiers.map(tier => {
        check(Number.isFinite(tier.pricePerKg) && tier.pricePerKg > 0, `Giá bậc ${tier.label} phải lớn hơn 0.`);
        return { ...tier, pricePerKg: Math.round(tier.pricePerKg) };
      })
    : [];

  return mutate('DATA_CHANGED', state => {
    const gate = validateSupplierListingGate(state, input.supplierId, {
      commodityId: input.commodityId,
      availableKg: input.totalKg,
      active: false,
    });

    const nextNum = state.nextId++;
    const lotNumber = state.products.length + 1;
    const lotCode = `#${lotNumber}`;
    const newId = `lot-${Date.now().toString(36)}-${nextNum}`;
    const depositRate = input.lotDepositRate ?? DEFAULT_LOT_DEPOSIT_RATE;
    const depositVnd = calculateLotDepositVnd(input.totalKg, input.proposedPricePerKg, depositRate);

    const band = evaluatePriceBand(
      input.proposedPricePerKg,
      input.referenceMinPrice,
      input.referenceMaxPrice
    );

    const listing: T.ProductListing = {
      id: newId,
      lotCode,
      supplierId: input.supplierId,
      commodityId: input.commodityId,
      name: input.name.trim(),
      variety: GRADE_META[input.grade].shortLabel,
      unit: 'kg',
      availableKg: Math.round(input.totalKg),
      totalKg: Math.round(input.totalKg),
      soldKg: 0,
      publicPricePerKg: Math.round(input.proposedPricePerKg),
      proposedPricePerKg: Math.round(input.proposedPricePerKg),
      referenceMinPrice: Math.round(input.referenceMinPrice),
      referenceMaxPrice: Math.round(input.referenceMaxPrice),
      grade: input.grade,
      ripenessPercent: Math.min(100, Math.max(10, Math.round(input.ripenessPercent))),
      certifications: input.certifications.filter(Boolean),
      wholesaleTiersEnabled: input.wholesaleTiersEnabled,
      wholesaleTiers: sanitizedTiers,
      imageUrl: input.imageUrl || '/product-photos/avocado-034.webp',
      uses: input.uses && input.uses.length > 0 ? input.uses : ['FRESH', 'JUICE'],
      originLabel: input.originLabel.trim(),
      packagingLabel: input.packagingLabel || 'Sọt / Thùng sỉ 10 kg',
      active: false, // Bắt buộc chờ Admin duyệt giá trước khi hiển thị công khai
      moderationStatus: gate.moderationStatus,
      moderationNote: gate.moderationNote,
      priceApprovalStatus: 'PENDING_CONFIRMATION',
      adminPriceNote:
        band.position === 'IN_RANGE'
          ? 'Đang chờ Quản trị viên FARMGO xét duyệt'
          : `Đang chờ duyệt (${band.badgeText})`,
      priceDiscussion: [],
      priceSubmittedAt: state.demoNow,
      lotDepositVnd: depositVnd,
      lotDepositRate: depositRate,
      lotDepositStatus: input.lotDepositConfirmed ? 'COMMITTED' : 'HELD',
      legacy: false,
    };

    state.products.unshift(listing);
    void syncLotToBackend(listing, true);
    return listing;
  });
}

export async function respondToPriceReview(
  input: T.SupplierPriceResponseInput
): Promise<T.ProductListing> {
  check(input.message.trim().length > 0, 'Vui lòng nhập nội dung giải trình hoặc ghi chú điều chỉnh giá.');

  return mutate('DATA_CHANGED', state => {
    const product = state.products.find(p => p.id === input.productId);
    check(product, 'Không tìm thấy lô hàng.', 'NOT_FOUND');
    check(product.supplierId === input.supplierId, 'Bạn không có quyền thao tác lô hàng này.', 'FORBIDDEN');

    const supplier = state.suppliers.find(s => s.id === input.supplierId);
    const authorName = supplier?.name || 'Nhà vườn đối tác';

    if (input.mode === 'PRICE_REVISION') {
      check(
        input.proposedPricePerKg !== undefined &&
          Number.isFinite(input.proposedPricePerKg) &&
          input.proposedPricePerKg > 0,
        'Giá điều chỉnh phải lớn hơn 0.'
      );
      product.proposedPricePerKg = Math.round(input.proposedPricePerKg);
      if (input.wholesaleTiers && input.wholesaleTiers.length > 0) {
        product.wholesaleTiers = input.wholesaleTiers.map(t => ({
          ...t,
          pricePerKg: Math.round(t.pricePerKg),
        }));
      } else if (product.wholesaleTiersEnabled) {
        product.wholesaleTiers = buildDefaultWholesaleTiers(product.proposedPricePerKg);
      }
    } else if (input.proposedPricePerKg && input.proposedPricePerKg > 0) {
      product.proposedPricePerKg = Math.round(input.proposedPricePerKg);
    }

    const entry: T.PriceDiscussionEntry = {
      id: `disc-${state.nextId++}`,
      authorRole: 'SUPPLIER',
      authorName,
      message: input.message.trim(),
      proposedPricePerKg: product.proposedPricePerKg ?? product.publicPricePerKg,
      createdAt: state.demoNow,
    };

    product.priceDiscussion = [...(product.priceDiscussion || []), entry];
    product.priceApprovalStatus = 'REVISION_SUBMITTED';
    product.active = false;
    product.priceSubmittedAt = state.demoNow;

    void syncLotToBackend(product, false);
    return product;
  });
}

export async function reviewProductPrice(
  input: T.AdminPriceReviewInput
): Promise<T.ProductListing> {
  if (input.decision === 'REJECT') {
    check(Boolean(input.note?.trim()), 'Vui lòng nhập lý do từ chối lô hàng.');
  }
  if (input.decision === 'REQUEST_DISCUSSION' || input.decision === 'REQUEST_REVISION') {
    check(Boolean(input.note?.trim()), 'Vui lòng nhập nội dung trao đổi / yêu cầu gửi cho nhà vườn.');
  }
  if (input.finalPricePerKg !== undefined) {
    check(Number.isFinite(input.finalPricePerKg) && input.finalPricePerKg > 0, 'Giá chốt phải lớn hơn 0.');
  }
  if (input.suggestedPricePerKg !== undefined) {
    check(Number.isFinite(input.suggestedPricePerKg) && input.suggestedPricePerKg > 0, 'Giá gợi ý phải lớn hơn 0.');
  }

  return mutate('DATA_CHANGED', state => {
    const product = state.products.find(p => p.id === input.productId);
    check(product, 'Không tìm thấy lô hàng cần duyệt.', 'NOT_FOUND');

    const targetPrice = Math.round(
      input.finalPricePerKg ?? product.proposedPricePerKg ?? product.publicPricePerKg
    );

    if (input.decision === 'APPROVE_AND_LIST' || input.decision === 'APPROVE_ONLY') {
      product.publicPricePerKg = targetPrice;
      product.proposedPricePerKg = targetPrice;
      if (product.wholesaleTiersEnabled && (!product.wholesaleTiers || product.wholesaleTiers.length === 0)) {
        product.wholesaleTiers = buildDefaultWholesaleTiers(targetPrice);
      } else if (product.wholesaleTiersEnabled && product.wholesaleTiers && input.finalPricePerKg) {
        product.wholesaleTiers = buildDefaultWholesaleTiers(targetPrice);
      }
      product.priceApprovalStatus = input.decision === 'APPROVE_AND_LIST' ? 'ACTIVE_SELLING' : 'APPROVED';
      product.active = input.decision === 'APPROVE_AND_LIST';
      product.adminPriceNote = input.note?.trim() || 'Đã được Quản trị viên FARMGO duyệt giá chuẩn.';
      product.adminSuggestedPrice = undefined;
      product.priceReviewedAt = state.demoNow;

      if (input.note?.trim()) {
        product.priceDiscussion = [
          ...(product.priceDiscussion || []),
          {
            id: `disc-${state.nextId++}`,
            authorRole: 'ADMIN',
            authorName: 'Admin FARMGO',
            message: input.note.trim(),
            proposedPricePerKg: targetPrice,
            createdAt: state.demoNow,
          },
        ];
      }

      void api.updateProduct(product.id, {
        name: product.name,
        priceVnd: product.publicPricePerKg,
        stockKg: product.availableKg,
        origin: product.originLabel,
        imageUrl: product.imageUrl,
        isActive: product.active,
      }).catch(() => {});
    } else if (input.decision === 'REQUEST_DISCUSSION') {
      product.priceApprovalStatus = 'NEED_DISCUSSION';
      product.active = false;
      product.adminPriceNote = input.note!.trim();
      product.priceReviewedAt = state.demoNow;
      product.priceDiscussion = [
        ...(product.priceDiscussion || []),
        {
          id: `disc-${state.nextId++}`,
          authorRole: 'ADMIN',
          authorName: 'Admin FARMGO',
          message: input.note!.trim(),
          createdAt: state.demoNow,
        },
      ];
    } else if (input.decision === 'REQUEST_REVISION') {
      product.priceApprovalStatus = 'PRICE_REVISION_REQUESTED';
      product.active = false;
      product.adminPriceNote = input.note!.trim();
      product.adminSuggestedPrice = input.suggestedPricePerKg ? Math.round(input.suggestedPricePerKg) : undefined;
      product.priceReviewedAt = state.demoNow;
      product.priceDiscussion = [
        ...(product.priceDiscussion || []),
        {
          id: `disc-${state.nextId++}`,
          authorRole: 'ADMIN',
          authorName: 'Admin FARMGO',
          message: input.note!.trim(),
          proposedPricePerKg: product.adminSuggestedPrice,
          createdAt: state.demoNow,
        },
      ];
    } else if (input.decision === 'REJECT') {
      product.priceApprovalStatus = 'REJECTED';
      product.active = false;
      product.adminPriceNote = input.note!.trim();
      product.priceReviewedAt = state.demoNow;
      product.priceDiscussion = [
        ...(product.priceDiscussion || []),
        {
          id: `disc-${state.nextId++}`,
          authorRole: 'ADMIN',
          authorName: 'Admin FARMGO',
          message: `Từ chối: ${input.note!.trim()}`,
          createdAt: state.demoNow,
        },
      ];
    }

    void syncLotToBackend(product, false);
    return product;
  });
}

export async function toggleApprovedLotSelling(
  supplierId: string,
  productId: string,
  active: boolean
): Promise<T.ProductListing> {
  return mutate('DATA_CHANGED', state => {
    const product = state.products.find(p => p.id === productId);
    check(product, 'Không tìm thấy lô hàng.', 'NOT_FOUND');
    check(product.supplierId === supplierId, 'Không có quyền cập nhật lô hàng này.', 'FORBIDDEN');
    const status = resolveLotPriceStatus(product);
    check(
      status === 'APPROVED' || status === 'ACTIVE_SELLING',
      'Chỉ có thể bật/tắt mở bán cho lô hàng đã được Admin duyệt giá.'
    );
    product.active = active;
    product.priceApprovalStatus = active ? 'ACTIVE_SELLING' : 'APPROVED';
    void syncLotToBackend(product, false);
    return product;
  });
}

export async function getAllPricingLots(): Promise<(T.ProductListing & { supplierName: string; supplierRegion: string })[]> {
  await syncAllPricingLotsFromBackend();
  const state = readState();
  return state.products.map(p => {
    const sup = state.suppliers.find(s => s.id === p.supplierId);
    return {
      ...p,
      supplierName: sup?.name || 'Nhà vườn đối tác',
      supplierRegion: sup?.regionLabel || p.originLabel || 'Gia Lai',
    };
  });
}

// === MARKET PRICE INTELLIGENCE & AUTO-PRICING ===

export const GOV_MARKET_PORTAL_URL = 'https://thitruongnongsan.gov.vn/vn/tm.aspx';

const LOCAL_MARKET_KEYWORDS: Record<string, string[]> = {
  'ca-chua-gia-lai': ['ca chua', 'tomato'],
  'mit-gia-lai': ['mit', 'mit thai'],
  'xa-lach-gia-lai': ['xa lach', 'rau xa lach'],
  'bo-gia-lai': ['bo sap', 'bo 034', 'bo'],
  'khoai-lang-gia-lai': ['khoai lang', 'khoai lang mat'],
  'xoai-gia-lai': ['xoai', 'xoai cat'],
  'thanh-long-gia-lai': ['thanh long'],
  'cam-gia-lai': ['cam sanh', 'cam'],
  'chanh-day-gia-lai': ['chanh day', 'chanh leo'],
  'sau-rieng-gia-lai': ['sau rieng'],
  'chuoi-gia-lai': ['chuoi'],
  'dua-leo-gia-lai': ['dua leo', 'dua chuot'],
  'ot-gia-lai': ['ot chi thien', 'ot'],
  'khoai-tay-gia-lai': ['khoai tay'],
  'buoi-gia-lai': ['buoi', 'buoi da xanh'],
};

function normalizeVi(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

function calcPct(current: number, prev: number): number {
  if (!prev || prev <= 0) return 0;
  return Number((((current - prev) / prev) * 100).toFixed(1));
}

function parseCsvPrice(raw: string): number | null {
  const cleaned = raw.replace(/[^\d.,]/g, '').trim();
  if (!cleaned) return null;
  const digitsOnly = cleaned.replace(/[.,](?=\d{3}(\D|$))/g, '');
  const numeric = Number(digitsOnly.replace(',', '.'));
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  const vnd = numeric < 500 ? Math.round(numeric * 1000) : Math.round(numeric);
  if (vnd < 1000 || vnd > 500000) return null;
  return roundTo500(vnd);
}

function getLocalMarketSeed(state: DemoState): {
  config: T.AutoPricingConfig;
  snapshots: T.MarketPriceSnapshot[];
} {
  const config: T.AutoPricingConfig = state.autoPricingConfig ?? {
    id: 'default',
    bandSpreadPercent: 12,
    shockThresholdPercent: 10,
    autoApplyEnabled: false,
    lastSyncedAt: null,
  };

  if (state.marketPriceSnapshots && state.marketPriceSnapshots.length > 0) {
    return { config, snapshots: state.marketPriceSnapshots };
  }

  const snapshots: T.MarketPriceSnapshot[] = Object.entries(DEFAULT_BASE_BANDS).map(([cid, band], idx) => {
    const commodity = state.commodities.find(c => c.id === cid);
    const mid = roundTo500((band.min + band.max) / 2);
    const prev = idx % 3 === 0 ? roundTo500(mid * 0.96) : idx % 3 === 1 ? roundTo500(mid * 1.03) : mid;
    return {
      commodityId: cid,
      commodityName: commodity?.name || cid,
      regionLabel: band.region,
      marketPriceVnd: mid,
      previousPriceVnd: prev,
      changePercent: calcPct(mid, prev),
      sourceName: 'thitruongnongsan.gov.vn',
      sourceMode: 'FALLBACK_SEED',
      sourceUrl: GOV_MARKET_PORTAL_URL,
      fetchedAt: state.demoNow,
    };
  });

  return { config, snapshots };
}

export async function getMarketPriceFeed(): Promise<T.MarketPriceFeedResponse> {
  try {
    const res = await api.getMarketPrices();
    if (res && Array.isArray(res.snapshots)) {
      await mutate('DATA_CHANGED', state => {
        state.marketPriceSnapshots = res.snapshots;
        state.autoPricingConfig = res.config;
      });
      return {
        backendConnected: true,
        sourceUrl: res.sourceUrl || GOV_MARKET_PORTAL_URL,
        config: res.config,
        snapshots: res.snapshots,
      };
    }
  } catch {
    // Backend offline -> fallback to local state seamlessly
  }

  const state = readState();
  const local = getLocalMarketSeed(state);
  return {
    backendConnected: false,
    sourceUrl: GOV_MARKET_PORTAL_URL,
    config: local.config,
    snapshots: local.snapshots,
    fetchStatus: 'LOCAL_FALLBACK',
    message: 'Đang dùng bộ nhớ cục bộ (khởi chạy Backend bằng npm run dev:all để đồng bộ qua Supabase PostgreSQL & server proxy).',
  };
}

export async function updateAutoPricingConfig(patch: {
  bandSpreadPercent?: number;
  shockThresholdPercent?: number;
  autoApplyEnabled?: boolean;
}): Promise<{ backendConnected: boolean; config: T.AutoPricingConfig }> {
  let backendConnected = false;
  let serverConfig: T.AutoPricingConfig | undefined;
  try {
    serverConfig = await api.updateAutoPricingConfig(patch);
    backendConnected = true;
  } catch {
    // Fallback local
  }

  const saved = await mutate('DATA_CHANGED', state => {
    const current = getLocalMarketSeed(state).config;
    const next: T.AutoPricingConfig = serverConfig ?? {
      ...current,
      bandSpreadPercent:
        patch.bandSpreadPercent !== undefined
          ? Math.min(35, Math.max(3, Math.round(patch.bandSpreadPercent)))
          : current.bandSpreadPercent,
      shockThresholdPercent:
        patch.shockThresholdPercent !== undefined
          ? Math.min(40, Math.max(2, Math.round(patch.shockThresholdPercent)))
          : current.shockThresholdPercent,
      autoApplyEnabled:
        patch.autoApplyEnabled !== undefined ? patch.autoApplyEnabled : current.autoApplyEnabled,
    };
    state.autoPricingConfig = next;
    return next;
  });

  return { backendConnected, config: saved };
}

export async function applyMarketPricesToReferenceBands(options?: {
  commodityIds?: string[];
  onlySafe?: boolean;
}): Promise<{ appliedCount: number; skippedShockCount: number }> {
  return mutate('DATA_CHANGED', state => {
    const { config, snapshots } = getLocalMarketSeed(state);
    const spread = (config.bandSpreadPercent || 12) / 100;
    const shockLimit = config.shockThresholdPercent || 10;
    const targetList = options?.commodityIds?.length
      ? snapshots.filter(s => options.commodityIds!.includes(s.commodityId))
      : snapshots;

    const bands = state.referencePriceBands ? [...state.referencePriceBands] : [];
    let appliedCount = 0;
    let skippedShockCount = 0;

    for (const snap of targetList) {
      if (options?.onlySafe && Math.abs(snap.changePercent) > shockLimit) {
        skippedShockCount += 1;
        continue;
      }

      const grades: T.LotGrade[] = ['GRADE_1', 'GRADE_2', 'GRADE_3'];
      for (const grade of grades) {
        const factor = GRADE_META[grade].factor;
        const baseForGrade = snap.marketPriceVnd * factor;
        const minPricePerKg = roundTo500(baseForGrade * (1 - spread));
        const maxPricePerKg = Math.max(minPricePerKg + 500, roundTo500(baseForGrade * (1 + spread)));
        const suggestedPricePerKg = roundTo500((minPricePerKg + maxPricePerKg) / 2);

        const nextBand: T.ReferencePriceBand = {
          commodityId: snap.commodityId,
          commodityName: snap.commodityName,
          regionLabel: snap.regionLabel,
          grade,
          minPricePerKg,
          maxPricePerKg,
          suggestedPricePerKg,
          updatedAt: state.demoNow,
        };

        const idx = bands.findIndex(b => b.commodityId === snap.commodityId && b.grade === grade);
        if (idx >= 0) bands[idx] = nextBand;
        else bands.push(nextBand);
      }
      appliedCount += 1;
    }

    state.referencePriceBands = bands;
    return { appliedCount, skippedShockCount };
  });
}

export async function syncMarketPricesFromGov(): Promise<T.MarketPriceFeedResponse> {
  try {
    const res = await api.syncMarketPrices();
    if (res && Array.isArray(res.snapshots)) {
      await mutate('DATA_CHANGED', state => {
        state.marketPriceSnapshots = res.snapshots;
        state.autoPricingConfig = res.config;
      });
      let autoAppliedCount = 0;
      if (res.config?.autoApplyEnabled) {
        const applied = await applyMarketPricesToReferenceBands({ onlySafe: true });
        autoAppliedCount = applied.appliedCount;
      }
      return {
        backendConnected: true,
        sourceUrl: res.sourceUrl || GOV_MARKET_PORTAL_URL,
        config: res.config,
        snapshots: res.snapshots,
        fetchStatus: res.fetchStatus,
        liveMatched: res.liveMatched,
        message: res.message,
        autoAppliedCount,
      };
    }
  } catch {
    // Fallback local simulation if backend is not running
  }

  const localRes = await mutate('DATA_CHANGED', state => {
    const { config, snapshots } = getLocalMarketSeed(state);
    const updated: T.MarketPriceSnapshot[] = snapshots.map((row, idx) => {
      const drift = idx === 0 ? 1.12 : idx % 3 === 0 ? 1.04 : idx % 3 === 1 ? 0.97 : 1.02;
      const nextPrice = Math.max(5000, roundTo500(row.marketPriceVnd * drift));
      return {
        ...row,
        previousPriceVnd: row.marketPriceVnd,
        marketPriceVnd: nextPrice,
        changePercent: calcPct(nextPrice, row.marketPriceVnd),
        sourceMode: 'FALLBACK_SEED',
        fetchedAt: new Date().toISOString(),
      };
    });
    const nextConfig: T.AutoPricingConfig = {
      ...config,
      lastSyncedAt: new Date().toISOString(),
    };
    state.marketPriceSnapshots = updated;
    state.autoPricingConfig = nextConfig;
    return { config: nextConfig, snapshots: updated };
  });

  let autoAppliedCount = 0;
  if (localRes.config.autoApplyEnabled) {
    const applied = await applyMarketPricesToReferenceBands({ onlySafe: true });
    autoAppliedCount = applied.appliedCount;
  }

  return {
    backendConnected: false,
    sourceUrl: GOV_MARKET_PORTAL_URL,
    config: localRes.config,
    snapshots: localRes.snapshots,
    fetchStatus: 'LOCAL_FALLBACK',
    autoAppliedCount,
    message:
      'Backend chưa chạy (localhost:3000) nên hệ thống đã đồng bộ bản tin giá dự phòng cục bộ. Bật Backend bằng npm run dev:all để fetch trực tiếp từ server.',
  };
}

export async function importMarketPriceCsv(csvText: string): Promise<T.MarketPriceFeedResponse & { matchedCount: number }> {
  check(csvText.trim().length > 0, 'Nội dung file CSV trống.');

  try {
    const res = await api.importMarketPricesCsv(csvText);
    if (res && Array.isArray(res.snapshots)) {
      await mutate('DATA_CHANGED', state => {
        state.marketPriceSnapshots = res.snapshots;
        state.autoPricingConfig = res.config;
      });
      let autoAppliedCount = 0;
      if (res.config?.autoApplyEnabled && res.matchedCount > 0) {
        const applied = await applyMarketPricesToReferenceBands({ onlySafe: true });
        autoAppliedCount = applied.appliedCount;
      }
      return {
        backendConnected: true,
        sourceUrl: GOV_MARKET_PORTAL_URL,
        config: res.config,
        snapshots: res.snapshots,
        matchedCount: res.matchedCount || 0,
        message: res.message,
        autoAppliedCount,
      };
    }
  } catch {
    // Fallback parse CSV locally in browser
  }

  const parsedResult = await mutate('DATA_CHANGED', state => {
    const { config, snapshots } = getLocalMarketSeed(state);
    const lines = csvText
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(Boolean);

    const nextSnapshots = [...snapshots];
    let matchedCount = 0;

    for (const line of lines) {
      const delimiter = line.includes(';') && !line.includes(',') ? ';' : ',';
      const cells = line.split(delimiter).map(c => c.replace(/^"|"$/g, '').trim());
      if (cells.length < 2) continue;
      const normalized = normalizeVi(cells.join(' '));
      const matchedId = Object.keys(LOCAL_MARKET_KEYWORDS).find(cid =>
        LOCAL_MARKET_KEYWORDS[cid].some(kw => normalized.includes(kw))
      );
      if (!matchedId) continue;

      let price: number | null = null;
      for (let i = 1; i < cells.length; i++) {
        price = parseCsvPrice(cells[i]);
        if (price) break;
      }
      if (!price) continue;

      const idx = nextSnapshots.findIndex(s => s.commodityId === matchedId);
      if (idx >= 0) {
        const prev = nextSnapshots[idx].marketPriceVnd;
        nextSnapshots[idx] = {
          ...nextSnapshots[idx],
          previousPriceVnd: prev,
          marketPriceVnd: price,
          changePercent: calcPct(price, prev),
          sourceMode: 'CSV_IMPORT',
          fetchedAt: new Date().toISOString(),
        };
        matchedCount += 1;
      }
    }

    const nextConfig: T.AutoPricingConfig = {
      ...config,
      lastSyncedAt: new Date().toISOString(),
    };
    state.marketPriceSnapshots = nextSnapshots;
    state.autoPricingConfig = nextConfig;
    return { config: nextConfig, snapshots: nextSnapshots, matchedCount };
  });

  let autoAppliedCount = 0;
  if (parsedResult.config.autoApplyEnabled && parsedResult.matchedCount > 0) {
    const applied = await applyMarketPricesToReferenceBands({ onlySafe: true });
    autoAppliedCount = applied.appliedCount;
  }

  return {
    backendConnected: false,
    sourceUrl: GOV_MARKET_PORTAL_URL,
    config: parsedResult.config,
    snapshots: parsedResult.snapshots,
    matchedCount: parsedResult.matchedCount,
    autoAppliedCount,
    message:
      parsedResult.matchedCount > 0
        ? `Đã nhập ${parsedResult.matchedCount} mặt hàng từ CSV (lưu cục bộ vì Backend đang tắt).`
        : 'Không tìm thấy dòng nông sản khớp trong file CSV.',
  };
}

export function buildSampleMarketCsv(): string {
  return [
    'Mat hang,Gia thi truong (VND/kg),Khu vuc,Nguon',
    'Ca chua Beef,29000,Da Lat / Lam Dong,thitruongnongsan.gov.vn',
    'Mit Thai,19500,Gia Lai / Tay Nguyen,thitruongnongsan.gov.vn',
    'Bo sap 034,45000,Dak Lak / Tay Nguyen,thitruongnongsan.gov.vn',
    'Xa lach thuy canh,22500,Da Lat / Lam Dong,thitruongnongsan.gov.vn',
    'Khoai lang mat,24000,Ta Nung / Lam Dong,thitruongnongsan.gov.vn',
    'Chanh day tim,28000,Dak Doa / Gia Lai,thitruongnongsan.gov.vn',
    'Sau rieng,79000,Chu Se / Gia Lai,thitruongnongsan.gov.vn',
    'Ot chi thien,44000,Dak Doa / Gia Lai,thitruongnongsan.gov.vn',
  ].join('\n');
}
