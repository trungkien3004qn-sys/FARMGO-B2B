import { API_BASE_URL } from './apiClient';
import { mutate } from '../store/demoStore';
import type * as T from '../types/index';
import type { GreenPickup, GreenVoucher } from '../types/green';
import type { HtxOrder, HtxProduct } from '../types/htx';
import type { PlatformFund, PlatformFundTransaction } from './walletService';

const isBrowser = () => typeof window !== 'undefined' && typeof fetch === 'function';

let lastBootstrapAt = 0;
let inflightBootstrap: Promise<boolean> | null = null;

async function syncRequest<TRes = any>(path: string, init?: RequestInit): Promise<TRes | null> {
  if (!isBrowser()) return null;
  try {
    const res = await fetch(`${API_BASE_URL}${path}`, {
      headers: { 'Content-Type': 'application/json', ...(init?.headers as Record<string, string>) },
      ...init,
    });
    if (!res.ok) return null;
    return (await res.json()) as TRes;
  } catch {
    return null;
  }
}

function mergeById<Item extends { id: string }>(local: Item[], remote: Item[]): Item[] {
  const map = new Map<string, Item>();
  for (const item of local) map.set(item.id, item);
  for (const item of remote) map.set(item.id, { ...(map.get(item.id) || {}), ...item });
  return [...map.values()];
}

export async function hydrateSharedStateFromBackend(force = false): Promise<boolean> {
  if (!isBrowser()) return false;
  const now = Date.now();
  if (!force && now - lastBootstrapAt < 10000) return false;
  if (inflightBootstrap) return inflightBootstrap;

  inflightBootstrap = (async () => {
    const data = await syncRequest<any>('/sync/bootstrap', {
      method: 'GET',
      signal: AbortSignal.timeout(8000),
    });
    lastBootstrapAt = Date.now();
    if (!data) return false;

    mutate('DATA_CHANGED', (state) => {
      if (Array.isArray(data.profiles) && data.profiles.length > 0) {
        state.profiles = mergeById(state.profiles, data.profiles);
        for (const p of data.profiles) {
          if (p.role === 'SUPPLIER') {
            const idx = state.suppliers.findIndex((s) => s.id === p.id);
            const supPatch = {
              id: p.id,
              name: p.businessName || p.contactName || p.id,
              phone: p.phone || '',
              gardenAddress: p.address || '',
              taxCode: p.taxCode || '',
              regionLabel: p.mapPin?.areaName || 'Gia Lai',
            };
            if (idx >= 0) state.suppliers[idx] = { ...state.suppliers[idx], ...supPatch };
            else state.suppliers.push(supPatch);
          } else if (p.role === 'CUSTOMER') {
            const idx = state.customers.findIndex((c) => c.id === p.id);
            if (idx >= 0) {
              state.customers[idx] = {
                ...state.customers[idx],
                businessName: p.businessName || state.customers[idx].businessName,
                phone: p.phone || state.customers[idx].phone,
                taxCode: p.taxCode || state.customers[idx].taxCode,
              };
            } else {
              state.customers.push({
                id: p.id,
                businessName: p.businessName || p.id,
                phone: p.phone || '',
                taxCode: p.taxCode || '',
                deliveryAddressIds: [],
              });
            }
          }
        }
      }

      if (Array.isArray(data.qualityReviews) && data.qualityReviews.length > 0) {
        const qcMap = new Map<string, T.QualityReview>();
        for (const q of state.qualityReviews) qcMap.set(q.productId, q);
        for (const q of data.qualityReviews) qcMap.set(q.productId, q);
        state.qualityReviews = [...qcMap.values()];
      }

      if (Array.isArray(data.claims) && data.claims.length > 0) {
        state.claims = mergeById(state.claims, data.claims);
      }

      if (Array.isArray(data.withdrawals) && data.withdrawals.length > 0) {
        state.withdrawals = mergeById(state.withdrawals, data.withdrawals);
      }

      if (Array.isArray(data.allocations) && data.allocations.length > 0) {
        const allocMap = new Map<string, T.EscrowAllocation>();
        for (const a of state.allocations) allocMap.set(`${a.orderId}:${a.supplierId}`, a);
        for (const a of data.allocations) allocMap.set(`${a.orderId}:${a.supplierId}`, a);
        state.allocations = [...allocMap.values()];
      }

      if (Array.isArray(data.ledger) && data.ledger.length > 0) {
        const ledgerMap = new Map<string, T.LedgerEntry>();
        for (const l of state.ledger) ledgerMap.set(l.key || l.id, l);
        for (const l of data.ledger) ledgerMap.set(l.key || l.id, l);
        state.ledger = [...ledgerMap.values()];
      }

      if (Array.isArray(data.greenPickups) && data.greenPickups.length > 0) {
        state.greenPickups = mergeById(state.greenPickups ?? [], data.greenPickups);
      }

      if (Array.isArray(data.greenVouchers) && data.greenVouchers.length > 0) {
        state.greenVouchers = mergeById(state.greenVouchers ?? [], data.greenVouchers);
      }

      if (
        (Array.isArray(data.htxProducts) && data.htxProducts.length > 0) ||
        (Array.isArray(data.htxOrders) && data.htxOrders.length > 0)
      ) {
        state.htxCommerce ??= { products: [], orders: [] };
        if (Array.isArray(data.htxProducts) && data.htxProducts.length > 0) {
          state.htxCommerce.products = mergeById(state.htxCommerce.products, data.htxProducts);
        }
        if (Array.isArray(data.htxOrders) && data.htxOrders.length > 0) {
          state.htxCommerce.orders = mergeById(state.htxCommerce.orders, data.htxOrders);
        }
      }

      if (Array.isArray(data.addresses) && data.addresses.length > 0) {
        state.addresses = mergeById(state.addresses, data.addresses);
      }

      if (Array.isArray(data.shipments) && data.shipments.length > 0) {
        state.shipments = mergeById(state.shipments, data.shipments);
      }

      if (Array.isArray(data.confirmations) && data.confirmations.length > 0) {
        const confMap = new Map<string, T.SupplierConfirmation>();
        for (const c of state.confirmations) {
          confMap.set(`${c.supplierId}:${[...c.orderIds].sort().join(',')}`, c);
        }
        for (const c of data.confirmations) {
          confMap.set(`${c.supplierId}:${[...c.orderIds].sort().join(',')}`, c);
        }
        state.confirmations = [...confMap.values()];
      }
    });

    if (data.platformFund && typeof localStorage !== 'undefined') {
      try {
        const fund: PlatformFund = {
          totalRevenueVnd: data.platformFund.totalRevenueVnd || 0,
          totalSupplierCommissionsVnd: data.platformFund.totalSupplierCommissionsVnd || 0,
          totalDriverCommissionsVnd: data.platformFund.totalDriverCommissionsVnd || 0,
          totalInsuranceCommissionsVnd: data.platformFund.totalInsuranceCommissionsVnd || 0,
          totalOrganicCommissionsVnd: data.platformFund.totalOrganicCommissionsVnd || 0,
          transactions: Array.isArray(data.platformFund.transactions) ? data.platformFund.transactions : [],
        };
        if (fund.transactions.length > 0 || fund.totalRevenueVnd > 0) {
          localStorage.setItem('farmgo_platform_fund', JSON.stringify(fund));
          window.dispatchEvent(new CustomEvent('farmgo-platform-fund-updated', { detail: { fund } }));
        }
      } catch {
        /* ignore storage write error */
      }
    }

    return true;
  })().finally(() => {
    inflightBootstrap = null;
  });

  return inflightBootstrap;
}

export function pushProfileToBackend(profile: T.BusinessProfile) {
  void syncRequest(`/sync/profiles/${encodeURIComponent(profile.id)}`, {
    method: 'PUT',
    body: JSON.stringify(profile),
  });
}

export function pushQualityReviewToBackend(review: T.QualityReview) {
  void syncRequest(`/sync/qc/${encodeURIComponent(review.productId)}`, {
    method: 'PUT',
    body: JSON.stringify(review),
  });
}

export function pushClaimToBackend(claim: T.Claim) {
  void syncRequest(`/sync/claims/${encodeURIComponent(claim.id)}`, {
    method: 'PUT',
    body: JSON.stringify(claim),
  });
}

export function pushWithdrawalToBackend(withdrawal: T.Withdrawal) {
  void syncRequest(`/sync/withdrawals/${encodeURIComponent(withdrawal.id)}`, {
    method: 'PUT',
    body: JSON.stringify(withdrawal),
  });
}

export function pushGreenPickupToBackend(pickup: GreenPickup) {
  void syncRequest(`/sync/green/pickups/${encodeURIComponent(pickup.id)}`, {
    method: 'PUT',
    body: JSON.stringify(pickup),
  });
}

export function pushGreenVoucherToBackend(voucher: GreenVoucher) {
  void syncRequest(`/sync/green/vouchers/${encodeURIComponent(voucher.id)}`, {
    method: 'PUT',
    body: JSON.stringify(voucher),
  });
}

export function pushHtxProductToBackend(product: HtxProduct) {
  void syncRequest(`/sync/htx/products/${encodeURIComponent(product.id)}`, {
    method: 'PUT',
    body: JSON.stringify(product),
  });
}

export function pushHtxOrderToBackend(order: HtxOrder) {
  void syncRequest(`/sync/htx/orders/${encodeURIComponent(order.id)}`, {
    method: 'PUT',
    body: JSON.stringify(order),
  });
}

export function pushAddressToBackend(address: T.DeliveryAddress) {
  void syncRequest(`/sync/addresses/${encodeURIComponent(address.id)}`, {
    method: 'PUT',
    body: JSON.stringify(address),
  });
}

export function pushShipmentToBackend(shipment: T.Shipment) {
  void syncRequest(`/sync/shipments/${encodeURIComponent(shipment.id)}`, {
    method: 'PUT',
    body: JSON.stringify(shipment),
  });
}

export function pushConfirmationToBackend(confirmation: T.SupplierConfirmation) {
  const id = `${confirmation.supplierId}-${[...confirmation.orderIds].sort().join('_')}`;
  void syncRequest(`/sync/confirmations/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(confirmation),
  });
}

export function pushPlatformFundTxToBackend(tx: PlatformFundTransaction) {
  void syncRequest('/sync/platform-fund/tx', {
    method: 'POST',
    body: JSON.stringify(tx),
  });
}

export interface RemoteChatMessage {
  id?: string;
  conversationKey: string;
  customerId: string;
  supplierId: string;
  productId?: string | null;
  senderRole: string;
  senderName: string;
  text: string;
  sentAt: number;
}

export async function fetchChatMessages(conversationKey: string): Promise<RemoteChatMessage[] | null> {
  return syncRequest<RemoteChatMessage[]>(
    `/sync/chat?conversationKey=${encodeURIComponent(conversationKey)}`,
    { method: 'GET', signal: AbortSignal.timeout(5000) }
  );
}

export async function fetchSupplierChatMessages(supplierId: string): Promise<RemoteChatMessage[] | null> {
  return syncRequest<RemoteChatMessage[]>(
    `/sync/chat?supplierId=${encodeURIComponent(supplierId)}`,
    { method: 'GET', signal: AbortSignal.timeout(6000) }
  );
}

export async function sendChatMessageToBackend(
  payload: Omit<RemoteChatMessage, 'id'>
): Promise<RemoteChatMessage | null> {
  return syncRequest<RemoteChatMessage>('/sync/chat', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
