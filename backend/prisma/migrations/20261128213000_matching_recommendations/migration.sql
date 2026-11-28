-- CreateEnum
CREATE TYPE "RecommendationStatus" AS ENUM ('SUGGESTED', 'IGNORED', 'INVITED');

-- AlterTable NGOProfile: add actual food requirement and category preference fields
ALTER TABLE "NGOProfile"
ADD COLUMN "preferredCategories" "FoodCategory"[] DEFAULT ARRAY[]::"FoodCategory"[],
ADD COLUMN "currentFoodRequirement" TEXT,
ADD COLUMN "requiredQuantity" DOUBLE PRECISION;

-- CreateTable MatchRecommendation
CREATE TABLE "MatchRecommendation" (
    "id" TEXT NOT NULL,
    "donationId" TEXT NOT NULL,
    "ngoProfileId" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "distanceKm" DOUBLE PRECISION,
    "urgencyLevel" TEXT NOT NULL,
    "breakdown" JSONB NOT NULL,
    "reasons" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "donorStatus" "RecommendationStatus" NOT NULL DEFAULT 'SUGGESTED',
    "ngoStatus" "RecommendationStatus" NOT NULL DEFAULT 'SUGGESTED',
    "recalculatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MatchRecommendation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MatchRecommendation_donationId_ngoProfileId_key" ON "MatchRecommendation"("donationId", "ngoProfileId");

-- CreateIndex
CREATE INDEX "MatchRecommendation_donationId_score_idx" ON "MatchRecommendation"("donationId", "score");

-- CreateIndex
CREATE INDEX "MatchRecommendation_ngoProfileId_score_idx" ON "MatchRecommendation"("ngoProfileId", "score");

-- AddForeignKey
ALTER TABLE "MatchRecommendation"
ADD CONSTRAINT "MatchRecommendation_donationId_fkey"
FOREIGN KEY ("donationId") REFERENCES "Donation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchRecommendation"
ADD CONSTRAINT "MatchRecommendation_ngoProfileId_fkey"
FOREIGN KEY ("ngoProfileId") REFERENCES "NGOProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
