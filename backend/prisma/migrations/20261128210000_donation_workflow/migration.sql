-- Update DonationStatus enum to cover full rescue lifecycle
CREATE TYPE "DonationStatus_new" AS ENUM (
  'AVAILABLE',
  'REQUESTED',
  'ACCEPTED',
  'ASSIGNED',
  'PICKED_UP',
  'IN_TRANSIT',
  'DELIVERED',
  'CANCELLED',
  'EXPIRED'
);

ALTER TABLE "Donation" ALTER COLUMN "status" DROP DEFAULT;

ALTER TABLE "Donation"
ALTER COLUMN "status" TYPE "DonationStatus_new"
USING (
  CASE "status"::text
    WHEN 'CLAIMED' THEN 'ACCEPTED'::"DonationStatus_new"
    ELSE "status"::text::"DonationStatus_new"
  END
);

ALTER TYPE "DonationStatus" RENAME TO "DonationStatus_old";
ALTER TYPE "DonationStatus_new" RENAME TO "DonationStatus";
DROP TYPE "DonationStatus_old";

ALTER TABLE "Donation" ALTER COLUMN "status" SET DEFAULT 'AVAILABLE';

-- Update Donation columns for quantity, quantityUnit, preparedAt, image metadata, and safetyChecklist
ALTER TABLE "Donation"
DROP COLUMN IF EXISTS "portions",
DROP COLUMN IF EXISTS "weightKg",
ADD COLUMN "quantity" DOUBLE PRECISION NOT NULL DEFAULT 1,
ADD COLUMN "quantityUnit" TEXT NOT NULL DEFAULT 'portions',
ADD COLUMN "preparedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "imageMimeType" TEXT,
ADD COLUMN "imageOriginalName" TEXT,
ADD COLUMN "safetyChecklist" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN "cancelledAt" TIMESTAMP(3),
ADD COLUMN "expiredAt" TIMESTAMP(3),
ALTER COLUMN "neighborhood" DROP NOT NULL,
ALTER COLUMN "pickupWindowEnd" DROP NOT NULL;

ALTER TABLE "Donation"
ALTER COLUMN "quantity" DROP DEFAULT,
ALTER COLUMN "preparedAt" DROP DEFAULT,
ALTER COLUMN "safetyChecklist" DROP DEFAULT;

CREATE INDEX IF NOT EXISTS "Donation_category_idx" ON "Donation"("category");

-- Update DonationRequest quantity column to match Donation.quantity
ALTER TABLE "DonationRequest"
DROP COLUMN IF EXISTS "requestedPortions",
ADD COLUMN "requestedQuantity" DOUBLE PRECISION NOT NULL DEFAULT 1;

ALTER TABLE "DonationRequest"
ALTER COLUMN "requestedQuantity" DROP DEFAULT;

CREATE INDEX IF NOT EXISTS "DonationRequest_ngoProfileId_idx" ON "DonationRequest"("ngoProfileId");
