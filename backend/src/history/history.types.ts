import type { CardType, GameEventType, GameResultReason, Team } from '@prisma/client';

export interface HistoryEventResponse {
  type: GameEventType;
  text: string;
  createdAt: string;
}

export interface FinalBoardCardResponse {
  id: string;
  position: number;
  word: string;
  cardType: CardType;
  revealed: boolean;
}

export interface GameHistoryResponse {
  gameId: string;
  winnerTeam: Team | null;
  resultReason: GameResultReason | null;
  events: HistoryEventResponse[];
  finalBoard?: FinalBoardCardResponse[];
}
