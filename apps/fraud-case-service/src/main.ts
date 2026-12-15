import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      // Trả lỗi theo cùng format với lỗi nghiệp vụ: { code, message, details }.
      exceptionFactory: (errors) =>
        new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'Dữ liệu không hợp lệ',
          details: errors.map((error) => ({
            field: error.property,
            errors: Object.values(error.constraints ?? {}),
          })),
        }),
    }),
  );

  // Tài liệu API: giao diện /docs, file /docs-json và /docs-yaml.
  const config = new DocumentBuilder()
    .setTitle('S3 Fraud Case')
    .setDescription(
      'Hồ sơ gian lận, hồ sơ liên quan, mức ưu tiên, dashboard (chỉ ADMIN)',
    )
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document);

  // Cho phép Nest gọi onModuleDestroy (dừng worker, đóng RabbitMQ) khi container dừng.
  app.enableShutdownHooks();

  await app.listen(process.env.PORT ?? 3003);
}
await bootstrap();
