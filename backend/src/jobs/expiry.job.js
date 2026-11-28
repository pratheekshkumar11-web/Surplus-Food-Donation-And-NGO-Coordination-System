import { prisma } from "../config/database.js";
import env from "../config/env.js";
import {
  broadcastPersistedNotifications,
  createNotificationsInTx,
} from "../services/notification.service.js";
import { logger, redactSecrets } from "../utils/logger.js";

let expiryTimer = null;

/**
 * Mark overdue AVAILABLE or REQUESTED donations as EXPIRED and cancel any
 * pending NGO requests on those expired donations inside one transaction.
 */
export async function expireOverdueDonations(db = prisma, now = new Date()) {
  let createdNotifs = [];

  const result = await db.$transaction(async (tx) => {
    const overdue = await tx.donation.findMany({
      where: {
        status: { in: ["AVAILABLE", "REQUESTED"] },
        expiresAt: { lte: now },
      },
      select: {
        id: true,
        title: true,
        donorProfile: { select: { userId: true } },
      },
    });

    if (overdue.length === 0) {
      return { expiredCount: 0, cancelledRequestsCount: 0 };
    }

    const overdueIds = overdue.map((d) => d.id);

    const updatedDonations = await tx.donation.updateMany({
      where: {
        id: { in: overdueIds },
        status: { in: ["AVAILABLE", "REQUESTED"] },
        expiresAt: { lte: now },
      },
      data: {
        status: "EXPIRED",
        expiredAt: now,
      },
    });

    const updatedRequests = await tx.donationRequest.updateMany({
      where: {
        donationId: { in: overdueIds },
        status: "PENDING",
      },
      data: {
        status: "CANCELLED",
        respondedAt: now,
      },
    });

    if (tx.matchRecommendation?.deleteMany) {
      await tx.matchRecommendation.deleteMany({
        where: { donationId: { in: overdueIds } },
      });
    }

    const notificationEntries = overdue
      .filter((d) => d.donorProfile?.userId)
      .map((d) => ({
        userId: d.donorProfile.userId,
        type: "EXPIRY_ALERT",
        title: "Donation Expired",
        message: `"${d.title}" reached its safe-consumption deadline and was automatically marked EXPIRED.`,
        referenceType: "DONATION",
        referenceId: d.id,
      }));

    if (notificationEntries.length > 0) {
      createdNotifs = await createNotificationsInTx(tx, notificationEntries);
    }

    return {
      expiredCount: updatedDonations.count,
      cancelledRequestsCount: updatedRequests.count,
    };
  });

  if (createdNotifs.length > 0) {
    await broadcastPersistedNotifications(createdNotifs, db);
  }

  if (result.expiredCount > 0) {
    logger.info("Expired overdue surplus donations", result);
  }

  return result;
}

/**
 * Notify owning Donors and requesting NGOs once when an open donation is
 * approaching its safe-consumption expiry deadline within warningMinutes.
 */
export async function warnApproachingExpiryDonations(
  db = prisma,
  now = new Date(),
  warningMinutes = env.expiryWarningMinutes || 120
) {
  const cutoff = new Date(now.getTime() + Number(warningMinutes) * 60 * 1000);

  const approaching = await db.donation.findMany({
    where: {
      status: { in: ["AVAILABLE", "REQUESTED"] },
      expiresAt: { gt: now, lte: cutoff },
    },
    select: {
      id: true,
      title: true,
      expiresAt: true,
      donorProfile: { select: { userId: true } },
      requests: {
        where: { status: "PENDING" },
        select: { ngoProfile: { select: { userId: true } } },
      },
    },
  });

  if (approaching.length === 0) {
    return { warnedDonationsCount: 0, notificationsSent: 0 };
  }

  const approachingIds = approaching.map((d) => d.id);
  const existingWarnings = db.notification?.findMany
    ? await db.notification.findMany({
        where: {
          type: "EXPIRY_ALERT",
          referenceType: "DONATION_APPROACHING_EXPIRY",
          referenceId: { in: approachingIds },
        },
        select: { userId: true, referenceId: true },
      })
    : [];

  const alreadySentSet = new Set(
    existingWarnings.map((n) => `${n.userId}:${n.referenceId}`)
  );

  const pendingNotifs = [];
  const warnedDonationIds = new Set();

  for (const donation of approaching) {
    const minsLeft = Math.max(
      1,
      Math.round((new Date(donation.expiresAt).getTime() - now.getTime()) / 60000)
    );
    const recipients = new Set();
    if (donation.donorProfile?.userId) {
      recipients.add(donation.donorProfile.userId);
    }
    for (const req of donation.requests || []) {
      if (req.ngoProfile?.userId) {
        recipients.add(req.ngoProfile.userId);
      }
    }

    for (const userId of recipients) {
      if (alreadySentSet.has(`${userId}:${donation.id}`)) {
        continue;
      }
      pendingNotifs.push({
        userId,
        type: "EXPIRY_ALERT",
        title: "Donation Approaching Expiry",
        message: `"${donation.title}" expires in ~${minsLeft} minutes. Coordinate rapid pickup or delivery soon.`,
        referenceType: "DONATION_APPROACHING_EXPIRY",
        referenceId: donation.id,
      });
      warnedDonationIds.add(donation.id);
    }
  }

  if (pendingNotifs.length === 0) {
    return { warnedDonationsCount: 0, notificationsSent: 0 };
  }

  const created = await createNotificationsInTx(db, pendingNotifs);
  await broadcastPersistedNotifications(created, db);

  return {
    warnedDonationsCount: warnedDonationIds.size,
    notificationsSent: created.length,
  };
}

/**
 * Start the periodic expiry sweep and approaching-expiry warning scheduler.
 */
export function startExpiryScheduler(
  intervalMs = env.expirySweepIntervalMs,
  db = prisma
) {
  if (expiryTimer || !env.isDatabaseConfigured) {
    return;
  }

  const runSweep = async () => {
    try {
      await expireOverdueDonations(db);
      await warnApproachingExpiryDonations(db);
    } catch (error) {
      logger.warn("Scheduled donation expiry sweep failed", {
        reason: redactSecrets(error.message || "Unknown error"),
      });
    }
  };

  runSweep();
  expiryTimer = setInterval(runSweep, intervalMs);
  expiryTimer.unref?.();

  logger.info(`Started donation expiry scheduler (interval: ${intervalMs} ms)`);
}

export function stopExpiryScheduler() {
  if (expiryTimer) {
    clearInterval(expiryTimer);
    expiryTimer = null;
    logger.info("Stopped donation expiry scheduler");
  }
}
