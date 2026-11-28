import { prisma } from "../config/database.js";
import env from "../config/env.js";
import { logger, redactSecrets } from "../utils/logger.js";

let expiryTimer = null;

/**
 * Mark overdue AVAILABLE or REQUESTED donations as EXPIRED and cancel any
 * pending NGO requests on those expired donations inside one transaction.
 */
export async function expireOverdueDonations(db = prisma, now = new Date()) {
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

    if (tx.notification?.createMany) {
      const notifications = overdue
        .filter((d) => d.donorProfile?.userId)
        .map((d) => ({
          userId: d.donorProfile.userId,
          type: "EXPIRY_ALERT",
          title: "Donation Expired",
          message: `"${d.title}" reached its safe-consumption deadline and was automatically marked EXPIRED.`,
          referenceType: "DONATION",
          referenceId: d.id,
        }));

      if (notifications.length > 0) {
        await tx.notification.createMany({ data: notifications });
      }
    }

    return {
      expiredCount: updatedDonations.count,
      cancelledRequestsCount: updatedRequests.count,
    };
  });

  if (result.expiredCount > 0) {
    logger.info("Expired overdue surplus donations", result);
  }

  return result;
}

/**
 * Start the periodic expiry sweep scheduler cleanly.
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
