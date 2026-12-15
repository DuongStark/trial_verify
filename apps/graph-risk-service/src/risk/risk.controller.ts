import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiOperation,
  ApiResponse,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import {
  AssessmentResponseDto,
  ErrorResponseDto,
} from './dto/assessment-response.dto.js';
import { CreateAssessmentDto } from './dto/create-assessment.dto.js';
import { InternalTokenGuard } from '../auth/internal-token.guard.js';
import { RiskService } from './risk.service.js';
import type { AssessmentResult } from './risk.service.js';

@ApiTags('internal-risk')
@ApiSecurity('internal-token')
@Controller('internal/risk')
@UseGuards(InternalTokenGuard)
export class RiskController {
  constructor(private readonly riskService: RiskService) {}

  @Post('assessments')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'S1 gọi để chấm rủi ro một claim (idempotent theo claimId)',
  })
  @ApiResponse({ status: 201, type: AssessmentResponseDto })
  @ApiResponse({
    status: 400,
    description: 'VALIDATION_ERROR',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'INVALID_INTERNAL_TOKEN',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'ASSESSMENT_CONFLICT',
    type: ErrorResponseDto,
  })
  assess(@Body() dto: CreateAssessmentDto): Promise<AssessmentResult> {
    return this.riskService.assess(dto);
  }
}
