import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import {
  ApiOperation,
  ApiResponse,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { InternalTokenGuard } from '../auth/internal-token.guard.js';
import { ErrorResponseDto } from '../risk/dto/assessment-response.dto.js';
import { GraphService } from './graph.service.js';
import type { Neighbor, UserGraph } from './graph.service.js';

@ApiTags('internal-graph')
@ApiSecurity('internal-token')
@Controller('internal/graph/users')
@UseGuards(InternalTokenGuard)
export class GraphController {
  constructor(private readonly graphService: GraphService) {}

  @Get(':userId/neighbors')
  @ApiOperation({
    summary: 'S3 gọi: tài khoản dùng chung thiết bị/IP (tối đa 50)',
  })
  @ApiResponse({
    status: 200,
    description:
      '{ userId, neighbors: [{ userId, sharedDevices, sharedIps }] }',
  })
  @ApiResponse({
    status: 401,
    description: 'INVALID_INTERNAL_TOKEN',
    type: ErrorResponseDto,
  })
  getNeighbors(
    @Param('userId') userId: string,
  ): Promise<{ userId: string; neighbors: Neighbor[] }> {
    return this.graphService.getNeighbors(userId);
  }

  @Get(':userId/graph')
  @ApiOperation({
    summary: 'S3 gọi: đồ thị 1 bước quanh user (tối đa 100 node)',
  })
  @ApiResponse({
    status: 200,
    description:
      '{ nodes: [{ id, type, label }], edges: [{ source, target, type }] }',
  })
  @ApiResponse({
    status: 401,
    description: 'INVALID_INTERNAL_TOKEN',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'USER_NOT_IN_GRAPH',
    type: ErrorResponseDto,
  })
  getGraph(@Param('userId') userId: string): Promise<UserGraph> {
    return this.graphService.getUserGraph(userId);
  }
}
