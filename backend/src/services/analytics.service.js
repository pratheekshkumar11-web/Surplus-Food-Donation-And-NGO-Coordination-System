import { prisma } from "../config/database.js";
import { expireOverdueDonations } from "../jobs/expiry.job.js";

const ALL_CATEGORIES = [
  "COOKED_MEALS",
  "BAKERY_PRODUCE",
  "PACKAGED_STAPLES",
  "DAIRY_BEVERAGES",
  "OTHER",
];

const DONATED_COUNTED_STATUSES = new Set([
  "AVAILABLE",
  "REQUESTED",
  "ACCEPTED",
  "ASSIGNED",
  "PICKED_UP",
  "IN_TRANSIT",
  "DELIVERED",
]);

function roundQty(val) {
  return Number(Number(val || 0).toFixed(2));
}

function toDateKey(dateValue) {
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

/**
 * Compute real impact analytics directly from PostgreSQL records.
 * Never fabricates fallback statistics when database tables are empty.
 */
export async function getImpactAnalytics(viewer = null, db = prisma) {
  try {
    await expireOverdueDonations(db);
  } catch {
    // Allow analytics read even if expiry sweep is unavailable
  }

  const [donations, participatingNgosCount, verifiedNgosCount, activeVolunteersCount, totalVolunteersCount] =
    await Promise.all([
      db.donation.findMany({
        select: {
          id: true,
          title: true,
          category: true,
          quantity: true,
          quantityUnit: true,
          status: true,
          donorProfileId: true,
          createdAt: true,
          updatedAt: true,
          requests: {
            select: {
              id: true,
              ngoProfileId: true,
              requestedQuantity: true,
              status: true,
              respondedAt: true,
              createdAt: true,
            },
          },
          delivery: {
            select: {
              id: true,
              volunteerProfileId: true,
              status: true,
              estimatedDistanceKm: true,
              deliveredAt: true,
              pickedUpAt: true,
              assignedAt: true,
            },
          },
        },
      }),
      db.nGOProfile.count({
        where: {
          verificationStatus: { not: "REJECTED" },
          user: { isActive: true, accountStatus: "ACTIVE" },
        },
      }),
      db.nGOProfile.count({
        where: {
          verificationStatus: "VERIFIED",
          user: { isActive: true, accountStatus: "ACTIVE" },
        },
      }),
      db.volunteerProfile.count({
        where: {
          isAvailable: true,
          user: { isActive: true, accountStatus: "ACTIVE" },
        },
      }),
      db.volunteerProfile.count({
        where: {
          user: { isActive: true, accountStatus: "ACTIVE" },
        },
      }),
    ]);

  let totalFoodDonated = 0;
  let totalFoodDelivered = 0;
  let completedDonations = 0;

  const statusBuckets = {
    active: 0,
    acceptedAndTransit: 0,
    completed: 0,
    cancelledAndExpired: 0,
  };

  const categoryMap = new Map(
    ALL_CATEGORIES.map((category) => [
      category,
      { category, count: 0, totalQuantity: 0, deliveredQuantity: 0 },
    ])
  );

  const dailyBuckets = new Map();

  for (const d of donations) {
    const qty = Number(d.quantity || 0);
    const catEntry = categoryMap.get(d.category) || {
      category: d.category,
      count: 0,
      totalQuantity: 0,
      deliveredQuantity: 0,
    };

    if (DONATED_COUNTED_STATUSES.has(d.status)) {
      totalFoodDonated += qty;
      catEntry.count += 1;
      catEntry.totalQuantity += qty;
    }

    if (d.status === "AVAILABLE" || d.status === "REQUESTED") {
      statusBuckets.active += 1;
    } else if (
      d.status === "ACCEPTED" ||
      d.status === "ASSIGNED" ||
      d.status === "PICKED_UP" ||
      d.status === "IN_TRANSIT"
    ) {
      statusBuckets.acceptedAndTransit += 1;
    } else if (d.status === "DELIVERED") {
      statusBuckets.completed += 1;
      completedDonations += 1;

      const completedReq = (d.requests || []).find(
        (r) => r.status === "COMPLETED" || r.status === "APPROVED"
      );
      const deliveredQty = completedReq
        ? Number(completedReq.requestedQuantity || qty)
        : qty;
      totalFoodDelivered += deliveredQty;
      catEntry.deliveredQuantity += deliveredQty;
    } else if (d.status === "CANCELLED" || d.status === "EXPIRED") {
      statusBuckets.cancelledAndExpired += 1;
    }

    categoryMap.set(d.category, catEntry);

    const createdKey = toDateKey(d.createdAt);
    if (createdKey && DONATED_COUNTED_STATUSES.has(d.status)) {
      const bucket = dailyBuckets.get(createdKey) || {
        date: createdKey,
        donatedQuantity: 0,
        deliveredQuantity: 0,
        donationsCount: 0,
        completedCount: 0,
      };
      bucket.donatedQuantity += qty;
      bucket.donationsCount += 1;
      dailyBuckets.set(createdKey, bucket);
    }

    if (d.status === "DELIVERED") {
      const delivDateKey = toDateKey(d.delivery?.deliveredAt || d.updatedAt);
      if (delivDateKey) {
        const bucket = dailyBuckets.get(delivDateKey) || {
          date: delivDateKey,
          donatedQuantity: 0,
          deliveredQuantity: 0,
          donationsCount: 0,
          completedCount: 0,
        };
        const completedReq = (d.requests || []).find(
          (r) => r.status === "COMPLETED" || r.status === "APPROVED"
        );
        bucket.deliveredQuantity += completedReq
          ? Number(completedReq.requestedQuantity || qty)
          : qty;
        bucket.completedCount += 1;
        dailyBuckets.set(delivDateKey, bucket);
      }
    }
  }

  const byCategory = [...categoryMap.values()].map((item) => ({
    ...item,
    totalQuantity: roundQty(item.totalQuantity),
    deliveredQuantity: roundQty(item.deliveredQuantity),
  }));

  const timeline = [...dailyBuckets.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-14)
    .map((entry) => ({
      ...entry,
      donatedQuantity: roundQty(entry.donatedQuantity),
      deliveredQuantity: roundQty(entry.deliveredQuantity),
    }));

  // Role-scoped private analytics: strictly isolate permitted slices per role
  let roleAnalytics = null;
  if (viewer?.role === "DONOR" && viewer.donorProfile?.id) {
    const mine = donations.filter(
      (d) => d.donorProfileId === viewer.donorProfile.id
    );
    const activeCount = mine.filter(
      (d) => d.status === "AVAILABLE" || d.status === "REQUESTED"
    ).length;
    const acceptedCount = mine.filter((d) =>
      ["ACCEPTED", "ASSIGNED", "PICKED_UP", "IN_TRANSIT"].includes(d.status)
    ).length;
    const completedCount = mine.filter((d) => d.status === "DELIVERED").length;
    const totalDonatedQty = mine
      .filter((d) => DONATED_COUNTED_STATUSES.has(d.status))
      .reduce((sum, d) => sum + Number(d.quantity || 0), 0);
    const deliveredQty = mine
      .filter((d) => d.status === "DELIVERED")
      .reduce((sum, d) => sum + Number(d.quantity || 0), 0);

    roleAnalytics = {
      role: "DONOR",
      activeDonations: activeCount,
      acceptedDonations: acceptedCount,
      completedDonations: completedCount,
      totalFoodDonated: roundQty(totalDonatedQty),
      totalFoodDelivered: roundQty(deliveredQty),
    };
  } else if (viewer?.role === "NGO" && viewer.ngoProfile?.id) {
    const ngoId = viewer.ngoProfile.id;
    const myReqs = donations.flatMap((d) =>
      (d.requests || [])
        .filter((r) => r.ngoProfileId === ngoId)
        .map((r) => ({ ...r, parentDonation: d }))
    );
    const pendingRequests = myReqs.filter((r) => r.status === "PENDING").length;
    const acceptedDonations = myReqs.filter(
      (r) =>
        r.status === "APPROVED" &&
        ["ACCEPTED", "ASSIGNED", "PICKED_UP", "IN_TRANSIT"].includes(
          r.parentDonation.status
        )
    ).length;
    const completedDeliveries = myReqs.filter(
      (r) => r.status === "COMPLETED" || r.parentDonation.status === "DELIVERED"
    );
    const incomingDeliveries = myReqs.filter(
      (r) =>
        r.status === "APPROVED" &&
        r.parentDonation.delivery &&
        ["ACCEPTED", "VOLUNTEER_ASSIGNED", "PICKUP_CONFIRMED", "IN_TRANSIT"].includes(
          r.parentDonation.delivery.status
        )
    ).length;
    const totalFoodReceived = completedDeliveries.reduce(
      (sum, r) => sum + Number(r.requestedQuantity || 0),
      0
    );

    roleAnalytics = {
      role: "NGO",
      pendingRequests,
      acceptedDonations,
      incomingDeliveries,
      completedDonations: completedDeliveries.length,
      totalFoodDelivered: roundQty(totalFoodReceived),
    };
  } else if (viewer?.role === "VOLUNTEER" && viewer.volunteerProfile?.id) {
    const volId = viewer.volunteerProfile.id;
    const openQueueCount = donations.filter(
      (d) =>
        d.delivery?.status === "ACCEPTED" &&
        !d.delivery?.volunteerProfileId &&
        d.status === "ACCEPTED"
    ).length;
    const myDeliveries = donations.filter(
      (d) => d.delivery?.volunteerProfileId === volId
    );
    const assignedTasks = myDeliveries.filter((d) =>
      ["VOLUNTEER_ASSIGNED", "PICKUP_CONFIRMED", "IN_TRANSIT"].includes(
        d.delivery.status
      )
    ).length;
    const completedRows = myDeliveries.filter(
      (d) => d.delivery.status === "DELIVERY_CONFIRMED"
    );
    const totalDeliveredQty = completedRows.reduce((sum, d) => {
      const completedReq = (d.requests || []).find(
        (r) => r.status === "COMPLETED" || r.status === "APPROVED"
      );
      return (
        sum +
        Number(
          completedReq ? completedReq.requestedQuantity || d.quantity : d.quantity || 0
        )
      );
    }, 0);
    const totalDistanceKm = myDeliveries.reduce(
      (sum, d) => sum + Number(d.delivery?.estimatedDistanceKm || 0),
      0
    );

    roleAnalytics = {
      role: "VOLUNTEER",
      availableTasks: openQueueCount,
      assignedTasks,
      completedDeliveries: completedRows.length,
      totalFoodDelivered: roundQty(totalDeliveredQty),
      totalDistanceKm: roundQty(totalDistanceKm),
    };
  } else if (viewer?.role === "ADMIN") {
    const [totalUsers, pendingNgos, pendingDonors, openReports] =
      await Promise.all([
        db.user.count(),
        db.nGOProfile.count({ where: { verificationStatus: "PENDING" } }),
        db.donorProfile.count({ where: { verificationStatus: "PENDING" } }),
        db.donationReport
          ? db.donationReport.count({
              where: { status: { in: ["OPEN", "UNDER_REVIEW"] } },
            })
          : Promise.resolve(0),
      ]);

    roleAnalytics = {
      role: "ADMIN",
      totalUsers,
      pendingVerifications: pendingNgos + pendingDonors,
      openReports,
      activeDeliveries: donations.filter(
        (d) =>
          d.delivery &&
          ["ACCEPTED", "VOLUNTEER_ASSIGNED", "PICKUP_CONFIRMED", "IN_TRANSIT"].includes(
            d.delivery.status
          )
      ).length,
    };
  }

  return {
    source: "postgresql",
    isSampleData: false,
    platform: {
      totalFoodDonated: roundQty(totalFoodDonated),
      totalFoodDelivered: roundQty(totalFoodDelivered),
      completedDonations,
      participatingNgos: participatingNgosCount,
      verifiedNgos: verifiedNgosCount,
      activeVolunteers: activeVolunteersCount,
      totalVolunteers: totalVolunteersCount,
      totalListingsCount: donations.length,
      statusBuckets,
      byCategory,
      timeline,
    },
    roleAnalytics,
  };
}
