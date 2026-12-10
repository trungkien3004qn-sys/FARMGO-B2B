import { Injectable, BadRequestException, NotFoundException, OnModuleInit } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class PreordersService implements OnModuleInit {
  private tablesChecked = false;
  constructor(private prisma: PrismaService) {}

  async onModuleInit() {
    await this.ensureTablesExist();
    // Sync buyer1 display name & ensure gialai.carrier@farmgo.vn exists on existing DBs (e.g. Render)
    try {
      await this.prisma.user.updateMany({
        where: { email: 'buyer1@farmgo.vn' },
        data: {
          name: 'Bốn Mùa – Four Seasons Quy Nhơn',
          companyName: 'Bốn Mùa – Four Seasons Quy Nhơn',
          phone: '02563822888',
          address: 'Đường Xuân Diệu, P. Lê Lợi, TP. Quy Nhơn, Gia Lai',
        },
      });
      await this.prisma.user.updateMany({
        where: { email: 'nhavuonchusau@farmgo.vn' },
        data: {
          name: 'Nhà Vườn Chú Sáu',
          companyName: 'Nhà Vườn Chú Sáu',
          address: 'Thôn 2, Xã Ia Băng, Tỉnh Gia Lai',
        },
      });
      await this.prisma.user.updateMany({
        where: { email: 'driver@farmgo.vn' },
        data: {
          name: 'Tài xế Nguyễn Văn Minh',
          companyName: 'Xe tải lạnh 81C-128.92',
          address: 'Bến xe Đức Long Gia Lai, 43 Lý Nam Đế, P. Trà Bá, TP. Pleiku, Gia Lai',
        },
      });
      await this.prisma.user.updateMany({
        where: { email: 'admin@farmgo.vn' },
        data: {
          name: 'Quản trị sàn',
          companyName: null,
          address: null,
          phone: null,
        },
      });
      const existingCarrier = await this.prisma.user.findUnique({
        where: { email: 'gialai.carrier@farmgo.vn' },
      });
      if (!existingCarrier) {
        await this.prisma.user.create({
          data: {
            id: 'carrier-2',
            email: 'gialai.carrier@farmgo.vn',
            passwordHash: bcrypt.hashSync('123456', 10),
            name: 'Đội Xe Lạnh Cao Nguyên Gia Lai',
            role: 'CARRIER',
            companyName: 'Đội Xe Lạnh Cao Nguyên Gia Lai',
            phone: '02693888999',
            address: '456 Phạm Văn Đồng, P. Thống Nhất, TP. Pleiku, Gia Lai',
          },
        });
      } else {
        await this.prisma.user.update({
          where: { email: 'gialai.carrier@farmgo.vn' },
          data: {
            name: 'Đội Xe Lạnh Cao Nguyên Gia Lai',
            companyName: 'Đội Xe Lạnh Cao Nguyên Gia Lai',
            address: '456 Phạm Văn Đồng, P. Thống Nhất, TP. Pleiku, Gia Lai',
          },
        });
      }
      await this.prisma.product.updateMany({
        where: { supplierId: { in: ['supplier-2', 'supplier-3'] } },
        data: { supplierId: 'supplier-1' },
      });
    } catch {
      /* ignore if user table not yet seeded */
    }
  }

  private async ensureTablesExist() {
    this.tablesChecked = true;
  }

  private async ensureSeedLot() {
    await this.ensureTablesExist();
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
    await this.ensureTablesExist();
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

  async createAndDepositPreorder(body: any) {
    const lotId = String(body?.lotId || '').trim();
    const customerId = String(body?.customerId || 'customer-1').trim();
    const quantityKg = Math.round(Number(body?.quantityKg) || 0);
    const requestKey = String(body?.requestKey || `req-${Date.now()}`);
    if (!lotId || quantityKg <= 0) {
      throw new BadRequestException('Thiếu mã lô hoặc khối lượng đặt trước.');
    }
    const lot = await this.prisma.harvestLot.findUnique({
      where: { id: lotId },
      include: { preorders: true },
    });
    if (!lot) throw new NotFoundException('Không tìm thấy lô đăng bán trước.');
    if (lot.completedAt) throw new BadRequestException('Lô đã đóng nhận đặt trước.');

    const existing = await this.prisma.preorder.findFirst({
      where: { customerId, requestKey },
    });
    if (existing) return existing;

    const saleable = lot.expectedKg - Math.ceil((lot.expectedKg * lot.lossPercent) / 100);
    const booked = lot.preorders
      .filter((o) => ['DEPOSITED', 'SELLER_ACCEPTED', 'SELLER_CONFIRMED'].includes(o.status))
      .reduce((sum, o) => sum + o.quantityKg, 0);
    if (quantityKg > saleable - booked) {
      throw new BadRequestException('Khối lượng đặt vượt lượng còn nhận của lô.');
    }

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
        status: 'DEPOSITED',
        verification: 'INSTANT',
        depositedAt: new Date().toISOString(),
      },
    });
  }

  async cancelPreorder(id: string, reason: string, cancelledBy = 'SUPPLIER') {
    const cleanReason = (reason || '').trim();
    if (!cleanReason) {
      throw new BadRequestException('Vui lòng chọn hoặc nhập lý do hủy đơn đặt trước.');
    }
    const existing = await this.prisma.preorder.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Không tìm thấy đơn đặt trước.');
    if (existing.status === 'CANCELLED') return existing;
    if (existing.status === 'SELLER_CONFIRMED') {
      throw new BadRequestException('Đơn đặt trước đã bàn giao ĐVVC, không thể hủy.');
    }

    const shouldRefund = ['DEPOSITED', 'SELLER_ACCEPTED'].includes(existing.status);
    const nowIso = new Date().toISOString();

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.preorder.update({
        where: { id },
        data: {
          status: 'CANCELLED',
          cancelReason: cleanReason,
          cancelledAt: nowIso,
          cancelledBy,
        },
      });

      if (shouldRefund && existing.depositVnd > 0) {
        const wallet = await tx.wallet.findUnique({ where: { userId: existing.customerId } });
        if (wallet) {
          await tx.wallet.update({
            where: { id: wallet.id },
            data: {
              availableBalanceVnd: { increment: existing.depositVnd },
              pendingEscrowVnd: Math.max(0, wallet.pendingEscrowVnd - existing.depositVnd),
              transactions: {
                create: {
                  type: 'REFUND',
                  amountVnd: existing.depositVnd,
                  description: `Hoàn 100% cọc 10% đơn đặt trước #${existing.id} do Nhà vườn hủy (${cleanReason})`,
                  status: 'SUCCESS',
                  referenceId: existing.id,
                },
              },
            },
          });
        }
      }

      return updated;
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
    await this.ensureTablesExist();
    const existing = await this.prisma.preorder.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Không tìm thấy đơn đặt trước.');
    if (existing.status === 'DEPOSITED' || existing.status === 'SELLER_CONFIRMED') return existing;
    return this.prisma.preorder.update({
      where: { id },
      data: {
        status: 'DEPOSITED',
        depositedAt: new Date().toISOString(),
      },
    });
  }

  async sellerAcceptPreorder(id: string) {
    await this.ensureTablesExist();
    const existing = await this.prisma.preorder.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Không tìm thấy đơn đặt trước.');
    if (existing.status === 'SELLER_CONFIRMED') return existing;
    return this.prisma.preorder.update({
      where: { id },
      data: {
        status: 'SELLER_ACCEPTED',
      },
    });
  }

  async sellerConfirmPreorder(id: string) {
    await this.ensureTablesExist();
    const existing = await this.prisma.preorder.findUnique({
      where: { id },
      include: { lot: true },
    });
    if (!existing) throw new NotFoundException('Không tìm thấy đơn đặt trước.');

    const updated = await this.prisma.preorder.update({
      where: { id },
      data: {
        status: 'SELLER_CONFIRMED',
      },
    });

    // Bridge preorder into a real Order + 7-step OrderJourney (with Mốc 1 SELLER_PACKING completed)
    // so Carrier (/carrier), Driver (/transport), Seller & Buyer all run the full 7-step flow!
    try {
      const lot = existing.lot;
      const buyer =
        (await this.prisma.user.findUnique({ where: { id: existing.customerId } })) ||
        (await this.prisma.user.findFirst({ where: { role: 'BUYER' } }));
      if (buyer && lot) {
        // Ensure referenced Product exists for OrderItem FK (inactive if custom so it won't pollute regular catalog)
        const prod = await this.prisma.product.findUnique({ where: { id: lot.productId } });
        if (!prod) {
          await this.prisma.product.create({
            data: {
              id: lot.productId,
              supplierId: lot.supplierId || 'supplier-1',
              name: lot.productName,
              category: 'TRAI_CAY',
              unit: 'kg',
              priceVnd: lot.pricePerKg,
              stockKg: lot.expectedKg,
              origin: lot.region || 'Gia Lai',
              imageUrl: lot.imageUrl || '/banners/farmgo-fruit.webp',
              isActive: false,
            },
          });
        }

        let order = await this.prisma.order.findUnique({ where: { orderCode: existing.id } });
        if (!order) {
          const parsedDate = new Date(lot.harvestDate);
          const deliveryDate = Number.isFinite(parsedDate.getTime())
            ? parsedDate
            : new Date(Date.now() + 86_400_000);
          order = await this.prisma.order.create({
            data: {
              orderCode: existing.id,
              buyerId: buyer.id,
              requestKey: `preorder-${existing.id}`,
              deliveryDate,
              deliverySlot: 'MORNING',
              orderMode: 'GROUP',
              carrier: 'TRUCK',
              shippingFeeVnd: 20000,
              discountVnd: 0,
              totalVnd: existing.totalVnd + 20000,
              status: 'CONFIRMED',
              items: {
                create: [
                  {
                    productId: lot.productId,
                    supplierId: lot.supplierId || 'supplier-1',
                    quantityKg: existing.quantityKg,
                    unitPriceVnd: existing.pricePerKg,
                    subtotalVnd: existing.totalVnd,
                  },
                ],
              },
            },
          });
        }

        const now = new Date();
        const expireAt = new Date(now.getTime() + 30 * 60 * 1000);
        const existingJourney = await this.prisma.orderJourney.findUnique({
          where: { orderCode: order.orderCode },
        });
        if (!existingJourney) {
          const keys = [
            'SELLER_PACKING',
            'CARRIER_DISPATCHED',
            'DRIVER_ACCEPTED',
            'PICKED_UP',
            'IN_TRANSIT',
            'DELIVERED',
            'COMPLETED',
          ];
          await this.prisma.orderJourney.create({
            data: {
              orderCode: order.orderCode,
              placedAt: now,
              carrierWaitExpiresAt: expireAt,
              milestones: {
                create: keys.map((key, idx) => ({
                  milestoneKey: key,
                  stepNumber: idx + 1,
                  completed: key === 'SELLER_PACKING',
                  completedAt: key === 'SELLER_PACKING' ? now : null,
                  completedBy: key === 'SELLER_PACKING' ? 'Nhà vườn (Lô đặt trước)' : null,
                  note:
                    key === 'SELLER_PACKING'
                      ? `Nhà vườn đã chuẩn bị xong ${existing.quantityKg}kg ${lot.productName} (lô ${lot.id}), sẵn sàng chuyển ĐVVC.`
                      : null,
                })),
              },
            },
          });
        }
      }
    } catch (err) {
      console.error('sellerConfirmPreorder bridge to Order/Journey error:', err);
    }

    return updated;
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
