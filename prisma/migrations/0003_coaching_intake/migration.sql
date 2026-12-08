CREATE TABLE "CoachingIntake" (
  "subscriptionId" TEXT PRIMARY KEY REFERENCES "Subscription"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "name" TEXT NOT NULL,
  "sport" TEXT NOT NULL,
  "position" TEXT NOT NULL,
  "age" INTEGER NOT NULL,
  "goals" TEXT NOT NULL,
  "injuries" TEXT NOT NULL,
  "availability" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "CoachingIntake_createdAt_idx" ON "CoachingIntake"("createdAt");
