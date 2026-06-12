import type {
  CardType,
  GameResultReason,
  GameStatus,
  PlayerRole,
  RoomStatus,
  Team,
  TurnPhase
} from '@prisma/client';

export interface RoomSummary {
  id: string;
  code: string;
  status: RoomStatus;
}

export interface PlayerSummary {
  id: string;
  displayName: string;
  color: string;
  role: PlayerRole;
  team: Team | null;
  isReady: boolean;
  isOnline: boolean;
  isHost: boolean;
}

export interface RoomSessionResponse {
  room: RoomSummary;
  player: PlayerSummary;
  sessionToken: string;
}

export interface PublicRoomResponse {
  code: string;
  status: RoomStatus;
  requiresPassword: true;
  playersCount: number;
}

export interface RoomStateResponse {
  room: RoomSummary;
  me: PlayerSummary;
  players: PlayerSummary[];
  game: GameState | null;
}

export interface GameState {
  id: string;
  status: GameStatus;
  boardSize: number;
  currentTeam: Team;
  winnerTeam: Team | null;
  resultReason: GameResultReason | null;
  finishedAt: string | null;
  startedAt: string;
  score: GameScore;
  currentTurn: TurnState | null;
  cards: CardState[];
}

export interface GameScore {
  redTotal: number;
  redRevealed: number;
  blueTotal: number;
  blueRevealed: number;
}

export interface TurnState {
  id: string;
  team: Team;
  phase: TurnPhase;
  spymasterPlayerId: string;
  guesserPlayerId: string | null;
  hintWord: string | null;
  hintCount: number | null;
  guessesMade: number;
}

export interface CardState {
  id: string;
  position: number;
  word: string;
  revealed: boolean;
  revealedByPlayerId: string | null;
  revealedAt: string | null;
  cardType?: CardType;
}
