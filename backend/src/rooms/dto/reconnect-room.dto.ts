import { IsString, IsUUID, Length } from 'class-validator';

export class ReconnectRoomDto {
  @IsUUID()
  playerId!: string;

  @IsString()
  @Length(16, 256)
  sessionToken!: string;
}
