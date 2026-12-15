import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import neo4j, { Driver, ManagedTransaction } from 'neo4j-driver';

const CONNECT_ATTEMPTS = 10;
const CONNECT_DELAY_MS = 3000;

// Mỗi khóa duy nhất cũng tạo index, nên MATCH theo khóa đó chạy nhanh.
const CONSTRAINTS = [
  'CREATE CONSTRAINT user_id IF NOT EXISTS FOR (n:User) REQUIRE n.userId IS UNIQUE',
  'CREATE CONSTRAINT device_key IF NOT EXISTS FOR (n:Device) REQUIRE n.key IS UNIQUE',
  'CREATE CONSTRAINT ip_key IF NOT EXISTS FOR (n:Ip) REQUIRE n.key IS UNIQUE',
  'CREATE CONSTRAINT assessment_claim IF NOT EXISTS FOR (n:Assessment) REQUIRE n.claimId IS UNIQUE',
  'CREATE CONSTRAINT trial_claim IF NOT EXISTS FOR (n:Trial) REQUIRE n.claimId IS UNIQUE',
  'CREATE CONSTRAINT processed_event IF NOT EXISTS FOR (n:ProcessedEvent) REQUIRE n.eventId IS UNIQUE',
];

@Injectable()
export class Neo4jService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(Neo4jService.name);
  private driver?: Driver;

  async onModuleInit(): Promise<void> {
    const uri = process.env.NEO4J_URI ?? 'bolt://localhost:7687';
    const username = process.env.NEO4J_USERNAME ?? 'neo4j';
    const password = process.env.NEO4J_PASSWORD;

    if (!password) {
      throw new Error('NEO4J_PASSWORD chưa được cấu hình');
    }

    // disableLosslessIntegers: trả số nguyên dạng number của JS thay vì
    // đối tượng Integer của Neo4j. Số đếm ở đây nhỏ nên không mất chính xác.
    this.driver = neo4j.driver(uri, neo4j.auth.basic(username, password), {
      disableLosslessIntegers: true,
    });

    await this.waitUntilReady(this.driver);

    for (const statement of CONSTRAINTS) {
      await this.driver.executeQuery(statement);
    }
    this.logger.log('Đã kết nối Neo4j và tạo constraint');
  }

  async onModuleDestroy(): Promise<void> {
    await this.driver?.close();
  }

  // Chạy một transaction đọc. Driver tự thử lại khi gặp lỗi tạm thời.
  async read<T>(work: (tx: ManagedTransaction) => Promise<T>): Promise<T> {
    const session = this.getDriver().session({
      defaultAccessMode: neo4j.session.READ,
    });
    try {
      return await session.executeRead(work);
    } finally {
      await session.close();
    }
  }

  // Chạy một transaction ghi: mọi câu lệnh trong `work` cùng commit
  // hoặc cùng hủy.
  async write<T>(work: (tx: ManagedTransaction) => Promise<T>): Promise<T> {
    const session = this.getDriver().session({
      defaultAccessMode: neo4j.session.WRITE,
    });
    try {
      return await session.executeWrite(work);
    } finally {
      await session.close();
    }
  }

  private getDriver(): Driver {
    if (!this.driver) {
      throw new Error('Neo4j chưa được khởi tạo');
    }
    return this.driver;
  }

  // Neo4j khởi động chậm hơn service (vài chục giây),
  // nên thử lại vài lần thay vì sập ngay lần đầu.
  private async waitUntilReady(driver: Driver): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      try {
        await driver.getServerInfo();
        return;
      } catch (error) {
        if (attempt >= CONNECT_ATTEMPTS) {
          throw error;
        }
        this.logger.warn(
          `Chưa kết nối được Neo4j (lần ${attempt}/${CONNECT_ATTEMPTS}), thử lại sau ${CONNECT_DELAY_MS} ms`,
        );
        await new Promise((resolve) => setTimeout(resolve, CONNECT_DELAY_MS));
      }
    }
  }
}

// Lỗi vi phạm khóa duy nhất, ví dụ hai request cùng claimId tạo Assessment cùng lúc.
export function isConstraintError(error: unknown): boolean {
  return (
    error instanceof Error &&
    'code' in error &&
    error.code === 'Neo.ClientError.Schema.ConstraintValidationFailed'
  );
}
