import type { CustomerProduct } from '../../types';

export const DISTANCE_OPTIONS = [
  { value: '', label: 'Tất cả' },
  { value: 'under-20', label: 'Dưới 20 km' },
  { value: '20-50', label: '20 – 50 km' },
  { value: '50-150', label: '50 – 150 km' },
  { value: 'over-150', label: 'Trên 150 km' },
] as const;

export const RIPENESS_OPTIONS = [
  { value: '', label: 'Tất cả' },
  { value: '60-75', label: '60% – 75% (Chín tới · Vận chuyển xa)' },
  { value: '76-89', label: '76% – 89% (Vừa chín · Chuẩn bếp F&B)' },
  { value: '90-100', label: '90% – 100% (Chín rộ · Dùng ngay)' },
] as const;

export const PRICE_SLIDER_MAX = 150000;
export const PRICE_SLIDER_STEP = 5000;

/**
 * Deterministic estimated distance (km) from farm/supplier region to buyer hub.
 */
export function getProductDistanceKm(product: CustomerProduct): number {
  const regionText = `${product.supplier.regionLabel || ''} ${product.originLabel || ''}`.toLocaleLowerCase('vi');
  if (regionText.includes('q1') || regionText.includes('q3') || regionText.includes('pleiku')) return 12;
  if (regionText.includes('đak đoa') || regionText.includes('ia băng') || regionText.includes('chư păh') || regionText.includes('ia grai')) return 32;
  if (regionText.includes('tiền giang') || regionText.includes('chư sê') || regionText.includes('mang yang') || regionText.includes('chư prông')) return 78;
  if (regionText.includes('lâm đồng') || regionText.includes('đà lạt') || regionText.includes('kbang') || regionText.includes('quy nhơn')) return 185;
  // Deterministic fallback based on product id
  let hash = 0;
  for (let i = 0; i < product.id.length; i++) hash = (hash * 31 + product.id.charCodeAt(i)) % 220;
  return 15 + hash;
}

export function matchesDistanceFilter(product: CustomerProduct, distanceFilter: string): boolean {
  if (!distanceFilter) return true;
  const km = getProductDistanceKm(product);
  if (distanceFilter === 'under-20') return km < 20;
  if (distanceFilter === '20-50') return km >= 20 && km <= 50;
  if (distanceFilter === '50-150') return km > 50 && km <= 150;
  if (distanceFilter === 'over-150') return km > 150;
  return true;
}

/**
 * Use real product.ripenessPercent when available, otherwise deterministic % (65%–95%).
 */
export function getProductRipenessPercent(product: CustomerProduct): number {
  if (typeof product.ripenessPercent === 'number' && Number.isFinite(product.ripenessPercent)) {
    return product.ripenessPercent;
  }
  let hash = 0;
  for (let i = 0; i < product.id.length; i++) hash = (hash * 17 + product.id.charCodeAt(i)) % 31;
  return 65 + hash; // 65% to 95%
}

export function matchesRipenessFilter(product: CustomerProduct, ripenessFilter: string): boolean {
  if (!ripenessFilter) return true;
  const pct = getProductRipenessPercent(product);
  if (ripenessFilter === '60-75') return pct >= 60 && pct <= 75;
  if (ripenessFilter === '76-89') return pct >= 76 && pct <= 89;
  if (ripenessFilter === '90-100') return pct >= 90 && pct <= 100;
  return true;
}

export function matchesFlexiblePrice(
  pricePerKg: number,
  minPriceText: string,
  maxPriceText: string
): boolean {
  const minVal = minPriceText.trim() ? Number(minPriceText) : undefined;
  const maxVal = maxPriceText.trim() ? Number(maxPriceText) : undefined;
  if (minVal !== undefined && Number.isFinite(minVal) && pricePerKg < minVal) return false;
  if (maxVal !== undefined && Number.isFinite(maxVal) && maxVal > 0 && pricePerKg > maxVal) return false;
  return true;
}

export function distanceFilterLabel(value: string): string {
  return DISTANCE_OPTIONS.find(o => o.value === value)?.label || value;
}

export function ripenessFilterLabel(value: string): string {
  return RIPENESS_OPTIONS.find(o => o.value === value)?.label || value;
}
