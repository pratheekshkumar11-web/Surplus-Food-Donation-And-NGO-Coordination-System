-- Update DeliveryStatus enum to follow explicit pickup/transit/delivery workflow
CREATE TYPE "DeliveryStatus_new" AS ENUM (
  'ACCEPTED',
  'VOLUNTEER_ASSIGNED',
  'PICKUP_CONFIRMED',
  'IN_TRANSIT',
  'DELIVERY_CONFIRMED',
  'FAILED',
  'CANCELLED'
);

ALTER TABLE "Delivery" ALTER COLUMN "status" DROP DEFAULT;

ALTER TABLE "Delivery"
ALTER COLUMN "status" TYPE "DeliveryStatus_new"
USING (
  CASE "status"::text
    WHEN 'ASSIGNED' THEN 'VOLUNTEER_ASSIGNED'::"DeliveryStatus_new"
    WHEN 'EN_ROUTE_PICKUP' THEN 'VOLUNTEER_ASSIGNED'::"DeliveryStatus_new"
    WHEN 'PICKED_UP' THEN 'PICKUP_CONFIRMED'::"DeliveryStatus_new"
    WHEN 'EN_ROUTE_DROPOFF' THEN 'IN_TRANSIT'::"DeliveryStatus_new"
    WHEN 'DELIVERED' THEN 'DELIVERY_CONFIRMED'::"DeliveryStatus_new"
    ELSE "status"::text::"DeliveryStatus_new"
  END
);

ALTER TYPE "DeliveryStatus" RENAME TO "DeliveryStatus_old";
ALTER TYPE "DeliveryStatus_new" RENAME TO "DeliveryStatus";
DROP TYPE "DeliveryStatus_old";

ALTER TABLE "Delivery" ALTER COLUMN "status" SET DEFAULT 'ACCEPTED';

-- Add routing, live location consent tracking, and single-use cryptographic QR columns
ALTER TABLE "Delivery"
ADD COLUMN "deliveryNotes" TEXT,
ADD COLUMN "volunteerRequestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "assignedAt" TIMESTAMP(3),
ADD COLUMN "inTransitAt" TIMESTAMP(3),
ADD COLUMN "cancelledAt" TIMESTAMP(3),
ADD COLUMN "estimatedDurationSec" INTEGER,
ADD COLUMN "estimatedArrivalAt" TIMESTAMP(3),
ADD COLUMN "routeProvider" TEXT,
ADD COLUMN "routeGeometry" JSONB,
ADD COLUMN "isSharingLocation" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "locationConsentGrantedAt" TIMESTAMP(3),
ADD COLUMN "locationSharingStoppedAt" TIMESTAMP(3),
ADD COLUMN "volunteerLatitude" DOUBLE PRECISION,
ADD COLUMN "volunteerLongitude" DOUBLE PRECISION,
ADD COLUMN "volunteerHeading" DOUBLE PRECISION,
ADD COLUMN "volunteerSpeedKmh" DOUBLE PRECISION,
ADD COLUMN "lastLocationAt" TIMESTAMP(3),
ADD COLUMN "pickupTokenHash" TEXT,
ADD COLUMN "pickupTokenCiphertext" TEXT,
ADD COLUMN "pickupTokenIssuedAt" TIMESTAMP(3),
ADD COLUMN "pickupTokenUsedAt" TIMESTAMP(3),
ADD COLUMN "deliveryTokenHash" TEXT,
ADD COLUMN "deliveryTokenCiphertext" TEXT,
ADD COLUMN "deliveryTokenIssuedAt" TIMESTAMP(3),
ADD COLUMN "deliveryTokenUsedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "Delivery_pickupTokenHash_key" ON "Delivery"("pickupTokenHash");
CREATE UNIQUE INDEX "Delivery_deliveryTokenHash_key" ON "Delivery"("deliveryTokenHash");
