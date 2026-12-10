import { mutate as mutateDemo, readState } from '../store/demoStore';
import { actor, check, entity, photo } from './governanceService';
import { payWithBuyerWallet } from './walletService';
import { api } from './apiClient';
import type { HarvestLot, HarvestRequest, NewHarvestLot, Preorder } from '../types/preorder';
import type { DemoState } from '../mocks/seed';

const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' });
export const preorderOtp = '000000';
export const depositFor = (total: number) => Math.round(total / 10);
export const saleableKg = (expected: number, loss: number) => expected - Math.ceil(expected * loss / 100);
export const depositedFor = (orders: Preorder[], lotId: string) => orders.filter(order => order.lotId === lotId && order.status === 'DEPOSITED');
const reservedKg = (orders: Preorder[]) => orders.reduce((sum, order) => sum + order.quantityKg, 0);

function mutate<T>(type: 'DATA_CHANGED', action: (state: DemoState) => T): Promise<T> {
  const update = () => mutateDemo(type, action, true);
  return typeof navigator !== 'undefined' && navigator.locks
    ? navigator.locks.request('farmgo-preorders', update)
    : Promise.resolve().then(update);
}

function lotsFor(state: DemoState): HarvestLot[] {
  const harvestDate = date.format(new Date(Date.parse(state.demoNow) + 30 * 86_400_000));
  const samples = [
    { id: 'LOT-MAU-01', productId: 'thanh-long-gia-lai', supplierId: 'supplier-2', title: 'Thanh long Gia Lai vụ tháng tới', color: 'gold' },
    { id: 'LOT-MAU-02', productId: 'bo-gia-lai', supplierId: 'supplier-1', title: 'Bơ Gia Lai vụ tháng tới', color: 'green' },
  ] as const;
  return state.harvestLots ?? samples.flatMap(sample => {
    const product = state.products.find(row => row.id === sample.productId && row.supplierId === sample.supplierId);
    if (!product) return [];
    return [{ ...sample, region: product.originLabel || 'Chưa cập nhật', productName: product.name, grade: 'Loại 1',
      postedAt: state.demoNow, harvestDate, pricePerKg: product.publicPricePerKg, expectedKg: 10_000,
      lossPercent: 10, imageUrl: product.imageUrl }];
  });
}

function validDate(value: string, now: string) {
  const parsed = new Date(value + 'T00:00:00Z');
  check(/^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(+parsed) &&
    parsed.toISOString().slice(0, 10) === value && value >= date.format(new Date(now)), 'Chọn ngày hợp lệ, từ hôm nay trở đi.');
}

export async function getPreorderMarket(view: 'buyer' | 'seller') {
  const state = readState();
  const seller = view === 'seller';
  const own = seller ? state.session.activeSupplierId : state.session.activeCustomerId;

  let mergedLots: HarvestLot[] = lotsFor(state);
  let mergedOrders: Preorder[] = state.preorders ?? [];
  let mergedRequests: HarvestRequest[] = state.harvestRequests ?? [];

  try {
    const remote = await api.getPreorderMarket();
    if (remote && Array.isArray(remote.lots)) {
      const seenLotIds = new Set(remote.lots.map((l: any) => l.id));
      mergedLots = [
        ...remote.lots.map((l: any) => ({
          id: l.id,
          supplierId: l.supplierId,
          productId: l.productId,
          productName: l.productName,
          title: l.title,
          region: l.region,
          grade: (l.grade || 'Loại 1') as HarvestLot['grade'],
          color: (l.color || 'gold') as HarvestLot['color'],
          postedAt: l.postedAt,
          harvestDate: l.harvestDate,
          pricePerKg: l.pricePerKg,
          expectedKg: l.expectedKg,
          lossPercent: l.lossPercent,
          imageUrl: l.imageUrl,
          completedAt: l.completedAt,
        })),
        ...mergedLots.filter(l => !seenLotIds.has(l.id)),
      ];
    }
    if (remote && Array.isArray(remote.orders)) {
      const seenOrderKeys = new Set(remote.orders.flatMap((o: any) => [o.id, o.requestKey].filter(Boolean)));
      mergedOrders = [
        ...remote.orders.map((o: any) => ({
          id: o.id,
          customerId: o.customerId,
          lotId: o.lotId,
          quantityKg: o.quantityKg,
          pricePerKg: Math.round(o.totalVnd / Math.max(1, o.quantityKg)),
          totalVnd: o.totalVnd,
          depositVnd: o.depositVnd,
          requestKey: o.requestKey,
          status: o.status as Preorder['status'],
          depositedAt: o.depositedAt,
        })),
        ...mergedOrders.filter(o => !seenOrderKeys.has(o.id) && !seenOrderKeys.has(o.requestKey)),
      ];
    }
    if (remote && Array.isArray(remote.requests)) {
      const seenReqIds = new Set(remote.requests.map((r: any) => r.id));
      mergedRequests = [
        ...remote.requests.map((r: any) => ({
          id: r.id,
          customerId: r.customerId,
          productName: r.productName,
          quantityKg: r.quantityKg,
          neededDate: r.neededDate,
          note: r.note,
        })),
        ...mergedRequests.filter(r => !seenReqIds.has(r.id)),
      ];
    }
  } catch {
    // Offline fallback: use local demoStore state
  }

  const orders = mergedOrders;
  const owned = orders.filter(order => order.customerId === own);
  const lots = mergedLots.filter(lot => seller ? lot.supplierId === own :
    !lot.completedAt || owned.some(order => order.lotId === lot.id));
  return {
    today: date.format(new Date(state.demoNow)),
    accountId: own,
    products: seller ? state.products.filter(product => product.supplierId === own) : [],
    lots: lots.map(lot => {
      const supplier = state.suppliers.find(row => row.id === lot.supplierId);
      const deposited = depositedFor(orders, lot.id);
      const capacity = saleableKg(lot.expectedKg, lot.lossPercent);
      const booked = reservedKg(deposited);
      return { ...lot, supplierName: supplier?.name ?? lot.supplierId,
        vietGap: state.profiles.some(profile => profile.id === lot.supplierId && profile.status === 'APPROVED' && !!profile.vietGapImage),
        capacity, booked, remaining: capacity - booked, depositCount: deposited.length };
    }).sort((a, b) => b.postedAt.localeCompare(a.postedAt)),
    orders: seller ? orders.filter(order => lots.some(lot => lot.id === order.lotId)).map(order => ({
      ...order, customerName: state.customers.find(customer => customer.id === order.customerId)?.businessName,
    })) : owned.map(order => ({ ...order, customerName: undefined })),
    requests: mergedRequests.filter(request => seller || request.customerId === own),
  };
}

export async function publishHarvestLot(input: NewHarvestLot) {
  const previewState = readState();
  const rawProduct = (input.productId || '').trim();
  const matchedProduct = previewState.products.find(
    p => p.id === rawProduct || p.name.toLowerCase() === rawProduct.toLowerCase()
  );
  const supplierId = matchedProduct?.supplierId || previewState.session.activeSupplierId || 'supplier-1';
  const supplierName = previewState.suppliers.find(s => s.id === supplierId)?.name || 'Nhà Vườn Chú Sáu';

  let remoteLotId: string | undefined;
  try {
    const created = await api.createHarvestLot({
      supplierId,
      supplierName,
      productId: matchedProduct?.id || rawProduct,
      productName: matchedProduct?.name || rawProduct,
      title: input.title,
      region: input.region,
      grade: input.grade,
      color: input.color,
      harvestDate: input.harvestDate,
      pricePerKg: input.pricePerKg,
      expectedKg: input.expectedKg,
      lossPercent: input.lossPercent,
      imageUrl: input.imageUrl || matchedProduct?.imageUrl,
    });
    remoteLotId = created?.id;
  } catch {
    // Offline fallback
  }

  return mutate('DATA_CHANGED', state => {
    const raw = (input.productId || '').trim();
    check(raw.length > 0, 'Vui lòng nhập tên sản phẩm cho lô hàng.');
    const matched = state.products.find(
      p => p.id === raw || p.name.toLowerCase() === raw.toLowerCase()
    );
    const supId = matched?.supplierId || state.session.activeSupplierId || 'supplier-1';
    actor(state, 'SUPPLIER', supId);
    validDate(input.harvestDate, state.demoNow);
    check(input.title.trim() && input.region.trim(), 'Nhập tên lô và vùng trồng.');
    check(Number.isSafeInteger(input.pricePerKg) && input.pricePerKg > 0 && Number.isSafeInteger(input.expectedKg) &&
      input.expectedKg > 0 && Number.isSafeInteger(input.pricePerKg * input.expectedKg), 'Giá và sản lượng phải là số nguyên dương hợp lệ.');
    check(Number.isInteger(input.lossPercent) && input.lossPercent >= 0 && input.lossPercent < 100 &&
      saleableKg(input.expectedKg, input.lossPercent) > 0, 'Tỷ lệ hao hụt phải để lại ít nhất 1 kg bán được.');
    check(['Loại 1', 'Loại 2'].includes(input.grade) && ['gold', 'green', 'red'].includes(input.color), 'Chọn phân loại và màu lô hợp lệ.');
    if (input.imageUrl) photo(input.imageUrl);
    const productName = matched?.name || raw;
    const resolvedProductId = matched?.id || `custom-${Date.now()}`;
    const lot = {
      ...input,
      productId: resolvedProductId,
      title: input.title.trim(),
      region: input.region.trim(),
      imageUrl: input.imageUrl || matched?.imageUrl || '/banners/farmgo-fruit.webp',
      id: remoteLotId || `LOT-${state.nextId++}`,
      productName,
      supplierId: supId,
      postedAt: state.demoNow,
    };
    (state.harvestLots ??= lotsFor(state)).push(lot);
    return lot;
  });
}

export async function completeHarvestLot(id: string) {
  try {
    await api.completeHarvestLot(id);
  } catch {
    // Offline fallback
  }
  return mutate('DATA_CHANGED', state => {
    const lots = state.harvestLots ??= lotsFor(state);
    const lot = lots.find(l => l.id === id);
    if (!lot) return;
    actor(state, 'SUPPLIER', lot.supplierId);
    lot.completedAt ??= state.demoNow;
  });
}

export async function createPreorder(lotId: string, quantityKg: number, requestKey: string) {
  const previewState = readState();
  const customerId = previewState.session.activeCustomerId || 'customer-1';
  const customerName = previewState.customers.find(c => c.id === customerId)?.businessName;

  let remoteOrder: any;
  try {
    remoteOrder = await api.createPreorder({
      lotId,
      customerId,
      customerName,
      quantityKg,
      requestKey,
    });
  } catch {
    // Offline fallback
  }

  return mutate('DATA_CHANGED', state => {
    const custId = entity(state.customers, state.session.activeCustomerId ?? '').id;
    actor(state, 'CUSTOMER', custId);
    const orders = state.preorders ??= [];
    check(requestKey.trim(), 'Thiếu mã yêu cầu.');
    const previous = orders.find(order => order.customerId === custId && order.requestKey === requestKey);
    if (previous) {
      check(previous.lotId === lotId && previous.quantityKg === quantityKg, 'Mã yêu cầu đã được dùng.');
      return previous;
    }
    const localLot = (state.harvestLots ??= lotsFor(state)).find(l => l.id === lotId);
    if (remoteOrder?.id) {
      const order: Preorder = {
        id: remoteOrder.id,
        customerId: custId,
        lotId,
        quantityKg,
        pricePerKg: localLot?.pricePerKg ?? Math.round(remoteOrder.totalVnd / Math.max(1, quantityKg)),
        totalVnd: remoteOrder.totalVnd,
        depositVnd: remoteOrder.depositVnd,
        requestKey,
        status: 'PENDING',
      };
      orders.push(order);
      return order;
    }
    const lot = entity(state.harvestLots, lotId);
    check(!lot.completedAt, 'Lô đã đóng nhận đặt trước.');
    check(Number.isSafeInteger(quantityKg) && quantityKg > 0 &&
      quantityKg <= saleableKg(lot.expectedKg, lot.lossPercent) - reservedKg(depositedFor(orders, lotId)), 'Khối lượng vượt lượng còn lại hoặc không hợp lệ.');
    const totalVnd = quantityKg * lot.pricePerKg;
    const order: Preorder = { id: `FG-PH-${state.nextId++}`, customerId: custId, lotId, quantityKg, pricePerKg: lot.pricePerKg,
      totalVnd, depositVnd: depositFor(totalVnd), requestKey, status: 'PENDING' };
    orders.push(order);
    return order;
  });
}

export async function confirmPreorder(id: string, method: 'OTP' | 'QR', code: string) {
  check(method === 'QR' || (method === 'OTP' && code === preorderOtp), 'Mã OTP mô phỏng chưa đúng.');
  try {
    await api.confirmPreorder(id);
  } catch {
    // Offline fallback
  }
  return mutate('DATA_CHANGED', state => {
    const order = (state.preorders ?? []).find(o => o.id === id);
    if (!order) return undefined as unknown as Preorder;
    actor(state, 'CUSTOMER', order.customerId);
    if (order.status !== 'PENDING') return order;
    order.status = 'CONFIRMED';
    order.verification = method;
    return order;
  });
}

export async function depositPreorder(id: string) {
  try {
    await api.depositPreorder(id);
  } catch {
    // Offline fallback
  }
  return mutate('DATA_CHANGED', state => {
    const orders = state.preorders ?? [];
    const order = orders.find(o => o.id === id);
    if (!order) return undefined as unknown as Preorder;
    actor(state, 'CUSTOMER', order.customerId);
    if (order.status === 'DEPOSITED') return order;
    check(order.status === 'CONFIRMED', 'Xác nhận đơn trước khi đặt cọc.');
    order.status = 'DEPOSITED';
    order.depositedAt = state.demoNow;

    // Trừ 10% tiền cọc ký quỹ từ Ví FarmGoPay của quán F&B
    payWithBuyerWallet(order.customerId, order.id, order.depositVnd);

    return order;
  });
}

export async function submitHarvestRequest(input: Omit<HarvestRequest, 'id' | 'customerId'>) {
  const previewState = readState();
  const customerId = previewState.session.activeCustomerId || 'customer-1';
  const customerName = previewState.customers.find(c => c.id === customerId)?.businessName;

  let remoteReqId: string | undefined;
  try {
    const created = await api.createHarvestRequest({
      customerId,
      customerName,
      productName: input.productName,
      quantityKg: input.quantityKg,
      neededDate: input.neededDate,
      note: input.note,
    });
    remoteReqId = created?.id;
  } catch {
    // Offline fallback
  }

  return mutate('DATA_CHANGED', state => {
    const custId = entity(state.customers, state.session.activeCustomerId ?? '').id;
    actor(state, 'CUSTOMER', custId);
    validDate(input.neededDate, state.demoNow);
    check(input.productName.trim() && Number.isSafeInteger(input.quantityKg) && input.quantityKg > 0, 'Nhập mặt hàng và khối lượng hợp lệ.');
    (state.harvestRequests ??= []).push({ ...input, productName: input.productName.trim(), id: remoteReqId || `REQ-${state.nextId++}`, customerId: custId });
  });
}
