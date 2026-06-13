import { Module } from '@nestjs/common';
import { RoomsModule } from '../rooms/rooms.module';
import { HostTransferService } from './host-transfer.service';
import { PresenceService } from './presence.service';

@Module({
  imports: [RoomsModule],
  providers: [HostTransferService, PresenceService],
  exports: [HostTransferService, PresenceService]
})
export class PresenceModule {}
