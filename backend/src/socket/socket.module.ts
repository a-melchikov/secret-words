import { Module } from '@nestjs/common';
import { PlayersModule } from '../players/players.module';
import { PresenceModule } from '../presence/presence.module';
import { RoomsModule } from '../rooms/rooms.module';
import { LobbyGateway } from './lobby.gateway';

@Module({
  imports: [PlayersModule, PresenceModule, RoomsModule],
  providers: [LobbyGateway]
})
export class SocketModule {}
