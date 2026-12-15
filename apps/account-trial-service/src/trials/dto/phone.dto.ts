import { ApiProperty } from '@nestjs/swagger';
import { Matches } from 'class-validator';

export class RequestPhoneCodeDto {
  // Chỉ nhận số di động Việt Nam: 0xxxxxxxxx hoặc +84xxxxxxxxx.
  @ApiProperty({ example: '0912345678' })
  @Matches(/^(\+84|0)\d{9}$/, {
    message: 'Số điện thoại phải có dạng 0xxxxxxxxx hoặc +84xxxxxxxxx',
  })
  phoneNumber!: string;
}

export class VerifyPhoneCodeDto {
  @ApiProperty({ example: '123456' })
  @Matches(/^\d{6}$/, { message: 'Mã xác minh gồm đúng 6 chữ số' })
  code!: string;
}
