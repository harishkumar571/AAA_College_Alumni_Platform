-- DropIndex
DROP INDEX "Media_postId_idx";

-- AlterTable
ALTER TABLE "Media" ADD COLUMN     "deliveryType" TEXT NOT NULL DEFAULT 'upload',
ADD COLUMN     "displayOrder" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "durationSeconds" DOUBLE PRECISION,
ADD COLUMN     "height" INTEGER,
ADD COLUMN     "width" INTEGER;

-- CreateIndex
CREATE INDEX "Media_postId_displayOrder_idx" ON "Media"("postId", "displayOrder");

-- CreateIndex
CREATE INDEX "Media_ownerId_postId_createdAt_idx" ON "Media"("ownerId", "postId", "createdAt");
