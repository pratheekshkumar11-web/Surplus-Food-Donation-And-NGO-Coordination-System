import { buildQrDisplayObject } from "./qrToken.js";

export const ACTIVE_TRANSIT_STATUSES = new Set([
  "VOLUNTEER_ASSIGNED",
  "PICKUP_CONFIRMED",
  "IN_TRANSIT",
]);

export const TERMINAL_DELIVERY_STATUSES = new Set([
  "DELIVERY_CONFIRMED",
  "CANCELLED",
  "FAILED",
]);

export function getDeliveryViewerRole(user, delivery) {
  if (!user || !delivery) return null;

  if (user.role === "ADMIN") {
    return "ADMIN";
  }

  if (
    user.role === "DONOR" &&
    user.donorProfile?.id &&
    user.donorProfile.id === delivery.donation?.donorProfileId
  ) {
    return "OWNING_DONOR";
  }

  if (
    user.role === "NGO" &&
    user.ngoProfile?.id &&
    user.ngoProfile.id === delivery.donationRequest?.ngoProfileId
  ) {
    return "RECEIVING_NGO";
  }

  if (
    user.role === "VOLUNTEER" &&
    user.volunteerProfile?.id &&
    user.volunteerProfile.id === delivery.volunteerProfileId
  ) {
    return "ASSIGNED_VOLUNTEER";
  }

  return null;
}

export function isUserAuthorizedForDelivery(user, delivery) {
  return getDeliveryViewerRole(user, delivery) !== null;
}

export function serializeLiveLocation(delivery) {
  if (
    !delivery ||
    !delivery.isSharingLocation ||
    !ACTIVE_TRANSIT_STATUSES.has(delivery.status) ||
    typeof delivery.volunteerLatitude !== "number" ||
    typeof delivery.volunteerLongitude !== "number"
  ) {
    return null;
  }

  return {
    latitude: delivery.volunteerLatitude,
    longitude: delivery.volunteerLongitude,
    heading: delivery.volunteerHeading ?? null,
    speedKmh: delivery.volunteerSpeedKmh ?? null,
    updatedAt: delivery.lastLocationAt ?? null,
  };
}

function buildLocationPoint(entity, fallback = {}) {
  const lat =
    typeof entity?.latitude === "number"
      ? entity.latitude
      : typeof fallback.latitude === "number"
        ? fallback.latitude
        : null;
  const lng =
    typeof entity?.longitude === "number"
      ? entity.longitude
      : typeof fallback.longitude === "number"
        ? fallback.longitude
        : null;

  return {
    latitude: lat,
    longitude: lng,
  };
}

/**
 * Serialize open unassigned delivery queue item for volunteers without any
 * secret QR data or volunteer live GPS fields.
 */
export function serializeDeliveryQueueItem(delivery) {
  const donation = delivery.donation || {};
  const donor = donation.donorProfile || {};
  const ngo = delivery.donationRequest?.ngoProfile || {};

  const pickupCoords = buildLocationPoint(donation, donor);
  const dropoffCoords = buildLocationPoint(ngo);

  return {
    id: delivery.id,
    donationId: delivery.donationId,
    donationRequestId: delivery.donationRequestId,
    status: delivery.status,
    deliveryNotes: delivery.deliveryNotes ?? null,
    volunteerRequestedAt: delivery.volunteerRequestedAt,
    estimatedDistanceKm: delivery.estimatedDistanceKm ?? null,
    estimatedDurationSec: delivery.estimatedDurationSec ?? null,
    estimatedArrivalAt: delivery.estimatedArrivalAt ?? null,
    routeProvider: delivery.routeProvider ?? null,
    donation: {
      id: donation.id,
      title: donation.title,
      category: donation.category,
      quantity: donation.quantity,
      quantityUnit: donation.quantityUnit,
      storageType: donation.storageType,
      expiresAt: donation.expiresAt,
      pickupWindowStart: donation.pickupWindowStart,
      pickupWindowEnd: donation.pickupWindowEnd ?? null,
      status: donation.status,
      requestedQuantity: delivery.donationRequest?.requestedQuantity ?? donation.quantity,
    },
    pickup: {
      organizationName: donor.organizationName ?? null,
      address: donation.pickupAddress ?? donor.address ?? null,
      neighborhood: donation.neighborhood ?? donor.neighborhood ?? null,
      latitude: pickupCoords.latitude,
      longitude: pickupCoords.longitude,
    },
    dropoff: {
      ngoProfileId: ngo.id ?? null,
      organizationName: ngo.organizationName ?? null,
      address: ngo.address ?? null,
      serviceArea: ngo.serviceArea ?? null,
      neighborhood: ngo.neighborhood ?? null,
      latitude: dropoffCoords.latitude,
      longitude: dropoffCoords.longitude,
    },
  };
}

/**
 * Full participant-scoped delivery serializer.
 * Enforces strict privacy rules:
 * - Never exposes QR hashes or ciphertexts.
 * - Exposes pickupQr ONLY to the owning Donor before pickup.
 * - Exposes deliveryQr ONLY to the receiving NGO before delivery.
 * - Exposes liveLocation ONLY while sharing is active & delivery is in progress.
 */
export async function serializeDelivery(delivery, viewer, options = {}) {
  const viewerRole = getDeliveryViewerRole(viewer, delivery);
  const donation = delivery.donation || {};
  const donor = donation.donorProfile || {};
  const ngo = delivery.donationRequest?.ngoProfile || {};
  const vol = delivery.volunteerProfile || null;

  const pickupCoords = buildLocationPoint(donation, donor);
  const dropoffCoords = buildLocationPoint(ngo);

  const etaProvided = Boolean(
    delivery.estimatedArrivalAt && delivery.estimatedDurationSec !== null && delivery.estimatedDurationSec !== undefined
  );

  const dto = {
    id: delivery.id,
    donationId: delivery.donationId,
    donationRequestId: delivery.donationRequestId,
    volunteerProfileId: delivery.volunteerProfileId ?? null,
    viewerRole,
    status: delivery.status,
    deliveryNotes: delivery.deliveryNotes ?? null,
    pickupChecklistNotes: delivery.pickupChecklistNotes ?? null,
    volunteerRequestedAt: delivery.volunteerRequestedAt,
    assignedAt: delivery.assignedAt ?? null,
    pickedUpAt: delivery.pickedUpAt ?? null,
    inTransitAt: delivery.inTransitAt ?? null,
    deliveredAt: delivery.deliveredAt ?? null,
    cancelledAt: delivery.cancelledAt ?? null,
    createdAt: delivery.createdAt,
    updatedAt: delivery.updatedAt,
    estimatedDistanceKm: delivery.estimatedDistanceKm ?? null,
    estimatedDurationSec: delivery.estimatedDurationSec ?? null,
    estimatedArrivalAt: delivery.estimatedArrivalAt ?? null,
    etaProvided,
    routeProvider: delivery.routeProvider ?? null,
    routeGeometry: delivery.routeGeometry ?? null,
    isSharingLocation:
      Boolean(delivery.isSharingLocation) &&
      ACTIVE_TRANSIT_STATUSES.has(delivery.status),
    locationConsentGrantedAt: delivery.locationConsentGrantedAt ?? null,
    locationSharingStoppedAt: delivery.locationSharingStoppedAt ?? null,
    liveLocation: viewerRole ? serializeLiveLocation(delivery) : null,
    pickupQrStatus: {
      issued: Boolean(delivery.pickupTokenIssuedAt),
      confirmed: Boolean(delivery.pickupTokenUsedAt),
      usedAt: delivery.pickupTokenUsedAt ?? null,
    },
    deliveryQrStatus: {
      issued: Boolean(delivery.deliveryTokenIssuedAt),
      confirmed: Boolean(delivery.deliveryTokenUsedAt),
      usedAt: delivery.deliveryTokenUsedAt ?? null,
    },
    donation: {
      id: donation.id,
      title: donation.title,
      category: donation.category,
      quantity: donation.quantity,
      quantityUnit: donation.quantityUnit,
      storageType: donation.storageType,
      expiresAt: donation.expiresAt,
      pickupWindowStart: donation.pickupWindowStart,
      pickupWindowEnd: donation.pickupWindowEnd ?? null,
      status: donation.status,
      imageUrl: donation.imageUrl ?? null,
      requestedQuantity: delivery.donationRequest?.requestedQuantity ?? donation.quantity,
    },
    pickup: {
      organizationName: donor.organizationName ?? null,
      contactName: donor.user?.fullName ?? null,
      contactPhone: donor.user?.phone ?? null,
      address: donation.pickupAddress ?? donor.address ?? null,
      neighborhood: donation.neighborhood ?? donor.neighborhood ?? null,
      latitude: pickupCoords.latitude,
      longitude: pickupCoords.longitude,
    },
    dropoff: {
      ngoProfileId: ngo.id ?? null,
      organizationName: ngo.organizationName ?? null,
      contactPerson: ngo.contactPerson ?? ngo.user?.fullName ?? null,
      contactPhone: ngo.user?.phone ?? null,
      address: ngo.address ?? null,
      serviceArea: ngo.serviceArea ?? null,
      neighborhood: ngo.neighborhood ?? null,
      latitude: dropoffCoords.latitude,
      longitude: dropoffCoords.longitude,
    },
    volunteer: vol
      ? {
          id: vol.id,
          fullName: vol.user?.fullName ?? null,
          phone: vol.user?.phone ?? null,
          vehicleType: vol.vehicleType ?? null,
          serviceArea: vol.serviceArea ?? null,
        }
      : null,
  };

  if (
    options.includeQrCodes !== false &&
    viewerRole === "OWNING_DONOR" &&
    delivery.status === "VOLUNTEER_ASSIGNED" &&
    !delivery.pickupTokenUsedAt &&
    delivery.pickupTokenCiphertext
  ) {
    dto.pickupQr = await buildQrDisplayObject({
      deliveryId: delivery.id,
      purpose: "PICKUP",
      tokenCiphertext: delivery.pickupTokenCiphertext,
      issuedAt: delivery.pickupTokenIssuedAt,
    });
  }

  if (
    options.includeQrCodes !== false &&
    viewerRole === "RECEIVING_NGO" &&
    ACTIVE_TRANSIT_STATUSES.has(delivery.status) &&
    !delivery.deliveryTokenUsedAt &&
    delivery.deliveryTokenCiphertext
  ) {
    dto.deliveryQr = await buildQrDisplayObject({
      deliveryId: delivery.id,
      purpose: "DELIVERY",
      tokenCiphertext: delivery.deliveryTokenCiphertext,
      issuedAt: delivery.deliveryTokenIssuedAt,
    });
  }

  return dto;
}
