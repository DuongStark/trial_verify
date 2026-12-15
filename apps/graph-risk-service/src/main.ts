import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Đóng driver Neo4j và kết nối RabbitMQ gọn gàng khi container dừng.
  app.enableShutdownHooks();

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

  // OpenAPI: giao diện tại /docs, JSON tại /docs-json, YAML tại /docs-yaml.
  const config = new DocumentBuilder()
    .setTitle('S2 Graph & Risk')
    .setDescription(
      'Chấm rủi ro claim trial và truy vấn đồ thị user–thiết bị–IP',
    )
    .setVersion('1.0')
    .addBearerAuth()
    .addApiKey(
      { type: 'apiKey', in: 'header', name: 'X-Internal-Token' },
      'internal-token',
    )
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document);

  await app.listen(process.env.PORT ?? 3002);
}
await bootstrap();
