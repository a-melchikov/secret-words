import type { PlayerRole, RoomStatus, Team } from '@prisma/client';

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
