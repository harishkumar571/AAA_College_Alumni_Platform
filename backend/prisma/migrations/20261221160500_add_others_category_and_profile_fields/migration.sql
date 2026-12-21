-- AlterEnum: add OTHERS cleanly first so subsequent migration can reference it safely in PostgreSQL
ALTER TYPE "PostCategory" ADD VALUE IF NOT EXISTS 'OTHERS';

-- AlterTable: add workingField and skills to User without altering existing profile data
ALTER TABLE "User"
ADD COLUMN "workingField" TEXT,
ADD COLUMN "skills" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- AlterTable: add customCategory fields to Post
ALTER TABLE "Post"
ADD COLUMN "customCategory" TEXT,
ADD COLUMN "customCategoryKey" TEXT;

-- CreateIndex
CREATE INDEX "User_workingField_idx" ON "User"("workingField");

-- CreateIndex
CREATE INDEX "Post_customCategoryKey_idx" ON "Post"("customCategoryKey");

-- CreateIndex
CREATE INDEX "Post_category_customCategoryKey_createdAt_idx" ON "Post"("category", "customCategoryKey", "createdAt");
