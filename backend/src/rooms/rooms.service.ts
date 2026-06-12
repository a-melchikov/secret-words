import { HttpStatus, Injectable } from '@nestjs/common';
import { GameEventType, Prisma, RoomStatus, type Player, type Room } from '@prisma/client';
import { randomInt } from 'node:crypto';
import { ApiError } from '../common/errors/api-error';
import { SecretsService } from '../common/security/secrets.service';
import { PlayerSessionService } from '../players/player-session.service';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateRoomDto } from './dto/create-room.dto';
import type { JoinRoomDto } from './dto/join-room.dto';
import type { ReconnectRoomDto } from './dto/reconnect-room.dto';
import type {
  PlayerSummary,
  PublicRoomResponse,
  RoomSessionResponse,
  RoomStateResponse,
  RoomSummary
} from './rooms.types';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_CODE_LENGTH = 6;
const MAX_ROOM_CODE_ATTEMPTS = 20;

@Injectable()
export class RoomsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly playerSessionService: PlayerSessionService,
    private readonly secretsService: SecretsService
  ) {}

  async createRoom(dto: CreateRoomDto): Promise<RoomSessionResponse> {
    const password = this.cleanPassword(dto.password);
    const displayName = this.cleanDisplayName(dto.hostName);
    const passwordHash = await this.secretsService.hashPassword(password);
    const session = this.playerSessionService.createSession();

    for (let attempt = 0; attempt < MAX_ROOM_CODE_ATTEMPTS; attempt += 1) {
      const code = this.createRoomCode();

      try {
        const result = await this.prisma.$transaction(async (tx) => {
          const room = await tx.room.create({
            data: {
              code,
              passwordHash
            }
          });

          const player = await tx.player.create({
            data: {
              roomId: room.id,
              displayName,
              color: dto.hostColor,
              isOnline: true,
              sessionTokenHash: session.sessionTokenHash
            }
          });

          const updatedRoom = await tx.room.update({
            where: { id: room.id },
            data: {
              hostPlayerId: player.id,
              lastActivityAt: new Date()
            }
          });

          await tx.gameEvent.create({
            data: {
              roomId: room.id,
              playerId: player.id,
              type: GameEventType.ROOM_CREATED,
              payload: {
                hostPlayerId: player.id
              }
            }
          });

          return { room: updatedRoom, player };
        });

        return this.toSessionResponse(result.room, result.player, session.sessionToken);
      } catch (error) {
        if (this.isUniqueConstraintError(error, ['code'])) {
          continue;
        }

        throw error;
      }
    }

    throw new ApiError(HttpStatus.INTERNAL_SERVER_ERROR, 'VALIDATION_ERROR', 'Не удалось создать код комнаты');
  }

  async getPublicRoom(code: string): Promise<PublicRoomResponse> {
    const room = await this.prisma.room.findUnique({
      where: { code: this.cleanRoomCode(code) },
      include: {
        _count: {
          select: { players: true }
        }
      }
    });

    if (!room) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'ROOM_NOT_FOUND', 'Комната не найдена');
    }

    return {
      code: room.code,
      status: room.status,
      requiresPassword: true,
      playersCount: room._count.players
    };
  }

  async joinRoom(code: string, dto: JoinRoomDto): Promise<RoomSessionResponse> {
    const roomCode = this.cleanRoomCode(code);
    const password = this.cleanPassword(dto.password);
    const displayName = this.cleanDisplayName(dto.displayName);
    const room = await this.prisma.room.findUnique({
      where: { code: roomCode }
    });

    if (!room) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'ROOM_NOT_FOUND', 'Комната не найдена');
    }

    if (room.status !== RoomStatus.LOBBY) {
      throw new ApiError(HttpStatus.CONFLICT, 'ROOM_NOT_IN_LOBBY', 'Комната уже не в лобби');
    }

    const passwordMatches = await this.secretsService.verifyPassword(password, room.passwordHash);

    if (!passwordMatches) {
      throw new ApiError(HttpStatus.UNAUTHORIZED, 'ROOM_PASSWORD_INVALID', 'Неверный пароль комнаты');
    }

    await this.assertDisplayNameAvailable(room.id, displayName);

    const session = this.playerSessionService.createSession();

    try {
      const player = await this.prisma.$transaction(async (tx) => {
        const createdPlayer = await tx.player.create({
          data: {
            roomId: room.id,
            displayName,
            color: dto.color,
            isOnline: true,
            sessionTokenHash: session.sessionTokenHash
          }
        });

        await tx.room.update({
          where: { id: room.id },
          data: {
            lastActivityAt: new Date()
          }
        });

        await tx.gameEvent.create({
          data: {
            roomId: room.id,
            playerId: createdPlayer.id,
            type: GameEventType.PLAYER_JOINED,
            payload: {
              displayName: createdPlayer.displayName
            }
          }
        });

        return createdPlayer;
      });

      return this.toSessionResponse(room, player, session.sessionToken);
    } catch (error) {
      if (this.isUniqueConstraintError(error, ['roomId', 'displayName'])) {
        throw new ApiError(HttpStatus.CONFLICT, 'PLAYER_NAME_TAKEN', 'Имя уже занято в этой комнате');
      }

      throw error;
    }
  }

  async reconnect(code: string, dto: ReconnectRoomDto): Promise<{ ok: true; roomState: RoomStateResponse }> {
    const { room, player } = await this.playerSessionService.authenticate(
      this.cleanRoomCode(code),
      dto.playerId,
      dto.sessionToken
    );

    await this.prisma.$transaction([
      this.prisma.player.update({
        where: { id: player.id },
        data: {
          isOnline: true,
          disconnectedAt: null
        }
      }),
      this.prisma.room.update({
        where: { id: room.id },
        data: {
          lastActivityAt: new Date()
        }
      }),
      this.prisma.gameEvent.create({
        data: {
          roomId: room.id,
          playerId: player.id,
          type: GameEventType.PLAYER_RECONNECTED,
          payload: {}
        }
      })
    ]);

    return {
      ok: true,
      roomState: await this.buildRoomState(room.code, player.id)
    };
  }

  async leaveLobby(
    code: string,
    sessionToken: string | undefined,
    playerId: string | undefined
  ): Promise<{ ok: true }> {
    const session = await this.authenticateFromHeaders(code, sessionToken, playerId);

    await this.prisma.$transaction(async (tx) => {
      const room = await tx.room.findUnique({
        where: { id: session.room.id },
        include: {
          players: {
            orderBy: { createdAt: 'asc' }
          }
        }
      });

      if (!room) {
        throw new ApiError(HttpStatus.NOT_FOUND, 'ROOM_NOT_FOUND', 'Комната не найдена');
      }

      if (room.status !== RoomStatus.LOBBY) {
        throw new ApiError(HttpStatus.CONFLICT, 'ROOM_NOT_IN_LOBBY', 'Выйти из лобби можно только до старта игры');
      }

      const nextHost = room.players.find((candidate) => candidate.id !== session.player.id) ?? null;

      await tx.player.delete({
        where: { id: session.player.id }
      });

      await tx.room.update({
        where: { id: room.id },
        data: {
          hostPlayerId: nextHost?.id ?? null,
          status: nextHost ? RoomStatus.LOBBY : RoomStatus.ABANDONED,
          lastActivityAt: new Date()
        }
      });

      await tx.gameEvent.create({
        data: {
          roomId: room.id,
          type: GameEventType.PLAYER_DISCONNECTED,
          payload: {
            playerId: session.player.id,
            reason: 'leave-lobby'
          }
        }
      });
    });

    return { ok: true };
  }

  async getMe(code: string, sessionToken: string | undefined, playerId: string | undefined): Promise<RoomStateResponse> {
    const session = await this.authenticateFromHeaders(code, sessionToken, playerId);
    return this.buildRoomState(session.room.code, session.player.id);
  }

  private async authenticateFromHeaders(code: string, sessionToken: string | undefined, playerId: string | undefined) {
    if (!sessionToken || !playerId) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'PLAYER_NOT_FOUND', 'Игрок не найден');
    }

    return this.playerSessionService.authenticate(this.cleanRoomCode(code), playerId, sessionToken);
  }

  private async buildRoomState(code: string, currentPlayerId: string): Promise<RoomStateResponse> {
    const room = await this.prisma.room.findUnique({
      where: { code: this.cleanRoomCode(code) },
      include: {
        players: {
          orderBy: { createdAt: 'asc' }
        }
      }
    });

    if (!room) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'ROOM_NOT_FOUND', 'Комната не найдена');
    }

    const player = room.players.find((item) => item.id === currentPlayerId);

    if (!player) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'PLAYER_NOT_FOUND', 'Игрок не найден');
    }

    return {
      room: this.toRoomSummary(room),
      me: this.toPlayerSummary(player, room),
      players: room.players.map((item) => this.toPlayerSummary(item, room))
    };
  }

  private async assertDisplayNameAvailable(roomId: string, displayName: string): Promise<void> {
    const existingPlayer = await this.prisma.player.findFirst({
      where: {
        roomId,
        displayName
      },
      select: { id: true }
    });

    if (existingPlayer) {
      throw new ApiError(HttpStatus.CONFLICT, 'PLAYER_NAME_TAKEN', 'Имя уже занято в этой комнате');
    }
  }

  private toSessionResponse(room: Room, player: Player, sessionToken: string): RoomSessionResponse {
    return {
      room: this.toRoomSummary(room),
      player: this.toPlayerSummary(player, room),
      sessionToken
    };
  }

  private toRoomSummary(room: Room): RoomSummary {
    return {
      id: room.id,
      code: room.code,
      status: room.status
    };
  }

  private toPlayerSummary(player: Player, room: Room): PlayerSummary {
    return {
      id: player.id,
      displayName: player.displayName,
      color: player.color,
      role: player.role,
      team: player.team,
      isReady: player.isReady,
      isOnline: player.isOnline,
      isHost: room.hostPlayerId === player.id
    };
  }

  private cleanDisplayName(displayName: string): string {
    const normalizedDisplayName = displayName.trim().replace(/\s+/g, ' ');

    if (normalizedDisplayName.length < 2 || normalizedDisplayName.length > 32) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Имя должно быть от 2 до 32 символов');
    }

    return normalizedDisplayName;
  }

  private cleanPassword(password: string): string {
    if (!password || password.trim().length < 3) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'ROOM_PASSWORD_REQUIRED', 'Пароль комнаты обязателен');
    }

    return password;
  }

  private cleanRoomCode(code: string): string {
    return code.trim().toUpperCase();
  }

  private createRoomCode(): string {
    return Array.from({ length: ROOM_CODE_LENGTH }, () => {
      const index = randomInt(0, ROOM_CODE_ALPHABET.length);
      return ROOM_CODE_ALPHABET[index];
    }).join('');
  }

  private isUniqueConstraintError(error: unknown, fields: string[]): boolean {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
      return false;
    }

    const target = error.meta?.target;

    if (!Array.isArray(target) || !target.every((field): field is string => typeof field === 'string')) {
      return false;
    }

    return target.length === fields.length && fields.every((field, index) => target[index] === field);
  }
}
