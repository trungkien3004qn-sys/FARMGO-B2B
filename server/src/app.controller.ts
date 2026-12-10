import { Controller, Get, Res } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { PrismaService } from './prisma/prisma.service';

@ApiTags('System Health')
@Controller()
export class AppController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiExcludeEndpoint()
  redirectToDocs(@Res() res: Response) {
    return res.redirect('/api/docs');
  }

  @Get('api/health')
  @ApiOperation({ summary: 'Kiểm tra kết nối Backend và Supabase PostgreSQL' })
  async health() {
    await this.prisma.$queryRaw`SELECT 1`;
    return {
      ok: true,
      database: 'supabase-postgresql',
      timestamp: new Date().toISOString(),
    };
  }
}
