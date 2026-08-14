import type {
  CardType,
  DictionaryCategory,
  DictionaryDifficulty,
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
  isPublic: boolean;
  requiresPassword: boolean;
  wordCategory: DictionaryCategory | null;
  difficulty: DictionaryDifficulty;
  revealTimeLimitSeconds: number | null;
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
  isPublic: boolean;
  requiresPassword: boolean;
  wordCategory: DictionaryCategory | null;
  difficulty: DictionaryDifficulty;
  revealTimeLimitSeconds: number | null;
  playersCount: number;
}

export interface PublicRoomListItem extends PublicRoomResponse {
  createdAt: string;
  lastActivityAt: string;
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
  revealDeadlineAt: string | null;
}

export interface CardState {
  id: string;
  position: number;
  word: string;
  revealed: boolean;
  revealedByPlayerId: string | null;
  revealedAt: string | null;
  suggestionCount?: number;
  suggestedByMe?: boolean;
  cardType?: CardType;
}
