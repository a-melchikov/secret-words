import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly client: Redis;

  constructor(configService: ConfigService) {
    this.client = new Redis(configService.getOrThrow<string>('REDIS_URL'), {
      lazyConnect: true,
      maxRetriesPerRequest: 1
    });
  }

  async ping(): Promise<string> {
    await this.connectIfNeeded();
    return this.client.ping();
  }

  async get(key: string): Promise<string | null> {
    await this.connectIfNeeded();
    return this.client.get(key);
  }

  async set(key: string, value: string): Promise<void> {
    await this.connectIfNeeded();
    await this.client.set(key, value);
  }

  async setIfNotExists(key: string, value: string, ttlMs: number): Promise<boolean> {
    await this.connectIfNeeded();
    const result = await this.client.set(key, value, 'PX', ttlMs, 'NX');
    return result === 'OK';
  }

  async incrementWithTtl(key: string, ttlSeconds: number): Promise<number> {
    await this.connectIfNeeded();

    const count = await this.client.incr(key);

    if (count === 1) {
      await this.client.expire(key, ttlSeconds);
    }

    return count;
  }

  async del(...keys: string[]): Promise<void> {
    if (keys.length === 0) {
      return;
    }

    await this.connectIfNeeded();
    await this.client.del(...keys);
  }

  async sadd(key: string, ...members: string[]): Promise<void> {
    if (members.length === 0) {
      return;
    }

    await this.connectIfNeeded();
    await this.client.sadd(key, ...members);
  }

  async srem(key: string, ...members: string[]): Promise<void> {
    if (members.length === 0) {
      return;
    }

    await this.connectIfNeeded();
    await this.client.srem(key, ...members);
  }

  async scard(key: string): Promise<number> {
    await this.connectIfNeeded();
    return this.client.scard(key);
  }

  async keys(pattern: string): Promise<string[]> {
    await this.connectIfNeeded();
    return this.client.keys(pattern);
  }

  async onModuleDestroy(): Promise<void> {
    this.client.disconnect();
  }

  private async connectIfNeeded(): Promise<void> {
    if (this.client.status === 'wait') {
      await this.client.connect();
    }
  }
}
