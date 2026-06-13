import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';
import { RoomsService, type HostTransferResult } from '../rooms/rooms.service';

const HOST_TRANSFER_DELAY_MS = 5 * 60 * 1000;
const HOST_TRANSFER_MARKER_TTL_MS = 24 * 60 * 60 * 1000;
const HOST_TRANSFER_LOCK_TTL_MS = 10 * 1000;
const HOST_TRANSFER_SCAN_INTERVAL_MS = 30 * 1000;

interface HostTransferMarker {
  roomCode: string;
  hostPlayerId: string;
  dueAt: number;
}

type HostTransferListener = (result: HostTransferResult) => void | Promise<void>;

@Injectable()
export class HostTransferService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(HostTransferService.name);
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly listeners = new Set<HostTransferListener>();
  private scanTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly redisService: RedisService,
    private readonly roomsService: RoomsService
  ) {}

  onModuleInit(): void {
    this.scanTimer = setInterval(() => {
      void this.transferDueHosts();
    }, HOST_TRANSFER_SCAN_INTERVAL_MS);
  }

  onModuleDestroy(): void {
    if (this.scanTimer) {
      clearInterval(this.scanTimer);
    }

    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
  }

  registerListener(listener: HostTransferListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async schedule(roomCode: string, hostPlayerId: string): Promise<void> {
    const marker: HostTransferMarker = {
      roomCode,
      hostPlayerId,
      dueAt: Date.now() + HOST_TRANSFER_DELAY_MS
    };
    const created = await this.redisService.setIfNotExists(
      this.markerKey(roomCode),
      JSON.stringify(marker),
      HOST_TRANSFER_MARKER_TTL_MS
    );

    if (created) {
      this.scheduleLocalTimer(marker);
    }
  }

  async cancel(roomCode: string): Promise<void> {
    await this.redisService.del(this.markerKey(roomCode));
    this.clearLocalTimer(roomCode);
  }

  async transferDueHostForRoom(roomCode: string): Promise<void> {
    const marker = await this.loadMarker(roomCode);

    if (!marker || marker.dueAt > Date.now()) {
      return;
    }

    await this.transferWithLock(marker);
  }

  private async transferDueHosts(): Promise<void> {
    const keys = await this.redisService.keys(this.markerKey('*'));

    await Promise.all(
      keys.map(async (key) => {
        const roomCode = key.slice(this.markerKey('').length);
        await this.transferDueHostForRoom(roomCode);
      })
    );
  }

  private scheduleLocalTimer(marker: HostTransferMarker): void {
    this.clearLocalTimer(marker.roomCode);

    const delayMs = Math.max(0, marker.dueAt - Date.now());
    const timer = setTimeout(() => {
      this.timers.delete(marker.roomCode);
      void this.transferWithLock(marker);
    }, delayMs);

    this.timers.set(marker.roomCode, timer);
  }

  private clearLocalTimer(roomCode: string): void {
    const timer = this.timers.get(roomCode);

    if (!timer) {
      return;
    }

    clearTimeout(timer);
    this.timers.delete(roomCode);
  }

  private async transferWithLock(marker: HostTransferMarker): Promise<void> {
    const hasLock = await this.redisService.setIfNotExists(
      this.lockKey(marker.roomCode),
      marker.hostPlayerId,
      HOST_TRANSFER_LOCK_TTL_MS
    );

    if (!hasLock) {
      return;
    }

    try {
      const result = await this.roomsService.transferHostIfDue(marker.roomCode, marker.hostPlayerId, marker.dueAt);

      if (!result) {
        await this.cancel(marker.roomCode);
        return;
      }

      if ('pending' in result) {
        return;
      }

      await this.cancel(marker.roomCode);
      await this.notifyListeners(result);
      this.logger.log(`Host transferred in room ${result.roomCode}`);
    } finally {
      await this.redisService.del(this.lockKey(marker.roomCode));
    }
  }

  private async notifyListeners(result: HostTransferResult): Promise<void> {
    await Promise.all(Array.from(this.listeners, (listener) => listener(result)));
  }

  private async loadMarker(roomCode: string): Promise<HostTransferMarker | null> {
    const rawMarker = await this.redisService.get(this.markerKey(roomCode));

    if (!rawMarker) {
      return null;
    }

    try {
      const marker = JSON.parse(rawMarker) as Partial<HostTransferMarker>;

      if (!marker.roomCode || !marker.hostPlayerId || typeof marker.dueAt !== 'number') {
        return null;
      }

      return {
        roomCode: marker.roomCode,
        hostPlayerId: marker.hostPlayerId,
        dueAt: marker.dueAt
      };
    } catch {
      return null;
    }
  }

  private markerKey(roomCode: string): string {
    return `host-transfer:room:${roomCode}`;
  }

  private lockKey(roomCode: string): string {
    return `host-transfer-lock:room:${roomCode}`;
  }
}
