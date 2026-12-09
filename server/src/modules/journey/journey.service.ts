import { Injectable, BadRequestException, OnModuleInit } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { PrismaService } from '../../prisma/prisma.service';

const MILESTONE_KEYS = [
  'SELLER_PACKING',
  'CARRIER_DISPATCHED',
  'DRIVER_ACCEPTED',
  'PICKED_UP',
  'IN_TRANSIT',
  'DELIVERED',
  'COMPLETED',
] as const;

const CARRIER_WAIT_MS = 30 * 60 * 1000;
const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'journey');

function ensureUploadDir() {
  if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  }
}

function generateFourDigitOtp(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function sanitizeFileName(name: string): string {
  return (name || 'file').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
}

@Injectable()
export class JourneyService implements OnModuleInit {
  private tablesChecked = false;
  constructor(private prisma: PrismaService) {}

  async onModuleInit() {
    await this.ensureTablesExist();
  }

  private async ensureTablesExist() {
    if (this.tablesChecked) return;
    try {
      await this.prisma.orderJourney.count();
      this.tablesChecked = true;
      return;
    } catch {
      try {
        await this.prisma.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "OrderJourney" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "orderCode" TEXT NOT NULL UNIQUE,
            "placedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "carrierWaitExpiresAt" DATETIME NOT NULL,
            "carrierId" TEXT,
            "carrierName" TEXT,
            "assignedDriverId" TEXT,
            "assignedDriverEmail" TEXT,
            "assignedDriverName" TEXT,
            "assignedVehiclePlate" TEXT,
            "cancelledByTimeout" BOOLEAN NOT NULL DEFAULT false,
            "cancelledAt" DATETIME,
            "cancelReason" TEXT,
            "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
          );
        `);
        await this.prisma.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "OrderMilestone" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "journeyId" TEXT NOT NULL,
            "milestoneKey" TEXT NOT NULL,
            "stepNumber" INTEGER NOT NULL,
            "completed" BOOLEAN NOT NULL DEFAULT false,
            "completedAt" DATETIME,
            "completedBy" TEXT,
            "note" TEXT,
            "missingEvidence" BOOLEAN NOT NULL DEFAULT false,
            "gpsLat" REAL,
            "gpsLng" REAL,
            "gpsAccuracy" INTEGER,
            "gpsLabel" TEXT,
            "googleMapsUrl" TEXT,
            "coConfirmed" BOOLEAN NOT NULL DEFAULT false,
            "coConfirmedBy" TEXT,
            "coConfirmedAt" DATETIME,
            "otpCode" TEXT,
            "verifiedOtp" TEXT,
            "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT "OrderMilestone_journeyId_fkey" FOREIGN KEY ("journeyId") REFERENCES "OrderJourney" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
          );
        `);
        await this.prisma.$executeRawUnsafe(`
          CREATE UNIQUE INDEX IF NOT EXISTS "OrderMilestone_journeyId_milestoneKey_key" ON "OrderMilestone"("journeyId", "milestoneKey");
        `);
        await this.prisma.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "MilestoneMedia" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "milestoneId" TEXT NOT NULL,
            "kind" TEXT NOT NULL,
            "fileName" TEXT NOT NULL,
            "mimeType" TEXT NOT NULL,
            "sizeBytes" INTEGER NOT NULL DEFAULT 0,
            "url" TEXT NOT NULL,
            "uploadedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT "MilestoneMedia_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "OrderMilestone" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
          );
        `);
        this.tablesChecked = true;
      } catch (err) {
        console.error('JourneyService ensureTablesExist failed:', err);
      }
    }
  }

  private normalizeOrderCode(raw: string): string {
    return (raw || '').replace(/^#/, '').trim();
  }

  private formatJourney(record: any) {
    const milestonesMap: Record<string, any> = {};
    for (const m of record.milestones || []) {
      const photos = (m.media || [])
        .filter((f: any) => f.kind === 'image')
        .map((f: any) => ({
          id: f.id,
          kind: 'image',
          name: f.fileName,
          mimeType: f.mimeType,
          sizeBytes: f.sizeBytes,
          url: f.url,
          uploadedAt: f.uploadedAt,
        }));
      const videos = (m.media || [])
        .filter((f: any) => f.kind === 'video')
        .map((f: any) => ({
          id: f.id,
          kind: 'video',
          name: f.fileName,
          mimeType: f.mimeType,
          sizeBytes: f.sizeBytes,
          url: f.url,
          uploadedAt: f.uploadedAt,
        }));

      milestonesMap[m.milestoneKey] = {
        key: m.milestoneKey,
        completed: m.completed,
        completedAt: m.completedAt ? m.completedAt.toISOString() : undefined,
        completedBy: m.completedBy || undefined,
        note: m.note || undefined,
        missingEvidence: m.missingEvidence,
        gps:
          m.gpsLat != null && m.gpsLng != null
            ? {
                lat: m.gpsLat,
                lng: m.gpsLng,
                accuracyMeters: m.gpsAccuracy ?? undefined,
                capturedAt: m.completedAt
                  ? m.completedAt.toISOString()
                  : m.coConfirmedAt
                    ? m.coConfirmedAt.toISOString()
                    : m.updatedAt.toISOString(),
                isFallback: (m.gpsLabel || '').includes('mặc định') || (m.gpsLabel || '').includes('dự phòng'),
                label: m.gpsLabel || 'GPS thiết bị',
                googleMapsUrl:
                  m.googleMapsUrl ||
                  `https://www.google.com/maps?q=${m.gpsLat.toFixed(6)},${m.gpsLng.toFixed(6)}`,
              }
            : undefined,
        photos,
        videos,
        coConfirm:
          m.milestoneKey === 'PICKED_UP' || m.milestoneKey === 'DELIVERED'
            ? {
                confirmed: m.coConfirmed,
                confirmedBy: m.coConfirmedBy || undefined,
                confirmedAt: m.coConfirmedAt ? m.coConfirmedAt.toISOString() : undefined,
                otpCode: m.otpCode || undefined,
              }
            : undefined,
        verifiedOtp: m.verifiedOtp || undefined,
      };
    }

    return {
      orderId: record.orderCode.toUpperCase(),
      placedAt: record.placedAt.toISOString(),
      carrierWaitExpiresAt: record.carrierWaitExpiresAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
      carrierId: record.carrierId || undefined,
      carrierName: record.carrierName || undefined,
      assignedDriverId: record.assignedDriverId || undefined,
      assignedDriverEmail: record.assignedDriverEmail || undefined,
      assignedDriverName: record.assignedDriverName || undefined,
      assignedVehiclePlate: record.assignedVehiclePlate || undefined,
      cancelledByTimeout: record.cancelledByTimeout,
      cancelledAt: record.cancelledAt ? record.cancelledAt.toISOString() : undefined,
      cancelReason: record.cancelReason || undefined,
      milestones: milestonesMap,
    };
  }

  async ensureJourney(rawOrderCode: string) {
    const cleanCode = this.normalizeOrderCode(rawOrderCode);
    let existing = await this.prisma.orderJourney.findUnique({
      where: { orderCode: cleanCode },
      include: {
        milestones: {
          orderBy: { stepNumber: 'asc' },
          include: { media: { orderBy: { uploadedAt: 'asc' } } },
        },
      },
    });

    if (existing) return existing;

    // Verify order exists in DB (exact or case-insensitive fallback)
    const order = await this.prisma.order.findFirst({
      where: { OR: [{ orderCode: cleanCode }, { id: cleanCode }] },
    });
    if (!order) {
      return null;
    }

    const placedAt = order.createdAt || new Date();
    const expireMs =
      placedAt.getTime() + CARRIER_WAIT_MS > Date.now()
        ? placedAt.getTime() + CARRIER_WAIT_MS
        : Date.now() + CARRIER_WAIT_MS;

    existing = await this.prisma.orderJourney.create({
      data: {
        orderCode: order.orderCode,
        placedAt,
        carrierWaitExpiresAt: new Date(expireMs),
        milestones: {
          create: MILESTONE_KEYS.map((key, idx) => ({
            milestoneKey: key,
            stepNumber: idx + 1,
          })),
        },
      },
      include: {
        milestones: {
          orderBy: { stepNumber: 'asc' },
          include: { media: { orderBy: { uploadedAt: 'asc' } } },
        },
      },
    });

    return existing;
  }

  async listAll() {
    const orders = await this.prisma.order.findMany({
      orderBy: { createdAt: 'desc' },
      select: { orderCode: true },
    });
    const results = [];
    for (const o of orders) {
      const j = await this.ensureJourney(o.orderCode);
      if (j) results.push(this.formatJourney(j));
    }
    return results;
  }

  async getByOrderCode(rawOrderCode: string) {
    const j = await this.ensureJourney(rawOrderCode);
    if (!j) return null;
    return this.formatJourney(j);
  }

  /**
   * Lấy trọn bộ Hồ sơ Đơn hàng (Order Dossier) đầy đủ 4 bên + 7 mốc + ảnh/video/GPS từ SQL Server
   */
  async getOrderDossier(rawOrderCode: string) {
    const cleanCode = this.normalizeOrderCode(rawOrderCode);
    const order = await this.prisma.order.findFirst({
      where: { OR: [{ orderCode: cleanCode }, { id: cleanCode }] },
      include: {
        buyer: true,
        items: { include: { product: true } },
        escrowAllocations: true,
      },
    });
    if (!order) return null;

    const journeyRaw = await this.ensureJourney(order.orderCode);
    const journey = journeyRaw ? this.formatJourney(journeyRaw) : null;

    // Fetch all supplier users + extended profiles for items in this order
    const supplierIds = [...new Set(order.items.map(it => it.supplierId).filter(Boolean))];
    const supplierUsers = await this.prisma.user.findMany({
      where: { id: { in: supplierIds.length ? supplierIds : ['supplier-1'] } },
      include: { supplierProfile: true },
    });

    const suppliers = supplierIds.map(sid => {
      const u = supplierUsers.find(su => su.id === sid);
      const prof = u?.supplierProfile;
      const supItems = order.items.filter(it => it.supplierId === sid);
      return {
        id: sid,
        name: prof?.businessName || u?.name || 'Nhà vườn FARMGO',
        contactName: prof?.contactName || u?.name || '',
        companyName: u?.companyName || prof?.businessName || '',
        email: u?.email || '',
        phone: prof?.phone || u?.phone || '',
        address: prof?.address || u?.address || 'Gia Lai, Việt Nam',
        regionLabel: prof?.regionLabel || 'Gia Lai',
        taxCode: prof?.taxCode || '',
        items: supItems.map(it => ({
          productId: it.productId,
          productName: it.product?.name || it.productId,
          quantityKg: it.quantityKg,
          unitPriceVnd: it.unitPriceVnd,
          subtotalVnd: it.subtotalVnd,
        })),
      };
    });

    // Fetch Carrier & Driver details if assigned
    const carrierUser = journey?.carrierId
      ? await this.prisma.user.findUnique({ where: { id: journey.carrierId } })
      : null;
    const driverUser = journey?.assignedDriverId
      ? await this.prisma.user.findUnique({ where: { id: journey.assignedDriverId } })
      : null;

    return {
      order: {
        id: order.id,
        orderCode: order.orderCode,
        status: order.status,
        createdAt: order.createdAt.toISOString(),
        deliveredAt: order.deliveredAt ? order.deliveredAt.toISOString() : null,
        deliveryDate: order.deliveryDate.toISOString().slice(0, 10),
        deliverySlot: order.deliverySlot,
        orderMode: order.orderMode,
        shippingFeeVnd: order.shippingFeeVnd,
        discountVnd: order.discountVnd,
        totalVnd: order.totalVnd,
        subtotalVnd: order.totalVnd - order.shippingFeeVnd + order.discountVnd,
        escrowStatus: order.escrowAllocations.some(a => a.status === 'SETTLED') ? 'SETTLED' : 'HELD',
        items: order.items.map(it => ({
          productId: it.productId,
          productName: it.product?.name || it.productId,
          supplierId: it.supplierId,
          quantityKg: it.quantityKg,
          unitPriceVnd: it.unitPriceVnd,
          subtotalVnd: it.subtotalVnd,
        })),
      },
      buyer: order.buyer
        ? {
            id: order.buyer.id,
            name: order.buyer.name,
            companyName: order.buyer.companyName || order.buyer.name,
            email: order.buyer.email,
            phone: order.buyer.phone || '',
            address: order.buyer.address || 'TP. Hồ Chí Minh',
          }
        : null,
      suppliers,
      carrier: journey?.carrierName
        ? {
            id: journey.carrierId || carrierUser?.id || '',
            name: journey.carrierName,
            companyName: carrierUser?.companyName || journey.carrierName,
            email: carrierUser?.email || '',
            phone: carrierUser?.phone || '',
            address: carrierUser?.address || '',
            acceptedAt: journey.milestones?.CARRIER_DISPATCHED?.completedAt || null,
          }
        : null,
      driver: journey?.assignedDriverName
        ? {
            id: journey.assignedDriverId || driverUser?.id || '',
            name: journey.assignedDriverName,
            email: journey.assignedDriverEmail || driverUser?.email || '',
            phone: driverUser?.phone || '',
            vehiclePlate: journey.assignedVehiclePlate || driverUser?.companyName || '',
            address: driverUser?.address || '',
          }
        : null,
      journey,
    };
  }

  /**
   * Tra cứu Lịch sử Hồ sơ Đơn hàng (tất cả đơn kể cả hoàn tất/đã hủy) từ SQL Server
   */
  async listDossierHistory(q?: string) {
    const orders = await this.prisma.order.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        buyer: true,
        items: { include: { product: true } },
      },
    });

    const allSupplierUsers = await this.prisma.user.findMany({
      where: { role: 'SUPPLIER' },
    });
    const supplierMap = new Map(allSupplierUsers.map(u => [u.id, u.name]));

    const records = [];
    for (const o of orders) {
      const jRaw = await this.ensureJourney(o.orderCode);
      const j = jRaw ? this.formatJourney(jRaw) : null;
      const milestones = j ? Object.values(j.milestones || {}) : [];
      const completedSteps = milestones.filter((m: any) => m.completed).length;
      const photoCount = milestones.reduce((s: number, m: any) => s + (m.photos?.length || 0), 0);
      const videoCount = milestones.reduce((s: number, m: any) => s + (m.videos?.length || 0), 0);
      const gpsCount = milestones.filter((m: any) => Boolean(m.gps)).length;
      const hasMissingEvidence = milestones.some((m: any) => Boolean(m.missingEvidence));
      const supplierNames = [
        ...new Set(o.items.map(it => supplierMap.get(it.supplierId) || it.supplierId)),
      ];

      records.push({
        orderCode: o.orderCode,
        status: j?.cancelledByTimeout ? 'CANCELLED' : o.status,
        createdAt: o.createdAt.toISOString(),
        deliveredAt: o.deliveredAt ? o.deliveredAt.toISOString() : null,
        totalVnd: o.totalVnd,
        totalKg: o.items.reduce((s, it) => s + it.quantityKg, 0),
        itemSummary: o.items.map(it => `${it.quantityKg}kg ${it.product?.name || it.productId}`).join(', '),
        buyerName: o.buyer?.name || o.buyerId,
        supplierNames,
        carrierName: j?.carrierName || null,
        driverName: j?.assignedDriverName || null,
        completedSteps,
        totalSteps: 7,
        photoCount,
        videoCount,
        gpsCount,
        hasMissingEvidence,
      });
    }

    const keyword = (q || '').trim().toLowerCase();
    if (!keyword) return records;
    return records.filter(r =>
      [
        r.orderCode,
        r.buyerName,
        r.supplierNames.join(' '),
        r.carrierName || '',
        r.driverName || '',
        r.itemSummary,
      ]
        .join(' ')
        .toLowerCase()
        .includes(keyword)
    );
  }

  async carrierAccept(
    rawOrderCode: string,
    body: {
      carrierId?: string;
      carrierName: string;
      driverId: string;
      driverEmail?: string;
      driverName: string;
      vehiclePlate: string;
      note?: string;
    }
  ) {
    const j = await this.ensureJourney(rawOrderCode);
    if (!j) throw new BadRequestException('Không tìm thấy đơn hàng trên hệ thống.');
    if (j.cancelledByTimeout) {
      throw new BadRequestException('Đơn hàng đã bị hủy do quá thời gian chờ ĐVVC.');
    }
    const sellerStep = j.milestones.find(m => m.milestoneKey === 'SELLER_PACKING');
    if (!sellerStep?.completed) {
      throw new BadRequestException('Cần Nhà vườn xác nhận & đóng gói trước khi ĐVVC tiếp nhận đơn.');
    }
    const alreadyAccepted = j.milestones.find(m => m.milestoneKey === 'CARRIER_DISPATCHED');
    if (alreadyAccepted?.completed) {
      throw new BadRequestException(
        `Đơn hàng này đã được ${j.carrierName || 'Đơn vị vận chuyển khác'} tiếp nhận trước đó!`
      );
    }

    const now = new Date();
    await this.prisma.orderJourney.update({
      where: { id: j.id },
      data: {
        carrierId: body.carrierId || 'carrier-2',
        carrierName: body.carrierName || 'Đội Xe Lạnh Cao Nguyên Gia Lai',
        assignedDriverId: body.driverId,
        assignedDriverEmail: body.driverEmail,
        assignedDriverName: body.driverName,
        assignedVehiclePlate: body.vehiclePlate,
      },
    });

    await this.prisma.orderMilestone.update({
      where: {
        journeyId_milestoneKey: {
          journeyId: j.id,
          milestoneKey: 'CARRIER_DISPATCHED',
        },
      },
      data: {
        completed: true,
        completedAt: now,
        completedBy: `${body.carrierName} → Điều phối: ${body.driverName}`,
        note:
          body.note?.trim() ||
          `Đã tiếp nhận đơn & điều phối ${body.driverName} (${body.vehiclePlate}). Đơn đã gửi sang Nhà vườn.`,
      },
    });

    return this.getByOrderCode(j.orderCode);
  }

  async cancelTimeout(rawOrderCode: string, reason?: string) {
    const j = await this.ensureJourney(rawOrderCode);
    if (!j) throw new BadRequestException('Không tìm thấy đơn hàng trên hệ thống.');
    await this.prisma.orderJourney.update({
      where: { id: j.id },
      data: {
        cancelledByTimeout: true,
        cancelledAt: new Date(),
        cancelReason: reason || 'Quá thời gian chờ 30 phút chưa có ĐVVC tiếp nhận.',
      },
    });
    await this.prisma.order.update({
      where: { orderCode: j.orderCode },
      data: { status: 'CANCELLED' },
    });
    return this.getByOrderCode(j.orderCode);
  }

  async extendWait(rawOrderCode: string, extraMinutes = 30) {
    const j = await this.ensureJourney(rawOrderCode);
    if (!j) throw new BadRequestException('Không tìm thấy đơn hàng trên hệ thống.');
    await this.prisma.orderJourney.update({
      where: { id: j.id },
      data: {
        cancelledByTimeout: false,
        cancelledAt: null,
        cancelReason: null,
        carrierWaitExpiresAt: new Date(Date.now() + extraMinutes * 60 * 1000),
      },
    });
    return this.getByOrderCode(j.orderCode);
  }

  async sellerPack(rawOrderCode: string, body: { sellerName: string; note?: string }) {
    const j = await this.ensureJourney(rawOrderCode);
    if (!j) throw new BadRequestException('Không tìm thấy đơn hàng trên hệ thống.');

    await this.prisma.orderJourney.update({
      where: { id: j.id },
      data: {
        carrierWaitExpiresAt: new Date(Date.now() + CARRIER_WAIT_MS),
      },
    });

    await this.prisma.orderMilestone.update({
      where: {
        journeyId_milestoneKey: {
          journeyId: j.id,
          milestoneKey: 'SELLER_PACKING',
        },
      },
      data: {
        completed: true,
        completedAt: new Date(),
        completedBy: body.sellerName || 'Nhà Vườn Chú Sáu',
        note: body.note?.trim() || 'Đã xác nhận đơn, phân loại và đóng gói sọt tiêu chuẩn. Đã gửi sang ĐVVC.',
      },
    });

    await this.prisma.order.update({
      where: { orderCode: j.orderCode },
      data: { status: 'CONFIRMED' },
    });

    return this.getByOrderCode(j.orderCode);
  }

  async grantCoConfirm(
    rawOrderCode: string,
    body: {
      milestoneKey: 'PICKED_UP' | 'DELIVERED';
      actorName: string;
      allowMissingEvidence?: boolean;
      gps?: {
        lat: number;
        lng: number;
        accuracyMeters?: number;
        label?: string;
        googleMapsUrl?: string;
      };
      mediaFiles?: {
        kind: 'image' | 'video';
        fileName: string;
        mimeType: string;
        sizeBytes: number;
        dataBase64: string;
      }[];
    }
  ) {
    const j = await this.ensureJourney(rawOrderCode);
    if (!j) throw new BadRequestException('Không tìm thấy đơn hàng trên hệ thống.');
    const target = j.milestones.find(m => m.milestoneKey === body.milestoneKey);
    if (!target) throw new BadRequestException('Không tìm thấy mốc đồng xác nhận.');

    const mediaList = body.mediaFiles || [];
    const hasPhoto = mediaList.some(m => m.kind === 'image');
    const hasVideo = mediaList.some(m => m.kind === 'video');
    const requiresPartnerEvidence = body.milestoneKey === 'PICKED_UP';
    const isMissingEvidence = requiresPartnerEvidence && (!hasPhoto || !hasVideo);

    if (isMissingEvidence && !body.allowMissingEvidence) {
      throw new BadRequestException(
        'Bạn chưa tải đủ Ảnh và Video. Hãy tải thêm hoặc tích ô xác nhận tiếp tục dù thiếu tư liệu.'
      );
    }

    const rolePrefix = body.milestoneKey === 'PICKED_UP' ? '[Nhà vườn] ' : '[Người mua] ';
    ensureUploadDir();
    const savedMediaRows: {
      kind: string;
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      url: string;
    }[] = [];

    for (const item of mediaList) {
      const base64Body = (item.dataBase64 || '').replace(/^data:[^;]+;base64,/, '');
      const buf = Buffer.from(base64Body, 'base64');
      const displayName = item.fileName.startsWith('[') ? item.fileName : `${rolePrefix}${item.fileName}`;
      const safeName = `${j.orderCode}-${body.milestoneKey}-CO-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 6)}-${sanitizeFileName(item.fileName)}`;
      const fullPath = path.join(UPLOAD_DIR, safeName);
      fs.writeFileSync(fullPath, buf);
      savedMediaRows.push({
        kind: item.kind,
        fileName: displayName,
        mimeType: item.mimeType,
        sizeBytes: buf.length || item.sizeBytes || 0,
        url: `/uploads/journey/${safeName}`,
      });
    }

    const otpCode = target.otpCode || generateFourDigitOtp();

    await this.prisma.orderMilestone.update({
      where: {
        journeyId_milestoneKey: {
          journeyId: j.id,
          milestoneKey: body.milestoneKey,
        },
      },
      data: {
        coConfirmed: true,
        coConfirmedBy: body.actorName,
        coConfirmedAt: new Date(),
        otpCode,
        missingEvidence: target.missingEvidence || isMissingEvidence,
        ...(body.gps && target.gpsLat == null
          ? {
              gpsLat: body.gps.lat,
              gpsLng: body.gps.lng,
              gpsAccuracy: body.gps.accuracyMeters ?? null,
              gpsLabel: body.gps.label ?? null,
              googleMapsUrl: body.gps.googleMapsUrl ?? null,
            }
          : {}),
        ...(savedMediaRows.length > 0
          ? {
              media: {
                create: savedMediaRows,
              },
            }
          : {}),
      },
    });

    const updated = await this.getByOrderCode(j.orderCode);
    return { journey: updated, otpCode };
  }

  async driverConfirm(
    rawOrderCode: string,
    body: {
      milestoneKey: string;
      driverName: string;
      note?: string;
      otpInput?: string;
      allowMissingEvidence?: boolean;
      gps?: {
        lat: number;
        lng: number;
        accuracyMeters?: number;
        label?: string;
        googleMapsUrl?: string;
      };
      mediaFiles?: {
        kind: 'image' | 'video';
        fileName: string;
        mimeType: string;
        sizeBytes: number;
        dataBase64: string;
      }[];
    }
  ) {
    const j = await this.ensureJourney(rawOrderCode);
    if (!j) throw new BadRequestException('Không tìm thấy đơn hàng trên hệ thống.');

    const idx = MILESTONE_KEYS.indexOf(body.milestoneKey as any);
    if (idx < 0) throw new BadRequestException('Mốc vận chuyển không hợp lệ.');

    if (idx > 0) {
      const prev = j.milestones.find(m => m.milestoneKey === MILESTONE_KEYS[idx - 1]);
      if (!prev?.completed) {
        throw new BadRequestException('Cần hoàn thành mốc trước đó trước khi xác nhận mốc này.');
      }
    }

    const current = j.milestones.find(m => m.milestoneKey === body.milestoneKey);
    if (!current) throw new BadRequestException('Không tìm thấy mốc này.');

    if (body.milestoneKey === 'PICKED_UP' || body.milestoneKey === 'DELIVERED') {
      if (!current.coConfirmed || !current.otpCode) {
        throw new BadRequestException('Đối tác chưa bấm xác nhận & cấp mã OTP 4 số.');
      }
      if ((body.otpInput || '').trim() !== current.otpCode) {
        throw new BadRequestException('Mã OTP 4 số không khớp.');
      }
    }

    const mediaList = body.mediaFiles || [];
    const hasPhoto = mediaList.some(m => m.kind === 'image');
    const hasVideo = mediaList.some(m => m.kind === 'video');
    const requiresDriverEvidence = body.milestoneKey !== 'DRIVER_ACCEPTED';
    const isMissingEvidence = requiresDriverEvidence && (!hasPhoto || !hasVideo);

    if (isMissingEvidence && !body.allowMissingEvidence) {
      throw new BadRequestException(
        'Bạn chưa tải đủ Ảnh và Video. Hãy tải thêm hoặc tích ô xác nhận thiếu tư liệu.'
      );
    }

    ensureUploadDir();
    const savedMediaRows: {
      kind: string;
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      url: string;
    }[] = [];

    for (const item of mediaList) {
      const base64Body = (item.dataBase64 || '').replace(/^data:[^;]+;base64,/, '');
      const buf = Buffer.from(base64Body, 'base64');
      const displayName = item.fileName.startsWith('[') ? item.fileName : `[Tài xế] ${item.fileName}`;
      const safeName = `${j.orderCode}-${body.milestoneKey}-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 6)}-${sanitizeFileName(item.fileName)}`;
      const fullPath = path.join(UPLOAD_DIR, safeName);
      fs.writeFileSync(fullPath, buf);
      savedMediaRows.push({
        kind: item.kind,
        fileName: displayName,
        mimeType: item.mimeType,
        sizeBytes: buf.length || item.sizeBytes || 0,
        url: `/uploads/journey/${safeName}`,
      });
    }

    const now = new Date();
    await this.prisma.orderMilestone.update({
      where: { id: current.id },
      data: {
        completed: true,
        completedAt: now,
        completedBy: body.driverName || j.assignedDriverName || 'Tài xế FARMGO',
        note: body.note?.trim() || null,
        missingEvidence: current.missingEvidence || isMissingEvidence,
        gpsLat: body.gps?.lat ?? null,
        gpsLng: body.gps?.lng ?? null,
        gpsAccuracy: body.gps?.accuracyMeters ?? null,
        gpsLabel: body.gps?.label ?? null,
        googleMapsUrl: body.gps?.googleMapsUrl ?? null,
        verifiedOtp:
          body.milestoneKey === 'PICKED_UP' || body.milestoneKey === 'DELIVERED'
            ? (body.otpInput || '').trim()
            : null,
        ...(savedMediaRows.length > 0
          ? {
              media: {
                create: savedMediaRows,
              },
            }
          : {}),
      },
    });

    if (body.milestoneKey === 'DRIVER_ACCEPTED') {
      await this.prisma.order.update({
        where: { orderCode: j.orderCode },
        data: { status: 'TRANSIT' },
      });
    } else if (body.milestoneKey === 'DELIVERED') {
      await this.prisma.orderMilestone.update({
        where: {
          journeyId_milestoneKey: {
            journeyId: j.id,
            milestoneKey: 'COMPLETED',
          },
        },
        data: {
          completed: true,
          completedAt: now,
          completedBy: 'Hệ thống FARMGO',
          note: 'Đã giao hàng thành công. Toàn bộ lịch sử ảnh, video, GPS và OTP đã được lưu trữ đầy đủ trên hệ thống.',
          gpsLat: body.gps?.lat ?? null,
          gpsLng: body.gps?.lng ?? null,
          googleMapsUrl: body.gps?.googleMapsUrl ?? null,
        },
      });
      await this.prisma.order.update({
        where: { orderCode: j.orderCode },
        data: { status: 'DELIVERED', deliveredAt: now },
      });
    }

    return this.getByOrderCode(j.orderCode);
  }
}
