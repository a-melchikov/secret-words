import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';

export interface ReadinessStatus {
  status: 'ok';
  checks: {
    postgres: 'ok';
    redis: 'ok';
  };
}

@Injectable()
export class HealthService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly redisService: RedisService
  ) {}

  async getReadiness(): Promise<ReadinessStatus> {
    try {
      await this.prismaService.$queryRaw`SELECT 1`;
      await this.redisService.ping();
    } catch {
      throw new ServiceUnavailableException({
        code: 'SERVICE_NOT_READY',
        message: 'Сервис пока не готов',
        details: {}
      });
    }

    return {
      status: 'ok',
      checks: {
        postgres: 'ok',
        redis: 'ok'
      }
    };
  }
}
