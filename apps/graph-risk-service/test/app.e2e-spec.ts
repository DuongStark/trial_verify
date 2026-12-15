import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { Neo4jService } from './../src/neo4j/neo4j.service.js';
import { TrialEventsConsumer } from './../src/messaging/trial-events.consumer.js';

describe('Health (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    process.env.JWT_SECRET ??= 'e2e-secret';
    // Test /health không cần Neo4j hay RabbitMQ thật.
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(Neo4jService)
      .useValue({})
      .overrideProvider(TrialEventsConsumer)
      .useValue({})
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  it('/health (GET)', () => {
    return request(app.getHttpServer())
      .get('/health')
      .expect(200)
      .expect({ status: 'ok', service: 'graph-risk' });
  });

  afterEach(async () => {
    await app.close();
  });
});
