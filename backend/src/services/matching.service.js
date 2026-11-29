import { prisma } from "../config/database.js";
import { getMatchingConfig, normalizeWeights } from "../config/matching.config.js";
import { expireOverdueDonations } from "../jobs/expiry.job.js";
import { AppError } from "../utils/AppError.js";
import { computeUrgencyMeta } from "../utils/donationSerializer.js";
import { logger } from "../utils/logger.js";
import {
  broadcastPersistedNotifications,
  createNotificationsInTx,
} from "./notification.service.js";

const OPEN_DONATION_STATUSES = new Set(["AVAILABLE", "REQUESTED"]);

const CATEGORY_TEXT_KEYWORDS = {
  COOKED_MEALS: ["cooked", "meal", "meals", "lunch", "dinner", "rice", "curry", "hot"],
  BAKERY_PRODUCE: ["bakery", "bread", "produce", "vegetable", "vegetables", "fruit", "fruits"],
  PACKAGED_STAPLES: ["packaged", "staple", "staples", "grain", "grains", "dry", "canned"],
  DAIRY_BEVERAGES: ["dairy", "milk", "yogurt", "beverage", "beverages", "juice"],
  OTHER: ["food", "surplus"],
};

/**
 * Compute great-circle distance in kilometers using the Haversine formula.
 */
export function calculateHaversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Number((2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(2));
}

function tokenizeLocation(value) {
  if (!value || typeof value !== "string") return [];
  return value
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3);
}

/**
 * Check if NGO serviceArea / neighborhood / city shares meaningful location
 * tokens with the donation pickup address / neighborhood / donor city.
 */
export function checkServiceAreaOverlap(donation, ngoProfile) {
  const ngoTokens = new Set([
    ...tokenizeLocation(ngoProfile.serviceArea),
    ...tokenizeLocation(ngoProfile.neighborhood),
  ]);

  const donationTokens = [
    ...tokenizeLocation(donation.neighborhood),
    ...tokenizeLocation(donation.pickupAddress),
    ...tokenizeLocation(donation.donorProfile?.neighborhood),
  ];

  if (ngoTokens.size === 0 || donationTokens.length === 0) {
    return false;
  }

  return donationTokens.some((tok) => ngoTokens.has(tok));
}

function textMatchesRequirement(donation, ngoProfile) {
  const reqText = (ngoProfile.currentFoodRequirement || "").trim().toLowerCase();
  if (!reqText) return false;

  const haystack = `${donation.title || ""} ${donation.description || ""}`.toLowerCase();
  const reqTokens = tokenizeLocation(reqText);
  return reqTokens.some((tok) => haystack.includes(tok));
}

/**
 * Pure deterministic scoring function computing a transparent suitability score
 * (0 to 100) and detailed factor breakdown for one (donation, ngoProfile) pair.
 */
export function scoreDonationNgoMatch(donation, ngoProfile, context = {}) {
  const now = context.now instanceof Date ? context.now : new Date();
  const baseConfig = getMatchingConfig();
  const weights = context.weights
    ? normalizeWeights(context.weights)
    : baseConfig.weights;
  const maxDistanceKm = context.maxDistanceKm || baseConfig.maxDistanceKm;
  const pendingMultiplier =
    context.pendingVerificationMultiplier ??
    baseConfig.pendingVerificationMultiplier;

  const expiresAt = new Date(donation.expiresAt);
  const userIsActive =
    ngoProfile.user ? ngoProfile.user.isActive !== false && ngoProfile.user.accountStatus === "ACTIVE" : true;

  if (
    !OPEN_DONATION_STATUSES.has(donation.status) ||
    expiresAt <= now ||
    !userIsActive ||
    ngoProfile.verificationStatus === "REJECTED"
  ) {
    return {
      eligible: false,
      score: 0,
      distanceKm: null,
      coordinatesAvailable: false,
      urgencyLevel: "EXPIRED",
      remainingHours: 0,
      breakdown: null,
      reasons: ["Donation or NGO account is not currently eligible for matching"],
    };
  }

  const reasons = [];

  // 1. Distance & service area suitability
  const donorLat = donation.latitude ?? donation.donorProfile?.latitude ?? null;
  const donorLng = donation.longitude ?? donation.donorProfile?.longitude ?? null;
  const ngoLat = ngoProfile.latitude ?? null;
  const ngoLng = ngoProfile.longitude ?? null;

  const hasCoords =
    typeof donorLat === "number" &&
    typeof donorLng === "number" &&
    typeof ngoLat === "number" &&
    typeof ngoLng === "number";

  const serviceAreaMatch = checkServiceAreaOverlap(donation, ngoProfile);
  let distanceKm = null;
  let distanceScore = 0;

  if (hasCoords) {
    distanceKm = calculateHaversineKm(donorLat, donorLng, ngoLat, ngoLng);
    const linear = Math.max(0, 1 - distanceKm / maxDistanceKm);
    distanceScore = serviceAreaMatch ? Math.min(1, linear + 0.1) : linear;
    reasons.push(
      `${distanceKm} km distance (${
        serviceAreaMatch ? "matches" : "outside"
      } NGO service area "${ngoProfile.serviceArea}")`
    );
  } else {
    distanceScore = serviceAreaMatch ? 0.75 : 0.35;
    reasons.push(
      `Coordinates missing; scored via ${
        serviceAreaMatch ? "matching" : "unconfirmed"
      } service area "${ngoProfile.serviceArea}"`
    );
  }

  // 2. Food category match (actual NGO preferredCategories or past requested categories)
  const preferredCategories = Array.isArray(ngoProfile.preferredCategories)
    ? ngoProfile.preferredCategories
    : [];
  const historicalCategories = Array.isArray(context.historicalCategories)
    ? context.historicalCategories
    : [];

  let categoryScore = 0.5;
  if (preferredCategories.includes(donation.category)) {
    categoryScore = 1.0;
    reasons.push(`Matches NGO preferred category (${donation.category})`);
  } else if (preferredCategories.length === 0) {
    const reqKeywords = CATEGORY_TEXT_KEYWORDS[donation.category] || [];
    const reqText = (ngoProfile.currentFoodRequirement || "").toLowerCase();
    const textCategoryMatch =
      reqText && reqKeywords.some((kw) => reqText.includes(kw));

    if (historicalCategories.includes(donation.category)) {
      categoryScore = 0.85;
      reasons.push(`Matches NGO past requested category (${donation.category})`);
    } else if (textCategoryMatch) {
      categoryScore = 0.85;
      reasons.push(
        `Current NGO food requirement aligns with ${donation.category}`
      );
    } else {
      categoryScore = 0.5;
      reasons.push("NGO has no specific food category restrictions configured");
    }
  } else {
    categoryScore = 0.15;
    reasons.push(
      `Category ${donation.category} is outside NGO's preferred categories (${preferredCategories.join(
        ", "
      )})`
    );
  }

  // 3. Quantity requested vs available & current food requirements
  const targetQuantity =
    context.existingRequest?.requestedQuantity ??
    ngoProfile.requiredQuantity ??
    null;
  const keywordMatch = textMatchesRequirement(donation, ngoProfile);

  let quantityScore = 0.5;
  if (typeof targetQuantity === "number" && targetQuantity > 0) {
    quantityScore =
      Math.min(donation.quantity, targetQuantity) /
      Math.max(donation.quantity, targetQuantity);
    if (keywordMatch && quantityScore < 1) {
      quantityScore = Math.min(1, quantityScore + 0.1);
    }
    reasons.push(
      `${donation.quantity} ${donation.quantityUnit} available vs ${targetQuantity} needed (${Math.round(
        quantityScore * 100
      )}% quantity fit)`
    );
  } else if (keywordMatch) {
    quantityScore = 0.75;
    reasons.push(
      `Matches NGO stated food requirement: "${ngoProfile.currentFoodRequirement}"`
    );
  } else {
    quantityScore = 0.5;
    reasons.push("NGO has not declared a specific required quantity");
  }

  // 4. Urgency & expiry deadline
  const { urgencyLevel, remainingHours } = computeUrgencyMeta(
    expiresAt,
    donation.status
  );
  let urgencyScore = 0.4;
  if (remainingHours <= 2) {
    urgencyScore = 1.0;
    reasons.push(`Critical urgency: ~${remainingHours}h until expiry deadline`);
  } else if (remainingHours <= 4) {
    urgencyScore = 0.85;
    reasons.push(`High urgency: ~${remainingHours}h until expiry deadline`);
  } else if (remainingHours <= 12) {
    urgencyScore = 0.65;
    reasons.push(`Moderate urgency: ~${remainingHours}h until expiry deadline`);
  } else {
    urgencyScore = 0.4;
    reasons.push(`Standard window: ~${remainingHours}h remaining`);
  }

  // 5. NGO current capacity & cold storage compatibility
  const committedTodayQty = Number(context.committedTodayQty || 0);
  let capacityScore = 0.5;
  if (
    typeof ngoProfile.dailyMealCapacity === "number" &&
    ngoProfile.dailyMealCapacity > 0
  ) {
    const remainingCapacity = Math.max(
      0,
      ngoProfile.dailyMealCapacity - committedTodayQty
    );
    if (remainingCapacity >= donation.quantity) {
      capacityScore = 1.0;
      reasons.push(
        `NGO has ${remainingCapacity} remaining daily capacity (covers ${donation.quantity} ${donation.quantityUnit})`
      );
    } else if (remainingCapacity > 0) {
      capacityScore = remainingCapacity / donation.quantity;
      reasons.push(
        `Partial NGO daily capacity (${remainingCapacity} remaining vs ${donation.quantity} available)`
      );
    } else {
      capacityScore = 0.0;
      reasons.push(
        `NGO daily capacity (${ngoProfile.dailyMealCapacity}) is fully committed today`
      );
    }
  } else {
    reasons.push("NGO daily capacity not specified");
  }

  const needsColdChain =
    donation.storageType === "REFRIGERATED" ||
    donation.storageType === "FROZEN";
  if (needsColdChain && !ngoProfile.hasColdStorage) {
    capacityScore = Number((capacityScore * 0.5).toFixed(4));
    reasons.push(
      `Cold-chain notice: batch requires ${donation.storageType} storage, not listed on NGO profile`
    );
  }

  // Verification multiplier (VERIFIED = 1.0x, PENDING = configurable multiplier)
  const isVerified = ngoProfile.verificationStatus === "VERIFIED";
  const verificationMultiplier = isVerified ? 1.0 : pendingMultiplier;
  if (isVerified) {
    reasons.push("NGO is verified and active");
  } else {
    reasons.push(
      `NGO is active but verification is PENDING (${verificationMultiplier}x multiplier)`
    );
  }

  const rawWeighted =
    distanceScore * weights.distance +
    categoryScore * weights.category +
    quantityScore * weights.quantity +
    urgencyScore * weights.urgency +
    capacityScore * weights.capacity;

  const finalScore = Math.round(rawWeighted * verificationMultiplier * 1000) / 10;

  const breakdown = {
    distance: {
      score: Number(distanceScore.toFixed(4)),
      weight: weights.distance,
      weightedPoints: Number((distanceScore * weights.distance * 100).toFixed(2)),
    },
    category: {
      score: Number(categoryScore.toFixed(4)),
      weight: weights.category,
      weightedPoints: Number((categoryScore * weights.category * 100).toFixed(2)),
    },
    quantity: {
      score: Number(quantityScore.toFixed(4)),
      weight: weights.quantity,
      weightedPoints: Number((quantityScore * weights.quantity * 100).toFixed(2)),
    },
    urgency: {
      score: Number(urgencyScore.toFixed(4)),
      weight: weights.urgency,
      weightedPoints: Number((urgencyScore * weights.urgency * 100).toFixed(2)),
    },
    capacity: {
      score: Number(capacityScore.toFixed(4)),
      weight: weights.capacity,
      weightedPoints: Number((capacityScore * weights.capacity * 100).toFixed(2)),
    },
    verificationMultiplier,
    coordinatesAvailable: hasCoords,
  };

  return {
    eligible: true,
    score: finalScore,
    distanceKm,
    coordinatesAvailable: hasCoords,
    urgencyLevel,
    remainingHours,
    verificationStatus: ngoProfile.verificationStatus,
    breakdown,
    reasons,
  };
}

function getStartOfDay(date = new Date()) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  return start;
}

async function buildNgoContext(ngoProfile, db, now = new Date()) {
  const dayStart = getStartOfDay(now);
  const requests = Array.isArray(ngoProfile.donationRequests)
    ? ngoProfile.donationRequests
    : await db.donationRequest.findMany({
        where: { ngoProfileId: ngoProfile.id },
        include: { donation: { select: { category: true } } },
      });

  const committedTodayQty = requests
    .filter(
      (r) =>
        (r.status === "APPROVED" || r.status === "COMPLETED") &&
        new Date(r.updatedAt || r.createdAt) >= dayStart
    )
    .reduce((sum, r) => sum + Number(r.requestedQuantity || 0), 0);

  const historicalCategories = [
    ...new Set(
      requests
        .filter((r) => r.status !== "REJECTED" && r.donation?.category)
        .map((r) => r.donation.category)
    ),
  ];

  return { committedTodayQty, historicalCategories };
}

function serializeRecommendationRow(row, existingRequest = null) {
  const config = getMatchingConfig();

  return {
    id: row.id,
    donationId: row.donationId,
    ngoProfileId: row.ngoProfileId,
    score: row.score,
    distanceKm: row.distanceKm ?? null,
    coordinatesAvailable: Boolean(row.breakdown?.coordinatesAvailable),
    urgencyLevel: row.urgencyLevel,
    breakdown: row.breakdown,
    reasons: row.reasons ?? [],
    donorStatus: row.donorStatus,
    ngoStatus: row.ngoStatus,
    recalculatedAt: row.recalculatedAt,
    existingRequest: existingRequest
      ? {
          id: existingRequest.id,
          status: existingRequest.status,
          requestedQuantity: existingRequest.requestedQuantity,
          notes: existingRequest.notes ?? null,
        }
      : null,
    ...(row.ngoProfile
      ? {
          ngoProfile: {
            id: row.ngoProfile.id,
            organizationName: row.ngoProfile.organizationName,
            contactPerson: row.ngoProfile.contactPerson,
            verificationStatus: row.ngoProfile.verificationStatus,
            dailyMealCapacity: row.ngoProfile.dailyMealCapacity ?? null,
            hasColdStorage: row.ngoProfile.hasColdStorage,
            preferredCategories: row.ngoProfile.preferredCategories ?? [],
            currentFoodRequirement:
              row.ngoProfile.currentFoodRequirement ?? null,
            requiredQuantity: row.ngoProfile.requiredQuantity ?? null,
            serviceArea: row.ngoProfile.serviceArea,
            address: row.ngoProfile.address,
            latitude: row.ngoProfile.latitude ?? null,
            longitude: row.ngoProfile.longitude ?? null,
          },
        }
      : {}),
    ...(row.donation
      ? {
          donation: {
            id: row.donation.id,
            title: row.donation.title,
            category: row.donation.category,
            quantity: row.donation.quantity,
            quantityUnit: row.donation.quantityUnit,
            storageType: row.donation.storageType,
            pickupAddress: row.donation.pickupAddress,
            neighborhood: row.donation.neighborhood ?? null,
            expiresAt: row.donation.expiresAt,
            status: row.donation.status,
            donorOrganization:
              row.donation.donorProfile?.organizationName ?? null,
          },
        }
      : {}),
    scoringModelDisclaimer: config.disclaimer,
  };
}

/**
 * Recalculate persisted MatchRecommendation rows for a single donation across
 * all active, non-rejected NGOs in PostgreSQL.
 */
export async function recalculateRecommendationsForDonation(
  donationId,
  db = prisma
) {
  const now = new Date();
  const donation = await db.donation.findUnique({
    where: { id: donationId },
    include: {
      donorProfile: true,
      requests: true,
    },
  });

  if (
    !donation ||
    !OPEN_DONATION_STATUSES.has(donation.status) ||
    new Date(donation.expiresAt) <= now
  ) {
    await db.matchRecommendation.deleteMany({
      where: { donationId },
    });
    return [];
  }

  const ngos = await db.nGOProfile.findMany({
    where: {
      verificationStatus: { not: "REJECTED" },
      user: { isActive: true, accountStatus: "ACTIVE" },
    },
    include: {
      user: { select: { id: true, isActive: true, accountStatus: true } },
      donationRequests: {
        include: { donation: { select: { category: true } } },
      },
    },
  });

  const saved = [];
  for (const ngo of ngos) {
    const ngoContext = await buildNgoContext(ngo, db, now);
    const existingReq = donation.requests.find(
      (r) => r.ngoProfileId === ngo.id
    );
    const scored = scoreDonationNgoMatch(donation, ngo, {
      ...ngoContext,
      existingRequest: existingReq || null,
      now,
    });

    if (!scored.eligible) {
      continue;
    }

    const row = await db.matchRecommendation.upsert({
      where: {
        donationId_ngoProfileId: {
          donationId: donation.id,
          ngoProfileId: ngo.id,
        },
      },
      update: {
        score: scored.score,
        distanceKm: scored.distanceKm,
        urgencyLevel: scored.urgencyLevel,
        breakdown: scored.breakdown,
        reasons: scored.reasons,
        recalculatedAt: now,
      },
      create: {
        donationId: donation.id,
        ngoProfileId: ngo.id,
        score: scored.score,
        distanceKm: scored.distanceKm,
        urgencyLevel: scored.urgencyLevel,
        breakdown: scored.breakdown,
        reasons: scored.reasons,
        donorStatus: "SUGGESTED",
        ngoStatus: "SUGGESTED",
        recalculatedAt: now,
      },
      include: {
        ngoProfile: true,
        donation: { include: { donorProfile: true } },
      },
    });
    saved.push(row);
  }

  return saved;
}

/**
 * Recalculate persisted MatchRecommendation rows for a single NGO across all
 * open, non-expired donations in PostgreSQL.
 */
export async function recalculateRecommendationsForNgo(
  ngoProfileId,
  db = prisma
) {
  const now = new Date();
  const ngo = await db.nGOProfile.findUnique({
    where: { id: ngoProfileId },
    include: {
      user: { select: { id: true, isActive: true, accountStatus: true } },
      donationRequests: {
        include: { donation: { select: { category: true } } },
      },
    },
  });

  if (
    !ngo ||
    !ngo.user?.isActive ||
    ngo.user?.accountStatus !== "ACTIVE" ||
    ngo.verificationStatus === "REJECTED"
  ) {
    await db.matchRecommendation.deleteMany({
      where: { ngoProfileId },
    });
    return [];
  }

  const openDonations = await db.donation.findMany({
    where: {
      status: { in: ["AVAILABLE", "REQUESTED"] },
      expiresAt: { gt: now },
    },
    include: {
      donorProfile: true,
      requests: true,
    },
  });

  const ngoContext = await buildNgoContext(ngo, db, now);
  const saved = [];

  for (const donation of openDonations) {
    const existingReq = donation.requests.find(
      (r) => r.ngoProfileId === ngo.id
    );
    const scored = scoreDonationNgoMatch(donation, ngo, {
      ...ngoContext,
      existingRequest: existingReq || null,
      now,
    });

    if (!scored.eligible) {
      continue;
    }

    const row = await db.matchRecommendation.upsert({
      where: {
        donationId_ngoProfileId: {
          donationId: donation.id,
          ngoProfileId: ngo.id,
        },
      },
      update: {
        score: scored.score,
        distanceKm: scored.distanceKm,
        urgencyLevel: scored.urgencyLevel,
        breakdown: scored.breakdown,
        reasons: scored.reasons,
        recalculatedAt: now,
      },
      create: {
        donationId: donation.id,
        ngoProfileId: ngo.id,
        score: scored.score,
        distanceKm: scored.distanceKm,
        urgencyLevel: scored.urgencyLevel,
        breakdown: scored.breakdown,
        reasons: scored.reasons,
        donorStatus: "SUGGESTED",
        ngoStatus: "SUGGESTED",
        recalculatedAt: now,
      },
      include: {
        ngoProfile: true,
        donation: { include: { donorProfile: true } },
      },
    });
    saved.push(row);
  }

  return saved;
}

/**
 * Safely trigger background/inline recalculation without failing core mutations
 * if match tables aren't involved in a narrower test double.
 */
export async function safeRecalculateForDonation(donationId, db = prisma) {
  if (!db.matchRecommendation) return;
  try {
    await recalculateRecommendationsForDonation(donationId, db);
  } catch (error) {
    logger.warn("Recommendation recalculation for donation failed", {
      donationId,
      reason: error.message,
    });
  }
}

export async function safeRecalculateForNgo(ngoProfileId, db = prisma) {
  if (!db.matchRecommendation) return;
  try {
    await recalculateRecommendationsForNgo(ngoProfileId, db);
  } catch (error) {
    logger.warn("Recommendation recalculation for NGO failed", {
      ngoProfileId,
      reason: error.message,
    });
  }
}

/**
 * Retrieve ranked NGO recommendations for a Donor's open donation.
 */
export async function getRecommendationsForDonation(
  user,
  donationId,
  filters = {},
  db = prisma
) {
  try {
    await expireOverdueDonations(db);
  } catch {
    // Continue with live deadline checks
  }

  const donation = await db.donation.findUnique({
    where: { id: donationId },
    include: { requests: true },
  });

  if (!donation) {
    throw AppError.notFound("Donation listing not found");
  }

  const isOwningDonor =
    user.role === "DONOR" && user.donorProfile?.id === donation.donorProfileId;
  if (!isOwningDonor && user.role !== "ADMIN") {
    throw AppError.forbidden(
      "You are not authorized to view NGO recommendations for this donation"
    );
  }

  await recalculateRecommendationsForDonation(donationId, db);

  const rows = await db.matchRecommendation.findMany({
    where: {
      donationId,
      ...(filters.includeIgnored ? {} : { donorStatus: { not: "IGNORED" } }),
      ...(filters.minScore !== undefined
        ? { score: { gte: filters.minScore } }
        : {}),
      ...(filters.verifiedOnly
        ? { ngoProfile: { verificationStatus: "VERIFIED" } }
        : {}),
    },
    orderBy: [{ score: "desc" }],
    include: {
      ngoProfile: true,
      donation: { include: { donorProfile: true } },
    },
  });

  const searchLower = (filters.search || "").trim().toLowerCase();

  return rows
    .filter((row) => {
      if (
        filters.maxDistanceKm !== undefined &&
        row.distanceKm !== null &&
        row.distanceKm > filters.maxDistanceKm
      ) {
        return false;
      }
      if (searchLower) {
        const hay = `${row.ngoProfile?.organizationName || ""} ${
          row.ngoProfile?.serviceArea || ""
        }`.toLowerCase();
        if (!hay.includes(searchLower)) return false;
      }
      return true;
    })
    .map((row) => {
      const existingReq = donation.requests.find(
        (r) => r.ngoProfileId === row.ngoProfileId
      );
      return serializeRecommendationRow(row, existingReq || null);
    });
}

/**
 * Retrieve ranked donation recommendations for the authenticated NGO.
 */
export async function getRecommendationsForNgo(user, filters = {}, db = prisma) {
  if (!user.ngoProfile) {
    throw AppError.forbidden("NGO profile is required to view recommendations");
  }

  if (user.ngoProfile.verificationStatus === "REJECTED") {
    throw AppError.forbidden(
      "Rejected NGO accounts cannot receive donation recommendations"
    );
  }

  try {
    await expireOverdueDonations(db);
  } catch {
    // Continue with live deadline checks
  }

  await recalculateRecommendationsForNgo(user.ngoProfile.id, db);

  const now = new Date();
  const rows = await db.matchRecommendation.findMany({
    where: {
      ngoProfileId: user.ngoProfile.id,
      ...(filters.includeIgnored ? {} : { ngoStatus: { not: "IGNORED" } }),
      ...(filters.minScore !== undefined
        ? { score: { gte: filters.minScore } }
        : {}),
      ...(filters.urgency && filters.urgency !== "ALL"
        ? { urgencyLevel: filters.urgency }
        : {}),
      donation: {
        status: { in: ["AVAILABLE", "REQUESTED"] },
        expiresAt: { gt: now },
        ...(filters.category ? { category: filters.category } : {}),
      },
    },
    orderBy: [{ score: "desc" }],
    include: {
      ngoProfile: true,
      donation: {
        include: {
          donorProfile: true,
          requests: { where: { ngoProfileId: user.ngoProfile.id } },
        },
      },
    },
  });

  const searchLower = (filters.search || "").trim().toLowerCase();

  return rows
    .filter((row) => {
      if (
        filters.maxDistanceKm !== undefined &&
        row.distanceKm !== null &&
        row.distanceKm > filters.maxDistanceKm
      ) {
        return false;
      }
      if (searchLower) {
        const hay = `${row.donation?.title || ""} ${
          row.donation?.pickupAddress || ""
        } ${row.donation?.donorProfile?.organizationName || ""}`.toLowerCase();
        if (!hay.includes(searchLower)) return false;
      }
      return true;
    })
    .map((row) => {
      const existingReq = row.donation?.requests?.[0] || null;
      return serializeRecommendationRow(row, existingReq);
    });
}

/**
 * Mark a recommendation as IGNORED or restore it to SUGGESTED for the acting
 * Donor or NGO.
 */
export async function updateRecommendationStatus(
  user,
  recommendationId,
  nextStatus,
  db = prisma
) {
  const rec = await db.matchRecommendation.findUnique({
    where: { id: recommendationId },
    include: {
      donation: { include: { donorProfile: true } },
      ngoProfile: true,
    },
  });

  if (!rec) {
    throw AppError.notFound("Match recommendation not found");
  }

  let updateField = null;
  if (
    user.role === "DONOR" &&
    user.donorProfile?.id === rec.donation?.donorProfileId
  ) {
    updateField = { donorStatus: nextStatus };
  } else if (
    user.role === "NGO" &&
    user.ngoProfile?.id === rec.ngoProfileId
  ) {
    updateField = { ngoStatus: nextStatus };
  } else {
    throw AppError.forbidden(
      "You are not authorized to modify this recommendation"
    );
  }

  const updated = await db.matchRecommendation.update({
    where: { id: recommendationId },
    data: updateField,
    include: {
      ngoProfile: true,
      donation: { include: { donorProfile: true } },
    },
  });

  return serializeRecommendationRow(updated);
}

/**
 * Accept/act on a recommendation explicitly:
 * - NGO: creates an explicit DonationRequest (never auto-accepts donation).
 * - DONOR: if NGO already submitted a PENDING request, explicitly accepts it
 *   transactionally; otherwise sends a match invitation Notification to the NGO.
 */
export async function acceptRecommendation(
  user,
  recommendationId,
  payload = {},
  db = prisma
) {
  const rec = await db.matchRecommendation.findUnique({
    where: { id: recommendationId },
    include: {
      donation: { include: { donorProfile: true, requests: true } },
      ngoProfile: { include: { user: { select: { id: true } } } },
    },
  });

  if (!rec) {
    throw AppError.notFound("Match recommendation not found");
  }

  if (user.role === "NGO") {
    if (user.ngoProfile?.id !== rec.ngoProfileId) {
      throw AppError.forbidden(
        "You are not authorized to accept another NGO's recommendation"
      );
    }

    const donationService = await import("./donation.service.js");

    const requestedQuantity =
      payload.requestedQuantity ??
      rec.ngoProfile?.requiredQuantity ??
      rec.donation.quantity;

    const createdRequest = await donationService.createDonationRequest(
      user,
      rec.donationId,
      {
        requestedQuantity: Math.min(requestedQuantity, rec.donation.quantity),
        notes:
          payload.notes ||
          `Submitted from Match Recommendation (score: ${rec.score}/100)`,
      },
      db
    );

    await safeRecalculateForDonation(rec.donationId, db);

    return {
      outcome: "REQUEST_SUBMITTED",
      request: createdRequest,
    };
  }

  if (user.role === "DONOR") {
    if (user.donorProfile?.id !== rec.donation?.donorProfileId) {
      throw AppError.forbidden(
        "Only the owning donor can act on recommendations for this donation"
      );
    }

    const pendingReq = rec.donation.requests.find(
      (r) => r.ngoProfileId === rec.ngoProfileId && r.status === "PENDING"
    );

    if (pendingReq) {
      const donationService = await import("./donation.service.js");
      const updatedDonation = await donationService.respondToDonationRequest(
        user,
        rec.donationId,
        pendingReq.id,
        { action: "ACCEPT" },
        db
      );
      return {
        outcome: "REQUEST_ACCEPTED",
        donation: updatedDonation,
      };
    }

    // Never force-assign without an NGO request; send an explicit match invitation instead.
    let createdNotifs = [];
    const updatedRec = await db.$transaction(async (tx) => {
      const next = await tx.matchRecommendation.update({
        where: { id: recommendationId },
        data: { donorStatus: "INVITED" },
        include: {
          ngoProfile: true,
          donation: { include: { donorProfile: true } },
        },
      });

      if (rec.ngoProfile?.user?.id) {
        createdNotifs = await createNotificationsInTx(tx, [
          {
            userId: rec.ngoProfile.user.id,
            type: "DONATION_MATCH",
            title: "Donor Match Invitation",
            message: `${rec.donation.donorProfile?.organizationName || "A donor"} invited your NGO to review "${rec.donation.title}" (${rec.donation.quantity} ${rec.donation.quantityUnit}).`,
            referenceType: "DONATION",
            referenceId: rec.donationId,
          },
        ]);
      }

      return next;
    });

    await broadcastPersistedNotifications(createdNotifs, db);

    return {
      outcome: "INVITED_NGO",
      recommendation: serializeRecommendationRow(updatedRec),
    };
  }

  throw AppError.forbidden("Only DONOR or NGO users can accept recommendations");
}
