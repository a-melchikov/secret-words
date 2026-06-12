import { io, Socket } from 'socket.io-client';
import { apiConfig } from '../api/config';
import type { StoredRoomSession } from '../lib/session-storage';

export function createSocketClient(session: StoredRoomSession): Socket {
  return io(apiConfig.socketUrl, {
    autoConnect: false,
    auth: {
      roomCode: session.roomCode,
      playerId: session.playerId,
      sessionToken: session.sessionToken
    },
    reconnection: true
  });
}
