export type LotGrade = 'GRADE_1' | 'GRADE_2' | 'GRADE_3';

export type PriceApprovalStatus =
  | 'PENDING_CONFIRMATION'      // Chờ xác nhận
  | 'NEED_DISCUSSION'           // Chờ thảo luận
  | 'PRICE_REVISION_REQUESTED'  // Yêu cầu sửa giá
  | 'REVISION_SUBMITTED'        // Chờ xác nhận yêu cầu
  | 'APPROVED'                  // Đã xác nhận
  | 'ACTIVE_SELLING'            // Đang đăng bán
  | 'SOLD_OUT'                  // Đã bán xong
  | 'REJECTED';                 // Bị từ chối

export type PriceBandPosition = 'ABOVE' | 'BELOW' | 'IN_RANGE';

export interface WholesalePriceTier {
  id: string;
  label: string;
  minKg: number;
  maxKg?: number;
  discountLabel: string;
  pricePerKg: number;
}

export interface ReferencePriceBand {
  commodityId: string;
  commodityName: string;
  regionLabel: string;
  grade: LotGrade;
  minPricePerKg: number;
  maxPricePerKg: number;
  suggestedPricePerKg: number;
  updatedAt: string;
}

export interface PriceDiscussionEntry {
  id: string;
  authorRole: 'SUPPLIER' | 'ADMIN';
  authorName: string;
  message: string;
  proposedPricePerKg?: number;
  createdAt: string;
}

export interface SubmitLotPricingInput {
  supplierId: string;
  commodityId: string;
  name: string;
  originLabel: string;
  grade: LotGrade;
  proposedPricePerKg: number;
  referenceMinPrice: number;
  referenceMaxPrice: number;
  totalKg: number;
  ripenessPercent: number;
  wholesaleTiersEnabled: boolean;
  wholesaleTiers: WholesalePriceTier[];
  certifications: string[];
  imageUrl?: string;
  packagingLabel?: string;
  uses?: ('FRESH' | 'JUICE' | 'KITCHEN')[];
  lotDepositRate?: number;
  lotDepositConfirmed?: boolean;
}

export interface SupplierPriceResponseInput {
  supplierId: string;
  productId: string;
  mode: 'DISCUSSION_REPLY' | 'PRICE_REVISION';
  message: string;
  proposedPricePerKg?: number;
  wholesaleTiers?: WholesalePriceTier[];
}

export type AdminPriceDecision =
  | 'APPROVE_AND_LIST'
  | 'APPROVE_ONLY'
  | 'REQUEST_DISCUSSION'
  | 'REQUEST_REVISION'
  | 'REJECT';

export interface AdminPriceReviewInput {
  productId: string;
  decision: AdminPriceDecision;
  note?: string;
  finalPricePerKg?: number;
  suggestedPricePerKg?: number;
}

export interface UpdateReferenceBandInput {
  commodityId: string;
  grade: LotGrade;
  minPricePerKg: number;
  maxPricePerKg: number;
  regionLabel?: string;
}

export type MarketSourceMode = 'LIVE_FETCH' | 'CSV_IMPORT' | 'FALLBACK_SEED';

export interface MarketPriceSnapshot {
  id?: string;
  commodityId: string;
  commodityName: string;
  regionLabel: string;
  marketPriceVnd: number;
  previousPriceVnd: number;
  changePercent: number;
  sourceName: string;
  sourceMode: MarketSourceMode;
  sourceUrl: string;
  fetchedAt: string;
}

export interface AutoPricingConfig {
  id: string;
  bandSpreadPercent: number;
  shockThresholdPercent: number;
  autoApplyEnabled: boolean;
  lastSyncedAt?: string | null;
}

export interface MarketPriceFeedResponse {
  backendConnected: boolean;
  sourceUrl: string;
  config: AutoPricingConfig;
  snapshots: MarketPriceSnapshot[];
  message?: string;
  fetchStatus?: 'LIVE_OK' | 'LIVE_PARTIAL' | 'FALLBACK_CACHE' | 'LOCAL_FALLBACK';
  liveMatched?: number;
  autoAppliedCount?: number;
}

