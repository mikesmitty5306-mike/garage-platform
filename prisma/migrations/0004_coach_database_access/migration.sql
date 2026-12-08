CREATE TYPE "CoachAccessStatus" AS ENUM ('pending', 'active', 'to_remove');

CREATE TABLE "CoachDatabaseAccess" (
  "userId" TEXT PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "status" "CoachAccessStatus" NOT NULL,
  "revision" TEXT NOT NULL
);
