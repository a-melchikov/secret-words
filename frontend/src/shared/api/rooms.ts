import { apiConfig } from './config';
import type { StoredRoomSession } from '../lib/session-storage';

export const PLAYER_COLORS = ['blue', 'green', 'red', 'yellow', 'purple', 'orange', 'pink', 'teal'] as const;

export type PlayerColor = (typeof PLAYER_COLORS)[number];
export type RoomStatus = 'LOBBY' | 'IN_PROGRESS' | 'FINISHED' | 'ABANDONED';
export type GameStatus = 'IN_PROGRESS' | 'FINISHED' | 'ABANDONED';
export type Team = 'RED' | 'BLUE';
export type PlayerRole = 'PLAYER' | 'SPYMASTER' | 'SPECTATOR';
export type CardType = 'RED' | 'BLUE' | 'NEUTRAL' | 'ASSASSIN';
export type TurnPhase = 'WAITING_FOR_GUESSER' | 'WAITING_FOR_HINT' | 'GUESSING' | 'ENDED';
export type DictionaryCategory =
  | 'GENERAL'
  | 'ANIMALS'
  | 'PLACES'
  | 'FOOD'
  | 'SPORT'
  | 'CINEMA'
  | 'LITERATURE'
  | 'HISTORY'
  | 'SCIENCE'
  | 'IT'
  | 'MYTHOLOGY'
  | 'BRANDS';
export type DictionaryDifficulty = 'EASY' | 'MEDIUM' | 'HARD';
export const DICTIONARY_CATEGORIES: DictionaryCategory[] = [
  'GENERAL',
  'ANIMALS',
  'PLACES',
  'FOOD',
  'SPORT',
  'CINEMA',
  'LITERATURE',
  'HISTORY',
  'SCIENCE',
  'IT',
  'MYTHOLOGY',
  'BRANDS'
];
export const DICTIONARY_DIFFICULTIES: DictionaryDifficulty[] = ['EASY', 'MEDIUM', 'HARD'];
export const REVEAL_TIME_LIMIT_OPTIONS = [15, 30, 45, 60, 90, 120] as const;
export type GameResultReason = 'ALL_TEAM_CARDS_REVEALED' | 'ASSASSIN_REVEALED' | 'MANUAL_END' | 'ABANDONED';
export type ChatChannel = 'GLOBAL' | 'TEAM';
export type GameEventType =
  | 'ROOM_CREATED'
  | 'PLAYER_JOINED'
  | 'PLAYER_DISCONNECTED'
  | 'PLAYER_RECONNECTED'
  | 'PLAYER_READY_CHANGED'
  | 'TEAM_CHANGED'
  | 'SPYMASTER_SELECTED'
  | 'HOST_CHANGED'
  | 'GAME_STARTED'
  | 'GUESSER_SELECTED'
  | 'HINT_GIVEN'
  | 'CARD_REVEAL_REQUESTED'
  | 'CARD_REVEAL_SUGGESTED'
  | 'CARD_REVEALED'
  | 'TURN_ENDED'
  | 'CHAT_MESSAGE_SENT'
  | 'GAME_FINISHED';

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

export interface ChatMessage {
  id: string;
  scope: ChatChannel;
  team: Team | null;
  playerTeam: Team | null;
  playerId: string;
  displayName: string;
  text: string;
  createdAt: string;
}

export interface HistoryEvent {
  type: GameEventType;
  text: string;
  createdAt: string;
}

export interface FinalBoardCard {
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
  events: HistoryEvent[];
  finalBoard?: FinalBoardCard[];
}

interface ApiErrorBody {
  code?: string;
  message?: string;
  details?: unknown;
}

export class RoomsApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
    readonly details: unknown
  ) {
    super(message);
    this.name = 'RoomsApiError';
  }
}

const apiErrorMessages: Record<string, string> = {
  ROOM_NOT_FOUND: 'Комната не найдена',
  ROOM_PASSWORD_REQUIRED: 'Введите пароль комнаты',
  ROOM_PASSWORD_INVALID: 'Неверный пароль комнаты',
  ROOM_NOT_IN_LOBBY: 'Комната уже не в лобби',
  PLAYER_NOT_FOUND: 'Сессия игрока не найдена',
  PLAYER_NAME_TAKEN: 'Это имя уже занято в комнате',
  TURN_TIME_EXPIRED: 'Время на открытие карточки истекло',
  CHAT_FORBIDDEN: 'В этот чат сейчас писать нельзя',
  RATE_LIMITED: 'Слишком много действий, попробуйте чуть позже',
  VALIDATION_ERROR: 'Проверьте заполненные поля'
};

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${apiConfig.apiUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers
    }
  });

  const body = (await response.json().catch(() => null)) as ApiErrorBody | T | null;

  if (!response.ok) {
    const errorBody = body as ApiErrorBody | null;
    const code = errorBody?.code ?? 'UNKNOWN_ERROR';
    const message = apiErrorMessages[code] ?? errorBody?.message ?? 'Не удалось выполнить запрос';

    throw new RoomsApiError(code, message, response.status, errorBody?.details ?? {});
  }

  return body as T;
}

function authHeaders(session: StoredRoomSession): HeadersInit {
  return {
    Authorization: `Bearer ${session.sessionToken}`,
    'X-Room-Code': session.roomCode,
    'X-Player-Id': session.playerId
  };
}

export const roomsApi = {
  createRoom(input: {
    isPublic: boolean;
    password?: string;
    hostName: string;
    hostColor: PlayerColor;
    wordCategory?: DictionaryCategory | null;
    difficulty?: DictionaryDifficulty;
    revealTimeLimitSeconds?: number | null;
  }) {
    return request<RoomSessionResponse>('/rooms', {
      method: 'POST',
      body: JSON.stringify(input)
    });
  },

  listPublicRooms() {
    return request<PublicRoomListItem[]>('/rooms');
  },

  getPublicRoom(code: string) {
    return request<PublicRoomResponse>(`/rooms/${code}/public`);
  },

  joinRoom(code: string, input: { password?: string; displayName: string; color: PlayerColor }) {
    return request<RoomSessionResponse>(`/rooms/${code}/join`, {
      method: 'POST',
      body: JSON.stringify(input)
    });
  },

  reconnect(session: StoredRoomSession) {
    return request<{ ok: true; roomState: RoomStateResponse }>(`/rooms/${session.roomCode}/reconnect`, {
      method: 'POST',
      body: JSON.stringify({
        playerId: session.playerId,
        sessionToken: session.sessionToken
      })
    });
  },

  getMe(session: StoredRoomSession) {
    return request<RoomStateResponse>(`/rooms/${session.roomCode}/me`, {
      headers: authHeaders(session)
    });
  },

  getRoomState(session: StoredRoomSession) {
    return request<RoomStateResponse>(`/rooms/${session.roomCode}/state`, {
      headers: authHeaders(session)
    });
  },

  getRoomChat(session: StoredRoomSession, limit = 100) {
    return request<ChatMessage[]>(`/rooms/${session.roomCode}/chat?limit=${limit}`, {
      headers: authHeaders(session)
    });
  },

  leaveLobby(session: StoredRoomSession) {
    return request<{ ok: true }>(`/rooms/${session.roomCode}/leave-lobby`, {
      method: 'POST',
      headers: authHeaders(session)
    });
  },

  getGameHistory(session: StoredRoomSession, gameId: string) {
    return request<GameHistoryResponse>(`/games/${gameId}/history`, {
      headers: authHeaders(session)
    });
  }
};
