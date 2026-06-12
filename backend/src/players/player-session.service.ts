import { HttpStatus, Injectable } from '@nestjs/common';
import type { Player, Room } from '@prisma/client';
import { ApiError } from '../common/errors/api-error';
import { SecretsService } from '../common/security/secrets.service';
import { PrismaService } from '../prisma/prisma.service';

export interface AuthenticatedPlayerSession {
  room: Room;
  player: Player;
}

@Injectable()
export class PlayerSessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly secretsService: SecretsService
  ) {}

  createSession(): { sessionToken: string; sessionTokenHash: string } {
    const sessionToken = this.secretsService.createSessionToken();

    return {
      sessionToken,
      sessionTokenHash: this.secretsService.hashSessionToken(sessionToken)
    };
  }

  async authenticate(roomCode: string, playerId: string, sessionToken: string): Promise<AuthenticatedPlayerSession> {
    const room = await this.prisma.room.findUnique({
      where: { code: roomCode.toUpperCase() }
    });

    if (!room) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'ROOM_NOT_FOUND', 'Комната не найдена');
    }

    const player = await this.prisma.player.findFirst({
      where: {
        id: playerId,
        roomId: room.id
      }
    });

    if (!player || !this.secretsService.verifySessionToken(sessionToken, player.sessionTokenHash)) {
      throw new ApiError(HttpStatus.NOT_FOUND, 'PLAYER_NOT_FOUND', 'Игрок не найден');
    }

    return { room, player };
  }
}
