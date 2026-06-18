import type { ChatChannel, Team } from '@prisma/client';

export interface SendChatMessageInput {
  scope: ChatChannel;
  team: Team | null;
  text: string;
}

export interface ChatMessageResponse {
  id: string;
  scope: ChatChannel;
  team: Team | null;
  playerTeam: Team | null;
  playerId: string;
  displayName: string;
  text: string;
  createdAt: string;
}
