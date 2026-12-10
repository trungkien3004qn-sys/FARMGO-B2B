import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { ProductsModule } from './modules/products/products.module';
import { OrdersModule } from './modules/orders/orders.module';
import { EscrowModule } from './modules/escrow/escrow.module';
import { LogisticsModule } from './modules/logistics/logistics.module';
import { GreenModule } from './modules/green/green.module';
import { MarketPricesModule } from './modules/market-prices/market-prices.module';
import { JourneyModule } from './modules/journey/journey.module';
import { WalletsModule } from './modules/wallets/wallets.module';
import { PreordersModule } from './modules/preorders/preorders.module';
import { SyncModule } from './modules/sync/sync.module';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    ProductsModule,
    OrdersModule,
    EscrowModule,
    LogisticsModule,
    GreenModule,
    MarketPricesModule,
    JourneyModule,
    WalletsModule,
    PreordersModule,
    SyncModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
