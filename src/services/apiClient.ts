/**
 * FARMGO B2B Enterprise API Client
 * Kết nối trực tiếp giữa Frontend (cổng 5173) và Backend NestJS (cổng 3000)
 */

const isLocalHost =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  (isLocalHost ? 'http://localhost:3000/api' : 'https://farmgo-b2b.onrender.com/api');

export const API_ORIGIN = API_BASE_URL.replace(/\/api\/?$/, '');

const TOKEN_KEY = 'farmgo_jwt_token';
const USER_KEY = 'farmgo_current_user';

export interface BackendUser {
  id: string;
  email: string;
  name: string;
  role: 'BUYER' | 'SUPPLIER' | 'ADMIN' | 'DRIVER' | 'CARRIER' | 'FERTILIZER';
  companyName?: string;
  taxCode?: string;
  businessLicense?: string;
  phone?: string;
  address?: string;
}

export interface BackendProduct {
  id: string;
  supplierId: string;
  name: string;
  category: string;
  unit: string;
  priceVnd: number;
  stockKg: number;
  origin: string;
  storageTemp?: string;
  shelfLifeDays?: number;
  imageUrl?: string;
  isActive: boolean;
  lotMetaJson?: string | null;
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredAuth(token: string, user: BackendUser) {
  try {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch (err) {
    console.error('Không lưu được auth token:', err);
  }
}

export function getStoredUser(): BackendUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearStoredAuth() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch (err) {
    console.error('Không xóa được auth token:', err);
  }
}

const inflightGets = new Map<string, Promise<any>>();
const getCache = new Map<string, { data: any; expiresAt: number }>();
const GET_CACHE_TTL_MS = 3000;

export function clearApiGetCache() {
  getCache.clear();
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const method = (options.method || 'GET').toUpperCase();
  const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

  if (method !== 'GET') {
    getCache.clear();
  } else {
    const cacheKey = `${token || 'anon'}:${url}`;
    const cached = getCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.data as T;
    }
    const existing = inflightGets.get(cacheKey);
    if (existing) {
      return existing as Promise<T>;
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string>),
    };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const promise = (async () => {
      const signal =
        options.signal ||
        (typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal
          ? AbortSignal.timeout(15000)
          : undefined);
      const response = await fetch(url, { ...options, headers, signal });
      if (!response.ok) {
        let errorMsg = `Lỗi máy chủ (${response.status})`;
        try {
          const errorData = await response.json();
          errorMsg = errorData.message || errorMsg;
        } catch {
          // ignore JSON parse error
        }
        throw new Error(errorMsg);
      }
      const data = await response.json();
      getCache.set(cacheKey, { data, expiresAt: Date.now() + GET_CACHE_TTL_MS });
      return data as T;
    })().finally(() => {
      inflightGets.delete(cacheKey);
    });

    inflightGets.set(cacheKey, promise);
    return promise;
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const signal =
    options.signal ||
    (typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal
      ? AbortSignal.timeout(20000)
      : undefined);

  const response = await fetch(url, { ...options, headers, signal });

  if (!response.ok) {
    let errorMsg = `Lỗi máy chủ (${response.status})`;
    try {
      const errorData = await response.json();
      errorMsg = errorData.message || errorMsg;
    } catch {
      // ignore JSON parse error
    }
    throw new Error(errorMsg);
  }

  return response.json();
}

export const api = {
  // 1. Kiểm tra trạng thái Backend & Supabase PostgreSQL
  async checkHealth(): Promise<boolean> {
    try {
      const res = await fetch(`${API_BASE_URL}/health`, { method: 'GET', signal: AbortSignal.timeout(8000) });
      return res.ok;
    } catch {
      try {
        const fallback = await fetch(`${API_BASE_URL}/auth/accounts`, { method: 'GET', signal: AbortSignal.timeout(8000) });
        return fallback.ok;
      } catch {
        return false;
      }
    }
  },

  // 2. Xác thực & Tài khoản
  async getAccounts(): Promise<BackendUser[]> {
    return request<BackendUser[]>('/auth/accounts');
  },

  async login(email: string, password = '123456') {
    const res = await request<{ message: string; user: BackendUser; accessToken: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setStoredAuth(res.accessToken, res.user);
    return res;
  },

  async register(data: {
    email: string;
    password?: string;
    name: string;
    role: 'BUYER' | 'SUPPLIER' | 'ADMIN' | 'DRIVER' | 'CARRIER' | 'FERTILIZER';
    companyName?: string;
    phone?: string;
    address?: string;
  }) {
    const payload = {
      password: data.password || '123456',
      ...data,
    };
    const res = await request<{ message: string; user: BackendUser; accessToken: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setStoredAuth(res.accessToken, res.user);
    return res;
  },

  async getProfile(): Promise<BackendUser> {
    return request<BackendUser>('/auth/profile');
  },

  // 3. Danh mục sản phẩm
  async getProducts(category?: string, includePending = false): Promise<BackendProduct[]> {
    const params = new URLSearchParams();
    if (category) params.set('category', category);
    if (includePending) params.set('includePending', 'true');
    const query = params.toString() ? `?${params.toString()}` : '';
    return request<BackendProduct[]>(`/products${query}`);
  },

  async getProduct(id: string): Promise<BackendProduct> {
    return request<BackendProduct>(`/products/${id}`);
  },

  async createProduct(productData: any): Promise<BackendProduct> {
    return request<BackendProduct>('/products', {
      method: 'POST',
      body: JSON.stringify(productData),
    });
  },

  async updateProduct(id: string, productData: any): Promise<BackendProduct> {
    return request<BackendProduct>(`/products/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(productData),
    });
  },

  async deleteProduct(id: string): Promise<any> {
    return request(`/products/${id}`, {
      method: 'DELETE',
    });
  },

  // 4. Đơn hàng & Checkout
  async checkout(orderData: any): Promise<any> {
    return request('/orders/checkout', {
      method: 'POST',
      body: JSON.stringify(orderData),
    });
  },

  async getOrders(supplierId?: string): Promise<any[]> {
    const query = supplierId ? `?supplierId=${encodeURIComponent(supplierId)}` : '';
    return request(`/orders${query}`);
  },

  async updateOrderStatus(orderId: string, status: string): Promise<any> {
    return request(`/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  async cancelOrder(orderId: string, reason: string, cancelledBy = 'SUPPLIER'): Promise<any> {
    return request(`/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason, cancelledBy }),
    });
  },

  // 5. Escrow & Sổ cái
  async settleEscrow(orderId: string, supplierId: string): Promise<any> {
    return request('/escrow/settle', {
      method: 'POST',
      body: JSON.stringify({ orderId, supplierId }),
    });
  },

  async createClaim(claimData: { orderId: string; damagedKg: number; refundAmountVnd: number; reason: string; photoUrl?: string }): Promise<any> {
    return request('/escrow/claims', {
      method: 'POST',
      body: JSON.stringify(claimData),
    });
  },

  async getFinance(): Promise<any> {
    return request('/escrow/finance');
  },

  // 6. Logistics
  async aggregateOrders22h(targetDate: string, slot: 'MORNING' | 'AFTERNOON'): Promise<any> {
    return request('/logistics/aggregate-22h', {
      method: 'POST',
      body: JSON.stringify({ targetDate, slot }),
    });
  },

  async scanCrate(crateCode: string, newStatus: 'IN_TRANSIT' | 'DELIVERED'): Promise<any> {
    return request('/logistics/scan-crate', {
      method: 'POST',
      body: JSON.stringify({ crateCode, newStatus }),
    });
  },

  async getShipments(): Promise<any[]> {
    return request('/logistics/shipments');
  },

  // 7. Farmgo Green
  async createGreenPickup(wasteType: string, expectedKg: number): Promise<any> {
    return request('/green/pickups', {
      method: 'POST',
      body: JSON.stringify({ wasteType, expectedKg }),
    });
  },

  async redeemGreenVoucher(discountVnd: number): Promise<any> {
    return request('/green/vouchers/redeem', {
      method: 'POST',
      body: JSON.stringify({ discountVnd }),
    });
  },

  async getGreenSummary(): Promise<any> {
    return request('/green/my-summary');
  },

  // 8. Market Price Intelligence & Auto-Pricing
  async getMarketPrices(): Promise<any> {
    return request('/market-prices', { signal: AbortSignal.timeout(2500) });
  },

  async syncMarketPrices(): Promise<any> {
    return request('/market-prices/sync', {
      method: 'POST',
      signal: AbortSignal.timeout(9000),
    });
  },

  async importMarketPricesCsv(csvText: string): Promise<any> {
    return request('/market-prices/import-csv', {
      method: 'POST',
      body: JSON.stringify({ csvText }),
      signal: AbortSignal.timeout(5000),
    });
  },

  async updateAutoPricingConfig(config: {
    bandSpreadPercent?: number;
    shockThresholdPercent?: number;
    autoApplyEnabled?: boolean;
  }): Promise<any> {
    return request('/market-prices/config', {
      method: 'PATCH',
      body: JSON.stringify(config),
      signal: AbortSignal.timeout(3000),
    });
  },

  // 9. Harvest Preorders (DB Persistence)
  async getPreorderMarket(): Promise<{ lots: any[]; orders: any[]; requests: any[] }> {
    return request('/preorders/market', { signal: AbortSignal.timeout(4000) });
  },

  async createHarvestLot(payload: any): Promise<any> {
    return request('/preorders/lots', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async completeHarvestLot(id: string): Promise<any> {
    return request(`/preorders/lots/${encodeURIComponent(id)}/complete`, {
      method: 'POST',
    });
  },

  async createPreorderOrder(payload: any): Promise<any> {
    return request('/preorders/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async createAndDepositPreorder(payload: any): Promise<any> {
    return request('/preorders/orders/instant', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async cancelPreorderOrder(id: string, reason: string, cancelledBy = 'SUPPLIER'): Promise<any> {
    return request(`/preorders/orders/${encodeURIComponent(id)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason, cancelledBy }),
    });
  },

  async confirmPreorderOrder(id: string, method: 'OTP' | 'QR'): Promise<any> {
    return request(`/preorders/orders/${encodeURIComponent(id)}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ method }),
    });
  },

  async depositPreorderOrder(id: string): Promise<any> {
    return request(`/preorders/orders/${encodeURIComponent(id)}/deposit`, {
      method: 'POST',
    });
  },

  async sellerAcceptPreorderOrder(id: string): Promise<any> {
    return request(`/preorders/orders/${encodeURIComponent(id)}/seller-accept`, {
      method: 'POST',
    });
  },

  async sellerConfirmPreorderOrder(id: string): Promise<any> {
    return request(`/preorders/orders/${encodeURIComponent(id)}/seller-confirm`, {
      method: 'POST',
    });
  },

  async createHarvestRequest(payload: any): Promise<any> {
    return request('/preorders/requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // 10. Wallets (DB Persistence)
  async getWallet(userId: string): Promise<any> {
    return request(`/wallets/${encodeURIComponent(userId)}`, { signal: AbortSignal.timeout(4000) });
  },
};
