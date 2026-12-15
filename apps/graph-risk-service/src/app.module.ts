import { Module } from '@nestjs/common';
import { GraphModule } from './graph/graph.module.js';
import { HealthController } from './health.controller.js';
import { MessagingModule } from './messaging/messaging.module.js';
import { Neo4jModule } from './neo4j/neo4j.module.js';
import { RiskModule } from './risk/risk.module.js';

@Module({
  imports: [Neo4jModule, RiskModule, GraphModule, MessagingModule],
  controllers: [HealthController],
})
export class AppModule {}
