import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class SyncService {
  private bootstrapCache: { data: any; expiresAt: number } | null = null;
  private bootstrapInflight: Promise<any> | null = null;

  constructor(private prisma: PrismaService) {}

  private invalidateCache() {
    this.bootstrapCache = null;
  }

  private parseJson<T>(raw: string | null | undefined, fallback: T): T {
    if (!raw) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }

  async getBootstrap() {
    const now = Date.now();
    if (this.bootstrapCache && now < this.bootstrapCache.expiresAt) {
      return this.bootstrapCache.data;
    }
    if (this.bootstrapInflight) {
      return this.bootstrapInflight;
    }

    this.bootstrapInflight = (async () => {
      // Batch 1 (7 queries — stays safely inside connection_limit=10 pool)
      const [
        profiles,
        qualityReviews,
        claims,
        withdrawals,
        allocations,
        ledger,
        greenPickups,
      ] = await Promise.all([
        this.prisma.businessProfileRecord.findMany({ orderBy: { updatedAt: 'desc' } }),
        this.prisma.productQualityReview.findMany({ orderBy: { updatedAt: 'desc' } }),
        this.prisma.platformClaim.findMany({ orderBy: { updatedAt: 'desc' } }),
        this.prisma.platformWithdrawal.findMany({ orderBy: { updatedAt: 'desc' } }),
        this.prisma.escrowAllocation.findMany({ include: { order: { select: { orderCode: true } } }, take: 150 }),
        this.prisma.ledgerEntry.findMany({ orderBy: { createdAt: 'desc' }, take: 150 }),
        this.prisma.platformGreenPickup.findMany({ orderBy: { updatedAt: 'desc' } }),
      ]);

      // Batch 2 (7 queries)
      const [
        greenVouchers,
        htxProducts,
        htxOrders,
        addresses,
        shipments,
        confirmations,
        fund,
      ] = await Promise.all([
        this.prisma.platformGreenVoucher.findMany({ orderBy: { createdAt: 'desc' } }),
        this.prisma.htxCatalogItem.findMany({ orderBy: { id: 'asc' } }),
        this.prisma.htxCatalogOrder.findMany({ orderBy: { updatedAt: 'desc' } }),
        this.prisma.customerAddress.findMany({ orderBy: { createdAt: 'asc' } }),
        this.prisma.platformShipment.findMany({ orderBy: { updatedAt: 'desc' }, take: 100 }),
        this.prisma.supplierConfirmationRecord.findMany({ orderBy: { updatedAt: 'desc' }, take: 100 }),
        this.prisma.platformFundRecord.findUnique({
          where: { id: 'default' },
          include: { transactions: { orderBy: { timestamp: 'desc' }, take: 100 } },
        }),
      ]);

      const payload = {
      profiles: profiles.map((p) => {
        const extra = this.parseJson<Record<string, any>>(p.payloadJson, {});
        return {
          ...extra,
          id: p.id,
          role: p.role,
          businessName: p.businessName,
          contactName: p.contactName,
          phone: p.phone,
          taxCode: p.taxCode,
          address: p.address,
          ...(p.capacityKg !== null ? { capacityKg: p.capacityKg } : {}),
          status: p.status,
          ...(p.layer1Status ? { layer1Status: p.layer1Status } : {}),
          ...(p.layer1Note ? { layer1Note: p.layer1Note } : {}),
          ...(p.layer2Status ? { layer2Status: p.layer2Status } : {}),
          ...(p.layer2Note ? { layer2Note: p.layer2Note } : {}),
          ...(p.rejectionReason ? { rejectionReason: p.rejectionReason } : {}),
          ...(p.submittedAt ? { submittedAt: p.submittedAt } : {}),
          ...(p.reviewedAt ? { reviewedAt: p.reviewedAt } : {}),
        };
      }),
      qualityReviews: qualityReviews.map((q) => ({
        productId: q.productId,
        supplierId: q.supplierId,
        grade: q.grade,
        ...(q.yieldPercent !== null ? { yieldPercent: q.yieldPercent } : {}),
        ...(q.brix !== null ? { brix: q.brix } : {}),
        revision: q.revision,
        status: q.status,
        ...(q.note ? { note: q.note } : {}),
        submittedAt: q.submittedAt,
        ...(q.reviewedAt ? { reviewedAt: q.reviewedAt } : {}),
      })),
      claims: claims.map((c) => ({
        id: c.id,
        orderId: c.orderId,
        customerId: c.customerId,
        supplierId: c.supplierId,
        lines: this.parseJson(c.linesJson, []),
        ...(c.approvedLinesJson ? { approvedLines: this.parseJson(c.approvedLinesJson, []) } : {}),
        reason: c.reason,
        images: this.parseJson(c.imagesJson, []),
        ...(c.response ? { response: c.response } : {}),
        status: c.status,
        ...(c.refundVnd !== null ? { refundVnd: c.refundVnd } : {}),
        ...(c.decisionNote ? { decisionNote: c.decisionNote } : {}),
        submittedAt: c.submittedAt,
        ...(c.decidedAt ? { decidedAt: c.decidedAt } : {}),
      })),
      withdrawals: withdrawals.map((w) => ({
        id: w.id,
        supplierId: w.supplierId,
        amountVnd: w.amountVnd,
        requestKey: w.requestKey,
        status: w.status,
        ...(w.note ? { note: w.note } : {}),
        createdAt: w.createdAt,
        ...(w.reviewedAt ? { reviewedAt: w.reviewedAt } : {}),
      })),
      allocations: allocations.map((a) => ({
        id: a.id,
        orderId: a.order?.orderCode || a.orderId,
        supplierId: a.supplierId,
        goodsVnd: a.goodsVnd,
        refundedVnd: a.refundedVnd,
        feeVnd: a.feeVnd,
        supplierNetVnd: a.supplierNetVnd,
        status: a.status,
        ...(a.settledAt ? { settledAt: a.settledAt.toISOString() } : {}),
      })),
      ledger: ledger.map((l) => ({
        id: l.id,
        key: `${l.kind.toLowerCase()}:${l.orderId || l.id}`,
        kind: l.kind,
        ...(l.orderId ? { orderId: l.orderId } : {}),
        ...(l.supplierId ? { supplierId: l.supplierId } : {}),
        amountVnd: l.amountVnd,
        ...(l.feeVnd ? { feeVnd: l.feeVnd } : {}),
        createdAt: l.createdAt.toISOString(),
      })),
      greenPickups: greenPickups.map((g) => ({
        id: g.id,
        customerId: g.customerId,
        types: this.parseJson(g.typesJson, []),
        ...(g.otherType ? { otherType: g.otherType } : {}),
        expectedKg: g.expectedKg,
        ...(g.actualKg !== null ? { actualKg: g.actualKg } : {}),
        appointment: g.appointment,
        address: g.address,
        status: g.status,
        ...(g.completedAt ? { completedAt: g.completedAt } : {}),
        ...(g.receivedAt ? { receivedAt: g.receivedAt } : {}),
      })),
      greenVouchers: greenVouchers.map((v) => ({
        id: v.id,
        customerId: v.customerId,
        valueVnd: v.valueVnd,
        requestKey: v.requestKey,
        ...(v.usedOrderId ? { usedOrderId: v.usedOrderId } : {}),
      })),
      htxProducts: htxProducts.map((p) => ({
        id: p.id,
        name: p.name,
        category: p.category,
        description: p.description,
        packaging: p.packaging,
        priceVnd: p.priceVnd,
        stock: p.stock,
        ...(p.imageUrl ? { imageUrl: p.imageUrl } : {}),
        active: p.active,
      })),
      htxOrders: htxOrders.map((o) => ({
        id: o.id,
        customer: o.customer,
        quantity: o.quantity,
        productId: o.productId,
        productName: o.productName,
        priceVnd: o.priceVnd,
        placedAt: o.placedAt,
        status: o.status,
      })),
      addresses: addresses.map((a) => ({
        id: a.id,
        customerId: a.customerId,
        label: a.label,
        address: a.address,
        deliveryZone: a.deliveryZone,
      })),
      shipments: shipments.map((s) => ({
        id: s.id,
        ...(s.deliveryDate ? { deliveryDate: s.deliveryDate } : {}),
        ...(s.deliverySlot ? { deliverySlot: s.deliverySlot } : {}),
        orderIds: this.parseJson(s.orderIdsJson, []),
        routeLabel: s.routeLabel,
        status: s.status,
        ...(s.driverName ? { driverName: s.driverName } : {}),
        ...(s.driverPhone ? { driverPhone: s.driverPhone } : {}),
        ...(s.vehiclePlate ? { vehiclePlate: s.vehiclePlate } : {}),
        trackingLabel: s.trackingLabel,
      })),
      confirmations: confirmations.map((c) => ({
        supplierId: c.supplierId,
        orderIds: this.parseJson(c.orderIdsJson, []),
        confirmedAt: c.confirmedAt,
        ...(c.vehiclePlate ? { vehiclePlate: c.vehiclePlate } : {}),
        ...(c.estimatedArrivalAt ? { estimatedArrivalAt: c.estimatedArrivalAt } : {}),
      })),
      platformFund: fund
        ? {
            totalRevenueVnd: fund.totalRevenueVnd,
            totalSupplierCommissionsVnd: fund.totalSupplierCommissionsVnd,
            totalDriverCommissionsVnd: fund.totalDriverCommissionsVnd,
            totalInsuranceCommissionsVnd: fund.totalInsuranceCommissionsVnd,
            totalOrganicCommissionsVnd: fund.totalOrganicCommissionsVnd,
            transactions: fund.transactions,
          }
        : null,
      };
      this.bootstrapCache = { data: payload, expiresAt: Date.now() + 3000 };
      return payload;
    })().finally(() => {
      this.bootstrapInflight = null;
    });

    return this.bootstrapInflight;
  }

  async upsertProfile(id: string, body: any) {
    this.invalidateCache();
    const {
      role,
      businessName,
      contactName,
      phone,
      taxCode,
      address,
      capacityKg,
      status,
      layer1Status,
      layer1Note,
      layer2Status,
      layer2Note,
      rejectionReason,
      submittedAt,
      reviewedAt,
      ...extra
    } = body || {};

    const payloadJson = JSON.stringify(extra);
    const saved = await this.prisma.businessProfileRecord.upsert({
      where: { id },
      create: {
        id,
        role: role || 'SUPPLIER',
        businessName: businessName || id,
        contactName: contactName || '',
        phone: phone || '',
        taxCode: taxCode || '',
        address: address || '',
        capacityKg: capacityKg != null ? Math.round(Number(capacityKg)) : null,
        status: status || 'PENDING',
        layer1Status: layer1Status || null,
        layer1Note: layer1Note || null,
        layer2Status: layer2Status || null,
        layer2Note: layer2Note || null,
        rejectionReason: rejectionReason || null,
        submittedAt: submittedAt || null,
        reviewedAt: reviewedAt || null,
        payloadJson,
      },
      update: {
        role: role || undefined,
        businessName: businessName || undefined,
        contactName: contactName ?? undefined,
        phone: phone ?? undefined,
        taxCode: taxCode ?? undefined,
        address: address ?? undefined,
        capacityKg: capacityKg != null ? Math.round(Number(capacityKg)) : undefined,
        status: status || undefined,
        layer1Status: layer1Status ?? undefined,
        layer1Note: layer1Note ?? undefined,
        layer2Status: layer2Status ?? undefined,
        layer2Note: layer2Note ?? undefined,
        rejectionReason: rejectionReason ?? null,
        submittedAt: submittedAt ?? undefined,
        reviewedAt: reviewedAt ?? undefined,
        payloadJson,
      },
    });
    // Đồng bộ tên & địa chỉ chuẩn vào bảng User để nhất quán trên toàn hệ thống
    if (businessName || address || phone) {
      await this.prisma.user
        .updateMany({
          where: { id },
          data: {
            ...(businessName ? { name: businessName, companyName: businessName } : {}),
            ...(address ? { address } : {}),
            ...(phone ? { phone } : {}),
          },
        })
        .catch(() => {});
    }
    return saved;
  }

  async upsertQualityReview(productId: string, body: any) {
    this.invalidateCache();
    return this.prisma.productQualityReview.upsert({
      where: { productId },
      create: {
        productId,
        supplierId: body.supplierId || 'supplier-1',
        grade: body.grade || 'A',
        yieldPercent: body.yieldPercent != null ? Number(body.yieldPercent) : null,
        brix: body.brix != null ? Number(body.brix) : null,
        revision: Number(body.revision) || 1,
        status: body.status || 'PENDING',
        note: body.note || null,
        submittedAt: body.submittedAt || new Date().toISOString(),
        reviewedAt: body.reviewedAt || null,
      },
      update: {
        grade: body.grade || undefined,
        yieldPercent: body.yieldPercent != null ? Number(body.yieldPercent) : undefined,
        brix: body.brix != null ? Number(body.brix) : undefined,
        revision: body.revision != null ? Number(body.revision) : undefined,
        status: body.status || undefined,
        note: body.note ?? undefined,
        reviewedAt: body.reviewedAt ?? undefined,
      },
    });
  }

  async upsertClaim(id: string, body: any) {
    this.invalidateCache();
    return this.prisma.platformClaim.upsert({
      where: { id },
      create: {
        id,
        orderId: body.orderId || '',
        customerId: body.customerId || 'customer-1',
        supplierId: body.supplierId || 'supplier-1',
        linesJson: JSON.stringify(body.lines || []),
        approvedLinesJson: body.approvedLines ? JSON.stringify(body.approvedLines) : null,
        reason: body.reason || '',
        imagesJson: JSON.stringify(body.images || []),
        response: body.response || null,
        status: body.status || 'OPEN',
        refundVnd: body.refundVnd != null ? Math.round(Number(body.refundVnd)) : null,
        decisionNote: body.decisionNote || null,
        submittedAt: body.submittedAt || new Date().toISOString(),
        decidedAt: body.decidedAt || null,
      },
      update: {
        linesJson: body.lines ? JSON.stringify(body.lines) : undefined,
        approvedLinesJson: body.approvedLines ? JSON.stringify(body.approvedLines) : undefined,
        reason: body.reason ?? undefined,
        imagesJson: body.images ? JSON.stringify(body.images) : undefined,
        response: body.response ?? undefined,
        status: body.status || undefined,
        refundVnd: body.refundVnd != null ? Math.round(Number(body.refundVnd)) : undefined,
        decisionNote: body.decisionNote ?? undefined,
        decidedAt: body.decidedAt ?? undefined,
      },
    });
  }

  async upsertWithdrawal(id: string, body: any) {
    this.invalidateCache();
    const requestKey = body.requestKey || id;
    return this.prisma.platformWithdrawal.upsert({
      where: { id },
      create: {
        id,
        supplierId: body.supplierId || 'supplier-1',
        amountVnd: Math.round(Number(body.amountVnd) || 0),
        requestKey,
        status: body.status || 'PENDING',
        note: body.note || null,
        createdAt: body.createdAt || new Date().toISOString(),
        reviewedAt: body.reviewedAt || null,
      },
      update: {
        status: body.status || undefined,
        note: body.note ?? undefined,
        reviewedAt: body.reviewedAt ?? undefined,
      },
    });
  }

  async upsertGreenPickup(id: string, body: any) {
    this.invalidateCache();
    return this.prisma.platformGreenPickup.upsert({
      where: { id },
      create: {
        id,
        customerId: body.customerId || 'customer-1',
        typesJson: JSON.stringify(body.types || []),
        otherType: body.otherType || null,
        expectedKg: Math.round(Number(body.expectedKg) || 1),
        actualKg: body.actualKg != null ? Math.round(Number(body.actualKg)) : null,
        appointment: body.appointment || new Date().toISOString().slice(0, 16),
        address: body.address || '',
        status: body.status || 'WAITING',
        completedAt: body.completedAt || null,
        receivedAt: body.receivedAt || null,
      },
      update: {
        typesJson: body.types ? JSON.stringify(body.types) : undefined,
        otherType: body.otherType ?? undefined,
        actualKg: body.actualKg != null ? Math.round(Number(body.actualKg)) : undefined,
        status: body.status || undefined,
        completedAt: body.completedAt ?? undefined,
        receivedAt: body.receivedAt ?? undefined,
      },
    });
  }

  async upsertGreenVoucher(id: string, body: any) {
    this.invalidateCache();
    const requestKey = body.requestKey || id;
    return this.prisma.platformGreenVoucher.upsert({
      where: { id },
      create: {
        id,
        customerId: body.customerId || 'customer-1',
        valueVnd: Math.round(Number(body.valueVnd) || 0),
        requestKey,
        usedOrderId: body.usedOrderId || null,
      },
      update: {
        usedOrderId: body.usedOrderId ?? undefined,
      },
    });
  }

  async upsertHtxProduct(id: string, body: any) {
    this.invalidateCache();
    return this.prisma.htxCatalogItem.upsert({
      where: { id },
      create: {
        id,
        name: body.name || 'Sản phẩm HTX',
        category: body.category || 'Phân bón hữu cơ',
        description: body.description || '',
        packaging: body.packaging || 'Bao 25 kg',
        priceVnd: Math.round(Number(body.priceVnd) || 0),
        stock: Math.round(Number(body.stock) || 0),
        imageUrl: body.imageUrl || null,
        active: body.active !== false,
      },
      update: {
        name: body.name ?? undefined,
        category: body.category ?? undefined,
        description: body.description ?? undefined,
        packaging: body.packaging ?? undefined,
        priceVnd: body.priceVnd != null ? Math.round(Number(body.priceVnd)) : undefined,
        stock: body.stock != null ? Math.round(Number(body.stock)) : undefined,
        imageUrl: body.imageUrl ?? undefined,
        active: body.active !== undefined ? Boolean(body.active) : undefined,
      },
    });
  }

  async upsertHtxOrder(id: string, body: any) {
    this.invalidateCache();
    return this.prisma.htxCatalogOrder.upsert({
      where: { id },
      create: {
        id,
        customer: body.customer || '',
        quantity: Math.round(Number(body.quantity) || 1),
        productId: body.productId || '',
        productName: body.productName || '',
        priceVnd: Math.round(Number(body.priceVnd) || 0),
        placedAt: body.placedAt || new Date().toISOString(),
        status: body.status || 'PENDING',
      },
      update: {
        status: body.status || undefined,
      },
    });
  }

  async upsertAddress(id: string, body: any) {
    this.invalidateCache();
    return this.prisma.customerAddress.upsert({
      where: { id },
      create: {
        id,
        customerId: body.customerId || 'customer-1',
        label: body.label || 'Địa chỉ giao hàng',
        address: body.address || '',
        deliveryZone: body.deliveryZone || 'Q1',
      },
      update: {
        label: body.label ?? undefined,
        address: body.address ?? undefined,
        deliveryZone: body.deliveryZone ?? undefined,
      },
    });
  }

  async upsertShipment(id: string, body: any) {
    this.invalidateCache();
    return this.prisma.platformShipment.upsert({
      where: { id },
      create: {
        id,
        deliveryDate: body.deliveryDate || null,
        deliverySlot: body.deliverySlot || null,
        orderIdsJson: JSON.stringify(body.orderIds || []),
        routeLabel: body.routeLabel || 'Tuyến giao hàng',
        status: body.status || 'PENDING',
        driverName: body.driverName || null,
        driverPhone: body.driverPhone || null,
        vehiclePlate: body.vehiclePlate || null,
        trackingLabel: body.trackingLabel || '',
      },
      update: {
        orderIdsJson: body.orderIds ? JSON.stringify(body.orderIds) : undefined,
        routeLabel: body.routeLabel ?? undefined,
        status: body.status || undefined,
        driverName: body.driverName ?? undefined,
        driverPhone: body.driverPhone ?? undefined,
        vehiclePlate: body.vehiclePlate ?? undefined,
        trackingLabel: body.trackingLabel ?? undefined,
      },
    });
  }

  async upsertConfirmation(id: string, body: any) {
    this.invalidateCache();
    return this.prisma.supplierConfirmationRecord.upsert({
      where: { id },
      create: {
        id,
        supplierId: body.supplierId || 'supplier-1',
        orderIdsJson: JSON.stringify(body.orderIds || []),
        confirmedAt: body.confirmedAt || new Date().toISOString(),
        vehiclePlate: body.vehiclePlate || null,
        estimatedArrivalAt: body.estimatedArrivalAt || null,
      },
      update: {
        orderIdsJson: body.orderIds ? JSON.stringify(body.orderIds) : undefined,
        vehiclePlate: body.vehiclePlate ?? undefined,
        estimatedArrivalAt: body.estimatedArrivalAt ?? undefined,
      },
    });
  }

  async recordPlatformFundTx(body: {
    id: string;
    orderCode: string;
    supplierCommissionVnd: number;
    driverCommissionVnd: number;
    insuranceCommissionVnd: number;
    organicCommissionVnd?: number;
    totalPlatformRevenueVnd: number;
    description: string;
    timestamp?: string;
  }) {
    this.invalidateCache();
    await this.prisma.platformFundRecord.upsert({
      where: { id: 'default' },
      create: { id: 'default' },
      update: {},
    });

    const existing = await this.prisma.platformFundTx.findUnique({ where: { id: body.id } });
    if (!existing) {
      await this.prisma.platformFundTx.create({
        data: {
          id: body.id,
          fundId: 'default',
          orderCode: body.orderCode,
          supplierCommissionVnd: Math.round(body.supplierCommissionVnd || 0),
          driverCommissionVnd: Math.round(body.driverCommissionVnd || 0),
          insuranceCommissionVnd: Math.round(body.insuranceCommissionVnd || 0),
          organicCommissionVnd: Math.round(body.organicCommissionVnd || 0),
          totalPlatformRevenueVnd: Math.round(body.totalPlatformRevenueVnd || 0),
          description: body.description || '',
          timestamp: body.timestamp || new Date().toISOString(),
        },
      });
      await this.prisma.platformFundRecord.update({
        where: { id: 'default' },
        data: {
          totalRevenueVnd: { increment: Math.round(body.totalPlatformRevenueVnd || 0) },
          totalSupplierCommissionsVnd: { increment: Math.round(body.supplierCommissionVnd || 0) },
          totalDriverCommissionsVnd: { increment: Math.round(body.driverCommissionVnd || 0) },
          totalInsuranceCommissionsVnd: { increment: Math.round(body.insuranceCommissionVnd || 0) },
          totalOrganicCommissionsVnd: { increment: Math.round(body.organicCommissionVnd || 0) },
        },
      });
    }

    return this.prisma.platformFundRecord.findUnique({
      where: { id: 'default' },
      include: { transactions: { orderBy: { timestamp: 'desc' }, take: 100 } },
    });
  }

  async getPlatformFund() {
    const fund = await this.prisma.platformFundRecord.findUnique({
      where: { id: 'default' },
      include: { transactions: { orderBy: { timestamp: 'desc' }, take: 100 } },
    });
    return (
      fund || {
        totalRevenueVnd: 0,
        totalSupplierCommissionsVnd: 0,
        totalDriverCommissionsVnd: 0,
        totalInsuranceCommissionsVnd: 0,
        totalOrganicCommissionsVnd: 0,
        transactions: [],
      }
    );
  }

  async listChatMessages(conversationKey?: string, supplierId?: string, customerId?: string) {
    const rows = await this.prisma.chatMessage.findMany({
      where: {
        ...(conversationKey ? { conversationKey } : {}),
        ...(supplierId ? { supplierId } : {}),
        ...(customerId ? { customerId } : {}),
      },
      orderBy: { sentAt: 'asc' },
      take: 200,
    });
    return rows.map((r) => ({
      id: r.id,
      conversationKey: r.conversationKey,
      customerId: r.customerId,
      supplierId: r.supplierId,
      productId: r.productId,
      senderRole: r.senderRole,
      senderName: r.senderName,
      text: r.text,
      sentAt: Number(r.sentAt),
    }));
  }

  async sendChatMessage(body: {
    conversationKey: string;
    customerId: string;
    supplierId: string;
    productId?: string | null;
    senderRole?: string;
    senderName?: string;
    text: string;
    sentAt?: number;
  }) {
    const created = await this.prisma.chatMessage.create({
      data: {
        conversationKey: body.conversationKey,
        customerId: body.customerId,
        supplierId: body.supplierId,
        productId: body.productId || null,
        senderRole: body.senderRole || 'BUYER',
        senderName: body.senderName || 'Khách hàng F&B',
        text: (body.text || '').trim().slice(0, 1000),
        sentAt: BigInt(body.sentAt || Date.now()),
      },
    });
    return {
      id: created.id,
      conversationKey: created.conversationKey,
      customerId: created.customerId,
      supplierId: created.supplierId,
      productId: created.productId,
      senderRole: created.senderRole,
      senderName: created.senderName,
      text: created.text,
      sentAt: Number(created.sentAt),
    };
  }
}
