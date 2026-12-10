import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SyncService } from './sync.service';

@ApiTags('Cross-Device Sync (Supabase PostgreSQL)')
@Controller('api/sync')
export class SyncController {
  constructor(private readonly syncService: SyncService) {}

  @Get('bootstrap')
  @ApiOperation({ summary: 'Tải toàn bộ dữ liệu quản trị, khiếu nại, QC, Green, HTX, vận chuyển, quỹ sàn từ Supabase' })
  getBootstrap() {
    return this.syncService.getBootstrap();
  }

  @Put('profiles/:id')
  upsertProfile(@Param('id') id: string, @Body() body: any) {
    return this.syncService.upsertProfile(id, body);
  }

  @Put('qc/:productId')
  upsertQualityReview(@Param('productId') productId: string, @Body() body: any) {
    return this.syncService.upsertQualityReview(productId, body);
  }

  @Put('claims/:id')
  upsertClaim(@Param('id') id: string, @Body() body: any) {
    return this.syncService.upsertClaim(id, body);
  }

  @Put('withdrawals/:id')
  upsertWithdrawal(@Param('id') id: string, @Body() body: any) {
    return this.syncService.upsertWithdrawal(id, body);
  }

  @Put('green/pickups/:id')
  upsertGreenPickup(@Param('id') id: string, @Body() body: any) {
    return this.syncService.upsertGreenPickup(id, body);
  }

  @Put('green/vouchers/:id')
  upsertGreenVoucher(@Param('id') id: string, @Body() body: any) {
    return this.syncService.upsertGreenVoucher(id, body);
  }

  @Put('htx/products/:id')
  upsertHtxProduct(@Param('id') id: string, @Body() body: any) {
    return this.syncService.upsertHtxProduct(id, body);
  }

  @Put('htx/orders/:id')
  upsertHtxOrder(@Param('id') id: string, @Body() body: any) {
    return this.syncService.upsertHtxOrder(id, body);
  }

  @Put('addresses/:id')
  upsertAddress(@Param('id') id: string, @Body() body: any) {
    return this.syncService.upsertAddress(id, body);
  }

  @Put('shipments/:id')
  upsertShipment(@Param('id') id: string, @Body() body: any) {
    return this.syncService.upsertShipment(id, body);
  }

  @Put('confirmations/:id')
  upsertConfirmation(@Param('id') id: string, @Body() body: any) {
    return this.syncService.upsertConfirmation(id, body);
  }

  @Get('platform-fund')
  getPlatformFund() {
    return this.syncService.getPlatformFund();
  }

  @Post('platform-fund/tx')
  recordPlatformFundTx(@Body() body: any) {
    return this.syncService.recordPlatformFundTx(body);
  }

  @Get('chat')
  listChat(
    @Query('conversationKey') conversationKey?: string,
    @Query('supplierId') supplierId?: string,
    @Query('customerId') customerId?: string,
  ) {
    return this.syncService.listChatMessages(conversationKey, supplierId, customerId);
  }

  @Post('chat')
  sendChat(@Body() body: any) {
    return this.syncService.sendChatMessage(body);
  }
}
