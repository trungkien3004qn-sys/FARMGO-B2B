import { Injectable, UnauthorizedException, ConflictException, BadRequestException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service';
import { LoginDto, RegisterDto } from './auth.dto';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
  ) {}

  async getAccounts() {
    const users = await this.prisma.user.findMany({
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        companyName: true,
        phone: true,
        address: true,
      },
      orderBy: { createdAt: 'asc' },
    });
    return users;
  }

  async register(dto: RegisterDto) {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email.trim().toLowerCase() },
    });
    if (existing) {
      throw new ConflictException('Email này đã được sử dụng. Vui lòng chọn email khác hoặc đăng nhập.');
    }

    const passwordHash = bcrypt.hashSync(dto.password, 10);
    const user = await this.prisma.user.create({
      data: {
        email: dto.email.trim().toLowerCase(),
        passwordHash,
        name: dto.name,
        role: dto.role || 'BUYER',
        phone: dto.phone,
        companyName: dto.companyName,
        address: dto.address,
      },
    });

    const token = this.generateToken(user.id, user.email, user.role);
    return {
      message: 'Đăng ký tài khoản thành công',
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        companyName: user.companyName,
        phone: user.phone,
        address: user.address,
      },
      accessToken: token,
    };
  }

  async login(dto: LoginDto) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
    });
    if (!user) {
      throw new UnauthorizedException('Email hoặc mật khẩu không chính xác.');
    }

    const isMatch = bcrypt.compareSync(dto.password, user.passwordHash);

    if (!isMatch) {
      throw new UnauthorizedException('Email hoặc mật khẩu không chính xác.');
    }

    const token = this.generateToken(user.id, user.email, user.role);
    return {
      message: 'Đăng nhập thành công',
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        companyName: user.companyName,
        phone: user.phone,
        address: user.address,
      },
      accessToken: token,
    };
  }

  async changePassword(body: {
    email?: string;
    userId?: string;
    oldPassword: string;
    newPassword: string;
  }) {
    const oldPassword = String(body?.oldPassword || '');
    const newPassword = String(body?.newPassword || '');
    if (newPassword.length < 6) {
      throw new BadRequestException('Mật khẩu mới phải có tối thiểu 6 ký tự.');
    }
    const email = body?.email ? String(body.email).trim().toLowerCase() : '';
    const user = body?.userId
      ? await this.prisma.user.findUnique({ where: { id: String(body.userId) } })
      : email
        ? await this.prisma.user.findUnique({ where: { email } })
        : null;
    if (!user) {
      throw new UnauthorizedException('Không tìm thấy tài khoản.');
    }
    if (!bcrypt.compareSync(oldPassword, user.passwordHash)) {
      throw new UnauthorizedException('Mật khẩu hiện tại không chính xác.');
    }
    const passwordHash = bcrypt.hashSync(newPassword, 10);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });
    return { ok: true, message: 'Đã cập nhật mật khẩu thành công trên hệ thống.' };
  }

  private generateToken(userId: string, email: string, role: string): string {
    return this.jwtService.sign({
      sub: userId,
      email,
      role,
    });
  }
}
