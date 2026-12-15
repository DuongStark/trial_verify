import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AdminGuard } from '../auth/admin.guard.js';
import {
  CASE_STATUSES,
  CASE_TYPES,
  CasesService,
  SEVERITIES,
} from './cases.service.js';
import type { CaseFilterQuery } from './cases.service.js';
import { ConcludeCaseDto } from './dto/conclude-case.dto.js';
import {
  CaseEventResponse,
  CaseListResponse,
  CaseResponse,
  ErrorResponse,
  GraphResponse,
  RelatedCasesResponse,
} from './dto/responses.js';

@ApiTags('cases')
@ApiBearerAuth()
@ApiResponse({
  status: 401,
  description: 'Thiếu hoặc sai token',
  type: ErrorResponse,
})
@ApiResponse({ status: 403, description: 'NOT_ADMIN', type: ErrorResponse })
@UseGuards(AdminGuard)
@Controller('api/cases')
export class CasesController {
  constructor(private readonly casesService: CasesService) {}

  @Get()
  @ApiQuery({ name: 'severity', required: false, enum: SEVERITIES })
  @ApiQuery({ name: 'type', required: false, enum: CASE_TYPES })
  @ApiQuery({ name: 'status', required: false, enum: CASE_STATUSES })
  @ApiQuery({ name: 'limit', required: false, example: 50 })
  @ApiQuery({ name: 'offset', required: false, example: 0 })
  @ApiOkResponse({ type: CaseListResponse })
  @ApiResponse({
    status: 422,
    description: 'INVALID_FILTER',
    type: ErrorResponse,
  })
  listCases(@Query() query: CaseFilterQuery) {
    return this.casesService.listCases(query);
  }

  @Get(':id')
  @ApiOkResponse({ type: CaseResponse })
  @ApiResponse({
    status: 404,
    description: 'CASE_NOT_FOUND',
    type: ErrorResponse,
  })
  getCase(@Param('id') id: string) {
    return this.casesService.getCase(id);
  }

  @Get(':id/events')
  @ApiOkResponse({ type: [CaseEventResponse] })
  @ApiResponse({
    status: 404,
    description: 'CASE_NOT_FOUND',
    type: ErrorResponse,
  })
  listEvents(@Param('id') id: string) {
    return this.casesService.listEvents(id);
  }

  @Get(':id/related')
  @ApiOkResponse({ type: RelatedCasesResponse })
  @ApiResponse({
    status: 404,
    description: 'CASE_NOT_FOUND',
    type: ErrorResponse,
  })
  listRelated(@Param('id') id: string) {
    return this.casesService.listRelated(id);
  }

  @Get(':id/graph')
  @ApiOkResponse({ type: GraphResponse, description: 'Body nguyên văn từ S2' })
  @ApiResponse({
    status: 404,
    description: 'CASE_NOT_FOUND hoặc USER_NOT_IN_GRAPH',
    type: ErrorResponse,
  })
  @ApiResponse({
    status: 503,
    description: 'RISK_SERVICE_UNAVAILABLE',
    type: ErrorResponse,
  })
  @ApiResponse({
    status: 504,
    description: 'RISK_SERVICE_TIMEOUT',
    type: ErrorResponse,
  })
  getGraph(@Param('id') id: string) {
    return this.casesService.getGraph(id);
  }

  @Post(':id/conclusion')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: CaseResponse })
  @ApiResponse({
    status: 400,
    description: 'VALIDATION_ERROR',
    type: ErrorResponse,
  })
  @ApiResponse({
    status: 404,
    description: 'CASE_NOT_FOUND',
    type: ErrorResponse,
  })
  @ApiResponse({
    status: 409,
    description: 'CASE_NOT_READY hoặc CASE_ALREADY_CLOSED',
    type: ErrorResponse,
  })
  concludeCase(@Param('id') id: string, @Body() dto: ConcludeCaseDto) {
    return this.casesService.concludeCase(id, dto);
  }
}
