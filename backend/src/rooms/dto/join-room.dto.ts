import { IsIn, IsOptional, IsString, Length } from 'class-validator';
import { PLAYER_COLOR_VALUES, type PlayerColor } from './player-colors';

export class JoinRoomDto {
  @IsOptional()
  @IsString()
  @Length(3, 64)
  password?: string;

  @IsString()
  @Length(2, 32)
  displayName!: string;

  @IsIn(PLAYER_COLOR_VALUES)
  color!: PlayerColor;
}
