import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import type { JwtPayload } from './auth.types.js';

interface AuthenticatedRequest extends Request {
  user?: JwtPayload;
}

// Mọi API của S3 chỉ dành cho ADMIN, nên gộp "kiểm tra token" và
// "kiểm tra quyền" vào một guard cho dễ đọc.
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = this.extractToken(request);

    if (!token) {
      throw new UnauthorizedException({
        code: 'AUTH_TOKEN_MISSING',
        message: 'Thiếu access token',
      });
    }

    let payload: JwtPayload;
    try {
      // Cùng JWT_SECRET với S1: S1 ký, S3 chỉ cần kiểm tra chữ ký và hạn.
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
        message: 'Chỉ ADMIN được dùng chức năng này',
      });
    }

    request.user = payload;
    return true;
  }

  private extractToken(request: AuthenticatedRequest): string | undefined {
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }
}
