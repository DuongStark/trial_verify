import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module.js';
import { HealthController } from './health.controller.js';
import { OutboxModule } from './outbox/outbox.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { UsersModule } from './users/users.module.js';
import { TrialsModule } from './trials/trials.module.js';

@Module({
  imports: [PrismaModule, AuthModule, UsersModule, TrialsModule, OutboxModule],
  controllers: [HealthController],
})
export class AppModule {}
