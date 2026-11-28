import env from "../config/env.js";
import { logger, redactSecrets } from "../utils/logger.js";
import { calculateHaversineKm } from "./matching.service.js";

function isValidCoordPair(point) {
  return (
    point &&
    typeof point.latitude === "number" &&
    Number.isFinite(point.latitude) &&
    typeof point.longitude === "number" &&
    Number.isFinite(point.longitude) &&
    point.latitude >= -90 &&
    point.latitude <= 90 &&
    point.longitude >= -180 &&
    point.longitude <= 180
  );
}

function buildFallbackRoute(waypoints, reason, now = new Date()) {
  let straightDistanceKm = 0;
  for (let i = 0; i < waypoints.length - 1; i += 1) {
    straightDistanceKm += calculateHaversineKm(
      waypoints[i].latitude,
      waypoints[i].longitude,
      waypoints[i + 1].latitude,
      waypoints[i + 1].longitude
    );
  }

  // Never fabricate ETA timestamps or travel durations when routing fails.
  return {
    routeAvailable: true,
    routeSource: "FALLBACK_STRAIGHT_LINE",
    etaProvided: false,
    fallbackUsed: true,
    fallbackReason: reason,
    estimatedDistanceKm: Number(straightDistanceKm.toFixed(2)),
    estimatedDurationSec: null,
    estimatedArrivalAt: null,
    calculatedAt: now.toISOString(),
    polyline: waypoints.map((pt) => [pt.latitude, pt.longitude]),
  };
}

/**
 * Calculate a driving route via OSRM (or another configured routing provider).
 * Leaflet only renders tiles and polylines; routing queries happen explicitly here
 * with graceful fallback if OSRM is unreachable, disabled, or coordinates are missing.
 */
export async function calculateDeliveryRoute(
  { origin = null, pickup = null, dropoff = null },
  options = {}
) {
  const now = options.now instanceof Date ? options.now : new Date();
  const provider =
    options.routingProvider || env.routingProvider || "osrm";
  const baseUrl = (
    options.routingBaseUrl ||
    env.routingBaseUrl ||
    "https://router.project-osrm.org"
  ).replace(/\/+$/, "");
  const timeoutMs = Number(
    options.timeoutMs || env.routingTimeoutMs || 5000
  );
  const fetchImpl = options.fetchImpl || globalThis.fetch;

  if (!isValidCoordPair(pickup) || !isValidCoordPair(dropoff)) {
    return {
      routeAvailable: false,
      routeSource: "COORDINATES_MISSING",
      etaProvided: false,
      fallbackUsed: true,
      fallbackReason:
        "Pickup or NGO drop-off coordinates are missing; displaying available location pins without road routing.",
      estimatedDistanceKm: null,
      estimatedDurationSec: null,
      estimatedArrivalAt: null,
      calculatedAt: now.toISOString(),
      polyline: [],
    };
  }

  const waypoints = [];
  if (isValidCoordPair(origin)) {
    waypoints.push({ label: "volunteer", ...origin });
  }
  waypoints.push({ label: "pickup", ...pickup });
  waypoints.push({ label: "dropoff", ...dropoff });

  if (provider === "disabled") {
    return buildFallbackRoute(
      waypoints,
      "External routing provider is disabled by configuration; displaying straight-line corridor without travel-time ETA.",
      now
    );
  }

  if (typeof fetchImpl !== "function") {
    return buildFallbackRoute(
      waypoints,
      "HTTP client unavailable for routing lookup; displaying straight-line corridor.",
      now
    );
  }

  const coordParam = waypoints
    .map((pt) => `${pt.longitude},${pt.latitude}`)
    .join(";");
  const requestUrl = `${baseUrl}/route/v1/driving/${coordParam}?overview=full&geometries=geojson`;

  try {
    const response = await fetchImpl(requestUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      return buildFallbackRoute(
        waypoints,
        `Routing service returned HTTP ${response.status}; falling back to straight-line corridor without ETA.`,
        now
      );
    }

    const payload = await response.json();
    const primaryRoute = payload?.routes?.[0];
    const rawCoords = primaryRoute?.geometry?.coordinates;

    if (
      payload?.code !== "Ok" ||
      !primaryRoute ||
      !Array.isArray(rawCoords) ||
      rawCoords.length < 2
    ) {
      return buildFallbackRoute(
        waypoints,
        "Routing service did not return a drivable road geometry; displaying straight-line corridor without ETA.",
        now
      );
    }

    // OSRM GeoJSON returns [lng, lat]; convert to Leaflet [lat, lng] tuples.
    const polyline = rawCoords
      .filter((pair) => Array.isArray(pair) && pair.length >= 2)
      .map(([lng, lat]) => [Number(lat), Number(lng)]);

    const distanceKm = Number(
      (Number(primaryRoute.distance || 0) / 1000).toFixed(2)
    );
    const hasDuration =
      typeof primaryRoute.duration === "number" &&
      Number.isFinite(primaryRoute.duration) &&
      primaryRoute.duration >= 0;

    const estimatedDurationSec = hasDuration
      ? Math.round(primaryRoute.duration)
      : null;
    const estimatedArrivalAt = hasDuration
      ? new Date(now.getTime() + estimatedDurationSec * 1000).toISOString()
      : null;

    return {
      routeAvailable: true,
      routeSource: "OSRM",
      etaProvided: hasDuration,
      fallbackUsed: false,
      fallbackReason: null,
      estimatedDistanceKm: distanceKm,
      estimatedDurationSec,
      estimatedArrivalAt,
      calculatedAt: now.toISOString(),
      polyline,
    };
  } catch (error) {
    logger.warn("OSRM routing lookup failed; using straight-line fallback", {
      reason: redactSecrets(error?.message || "Routing timeout or network error"),
    });
    return buildFallbackRoute(
      waypoints,
      "Routing service unreachable or timed out; displaying straight-line corridor without travel-time ETA.",
      now
    );
  }
}
