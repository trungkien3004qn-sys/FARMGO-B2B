import { api, clearStoredAuth, getStoredUser, setStoredAuth, type BackendUser } from './apiClient';
import { setDemoSession } from './demoService';
import { signInDemoPortal, signOutDemoPortal } from './portalSessionService';
import { readState } from '../store/demoStore';
import type { MapPin, SeasonalCropPlan, SurveyMethod } from '../types/governance';

export type AppRole = 'BUYER' | 'SUPPLIER' | 'CARRIER' | 'DRIVER' | 'ADMIN';

interface StoredLocalAccount extends BackendUser {
  password: string;
}

const LOCAL_ACCOUNTS_KEY = 'farmgo_local_accounts_v2';
const AUTH_EVENT = 'farmgo-auth-changed';

const DEFAULT_DEMO_ACCOUNTS: StoredLocalAccount[] = [
  {
    id: 'customer-1',
    email: 'buyer1@farmgo.vn',
    password: '123456',
    name: 'Bốn Mùa – Four Seasons Quy Nhơn',
    role: 'BUYER',
    companyName: 'Bốn Mùa – Four Seasons Quy Nhơn Restaurant & Coffee',
    taxCode: '4101586717',
    phone: '02563822888',
    address: 'Đường Xuân Diệu, P. Lê Lợi, TP. Quy Nhơn, Gia Lai',
  },
  {
    id: 'supplier-1',
    email: 'nhavuonchusau@farmgo.vn',
    password: '123456',
    name: 'Nhà Vườn Chú Sáu',
    role: 'SUPPLIER',
    companyName: 'Nông Trại Trái Cây & Rau Củ Gia Lai – Chú Sáu',
    phone: '0918234567',
    address: 'Thôn 2, Xã Ia Băng, Huyện Đak Đoa, Gia Lai',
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
    address: '456 Phạm Văn Đồng, P. Thống Nhất, TP. Pleiku, Gia Lai',
  },
  {
    id: 'usr-driver-01',
    email: 'driver@farmgo.vn',
    password: '123456',
    name: 'Tài xế Nguyễn Văn Minh',
    role: 'DRIVER',
    companyName: 'Xe tải lạnh 81C-128.92',
    phone: '0908246888',
    address: 'Bến xe Đức Long Gia Lai, 43 Lý Nam Đế, P. Trà Bá, TP. Pleiku, Gia Lai',
  },
  {
    id: 'usr-admin-01',
    email: 'admin@farmgo.vn',
    password: '123456',
    name: 'Ban Điều Hành Kho Hub Gia Lai',
    role: 'ADMIN',
    companyName: 'FARMGO HQ Logistics & Điều Phối Gia Lai',
    phone: '02693899999',
    address: 'Khu Công Nghiệp Trà Đa, TP. Pleiku, Gia Lai',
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

const REMOVED_LEGACY_IDS = new Set([
  'customer-2',
  'customer-3',
  'supplier-2',
  'supplier-3',
  'supplier-pending-1',
  'carrier-1',
  'usr-driver-02',
  'usr-driver-03',
  'usr-fertilizer-01',
  'sup-dalat-clean',
  'sup-mekong-fruit',
]);

export async function getAvailableAccounts(role?: AppRole): Promise<{ accounts: BackendUser[]; source: 'backend' | 'simulation' }> {
  const local = readLocalAccounts();
  let accounts: BackendUser[] = local
    .filter(a => !REMOVED_LEGACY_IDS.has(a.id))
    .map(({ password: _password, ...rest }) => rest);
  let source: 'backend' | 'simulation' = 'simulation';

  try {
    const remote = await api.getAccounts();
    if (Array.isArray(remote) && remote.length > 0) {
      const mergedById = new Map<string, BackendUser>();
      const seenEmails = new Set<string>();
      for (const u of remote) {
        if (REMOVED_LEGACY_IDS.has(u.id)) continue;
        mergedById.set(u.id, u);
        seenEmails.add(u.email.toLowerCase());
      }
      for (const acc of accounts) {
        if (REMOVED_LEGACY_IDS.has(acc.id)) continue;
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

  // Only include brand-new custom suppliers registered in DemoState (never re-add removed legacy accounts)
  try {
    const state = readState();
    for (const p of state.profiles) {
      if (
        p.role === 'SUPPLIER' &&
        !REMOVED_LEGACY_IDS.has(p.id) &&
        !accounts.some(a => a.id === p.id)
      ) {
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
    // Only rethrow role-mismatch errors immediately; if backend rejects (e.g. Render DB missing newer demo/local account),
    // still allow matching local/demo accounts to sign in seamlessly.
    if (err instanceof Error && err.message.includes('không thể đăng nhập')) {
      throw err;
    }
    const localAccounts = readLocalAccounts();
    const found = localAccounts.find(acc => acc.email.toLowerCase() === normalizedEmail);
    if (!found) {
      throw new Error('Email hoặc mật khẩu không chính xác.');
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
