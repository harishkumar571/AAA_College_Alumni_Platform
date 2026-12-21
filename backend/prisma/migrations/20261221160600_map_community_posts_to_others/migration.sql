-- Data Migration: safely preserve all existing Community (NORMAL) posts under OTHERS without losing data
UPDATE "Post"
SET "category" = 'OTHERS'
WHERE "category" = 'NORMAL';

-- Update default category on Post table
ALTER TABLE "Post" ALTER COLUMN "category" SET DEFAULT 'OTHERS';
