import { Module } from '@nestjs/common';
import { SecurityModule } from '../common/security/security.module';
import { PlayersModule } from '../players/players.module';
import { RoomsController } from './rooms.controller';
import { RoomsService } from './rooms.service';

@Module({
  imports: [PlayersModule, SecurityModule],
  controllers: [RoomsController],
  providers: [RoomsService],
  exports: [RoomsService]
})
export class RoomsModule {}
