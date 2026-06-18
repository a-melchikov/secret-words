import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CardType,
  ChatChannel,
  GameEventType,
  GameStatus,
  GameResultReason,
  Team,
  type GameEvent,
  type Player
} from '@prisma/client';
import { ApiError } from '../common/errors/api-error';
import { PlayerSessionService } from '../players/player-session.service';
import { PrismaService } from '../prisma/prisma.service';
import type { GameHistoryResponse, HistoryEventResponse } from './history.types';

type EventWithPlayer = GameEvent & {
  player: Pick<Player, 'id' | 'displayName' | 'team'> | null;
};

@Injectable()
export class HistoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly playerSessionService: PlayerSessionService
  ) {}

  async getGameHistory(input: {
    gameId: string;
    roomCode: string | undefined;
    playerId: string | undefined;
    sessionToken: string | undefined;
  }): Promise<GameHistoryResponse> {
    if (!input.roomCode || !input.playerId || !input.sessionToken) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'PLAYER_NOT_FOUND', 'Игрок не найден');
    }

    const session = await this.playerSessionService.authenticate(input.roomCode, input.playerId, input.sessionToken);
    const game = await this.prisma.game.findFirst({
      where: {
        id: input.gameId,
        roomId: session.room.id
      },
      include: {
        cards: {
          orderBy: {
            position: 'asc'
          }
        },
        events: {
          orderBy: {
            createdAt: 'asc'
          },
          include: {
            player: {
              select: {
                id: true,
                displayName: true,
                team: true
              }
            }
          }
        }
      }
    });

    if (!game) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'GAME_NOT_STARTED', 'Партия не найдена');
    }

    const events = game.events
      .map((event) => this.toHistoryEvent(event, session.player))
      .filter((event): event is HistoryEventResponse => event !== null);

    return {
      gameId: game.id,
      winnerTeam: game.winnerTeam,
      resultReason: game.resultReason,
      events,
      ...(game.status === GameStatus.FINISHED
        ? {
            finalBoard: game.cards.map((card) => ({
              id: card.id,
              position: card.position,
              word: card.word,
              cardType: card.type,
              revealed: card.revealed
            }))
          }
        : {})
    };
  }

  private toHistoryEvent(event: EventWithPlayer, currentPlayer: Player): HistoryEventResponse | null {
    const text = this.toEventText(event, currentPlayer);

    if (!text) {
      return null;
    }

    return {
      type: event.type,
      text,
      createdAt: event.createdAt.toISOString()
    };
  }

  private toEventText(event: EventWithPlayer, currentPlayer: Player): string | null {
    const payload = this.asRecord(event.payload);
    const actorName = event.player?.displayName ?? 'Игрок';

    switch (event.type) {
      case GameEventType.ROOM_CREATED:
        return 'Комната создана';
      case GameEventType.PLAYER_JOINED:
        return `${actorName} вошёл в комнату`;
      case GameEventType.PLAYER_DISCONNECTED:
        return `${actorName} покинул комнату`;
      case GameEventType.PLAYER_RECONNECTED:
        return `${actorName} вернулся в комнату`;
      case GameEventType.PLAYER_READY_CHANGED:
        return `${actorName} ${this.readBoolean(payload, 'ready') ? 'готов' : 'снял готовность'}`;
      case GameEventType.TEAM_CHANGED:
        return `${actorName} перешёл: ${this.teamLabel(this.readTeamOrNull(payload, 'team'))}`;
      case GameEventType.SPYMASTER_SELECTED:
        return `${actorName} назначен капитаном: ${this.teamLabel(this.readTeamOrNull(payload, 'team'))}`;
      case GameEventType.HOST_CHANGED:
        return 'Host комнаты изменился';
      case GameEventType.GAME_STARTED:
        return `Игра началась. Первый ход: ${this.teamLabel(this.readTeamOrNull(payload, 'currentTeam'))}`;
      case GameEventType.GUESSER_SELECTED:
        return `${this.teamLabel(this.readTeamOrNull(payload, 'team'))}: выбран угадывающий`;
      case GameEventType.HINT_GIVEN:
        return `${this.teamLabel(this.readTeamOrNull(payload, 'team'))}: подсказка «${this.readString(payload, 'word')} ${this.readNumber(payload, 'count')}»`;
      case GameEventType.CARD_REVEAL_REQUESTED:
        return `${actorName} выбрал слово для открытия`;
      case GameEventType.CARD_REVEALED:
        return `${actorName} открыл слово «${this.readString(payload, 'word')}» (${this.cardTypeLabel(this.readCardType(payload, 'type'))})`;
      case GameEventType.TURN_ENDED:
        return `Ход завершён. Следующий ход: ${this.teamLabel(this.readTeamOrNull(payload, 'nextTeam'))}`;
      case GameEventType.CHAT_MESSAGE_SENT:
        return this.toChatEventText(payload, currentPlayer);
      case GameEventType.GAME_FINISHED:
        return `Игра завершена. Победила ${this.teamLabel(this.readTeamOrNull(payload, 'winnerTeam'))}: ${this.finishReasonLabel(this.readResultReason(payload, 'reason'))}`;
      default:
        return null;
    }
  }

  private toChatEventText(payload: Record<string, unknown>, currentPlayer: Player): string | null {
    const scope = this.readChatChannel(payload, 'scope');
    const text = this.readString(payload, 'text');

    if (scope === ChatChannel.GLOBAL) {
      return `Сообщение в общем чате: «${text}»`;
    }

    const team = this.readTeamOrNull(payload, 'team');

    if (!team || currentPlayer.team !== team) {
      return null;
    }

    return `Сообщение в командном чате ${this.teamLabel(team)}: «${text}»`;
  }

  private asRecord(value: unknown): Record<string, unknown> {
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  }

  private readString(payload: Record<string, unknown>, field: string): string {
    const value = payload[field];
    return typeof value === 'string' && value.trim().length > 0 ? value.trim() : '...';
  }

  private readNumber(payload: Record<string, unknown>, field: string): string {
    const value = payload[field];
    return typeof value === 'number' && Number.isFinite(value) ? String(value) : '?';
  }

  private readBoolean(payload: Record<string, unknown>, field: string): boolean {
    return payload[field] === true;
  }

  private readTeamOrNull(payload: Record<string, unknown>, field: string): Team | null {
    const value = payload[field];

    if (value === Team.RED || value === Team.BLUE) {
      return value;
    }

    return null;
  }

  private readCardType(payload: Record<string, unknown>, field: string): CardType | null {
    const value = payload[field];

    if (value === CardType.RED || value === CardType.BLUE || value === CardType.NEUTRAL || value === CardType.ASSASSIN) {
      return value;
    }

    return null;
  }

  private readChatChannel(payload: Record<string, unknown>, field: string): ChatChannel | null {
    const value = payload[field];

    if (value === ChatChannel.GLOBAL || value === ChatChannel.TEAM) {
      return value;
    }

    return null;
  }

  private readResultReason(payload: Record<string, unknown>, field: string): GameResultReason | null {
    const value = payload[field];

    if (
      value === GameResultReason.ALL_TEAM_CARDS_REVEALED ||
      value === GameResultReason.ASSASSIN_REVEALED ||
      value === GameResultReason.MANUAL_END ||
      value === GameResultReason.ABANDONED
    ) {
      return value;
    }

    return null;
  }

  private teamLabel(team: Team | null): string {
    if (team === Team.RED) {
      return 'красная команда';
    }

    if (team === Team.BLUE) {
      return 'синяя команда';
    }

    return 'зрители';
  }

  private cardTypeLabel(cardType: CardType | null): string {
    const labels: Record<CardType, string> = {
      RED: 'красная',
      BLUE: 'синяя',
      NEUTRAL: 'нейтральная',
      ASSASSIN: 'чёрная'
    };

    return cardType ? labels[cardType] : 'тип открыт';
  }

  private finishReasonLabel(reason: GameResultReason | null): string {
    const labels: Record<GameResultReason, string> = {
      ALL_TEAM_CARDS_REVEALED: 'открыты все карточки команды',
      ASSASSIN_REVEALED: 'открыта чёрная карта',
      MANUAL_END: 'игра завершена вручную',
      ABANDONED: 'игра прервана'
    };

    return reason ? labels[reason] : 'финал партии';
  }
}
