import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { GameService, type TimedTurnEndResult } from '../game/game.service';
import { RedisService } from '../redis/redis.service';
import type { RoomStateResponse } from '../rooms/rooms.types';

const REVEAL_TIMER_LOCK_TTL_MS = 10 * 1000;
const REVEAL_TIMER_SCAN_INTERVAL_MS = 5 * 1000;

interface RevealTimerMarker {
  roomCode: string;
  turnId: string;
  dueAt: number;
}

type RevealTimerListener = (result: TimedTurnEndResult) => void | Promise<void>;

@Injectable()
export class RevealTimerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RevealTimerService.name);
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly listeners = new Set<RevealTimerListener>();
  private scanTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly gameService: GameService,
    private readonly redisService: RedisService
  ) {}

  onModuleInit(): void {
    this.scanTimer = setInterval(() => {
      void this.expireDueTurns();
    }, REVEAL_TIMER_SCAN_INTERVAL_MS);
  }

  onModuleDestroy(): void {
    if (this.scanTimer) {
      clearInterval(this.scanTimer);
    }

    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
  }

  registerListener(listener: RevealTimerListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async scheduleFromState(state: RoomStateResponse): Promise<void> {
    const turn = state.game?.currentTurn;

    if (!turn?.revealDeadlineAt) {
      return;
    }

    await this.schedule(state.room.code, turn.id, new Date(turn.revealDeadlineAt));
  }

  async schedule(roomCode: string, turnId: string, deadlineAt: Date): Promise<void> {
    const marker: RevealTimerMarker = {
      roomCode,
      turnId,
      dueAt: deadlineAt.getTime()
    };

    await this.redisService.set(this.markerKey(turnId), JSON.stringify(marker));
    this.scheduleLocalTimer(marker);
  }

  private async expireDueTurns(): Promise<void> {
    const keys = await this.redisService.keys(this.markerKey('*'));

    await Promise.all(keys.map((key) => this.expireMarkerKey(key)));
  }

  private scheduleLocalTimer(marker: RevealTimerMarker): void {
    this.clearLocalTimer(marker.turnId);

    const delayMs = Math.max(0, marker.dueAt - Date.now());
    const timer = setTimeout(() => {
      this.timers.delete(marker.turnId);
      void this.expireWithLock(marker);
    }, delayMs);

    this.timers.set(marker.turnId, timer);
  }

  private clearLocalTimer(turnId: string): void {
    const timer = this.timers.get(turnId);

    if (!timer) {
      return;
    }

    clearTimeout(timer);
    this.timers.delete(turnId);
  }

  private async expireMarkerKey(key: string): Promise<void> {
    const marker = await this.loadMarkerByKey(key);

    if (!marker) {
      await this.redisService.del(key);
      return;
    }

    if (marker.dueAt > Date.now()) {
      this.scheduleLocalTimer(marker);
      return;
    }

    await this.expireWithLock(marker);
  }

  private async expireWithLock(marker: RevealTimerMarker): Promise<void> {
    const hasLock = await this.redisService.setIfNotExists(
      this.lockKey(marker.turnId),
      marker.roomCode,
      REVEAL_TIMER_LOCK_TTL_MS
    );

    if (!hasLock) {
      return;
    }

    try {
      const result = await this.gameService.expireTurnIfDue(marker.roomCode, marker.turnId, marker.dueAt).catch((error) => {
        this.logger.warn(`Failed to expire reveal timer for room ${marker.roomCode}: ${String(error)}`);
        return null;
      });

      await this.redisService.del(this.markerKey(marker.turnId));
      this.clearLocalTimer(marker.turnId);

      if (!result) {
        return;
      }

      await this.notifyListeners(result);
      this.logger.log(`Reveal timer expired in room ${result.roomCode}`);
    } finally {
      await this.redisService.del(this.lockKey(marker.turnId));
    }
  }

  private async notifyListeners(result: TimedTurnEndResult): Promise<void> {
    await Promise.all(Array.from(this.listeners, (listener) => listener(result)));
  }

  private async loadMarkerByKey(key: string): Promise<RevealTimerMarker | null> {
    const rawMarker = await this.redisService.get(key);

    if (!rawMarker) {
      return null;
    }

    try {
      const marker = JSON.parse(rawMarker) as Partial<RevealTimerMarker>;

      if (!marker.roomCode || !marker.turnId || typeof marker.dueAt !== 'number') {
        return null;
      }

      return {
        roomCode: marker.roomCode,
        turnId: marker.turnId,
        dueAt: marker.dueAt
      };
    } catch {
      return null;
    }
  }

  private markerKey(turnId: string): string {
    return `reveal-timer:turn:${turnId}`;
  }

  private lockKey(turnId: string): string {
    return `reveal-timer-lock:turn:${turnId}`;
  }
}
