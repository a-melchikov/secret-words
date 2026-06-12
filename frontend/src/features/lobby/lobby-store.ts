import { create } from 'zustand';
import type { RoomStateResponse } from '../../shared/api/rooms';

export type SocketStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'auth-error';

interface LobbyState {
  roomState: RoomStateResponse | null;
  socketStatus: SocketStatus;
  error: string | null;
  lastGameStartedAt: number | null;
  setRoomState: (roomState: RoomStateResponse | null) => void;
  setSocketStatus: (socketStatus: SocketStatus) => void;
  setError: (error: string | null) => void;
  markGameStarted: () => void;
  resetLobby: () => void;
}

export const useLobbyStore = create<LobbyState>((set) => ({
  roomState: null,
  socketStatus: 'idle',
  error: null,
  lastGameStartedAt: null,
  setRoomState: (roomState) => set({ roomState }),
  setSocketStatus: (socketStatus) => set({ socketStatus }),
  setError: (error) => set({ error }),
  markGameStarted: () => set({ lastGameStartedAt: Date.now() }),
  resetLobby: () => set({ roomState: null, socketStatus: 'idle', error: null, lastGameStartedAt: null })
}));
