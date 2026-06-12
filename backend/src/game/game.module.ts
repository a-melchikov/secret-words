import { Module } from '@nestjs/common';
import { BoardGeneratorService } from './board-generator.service';
import { GameRulesService } from './game-rules.service';
import { GameStateService } from './game-state.service';
import { GameService } from './game.service';

@Module({
  providers: [BoardGeneratorService, GameRulesService, GameService, GameStateService],
  exports: [GameService, GameStateService]
})
export class GameModule {}
