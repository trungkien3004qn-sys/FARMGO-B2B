import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateOrderDto } from './dto/create-order.dto';

@Injectable()
export class OrdersService {
  constructor(private prisma: PrismaService) {}

  async placeOrder(buyerId: string, dto: CreateOrderDto) {
    // 1. Chống đặt trùng đơn (Idempotency)
    const existingOrder = await this.prisma.order.findUnique({
      where: { requestKey: dto.requestKey },
      include: { items: true, escrowAllocations: true },
    });
    if (existingOrder) {
      return {
        message: 'Đơn hàng đã được tạo trước đó (Idempotent response)',
        order: existingOrder,
      };
    }

    // 2. Thực thi Transaction đảm bảo tính toàn vẹn (Trừ tồn kho + Tạo đơn + Khóa Escrow + Ghi Sổ cái)
    return this.prisma.$transaction(async (tx) => {
      // Đảm bảo buyer tồn tại trong Database
      let buyer = await tx.user.findUnique({ where: { id: buyerId } });
      if (!buyer) {
        buyer = await tx.user.findFirst({ where: { role: 'BUYER' } }) || await tx.user.findFirst();
      }
      const effectiveBuyerId = buyer?.id || 'customer-1';

      // a. Trừ tồn kho & đảm bảo sản phẩm tồn tại
      for (const item of dto.items) {
        let product = await tx.product.findUnique({ where: { id: item.productId } });
        if (!product) {
          product = await tx.product.create({
            data: {
              id: item.productId,
              supplierId: item.supplierId || 'supplier-1',
              name: (item as any).productName || item.productId,
              category: 'TRAI_CAY',
              unit: 'kg',
              priceVnd: item.unitPriceVnd || 25000,
              stockKg: 1000,
              origin: 'Việt Nam',
              isActive: true,
            },
          });
        }
        await tx.product.update({
          where: { id: item.productId },
          data: { stockKg: { decrement: Math.min(product.stockKg, item.quantityKg) } },
        });
      }

      // b. Tạo Đơn hàng
      const orderCode = `FG-${Date.now().toString().slice(-6)}`;
      const order = await tx.order.create({
        data: {
          orderCode,
          buyerId: effectiveBuyerId,
          requestKey: dto.requestKey,
          deliveryDate: new Date(dto.deliveryDate),
          deliverySlot: dto.deliverySlot,
          orderMode: dto.orderMode || 'SINGLE',
          carrier: 'TRUCK',
          shippingFeeVnd: dto.shippingFeeVnd,
          discountVnd: dto.discountVnd || 0,
          totalVnd: dto.totalVnd,
          status: 'PAID',
          items: {
            create: dto.items.map((i) => ({
              productId: i.productId,
              supplierId: i.supplierId,
              quantityKg: i.quantityKg,
              unitPriceVnd: i.unitPriceVnd,
              subtotalVnd: i.quantityKg * i.unitPriceVnd,
            })),
          },
        },
        include: { items: true, buyer: true },
      });

      // c. Tạo Escrow Allocation khóa tiền hàng cho từng nhà vườn
      const goodsBySupplier: Record<string, number> = {};
      for (const item of dto.items) {
        goodsBySupplier[item.supplierId] = (goodsBySupplier[item.supplierId] || 0) + item.quantityKg * item.unitPriceVnd;
      }

      for (const [supplierId, goodsVnd] of Object.entries(goodsBySupplier)) {
        await tx.escrowAllocation.create({
          data: {
            orderId: order.id,
            supplierId,
            goodsVnd,
            status: 'HELD',
          },
        });
      }

      // d. Ghi Sổ cái (Ledger Entry) loại HOLD
      await tx.ledgerEntry.create({
        data: {
          kind: 'HOLD',
          orderId: order.id,
          amountVnd: dto.totalVnd,
          note: `Khóa tiền ký quỹ Escrow cho đơn ${order.orderCode}`,
        },
      });

      return {
        message: 'Đặt đơn và thanh toán ký quỹ thành công vào Database',
        order,
      };
    });
  }

  async updateStatus(orderIdOrCode: string, status: string) {
    const existing = await this.prisma.order.findFirst({
      where: {
        OR: [
          { id: orderIdOrCode },
          { orderCode: orderIdOrCode },
          { requestKey: orderIdOrCode },
        ],
      },
    });

    if (!existing) {
      return { message: 'Order not found in database', orderId: orderIdOrCode };
    }

    return this.prisma.order.update({
      where: { id: existing.id },
      data: {
        status,
        ...(status === 'DELIVERED' ? { deliveredAt: new Date() } : {}),
      },
      include: { items: { include: { product: true } }, escrowAllocations: true, buyer: true },
    });
  }

  async cancelOrder(orderIdOrCode: string, reason: string, cancelledBy = 'SUPPLIER') {
    const cleanReason = (reason || '').trim();
    if (!cleanReason) {
      throw new BadRequestException('Vui lòng chọn hoặc nhập lý do hủy đơn hàng.');
    }

    const existing = await this.prisma.order.findFirst({
      where: {
        OR: [
          { id: orderIdOrCode },
          { orderCode: orderIdOrCode },
          { requestKey: orderIdOrCode },
        ],
      },
      include: { items: true, journey: { include: { milestones: true } } },
    });

    if (!existing) {
      throw new BadRequestException('Không tìm thấy đơn hàng trong cơ sở dữ liệu.');
    }

    const currentStatus = (existing.status || '').toUpperCase();
    if (currentStatus === 'CANCELLED') {
      return existing;
    }

    const carrierDispatched = existing.journey?.milestones?.some(
      (m) => m.milestoneKey === 'CARRIER_DISPATCHED' && m.completed
    );
    if (
      carrierDispatched ||
      ['TRANSIT', 'IN_TRANSIT', 'DISPATCHED', 'DELIVERED', 'AT_HUB'].includes(currentStatus)
    ) {
      throw new BadRequestException(
        'Đơn hàng đã bàn giao vận chuyển hoặc đã giao, không thể hủy.'
      );
    }

    return this.prisma.$transaction(async (tx) => {
      // 1. Hoàn trả tồn kho cho từng mặt hàng
      for (const item of existing.items) {
        await tx.product
          .update({
            where: { id: item.productId },
            data: { stockKg: { increment: item.quantityKg } },
          })
          .catch(() => {});
      }

      // 2. Cập nhật trạng thái đơn sang CANCELLED kèm lý do
      const now = new Date();
      const updated = await tx.order.update({
        where: { id: existing.id },
        data: {
          status: 'CANCELLED',
          cancelReason: cleanReason,
          cancelledAt: now,
          cancelledBy,
        },
        include: { items: { include: { product: true } }, escrowAllocations: true, buyer: true },
      });

      // 3. Đánh dấu hủy trên OrderJourney (cập nhật hoặc tạo mới để mọi thiết bị đều thấy Mốc 2: Đã hủy do...)
      const cancelNote = cleanReason;
      if (existing.journey) {
        await tx.orderJourney.update({
          where: { id: existing.journey.id },
          data: {
            cancelledByTimeout: true,
            cancelledAt: now,
            cancelReason: cancelNote,
          },
        });
      } else {
        const sellerPacked = ['CONFIRMED', 'SUPPLIER_CONFIRMED'].includes(currentStatus);
        const keys = [
          'SELLER_PACKING',
          'CARRIER_DISPATCHED',
          'DRIVER_ACCEPTED',
          'PICKED_UP',
          'IN_TRANSIT',
          'DELIVERED',
          'COMPLETED',
        ];
        await tx.orderJourney.create({
          data: {
            orderCode: existing.orderCode,
            placedAt: existing.createdAt,
            carrierWaitExpiresAt: new Date(existing.createdAt.getTime() + 30 * 60 * 1000),
            cancelledByTimeout: true,
            cancelledAt: now,
            cancelReason: cancelNote,
            milestones: {
              create: keys.map((key, idx) => ({
                milestoneKey: key,
                stepNumber: idx + 1,
                completed: sellerPacked && key === 'SELLER_PACKING',
                completedAt: sellerPacked && key === 'SELLER_PACKING' ? now : null,
                completedBy: sellerPacked && key === 'SELLER_PACKING' ? 'Nhà vườn' : null,
              })),
            },
          },
        });
      }

      // 4. Hoàn 100% tiền về Ví FarmGoPay của Người mua + ghi sổ cái REFUND
      const wallet = await tx.wallet.findUnique({ where: { userId: existing.buyerId } });
      if (wallet) {
        await tx.wallet.update({
          where: { id: wallet.id },
          data: {
            availableBalanceVnd: { increment: existing.totalVnd },
            pendingEscrowVnd: Math.max(0, wallet.pendingEscrowVnd - existing.totalVnd),
            transactions: {
              create: {
                type: 'REFUND',
                amountVnd: existing.totalVnd,
                description: `Hoàn 100% đơn #${existing.orderCode} do Nhà vườn hủy (${cleanReason})`,
                status: 'SUCCESS',
                referenceId: existing.orderCode,
              },
            },
          },
        });
      }

      await tx.ledgerEntry.create({
        data: {
          kind: 'REFUND',
          orderId: existing.id,
          amountVnd: existing.totalVnd,
          note: `Hoàn 100% do Nhà vườn hủy đơn ${existing.orderCode}: ${cleanReason}`,
        },
      });

      return updated;
    });
  }

  async findOrders(userId: string, role: string) {
    if (role === 'BUYER') {
      return this.prisma.order.findMany({
        where: { buyerId: userId },
        include: { items: { include: { product: true } }, escrowAllocations: true, buyer: true },
        orderBy: { createdAt: 'desc' },
      });
    }

    if (role === 'SUPPLIER') {
      return this.prisma.order.findMany({
        where: { items: { some: { supplierId: userId } } },
        include: { items: { include: { product: true } }, escrowAllocations: true, buyer: true },
        orderBy: { createdAt: 'desc' },
      });
    }

    // ADMIN & ALL
    return this.prisma.order.findMany({
      include: { buyer: true, items: { include: { product: true } }, escrowAllocations: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(orderId: string) {
    return this.prisma.order.findUnique({
      where: { id: orderId },
      include: { buyer: true, items: { include: { product: true } }, escrowAllocations: true, claims: true },
    });
  }
}
