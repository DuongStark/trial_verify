import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export const CONCLUSIONS = ['CONFIRMED_FRAUD', 'FALSE_POSITIVE'] as const;

export class ConcludeCaseDto {
  @ApiProperty({
    enum: CONCLUSIONS,
    description:
      'CONFIRMED_FRAUD = đúng là gian lận, FALSE_POSITIVE = từ chối oan',
  })
  @IsIn(CONCLUSIONS, {
    message: 'conclusion phải là CONFIRMED_FRAUD hoặc FALSE_POSITIVE',
  })
  conclusion!: (typeof CONCLUSIONS)[number];

  @ApiPropertyOptional({
    maxLength: 1000,
    example: 'Cùng máy với 3 tài khoản khác',
  })
  @IsOptional()
  @IsString({ message: 'note phải là chuỗi' })
  @MaxLength(1000, { message: 'note tối đa 1000 ký tự' })
  note?: string;
}
