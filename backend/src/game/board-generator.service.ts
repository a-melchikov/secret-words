import { Injectable } from '@nestjs/common';
import { CardType, Team } from '@prisma/client';
import { randomInt } from 'node:crypto';

export interface GeneratedCard {
  position: number;
  word: string;
  type: CardType;
}

const BOARD_SIZE = 5;
const CARDS_COUNT = BOARD_SIZE * BOARD_SIZE;
const FIRST_TEAM_CARDS = 9;
const SECOND_TEAM_CARDS = 8;
const NEUTRAL_CARDS = 7;
const ASSASSIN_CARDS = 1;

@Injectable()
export class BoardGeneratorService {
  generate(words: string[], firstTeam: Team): GeneratedCard[] {
    const secondTeam = firstTeam === Team.RED ? Team.BLUE : Team.RED;
    const cardTypes = this.shuffle([
      ...Array<CardType>(FIRST_TEAM_CARDS).fill(firstTeam === Team.RED ? CardType.RED : CardType.BLUE),
      ...Array<CardType>(SECOND_TEAM_CARDS).fill(secondTeam === Team.RED ? CardType.RED : CardType.BLUE),
      ...Array<CardType>(NEUTRAL_CARDS).fill(CardType.NEUTRAL),
      ...Array<CardType>(ASSASSIN_CARDS).fill(CardType.ASSASSIN)
    ]);
    const shuffledWords = this.shuffle(words);

    return Array.from({ length: CARDS_COUNT }, (_, position) => ({
      position,
      word: shuffledWords[position],
      type: cardTypes[position]
    }));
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
