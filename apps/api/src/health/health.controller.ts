import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { HealthCheckService, HealthCheck, PrismaHealthIndicator } from '@nestjs/terminus';
import { PrismaService } from '../database/prisma.service';
import { Public } from '../auth/decorators/public.decorator';
import { RedisHealthService } from './redis-health.service';

@ApiTags('Health')
@Controller('health')
@Public()
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly prismaIndicator: PrismaHealthIndicator,
    private readonly prisma: PrismaService,
    private readonly redisHealth: RedisHealthService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Health check' })
  @ApiResponse({ status: 200, description: 'Service is healthy' })
  @ApiResponse({ status: 503, description: 'Service is unhealthy' })
  @HealthCheck()
  check() {
    return this.health.check([
      () => this.prismaIndicator.pingCheck('database', this.prisma.client, { timeout: 3000 }),
    ]);
  }

  // Dependency health for the task-processing path — kept separate from /health
  // so a Redis outage is reported honestly (taskProcessingHealthy:false) rather
  // than the task system being claimed fully healthy.
  @Get('dependencies')
  @ApiOperation({ summary: 'Dependency health (Redis + task queue)' })
  @ApiResponse({ status: 200, description: 'Report (individual deps may be down)' })
  dependencies() {
    return this.redisHealth.check();
  }

  @Get('liveness')
  @ApiOperation({ summary: 'Liveness check' })
  @ApiResponse({ status: 200, description: 'Service is alive' })
  liveness() {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }

  @Get('readiness')
  @ApiOperation({ summary: 'Readiness check' })
  @ApiResponse({ status: 200, description: 'Service is ready' })
  @HealthCheck()
  readiness() {
    return this.health.check([
      () => this.prismaIndicator.pingCheck('database', this.prisma.client, { timeout: 3000 }),
    ]);
  }
}
