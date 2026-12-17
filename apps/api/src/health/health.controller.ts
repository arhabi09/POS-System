import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import type { HealthResponse } from '@pos/contracts';
import type { FastifyReply } from 'fastify';

import { HealthService } from './health.service.js';

@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  /** Laporan status, bukan error: `degraded` tetap envelope sukses dengan status 503. */
  @Get()
  async get(@Res({ passthrough: true }) reply: FastifyReply): Promise<HealthResponse> {
    const result = await this.health.check();
    if (result.status === 'degraded') void reply.status(HttpStatus.SERVICE_UNAVAILABLE);
    return result;
  }
}
