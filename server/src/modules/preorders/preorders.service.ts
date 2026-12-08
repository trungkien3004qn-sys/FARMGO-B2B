import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class PreordersService {
  constructor(private prisma: PrismaService) {}

  private async ensureSeedLot() {
    const count = await this.prisma.harvestLot.count();
    if (count > 0) return;
    const nowIso = new Date().toISOString();
    const harvestDate = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    await this.prisma.harvestLot.create({
      data: {
        id: 'LOT-MAU-02',
        supplierId: 'supplier-1',
        productId: 'bo-gia-lai',
        productName: 'Bơ',
        title: 'Bơ Gia Lai vụ tháng tới',
        region: 'Gia Lai',
        grade: 'Loại 1',
        color: 'green',
        postedAt: nowIso,
        harvestDate,
        pricePerKg: 35000,
        expectedKg: 10000,
        lossPercent: 10,
        imageUrl: '/images/products/bo-gia-lai.jpg',
      },
    });
  }

  async getMarket() {
    await this.ensureSeedLot();
    const [lots, orders, requests] = await Promise.all([
      this.prisma.harvestLot.findMany({ orderBy: { createdAt: 'desc' } }),
      this.prisma.preorder.findMany({ orderBy: { createdAt: 'desc' } }),
      this.prisma.harvestRequest.findMany({ orderBy: { createdAt: 'desc' } }),
    ]);
    return { lots, orders, requests };
  }

  async createLot(body: any) {
    const title = String(body?.title || '').trim();
    const region = String(body?.region || 'Gia Lai').trim();
    const productName = String(body?.productName || body?.productId || '').trim();
    if (!title || !productName) {
      throw new BadRequestException('Vui lòng nhập đầy đủ tên lô và tên sản phẩm.');
    }
    const id = body?.id || `LOT-${Date.now().toString().slice(-6)}`;
    return this.prisma.harvestLot.create({
      data: {
        id,
        supplierId: String(body?.supplierId || 'supplier-1'),
        productId: String(body?.productId || `custom-${Date.now()}`),
        productName,
        title,
        region,
        grade: String(body?.grade || 'Loại 1'),
        color: String(body?.color || 'green'),
        postedAt: String(body?.postedAt || new Date().toISOString()),
        harvestDate: String(body?.harvestDate || new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10)),
        pricePerKg: Math.max(1000, Math.round(Number(body?.pricePerKg) || 25000)),
        expectedKg: Math.max(1, Math.round(Number(body?.expectedKg) || 500)),
        lossPercent: Math.max(0, Math.min(99, Math.round(Number(body?.lossPercent) || 10))),
        imageUrl: body?.imageUrl || '/banners/farmgo-fruit.webp',
      },
    });
  }

  async completeLot(id: string) {
    const existing = await this.prisma.harvestLot.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Không tìm thấy lô đăng bán trước.');
    return this.prisma.harvestLot.update({
      where: { id },
      data: { completedAt: existing.completedAt || new Date().toISOString() },
    });
  }

  async createPreorder(body: any) {
    const lotId = String(body?.lotId || '').trim();
    const customerId = String(body?.customerId || 'customer-1').trim();
    const quantityKg = Math.round(Number(body?.quantityKg) || 0);
    const requestKey = String(body?.requestKey || `req-${Date.now()}`);
    if (!lotId || quantityKg <= 0) {
      throw new BadRequestException('Thiếu mã lô hoặc khối lượng đặt trước.');
    }
    const lot = await this.prisma.harvestLot.findUnique({ where: { id: lotId } });
    if (!lot) throw new NotFoundException('Không tìm thấy lô đăng bán trước.');
    const existing = await this.prisma.preorder.findFirst({
      where: { customerId, requestKey },
    });
    if (existing) return existing;

    const totalVnd = quantityKg * lot.pricePerKg;
    const depositVnd = Math.round(totalVnd / 10);
    const id = body?.id || `FG-PH-${Date.now().toString().slice(-6)}`;
    return this.prisma.preorder.create({
      data: {
        id,
        lotId,
        customerId,
        quantityKg,
        pricePerKg: lot.pricePerKg,
        totalVnd,
        depositVnd,
        requestKey,
        status: 'PENDING',
      },
    });
  }

  async confirmPreorder(id: string, method: string) {
    const existing = await this.prisma.preorder.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Không tìm thấy đơn đặt trước.');
    if (existing.status !== 'PENDING') return existing;
    return this.prisma.preorder.update({
      where: { id },
      data: {
        status: 'CONFIRMED',
        verification: method === 'QR' ? 'QR' : 'OTP',
      },
    });
  }

  async depositPreorder(id: string) {
    const existing = await this.prisma.preorder.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Không tìm thấy đơn đặt trước.');
    if (existing.status === 'DEPOSITED') return existing;
    return this.prisma.preorder.update({
      where: { id },
      data: {
        status: 'DEPOSITED',
        depositedAt: new Date().toISOString(),
      },
    });
  }

  async createRequest(body: any) {
    const productName = String(body?.productName || '').trim();
    const quantityKg = Math.round(Number(body?.quantityKg) || 0);
    if (!productName || quantityKg <= 0) {
      throw new BadRequestException('Vui lòng nhập sản phẩm và sản lượng cần đặt.');
    }
    const id = body?.id || `REQ-${Date.now().toString().slice(-6)}`;
    return this.prisma.harvestRequest.create({
      data: {
        id,
        customerId: String(body?.customerId || 'customer-1'),
        productName,
        region: body?.region ? String(body.region) : null,
        quantityKg,
        targetDate: String(body?.targetDate || new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10)),
        note: body?.note ? String(body.note) : null,
      },
    });
  }
}
