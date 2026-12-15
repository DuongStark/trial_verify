import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AdminGuard } from './admin.guard.js';

@Module({
  imports: [
    JwtModule.registerAsync({
      useFactory: () => {
        const secret = process.env.JWT_SECRET;

        if (!secret) {
          // Fail fast khi khởi động thay vì mọi request đều 401 khó hiểu.
          throw new Error('JWT_SECRET chưa được cấu hình');
        }

        // Chỉ chấp nhận HS256 để kẻ gian không đổi thuật toán trong header token.
        return { secret, verifyOptions: { algorithms: ['HS256'] } };
      },
    }),
  ],
  providers: [AdminGuard],
  exports: [JwtModule, AdminGuard],
})
export class AuthModule {}
