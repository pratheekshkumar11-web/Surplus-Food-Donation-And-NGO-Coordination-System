import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import test from "node:test";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET =
  process.env.JWT_SECRET || "test-only-ephemeral-jwt-signing-key-32chars";

const { expireOverdueDonations } = await import("../src/jobs/expiry.job.js");
const {
  deleteDonationImageFile,
  detectImageFormat,
} = await import("../src/middleware/upload.middleware.js");
const donationService = await import("../src/services/donation.service.js");
const {
  browseDonationsQuerySchema,
  createDonationSchema,
  updateDonationSchema,
} = await import("../src/validators/donation.validator.js");
const { signAccessToken } = await import("../src/utils/jwt.js");

const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

const VALID_CHECKLIST = {
  hygienicallyPrepared: true,
  sealedPackaging: true,
  storedAtSafeTemp: true,
  withinSafeWindow: true,
};

function createDonationTestPrismaDouble() {
  const users = new Map();
  const donorProfiles = new Map();
  const ngoProfiles = new Map();
  const donations = new Map();
  const requests = new Map();
  const notifications = [];

  function matchContains(haystack, needle) {
    if (typeof haystack !== "string") return false;
    return haystack.toLowerCase().includes(String(needle).toLowerCase());
  }

  function matchWhere(row, where) {
    if (!where) return true;
    for (const [key, val] of Object.entries(where)) {
      if (key === "OR") {
        if (!val.some((clause) => matchWhere(row, clause))) return false;
        continue;
      }
      if (key === "AND") {
        if (!val.every((clause) => matchWhere(row, clause))) return false;
        continue;
      }
      if (key === "donorProfile" && val?.city?.contains) {
        const dp = donorProfiles.get(row.donorProfileId);
        if (!matchContains(dp?.city, val.city.contains)) return false;
        continue;
      }
      if (val && typeof val === "object" && !Array.isArray(val) && !(val instanceof Date)) {
        const fieldVal = row[key];
        if (val.in && !val.in.includes(fieldVal)) return false;
        if (val.not !== undefined && fieldVal === val.not) return false;
        if (val.gt !== undefined && !(fieldVal > val.gt)) return false;
        if (val.gte !== undefined && !(fieldVal >= val.gte)) return false;
        if (val.lte !== undefined && !(fieldVal <= val.lte)) return false;
        if (val.contains !== undefined && !matchContains(fieldVal, val.contains))
          return false;
        continue;
      }
      if (row[key] !== val) return false;
    }
    return true;
  }

  function hydrateDonation(row) {
    if (!row) return null;
    const dp = donorProfiles.get(row.donorProfileId);
    const dpUser = dp ? users.get(dp.userId) : null;
    const reqs = [...requests.values()]
      .filter((r) => r.donationId === row.id)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((r) => {
        const ngo = ngoProfiles.get(r.ngoProfileId);
        const ngoUser = ngo ? users.get(ngo.userId) : null;
        return {
          ...r,
          ngoProfile: ngo ? { ...ngo, user: ngoUser } : null,
        };
      });

    return {
      ...row,
      donorProfile: dp ? { ...dp, user: dpUser } : null,
      requests: reqs,
    };
  }

  function hydrateRequest(r) {
    const ngo = ngoProfiles.get(r.ngoProfileId);
    const ngoUser = ngo ? users.get(ngo.userId) : null;
    const don = donations.get(r.donationId);
    const dp = don ? donorProfiles.get(don.donorProfileId) : null;
    const dpUser = dp ? users.get(dp.userId) : null;
    return {
      ...r,
      ngoProfile: ngo ? { ...ngo, user: ngoUser } : null,
      donation: don
        ? { ...don, donorProfile: dp ? { ...dp, user: dpUser } : null }
        : null,
    };
  }

  const db = {
    notifications,
    seedDonor(name, email, orgName, city = "Bengaluru") {
      const userId = crypto.randomUUID();
      const donorProfileId = crypto.randomUUID();
      const user = { id: userId, fullName: name, email, phone: "9999900001", role: "DONOR" };
      const dp = {
        id: donorProfileId,
        userId,
        organizationName: orgName,
        donorType: "Restaurant",
        address: "12th Main, Indiranagar",
        neighborhood: "Indiranagar",
        city,
      };
      users.set(userId, user);
      donorProfiles.set(donorProfileId, dp);
      return { ...user, donorProfile: dp };
    },
    seedNgo(name, email, orgName, verificationStatus = "VERIFIED") {
      const userId = crypto.randomUUID();
      const ngoProfileId = crypto.randomUUID();
      const user = { id: userId, fullName: name, email, phone: "9999900002", role: "NGO" };
      const np = {
        id: ngoProfileId,
        userId,
        organizationName: orgName,
        contactPerson: name,
        verificationStatus,
        serviceArea: "East Bengaluru",
        address: "100ft Road",
      };
      users.set(userId, user);
      ngoProfiles.set(ngoProfileId, np);
      return { ...user, ngoProfile: np };
    },
    donation: {
      async create({ data }) {
        const now = new Date();
        const id = crypto.randomUUID();
        const row = {
          id,
          ...data,
          cancelledAt: null,
          expiredAt: null,
          createdAt: now,
          updatedAt: now,
        };
        donations.set(id, row);
        return hydrateDonation(row);
      },
      async findMany({ where } = {}) {
        return [...donations.values()]
          .filter((row) => matchWhere(row, where))
          .sort((a, b) => a.expiresAt - b.expiresAt)
          .map(hydrateDonation);
      },
      async findUnique({ where }) {
        const row = donations.get(where.id);
        return hydrateDonation(row);
      },
      async updateMany({ where, data }) {
        let count = 0;
        for (const [id, row] of donations.entries()) {
          if (matchWhere(row, where)) {
            donations.set(id, { ...row, ...data, updatedAt: new Date() });
            count += 1;
          }
        }
        return { count };
      },
      setDirectStatus(id, status) {
        const row = donations.get(id);
        donations.set(id, { ...row, status });
      },
    },
    donationRequest: {
      async findUnique({ where }) {
        if (where.id) {
          const r = requests.get(where.id);
          return r ? hydrateRequest(r) : null;
        }
        if (where.donationId_ngoProfileId) {
          const found = [...requests.values()].find(
            (r) =>
              r.donationId === where.donationId_ngoProfileId.donationId &&
              r.ngoProfileId === where.donationId_ngoProfileId.ngoProfileId
          );
          return found ? hydrateRequest(found) : null;
        }
        return null;
      },
      async findMany({ where } = {}) {
        return [...requests.values()]
          .filter((r) => matchWhere(r, where))
          .map(hydrateRequest);
      },
      async count({ where } = {}) {
        return [...requests.values()].filter((r) => matchWhere(r, where)).length;
      },
      async create({ data }) {
        const now = new Date();
        const id = crypto.randomUUID();
        const row = {
          id,
          ...data,
          respondedAt: null,
          createdAt: now,
          updatedAt: now,
        };
        requests.set(id, row);
        return hydrateRequest(row);
      },
      async updateMany({ where, data }) {
        let count = 0;
        for (const [id, row] of requests.entries()) {
          if (matchWhere(row, where)) {
            requests.set(id, { ...row, ...data, updatedAt: new Date() });
            count += 1;
          }
        }
        return { count };
      },
    },
    notification: {
      async create({ data }) {
        notifications.push(data);
        return data;
      },
      async createMany({ data }) {
        notifications.push(...data);
        return { count: data.length };
      },
    },
    async $transaction(fn) {
      return fn(db);
    },
  };

  return db;
}

test("Validates quantities, deadlines, safety checklist, and image magic bytes", () => {
  const now = Date.now();

  assert.equal(
    createDonationSchema.safeParse({
      title: "Rice Trays",
      category: "COOKED_MEALS",
      quantity: 0,
      quantityUnit: "portions",
      storageType: "HOT_INSULATED",
      packagingNotes: "Sealed foil pans",
      pickupAddress: "12th Main, Indiranagar",
      preparedAt: new Date(now - 3600_000).toISOString(),
      expiresAt: new Date(now + 7200_000).toISOString(),
      safetyChecklist: VALID_CHECKLIST,
    }).success,
    false
  );

  assert.equal(
    createDonationSchema.safeParse({
      title: "Rice Trays",
      category: "COOKED_MEALS",
      quantity: 20,
      quantityUnit: "portions",
      storageType: "HOT_INSULATED",
      packagingNotes: "Sealed foil pans",
      pickupAddress: "12th Main, Indiranagar",
      preparedAt: new Date(now - 7200_000).toISOString(),
      expiresAt: new Date(now - 1000).toISOString(),
      safetyChecklist: VALID_CHECKLIST,
    }).success,
    false
  );

  assert.equal(
    createDonationSchema.safeParse({
      title: "Rice Trays",
      category: "COOKED_MEALS",
      quantity: 20,
      quantityUnit: "portions",
      storageType: "HOT_INSULATED",
      packagingNotes: "Sealed foil pans",
      pickupAddress: "12th Main, Indiranagar",
      preparedAt: new Date(now).toISOString(),
      expiresAt: new Date(now + 7200_000).toISOString(),
      safetyChecklist: {
        ...VALID_CHECKLIST,
        storedAtSafeTemp: false,
      },
    }).success,
    false
  );

  assert.deepEqual(detectImageFormat(VALID_PNG_BYTES), {
    ext: ".png",
    mimeType: "image/png",
  });
  assert.equal(
    detectImageFormat(Buffer.from("<script>alert(1)</script>")),
    null
  );
});

test("Complete donor-to-NGO workflow: create, edit, filter, request, accept once, reject, cancel, and immutability", async () => {
  const db = createDonationTestPrismaDouble();
  const donorA = db.seedDonor("Donor A", "da@example.org", "Greenleaf Kitchen");
  const donorB = db.seedDonor("Donor B", "db@example.org", "Bistro Two");
  const ngo1 = db.seedNgo("NGO 1", "ngo1@example.org", "Hope Shelter");
  const ngo2 = db.seedNgo("NGO 2", "ngo2@example.org", "Asha Pantry");

  const now = Date.now();
  const urgentPayload = createDonationSchema.parse({
    title: "Cooked Millet & Dal Bowls",
    description: "Freshly cooked lunch surplus",
    category: "COOKED_MEALS",
    quantity: 50,
    quantityUnit: "portions",
    storageType: "HOT_INSULATED",
    dietaryTags: ["Vegetarian"],
    allergens: "None",
    packagingNotes: "5 sealed steel containers",
    pickupAddress: "12th Main, Indiranagar",
    neighborhood: "Indiranagar",
    latitude: 12.9784,
    longitude: 77.6408,
    preparedAt: new Date(now - 1800_000).toISOString(),
    expiresAt: new Date(now + 2 * 3600_000).toISOString(),
    safetyChecklist: VALID_CHECKLIST,
  });

  const created = await donationService.createDonation(
    donorA,
    urgentPayload,
    {
      ext: ".png",
      mimeType: "image/png",
      originalName: "meals.png",
      buffer: VALID_PNG_BYTES,
    },
    db
  );
  assert.equal(created.status, "AVAILABLE");
  assert.ok(created.imageUrl.startsWith("/uploads/donations/"));
  assert.match(created.safetyDisclaimer, /do not verify food safety/i);
  await deleteDonationImageFile(created.imageUrl);

  // Donor B cannot edit Donor A's donation
  await assert.rejects(
    () =>
      donationService.updateDonation(
        donorB,
        created.id,
        updateDonationSchema.parse({ quantity: 40 }),
        null,
        db
      ),
    (err) => err.statusCode === 403
  );

  // Donor A edits eligible AVAILABLE donation
  const edited = await donationService.updateDonation(
    donorA,
    created.id,
    updateDonationSchema.parse({ quantity: 60 }),
    null,
    db
  );
  assert.equal(edited.quantity, 60);

  // NGO filters by category, minQuantity, location, and urgency
  const urgentMatches = await donationService.listAvailableDonations(
    browseDonationsQuerySchema.parse({
      category: "COOKED_MEALS",
      minQuantity: 50,
      location: "Indiranagar",
      urgency: "URGENT",
    }),
    db
  );
  assert.equal(urgentMatches.length, 1);
  assert.equal(urgentMatches[0].id, created.id);

  const highMinMatches = await donationService.listAvailableDonations(
    browseDonationsQuerySchema.parse({ minQuantity: 100 }),
    db
  );
  assert.equal(highMinMatches.length, 0);

  // NGO-1 and NGO-2 submit requests
  const req1 = await donationService.createDonationRequest(
    ngo1,
    created.id,
    { requestedQuantity: 40, notes: "Can pick up in 30 mins" },
    db
  );
  assert.equal(req1.status, "PENDING");

  // Duplicate request by NGO-1 is blocked
  await assert.rejects(
    () =>
      donationService.createDonationRequest(
        ngo1,
        created.id,
        { requestedQuantity: 20 },
        db
      ),
    (err) => err.statusCode === 409
  );

  const req2 = await donationService.createDonationRequest(
    ngo2,
    created.id,
    { requestedQuantity: 60 },
    db
  );
  assert.equal(req2.status, "PENDING");

  // Concurrent accept race condition: only ONE NGO request can win
  const results = await Promise.allSettled([
    donationService.respondToDonationRequest(
      donorA,
      created.id,
      req1.id,
      { action: "ACCEPT" },
      db
    ),
    donationService.respondToDonationRequest(
      donorA,
      created.id,
      req2.id,
      { action: "ACCEPT" },
      db
    ),
  ]);

  const fulfilled = results.filter((r) => r.status === "fulfilled");
  const rejected = results.filter((r) => r.status === "rejected");
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason.statusCode, 409);

  const acceptedDonation = fulfilled[0].value;
  assert.equal(acceptedDonation.status, "ACCEPTED");
  const approvedReqs = acceptedDonation.requests.filter(
    (r) => r.status === "APPROVED"
  );
  const declinedReqs = acceptedDonation.requests.filter(
    (r) => r.status === "REJECTED"
  );
  assert.equal(approvedReqs.length, 1);
  assert.equal(declinedReqs.length, 1);

  // Editing an ACCEPTED or DELIVERED donation is blocked
  await assert.rejects(
    () =>
      donationService.updateDonation(
        donorA,
        created.id,
        updateDonationSchema.parse({ title: "Edited Too Late" }),
        null,
        db
      ),
    (err) => err.statusCode === 409
  );

  db.donation.setDirectStatus(created.id, "DELIVERED");
  await assert.rejects(
    () => donationService.cancelDonation(donorA, created.id, db),
    (err) => err.statusCode === 409
  );

  // Separate donation: reject resets REQUESTED -> AVAILABLE, and cancel transitions -> CANCELLED
  const d2 = await donationService.createDonation(
    donorA,
    createDonationSchema.parse({
      title: "Sourdough Bread Crates",
      category: "BAKERY_PRODUCE",
      quantity: 30,
      quantityUnit: "boxes",
      storageType: "AMBIENT",
      packagingNotes: "Kraft sacks",
      pickupAddress: "80ft Road, Koramangala",
      preparedAt: new Date(now).toISOString(),
      expiresAt: new Date(now + 6 * 3600_000).toISOString(),
      safetyChecklist: VALID_CHECKLIST,
    }),
    null,
    db
  );
  const d2Req = await donationService.createDonationRequest(
    ngo1,
    d2.id,
    { requestedQuantity: 30 },
    db
  );
  const afterReject = await donationService.respondToDonationRequest(
    donorA,
    d2.id,
    d2Req.id,
    { action: "REJECT" },
    db
  );
  assert.equal(afterReject.status, "AVAILABLE");

  const afterCancel = await donationService.cancelDonation(donorA, d2.id, db);
  assert.equal(afterCancel.status, "CANCELLED");

  const donorHistory = await donationService.listDonorDonations(
    donorA,
    { status: "ALL" },
    db
  );
  assert.equal(donorHistory.length, 2);

  const ngo1History = await donationService.listNgoRequests(ngo1, db);
  assert.equal(ngo1History.length, 2);
});

test("Expiry scheduler automatically marks overdue donations EXPIRED and cancels pending requests", async () => {
  const db = createDonationTestPrismaDouble();
  const donor = db.seedDonor("Donor E", "de@example.org", "Night Kitchen");
  const ngo = db.seedNgo("NGO E", "ne@example.org", "Night Shelter");

  const now = Date.now();
  const created = await donationService.createDonation(
    donor,
    createDonationSchema.parse({
      title: "Evening Rice Batch",
      category: "COOKED_MEALS",
      quantity: 25,
      quantityUnit: "portions",
      storageType: "HOT_INSULATED",
      packagingNotes: "Sealed trays",
      pickupAddress: "MG Road",
      preparedAt: new Date(now - 3600_000).toISOString(),
      expiresAt: new Date(now + 60_000).toISOString(),
      safetyChecklist: VALID_CHECKLIST,
    }),
    null,
    db
  );

  await donationService.createDonationRequest(
    ngo,
    created.id,
    { requestedQuantity: 25 },
    db
  );

  // Advance clock beyond expiresAt
  const futureTime = new Date(now + 120_000);
  const sweepResult = await expireOverdueDonations(db, futureTime);
  assert.equal(sweepResult.expiredCount, 1);
  assert.equal(sweepResult.cancelledRequestsCount, 1);

  const expiredDonation = await db.donation.findUnique({
    where: { id: created.id },
  });
  assert.equal(expiredDonation.status, "EXPIRED");
  assert.equal(expiredDonation.requests[0].status, "CANCELLED");
});

test("Upload middleware rejects spoofed image content cleanly over HTTP", async () => {
  // Verify multer + detectImageFormat middleware rejects fake JPEG over multipart HTTP
  const { handleOptionalDonationImageUpload } = await import(
    "../src/middleware/upload.middleware.js"
  );
  const { errorHandler } = await import("../src/middleware/error.middleware.js");
  const express = (await import("express")).default;

  const testApp = express();
  testApp.post("/upload-test", handleOptionalDonationImageUpload, (_req, res) => {
    res.status(200).json({ ok: true });
  });
  testApp.use(errorHandler);

  const server = http.createServer(testApp);
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();

    const fd = new FormData();
    fd.append(
      "image",
      new Blob(["not-a-real-jpeg"], { type: "image/jpeg" }),
      "spoofed.jpg"
    );

    const res = await fetch(`http://127.0.0.1:${port}/upload-test`, {
      method: "POST",
      body: fd,
    });
    const body = await res.json();
    assert.equal(res.status, 400);
    assert.equal(body.error.code, "INVALID_IMAGE_CONTENT");
  } finally {
    server.close();
  }
});
