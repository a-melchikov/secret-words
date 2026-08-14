import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CardType,
  DictionaryCategory,
  DictionaryDifficulty,
  GameEventType,
  GameResultReason,
  GameStatus,
  PlayerRole,
  Prisma,
  RoomStatus,
  Team,
  TurnPhase,
  type Card,
  type DictionaryWord,
  type Game,
  type Player,
  type Turn
} from '@prisma/client';
import { randomInt } from 'node:crypto';
import { ApiError } from '../common/errors/api-error';
import { PrismaService } from '../prisma/prisma.service';
import { BoardGeneratorService } from './board-generator.service';
import { GameRulesService } from './game-rules.service';
import { GameStateService } from './game-state.service';

export interface SelectGuesserResult {
  state: Awaited<ReturnType<GameStateService['buildRoomStateForPlayer']>>;
  event: {
    team: Team;
    playerId: string;
  };
}

export interface GiveHintResult {
  state: Awaited<ReturnType<GameStateService['buildRoomStateForPlayer']>>;
  event: {
    team: Team;
    word: string;
    count: number;
    spymasterPlayerId: string;
  };
}

export interface CardRevealRequestResult {
  cardId: string;
  word: string;
}

export interface CardRevealSuggestionResult {
  state: Awaited<ReturnType<GameStateService['buildRoomStateForPlayer']>>;
}

export interface ConfirmCardRevealResult {
  state: Awaited<ReturnType<GameStateService['buildRoomStateForPlayer']>>;
  revealed: {
    cardId: string;
    word: string;
    revealed: true;
    revealedType: CardType;
    revealedByPlayerId: string;
  };
  finished: {
    winnerTeam: Team;
    reason: GameResultReason;
  } | null;
  turnEnded: {
    previousTeam: Team;
    nextTeam: Team;
  } | null;
}

export interface EndTurnResult {
  state: Awaited<ReturnType<GameStateService['buildRoomStateForPlayer']>>;
  event: {
    previousTeam: Team;
    nextTeam: Team;
  };
}

export interface TimedTurnEndResult {
  roomCode: string;
  event: {
    previousTeam: Team;
    nextTeam: Team;
  };
}

const BOARD_SIZE = 5;
const CARDS_COUNT = BOARD_SIZE * BOARD_SIZE;
const DEFAULT_DICTIONARY_CODES = ['general'];

@Injectable()
export class GameService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly boardGeneratorService: BoardGeneratorService,
    private readonly gameRulesService: GameRulesService,
    private readonly gameStateService: GameStateService
  ) {}

  async startGame(roomCode: string, hostPlayerId: string) {
    const dictionaryCodes = DEFAULT_DICTIONARY_CODES;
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
      throw new ApiError(HttpStatus.FORBIDDEN, 'NOT_HOST', 'Стартовать игру может только ведущий');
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

    const isHostActivePlayer = activePlayers.some((player) => player.id === hostPlayerId);

    this.assertCanStart(redPlayers, bluePlayers, redSpymaster, blueSpymaster, activePlayers, hostPlayerId);

    const words = await this.loadWords(dictionaryCodes, room.difficulty, room.wordCategory);
    const firstTeam = randomInt(0, 2) === 0 ? Team.RED : Team.BLUE;
    const firstSpymaster = firstTeam === Team.RED ? redSpymaster : blueSpymaster;

    if (!firstSpymaster) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Для первой команды нужен капитан');
    }

    const generatedCards = this.boardGeneratorService.generate(words, firstTeam);

    await this.prisma.$transaction(async (tx) => {
      if (isHostActivePlayer && !hostPlayer.isReady) {
        await tx.player.update({
          where: { id: hostPlayerId },
          data: { isReady: true }
        });
      }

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
            wordCategory: room.wordCategory,
            difficulty: room.difficulty,
            revealTimeLimitSeconds: room.revealTimeLimitSeconds
          }
        }
      });
    });

    return this.gameStateService.buildRoomStateForPlayer(room.code, hostPlayerId);
  }

  async selectGuesser(roomCode: string, spymasterPlayerId: string, guesserPlayerId: string): Promise<SelectGuesserResult> {
    const context = await this.loadGameContext(roomCode);
    const spymaster = this.findPlayer(context.players, spymasterPlayerId);
    const guesser = this.findPlayer(context.players, guesserPlayerId);
    const currentGuesser = context.turn.guesserPlayerId
      ? context.players.find((player) => player.id === context.turn.guesserPlayerId) ?? null
      : null;

    this.assertGameInProgress(context.game);
    this.gameRulesService.assertCanSelectGuesser(context.game, context.turn, spymaster, guesser, currentGuesser);

    await this.prisma.$transaction([
      this.prisma.turn.update({
        where: { id: context.turn.id },
        data: {
          guesserPlayerId: guesser.id,
          phase: context.turn.phase === TurnPhase.WAITING_FOR_GUESSER ? TurnPhase.WAITING_FOR_HINT : context.turn.phase
        }
      }),
      this.prisma.gameEvent.create({
        data: {
          roomId: context.room.id,
          gameId: context.game.id,
          playerId: spymaster.id,
          type: GameEventType.GUESSER_SELECTED,
          payload: {
            team: context.game.currentTeam,
            playerId: guesser.id
          }
        }
      })
    ]);

    return {
      state: await this.gameStateService.buildRoomStateForPlayer(context.room.code, spymaster.id),
      event: {
        team: context.game.currentTeam,
        playerId: guesser.id
      }
    };
  }

  async giveHint(roomCode: string, spymasterPlayerId: string, word: string, count: number): Promise<GiveHintResult> {
    const context = await this.loadGameContext(roomCode);
    const spymaster = this.findPlayer(context.players, spymasterPlayerId);

    this.assertGameInProgress(context.game);
    this.gameRulesService.assertCanGiveHint(context.game, context.turn, spymaster);
    this.gameRulesService.validateHint({
      hintWord: word,
      hintCount: count,
      boardWords: context.cards.map((card) => card.word),
      ownClosedCardsCount: this.countClosedTeamCards(context.cards, context.game.currentTeam)
    });

    const hintWord = word.trim();

    await this.prisma.$transaction([
      this.prisma.turn.update({
        where: { id: context.turn.id },
        data: {
          hintWord,
          hintCount: count,
          guessesMade: 0,
          phase: TurnPhase.GUESSING,
          revealDeadlineAt: this.nextRevealDeadline(context.room.revealTimeLimitSeconds)
        }
      }),
      this.prisma.gameEvent.create({
        data: {
          roomId: context.room.id,
          gameId: context.game.id,
          playerId: spymaster.id,
          type: GameEventType.HINT_GIVEN,
          payload: {
            team: context.game.currentTeam,
            word: hintWord,
            count
          }
        }
      })
    ]);

    return {
      state: await this.gameStateService.buildRoomStateForPlayer(context.room.code, spymaster.id),
      event: {
        team: context.game.currentTeam,
        word: hintWord,
        count,
        spymasterPlayerId: spymaster.id
      }
    };
  }

  async requestCardReveal(roomCode: string, playerId: string, cardId: string): Promise<CardRevealRequestResult> {
    const context = await this.loadGameContext(roomCode);
    const player = this.findPlayer(context.players, playerId);
    const card = this.findCard(context.cards, cardId);

    this.assertGameInProgress(context.game);
    this.assertRevealDeadlineActive(context.turn);
    this.gameRulesService.assertCanRevealCard(context.game, context.turn, player, card);

    await this.prisma.gameEvent.create({
      data: {
        roomId: context.room.id,
        gameId: context.game.id,
        playerId: player.id,
        type: GameEventType.CARD_REVEAL_REQUESTED,
        payload: {
          cardId: card.id,
          word: card.word,
          team: context.game.currentTeam
        }
      }
    });

    return {
      cardId: card.id,
      word: card.word
    };
  }

  async suggestCardReveal(roomCode: string, playerId: string, cardId: string): Promise<CardRevealSuggestionResult> {
    const context = await this.loadGameContext(roomCode);
    const player = this.findPlayer(context.players, playerId);
    const card = this.findCard(context.cards, cardId);

    this.assertGameInProgress(context.game);
    this.assertRevealDeadlineActive(context.turn);

    if (context.turn.phase !== TurnPhase.GUESSING || !context.turn.guesserPlayerId) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'NOT_YOUR_TURN', 'Сейчас нельзя советовать карточку');
    }

    if (player.role !== PlayerRole.PLAYER || player.team !== context.game.currentTeam) {
      throw new ApiError(HttpStatus.FORBIDDEN, 'NOT_YOUR_TURN', 'Советовать может только игрок текущей команды');
    }

    if (player.id === context.turn.guesserPlayerId) {
      throw new ApiError(HttpStatus.FORBIDDEN, 'NOT_SELECTED_GUESSER', 'Угадывающий сам выбирает карточку');
    }

    if (card.revealed) {
      throw new ApiError(HttpStatus.CONFLICT, 'CARD_ALREADY_REVEALED', 'Карточка уже открыта');
    }

    await this.prisma.$transaction(async (tx) => {
      const existingSuggestions = await tx.gameEvent.findMany({
        where: {
          gameId: context.game.id,
          playerId: player.id,
          type: GameEventType.CARD_REVEAL_SUGGESTED
        },
        select: {
          payload: true
        }
      });
      const alreadySuggested = existingSuggestions.some((event) =>
        this.isSuggestionPayloadForCard(event.payload, context.turn.id, card.id)
      );

      if (alreadySuggested) {
        return;
      }

      await tx.gameEvent.create({
        data: {
          roomId: context.room.id,
          gameId: context.game.id,
          playerId: player.id,
          type: GameEventType.CARD_REVEAL_SUGGESTED,
          payload: {
            turnId: context.turn.id,
            cardId: card.id,
            team: context.game.currentTeam,
            word: card.word
          }
        }
      });
    });

    return {
      state: await this.gameStateService.buildRoomStateForPlayer(context.room.code, player.id)
    };
  }

  async confirmCardReveal(roomCode: string, playerId: string, cardId: string): Promise<ConfirmCardRevealResult> {
    const result = await this.prisma.$transaction(async (tx) => {
      const context = await this.loadGameContext(roomCode, tx);
      const player = this.findPlayer(context.players, playerId);
      const card = this.findCard(context.cards, cardId);

      this.assertGameInProgress(context.game);
      this.assertRevealDeadlineActive(context.turn);
      this.gameRulesService.assertCanRevealCard(context.game, context.turn, player, card);

      const revealResult = await tx.card.updateMany({
        where: {
          id: card.id,
          revealed: false
        },
        data: {
          revealed: true,
          revealedByPlayerId: player.id,
          revealedAt: new Date()
        }
      });

      if (revealResult.count !== 1) {
        throw new ApiError(HttpStatus.CONFLICT, 'CARD_ALREADY_REVEALED', 'Карточка уже открыта');
      }

      const updatedTurn = await tx.turn.update({
        where: { id: context.turn.id },
        data: {
          guessesMade: { increment: 1 }
        }
      });
      const updatedCards = context.cards.map((item) =>
        item.id === card.id
          ? {
              ...item,
              revealed: true,
              revealedByPlayerId: player.id,
              revealedAt: new Date()
            }
          : item
      );
      const finishResult = this.resolveFinish(context.game.currentTeam, card, updatedCards);
      let turnEnded: ConfirmCardRevealResult['turnEnded'] = null;

      await tx.gameEvent.create({
        data: {
          roomId: context.room.id,
          gameId: context.game.id,
          playerId: player.id,
          type: GameEventType.CARD_REVEALED,
          payload: {
            cardId: card.id,
            word: card.word,
            type: card.type,
            team: context.game.currentTeam,
            guessesMade: updatedTurn.guessesMade
          }
        }
      });

      if (finishResult) {
        await tx.turn.update({
          where: { id: context.turn.id },
          data: {
            revealDeadlineAt: null
          }
        });
        await tx.game.update({
          where: { id: context.game.id },
          data: {
            status: GameStatus.FINISHED,
            winnerTeam: finishResult.winnerTeam,
            resultReason: finishResult.reason,
            finishedAt: new Date()
          }
        });
        await tx.room.update({
          where: { id: context.room.id },
          data: {
            status: RoomStatus.FINISHED,
            lastActivityAt: new Date()
          }
        });
        await tx.gameEvent.create({
          data: {
            roomId: context.room.id,
            gameId: context.game.id,
            playerId: player.id,
            type: GameEventType.GAME_FINISHED,
            payload: finishResult
          }
        });
      } else if (
        this.gameRulesService.shouldEndTurnAfterReveal(card.type, context.game.currentTeam) ||
        this.isMaxGuessesReached(updatedTurn)
      ) {
        turnEnded = await this.endTurnInTransaction(tx, context.room, context.game, context.turn);
      } else {
        await tx.turn.update({
          where: { id: context.turn.id },
          data: {
            revealDeadlineAt: this.nextRevealDeadline(context.room.revealTimeLimitSeconds)
          }
        });
      }

      return {
        roomCode: context.room.code,
        revealed: {
          cardId: card.id,
          word: card.word,
          revealed: true as const,
          revealedType: card.type,
          revealedByPlayerId: player.id
        },
        finished: finishResult,
        turnEnded
      };
    });

    return {
      state: await this.gameStateService.buildRoomStateForPlayer(result.roomCode, playerId),
      revealed: result.revealed,
      finished: result.finished,
      turnEnded: result.turnEnded
    };
  }

  async endTurn(roomCode: string, playerId: string): Promise<EndTurnResult> {
    const result = await this.prisma.$transaction(async (tx) => {
      const context = await this.loadGameContext(roomCode, tx);
      const player = this.findPlayer(context.players, playerId);

      this.assertGameInProgress(context.game);
      this.assertRevealDeadlineActive(context.turn);

      if (context.turn.phase !== TurnPhase.GUESSING) {
        throw new ApiError(HttpStatus.BAD_REQUEST, 'NOT_YOUR_TURN', 'Сейчас нельзя завершить ход');
      }

      if (player.id !== context.turn.guesserPlayerId && player.id !== context.turn.spymasterPlayerId) {
        throw new ApiError(HttpStatus.FORBIDDEN, 'NOT_SELECTED_GUESSER', 'Завершить ход может угадывающий или капитан');
      }

      const turnEnded = await this.endTurnInTransaction(tx, context.room, context.game, context.turn);

      return {
        roomCode: context.room.code,
        turnEnded
      };
    });

    return {
      state: await this.gameStateService.buildRoomStateForPlayer(result.roomCode, playerId),
      event: result.turnEnded
    };
  }

  async expireTurnIfDue(roomCode: string, turnId: string, dueAt: number): Promise<TimedTurnEndResult | null> {
    return this.prisma.$transaction(async (tx) => {
      const context = await this.loadGameContext(roomCode, tx);

      if (
        context.game.status !== GameStatus.IN_PROGRESS ||
        context.turn.id !== turnId ||
        context.turn.phase !== TurnPhase.GUESSING ||
        !context.turn.revealDeadlineAt ||
        context.turn.revealDeadlineAt.getTime() !== dueAt ||
        context.turn.revealDeadlineAt.getTime() > Date.now()
      ) {
        return null;
      }

      const event = await this.endTurnInTransaction(tx, context.room, context.game, context.turn);

      return {
        roomCode: context.room.code,
        event
      };
    });
  }

  private assertCanStart(
    redPlayers: Player[],
    bluePlayers: Player[],
    redSpymaster: Player | null,
    blueSpymaster: Player | null,
    activePlayers: Player[],
    hostPlayerId: string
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

    if (activePlayers.some((player) => player.id !== hostPlayerId && !player.isReady)) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Все активные игроки должны быть готовы');
    }
  }

  private findSpymaster(players: Player[], team: Team): Player | null {
    return players.find((player) => player.team === team && player.role === PlayerRole.SPYMASTER) ?? null;
  }

  private async loadWords(
    dictionaryCodes: string[],
    difficulty: DictionaryDifficulty,
    category: DictionaryCategory | null
  ): Promise<string[]> {
    const dictionaryWords = await this.prisma.dictionaryWord.findMany({
      where: {
        enabled: true,
        difficulty: {
          in: this.allowedDifficulties(difficulty)
        },
        ...(category ? { category } : {}),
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
        available: words.length,
        category,
        difficulty
      });
    }

    return this.shuffle(words).slice(0, CARDS_COUNT);
  }

  private allowedDifficulties(difficulty: DictionaryDifficulty): DictionaryDifficulty[] {
    if (difficulty === DictionaryDifficulty.EASY) {
      return [DictionaryDifficulty.EASY];
    }

    if (difficulty === DictionaryDifficulty.MEDIUM) {
      return [DictionaryDifficulty.EASY, DictionaryDifficulty.MEDIUM];
    }

    return [DictionaryDifficulty.EASY, DictionaryDifficulty.MEDIUM, DictionaryDifficulty.HARD];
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

  private async loadGameContext(roomCode: string, tx: Prisma.TransactionClient | PrismaService = this.prisma) {
    const room = await tx.room.findUnique({
      where: { code: roomCode.trim().toUpperCase() },
      include: {
        players: {
          orderBy: { createdAt: 'asc' }
        },
        currentGame: {
          include: {
            cards: true,
            currentTurn: true
          }
        }
      }
    });

    if (!room) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'ROOM_NOT_FOUND', 'Комната не найдена');
    }

    if (!room.currentGame) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'GAME_NOT_STARTED', 'Игра ещё не началась');
    }

    if (!room.currentGame.currentTurn) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'GAME_NOT_STARTED', 'Ход ещё не создан');
    }

    return {
      room,
      game: room.currentGame,
      turn: room.currentGame.currentTurn,
      cards: room.currentGame.cards,
      players: room.players
    };
  }

  private assertGameInProgress(game: Game): void {
    if (game.status === GameStatus.FINISHED) {
      throw new ApiError(HttpStatus.CONFLICT, 'GAME_ALREADY_FINISHED', 'Игра уже завершена');
    }

    if (game.status !== GameStatus.IN_PROGRESS) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'GAME_NOT_STARTED', 'Игра ещё не началась');
    }
  }

  private findPlayer(players: Player[], playerId: string): Player {
    const player = players.find((item) => item.id === playerId);

    if (!player) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'PLAYER_NOT_FOUND', 'Игрок не найден');
    }

    return player;
  }

  private findCard(cards: Card[], cardId: string): Card {
    const card = cards.find((item) => item.id === cardId);

    if (!card) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'VALIDATION_ERROR', 'Карточка не найдена');
    }

    return card;
  }

  private countClosedTeamCards(cards: Card[], team: Team): number {
    const cardType = team === Team.RED ? CardType.RED : CardType.BLUE;
    return cards.filter((card) => card.type === cardType && !card.revealed).length;
  }

  private nextRevealDeadline(limitSeconds: number | null): Date | null {
    if (!limitSeconds) {
      return null;
    }

    return new Date(Date.now() + limitSeconds * 1000);
  }

  private assertRevealDeadlineActive(turn: Pick<Turn, 'phase' | 'revealDeadlineAt'>): void {
    if (turn.phase !== TurnPhase.GUESSING || !turn.revealDeadlineAt) {
      return;
    }

    if (turn.revealDeadlineAt.getTime() <= Date.now()) {
      throw new ApiError(HttpStatus.CONFLICT, 'TURN_TIME_EXPIRED', 'Время на открытие карточки истекло');
    }
  }

  private isMaxGuessesReached(turn: { hintCount: number | null; guessesMade: number }): boolean {
    return turn.hintCount !== null && turn.guessesMade >= this.gameRulesService.maxGuesses(turn.hintCount);
  }

  private isSuggestionPayloadForCard(payload: Prisma.JsonValue, turnId: string, cardId: string): boolean {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return false;
    }

    const record = payload as Record<string, unknown>;
    return record.turnId === turnId && record.cardId === cardId;
  }

  private resolveFinish(
    currentTeam: Team,
    revealedCard: Card,
    cards: Card[]
  ): { winnerTeam: Team; reason: GameResultReason } | null {
    if (revealedCard.type === CardType.ASSASSIN && this.gameRulesService.revealRules.loseOnAssassin) {
      return {
        winnerTeam: currentTeam === Team.RED ? Team.BLUE : Team.RED,
        reason: GameResultReason.ASSASSIN_REVEALED
      };
    }

    if (cards.filter((card) => card.type === CardType.RED).every((card) => card.revealed)) {
      return {
        winnerTeam: Team.RED,
        reason: GameResultReason.ALL_TEAM_CARDS_REVEALED
      };
    }

    if (cards.filter((card) => card.type === CardType.BLUE).every((card) => card.revealed)) {
      return {
        winnerTeam: Team.BLUE,
        reason: GameResultReason.ALL_TEAM_CARDS_REVEALED
      };
    }

    return null;
  }

  private async endTurnInTransaction(
    tx: Prisma.TransactionClient,
    room: { id: string },
    game: Game,
    turn: { id: string; team: Team },
    endedAt = new Date()
  ): Promise<{ previousTeam: Team; nextTeam: Team }> {
    const nextTeam = game.currentTeam === Team.RED ? Team.BLUE : Team.RED;
    const nextSpymaster = await tx.player.findFirst({
      where: {
        roomId: room.id,
        team: nextTeam,
        role: PlayerRole.SPYMASTER
      }
    });

    if (!nextSpymaster) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'NOT_SPYMASTER', 'У следующей команды нет капитана');
    }

    await tx.turn.update({
      where: { id: turn.id },
      data: {
        phase: TurnPhase.ENDED,
        endedAt,
        revealDeadlineAt: null
      }
    });

    const nextTurn = await tx.turn.create({
      data: {
        gameId: game.id,
        team: nextTeam,
        phase: TurnPhase.WAITING_FOR_GUESSER,
        spymasterPlayerId: nextSpymaster.id
      }
    });

    await tx.game.update({
      where: { id: game.id },
      data: {
        currentTeam: nextTeam,
        currentTurnId: nextTurn.id
      }
    });

    await tx.gameEvent.create({
      data: {
        roomId: room.id,
        gameId: game.id,
        type: GameEventType.TURN_ENDED,
        payload: {
          previousTeam: game.currentTeam,
          nextTeam
        }
      }
    });

    return {
      previousTeam: game.currentTeam,
      nextTeam
    };
  }
}
