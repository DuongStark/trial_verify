import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateClaimDto {
  @ApiProperty({ example: 'PREMIUM_7_DAYS' })
  @IsString({ message: 'campaignId phải là chuỗi' })
  @IsNotEmpty({ message: 'campaignId không được để trống' })
  @MaxLength(64, { message: 'campaignId quá dài' })
  campaignId!: string;

  // Dấu vân tay trình duyệt (FingerprintJS). Thiếu thì S2 bắt xác minh số điện thoại.
  @ApiPropertyOptional({ example: 'a1b2c3d4e5f6', description: 'visitorId từ FingerprintJS' })
  @IsOptional()
  @IsString({ message: 'visitorId phải là chuỗi' })
  @MaxLength(128, { message: 'visitorId quá dài' })
  visitorId?: string;
}
