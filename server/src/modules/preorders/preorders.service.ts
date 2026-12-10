import { Injectable, BadRequestException, NotFoundException, OnModuleInit } from '@nestjs/common';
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
          companyName: 'Bốn Mùa – Four Seasons Quy Nhơn Restaurant & Coffee',
          phone: '02563822888',
          address: 'Đường Xuân Diệu, P. Lê Lợi, TP. Quy Nhơn, Gia Lai',
        },
      });
      await this.prisma.user.updateMany({
        where: { email: 'nhavuonchusau@farmgo.vn' },
        data: {
          address: 'Thôn 2, Xã Ia Băng, Tỉnh Gia Lai',
        },
      });
      await this.prisma.user.updateMany({
        where: { email: 'admin@farmgo.vn' },
        data: {
          name: 'Quản trị sàn FARMGO',
          companyName: 'Ban Quản Trị Sàn Giao Dịch FARMGO',
          address: 'TP. Pleiku, Tỉnh Gia Lai',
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
            passwordHash: '$2a$10$8K1p/a0dL1LXMIgoEDFrwOfMQbM5q4k/4bP0aV0h0H1w0Q0w0Q0wO',
            name: 'Đội Xe Lạnh Cao Nguyên Gia Lai',
            role: 'CARRIER',
            companyName: 'HTX Vận Tải Lạnh Cao Nguyên Gia Lai',
            phone: '02693888999',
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
    if (this.tablesChecked) return;
    try {
      await this.prisma.harvestLot.count();
      this.tablesChecked = true;
      return;
    } catch {
      // Auto-create tables on SQLite (e.g. Render deploy when prisma db push wasn't run)
      try {
        await this.prisma.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "HarvestLot" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "supplierId" TEXT NOT NULL,
            "productId" TEXT NOT NULL,
            "productName" TEXT NOT NULL,
            "title" TEXT NOT NULL,
            "region" TEXT NOT NULL,
            "grade" TEXT NOT NULL DEFAULT 'Loại 1',
            "color" TEXT NOT NULL DEFAULT 'green',
            "postedAt" TEXT NOT NULL,
            "harvestDate" TEXT NOT NULL,
            "pricePerKg" INTEGER NOT NULL,
            "expectedKg" INTEGER NOT NULL,
            "lossPercent" INTEGER NOT NULL DEFAULT 10,
            "imageUrl" TEXT,
            "completedAt" TEXT,
            "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
          );
        `);
        await this.prisma.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "Preorder" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "lotId" TEXT NOT NULL,
            "customerId" TEXT NOT NULL,
            "quantityKg" INTEGER NOT NULL,
            "pricePerKg" INTEGER NOT NULL,
            "totalVnd" INTEGER NOT NULL,
            "depositVnd" INTEGER NOT NULL,
            "requestKey" TEXT NOT NULL,
            "status" TEXT NOT NULL DEFAULT 'PENDING',
            "verification" TEXT,
            "depositedAt" TEXT,
            "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT "Preorder_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "HarvestLot" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
          );
        `);
        await this.prisma.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "HarvestRequest" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "customerId" TEXT NOT NULL,
            "productName" TEXT NOT NULL,
            "region" TEXT,
            "quantityKg" INTEGER NOT NULL,
            "targetDate" TEXT NOT NULL,
            "note" TEXT,
            "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
          );
        `);
        this.tablesChecked = true;
      } catch (err) {
        console.error('PreordersService ensureTablesExist failed:', err);
      }
    }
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
