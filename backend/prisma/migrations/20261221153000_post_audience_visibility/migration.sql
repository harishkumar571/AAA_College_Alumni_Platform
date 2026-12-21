-- AlterTable: default all existing posts to All members (Student, Alumni, Staff)
ALTER TABLE "Post"
ADD COLUMN "visibleToRoles" "UserRole"[] NOT NULL DEFAULT ARRAY['STUDENT', 'ALUMNI', 'STAFF']::"UserRole"[];

-- CreateIndex
CREATE INDEX "Post_visibleToRoles_idx" ON "Post" USING GIN ("visibleToRoles");
