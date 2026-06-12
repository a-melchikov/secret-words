import { Module } from '@nestjs/common';
import { PlayersModule } from '../players/players.module';
import { HistoryController } from './history.controller';
import { HistoryService } from './history.service';

@Module({
  imports: [PlayersModule],
  controllers: [HistoryController],
  providers: [HistoryService]
})
export class HistoryModule {}
