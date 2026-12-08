import { Controller, Get, Post, Put, Param, Body, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { WalletsService } from './wallets.service';

@ApiTags('Wallets, Reviews & Supplier Profiles (SQL Server Persistence)')
@Controller('api')
export class WalletsController {
  constructor(private readonly walletsService: WalletsService) {}

  @Get('wallets/:userId')
  getWallet(@Param('userId') userId: string) {
    return this.walletsService.getOrCreateWallet(userId);
  }

  @Post('wallets/:userId/topup')
  topUp(@Param('userId') userId: string, @Body() body: any) {
    return this.walletsService.topUp(userId, body?.amountVnd, body?.description);
  }

  @Post('wallets/:userId/transaction')
  recordTransaction(@Param('userId') userId: string, @Body() body: any) {
    return this.walletsService.recordTransaction(userId, body);
  }

  @Get('reviews')
  listReviews(@Query('productId') productId?: string) {
    return this.walletsService.listReviews(productId);
  }

  @Post('reviews')
  addReview(@Body() body: any) {
    return this.walletsService.addReview(body);
  }

  @Get('supplier-profiles')
  listProfiles() {
    return this.walletsService.listSupplierProfiles();
  }

  @Put('supplier-profiles/:userId')
  upsertProfile(@Param('userId') userId: string, @Body() body: any) {
    return this.walletsService.upsertSupplierProfile(userId, body);
  }
}
