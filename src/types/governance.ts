export type BusinessRole = 'CUSTOMER' | 'SUPPLIER';
export type LayerReviewStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type SurveyMethod = 'FIELD_SURVEY' | 'PHONE_VERIFY';

export interface MapPin {
  lat: number;
  lng: number;
  areaName?: string;
}

export interface SeasonalCropPlan {
  cropId: string;
  cropName: string;
  seasonLabel: string;
  expectedKg: number;
  months: number[];
}

export interface BusinessProfile {
  id: string;
  role: BusinessRole;
  businessName: string;
  phone: string;
  taxCode: string;
  contactName: string;
  address: string;
  capacityKg?: number;
  certificateImage?: string;
  vietGapImage?: string;
  // Lớp 1: Xác minh danh tính & vùng trồng
  cccd?: string;
  mapPin?: MapPin;
  farmAreaHa?: number;
  mainCrops?: string[];
  seasonalPlans?: SeasonalCropPlan[];
  farmPhotos?: string[];
  landUseDocImage?: string;
  surveyMethod?: SurveyMethod;
  surveyDate?: string;
  surveyTimeSlot?: string;
  // Lớp 2: Điều kiện sản xuất an toàn & thẩm định 2 lớp
  safetyCommitmentImage?: string;
  safetyPledgeAccepted?: boolean;
  layer1Status?: LayerReviewStatus;
  layer1Note?: string;
  layer2Status?: LayerReviewStatus;
  layer2Note?: string;
  status: 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED';
  legacy: boolean;
  rejectionReason?: string;
  submittedAt?: string;
  reviewedAt?: string;
}
export interface QualityReview {
  productId: string; supplierId: string; grade: 'A' | 'B'; yieldPercent?: number; brix?: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED'; revision: number; note?: string; submittedAt: string; reviewedAt?: string;
}
export interface ClaimLine { productId: string; quantityKg: number; }
export interface Claim {
  id: string; orderId: string; customerId: string; supplierId: string; lines: ClaimLine[]; reason: string; images: string[];
  status: 'OPEN' | 'RESPONDED' | 'APPROVED' | 'REJECTED'; submittedAt: string;
  response?: string; approvedLines?: ClaimLine[]; refundVnd?: number; decisionNote?: string; decidedAt?: string;
}
