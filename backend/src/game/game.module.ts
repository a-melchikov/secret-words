import { Module } from '@nestjs/common';
import { BoardGeneratorService } from './board-generator.service';
import { GameStateService } from './game-state.service';
import { GameService } from './game.service';

@Module({
  providers: [BoardGeneratorService, GameService, GameStateService],
  exports: [GameService, GameStateService]
})
export class GameModule {}
