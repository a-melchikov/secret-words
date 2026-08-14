import { HttpException, HttpStatus } from '@nestjs/common';

export type ApiErrorCode =
  | 'ROOM_NOT_FOUND'
  | 'ROOM_PASSWORD_REQUIRED'
  | 'ROOM_PASSWORD_INVALID'
  | 'ROOM_NOT_IN_LOBBY'
  | 'PLAYER_NOT_FOUND'
  | 'PLAYER_NAME_TAKEN'
  | 'NOT_HOST'
  | 'NOT_YOUR_TURN'
  | 'NOT_SPYMASTER'
  | 'NOT_SELECTED_GUESSER'
  | 'INVALID_HINT'
  | 'CARD_ALREADY_REVEALED'
  | 'MAX_GUESSES_REACHED'
  | 'TURN_TIME_EXPIRED'
  | 'GAME_NOT_STARTED'
  | 'GAME_ALREADY_FINISHED'
  | 'CHAT_FORBIDDEN'
  | 'RATE_LIMITED'
  | 'VALIDATION_ERROR';

export interface ApiErrorResponse {
  code: ApiErrorCode;
  message: string;
  details: Record<string, unknown>;
}

export class ApiError extends HttpException {
  constructor(status: HttpStatus, code: ApiErrorCode, message: string, details: Record<string, unknown> = {}) {
    super({ code, message, details } satisfies ApiErrorResponse, status);
  }
}
