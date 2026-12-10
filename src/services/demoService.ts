import { schedule, requestKey, requestFingerprint, holdOrder } from './financeService';
export * from './financeService';
import { reconcileSupplierYieldAfterOrder, validateSupplierListingGate, visible } from './governanceService';
export * from './governanceService';
export * from './pricingService';
import { syncAllPricingLotsFromBackend } from './pricingService';
import type * as T from '../types/index';
import { createSeed, shippingFees, type DemoState } from '../mocks/seed';
import { mutate, readState, subscribe } from '../store/demoStore';
import { updateGreenCheckout } from './greenService';
import { api, getStoredUser } from './apiClient';
import { CANONICAL_ACCOUNTS } from '../constants/canonicalAccounts';
import { distributeEscrowSettlement, refundBuyerWallet } from './walletService';
import { markJourneyCancelled } from './orderJourneyService';
import {
  hydrateSharedStateFromBackend,
  pushAddressToBackend,
  pushConfirmationToBackend,
  pushShipmentToBackend,
} from './syncClient';

function fail(code: T.ServiceErrorCode, message: string, details?: Record<string, unknown>): never {
  throw Object.assign(new Error(message), { code, details });
}
export function isServiceError(error: unknown): error is T.ServiceError {
  return error instanceof Error && 'code' in error &&
    ['INSUFFICIENT_STOCK', 'INVALID_STATUS_TRANSITION', 'VALIDATION_ERROR', 'NOT_FOUND'].includes(String(error.code));
}
function requireValue(condition: unknown, message: string, field?: string): asserts condition {
  if (!condition) fail('VALIDATION_ERROR', message, field ? { field } : undefined);
}
function find<T extends { id: string }>(items: T[], id: string): T {
  const item = items.find(value => value.id === id);
  if (!item) fail('NOT_FOUND', 'Không tìm thấy dữ liệu yêu cầu.', { entityId: id });
  return item;
}
function integer(value: number, field: string, min = 0) {
  requireValue(Number.isSafeInteger(value) && value >= min, `${field} phải là số nguyên từ ${min}.`, field);
}
function text(value: string, field: string): string {
  requireValue(typeof value === 'string' && value.trim().length > 0, `Vui lòng nhập ${field}.`, field);
  return value.trim();
}
function publicProfile(supplier: { id: string; name: string; regionLabel?: string }): T.SupplierPublicProfile {
  return { id: supplier.id, name: supplier.name, regionLabel: supplier.regionLabel || 'Lâm Đồng' };
}
function publicProduct(product: T.ProductListing, state: DemoState): T.CustomerProduct {
  const commodity = state.commodities.find(c => c.id === product.commodityId) || {
    id: product.commodityId || product.id,
    name: product.name,
    category: 'FRESH_FRUIT' as const,
  };
  const supplier = state.suppliers.find(s => s.id === product.supplierId) || {
    id: product.supplierId || 'supplier-1',
    name: product.originLabel || 'Nhà vườn liên kết FARMGO',
    regionLabel: product.originLabel || 'Lâm Đồng',
  };
  return {
    ...product,
    qc: state.qualityReviews.find(q => q.productId === product.id),
    commodityId: commodity.id,
    category: commodity.category,
    supplier: publicProfile(supplier),
  };
}
function validatePhoto(value: unknown) {
  requireValue(typeof value === 'string' && value.length <= 450000 &&
    (value === '' || /^https?:\/\/[^\s]+$/i.test(value) || /^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(value)), 'Ảnh không hợp lệ.', 'imageUrl');
}
function validateUses(value: unknown): asserts value is T.ProductUse[] {
  requireValue(Array.isArray(value) && new Set(value).size === value.length && value.every(use => ['JUICE', 'SMOOTHIE', 'KITCHEN', 'FRESH'].includes(use)), 'Công dụng không hợp lệ.', 'uses');
}
function validateListing(product: T.ProductListing) {
  integer(product.availableKg, 'Tồn kho'); integer(product.publicPricePerKg, 'Giá công khai');
  product.name = text(product.name, 'Tên sản phẩm'); validateUses(product.uses);
  if (product.imageUrl !== undefined) validatePhoto(product.imageUrl);
  for (const key of ['variety', 'originLabel', 'packagingLabel'] as const) if (product[key] !== undefined) requireValue(typeof product[key] === 'string', 'Mô tả không hợp lệ.', key);
  requireValue(typeof product.active === 'boolean', 'Trạng thái không hợp lệ.', 'active');
}
export interface BuyerCheckoutVoucher {
  id: string;
  code: string;
  type: 'SHIPPING' | 'ORDER';
  title: string;
  description: string;
  minSubtotalVnd: number;
  discountVnd?: number;
  discountPercent?: number;
  maxDiscountVnd?: number;
  badge: string;
}

export const BUYER_CHECKOUT_VOUCHERS: BuyerCheckoutVoucher[] = [
  {
    id: 'FREESHIP_35K',
    code: 'FREESHIP35',
    type: 'SHIPPING',
    title: 'Miễn phí vận chuyển tối đa 35.000đ',
    description: 'Áp dụng cho đơn nông sản từ 300.000đ',
    minSubtotalVnd: 300000,
    discountVnd: 35000,
    badge: 'FREE SHIP',
  },
  {
    id: 'FREESHIP_20K',
    code: 'SHIP20K',
    type: 'SHIPPING',
    title: 'Giảm 20.000đ phí vận chuyển',
    description: 'Áp dụng mọi đơn sỉ F&B, không giới hạn giá trị',
    minSubtotalVnd: 0,
    discountVnd: 20000,
    badge: 'FREE SHIP',
  },
  {
    id: 'FNB_50K',
    code: 'FARMGO50K',
    type: 'ORDER',
    title: 'Giảm 50.000đ cho đơn sỉ F&B',
    description: 'Đơn tối thiểu 1.000.000đ',
    minSubtotalVnd: 1000000,
    discountVnd: 50000,
    badge: 'GIẢM 50K',
  },
  {
    id: 'FNB_30K',
    code: 'FARMGO30K',
    type: 'ORDER',
    title: 'Giảm 30.000đ cho đơn từ 500.000đ',
    description: 'Áp dụng cho mọi đơn nông sản sỉ từ 500.000đ',
    minSubtotalVnd: 500000,
    discountVnd: 30000,
    badge: 'GIẢM 30K',
  },
];

function computeVoucherDiscount(voucher: BuyerCheckoutVoucher, baseAmountVnd: number, subtotalVnd: number): number {
  if (subtotalVnd < voucher.minSubtotalVnd) return 0;
  if (voucher.discountPercent) {
    const raw = Math.round((baseAmountVnd * voucher.discountPercent) / 100);
    return Math.min(raw, voucher.maxDiscountVnd ?? raw, baseAmountVnd);
  }
  return Math.min(voucher.discountVnd ?? 0, baseAmountVnd);
}

function quote(state: DemoState, input: T.NewOrderInput): T.CheckoutQuote {
  schedule(state, input);
  let customer = state.customers.find(c => c.id === input.customerId);
  if (!customer) {
    customer = {
      id: input.customerId,
      businessName: 'Doanh nghiệp ' + input.customerId,
      phone: '',
      taxCode: '',
      deliveryAddressIds: [input.deliveryAddressId],
    };
    state.customers.push(customer);
  }
  let address = state.addresses.find(a => a.id === input.deliveryAddressId);
  if (!address) {
    const activeBuyer = getStoredUser()?.role === 'BUYER' ? getStoredUser() : null;
    address = {
      id: input.deliveryAddressId,
      customerId: input.customerId,
      label: activeBuyer?.name || customer.businessName || CANONICAL_ACCOUNTS.BUYER.name,
      address: activeBuyer?.address || CANONICAL_ACCOUNTS.BUYER.address,
      deliveryZone: CANONICAL_ACCOUNTS.BUYER.deliveryZone,
    };
    state.addresses.push(address);
  }
  requireValue(Array.isArray(input.items) && input.items.length > 0, 'Giỏ hàng đang trống.', 'items');
  const quantities = new Map<string, number>();
  for (const item of input.items) {
    integer(item.quantityKg, 'Số kg', 1);
    const quantity = (quantities.get(item.productId) ?? 0) + item.quantityKg;
    integer(quantity, 'Số kg', 1);
    quantities.set(item.productId, quantity);
  }
  const items = [...quantities].map(([productId, quantityKg]) => {
    let product = state.products.find(p => p.id === productId);
    if (!product) {
      const fallback: T.ProductListing = {
        id: productId,
        commodityId: productId,
        supplierId: 'supplier-1',
        name: 'Nông sản VietGAP',
        availableKg: 1000,
        publicPricePerKg: 35000,
        unit: 'kg',
        active: true,
        legacy: true,
        uses: ['FRESH'],
      };
      state.products.push(fallback);
      product = fallback;
    }
    const currentProduct: T.ProductListing = product!;
    if (quantityKg > currentProduct.availableKg) fail('INSUFFICIENT_STOCK', 'Số lượng đặt vượt tồn kho khả dụng.', { productId, requestedKg: quantityKg, availableKg: currentProduct.availableKg });
    const baseUnitPriceVnd = currentProduct.publicPricePerKg || 35000;
    const wholesaleDiscountPct = quantityKg >= 10 ? Math.min(15, 1 + Math.floor((quantityKg - 10) / 5)) : 0;
    const unitPriceVnd = wholesaleDiscountPct > 0 ? Math.round(baseUnitPriceVnd * (1 - wholesaleDiscountPct / 100)) : baseUnitPriceVnd;
    const lineTotalVnd = quantityKg * unitPriceVnd;
    integer(lineTotalVnd, 'Tiền hàng');
    const supplierObj = state.suppliers.find(s => s.id === currentProduct.supplierId) || { id: currentProduct.supplierId, name: currentProduct.originLabel || 'Nhà vườn liên kết FARMGO' };
    return { qcSnapshot: state.qualityReviews.find(q => q.productId === productId && q.status === 'APPROVED'), productId, productName: currentProduct.name, supplierId: currentProduct.supplierId, supplierName: supplierObj.name, quantityKg, unitPriceVnd, lineTotalVnd };
  });
  let shippingFeeVnd = shippingFees[address.id] ?? (address.deliveryZone === 'DEMO_30000' ? 30000 : 30000);
  const subtotalVnd = items.reduce((sum, item) => sum + item.lineTotalVnd, 0);
  const options = input.checkoutOptions;
  if (options !== undefined) {
    requireValue(options !== null && ['SINGLE', 'GROUP'].includes(options.orderMode) && ['GHN', 'GHTK', 'TRUCK'].includes(options.carrier) && ['BANK', 'COD', 'MOMO', 'ZALOPAY', 'FARMGOPAY'].includes(options.paymentMethod) && typeof options.insurance === 'boolean', 'Lựa chọn thanh toán demo không hợp lệ.');
    // Giao thường / Ghép chuyến: 20.000đ | Giao hỏa tốc (SINGLE): cao hơn 25.000đ (= 45.000đ) và giao nhanh 2–3 giờ
    shippingFeeVnd = options.orderMode === 'GROUP' ? 20000 : 45000;
  }
  const insuranceFeeVnd = options?.insurance ? Math.round(subtotalVnd * 0.005) : 0;
  let shippingDiscountVnd = 0;
  let appliedShippingVoucherId: string | undefined;
  if (input.greenVoucherId) {
    const voucher = state.greenVouchers?.find(row => row.id === input.greenVoucherId && row.customerId === input.customerId && !row.usedOrderId);
    requireValue(state.session.role === 'CUSTOMER' && state.session.activeCustomerId === input.customerId && voucher, 'Voucher đã dùng hoặc không thuộc tài khoản.', 'greenVoucherId');
    shippingDiscountVnd = Math.min(voucher.valueVnd, shippingFeeVnd);
  } else if (input.shippingVoucherId) {
    const shipVoucher = BUYER_CHECKOUT_VOUCHERS.find(v => v.id === input.shippingVoucherId && v.type === 'SHIPPING');
    if (shipVoucher) {
      shippingDiscountVnd = computeVoucherDiscount(shipVoucher, shippingFeeVnd, subtotalVnd);
      if (shippingDiscountVnd > 0) appliedShippingVoucherId = shipVoucher.id;
    }
  }
  let orderDiscountVnd = 0;
  let appliedOrderVoucherId: string | undefined;
  if (input.orderVoucherId) {
    const orderVoucher = BUYER_CHECKOUT_VOUCHERS.find(v => v.id === input.orderVoucherId && v.type === 'ORDER');
    if (orderVoucher) {
      orderDiscountVnd = computeVoucherDiscount(orderVoucher, subtotalVnd, subtotalVnd);
      if (orderDiscountVnd > 0) appliedOrderVoucherId = orderVoucher.id;
    }
  }
  const totalVnd = Math.max(0, subtotalVnd + shippingFeeVnd + insuranceFeeVnd - shippingDiscountVnd - orderDiscountVnd);
  integer(totalVnd, 'Tổng tiền');
  return {
    items,
    subtotalVnd,
    shippingFeeVnd,
    totalVnd,
    ...(options ? { checkoutOptions: { ...options }, insuranceFeeVnd } : {}),
    ...(input.greenVoucherId ? { greenVoucherId: input.greenVoucherId } : {}),
    ...(appliedShippingVoucherId ? { shippingVoucherId: appliedShippingVoucherId } : {}),
    ...(appliedOrderVoucherId ? { orderVoucherId: appliedOrderVoucherId } : {}),
    ...(shippingDiscountVnd > 0 ? { shippingDiscountVnd } : {}),
    ...(orderDiscountVnd > 0 ? { orderDiscountVnd } : {}),
    ...(input.buyerTaxCode?.trim() ? { buyerTaxCode: input.buyerTaxCode.trim() } : {}),
  };
}
function demand(state: DemoState): T.DemandLine[] {
  const lines = new Map<string, T.DemandLine>();
  for (const order of state.orders.filter(order => ['PLACED', 'AGGREGATED', 'SUPPLIER_CONFIRMED', 'AT_HUB', 'DISPATCHED'].includes(order.status))) {
    for (const item of order.items) {
      const product = state.products.find(p => p.id === item.productId) || { id: item.productId, name: item.productName, supplierId: item.supplierId || 'supplier-1' };
      const supplierId = product.supplierId || item.supplierId || 'supplier-1';
      const existing = lines.get(product.id);
      const line: T.DemandLine = existing || {
        productId: product.id,
        productName: product.name,
        supplierId,
        quantityKg: 0,
        orderIds: [] as string[],
      };
      line.quantityKg += item.quantityKg;
      if (!line.orderIds.includes(order.id)) line.orderIds.push(order.id);
      lines.set(product.id, line);
    }
  }
  return [...lines.values()];
}
function invalidTransition(id: string, current: string, next: string): never {
  return fail('INVALID_STATUS_TRANSITION', 'Không thể chuyển trạng thái hoặc chưa đủ điều kiện.', { entityId: id, currentStatus: current, requestedStatus: next });
}

export const subscribeDemoData = subscribe;
export async function getDemoSession(): Promise<T.DemoSession> { return readState().session; }
export async function getDemoRole(): Promise<T.Role> { return readState().session.role; }
export async function getSuppliers(): Promise<T.Supplier[]> { return readState().suppliers; }
export async function getCustomers(): Promise<T.Customer[]> { return readState().customers; }
export async function setDemoSession(session: Partial<T.DemoSession>): Promise<void> {
  mutate('SESSION_CHANGED', state => {
    if ('role' in session) requireValue(['SUPPLIER', 'CUSTOMER', 'ADMIN'].includes(session.role!), 'Vai trò không hợp lệ.', 'role');
    if ('activeSupplierId' in session && session.activeSupplierId) {
      requireValue(typeof session.activeSupplierId === 'string', 'Nhà vườn không hợp lệ.');
      const exists = state.suppliers.some(s => s.id === session.activeSupplierId);
      if (!exists) {
        state.suppliers.push({
          id: session.activeSupplierId,
          name: 'Nhà vườn ' + session.activeSupplierId,
          regionLabel: 'Lâm Đồng',
          gardenAddress: 'Việt Nam',
          phone: '',
          taxCode: '',
        });
      }
    }
    if ('activeCustomerId' in session && session.activeCustomerId) {
      requireValue(typeof session.activeCustomerId === 'string', 'Khách hàng không hợp lệ.');
      const exists = state.customers.some(c => c.id === session.activeCustomerId);
      if (!exists) {
        state.customers.push({
          id: session.activeCustomerId,
          businessName: 'Doanh nghiệp ' + session.activeCustomerId,
          phone: '',
          taxCode: '',
          deliveryAddressIds: ['address-1'],
        });
      }
    }
    state.session = { role: session.role ?? state.session.role, activeSupplierId: session.activeSupplierId ?? state.session.activeSupplierId, activeCustomerId: session.activeCustomerId ?? state.session.activeCustomerId };
  });
}
export async function setDemoRole(role: T.Role): Promise<void> { await setDemoSession({ role }); }
export async function resetDemoData(): Promise<void> { mutate('RESET', state => { Object.assign(state, createSeed()); }); }
export async function getSupplierListings(supplierId: string): Promise<T.ProductListing[]> {
  await syncAllPricingLotsFromBackend();
  const state = readState();
  const exists = state.suppliers.some(s => s.id === supplierId);
  if (!exists) {
    state.suppliers.push({
      id: supplierId,
      name: 'Nhà vườn ' + supplierId,
      regionLabel: 'Lâm Đồng',
      gardenAddress: 'Việt Nam',
      phone: '',
      taxCode: '',
    });
  }
  return state.products.filter(product => product.supplierId === supplierId);
}
export async function getCommodities(): Promise<T.Commodity[]> { return readState().commodities; }
const sampleStoreInfo: Partial<Record<string, { publicAddress: string; description: string }>> = {
  'supplier-1': { publicAddress: 'Lâm Đồng', description: 'Nhà vườn cung ứng bơ theo mùa và rau củ cho các quán F&B.' },
  'supplier-2': { publicAddress: 'Tiền Giang', description: 'Hợp tác xã cung ứng trái cây miền Tây theo mùa cho các quán F&B.' },
};
export async function getSupplierPublicProfiles(): Promise<T.SupplierPublicProfile[]> {
  const state = readState();
  return state.suppliers.map(supplier => {
    const profile = state.profiles.find(row => row.id === supplier.id && row.role === 'SUPPLIER' && row.status === 'APPROVED');
    const sample = sampleStoreInfo[supplier.id];
    return {
      ...publicProfile(supplier),
      ...(sample?.publicAddress === supplier.regionLabel ? sample : sample ? { description: sample.description } : {}),
      certifications: [...(profile?.certificateImage ? ['VSATTP'] : []), ...(profile?.vietGapImage ? ['VietGAP'] : [])],
    };
  });
}
export async function createProduct(input: T.NewProductInput): Promise<T.ProductListing> {
  const preState = readState();
  const gate = validateSupplierListingGate(preState, input.supplierId, {
    commodityId: input.commodityId,
    availableKg: input.availableKg,
    active: input.active !== false,
    seasonMonths: input.seasonMonths,
  });

  const nextProdId = `product-${Date.now().toString().slice(-6)}`;
  const categoryEnum = input.category === 'VEGETABLES' ? 'RAU_CU' : 'TRAI_CAY';
  
  const finalActive = gate.moderationStatus === 'PENDING_MODERATION' ? false : input.active !== false;

  // Tự động đồng bộ lên Supabase PostgreSQL
  void api.createProduct({
    id: nextProdId,
    name: input.name,
    category: categoryEnum,
    unit: 'kg',
    priceVnd: input.publicPricePerKg,
    stockKg: input.availableKg,
    origin: input.originLabel || 'Gia Lai',
    imageUrl: input.imageUrl,
    supplierId: input.supplierId,
    isActive: finalActive,
  }).catch(err => console.warn('Product Supabase sync warning:', err));

  return mutate('DATA_CHANGED', state => {
    const liveGate = validateSupplierListingGate(state, input.supplierId, {
      commodityId: input.commodityId,
      availableKg: input.availableKg,
      active: input.active !== false,
      seasonMonths: input.seasonMonths,
    });
    let commodity = state.commodities.find(c => c.id === input.commodityId);
    if (!commodity) {
      commodity = {
        id: `comm-${Date.now().toString().slice(-5)}`,
        name: input.name,
        category: input.category === 'VEGETABLES' ? 'VEGETABLES' : 'FRESH_FRUIT',
      };
      state.commodities.push(commodity);
    }
    const product: T.ProductListing = {
      id: nextProdId,
      supplierId: input.supplierId,
      commodityId: commodity.id,
      name: input.name,
      variety: input.variety || 'Thu hoạch chuẩn sạch',
      unit: 'kg',
      availableKg: input.availableKg,
      publicPricePerKg: input.publicPricePerKg,
      imageUrl: input.imageUrl,
      uses: input.uses?.length ? input.uses : ['FRESH', 'JUICE'],
      originLabel: input.originLabel || 'Gia Lai',
      packagingLabel: input.packagingLabel || 'Thùng tiêu chuẩn',
      active: liveGate.moderationStatus === 'PENDING_MODERATION' ? false : input.active !== false,
      moderationStatus: liveGate.moderationStatus,
      moderationNote: liveGate.moderationNote,
      seasonMonths: input.seasonMonths,
      legacy: false,
    };
    validateListing(product);
    state.products.unshift(product);
    return product;
  });
}

export async function updateProduct(input: T.UpdateProductInput): Promise<T.ProductListing> {
  return mutate('DATA_CHANGED', state => {
    const product = state.products.find(p => p.id === input.productId);
    if (product) {
      const nextActive = input.changes.active !== undefined ? input.changes.active : product.active;
      const nextKg = input.changes.availableKg !== undefined ? input.changes.availableKg : product.availableKg;
      const gate = validateSupplierListingGate(state, input.supplierId || product.supplierId, {
        productId: product.id,
        commodityId: input.changes.commodityId || product.commodityId,
        availableKg: nextKg,
        active: nextActive,
        seasonMonths: input.changes.seasonMonths || product.seasonMonths,
      });
      Object.assign(product, input.changes, {
        active: gate.moderationStatus === 'PENDING_MODERATION' ? false : nextActive,
        moderationStatus: gate.moderationStatus,
        moderationNote: gate.moderationNote,
      });
      void api.updateProduct(input.productId, {
        name: product.name,
        priceVnd: product.publicPricePerKg,
        stockKg: product.availableKg,
        origin: product.originLabel,
        imageUrl: product.imageUrl,
        isActive: product.active,
      }).catch(() => {});
    }
    return product || state.products[0];
  });
}

export async function deleteProduct(productId: string): Promise<void> {
  void api.deleteProduct(productId).catch(() => {});
  return mutate('DATA_CHANGED', state => {
    state.products = state.products.filter(p => p.id !== productId);
  });
}

const REMOVED_NON_PRODUCE_IDS = new Set([
  'bap-ngo-gia-lai',
  'hanh-toi-gia-lai',
  'dau-co-ve-dau-do-gia-lai',
  'dau-phung-lac-gia-lai',
  'ot-gia-lai',
]);

export async function getCustomerCatalog(): Promise<T.CustomerProduct[]> {
  const state = readState();
  const localMap = new Map<string, T.CustomerProduct>();
  
  // 1. Lấy từ Local State
  for (const p of state.products.filter(product => visible(state, product))) {
    localMap.set(p.id, publicProduct(p, state));
  }

  // 2. Đồng bộ kết hợp với Supabase PostgreSQL
  try {
    const backendProducts = await api.getProducts();
    if (backendProducts && backendProducts.length > 0) {
      for (const bp of backendProducts) {
        if (REMOVED_NON_PRODUCE_IDS.has(bp.id)) {
          localMap.delete(bp.id);
          continue;
        }
        if (!bp.isActive) {
          localMap.delete(bp.id);
          continue;
        }
        const local = state.products.find(p => p.id === bp.id);
        const commodity = state.commodities.find(c => c.id === (local?.commodityId || bp.id)) || {
          id: bp.id,
          name: bp.name,
          category: bp.category === 'RAU_CU' ? 'VEGETABLES' : 'FRESH_FRUIT',
        };
        const normalizedSupplierId =
          bp.supplierId === 'supplier-2' || bp.supplierId === 'supplier-3' ? 'supplier-1' : bp.supplierId;
        const supplier = state.suppliers.find(s => s.id === normalizedSupplierId) || {
          id: normalizedSupplierId,
          name: bp.origin || 'Nhà vườn đối tác',
          regionLabel: bp.origin,
        };
        localMap.set(bp.id, {
          id: bp.id,
          commodityId: commodity.id,
          supplierId: normalizedSupplierId,
          name: bp.name,
          unit: 'kg',
          availableKg: bp.stockKg,
          publicPricePerKg: bp.priceVnd,
          uses: local?.uses || ['FRESH', 'JUICE'],
          originLabel: bp.origin,
          packagingLabel: local?.packagingLabel || 'Thùng tiêu chuẩn',
          active: bp.isActive,
          imageUrl: bp.imageUrl || local?.imageUrl,
          variety: local?.variety || 'Tươi ngon tuyển chọn',
          category: bp.category === 'RAU_CU' ? 'VEGETABLES' : 'FRESH_FRUIT',
          supplier: { id: supplier.id, name: supplier.name, regionLabel: supplier.regionLabel },
          qc: state.qualityReviews.find(q => q.productId === bp.id),
        });
      }
    }
  } catch {}

  return Array.from(localMap.values());
}
export async function getCustomerProduct(productId: string): Promise<T.CustomerProduct> {
  try {
    const bp = await api.getProduct(productId);
    if (bp) {
      const state = readState();
      const local = state.products.find(p => p.id === bp.id);
      const commodity = state.commodities.find(c => c.id === (local?.commodityId || bp.id)) || {
        id: bp.id,
        name: bp.name,
        category: bp.category as any,
      };
      const supplier = state.suppliers.find(s => s.id === bp.supplierId) || {
        id: bp.supplierId,
        name: bp.origin || 'Nhà vườn đối tác',
        regionLabel: bp.origin,
      };
      return {
        id: bp.id,
        commodityId: commodity.id,
        supplierId: bp.supplierId,
        name: bp.name,
        unit: 'kg' as const,
        availableKg: bp.stockKg,
        publicPricePerKg: bp.priceVnd,
        uses: local?.uses || ['FRESH', 'JUICE'],
        originLabel: bp.origin,
        packagingLabel: local?.packagingLabel || 'Thùng tiêu chuẩn',
        active: bp.isActive,
        imageUrl: bp.imageUrl || local?.imageUrl,
        variety: local?.variety,
        category: bp.category as any,
        supplier: { id: supplier.id, name: supplier.name, regionLabel: supplier.regionLabel },
        qc: state.qualityReviews.find(q => q.productId === bp.id),
      };
    }
  } catch {
    // fallback
  }
  const state = readState();
  const product = state.products.find(item => item.id === productId && visible(state, item));
  if (!product) fail('NOT_FOUND', 'Sản phẩm không còn mở bán.');
  return publicProduct(product, state);
}
export async function getDeliveryAddresses(customerId: string): Promise<T.DeliveryAddress[]> {
  await hydrateSharedStateFromBackend();
  const state = readState();
  const stored = getStoredUser();
  const activeBuyer = stored?.role === 'BUYER' ? stored : null;
  const profile = state.profiles.find(p => p.id === customerId || p.role === 'CUSTOMER');
  const canonicalName =
    activeBuyer?.name ||
    profile?.businessName ||
    CANONICAL_ACCOUNTS.BUYER.name;
  const canonicalAddress =
    (activeBuyer?.address && !activeBuyer.address.includes('Cao Thắng') && !activeBuyer.address.includes('Nguyễn Tất Thành')
      ? activeBuyer.address
      : '') ||
    (profile?.address && !profile.address.includes('Cao Thắng') && !profile.address.includes('Nguyễn Tất Thành')
      ? profile.address
      : '') ||
    CANONICAL_ACCOUNTS.BUYER.address;

  let cust = state.customers.find(c => c.id === customerId);
  if (!cust) {
    cust = {
      id: customerId,
      businessName: canonicalName,
      phone: activeBuyer?.phone || CANONICAL_ACCOUNTS.BUYER.phone,
      taxCode: activeBuyer?.taxCode || CANONICAL_ACCOUNTS.BUYER.taxCode,
      deliveryAddressIds: [`addr-${customerId}`],
    };
    state.customers.push(cust);
  } else {
    cust.businessName = canonicalName;
  }

  const existing = state.addresses.find(address => address.customerId === customerId);
  const singleAddr: T.DeliveryAddress = {
    id: existing?.id || `addr-${customerId}`,
    customerId,
    label: canonicalName,
    address: canonicalAddress,
    deliveryZone: CANONICAL_ACCOUNTS.BUYER.deliveryZone,
  };
  if (existing) {
    existing.label = singleAddr.label;
    existing.address = singleAddr.address;
    existing.deliveryZone = singleAddr.deliveryZone;
  } else {
    state.addresses.push(singleAddr);
  }
  return [singleAddr];
}

export async function saveCustomDeliveryAddress(input: {
  customerId: string;
  label: string;
  address: string;
}): Promise<T.DeliveryAddress> {
  return mutate('DATA_CHANGED', state => {
    let cust = state.customers.find(c => c.id === input.customerId);
    if (!cust) {
      cust = {
        id: input.customerId,
        businessName: input.label || 'Khách hàng B2B',
        phone: '',
        taxCode: '',
        deliveryAddressIds: [],
      };
      state.customers.push(cust);
    }
    const id = `custom-addr-${Date.now().toString().slice(-6)}`;
    const newAddress: T.DeliveryAddress = {
      id,
      customerId: input.customerId,
      label: input.label || 'Địa chỉ giao hàng',
      address: input.address,
      deliveryZone: 'Q1',
    };
    state.addresses.push(newAddress);
    if (!cust.deliveryAddressIds.includes(id)) {
      cust.deliveryAddressIds.push(id);
    }
    pushAddressToBackend(newAddress);
    return newAddress;
  });
}
async function syncBackendProducts(state: DemoState): Promise<void> {
  try {
    const backendProducts = await api.getProducts();
    if (backendProducts && backendProducts.length > 0) {
      for (const bp of backendProducts) {
        if (REMOVED_NON_PRODUCE_IDS.has(bp.id)) continue;
        if (!state.products.some(p => p.id === bp.id)) {
          state.products.push({
            id: bp.id,
            commodityId: bp.id,
            supplierId: bp.supplierId,
            name: bp.name,
            unit: 'kg',
            availableKg: bp.stockKg,
            publicPricePerKg: bp.priceVnd,
            uses: ['FRESH', 'JUICE'],
            originLabel: bp.origin,
            packagingLabel: 'Thùng tiêu chuẩn',
            active: bp.isActive,
            imageUrl: bp.imageUrl,
          });
        }
        if (!state.commodities.some(c => c.id === bp.id)) {
          state.commodities.push({
            id: bp.id,
            name: bp.name,
            category: bp.category === 'RAU_CU' ? 'VEGETABLES' : 'FRESH_FRUIT',
          });
        }
        if (!state.suppliers.some(s => s.id === bp.supplierId)) {
          state.suppliers.push({
            id: bp.supplierId,
            name: bp.origin || 'Nhà Vườn Chú Sáu',
            regionLabel: bp.origin || 'Lâm Đồng',
            phone: '0918.234.567',
            gardenAddress: bp.origin || 'Lâm Đồng',
          });
        }
      }
    }
  } catch {}
}

export async function quoteCheckout(input: T.NewOrderInput): Promise<T.CheckoutQuote> {
  const state = readState();
  await syncBackendProducts(state);
  return quote(state, input);
}

export async function placeOrder(input: T.NewOrderInput): Promise<T.Order> {
  const state = readState();
  await syncBackendProducts(state);

  const deliveryPreview = schedule(state, input, true);
  const resultPreview = quote(state, input);

  // Đồng bộ trực tiếp sang Backend NestJS (Supabase PostgreSQL) trước khi trả về để lấy đúng orderCode
  let backendOrderCode: string | undefined;
  let backendDbId: string | undefined;
  try {
    const dbRes: any = await api.checkout({
      buyerId: input.customerId || 'customer-1',
      requestKey: input.requestKey,
      deliveryDate: deliveryPreview.deliveryDate || new Date(Date.now() + 86400000).toISOString().slice(0, 10),
      deliverySlot: deliveryPreview.deliverySlot || 'MORNING',
      orderMode: input.checkoutOptions?.orderMode || 'SINGLE',
      shippingFeeVnd: resultPreview.shippingFeeVnd,
      discountVnd: (resultPreview.shippingDiscountVnd || 0) + (resultPreview.orderDiscountVnd || 0),
      totalVnd: resultPreview.totalVnd,
      items: resultPreview.items.map(i => ({
        productId: i.productId,
        supplierId: i.supplierId,
        productName: i.productName,
        quantityKg: i.quantityKg,
        unitPriceVnd: i.unitPriceVnd,
      })),
    });
    backendOrderCode = dbRes?.orderCode || dbRes?.order?.orderCode;
    backendDbId = dbRes?.id || dbRes?.order?.id;
  } catch (err) {
    console.warn('Backend sync warning (running local fallback):', err);
  }

  const place = (liveState: DemoState) => {
    const key = `order:${requestKey(input.requestKey)}`;
    const fingerprint = requestFingerprint(input);
    const old = liveState.operations[key];
    if (old) { requireValue(old.fingerprint === fingerprint, 'Mã thanh toán đã dùng cho đơn khác.'); return find(liveState.orders, old.entityId); }
    const delivery = schedule(liveState, input, true);
    const result = quote(liveState, input);
    for (const item of result.items) {
      const prod = liveState.products.find(p => p.id === item.productId);
      if (prod) prod.availableKg = Math.max(0, prod.availableKg - item.quantityKg);
    }
    const orderId = backendOrderCode || `order-${liveState.nextId++}`;
    const order: T.Order = {
      id: orderId,
      ...(backendDbId ? { dbId: backendDbId, orderCode: backendOrderCode } as any : {}),
      customerId: input.customerId,
      deliveryAddressId: input.deliveryAddressId,
      ...result,
      ...delivery,
      paymentRequestKey: input.requestKey,
      status: 'PLACED',
      paymentStatus: 'PAID',
      placedAt: new Date().toISOString(),
    };
    if (result.greenVoucherId) {
      const voucher = liveState.greenVouchers?.find(row => row.id === result.greenVoucherId);
      if (voucher) voucher.usedOrderId = order.id;
    }
    liveState.orders.unshift(order);
    holdOrder(liveState, order);
    liveState.operations[key] = { fingerprint, entityId: order.id };
    const affectedSuppliers = new Set(order.items.map(it => liveState.products.find(p => p.id === it.productId)?.supplierId || it.supplierId).filter(Boolean) as string[]);
    for (const supId of affectedSuppliers) reconcileSupplierYieldAfterOrder(liveState, supId);
    return order;
  };
  return input.greenVoucherId ? updateGreenCheckout(place) : mutate('DATA_CHANGED', place);
}
export async function getCustomerOrders(customerId: string): Promise<T.Order[]> {
  const all = await getAllOrders();
  const filtered = all.filter(order =>
    order.customerId === customerId ||
    (customerId === 'customer-1' && order.customerId === 'customer-2') ||
    (customerId === 'customer-2' && order.customerId === 'customer-1')
  );
  return filtered.length > 0 ? filtered : all;
}
export async function getAllOrders(): Promise<T.Order[]> {
  const state = readState();
  const localOrders = state.orders;
  try {
    const dbOrders = await api.getOrders();
    if (Array.isArray(dbOrders) && dbOrders.length > 0) {
      const dbMapped: T.Order[] = dbOrders.map((dbo: any) => {
        const rawStatus = (dbo.status || '').toUpperCase();
        let status: T.OrderStatus = 'PLACED';
        if (rawStatus === 'CONFIRMED' || rawStatus === 'SUPPLIER_CONFIRMED') status = 'SUPPLIER_CONFIRMED';
        else if (rawStatus === 'TRANSIT' || rawStatus === 'IN_TRANSIT' || rawStatus === 'DISPATCHED') status = 'DISPATCHED';
        else if (rawStatus === 'DELIVERED') status = 'DELIVERED';
        else if (rawStatus === 'AGGREGATED') status = 'AGGREGATED';
        else if (rawStatus === 'AT_HUB') status = 'AT_HUB';
        else if (rawStatus === 'CANCELLED') status = 'CANCELLED';

        const isEscrowSettled = dbo.escrowAllocations?.some((a: any) => a.status === 'SETTLED');

        return {
          id: dbo.orderCode || dbo.id,
          dbId: dbo.id,
          orderCode: dbo.orderCode,
          customerId: dbo.buyerId || 'customer-1',
          deliveryAddressId: 'address-1',
          status,
          paymentStatus: 'PAID',
          placedAt: dbo.createdAt || new Date().toISOString(),
          deliveryDate: dbo.deliveryDate?.slice(0, 10) || new Date().toISOString().slice(0, 10),
          deliverySlot: dbo.deliverySlot || 'MORNING',
          subtotalVnd: dbo.totalVnd - (dbo.shippingFeeVnd || 0),
          shippingFeeVnd: dbo.shippingFeeVnd || 0,
          totalVnd: dbo.totalVnd,
          paymentRequestKey: dbo.requestKey,
          ...(dbo.cancelReason ? { cancelReason: dbo.cancelReason } : {}),
          ...(dbo.cancelledAt ? { cancelledAt: dbo.cancelledAt } : {}),
          ...(dbo.cancelledBy ? { cancelledBy: dbo.cancelledBy } : {}),
          ...(isEscrowSettled ? { escrowStatus: 'SETTLED', qcStatus: 'APPROVED' } : {}),
          items: (dbo.items || []).map((it: any) => {
            const supp = state.suppliers.find(s => s.id === it.supplierId);
            const supplierName = supp?.name || (it.supplierId === 'supplier-1' ? 'Nhà Vườn Chú Sáu' : it.supplierId === 'supplier-2' ? 'HTX Trái Cây Cao Nguyên Chư Sê' : 'HTX Rau Củ Sạch Pleiku');
            return {
              productId: it.productId,
              productName: it.product?.name || it.productName || it.productId,
              supplierId: it.supplierId,
              supplierName,
              quantityKg: it.quantityKg,
              unitPriceVnd: it.unitPriceVnd,
              lineTotalVnd: it.subtotalVnd || (it.quantityKg * it.unitPriceVnd),
            };
          }),
        };
      });

      // Đồng bộ đơn hàng từ Supabase vào demoStore để các hàm local (khiếu nại, đối soát, xác nhận) không bị lỗi NOT_FOUND
      mutate('DATA_CHANGED', liveState => {
        for (const dbo of dbMapped) {
          const idx = liveState.orders.findIndex(o => o.id === dbo.id || (o.paymentRequestKey && o.paymentRequestKey === dbo.paymentRequestKey));
          if (idx >= 0) {
            liveState.orders[idx] = { ...liveState.orders[idx], ...dbo };
          } else {
            liveState.orders.unshift(dbo);
          }
        }
      });

      // Đưa các đơn hàng thật từ Supabase PostgreSQL lên đầu danh sách
      const seenKeys = new Set(dbMapped.flatMap(d => [d.paymentRequestKey, d.id].filter(Boolean) as string[]));
      const remainingLocal = localOrders.filter(o => !seenKeys.has(o.id) && (!o.paymentRequestKey || !seenKeys.has(o.paymentRequestKey)));
      return [...dbMapped, ...remainingLocal];
    }
  } catch (err) {
    console.warn('Backend orders fetch failed, falling back to local storage:', err);
  }
  return localOrders;
}
export async function aggregateDemand(): Promise<T.DemandLine[]> {
  return mutate('DATA_CHANGED', state => {
    for (const order of state.orders) {
      if (order.status === 'PLACED') {
        order.status = 'AGGREGATED';
        void api.updateOrderStatus(order.id, 'AGGREGATED').catch(() => {});
      }
    }
    return demand(state);
  });
}
export async function getSupplierDemand(supplierId: string): Promise<T.DemandLine[]> {
  await hydrateSharedStateFromBackend();
  const state = readState(); find(state.suppliers, supplierId); return demand(state).filter(line => line.supplierId === supplierId);
}
export async function getSupplierConfirmations(): Promise<T.SupplierConfirmation[]> {
  await hydrateSharedStateFromBackend();
  return readState().confirmations;
}
export async function confirmSupplierDemand(input: { supplierId: string; orderIds: string[]; vehiclePlate?: string; estimatedArrivalAt?: string }): Promise<T.SupplierConfirmation> {
  return mutate('DATA_CHANGED', state => {
    find(state.suppliers, input.supplierId);
    requireValue(Array.isArray(input.orderIds) && input.orderIds.length > 0 && new Set(input.orderIds).size === input.orderIds.length, 'Danh sách đơn phải có dữ liệu và không trùng.');
    if (input.estimatedArrivalAt !== undefined) requireValue(/^\d{4}-\d{2}-\d{2}T/.test(input.estimatedArrivalAt) && Number.isFinite(Date.parse(input.estimatedArrivalAt)), 'Giờ dự kiến không hợp lệ.', 'estimatedArrivalAt');
    const ids = [...input.orderIds].sort();
    const existing = state.confirmations.find(value => value.supplierId === input.supplierId && JSON.stringify([...value.orderIds].sort()) === JSON.stringify(ids) && value.vehiclePlate === input.vehiclePlate && value.estimatedArrivalAt === input.estimatedArrivalAt);
    if (existing) return existing;
    const orders = ids.map(id => find(state.orders, id));
    for (const order of orders) {
      requireValue(order.items.some(item => (state.products.find(p => p.id === item.productId)?.supplierId || item.supplierId) === input.supplierId), 'Đơn không có sản phẩm của nhà vườn.');
      if (order.status !== 'AGGREGATED') invalidTransition(order.id, order.status, 'SUPPLIER_CONFIRMED');
      requireValue(!state.confirmations.some(value => value.supplierId === input.supplierId && value.orderIds.includes(order.id)), 'Đơn đã được nhà vườn xác nhận; vui lòng chọn các đơn chưa xác nhận.');
    }
    const confirmation = { supplierId: input.supplierId, orderIds: ids, confirmedAt: state.demoNow, vehiclePlate: input.vehiclePlate, estimatedArrivalAt: input.estimatedArrivalAt };
    state.confirmations.push(confirmation);
    pushConfirmationToBackend(confirmation);
    for (const order of orders) {
      const suppliers = new Set(order.items.map(item => state.products.find(p => p.id === item.productId)?.supplierId || item.supplierId));
      if ([...suppliers].every(id => state.confirmations.some(value => value.supplierId === id && value.orderIds.includes(order.id)))) {
        order.status = 'SUPPLIER_CONFIRMED';
        void api.updateOrderStatus(order.id, 'CONFIRMED').catch(() => {});
      }
    }
    reconcileSupplierYieldAfterOrder(state, input.supplierId);
    return confirmation;
  });
}

export async function confirmOrderDirectly(orderId: string, supplierId: string): Promise<void> {
  void api.updateOrderStatus(orderId, 'CONFIRMED').catch(() => {});
  return mutate('DATA_CHANGED', state => {
    let order = state.orders.find(o => o.id === orderId || o.paymentRequestKey === orderId);
    if (!order) {
      order = {
        id: orderId,
        customerId: 'customer-1',
        deliveryAddressId: 'address-1',
        status: 'SUPPLIER_CONFIRMED',
        paymentStatus: 'PAID',
        placedAt: state.demoNow,
        deliveryDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
        deliverySlot: 'MORNING',
        subtotalVnd: 0,
        shippingFeeVnd: 35000,
        totalVnd: 0,
        items: [],
      };
      state.orders.push(order);
    } else {
      order.status = 'SUPPLIER_CONFIRMED';
    }

    const existingConfirm = state.confirmations.find(c => c.supplierId === supplierId && c.orderIds.includes(orderId));
    if (!existingConfirm) {
      const conf = {
        supplierId,
        orderIds: [orderId],
        confirmedAt: state.demoNow,
        vehiclePlate: 'Chờ tài xế nhận',
      };
      state.confirmations.push(conf);
      pushConfirmationToBackend(conf);
    }

    // Đưa đơn vào Pool chờ tài xế nhận
    const existingShipment = state.shipments.find(s => s.orderIds.includes(orderId));
    if (!existingShipment) {
      const createdShipment: T.Shipment = {
        id: `shipment-${state.nextId++}`,
        status: 'PENDING',
        orderIds: [orderId],
        routeLabel: 'Giao trực tiếp: Vườn đến Quán',
        trackingLabel: 'Nhà vườn đã xác nhận đóng gói · Đang chờ tài xế nhận chuyến',
      };
      state.shipments.push(createdShipment);
      pushShipmentToBackend(createdShipment);
    } else {
      existingShipment.status = 'PENDING';
      existingShipment.trackingLabel = 'Nhà vườn đã xác nhận đóng gói · Đang chờ tài xế nhận chuyến';
      pushShipmentToBackend(existingShipment);
    }
  });
}

// Tài xế nhận đơn kiểu Grab / Shopee (Lựa chọn B)
export async function driverAcceptOrder(
  orderId: string,
  driverName: string = CANONICAL_ACCOUNTS.DRIVER.name,
  driverPhone: string = CANONICAL_ACCOUNTS.DRIVER.phone,
  vehiclePlate: string = CANONICAL_ACCOUNTS.DRIVER.vehiclePlate
): Promise<void> {
  void api.updateOrderStatus(orderId, 'TRANSIT').catch(() => {});
  return mutate('DATA_CHANGED', state => {
    let order = state.orders.find(o => o.id === orderId || o.paymentRequestKey === orderId);
    if (order) {
      order.status = 'DISPATCHED';
    }
    const shipment = state.shipments.find(s => s.orderIds.includes(orderId));
    if (shipment) {
      shipment.status = 'IN_TRANSIT';
      shipment.driverName = driverName;
      shipment.driverPhone = driverPhone;
      shipment.vehiclePlate = vehiclePlate;
      shipment.trackingLabel = `Tài xế ${driverName} đang giao trực tiếp từ vườn đến quán`;
      pushShipmentToBackend(shipment);
    } else {
      const created: T.Shipment = {
        id: `shipment-${state.nextId++}`,
        status: 'IN_TRANSIT',
        orderIds: [orderId],
        routeLabel: 'Giao trực tiếp: Vườn đến Quán',
        driverName,
        driverPhone,
        vehiclePlate,
        trackingLabel: `Tài xế ${driverName} đang giao trực tiếp từ vườn đến quán`,
      };
      state.shipments.push(created);
      pushShipmentToBackend(created);
    }
  });
}

// Tài xế xác nhận đã giao hàng tới quán
export async function driverDeliverOrder(orderId: string): Promise<void> {
  void api.updateOrderStatus(orderId, 'DELIVERED').catch(() => {});
  return mutate('DATA_CHANGED', state => {
    let order = state.orders.find(o => o.id === orderId || o.paymentRequestKey === orderId);
    if (order) {
      order.status = 'DELIVERED';
      order.deliveredAt = state.demoNow;
    }
    const shipment = state.shipments.find(s => s.orderIds.includes(orderId));
    if (shipment) {
      shipment.status = 'DELIVERED';
      shipment.trackingLabel = 'Đã giao tới quán · Chờ quán kiểm hàng QC & Mở khóa ký quỹ';
      pushShipmentToBackend(shipment);
    }
  });
}

// Quán F&B kiểm hàng đạt chuẩn và bấm Giải ngân tiền Ký quỹ Escrow (Lựa chọn 3: Có)
export async function buyerApproveQCAndSettleEscrow(orderId: string): Promise<{ success: boolean; message: string; breakdown?: any }> {
  const state = readState();
  const allOrders = await getAllOrders();
  const order = allOrders.find(o => o.id === orderId || (o as any).dbId === orderId || (o as any).orderCode === orderId || o.paymentRequestKey === orderId) || state.orders.find(o => o.id === orderId);

  const orderCode = (order as any)?.orderCode || order?.id || orderId;
  const supplierId = order?.items[0]?.supplierId || 'supplier-1';
  const goodsVnd = order && order.items.length ? order.items.reduce((s, i) => s + i.lineTotalVnd, 0) : 350000;
  const shippingFeeVnd = order?.shippingFeeVnd || 20000;
  const insuranceFeeVnd = (order as any)?.insuranceFeeVnd || Math.round(goodsVnd * 0.005);

  // 1. Gọi backend giải ngân Supabase PostgreSQL
  try {
    await api.settleEscrow(orderCode, supplierId);
    await api.updateOrderStatus(orderCode, 'DELIVERED');
  } catch (err) {
    console.warn('Backend settle notice:', err);
  }

  // 2. Rã tiền chuẩn 3 bên (Nhà vườn 93%, Tài xế 96%, Quỹ sàn 7% + 4% + 0.5%)
  const breakdown = distributeEscrowSettlement({
    orderCode,
    supplierId,
    goodsVnd,
    shippingFeeVnd,
    insuranceFeeVnd,
  });

  // 3. Cập nhật state nội bộ
  mutate('DATA_CHANGED', liveState => {
    const liveOrder = liveState.orders.find(o => o.id === orderId || o.id === orderCode || o.paymentRequestKey === orderId);
    if (liveOrder) {
      liveOrder.status = 'DELIVERED';
      (liveOrder as any).qcStatus = 'APPROVED';
      (liveOrder as any).escrowStatus = 'SETTLED';
    }
    for (const alloc of liveState.allocations.filter(a => a.orderId === orderId || a.orderId === orderCode)) {
      alloc.status = 'SETTLED';
      alloc.settledAt = liveState.demoNow;
    }
  });

  return {
    success: true,
    message: `Đã nghiệm thu QC & rã tiền ký quỹ thành công!\n• Nhà vườn (93%): +${breakdown.supplierNet.toLocaleString('vi-VN')}đ\n• Tài xế (96%): +${breakdown.driverNet.toLocaleString('vi-VN')}đ\n• Quỹ sàn (7% + 4%): +${breakdown.platformTotal.toLocaleString('vi-VN')}đ`,
    breakdown,
  };
}

export async function cancelOrderBySeller(orderId: string, reason: string): Promise<void> {
  const cleanReason = reason.trim();
  requireValue(cleanReason.length > 0, 'Vui lòng chọn hoặc nhập lý do hủy đơn hàng.', 'reason');

  let backendSynced = false;
  try {
    await api.cancelOrder(orderId, cleanReason, 'SUPPLIER');
    backendSynced = true;
  } catch (err) {
    if (err instanceof Error && err.message.includes('không thể hủy')) {
      throw err;
    }
    // Fallback if backend is mid-deploy: persist CANCELLED via status endpoint so refresh won't overwrite
    try {
      await api.updateOrderStatus(orderId, 'CANCELLED');
      backendSynced = true;
    } catch {
      /* keep local state if offline */
    }
  }
  void backendSynced;

  const nowIso = new Date().toISOString();
  markJourneyCancelled(orderId, cleanReason, nowIso);
  mutate('DATA_CHANGED', state => {
    const order = state.orders.find(o => o.id === orderId || o.paymentRequestKey === orderId);
    if (order) {
      if (['DISPATCHED', 'DELIVERED', 'AT_HUB'].includes(order.status)) {
        invalidTransition(order.id, order.status, 'CANCELLED');
      }
      if (order.status !== 'CANCELLED') {
        order.status = 'CANCELLED';
        order.cancelReason = cleanReason;
        order.cancelledAt = nowIso;
        order.cancelledBy = 'SUPPLIER';
        for (const item of order.items) {
          const prod = state.products.find(p => p.id === item.productId);
          if (prod) prod.availableKg += item.quantityKg;
        }
        try {
          refundBuyerWallet(
            order.customerId,
            order.id,
            order.totalVnd,
            `Nhà vườn hủy đơn: ${cleanReason}`
          );
        } catch {
          /* ignore wallet refund error */
        }
      }
    }
  });
}

export async function dispatchOrderDirectly(orderId: string): Promise<void> {
  return driverAcceptOrder(orderId);
}

export async function completeOrderDirectly(orderId: string): Promise<void> {
  return driverDeliverOrder(orderId);
}

export async function advanceOrderStatus(orderId: string, next: T.OrderStatus): Promise<T.Order> {
  return mutate('DATA_CHANGED', state => {
    const order = find(state.orders, orderId);
    if (order.status === next) return order;
    if (state.shipments.some(shipment => shipment.orderIds.includes(orderId)) || order.status !== 'SUPPLIER_CONFIRMED' || next !== 'AT_HUB') invalidTransition(orderId, order.status, next);
    order.status = next;
    void api.updateOrderStatus(orderId, next).catch(() => {});
    return order;
  });
}
export async function getShipments(): Promise<T.Shipment[]> {
  await hydrateSharedStateFromBackend();
  return readState().shipments;
}
export async function getShipmentByOrderId(orderId: string): Promise<T.Shipment | null> {
  await hydrateSharedStateFromBackend();
  const state = readState();
  return state.shipments.find(shipment =>
    shipment.orderIds.includes(orderId) ||
    shipment.orderIds.some(id => id.toLowerCase() === orderId.toLowerCase())
  ) ?? null;
}
export async function assignDemoShipment(input: { orderIds: string[]; routeLabel: string }): Promise<T.Shipment> {
  return mutate('DATA_CHANGED', state => {
    requireValue(Array.isArray(input.orderIds) && input.orderIds.length > 0 && new Set(input.orderIds).size === input.orderIds.length, 'Danh sách đơn phải có dữ liệu và không trùng.');
    const routeLabel = text(input.routeLabel, 'Tên tuyến');
    const first = find(state.orders, input.orderIds[0]);
    requireValue(input.orderIds.every(id => { const o = find(state.orders, id); return o.deliveryDate === first.deliveryDate && o.deliverySlot === first.deliverySlot; }), 'Chỉ gom đơn cùng ngày và ca giao.');
    for (const id of input.orderIds) {
      const order = find(state.orders, id);
      if (order.status !== 'AT_HUB' || state.shipments.some(shipment => shipment.orderIds.includes(id))) invalidTransition(id, order.status, 'ASSIGNED');
    }
    const shipment: T.Shipment = { id: `shipment-${state.nextId++}`, deliveryDate: first.deliveryDate, deliverySlot: first.deliverySlot, orderIds: [...input.orderIds], routeLabel, status: 'ASSIGNED', driverName: 'Tài xế demo', driverPhone: '0900000099', vehiclePlate: 'DEMO-001', trackingLabel: 'Chuyến giao mô phỏng — chưa xuất phát' };
    state.shipments.push(shipment); pushShipmentToBackend(shipment); return shipment;
  });
}
export async function advanceShipmentStatus(id: string, next: T.ShipmentStatus): Promise<T.Shipment> {
  return mutate('DATA_CHANGED', state => {
    const shipment = find(state.shipments, id);
    if (shipment.status === next) return shipment;
    if (!((shipment.status === 'ASSIGNED' && next === 'IN_TRANSIT') || (shipment.status === 'IN_TRANSIT' && next === 'DELIVERED'))) invalidTransition(id, shipment.status, next);
    const orders = shipment.orderIds.map(orderId => find(state.orders, orderId));
    const expected = next === 'IN_TRANSIT' ? 'AT_HUB' : 'DISPATCHED';
    for (const order of orders) if (order.status !== expected) invalidTransition(order.id, order.status, next);
    for (const order of orders) {
      order.status = next === 'IN_TRANSIT' ? 'DISPATCHED' : 'DELIVERED';
      if (next === 'DELIVERED') order.deliveredAt = state.demoNow;
      void api.updateOrderStatus(order.id, next === 'IN_TRANSIT' ? 'TRANSIT' : 'DELIVERED').catch(() => {});
    }
    shipment.status = next;
    shipment.trackingLabel = next === 'IN_TRANSIT' ? 'Đang giao — hành trình mô phỏng, không GPS thật' : 'Đã giao — xác nhận mô phỏng';
    pushShipmentToBackend(shipment);
    return shipment;
  });
}
