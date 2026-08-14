import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CardType,
  GameEventType,
  PlayerRole,
  Prisma,
  Team,
  TurnPhase,
  type Card,
  type Game,
  type Player,
  type Room,
  type Turn
} from '@prisma/client';
import { ApiError } from '../common/errors/api-error';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CardState,
  GameScore,
  GameState,
  PlayerSummary,
  RoomStateResponse,
  RoomSummary,
  TurnState
} from '../rooms/rooms.types';

type RoomWithState = Room & {
  players: Player[];
  currentGame:
    | (Game & {
        cards: Card[];
        currentTurn: Turn | null;
      })
    | null;
};

type SuggestionMarker = {
  playerIds: Set<string>;
  suggestedByCurrentPlayer: boolean;
};

@Injectable()
export class GameStateService {
  constructor(private readonly prisma: PrismaService) {}

  async buildRoomStateForPlayer(roomCode: string, playerId: string): Promise<RoomStateResponse> {
    const room = await this.prisma.room.findUnique({
      where: { code: roomCode.trim().toUpperCase() },
      include: {
        players: {
          orderBy: { createdAt: 'asc' }
        },
        currentGame: {
          include: {
            cards: {
              orderBy: { position: 'asc' }
            },
            currentTurn: true
          }
        }
      }
    });

    if (!room) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'ROOM_NOT_FOUND', 'Комната не найдена');
    }

    const player = room.players.find((item) => item.id === playerId);

    if (!player) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'PLAYER_NOT_FOUND', 'Игрок не найден');
    }

    const suggestionMarkers = room.currentGame ? await this.loadSuggestionMarkers(room.currentGame, player) : new Map();

    return this.toRoomState(room, player, suggestionMarkers);
  }

  private toRoomState(
    room: RoomWithState,
    currentPlayer: Player,
    suggestionMarkers: Map<string, SuggestionMarker>
  ): RoomStateResponse {
    return {
      room: this.toRoomSummary(room),
      me: this.toPlayerSummary(currentPlayer, room),
      players: room.players.map((player) => this.toPlayerSummary(player, room)),
      game: room.currentGame ? this.toGameState(room.currentGame, currentPlayer, suggestionMarkers) : null
    };
  }

  private toGameState(
    game: Game & { cards: Card[]; currentTurn: Turn | null },
    currentPlayer: Player,
    suggestionMarkers: Map<string, SuggestionMarker>
  ): GameState {
    const canSeeHiddenTypes = currentPlayer.role === PlayerRole.SPYMASTER;

    return {
      id: game.id,
      status: game.status,
      boardSize: game.boardSize,
      currentTeam: game.currentTeam,
      winnerTeam: game.winnerTeam,
      resultReason: game.resultReason,
      finishedAt: game.finishedAt?.toISOString() ?? null,
      startedAt: game.startedAt.toISOString(),
      score: this.toScore(game.cards),
      currentTurn: game.currentTurn ? this.toTurnState(game.currentTurn) : null,
      cards: game.cards.map((card) => this.toCardState(card, canSeeHiddenTypes, suggestionMarkers.get(card.id)))
    };
  }

  private toScore(cards: Card[]): GameScore {
    return {
      redTotal: cards.filter((card) => card.type === CardType.RED).length,
      redRevealed: cards.filter((card) => card.type === CardType.RED && card.revealed).length,
      blueTotal: cards.filter((card) => card.type === CardType.BLUE).length,
      blueRevealed: cards.filter((card) => card.type === CardType.BLUE && card.revealed).length
    };
  }

  private toCardState(card: Card, canSeeHiddenTypes: boolean, suggestionMarker?: SuggestionMarker): CardState {
    return {
      id: card.id,
      position: card.position,
      word: card.word,
      revealed: card.revealed,
      revealedByPlayerId: card.revealedByPlayerId,
      revealedAt: card.revealedAt?.toISOString() ?? null,
      ...(suggestionMarker && suggestionMarker.playerIds.size > 0 && !card.revealed
        ? {
            suggestionCount: suggestionMarker.playerIds.size,
            suggestedByMe: suggestionMarker.suggestedByCurrentPlayer
          }
        : {}),
      ...(card.revealed || canSeeHiddenTypes ? { cardType: card.type } : {})
    };
  }

  private toTurnState(turn: Turn): TurnState {
    return {
      id: turn.id,
      team: turn.team,
      phase: turn.phase,
      spymasterPlayerId: turn.spymasterPlayerId,
      guesserPlayerId: turn.guesserPlayerId,
      hintWord: turn.hintWord,
      hintCount: turn.hintCount,
      guessesMade: turn.guessesMade,
      revealDeadlineAt: turn.revealDeadlineAt?.toISOString() ?? null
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

  private async loadSuggestionMarkers(
    game: Game & { currentTurn: Turn | null },
    currentPlayer: Player
  ): Promise<Map<string, SuggestionMarker>> {
    if (
      !game.currentTurn ||
      game.currentTurn.phase !== TurnPhase.GUESSING ||
      !currentPlayer.team ||
      currentPlayer.team !== game.currentTeam ||
      currentPlayer.role === PlayerRole.SPECTATOR
    ) {
      return new Map();
    }

    const suggestionEvents = await this.prisma.gameEvent.findMany({
      where: {
        gameId: game.id,
        type: GameEventType.CARD_REVEAL_SUGGESTED
      },
      select: {
        playerId: true,
        payload: true
      }
    });
    const markers = new Map<string, SuggestionMarker>();

    for (const event of suggestionEvents) {
      const payload = this.readSuggestionPayload(event.payload);

      if (!payload || payload.turnId !== game.currentTurn.id || payload.team !== game.currentTeam) {
        continue;
      }

      const marker = markers.get(payload.cardId) ?? {
        playerIds: new Set<string>(),
        suggestedByCurrentPlayer: false
      };

      if (event.playerId) {
        marker.playerIds.add(event.playerId);
        marker.suggestedByCurrentPlayer ||= event.playerId === currentPlayer.id;
      }

      markers.set(payload.cardId, marker);
    }

    return markers;
  }

  private readSuggestionPayload(payload: Prisma.JsonValue): { turnId: string; cardId: string; team: Team } | null {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return null;
    }

    const record = payload as Record<string, unknown>;

    if (
      typeof record.turnId === 'string' &&
      typeof record.cardId === 'string' &&
      (record.team === Team.RED || record.team === Team.BLUE)
    ) {
      return {
        turnId: record.turnId,
        cardId: record.cardId,
        team: record.team
      };
    }

    return null;
  }
}
