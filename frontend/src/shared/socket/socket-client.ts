import { io, Socket } from 'socket.io-client';
import { apiConfig } from '../api/config';

export function createSocketClient(): Socket {
  return io(apiConfig.socketUrl, {
    autoConnect: false
  });
}
