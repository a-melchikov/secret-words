import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module';
import { GameModule } from '../game/game.module';
import { PlayersModule } from '../players/players.module';
import { PresenceModule } from '../presence/presence.module';
import { RoomsModule } from '../rooms/rooms.module';
import { LobbyGateway } from './lobby.gateway';
import { RevealTimerService } from './reveal-timer.service';

@Module({
  imports: [ChatModule, GameModule, PlayersModule, PresenceModule, RoomsModule],
  providers: [LobbyGateway, RevealTimerService]
})
export class SocketModule {}
