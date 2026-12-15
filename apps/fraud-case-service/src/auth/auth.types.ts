// Payload JWT do S1 ký khi đăng nhập. S3 chỉ kiểm tra, không tự cấp token.
export interface JwtPayload {
  sub: string;
  role: string;
  iat?: number;
  exp?: number;
}
