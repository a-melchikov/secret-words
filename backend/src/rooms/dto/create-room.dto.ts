import { DictionaryCategory, DictionaryDifficulty } from '@prisma/client';
import { IsBoolean, IsEnum, IsIn, IsOptional, IsString, Length } from 'class-validator';
import { PLAYER_COLOR_VALUES, type PlayerColor } from './player-colors';

export class CreateRoomDto {
  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;

  @IsOptional()
  @IsString()
  @Length(3, 64)
  password?: string;

  @IsOptional()
  @IsEnum(DictionaryCategory)
  wordCategory?: DictionaryCategory | null;

  @IsOptional()
  @IsEnum(DictionaryDifficulty)
  difficulty?: DictionaryDifficulty;

  @IsOptional()
  @IsIn([null, 15, 30, 45, 60, 90, 120])
  revealTimeLimitSeconds?: number | null;

  @IsString()
  @Length(2, 32)
  hostName!: string;

  @IsIn(PLAYER_COLOR_VALUES)
  hostColor!: PlayerColor;
}
