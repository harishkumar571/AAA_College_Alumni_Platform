-- AlterTable
ALTER TABLE "Post" ADD COLUMN     "clientMutationId" TEXT,
ADD COLUMN     "linkedEventId" UUID,
ADD COLUMN     "linkedJobId" UUID;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "profileImagePublicId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Post_linkedEventId_key" ON "Post"("linkedEventId");

-- CreateIndex
CREATE UNIQUE INDEX "Post_linkedJobId_key" ON "Post"("linkedJobId");

-- CreateIndex
CREATE UNIQUE INDEX "Post_authorId_clientMutationId_key" ON "Post"("authorId", "clientMutationId");

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_linkedEventId_fkey" FOREIGN KEY ("linkedEventId") REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_linkedJobId_fkey" FOREIGN KEY ("linkedJobId") REFERENCES "Job"("id") ON DELETE SET NULL ON UPDATE CASCADE;

