import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class WalletsService {
  constructor(private prisma: PrismaService) {}

  async getOrCreateWallet(userId: string) {
    let wallet = await this.prisma.wallet.findUnique({
      where: { userId },
      include: { transactions: { orderBy: { createdAt: 'desc' }, take: 50 } },
    });
    if (!wallet) {
      const user = await this.prisma.user.findUnique({ where: { id: userId } });
      if (!user) return null;
      wallet = await this.prisma.wallet.create({
        data: { userId, availableBalanceVnd: 0, pendingEscrowVnd: 0 },
        include: { transactions: { orderBy: { createdAt: 'desc' }, take: 50 } },
      });
    }
    return wallet;
  }

  async topUp(userId: string, amountVnd: number, description?: string) {
    const amount = Math.round(Number(amountVnd) || 0);
    if (amount <= 0) throw new BadRequestException('Số tiền nạp phải lớn hơn 0.');
    const wallet = await this.getOrCreateWallet(userId);
    if (!wallet) throw new BadRequestException('Không tìm thấy tài khoản ví.');

    await this.prisma.wallet.update({
      where: { id: wallet.id },
      data: {
        availableBalanceVnd: { increment: amount },
        transactions: {
          create: {
            type: 'TOPUP',
            amountVnd: amount,
            description: description || 'Nạp tiền vào Ví FarmGoPay',
            status: 'SUCCESS',
          },
        },
      },
    });
    return this.getOrCreateWallet(userId);
  }

  async recordTransaction(
    userId: string,
    payload: {
      type: string;
      amountVnd: number;
      deltaAvailableVnd?: number;
      deltaPendingVnd?: number;
      description: string;
      referenceId?: string;
    }
  ) {
    const wallet = await this.getOrCreateWallet(userId);
    if (!wallet) return null;
    await this.prisma.wallet.update({
      where: { id: wallet.id },
      data: {
        ...(payload.deltaAvailableVnd
          ? { availableBalanceVnd: { increment: Math.round(payload.deltaAvailableVnd) } }
          : {}),
        ...(payload.deltaPendingVnd
          ? { pendingEscrowVnd: { increment: Math.round(payload.deltaPendingVnd) } }
          : {}),
        transactions: {
          create: {
            type: payload.type || 'PAYMENT',
            amountVnd: Math.round(payload.amountVnd || 0),
            description: payload.description || 'Giao dịch Ví FarmGoPay',
            status: 'SUCCESS',
            referenceId: payload.referenceId || null,
          },
        },
      },
    });
    return this.getOrCreateWallet(userId);
  }

  async listReviews(productId?: string) {
    return this.prisma.productReview.findMany({
      where: productId ? { productId } : undefined,
      orderBy: { createdAt: 'desc' },
    });
  }

  async addReview(body: { productId: string; reviewerName: string; rating: number; comment: string }) {
    if (!body.productId || !body.comment?.trim()) {
      throw new BadRequestException('Thiếu thông tin đánh giá sản phẩm.');
    }
    const product = await this.prisma.product.findUnique({ where: { id: body.productId } });
    if (!product) return null;
    return this.prisma.productReview.create({
      data: {
        productId: body.productId,
        reviewerName: body.reviewerName || 'Khách hàng F&B',
        rating: Math.max(1, Math.min(5, Math.round(body.rating || 5))),
        comment: body.comment.trim(),
      },
    });
  }

  async listSupplierProfiles() {
    return this.prisma.supplierProfileRecord.findMany({
      orderBy: { updatedAt: 'desc' },
    });
  }

  async upsertSupplierProfile(userId: string, body: any) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) return null;
    const saved = await this.prisma.supplierProfileRecord.upsert({
      where: { userId },
      create: {
        userId,
        businessName: body.businessName || user.name,
        contactName: body.contactName || user.name,
        phone: body.phone || user.phone,
        taxCode: body.taxCode || null,
        address: body.address || user.address,
        regionLabel: body.regionLabel || body.address || 'Thôn 2, Xã Ia Băng, Tỉnh Gia Lai',
        cccd: body.cccd || null,
        farmAreaHa: body.farmAreaHa != null ? Number(body.farmAreaHa) : null,
        capacityKg: body.capacityKg != null ? Math.round(Number(body.capacityKg)) : null,
        mapLat: body.mapLat != null ? Number(body.mapLat) : null,
        mapLng: body.mapLng != null ? Number(body.mapLng) : null,
        description: body.description || null,
        status: body.status || 'APPROVED',
      },
      update: {
        businessName: body.businessName || undefined,
        contactName: body.contactName || undefined,
        phone: body.phone || undefined,
        taxCode: body.taxCode || undefined,
        address: body.address || undefined,
        regionLabel: body.regionLabel || body.address || undefined,
        cccd: body.cccd || undefined,
        farmAreaHa: body.farmAreaHa != null ? Number(body.farmAreaHa) : undefined,
        capacityKg: body.capacityKg != null ? Math.round(Number(body.capacityKg)) : undefined,
        mapLat: body.mapLat != null ? Number(body.mapLat) : undefined,
        mapLng: body.mapLng != null ? Number(body.mapLng) : undefined,
        description: body.description || undefined,
        status: body.status || undefined,
      },
    });
    if (body.businessName || body.address || body.phone) {
      await this.prisma.user
        .update({
          where: { id: userId },
          data: {
            ...(body.businessName ? { name: body.businessName, companyName: body.businessName } : {}),
            ...(body.address ? { address: body.address } : {}),
            ...(body.phone ? { phone: body.phone } : {}),
          },
        })
        .catch(() => {});
    }
    return saved;
  }
}
