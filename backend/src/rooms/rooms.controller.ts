import { Body, Controller, Get, Headers, HttpCode, Ip, Param, Post } from '@nestjs/common';
import { CreateRoomDto } from './dto/create-room.dto';
import { JoinRoomDto } from './dto/join-room.dto';
import { ReconnectRoomDto } from './dto/reconnect-room.dto';
import { RoomsService } from './rooms.service';

@Controller('rooms')
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Post()
  create(@Body() dto: CreateRoomDto, @Ip() ip: string) {
    return this.roomsService.createRoom(dto, ip);
  }

  @Get()
  listPublicRooms() {
    return this.roomsService.listPublicRooms();
  }

  @Get(':code/public')
  getPublicRoom(@Param('code') code: string) {
    return this.roomsService.getPublicRoom(code);
  }

  @Post(':code/join')
  join(@Param('code') code: string, @Body() dto: JoinRoomDto) {
    return this.roomsService.joinRoom(code, dto);
  }

  @Post(':code/reconnect')
  @HttpCode(200)
  reconnect(@Param('code') code: string, @Body() dto: ReconnectRoomDto) {
    return this.roomsService.reconnect(code, dto);
  }

  @Post(':code/leave-lobby')
  @HttpCode(200)
  leaveLobby(
    @Param('code') code: string,
    @Headers('authorization') authorization: string | undefined,
    @Headers('x-player-id') playerId: string | undefined
  ) {
    return this.roomsService.leaveLobby(code, this.getBearerToken(authorization), playerId);
  }

  @Get(':code/me')
  getMe(
    @Param('code') code: string,
    @Headers('authorization') authorization: string | undefined,
    @Headers('x-player-id') playerId: string | undefined
  ) {
    return this.roomsService.getMe(code, this.getBearerToken(authorization), playerId);
  }

  @Get(':code/state')
  getState(
    @Param('code') code: string,
    @Headers('authorization') authorization: string | undefined,
    @Headers('x-player-id') playerId: string | undefined
  ) {
    return this.roomsService.getMe(code, this.getBearerToken(authorization), playerId);
  }

  private getBearerToken(authorization: string | undefined): string | undefined {
    const [scheme, token] = authorization?.split(' ') ?? [];

    if (scheme?.toLowerCase() !== 'bearer') {
      return undefined;
    }

    return token;
  }
}
