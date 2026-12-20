-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('ACTIVE', 'DENIED', 'DELETED');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "accessDeniedAt" TIMESTAMP(3),
ADD COLUMN     "accessDeniedById" UUID,
ADD COLUMN     "accessDeniedReason" TEXT,
ADD COLUMN     "accessRestoredAt" TIMESTAMP(3),
ADD COLUMN     "accessRestoredById" UUID,
ADD COLUMN     "accountStatus" "AccountStatus" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "deletedById" UUID,
ADD COLUMN     "deletedReason" TEXT,
ADD COLUMN     "emailVerifiedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "EmailVerificationChallenge" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "purpose" TEXT NOT NULL DEFAULT 'REGISTRATION',
    "codeHash" TEXT NOT NULL,
    "verificationToken" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "verifiedAt" TIMESTAMP(3),
    "consumedAt" TIMESTAMP(3),
    "lastSentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailVerificationChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EmailVerificationChallenge_verificationToken_key" ON "EmailVerificationChallenge"("verificationToken");

-- CreateIndex
CREATE INDEX "EmailVerificationChallenge_email_purpose_createdAt_idx" ON "EmailVerificationChallenge"("email", "purpose", "createdAt");

-- CreateIndex
CREATE INDEX "EmailVerificationChallenge_expiresAt_idx" ON "EmailVerificationChallenge"("expiresAt");

-- CreateIndex
CREATE INDEX "User_accountStatus_role_createdAt_idx" ON "User"("accountStatus", "role", "createdAt");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_accessDeniedById_fkey" FOREIGN KEY ("accessDeniedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_accessRestoredById_fkey" FOREIGN KEY ("accessRestoredById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_deletedById_fkey" FOREIGN KEY ("deletedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
