-- Create enums for verification history and donation safety reporting
CREATE TYPE "VerificationTargetType" AS ENUM ('NGO', 'DONOR');
CREATE TYPE "ReportReason" AS ENUM (
  'FOOD_SAFETY_CONCERN',
  'MISLEADING_DESCRIPTION',
  'EXPIRED_OR_SPOILED',
  'SUSPECTED_FRAUD',
  'HYGIENE_ISSUE',
  'OTHER'
);
CREATE TYPE "ReportStatus" AS ENUM ('OPEN', 'UNDER_REVIEW', 'RESOLVED_VALID', 'DISMISSED');

-- Add donor verification status, notes, and timestamps
ALTER TABLE "DonorProfile"
ADD COLUMN "verificationStatus" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN "verifiedAt" TIMESTAMP(3),
ADD COLUMN "verificationNotes" TEXT;

CREATE INDEX "DonorProfile_verificationStatus_idx" ON "DonorProfile"("verificationStatus");

-- Add verification notes to NGO profiles
ALTER TABLE "NGOProfile"
ADD COLUMN "verificationNotes" TEXT;

-- Create VerificationHistory table
CREATE TABLE "VerificationHistory" (
    "id" TEXT NOT NULL,
    "targetType" "VerificationTargetType" NOT NULL,
    "ngoProfileId" TEXT,
    "donorProfileId" TEXT,
    "previousStatus" "VerificationStatus" NOT NULL,
    "newStatus" "VerificationStatus" NOT NULL,
    "notes" TEXT,
    "reviewedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerificationHistory_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "VerificationHistory_targetType_createdAt_idx" ON "VerificationHistory"("targetType", "createdAt");
CREATE INDEX "VerificationHistory_ngoProfileId_createdAt_idx" ON "VerificationHistory"("ngoProfileId", "createdAt");
CREATE INDEX "VerificationHistory_donorProfileId_createdAt_idx" ON "VerificationHistory"("donorProfileId", "createdAt");

ALTER TABLE "VerificationHistory"
ADD CONSTRAINT "VerificationHistory_ngoProfileId_fkey"
FOREIGN KEY ("ngoProfileId") REFERENCES "NGOProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "VerificationHistory"
ADD CONSTRAINT "VerificationHistory_donorProfileId_fkey"
FOREIGN KEY ("donorProfileId") REFERENCES "DonorProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "VerificationHistory"
ADD CONSTRAINT "VerificationHistory_reviewedByUserId_fkey"
FOREIGN KEY ("reviewedByUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Create DonationReport table
CREATE TABLE "DonationReport" (
    "id" TEXT NOT NULL,
    "donationId" TEXT NOT NULL,
    "reporterUserId" TEXT NOT NULL,
    "reason" "ReportReason" NOT NULL,
    "details" TEXT NOT NULL,
    "status" "ReportStatus" NOT NULL DEFAULT 'OPEN',
    "resolutionNotes" TEXT,
    "reviewedByUserId" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DonationReport_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "DonationReport_status_createdAt_idx" ON "DonationReport"("status", "createdAt");
CREATE INDEX "DonationReport_donationId_idx" ON "DonationReport"("donationId");
CREATE INDEX "DonationReport_reporterUserId_idx" ON "DonationReport"("reporterUserId");

ALTER TABLE "DonationReport"
ADD CONSTRAINT "DonationReport_donationId_fkey"
FOREIGN KEY ("donationId") REFERENCES "Donation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "DonationReport"
ADD CONSTRAINT "DonationReport_reporterUserId_fkey"
FOREIGN KEY ("reporterUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "DonationReport"
ADD CONSTRAINT "DonationReport_reviewedByUserId_fkey"
FOREIGN KEY ("reviewedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Create AuditLog table
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "metadata" JSONB,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");
CREATE INDEX "AuditLog_action_idx" ON "AuditLog"("action");
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

ALTER TABLE "AuditLog"
ADD CONSTRAINT "AuditLog_actorUserId_fkey"
FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
