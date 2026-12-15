import { ApiProperty } from '@nestjs/swagger';

// Chỉ dùng để mô tả response trong Swagger.
export class AssessmentResponseDto {
  @ApiProperty() assessmentId!: string;
  @ApiProperty() claimId!: string;
  @ApiProperty() userId!: string;
  @ApiProperty() campaignId!: string;
  @ApiProperty({ enum: ['LOW', 'MEDIUM', 'HIGH'] }) level!: string;
  @ApiProperty({ enum: ['ALLOW', 'VERIFY', 'REJECT'] }) decision!: string;
  @ApiProperty({ type: [String], example: ['DEVICE_SHARED'] })
  reasons!: string[];
  @ApiProperty({ example: '2026-12-12T10:00:00.000Z' }) evaluatedAt!: string;
}

export class ErrorResponseDto {
  @ApiProperty({ example: 'ASSESSMENT_CONFLICT' }) code!: string;
  @ApiProperty() message!: string;
}
