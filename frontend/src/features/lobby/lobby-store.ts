import { create } from 'zustand';
import type { RoomStateResponse } from '../../shared/api/rooms';

export type SocketStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'auth-error';

interface LobbyState {
  roomState: RoomStateResponse | null;
  socketStatus: SocketStatus;
  error: string | null;
  setRoomState: (roomState: RoomStateResponse | null) => void;
  setSocketStatus: (socketStatus: SocketStatus) => void;
  setError: (error: string | null) => void;
  resetLobby: () => void;
}

export const useLobbyStore = create<LobbyState>((set) => ({
  roomState: null,
  socketStatus: 'idle',
  error: null,
  setRoomState: (roomState) => set({ roomState }),
  setSocketStatus: (socketStatus) => set({ socketStatus }),
  setError: (error) => set({ error }),
  resetLobby: () => set({ roomState: null, socketStatus: 'idle', error: null })
}));
