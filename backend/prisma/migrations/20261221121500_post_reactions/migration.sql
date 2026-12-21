-- CreateEnum
CREATE TYPE "ReactionType" AS ENUM ('LIKE', 'CELEBRATE', 'SUPPORT', 'LOVE', 'INSIGHTFUL', 'FUNNY');

-- AlterTable: preserve all existing Like rows as default 'LIKE' reaction
ALTER TABLE "Like" ADD COLUMN "type" "ReactionType" NOT NULL DEFAULT 'LIKE';

-- CreateIndex
CREATE INDEX "Like_postId_type_idx" ON "Like"("postId", "type");
