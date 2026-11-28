export const IMAGE_SAFETY_DISCLAIMER =
  "Food photos provide visual packaging reference only and do not verify food safety or freshness. Neither uploaded images nor automated checks certify food as safe to consume.";

const STORAGE_WARNING_TEXT = {
  HOT_INSULATED:
    "Hot-held food (> 60°C): keep insulated containers closed and serve before the stated deadline.",
  REFRIGERATED:
    "Temperature-sensitive refrigerated batch (~4°C): keep chilled during transport and inspect before serving.",
  FROZEN:
    "Frozen storage (-18°C): maintain cold chain; do not refreeze thawed items.",
  AMBIENT: null,
};

export function computeFoodSafetyWarnings(donation, urgencyMeta, openReportCount = 0) {
  const warnings = [
    {
      code: "NON_CERTIFICATION_NOTICE",
      severity: "info",
      message:
        "Donor-declared information only: photos and checklists do not certify food safety. Always verify temperature, packaging seal integrity, and odor upon pickup.",
    },
  ];

  const storageMsg = STORAGE_WARNING_TEXT[donation.storageType];
  if (storageMsg) {
    warnings.push({
      code: "STORAGE_CONDITION",
      severity: "warning",
      message: storageMsg,
    });
  }

  if (donation.allergens && String(donation.allergens).trim()) {
    warnings.push({
      code: "ALLERGEN_ALERT",
      severity: "warning",
      message: `Declared allergens: ${String(donation.allergens).trim()}. Segregate and label before distribution.`,
    });
  } else {
    warnings.push({
      code: "ALLERGEN_UNDECLARED",
      severity: "info",
      message:
        "No allergens explicitly declared; confirm kitchen cross-contact risk with the donor when serving sensitive groups.",
    });
  }

  const checklist = donation.safetyChecklist || {};
  const checklistComplete =
    checklist.hygienicallyPrepared === true &&
    checklist.sealedPackaging === true &&
    checklist.storedAtSafeTemp === true &&
    checklist.withinSafeWindow === true;

  if (!checklistComplete) {
    warnings.push({
      code: "INCOMPLETE_CHECKLIST",
      severity: "danger",
      message:
        "One or more donor food safety checklist items are unconfirmed. Perform manual inspection before accepting.",
    });
  }

  if (urgencyMeta.urgencyLevel === "EXPIRED" || donation.status === "EXPIRED") {
    warnings.push({
      code: "EXPIRED_BATCH",
      severity: "danger",
      message:
        "Safe-consumption deadline has passed. Do not distribute or consume this batch.",
    });
  } else if (urgencyMeta.urgencyLevel === "URGENT") {
    warnings.push({
      code: "EXPIRING_SOON",
      severity: "danger",
      message: `Urgent consumption window: ~${urgencyMeta.remainingHours}h remaining until expiry deadline.`,
    });
  }

  if (openReportCount > 0) {
    warnings.push({
      code: "REPORTED_FOR_REVIEW",
      severity: "danger",
      message: `This listing currently has ${openReportCount} active safety or compliance report(s) under administrator review.`,
    });
  }

  return warnings;
}

export function computeUrgencyMeta(expiresAt, status) {
  const nowMs = Date.now();
  const expiresMs = new Date(expiresAt).getTime();
  const diffHours = (expiresMs - nowMs) / (1000 * 60 * 60);
  const remainingHours = Math.max(0, Number(diffHours.toFixed(1)));

  let urgencyLevel = "STANDARD";
  if (status === "EXPIRED" || diffHours <= 0) {
    urgencyLevel = "EXPIRED";
  } else if (diffHours <= 3) {
    urgencyLevel = "URGENT";
  } else if (diffHours <= 12) {
    urgencyLevel = "TODAY";
  }

  return { urgencyLevel, remainingHours };
}

export function serializeDonationRequest(req) {
  if (!req) return null;

  return {
    id: req.id,
    donationId: req.donationId,
    ngoProfileId: req.ngoProfileId,
    requestedQuantity: req.requestedQuantity,
    notes: req.notes ?? null,
    status: req.status,
    respondedAt: req.respondedAt ?? null,
    createdAt: req.createdAt,
    updatedAt: req.updatedAt,
    ...(req.ngoProfile
      ? {
          ngoProfile: {
            id: req.ngoProfile.id,
            organizationName: req.ngoProfile.organizationName,
            contactPerson: req.ngoProfile.contactPerson,
            verificationStatus: req.ngoProfile.verificationStatus,
            serviceArea: req.ngoProfile.serviceArea,
            address: req.ngoProfile.address,
            phone: req.ngoProfile.user?.phone ?? null,
          },
        }
      : {}),
    ...(req.donation
      ? {
          donation: serializeDonation(req.donation),
        }
      : {}),
  };
}

export function serializeDonation(donation, { distanceKm = null } = {}) {
  if (!donation) return null;

  const { urgencyLevel, remainingHours } = computeUrgencyMeta(
    donation.expiresAt,
    donation.status
  );

  const openReportCount = Array.isArray(donation.reports)
    ? donation.reports.filter(
        (r) => r.status === "OPEN" || r.status === "UNDER_REVIEW"
      ).length
    : Number(donation._count?.reports || 0);

  const foodSafetyWarnings = computeFoodSafetyWarnings(
    donation,
    { urgencyLevel, remainingHours },
    openReportCount
  );

  const dto = {
    id: donation.id,
    donorProfileId: donation.donorProfileId,
    title: donation.title,
    description: donation.description ?? null,
    category: donation.category,
    quantity: donation.quantity,
    quantityUnit: donation.quantityUnit,
    storageType: donation.storageType,
    dietaryTags: donation.dietaryTags ?? [],
    allergens: donation.allergens ?? null,
    packagingNotes: donation.packagingNotes ?? null,
    pickupInstructions: donation.pickupInstructions ?? null,
    pickupAddress: donation.pickupAddress,
    neighborhood: donation.neighborhood ?? null,
    latitude: donation.latitude ?? null,
    longitude: donation.longitude ?? null,
    preparedAt: donation.preparedAt,
    pickupWindowStart: donation.pickupWindowStart,
    pickupWindowEnd: donation.pickupWindowEnd ?? null,
    expiresAt: donation.expiresAt,
    imageUrl: donation.imageUrl ?? null,
    imageMimeType: donation.imageMimeType ?? null,
    imageOriginalName: donation.imageOriginalName ?? null,
    safetyChecklist: donation.safetyChecklist ?? {},
    safetyDisclaimer: IMAGE_SAFETY_DISCLAIMER,
    foodSafetyWarnings,
    openReportCount,
    status: donation.status,
    urgencyLevel,
    remainingHours,
    ...(distanceKm !== null ? { distanceKm } : {}),
    cancelledAt: donation.cancelledAt ?? null,
    expiredAt: donation.expiredAt ?? null,
    createdAt: donation.createdAt,
    updatedAt: donation.updatedAt,
  };

  if (donation.donorProfile) {
    dto.donorProfile = {
      id: donation.donorProfile.id,
      organizationName: donation.donorProfile.organizationName,
      donorType: donation.donorProfile.donorType,
      verificationStatus: donation.donorProfile.verificationStatus ?? "PENDING",
      city: donation.donorProfile.city ?? null,
      neighborhood: donation.donorProfile.neighborhood ?? null,
      contactName: donation.donorProfile.user?.fullName ?? null,
      contactPhone: donation.donorProfile.user?.phone ?? null,
    };
  }

  if (Array.isArray(donation.requests)) {
    dto.requests = donation.requests.map(serializeDonationRequest);
  }

  if (donation.delivery) {
    dto.deliverySummary = {
      id: donation.delivery.id,
      status: donation.delivery.status,
      volunteerProfileId: donation.delivery.volunteerProfileId ?? null,
      isSharingLocation: Boolean(donation.delivery.isSharingLocation),
      estimatedDistanceKm: donation.delivery.estimatedDistanceKm ?? null,
      estimatedArrivalAt: donation.delivery.estimatedArrivalAt ?? null,
      assignedAt: donation.delivery.assignedAt ?? null,
      pickedUpAt: donation.delivery.pickedUpAt ?? null,
      inTransitAt: donation.delivery.inTransitAt ?? null,
      deliveredAt: donation.delivery.deliveredAt ?? null,
      cancelledAt: donation.delivery.cancelledAt ?? null,
    };
  }

  return dto;
}
