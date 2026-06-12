import { HttpStatus, Injectable } from '@nestjs/common';
import { CardType, PlayerRole, type Card, type Game, type Player, type Room, type Turn } from '@prisma/client';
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

    return this.toRoomState(room, player);
  }

  private toRoomState(room: RoomWithState, currentPlayer: Player): RoomStateResponse {
    return {
      room: this.toRoomSummary(room),
      me: this.toPlayerSummary(currentPlayer, room),
      players: room.players.map((player) => this.toPlayerSummary(player, room)),
      game: room.currentGame ? this.toGameState(room.currentGame, currentPlayer) : null
    };
  }

  private toGameState(game: Game & { cards: Card[]; currentTurn: Turn | null }, currentPlayer: Player): GameState {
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
      cards: game.cards.map((card) => this.toCardState(card, canSeeHiddenTypes))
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

  private toCardState(card: Card, canSeeHiddenTypes: boolean): CardState {
    return {
      id: card.id,
      position: card.position,
      word: card.word,
      revealed: card.revealed,
      revealedByPlayerId: card.revealedByPlayerId,
      revealedAt: card.revealedAt?.toISOString() ?? null,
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
      guessesMade: turn.guessesMade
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
}
