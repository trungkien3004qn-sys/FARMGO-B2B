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

export function buildDefaultWholesaleTiers(basePrice: number): T.WholesalePriceTier[] {
  const safeBase = Math.max(1000, Math.round(basePrice));
  return [
    {
      id: 'tier-1',
      label: '10 – 29 kg',
      minKg: 10,
      maxKg: 29,
      discountLabel: 'Chuẩn',
      pricePerKg: safeBase,
    },
    {
      id: 'tier-2',
      label: '30 – 50 kg',
      minKg: 30,
      maxKg: 50,
      discountLabel: '-8% sỉ',
      pricePerKg: roundTo500(safeBase * 0.92),
    },
    {
      id: 'tier-3',
      label: 'Trên 50 kg',
      minKg: 51,
      discountLabel: '-16% sỉ lớn',
      pricePerKg: roundTo500(safeBase * 0.84),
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
    const newId = `lot-${nextNum}`;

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
      legacy: false,
    };

    state.products.unshift(listing);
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
    return product;
  });
}

export async function getAllPricingLots(): Promise<(T.ProductListing & { supplierName: string; supplierRegion: string })[]> {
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
