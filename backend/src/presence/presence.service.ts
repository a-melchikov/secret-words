import { Injectable } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';

interface SocketPresenceData {
  roomCode: string;
  playerId: string;
}

@Injectable()
export class PresenceService {
  constructor(private readonly redisService: RedisService) {}

  async markConnected(roomCode: string, playerId: string, socketId: string): Promise<void> {
    await this.redisService.set(this.socketKey(socketId), JSON.stringify({ roomCode, playerId }));
    await this.redisService.sadd(this.roomSocketsKey(roomCode), socketId);
    await this.redisService.sadd(this.playerSocketsKey(roomCode, playerId), socketId);
    await this.redisService.set(this.playerPresenceKey(roomCode, playerId), 'online');
  }

  async markDisconnected(socketId: string): Promise<SocketPresenceData | null> {
    const rawData = await this.redisService.get(this.socketKey(socketId));

    if (!rawData) {
      return null;
    }

    const data = this.parseSocketPresenceData(rawData);

    if (!data) {
      await this.redisService.del(this.socketKey(socketId));
      return null;
    }

    await this.redisService.srem(this.roomSocketsKey(data.roomCode), socketId);
    await this.redisService.srem(this.playerSocketsKey(data.roomCode, data.playerId), socketId);
    await this.redisService.del(this.socketKey(socketId));

    const remainingSockets = await this.redisService.scard(this.playerSocketsKey(data.roomCode, data.playerId));

    if (remainingSockets === 0) {
      await this.redisService.del(this.playerPresenceKey(data.roomCode, data.playerId));
    }

    return data;
  }

  async isPlayerOnline(roomCode: string, playerId: string): Promise<boolean> {
    const value = await this.redisService.get(this.playerPresenceKey(roomCode, playerId));
    return value === 'online';
  }

  private socketKey(socketId: string): string {
    return `socket:${socketId}`;
  }

  private roomSocketsKey(roomCode: string): string {
    return `room:${roomCode}:sockets`;
  }

  private playerSocketsKey(roomCode: string, playerId: string): string {
    return `room:${roomCode}:player:${playerId}:sockets`;
  }

  private playerPresenceKey(roomCode: string, playerId: string): string {
    return `presence:room:${roomCode}:player:${playerId}`;
  }

  private parseSocketPresenceData(rawData: string): SocketPresenceData | null {
    try {
      const data = JSON.parse(rawData) as Partial<SocketPresenceData>;

      if (!data.roomCode || !data.playerId) {
        return null;
      }

      return {
        roomCode: data.roomCode,
        playerId: data.playerId
      };
    } catch {
      return null;
    }
  }
}
