import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AdminJwtGuard } from './admin-jwt.guard.js';
import { InternalTokenGuard } from './internal-token.guard.js';

@Module({
  imports: [
    JwtModule.registerAsync({
      useFactory: () => {
        const secret = process.env.JWT_SECRET;

        if (!secret) {
          // Fail fast khi khởi động thay vì để mọi request admin lỗi mơ hồ.
          throw new Error('JWT_SECRET chưa được cấu hình');
        }

        // S2 chỉ xác minh token, không ký. Khóa thuật toán HS256
        // để không nhận token ký bằng thuật toán khác.
        return { secret, verifyOptions: { algorithms: ['HS256'] } };
      },
    }),
  ],
  providers: [AdminJwtGuard, InternalTokenGuard],
  exports: [JwtModule, AdminJwtGuard, InternalTokenGuard],
})
export class AuthModule {}
