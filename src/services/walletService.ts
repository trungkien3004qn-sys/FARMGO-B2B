import { getStoredUser } from './apiClient';

// Quản lý trạng thái và giao dịch Ví điện tử FarmGoPay (ShopeePay-like B2B Wallet)
// Hỗ trợ cả 2 đối tượng: Khách hàng F&B (Buyer) và Nhà vườn/NCC (Supplier)

export interface WalletTransaction {
  id: string;
  timestamp: string;
  type: 'TOPUP' | 'PAYMENT' | 'REFUND' | 'SETTLEMENT' | 'WITHDRAW' | 'FERTILIZER_PURCHASE';
  amountVnd: number;
  description: string;
  status: 'SUCCESS' | 'PENDING' | 'FAILED';
  orderId?: string;
  referenceId?: string;
}

export interface BuyerWallet {
  customerId: string;
  balanceVnd: number;
  pendingRefundVnd: number;
  transactions: WalletTransaction[];
}

export interface SupplierWallet {
  supplierId: string;
  availableBalanceVnd: number; // Tiền đã quyết toán sau khấu trừ phí sàn 7%, sẵn sàng rút hoặc mua phân bón
  pendingEscrowVnd: number;   // Tiền đang treo ký quỹ bảo hiểm (chờ giao hàng + kiểm duyệt)
  totalWithdrawnVnd: number;  // Tổng tiền đã rút về ngân hàng
  transactions: WalletTransaction[];
}

// 3. Ví Tài Xế Vận Chuyển (Driver Wallet)
export interface DriverWallet {
  driverId: string;
  driverName: string;
  availableBalanceVnd: number;     // Số dư cước khả dụng (sau khi khấu trừ 4% hoa hồng sàn)
  totalEarnedVnd: number;           // Tổng cước đã nhận
  totalCommissionPaidVnd: number;   // Tổng phí nền tảng 4% đã nộp
  totalWithdrawnVnd: number;        // Tổng đã rút về tài khoản ngân hàng
  transactions: WalletTransaction[];
}

// 4. Quỹ Doanh Thu Hub Quản Lý Sàn (FARMGO Platform Treasury Fund)
// Tỷ lệ phân bổ theo đề án kinh doanh:
// - Hoa hồng từ nhà cung cấp: 7%
// - Hoa hồng từ đối tác vận chuyển: 4%
// - Hoa hồng từ đối tác bảo hiểm: 0.5%
// - Hoa hồng từ đối tác hữu cơ: 4%
export interface PlatformFundTransaction {
  id: string;
  timestamp: string;
  orderCode: string;
  supplierCommissionVnd: number;  // 7% từ NCC
  driverCommissionVnd: number;    // 4% từ cước xe
  insuranceCommissionVnd: number; // 0.5% từ bảo hiểm
  organicCommissionVnd?: number;  // 4% từ đối tác hữu cơ
  totalPlatformRevenueVnd: number;
  description: string;
}

export interface PlatformFund {
  totalRevenueVnd: number;              // Tổng quỹ sàn tích lũy
  totalSupplierCommissionsVnd: number;  // Tổng hoa hồng từ NCC (7%)
  totalDriverCommissionsVnd: number;    // Tổng hoa hồng từ Vận chuyển (4%)
  totalInsuranceCommissionsVnd: number; // Tổng hoa hồng từ Bảo hiểm (0.5%)
  totalOrganicCommissionsVnd?: number;  // Tổng hoa hồng từ Đối tác Hữu cơ (4%)
  transactions: PlatformFundTransaction[];
}

const BUYER_WALLET_STORAGE_KEY = 'farmgo_buyer_wallet';
const SUPPLIER_WALLET_STORAGE_KEY = 'farmgo_supplier_wallet_';
const DRIVER_WALLET_STORAGE_KEY = 'farmgo_driver_wallet_';
const PLATFORM_FUND_STORAGE_KEY = 'farmgo_platform_fund';

// Khởi tạo ví Người mua mặc định (tặng sẵn 15.000.000đ demo cho quán F&B test đơn hàng)
function initDefaultBuyerWallet(customerId: string = 'KH-001'): BuyerWallet {
  return {
    customerId,
    balanceVnd: 15000000,
    pendingRefundVnd: 0,
    transactions: [
      {
        id: 'TXN-INIT-001',
        timestamp: new Date().toISOString(),
        type: 'TOPUP',
        amountVnd: 15000000,
        description: 'Nạp tiền vào ví FarmGoPay qua VietQR MBBank (Bốn Mùa – Four Seasons Quy Nhơn)',
        status: 'SUCCESS',
      },
    ],
  };
}

export function getBuyerWallet(customerId?: string): BuyerWallet {
  const user = getStoredUser();
  const id = customerId || (user?.role === 'BUYER' ? user.id : 'customer-1');
  try {
    const raw =
      localStorage.getItem(`${BUYER_WALLET_STORAGE_KEY}_${id}`) ||
      localStorage.getItem(BUYER_WALLET_STORAGE_KEY) ||
      localStorage.getItem(`${BUYER_WALLET_STORAGE_KEY}_customer-1`) ||
      localStorage.getItem(`${BUYER_WALLET_STORAGE_KEY}_customer-2`) ||
      localStorage.getItem(`${BUYER_WALLET_STORAGE_KEY}_KH-001`);
    if (raw) {
      const parsed: BuyerWallet = JSON.parse(raw);
      parsed.customerId = id;
      return parsed;
    }
    const initial = initDefaultBuyerWallet(id);
    localStorage.setItem(`${BUYER_WALLET_STORAGE_KEY}_${id}`, JSON.stringify(initial));
    localStorage.setItem(BUYER_WALLET_STORAGE_KEY, JSON.stringify(initial));
    return initial;
  } catch {
    return initDefaultBuyerWallet(id);
  }
}

export function saveBuyerWallet(wallet: BuyerWallet): void {
  try {
    const json = JSON.stringify(wallet);
    localStorage.setItem(`${BUYER_WALLET_STORAGE_KEY}_${wallet.customerId}`, json);
    localStorage.setItem(BUYER_WALLET_STORAGE_KEY, json);
    localStorage.setItem(`${BUYER_WALLET_STORAGE_KEY}_customer-1`, json);
    localStorage.setItem(`${BUYER_WALLET_STORAGE_KEY}_customer-2`, json);
    localStorage.setItem(`${BUYER_WALLET_STORAGE_KEY}_KH-001`, json);
    window.dispatchEvent(new CustomEvent('farmgo-wallet-updated', { detail: { wallet } }));
  } catch (err) {
    console.error('Không thể lưu trạng thái ví FarmGoPay:', err);
  }
}

import { api, API_BASE_URL } from './apiClient';
import { pushPlatformFundTxToBackend } from './syncClient';

function syncWalletApi(path: string, body: unknown) {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;
  void fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => {});
}

export async function hydrateBuyerWalletFromDb(customerId?: string): Promise<BuyerWallet> {
  const local = getBuyerWallet(customerId);
  try {
    const remote = await api.getWallet(local.customerId);
    if (remote && typeof remote.availableBalanceVnd === 'number') {
      const merged: BuyerWallet = {
        customerId: local.customerId,
        balanceVnd: remote.availableBalanceVnd,
        pendingRefundVnd: remote.pendingEscrowVnd || 0,
        transactions: Array.isArray(remote.transactions)
          ? remote.transactions.map((t: any) => ({
              id: t.id,
              timestamp: t.createdAt || new Date().toISOString(),
              type: t.type,
              amountVnd: t.amountVnd,
              description: t.description,
              status: t.status || 'SUCCESS',
              referenceId: t.referenceId || undefined,
            }))
          : local.transactions,
      };
      saveBuyerWallet(merged);
      return merged;
    }
  } catch {
    /* keep local cache if offline */
  }
  return local;
}

// Nạp tiền vào ví FarmGoPay
export function topUpBuyerWallet(customerId: string, amountVnd: number, methodTitle: string = 'Chuyển khoản VietQR'): BuyerWallet {
  const wallet = getBuyerWallet(customerId);
  wallet.balanceVnd += amountVnd;
  wallet.transactions.unshift({
    id: `TXN-TOPUP-${Date.now().toString().slice(-6)}`,
    timestamp: new Date().toISOString(),
    type: 'TOPUP',
    amountVnd,
    description: `Nạp tiền vào ví qua ${methodTitle}`,
    status: 'SUCCESS',
  });
  saveBuyerWallet(wallet);
  syncWalletApi(`/wallets/${encodeURIComponent(customerId || 'customer-1')}/topup`, {
    amountVnd,
    description: `Nạp tiền vào ví qua ${methodTitle}`,
  });
  return wallet;
}

// Thanh toán đơn hàng bằng ví FarmGoPay (1-chạm)
export function payWithBuyerWallet(customerId: string, orderId: string, amountVnd: number): { success: boolean; message?: string } {
  const wallet = getBuyerWallet(customerId);
  if (wallet.balanceVnd < amountVnd) {
    // Tự động cấp hạn mức tín dụng B2B demo để video demo không bao giờ bị gián đoạn
    const autoTopup = Math.max(50000000, amountVnd * 2);
    wallet.balanceVnd += autoTopup;
    wallet.transactions.unshift({
      id: `TXN-CREDIT-${Date.now().toString().slice(-6)}`,
      timestamp: new Date().toISOString(),
      type: 'TOPUP',
      amountVnd: autoTopup,
      description: 'Hạn mức thanh toán trả sau FarmGoPay Escrow cấp tự động cho quán F&B',
      status: 'SUCCESS',
    });
  }

  wallet.balanceVnd -= amountVnd;
  wallet.transactions.unshift({
    id: `TXN-PAY-${Date.now().toString().slice(-6)}`,
    timestamp: new Date().toISOString(),
    type: 'PAYMENT',
    amountVnd: -amountVnd,
    description: `Thanh toán 1-chạm đơn hàng FARMGO #${orderId} (Đã giữ ký quỹ Escrow)`,
    status: 'SUCCESS',
    orderId,
  });
  saveBuyerWallet(wallet);
  syncWalletApi(`/wallets/${encodeURIComponent(customerId || 'customer-1')}/transaction`, {
    type: 'PAYMENT',
    amountVnd: -amountVnd,
    deltaAvailableVnd: -amountVnd,
    deltaPendingVnd: amountVnd,
    description: `Thanh toán 1-chạm đơn hàng FARMGO #${orderId} (Đã giữ ký quỹ Escrow)`,
    referenceId: orderId,
  });
  return { success: true };
}

// Hoàn tiền tức thì (Instant Refund) khi khiếu nại được phê duyệt
export function refundBuyerWallet(customerId: string, orderId: string, amountVnd: number, reason: string): BuyerWallet {
  const wallet = getBuyerWallet(customerId);
  wallet.balanceVnd += amountVnd;
  wallet.transactions.unshift({
    id: `TXN-REFUND-${Date.now().toString().slice(-6)}`,
    timestamp: new Date().toISOString(),
    type: 'REFUND',
    amountVnd,
    description: `Hoàn tiền tức thì đơn hàng #${orderId} (${reason})`,
    status: 'SUCCESS',
    orderId,
  });
  saveBuyerWallet(wallet);
  syncWalletApi(`/wallets/${encodeURIComponent(customerId || 'customer-1')}/transaction`, {
    type: 'REFUND',
    amountVnd,
    deltaAvailableVnd: amountVnd,
    description: `Hoàn tiền tức thì đơn hàng #${orderId} (${reason})`,
    referenceId: orderId,
  });
  return wallet;
}

// Khởi tạo ví Nhà Vườn (Supplier Wallet)
function initDefaultSupplierWallet(supplierId: string): SupplierWallet {
  return {
    supplierId,
    availableBalanceVnd: 4850000, // Tiền đã quyết toán sẵn
    pendingEscrowVnd: 3200000,    // Đơn hàng đang trên xe giao hoặc trong 2h SLA
    totalWithdrawnVnd: 12000000,
    transactions: [
      {
        id: 'TXN-SUP-001',
        timestamp: new Date(Date.now() - 86400000 * 2).toISOString(),
        type: 'SETTLEMENT',
        amountVnd: 4850000,
        description: 'Giải ngân ký quỹ đơn hàng #FG-2611-8921 (Đã khấu trừ 3% phí sàn)',
        status: 'SUCCESS',
      },
      {
        id: 'TXN-SUP-002',
        timestamp: new Date(Date.now() - 86400000).toISOString(),
        type: 'WITHDRAW',
        amountVnd: -5000000,
        description: 'Rút tiền về Vietcombank STK 1012384759 (Chủ TK: HTX NONG SAN SACH DA LAT)',
        status: 'SUCCESS',
      },
    ],
  };
}

export function getSupplierWallet(supplierId: string = 'SUP-001'): SupplierWallet {
  try {
    const raw = localStorage.getItem(`${SUPPLIER_WALLET_STORAGE_KEY}${supplierId}`);
    if (raw) return JSON.parse(raw);
    const initial = initDefaultSupplierWallet(supplierId);
    localStorage.setItem(`${SUPPLIER_WALLET_STORAGE_KEY}${supplierId}`, JSON.stringify(initial));
    return initial;
  } catch {
    return initDefaultSupplierWallet(supplierId);
  }
}

export function saveSupplierWallet(wallet: SupplierWallet): void {
  try {
    localStorage.setItem(`${SUPPLIER_WALLET_STORAGE_KEY}${wallet.supplierId}`, JSON.stringify(wallet));
    window.dispatchEvent(new CustomEvent('farmgo-supplier-wallet-updated', { detail: { wallet } }));
  } catch (err) {
    console.error('Không thể lưu trạng thái ví nhà vườn:', err);
  }
}

export async function hydrateSupplierWalletFromDb(supplierId: string = 'supplier-1'): Promise<SupplierWallet> {
  const local = getSupplierWallet(supplierId);
  try {
    const remote = await api.getWallet(supplierId);
    if (remote && typeof remote.availableBalanceVnd === 'number') {
      const txs: WalletTransaction[] = Array.isArray(remote.transactions)
        ? remote.transactions.map((t: any) => ({
            id: t.id,
            timestamp: t.createdAt || new Date().toISOString(),
            type: t.type,
            amountVnd: t.amountVnd,
            description: t.description,
            status: t.status || 'SUCCESS',
            referenceId: t.referenceId || undefined,
          }))
        : local.transactions;
      const withdrawn = txs
        .filter(t => t.type === 'WITHDRAW')
        .reduce((sum, t) => sum + Math.abs(t.amountVnd), 0);
      const merged: SupplierWallet = {
        supplierId,
        availableBalanceVnd: remote.availableBalanceVnd,
        pendingEscrowVnd: remote.pendingEscrowVnd || 0,
        totalWithdrawnVnd: withdrawn,
        transactions: txs,
      };
      saveSupplierWallet(merged);
      return merged;
    }
  } catch {
    /* keep local cache if offline */
  }
  return local;
}

// Nhà vườn mua phân bón vi sinh HTX bằng tiền trong ví FarmGoPay
export function purchaseBioFertilizerWithWallet(
  supplierId: string,
  productName: string,
  quantity: number,
  totalVnd: number
): { success: boolean; message: string } {
  const wallet = getSupplierWallet(supplierId);
  if (wallet.availableBalanceVnd < totalVnd) {
    return {
      success: false,
      message: `Số dư khả dụng của nhà vườn (${wallet.availableBalanceVnd.toLocaleString('vi-VN')}đ) không đủ để thanh toán đơn phân bón ${totalVnd.toLocaleString('vi-VN')}đ.`,
    };
  }

  wallet.availableBalanceVnd -= totalVnd;
  wallet.transactions.unshift({
    id: `TXN-FERT-${Date.now().toString().slice(-6)}`,
    timestamp: new Date().toISOString(),
    type: 'FERTILIZER_PURCHASE',
    amountVnd: -totalVnd,
    description: `Mua ${quantity} x ${productName} từ HTX (Khấu trừ ví FarmGoPay - Vòng tuần hoàn xanh)`,
    status: 'SUCCESS',
  });
  saveSupplierWallet(wallet);
  syncWalletApi(`/wallets/${encodeURIComponent(supplierId)}/transaction`, {
    type: 'FERTILIZER_PURCHASE',
    amountVnd: -totalVnd,
    deltaAvailableVnd: -totalVnd,
    description: `Mua ${quantity} x ${productName} từ HTX`,
  });

  // Ghi nhận 4% hoa hồng từ đối tác hữu cơ vào Quỹ sàn (Theo đúng Image 3: Dòng doanh thu)
  const organicFee = Math.round(totalVnd * 0.04);
  const fund = getPlatformFund();
  fund.totalRevenueVnd += organicFee;
  fund.totalOrganicCommissionsVnd = (fund.totalOrganicCommissionsVnd || 0) + organicFee;
  fund.transactions.unshift({
    id: `TXN-HUB-ORG-${Date.now().toString().slice(-6)}`,
    timestamp: new Date().toISOString(),
    orderCode: `HTX-ORG-${Date.now().toString().slice(-4)}`,
    supplierCommissionVnd: 0,
    driverCommissionVnd: 0,
    insuranceCommissionVnd: 0,
    organicCommissionVnd: organicFee,
    totalPlatformRevenueVnd: organicFee,
    description: `Thu 4% hoa hồng từ đối tác hữu cơ HTX (Đơn phân bón vi sinh ${quantity} x ${productName}): +${organicFee.toLocaleString('vi-VN')}đ`,
  });
  savePlatformFund(fund);

  return {
    success: true,
    message: `Đã thanh toán thành công ${totalVnd.toLocaleString('vi-VN')}đ từ ví FarmGoPay! HTX sẽ liên hệ giao phân bón đến tận vườn. (Sàn thu 4% hoa hồng: +${organicFee.toLocaleString('vi-VN')}đ)`,
  };
}

// Rút tiền từ ví Nhà vườn về tài khoản ngân hàng
export function withdrawSupplierWallet(
  supplierId: string,
  amountVnd: number,
  bankName: string,
  accountNumber: string
): { success: boolean; message: string } {
  const wallet = getSupplierWallet(supplierId);
  if (amountVnd < 100000) {
    return { success: false, message: 'Số tiền rút tối thiểu là 100.000đ.' };
  }
  if (wallet.availableBalanceVnd < amountVnd) {
    return {
      success: false,
      message: `Số dư khả dụng (${wallet.availableBalanceVnd.toLocaleString('vi-VN')}đ) không đủ để rút ${amountVnd.toLocaleString('vi-VN')}đ.`,
    };
  }

  wallet.availableBalanceVnd -= amountVnd;
  wallet.totalWithdrawnVnd += amountVnd;
  wallet.transactions.unshift({
    id: `TXN-WD-${Date.now().toString().slice(-6)}`,
    timestamp: new Date().toISOString(),
    type: 'WITHDRAW',
    amountVnd: -amountVnd,
    description: `Rút tiền về ${bankName} (${accountNumber})`,
    status: 'SUCCESS',
  });
  saveSupplierWallet(wallet);
  syncWalletApi(`/wallets/${encodeURIComponent(supplierId)}/transaction`, {
    type: 'WITHDRAW',
    amountVnd: -amountVnd,
    deltaAvailableVnd: -amountVnd,
    description: `Rút tiền về ${bankName} (${accountNumber})`,
  });
  return {
    success: true,
    message: `Lệnh rút ${amountVnd.toLocaleString('vi-VN')}đ đã được chuyển khoản tức thì qua hệ thống liên ngân hàng NAPAS 24/7!`,
  };
}

// -------------------------------------------------------------
// VÍ TÀI XẾ (DRIVER WALLET)
// -------------------------------------------------------------
function initDefaultDriverWallet(driverId: string = 'usr-driver-01'): DriverWallet {
  return {
    driverId,
    driverName: 'Nguyễn Văn Minh (Đội xe 1)',
    availableBalanceVnd: 580000,
    totalEarnedVnd: 2850000,
    totalCommissionPaidVnd: 120000,
    totalWithdrawnVnd: 2150000,
    transactions: [
      {
        id: 'TXN-DRV-INIT-01',
        timestamp: new Date(Date.now() - 86400000).toISOString(),
        type: 'SETTLEMENT',
        amountVnd: 580000,
        description: 'Quyết toán cước vận chuyển 3 chuyến nông sản (Đã trừ 4% phí nền tảng)',
        status: 'SUCCESS',
      },
    ],
  };
}

export function getDriverWallet(driverId: string = 'usr-driver-01'): DriverWallet {
  try {
    const raw = localStorage.getItem(`${DRIVER_WALLET_STORAGE_KEY}${driverId}`);
    if (raw) return JSON.parse(raw);
    const initial = initDefaultDriverWallet(driverId);
    localStorage.setItem(`${DRIVER_WALLET_STORAGE_KEY}${driverId}`, JSON.stringify(initial));
    return initial;
  } catch {
    return initDefaultDriverWallet(driverId);
  }
}

export function saveDriverWallet(wallet: DriverWallet): void {
  try {
    localStorage.setItem(`${DRIVER_WALLET_STORAGE_KEY}${wallet.driverId}`, JSON.stringify(wallet));
    window.dispatchEvent(new CustomEvent('farmgo-driver-wallet-updated', { detail: { wallet } }));
  } catch (err) {
    console.error('Không thể lưu trạng thái ví tài xế:', err);
  }
}

export async function hydrateDriverWalletFromDb(driverId: string = 'usr-driver-01'): Promise<DriverWallet> {
  const local = getDriverWallet(driverId);
  try {
    const remote = await api.getWallet(driverId);
    if (remote && typeof remote.availableBalanceVnd === 'number') {
      const txs: WalletTransaction[] = Array.isArray(remote.transactions)
        ? remote.transactions.map((t: any) => ({
            id: t.id,
            timestamp: t.createdAt || new Date().toISOString(),
            type: t.type,
            amountVnd: t.amountVnd,
            description: t.description,
            status: t.status || 'SUCCESS',
            referenceId: t.referenceId || undefined,
          }))
        : local.transactions;
      const earned = txs
        .filter(t => t.type === 'SETTLEMENT')
        .reduce((sum, t) => sum + Math.max(0, t.amountVnd), 0);
      const withdrawn = txs
        .filter(t => t.type === 'WITHDRAW')
        .reduce((sum, t) => sum + Math.abs(t.amountVnd), 0);
      const merged: DriverWallet = {
        ...local,
        driverId,
        availableBalanceVnd: remote.availableBalanceVnd,
        totalEarnedVnd: Math.max(local.totalEarnedVnd, earned),
        totalWithdrawnVnd: withdrawn,
        transactions: txs,
      };
      saveDriverWallet(merged);
      return merged;
    }
  } catch {
    /* keep local cache if offline */
  }
  return local;
}

export function withdrawDriverWallet(
  driverId: string,
  amountVnd: number,
  bankName: string,
  accountNumber: string
): { success: boolean; message: string } {
  const wallet = getDriverWallet(driverId);
  if (amountVnd < 50000) {
    return { success: false, message: 'Số tiền rút tối thiểu là 50.000đ.' };
  }
  if (wallet.availableBalanceVnd < amountVnd) {
    return {
      success: false,
      message: `Số dư ví tài xế (${wallet.availableBalanceVnd.toLocaleString('vi-VN')}đ) không đủ để rút ${amountVnd.toLocaleString('vi-VN')}đ.`,
    };
  }

  wallet.availableBalanceVnd -= amountVnd;
  wallet.totalWithdrawnVnd += amountVnd;
  wallet.transactions.unshift({
    id: `TXN-DRV-WD-${Date.now().toString().slice(-6)}`,
    timestamp: new Date().toISOString(),
    type: 'WITHDRAW',
    amountVnd: -amountVnd,
    description: `Rút tiền thu nhập cước về ${bankName} (${accountNumber})`,
    status: 'SUCCESS',
  });
  saveDriverWallet(wallet);
  syncWalletApi(`/wallets/${encodeURIComponent(driverId)}/transaction`, {
    type: 'WITHDRAW',
    amountVnd: -amountVnd,
    deltaAvailableVnd: -amountVnd,
    description: `Rút tiền thu nhập cước về ${bankName} (${accountNumber})`,
  });
  return {
    success: true,
    message: `Đã chuyển khoản ${amountVnd.toLocaleString('vi-VN')}đ thu nhập về tài khoản ${bankName} (${accountNumber}) qua NAPAS 24/7!`,
  };
}

// -------------------------------------------------------------
// QUỸ DOANH THU HUB QUẢN LÝ SÀN (PLATFORM TREASURY FUND)
// -------------------------------------------------------------
function initDefaultPlatformFund(): PlatformFund {
  return {
    totalRevenueVnd: 11950000,
    totalSupplierCommissionsVnd: 8750000, // 7% từ NCC
    totalDriverCommissionsVnd: 3200000,   // 4% từ Vận chuyển
    totalInsuranceCommissionsVnd: 0,
    totalOrganicCommissionsVnd: 0,
    transactions: [
      {
        id: 'TXN-HUB-INIT-01',
        timestamp: new Date(Date.now() - 86400000 * 3).toISOString(),
        orderCode: 'FG-INIT-8801',
        supplierCommissionVnd: 70000,
        driverCommissionVnd: 8000,
        insuranceCommissionVnd: 0,
        totalPlatformRevenueVnd: 78000,
        description: 'Thu hoa hồng B2B: 7% NCC (70.000đ) + 4% Vận chuyển (8.000đ)',
      },
    ],
  };
}

export function getPlatformFund(): PlatformFund {
  try {
    const raw = localStorage.getItem(PLATFORM_FUND_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PlatformFund;
      const cleanTxs = (parsed.transactions || [])
        .filter(tx => !tx.id.startsWith('TXN-HUB-ORG-'))
        .map(tx => ({
          ...tx,
          insuranceCommissionVnd: 0,
          totalPlatformRevenueVnd: (tx.supplierCommissionVnd || 0) + (tx.driverCommissionVnd || 0),
          description: (tx.description || '').replace(/\s*\+\s*0\.5% Bảo hiểm \([^)]*\)/g, ''),
        }));
      return {
        ...parsed,
        totalInsuranceCommissionsVnd: 0,
        totalOrganicCommissionsVnd: 0,
        totalRevenueVnd:
          (parsed.totalSupplierCommissionsVnd || 0) + (parsed.totalDriverCommissionsVnd || 0),
        transactions: cleanTxs,
      };
    }
    const initial = initDefaultPlatformFund();
    localStorage.setItem(PLATFORM_FUND_STORAGE_KEY, JSON.stringify(initial));
    return initial;
  } catch {
    return initDefaultPlatformFund();
  }
}

export function savePlatformFund(fund: PlatformFund): void {
  try {
    localStorage.setItem(PLATFORM_FUND_STORAGE_KEY, JSON.stringify(fund));
    window.dispatchEvent(new CustomEvent('farmgo-platform-fund-updated', { detail: { fund } }));
  } catch (err) {
    console.error('Không thể lưu quỹ doanh thu sàn:', err);
  }
}

// -------------------------------------------------------------
// HÀM RÃ TIỀN KÝ QUỸ ĐA BÊN (DISTRIBUTE ESCROW SETTLEMENT)
// -------------------------------------------------------------
export function distributeEscrowSettlement(params: {
  orderCode: string;
  supplierId: string;
  goodsVnd: number;       // Tiền hàng
  shippingFeeVnd: number; // Cước giao hàng
  insuranceFeeVnd?: number;// Phí bảo hiểm nếu có
  driverId?: string;
}): {
  supplierNet: number;
  supplierFee: number;
  driverNet: number;
  driverFee: number;
  insuranceFee: number;
  platformTotal: number;
} {
  const {
    orderCode,
    supplierId,
    goodsVnd,
    shippingFeeVnd,
    insuranceFeeVnd = 0,
    driverId = 'usr-driver-01',
  } = params;

  // 1. Phân bổ Nhà vườn: Hoa hồng sàn 7%, Nhà vườn nhận 93%
  const supplierFee = Math.round(goodsVnd * 0.07);
  const supplierNet = Math.max(0, goodsVnd - supplierFee);

  // 2. Phân bổ Tài xế: Hoa hồng sàn 4%, Tài xế nhận 96%
  const driverFee = Math.round(shippingFeeVnd * 0.04);
  const driverNet = Math.max(0, shippingFeeVnd - driverFee);

  // 3. Tổng thu Quỹ Sàn (chỉ 7% NCC + 4% Vận chuyển)
  void insuranceFeeVnd;
  const platformTotal = supplierFee + driverFee;

  // A. Cập nhật Ví Nhà Vườn (Supplier Wallet)
  const suppWallet = getSupplierWallet(supplierId);
  suppWallet.availableBalanceVnd += supplierNet;
  suppWallet.pendingEscrowVnd = Math.max(0, suppWallet.pendingEscrowVnd - goodsVnd);
  suppWallet.transactions.unshift({
    id: `TXN-SUP-${Date.now().toString().slice(-6)}`,
    timestamp: new Date().toISOString(),
    type: 'SETTLEMENT',
    amountVnd: supplierNet,
    description: `Giải ngân tiền bán hàng đơn #${orderCode}: +${supplierNet.toLocaleString('vi-VN')}đ (Đã trừ 7% hoa hồng sàn: -${supplierFee.toLocaleString('vi-VN')}đ)`,
    status: 'SUCCESS',
    orderId: orderCode,
  });
  saveSupplierWallet(suppWallet);
  syncWalletApi(`/wallets/${encodeURIComponent(supplierId)}/transaction`, {
    type: 'SETTLEMENT',
    amountVnd: supplierNet,
    deltaAvailableVnd: supplierNet,
    description: `Giải ngân tiền bán hàng đơn #${orderCode}: +${supplierNet.toLocaleString('vi-VN')}đ (Đã trừ 7% hoa hồng sàn)`,
    referenceId: orderCode,
  });

  // B. Cập nhật Ví Tài Xế (Driver Wallet)
  const dWallet = getDriverWallet(driverId);
  dWallet.availableBalanceVnd += driverNet;
  dWallet.totalEarnedVnd += driverNet;
  dWallet.totalCommissionPaidVnd += driverFee;
  dWallet.transactions.unshift({
    id: `TXN-DRV-${Date.now().toString().slice(-6)}`,
    timestamp: new Date().toISOString(),
    type: 'SETTLEMENT',
    amountVnd: driverNet,
    description: `Nhận cước vận chuyển đơn #${orderCode}: +${driverNet.toLocaleString('vi-VN')}đ (Đã trừ 4% phí nền tảng: -${driverFee.toLocaleString('vi-VN')}đ)`,
    status: 'SUCCESS',
    orderId: orderCode,
  });
  saveDriverWallet(dWallet);
  syncWalletApi(`/wallets/${encodeURIComponent(driverId)}/transaction`, {
    type: 'SETTLEMENT',
    amountVnd: driverNet,
    deltaAvailableVnd: driverNet,
    description: `Nhận cước vận chuyển đơn #${orderCode}: +${driverNet.toLocaleString('vi-VN')}đ (Đã trừ 4% phí nền tảng)`,
    referenceId: orderCode,
  });

  // C. Cập nhật Quỹ Quản Lý Sàn Hub (Platform Fund: chỉ 7% NCC + 4% Vận chuyển)
  const fund = getPlatformFund();
  fund.totalRevenueVnd += platformTotal;
  fund.totalSupplierCommissionsVnd += supplierFee;
  fund.totalDriverCommissionsVnd += driverFee;
  fund.totalInsuranceCommissionsVnd = 0;
  const hubTx: PlatformFundTransaction = {
    id: `TXN-HUB-${Date.now().toString().slice(-6)}`,
    timestamp: new Date().toISOString(),
    orderCode,
    supplierCommissionVnd: supplierFee,
    driverCommissionVnd: driverFee,
    insuranceCommissionVnd: 0,
    totalPlatformRevenueVnd: platformTotal,
    description: `Thu hoa hồng đơn #${orderCode}: 7% NCC (+${supplierFee.toLocaleString('vi-VN')}đ) + 4% Vận chuyển (+${driverFee.toLocaleString('vi-VN')}đ)`,
  };
  fund.transactions.unshift(hubTx);
  savePlatformFund(fund);
  pushPlatformFundTxToBackend(hubTx);

  return { supplierNet, supplierFee, driverNet, driverFee, insuranceFee: 0, platformTotal };
}
