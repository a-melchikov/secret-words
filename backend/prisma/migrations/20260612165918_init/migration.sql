-- CreateEnum
CREATE TYPE "RoomStatus" AS ENUM ('LOBBY', 'IN_PROGRESS', 'FINISHED', 'ABANDONED');

-- CreateEnum
CREATE TYPE "GameStatus" AS ENUM ('IN_PROGRESS', 'FINISHED', 'ABANDONED');

-- CreateEnum
CREATE TYPE "Team" AS ENUM ('RED', 'BLUE');

-- CreateEnum
CREATE TYPE "PlayerRole" AS ENUM ('PLAYER', 'SPYMASTER', 'SPECTATOR');

-- CreateEnum
CREATE TYPE "CardType" AS ENUM ('RED', 'BLUE', 'NEUTRAL', 'ASSASSIN');

-- CreateEnum
CREATE TYPE "TurnPhase" AS ENUM ('WAITING_FOR_GUESSER', 'WAITING_FOR_HINT', 'GUESSING', 'ENDED');

-- CreateEnum
CREATE TYPE "ChatChannel" AS ENUM ('GLOBAL', 'TEAM');

-- CreateEnum
CREATE TYPE "GameResultReason" AS ENUM ('ALL_TEAM_CARDS_REVEALED', 'ASSASSIN_REVEALED', 'MANUAL_END', 'ABANDONED');

-- CreateEnum
CREATE TYPE "GameEventType" AS ENUM ('ROOM_CREATED', 'PLAYER_JOINED', 'PLAYER_DISCONNECTED', 'PLAYER_RECONNECTED', 'PLAYER_READY_CHANGED', 'TEAM_CHANGED', 'SPYMASTER_SELECTED', 'HOST_CHANGED', 'GAME_STARTED', 'GUESSER_SELECTED', 'HINT_GIVEN', 'CARD_REVEAL_REQUESTED', 'CARD_REVEALED', 'TURN_ENDED', 'CHAT_MESSAGE_SENT', 'GAME_FINISHED');

-- CreateEnum
CREATE TYPE "DictionaryCategory" AS ENUM ('GENERAL', 'ANIMALS', 'PLACES', 'FOOD', 'SPORT', 'CINEMA', 'LITERATURE', 'HISTORY', 'SCIENCE', 'IT', 'MYTHOLOGY', 'BRANDS');

-- CreateEnum
CREATE TYPE "DictionaryDifficulty" AS ENUM ('EASY', 'MEDIUM', 'HARD');

-- CreateTable
CREATE TABLE "Room" (
    "id" UUID NOT NULL,
    "code" VARCHAR(6) NOT NULL,
    "passwordHash" VARCHAR(255) NOT NULL,
    "status" "RoomStatus" NOT NULL DEFAULT 'LOBBY',
    "hostPlayerId" UUID,
    "currentGameId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "lastActivityAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Room_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Player" (
    "id" UUID NOT NULL,
    "roomId" UUID NOT NULL,
    "displayName" VARCHAR(32) NOT NULL,
    "color" VARCHAR(32) NOT NULL,
    "team" "Team",
    "role" "PlayerRole" NOT NULL DEFAULT 'PLAYER',
    "isReady" BOOLEAN NOT NULL DEFAULT false,
    "isOnline" BOOLEAN NOT NULL DEFAULT false,
    "sessionTokenHash" VARCHAR(255) NOT NULL,
    "disconnectedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Player_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Game" (
    "id" UUID NOT NULL,
    "roomId" UUID NOT NULL,
    "status" "GameStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "boardSize" INTEGER NOT NULL DEFAULT 5,
    "currentTeam" "Team" NOT NULL,
    "currentTurnId" UUID,
    "winnerTeam" "Team",
    "resultReason" "GameResultReason",
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Game_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Card" (
    "id" UUID NOT NULL,
    "gameId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "word" VARCHAR(64) NOT NULL,
    "type" "CardType" NOT NULL,
    "revealed" BOOLEAN NOT NULL DEFAULT false,
    "revealedByPlayerId" UUID,
    "revealedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Card_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Turn" (
    "id" UUID NOT NULL,
    "gameId" UUID NOT NULL,
    "team" "Team" NOT NULL,
    "phase" "TurnPhase" NOT NULL DEFAULT 'WAITING_FOR_GUESSER',
    "spymasterPlayerId" UUID NOT NULL,
    "guesserPlayerId" UUID,
    "hintWord" VARCHAR(64),
    "hintCount" INTEGER,
    "guessesMade" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Turn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChatMessage" (
    "id" UUID NOT NULL,
    "roomId" UUID NOT NULL,
    "gameId" UUID,
    "playerId" UUID NOT NULL,
    "scope" "ChatChannel" NOT NULL,
    "team" "Team",
    "text" VARCHAR(1000) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GameEvent" (
    "id" UUID NOT NULL,
    "roomId" UUID NOT NULL,
    "gameId" UUID,
    "playerId" UUID,
    "type" "GameEventType" NOT NULL,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GameEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Dictionary" (
    "id" UUID NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "name" VARCHAR(128) NOT NULL,
    "description" TEXT,
    "language" VARCHAR(8) NOT NULL DEFAULT 'ru',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Dictionary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DictionaryWord" (
    "id" UUID NOT NULL,
    "dictionaryId" UUID NOT NULL,
    "word" VARCHAR(64) NOT NULL,
    "normalizedWord" VARCHAR(64) NOT NULL,
    "category" "DictionaryCategory" NOT NULL,
    "difficulty" "DictionaryDifficulty" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DictionaryWord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Room_code_key" ON "Room"("code");

-- CreateIndex
CREATE INDEX "Room_code_idx" ON "Room"("code");

-- CreateIndex
CREATE INDEX "Room_hostPlayerId_idx" ON "Room"("hostPlayerId");

-- CreateIndex
CREATE INDEX "Room_currentGameId_idx" ON "Room"("currentGameId");

-- CreateIndex
CREATE INDEX "Room_status_idx" ON "Room"("status");

-- CreateIndex
CREATE INDEX "Room_lastActivityAt_idx" ON "Room"("lastActivityAt");

-- CreateIndex
CREATE INDEX "Player_roomId_idx" ON "Player"("roomId");

-- CreateIndex
CREATE INDEX "Player_sessionTokenHash_idx" ON "Player"("sessionTokenHash");

-- CreateIndex
CREATE INDEX "Player_roomId_team_idx" ON "Player"("roomId", "team");

-- CreateIndex
CREATE INDEX "Player_roomId_isOnline_idx" ON "Player"("roomId", "isOnline");

-- CreateIndex
CREATE UNIQUE INDEX "Player_roomId_displayName_key" ON "Player"("roomId", "displayName");

-- CreateIndex
CREATE INDEX "Game_roomId_idx" ON "Game"("roomId");

-- CreateIndex
CREATE INDEX "Game_roomId_status_idx" ON "Game"("roomId", "status");

-- CreateIndex
CREATE INDEX "Game_currentTurnId_idx" ON "Game"("currentTurnId");

-- CreateIndex
CREATE INDEX "Game_currentTeam_idx" ON "Game"("currentTeam");

-- CreateIndex
CREATE INDEX "Card_gameId_idx" ON "Card"("gameId");

-- CreateIndex
CREATE INDEX "Card_gameId_revealed_idx" ON "Card"("gameId", "revealed");

-- CreateIndex
CREATE INDEX "Card_gameId_type_idx" ON "Card"("gameId", "type");

-- CreateIndex
CREATE INDEX "Card_revealedByPlayerId_idx" ON "Card"("revealedByPlayerId");

-- CreateIndex
CREATE UNIQUE INDEX "Card_gameId_position_key" ON "Card"("gameId", "position");

-- CreateIndex
CREATE INDEX "Turn_gameId_idx" ON "Turn"("gameId");

-- CreateIndex
CREATE INDEX "Turn_gameId_phase_idx" ON "Turn"("gameId", "phase");

-- CreateIndex
CREATE INDEX "Turn_gameId_team_idx" ON "Turn"("gameId", "team");

-- CreateIndex
CREATE INDEX "Turn_spymasterPlayerId_idx" ON "Turn"("spymasterPlayerId");

-- CreateIndex
CREATE INDEX "Turn_guesserPlayerId_idx" ON "Turn"("guesserPlayerId");

-- CreateIndex
CREATE INDEX "ChatMessage_roomId_idx" ON "ChatMessage"("roomId");

-- CreateIndex
CREATE INDEX "ChatMessage_roomId_createdAt_idx" ON "ChatMessage"("roomId", "createdAt");

-- CreateIndex
CREATE INDEX "ChatMessage_gameId_idx" ON "ChatMessage"("gameId");

-- CreateIndex
CREATE INDEX "ChatMessage_gameId_createdAt_idx" ON "ChatMessage"("gameId", "createdAt");

-- CreateIndex
CREATE INDEX "ChatMessage_playerId_idx" ON "ChatMessage"("playerId");

-- CreateIndex
CREATE INDEX "ChatMessage_scope_team_idx" ON "ChatMessage"("scope", "team");

-- CreateIndex
CREATE INDEX "GameEvent_roomId_idx" ON "GameEvent"("roomId");

-- CreateIndex
CREATE INDEX "GameEvent_roomId_createdAt_idx" ON "GameEvent"("roomId", "createdAt");

-- CreateIndex
CREATE INDEX "GameEvent_gameId_idx" ON "GameEvent"("gameId");

-- CreateIndex
CREATE INDEX "GameEvent_gameId_createdAt_idx" ON "GameEvent"("gameId", "createdAt");

-- CreateIndex
CREATE INDEX "GameEvent_playerId_idx" ON "GameEvent"("playerId");

-- CreateIndex
CREATE INDEX "GameEvent_type_idx" ON "GameEvent"("type");

-- CreateIndex
CREATE UNIQUE INDEX "Dictionary_code_key" ON "Dictionary"("code");

-- CreateIndex
CREATE INDEX "Dictionary_code_idx" ON "Dictionary"("code");

-- CreateIndex
CREATE INDEX "Dictionary_language_enabled_idx" ON "Dictionary"("language", "enabled");

-- CreateIndex
CREATE INDEX "DictionaryWord_dictionaryId_idx" ON "DictionaryWord"("dictionaryId");

-- CreateIndex
CREATE INDEX "DictionaryWord_dictionaryId_enabled_idx" ON "DictionaryWord"("dictionaryId", "enabled");

-- CreateIndex
CREATE INDEX "DictionaryWord_category_idx" ON "DictionaryWord"("category");

-- CreateIndex
CREATE INDEX "DictionaryWord_difficulty_idx" ON "DictionaryWord"("difficulty");

-- CreateIndex
CREATE INDEX "DictionaryWord_category_difficulty_enabled_idx" ON "DictionaryWord"("category", "difficulty", "enabled");

-- CreateIndex
CREATE UNIQUE INDEX "DictionaryWord_dictionaryId_normalizedWord_key" ON "DictionaryWord"("dictionaryId", "normalizedWord");

-- AddForeignKey
ALTER TABLE "Room" ADD CONSTRAINT "Room_hostPlayerId_fkey" FOREIGN KEY ("hostPlayerId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Room" ADD CONSTRAINT "Room_currentGameId_fkey" FOREIGN KEY ("currentGameId") REFERENCES "Game"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Player" ADD CONSTRAINT "Player_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Game" ADD CONSTRAINT "Game_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Game" ADD CONSTRAINT "Game_currentTurnId_fkey" FOREIGN KEY ("currentTurnId") REFERENCES "Turn"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Card" ADD CONSTRAINT "Card_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Card" ADD CONSTRAINT "Card_revealedByPlayerId_fkey" FOREIGN KEY ("revealedByPlayerId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Turn" ADD CONSTRAINT "Turn_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Turn" ADD CONSTRAINT "Turn_spymasterPlayerId_fkey" FOREIGN KEY ("spymasterPlayerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Turn" ADD CONSTRAINT "Turn_guesserPlayerId_fkey" FOREIGN KEY ("guesserPlayerId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameEvent" ADD CONSTRAINT "GameEvent_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameEvent" ADD CONSTRAINT "GameEvent_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameEvent" ADD CONSTRAINT "GameEvent_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DictionaryWord" ADD CONSTRAINT "DictionaryWord_dictionaryId_fkey" FOREIGN KEY ("dictionaryId") REFERENCES "Dictionary"("id") ON DELETE CASCADE ON UPDATE CASCADE;
