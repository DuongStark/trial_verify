import { Matches } from 'class-validator';

export class VerifyEmailDto {
  @Matches(/^\d{6}$/, { message: 'Mã xác minh gồm đúng 6 chữ số' })
  code!: string;
}
