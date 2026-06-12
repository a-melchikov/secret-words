import { create } from 'zustand';
import {
  clearStoredRoomSession,
  readStoredRoomSession,
  saveStoredRoomSession,
  type StoredRoomSession
} from '../shared/lib/session-storage';

interface AppState {
  roomCode: string | null;
  playerId: string | null;
  sessionToken: string | null;
  setSession: (session: StoredRoomSession) => void;
  clearSession: () => void;
}

const storedSession = readStoredRoomSession();

export const useAppStore = create<AppState>((set) => ({
  roomCode: storedSession?.roomCode ?? null,
  playerId: storedSession?.playerId ?? null,
  sessionToken: storedSession?.sessionToken ?? null,
  setSession: (session) => {
    saveStoredRoomSession(session);
    set(session);
  },
  clearSession: () => {
    clearStoredRoomSession();
    set({ roomCode: null, playerId: null, sessionToken: null });
  }
}));
