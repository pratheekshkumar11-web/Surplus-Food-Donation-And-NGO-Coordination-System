/**
 * Configurable heuristic weights for donor-NGO matching.
 *
 * IMPORTANT: These weights are transparent operational heuristics chosen for
 * food-rescue coordination and are NOT scientifically or clinically validated.
 * Override any weight via environment variables (MATCH_WEIGHT_*) or pass
 * custom weights into scoreDonationNgoMatch() for experimentation/testing.
 */

export const DEFAULT_MATCHING_WEIGHTS = {
  distance: 0.3, // 30%
  category: 0.2, // 20%
  quantity: 0.2, // 20%
  urgency: 0.15, // 15%
  capacity: 0.15, // 15%
};

export const DEFAULT_MAX_DISTANCE_KM = 25;
export const DEFAULT_PENDING_VERIFICATION_MULTIPLIER = 0.85;

function parseWeight(raw, fallback) {
  if (raw === undefined || raw === null || raw === "") {
    return fallback;
  }
  const num = Number(raw);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

/**
 * Normalize weights so any custom configuration sums cleanly to 1.0.
 */
export function normalizeWeights(weights = DEFAULT_MATCHING_WEIGHTS) {
  const clean = {
    distance: parseWeight(weights.distance, DEFAULT_MATCHING_WEIGHTS.distance),
    category: parseWeight(weights.category, DEFAULT_MATCHING_WEIGHTS.category),
    quantity: parseWeight(weights.quantity, DEFAULT_MATCHING_WEIGHTS.quantity),
    urgency: parseWeight(weights.urgency, DEFAULT_MATCHING_WEIGHTS.urgency),
    capacity: parseWeight(weights.capacity, DEFAULT_MATCHING_WEIGHTS.capacity),
  };

  const sum =
    clean.distance +
    clean.category +
    clean.quantity +
    clean.urgency +
    clean.capacity;

  if (sum <= 0) {
    return { ...DEFAULT_MATCHING_WEIGHTS };
  }

  return {
    distance: Number((clean.distance / sum).toFixed(4)),
    category: Number((clean.category / sum).toFixed(4)),
    quantity: Number((clean.quantity / sum).toFixed(4)),
    urgency: Number((clean.urgency / sum).toFixed(4)),
    capacity: Number((clean.capacity / sum).toFixed(4)),
  };
}

export function getMatchingConfig(rawEnv = process.env) {
  const weights = normalizeWeights({
    distance: rawEnv.MATCH_WEIGHT_DISTANCE,
    category: rawEnv.MATCH_WEIGHT_CATEGORY,
    quantity: rawEnv.MATCH_WEIGHT_QUANTITY,
    urgency: rawEnv.MATCH_WEIGHT_URGENCY,
    capacity: rawEnv.MATCH_WEIGHT_CAPACITY,
  });

  const maxDistanceKm = (() => {
    const val = Number(rawEnv.MATCH_MAX_DISTANCE_KM);
    return Number.isFinite(val) && val > 0 ? val : DEFAULT_MAX_DISTANCE_KM;
  })();

  const pendingVerificationMultiplier = (() => {
    const val = Number(rawEnv.MATCH_PENDING_TRUST_MULTIPLIER);
    return Number.isFinite(val) && val > 0 && val <= 1
      ? val
      : DEFAULT_PENDING_VERIFICATION_MULTIPLIER;
  })();

  return {
    weights,
    maxDistanceKm,
    pendingVerificationMultiplier,
    disclaimer:
      "Suitability scores use configurable heuristic weights (distance, category, quantity, urgency, capacity) and are advisory only; donations are never automatically accepted by score.",
  };
}
