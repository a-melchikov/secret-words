import { HttpStatus, Injectable } from '@nestjs/common';
import {
  DictionaryCategory,
  DictionaryDifficulty,
  GameEventType,
  GameStatus,
  PlayerRole,
  Prisma,
  RoomStatus,
  Team,
  TurnPhase,
  type Player,
  type Room
} from '@prisma/client';
import { randomInt } from 'node:crypto';
import { ApiError } from '../common/errors/api-error';
import { SecretsService } from '../common/security/secrets.service';
import { GameStateService } from '../game/game-state.service';
import { PlayerSessionService } from '../players/player-session.service';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import type { CreateRoomDto } from './dto/create-room.dto';
import type { JoinRoomDto } from './dto/join-room.dto';
import type { ReconnectRoomDto } from './dto/reconnect-room.dto';
import type {
  PlayerSummary,
  PublicRoomListItem,
  PublicRoomResponse,
  RoomSessionResponse,
  RoomStateResponse,
  RoomSummary
} from './rooms.types';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_CODE_LENGTH = 6;
const MAX_ROOM_CODE_ATTEMPTS = 20;
const CREATE_ROOM_RATE_LIMIT_MAX = 10;
const CREATE_ROOM_RATE_LIMIT_WINDOW_SECONDS = 60;
const DEFAULT_DIFFICULTY = DictionaryDifficulty.MEDIUM;
const ALLOWED_REVEAL_TIME_LIMIT_SECONDS = [15, 30, 45, 60, 90, 120] as const;

export interface UpdateRoomSettingsInput {
  wordCategory?: DictionaryCategory | null;
  difficulty?: DictionaryDifficulty;
  revealTimeLimitSeconds?: number | null;
}

export interface PresenceUpdateResult {
  roomCode: string;
  playerId: string;
  isHost: boolean;
  changed: boolean;
}

export interface HostTransferResult {
  roomCode: string;
  oldHostPlayerId: string;
  newHostPlayerId: string;
}

export interface HostTransferPendingResult {
  roomCode: string;
  pending: true;
}

@Injectable()
export class RoomsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly playerSessionService: PlayerSessionService,
    private readonly secretsService: SecretsService,
    private readonly gameStateService: GameStateService,
    private readonly redisService: RedisService
  ) {}

  async createRoom(dto: CreateRoomDto, clientId = 'unknown'): Promise<RoomSessionResponse> {
    await this.assertCreateRoomRateLimit(clientId);

    const roomSettings = this.cleanRoomSettings(dto);
    const isPublic = dto.isPublic === true;
    const password = isPublic ? null : this.cleanRequiredPassword(dto.password);
    const displayName = this.cleanDisplayName(dto.hostName);
    const passwordHash = password ? await this.secretsService.hashPassword(password) : null;
    const session = this.playerSessionService.createSession();

    for (let attempt = 0; attempt < MAX_ROOM_CODE_ATTEMPTS; attempt += 1) {
      const code = this.createRoomCode();

      try {
        const result = await this.prisma.$transaction(async (tx) => {
          const room = await tx.room.create({
            data: {
              code,
              passwordHash,
              isPublic,
              wordCategory: roomSettings.wordCategory,
              difficulty: roomSettings.difficulty,
              revealTimeLimitSeconds: roomSettings.revealTimeLimitSeconds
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
      isPublic: room.isPublic,
      requiresPassword: Boolean(room.passwordHash),
      wordCategory: room.wordCategory,
      difficulty: room.difficulty,
      revealTimeLimitSeconds: room.revealTimeLimitSeconds,
      playersCount: room._count.players
    };
  }

  async listPublicRooms(): Promise<PublicRoomListItem[]> {
    const rooms = await this.prisma.room.findMany({
      where: {
        isPublic: true,
        status: {
          in: [RoomStatus.LOBBY, RoomStatus.IN_PROGRESS]
        }
      },
      include: {
        _count: {
          select: { players: true }
        }
      },
      orderBy: [{ lastActivityAt: 'desc' }, { createdAt: 'desc' }],
      take: 50
    });

    return rooms.map((room) => ({
      code: room.code,
      status: room.status,
      isPublic: room.isPublic,
      requiresPassword: Boolean(room.passwordHash),
      wordCategory: room.wordCategory,
      difficulty: room.difficulty,
      revealTimeLimitSeconds: room.revealTimeLimitSeconds,
      playersCount: room._count.players,
      createdAt: room.createdAt.toISOString(),
      lastActivityAt: room.lastActivityAt.toISOString()
    }));
  }

  async joinRoom(code: string, dto: JoinRoomDto): Promise<RoomSessionResponse> {
    const roomCode = this.cleanRoomCode(code);
    const password = this.cleanOptionalPassword(dto.password);
    const displayName = this.cleanDisplayName(dto.displayName);
    const room = await this.prisma.room.findUnique({
      where: { code: roomCode }
    });

    if (!room) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'ROOM_NOT_FOUND', 'Комната не найдена');
    }

    if (room.status !== RoomStatus.LOBBY && room.status !== RoomStatus.IN_PROGRESS) {
      throw new ApiError(HttpStatus.CONFLICT, 'ROOM_NOT_IN_LOBBY', 'Комната уже завершена');
    }

    if (room.passwordHash) {
      if (!password) {
        throw new ApiError(HttpStatus.BAD_REQUEST, 'ROOM_PASSWORD_REQUIRED', 'Пароль комнаты обязателен');
      }

      const passwordMatches = await this.secretsService.verifyPassword(password, room.passwordHash);

      if (!passwordMatches) {
        throw new ApiError(HttpStatus.UNAUTHORIZED, 'ROOM_PASSWORD_INVALID', 'Неверный пароль комнаты');
      }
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
            gameId: room.currentGameId,
            playerId: createdPlayer.id,
            type: GameEventType.PLAYER_JOINED,
            payload: {
              displayName: createdPlayer.displayName,
              joinedDuringGame: room.status === RoomStatus.IN_PROGRESS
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
      roomState: await this.buildRoomStateForPlayer(room.code, player.id)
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
    return this.buildRoomStateForPlayer(session.room.code, session.player.id);
  }

  async buildRoomStateForPlayer(code: string, currentPlayerId: string): Promise<RoomStateResponse> {
    return this.gameStateService.buildRoomStateForPlayer(code, currentPlayerId);
  }

  async updateSettings(
    roomCode: string,
    hostPlayerId: string,
    input: UpdateRoomSettingsInput
  ): Promise<RoomStateResponse> {
    const { room } = await this.assertHostInLobby(roomCode, hostPlayerId);
    const settings = this.cleanRoomSettings({
      wordCategory: input.wordCategory === undefined ? room.wordCategory : input.wordCategory,
      difficulty: input.difficulty ?? room.difficulty,
      revealTimeLimitSeconds:
        input.revealTimeLimitSeconds === undefined ? room.revealTimeLimitSeconds : input.revealTimeLimitSeconds
    });

    await this.prisma.room.update({
      where: { id: room.id },
      data: {
        wordCategory: settings.wordCategory,
        difficulty: settings.difficulty,
        revealTimeLimitSeconds: settings.revealTimeLimitSeconds,
        lastActivityAt: new Date()
      }
    });

    return this.buildRoomStateForPlayer(room.code, hostPlayerId);
  }

  async markPlayerOnline(roomCode: string, playerId: string): Promise<PresenceUpdateResult> {
    const { room, player } = await this.assertPlayerInRoom(roomCode, playerId);

    if (!player.isOnline) {
      await this.prisma.$transaction([
        this.prisma.player.update({
          where: { id: playerId },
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
            playerId,
            type: GameEventType.PLAYER_RECONNECTED,
            payload: {}
          }
        })
      ]);

      return {
        roomCode: room.code,
        playerId,
        isHost: room.hostPlayerId === playerId,
        changed: true
      };
    }

    return {
      roomCode: room.code,
      playerId,
      isHost: room.hostPlayerId === playerId,
      changed: false
    };
  }

  async markPlayerOffline(roomCode: string, playerId: string): Promise<PresenceUpdateResult> {
    const { room, player } = await this.assertPlayerInRoom(roomCode, playerId);

    if (player.isOnline) {
      await this.prisma.$transaction([
        this.prisma.player.update({
          where: { id: playerId },
          data: {
            isOnline: false,
            disconnectedAt: new Date()
          }
        }),
        this.prisma.gameEvent.create({
          data: {
            roomId: room.id,
            playerId,
            type: GameEventType.PLAYER_DISCONNECTED,
            payload: {
              reason: 'socket-disconnect'
            }
          }
        })
      ]);

      return {
        roomCode: room.code,
        playerId,
        isHost: room.hostPlayerId === playerId,
        changed: true
      };
    }

    return {
      roomCode: room.code,
      playerId,
      isHost: room.hostPlayerId === playerId,
      changed: false
    };
  }

  async setReady(roomCode: string, playerId: string, ready: boolean): Promise<RoomStateResponse> {
    const { room } = await this.assertLobbyPlayer(roomCode, playerId);

    await this.prisma.$transaction([
      this.prisma.player.update({
        where: { id: playerId },
        data: { isReady: ready }
      }),
      this.prisma.room.update({
        where: { id: room.id },
        data: { lastActivityAt: new Date() }
      }),
      this.prisma.gameEvent.create({
        data: {
          roomId: room.id,
          playerId,
          type: GameEventType.PLAYER_READY_CHANGED,
          payload: { ready }
        }
      })
    ]);

    return this.buildRoomStateForPlayer(room.code, playerId);
  }

  async changeTeam(roomCode: string, playerId: string, team: Team | null): Promise<RoomStateResponse> {
    const { room, player } = await this.assertPlayerInRoom(roomCode, playerId);

    if (room.status === RoomStatus.IN_PROGRESS) {
      return this.changeTeamDuringGame(room, player, team);
    }

    if (room.status !== RoomStatus.LOBBY) {
      throw new ApiError(HttpStatus.CONFLICT, 'ROOM_NOT_IN_LOBBY', 'Сейчас нельзя менять команду');
    }

    const nextRole =
      team === null
        ? PlayerRole.SPECTATOR
        : player.role === PlayerRole.SPYMASTER && player.team === team
          ? PlayerRole.SPYMASTER
          : PlayerRole.PLAYER;

    await this.prisma.$transaction([
      this.prisma.player.update({
        where: { id: player.id },
        data: {
          team,
          role: nextRole,
          isReady: false
        }
      }),
      this.prisma.room.update({
        where: { id: room.id },
        data: { lastActivityAt: new Date() }
      }),
      this.prisma.gameEvent.create({
        data: {
          roomId: room.id,
          playerId,
          type: GameEventType.TEAM_CHANGED,
          payload: { team }
        }
      })
    ]);

    return this.buildRoomStateForPlayer(room.code, playerId);
  }

  private async changeTeamDuringGame(room: Room, player: Player, team: Team | null): Promise<RoomStateResponse> {
    if (team === null) {
      throw new ApiError(HttpStatus.CONFLICT, 'ROOM_NOT_IN_LOBBY', 'Во время игры можно выбрать только команду');
    }

    if (player.role !== PlayerRole.PLAYER || player.team !== null) {
      throw new ApiError(HttpStatus.CONFLICT, 'ROOM_NOT_IN_LOBBY', 'Во время игры нельзя менять команду повторно');
    }

    if (!room.currentGameId) {
      throw new ApiError(HttpStatus.CONFLICT, 'GAME_NOT_STARTED', 'Партия не найдена');
    }

    const game = await this.prisma.game.findUnique({
      where: { id: room.currentGameId },
      select: {
        id: true,
        status: true,
        startedAt: true
      }
    });

    if (!game || game.status !== GameStatus.IN_PROGRESS) {
      throw new ApiError(HttpStatus.CONFLICT, 'GAME_NOT_STARTED', 'Партия не активна');
    }

    if (player.createdAt < game.startedAt) {
      throw new ApiError(HttpStatus.CONFLICT, 'ROOM_NOT_IN_LOBBY', 'Выбор команды во время игры доступен только новым игрокам');
    }

    await this.prisma.$transaction([
      this.prisma.player.update({
        where: { id: player.id },
        data: {
          team,
          role: PlayerRole.PLAYER,
          isReady: false
        }
      }),
      this.prisma.room.update({
        where: { id: room.id },
        data: { lastActivityAt: new Date() }
      }),
      this.prisma.gameEvent.create({
        data: {
          roomId: room.id,
          gameId: game.id,
          playerId: player.id,
          type: GameEventType.TEAM_CHANGED,
          payload: {
            team,
            joinedDuringGame: true
          }
        }
      })
    ]);

    return this.buildRoomStateForPlayer(room.code, player.id);
  }

  async becomeSpymaster(roomCode: string, playerId: string, team: Team): Promise<RoomStateResponse> {
    const { room } = await this.assertLobbyPlayer(roomCode, playerId);
    await this.assertNoSpymasterInTeam(room.id, team, playerId);

    await this.prisma.$transaction([
      this.prisma.player.update({
        where: { id: playerId },
        data: {
          team,
          role: PlayerRole.SPYMASTER,
          isReady: false
        }
      }),
      this.prisma.room.update({
        where: { id: room.id },
        data: { lastActivityAt: new Date() }
      }),
      this.prisma.gameEvent.create({
        data: {
          roomId: room.id,
          playerId,
          type: GameEventType.SPYMASTER_SELECTED,
          payload: { team, selectedBy: playerId }
        }
      })
    ]);

    return this.buildRoomStateForPlayer(room.code, playerId);
  }

  async setSpymaster(
    roomCode: string,
    hostPlayerId: string,
    targetPlayerId: string,
    team: Team
  ): Promise<RoomStateResponse> {
    const { room } = await this.assertPlayerInRoom(roomCode, hostPlayerId);

    if (room.hostPlayerId !== hostPlayerId) {
      throw new ApiError(HttpStatus.FORBIDDEN, 'NOT_HOST', 'Действие доступно только host');
    }

    const targetPlayer = await this.prisma.player.findFirst({
      where: {
        id: targetPlayerId,
        roomId: room.id
      }
    });

    if (!targetPlayer) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'PLAYER_NOT_FOUND', 'Игрок не найден');
    }

    if (targetPlayer.team !== team) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Игрок должен быть в выбранной команде');
    }

    if (room.status === RoomStatus.LOBBY) {
      await this.setSpymasterInTransaction(room, hostPlayerId, targetPlayer, team, { updateCurrentTurn: false });
      return this.buildRoomStateForPlayer(room.code, hostPlayerId);
    }

    if (room.status !== RoomStatus.IN_PROGRESS) {
      throw new ApiError(HttpStatus.CONFLICT, 'ROOM_NOT_IN_LOBBY', 'Сейчас нельзя менять капитана');
    }

    if (!targetPlayer.isOnline) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Новый капитан должен быть online');
    }

    await this.assertCanReplaceSpymasterDuringGame(room.id, team);
    await this.setSpymasterInTransaction(room, hostPlayerId, targetPlayer, team, { updateCurrentTurn: true });

    return this.buildRoomStateForPlayer(room.code, hostPlayerId);
  }

  async transferHostIfDue(
    roomCode: string,
    expectedHostPlayerId: string,
    dueAt: number
  ): Promise<HostTransferResult | HostTransferPendingResult | null> {
    return this.prisma.$transaction(async (tx) => {
      const room = await tx.room.findUnique({
        where: { code: this.cleanRoomCode(roomCode) },
        include: {
          players: {
            orderBy: { createdAt: 'asc' }
          }
        }
      });

      if (!room || room.hostPlayerId !== expectedHostPlayerId) {
        return null;
      }

      const host = room.players.find((player) => player.id === expectedHostPlayerId) ?? null;

      if (!host || host.isOnline || !host.disconnectedAt || host.disconnectedAt.getTime() + 5 * 60 * 1000 > dueAt) {
        return null;
      }

      const nextHost = room.players.find((player) => player.id !== host.id && player.isOnline) ?? null;

      if (!nextHost) {
        return {
          roomCode: room.code,
          pending: true
        };
      }

      await tx.room.update({
        where: { id: room.id },
        data: {
          hostPlayerId: nextHost.id,
          lastActivityAt: new Date(),
          version: {
            increment: 1
          }
        }
      });

      await tx.gameEvent.create({
        data: {
          roomId: room.id,
          playerId: nextHost.id,
          type: GameEventType.HOST_CHANGED,
          payload: {
            oldHostPlayerId: host.id,
            newHostPlayerId: nextHost.id
          }
        }
      });

      return {
        roomCode: room.code,
        oldHostPlayerId: host.id,
        newHostPlayerId: nextHost.id
      };
    });
  }

  async kickPlayer(roomCode: string, hostPlayerId: string, targetPlayerId: string): Promise<RoomStateResponse> {
    const { room } = await this.assertHostInLobby(roomCode, hostPlayerId);

    if (hostPlayerId === targetPlayerId) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Host не может удалить себя');
    }

    const targetPlayer = await this.prisma.player.findFirst({
      where: {
        id: targetPlayerId,
        roomId: room.id
      }
    });

    if (!targetPlayer) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'PLAYER_NOT_FOUND', 'Игрок не найден');
    }

    await this.prisma.$transaction([
      this.prisma.player.delete({
        where: { id: targetPlayer.id }
      }),
      this.prisma.room.update({
        where: { id: room.id },
        data: { lastActivityAt: new Date() }
      }),
      this.prisma.gameEvent.create({
        data: {
          roomId: room.id,
          playerId: hostPlayerId,
          type: GameEventType.PLAYER_DISCONNECTED,
          payload: {
            playerId: targetPlayer.id,
            reason: 'kick'
          }
        }
      })
    ]);

    return this.buildRoomStateForPlayer(room.code, hostPlayerId);
  }

  private async setSpymasterInTransaction(
    room: Room,
    hostPlayerId: string,
    targetPlayer: Player,
    team: Team,
    options: { updateCurrentTurn: boolean }
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.player.updateMany({
        where: {
          roomId: room.id,
          team,
          role: PlayerRole.SPYMASTER,
          id: { not: targetPlayer.id }
        },
        data: {
          role: PlayerRole.PLAYER,
          isReady: false
        }
      });

      await tx.player.update({
        where: { id: targetPlayer.id },
        data: {
          role: PlayerRole.SPYMASTER,
          isReady: false
        }
      });

      if (options.updateCurrentTurn) {
        const currentGame = room.currentGameId
          ? await tx.game.findUnique({
              where: {
                id: room.currentGameId
              },
              include: {
                currentTurn: true
              }
            })
          : null;

        if (currentGame?.currentTurn?.team === team && currentGame.currentTurn.phase !== TurnPhase.GUESSING) {
          await tx.turn.update({
            where: { id: currentGame.currentTurn.id },
            data: {
              spymasterPlayerId: targetPlayer.id
            }
          });
        }
      }

      await tx.room.update({
        where: { id: room.id },
        data: { lastActivityAt: new Date() }
      });

      await tx.gameEvent.create({
        data: {
          roomId: room.id,
          gameId: room.currentGameId,
          playerId: hostPlayerId,
          type: GameEventType.SPYMASTER_SELECTED,
          payload: {
            team,
            playerId: targetPlayer.id,
            selectedBy: hostPlayerId
          }
        }
      });
    });
  }

  private async assertCanReplaceSpymasterDuringGame(roomId: string, team: Team): Promise<void> {
    const room = await this.prisma.room.findUnique({
      where: { id: roomId },
      include: {
        players: true,
        currentGame: {
          include: {
            currentTurn: true
          }
        }
      }
    });

    if (!room?.currentGame?.currentTurn) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'GAME_NOT_STARTED', 'Игра ещё не началась');
    }

    const currentSpymaster = room.players.find((player) => player.team === team && player.role === PlayerRole.SPYMASTER);

    if (currentSpymaster?.isOnline) {
      throw new ApiError(HttpStatus.CONFLICT, 'VALIDATION_ERROR', 'Текущий капитан online');
    }

    if (room.currentGame.currentTurn.team === team && room.currentGame.currentTurn.phase === TurnPhase.GUESSING) {
      throw new ApiError(HttpStatus.CONFLICT, 'VALIDATION_ERROR', 'Капитана нельзя менять после подсказки');
    }
  }

  private async authenticateFromHeaders(code: string, sessionToken: string | undefined, playerId: string | undefined) {
    if (!sessionToken || !playerId) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'PLAYER_NOT_FOUND', 'Игрок не найден');
    }

    return this.playerSessionService.authenticate(this.cleanRoomCode(code), playerId, sessionToken);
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
      status: room.status,
      isPublic: room.isPublic,
      requiresPassword: Boolean(room.passwordHash),
      wordCategory: room.wordCategory,
      difficulty: room.difficulty,
      revealTimeLimitSeconds: room.revealTimeLimitSeconds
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

  private cleanRequiredPassword(password: string | undefined): string {
    const normalizedPassword = password?.trim() ?? '';

    if (normalizedPassword.length < 3) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'ROOM_PASSWORD_REQUIRED', 'Пароль комнаты обязателен');
    }

    if (normalizedPassword.length > 64) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Пароль должен быть не длиннее 64 символов', {
        field: 'password',
        maxLength: 64
      });
    }

    return normalizedPassword;
  }

  private cleanOptionalPassword(password: string | undefined): string | null {
    const normalizedPassword = password?.trim() ?? '';

    if (!normalizedPassword) {
      return null;
    }

    if (normalizedPassword.length < 3) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'ROOM_PASSWORD_REQUIRED', 'Пароль комнаты обязателен');
    }

    if (normalizedPassword.length > 64) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Пароль должен быть не длиннее 64 символов', {
        field: 'password',
        maxLength: 64
      });
    }

    return normalizedPassword;
  }

  private cleanRoomSettings(input: UpdateRoomSettingsInput): Required<UpdateRoomSettingsInput> {
    const wordCategory = input.wordCategory ?? null;
    const difficulty = input.difficulty ?? DEFAULT_DIFFICULTY;
    const revealTimeLimitSeconds = input.revealTimeLimitSeconds ?? null;

    if (
      wordCategory !== null &&
      !Object.values(DictionaryCategory).includes(wordCategory)
    ) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Неизвестная тема слов', {
        field: 'wordCategory'
      });
    }

    if (!Object.values(DictionaryDifficulty).includes(difficulty)) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Неизвестная сложность', {
        field: 'difficulty'
      });
    }

    if (
      revealTimeLimitSeconds !== null &&
      !ALLOWED_REVEAL_TIME_LIMIT_SECONDS.includes(
        revealTimeLimitSeconds as (typeof ALLOWED_REVEAL_TIME_LIMIT_SECONDS)[number]
      )
    ) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Неизвестный лимит времени', {
        field: 'revealTimeLimitSeconds'
      });
    }

    return {
      wordCategory,
      difficulty,
      revealTimeLimitSeconds
    };
  }

  private async assertCreateRoomRateLimit(clientId: string): Promise<void> {
    const key = `rate:create-room:${this.normalizeRateLimitKey(clientId)}`;
    const count = await this.redisService.incrementWithTtl(key, CREATE_ROOM_RATE_LIMIT_WINDOW_SECONDS);

    if (count > CREATE_ROOM_RATE_LIMIT_MAX) {
      throw new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'RATE_LIMITED', 'Слишком много попыток создать комнату', {
        retryAfterSeconds: CREATE_ROOM_RATE_LIMIT_WINDOW_SECONDS
      });
    }
  }

  private normalizeRateLimitKey(value: string): string {
    return value.replace(/[^a-zA-Z0-9:._-]/g, '_').slice(0, 128) || 'unknown';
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

  private async assertPlayerInRoom(roomCode: string, playerId: string): Promise<{ room: Room; player: Player }> {
    const room = await this.prisma.room.findUnique({
      where: { code: this.cleanRoomCode(roomCode) }
    });

    if (!room) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'ROOM_NOT_FOUND', 'Комната не найдена');
    }

    const player = await this.prisma.player.findFirst({
      where: {
        id: playerId,
        roomId: room.id
      }
    });

    if (!player) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'PLAYER_NOT_FOUND', 'Игрок не найден');
    }

    return { room, player };
  }

  private async assertLobbyPlayer(roomCode: string, playerId: string): Promise<{ room: Room; player: Player }> {
    const session = await this.assertPlayerInRoom(roomCode, playerId);

    if (session.room.status !== RoomStatus.LOBBY) {
      throw new ApiError(HttpStatus.CONFLICT, 'ROOM_NOT_IN_LOBBY', 'Действие доступно только в лобби');
    }

    return session;
  }

  private async assertHostInLobby(roomCode: string, playerId: string): Promise<{ room: Room; player: Player }> {
    const session = await this.assertLobbyPlayer(roomCode, playerId);

    if (session.room.hostPlayerId !== session.player.id) {
      throw new ApiError(HttpStatus.FORBIDDEN, 'NOT_HOST', 'Действие доступно только host');
    }

    return session;
  }

  private async assertNoSpymasterInTeam(roomId: string, team: Team, playerId: string): Promise<void> {
    const existingSpymaster = await this.prisma.player.findFirst({
      where: {
        roomId,
        team,
        role: PlayerRole.SPYMASTER,
        id: { not: playerId }
      },
      select: { id: true }
    });

    if (existingSpymaster) {
      throw new ApiError(HttpStatus.CONFLICT, 'VALIDATION_ERROR', 'В этой команде уже есть капитан');
    }
  }
}
