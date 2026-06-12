import { Controller, Get, Headers, Param } from '@nestjs/common';
import { HistoryService } from './history.service';

@Controller('games')
export class HistoryController {
  constructor(private readonly historyService: HistoryService) {}

  @Get(':gameId/history')
  getGameHistory(
    @Param('gameId') gameId: string,
    @Headers('authorization') authorization: string | undefined,
    @Headers('x-room-code') roomCode: string | undefined,
    @Headers('x-player-id') playerId: string | undefined
  ) {
    return this.historyService.getGameHistory({
      gameId,
      roomCode,
      playerId,
      sessionToken: this.getBearerToken(authorization)
    });
  }

  private getBearerToken(authorization: string | undefined): string | undefined {
    const [scheme, token] = authorization?.split(' ') ?? [];

    if (scheme?.toLowerCase() !== 'bearer') {
      return undefined;
    }

    return token;
  }
}
