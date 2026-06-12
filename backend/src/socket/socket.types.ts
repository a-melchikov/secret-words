import type { RoomStateResponse } from '../rooms/rooms.types';

export interface SocketAuthData {
  roomCode: string;
  playerId: string;
  sessionToken: string;
}

export interface SocketClientData {
  roomCode: string;
  playerId: string;
}

export interface SocketErrorPayload {
  code: string;
  message: string;
  details: Record<string, unknown>;
}

export type SocketAck<T = unknown> =
  | { ok: true; data?: T }
  | { ok: false; error: SocketErrorPayload };

export type RoomStateAck = SocketAck<RoomStateResponse>;
