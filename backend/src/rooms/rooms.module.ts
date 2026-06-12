import { Module } from '@nestjs/common';
import { SecurityModule } from '../common/security/security.module';
import { GameModule } from '../game/game.module';
import { PlayersModule } from '../players/players.module';
import { RoomsController } from './rooms.controller';
import { RoomsService } from './rooms.service';

@Module({
  imports: [GameModule, PlayersModule, SecurityModule],
  controllers: [RoomsController],
  providers: [RoomsService],
  exports: [RoomsService]
})
export class RoomsModule {}
