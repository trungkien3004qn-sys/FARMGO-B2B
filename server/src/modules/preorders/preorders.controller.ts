import { Controller, Get, Post, Param, Body } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PreordersService } from './preorders.service';

@ApiTags('Harvest Preorders (DB Persistence)')
@Controller('api/preorders')
export class PreordersController {
  constructor(private readonly preordersService: PreordersService) {}

  @Get('market')
  getMarket() {
    return this.preordersService.getMarket();
  }

  @Post('lots')
  createLot(@Body() body: any) {
    return this.preordersService.createLot(body);
  }

  @Post('lots/:id/complete')
  completeLot(@Param('id') id: string) {
    return this.preordersService.completeLot(id);
  }

  @Post('orders')
  createPreorder(@Body() body: any) {
    return this.preordersService.createPreorder(body);
  }

  @Post('orders/instant')
  createAndDepositPreorder(@Body() body: any) {
    return this.preordersService.createAndDepositPreorder(body);
  }

  @Post('orders/:id/confirm')
  confirmPreorder(@Param('id') id: string, @Body() body: any) {
    return this.preordersService.confirmPreorder(id, body?.method || 'OTP');
  }

  @Post('orders/:id/deposit')
  depositPreorder(@Param('id') id: string) {
    return this.preordersService.depositPreorder(id);
  }

  @Post('orders/:id/seller-accept')
  sellerAcceptPreorder(@Param('id') id: string) {
    return this.preordersService.sellerAcceptPreorder(id);
  }

  @Post('orders/:id/seller-confirm')
  sellerConfirmPreorder(@Param('id') id: string) {
    return this.preordersService.sellerConfirmPreorder(id);
  }

  @Post('orders/:id/cancel')
  cancelPreorder(@Param('id') id: string, @Body() body: { reason?: string; cancelledBy?: string }) {
    return this.preordersService.cancelPreorder(id, body?.reason || '', body?.cancelledBy || 'SUPPLIER');
  }

  @Post('requests')
  createRequest(@Body() body: any) {
    return this.preordersService.createRequest(body);
  }
}
