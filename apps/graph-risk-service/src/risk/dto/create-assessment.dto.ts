import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateAssessmentDto {
  @ApiProperty({ example: '6f1c2c1e-0000-4000-8000-000000000001' })
  @IsString({ message: 'claimId phải là chuỗi' })
  @IsNotEmpty({ message: 'claimId không được để trống' })
  claimId!: string;

  @ApiProperty({ example: '0b7e2d4a-0000-4000-8000-000000000002' })
  @IsString({ message: 'userId phải là chuỗi' })
  @IsNotEmpty({ message: 'userId không được để trống' })
  userId!: string;

  @ApiProperty({ example: 'PREMIUM_7_DAYS' })
  @IsString({ message: 'campaignId phải là chuỗi' })
  @IsNotEmpty({ message: 'campaignId không được để trống' })
  campaignId!: string;

  // Dấu vân tay trình duyệt (FingerprintJS). Thiếu → luật DEVICE_MISSING.
  @ApiPropertyOptional({ type: String, nullable: true, example: 'a1b2c3d4e5' })
  @IsOptional()
  @IsString({ message: 'visitorId phải là chuỗi' })
  visitorId?: string | null;

  // IP do NGINX đưa vào (X-Real-IP), có thể rỗng.
  @ApiPropertyOptional({ example: '203.0.113.7' })
  @IsOptional()
  @IsString({ message: 'ip phải là chuỗi' })
  ip?: string;
}
