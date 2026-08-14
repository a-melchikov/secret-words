import { HttpException, HttpStatus, OnModuleDestroy } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer
} from '@nestjs/websockets';
import { ChatChannel, DictionaryCategory, DictionaryDifficulty, Team } from '@prisma/client';
import { Server, Socket } from 'socket.io';
import { ChatService } from '../chat/chat.service';
import type { ChatMessageResponse } from '../chat/chat.types';
import { ApiError, type ApiErrorResponse } from '../common/errors/api-error';
import { GameService } from '../game/game.service';
import { HostTransferService } from '../presence/host-transfer.service';
import { PlayerSessionService } from '../players/player-session.service';
import { PresenceService } from '../presence/presence.service';
import { RoomsService } from '../rooms/rooms.service';
import { RevealTimerService } from './reveal-timer.service';
import type { RoomStateAck, SocketAck, SocketAuthData, SocketClientData, SocketErrorPayload } from './socket.types';

const ROOM_EVENT_STATE = 'room:state';
const ROOM_EVENT_PLAYER_PRESENCE_CHANGED = 'room:player-presence-changed';
const ROOM_EVENT_HOST_CHANGED = 'room:host-changed';
const GAME_EVENT_STARTED = 'game:started';
const GAME_EVENT_GUESSER_SELECTED = 'game:guesser-selected';
const GAME_EVENT_HINT_GIVEN = 'game:hint-given';
const GAME_EVENT_CARD_REVEALED = 'game:card-revealed';
const GAME_EVENT_TURN_ENDED = 'game:turn-ended';
const GAME_EVENT_FINISHED = 'game:finished';
const GAME_EVENT_ERROR = 'game:error';
const CHAT_EVENT_MESSAGE = 'chat:message';
const SOCKET_EVENT_ERROR = 'error';

@WebSocketGateway({
  cors: {
    origin: true
  }
})
export class LobbyGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect, OnModuleDestroy {
  @WebSocketServer()
  private server!: Server;

  private unregisterHostTransferListener: (() => void) | null = null;
  private unregisterRevealTimerListener: (() => void) | null = null;

  constructor(
    private readonly chatService: ChatService,
    private readonly gameService: GameService,
    private readonly hostTransferService: HostTransferService,
    private readonly playerSessionService: PlayerSessionService,
    private readonly presenceService: PresenceService,
    private readonly revealTimerService: RevealTimerService,
    private readonly roomsService: RoomsService
  ) {}

  afterInit(server: Server): void {
    this.unregisterHostTransferListener = this.hostTransferService.registerListener(async (result) => {
      this.server.to(this.roomName(result.roomCode)).emit(ROOM_EVENT_HOST_CHANGED, {
        oldHostPlayerId: result.oldHostPlayerId,
        newHostPlayerId: result.newHostPlayerId
      });
      await this.broadcastRoomState(result.roomCode);
    });
    this.unregisterRevealTimerListener = this.revealTimerService.registerListener(async (result) => {
      this.server.to(this.roomName(result.roomCode)).emit(GAME_EVENT_TURN_ENDED, result.event);
      await this.broadcastRoomState(result.roomCode);
    });

    server.use(async (client, next) => {
      try {
        const auth = this.parseAuth(client.handshake.auth);
        const session = await this.playerSessionService.authenticate(auth.roomCode, auth.playerId, auth.sessionToken);
        client.data = {
          roomCode: session.room.code,
          playerId: session.player.id
        } satisfies SocketClientData;
        next();
      } catch (error) {
        const payload = this.toErrorPayload(error);
        const connectError = new Error(payload.message) as Error & { data?: SocketErrorPayload };
        connectError.data = payload;
        next(connectError);
      }
    });
  }

  onModuleDestroy(): void {
    this.unregisterHostTransferListener?.();
    this.unregisterRevealTimerListener?.();
  }

  async handleConnection(client: Socket): Promise<void> {
    try {
      const session = this.getClientData(client);

      await client.join(this.roomName(session.roomCode));
      await client.join(this.playerRoomName(session.playerId));
      await this.presenceService.markConnected(session.roomCode, session.playerId, client.id);
      const presence = await this.roomsService.markPlayerOnline(session.roomCode, session.playerId);

      if (presence.isHost) {
        await this.hostTransferService.cancel(session.roomCode);
      } else {
        await this.hostTransferService.transferDueHostForRoom(session.roomCode);
      }

      if (presence.changed) {
        this.server.to(this.roomName(session.roomCode)).emit(ROOM_EVENT_PLAYER_PRESENCE_CHANGED, {
          playerId: session.playerId,
          isOnline: true
        });
      }

      await this.broadcastRoomState(session.roomCode);
    } catch (error) {
      this.emitError(client, error);
      client.disconnect(true);
    }
  }

  async handleDisconnect(client: Socket): Promise<void> {
    const presenceData = await this.presenceService.markDisconnected(client.id);

    if (!presenceData) {
      return;
    }

    const isStillOnline = await this.presenceService.isPlayerOnline(presenceData.roomCode, presenceData.playerId);

    if (!isStillOnline) {
      try {
        const presence = await this.roomsService.markPlayerOffline(presenceData.roomCode, presenceData.playerId);

        if (presence.changed) {
          this.server.to(this.roomName(presenceData.roomCode)).emit(ROOM_EVENT_PLAYER_PRESENCE_CHANGED, {
            playerId: presenceData.playerId,
            isOnline: false
          });
        }

        if (presence.isHost) {
          await this.hostTransferService.schedule(presenceData.roomCode, presenceData.playerId);
        }
      } catch {
        return;
      }
    }

    await this.broadcastRoomState(presenceData.roomCode);
  }

  @SubscribeMessage('room:join-socket')
  async joinSocket(@ConnectedSocket() client: Socket, @MessageBody() payload: unknown): Promise<RoomStateAck> {
    return this.runAction(client, async (session) => {
      const roomCode = this.readOptionalString(payload, 'roomCode')?.toUpperCase();

      if (roomCode && roomCode !== session.roomCode) {
        throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Socket подключён к другой комнате');
      }

      await client.join(this.roomName(session.roomCode));
      await this.presenceService.markConnected(session.roomCode, session.playerId, client.id);
      const presence = await this.roomsService.markPlayerOnline(session.roomCode, session.playerId);

      if (presence.isHost) {
        await this.hostTransferService.cancel(session.roomCode);
      } else {
        await this.hostTransferService.transferDueHostForRoom(session.roomCode);
      }

      if (presence.changed) {
        this.server.to(this.roomName(session.roomCode)).emit(ROOM_EVENT_PLAYER_PRESENCE_CHANGED, {
          playerId: session.playerId,
          isOnline: true
        });
      }

      await this.broadcastRoomState(session.roomCode);
      return this.roomsService.buildRoomStateForPlayer(session.roomCode, session.playerId);
    });
  }

  @SubscribeMessage('room:state')
  async getRoomState(@ConnectedSocket() client: Socket): Promise<RoomStateAck> {
    return this.runAction(client, (session) =>
      this.roomsService.buildRoomStateForPlayer(session.roomCode, session.playerId)
    );
  }

  @SubscribeMessage('room:set-ready')
  async setReady(@ConnectedSocket() client: Socket, @MessageBody() payload: unknown): Promise<RoomStateAck> {
    return this.runAction(client, async (session) => {
      const ready = this.readBoolean(payload, 'ready');
      const state = await this.roomsService.setReady(session.roomCode, session.playerId, ready);
      await this.broadcastRoomState(session.roomCode);
      return state;
    });
  }

  @SubscribeMessage('room:change-team')
  async changeTeam(@ConnectedSocket() client: Socket, @MessageBody() payload: unknown): Promise<RoomStateAck> {
    return this.runAction(client, async (session) => {
      const team = this.readNullableTeam(payload, 'team');
      const state = await this.roomsService.changeTeam(session.roomCode, session.playerId, team);
      await this.broadcastRoomState(session.roomCode);
      return state;
    });
  }

  @SubscribeMessage('room:become-spymaster')
  async becomeSpymaster(@ConnectedSocket() client: Socket, @MessageBody() payload: unknown): Promise<RoomStateAck> {
    return this.runAction(client, async (session) => {
      const team = this.readTeam(payload, 'team');
      const state = await this.roomsService.becomeSpymaster(session.roomCode, session.playerId, team);
      await this.broadcastRoomState(session.roomCode);
      return state;
    });
  }

  @SubscribeMessage('room:set-spymaster')
  async setSpymaster(@ConnectedSocket() client: Socket, @MessageBody() payload: unknown): Promise<RoomStateAck> {
    return this.runAction(client, async (session) => {
      const team = this.readTeam(payload, 'team');
      const playerId = this.readString(payload, 'playerId');
      const state = await this.roomsService.setSpymaster(session.roomCode, session.playerId, playerId, team);
      await this.broadcastRoomState(session.roomCode);
      return state;
    });
  }

  @SubscribeMessage('room:kick-player')
  async kickPlayer(@ConnectedSocket() client: Socket, @MessageBody() payload: unknown): Promise<RoomStateAck> {
    return this.runAction(client, async (session) => {
      const playerId = this.readString(payload, 'playerId');
      const state = await this.roomsService.kickPlayer(session.roomCode, session.playerId, playerId);
      await this.broadcastRoomState(session.roomCode);
      return state;
    });
  }

  @SubscribeMessage('room:update-settings')
  async updateSettings(@ConnectedSocket() client: Socket, @MessageBody() payload: unknown): Promise<RoomStateAck> {
    return this.runAction(client, async (session) => {
      const state = await this.roomsService.updateSettings(session.roomCode, session.playerId, {
        wordCategory: this.readOptionalDictionaryCategory(payload, 'wordCategory'),
        difficulty: this.readOptionalDifficulty(payload),
        revealTimeLimitSeconds: this.readOptionalRevealTimeLimit(payload, 'revealTimeLimitSeconds')
      });
      await this.broadcastRoomState(session.roomCode);
      return state;
    });
  }

  @SubscribeMessage('room:start-game')
  async startGame(@ConnectedSocket() client: Socket): Promise<RoomStateAck> {
    return this.runAction(client, async (session) => {
      const state = await this.gameService.startGame(session.roomCode, session.playerId);

      if (state.game) {
        this.server.to(this.roomName(session.roomCode)).emit(GAME_EVENT_STARTED, {
          gameId: state.game.id,
          boardSize: state.game.boardSize,
          currentTeam: state.game.currentTeam
        });
      }

      await this.broadcastRoomState(session.roomCode);
      return state;
    });
  }

  @SubscribeMessage('game:select-guesser')
  async selectGuesser(@ConnectedSocket() client: Socket, @MessageBody() payload: unknown): Promise<RoomStateAck> {
    return this.runAction(client, async (session) => {
      const playerId = this.readString(payload, 'playerId');
      const result = await this.gameService.selectGuesser(session.roomCode, session.playerId, playerId);
      this.server.to(this.roomName(session.roomCode)).emit(GAME_EVENT_GUESSER_SELECTED, result.event);
      await this.broadcastRoomState(session.roomCode);
      return result.state;
    });
  }

  @SubscribeMessage('game:give-hint')
  async giveHint(@ConnectedSocket() client: Socket, @MessageBody() payload: unknown): Promise<RoomStateAck> {
    return this.runAction(client, async (session) => {
      const word = this.readString(payload, 'word');
      const count = this.readPositiveInteger(payload, 'count');
      const result = await this.gameService.giveHint(session.roomCode, session.playerId, word, count);
      this.server.to(this.roomName(session.roomCode)).emit(GAME_EVENT_HINT_GIVEN, result.event);
      await this.revealTimerService.scheduleFromState(result.state);
      await this.broadcastRoomState(session.roomCode);
      return result.state;
    });
  }

  @SubscribeMessage('game:request-card-reveal')
  async requestCardReveal(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: unknown
  ): Promise<SocketAck<{ cardId: string; word: string }>> {
    return this.runAction(client, async (session) => {
      const cardId = this.readString(payload, 'cardId');
      return this.gameService.requestCardReveal(session.roomCode, session.playerId, cardId);
    });
  }

  @SubscribeMessage('game:suggest-card-reveal')
  async suggestCardReveal(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: unknown
  ): Promise<RoomStateAck> {
    return this.runAction(client, async (session) => {
      const cardId = this.readString(payload, 'cardId');
      const result = await this.gameService.suggestCardReveal(session.roomCode, session.playerId, cardId);
      await this.broadcastRoomState(session.roomCode);
      return result.state;
    });
  }

  @SubscribeMessage('game:confirm-card-reveal')
  async confirmCardReveal(@ConnectedSocket() client: Socket, @MessageBody() payload: unknown): Promise<RoomStateAck> {
    return this.runAction(client, async (session) => {
      const cardId = this.readString(payload, 'cardId');
      const result = await this.gameService.confirmCardReveal(session.roomCode, session.playerId, cardId);
      this.server.to(this.roomName(session.roomCode)).emit(GAME_EVENT_CARD_REVEALED, result.revealed);

      if (result.turnEnded) {
        this.server.to(this.roomName(session.roomCode)).emit(GAME_EVENT_TURN_ENDED, result.turnEnded);
      }

      if (result.finished) {
        this.server.to(this.roomName(session.roomCode)).emit(GAME_EVENT_FINISHED, result.finished);
      }

      await this.revealTimerService.scheduleFromState(result.state);
      await this.broadcastRoomState(session.roomCode);
      return result.state;
    });
  }

  @SubscribeMessage('game:end-turn')
  async endTurn(@ConnectedSocket() client: Socket): Promise<RoomStateAck> {
    return this.runAction(client, async (session) => {
      const result = await this.gameService.endTurn(session.roomCode, session.playerId);
      this.server.to(this.roomName(session.roomCode)).emit(GAME_EVENT_TURN_ENDED, result.event);
      await this.broadcastRoomState(session.roomCode);
      return result.state;
    });
  }

  @SubscribeMessage('chat:send')
  async sendChatMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: unknown
  ): Promise<SocketAck<ChatMessageResponse>> {
    return this.runAction(client, async (session) => {
      const scope = this.readChatScope(payload);
      const text = this.readString(payload, 'text');
      const team = scope === ChatChannel.TEAM ? this.readTeam(payload, 'team') : null;
      const message = await this.chatService.sendMessage(session.roomCode, session.playerId, {
        scope,
        team,
        text
      });

      await this.broadcastChatMessage(session.roomCode, message);
      return message;
    });
  }

  private async runAction<T>(
    client: Socket,
    action: (session: SocketClientData) => Promise<T>
  ): Promise<SocketAck<T>> {
    try {
      const session = this.getClientData(client);
      const data = await action(session);
      return { ok: true, data };
    } catch (error) {
      this.emitError(client, error);
      return {
        ok: false,
        error: this.toErrorPayload(error)
      };
    }
  }

  private async broadcastRoomState(roomCode: string): Promise<void> {
    const sockets = await this.server.in(this.roomName(roomCode)).fetchSockets();

    await Promise.all(
      sockets.map(async (roomSocket) => {
        const data = roomSocket.data as Partial<SocketClientData>;

        if (!data.roomCode || !data.playerId) {
          return;
        }

        try {
          const state = await this.roomsService.buildRoomStateForPlayer(data.roomCode, data.playerId);
          await this.revealTimerService.scheduleFromState(state);
          roomSocket.emit(ROOM_EVENT_STATE, state);
        } catch (error) {
          roomSocket.emit(SOCKET_EVENT_ERROR, this.toErrorPayload(error));
          roomSocket.disconnect(true);
        }
      })
    );
  }

  private parseAuth(auth: unknown): SocketAuthData {
    if (!this.isRecord(auth)) {
      throw new ApiError(HttpStatus.UNAUTHORIZED, 'PLAYER_NOT_FOUND', 'Сессия игрока не найдена');
    }

    const roomCode = this.readString(auth, 'roomCode').toUpperCase();
    const playerId = this.readString(auth, 'playerId');
    const sessionToken = this.readString(auth, 'sessionToken');

    return {
      roomCode,
      playerId,
      sessionToken
    };
  }

  private getClientData(client: Socket): SocketClientData {
    const data = client.data as Partial<SocketClientData>;

    if (!data.roomCode || !data.playerId) {
      throw new ApiError(HttpStatus.UNAUTHORIZED, 'PLAYER_NOT_FOUND', 'Сессия игрока не найдена');
    }

    return {
      roomCode: data.roomCode,
      playerId: data.playerId
    };
  }

  private readString(payload: unknown, field: string): string {
    const value = this.readOptionalString(payload, field);

    if (!value) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Некорректные данные события', { field });
    }

    return value;
  }

  private readOptionalString(payload: unknown, field: string): string | null {
    if (!this.isRecord(payload)) {
      return null;
    }

    const value = payload[field];

    if (typeof value !== 'string') {
      return null;
    }

    const normalizedValue = value.trim();
    return normalizedValue.length > 0 ? normalizedValue : null;
  }

  private readBoolean(payload: unknown, field: string): boolean {
    if (!this.isRecord(payload) || typeof payload[field] !== 'boolean') {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Некорректные данные события', { field });
    }

    return payload[field];
  }

  private readPositiveInteger(payload: unknown, field: string): number {
    if (!this.isRecord(payload) || typeof payload[field] !== 'number' || !Number.isInteger(payload[field])) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_HINT', 'Некорректное число подсказки', { field });
    }

    return payload[field];
  }

  private readTeam(payload: unknown, field: string): Team {
    const team = this.readNullableTeam(payload, field);

    if (!team) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Выберите команду');
    }

    return team;
  }

  private readNullableTeam(payload: unknown, field: string): Team | null {
    if (!this.isRecord(payload)) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Некорректные данные события', { field });
    }

    const value = payload[field];

    if (value === null) {
      return null;
    }

    if (value === Team.RED || value === Team.BLUE) {
      return value;
    }

    throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Неизвестная команда', { field });
  }

  private readOptionalDifficulty(payload: unknown): DictionaryDifficulty | undefined {
    if (!this.isRecord(payload) || payload.difficulty === undefined || payload.difficulty === null) {
      return undefined;
    }

    if (
      payload.difficulty === DictionaryDifficulty.EASY ||
      payload.difficulty === DictionaryDifficulty.MEDIUM ||
      payload.difficulty === DictionaryDifficulty.HARD
    ) {
      return payload.difficulty;
    }

    throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Неизвестная сложность', { field: 'difficulty' });
  }

  private readOptionalDictionaryCategory(payload: unknown, field: string): DictionaryCategory | null | undefined {
    if (!this.isRecord(payload) || payload[field] === undefined) {
      return undefined;
    }

    const value = payload[field];

    if (value === null || value === '') {
      return null;
    }

    if (Object.values(DictionaryCategory).includes(value as DictionaryCategory)) {
      return value as DictionaryCategory;
    }

    throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Неизвестная тема слов', { field });
  }

  private readOptionalRevealTimeLimit(payload: unknown, field: string): number | null | undefined {
    if (!this.isRecord(payload) || payload[field] === undefined) {
      return undefined;
    }

    const value = payload[field];

    if (value === null) {
      return null;
    }

    if (typeof value === 'number' && [15, 30, 45, 60, 90, 120].includes(value)) {
      return value;
    }

    throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Неизвестный лимит времени', { field });
  }

  private readChatScope(payload: unknown): ChatChannel {
    const value = this.readString(payload, 'scope');

    if (value === ChatChannel.GLOBAL || value === ChatChannel.TEAM) {
      return value;
    }

    throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Неизвестный чат', { field: 'scope' });
  }

  private async broadcastChatMessage(roomCode: string, message: ChatMessageResponse): Promise<void> {
    if (message.scope === ChatChannel.GLOBAL) {
      this.server.to(this.roomName(roomCode)).emit(CHAT_EVENT_MESSAGE, message);
      return;
    }

    if (!message.team) {
      return;
    }

    const recipientPlayerIds = await this.chatService.getTeamRecipientPlayerIds(roomCode, message.team);
    const sockets = await this.server.in(this.roomName(roomCode)).fetchSockets();

    for (const roomSocket of sockets) {
      const data = roomSocket.data as Partial<SocketClientData>;

      if (data.playerId && recipientPlayerIds.has(data.playerId)) {
        roomSocket.emit(CHAT_EVENT_MESSAGE, message);
      }
    }
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
  }

  private emitError(client: Socket, error: unknown): void {
    const payload = this.toErrorPayload(error);
    client.emit(SOCKET_EVENT_ERROR, payload);
    client.emit(GAME_EVENT_ERROR, payload);
  }

  private toErrorPayload(error: unknown): SocketErrorPayload {
    if (error instanceof HttpException) {
      const response = error.getResponse();

      if (this.isApiErrorResponse(response)) {
        return response;
      }
    }

    return {
      code: 'VALIDATION_ERROR',
      message: 'Не удалось выполнить действие',
      details: {}
    };
  }

  private isApiErrorResponse(response: unknown): response is ApiErrorResponse {
    return (
      this.isRecord(response) &&
      typeof response.code === 'string' &&
      typeof response.message === 'string' &&
      this.isRecord(response.details)
    );
  }

  private roomName(roomCode: string): string {
    return `room:${roomCode}`;
  }

  private playerRoomName(playerId: string): string {
    return `player:${playerId}`;
  }
}
