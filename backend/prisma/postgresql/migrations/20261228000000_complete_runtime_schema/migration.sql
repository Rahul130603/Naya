-- Bring migration-managed deployments up to date with the runtime Prisma schema.
-- IF NOT EXISTS also supports installations previously prepared with db push.
ALTER TABLE "Session" ADD COLUMN IF NOT EXISTS "mfaVerifiedAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "AdminProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "encryptedMfaSecret" TEXT,
    "mfaEnabledAt" TIMESTAMP(3),
    "lastUsedStep" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "AdminProfile_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AdminProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "AdminProfile_userId_key" ON "AdminProfile"("userId");

CREATE TABLE IF NOT EXISTS "MfaChallenge" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "encryptedSecret" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    CONSTRAINT "MfaChallenge_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MfaChallenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "MfaChallenge_tokenHash_key" ON "MfaChallenge"("tokenHash");
CREATE INDEX IF NOT EXISTS "MfaChallenge_userId_expiresAt_idx" ON "MfaChallenge"("userId", "expiresAt");

CREATE TABLE IF NOT EXISTS "HealthTest" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "pricePaise" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "providerCode" TEXT,
    CONSTRAINT "HealthTest_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "HealthTest_slug_key" ON "HealthTest"("slug");

CREATE TABLE IF NOT EXISTS "TestBooking" (
    "id" TEXT NOT NULL,
    "healthTestId" TEXT NOT NULL,
    "patientUserId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TestBooking_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TestBooking_healthTestId_fkey" FOREIGN KEY ("healthTestId") REFERENCES "HealthTest"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "TestBooking_patientUserId_createdAt_idx" ON "TestBooking"("patientUserId", "createdAt");
