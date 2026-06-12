import { Module } from '@nestjs/common';
import { GameModule } from '../game/game.module';
import { PlayersModule } from '../players/players.module';
import { PresenceModule } from '../presence/presence.module';
import { RoomsModule } from '../rooms/rooms.module';
import { LobbyGateway } from './lobby.gateway';

@Module({
  imports: [GameModule, PlayersModule, PresenceModule, RoomsModule],
  providers: [LobbyGateway]
})
export class SocketModule {}
