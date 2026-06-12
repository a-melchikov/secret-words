import { Module } from '@nestjs/common';
import { SecurityModule } from '../common/security/security.module';
import { PlayerSessionService } from './player-session.service';

@Module({
  imports: [SecurityModule],
  providers: [PlayerSessionService],
  exports: [PlayerSessionService]
})
export class PlayersModule {}
