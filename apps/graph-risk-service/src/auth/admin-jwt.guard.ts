import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';

// Payload do S1 ký khi đăng nhập: `sub` là userId.
interface JwtPayload {
  sub: string;
  role: string;
}

// S2 không có bảng tài khoản. Nó chỉ kiểm tra chữ ký JWT bằng cùng
// JWT_SECRET với S1, rồi đọc role trong token.
@Injectable()
export class AdminJwtGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const [type, token] = request.headers.authorization?.split(' ') ?? [];

    if (type !== 'Bearer' || !token) {
      throw new UnauthorizedException({
        code: 'AUTH_TOKEN_MISSING',
        message: 'Thiếu access token',
      });
    }

    let payload: JwtPayload;
    try {
      // verifyAsync kiểm tra chữ ký, thuật toán (HS256) và hạn dùng (exp).
      payload = await this.jwtService.verifyAsync<JwtPayload>(token);
    } catch {
      throw new UnauthorizedException({
        code: 'AUTH_TOKEN_INVALID',
        message: 'Access token không hợp lệ hoặc đã hết hạn',
      });
    }

    if (payload.role !== 'ADMIN') {
      throw new ForbiddenException({
        code: 'NOT_ADMIN',
        message: 'Chỉ admin được truy cập',
      });
    }
    return true;
  }
}
