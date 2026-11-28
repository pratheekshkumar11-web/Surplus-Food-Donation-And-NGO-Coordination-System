import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import test from "node:test";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET =
  process.env.JWT_SECRET || "test-only-ephemeral-jwt-signing-key-32chars";

const { default: express } = await import("express");
const { default: app } = await import("../src/app.js");
const {
  authorizeRoles,
  createAuthenticateMiddleware,
} = await import("../src/middleware/auth.middleware.js");
const { errorHandler } = await import("../src/middleware/error.middleware.js");
const adminController = await import("../src/controllers/admin.controller.js");
const adminService = await import("../src/services/admin.service.js");
const donationService = await import("../src/services/donation.service.js");
const { signAccessToken } = await import("../src/utils/jwt.js");
const { registerSchema } = await import("../src/validators/auth.validator.js");
const { updateProfileSchema } = await import("../src/validators/user.validator.js");

function createAdminTestPrismaDouble() {
  const users = new Map();
  const donorProfiles = new Map();
  const ngoProfiles = new Map();
  const volunteerProfiles = new Map();
  const donations = new Map();
  const donationRequests = new Map();
  const deliveries = new Map();
  const verificationHistory = [];
  const donationReports = new Map();
  const auditLogs = [];
  const notifications = [];

  function matchWhere(row, where = {}) {
    for (const [k, v] of Object.entries(where)) {
      if (v === undefined) continue;
      if (v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date)) {
        if (v.in && !v.in.includes(row[k])) return false;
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

  function hydrateReport(r) {
    if (!r) return null;
    const don = donations.get(r.donationId);
    const dp = don ? donorProfiles.get(don.donorProfileId) : null;
    const reporter = users.get(r.reporterUserId);
    const reviewer = r.reviewedByUserId ? users.get(r.reviewedByUserId) : null;
    return {
      ...r,
      donation: don ? { ...don, donorProfile: dp } : null,
      reporter: reporter ? { id: reporter.id, fullName: reporter.fullName, role: reporter.role } : null,
      reviewedBy: reviewer ? { id: reviewer.id, fullName: reviewer.fullName, role: reviewer.role } : null,
    };
  }

  const db = {
    notifications,
    auditLogs,
    verificationHistory,
    seedUser(role, fullName, email, profileOverrides = {}) {
      const id = crypto.randomUUID();
      const now = new Date();
      const user = {
        id,
        fullName,
        email,
        passwordHash: "$2b$10$hiddenhashshouldneverappear",
        phone: "9876543210",
        role,
        accountStatus: "ACTIVE",
        isActive: true,
        tokenVersion: 0,
        lastLoginAt: now,
        createdAt: now,
        updatedAt: now,
      };
      users.set(id, user);

      if (role === "DONOR") {
        const dp = {
          id: crypto.randomUUID(),
          userId: id,
          organizationName: profileOverrides.organizationName || `${fullName} Kitchen`,
          donorType: "Restaurant",
          address: "100 Main St",
          city: "Bengaluru",
          fssaiOrLicenseId: profileOverrides.fssaiOrLicenseId || "FSSAI-112233",
          verificationStatus: profileOverrides.verificationStatus || "PENDING",
          verifiedAt: null,
          verificationNotes: null,
          createdAt: now,
          updatedAt: now,
        };
        donorProfiles.set(dp.id, dp);
      } else if (role === "NGO") {
        const np = {
          id: crypto.randomUUID(),
          userId: id,
          organizationName: profileOverrides.organizationName || `${fullName} NGO`,
          contactPerson: fullName,
          registrationNumber: profileOverrides.registrationNumber || "NGO-REG-88",
          verificationStatus: profileOverrides.verificationStatus || "PENDING",
          verifiedAt: null,
          verificationNotes: null,
          dailyMealCapacity: 120,
          hasColdStorage: true,
          address: "200 Relief Rd",
          serviceArea: "Central Zone",
          createdAt: now,
          updatedAt: now,
        };
        ngoProfiles.set(np.id, np);
      } else if (role === "VOLUNTEER") {
        const vp = {
          id: crypto.randomUUID(),
          userId: id,
          vehicleType: "Scooter",
          address: "Private Home Street 42",
          serviceArea: "Central Zone",
          isAvailable: true,
          currentLatitude: 12.9711,
          currentLongitude: 77.6411,
          createdAt: now,
          updatedAt: now,
        };
        volunteerProfiles.set(vp.id, vp);
      }
      return hydrateUser(user);
    },
    seedDonation(donorUser, overrides = {}) {
      const now = new Date();
      const don = {
        id: crypto.randomUUID(),
        donorProfileId: donorUser.donorProfile.id,
        title: overrides.title || "Cooked Vegetable Biryani",
        description: "Fresh batch in hotel pans",
        category: "COOKED_MEALS",
        quantity: 45,
        quantityUnit: "portions",
        storageType: overrides.storageType || "HOT_INSULATED",
        allergens: overrides.allergens !== undefined ? overrides.allergens : "Cashews, Dairy",
        packagingNotes: "Sealed foil hotel trays",
        pickupAddress: "100 Main St",
        preparedAt: now,
        pickupWindowStart: now,
        expiresAt: overrides.expiresAt || new Date(now.getTime() + 2 * 3600 * 1000),
        safetyChecklist: overrides.safetyChecklist || {
          hygienicallyPrepared: true,
          sealedPackaging: true,
          storedAtSafeTemp: true,
          withinSafeWindow: true,
        },
        status: overrides.status || "AVAILABLE",
        cancelledAt: null,
        expiredAt: null,
        createdAt: now,
        updatedAt: now,
      };
      donations.set(don.id, don);
      return don;
    },
    seedDelivery(donation, ngoUser, volunteerUser, status = "IN_TRANSIT") {
      const reqId = crypto.randomUUID();
      donationRequests.set(reqId, {
        id: reqId,
        donationId: donation.id,
        ngoProfileId: ngoUser.ngoProfile.id,
        requestedQuantity: donation.quantity,
        status: "APPROVED",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      const deliv = {
        id: crypto.randomUUID(),
        donationId: donation.id,
        donationRequestId: reqId,
        volunteerProfileId: volunteerUser?.volunteerProfile?.id ?? null,
        status,
        volunteerRequestedAt: new Date(),
        isSharingLocation: true,
        volunteerLatitude: 12.9755,
        volunteerLongitude: 77.6412,
        pickupTokenHash: "secret-pickup-hash",
        pickupTokenCiphertext: "secret-pickup-cipher",
        deliveryTokenHash: "secret-delivery-hash",
        deliveryTokenCiphertext: "secret-delivery-cipher",
        estimatedDistanceKm: 3.4,
        estimatedArrivalAt: new Date(Date.now() + 900 * 1000),
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      deliveries.set(deliv.id, deliv);
      return deliv;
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
        if (!u) return null;
        const next = {
          ...u,
          ...data,
          tokenVersion:
            typeof data.tokenVersion === "object" && data.tokenVersion.increment
              ? u.tokenVersion + data.tokenVersion.increment
              : data.tokenVersion ?? u.tokenVersion,
          updatedAt: new Date(),
        };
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
        if (!np) return null;
        return { ...np, user: hydrateUser(users.get(np.userId)) };
      },
      async findMany({ where } = {}) {
        return [...ngoProfiles.values()]
          .filter((n) => matchWhere(n, where))
          .map((n) => ({
            ...n,
            user: users.get(n.userId),
            verificationHistory: verificationHistory
              .filter((h) => h.ngoProfileId === n.id)
              .map((h) => ({ ...h, reviewedBy: users.get(h.reviewedByUserId) })),
          }));
      },
      async update({ where, data }) {
        const np = ngoProfiles.get(where.id);
        const next = { ...np, ...data, updatedAt: new Date() };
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
        if (!dp) return null;
        return { ...dp, user: hydrateUser(users.get(dp.userId)) };
      },
      async findMany({ where } = {}) {
        return [...donorProfiles.values()]
          .filter((d) => matchWhere(d, where))
          .map((d) => ({
            ...d,
            user: users.get(d.userId),
            verificationHistory: verificationHistory
              .filter((h) => h.donorProfileId === d.id)
              .map((h) => ({ ...h, reviewedBy: users.get(h.reviewedByUserId) })),
          }));
      },
      async update({ where, data }) {
        const dp = donorProfiles.get(where.id);
        const next = { ...dp, ...data, updatedAt: new Date() };
        donorProfiles.set(where.id, next);
        return { ...next, user: hydrateUser(users.get(next.userId)) };
      },
    },
    donation: {
      async count({ where } = {}) {
        return [...donations.values()].filter((d) => matchWhere(d, where)).length;
      },
      async findUnique({ where }) {
        const d = donations.get(where.id);
        if (!d) return null;
        const dp = donorProfiles.get(d.donorProfileId);
        const deliv = [...deliveries.values()].find((dv) => dv.donationId === d.id) || null;
        return { ...d, donorProfile: dp, delivery: deliv };
      },
      async findMany({ where } = {}) {
        return [...donations.values()]
          .filter((d) => matchWhere(d, where))
          .map((d) => ({
            ...d,
            donorProfile: donorProfiles.get(d.donorProfileId),
            delivery: [...deliveries.values()].find((dv) => dv.donationId === d.id) || null,
            reports: [...donationReports.values()].filter(
              (r) => r.donationId === d.id && ["OPEN", "UNDER_REVIEW"].includes(r.status)
            ),
          }));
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
      async count({ where } = {}) {
        return [...deliveries.values()].filter((d) => matchWhere(d, where)).length;
      },
      async findMany({ where } = {}) {
        return [...deliveries.values()]
          .filter((d) => matchWhere(d, where))
          .map((d) => {
            const don = donations.get(d.donationId);
            const dp = don ? donorProfiles.get(don.donorProfileId) : null;
            const req = donationRequests.get(d.donationRequestId);
            const np = req ? ngoProfiles.get(req.ngoProfileId) : null;
            const vp = d.volunteerProfileId ? volunteerProfiles.get(d.volunteerProfileId) : null;
            const vu = vp ? users.get(vp.userId) : null;
            return {
              ...d,
              donation: don ? { ...don, donorProfile: dp } : null,
              donationRequest: req ? { ...req, ngoProfile: np } : null,
              volunteerProfile: vp ? { ...vp, user: vu } : null,
            };
          });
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
    verificationHistory: {
      async create({ data }) {
        const entry = {
          id: crypto.randomUUID(),
          createdAt: new Date(),
          ...data,
        };
        verificationHistory.push(entry);
        return entry;
      },
      async findMany({ where } = {}) {
        return verificationHistory
          .filter((h) => matchWhere(h, where))
          .sort((a, b) => b.createdAt - a.createdAt)
          .map((h) => ({
            ...h,
            ngoProfile: h.ngoProfileId ? ngoProfiles.get(h.ngoProfileId) : null,
            donorProfile: h.donorProfileId ? donorProfiles.get(h.donorProfileId) : null,
            reviewedBy: users.get(h.reviewedByUserId) || null,
          }));
      },
    },
    donationReport: {
      async count({ where } = {}) {
        return [...donationReports.values()].filter((r) => matchWhere(r, where)).length;
      },
      async findFirst({ where } = {}) {
        const hit = [...donationReports.values()].find((r) => matchWhere(r, where));
        return hydrateReport(hit);
      },
      async findUnique({ where }) {
        return hydrateReport(donationReports.get(where.id));
      },
      async findMany({ where } = {}) {
        return [...donationReports.values()]
          .filter((r) => matchWhere(r, where))
          .map(hydrateReport);
      },
      async create({ data }) {
        const now = new Date();
        const row = {
          id: crypto.randomUUID(),
          status: "OPEN",
          resolutionNotes: null,
          reviewedByUserId: null,
          reviewedAt: null,
          createdAt: now,
          updatedAt: now,
          ...data,
        };
        donationReports.set(row.id, row);
        return hydrateReport(row);
      },
      async update({ where, data }) {
        const row = donationReports.get(where.id);
        const next = { ...row, ...data, updatedAt: new Date() };
        donationReports.set(where.id, next);
        return hydrateReport(next);
      },
    },
    auditLog: {
      async create({ data }) {
        const row = {
          id: crypto.randomUUID(),
          createdAt: new Date(),
          ...data,
        };
        auditLogs.push(row);
        return row;
      },
      async findMany({ where } = {}) {
        return auditLogs
          .filter((l) => matchWhere(l, where))
          .sort((a, b) => b.createdAt - a.createdAt)
          .map((l) => ({
            ...l,
            actor: users.get(l.actorUserId) || null,
          }));
      },
    },
    notification: {
      async create({ data }) {
        notifications.push(data);
        return data;
      },
    },
    async $transaction(fn) {
      return fn(db);
    },
  };

  return db;
}

test("Only ADMIN accounts can access admin routes and endpoints prevent unauthorized verification edits", async () => {
  const db = createAdminTestPrismaDouble();
  const ngoUser = db.seedUser("NGO", "Ngo Lead", "ngo@admin-test.org");
  const donorUser = db.seedUser("DONOR", "Donor Lead", "donor@admin-test.org");

  // Need revokedToken lookup when authenticate runs
  db.revokedToken = {
    async findUnique() {
      return null;
    },
  };

  // Service-level authorization enforcement
  await assert.rejects(
    () =>
      adminService.verifyNgoByAdmin(
        ngoUser,
        ngoUser.ngoProfile.id,
        { verificationStatus: "VERIFIED", notes: "Self approval attempt" },
        {},
        db
      ),
    (err) => err.statusCode === 403
  );
  await assert.rejects(
    () =>
      adminService.verifyDonorByAdmin(
        donorUser,
        donorUser.donorProfile.id,
        { verificationStatus: "VERIFIED", notes: "Self approval attempt" },
        {},
        db
      ),
    (err) => err.statusCode === 403
  );
  await assert.rejects(
    () => adminService.getAdminDashboardMetrics(donorUser, db),
    (err) => err.statusCode === 403
  );

  // Self-profile update schema strictly blocks modifying verificationStatus
  const strictProfileAttempt = updateProfileSchema.safeParse({
    ngoProfile: { verificationStatus: "VERIFIED" },
  });
  assert.equal(strictProfileAttempt.success, false);

  // Registration schema does not allow bypassing PENDING verification
  const parsedNgoReg = registerSchema.parse({
    role: "NGO",
    organizationName: "Honest NGO",
    contactPerson: "Coordinator",
    email: "honest-ngo@example.org",
    phone: "9999900011",
    password: "Password123!",
    address: "100ft Rd",
    serviceArea: "Indiranagar",
    verificationStatus: "VERIFIED",
  });
  assert.equal("verificationStatus" in parsedNgoReg, false);

  // HTTP-level check across admin routes: unauthenticated -> 401
  const srv = http.createServer(app);
  await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${srv.address().port}`;
  try {
    const routes = [
      ["GET", "/api/v1/admin/dashboard"],
      ["GET", "/api/v1/admin/users"],
      ["GET", "/api/v1/admin/verifications"],
      ["GET", "/api/v1/admin/verifications/history"],
      ["PATCH", `/api/v1/admin/ngos/${ngoUser.ngoProfile.id}/verification`],
      ["PATCH", `/api/v1/admin/donors/${donorUser.donorProfile.id}/verification`],
      ["GET", "/api/v1/admin/reports"],
      ["GET", "/api/v1/admin/audit-logs"],
    ];
    for (const [method, endpoint] of routes) {
      const res = await fetch(`${baseUrl}${endpoint}`, { method });
      assert.equal(res.status, 401);
    }

    // Verify HTTP RBAC explicitly returns 403 Forbidden for authenticated non-ADMIN roles
    const ngoToken = signAccessToken(ngoUser).token;
    const volUser = db.seedUser("VOLUNTEER", "Vol User", "vol@admin-test.org");
    const volToken = signAccessToken(volUser).token;
    const rbacTestApp = express();
    rbacTestApp.use(
      "/admin",
      createAuthenticateMiddleware(db),
      authorizeRoles("ADMIN"),
      adminController.getDashboardMetrics
    );
    rbacTestApp.use(errorHandler);
    const rbacSrv = http.createServer(rbacTestApp);
    await new Promise((resolve) => rbacSrv.listen(0, "127.0.0.1", resolve));
    try {
      const rbacBase = `http://127.0.0.1:${rbacSrv.address().port}`;
      for (const token of [ngoToken, volToken]) {
        const res = await fetch(`${rbacBase}/admin`, {
          headers: { authorization: `Bearer ${token}` },
        });
        assert.equal(res.status, 403);
      }
    } finally {
      await new Promise((resolve) => rbacSrv.close(resolve));
    }
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }
});

test("Admin verifies NGO & Donor with history/notes, handles metrics pagination/filtering, reviews reports, and omits private PII", async () => {
  const db = createAdminTestPrismaDouble();
  const admin = db.seedUser("ADMIN", "Admin Chief", "chief@admin.org");
  const donor1 = db.seedUser("DONOR", "Green Kitchen", "gk@donor.org");
  const donor2 = db.seedUser("DONOR", "Sunset Bakery", "sb@donor.org");
  const ngo1 = db.seedUser("NGO", "Hope Pantry", "hope@ngo.org");
  const ngo2 = db.seedUser("NGO", "Care Shelter", "care@ngo.org");
  const vol1 = db.seedUser("VOLUNTEER", "Karthik Vol", "karthik@vol.org");

  const dAvail = db.seedDonation(donor1, { title: "Hot Curry Trays" });
  const dDeliv = db.seedDonation(donor1, { title: "Delivered Bread", status: "DELIVERED" });
  const dExp = db.seedDonation(donor2, {
    title: "Overdue Pastry Box",
    status: "AVAILABLE",
    expiresAt: new Date(Date.now() - 3600 * 1000),
  });
  db.seedDelivery(dAvail, ngo1, vol1, "IN_TRANSIT");

  // Verify food safety warnings include explicit non-AI notice & allergen alert
  const adminDonationsBefore = await adminService.listDonationsForAdmin(
    admin,
    { page: 1, limit: 10 },
    db
  );
  // Expiry sweep ran inside listDonationsForAdmin -> dExp became EXPIRED
  const expiredRow = adminDonationsBefore.donations.find((d) => d.id === dExp.id);
  assert.equal(expiredRow.status, "EXPIRED");
  assert.ok(
    expiredRow.foodSafetyWarnings.some((w) => w.code === "NON_CERTIFICATION_NOTICE")
  );
  assert.ok(
    expiredRow.foodSafetyWarnings.some((w) => w.code === "ALLERGEN_ALERT")
  );
  assert.ok(expiredRow.safetyDisclaimer.toLowerCase().includes("neither uploaded images"));

  // Admin verifies NGO1 and rejects Donor2 with notes
  const verifiedNgo = await adminService.verifyNgoByAdmin(
    admin,
    ngo1.ngoProfile.id,
    { verificationStatus: "VERIFIED", notes: "Registration #NGO-REG-88 confirmed" },
    { ipAddress: "127.0.0.1" },
    db
  );
  assert.equal(verifiedNgo.ngoProfile.verificationStatus, "VERIFIED");
  assert.equal(verifiedNgo.ngoProfile.verificationNotes, "Registration #NGO-REG-88 confirmed");

  const rejectedDonor = await adminService.verifyDonorByAdmin(
    admin,
    donor2.donorProfile.id,
    { verificationStatus: "REJECTED", notes: "Expired food license document" },
    { ipAddress: "127.0.0.1" },
    db
  );
  assert.equal(rejectedDonor.donorProfile.verificationStatus, "REJECTED");

  // Rejected donor cannot publish new donations
  await assert.rejects(
    () =>
      donationService.createDonation(
        rejectedDonor,
        {
          title: "Attempted Batch",
          category: "BAKERY_PRODUCE",
          quantity: 10,
          quantityUnit: "kg",
          storageType: "AMBIENT",
          packagingNotes: "Crate",
          pickupAddress: "100 Main St",
          preparedAt: new Date(),
          expiresAt: new Date(Date.now() + 7200 * 1000),
          safetyChecklist: {
            hygienicallyPrepared: true,
            sealedPackaging: true,
            storedAtSafeTemp: true,
            withinSafeWindow: true,
          },
        },
        null,
        db
      ),
    (err) => err.statusCode === 403
  );

  // Verification history records both decisions accurately
  const historyRes = await adminService.listVerificationHistoryForAdmin(
    admin,
    { page: 1, limit: 10 },
    db
  );
  assert.equal(historyRes.history.length, 2);
  assert.ok(
    historyRes.history.some(
      (h) =>
        h.targetType === "DONOR" &&
        h.previousStatus === "PENDING" &&
        h.newStatus === "REJECTED" &&
        h.notes === "Expired food license document"
    )
  );
  assert.ok(
    historyRes.history.some(
      (h) =>
        h.targetType === "NGO" &&
        h.previousStatus === "PENDING" &&
        h.newStatus === "VERIFIED" &&
        h.notes === "Registration #NGO-REG-88 confirmed"
    )
  );

  // Suspend user (increments tokenVersion) & block self-suspension
  await assert.rejects(
    () =>
      adminService.updateUserStatusByAdmin(
        admin,
        admin.id,
        { accountStatus: "SUSPENDED" },
        {},
        db
      ),
    (err) => err.statusCode === 400
  );
  const suspendedNgo2 = await adminService.updateUserStatusByAdmin(
    admin,
    ngo2.id,
    { accountStatus: "SUSPENDED", reason: "Inactive contact" },
    {},
    db
  );
  assert.equal(suspendedNgo2.accountStatus, "SUSPENDED");
  const rawNgo2 = await db.user.findUnique({ where: { id: ngo2.id } });
  assert.equal(rawNgo2.tokenVersion, 1);

  // Privacy checks on admin user & delivery feeds
  assert.equal("passwordHash" in suspendedNgo2, false);
  assert.equal("tokenVersion" in suspendedNgo2, false);
  assert.equal("phone" in suspendedNgo2, false);
  assert.equal("email" in suspendedNgo2, false);
  assert.ok(suspendedNgo2.emailMasked.includes("**"));

  const adminUsersPage1 = await adminService.listUsersForAdmin(
    admin,
    { page: 1, limit: 2, role: "ALL" },
    db
  );
  assert.equal(adminUsersPage1.users.length, 2);
  assert.equal(adminUsersPage1.pagination.total, 6);
  assert.equal(adminUsersPage1.pagination.totalPages, 3);
  assert.equal(adminUsersPage1.pagination.hasNextPage, true);

  const volRow = (
    await adminService.listUsersForAdmin(admin, { role: "VOLUNTEER" }, db)
  ).users[0];
  assert.equal("address" in volRow.volunteerProfile, false);
  assert.equal("currentLatitude" in volRow.volunteerProfile, false);

  const deliveriesPage = await adminService.listDeliveriesForAdmin(
    admin,
    { page: 1, limit: 10 },
    db
  );
  assert.equal(deliveriesPage.deliveries.length, 1);
  assert.equal("volunteerLatitude" in deliveriesPage.deliveries[0], false);
  assert.equal("pickupTokenHash" in deliveriesPage.deliveries[0], false);

  // User reports donation -> Admin reviews report & cancels donation cleanly
  const report = await donationService.reportDonation(
    vol1,
    dAvail.id,
    {
      reason: "FOOD_SAFETY_CONCERN",
      details: "Container seal appeared broken upon arrival check.",
    },
    db
  );
  assert.equal(report.status, "OPEN");

  // Dashboard counts match exact expectations
  const metrics = await adminService.getAdminDashboardMetrics(admin, db);
  assert.equal(metrics.totalUsers, 6);
  assert.equal(metrics.totalDonors, 2);
  assert.equal(metrics.totalNgos, 2);
  assert.equal(metrics.totalVolunteers, 1);
  assert.equal(metrics.availableDonations, 1); // dAvail
  assert.equal(metrics.completedDonations, 1); // dDeliv
  assert.equal(metrics.cancelledAndExpiredDonations, 1); // dExp
  assert.equal(metrics.activeDeliveries, 1);
  assert.equal(metrics.pendingVerificationRequests, 2); // ngo2 + donor1 remain PENDING
  assert.equal(metrics.openReportedDonations, 1);

  // Admin resolves report and cancels unsafe donation
  const reviewed = await adminService.reviewReportByAdmin(
    admin,
    report.id,
    {
      status: "RESOLVED_VALID",
      resolutionNotes: "Confirmed broken seal; listing withdrawn safely.",
      cancelDonation: true,
    },
    {},
    db
  );
  assert.equal(reviewed.status, "RESOLVED_VALID");
  assert.equal(reviewed.donation.status, "CANCELLED");

  // Verify Audit Logs captured every admin action chronologically
  const auditPage = await adminService.listAuditLogsForAdmin(
    admin,
    { page: 1, limit: 10 },
    db
  );
  const actions = auditPage.auditLogs.map((l) => l.action);
  assert.ok(actions.includes("NGO_VERIFICATION_UPDATED"));
  assert.ok(actions.includes("DONOR_VERIFICATION_UPDATED"));
  assert.ok(actions.includes("USER_ACCOUNT_STATUS_UPDATED"));
  assert.ok(actions.includes("DONATION_REPORT_RESOLVED_AND_CANCELLED"));
});
