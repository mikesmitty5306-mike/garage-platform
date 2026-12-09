ALTER TYPE "CoachAccessStatus" ADD VALUE 'granting';
ALTER TYPE "CoachAccessStatus" ADD VALUE 'revoking';
ALTER TYPE "CoachAccessStatus" ADD VALUE 'revoked';
ALTER TABLE "CoachDatabaseAccess"
  ADD COLUMN "connectorMode" TEXT NOT NULL DEFAULT 'managed-access',
  ADD COLUMN "lastResult" TEXT;
ALTER TABLE "Delivery" ADD COLUMN "failedAt" TIMESTAMP(3);
