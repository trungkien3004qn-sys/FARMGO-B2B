import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class PreordersService {
  constructor(private prisma: PrismaService) {}

  private saleableKg(expectedKg: number, lossPercent: number) {
    return expectedKg - Math.ceil((expectedKg * lossPercent) / 100);
  }

  private depositFor(totalVnd: number) {
    return Math.round(totalVnd / 10);
  }

  async getMarket() {
    const [lots, preorders, requests] = await Promise.all([
      this.prisma.harvestLot.findMany({
        orderBy: { postedAt: 'desc' },
      }),
      this.prisma.preorder.findMany({
        orderBy: { placedAt: 'desc' },
      }),
      this.prisma.harvestRequest.findMany({
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      lots: lots.map((lot) => ({
        id: lot.lotCode,
        dbId: lot.id,
        supplierId: lot.supplierId,
        supplierName: lot.supplierName,
        productId: lot.productId,
        productName: lot.productName,
        title: lot.title,
        region: lot.region,
        grade: lot.grade,
        color: lot.color,
        postedAt: lot.postedAt.toISOString(),
        harvestDate: lot.harvestDate,
        pricePerKg: lot.pricePerKg,
        expectedKg: lot.expectedKg,
        lossPercent: lot.lossPercent,
        sellerDepositVnd: lot.sellerDepositVnd,
        imageUrl: lot.imageUrl || undefined,
        completedAt: lot.completedAt ? lot.completedAt.toISOString() : undefined,
      })),
      orders: preorders.map((order) => {
        const matchedLot = lots.find((l) => l.id === order.lotId);
        return {
          id: order.preorderCode,
          dbId: order.id,
          lotId: matchedLot?.lotCode || order.lotId,
          customerId: order.customerId,
          customerName: order.customerName || undefined,
          requestKey: order.requestKey,
          quantityKg: order.quantityKg,
          totalVnd: order.totalVnd,
          depositVnd: order.depositVnd,
          status: order.status,
          placedAt: order.placedAt.toISOString(),
          confirmedAt: order.confirmedAt ? order.confirmedAt.toISOString() : undefined,
          depositedAt: order.depositedAt ? order.depositedAt.toISOString() : undefined,
        };
      }),
      requests: requests.map((req) => ({
        id: req.requestCode,
        customerId: req.customerId,
        customerName: req.customerName || undefined,
        productName: req.productName,
        quantityKg: req.quantityKg,
        neededDate: req.neededDate,
        note: req.note || undefined,
        createdAt: req.createdAt.toISOString(),
      })),
    };
  }

  async createLot(body: {
    supplierId?: string;
    supplierName?: string;
    productId: string;
    productName?: string;
    title: string;
    region: string;
    grade?: string;
    color?: string;
    harvestDate: string;
    pricePerKg: number;
    expectedKg: number;
    lossPercent?: number;
    sellerDepositVnd?: number;
    imageUrl?: string;
  }) {
    if (!body.title?.trim() || !body.region?.trim()) {
      throw new BadRequestException('Nhập tên lô và vùng trồng.');
    }
    const expectedKg = Math.round(Number(body.expectedKg));
    const pricePerKg = Math.round(Number(body.pricePerKg));
    const lossPercent = Math.round(Number(body.lossPercent ?? 10));
    if (expectedKg <= 0 || pricePerKg <= 0) {
      throw new BadRequestException('Giá và sản lượng phải lớn hơn 0.');
    }
    const saleable = this.saleableKg(expectedKg, lossPercent);
    if (saleable <= 0) {
      throw new BadRequestException('Tỷ lệ hao hụt phải để lại ít nhất 1 kg bán được.');
    }

    const lotCode = `LOT-${Date.now().toString().slice(-6)}`;
    const sellerDepositVnd =
      body.sellerDepositVnd != null
        ? Math.round(Number(body.sellerDepositVnd))
        : this.depositFor(saleable * pricePerKg);

    const created = await this.prisma.harvestLot.create({
      data: {
        lotCode,
        supplierId: body.supplierId || 'supplier-1',
        supplierName: body.supplierName || 'Nhà Vườn Chú Sáu',
        productId: body.productId || `custom-${Date.now()}`,
        productName: body.productName || body.productId || body.title,
        title: body.title.trim(),
        region: body.region.trim(),
        grade: body.grade || 'Loại 1',
        color: body.color || 'gold',
        harvestDate: body.harvestDate,
        pricePerKg,
        expectedKg,
        lossPercent,
        sellerDepositVnd,
        imageUrl: body.imageUrl || '/banners/farmgo-fruit.webp',
      },
    });

    return {
      id: created.lotCode,
      dbId: created.id,
      supplierId: created.supplierId,
      supplierName: created.supplierName,
      productId: created.productId,
      productName: created.productName,
      title: created.title,
      region: created.region,
      grade: created.grade,
      color: created.color,
      postedAt: created.postedAt.toISOString(),
      harvestDate: created.harvestDate,
      pricePerKg: created.pricePerKg,
      expectedKg: created.expectedKg,
      lossPercent: created.lossPercent,
      sellerDepositVnd: created.sellerDepositVnd,
      imageUrl: created.imageUrl || undefined,
    };
  }

  async completeLot(lotIdOrCode: string) {
    const lot = await this.prisma.harvestLot.findFirst({
      where: { OR: [{ lotCode: lotIdOrCode }, { id: lotIdOrCode }] },
    });
    if (!lot) throw new NotFoundException('Không tìm thấy lô hàng đặt trước.');
    const updated = await this.prisma.harvestLot.update({
      where: { id: lot.id },
      data: { completedAt: lot.completedAt || new Date() },
    });
    return { id: updated.lotCode, completedAt: updated.completedAt?.toISOString() };
  }

  async createPreorder(body: {
    lotId: string;
    customerId?: string;
    customerName?: string;
    quantityKg: number;
    requestKey: string;
  }) {
    if (!body.requestKey?.trim()) {
      throw new BadRequestException('Thiếu mã yêu cầu đặt trước.');
    }
    const existing = await this.prisma.preorder.findUnique({
      where: { requestKey: body.requestKey },
      include: { lot: true },
    });
    if (existing) {
      return {
        id: existing.preorderCode,
        lotId: existing.lot.lotCode,
        customerId: existing.customerId,
        customerName: existing.customerName || undefined,
        requestKey: existing.requestKey,
        quantityKg: existing.quantityKg,
        totalVnd: existing.totalVnd,
        depositVnd: existing.depositVnd,
        status: existing.status,
        placedAt: existing.placedAt.toISOString(),
        confirmedAt: existing.confirmedAt?.toISOString(),
        depositedAt: existing.depositedAt?.toISOString(),
      };
    }

    const lot = await this.prisma.harvestLot.findFirst({
      where: { OR: [{ lotCode: body.lotId }, { id: body.lotId }] },
      include: { preorders: true },
    });
    if (!lot) throw new NotFoundException('Không tìm thấy lô đặt trước.');
    if (lot.completedAt) throw new BadRequestException('Lô hàng đã hoàn tất, không nhận đặt thêm.');

    const qty = Math.round(Number(body.quantityKg));
    if (qty <= 0) throw new BadRequestException('Khối lượng đặt trước phải lớn hơn 0.');

    const depositedKg = lot.preorders
      .filter((p) => p.status === 'DEPOSITED')
      .reduce((sum, p) => sum + p.quantityKg, 0);
    const remaining = this.saleableKg(lot.expectedKg, lot.lossPercent) - depositedKg;
    if (qty > remaining) {
      throw new BadRequestException(`Lô hàng chỉ còn ${remaining} kg cho phép đặt trước.`);
    }

    const totalVnd = qty * lot.pricePerKg;
    const depositVnd = this.depositFor(totalVnd);
    const preorderCode = `PRE-${Date.now().toString().slice(-6)}`;

    const created = await this.prisma.preorder.create({
      data: {
        preorderCode,
        lotId: lot.id,
        customerId: body.customerId || 'customer-1',
        customerName: body.customerName || 'Highlands Coffee – Vincom Plaza Pleiku',
        requestKey: body.requestKey,
        quantityKg: qty,
        totalVnd,
        depositVnd,
        status: 'PENDING',
      },
    });

    return {
      id: created.preorderCode,
      lotId: lot.lotCode,
      customerId: created.customerId,
      customerName: created.customerName || undefined,
      requestKey: created.requestKey,
      quantityKg: created.quantityKg,
      totalVnd: created.totalVnd,
      depositVnd: created.depositVnd,
      status: created.status,
      placedAt: created.placedAt.toISOString(),
    };
  }

  async confirmPreorder(orderIdOrCode: string) {
    const order = await this.prisma.preorder.findFirst({
      where: { OR: [{ preorderCode: orderIdOrCode }, { id: orderIdOrCode }] },
      include: { lot: true },
    });
    if (!order) throw new NotFoundException('Không tìm thấy đơn đặt trước.');
    const updated = await this.prisma.preorder.update({
      where: { id: order.id },
      data: {
        status: order.status === 'PENDING' ? 'CONFIRMED' : order.status,
        confirmedAt: order.confirmedAt || new Date(),
      },
    });
    return {
      id: updated.preorderCode,
      lotId: order.lot.lotCode,
      status: updated.status,
      confirmedAt: updated.confirmedAt?.toISOString(),
    };
  }

  async depositPreorder(orderIdOrCode: string) {
    const order = await this.prisma.preorder.findFirst({
      where: { OR: [{ preorderCode: orderIdOrCode }, { id: orderIdOrCode }] },
      include: { lot: true },
    });
    if (!order) throw new NotFoundException('Không tìm thấy đơn đặt trước.');
    const updated = await this.prisma.preorder.update({
      where: { id: order.id },
      data: {
        status: 'DEPOSITED',
        confirmedAt: order.confirmedAt || new Date(),
        depositedAt: order.depositedAt || new Date(),
      },
    });
    return {
      id: updated.preorderCode,
      lotId: order.lot.lotCode,
      status: updated.status,
      depositedAt: updated.depositedAt?.toISOString(),
    };
  }

  async createRequest(body: {
    customerId?: string;
    customerName?: string;
    productName: string;
    quantityKg: number;
    neededDate: string;
    note?: string;
  }) {
    if (!body.productName?.trim()) {
      throw new BadRequestException('Vui lòng nhập tên mặt hàng cần đặt.');
    }
    const requestCode = `REQ-${Date.now().toString().slice(-6)}`;
    const created = await this.prisma.harvestRequest.create({
      data: {
        requestCode,
        customerId: body.customerId || 'customer-1',
        customerName: body.customerName || 'Highlands Coffee – Vincom Plaza Pleiku',
        productName: body.productName.trim(),
        quantityKg: Math.max(1, Math.round(Number(body.quantityKg))),
        neededDate: body.neededDate,
        note: body.note?.trim() || undefined,
      },
    });
    return {
      id: created.requestCode,
      customerId: created.customerId,
      customerName: created.customerName || undefined,
      productName: created.productName,
      quantityKg: created.quantityKg,
      neededDate: created.neededDate,
      note: created.note || undefined,
      createdAt: created.createdAt.toISOString(),
    };
  }
}
