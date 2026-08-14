import { Controller, Get, Headers, Param, Query } from '@nestjs/common';
import { ChatService } from './chat.service';

@Controller('rooms')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Get(':code/chat')
  getRoomChat(
    @Param('code') code: string,
    @Headers('authorization') authorization: string | undefined,
    @Headers('x-player-id') playerId: string | undefined,
    @Query('limit') limit: string | undefined
  ) {
    return this.chatService.getRecentMessages({
      roomCode: code,
      playerId,
      sessionToken: this.getBearerToken(authorization),
      limit: limit ? Number(limit) : undefined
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
