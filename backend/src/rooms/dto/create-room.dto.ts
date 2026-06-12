import { IsIn, IsString, Length } from 'class-validator';
import { PLAYER_COLOR_VALUES, type PlayerColor } from './player-colors';

export class CreateRoomDto {
  @IsString()
  @Length(3, 64)
  password!: string;

  @IsString()
  @Length(2, 32)
  hostName!: string;

  @IsIn(PLAYER_COLOR_VALUES)
  hostColor!: PlayerColor;
}
