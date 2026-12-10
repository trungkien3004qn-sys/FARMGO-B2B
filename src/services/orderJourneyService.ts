import type { OrderStatus } from '../types';
import { API_BASE_URL } from './apiClient';
import {
  confirmOrderDirectly,
  driverAcceptOrder,
  driverDeliverOrder,
} from './demoService';
import { fileToBase64, saveMediaFile, type StoredMediaMeta } from './orderJourneyMedia';

export type MilestoneKey =
  | 'CARRIER_DISPATCHED'
  | 'SELLER_PACKING'
  | 'DRIVER_ACCEPTED'
  | 'PICKED_UP'
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'COMPLETED';

export interface MilestoneDefinition {
  key: MilestoneKey;
  stepNumber: number;
  title: string;
  shortTitle: string;
  description: string;
  actorRole: 'CARRIER' | 'SELLER' | 'DRIVER' | 'SYSTEM';
  requiresDriverEvidence: boolean;
  requiresCoConfirmBy?: 'SELLER' | 'BUYER';
}

export interface DispatchableDriver {
  id: string;
  email: string;
  name: string;
  phone: string;
  vehiclePlate: string;
  routeArea: string;
}

export const DISPATCHABLE_DRIVERS: DispatchableDriver[] = [
  {
    id: 'usr-driver-01',
    email: 'driver@farmgo.vn',
    name: 'Tài xế Nguyễn Văn Minh',
    phone: '0908 246 888',
    vehiclePlate: 'Xe tải lạnh 81C-128.92',
    routeArea: 'Nội tỉnh & Liên huyện Gia Lai (Pleiku – Đak Đoa – Chư Sê)',
  },
];

export const CARRIER_WAIT_MINUTES = 30;
const CARRIER_WAIT_MS = CARRIER_WAIT_MINUTES * 60 * 1000;

export const ORDER_MILESTONES: MilestoneDefinition[] = [
  {
    key: 'SELLER_PACKING',
    stepNumber: 1,
    title: 'Nhà vườn xác nhận & đóng gói',
    shortTitle: 'Nhà vườn duyệt',
    description:
      'Nhà vườn tiếp nhận đơn hàng mới từ quán F&B, xác nhận tồn kho, phân loại nông sản và đóng sọt theo quy cách B2B.',
    actorRole: 'SELLER',
    requiresDriverEvidence: false,
  },
  {
    key: 'CARRIER_DISPATCHED',
    stepNumber: 2,
    title: 'ĐVVC nhận đơn & điều phối tài xế',
    shortTitle: 'ĐVVC nhận',
    description:
      'Sau khi Nhà vườn xác nhận, Đơn vị vận chuyển tiếp nhận đơn trong thời gian chờ 30 phút và phân công tài xế lấy hàng.',
    actorRole: 'CARRIER',
    requiresDriverEvidence: false,
  },
  {
    key: 'DRIVER_ACCEPTED',
    stepNumber: 3,
    title: 'Xe đang đến',
    shortTitle: 'Xe đang đến',
    description:
      'Tài xế đã nhận chuyến và đang di chuyển đến nhà vườn / điểm lấy hàng.',
    actorRole: 'DRIVER',
    requiresDriverEvidence: false,
  },
  {
    key: 'PICKED_UP',
    stepNumber: 4,
    title: 'Lấy hàng tại nhà vườn / vựa',
    shortTitle: 'Lấy hàng',
    description:
      'Người bán xác nhận bàn giao & cấp mã OTP 4 số; tài xế nhập OTP và tải ảnh/video đối chiếu hàng hóa.',
    actorRole: 'DRIVER',
    requiresDriverEvidence: true,
    requiresCoConfirmBy: 'SELLER',
  },
  {
    key: 'IN_TRANSIT',
    stepNumber: 5,
    title: 'Đang vận chuyển / Qua điểm trung chuyển',
    shortTitle: 'Vận chuyển',
    description:
      'Hàng đang trên tuyến vận chuyển / sang tải trung chuyển. Tài xế cập nhật ảnh/video tình trạng bảo quản và GPS.',
    actorRole: 'DRIVER',
    requiresDriverEvidence: true,
  },
  {
    key: 'DELIVERED',
    stepNumber: 6,
    title: 'Giao hàng cho người mua',
    shortTitle: 'Giao hàng',
    description:
      'Người mua xác nhận nhận hàng & cấp mã OTP 4 số; tài xế nhập OTP và tải ảnh/video bàn giao hoàn tất.',
    actorRole: 'DRIVER',
    requiresDriverEvidence: true,
    requiresCoConfirmBy: 'BUYER',
  },
  {
    key: 'COMPLETED',
    stepNumber: 7,
    title: 'Hoàn tất đơn hàng & Hậu mãi 12H',
    shortTitle: 'Hoàn tất',
    description:
      'Đơn hàng hoàn thành. Toàn bộ ảnh, video, thời gian và GPS từng mốc được lưu để đối soát nếu phát sinh thiệt hại.',
    actorRole: 'SYSTEM',
    requiresDriverEvidence: false,
  },
];

export const EVIDENCE_WARNING_NOTE =
  'Đây sẽ là thông tin để truy xuất nếu sản phẩm có thiệt hại, vui lòng up ảnh và video chi tiết !';

export interface GpsSnapshot {
  lat: number;
  lng: number;
  accuracyMeters?: number;
  capturedAt: string;
  isFallback: boolean;
  label: string;
  googleMapsUrl: string;
}

export interface CoConfirmationState {
  confirmed: boolean;
  confirmedBy?: string;
  confirmedAt?: string;
  otpCode?: string;
}

export interface MilestoneRecord {
  key: MilestoneKey;
  completed: boolean;
  completedAt?: string;
  completedBy?: string;
  note?: string;
  gps?: GpsSnapshot;
  photos: StoredMediaMeta[];
  videos: StoredMediaMeta[];
  missingEvidence?: boolean;
  coConfirm?: CoConfirmationState;
  verifiedOtp?: string;
}

export interface OrderJourneyState {
  orderId: string;
  placedAt: string;
  carrierWaitExpiresAt: string;
  updatedAt: string;
  carrierId?: string;
  carrierName?: string;
  assignedDriverId?: string;
  assignedDriverEmail?: string;
  assignedDriverName?: string;
  assignedVehiclePlate?: string;
  cancelledByTimeout?: boolean;
  cancelledAt?: string;
  cancelReason?: string;
  milestones: Record<MilestoneKey, MilestoneRecord>;
}

const STORAGE_KEY = 'farmgo_order_journeys_v3';
const UPDATE_EVENT = 'farmgo-order-journey-updated';

function normalizeOrderId(orderId: string): string {
  return (orderId || '').replace(/^#/, '').trim().toUpperCase();
}

function readAllJourneys(): Record<string, OrderJourneyState> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, OrderJourneyState>;
  } catch {
    return {};
  }
}

function writeAllJourneys(all: Record<string, OrderJourneyState>): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  window.dispatchEvent(new CustomEvent(UPDATE_EVENT));
}

function generateFourDigitOtp(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function createEmptyJourney(
  orderId: string,
  orderStatus?: OrderStatus,
  placedAtIso?: string
): OrderJourneyState {
  const placedMs = placedAtIso ? Date.parse(placedAtIso) : Date.now();
  const safePlacedMs = Number.isFinite(placedMs) ? placedMs : Date.now();
  const placedAt = new Date(safePlacedMs).toISOString();
  // Ensure newly observed PLACED orders still get a clean 30-minute window if placed recently or demo clock differs
  const effectiveExpireMs =
    safePlacedMs + CARRIER_WAIT_MS > Date.now()
      ? safePlacedMs + CARRIER_WAIT_MS
      : Date.now() + CARRIER_WAIT_MS;
  const carrierWaitExpiresAt = new Date(effectiveExpireMs).toISOString();
  const now = new Date().toISOString();
  const milestones = {} as Record<MilestoneKey, MilestoneRecord>;

  for (const def of ORDER_MILESTONES) {
    milestones[def.key] = {
      key: def.key,
      completed: false,
      photos: [],
      videos: [],
      coConfirm: def.requiresCoConfirmBy ? { confirmed: false } : undefined,
    };
  }

  let carrierName: string | undefined;
  let assignedDriverId: string | undefined;
  let assignedDriverEmail: string | undefined;
  let assignedDriverName: string | undefined;
  let assignedVehiclePlate: string | undefined;

  // Sync baseline milestones if order already progressed past PLACED
  // Lưu ý: SUPPLIER_CONFIRMED / AT_HUB chỉ hoàn thành Mốc 1 (Nhà vườn); Mốc 2 bắt buộc do ĐVVC nhận thật!
  if (
    orderStatus === 'SUPPLIER_CONFIRMED' ||
    orderStatus === 'AT_HUB' ||
    orderStatus === 'DISPATCHED' ||
    orderStatus === 'DELIVERED'
  ) {
    milestones.SELLER_PACKING.completed = true;
    milestones.SELLER_PACKING.completedAt = now;
    milestones.SELLER_PACKING.completedBy = 'Nhà vườn (đã xác nhận)';
  }
  if (orderStatus === 'DISPATCHED' || orderStatus === 'DELIVERED') {
    carrierName = 'Đội Xe Lạnh Cao Nguyên Gia Lai';
    assignedDriverId = DISPATCHABLE_DRIVERS[0].id;
    assignedDriverEmail = DISPATCHABLE_DRIVERS[0].email;
    assignedDriverName = DISPATCHABLE_DRIVERS[0].name;
    assignedVehiclePlate = DISPATCHABLE_DRIVERS[0].vehiclePlate;
    milestones.CARRIER_DISPATCHED.completed = true;
    milestones.CARRIER_DISPATCHED.completedAt = now;
    milestones.CARRIER_DISPATCHED.completedBy = carrierName;
    milestones.DRIVER_ACCEPTED.completed = true;
    milestones.DRIVER_ACCEPTED.completedAt = now;
    milestones.DRIVER_ACCEPTED.completedBy = assignedDriverName;
  }
  if (orderStatus === 'DELIVERED') {
    milestones.PICKED_UP.completed = true;
    milestones.IN_TRANSIT.completed = true;
    milestones.DELIVERED.completed = true;
    milestones.COMPLETED.completed = true;
    milestones.COMPLETED.completedAt = now;
    milestones.COMPLETED.completedBy = 'Hệ thống FARMGO';
  }

  return {
    orderId: normalizeOrderId(orderId),
    placedAt,
    carrierWaitExpiresAt,
    updatedAt: now,
    carrierName,
    assignedDriverId,
    assignedDriverEmail,
    assignedDriverName,
    assignedVehiclePlate,
    milestones,
  };
}

export function getOrderJourney(
  orderId: string,
  orderStatus?: OrderStatus,
  placedAtIso?: string
): OrderJourneyState {
  const key = normalizeOrderId(orderId);
  const all = readAllJourneys();
  if (all[key]) {
    const existing = all[key];
    for (const def of ORDER_MILESTONES) {
      if (!existing.milestones[def.key]) {
        existing.milestones[def.key] = {
          key: def.key,
          completed: false,
          photos: [],
          videos: [],
          coConfirm: def.requiresCoConfirmBy ? { confirmed: false } : undefined,
        };
      }
    }
    if (!existing.carrierWaitExpiresAt) {
      existing.carrierWaitExpiresAt = new Date(Date.now() + CARRIER_WAIT_MS).toISOString();
    }
    return existing;
  }
  return createEmptyJourney(key, orderStatus, placedAtIso);
}

export function isSellerConfirmed(orderId: string, orderStatus?: OrderStatus): boolean {
  const journey = getOrderJourney(orderId, orderStatus);
  return Boolean(journey.milestones.SELLER_PACKING?.completed && !journey.cancelledByTimeout);
}

export function isCarrierAccepted(orderId: string, orderStatus?: OrderStatus): boolean {
  const journey = getOrderJourney(orderId, orderStatus);
  return Boolean(journey.milestones.CARRIER_DISPATCHED?.completed && !journey.cancelledByTimeout);
}

/**
 * Đơn hàng được chuyển vào Lịch sử khi đã giao hoàn tất (Mốc 6/7 hoặc DELIVERED)
 * hoặc đã bị hủy / quá hạn chờ ĐVVC.
 */
export function isOrderArchived(orderId: string, orderStatus?: string): boolean {
  const statusUpper = (orderStatus || '').toUpperCase();
  if (statusUpper === 'DELIVERED' || statusUpper === 'CANCELLED') return true;
  const journey = getOrderJourney(orderId, orderStatus as OrderStatus | undefined);
  return Boolean(
    journey.cancelledByTimeout ||
      journey.milestones.DELIVERED?.completed ||
      journey.milestones.COMPLETED?.completed
  );
}

export function isCarrierWaitExpired(journey: OrderJourneyState, nowMs = Date.now()): boolean {
  if (!journey.milestones.SELLER_PACKING?.completed) return false;
  if (journey.milestones.CARRIER_DISPATCHED?.completed) return false;
  if (journey.cancelledByTimeout) return true;
  return nowMs >= Date.parse(journey.carrierWaitExpiresAt);
}

export function getRemainingCarrierWaitMs(journey: OrderJourneyState, nowMs = Date.now()): number {
  if (!journey.milestones.SELLER_PACKING?.completed) return CARRIER_WAIT_MS;
  if (journey.milestones.CARRIER_DISPATCHED?.completed || journey.cancelledByTimeout) return 0;
  return Math.max(0, Date.parse(journey.carrierWaitExpiresAt) - nowMs);
}

export function subscribeOrderJourneys(callback: () => void): () => void {
  const onLocal = () => callback();
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === STORAGE_KEY) callback();
  };
  window.addEventListener(UPDATE_EVENT, onLocal);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(UPDATE_EVENT, onLocal);
    window.removeEventListener('storage', onStorage);
  };
}

export function getCurrentMilestoneIndex(journey: OrderJourneyState): number {
  for (let i = 0; i < ORDER_MILESTONES.length; i++) {
    if (!journey.milestones[ORDER_MILESTONES[i].key]?.completed) {
      return i;
    }
  }
  return ORDER_MILESTONES.length - 1;
}

export function buildGoogleMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

async function fetchIpGeolocation(): Promise<GpsSnapshot | null> {
  // Tự động định vị theo IP thiết bị khi trình duyệt desktop không có chip GPS hoặc bị chặn quyền
  const providers: Array<() => Promise<{ lat: number; lng: number; area: string } | null>> = [
    async () => {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 5000);
      try {
        const res = await fetch('https://ipwho.is/', { signal: ctrl.signal });
        if (!res.ok) return null;
        const data = await res.json();
        if (data?.success && typeof data.latitude === 'number' && typeof data.longitude === 'number') {
          const area = [data.city, data.region, data.country].filter(Boolean).join(', ');
          return { lat: data.latitude, lng: data.longitude, area };
        }
        return null;
      } finally {
        clearTimeout(t);
      }
    },
    async () => {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 5000);
      try {
        const res = await fetch('https://ipapi.co/json/', { signal: ctrl.signal });
        if (!res.ok) return null;
        const data = await res.json();
        if (typeof data?.latitude === 'number' && typeof data?.longitude === 'number') {
          const area = [data.city, data.region, data.country_name].filter(Boolean).join(', ');
          return { lat: data.latitude, lng: data.longitude, area };
        }
        return null;
      } finally {
        clearTimeout(t);
      }
    },
  ];

  for (const run of providers) {
    try {
      const hit = await run();
      if (hit) {
        return {
          lat: hit.lat,
          lng: hit.lng,
          capturedAt: new Date().toISOString(),
          isFallback: false,
          label: hit.area
            ? `Định vị tự động thiết bị (${hit.area})`
            : 'Định vị tự động qua mạng thiết bị',
          googleMapsUrl: buildGoogleMapsUrl(hit.lat, hit.lng),
        };
      }
    } catch {
      // Thử nguồn kế tiếp
    }
  }
  return null;
}

export async function captureCurrentGps(): Promise<GpsSnapshot> {
  const browserPos = await new Promise<GeolocationPosition | null>(resolve => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      pos => resolve(pos),
      () => resolve(null),
      {
        enableHighAccuracy: true,
        timeout: 8000,
        maximumAge: 0,
      }
    );
  });

  if (browserPos) {
    const lat = browserPos.coords.latitude;
    const lng = browserPos.coords.longitude;
    const acc = Math.round(browserPos.coords.accuracy || 0);
    return {
      lat,
      lng,
      accuracyMeters: acc,
      capturedAt: new Date().toISOString(),
      isFallback: false,
      label: `GPS thực tế thiết bị (±${acc}m)`,
      googleMapsUrl: buildGoogleMapsUrl(lat, lng),
    };
  }

  // Fallback tự động sang định vị theo IP thiết bị (không cho chỉnh tay)
  const ipGeo = await fetchIpGeolocation();
  if (ipGeo) return ipGeo;

  const lat = 13.983333;
  const lng = 108.0;
  return {
    lat,
    lng,
    capturedAt: new Date().toISOString(),
    isFallback: true,
    label: 'Không lấy được GPS (thiết bị ngoại tuyến hoặc chưa cấp quyền vị trí)',
    googleMapsUrl: buildGoogleMapsUrl(lat, lng),
  };
}

function saveJourney(journey: OrderJourneyState): OrderJourneyState {
  const all = readAllJourneys();
  journey.updatedAt = new Date().toISOString();
  all[journey.orderId] = journey;
  writeAllJourneys(all);
  return journey;
}

async function postJourneyApi<T = OrderJourneyState>(path: string, body: unknown): Promise<T | null> {
  try {
    const res = await fetch(`${API_BASE_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function syncOrderJourneyFromBackend(rawOrderId: string): Promise<OrderJourneyState | null> {
  const code = normalizeOrderId(rawOrderId);
  if (!code) return null;
  try {
    const res = await fetch(`${API_BASE_URL}/journeys/${encodeURIComponent(code)}`);
    if (!res.ok) return null;
    const remote = (await res.json()) as OrderJourneyState | null;
    if (remote && remote.orderId && remote.milestones) {
      return saveJourney(remote);
    }
  } catch {
    // Offline fallback
  }
  return null;
}

let lastJourneySyncAt = 0;
let inflightJourneySync: Promise<void> | null = null;

export async function syncAllJourneysFromBackend(force = false): Promise<void> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;
  const now = Date.now();
  if (!force && now - lastJourneySyncAt < 4000) return;
  if (inflightJourneySync) return inflightJourneySync;

  inflightJourneySync = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/journeys`, {
        signal: AbortSignal.timeout(12000),
      });
      lastJourneySyncAt = Date.now();
      if (!res.ok) return;
      const list = (await res.json()) as OrderJourneyState[];
      if (!Array.isArray(list) || !list.length) return;
      const all = readAllJourneys();
      const before = JSON.stringify(all);
      for (const item of list) {
        if (item?.orderId && item?.milestones) {
          all[normalizeOrderId(item.orderId)] = item;
        }
      }
      if (JSON.stringify(all) !== before) {
        writeAllJourneys(all);
      }
    } catch {
      // Offline fallback
    }
  })().finally(() => {
    inflightJourneySync = null;
  });

  return inflightJourneySync;
}

/**
 * Mốc 2: Đơn vị vận chuyển nhận đơn sau khi Nhà vườn đã xác nhận & phân công tài xế
 */
export function carrierAcceptAndAssignDriver(
  rawOrderId: string,
  payload: {
    carrierId?: string;
    carrierName: string;
    driverId: string;
    note?: string;
  }
): OrderJourneyState {
  const journey = getOrderJourney(rawOrderId);
  if (journey.cancelledByTimeout) {
    throw new Error('Đơn hàng đã bị hủy do quá thời gian chờ ĐVVC.');
  }
  if (!journey.milestones.SELLER_PACKING?.completed) {
    throw new Error('Cần Nhà vườn xác nhận & đóng gói (Mốc 1) trước khi Đơn vị vận chuyển nhận đơn.');
  }
  if (journey.milestones.CARRIER_DISPATCHED?.completed) {
    throw new Error(
      `Đơn hàng này đã được ${journey.carrierName || 'Đơn vị vận chuyển khác'} tiếp nhận trước đó!`
    );
  }
  const driver =
    DISPATCHABLE_DRIVERS.find(d => d.id === payload.driverId) || DISPATCHABLE_DRIVERS[0];
  const now = new Date().toISOString();

  journey.carrierId = payload.carrierId || 'carrier-2';
  journey.carrierName = payload.carrierName || 'Đội Xe Lạnh Cao Nguyên Gia Lai';
  journey.assignedDriverId = driver.id;
  journey.assignedDriverEmail = driver.email;
  journey.assignedDriverName = driver.name;
  journey.assignedVehiclePlate = driver.vehiclePlate;

  journey.milestones.CARRIER_DISPATCHED = {
    ...journey.milestones.CARRIER_DISPATCHED,
    completed: true,
    completedAt: now,
    completedBy: `${journey.carrierName} → Điều phối: ${driver.name}`,
    note:
      payload.note?.trim() ||
      `Đã tiếp nhận đơn & điều phối ${driver.name} (${driver.vehiclePlate}) tới lấy hàng tại Nhà vườn.`,
  };

  const saved = saveJourney(journey);
  void postJourneyApi<OrderJourneyState>(
    `/journeys/${encodeURIComponent(saved.orderId)}/carrier-accept`,
    {
      carrierId: saved.carrierId,
      carrierName: saved.carrierName,
      driverId: driver.id,
      driverEmail: driver.email,
      driverName: driver.name,
      vehiclePlate: driver.vehiclePlate,
      note: payload.note,
    }
  ).then(remote => {
    if (remote?.orderId) saveJourney(remote);
  });
  return saved;
}

export function markJourneyCancelled(
  rawOrderId: string,
  reason: string,
  cancelledAtIso?: string
): OrderJourneyState {
  const journey = getOrderJourney(rawOrderId);
  journey.cancelledByTimeout = true;
  journey.cancelledAt = cancelledAtIso || new Date().toISOString();
  journey.cancelReason = reason.trim();
  return saveJourney(journey);
}

/**
 * Người mua hủy đơn khi hết hạn 30 phút chờ ĐVVC
 */
export function buyerCancelExpiredOrder(
  rawOrderId: string,
  reason = 'Quá thời gian chờ 30 phút chưa có Đơn vị vận chuyển tiếp nhận.'
): OrderJourneyState {
  const journey = getOrderJourney(rawOrderId);
  journey.cancelledByTimeout = true;
  journey.cancelledAt = new Date().toISOString();
  journey.cancelReason = reason;
  const saved = saveJourney(journey);
  void postJourneyApi(`/journeys/${encodeURIComponent(saved.orderId)}/cancel-timeout`, { reason });
  return saved;
}

/**
 * Người mua gia hạn thêm 30 phút chờ ĐVVC
 */
export function buyerExtendCarrierWait(
  rawOrderId: string,
  extraMinutes = CARRIER_WAIT_MINUTES
): OrderJourneyState {
  const journey = getOrderJourney(rawOrderId);
  journey.cancelledByTimeout = false;
  journey.cancelledAt = undefined;
  journey.cancelReason = undefined;
  journey.carrierWaitExpiresAt = new Date(Date.now() + extraMinutes * 60 * 1000).toISOString();
  const saved = saveJourney(journey);
  void postJourneyApi(`/journeys/${encodeURIComponent(saved.orderId)}/extend-wait`, { extraMinutes });
  return saved;
}

/**
 * Mốc 1: Nhà vườn xác nhận & đóng gói đơn hàng -> chính thức gửi sang Đơn vị vận chuyển (bắt đầu 30 phút chờ ĐVVC)
 */
export async function sellerConfirmPacking(
  rawOrderId: string,
  sellerName: string,
  supplierId = 'supplier-1',
  note?: string
): Promise<OrderJourneyState> {
  const journey = getOrderJourney(rawOrderId);
  const now = new Date().toISOString();
  journey.carrierWaitExpiresAt = new Date(Date.now() + CARRIER_WAIT_MS).toISOString();
  journey.milestones.SELLER_PACKING = {
    ...journey.milestones.SELLER_PACKING,
    completed: true,
    completedAt: now,
    completedBy: sellerName || 'Nhà Vườn Chú Sáu',
    note: note?.trim() || 'Đã xác nhận đơn, phân loại và đóng gói sọt tiêu chuẩn. Đã gửi yêu cầu sang Đơn vị vận chuyển.',
  };
  saveJourney(journey);
  const remote = await postJourneyApi<OrderJourneyState>(
    `/journeys/${encodeURIComponent(journey.orderId)}/seller-pack`,
    { sellerName, note }
  );
  if (remote?.orderId) saveJourney(remote);
  try {
    await confirmOrderDirectly(rawOrderId, supplierId);
  } catch {
    // Showcase orders may not exist in demoService
  }
  return remote || journey;
}

export interface PartnerCoConfirmPayload {
  actorName: string;
  photoFiles: File[];
  videoFiles: File[];
  allowMissingEvidence?: boolean;
}

async function submitPartnerCoConfirmation(
  rawOrderId: string,
  milestoneKey: 'PICKED_UP' | 'DELIVERED',
  payload: PartnerCoConfirmPayload
): Promise<{ journey: OrderJourneyState; otpCode: string }> {
  const requiresPartnerEvidence = milestoneKey === 'PICKED_UP';
  const isMissingEvidence =
    requiresPartnerEvidence && (!payload.photoFiles.length || !payload.videoFiles.length);
  if (isMissingEvidence && !payload.allowMissingEvidence) {
    throw new Error(
      'Bạn đang thiếu ảnh hoặc video bằng chứng. Vui lòng tải thêm hoặc tích vào ô xác nhận tiếp tục dù thiếu tư liệu!'
    );
  }

  const rolePrefix = milestoneKey === 'PICKED_UP' ? '[Nhà vườn] ' : '[Người mua] ';
  const photoFiles = requiresPartnerEvidence ? payload.photoFiles : [];
  const videoFiles = requiresPartnerEvidence ? payload.videoFiles : [];
  const [gps, savedPhotos, savedVideos, encodedMedia] = await Promise.all([
    captureCurrentGps(),
    Promise.all(
      photoFiles.map(async f => {
        const meta = await saveMediaFile(f, 'image');
        return { ...meta, name: `${rolePrefix}${meta.name}` };
      })
    ),
    Promise.all(
      videoFiles.map(async f => {
        const meta = await saveMediaFile(f, 'video');
        return { ...meta, name: `${rolePrefix}${meta.name}` };
      })
    ),
    Promise.all([
      ...photoFiles.map(async f => ({
        kind: 'image' as const,
        fileName: `${rolePrefix}${f.name}`,
        mimeType: f.type || 'image/jpeg',
        sizeBytes: f.size,
        dataBase64: await fileToBase64(f),
      })),
      ...videoFiles.map(async f => ({
        kind: 'video' as const,
        fileName: `${rolePrefix}${f.name}`,
        mimeType: f.type || 'video/mp4',
        sizeBytes: f.size,
        dataBase64: await fileToBase64(f),
      })),
    ]),
  ]);

  const journey = getOrderJourney(rawOrderId);
  const res = await postJourneyApi<{ journey: OrderJourneyState; otpCode: string }>(
    `/journeys/${encodeURIComponent(journey.orderId)}/co-confirm`,
    {
      milestoneKey,
      actorName: payload.actorName,
      allowMissingEvidence: requiresPartnerEvidence ? payload.allowMissingEvidence : true,
      gps,
      mediaFiles: encodedMedia,
    }
  );

  if (res?.journey?.orderId) {
    saveJourney(res.journey);
    return { journey: res.journey, otpCode: res.otpCode };
  }

  const existingOtp = journey.milestones[milestoneKey].coConfirm?.otpCode;
  const otpCode = existingOtp || generateFourDigitOtp();
  journey.milestones[milestoneKey] = {
    ...journey.milestones[milestoneKey],
    coConfirm: {
      confirmed: true,
      confirmedBy: payload.actorName,
      confirmedAt: new Date().toISOString(),
      otpCode,
    },
    gps: journey.milestones[milestoneKey].gps || gps,
    photos: [...journey.milestones[milestoneKey].photos, ...savedPhotos],
    videos: [...journey.milestones[milestoneKey].videos, ...savedVideos],
    missingEvidence: journey.milestones[milestoneKey].missingEvidence || isMissingEvidence,
  };
  saveJourney(journey);
  return { journey, otpCode };
}

/**
 * Mốc 4 (Đồng xác nhận từ Người bán): Người bán up Ảnh/Video, tự động lấy GPS & sinh mã OTP 4 số cho Tài xế
 */
export async function sellerGrantPickupConfirmation(
  rawOrderId: string,
  payload: PartnerCoConfirmPayload
): Promise<{ journey: OrderJourneyState; otpCode: string }> {
  return submitPartnerCoConfirmation(rawOrderId, 'PICKED_UP', {
    ...payload,
    actorName: payload.actorName || 'Nhà vườn',
  });
}

/**
 * Mốc 6 (Đồng xác nhận từ Người mua): Người mua up Ảnh/Video, tự động lấy GPS & sinh mã OTP 4 số cho Tài xế
 */
export async function buyerGrantDeliveryConfirmation(
  rawOrderId: string,
  payload: PartnerCoConfirmPayload
): Promise<{ journey: OrderJourneyState; otpCode: string }> {
  return submitPartnerCoConfirmation(rawOrderId, 'DELIVERED', {
    ...payload,
    actorName: payload.actorName || 'Người mua F&B',
  });
}

export interface DriverMilestonePayload {
  driverName: string;
  photoFiles: File[];
  videoFiles: File[];
  allowMissingEvidence?: boolean;
  note?: string;
  otpInput?: string;
}

/**
 * Tài xế xác nhận từng mốc (Mốc 3, 4, 5, 6):
 * - Bắt buộc ít nhất 1 Ảnh VÀ 1 Video
 * - Mốc 4 yêu cầu Người bán đã đồng xác nhận & nhập đúng OTP 4 số
 * - Mốc 6 yêu cầu Người mua đã đồng xác nhận & nhập đúng OTP 4 số
 * - Tự động ghi nhận thời gian thực và tọa độ GPS từ trình duyệt
 */
export async function driverConfirmMilestone(
  rawOrderId: string,
  milestoneKey: MilestoneKey,
  payload: DriverMilestonePayload
): Promise<OrderJourneyState> {
  const defIndex = ORDER_MILESTONES.findIndex(m => m.key === milestoneKey);
  if (defIndex < 0) throw new Error('Mốc vận chuyển không hợp lệ.');
  const def = ORDER_MILESTONES[defIndex];

  let journey = getOrderJourney(rawOrderId);

  if (defIndex > 0) {
    const prevDef = ORDER_MILESTONES[defIndex - 1];
    if (!journey.milestones[prevDef.key]?.completed) {
      const remote = await syncOrderJourneyFromBackend(rawOrderId);
      if (remote) journey = remote;
    }
    if (!journey.milestones[prevDef.key]?.completed) {
      throw new Error(`Cần hoàn thành mốc trước đó ("${prevDef.title}") trước khi xác nhận mốc này.`);
    }
  }

  if (def.requiresCoConfirmBy) {
    if (!journey.milestones[milestoneKey].coConfirm?.confirmed) {
      const remote = await syncOrderJourneyFromBackend(rawOrderId);
      if (remote) journey = remote;
    }
    const co = journey.milestones[milestoneKey].coConfirm;
    const partyLabel = def.requiresCoConfirmBy === 'SELLER' ? 'Người bán' : 'Người mua';
    if (!co?.confirmed || !co.otpCode) {
      throw new Error(
        `Chưa thể xác nhận! Cần ${partyLabel} bấm xác nhận và cấp mã OTP 4 số trước.`
      );
    }
    const cleanOtp = (payload.otpInput || '').trim();
    if (cleanOtp !== co.otpCode) {
      throw new Error(`Mã OTP không đúng. Vui lòng nhập chính xác mã OTP 4 số từ màn hình ${partyLabel}.`);
    }
  }

  const isMissingEvidence =
    def.requiresDriverEvidence && (!payload.photoFiles.length || !payload.videoFiles.length);

  if (isMissingEvidence && !payload.allowMissingEvidence) {
    throw new Error(
      'Bạn đang thiếu ảnh hoặc video bằng chứng. Vui lòng tải thêm hoặc tích vào ô xác nhận tiếp tục dù thiếu tư liệu!'
    );
  }

  const shouldCaptureEvidence = def.requiresDriverEvidence;
  const driverPhotos = shouldCaptureEvidence ? payload.photoFiles : [];
  const driverVideos = shouldCaptureEvidence ? payload.videoFiles : [];
  const [gps, savedPhotos, savedVideos, encodedMedia] = await Promise.all([
    shouldCaptureEvidence ? captureCurrentGps() : Promise.resolve(undefined),
    Promise.all(
      driverPhotos.map(async f => {
        const meta = await saveMediaFile(f, 'image');
        return { ...meta, name: `[Tài xế] ${meta.name}` };
      })
    ),
    Promise.all(
      driverVideos.map(async f => {
        const meta = await saveMediaFile(f, 'video');
        return { ...meta, name: `[Tài xế] ${meta.name}` };
      })
    ),
    Promise.all([
      ...driverPhotos.map(async f => ({
        kind: 'image' as const,
        fileName: `[Tài xế] ${f.name}`,
        mimeType: f.type || 'image/jpeg',
        sizeBytes: f.size,
        dataBase64: await fileToBase64(f),
      })),
      ...driverVideos.map(async f => ({
        kind: 'video' as const,
        fileName: `[Tài xế] ${f.name}`,
        mimeType: f.type || 'video/mp4',
        sizeBytes: f.size,
        dataBase64: await fileToBase64(f),
      })),
    ]),
  ]);

  // Upload real files + GPS + milestone directly to Supabase PostgreSQL Backend
  const remoteJourney = await postJourneyApi<OrderJourneyState>(
    `/journeys/${encodeURIComponent(journey.orderId)}/driver-confirm`,
    {
      milestoneKey,
      driverName: payload.driverName || journey.assignedDriverName || 'Tài xế FARMGO',
      note: payload.note,
      otpInput: payload.otpInput,
      allowMissingEvidence: payload.allowMissingEvidence,
      gps,
      mediaFiles: encodedMedia,
    }
  );

  if (remoteJourney?.orderId) {
    saveJourney(remoteJourney);
  } else {
    const now = new Date().toISOString();
    journey.milestones[milestoneKey] = {
      ...journey.milestones[milestoneKey],
      completed: true,
      completedAt: now,
      completedBy: payload.driverName || journey.assignedDriverName || 'Tài xế FARMGO',
      note: payload.note?.trim() || undefined,
      gps,
      photos: [...journey.milestones[milestoneKey].photos, ...savedPhotos],
      videos: [...journey.milestones[milestoneKey].videos, ...savedVideos],
      missingEvidence: isMissingEvidence,
      verifiedOtp: def.requiresCoConfirmBy ? (payload.otpInput || '').trim() : undefined,
    };

    if (milestoneKey === 'DELIVERED') {
      journey.milestones.COMPLETED = {
        ...journey.milestones.COMPLETED,
        completed: true,
        completedAt: now,
        completedBy: 'Hệ thống FARMGO',
        note: 'Đã giao hàng thành công với đủ bằng chứng ảnh, video, GPS và đồng xác nhận 2 bên. Mở bảo vệ hậu mãi 12H.',
        gps,
      };
    }
    saveJourney(journey);
  }

  try {
    if (milestoneKey === 'DRIVER_ACCEPTED') {
      await driverAcceptOrder(
        rawOrderId,
        payload.driverName || journey.assignedDriverName || 'Tài xế FARMGO'
      );
    } else if (milestoneKey === 'DELIVERED') {
      await driverDeliverOrder(rawOrderId);
    }
  } catch {
    // Ignore if showcase-only order
  }

  return remoteJourney?.orderId ? remoteJourney : journey;
}
