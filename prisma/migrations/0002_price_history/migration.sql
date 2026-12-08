CREATE TABLE "StripePrice" (
    "id" TEXT PRIMARY KEY,
    "planId" TEXT NOT NULL REFERENCES "Plan"("id") ON UPDATE CASCADE ON DELETE RESTRICT
);
INSERT INTO "StripePrice" ("id","planId")
SELECT "stripePriceId", "id" FROM "Plan" WHERE "stripePriceId" IS NOT NULL;
