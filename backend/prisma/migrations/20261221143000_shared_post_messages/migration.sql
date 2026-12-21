-- AlterTable: add optional shared post link and snapshot to Message without touching existing rows
ALTER TABLE "Message" ADD COLUMN "sharedPostId" UUID,
ADD COLUMN "sharedPostSnapshot" JSONB;

-- CreateIndex
CREATE INDEX "Message_sharedPostId_idx" ON "Message"("sharedPostId");

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_sharedPostId_fkey" FOREIGN KEY ("sharedPostId") REFERENCES "Post"("id") ON DELETE SET NULL ON UPDATE CASCADE;
