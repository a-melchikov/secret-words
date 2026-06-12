import { apiConfig } from './config';
import type { StoredRoomSession } from '../lib/session-storage';

export const PLAYER_COLORS = ['blue', 'green', 'red', 'yellow', 'purple', 'orange', 'pink', 'teal'] as const;

export type PlayerColor = (typeof PLAYER_COLORS)[number];
export type RoomStatus = 'LOBBY' | 'IN_PROGRESS' | 'FINISHED' | 'ABANDONED';
export type Team = 'RED' | 'BLUE';
export type PlayerRole = 'PLAYER' | 'SPYMASTER' | 'SPECTATOR';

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
  createRoom(input: { password: string; hostName: string; hostColor: PlayerColor }) {
    return request<RoomSessionResponse>('/rooms', {
      method: 'POST',
      body: JSON.stringify(input)
    });
  },

  getPublicRoom(code: string) {
    return request<PublicRoomResponse>(`/rooms/${code}/public`);
  },

  joinRoom(code: string, input: { password: string; displayName: string; color: PlayerColor }) {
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

  leaveLobby(session: StoredRoomSession) {
    return request<{ ok: true }>(`/rooms/${session.roomCode}/leave-lobby`, {
      method: 'POST',
      headers: authHeaders(session)
    });
  }
};
