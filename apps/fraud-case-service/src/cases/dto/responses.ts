import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

// Các class dưới đây chỉ để Swagger mô tả response; code không dùng để tạo object.

export class ErrorResponse {
  @ApiProperty({ example: 'CASE_NOT_FOUND' })
  code!: string;

  @ApiProperty({ example: 'Không tìm thấy hồ sơ' })
  message!: string;
}

export class CaseResponse {
  @ApiProperty({ format: 'uuid' }) caseId!: string;
  @ApiProperty() claimId!: string;
  @ApiProperty() userId!: string;
  @ApiProperty({ example: 'PREMIUM_7_DAYS' }) campaignId!: string;
  @ApiProperty({
    enum: ['AUTO_REJECT', 'PHONE_VERIFICATION_FAILED', 'PHONE_VERIFIED'],
  })
  caseType!: string;
  @ApiPropertyOptional({ example: 'HIGH', nullable: true }) riskLevel!:
    string | null;
  @ApiProperty({ type: [String], example: ['DEVICE_ALREADY_USED_FOR_TRIAL'] })
  reasons!: string[];
  @ApiProperty({ enum: ['P1', 'P2', 'P3'] }) severity!: string;
  @ApiProperty({ type: [String] }) relatedUserIds!: string[];
  @ApiProperty({ enum: ['PENDING', 'DONE'] }) enrichmentStatus!: string;
  @ApiProperty() enrichmentAttempts!: number;
  @ApiPropertyOptional({ nullable: true }) nextEnrichmentAt!: Date | null;
  @ApiPropertyOptional({ nullable: true }) lastError!: string | null;
  @ApiProperty({ enum: ['OPEN', 'CLOSED'] }) status!: string;
  @ApiPropertyOptional({
    enum: ['CONFIRMED_FRAUD', 'FALSE_POSITIVE'],
    nullable: true,
  })
  conclusion!: string | null;
  @ApiPropertyOptional({ nullable: true }) conclusionNote!: string | null;
  @ApiPropertyOptional({ nullable: true }) closedAt!: Date | null;
  @ApiProperty() createdAt!: Date;
}

export class CaseListResponse {
  @ApiProperty({ type: [CaseResponse] }) items!: CaseResponse[];
  @ApiProperty() total!: number;
  @ApiProperty({ example: 50 }) limit!: number;
  @ApiProperty({ example: 0 }) offset!: number;
}

export class CaseEventResponse {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) caseId!: string;
  @ApiProperty({ enum: ['CASE_CREATED', 'CASE_ENRICHED', 'CASE_CLOSED'] })
  eventType!: string;
  @ApiProperty({ type: 'object', additionalProperties: true })
  payload!: unknown;
  @ApiProperty() createdAt!: Date;
}

export class RelatedCasesResponse {
  @ApiProperty({ format: 'uuid' }) caseId!: string;
  @ApiProperty({ type: [String] }) relatedUserIds!: string[];
  @ApiProperty({ type: [CaseResponse] }) relatedCases!: CaseResponse[];
}

export class GraphResponse {
  @ApiProperty({ type: 'array', items: { type: 'object' } }) nodes!: unknown[];
  @ApiProperty({ type: 'array', items: { type: 'object' } }) edges!: unknown[];
}

export class DashboardResponse {
  @ApiProperty() totalCases!: number;
  @ApiProperty({
    example: {
      AUTO_REJECT: 3,
      PHONE_VERIFICATION_FAILED: 1,
      PHONE_VERIFIED: 2,
    },
  })
  byType!: Record<string, number>;
  @ApiProperty({ example: { P1: 3, P2: 1, P3: 2 } })
  bySeverity!: Record<string, number>;
  @ApiProperty({ example: { OPEN: 4, CLOSED: 2 } })
  byStatus!: Record<string, number>;
  @ApiProperty() pendingEnrichment!: number;
  @ApiProperty({ example: { confirmedFraud: 1, falsePositive: 1 } })
  concluded!: { confirmedFraud: number; falsePositive: number };
  @ApiProperty({
    example: 0.5,
    description: 'falsePositive / số hồ sơ đã kết luận',
  })
  falsePositiveRate!: number;
}
