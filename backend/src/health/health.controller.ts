import { Controller, Get } from '@nestjs/common';
import { HealthService, ReadinessStatus } from './health.service';

@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  getHealth(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Get('ready')
  async getReadiness(): Promise<ReadinessStatus> {
    return this.healthService.getReadiness();
  }
}
