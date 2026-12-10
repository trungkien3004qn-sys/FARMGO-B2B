import { Body, Controller, Get, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { MarketPricesService } from './market-prices.service';

@ApiTags('Market Prices (Theo dõi giá thị trường & Auto-Pricing)')
@Controller('api/market-prices')
export class MarketPricesController {
  constructor(private readonly marketPricesService: MarketPricesService) {}

  @Get()
  @ApiOperation({ summary: 'Lấy bảng giá thị trường và cấu hình Auto-Pricing hiện tại' })
  getFeed() {
    return this.marketPricesService.getFeed();
  }

  @Post('sync')
  @ApiOperation({ summary: 'Đồng bộ giá từ thitruongnongsan.gov.vn qua Backend (có fallback cache)' })
  sync() {
    return this.marketPricesService.syncFromGovPortal();
  }

  @Post('import-csv')
  @ApiOperation({ summary: 'Import file CSV xuất từ thitruongnongsan.gov.vn vào Supabase PostgreSQL' })
  importCsv(@Body() body: { csvText: string }) {
    return this.marketPricesService.importCsv(body?.csvText || '');
  }

  @Patch('config')
  @ApiOperation({ summary: 'Cập nhật quy tắc gợi ý giá & Auto-set cho Admin' })
  updateConfig(
    @Body()
    body: {
      bandSpreadPercent?: number;
      shockThresholdPercent?: number;
      autoApplyEnabled?: boolean;
    },
  ) {
    return this.marketPricesService.updateConfig(body || {});
  }
}
