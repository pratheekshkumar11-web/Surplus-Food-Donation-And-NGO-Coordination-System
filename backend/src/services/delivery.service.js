import { prisma } from "../config/database.js";
import { emitDeliveryEvent, emitUserEvent } from "../realtime/socket.js";
import { AppError } from "../utils/AppError.js";
import {
  ACTIVE_TRANSIT_STATUSES,
  isUserAuthorizedForDelivery,
  serializeDelivery,
  serializeDeliveryQueueItem,
} from "../utils/deliverySerializer.js";
import { computeUrgencyMeta } from "../utils/donationSerializer.js";
import { logger, redactSecrets } from "../utils/logger.js";
import {
  generateQrTokenBundle,
  verifyQrSubmission,
} from "../utils/qrToken.js";
import { calculateDeliveryRoute } from "./routing.service.js";

export const DELIVERY_FULL_INCLUDE = {
  donation: {
    include: {
      donorProfile: {
        include: {
          user: { select: { id: true, fullName: true, phone: true } },
        },
      },
    },
  },
  donationRequest: {
    include: {
      ngoProfile: {
        include: {
          user: { select: { id: true, fullName: true, phone: true } },
        },
      },
    },
  },
  volunteerProfile: {
    include: {
      user: { select: { id: true, fullName: true, phone: true } },
    },
  },
};

function extractCoordinates(primary, secondary) {
  const latitude =
    typeof primary?.latitude === "number"
      ? primary.latitude
      : typeof secondary?.latitude === "number"
        ? secondary.latitude
        : null;
  const longitude =
    typeof primary?.longitude === "number"
      ? primary.longitude
      : typeof secondary?.longitude === "number"
        ? secondary.longitude
        : null;
  return latitude !== null && longitude !== null ? { latitude, longitude } : null;
}

async function computeAndPersistRoute(delivery, db, options = {}) {
  const pickupCoords = extractCoordinates(
    delivery.donation,
    delivery.donation?.donorProfile
  );
  const dropoffCoords = extractCoordinates(delivery.donationRequest?.ngoProfile);

  const hasLiveOrigin =
    delivery.isSharingLocation &&
    ACTIVE_TRANSIT_STATUSES.has(delivery.status) &&
    typeof delivery.volunteerLatitude === "number" &&
    typeof delivery.volunteerLongitude === "number";

  const liveCoords = hasLiveOrigin
    ? {
        latitude: delivery.volunteerLatitude,
        longitude: delivery.volunteerLongitude,
      }
    : null;

  let routeInput;
  if (
    hasLiveOrigin &&
    (delivery.status === "PICKUP_CONFIRMED" || delivery.status === "IN_TRANSIT")
  ) {
    // Food is already picked up: calculate remaining leg from volunteer -> NGO.
    routeInput = { origin: null, pickup: liveCoords, dropoff: dropoffCoords };
  } else {
    routeInput = { origin: liveCoords, pickup: pickupCoords, dropoff: dropoffCoords };
  }

  const route = await calculateDeliveryRoute(routeInput, options);

  try {
    const updated = await db.delivery.update({
      where: { id: delivery.id },
      data: {
        estimatedDistanceKm: route.estimatedDistanceKm,
        estimatedDurationSec: route.estimatedDurationSec,
        estimatedArrivalAt: route.estimatedArrivalAt
          ? new Date(route.estimatedArrivalAt)
          : null,
        routeProvider: route.routeSource,
        routeGeometry: route.polyline,
      },
      include: DELIVERY_FULL_INCLUDE,
    });
    return { delivery: updated, route };
  } catch (error) {
    logger.warn("Unable to persist cached delivery route", {
      deliveryId: delivery.id,
      reason: redactSecrets(error.message || "Unknown error"),
    });
    return { delivery, route };
  }
}

/**
 * 1. Receiving NGO requests a volunteer delivery run for an ACCEPTED donation.
 */
export async function requestVolunteerForDonation(
  user,
  { donationId, deliveryNotes },
  db = prisma,
  options = {}
) {
  if (!user?.ngoProfile) {
    throw AppError.forbidden("An NGO profile is required to request a volunteer");
  }

  if (user.ngoProfile.verificationStatus === "REJECTED") {
    throw AppError.forbidden(
      "Rejected NGO accounts cannot dispatch volunteer deliveries"
    );
  }

  const now = new Date();

  const createdDelivery = await db.$transaction(async (tx) => {
    const donation = await tx.donation.findUnique({
      where: { id: donationId },
      include: {
        donorProfile: {
          include: { user: { select: { id: true, fullName: true, phone: true } } },
        },
        requests: true,
        delivery: true,
      },
    });

    if (!donation) {
      throw AppError.notFound("Donation listing not found");
    }

    if (donation.expiresAt <= now || donation.status === "EXPIRED") {
      throw AppError.conflict(
        "Expired donations cannot request volunteer delivery"
      );
    }

    if (donation.status !== "ACCEPTED") {
      throw AppError.conflict(
        `Volunteers can only be requested for ACCEPTED donations (current status: ${donation.status})`
      );
    }

    if (donation.delivery) {
      throw AppError.conflict(
        "A volunteer delivery task has already been requested for this donation"
      );
    }

    const approvedRequest = donation.requests.find(
      (req) =>
        req.ngoProfileId === user.ngoProfile.id && req.status === "APPROVED"
    );

    if (!approvedRequest) {
      throw AppError.forbidden(
        "Only the NGO with the approved request for this donation can dispatch a volunteer"
      );
    }

    const delivery = await tx.delivery.create({
      data: {
        donationId: donation.id,
        donationRequestId: approvedRequest.id,
        status: "ACCEPTED",
        deliveryNotes: deliveryNotes ?? null,
        volunteerRequestedAt: now,
      },
      include: DELIVERY_FULL_INCLUDE,
    });

    if (donation.donorProfile?.userId && tx.notification?.create) {
      await tx.notification.create({
        data: {
          userId: donation.donorProfile.userId,
          type: "DELIVERY_STATUS",
          title: "Volunteer Pickup Requested",
          message: `${user.ngoProfile.organizationName} requested a community volunteer to collect "${donation.title}".`,
          referenceType: "DELIVERY",
          referenceId: delivery.id,
        },
      });
    }

    return delivery;
  });

  const { delivery: withRoute } = await computeAndPersistRoute(
    createdDelivery,
    db,
    options
  );

  if (withRoute.donation?.donorProfile?.userId) {
    emitUserEvent(withRoute.donation.donorProfile.userId, "delivery:requested", {
      deliveryId: withRoute.id,
      donationId: withRoute.donationId,
      status: withRoute.status,
    });
  }

  return serializeDelivery(withRoute, user);
}

/**
 * 2. Volunteers view open unassigned delivery tasks (status: ACCEPTED).
 */
export async function listAvailableDeliveryTasks(
  user,
  filters = {},
  db = prisma
) {
  if (user.role !== "VOLUNTEER" && user.role !== "ADMIN") {
    throw AppError.forbidden("Only VOLUNTEER or ADMIN users can browse the task queue");
  }

  const now = new Date();
  const rows = await db.delivery.findMany({
    where: {
      status: "ACCEPTED",
      volunteerProfileId: null,
      donation: {
        status: "ACCEPTED",
        expiresAt: { gt: now },
      },
    },
    orderBy: { volunteerRequestedAt: "asc" },
    include: DELIVERY_FULL_INCLUDE,
  });

  let queue = rows.map(serializeDeliveryQueueItem);

  if (filters.category && filters.category !== "ALL") {
    queue = queue.filter((item) => item.donation.category === filters.category);
  }

  if (filters.urgency && filters.urgency !== "ALL") {
    queue = queue.filter((item) => {
      const meta = computeUrgencyMeta(
        item.donation.expiresAt,
        item.donation.status
      );
      return meta.urgencyLevel === filters.urgency;
    });
  }

  if (filters.search) {
    const term = filters.search.toLowerCase();
    queue = queue.filter((item) => {
      const text = [
        item.donation.title,
        item.pickup.organizationName,
        item.pickup.address,
        item.dropoff.organizationName,
        item.dropoff.serviceArea,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return text.includes(term);
    });
  }

  return queue;
}

/**
 * Retrieve deliveries belonging to the authenticated DONOR, NGO, VOLUNTEER, or ADMIN.
 */
export async function listMyDeliveries(user, db = prisma) {
  let where = {};

  if (user.role === "VOLUNTEER") {
    if (!user.volunteerProfile) {
      throw AppError.forbidden("Volunteer profile not found");
    }
    where = { volunteerProfileId: user.volunteerProfile.id };
  } else if (user.role === "NGO") {
    if (!user.ngoProfile) {
      throw AppError.forbidden("NGO profile not found");
    }
    where = { donationRequest: { ngoProfileId: user.ngoProfile.id } };
  } else if (user.role === "DONOR") {
    if (!user.donorProfile) {
      throw AppError.forbidden("Donor profile not found");
    }
    where = { donation: { donorProfileId: user.donorProfile.id } };
  } else if (user.role !== "ADMIN") {
    throw AppError.forbidden("Unsupported role for delivery listing");
  }

  const rows = await db.delivery.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    include: DELIVERY_FULL_INCLUDE,
  });

  return Promise.all(rows.map((row) => serializeDelivery(row, user)));
}

/**
 * Retrieve a single authorized delivery with route state, live location (if consented),
 * and strictly role-scoped single-use QR code when applicable.
 */
export async function getDeliveryById(user, deliveryId, db = prisma) {
  const delivery = await db.delivery.findUnique({
    where: { id: deliveryId },
    include: DELIVERY_FULL_INCLUDE,
  });

  if (!delivery) {
    throw AppError.notFound("Delivery assignment not found");
  }

  if (!isUserAuthorizedForDelivery(user, delivery)) {
    throw AppError.forbidden(
      "You are not authorized to view this delivery or its live location"
    );
  }

  return serializeDelivery(delivery, user);
}

/**
 * 3 & 4. Volunteer atomically accepts an eligible ACCEPTED delivery task,
 * generating unpredictable single-use pickup & delivery QR tokens.
 */
export async function acceptDeliveryTask(
  user,
  deliveryId,
  db = prisma,
  options = {}
) {
  if (!user?.volunteerProfile) {
    throw AppError.forbidden("A Volunteer profile is required to accept delivery tasks");
  }

  if (user.volunteerProfile.isAvailable === false) {
    throw AppError.conflict(
      "Mark yourself as available in Profile Settings before accepting new delivery tasks"
    );
  }

  const now = new Date();
  const pickupQrBundle = generateQrTokenBundle({
    deliveryId,
    purpose: "PICKUP",
  });
  const deliveryQrBundle = generateQrTokenBundle({
    deliveryId,
    purpose: "DELIVERY",
  });

  const assigned = await db.$transaction(async (tx) => {
    const existing = await tx.delivery.findUnique({
      where: { id: deliveryId },
      include: {
        donation: {
          include: {
            donorProfile: { select: { userId: true, organizationName: true } },
          },
        },
        donationRequest: {
          include: {
            ngoProfile: { select: { userId: true, organizationName: true } },
          },
        },
      },
    });

    if (!existing) {
      throw AppError.notFound("Delivery task not found");
    }

    if (
      existing.donation?.expiresAt <= now ||
      existing.donation?.status === "EXPIRED" ||
      existing.donation?.status === "CANCELLED"
    ) {
      throw AppError.conflict(
        "This donation has expired or was cancelled and can no longer be accepted"
      );
    }

    // Atomic compare-and-set guarantees only one volunteer can win the task.
    const claimed = await tx.delivery.updateMany({
      where: {
        id: deliveryId,
        status: "ACCEPTED",
        volunteerProfileId: null,
      },
      data: {
        volunteerProfileId: user.volunteerProfile.id,
        status: "VOLUNTEER_ASSIGNED",
        assignedAt: now,
        pickupTokenHash: pickupQrBundle.tokenHash,
        pickupTokenCiphertext: pickupQrBundle.tokenCiphertext,
        pickupTokenIssuedAt: now,
        deliveryTokenHash: deliveryQrBundle.tokenHash,
        deliveryTokenCiphertext: deliveryQrBundle.tokenCiphertext,
        deliveryTokenIssuedAt: now,
      },
    });

    if (claimed.count === 0) {
      throw AppError.conflict(
        "This delivery task has already been claimed by another volunteer or is no longer open"
      );
    }

    await tx.donation.updateMany({
      where: {
        id: existing.donationId,
        status: "ACCEPTED",
      },
      data: {
        status: "ASSIGNED",
      },
    });

    if (tx.notification?.createMany) {
      const notifications = [
        existing.donation?.donorProfile?.userId
          ? {
              userId: existing.donation.donorProfile.userId,
              type: "DELIVERY_STATUS",
              title: "Volunteer Assigned for Pickup",
              message: `${user.fullName} accepted pickup for "${existing.donation.title}". Your pickup QR code is ready.`,
              referenceType: "DELIVERY",
              referenceId: deliveryId,
            }
          : null,
        existing.donationRequest?.ngoProfile?.userId
          ? {
              userId: existing.donationRequest.ngoProfile.userId,
              type: "DELIVERY_STATUS",
              title: "Volunteer Assigned to Your Donation",
              message: `${user.fullName} accepted delivery of "${existing.donation.title}". Your delivery confirmation QR code is ready.`,
              referenceType: "DELIVERY",
              referenceId: deliveryId,
            }
          : null,
      ].filter(Boolean);

      if (notifications.length > 0) {
        await tx.notification.createMany({ data: notifications });
      }
    }

    return tx.delivery.findUnique({
      where: { id: deliveryId },
      include: DELIVERY_FULL_INCLUDE,
    });
  });

  const { delivery: withRoute } = await computeAndPersistRoute(
    assigned,
    db,
    options
  );

  const publicPayload = {
    deliveryId: withRoute.id,
    donationId: withRoute.donationId,
    status: withRoute.status,
    assignedAt: withRoute.assignedAt,
    volunteerName: user.fullName,
    estimatedDistanceKm: withRoute.estimatedDistanceKm,
    estimatedArrivalAt: withRoute.estimatedArrivalAt,
    routeProvider: withRoute.routeProvider,
  };

  emitDeliveryEvent(withRoute.id, "delivery:status_updated", publicPayload);
  if (withRoute.donation?.donorProfile?.userId) {
    emitUserEvent(
      withRoute.donation.donorProfile.userId,
      "delivery:status_updated",
      publicPayload
    );
  }
  if (withRoute.donationRequest?.ngoProfile?.userId) {
    emitUserEvent(
      withRoute.donationRequest.ngoProfile.userId,
      "delivery:status_updated",
      publicPayload
    );
  }

  return serializeDelivery(withRoute, user);
}

/**
 * 5, 6, 7. Refresh delivery route & ETA via configurable routing provider (OSRM + fallback).
 */
export async function getOrRefreshDeliveryRoute(
  user,
  deliveryId,
  db = prisma,
  options = {}
) {
  const delivery = await db.delivery.findUnique({
    where: { id: deliveryId },
    include: DELIVERY_FULL_INCLUDE,
  });

  if (!delivery) {
    throw AppError.notFound("Delivery assignment not found");
  }

  if (!isUserAuthorizedForDelivery(user, delivery)) {
    throw AppError.forbidden("You are not authorized to access this delivery route");
  }

  const { delivery: updatedDelivery, route } = await computeAndPersistRoute(
    delivery,
    db,
    options
  );

  emitDeliveryEvent(deliveryId, "delivery:route_updated", {
    deliveryId,
    route,
  });

  return {
    delivery: await serializeDelivery(updatedDelivery, user),
    route,
  };
}

/**
 * 8. Explicitly opt into live GPS location sharing (consent required).
 */
export async function startLocationSharing(
  user,
  deliveryId,
  { consent, latitude, longitude },
  db = prisma
) {
  if (consent !== true) {
    throw AppError.badRequest(
      "Explicit consent is required to start live location sharing",
      [],
      "LOCATION_CONSENT_REQUIRED"
    );
  }

  const delivery = await db.delivery.findUnique({
    where: { id: deliveryId },
    include: DELIVERY_FULL_INCLUDE,
  });

  if (!delivery) {
    throw AppError.notFound("Delivery assignment not found");
  }

  if (
    !user?.volunteerProfile ||
    delivery.volunteerProfileId !== user.volunteerProfile.id
  ) {
    throw AppError.forbidden(
      "Only the assigned volunteer can manage live location sharing"
    );
  }

  if (!ACTIVE_TRANSIT_STATUSES.has(delivery.status)) {
    throw AppError.conflict(
      `Location sharing is not permitted when delivery status is ${delivery.status}`
    );
  }

  const now = new Date();
  const hasCoords =
    typeof latitude === "number" && typeof longitude === "number";

  const updated = await db.$transaction(async (tx) => {
    const next = await tx.delivery.update({
      where: { id: deliveryId },
      data: {
        isSharingLocation: true,
        locationConsentGrantedAt: now,
        locationSharingStoppedAt: null,
        ...(hasCoords
          ? {
              volunteerLatitude: latitude,
              volunteerLongitude: longitude,
              lastLocationAt: now,
            }
          : {}),
      },
      include: DELIVERY_FULL_INCLUDE,
    });

    if (hasCoords && tx.volunteerProfile?.update) {
      await tx.volunteerProfile.update({
        where: { id: user.volunteerProfile.id },
        data: {
          currentLatitude: latitude,
          currentLongitude: longitude,
        },
      });
    }

    return next;
  });

  if (hasCoords) {
    emitDeliveryEvent(deliveryId, "delivery:location_updated", {
      deliveryId,
      isSharingLocation: true,
      liveLocation: {
        latitude,
        longitude,
        heading: updated.volunteerHeading ?? null,
        speedKmh: updated.volunteerSpeedKmh ?? null,
        updatedAt: now.toISOString(),
      },
    });
  } else {
    emitDeliveryEvent(deliveryId, "delivery:status_updated", {
      deliveryId,
      status: updated.status,
      isSharingLocation: true,
    });
  }

  return serializeDelivery(updated, user);
}

/**
 * 8 & 9. Publish a real-time volunteer location tick (REST or Socket.IO).
 */
export async function updateVolunteerLocation(
  user,
  deliveryId,
  { latitude, longitude, heading, speedKmh, consent },
  db = prisma
) {
  const delivery = await db.delivery.findUnique({
    where: { id: deliveryId },
    include: DELIVERY_FULL_INCLUDE,
  });

  if (!delivery) {
    throw AppError.notFound("Delivery assignment not found");
  }

  if (
    !user?.volunteerProfile ||
    delivery.volunteerProfileId !== user.volunteerProfile.id
  ) {
    throw AppError.forbidden(
      "Only the assigned volunteer can publish live location updates"
    );
  }

  if (!ACTIVE_TRANSIT_STATUSES.has(delivery.status)) {
    throw AppError.conflict(
      `Live location updates are blocked when delivery status is ${delivery.status}`
    );
  }

  if (!delivery.isSharingLocation && consent !== true) {
    throw AppError.forbidden(
      "Location sharing has not been consented to or has been stopped"
    );
  }

  const now = new Date();
  const updated = await db.$transaction(async (tx) => {
    const next = await tx.delivery.update({
      where: { id: deliveryId },
      data: {
        isSharingLocation: true,
        locationConsentGrantedAt: delivery.locationConsentGrantedAt ?? now,
        locationSharingStoppedAt: null,
        volunteerLatitude: latitude,
        volunteerLongitude: longitude,
        volunteerHeading: heading ?? null,
        volunteerSpeedKmh: speedKmh ?? null,
        lastLocationAt: now,
      },
      include: DELIVERY_FULL_INCLUDE,
    });

    if (tx.volunteerProfile?.update) {
      await tx.volunteerProfile.update({
        where: { id: user.volunteerProfile.id },
        data: {
          currentLatitude: latitude,
          currentLongitude: longitude,
        },
      });
    }

    return next;
  });

  emitDeliveryEvent(deliveryId, "delivery:location_updated", {
    deliveryId,
    isSharingLocation: true,
    liveLocation: {
      latitude,
      longitude,
      heading: heading ?? null,
      speedKmh: speedKmh ?? null,
      updatedAt: now.toISOString(),
    },
  });

  return serializeDelivery(updated, user);
}

/**
 * 10. Allow volunteer to immediately stop location sharing and purge stored live coords.
 */
export async function stopLocationSharing(user, deliveryId, db = prisma) {
  const delivery = await db.delivery.findUnique({
    where: { id: deliveryId },
    include: DELIVERY_FULL_INCLUDE,
  });

  if (!delivery) {
    throw AppError.notFound("Delivery assignment not found");
  }

  if (
    !user?.volunteerProfile ||
    delivery.volunteerProfileId !== user.volunteerProfile.id
  ) {
    throw AppError.forbidden(
      "Only the assigned volunteer can stop location sharing"
    );
  }

  const now = new Date();
  const updated = await db.$transaction(async (tx) => {
    const next = await tx.delivery.update({
      where: { id: deliveryId },
      data: {
        isSharingLocation: false,
        locationSharingStoppedAt: now,
        volunteerLatitude: null,
        volunteerLongitude: null,
        volunteerHeading: null,
        volunteerSpeedKmh: null,
      },
      include: DELIVERY_FULL_INCLUDE,
    });

    if (tx.volunteerProfile?.update) {
      await tx.volunteerProfile.update({
        where: { id: user.volunteerProfile.id },
        data: {
          currentLatitude: null,
          currentLongitude: null,
        },
      });
    }

    return next;
  });

  emitDeliveryEvent(deliveryId, "delivery:location_stopped", {
    deliveryId,
    stoppedAt: now.toISOString(),
    reason: "Volunteer turned off live location sharing",
  });

  return serializeDelivery(updated, user);
}

/**
 * 12. Single-use QR pickup confirmation at donor site (VOLUNTEER_ASSIGNED -> PICKUP_CONFIRMED).
 */
export async function confirmPickupWithQr(
  user,
  deliveryId,
  { qrPayload, notes },
  db = prisma,
  options = {}
) {
  if (!user?.volunteerProfile) {
    throw AppError.forbidden("Volunteer profile required");
  }

  const existing = await db.delivery.findUnique({
    where: { id: deliveryId },
    include: DELIVERY_FULL_INCLUDE,
  });

  if (!existing) {
    throw AppError.notFound("Delivery assignment not found");
  }

  if (existing.volunteerProfileId !== user.volunteerProfile.id) {
    throw AppError.forbidden(
      "Only the assigned volunteer can confirm pickup for this delivery"
    );
  }

  if (existing.pickupTokenUsedAt || existing.status !== "VOLUNTEER_ASSIGNED") {
    throw AppError.conflict(
      `Pickup cannot be confirmed in status ${existing.status}; single-use pickup confirmation has already been completed or is inactive`
    );
  }

  // Strictly validate cryptographic token, purpose, delivery binding & timing-safe hash
  verifyQrSubmission({
    qrPayload,
    expectedDeliveryId: deliveryId,
    expectedPurpose: "PICKUP",
    expectedTokenHash: existing.pickupTokenHash,
  });

  const now = new Date();

  const updated = await db.$transaction(async (tx) => {
    const confirmed = await tx.delivery.updateMany({
      where: {
        id: deliveryId,
        volunteerProfileId: user.volunteerProfile.id,
        status: "VOLUNTEER_ASSIGNED",
        pickupTokenHash: existing.pickupTokenHash,
        pickupTokenUsedAt: null,
      },
      data: {
        status: "PICKUP_CONFIRMED",
        pickedUpAt: now,
        pickupTokenUsedAt: now,
        pickupTokenCiphertext: null,
        ...(notes !== undefined ? { pickupChecklistNotes: notes } : {}),
      },
    });

    if (confirmed.count === 0) {
      throw AppError.conflict(
        "Pickup QR token has already been used; replay rejected"
      );
    }

    await tx.donation.updateMany({
      where: { id: existing.donationId },
      data: { status: "PICKED_UP" },
    });

    if (tx.notification?.createMany) {
      const notifications = [
        existing.donation?.donorProfile?.userId
          ? {
              userId: existing.donation.donorProfile.userId,
              type: "DELIVERY_STATUS",
              title: "Pickup Confirmed via QR",
              message: `${user.fullName} verified pickup for "${existing.donation.title}" using your single-use QR code.`,
              referenceType: "DELIVERY",
              referenceId: deliveryId,
            }
          : null,
        existing.donationRequest?.ngoProfile?.userId
          ? {
              userId: existing.donationRequest.ngoProfile.userId,
              type: "DELIVERY_STATUS",
              title: "Food Picked Up by Volunteer",
              message: `${user.fullName} picked up "${existing.donation.title}" from the donor.`,
              referenceType: "DELIVERY",
              referenceId: deliveryId,
            }
          : null,
      ].filter(Boolean);

      if (notifications.length > 0) {
        await tx.notification.createMany({ data: notifications });
      }
    }

    return tx.delivery.findUnique({
      where: { id: deliveryId },
      include: DELIVERY_FULL_INCLUDE,
    });
  });

  const { delivery: withRoute } = await computeAndPersistRoute(
    updated,
    db,
    options
  );

  emitDeliveryEvent(deliveryId, "delivery:status_updated", {
    deliveryId,
    status: withRoute.status,
    pickedUpAt: withRoute.pickedUpAt,
    estimatedDistanceKm: withRoute.estimatedDistanceKm,
    estimatedArrivalAt: withRoute.estimatedArrivalAt,
  });

  return serializeDelivery(withRoute, user);
}

/**
 * Advance PICKUP_CONFIRMED -> IN_TRANSIT when courier starts drop-off leg.
 */
export async function startDeliveryTransit(
  user,
  deliveryId,
  db = prisma,
  options = {}
) {
  if (!user?.volunteerProfile) {
    throw AppError.forbidden("Volunteer profile required");
  }

  const existing = await db.delivery.findUnique({
    where: { id: deliveryId },
    include: DELIVERY_FULL_INCLUDE,
  });

  if (!existing) {
    throw AppError.notFound("Delivery assignment not found");
  }

  if (existing.volunteerProfileId !== user.volunteerProfile.id) {
    throw AppError.forbidden(
      "Only the assigned volunteer can start delivery transit"
    );
  }

  const now = new Date();

  const updated = await db.$transaction(async (tx) => {
    const moved = await tx.delivery.updateMany({
      where: {
        id: deliveryId,
        volunteerProfileId: user.volunteerProfile.id,
        status: "PICKUP_CONFIRMED",
      },
      data: {
        status: "IN_TRANSIT",
        inTransitAt: now,
      },
    });

    if (moved.count === 0) {
      throw AppError.conflict(
        `Cannot start transit from status ${existing.status}; pickup must be QR-confirmed first`
      );
    }

    await tx.donation.updateMany({
      where: { id: existing.donationId },
      data: { status: "IN_TRANSIT" },
    });

    if (tx.notification?.createMany) {
      const notifications = [
        existing.donation?.donorProfile?.userId
          ? {
              userId: existing.donation.donorProfile.userId,
              type: "DELIVERY_STATUS",
              title: "Donation In Transit",
              message: `${user.fullName} is now in transit to ${existing.donationRequest?.ngoProfile?.organizationName || "the NGO"} with "${existing.donation.title}".`,
              referenceType: "DELIVERY",
              referenceId: deliveryId,
            }
          : null,
        existing.donationRequest?.ngoProfile?.userId
          ? {
              userId: existing.donationRequest.ngoProfile.userId,
              type: "DELIVERY_STATUS",
              title: "Volunteer En Route to Your NGO",
              message: `${user.fullName} is in transit with "${existing.donation.title}". Have your delivery QR code ready.`,
              referenceType: "DELIVERY",
              referenceId: deliveryId,
            }
          : null,
      ].filter(Boolean);

      if (notifications.length > 0) {
        await tx.notification.createMany({ data: notifications });
      }
    }

    return tx.delivery.findUnique({
      where: { id: deliveryId },
      include: DELIVERY_FULL_INCLUDE,
    });
  });

  const { delivery: withRoute } = await computeAndPersistRoute(
    updated,
    db,
    options
  );

  emitDeliveryEvent(deliveryId, "delivery:status_updated", {
    deliveryId,
    status: withRoute.status,
    inTransitAt: withRoute.inTransitAt,
    estimatedDistanceKm: withRoute.estimatedDistanceKm,
    estimatedArrivalAt: withRoute.estimatedArrivalAt,
  });

  return serializeDelivery(withRoute, user);
}

/**
 * 13. Single-use QR delivery confirmation at NGO drop-off (IN_TRANSIT -> DELIVERY_CONFIRMED).
 * Automatically stops live location sharing and marks Donation DELIVERED.
 */
export async function confirmDeliveryWithQr(
  user,
  deliveryId,
  { qrPayload, notes },
  db = prisma
) {
  if (!user?.volunteerProfile) {
    throw AppError.forbidden("Volunteer profile required");
  }

  const existing = await db.delivery.findUnique({
    where: { id: deliveryId },
    include: DELIVERY_FULL_INCLUDE,
  });

  if (!existing) {
    throw AppError.notFound("Delivery assignment not found");
  }

  if (existing.volunteerProfileId !== user.volunteerProfile.id) {
    throw AppError.forbidden(
      "Only the assigned volunteer can confirm delivery for this task"
    );
  }

  if (existing.deliveryTokenUsedAt || existing.status !== "IN_TRANSIT") {
    throw AppError.conflict(
      `Delivery cannot be confirmed in status ${existing.status}; delivery must be IN_TRANSIT with an unused QR token`
    );
  }

  verifyQrSubmission({
    qrPayload,
    expectedDeliveryId: deliveryId,
    expectedPurpose: "DELIVERY",
    expectedTokenHash: existing.deliveryTokenHash,
  });

  const now = new Date();

  const updated = await db.$transaction(async (tx) => {
    const completed = await tx.delivery.updateMany({
      where: {
        id: deliveryId,
        volunteerProfileId: user.volunteerProfile.id,
        status: "IN_TRANSIT",
        deliveryTokenHash: existing.deliveryTokenHash,
        deliveryTokenUsedAt: null,
      },
      data: {
        status: "DELIVERY_CONFIRMED",
        deliveredAt: now,
        deliveryTokenUsedAt: now,
        deliveryTokenCiphertext: null,
        isSharingLocation: false,
        locationSharingStoppedAt: now,
        volunteerLatitude: null,
        volunteerLongitude: null,
        volunteerHeading: null,
        volunteerSpeedKmh: null,
        ...(notes !== undefined ? { deliveryNotes: notes } : {}),
      },
    });

    if (completed.count === 0) {
      throw AppError.conflict(
        "Delivery QR token has already been used; replay rejected"
      );
    }

    await tx.donation.updateMany({
      where: { id: existing.donationId },
      data: { status: "DELIVERED" },
    });

    await tx.donationRequest.updateMany({
      where: { id: existing.donationRequestId },
      data: { status: "COMPLETED", respondedAt: now },
    });

    if (tx.volunteerProfile?.update) {
      await tx.volunteerProfile.update({
        where: { id: user.volunteerProfile.id },
        data: {
          currentLatitude: null,
          currentLongitude: null,
        },
      });
    }

    if (tx.notification?.createMany) {
      const notifications = [
        existing.donation?.donorProfile?.userId
          ? {
              userId: existing.donation.donorProfile.userId,
              type: "DELIVERY_STATUS",
              title: "Donation Delivered & Confirmed",
              message: `"${existing.donation.title}" has been delivered to ${existing.donationRequest?.ngoProfile?.organizationName || "the NGO"} and QR-confirmed.`,
              referenceType: "DELIVERY",
              referenceId: deliveryId,
            }
          : null,
        existing.donationRequest?.ngoProfile?.userId
          ? {
              userId: existing.donationRequest.ngoProfile.userId,
              type: "DELIVERY_STATUS",
              title: "Delivery Completed via QR",
              message: `Delivery of "${existing.donation.title}" is confirmed complete. Live courier location sharing has ended.`,
              referenceType: "DELIVERY",
              referenceId: deliveryId,
            }
          : null,
      ].filter(Boolean);

      if (notifications.length > 0) {
        await tx.notification.createMany({ data: notifications });
      }
    }

    return tx.delivery.findUnique({
      where: { id: deliveryId },
      include: DELIVERY_FULL_INCLUDE,
    });
  });

  emitDeliveryEvent(deliveryId, "delivery:location_stopped", {
    deliveryId,
    stoppedAt: now.toISOString(),
    reason: "Delivery completed; live location sharing stopped automatically",
  });

  emitDeliveryEvent(deliveryId, "delivery:status_updated", {
    deliveryId,
    status: updated.status,
    deliveredAt: updated.deliveredAt,
    isSharingLocation: false,
  });

  return serializeDelivery(updated, user);
}
