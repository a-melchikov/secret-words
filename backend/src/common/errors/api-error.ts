import { HttpException, HttpStatus } from '@nestjs/common';

export type ApiErrorCode =
  | 'ROOM_NOT_FOUND'
  | 'ROOM_PASSWORD_REQUIRED'
  | 'ROOM_PASSWORD_INVALID'
  | 'ROOM_NOT_IN_LOBBY'
  | 'PLAYER_NOT_FOUND'
  | 'PLAYER_NAME_TAKEN'
  | 'NOT_HOST'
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
