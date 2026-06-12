export interface StoredRoomSession {
  roomCode: string;
  playerId: string;
  sessionToken: string;
}

const ROOM_SESSION_STORAGE_KEY = 'secretWords.roomSession';

export function readStoredRoomSession(): StoredRoomSession | null {
  if (typeof window === 'undefined') {
    return null;
  }

  const rawValue = window.localStorage.getItem(ROOM_SESSION_STORAGE_KEY);

  if (!rawValue) {
    return null;
  }

  try {
    const value = JSON.parse(rawValue) as Partial<StoredRoomSession>;

    if (!value.roomCode || !value.playerId || !value.sessionToken) {
      return null;
    }

    return {
      roomCode: value.roomCode,
      playerId: value.playerId,
      sessionToken: value.sessionToken
    };
  } catch {
    return null;
  }
}

export function saveStoredRoomSession(session: StoredRoomSession): void {
  window.localStorage.setItem(ROOM_SESSION_STORAGE_KEY, JSON.stringify(session));
}

export function clearStoredRoomSession(): void {
  window.localStorage.removeItem(ROOM_SESSION_STORAGE_KEY);
}
