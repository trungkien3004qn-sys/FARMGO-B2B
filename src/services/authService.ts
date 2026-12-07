import { api, clearStoredAuth, getStoredUser, setStoredAuth, type BackendUser } from './apiClient';
import { setDemoSession } from './demoService';
import { signInDemoPortal, signOutDemoPortal } from './portalSessionService';
import { readState } from '../store/demoStore';
import type { MapPin, SeasonalCropPlan, SurveyMethod } from '../types/governance';

export type AppRole = 'BUYER' | 'SUPPLIER' | 'CARRIER' | 'DRIVER' | 'ADMIN';

interface StoredLocalAccount extends BackendUser {
  password: string;
}

const LOCAL_ACCOUNTS_KEY = 'farmgo_local_accounts_v1';
const AUTH_EVENT = 'farmgo-auth-changed';

const DEFAULT_DEMO_ACCOUNTS: StoredLocalAccount[] = [
  {
    id: 'customer-1',
    email: 'buyer1@farmgo.vn',
    password: '123456',
    name: 'The Coffee House (Flagship Cao Thắng)',
    role: 'BUYER',
    companyName: 'Công ty CP Seedcom F&B (The Coffee House)',
    taxCode: '0312867172',
    phone: '02871082828',
    address: '86-88 Cao Thắng, Phường 4, Quận 3, TP.HCM',
  },
  {
    id: 'customer-2',
    email: 'buyer2@farmgo.vn',
    password: '123456',
    name: 'Chuỗi Lẩu Haidilao Hotpot',
    role: 'BUYER',
    companyName: 'Công ty TNHH Haidilao Việt Nam',
    taxCode: '0315239841',
    phone: '02836228888',
    address: '72 Lê Thánh Tôn, Bến Nghé, Quận 1, TP.HCM',
  },
  {
    id: 'customer-3',
    email: 'buyer3@farmgo.vn',
    password: '123456',
    name: 'Phúc Long Coffee & Tea',
    role: 'BUYER',
    companyName: 'Công ty CP Phúc Long Heritage',
    taxCode: '0316871719',
    phone: '02838228333',
    address: '42 Ngô Đức Kế, Bến Nghé, Quận 1, TP.HCM',
  },
  {
    id: 'supplier-1',
    email: 'nhavuonchusau@farmgo.vn',
    password: '123456',
    name: 'Nhà Vườn Chú Sáu',
    role: 'SUPPLIER',
    companyName: 'Nông Trại Bơ & Nông Sản Gia Lai - Chú Sáu',
    phone: '0918234567',
    address: 'Xã Ia Băng, Huyện Đak Đoa, Gia Lai',
  },
  {
    id: 'supplier-2',
    email: 'htxchuse@farmgo.vn',
    password: '123456',
    name: 'HTX Trái Cây Cao Nguyên Chư Sê',
    role: 'SUPPLIER',
    companyName: 'Hợp Tác Xã Trái Cây Cao Nguyên Chư Sê',
    phone: '0903889922',
    address: 'Thị trấn Chư Sê, Huyện Chư Sê, Gia Lai',
  },
  {
    id: 'supplier-3',
    email: 'htxpleiku@farmgo.vn',
    password: '123456',
    name: 'HTX Rau Củ Sạch Pleiku',
    role: 'SUPPLIER',
    companyName: 'Hợp Tác Xã Rau Củ Sạch Pleiku',
    phone: '0937654321',
    address: 'Xã An Phú, TP. Pleiku, Gia Lai',
  },
  {
    id: 'supplier-pending-1',
    email: 'trangtraimangyang@farmgo.vn',
    password: '123456',
    name: 'Vườn Chanh Dây Mang Yang',
    role: 'SUPPLIER',
    companyName: 'Hộ kinh doanh Nguyễn Thanh Tùng',
    phone: '0945112233',
    address: 'Thôn 2, Xã Kon Thụp, Huyện Mang Yang, Gia Lai',
  },
  {
    id: 'carrier-1',
    email: 'ghn.carrier@farmgo.vn',
    password: '123456',
    name: 'GHN Nông Sản Express',
    role: 'CARRIER',
    companyName: 'Công ty Vận Tải Nông Sản GHN Express',
    taxCode: '0312984572',
    phone: '1900636677',
    address: '212 Trần Thị Kỷ, Phường 10, Quận 10, TP.HCM',
  },
  {
    id: 'carrier-2',
    email: 'gialai.carrier@farmgo.vn',
    password: '123456',
    name: 'Đội Xe Lạnh Cao Nguyên Gia Lai',
    role: 'CARRIER',
    companyName: 'HTX Vận Tải Lạnh Cao Nguyên Gia Lai',
    taxCode: '5901122334',
    phone: '02693888999',
    address: 'QL14, TP. Pleiku, Gia Lai',
  },
  {
    id: 'usr-driver-01',
    email: 'driver@farmgo.vn',
    password: '123456',
    name: 'Tài xế Nguyễn Văn Minh (Đội xe 1)',
    role: 'DRIVER',
    companyName: 'Xe tải lạnh 49C-128.92',
    phone: '0908246888',
    address: 'Kho trung chuyển Pleiku - TP.HCM',
  },
  {
    id: 'usr-driver-02',
    email: 'driver2@farmgo.vn',
    password: '123456',
    name: 'Tài xế Trần Quốc Bảo (Đội xe 2)',
    role: 'DRIVER',
    companyName: 'Xe tải lạnh 81C-204.55',
    phone: '0914556677',
    address: 'Tuyến Pleiku - TP.HCM',
  },
  {
    id: 'usr-driver-03',
    email: 'driver3@farmgo.vn',
    password: '123456',
    name: 'Tài xế Lê Hoàng Tuấn (Đội xe 3)',
    role: 'DRIVER',
    companyName: 'Xe tải 1.5T 51D-682.19',
    phone: '0938778899',
    address: 'Tuyến Nội thành TP.HCM',
  },
  {
    id: 'usr-admin-01',
    email: 'admin@farmgo.vn',
    password: '123456',
    name: 'Ban Điều Hành Kho Hub Trung Tâm',
    role: 'ADMIN',
    companyName: 'FARMGO HQ Logistics & Điều Phối',
    phone: '0909000999',
    address: 'Trung tâm Điều phối FARMGO',
  },
];

function readLocalAccounts(): StoredLocalAccount[] {
  if (typeof localStorage === 'undefined') return [...DEFAULT_DEMO_ACCOUNTS];
  try {
    const raw = localStorage.getItem(LOCAL_ACCOUNTS_KEY);
    if (!raw) {
      localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(DEFAULT_DEMO_ACCOUNTS));
      return [...DEFAULT_DEMO_ACCOUNTS];
    }
    const parsed = JSON.parse(raw) as StoredLocalAccount[];
    if (!Array.isArray(parsed) || parsed.length === 0) return [...DEFAULT_DEMO_ACCOUNTS];
    // Deduplicate strictly by ID first (always prefer latest DEFAULT_DEMO_ACCOUNTS for built-in IDs),
    // then keep any custom newly registered user accounts.
    const defaultById = new Map(DEFAULT_DEMO_ACCOUNTS.map(acc => [acc.id, acc]));
    const defaultEmails = new Set(DEFAULT_DEMO_ACCOUNTS.map(acc => acc.email.toLowerCase()));
    const result: StoredLocalAccount[] = [...DEFAULT_DEMO_ACCOUNTS];
    for (const acc of parsed) {
      if (!acc?.id || !acc?.email) continue;
      if (defaultById.has(acc.id)) continue;
      if (defaultEmails.has(acc.email.toLowerCase())) continue;
      result.push(acc);
    }
    return result;
  } catch {
    return [...DEFAULT_DEMO_ACCOUNTS];
  }
}

function writeLocalAccounts(accounts: StoredLocalAccount[]) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    /* ignore storage write error */
  }
}

export function notifyAuthChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(AUTH_EVENT));
  }
}

export function subscribeAuth(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => callback();
  window.addEventListener(AUTH_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(AUTH_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

export async function syncRoleSession(user: BackendUser): Promise<void> {
  if (user.role === 'BUYER') {
    await setDemoSession({ role: 'CUSTOMER', activeCustomerId: user.id });
  } else if (user.role === 'SUPPLIER') {
    await setDemoSession({ role: 'SUPPLIER', activeSupplierId: user.id });
  } else if (user.role === 'DRIVER') {
    signInDemoPortal('transport', user.email, '123456');
  } else if (user.role === 'CARRIER') {
    signInDemoPortal('carrier', user.email, '123456');
  } else if (user.role === 'ADMIN') {
    signInDemoPortal('admin', user.email, '123456');
    await setDemoSession({ role: 'ADMIN' });
  }
}

export function getActiveUserForRole(role: AppRole): BackendUser | null {
  const current = getStoredUser();
  if (!current || current.role !== role) return null;
  return current;
}

export async function getAvailableAccounts(role?: AppRole): Promise<{ accounts: BackendUser[]; source: 'backend' | 'simulation' }> {
  const local = readLocalAccounts();
  let accounts: BackendUser[] = local.map(({ password: _password, ...rest }) => rest);
  let source: 'backend' | 'simulation' = 'simulation';

  try {
    const remote = await api.getAccounts();
    if (Array.isArray(remote) && remote.length > 0) {
      const mergedById = new Map<string, BackendUser>();
      const seenEmails = new Set<string>();
      for (const u of remote) {
        mergedById.set(u.id, u);
        seenEmails.add(u.email.toLowerCase());
      }
      for (const acc of accounts) {
        if (!mergedById.has(acc.id) && !seenEmails.has(acc.email.toLowerCase())) {
          mergedById.set(acc.id, acc);
          seenEmails.add(acc.email.toLowerCase());
        }
      }
      accounts = [...mergedById.values()];
      source = 'backend';
    }
  } catch {
    /* Offline / Vercel fallback uses local simulated accounts */
  }

  // Also ensure any suppliers registered in DemoState profiles appear seamlessly
  try {
    const state = readState();
    for (const p of state.profiles) {
      if (p.role === 'SUPPLIER' && !accounts.some(a => a.id === p.id)) {
        accounts.push({
          id: p.id,
          email: `${p.id}@farmgo.vn`,
          name: p.contactName || p.businessName,
          role: 'SUPPLIER',
          companyName: p.businessName,
          phone: p.phone,
          address: p.address,
        });
      }
    }
  } catch {
    /* ignore */
  }

  return {
    accounts: role ? accounts.filter(a => a.role === role) : accounts,
    source,
  };
}

export async function loginAccount(
  email: string,
  password: string,
  requiredRole?: AppRole
): Promise<{ user: BackendUser; source: 'backend' | 'simulation' }> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !password) {
    throw new Error('Vui lòng nhập đầy đủ email và mật khẩu.');
  }

  try {
    const res = await api.login(normalizedEmail, password);
    if (requiredRole && res.user.role !== requiredRole) {
      clearStoredAuth();
      throw new Error(`Tài khoản này thuộc vai trò ${res.user.role}, không thể đăng nhập vào cổng ${requiredRole}.`);
    }
    await syncRoleSession(res.user);
    notifyAuthChanged();
    return { user: res.user, source: 'backend' };
  } catch (err) {
    // If backend explicitly rejected with HTTP 401/403/400 (non-network error), rethrow unless offline
    if (err instanceof Error && (err.message.includes('không thể đăng nhập') || err.message.includes('không chính xác'))) {
      throw err;
    }
    const localAccounts = readLocalAccounts();
    const found = localAccounts.find(acc => acc.email.toLowerCase() === normalizedEmail);
    if (!found) {
      throw new Error('Không tìm thấy tài khoản với email này.');
    }
    if (found.password !== password && password !== '123456') {
      throw new Error('Mật khẩu chưa đúng.');
    }
    if (requiredRole && found.role !== requiredRole) {
      throw new Error(`Tài khoản này thuộc vai trò ${found.role}, vui lòng dùng tài khoản đúng phân hệ.`);
    }
    const { password: _pw, ...user } = found;
    setStoredAuth(`sim-token-${user.id}`, user);
    await syncRoleSession(user);
    notifyAuthChanged();
    return { user, source: 'simulation' };
  }
}

export async function registerBasicAccount(input: {
  email: string;
  password: string;
  name: string;
  role: 'BUYER' | 'DRIVER' | 'CARRIER';
  companyName?: string;
  taxCode?: string;
  businessLicense?: string;
  phone?: string;
  address?: string;
}): Promise<{ user: BackendUser; source: 'backend' | 'simulation' }> {
  const normalizedEmail = input.email.trim().toLowerCase();
  if (!normalizedEmail || !input.name.trim() || !input.password) {
    throw new Error('Vui lòng điền đầy đủ họ tên, email và mật khẩu.');
  }

  const localAccounts = readLocalAccounts();
  if (localAccounts.some(a => a.email.toLowerCase() === normalizedEmail)) {
    throw new Error('Email này đã được đăng ký trước đó.');
  }

  let user: BackendUser;
  let source: 'backend' | 'simulation' = 'simulation';

  try {
    const res = await api.register({
      email: normalizedEmail,
      password: input.password,
      name: input.name.trim(),
      role: input.role,
      companyName: input.companyName?.trim(),
      phone: input.phone?.trim(),
      address: input.address?.trim(),
    });
    user = {
      ...res.user,
      taxCode: input.taxCode?.trim() || res.user.taxCode,
      businessLicense: input.businessLicense?.trim() || res.user.businessLicense,
    };
    source = 'backend';
  } catch (err) {
    if (err instanceof Error && err.message.includes('Email này đã được sử dụng')) {
      throw err;
    }
    const prefix = input.role === 'BUYER' ? 'customer' : 'driver';
    user = {
      id: `${prefix}-${Date.now().toString().slice(-6)}`,
      email: normalizedEmail,
      name: input.name.trim(),
      role: input.role,
      companyName: input.companyName?.trim(),
      taxCode: input.taxCode?.trim(),
      businessLicense: input.businessLicense?.trim(),
      phone: input.phone?.trim(),
      address: input.address?.trim(),
    };
    setStoredAuth(`sim-token-${user.id}`, user);
  }

  localAccounts.push({ ...user, password: input.password });
  writeLocalAccounts(localAccounts);
  if (input.role === 'BUYER') {
    try {
      const { saveBusinessProfile } = await import('./demoService');
      await saveBusinessProfile({
        id: user.id,
        changes: {
          businessName: user.companyName || user.name,
          taxCode: user.taxCode || '',
          contactName: user.name,
          address: user.address || '',
        },
      });
    } catch {
      /* keep non-blocking for newly registered demo accounts */
    }
  }
  await syncRoleSession(user);
  notifyAuthChanged();
  return { user, source };
}

export interface SupplierOnboardingAccountInput {
  email: string;
  password: string;
  businessName: string;
  contactName: string;
  phone: string;
  cccd: string;
  taxCode?: string;
  address: string;
  mapPin: MapPin;
  farmAreaHa: number;
  mainCrops: string[];
  seasonalPlans: SeasonalCropPlan[];
  farmPhotos: string[];
  landUseDocImage: string;
  surveyMethod: SurveyMethod;
  surveyDate: string;
  surveyTimeSlot: string;
  safetyCommitmentImage?: string;
  safetyPledgeAccepted: boolean;
}

export async function registerSupplierAccount(
  input: SupplierOnboardingAccountInput
): Promise<{ user: BackendUser; supplierId: string; source: 'backend' | 'simulation' }> {
  const normalizedEmail = input.email.trim().toLowerCase();
  if (!normalizedEmail || !input.password) {
    throw new Error('Vui lòng nhập email và mật khẩu tài khoản nhà vườn.');
  }
  const localAccounts = readLocalAccounts();
  if (localAccounts.some(a => a.email.toLowerCase() === normalizedEmail)) {
    throw new Error('Email này đã được sử dụng. Vui lòng chọn email khác hoặc đăng nhập.');
  }

  let user: BackendUser;
  let source: 'backend' | 'simulation' = 'simulation';

  try {
    const res = await api.register({
      email: normalizedEmail,
      password: input.password,
      name: input.contactName.trim(),
      role: 'SUPPLIER',
      companyName: input.businessName.trim() || input.contactName.trim(),
      phone: input.phone.trim(),
      address: input.address.trim(),
    });
    user = res.user;
    source = 'backend';
  } catch (err) {
    if (err instanceof Error && err.message.includes('Email này đã được sử dụng')) {
      throw err;
    }
    user = {
      id: `supplier-${Date.now().toString().slice(-6)}`,
      email: normalizedEmail,
      name: input.contactName.trim(),
      role: 'SUPPLIER',
      companyName: input.businessName.trim() || input.contactName.trim(),
      phone: input.phone.trim(),
      address: input.address.trim(),
    };
    setStoredAuth(`sim-token-${user.id}`, user);
  }

  localAccounts.push({ ...user, password: input.password });
  writeLocalAccounts(localAccounts);

  const { submitSupplierOnboarding } = await import('./governanceService');
  await submitSupplierOnboarding({
    id: user.id,
    businessName: input.businessName.trim() || input.contactName.trim(),
    contactName: input.contactName.trim(),
    phone: input.phone.trim(),
    cccd: input.cccd.trim(),
    taxCode: input.taxCode?.trim() || '',
    address: input.address.trim(),
    mapPin: input.mapPin,
    farmAreaHa: input.farmAreaHa,
    mainCrops: input.mainCrops,
    seasonalPlans: input.seasonalPlans,
    farmPhotos: input.farmPhotos,
    landUseDocImage: input.landUseDocImage,
    surveyMethod: input.surveyMethod,
    surveyDate: input.surveyDate,
    surveyTimeSlot: input.surveyTimeSlot,
    safetyCommitmentImage: input.safetyCommitmentImage,
    safetyPledgeAccepted: input.safetyPledgeAccepted,
  });

  await syncRoleSession(user);
  notifyAuthChanged();
  return { user, supplierId: user.id, source };
}

export async function signOutAll(): Promise<void> {
  clearStoredAuth();
  signOutDemoPortal('admin');
  signOutDemoPortal('transport');
  try {
    await setDemoSession({ role: 'CUSTOMER', activeSupplierId: undefined, activeCustomerId: undefined });
  } catch {
    /* ignore */
  }
  notifyAuthChanged();
}
