-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'SUSPENDED');

-- AlterTable User
ALTER TABLE "User"
ADD COLUMN "accountStatus" "AccountStatus" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN "tokenVersion" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "User_accountStatus_idx" ON "User"("accountStatus");

-- CreateTable RevokedToken
CREATE TABLE "RevokedToken" (
    "id" TEXT NOT NULL,
    "jti" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RevokedToken_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RevokedToken_jti_key" ON "RevokedToken"("jti");

-- CreateIndex
CREATE INDEX "RevokedToken_userId_idx" ON "RevokedToken"("userId");

-- CreateIndex
CREATE INDEX "RevokedToken_expiresAt_idx" ON "RevokedToken"("expiresAt");

-- AddForeignKey
ALTER TABLE "RevokedToken"
ADD CONSTRAINT "RevokedToken_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable DonorProfile
ALTER TABLE "DonorProfile"
ALTER COLUMN "donorType" SET DEFAULT 'Food Donor',
ALTER COLUMN "neighborhood" DROP NOT NULL,
ALTER COLUMN "city" DROP NOT NULL;

-- AlterTable NGOProfile
ALTER TABLE "NGOProfile"
ADD COLUMN "contactPerson" TEXT NOT NULL DEFAULT '',
ADD COLUMN "serviceArea" TEXT NOT NULL DEFAULT '',
ALTER COLUMN "registrationNumber" DROP NOT NULL,
ALTER COLUMN "dailyMealCapacity" DROP NOT NULL,
ALTER COLUMN "neighborhood" DROP NOT NULL,
ALTER COLUMN "city" DROP NOT NULL;

-- Remove temporary column defaults on NGOProfile after backfill
ALTER TABLE "NGOProfile"
ALTER COLUMN "contactPerson" DROP DEFAULT,
ALTER COLUMN "serviceArea" DROP DEFAULT;

-- AlterTable VolunteerProfile
ALTER TABLE "VolunteerProfile"
ADD COLUMN "address" TEXT,
ADD COLUMN "serviceArea" TEXT NOT NULL DEFAULT '',
ALTER COLUMN "vehicleType" DROP NOT NULL,
ALTER COLUMN "serviceNeighborhood" DROP NOT NULL,
ALTER COLUMN "city" DROP NOT NULL;

ALTER TABLE "VolunteerProfile"
ALTER COLUMN "serviceArea" DROP DEFAULT;
