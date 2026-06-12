import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ChatModule } from './chat/chat.module';
import { DictionariesModule } from './dictionaries/dictionaries.module';
import { GameModule } from './game/game.module';
import { HealthModule } from './health/health.module';
import { HistoryModule } from './history/history.module';
import { PlayersModule } from './players/players.module';
import { PrismaModule } from './prisma/prisma.module';
import { RedisModule } from './redis/redis.module';
import { RoomsModule } from './rooms/rooms.module';
import { SocketModule } from './socket/socket.module';
import { validateEnv } from './config/env.validation';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv
    }),
    PrismaModule,
    RedisModule,
    HealthModule,
    RoomsModule,
    PlayersModule,
    GameModule,
    ChatModule,
    DictionariesModule,
    HistoryModule,
    SocketModule
  ]
})
export class AppModule {}
