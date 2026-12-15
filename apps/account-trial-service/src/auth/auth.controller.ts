import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  AuthService,
  LoginResult,
  RegisterResult,
} from './auth.service.js';
import type { JwtPayload } from './auth.types.js';
import { CurrentUser } from './current-user.decorator.js';
import { LoginDto } from './dto/login.dto.js';
import { VerifyEmailDto } from './dto/verify-email.dto.js';
import { EmailVerificationService } from './email-verification.service.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { RegisterDto } from './dto/register.dto.js';

@ApiTags('auth')
@Controller('api/auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly emailVerification: EmailVerificationService,
  ) {}

  @Post('register')
  @ApiResponse({ status: 409, description: 'EMAIL_ALREADY_EXISTS' })
  @ApiResponse({ status: 422, description: 'DISPOSABLE_EMAIL_NOT_ALLOWED' })
  @ApiResponse({ status: 429, description: 'NGINX giới hạn tốc độ' })
  @HttpCode(HttpStatus.CREATED)
  register(@Body() dto: RegisterDto): Promise<RegisterResult> {
    return this.authService.register(dto);
  }

  @Post('login')
  @ApiResponse({ status: 401, description: 'INVALID_CREDENTIALS' })
  @HttpCode(HttpStatus.OK)
  login(@Body() dto: LoginDto): Promise<LoginResult> {
    return this.authService.login(dto);
  }

  @Post('email/verify')
  @ApiBearerAuth()
  @ApiResponse({ status: 409, description: 'EMAIL_ALREADY_VERIFIED' })
  @ApiResponse({ status: 422, description: 'INVALID_CODE | CODE_EXPIRED | TOO_MANY_ATTEMPTS' })
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  verifyEmail(
    @CurrentUser() user: JwtPayload,
    @Body() dto: VerifyEmailDto,
  ): Promise<{ emailVerified: true }> {
    return this.emailVerification.verify(user.sub, dto.code);
  }

  @Post('email/resend')
  @ApiBearerAuth()
  @ApiResponse({ status: 429, description: 'RESEND_TOO_SOON' })
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.ACCEPTED)
  resendEmailCode(@CurrentUser() user: JwtPayload): Promise<{ sent: true }> {
    return this.emailVerification.resend(user.sub);
  }
}
