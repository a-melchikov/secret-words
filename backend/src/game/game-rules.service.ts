import { HttpStatus, Injectable } from '@nestjs/common';
import { CardType, PlayerRole, Team, TurnPhase, type Card, type Game, type Player, type Turn } from '@prisma/client';
import { ApiError } from '../common/errors/api-error';

export interface RevealRuleConfig {
  endTurnOnOpponentCard: boolean;
  endTurnOnNeutralCard: boolean;
  loseOnAssassin: boolean;
  maxGuessesMode: 'HINT_PLUS_ONE';
}

export interface HintValidationInput {
  hintWord: string;
  hintCount: number;
  boardWords: string[];
  ownClosedCardsCount: number;
}

export const MVP_REVEAL_RULES: RevealRuleConfig = {
  endTurnOnOpponentCard: false,
  endTurnOnNeutralCard: false,
  loseOnAssassin: true,
  maxGuessesMode: 'HINT_PLUS_ONE'
};

@Injectable()
export class GameRulesService {
  readonly revealRules = MVP_REVEAL_RULES;

  assertCurrentTeamSpymaster(game: Game, turn: Turn, player: Player): void {
    if (player.role !== PlayerRole.SPYMASTER || player.team !== game.currentTeam || player.id !== turn.spymasterPlayerId) {
      throw new ApiError(HttpStatus.FORBIDDEN, 'NOT_SPYMASTER', 'Действие доступно только капитану текущей команды');
    }
  }

  assertCanSelectGuesser(game: Game, turn: Turn, spymaster: Player, guesser: Player, currentGuesser: Player | null): void {
    this.assertCurrentTeamSpymaster(game, turn, spymaster);

    const canReplaceOfflineGuesser = turn.phase === TurnPhase.GUESSING && currentGuesser?.isOnline === false;

    if (turn.phase !== TurnPhase.WAITING_FOR_GUESSER && !canReplaceOfflineGuesser) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'NOT_YOUR_TURN', 'Сейчас нельзя выбрать угадывающего');
    }

    if (guesser.team !== game.currentTeam || guesser.role !== PlayerRole.PLAYER) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'NOT_SELECTED_GUESSER', 'Угадывающий должен быть игроком текущей команды');
    }

    if (guesser.id === spymaster.id) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'NOT_SELECTED_GUESSER', 'Капитан не может быть угадывающим');
    }

    if (!guesser.isOnline) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'NOT_SELECTED_GUESSER', 'Угадывающий должен быть online');
    }
  }

  assertCanGiveHint(game: Game, turn: Turn, player: Player): void {
    this.assertCurrentTeamSpymaster(game, turn, player);

    if (turn.phase !== TurnPhase.WAITING_FOR_HINT || !turn.guesserPlayerId) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'NOT_YOUR_TURN', 'Сейчас нельзя дать подсказку');
    }
  }

  validateHint(input: HintValidationInput): void {
    const normalizedHintWord = this.normalizeWord(input.hintWord);

    if (!normalizedHintWord || /\s/.test(input.hintWord.trim())) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_HINT', 'Подсказка должна быть одним словом');
    }

    if (!Number.isInteger(input.hintCount) || input.hintCount < 1 || input.hintCount > 25) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_HINT', 'Число подсказки должно быть от 1 до 25');
    }

    if (input.hintCount > input.ownClosedCardsCount) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_HINT', 'Число больше количества закрытых карточек команды');
    }

    const normalizedBoardWords = new Set(input.boardWords.map((word) => this.normalizeWord(word)));

    if (normalizedBoardWords.has(normalizedHintWord)) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_HINT', 'Подсказка не должна совпадать со словом на поле');
    }

    if (input.boardWords.some((word) => this.areLikelyCognates(input.hintWord, word))) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_HINT', 'Подсказка не должна быть однокоренной со словом на поле');
    }
  }

  assertCanRevealCard(game: Game, turn: Turn, player: Player, card: Card): void {
    if (player.role === PlayerRole.SPYMASTER) {
      throw new ApiError(HttpStatus.FORBIDDEN, 'NOT_SELECTED_GUESSER', 'Капитан не открывает карточки');
    }

    if (player.id !== turn.guesserPlayerId) {
      throw new ApiError(HttpStatus.FORBIDDEN, 'NOT_SELECTED_GUESSER', 'Открывать карточки может только выбранный угадывающий');
    }

    if (player.team !== game.currentTeam) {
      throw new ApiError(HttpStatus.FORBIDDEN, 'NOT_YOUR_TURN', 'Сейчас ходит другая команда');
    }

    if (turn.phase !== TurnPhase.GUESSING || turn.hintCount === null) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'NOT_YOUR_TURN', 'Сейчас нельзя открывать карточки');
    }

    if (card.revealed) {
      throw new ApiError(HttpStatus.CONFLICT, 'CARD_ALREADY_REVEALED', 'Карточка уже открыта');
    }

    if (turn.guessesMade >= this.maxGuesses(turn.hintCount)) {
      throw new ApiError(HttpStatus.CONFLICT, 'MAX_GUESSES_REACHED', 'Лимит открытий за ход исчерпан');
    }
  }

  shouldEndTurnAfterReveal(cardType: CardType, currentTeam: Team): boolean {
    if (cardType === CardType.NEUTRAL) {
      return this.revealRules.endTurnOnNeutralCard;
    }

    if (
      (currentTeam === Team.RED && cardType === CardType.BLUE) ||
      (currentTeam === Team.BLUE && cardType === CardType.RED)
    ) {
      return this.revealRules.endTurnOnOpponentCard;
    }

    return false;
  }

  maxGuesses(hintCount: number): number {
    return this.revealRules.maxGuessesMode === 'HINT_PLUS_ONE' ? hintCount + 1 : hintCount;
  }

  normalizeWord(word: string): string {
    return word.trim().toLocaleLowerCase('ru-RU').replaceAll('ё', 'е');
  }

  private areLikelyCognates(firstWord: string, secondWord: string): boolean {
    const firstStem = this.stemRussianWord(firstWord);
    const secondStem = this.stemRussianWord(secondWord);

    if (firstStem.length < 3 || secondStem.length < 3) {
      return false;
    }

    if (firstStem === secondStem) {
      return true;
    }

    const shorterStem = firstStem.length < secondStem.length ? firstStem : secondStem;
    const longerStem = firstStem.length < secondStem.length ? secondStem : firstStem;

    if (shorterStem.length >= 3 && longerStem.startsWith(shorterStem)) {
      return true;
    }

    const firstSkeleton = this.removeRussianVowels(firstStem);
    const secondSkeleton = this.removeRussianVowels(secondStem);

    return firstSkeleton.length >= 3 && firstSkeleton === secondSkeleton;
  }

  private stemRussianWord(word: string): string {
    const normalizedWord = this.normalizeWord(word).replace(/[^а-яa-z0-9]/gi, '');
    const endings = [
      'иями',
      'ями',
      'ами',
      'ского',
      'скому',
      'скими',
      'ских',
      'ская',
      'ское',
      'ские',
      'ский',
      'ской',
      'ого',
      'ему',
      'ому',
      'ыми',
      'ими',
      'ах',
      'ях',
      'ам',
      'ям',
      'ом',
      'ем',
      'ой',
      'ей',
      'ую',
      'юю',
      'ая',
      'яя',
      'ое',
      'ее',
      'ые',
      'ие',
      'ый',
      'ий',
      'а',
      'я',
      'ы',
      'и',
      'е',
      'у',
      'ю',
      'о'
    ];

    for (const ending of endings) {
      if (normalizedWord.endsWith(ending) && normalizedWord.length - ending.length >= 3) {
        return normalizedWord.slice(0, -ending.length);
      }
    }

    return normalizedWord;
  }

  private removeRussianVowels(word: string): string {
    return word.replace(/[аеёиоуыэюя]/g, '');
  }
}
