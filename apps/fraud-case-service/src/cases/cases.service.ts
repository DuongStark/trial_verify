import {
  ConflictException,
  GatewayTimeoutException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type {
  CaseStatus,
  CaseType,
  FraudCase,
  Prisma,
  Severity,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  toCaseEventView,
  toCaseView,
  type CaseEventView,
  type CaseView,
} from './case.view.js';
import type { ConcludeCaseDto } from './dto/conclude-case.dto.js';
import { GraphClient, GraphError } from './graph-client.service.js';

export const SEVERITIES: Severity[] = ['P1', 'P2', 'P3'];
export const CASE_TYPES: CaseType[] = [
  'AUTO_REJECT',
  'PHONE_VERIFICATION_FAILED',
  'PHONE_VERIFIED',
];
export const CASE_STATUSES: CaseStatus[] = ['OPEN', 'CLOSED'];

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Tham số lọc lấy thẳng từ query string nên đều là chuỗi (hoặc không có).
export interface CaseFilterQuery {
  severity?: string;
  type?: string;
  status?: string;
  limit?: string;
  offset?: string;
}

export interface CaseListView {
  items: CaseView[];
  total: number;
  limit: number;
  offset: number;
}

@Injectable()
export class CasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly graphClient: GraphClient,
  ) {}

  async listCases(query: CaseFilterQuery): Promise<CaseListView> {
    const where: Prisma.FraudCaseWhereInput = {
      severity: this.pickOne(query.severity, SEVERITIES, 'severity'),
      caseType: this.pickOne(query.type, CASE_TYPES, 'type'),
      status: this.pickOne(query.status, CASE_STATUSES, 'status'),
    };
    const limit = this.parseNumber(
      query.limit,
      DEFAULT_LIMIT,
      1,
      MAX_LIMIT,
      'limit',
    );
    const offset = this.parseNumber(
      query.offset,
      0,
      0,
      Number.MAX_SAFE_INTEGER,
      'offset',
    );

    const [items, total] = await Promise.all([
      this.prisma.fraudCase.findMany({
        where,
        // Enum trong PostgreSQL sắp theo thứ tự khai báo: P1 < P2 < P3.
        orderBy: [{ severity: 'asc' }, { createdAt: 'desc' }],
        take: limit,
        skip: offset,
      }),
      this.prisma.fraudCase.count({ where }),
    ]);

    return { items: items.map(toCaseView), total, limit, offset };
  }

  async getCase(caseId: string): Promise<CaseView> {
    return toCaseView(await this.findCaseOrThrow(caseId));
  }

  async listEvents(caseId: string): Promise<CaseEventView[]> {
    await this.findCaseOrThrow(caseId);

    const events = await this.prisma.caseEvent.findMany({
      where: { caseId },
      orderBy: { createdAt: 'asc' },
    });

    return events.map(toCaseEventView);
  }

  // Tính lúc đọc: hồ sơ mới của user liên quan tạo sau enrichment vẫn hiện ra.
  async listRelated(caseId: string) {
    const fraudCase = await this.findCaseOrThrow(caseId);
    const relatedUserIds = fraudCase.relatedUserIds as string[];

    const relatedCases =
      relatedUserIds.length === 0
        ? []
        : await this.prisma.fraudCase.findMany({
            where: { userId: { in: relatedUserIds }, caseId: { not: caseId } },
            orderBy: [{ severity: 'asc' }, { createdAt: 'desc' }],
          });

    return {
      caseId,
      relatedUserIds,
      relatedCases: relatedCases.map(toCaseView),
    };
  }

  async getGraph(caseId: string): Promise<unknown> {
    const fraudCase = await this.findCaseOrThrow(caseId);

    try {
      return await this.graphClient.getUserGraph(fraudCase.userId);
    } catch (error) {
      throw this.toGraphHttpError(error);
    }
  }

  async concludeCase(caseId: string, dto: ConcludeCaseDto): Promise<CaseView> {
    const fraudCase = await this.findCaseOrThrow(caseId);

    if (fraudCase.status === 'CLOSED') {
      throw this.alreadyClosed();
    }
    if (fraudCase.enrichmentStatus !== 'DONE') {
      throw new ConflictException({
        code: 'CASE_NOT_READY',
        message: 'Hồ sơ chưa có đủ thông tin tài khoản liên quan',
      });
    }

    const closedAt = new Date();
    const closed = await this.prisma.$transaction(async (tx) => {
      // where status OPEN: hai admin bấm cùng lúc thì chỉ một người thắng.
      const updated = await tx.fraudCase.updateMany({
        where: { caseId, status: 'OPEN', enrichmentStatus: 'DONE' },
        data: {
          status: 'CLOSED',
          conclusion: dto.conclusion,
          conclusionNote: dto.note ?? null,
          closedAt,
        },
      });

      if (updated.count === 0) return false;

      await tx.caseEvent.create({
        data: {
          caseId,
          eventType: 'CASE_CLOSED',
          payloadJson: { conclusion: dto.conclusion, note: dto.note ?? null },
        },
      });
      return true;
    });

    if (!closed) {
      throw this.alreadyClosed();
    }

    // Chỉ ghi kết luận; trạng thái trial ở S1 không đổi (auto 100%).
    return this.getCase(caseId);
  }

  async getOverview() {
    const [
      byTypeRows,
      bySeverityRows,
      byStatusRows,
      byConclusionRows,
      pending,
    ] = await Promise.all([
      this.prisma.fraudCase.groupBy({
        by: ['caseType'],
        _count: { _all: true },
      }),
      this.prisma.fraudCase.groupBy({
        by: ['severity'],
        _count: { _all: true },
      }),
      this.prisma.fraudCase.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.fraudCase.groupBy({
        by: ['conclusion'],
        _count: { _all: true },
      }),
      this.prisma.fraudCase.count({ where: { enrichmentStatus: 'PENDING' } }),
    ]);

    const byType = countBy(
      CASE_TYPES,
      byTypeRows.map((r) => [r.caseType, r._count._all]),
    );
    const bySeverity = countBy(
      SEVERITIES,
      bySeverityRows.map((r) => [r.severity, r._count._all]),
    );
    const byStatus = countBy(
      CASE_STATUSES,
      byStatusRows.map((r) => [r.status, r._count._all]),
    );
    const conclusions = countBy(
      ['CONFIRMED_FRAUD', 'FALSE_POSITIVE'],
      byConclusionRows.map((r) => [r.conclusion ?? '', r._count._all]),
    );

    const confirmedFraud = conclusions.CONFIRMED_FRAUD;
    const falsePositive = conclusions.FALSE_POSITIVE;
    const concludedTotal = confirmedFraud + falsePositive;

    return {
      totalCases: byStatus.OPEN + byStatus.CLOSED,
      byType,
      bySeverity,
      byStatus,
      pendingEnrichment: pending,
      concluded: { confirmedFraud, falsePositive },
      // Tỷ lệ từ chối oan = đo chất lượng bộ luật của S2.
      falsePositiveRate:
        concludedTotal === 0 ? 0 : falsePositive / concludedTotal,
    };
  }

  private async findCaseOrThrow(caseId: string): Promise<FraudCase> {
    // Id không phải uuid thì chắc chắn không có; trả 404 thay vì để Prisma báo lỗi.
    const fraudCase = UUID_PATTERN.test(caseId)
      ? await this.prisma.fraudCase.findUnique({ where: { caseId } })
      : null;

    if (!fraudCase) {
      throw new NotFoundException({
        code: 'CASE_NOT_FOUND',
        message: 'Không tìm thấy hồ sơ',
      });
    }
    return fraudCase;
  }

  private alreadyClosed(): ConflictException {
    return new ConflictException({
      code: 'CASE_ALREADY_CLOSED',
      message: 'Hồ sơ đã được kết luận',
    });
  }

  private toGraphHttpError(error: unknown): Error {
    if (error instanceof GraphError && error.kind === 'NOT_FOUND') {
      return new NotFoundException({
        code: 'USER_NOT_IN_GRAPH',
        message: 'User chưa có trong đồ thị',
      });
    }
    if (error instanceof GraphError && error.kind === 'TIMEOUT') {
      return new GatewayTimeoutException({
        code: 'RISK_SERVICE_TIMEOUT',
        message: 'S2 trả lời quá chậm',
      });
    }
    return new ServiceUnavailableException({
      code: 'RISK_SERVICE_UNAVAILABLE',
      message: 'Không lấy được đồ thị từ S2',
    });
  }

  // Giá trị lọc sai → 422 (người gọi gửi sai, gọi lại y hệt cũng vô ích).
  private pickOne<T extends string>(
    value: string | undefined,
    allowed: readonly T[],
    field: string,
  ): T | undefined {
    if (value === undefined || value === '') return undefined;
    if ((allowed as readonly string[]).includes(value)) return value as T;
    throw this.invalidFilter(
      `${field} phải là một trong: ${allowed.join(', ')}`,
    );
  }

  private parseNumber(
    value: string | undefined,
    fallback: number,
    min: number,
    max: number,
    field: string,
  ): number {
    if (value === undefined || value === '') return fallback;
    const number = Number(value);
    if (!Number.isInteger(number) || number < min || number > max) {
      throw this.invalidFilter(
        `${field} phải là số nguyên từ ${min} đến ${max}`,
      );
    }
    return number;
  }

  private invalidFilter(message: string): UnprocessableEntityException {
    return new UnprocessableEntityException({
      code: 'INVALID_FILTER',
      message,
    });
  }
}

// Đổi kết quả groupBy thành object đủ mọi khóa (khóa không có dữ liệu = 0).
function countBy<K extends string>(
  keys: readonly K[],
  rows: [string, number][],
): Record<K, number> {
  const result = Object.fromEntries(keys.map((key) => [key, 0])) as Record<
    K,
    number
  >;
  for (const [key, count] of rows) {
    if (key in result) result[key as K] = count;
  }
  return result;
}
