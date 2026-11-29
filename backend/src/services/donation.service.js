import { prisma } from "../config/database.js";
import { expireOverdueDonations } from "../jobs/expiry.job.js";
import {
  deleteDonationImageFile,
  saveValidatedDonationImage,
} from "../middleware/upload.middleware.js";
import { emitDeliveryEvent } from "../realtime/socket.js";
import { AppError } from "../utils/AppError.js";
import {
  serializeDonation,
  serializeDonationRequest,
} from "../utils/donationSerializer.js";
import { safeRecalculateForDonation } from "./matching.service.js";
import {
  broadcastPersistedNotifications,
  createNotificationsInTx,
} from "./notification.service.js";

const EDITABLE_STATUSES = new Set(["AVAILABLE", "REQUESTED"]);
const CANCELLABLE_STATUSES = new Set([
  "AVAILABLE",
  "REQUESTED",
  "ACCEPTED",
  "ASSIGNED",
]);

const DONATION_LIST_INCLUDE = {
  donorProfile: {
    include: {
      user: { select: { id: true, fullName: true, phone: true } },
    },
  },
  delivery: {
    select: {
      id: true,
      status: true,
      volunteerProfileId: true,
      isSharingLocation: true,
      estimatedDistanceKm: true,
      estimatedArrivalAt: true,
      assignedAt: true,
      pickedUpAt: true,
      inTransitAt: true,
      deliveredAt: true,
      cancelledAt: true,
    },
  },
};

const DONATION_FULL_INCLUDE = {
  donorProfile: {
    include: {
      user: { select: { id: true, fullName: true, phone: true } },
    },
  },
  requests: {
    orderBy: { createdAt: "desc" },
    include: {
      ngoProfile: {
        include: {
          user: { select: { id: true, fullName: true, phone: true } },
        },
      },
    },
  },
  delivery: {
    select: {
      id: true,
      status: true,
      volunteerProfileId: true,
      isSharingLocation: true,
      estimatedDistanceKm: true,
      estimatedArrivalAt: true,
      assignedAt: true,
      pickedUpAt: true,
      inTransitAt: true,
      deliveredAt: true,
      cancelledAt: true,
    },
  },
  reports: {
    where: {
      status: { in: ["OPEN", "UNDER_REVIEW"] },
    },
    select: {
      id: true,
      status: true,
    },
  },
};

function haversineDistanceKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Number((2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(1));
}

async function safeExpireSweep(db) {
  try {
    await expireOverdueDonations(db);
  } catch {
    // Allow reads to continue with explicit expiresAt > now guards
  }
}

/**
 * Create a new surplus food donation belonging to the authenticated DONOR.
 */
export async function createDonation(user, input, validatedImage, db = prisma) {
  if (!user.donorProfile) {
    throw AppError.forbidden(
      "A Donor profile is required to publish food donations"
    );
  }

  if (user.donorProfile.verificationStatus === "REJECTED") {
    throw AppError.forbidden(
      "Rejected donor accounts cannot publish new food donations"
    );
  }

  let savedImage = null;
  if (validatedImage) {
    savedImage = await saveValidatedDonationImage(validatedImage);
  }

  try {
    const created = await db.donation.create({
      data: {
        donorProfileId: user.donorProfile.id,
        title: input.title,
        description: input.description ?? null,
        category: input.category,
        quantity: input.quantity,
        quantityUnit: input.quantityUnit || "portions",
        storageType: input.storageType,
        dietaryTags: input.dietaryTags ?? [],
        allergens: input.allergens ?? null,
        packagingNotes: input.packagingNotes,
        pickupInstructions: input.pickupInstructions ?? null,
        pickupAddress: input.pickupAddress,
        neighborhood: input.neighborhood ?? null,
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        preparedAt: input.preparedAt,
        pickupWindowStart: input.pickupWindowStart ?? input.preparedAt,
        pickupWindowEnd: input.pickupWindowEnd ?? null,
        expiresAt: input.expiresAt,
        safetyChecklist: input.safetyChecklist,
        imageUrl: savedImage?.imageUrl ?? null,
        imageMimeType: savedImage?.imageMimeType ?? null,
        imageOriginalName: savedImage?.imageOriginalName ?? null,
        status: "AVAILABLE",
      },
      include: DONATION_FULL_INCLUDE,
    });

    await safeRecalculateForDonation(created.id, db);
    return serializeDonation(created);
  } catch (error) {
    if (savedImage?.imageUrl) {
      await deleteDonationImageFile(savedImage.imageUrl);
    }
    throw error;
  }
}

/**
 * Browse open (AVAILABLE or REQUESTED) non-expired donations with category,
 * quantity, location, and urgency filtering.
 */
export async function listAvailableDonations(filters = {}, db = prisma) {
  await safeExpireSweep(db);

  const now = new Date();
  const where = {
    status: filters.status
      ? filters.status
      : { in: ["AVAILABLE", "REQUESTED"] },
    expiresAt: { gt: now },
  };

  if (filters.category) {
    where.category = filters.category;
  }

  if (filters.minQuantity !== undefined || filters.maxQuantity !== undefined) {
    where.quantity = {
      ...(filters.minQuantity !== undefined ? { gte: filters.minQuantity } : {}),
      ...(filters.maxQuantity !== undefined ? { lte: filters.maxQuantity } : {}),
    };
  }

  if (filters.urgency === "URGENT") {
    where.expiresAt = {
      gt: now,
      lte: new Date(now.getTime() + 3 * 60 * 60 * 1000),
    };
  } else if (filters.urgency === "TODAY") {
    where.expiresAt = {
      gt: now,
      lte: new Date(now.getTime() + 12 * 60 * 60 * 1000),
    };
  } else if (filters.urgency === "STANDARD") {
    where.expiresAt = {
      gt: new Date(now.getTime() + 3 * 60 * 60 * 1000),
    };
  }

  if (filters.location) {
    where.OR = [
      { pickupAddress: { contains: filters.location, mode: "insensitive" } },
      { neighborhood: { contains: filters.location, mode: "insensitive" } },
      {
        donorProfile: {
          city: { contains: filters.location, mode: "insensitive" },
        },
      },
    ];
  }

  if (filters.search) {
    const searchClauses = [
      { title: { contains: filters.search, mode: "insensitive" } },
      { description: { contains: filters.search, mode: "insensitive" } },
      { pickupAddress: { contains: filters.search, mode: "insensitive" } },
      { allergens: { contains: filters.search, mode: "insensitive" } },
    ];
    if (where.OR) {
      where.AND = [{ OR: where.OR }, { OR: searchClauses }];
      delete where.OR;
    } else {
      where.OR = searchClauses;
    }
  }

  const rows = await db.donation.findMany({
    where,
    orderBy: [{ expiresAt: "asc" }, { createdAt: "desc" }],
    include: DONATION_LIST_INCLUDE,
  });

  const hasGeo = filters.lat !== undefined && filters.lng !== undefined;

  return rows
    .map((row) => {
      let distanceKm = null;
      if (hasGeo && row.latitude !== null && row.longitude !== null) {
        distanceKm = haversineDistanceKm(
          filters.lat,
          filters.lng,
          row.latitude,
          row.longitude
        );
      }
      return { row, distanceKm };
    })
    .filter(({ distanceKm }) => {
      if (
        hasGeo &&
        filters.radiusKm !== undefined &&
        distanceKm !== null &&
        distanceKm > filters.radiusKm
      ) {
        return false;
      }
      return true;
    })
    .map(({ row, distanceKm }) => serializeDonation(row, { distanceKm }));
}

/**
 * Retrieve a single donation with role-scoped request visibility.
 */
export async function getDonationById(donationId, viewerUser = null, db = prisma) {
  await safeExpireSweep(db);

  const donation = await db.donation.findUnique({
    where: { id: donationId },
    include: DONATION_FULL_INCLUDE,
  });

  if (!donation) {
    throw AppError.notFound("Donation listing not found");
  }

  const isOwningDonor =
    viewerUser?.role === "DONOR" &&
    viewerUser?.donorProfile?.id === donation.donorProfileId;
  const isAdmin = viewerUser?.role === "ADMIN";
  const isNgo = viewerUser?.role === "NGO" && Boolean(viewerUser?.ngoProfile);

  const serialized = serializeDonation({
    ...donation,
    requests: isOwningDonor || isAdmin ? donation.requests : undefined,
  });

  if (isNgo) {
    const myRequest = donation.requests.find(
      (r) => r.ngoProfileId === viewerUser.ngoProfile.id
    );
    serialized.myRequest = myRequest ? serializeDonationRequest(myRequest) : null;
  }

  return serialized;
}

/**
 * Retrieve donation history for the authenticated DONOR.
 */
export async function listDonorDonations(user, { status } = {}, db = prisma) {
  if (!user.donorProfile) {
    throw AppError.forbidden("Donor profile not found");
  }

  await safeExpireSweep(db);

  const where = {
    donorProfileId: user.donorProfile.id,
    ...(status && status !== "ALL" ? { status } : {}),
  };

  const rows = await db.donation.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include: DONATION_FULL_INCLUDE,
  });

  return rows.map((row) => serializeDonation(row));
}

/**
 * Edit an eligible (AVAILABLE or REQUESTED) donation belonging to the DONOR.
 */
export async function updateDonation(
  user,
  donationId,
  input,
  validatedImage,
  db = prisma
) {
  if (!user.donorProfile) {
    throw AppError.forbidden("Donor profile not found");
  }

  await safeExpireSweep(db);

  let newSavedImage = null;
  if (validatedImage) {
    newSavedImage = await saveValidatedDonationImage(validatedImage);
  }

  let oldImageToDelete = null;

  try {
    const updated = await db.$transaction(async (tx) => {
      const existing = await tx.donation.findUnique({
        where: { id: donationId },
        select: {
          id: true,
          donorProfileId: true,
          status: true,
          preparedAt: true,
          expiresAt: true,
          imageUrl: true,
        },
      });

      if (!existing) {
        throw AppError.notFound("Donation listing not found");
      }

      if (existing.donorProfileId !== user.donorProfile.id) {
        throw AppError.forbidden(
          "You are not authorized to modify another donor's donation"
        );
      }

      if (!EDITABLE_STATUSES.has(existing.status)) {
        throw AppError.conflict(
          `Donations in status ${existing.status} cannot be edited`
        );
      }

      const nextPreparedAt = input.preparedAt ?? existing.preparedAt;
      const nextExpiresAt = input.expiresAt ?? existing.expiresAt;
      if (nextExpiresAt <= nextPreparedAt) {
        throw AppError.badRequest(
          "Expiry deadline must be after preparation/availability time"
        );
      }

      const updateData = {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined
          ? { description: input.description || null }
          : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.quantity !== undefined ? { quantity: input.quantity } : {}),
        ...(input.quantityUnit !== undefined
          ? { quantityUnit: input.quantityUnit }
          : {}),
        ...(input.storageType !== undefined
          ? { storageType: input.storageType }
          : {}),
        ...(input.dietaryTags !== undefined
          ? { dietaryTags: input.dietaryTags }
          : {}),
        ...(input.allergens !== undefined
          ? { allergens: input.allergens || null }
          : {}),
        ...(input.packagingNotes !== undefined
          ? { packagingNotes: input.packagingNotes }
          : {}),
        ...(input.pickupInstructions !== undefined
          ? { pickupInstructions: input.pickupInstructions || null }
          : {}),
        ...(input.pickupAddress !== undefined
          ? { pickupAddress: input.pickupAddress }
          : {}),
        ...(input.neighborhood !== undefined
          ? { neighborhood: input.neighborhood || null }
          : {}),
        ...(input.latitude !== undefined ? { latitude: input.latitude } : {}),
        ...(input.longitude !== undefined ? { longitude: input.longitude } : {}),
        ...(input.preparedAt !== undefined
          ? { preparedAt: input.preparedAt }
          : {}),
        ...(input.pickupWindowStart !== undefined
          ? { pickupWindowStart: input.pickupWindowStart }
          : {}),
        ...(input.pickupWindowEnd !== undefined
          ? { pickupWindowEnd: input.pickupWindowEnd }
          : {}),
        ...(input.expiresAt !== undefined ? { expiresAt: input.expiresAt } : {}),
        ...(input.safetyChecklist !== undefined
          ? { safetyChecklist: input.safetyChecklist }
          : {}),
        ...(newSavedImage
          ? {
              imageUrl: newSavedImage.imageUrl,
              imageMimeType: newSavedImage.imageMimeType,
              imageOriginalName: newSavedImage.imageOriginalName,
            }
          : {}),
      };

      const guarded = await tx.donation.updateMany({
        where: {
          id: donationId,
          donorProfileId: user.donorProfile.id,
          status: { in: [...EDITABLE_STATUSES] },
        },
        data: updateData,
      });

      if (guarded.count === 0) {
        throw AppError.conflict(
          "Donation status changed concurrently and can no longer be edited"
        );
      }

      if (newSavedImage && existing.imageUrl) {
        oldImageToDelete = existing.imageUrl;
      }

      return tx.donation.findUnique({
        where: { id: donationId },
        include: DONATION_FULL_INCLUDE,
      });
    });

    if (oldImageToDelete) {
      await deleteDonationImageFile(oldImageToDelete);
    }

    await safeRecalculateForDonation(updated.id, db);
    return serializeDonation(updated);
  } catch (error) {
    if (newSavedImage?.imageUrl) {
      await deleteDonationImageFile(newSavedImage.imageUrl);
    }
    throw error;
  }
}

/**
 * Cancel an eligible donation and cancel associated pending/approved requests.
 */
export async function cancelDonation(user, donationId, db = prisma) {
  if (!user.donorProfile) {
    throw AppError.forbidden("Donor profile not found");
  }

  const now = new Date();

  const updated = await db.$transaction(async (tx) => {
    const existing = await tx.donation.findUnique({
      where: { id: donationId },
      select: { id: true, donorProfileId: true, status: true },
    });

    if (!existing) {
      throw AppError.notFound("Donation listing not found");
    }

    if (existing.donorProfileId !== user.donorProfile.id) {
      throw AppError.forbidden(
        "You are not authorized to cancel another donor's donation"
      );
    }

    if (!CANCELLABLE_STATUSES.has(existing.status)) {
      throw AppError.conflict(
        `Donations in status ${existing.status} cannot be cancelled`
      );
    }

    const cancelled = await tx.donation.updateMany({
      where: {
        id: donationId,
        donorProfileId: user.donorProfile.id,
        status: { in: [...CANCELLABLE_STATUSES] },
      },
      data: {
        status: "CANCELLED",
        cancelledAt: now,
      },
    });

    if (cancelled.count === 0) {
      throw AppError.conflict(
        "Donation status changed concurrently and could not be cancelled"
      );
    }

    await tx.donationRequest.updateMany({
      where: {
        donationId,
        status: { in: ["PENDING", "APPROVED"] },
      },
      data: {
        status: "CANCELLED",
        respondedAt: now,
      },
    });

    if (tx.delivery?.findUnique) {
      const linkedDelivery = await tx.delivery.findUnique({
        where: { donationId },
        select: { id: true, volunteerProfileId: true, isSharingLocation: true },
      });

      if (linkedDelivery) {
        await tx.delivery.updateMany({
          where: {
            id: linkedDelivery.id,
            status: { in: ["ACCEPTED", "VOLUNTEER_ASSIGNED"] },
          },
          data: {
            status: "CANCELLED",
            cancelledAt: now,
            isSharingLocation: false,
            locationSharingStoppedAt: now,
            volunteerLatitude: null,
            volunteerLongitude: null,
            volunteerHeading: null,
            volunteerSpeedKmh: null,
            pickupTokenCiphertext: null,
            deliveryTokenCiphertext: null,
          },
        });

        if (linkedDelivery.volunteerProfileId && tx.volunteerProfile?.update) {
          await tx.volunteerProfile.update({
            where: { id: linkedDelivery.volunteerProfileId },
            data: { currentLatitude: null, currentLongitude: null },
          });
        }
      }
    }

    return tx.donation.findUnique({
      where: { id: donationId },
      include: DONATION_FULL_INCLUDE,
    });
  });

  if (updated.delivery?.id && updated.delivery.status === "CANCELLED") {
    emitDeliveryEvent(updated.delivery.id, "delivery:location_stopped", {
      deliveryId: updated.delivery.id,
      stoppedAt: now.toISOString(),
      reason: "Delivery cancelled by donor",
    });
    emitDeliveryEvent(updated.delivery.id, "delivery:status_updated", {
      deliveryId: updated.delivery.id,
      status: "CANCELLED",
      isSharingLocation: false,
    });
  }

  await safeRecalculateForDonation(updated.id, db);
  return serializeDonation(updated);
}

/**
 * Submit a donation request as an authenticated NGO inside a transaction.
 */
export async function createDonationRequest(
  user,
  donationId,
  { requestedQuantity, notes },
  db = prisma
) {
  if (!user.ngoProfile) {
    throw AppError.forbidden("An NGO profile is required to request donations");
  }

  if (user.ngoProfile.verificationStatus === "REJECTED") {
    throw AppError.forbidden(
      "Rejected NGO accounts cannot submit donation requests"
    );
  }

  const now = new Date();
  let createdNotifs = [];

  const createdRequest = await db.$transaction(async (tx) => {
    const donation = await tx.donation.findUnique({
      where: { id: donationId },
      include: {
        donorProfile: { select: { userId: true } },
      },
    });

    if (!donation) {
      throw AppError.notFound("Donation listing not found");
    }

    if (donation.expiresAt <= now || donation.status === "EXPIRED") {
      if (EDITABLE_STATUSES.has(donation.status)) {
        await tx.donation.updateMany({
          where: {
            id: donationId,
            status: { in: [...EDITABLE_STATUSES] },
            expiresAt: { lte: now },
          },
          data: { status: "EXPIRED", expiredAt: now },
        });
      }
      throw AppError.conflict(
        "This donation has passed its safe-consumption deadline and is expired"
      );
    }

    if (!EDITABLE_STATUSES.has(donation.status)) {
      throw AppError.conflict(
        `Donation is already ${donation.status} and is no longer accepting requests`
      );
    }

    if (requestedQuantity > donation.quantity) {
      throw AppError.badRequest(
        `Requested quantity (${requestedQuantity}) exceeds available quantity (${donation.quantity} ${donation.quantityUnit})`
      );
    }

    const existingRequest = await tx.donationRequest.findUnique({
      where: {
        donationId_ngoProfileId: {
          donationId,
          ngoProfileId: user.ngoProfile.id,
        },
      },
    });

    if (existingRequest) {
      throw AppError.conflict(
        "Your NGO has already submitted a request for this donation"
      );
    }

    // Atomically lock AVAILABLE -> REQUESTED (or remain REQUESTED if already REQUESTED)
    const marked = await tx.donation.updateMany({
      where: {
        id: donationId,
        status: { in: ["AVAILABLE", "REQUESTED"] },
        expiresAt: { gt: now },
      },
      data: { status: "REQUESTED" },
    });

    if (marked.count === 0) {
      throw AppError.conflict(
        "Donation became unavailable while submitting your request"
      );
    }

    const requestRecord = await tx.donationRequest.create({
      data: {
        donationId,
        ngoProfileId: user.ngoProfile.id,
        requestedQuantity,
        notes: notes ?? null,
        status: "PENDING",
      },
      include: {
        ngoProfile: {
          include: {
            user: { select: { id: true, fullName: true, phone: true } },
          },
        },
        donation: {
          include: DONATION_LIST_INCLUDE,
        },
      },
    });

    if (donation.donorProfile?.userId) {
      createdNotifs = await createNotificationsInTx(tx, [
        {
          userId: donation.donorProfile.userId,
          type: "REQUEST_UPDATE",
          title: "Donation Request Received",
          message: `${user.ngoProfile.organizationName} requested ${requestedQuantity} ${donation.quantityUnit} of "${donation.title}".`,
          referenceType: "DONATION_REQUEST",
          referenceId: requestRecord.id,
        },
      ]);
    }

    return requestRecord;
  });

  await broadcastPersistedNotifications(createdNotifs, db);
  await safeRecalculateForDonation(donationId, db);
  return serializeDonationRequest(createdRequest);
}

/**
 * Retrieve all requests submitted by the authenticated NGO.
 */
export async function listNgoRequests(user, db = prisma) {
  if (!user.ngoProfile) {
    throw AppError.forbidden("NGO profile not found");
  }

  await safeExpireSweep(db);

  const requests = await db.donationRequest.findMany({
    where: { ngoProfileId: user.ngoProfile.id },
    orderBy: { createdAt: "desc" },
    include: {
      ngoProfile: {
        include: {
          user: { select: { id: true, fullName: true, phone: true } },
        },
      },
      donation: {
        include: DONATION_LIST_INCLUDE,
      },
    },
  });

  return requests.map(serializeDonationRequest);
}

/**
 * Allow the owning DONOR to ACCEPT or REJECT a pending NGO request inside a
 * database transaction. Accepting atomically prevents multiple NGOs from ever
 * being accepted on the same donation.
 */
export async function respondToDonationRequest(
  user,
  donationId,
  requestId,
  { action },
  db = prisma
) {
  if (!user.donorProfile) {
    throw AppError.forbidden("Donor profile not found");
  }

  const now = new Date();
  let createdNotifs = [];

  const result = await db.$transaction(async (tx) => {
    const donation = await tx.donation.findUnique({
      where: { id: donationId },
      select: {
        id: true,
        title: true,
        donorProfileId: true,
        status: true,
        expiresAt: true,
      },
    });

    if (!donation) {
      throw AppError.notFound("Donation listing not found");
    }

    if (donation.donorProfileId !== user.donorProfile.id) {
      throw AppError.forbidden(
        "Only the owning donor can accept or reject requests for this donation"
      );
    }

    const targetRequest = await tx.donationRequest.findUnique({
      where: { id: requestId },
      include: {
        ngoProfile: { select: { id: true, userId: true, organizationName: true } },
      },
    });

    if (!targetRequest || targetRequest.donationId !== donationId) {
      throw AppError.notFound("Donation request not found for this donation");
    }

    if (action === "ACCEPT") {
      // Atomic conditional update guarantees only ONE concurrent ACCEPT wins.
      const acceptedDonation = await tx.donation.updateMany({
        where: {
          id: donationId,
          donorProfileId: user.donorProfile.id,
          status: { in: ["AVAILABLE", "REQUESTED"] },
          expiresAt: { gt: now },
        },
        data: { status: "ACCEPTED" },
      });

      if (acceptedDonation.count === 0) {
        if (donation.expiresAt <= now || donation.status === "EXPIRED") {
          throw AppError.conflict(
            "Expired donations cannot accept NGO requests"
          );
        }
        throw AppError.conflict(
          `Donation is already ${donation.status}; multiple NGOs cannot accept the same donation`
        );
      }

      const approvedRequest = await tx.donationRequest.updateMany({
        where: {
          id: requestId,
          donationId,
          status: "PENDING",
        },
        data: {
          status: "APPROVED",
          respondedAt: now,
        },
      });

      if (approvedRequest.count === 0) {
        throw AppError.conflict(
          "This request is no longer pending and cannot be accepted"
        );
      }

      const competingPending = await tx.donationRequest.findMany({
        where: {
          donationId,
          id: { not: requestId },
          status: "PENDING",
        },
        include: {
          ngoProfile: { select: { userId: true } },
        },
      });

      if (competingPending.length > 0) {
        await tx.donationRequest.updateMany({
          where: {
            donationId,
            id: { not: requestId },
            status: "PENDING",
          },
          data: {
            status: "REJECTED",
            respondedAt: now,
          },
        });
      }

      const notifications = [
        targetRequest.ngoProfile?.userId
          ? {
              userId: targetRequest.ngoProfile.userId,
              type: "REQUEST_UPDATE",
              title: "Donation Request Accepted",
              message: `Your request for "${donation.title}" has been accepted by the donor.`,
              referenceType: "DONATION",
              referenceId: donationId,
            }
          : null,
        ...competingPending
          .filter((r) => r.ngoProfile?.userId)
          .map((r) => ({
            userId: r.ngoProfile.userId,
            type: "REQUEST_UPDATE",
            title: "Donation Request Rejected",
            message: `"${donation.title}" was accepted for another NGO request.`,
            referenceType: "DONATION",
            referenceId: donationId,
          })),
      ].filter(Boolean);

      createdNotifs = await createNotificationsInTx(tx, notifications);
    } else {
      // REJECT action
      if (!EDITABLE_STATUSES.has(donation.status)) {
        throw AppError.conflict(
          `Cannot reject requests while donation is in status ${donation.status}`
        );
      }

      const rejected = await tx.donationRequest.updateMany({
        where: {
          id: requestId,
          donationId,
          status: "PENDING",
        },
        data: {
          status: "REJECTED",
          respondedAt: now,
        },
      });

      if (rejected.count === 0) {
        throw AppError.conflict(
          "This request is no longer pending and cannot be rejected"
        );
      }

      const remainingPendingCount = await tx.donationRequest.count({
        where: {
          donationId,
          status: "PENDING",
        },
      });

      if (remainingPendingCount === 0) {
        await tx.donation.updateMany({
          where: {
            id: donationId,
            status: "REQUESTED",
          },
          data: { status: "AVAILABLE" },
        });
      }

      if (targetRequest.ngoProfile?.userId) {
        createdNotifs = await createNotificationsInTx(tx, [
          {
            userId: targetRequest.ngoProfile.userId,
            type: "REQUEST_UPDATE",
            title: "Donation Request Rejected",
            message: `Your request for "${donation.title}" was declined by the donor.`,
            referenceType: "DONATION",
            referenceId: donationId,
          },
        ]);
      }
    }

    const updatedDonation = await tx.donation.findUnique({
      where: { id: donationId },
      include: DONATION_FULL_INCLUDE,
    });
    return updatedDonation;
  });

  await broadcastPersistedNotifications(createdNotifs, db);
  await safeRecalculateForDonation(donationId, db);
  return serializeDonation(result);
}

/**
 * Allow any authenticated user to report a food safety or listing compliance concern
 * on a donation for administrator review. Prevents duplicate active reports from the same user.
 */
export async function reportDonation(
  user,
  donationId,
  { reason, details },
  db = prisma
) {
  const donation = await db.donation.findUnique({
    where: { id: donationId },
    select: { id: true, title: true },
  });

  if (!donation) {
    throw AppError.notFound("Donation listing not found");
  }

  const existingOpen = await db.donationReport.findFirst({
    where: {
      donationId,
      reporterUserId: user.id,
      status: { in: ["OPEN", "UNDER_REVIEW"] },
    },
  });

  if (existingOpen) {
    throw AppError.conflict(
      "You already have an open safety or compliance report under review for this donation"
    );
  }

  const report = await db.donationReport.create({
    data: {
      donationId,
      reporterUserId: user.id,
      reason,
      details,
      status: "OPEN",
    },
    include: {
      donation: { select: { id: true, title: true, status: true } },
      reporter: { select: { id: true, fullName: true, role: true } },
    },
  });

  return {
    id: report.id,
    donationId: report.donationId,
    reason: report.reason,
    details: report.details,
    status: report.status,
    createdAt: report.createdAt,
    donation: report.donation,
    reporter: report.reporter,
  };
}
