import { HttpStatus, Injectable } from '@nestjs/common';
import {
  DictionaryDifficulty,
  GameEventType,
  PlayerRole,
  RoomStatus,
  Team,
  TurnPhase,
  type DictionaryWord,
  type Player
} from '@prisma/client';
import { randomInt } from 'node:crypto';
import { ApiError } from '../common/errors/api-error';
import { PrismaService } from '../prisma/prisma.service';
import { BoardGeneratorService } from './board-generator.service';
import { GameStateService } from './game-state.service';

interface StartGameInput {
  dictionaryCodes?: string[];
  difficulty?: DictionaryDifficulty;
}

const BOARD_SIZE = 5;
const CARDS_COUNT = BOARD_SIZE * BOARD_SIZE;
const DEFAULT_DICTIONARY_CODES = ['general'];

@Injectable()
export class GameService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly boardGeneratorService: BoardGeneratorService,
    private readonly gameStateService: GameStateService
  ) {}

  async startGame(roomCode: string, hostPlayerId: string, input: StartGameInput) {
    const dictionaryCodes = input.dictionaryCodes?.length ? input.dictionaryCodes : DEFAULT_DICTIONARY_CODES;
    const room = await this.prisma.room.findUnique({
      where: { code: roomCode.trim().toUpperCase() },
      include: {
        players: {
          orderBy: { createdAt: 'asc' }
        }
      }
    });

    if (!room) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'ROOM_NOT_FOUND', 'Комната не найдена');
    }

    if (room.hostPlayerId !== hostPlayerId) {
      throw new ApiError(HttpStatus.FORBIDDEN, 'NOT_HOST', 'Стартовать игру может только host');
    }

    if (room.status !== RoomStatus.LOBBY) {
      throw new ApiError(HttpStatus.CONFLICT, 'ROOM_NOT_IN_LOBBY', 'Игра стартует только из лобби');
    }

    const hostPlayer = room.players.find((player) => player.id === hostPlayerId);

    if (!hostPlayer) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'PLAYER_NOT_FOUND', 'Игрок не найден');
    }

    const activePlayers = room.players.filter((player) => player.role !== PlayerRole.SPECTATOR && player.team);
    const redPlayers = activePlayers.filter((player) => player.team === Team.RED);
    const bluePlayers = activePlayers.filter((player) => player.team === Team.BLUE);
    const redSpymaster = this.findSpymaster(redPlayers, Team.RED);
    const blueSpymaster = this.findSpymaster(bluePlayers, Team.BLUE);

    this.assertCanStart(redPlayers, bluePlayers, redSpymaster, blueSpymaster, activePlayers);

    const words = await this.loadWords(dictionaryCodes, input.difficulty);
    const firstTeam = randomInt(0, 2) === 0 ? Team.RED : Team.BLUE;
    const firstSpymaster = firstTeam === Team.RED ? redSpymaster : blueSpymaster;

    if (!firstSpymaster) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Для первой команды нужен капитан');
    }

    const generatedCards = this.boardGeneratorService.generate(words, firstTeam);

    await this.prisma.$transaction(async (tx) => {
      const game = await tx.game.create({
        data: {
          roomId: room.id,
          boardSize: BOARD_SIZE,
          currentTeam: firstTeam
        }
      });

      await tx.card.createMany({
        data: generatedCards.map((card) => ({
          gameId: game.id,
          position: card.position,
          word: card.word,
          type: card.type
        }))
      });

      const turn = await tx.turn.create({
        data: {
          gameId: game.id,
          team: firstTeam,
          phase: TurnPhase.WAITING_FOR_GUESSER,
          spymasterPlayerId: firstSpymaster.id
        }
      });

      await tx.game.update({
        where: { id: game.id },
        data: {
          currentTurnId: turn.id
        }
      });

      await tx.room.update({
        where: { id: room.id },
        data: {
          status: RoomStatus.IN_PROGRESS,
          currentGameId: game.id,
          lastActivityAt: new Date()
        }
      });

      await tx.gameEvent.create({
        data: {
          roomId: room.id,
          gameId: game.id,
          playerId: hostPlayerId,
          type: GameEventType.GAME_STARTED,
          payload: {
            boardSize: BOARD_SIZE,
            currentTeam: firstTeam,
            dictionaryCodes,
            difficulty: input.difficulty ?? null
          }
        }
      });
    });

    return this.gameStateService.buildRoomStateForPlayer(room.code, hostPlayerId);
  }

  private assertCanStart(
    redPlayers: Player[],
    bluePlayers: Player[],
    redSpymaster: Player | null,
    blueSpymaster: Player | null,
    activePlayers: Player[]
  ): void {
    if (redPlayers.length === 0) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'В красной команде должен быть игрок');
    }

    if (bluePlayers.length === 0) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'В синей команде должен быть игрок');
    }

    if (!redSpymaster) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'В красной команде нужен капитан');
    }

    if (!blueSpymaster) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'В синей команде нужен капитан');
    }

    if (activePlayers.some((player) => !player.isReady)) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Все активные игроки должны быть готовы');
    }
  }

  private findSpymaster(players: Player[], team: Team): Player | null {
    return players.find((player) => player.team === team && player.role === PlayerRole.SPYMASTER) ?? null;
  }

  private async loadWords(dictionaryCodes: string[], difficulty: DictionaryDifficulty | undefined): Promise<string[]> {
    const dictionaryWords = await this.prisma.dictionaryWord.findMany({
      where: {
        enabled: true,
        ...(difficulty ? { difficulty } : {}),
        dictionary: {
          code: { in: dictionaryCodes },
          enabled: true,
          language: 'ru'
        }
      },
      select: {
        word: true,
        normalizedWord: true
      }
    });
    const words = this.uniqueWords(dictionaryWords);

    if (words.length < CARDS_COUNT) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'В словаре недостаточно подходящих слов', {
        required: CARDS_COUNT,
        available: words.length
      });
    }

    return this.shuffle(words).slice(0, CARDS_COUNT);
  }

  private uniqueWords(dictionaryWords: Pick<DictionaryWord, 'word' | 'normalizedWord'>[]): string[] {
    const seen = new Set<string>();
    const words: string[] = [];

    for (const dictionaryWord of dictionaryWords) {
      if (seen.has(dictionaryWord.normalizedWord)) {
        continue;
      }

      seen.add(dictionaryWord.normalizedWord);
      words.push(dictionaryWord.word);
    }

    return words;
  }

  private shuffle<T>(items: T[]): T[] {
    const result = [...items];

    for (let index = result.length - 1; index > 0; index -= 1) {
      const swapIndex = randomInt(0, index + 1);
      [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
    }

    return result;
  }
}
