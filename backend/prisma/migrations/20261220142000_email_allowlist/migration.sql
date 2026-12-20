-- CreateEnum
CREATE TYPE "AllowlistStatus" AS ENUM ('ACTIVE', 'REVOKED');

-- CreateTable
CREATE TABLE "AuthorizedEmail" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "assignedRole" "UserRole" NOT NULL,
    "status" "AllowlistStatus" NOT NULL DEFAULT 'ACTIVE',
    "grantedById" UUID,
    "revokedById" UUID,
    "restoredById" UUID,
    "registeredUserId" UUID,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "restoredAt" TIMESTAMP(3),
    "registeredAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AuthorizedEmail_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AuthorizedEmail_email_key" ON "AuthorizedEmail"("email");

-- CreateIndex
CREATE UNIQUE INDEX "AuthorizedEmail_registeredUserId_key" ON "AuthorizedEmail"("registeredUserId");

-- CreateIndex
CREATE INDEX "AuthorizedEmail_status_assignedRole_grantedAt_idx" ON "AuthorizedEmail"("status", "assignedRole", "grantedAt");

-- CreateIndex
CREATE INDEX "AuthorizedEmail_registeredUserId_idx" ON "AuthorizedEmail"("registeredUserId");

-- AddForeignKey
ALTER TABLE "AuthorizedEmail" ADD CONSTRAINT "AuthorizedEmail_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthorizedEmail" ADD CONSTRAINT "AuthorizedEmail_revokedById_fkey" FOREIGN KEY ("revokedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthorizedEmail" ADD CONSTRAINT "AuthorizedEmail_restoredById_fkey" FOREIGN KEY ("restoredById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthorizedEmail" ADD CONSTRAINT "AuthorizedEmail_registeredUserId_fkey" FOREIGN KEY ("registeredUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
