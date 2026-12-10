import { addCustomerProducts } from '../mocks/customerMerchandising';
import { addMarketShowcase } from '../mocks/marketShowcase';
import { createSeed, addAdminOperationsShowcase, addAdminShowcaseProducts, addAdminShowcaseProfiles, addGovernance, commodities, type DemoState } from '../mocks/seed';
import type { DemoDataEvent, ProductListing } from '../types/index';

const KEY = 'b2b-clean-v5-gialai-pure-produce';
const REMOVED_PRODUCT_IDS = new Set([
  'bap-ngo-gia-lai',
  'dau-phung-lac-gia-lai',
  'dau-co-ve-dau-do-gia-lai',
  'hanh-toi-gia-lai',
  'ot-gia-lai',
]);
let state: DemoState | undefined;
const listeners = new Set<(event: DemoDataEvent) => void>();
function storage(): Storage | undefined { return typeof localStorage === 'undefined' ? undefined : localStorage; }

type LegacyState = Omit<DemoState, 'version' | 'products' | 'commodities'> & {
  version: 1;
  pricing?: unknown;
  products: (Omit<ProductListing, 'publicPricePerKg' | 'uses'> & { basePricePerKg: number })[];
};
export function upgradeStoredState(value: unknown): DemoState {
  const parsed = structuredClone(value) as DemoState | LegacyState | (Omit<DemoState, 'version'> & { version: 3 | 4 });
  if (!parsed || ![1, 3, 4, 5].includes(parsed.version) || !parsed.session ||
    !['products', 'orders', 'confirmations', 'shipments', 'suppliers', 'customers', 'addresses'].every(key => Array.isArray((parsed as unknown as Record<string, unknown>)[key])) ||
    !Number.isSafeInteger(parsed.nextId)) throw new Error('Dữ liệu demo không hợp lệ. Bản lưu được giữ nguyên; chưa chuyển đổi.');
  if (parsed.version === 5) {
    if (!['commodities', 'profiles', 'qualityReviews', 'claims', 'allocations', 'ledger', 'withdrawals'].every(k => Array.isArray((parsed as unknown as Record<string, unknown>)[k])) || !Number.isFinite(Date.parse(parsed.demoNow)) || !parsed.operations || typeof parsed.operations !== 'object') throw new Error('Dữ liệu FARMGO thiếu hoặc không hợp lệ. Bản lưu được giữ nguyên.');
    return structuredClone(parsed);
  }
  if (parsed.version === 3 || parsed.version === 4) {
    if (!Array.isArray(parsed.commodities) || (parsed.version === 4 && (!Array.isArray(parsed.profiles) || !Array.isArray(parsed.qualityReviews) || !Array.isArray(parsed.claims) || !Number.isFinite(Date.parse(parsed.demoNow))))) throw new Error('Dữ liệu nâng cấp không hợp lệ; bản lưu được giữ nguyên.');
    const result = parsed as unknown as DemoState;
    if (parsed.version === 3) addGovernance(result);
    result.version = 5; result.allocations = []; result.ledger = []; result.withdrawals = []; result.operations = {}; return result;
  }
  const legacy = parsed as LegacyState;
  const { pricing: _pricing, ...rest } = legacy;
  const upgraded: DemoState = {
    ...rest, version: 5, allocations: [], ledger: [], withdrawals: [], operations: {}, profiles: [], qualityReviews: [], claims: [], demoNow: new Date().toISOString(), commodities: structuredClone(commodities),
    products: legacy.products.map(item => {
      const { basePricePerKg, ...product } = item;
      if (!Number.isSafeInteger(basePricePerKg) || basePricePerKg < 0) throw new Error('Giá NCC cũ không hợp lệ. Dữ liệu được giữ nguyên.');
      const commodityId = commodities.some(entry => entry.id === item.id) ? item.id : undefined;
      return { ...product, commodityId, publicPricePerKg: basePricePerKg, uses: [] };
    }),
  };
  for (const order of upgraded.orders) for (const item of order.items) {
    const listing = upgraded.products.find(product => product.id === item.productId);
    const supplier = upgraded.suppliers.find(entry => entry.id === listing?.supplierId);
    if (supplier) { item.supplierId = supplier.id; item.supplierName = supplier.name; }
  }
  return addGovernance(upgraded);
}
function current(): DemoState {
  const saved = storage()?.getItem(KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      state = upgradeStoredState(parsed);
    } catch {
      if (!state) state = createSeed();
    }
  } else if (!state) {
    state = createSeed();
  }
  // Reconcile each fixture by stable ID so partially seeded sessions are repaired without resetting user data.
  const before = JSON.stringify(state);
  const reconciled = structuredClone(state);
  reconciled.products = reconciled.products.filter(p => !REMOVED_PRODUCT_IDS.has(p.id));
  reconciled.commodities = reconciled.commodities.filter(c => !REMOVED_PRODUCT_IDS.has(c.id));
  addAdminShowcaseProducts(reconciled);
  addAdminShowcaseProfiles(reconciled);
  addAdminOperationsShowcase(reconciled);
  addCustomerProducts(reconciled);
  addMarketShowcase(reconciled);
  if (JSON.stringify(reconciled) !== before) {
    storage()?.setItem(KEY, JSON.stringify(reconciled));
    state = reconciled;
  }
  return state;
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === KEY) {
      const saved = storage()?.getItem(KEY);
      if (saved) {
        try {
          state = upgradeStoredState(JSON.parse(saved));
          for (const listener of [...listeners]) {
            try { listener({ type: 'DATA_CHANGED' }); } catch {}
          }
        } catch {}
      }
    }
  });
}
export function readState(): DemoState { return structuredClone(current()); }
export function syncOrdersIntoStore(dbOrders: DemoState['orders']): void {
  if (!dbOrders.length) return;
  const live = current();
  let changed = false;
  for (const dbo of dbOrders) {
    const idx = live.orders.findIndex(
      o => o.id === dbo.id || (o.paymentRequestKey && o.paymentRequestKey === dbo.paymentRequestKey)
    );
    if (idx >= 0) {
      const merged = { ...live.orders[idx], ...dbo };
      if (JSON.stringify(live.orders[idx]) !== JSON.stringify(merged)) {
        live.orders[idx] = merged;
        changed = true;
      }
    } else {
      live.orders.unshift(dbo);
      changed = true;
    }
  }
  if (changed) {
    storage()?.setItem(KEY, JSON.stringify(live));
    state = live;
  }
}
export function mutate<T>(type: DemoDataEvent['type'], action: (draft: DemoState) => T, reloadSaved = false): T {
  if (reloadSaved) {
    const saved = storage()?.getItem(KEY);
    if (saved) state = upgradeStoredState(JSON.parse(saved));
  }
  const before = current();
  const draft = structuredClone(before);
  const result = action(draft);
  if (type === 'RESET' || JSON.stringify(before) !== JSON.stringify(draft)) {
    storage()?.setItem(KEY, JSON.stringify(draft));
    state = structuredClone(draft);
    for (const listener of [...listeners]) {
      try { listener({ type }); } catch (error) { console.error('Demo listener failed', error); }
    }
  }
  return structuredClone(result);
}
export function subscribe(listener: (event: DemoDataEvent) => void): () => void {
  listeners.add(listener); return () => { listeners.delete(listener); };
}
