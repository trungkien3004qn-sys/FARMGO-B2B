import { Controller, Get, Post, Param, Body, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { JourneyService } from './journey.service';

@ApiTags('Order Journey (Hành trình 7 mốc, ĐVVC, OTP, GPS & Media)')
@Controller('api/journeys')
export class JourneyController {
  constructor(private readonly journeyService: JourneyService) {}

  @Get()
  listAll() {
    return this.journeyService.listAll();
  }

  @Get('dossiers/history')
  listDossierHistory(@Query('q') q?: string) {
    return this.journeyService.listDossierHistory(q);
  }

  @Get('dossier/:orderCode')
  getDossier(@Param('orderCode') orderCode: string) {
    return this.journeyService.getOrderDossier(orderCode);
  }

  @Get(':orderCode')
  getOne(@Param('orderCode') orderCode: string) {
    return this.journeyService.getByOrderCode(orderCode);
  }

  @Post(':orderCode/carrier-accept')
  carrierAccept(@Param('orderCode') orderCode: string, @Body() body: any) {
    return this.journeyService.carrierAccept(orderCode, body);
  }

  @Post(':orderCode/cancel-timeout')
  cancelTimeout(@Param('orderCode') orderCode: string, @Body() body: any) {
    return this.journeyService.cancelTimeout(orderCode, body?.reason);
  }

  @Post(':orderCode/extend-wait')
  extendWait(@Param('orderCode') orderCode: string, @Body() body: any) {
    return this.journeyService.extendWait(orderCode, body?.extraMinutes || 30);
  }

  @Post(':orderCode/seller-pack')
  sellerPack(@Param('orderCode') orderCode: string, @Body() body: any) {
    return this.journeyService.sellerPack(orderCode, body);
  }

  @Post(':orderCode/co-confirm')
  coConfirm(@Param('orderCode') orderCode: string, @Body() body: any) {
    return this.journeyService.grantCoConfirm(orderCode, body);
  }

  @Post(':orderCode/driver-confirm')
  driverConfirm(@Param('orderCode') orderCode: string, @Body() body: any) {
    return this.journeyService.driverConfirm(orderCode, body);
  }
}
