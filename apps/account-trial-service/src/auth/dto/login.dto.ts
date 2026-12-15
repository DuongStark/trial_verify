import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'an.nguyen@gmail.com' })
  @IsEmail({}, { message: 'Email không hợp lệ' })
  @MaxLength(254, { message: 'Email quá dài' })
  email!: string;

  // Login không áp policy mạnh như register: chỉ cần khớp mật khẩu đã lưu.
  @ApiProperty({ example: 'Matkhau@123' })
  @IsString({ message: 'Mật khẩu phải là chuỗi' })
  @MinLength(1, { message: 'Mật khẩu không được để trống' })
  @MaxLength(72, { message: 'Mật khẩu không được quá 72 ký tự' })
  password!: string;
}
