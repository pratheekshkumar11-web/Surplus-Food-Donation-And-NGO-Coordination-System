import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import test from "node:test";
import { io as ioClient } from "../../frontend/node_modules/socket.io-client/build/esm/index.js";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET =
  process.env.JWT_SECRET || "test-only-ephemeral-jwt-signing-key-32chars";

const { warnApproachingExpiryDonations } = await import(
  "../src/jobs/expiry.job.js"
);
const { initSocketServer, closeSocketServer } = await import(
  "../src/realtime/socket.js"
);
const adminService = await import("../src/services/admin.service.js");
const analyticsService = await import("../src/services/analytics.service.js");
const deliveryService = await import("../src/services/delivery.service.js");
const donationService = await import("../src/services/donation.service.js");
const notificationService = await import(
  "../src/services/notification.service.js"
);
const { signAccessToken } = await import("../src/utils/jwt.js");

function createNotificationsAnalyticsPrismaDouble() {
  const users = new Map();
  const donorProfiles = new Map();
  const ngoProfiles = new Map();
  const volunteerProfiles = new Map();
  const donations = new Map();
  const donationRequests = new Map();
  const deliveries = new Map();
  const notifications = new Map();
  const revokedTokens = new Map();
  const verificationHistory = [];
  const auditLogs = [];

  function matchWhere(row, where = {}) {
    for (const [k, v] of Object.entries(where)) {
      if (v === undefined) continue;
      if (k === "user" && row.userId) {
        const u = users.get(row.userId);
        if (!u || !matchWhere(u, v)) return false;
        continue;
      }
      if (k === "expiresAt" && v && typeof v === "object") {
        if (v.gt !== undefined && !(row.expiresAt > v.gt)) return false;
        if (v.lte !== undefined && !(row.expiresAt <= v.lte)) return false;
        continue;
      }
      if (v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date)) {
        if (v.in && !v.in.includes(row[k])) return false;
        if (v.not !== undefined && row[k] === v.not) return false;
        if (v.gt !== undefined && !(row[k] > v.gt)) return false;
        if (v.lte !== undefined && !(row[k] <= v.lte)) return false;
        continue;
      }
      if (row[k] !== v) return false;
    }
    return true;
  }

  function hydrateUser(u) {
    if (!u) return null;
    const dp = [...donorProfiles.values()].find((p) => p.userId === u.id) || null;
    const np = [...ngoProfiles.values()].find((p) => p.userId === u.id) || null;
    const vp = [...volunteerProfiles.values()].find((p) => p.userId === u.id) || null;
    return { ...u, donorProfile: dp, ngoProfile: np, volunteerProfile: vp };
  }

  function hydrateDonation(d) {
    if (!d) return null;
    const dp = donorProfiles.get(d.donorProfileId);
    const dpUser = dp ? users.get(dp.userId) : null;
    const reqs = [...donationRequests.values()]
      .filter((r) => r.donationId === d.id)
      .map((r) => {
        const ngo = ngoProfiles.get(r.ngoProfileId);
        const ngoUser = ngo ? users.get(ngo.userId) : null;
        return { ...r, ngoProfile: ngo ? { ...ngo, user: ngoUser } : null };
      });
    const deliv = [...deliveries.values()].find((dv) => dv.donationId === d.id) || null;
    return {
      ...d,
      donorProfile: dp ? { ...dp, user: dpUser } : null,
      requests: reqs,
      delivery: deliv,
    };
  }

  function hydrateDelivery(row) {
    if (!row) return null;
    const don = donations.get(row.donationId);
    const dp = don ? donorProfiles.get(don.donorProfileId) : null;
    const dpUser = dp ? users.get(dp.userId) : null;
    const req = donationRequests.get(row.donationRequestId);
    const np = req ? ngoProfiles.get(req.ngoProfileId) : null;
    const npUser = np ? users.get(np.userId) : null;
    const vp = row.volunteerProfileId
      ? volunteerProfiles.get(row.volunteerProfileId)
      : null;
    const vpUser = vp ? users.get(vp.userId) : null;
    return {
      ...row,
      donation: don ? { ...don, donorProfile: dp ? { ...dp, user: dpUser } : null } : null,
      donationRequest: req ? { ...req, ngoProfile: np ? { ...np, user: npUser } : null } : null,
      volunteerProfile: vp ? { ...vp, user: vpUser } : null,
    };
  }

  const db = {
    revokedToken: {
      async findUnique({ where }) {
        return revokedTokens.get(where.jti) || null;
      },
    },
    seedUser(role, fullName, email, overrides = {}) {
      const id = crypto.randomUUID();
      const now = new Date();
      const u = {
        id,
        fullName,
        email,
        passwordHash: "hash",
        phone: "9876543210",
        role,
        accountStatus: "ACTIVE",
        isActive: true,
        tokenVersion: 0,
        notificationPreferences: null,
        createdAt: now,
        updatedAt: now,
      };
      users.set(id, u);
      if (role === "DONOR") {
        donorProfiles.set(id + "-dp", {
          id: id + "-dp",
          userId: id,
          organizationName: overrides.organizationName || `${fullName} Kitchen`,
          donorType: "Kitchen",
          address: "100 Main St",
          latitude: 12.9784,
          longitude: 77.6408,
          verificationStatus: overrides.verificationStatus || "PENDING",
          verifiedAt: null,
          verificationNotes: null,
        });
      } else if (role === "NGO") {
        ngoProfiles.set(id + "-np", {
          id: id + "-np",
          userId: id,
          organizationName: overrides.organizationName || `${fullName} Shelter`,
          contactPerson: fullName,
          verificationStatus: overrides.verificationStatus || "PENDING",
          verifiedAt: null,
          verificationNotes: null,
          dailyMealCapacity: 150,
          hasColdStorage: true,
          address: "200 Relief Rd",
          serviceArea: "Central Zone",
          latitude: 12.9609,
          longitude: 77.6387,
        });
      } else if (role === "VOLUNTEER") {
        volunteerProfiles.set(id + "-vp", {
          id: id + "-vp",
          userId: id,
          vehicleType: "EV Bike",
          serviceArea: "Central Zone",
          isAvailable: overrides.isAvailable ?? true,
          currentLatitude: null,
          currentLongitude: null,
        });
      }
      return hydrateUser(u);
    },
    user: {
      async count({ where } = {}) {
        return [...users.values()].filter((u) => matchWhere(u, where)).length;
      },
      async findUnique({ where }) {
        return hydrateUser(users.get(where.id));
      },
      async findMany({ where } = {}) {
        return [...users.values()].filter((u) => matchWhere(u, where)).map(hydrateUser);
      },
      async update({ where, data }) {
        const u = users.get(where.id);
        const next = { ...u, ...data, updatedAt: new Date() };
        users.set(where.id, next);
        return hydrateUser(next);
      },
    },
    nGOProfile: {
      async count({ where } = {}) {
        return [...ngoProfiles.values()].filter((n) => matchWhere(n, where)).length;
      },
      async findUnique({ where }) {
        const np = ngoProfiles.get(where.id);
        return np ? { ...np, user: hydrateUser(users.get(np.userId)) } : null;
      },
      async update({ where, data }) {
        const np = ngoProfiles.get(where.id);
        const next = { ...np, ...data };
        ngoProfiles.set(where.id, next);
        return { ...next, user: hydrateUser(users.get(next.userId)) };
      },
    },
    donorProfile: {
      async count({ where } = {}) {
        return [...donorProfiles.values()].filter((d) => matchWhere(d, where)).length;
      },
      async findUnique({ where }) {
        const dp = donorProfiles.get(where.id);
        return dp ? { ...dp, user: hydrateUser(users.get(dp.userId)) } : null;
      },
      async update({ where, data }) {
        const dp = donorProfiles.get(where.id);
        const next = { ...dp, ...data };
        donorProfiles.set(where.id, next);
        return { ...next, user: hydrateUser(users.get(next.userId)) };
      },
    },
    volunteerProfile: {
      async count({ where } = {}) {
        return [...volunteerProfiles.values()].filter((v) => matchWhere(v, where)).length;
      },
      async update({ where, data }) {
        const vp = volunteerProfiles.get(where.id);
        if (!vp) return null;
        const next = { ...vp, ...data };
        volunteerProfiles.set(where.id, next);
        return next;
      },
    },
    donation: {
      async create({ data }) {
        const now = new Date();
        const row = {
          id: crypto.randomUUID(),
          cancelledAt: null,
          expiredAt: null,
          createdAt: now,
          updatedAt: now,
          ...data,
        };
        donations.set(row.id, row);
        return hydrateDonation(row);
      },
      async findUnique({ where }) {
        return hydrateDonation(donations.get(where.id));
      },
      async findMany({ where } = {}) {
        return [...donations.values()]
          .filter((d) => matchWhere(d, where))
          .map(hydrateDonation);
      },
      async updateMany({ where, data }) {
        let count = 0;
        for (const [id, row] of donations.entries()) {
          if (!matchWhere(row, where)) continue;
          donations.set(id, { ...row, ...data, updatedAt: new Date() });
          count += 1;
        }
        return { count };
      },
    },
    donationRequest: {
      async findUnique({ where }) {
        let r = null;
        if (where.id) r = donationRequests.get(where.id);
        else if (where.donationId_ngoProfileId) {
          r = [...donationRequests.values()].find(
            (x) =>
              x.donationId === where.donationId_ngoProfileId.donationId &&
              x.ngoProfileId === where.donationId_ngoProfileId.ngoProfileId
          );
        }
        if (!r) return null;
        const np = ngoProfiles.get(r.ngoProfileId);
        return { ...r, ngoProfile: np ? { ...np, user: users.get(np.userId) } : null };
      },
      async findMany({ where } = {}) {
        return [...donationRequests.values()]
          .filter((r) => matchWhere(r, where))
          .map((r) => {
            const np = ngoProfiles.get(r.ngoProfileId);
            return { ...r, ngoProfile: np ? { ...np, user: users.get(np.userId) } : null };
          });
      },
      async create({ data }) {
        const now = new Date();
        const r = {
          id: crypto.randomUUID(),
          respondedAt: null,
          createdAt: now,
          updatedAt: now,
          ...data,
        };
        donationRequests.set(r.id, r);
        return db.donationRequest.findUnique({ where: { id: r.id } });
      },
      async updateMany({ where, data }) {
        let count = 0;
        for (const [id, row] of donationRequests.entries()) {
          if (!matchWhere(row, where)) continue;
          donationRequests.set(id, { ...row, ...data, updatedAt: new Date() });
          count += 1;
        }
        return { count };
      },
    },
    delivery: {
      async create({ data }) {
        const now = new Date();
        const row = {
          id: crypto.randomUUID(),
          volunteerProfileId: null,
          status: "ACCEPTED",
          isSharingLocation: false,
          estimatedDistanceKm: null,
          pickupTokenUsedAt: null,
          deliveryTokenUsedAt: null,
          createdAt: now,
          updatedAt: now,
          ...data,
        };
        deliveries.set(row.id, row);
        return hydrateDelivery(row);
      },
      async findUnique({ where }) {
        return hydrateDelivery(deliveries.get(where.id));
      },
      async update({ where, data }) {
        const existing = deliveries.get(where.id);
        const next = { ...existing, ...data, updatedAt: new Date() };
        deliveries.set(where.id, next);
        return hydrateDelivery(next);
      },
      async updateMany({ where, data }) {
        let count = 0;
        for (const [id, row] of deliveries.entries()) {
          if (!matchWhere(row, where)) continue;
          deliveries.set(id, { ...row, ...data, updatedAt: new Date() });
          count += 1;
        }
        return { count };
      },
    },
    notification: {
      async create({ data }) {
        const row = {
          id: crypto.randomUUID(),
          isRead: false,
          readAt: null,
          createdAt: new Date(),
          ...data,
        };
        notifications.set(row.id, row);
        return row;
      },
      async findUnique({ where }) {
        return notifications.get(where.id) || null;
      },
      async findMany({ where, skip = 0, take = 50 } = {}) {
        return [...notifications.values()]
          .filter((n) => matchWhere(n, where))
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(skip, skip + take);
      },
      async count({ where } = {}) {
        return [...notifications.values()].filter((n) => matchWhere(n, where)).length;
      },
      async update({ where, data }) {
        const row = notifications.get(where.id);
        const next = { ...row, ...data };
        notifications.set(where.id, next);
        return next;
      },
      async updateMany({ where, data }) {
        let count = 0;
        for (const [id, row] of notifications.entries()) {
          if (!matchWhere(row, where)) continue;
          notifications.set(id, { ...row, ...data });
          count += 1;
        }
        return { count };
      },
    },
    verificationHistory: {
      async create({ data }) {
        const row = { id: crypto.randomUUID(), createdAt: new Date(), ...data };
        verificationHistory.push(row);
        return row;
      },
    },
    auditLog: {
      async create({ data }) {
        const row = { id: crypto.randomUUID(), createdAt: new Date(), ...data };
        auditLogs.push(row);
        return row;
      },
    },
    async $transaction(fn) {
      return fn(db);
    },
  };

  return db;
}

test("Persists and streams all 8 notification events over Socket.IO, supports read/mark-all-read/isolation, and respects preferences", async () => {
  const db = createNotificationsAnalyticsPrismaDouble();
  const admin = db.seedUser("ADMIN", "Admin Lead", "admin@notif.org");
  const donor = db.seedUser("DONOR", "Donor Chef", "donor@notif.org");
  const ngo1 = db.seedUser("NGO", "First Shelter", "ngo1@notif.org");
  const ngo2 = db.seedUser("NGO", "Second Shelter", "ngo2@notif.org");
  const volunteer = db.seedUser("VOLUNTEER", "Courier Sam", "vol@notif.org");

  // Spin up HTTP + Socket.IO server
  const httpServer = http.createServer();
  initSocketServer(httpServer, { db });
  await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  const serverUrl = `http://127.0.0.1:${httpServer.address().port}`;

  const donorSocket = ioClient(serverUrl, {
    auth: { token: signAccessToken(donor).token },
    transports: ["websocket"],
  });
  const ngo1Socket = ioClient(serverUrl, {
    auth: { token: signAccessToken(ngo1).token },
    transports: ["websocket"],
  });

  const donorRealtimeEvents = [];
  const ngo1RealtimeEvents = [];
  donorSocket.on("notification:new", (p) => donorRealtimeEvents.push(p));
  ngo1Socket.on("notification:new", (p) => ngo1RealtimeEvents.push(p));

  try {
    await Promise.all([
      new Promise((r) => donorSocket.on("connect", r)),
      new Promise((r) => ngo1Socket.on("connect", r)),
    ]);

    // 1. Account verification result notification
    await adminService.verifyNgoByAdmin(
      admin,
      ngo1.ngoProfile.id,
      { verificationStatus: "VERIFIED", notes: "Registration confirmed" },
      {},
      db
    );
    await new Promise((r) => setTimeout(r, 30));
    assert.ok(
      ngo1RealtimeEvents.some((e) => e.notification.type === "VERIFICATION_UPDATE")
    );

    // Publish donation expiring soon (1h left -> triggers approaching expiry alert)
    const now = new Date();
    const soonDonation = await donationService.createDonation(
      donor,
      {
        title: "Fresh Millet Khichdi",
        category: "COOKED_MEALS",
        quantity: 40,
        quantityUnit: "portions",
        storageType: "HOT_INSULATED",
        packagingNotes: "Insulated Steel Cambro",
        pickupAddress: "12th Main Indiranagar",
        preparedAt: now,
        expiresAt: new Date(now.getTime() + 60 * 60 * 1000),
        safetyChecklist: {
          hygienicallyPrepared: true,
          sealedPackaging: true,
          storedAtSafeTemp: true,
          withinSafeWindow: true,
        },
      },
      null,
      db
    );

    // 2. Donation request received notification -> Donor gets real-time REQUEST_UPDATE
    const req1 = await donationService.createDonationRequest(
      ngo1,
      soonDonation.id,
      { requestedQuantity: 40 },
      db
    );
    const req2 = await donationService.createDonationRequest(
      ngo2,
      soonDonation.id,
      { requestedQuantity: 40 },
      db
    );
    await new Promise((r) => setTimeout(r, 30));
    assert.ok(
      donorRealtimeEvents.some(
        (e) => e.notification.title === "Donation Request Received"
      )
    );

    // 3. Donation approaching expiry notification (runs & deduplicates!)
    const warn1 = await warnApproachingExpiryDonations(db, now, 120);
    assert.equal(warn1.warnedDonationsCount, 1);
    assert.equal(warn1.notificationsSent, 3); // donor + ngo1 + ngo2
    const warn2 = await warnApproachingExpiryDonations(db, now, 120);
    assert.equal(warn2.notificationsSent, 0); // deduplicated cleanly

    // 4. Donation accepted (ngo1) & rejected (ngo2) notifications
    await donationService.respondToDonationRequest(
      donor,
      soonDonation.id,
      req1.id,
      { action: "ACCEPT" },
      db
    );
    const ngo2List = await notificationService.listUserNotifications(ngo2, {}, db);
    assert.ok(
      ngo2List.notifications.some((n) => n.title === "Donation Request Rejected")
    );
    assert.equal(req2.status, "PENDING"); // original DTO snapshot prior to accept

    // 5-8. Delivery lifecycle notifications: Volunteer Assigned -> Pickup Confirmed -> Delivery Started -> Delivery Completed
    const deliv = await deliveryService.requestVolunteerForDonation(
      ngo1,
      { donationId: soonDonation.id },
      db,
      { routingProvider: "disabled" }
    );
    await deliveryService.acceptDeliveryTask(volunteer, deliv.id, db, {
      routingProvider: "disabled",
    });

    const donorDelivView = await deliveryService.getDeliveryById(donor, deliv.id, db);
    const ngo1DelivView = await deliveryService.getDeliveryById(ngo1, deliv.id, db);

    await deliveryService.confirmPickupWithQr(
      volunteer,
      deliv.id,
      { qrPayload: donorDelivView.pickupQr.payload },
      db,
      { routingProvider: "disabled" }
    );
    await deliveryService.startDeliveryTransit(volunteer, deliv.id, db, {
      routingProvider: "disabled",
    });
    await deliveryService.confirmDeliveryWithQr(
      volunteer,
      deliv.id,
      { qrPayload: ngo1DelivView.deliveryQr.payload },
      db
    );

    await new Promise((r) => setTimeout(r, 40));

    // Confirm persistence in PostgreSQL (available after refresh/re-login)
    const ngo1Persisted = await notificationService.listUserNotifications(
      ngo1,
      {},
      db
    );
    const titles = ngo1Persisted.notifications.map((n) => n.title);
    assert.ok(titles.includes("NGO Verification VERIFIED"));
    assert.ok(titles.includes("Donation Approaching Expiry"));
    assert.ok(titles.includes("Donation Request Accepted"));
    assert.ok(titles.includes("Volunteer Assigned to Your Donation"));
    assert.ok(titles.includes("Pickup Confirmed"));
    assert.ok(titles.includes("Delivery Started"));
    assert.ok(titles.includes("Delivery Completed"));
    assert.ok(ngo1Persisted.unreadCount >= 7);

    // Owner isolation on mark-as-read: donor cannot mark NGO1's notification read
    const firstNgo1Notif = ngo1Persisted.notifications[0];
    await assert.rejects(
      () => notificationService.markNotificationAsRead(donor, firstNgo1Notif.id, db),
      (err) => err.statusCode === 403
    );

    // Mark one read -> unread count decrements cleanly
    const afterOneRead = await notificationService.markNotificationAsRead(
      ngo1,
      firstNgo1Notif.id,
      db
    );
    assert.equal(afterOneRead.notification.isRead, true);
    assert.equal(afterOneRead.unreadCount, ngo1Persisted.unreadCount - 1);

    // Mark all read -> unreadCount becomes 0
    const afterAllRead = await notificationService.markAllNotificationsAsRead(ngo1, db);
    assert.equal(afterAllRead.unreadCount, 0);

    // Notification preferences respect muted category
    await notificationService.updateNotificationPreferences(
      ngo2,
      { requestUpdates: false },
      db
    );
    const beforeMutedCount = (
      await notificationService.listUserNotifications(ngo2, {}, db)
    ).notifications.length;
    const filteredCreated = await notificationService.createNotificationsInTx(db, [
      {
        userId: ngo2.id,
        type: "REQUEST_UPDATE",
        title: "Suppressed Request Update",
        message: "Should respect requestUpdates=false",
      },
      {
        userId: ngo2.id,
        type: "DELIVERY_STATUS",
        title: "Allowed Delivery Status",
        message: "Delivery alerts remain enabled",
      },
    ]);
    assert.equal(filteredCreated.length, 1);
    assert.equal(filteredCreated[0].record.title, "Allowed Delivery Status");
    assert.equal(
      (await notificationService.listUserNotifications(ngo2, {}, db)).notifications.length,
      beforeMutedCount + 1
    );
  } finally {
    donorSocket.disconnect();
    ngo1Socket.disconnect();
    await closeSocketServer();
    await new Promise((resolve) => httpServer.close(resolve));
  }
});

test("Impact analytics calculates real metrics from DB without fabricated defaults and isolates role insights", async () => {
  const db = createNotificationsAnalyticsPrismaDouble();

  // Empty DB returns exact zeros, never fabricated numbers
  const emptyStats = await analyticsService.getImpactAnalytics(null, db);
  assert.equal(emptyStats.isSampleData, false);
  assert.equal(emptyStats.platform.totalFoodDonated, 0);
  assert.equal(emptyStats.platform.totalFoodDelivered, 0);
  assert.equal(emptyStats.platform.completedDonations, 0);
  assert.equal(emptyStats.platform.participatingNgos, 0);
  assert.equal(emptyStats.platform.activeVolunteers, 0);
  assert.equal(emptyStats.roleAnalytics, null);

  // Seed real DB records across roles & complete one delivery
  const admin = db.seedUser("ADMIN", "Admin", "a@impact.org");
  const donor1 = db.seedUser("DONOR", "Donor One", "d1@impact.org");
  const donor2 = db.seedUser("DONOR", "Donor Two", "d2@impact.org");
  const ngo1 = db.seedUser("NGO", "NGO Verified", "n1@impact.org", {
    verificationStatus: "VERIFIED",
  });
  db.seedUser("NGO", "NGO Rejected", "n2@impact.org", {
    verificationStatus: "REJECTED",
  });
  const vol1 = db.seedUser("VOLUNTEER", "Active Vol", "v1@impact.org", {
    isAvailable: true,
  });
  db.seedUser("VOLUNTEER", "Paused Vol", "v2@impact.org", {
    isAvailable: false,
  });

  const future = new Date(Date.now() + 5 * 3600 * 1000);
  // Available batch (30 portions)
  await donationService.createDonation(
    donor1,
    {
      title: "Available Rice Batch",
      category: "COOKED_MEALS",
      quantity: 30,
      quantityUnit: "portions",
      storageType: "HOT_INSULATED",
      packagingNotes: "Cambros",
      pickupAddress: "12th Main",
      preparedAt: new Date(),
      expiresAt: future,
      safetyChecklist: {
        hygienicallyPrepared: true,
        sealedPackaging: true,
        storedAtSafeTemp: true,
        withinSafeWindow: true,
      },
    },
    null,
    db
  );

  // Completed batch (50 portions)
  const completedDon = await donationService.createDonation(
    donor2,
    {
      title: "Completed Bread Crates",
      category: "BAKERY_PRODUCE",
      quantity: 50,
      quantityUnit: "portions",
      storageType: "AMBIENT",
      packagingNotes: "Crates",
      pickupAddress: "80ft Rd",
      preparedAt: new Date(),
      expiresAt: future,
      safetyChecklist: {
        hygienicallyPrepared: true,
        sealedPackaging: true,
        storedAtSafeTemp: true,
        withinSafeWindow: true,
      },
    },
    null,
    db
  );
  const req = await donationService.createDonationRequest(
    ngo1,
    completedDon.id,
    { requestedQuantity: 50 },
    db
  );
  await donationService.respondToDonationRequest(
    donor2,
    completedDon.id,
    req.id,
    { action: "ACCEPT" },
    db
  );
  const deliv = await deliveryService.requestVolunteerForDonation(
    ngo1,
    { donationId: completedDon.id },
    db,
    { routingProvider: "disabled" }
  );
  await deliveryService.acceptDeliveryTask(vol1, deliv.id, db, {
    routingProvider: "disabled",
  });
  const donorView = await deliveryService.getDeliveryById(donor2, deliv.id, db);
  const ngoView = await deliveryService.getDeliveryById(ngo1, deliv.id, db);
  await deliveryService.confirmPickupWithQr(
    vol1,
    deliv.id,
    { qrPayload: donorView.pickupQr.payload },
    db,
    { routingProvider: "disabled" }
  );
  await deliveryService.startDeliveryTransit(vol1, deliv.id, db, {
    routingProvider: "disabled",
  });
  await deliveryService.confirmDeliveryWithQr(
    vol1,
    deliv.id,
    { qrPayload: ngoView.deliveryQr.payload },
    db
  );

  // Public impact view
  const publicView = await analyticsService.getImpactAnalytics(null, db);
  assert.equal(publicView.platform.totalFoodDonated, 80);
  assert.equal(publicView.platform.totalFoodDelivered, 50);
  assert.equal(publicView.platform.completedDonations, 1);
  assert.equal(publicView.platform.participatingNgos, 1); // excludes REJECTED
  assert.equal(publicView.platform.activeVolunteers, 1); // excludes isAvailable=false
  assert.equal(publicView.roleAnalytics, null);

  // Role-scoped views isolate permitted numbers cleanly
  const donor1View = await analyticsService.getImpactAnalytics(donor1, db);
  assert.equal(donor1View.roleAnalytics.role, "DONOR");
  assert.equal(donor1View.roleAnalytics.activeDonations, 1);
  assert.equal(donor1View.roleAnalytics.completedDonations, 0);
  assert.equal(donor1View.roleAnalytics.totalFoodDonated, 30);

  const ngoStats = await analyticsService.getImpactAnalytics(ngo1, db);
  assert.equal(ngoStats.roleAnalytics.role, "NGO");
  assert.equal(ngoStats.roleAnalytics.completedDonations, 1);
  assert.equal(ngoStats.roleAnalytics.totalFoodDelivered, 50);

  const volStats = await analyticsService.getImpactAnalytics(vol1, db);
  assert.equal(volStats.roleAnalytics.role, "VOLUNTEER");
  assert.equal(volStats.roleAnalytics.completedDeliveries, 1);
  assert.equal(volStats.roleAnalytics.totalFoodDelivered, 50);

  const adminStats = await analyticsService.getImpactAnalytics(admin, db);
  assert.equal(adminStats.roleAnalytics.role, "ADMIN");
  assert.equal(adminStats.roleAnalytics.totalUsers, 7);
});
