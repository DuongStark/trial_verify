import { Controller, Get, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AdminGuard } from '../auth/admin.guard.js';
import { CasesService } from './cases.service.js';
import { DashboardResponse, ErrorResponse } from './dto/responses.js';

@ApiTags('dashboard')
@ApiBearerAuth()
@ApiResponse({
  status: 401,
  description: 'Thiếu hoặc sai token',
  type: ErrorResponse,
})
@ApiResponse({ status: 403, description: 'NOT_ADMIN', type: ErrorResponse })
@UseGuards(AdminGuard)
@Controller('api/dashboard')
export class DashboardController {
  constructor(private readonly casesService: CasesService) {}

  @Get('overview')
  @ApiOkResponse({ type: DashboardResponse })
  getOverview() {
    return this.casesService.getOverview();
  }
}
