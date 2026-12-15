import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { JwtPayload } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import type { ClaimView } from './claim-view.js';
import { CreateClaimDto } from './dto/create-claim.dto.js';
import { RequestPhoneCodeDto, VerifyPhoneCodeDto } from './dto/phone.dto.js';
import { PhoneVerificationService } from './phone-verification.service.js';
import { TrialsService } from './trials.service.js';
import type { CampaignView } from './trials.service.js';

@ApiTags('trials')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Thiếu hoặc sai access token' })
@Controller('api/trials')
@UseGuards(JwtAuthGuard)
export class TrialsController {
  constructor(
    private readonly trialsService: TrialsService,
    private readonly phoneVerification: PhoneVerificationService,
  ) {}

  @Get('campaigns')
  listCampaigns(): Promise<CampaignView[]> {
    return this.trialsService.listActiveCampaigns();
  }

  @Post('claims')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiResponse({ status: 202, description: 'Trạng thái hiện tại của claim (có thể còn PENDING_RISK_CHECK)' })
  @ApiResponse({ status: 403, description: 'EMAIL_NOT_VERIFIED' })
  @ApiResponse({ status: 409, description: 'TRIAL_ALREADY_CLAIMED | IDEMPOTENCY_KEY_REUSED' })
  @ApiResponse({ status: 422, description: 'CAMPAIGN_INACTIVE' })
  createClaim(
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateClaimDto,
    @Headers('idempotency-key') idempotencyKey?: string,
    // IP do NGINX ghi (X-Real-IP), không tin IP client tự gửi trong body.
    @Headers('x-real-ip') clientIp?: string,
  ): Promise<ClaimView> {
    return this.trialsService.createClaim(user.sub, dto, idempotencyKey, clientIp ?? null);
  }

  @Get('claims')
  listClaims(@CurrentUser() user: JwtPayload): Promise<ClaimView[]> {
    return this.trialsService.listClaims(user.sub);
  }

  @Get('claims/:id')
  @ApiResponse({ status: 404, description: 'CLAIM_NOT_FOUND' })
  getClaim(@CurrentUser() user: JwtPayload, @Param('id') id: string): Promise<ClaimView> {
    return this.trialsService.getClaim(user.sub, id);
  }

  @Post('claims/:id/phone')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiResponse({ status: 409, description: 'CLAIM_NOT_AWAITING_VERIFICATION | PHONE_ALREADY_USED' })
  @ApiResponse({ status: 429, description: 'RESEND_TOO_SOON' })
  requestPhoneCode(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: RequestPhoneCodeDto,
  ) {
    return this.phoneVerification.requestCode(user.sub, id, dto.phoneNumber);
  }

  @Post('claims/:id/phone/verify')
  @HttpCode(HttpStatus.OK)
  @ApiResponse({ status: 409, description: 'CLAIM_NOT_AWAITING_VERIFICATION | PHONE_ALREADY_USED' })
  @ApiResponse({ status: 422, description: 'INVALID_CODE | CODE_EXPIRED | TOO_MANY_ATTEMPTS' })
  verifyPhoneCode(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: VerifyPhoneCodeDto,
  ): Promise<ClaimView> {
    return this.phoneVerification.verifyCode(user.sub, id, dto.code);
  }
}
