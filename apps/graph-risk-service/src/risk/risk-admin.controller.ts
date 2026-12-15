import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AdminJwtGuard } from '../auth/admin-jwt.guard.js';
import {
  AssessmentResponseDto,
  ErrorResponseDto,
} from './dto/assessment-response.dto.js';
import { RiskService } from './risk.service.js';
import type { AssessmentResult } from './risk.service.js';

@ApiTags('risk')
@ApiBearerAuth()
@Controller('api/risk')
@UseGuards(AdminJwtGuard)
export class RiskAdminController {
  constructor(private readonly riskService: RiskService) {}

  @Get('assessments/:claimId')
  @ApiOperation({ summary: 'Admin xem kết quả chấm của một claim' })
  @ApiResponse({ status: 200, type: AssessmentResponseDto })
  @ApiResponse({
    status: 401,
    description: 'AUTH_TOKEN_MISSING / AUTH_TOKEN_INVALID',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'NOT_ADMIN',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'ASSESSMENT_NOT_FOUND',
    type: ErrorResponseDto,
  })
  getAssessment(@Param('claimId') claimId: string): Promise<AssessmentResult> {
    return this.riskService.getAssessment(claimId);
  }
}
