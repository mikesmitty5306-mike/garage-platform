CREATE TABLE "SignInChallenge" (
  "id" TEXT PRIMARY KEY,
  "email" TEXT NOT NULL,
  "next" TEXT NOT NULL,
  "linkHash" TEXT NOT NULL,
  "codeHash" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "usedAt" TIMESTAMP(3)
);
CREATE INDEX "SignInChallenge_expiresAt_idx" ON "SignInChallenge" ("expiresAt");
