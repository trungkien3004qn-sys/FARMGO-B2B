export type Role = 'SUPPLIER' | 'CUSTOMER' | 'ADMIN';

export type OrderStatus =
  | 'PLACED'
  | 'AGGREGATED'
  | 'SUPPLIER_CONFIRMED'
  | 'AT_HUB'
  | 'DISPATCHED'
  | 'DELIVERED'
  | 'CANCELLED';

export type PaymentStatus = 'UNPAID' | 'PAID';

export type ShipmentStatus =
  | 'PENDING'
  | 'ASSIGNED'
  | 'IN_TRANSIT'
  | 'DELIVERED';

export interface DemoSession {
  role: Role;
  activeSupplierId?: string;
  activeCustomerId?: string;
}

export type DemoEventType =
  | 'DATA_CHANGED'
  | 'SESSION_CHANGED'
  | 'RESET';

export interface DemoDataEvent {
  type: DemoEventType;
}

export type ServiceErrorCode =
  | 'INSUFFICIENT_STOCK'
  | 'INVALID_STATUS_TRANSITION'
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND';

export interface ServiceError extends Error {
  code: ServiceErrorCode;
  message: string;
  details?: Record<string, unknown>;
}

export interface Supplier {
  id: string;
  name: string;
  phone: string;
  gardenAddress: string;
  taxCode?: string;
  regionLabel?: string;
}

export interface Customer {
  id: string;
  businessName: string;
  phone: string;
  taxCode?: string;
  deliveryAddressIds: string[];
}

export interface DeliveryAddress {
  id: string;
  customerId: string;
  label: string;
  address: string;
  deliveryZone: string;
}

export type ProductCategory = 'VEGETABLES' | 'FRESH_FRUIT';
export type ProductUse = 'JUICE' | 'SMOOTHIE' | 'KITCHEN' | 'FRESH';
export interface Commodity { id: string; name: string; category: ProductCategory; }
export interface SupplierPublicProfile {
  id: string;
  name: string;
  regionLabel?: string;
  publicAddress?: string;
  description?: string;
  certifications?: string[];
}
export interface ProductListing {
  legacy?: boolean;
  id: string;
  supplierId: string;
  commodityId?: string;
  name: string;
  variety?: string;
  unit: 'kg';
  availableKg: number;
  publicPricePerKg: number;
  imageUrl?: string;
  uses: ProductUse[];
  originLabel?: string;
  packagingLabel?: string;
  active: boolean;
  moderationStatus?: 'APPROVED' | 'WARNING' | 'PENDING_MODERATION';
  moderationNote?: string;
  seasonMonths?: number[];
  // Lot pricing & Admin price-approval workflow
  lotCode?: string;
  grade?: LotGrade;
  ripenessPercent?: number;
  certifications?: string[];
  totalKg?: number;
  soldKg?: number;
  referenceMinPrice?: number;
  referenceMaxPrice?: number;
  proposedPricePerKg?: number;
  wholesaleTiersEnabled?: boolean;
  wholesaleTiers?: WholesalePriceTier[];
  priceApprovalStatus?: PriceApprovalStatus;
  adminPriceNote?: string;
  adminSuggestedPrice?: number;
  priceDiscussion?: PriceDiscussionEntry[];
  priceSubmittedAt?: string;
  priceReviewedAt?: string;
  // Seller lot deposit commitment
  lotDepositVnd?: number;
  lotDepositRate?: number;
  lotDepositStatus?: 'COMMITTED' | 'HELD' | 'RELEASED';
}
export interface CustomerProduct extends ProductListing {
  qc?: QualityReview;
  commodityId: string;
  category: ProductCategory;
  supplier: SupplierPublicProfile;
}

export interface OrderItem {
  qcSnapshot?: QualityReview;
  productId: string;
  productName: string;
  supplierId?: string;
  supplierName?: string;
  quantityKg: number;
  unitPriceVnd: number;
  lineTotalVnd: number;
}

export interface Order {
  greenVoucherId?: string;
  shippingVoucherId?: string;
  orderVoucherId?: string;
  shippingDiscountVnd?: number;
  orderDiscountVnd?: number;
  buyerTaxCode?: string;
  checkoutOptions?: CheckoutOptions;
  insuranceFeeVnd?: number;
  deliveryDate?: string;
  deliverySlot?: DeliverySlot;
  paymentRequestKey?: string;
  deliveredAt?: string;
  id: string;
  customerId: string;
  deliveryAddressId: string;
  items: OrderItem[];
  subtotalVnd: number;
  shippingFeeVnd: number;
  totalVnd: number;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  placedAt: string;
  cancelReason?: string;
  cancelledAt?: string;
  cancelledBy?: 'SUPPLIER' | 'ADMIN' | 'SYSTEM';
}

export interface CheckoutQuote {
  greenVoucherId?: string;
  shippingVoucherId?: string;
  orderVoucherId?: string;
  shippingDiscountVnd?: number;
  orderDiscountVnd?: number;
  buyerTaxCode?: string;
  checkoutOptions?: CheckoutOptions;
  insuranceFeeVnd?: number;
  items: OrderItem[];
  subtotalVnd: number;
  shippingFeeVnd: number;
  totalVnd: number;
}

export interface DemandLine {
  productId: string;
  productName: string;
  supplierId: string;
  quantityKg: number;
  orderIds: string[];
}

export interface SupplierConfirmation {
  supplierId: string;
  orderIds: string[];
  confirmedAt: string;
  vehiclePlate?: string;
  estimatedArrivalAt?: string;
}

export interface Shipment {
  deliveryDate?: string;
  deliverySlot?: DeliverySlot;
  id: string;
  orderIds: string[];
  routeLabel: string;
  driverName?: string;
  driverPhone?: string;
  vehiclePlate?: string;
  status: ShipmentStatus;
  trackingLabel?: string;
}

export interface CheckoutOptions {
  orderMode: 'SINGLE' | 'GROUP';
  carrier: 'GHN' | 'GHTK' | 'TRUCK';
  paymentMethod: 'BANK' | 'COD' | 'MOMO' | 'ZALOPAY' | 'FARMGOPAY';
  insurance: boolean;
}

export interface NewOrderInput {
  greenVoucherId?: string;
  shippingVoucherId?: string;
  orderVoucherId?: string;
  buyerTaxCode?: string;
  checkoutOptions?: CheckoutOptions;
  deliveryDate?: string;
  deliverySlot?: DeliverySlot;
  requestKey?: string;
  customerId: string;
  deliveryAddressId: string;
  items: {
    productId: string;
    quantityKg: number;
  }[];
}

export interface NewProductInput {
  supplierId: string;
  commodityId?: string;
  name: string;
  category?: 'FRESH_FRUIT' | 'VEGETABLES' | 'SPICES';
  variety?: string;
  availableKg: number;
  publicPricePerKg: number;
  imageUrl?: string;
  uses?: ProductUse[];
  originLabel?: string;
  packagingLabel?: string;
  active?: boolean;
  seasonMonths?: number[];
}
export interface UpdateProductInput {
  supplierId: string;
  productId: string;
  changes: Partial<Pick<ProductListing, 'commodityId' | 'name' | 'variety' | 'availableKg' |
    'publicPricePerKg' | 'imageUrl' | 'uses' | 'originLabel' | 'packagingLabel' | 'active' | 'seasonMonths'>>;
}

export type {
  BusinessRole,
  LayerReviewStatus,
  SurveyMethod,
  MapPin,
  SeasonalCropPlan,
  BusinessProfile,
  QualityReview,
  ClaimLine,
  Claim,
} from './governance';
import type { QualityReview } from './governance';
export type { DeliverySlot, EscrowAllocation, LedgerEntry, Withdrawal, FinanceSnapshot } from './finance';
import type { DeliverySlot } from './finance';
export type {
  LotGrade,
  PriceApprovalStatus,
  PriceBandPosition,
  WholesalePriceTier,
  ReferencePriceBand,
  PriceDiscussionEntry,
  SubmitLotPricingInput,
  SupplierPriceResponseInput,
  AdminPriceDecision,
  AdminPriceReviewInput,
  UpdateReferenceBandInput,
  MarketSourceMode,
  MarketPriceSnapshot,
  AutoPricingConfig,
  MarketPriceFeedResponse,
} from './pricing';
import type {
  LotGrade,
  PriceApprovalStatus,
  WholesalePriceTier,
  PriceDiscussionEntry,
} from './pricing';
