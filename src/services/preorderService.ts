import { mutate as mutateDemo, readState } from '../store/demoStore';
import { actor, check, entity, photo } from './governanceService';
import { payWithBuyerWallet, refundBuyerWallet } from './walletService';
import { api } from './apiClient';
import { getActiveUserForRole } from './authService';
import { markJourneyCancelled, sellerConfirmPacking, syncAllJourneysFromBackend } from './orderJourneyService';
import type { HarvestLot, HarvestRequest, NewHarvestLot, Preorder } from '../types/preorder';
import type { DemoState } from '../mocks/seed';

const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' });
export const preorderOtp = '000000';
export const depositFor = (total: number) => Math.round(total / 10);
export const saleableKg = (expected: number, loss: number) => expected - Math.ceil(expected * loss / 100);
export const depositedFor = (orders: Preorder[], lotId: string) =>
  orders.filter(order => order.lotId === lotId && (order.status === 'DEPOSITED' || order.status === 'SELLER_ACCEPTED' || order.status === 'SELLER_CONFIRMED'));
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

async function hydratePreorderMarket(): Promise<void> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;
  try {
    const remote = await api.getPreorderMarket();
    if (!remote) return;
    await mutate('DATA_CHANGED', state => {
      const lotMap = new Map<string, HarvestLot>();
      for (const l of lotsFor(state)) lotMap.set(l.id, l);
      for (const l of (remote.lots || [])) {
        lotMap.set(l.id, {
          id: l.id,
          supplierId: l.supplierId,
          productId: l.productId,
          productName: l.productName,
          title: l.title,
          region: l.region,
          grade: l.grade || 'Loại 1',
          color: (l.color as 'gold' | 'green' | 'red') || 'green',
          postedAt: l.postedAt,
          harvestDate: l.harvestDate,
          pricePerKg: l.pricePerKg,
          expectedKg: l.expectedKg,
          lossPercent: l.lossPercent,
          imageUrl: l.imageUrl || undefined,
          completedAt: l.completedAt || undefined,
        });
      }
      state.harvestLots = [...lotMap.values()];

      const orderMap = new Map<string, Preorder>();
      for (const o of (state.preorders ?? [])) orderMap.set(o.id, o);
      for (const o of (remote.orders || [])) {
        orderMap.set(o.id, {
          id: o.id,
          lotId: o.lotId,
          customerId: o.customerId,
          quantityKg: o.quantityKg,
          pricePerKg: o.pricePerKg,
          totalVnd: o.totalVnd,
          depositVnd: o.depositVnd,
          requestKey: o.requestKey,
          status: o.status,
          verification: o.verification || undefined,
          depositedAt: o.depositedAt || undefined,
          cancelReason: o.cancelReason || undefined,
          cancelledAt: o.cancelledAt || undefined,
          cancelledBy: o.cancelledBy || undefined,
        });
      }
      state.preorders = [...orderMap.values()];

      const reqMap = new Map<string, HarvestRequest>();
      for (const r of (state.harvestRequests ?? [])) reqMap.set(r.id, r);
      for (const r of (remote.requests || [])) {
        reqMap.set(r.id, {
          id: r.id,
          customerId: r.customerId,
          productName: r.productName,
          quantityKg: r.quantityKg,
          neededDate: r.targetDate || r.neededDate || '',
          note: r.note || '',
        });
      }
      state.harvestRequests = [...reqMap.values()];
    });
  } catch {
    /* Fallback to local demoStore when offline */
  }
}

export async function getPreorderMarket(view: 'buyer' | 'seller') {
  await hydratePreorderMarket();
  const state = readState();
  const seller = view === 'seller';
  const activeUser = getActiveUserForRole(seller ? 'SUPPLIER' : 'BUYER');
  const own = activeUser?.id || (seller ? state.session.activeSupplierId : state.session.activeCustomerId);

  const allLots = lotsFor(state);
  const allOrders = state.preorders ?? [];
  const allRequests = state.harvestRequests ?? [];

  const orders = allOrders;
  const owned = orders.filter(order => order.customerId === own);
  const lots = allLots.filter(lot =>
    seller ? lot.supplierId === own : !lot.completedAt || owned.some(order => order.lotId === lot.id)
  );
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
    requests: allRequests.filter(request => seller || request.customerId === own),
  };
}

export async function publishHarvestLot(input: NewHarvestLot) {
  const activeSeller = getActiveUserForRole('SUPPLIER');
  const lot = await mutate('DATA_CHANGED', state => {
    const rawProduct = (input.productId || '').trim();
    check(rawProduct.length > 0, 'Vui lòng nhập tên sản phẩm cho lô hàng.');
    const matchedProduct = state.products.find(
      p => p.id === rawProduct || p.name.toLowerCase() === rawProduct.toLowerCase()
    );
    const supplierId = activeSeller?.id || matchedProduct?.supplierId || state.session.activeSupplierId || 'supplier-1';
    actor(state, 'SUPPLIER', supplierId);
    validDate(input.harvestDate, state.demoNow);
    check(input.title.trim() && input.region.trim(), 'Nhập tên lô và vùng trồng.');
    check(Number.isSafeInteger(input.pricePerKg) && input.pricePerKg > 0 && Number.isSafeInteger(input.expectedKg) &&
      input.expectedKg > 0 && Number.isSafeInteger(input.pricePerKg * input.expectedKg), 'Giá và sản lượng phải là số nguyên dương hợp lệ.');
    check(Number.isInteger(input.lossPercent) && input.lossPercent >= 0 && input.lossPercent < 100 &&
      saleableKg(input.expectedKg, input.lossPercent) > 0, 'Tỷ lệ hao hụt phải để lại ít nhất 1 kg bán được.');
    check(['Loại 1', 'Loại 2'].includes(input.grade) && ['gold', 'green', 'red'].includes(input.color), 'Chọn phân loại và màu lô hợp lệ.');
    if (input.imageUrl) photo(input.imageUrl);
    const productName = matchedProduct?.name || rawProduct;
    const resolvedProductId = matchedProduct?.id || `custom-${Date.now()}`;
    const created = {
      ...input,
      productId: resolvedProductId,
      title: input.title.trim(),
      region: input.region.trim(),
      imageUrl: input.imageUrl || matchedProduct?.imageUrl || '/banners/farmgo-fruit.webp',
      id: `LOT-${Date.now().toString().slice(-6)}`,
      productName,
      supplierId,
      postedAt: state.demoNow,
    };
    (state.harvestLots ??= lotsFor(state)).push(created);
    return created;
  });
  try {
    await api.createHarvestLot(lot);
  } catch {
    /* keep local copy if offline */
  }
  return lot;
}

export async function completeHarvestLot(id: string) {
  await mutate('DATA_CHANGED', state => {
    const lot = (state.harvestLots ??= lotsFor(state)).find(row => row.id === id);
    if (lot) {
      actor(state, 'SUPPLIER', lot.supplierId);
      lot.completedAt ??= state.demoNow;
    }
  });
  try {
    await api.completeHarvestLot(id);
  } catch {
    /* keep local copy if offline */
  }
}

export async function createPreorder(lotId: string, quantityKg: number, requestKey: string) {
  if (!lotsFor(readState()).some(row => row.id === lotId)) {
    await hydratePreorderMarket();
  }
  const activeBuyer = getActiveUserForRole('BUYER');
  const order = await mutate('DATA_CHANGED', state => {
    const customerId = activeBuyer?.id || entity(state.customers, state.session.activeCustomerId ?? '').id;
    actor(state, 'CUSTOMER', customerId);
    const orders = state.preorders ??= [];
    check(requestKey.trim(), 'Thiếu mã yêu cầu.');
    const previous = orders.find(o => o.customerId === customerId && o.requestKey === requestKey);
    if (previous) {
      check(previous.lotId === lotId && previous.quantityKg === quantityKg, 'Mã yêu cầu đã được dùng.');
      return previous;
    }
    const lot = (state.harvestLots ??= lotsFor(state)).find(row => row.id === lotId);
    if (lot) {
      check(!lot.completedAt, 'Lô đã đóng nhận đặt trước.');
      check(Number.isSafeInteger(quantityKg) && quantityKg > 0 &&
        quantityKg <= saleableKg(lot.expectedKg, lot.lossPercent) - reservedKg(depositedFor(orders, lotId)), 'Khối lượng vượt lượng còn lại hoặc không hợp lệ.');
    }
    const pricePerKg = lot?.pricePerKg || 35000;
    const totalVnd = quantityKg * pricePerKg;
    const created: Preorder = {
      id: `FG-PH-${Date.now().toString().slice(-6)}`,
      customerId,
      lotId,
      quantityKg,
      pricePerKg,
      totalVnd,
      depositVnd: depositFor(totalVnd),
      requestKey,
      status: 'PENDING',
    };
    orders.push(created);
    return created;
  });
  try {
    const remoteOrder = await api.createPreorderOrder({
      id: order.id,
      lotId,
      customerId: order.customerId,
      quantityKg,
      requestKey,
    });
    if (remoteOrder?.id) {
      await hydratePreorderMarket();
      return remoteOrder as Preorder;
    }
  } catch {
    /* keep local copy if offline */
  }
  return order;
}

export async function confirmPreorder(id: string, method: 'OTP' | 'QR', code: string) {
  if (!(readState().preorders ?? []).some(row => row.id === id)) {
    await hydratePreorderMarket();
  }
  const order = await mutate('DATA_CHANGED', state => {
    check(method === 'QR' || (method === 'OTP' && code === preorderOtp), 'Mã OTP mô phỏng chưa đúng.');
    const found = (state.preorders ?? []).find(row => row.id === id);
    if (found) {
      actor(state, 'CUSTOMER', found.customerId);
      if (found.status === 'PENDING') {
        found.status = 'CONFIRMED';
        found.verification = method;
      }
      return found;
    }
    return null;
  });
  try {
    const remote = await api.confirmPreorderOrder(id, method);
    if (remote) return remote;
  } catch {
    /* ignore */
  }
  return order;
}

export async function depositPreorder(id: string) {
  const snap = readState();
  const existingOrder = (snap.preorders ?? []).find(row => row.id === id);
  if (!existingOrder || !lotsFor(snap).some(row => row.id === existingOrder.lotId)) {
    await hydratePreorderMarket();
  }
  const order = await mutate('DATA_CHANGED', state => {
    const orders = state.preorders ?? [];
    const found = entity(orders, id);
    actor(state, 'CUSTOMER', found.customerId);
    if (found.status === 'DEPOSITED' || found.status === 'SELLER_ACCEPTED' || found.status === 'SELLER_CONFIRMED') return found;
    check(found.status === 'CONFIRMED', 'Xác nhận đơn trước khi đặt cọc.');
    const lot = entity(lotsFor(state), found.lotId);
    check(!lot.completedAt, 'Lô đã đóng nhận đặt trước.');
    check(found.quantityKg <= saleableKg(lot.expectedKg, lot.lossPercent) - reservedKg(depositedFor(orders, lot.id)),
      'Lượng còn lại không đủ. Chưa ghi nhận tiền cọc.');
    found.status = 'DEPOSITED';
    found.depositedAt = state.demoNow;

    // Trừ 10% tiền cọc ký quỹ từ Ví FarmGoPay của quán F&B
    payWithBuyerWallet(found.customerId, found.id, found.depositVnd);

    return found;
  });
  try {
    await api.depositPreorderOrder(id);
  } catch {
    /* ignore offline */
  }
  return order;
}

export async function createAndDepositPreorder(lotId: string, quantityKg: number, requestKey: string) {
  if (!lotsFor(readState()).some(row => row.id === lotId)) {
    await hydratePreorderMarket();
  }
  const activeBuyer = getActiveUserForRole('BUYER');
  const order = await mutate('DATA_CHANGED', state => {
    const customerId = activeBuyer?.id || entity(state.customers, state.session.activeCustomerId ?? '').id;
    actor(state, 'CUSTOMER', customerId);
    const orders = state.preorders ??= [];
    check(requestKey.trim(), 'Thiếu mã yêu cầu.');
    const previous = orders.find(o => o.customerId === customerId && o.requestKey === requestKey);
    if (previous) {
      check(previous.lotId === lotId && previous.quantityKg === quantityKg, 'Mã yêu cầu đã được dùng.');
      return previous;
    }
    const lot = entity(lotsFor(state), lotId);
    check(!lot.completedAt, 'Lô đã đóng nhận đặt trước.');
    const remaining = saleableKg(lot.expectedKg, lot.lossPercent) - reservedKg(depositedFor(orders, lotId));
    check(
      Number.isSafeInteger(quantityKg) && quantityKg > 0 && quantityKg <= remaining,
      'Khối lượng vượt lượng còn lại hoặc không hợp lệ.'
    );
    const totalVnd = quantityKg * lot.pricePerKg;
    const depositVnd = depositFor(totalVnd);
    const created: Preorder = {
      id: `FG-PH-${Date.now().toString().slice(-6)}`,
      customerId,
      lotId,
      quantityKg,
      pricePerKg: lot.pricePerKg,
      totalVnd,
      depositVnd,
      requestKey,
      status: 'DEPOSITED',
      verification: 'INSTANT',
      depositedAt: state.demoNow,
    };
    orders.push(created);
    payWithBuyerWallet(customerId, created.id, depositVnd);
    return created;
  });
  try {
    const remoteOrder = await api.createAndDepositPreorder({
      id: order.id,
      lotId,
      customerId: order.customerId,
      quantityKg,
      requestKey,
    });
    if (remoteOrder?.id) {
      await hydratePreorderMarket();
      return remoteOrder as Preorder;
    }
  } catch {
    /* keep local copy if offline */
  }
  return order;
}

export async function sellerCancelPreorder(id: string, reason: string) {
  const cleanReason = reason.trim();
  check(cleanReason.length > 0, 'Vui lòng chọn hoặc nhập lý do hủy đơn đặt trước.');
  if (!(readState().preorders ?? []).some(row => row.id === id)) {
    await hydratePreorderMarket();
  }
  let remoteCancelled = false;
  try {
    await api.cancelPreorderOrder(id, cleanReason, 'SUPPLIER');
    remoteCancelled = true;
  } catch (err) {
    if (err instanceof Error && err.message.includes('không thể hủy')) {
      throw err;
    }
  }

  const nowIso = new Date().toISOString();
  markJourneyCancelled(id, cleanReason, nowIso);
  const updated = await mutate('DATA_CHANGED', state => {
    const orders = state.preorders ?? [];
    const found = orders.find(row => row.id === id);
    if (!found) return null;
    check(found.status !== 'SELLER_CONFIRMED', 'Đơn đặt trước đã bàn giao ĐVVC, không thể hủy.');
    const wasDeposited = ['DEPOSITED', 'SELLER_ACCEPTED'].includes(found.status);
    found.status = 'CANCELLED';
    found.cancelReason = cleanReason;
    found.cancelledAt = nowIso;
    found.cancelledBy = 'SUPPLIER';
    if (wasDeposited && found.depositVnd > 0) {
      try {
        refundBuyerWallet(
          found.customerId,
          found.id,
          found.depositVnd,
          `Hoàn cọc 10% do Nhà vườn hủy đơn đặt trước: ${cleanReason}`
        );
      } catch {
        /* ignore wallet refund error */
      }
    }
    return found;
  });
  if (remoteCancelled) {
    await hydratePreorderMarket();
  }
  return updated;
}

export async function sellerAcceptPreorder(id: string) {
  if (!(readState().preorders ?? []).some(row => row.id === id)) {
    await hydratePreorderMarket();
  }
  const updated = await mutate('DATA_CHANGED', state => {
    const orders = state.preorders ?? [];
    const found = orders.find(row => row.id === id);
    if (found && found.status !== 'SELLER_CONFIRMED') {
      found.status = 'SELLER_ACCEPTED';
      return found;
    }
    return null;
  });
  try {
    const remote = await api.sellerAcceptPreorderOrder(id);
    if (remote) return remote;
  } catch {
    /* ignore offline */
  }
  return updated;
}

export async function sellerConfirmPreorder(id: string) {
  if (!(readState().preorders ?? []).some(row => row.id === id)) {
    await hydratePreorderMarket();
  }
  const updated = await mutate('DATA_CHANGED', state => {
    const orders = state.preorders ?? [];
    const found = orders.find(row => row.id === id);
    if (found) {
      found.status = 'SELLER_CONFIRMED';
      return found;
    }
    return null;
  });
  try {
    const remote = await api.sellerConfirmPreorderOrder(id);
    await syncAllJourneysFromBackend();
    if (remote) return remote;
  } catch {
    await sellerConfirmPacking(id, 'Nhà Vườn Chú Sáu', 'Nhà vườn đã chuẩn bị xong hàng cho lô đặt trước, sẵn sàng bàn giao ĐVVC.');
  }
  return updated;
}

export async function submitHarvestRequest(input: Omit<HarvestRequest, 'id' | 'customerId'>) {
  const activeBuyer = getActiveUserForRole('BUYER');
  const created = await mutate('DATA_CHANGED', state => {
    const customerId = activeBuyer?.id || entity(state.customers, state.session.activeCustomerId ?? '').id;
    actor(state, 'CUSTOMER', customerId);
    validDate(input.neededDate, state.demoNow);
    check(input.productName.trim() && Number.isSafeInteger(input.quantityKg) && input.quantityKg > 0, 'Nhập mặt hàng và khối lượng hợp lệ.');
    const req: HarvestRequest = {
      ...input,
      productName: input.productName.trim(),
      id: `REQ-${Date.now().toString().slice(-6)}`,
      customerId,
    };
    (state.harvestRequests ??= []).push(req);
    return req;
  });
  try {
    await api.createHarvestRequest({
      id: created.id,
      customerId: created.customerId,
      productName: created.productName,
      quantityKg: created.quantityKg,
      targetDate: created.neededDate,
      note: created.note,
    });
  } catch {
    /* ignore offline */
  }
  return created;
}
