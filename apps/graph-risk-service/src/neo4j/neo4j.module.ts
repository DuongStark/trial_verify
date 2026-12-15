import { Global, Module } from '@nestjs/common';
import { Neo4jService } from './neo4j.service.js';

// Global: module nào cũng inject được Neo4jService mà không phải import lại.
@Global()
@Module({
  providers: [Neo4jService],
  exports: [Neo4jService],
})
export class Neo4jModule {}
