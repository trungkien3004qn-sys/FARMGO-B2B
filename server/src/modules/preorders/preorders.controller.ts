import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { PreordersService } from './preorders.service';

@ApiTags('Preorders (Đăng bán trước thu hoạch & Đặt cọc)')
@Controller('api/preorders')
export class PreordersController {
  constructor(private preordersService: PreordersService) {}

  @Get('market')
  @ApiOperation({ summary: 'Lấy toàn bộ lô đặt trước, đơn đặt cọc và yêu cầu riêng từ DB' })
  getMarket() {
    return this.preordersService.getMarket();
  }

  @Post('lots')
  @ApiOperation({ summary: 'Nhà vườn mở lô đăng bán trước thu hoạch (có cọc cam kết 10%)' })
  createLot(@Body() body: any) {
    return this.preordersService.createLot(body);
  }

  @Patch('lots/:id/complete')
  @ApiOperation({ summary: 'Hoàn tất lô đăng bán trước thu hoạch' })
  completeLot(@Param('id') id: string) {
    return this.preordersService.completeLot(id);
  }

  @Post('orders')
  @ApiOperation({ summary: 'Bên mua F&B tạo đơn đặt trước trên lô sắp thu hoạch' })
  createPreorder(@Body() body: any) {
    return this.preordersService.createPreorder(body);
  }

  @Patch('orders/:id/confirm')
  @ApiOperation({ summary: 'Nhà vườn xác nhận đơn đặt trước' })
  confirmPreorder(@Param('id') id: string) {
    return this.preordersService.confirmPreorder(id);
  }

  @Patch('orders/:id/deposit')
  @ApiOperation({ summary: 'Bên mua xác nhận ký quỹ 10% cho đơn đặt trước' })
  depositPreorder(@Param('id') id: string) {
    return this.preordersService.depositPreorder(id);
  }

  @Post('requests')
  @ApiOperation({ summary: 'Bên mua gửi yêu cầu đặt trước riêng' })
  createRequest(@Body() body: any) {
    return this.preordersService.createRequest(body);
  }
}
