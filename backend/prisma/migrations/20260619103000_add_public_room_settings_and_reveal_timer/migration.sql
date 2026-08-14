ALTER TABLE "Room"
  ADD COLUMN "isPublic" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "wordCategory" "DictionaryCategory",
  ADD COLUMN "difficulty" "DictionaryDifficulty" NOT NULL DEFAULT 'MEDIUM',
  ADD COLUMN "revealTimeLimitSeconds" INTEGER;

ALTER TABLE "Room" ALTER COLUMN "passwordHash" DROP NOT NULL;

CREATE INDEX "Room_isPublic_status_idx" ON "Room"("isPublic", "status");
CREATE INDEX "Room_wordCategory_idx" ON "Room"("wordCategory");
CREATE INDEX "Room_difficulty_idx" ON "Room"("difficulty");

ALTER TABLE "Turn" ADD COLUMN "revealDeadlineAt" TIMESTAMP(3);
