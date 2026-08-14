import { HttpStatus, Injectable } from '@nestjs/common';
import { ChatChannel, GameEventType, PlayerRole, RoomStatus, Team, type Player, type Room } from '@prisma/client';
import { ApiError } from '../common/errors/api-error';
import { PlayerSessionService } from '../players/player-session.service';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import type { ChatMessageResponse, SendChatMessageInput } from './chat.types';

const MAX_CHAT_TEXT_LENGTH = 1000;
const CHAT_RATE_LIMIT_MAX = 20;
const CHAT_RATE_LIMIT_WINDOW_SECONDS = 10;

@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly playerSessionService: PlayerSessionService,
    private readonly redisService: RedisService
  ) {}

  async sendMessage(roomCode: string, playerId: string, input: SendChatMessageInput): Promise<ChatMessageResponse> {
    const room = await this.prisma.room.findUnique({
      where: { code: roomCode.trim().toUpperCase() },
      include: {
        players: true
      }
    });

    if (!room) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'ROOM_NOT_FOUND', 'Комната не найдена');
    }

    const player = room.players.find((item) => item.id === playerId);

    if (!player) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'PLAYER_NOT_FOUND', 'Игрок не найден');
    }

    await this.assertChatRateLimit(room.code, player.id);

    const text = this.cleanText(input.text);
    const team = this.validateScope(room, player, input);

    const message = await this.prisma.$transaction(async (tx) => {
      const createdMessage = await tx.chatMessage.create({
        data: {
          roomId: room.id,
          gameId: room.currentGameId,
          playerId: player.id,
          scope: input.scope,
          team,
          text
        },
        include: {
          player: true
        }
      });

      await tx.gameEvent.create({
        data: {
          roomId: room.id,
          gameId: room.currentGameId,
          playerId: player.id,
          type: GameEventType.CHAT_MESSAGE_SENT,
          payload: {
            scope: input.scope,
            team,
            text
          }
        }
      });

      return createdMessage;
    });

    return {
      id: message.id,
      scope: message.scope,
      team: message.team,
      playerTeam: message.player.team,
      playerId: message.playerId,
      displayName: message.player.displayName,
      text: message.text,
      createdAt: message.createdAt.toISOString()
    };
  }

  async getTeamRecipientPlayerIds(roomCode: string, team: Team): Promise<Set<string>> {
    const players = await this.prisma.player.findMany({
      where: {
        room: {
          code: roomCode.trim().toUpperCase()
        },
        team,
        role: {
          in: [PlayerRole.PLAYER, PlayerRole.SPYMASTER]
        }
      },
      select: {
        id: true
      }
    });

    return new Set(players.map((player) => player.id));
  }

  async getRecentMessages(input: {
    roomCode: string | undefined;
    playerId: string | undefined;
    sessionToken: string | undefined;
    limit?: number;
  }): Promise<ChatMessageResponse[]> {
    if (!input.roomCode || !input.playerId || !input.sessionToken) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'PLAYER_NOT_FOUND', 'Игрок не найден');
    }

    const session = await this.playerSessionService.authenticate(input.roomCode, input.playerId, input.sessionToken);
    const limit = this.normalizeLimit(input.limit);
    const accessibleChannels: Array<{ scope: ChatChannel; team?: Team }> = [
      {
        scope: ChatChannel.GLOBAL
      }
    ];

    if (session.player.role !== PlayerRole.SPECTATOR && session.player.team) {
      accessibleChannels.push({
        scope: ChatChannel.TEAM,
        team: session.player.team
      });
    }

    const messages = await this.prisma.chatMessage.findMany({
      where: {
        roomId: session.room.id,
        gameId: session.room.currentGameId,
        OR: accessibleChannels
      },
      include: {
        player: true
      },
      orderBy: {
        createdAt: 'desc'
      },
      take: limit
    });

    return messages.reverse().map((message) => ({
      id: message.id,
      scope: message.scope,
      team: message.team,
      playerTeam: message.player.team,
      playerId: message.playerId,
      displayName: message.player.displayName,
      text: message.text,
      createdAt: message.createdAt.toISOString()
    }));
  }

  private cleanText(text: string): string {
    const normalizedText = text.trim();

    if (normalizedText.length === 0) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Сообщение не должно быть пустым', {
        field: 'text'
      });
    }

    if (normalizedText.length > MAX_CHAT_TEXT_LENGTH) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Сообщение слишком длинное', {
        field: 'text',
        maxLength: MAX_CHAT_TEXT_LENGTH
      });
    }

    return normalizedText;
  }

  private async assertChatRateLimit(roomCode: string, playerId: string): Promise<void> {
    const key = `rate:chat:${roomCode}:${playerId}`;
    const count = await this.redisService.incrementWithTtl(key, CHAT_RATE_LIMIT_WINDOW_SECONDS);

    if (count > CHAT_RATE_LIMIT_MAX) {
      throw new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'RATE_LIMITED', 'Слишком много сообщений подряд', {
        retryAfterSeconds: CHAT_RATE_LIMIT_WINDOW_SECONDS
      });
    }
  }

  private normalizeLimit(limit: number | undefined): number {
    if (!limit || !Number.isFinite(limit)) {
      return 100;
    }

    return Math.min(Math.max(Math.trunc(limit), 1), 200);
  }

  private validateScope(room: Room, player: Player, input: SendChatMessageInput): Team | null {
    if (input.scope === ChatChannel.GLOBAL) {
      return null;
    }

    if (input.scope !== ChatChannel.TEAM) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Неизвестный чат', { field: 'scope' });
    }

    if (!input.team) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Выберите командный чат', { field: 'team' });
    }

    if (player.role === PlayerRole.SPECTATOR || player.team !== input.team) {
      throw new ApiError(HttpStatus.FORBIDDEN, 'CHAT_FORBIDDEN', 'Командный чат доступен только своей команде');
    }

    if (room.status === RoomStatus.IN_PROGRESS && player.role === PlayerRole.SPYMASTER) {
      throw new ApiError(
        HttpStatus.FORBIDDEN,
        'CHAT_FORBIDDEN',
        'Капитан не может писать в командный чат во время игры'
      );
    }

    return input.team;
  }
}
