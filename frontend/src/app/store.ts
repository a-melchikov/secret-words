import { create } from 'zustand';

interface AppState {
  roomCode: string | null;
  playerId: string | null;
  sessionToken: string | null;
  setSession: (session: { roomCode: string; playerId: string; sessionToken: string }) => void;
  clearSession: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  roomCode: null,
  playerId: null,
  sessionToken: null,
  setSession: (session) => set(session),
  clearSession: () => set({ roomCode: null, playerId: null, sessionToken: null })
}));
