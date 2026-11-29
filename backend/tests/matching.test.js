import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET =
  process.env.JWT_SECRET || "test-only-ephemeral-jwt-signing-key-32chars";

const {
  DEFAULT_MATCHING_WEIGHTS,
  normalizeWeights,
} = await import("../src/config/matching.config.js");
const matchingService = await import("../src/services/matching.service.js");
const donationService = await import("../src/services/donation.service.js");
const userService = await import("../src/services/user.service.js");

function createMatchingTestPrismaDouble() {
  const users = new Map();
  const donorProfiles = new Map();
  const ngoProfiles = new Map();
  const donations = new Map();
  const donationRequests = new Map();
  const matchRecommendations = new Map();
  const notifications = [];

  function hydrateNgo(ngo) {
    if (!ngo) return null;
    const u = users.get(ngo.userId);
    const reqs = [...donationRequests.values()]
      .filter((r) => r.ngoProfileId === ngo.id)
      .map((r) => ({ ...r, donation: donations.get(r.donationId) || null }));
    return { ...ngo, user: u, donationRequests: reqs };
  }

  function hydrateDonation(d) {
    if (!d) return null;
    const dp = donorProfiles.get(d.donorProfileId);
    const dpUser = dp ? users.get(dp.userId) : null;
    const reqs = [...donationRequests.values()]
      .filter((r) => r.donationId === d.id)
      .map((r) => ({ ...r, ngoProfile: hydrateNgo(ngoProfiles.get(r.ngoProfileId)) }));
    return {
      ...d,
      donorProfile: dp ? { ...dp, user: dpUser } : null,
      requests: reqs,
    };
  }

  function hydrateRec(rec) {
    return {
      ...rec,
      ngoProfile: hydrateNgo(ngoProfiles.get(rec.ngoProfileId)),
      donation: hydrateDonation(donations.get(rec.donationId)),
    };
  }

  const db = {
    notifications,
    seedDonor(fullName, email, orgName, coords = {}) {
      const userId = crypto.randomUUID();
      const donorProfileId = crypto.randomUUID();
      const user = {
        id: userId,
        fullName,
        email,
        phone: "9999900001",
        role: "DONOR",
        accountStatus: "ACTIVE",
        isActive: true,
      };
      const dp = {
        id: donorProfileId,
        userId,
        organizationName: orgName,
        donorType: "Kitchen",
        address: "12th Main, Indiranagar",
        neighborhood: "Indiranagar",
        city: "Bengaluru",
        latitude: coords.latitude ?? null,
        longitude: coords.longitude ?? null,
      };
      users.set(userId, user);
      donorProfiles.set(donorProfileId, dp);
      return { ...user, donorProfile: dp };
    },
    seedNgo(fullName, email, overrides = {}) {
      const userId = crypto.randomUUID();
      const ngoProfileId = crypto.randomUUID();
      const user = {
        id: userId,
        fullName,
        email,
        phone: "9999900002",
        role: "NGO",
        accountStatus: overrides.accountStatus || "ACTIVE",
        isActive: overrides.isActive ?? true,
      };
      const np = {
        id: ngoProfileId,
        userId,
        organizationName: overrides.organizationName || "Sample NGO",
        contactPerson: fullName,
        verificationStatus: overrides.verificationStatus || "VERIFIED",
        verifiedAt: overrides.verificationStatus === "VERIFIED" ? new Date() : null,
        dailyMealCapacity: overrides.dailyMealCapacity ?? 100,
        hasColdStorage: overrides.hasColdStorage ?? true,
        preferredCategories: overrides.preferredCategories ?? [],
        currentFoodRequirement: overrides.currentFoodRequirement ?? null,
        requiredQuantity: overrides.requiredQuantity ?? null,
        address: overrides.address || "Indiranagar 100ft Rd",
        serviceArea: overrides.serviceArea || "Indiranagar",
        neighborhood: overrides.neighborhood ?? "Indiranagar",
        city: overrides.city ?? "Bengaluru",
        latitude: overrides.latitude ?? null,
        longitude: overrides.longitude ?? null,
      };
      users.set(userId, user);
      ngoProfiles.set(ngoProfileId, np);
      return { ...user, ngoProfile: np };
    },
    user: {
      async findUnique({ where }) {
        const u = users.get(where.id);
        if (!u) return null;
        const dp = [...donorProfiles.values()].find((p) => p.userId === u.id) || null;
        const np = [...ngoProfiles.values()].find((p) => p.userId === u.id) || null;
        return { ...u, donorProfile: dp, ngoProfile: np };
      },
      async update({ where, data }) {
        const u = users.get(where.id);
        const next = { ...u };
        if (data.fullName !== undefined) next.fullName = data.fullName;
        if (data.phone !== undefined) next.phone = data.phone;
        users.set(where.id, next);
        if (data.ngoProfile?.update) {
          const np = [...ngoProfiles.values()].find((p) => p.userId === where.id);
          if (np) ngoProfiles.set(np.id, { ...np, ...data.ngoProfile.update });
        }
        return db.user.findUnique({ where });
      },
    },
    nGOProfile: {
      async findUnique({ where }) {
        return hydrateNgo(ngoProfiles.get(where.id));
      },
      async findMany({ where } = {}) {
        return [...ngoProfiles.values()]
          .map(hydrateNgo)
          .filter((n) => {
            if (where?.verificationStatus?.not && n.verificationStatus === where.verificationStatus.not)
              return false;
            if (where?.user?.isActive !== undefined && n.user.isActive !== where.user.isActive)
              return false;
            if (where?.user?.accountStatus && n.user.accountStatus !== where.user.accountStatus)
              return false;
            return true;
          });
      },
      async update({ where, data }) {
        const existing = ngoProfiles.get(where.id);
        const updated = { ...existing, ...data };
        ngoProfiles.set(where.id, updated);
        return { ...updated, user: users.get(updated.userId) };
      },
    },
    donation: {
      async create({ data }) {
        const id = crypto.randomUUID();
        const row = {
          id,
          ...data,
          cancelledAt: null,
          expiredAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        donations.set(id, row);
        return hydrateDonation(row);
      },
      async findUnique({ where }) {
        return hydrateDonation(donations.get(where.id));
      },
      async findMany({ where } = {}) {
        return [...donations.values()]
          .filter((d) => {
            if (where?.status?.in && !where.status.in.includes(d.status)) return false;
            if (where?.expiresAt?.gt && !(d.expiresAt > where.expiresAt.gt)) return false;
            if (where?.donorProfileId && d.donorProfileId !== where.donorProfileId) return false;
            return true;
          })
          .map(hydrateDonation);
      },
      async updateMany({ where, data }) {
        let count = 0;
        for (const [id, d] of donations.entries()) {
          if (where.id && d.id !== where.id) continue;
          if (where.donorProfileId && d.donorProfileId !== where.donorProfileId) continue;
          if (where.status?.in && !where.status.in.includes(d.status)) continue;
          if (where.expiresAt?.gt && !(d.expiresAt > where.expiresAt.gt)) continue;
          donations.set(id, { ...d, ...data, updatedAt: new Date() });
          count += 1;
        }
        return { count };
      },
    },
    donationRequest: {
      async findUnique({ where }) {
        if (where.id) {
          const row = donationRequests.get(where.id);
          return row ? { ...row, ngoProfile: hydrateNgo(ngoProfiles.get(row.ngoProfileId)) } : null;
        }
        if (where.donationId_ngoProfileId) {
          const found = [...donationRequests.values()].find(
            (r) =>
              r.donationId === where.donationId_ngoProfileId.donationId &&
              r.ngoProfileId === where.donationId_ngoProfileId.ngoProfileId
          );
          return found ? { ...found, ngoProfile: hydrateNgo(ngoProfiles.get(found.ngoProfileId)) } : null;
        }
        return null;
      },
      async findMany({ where } = {}) {
        return [...donationRequests.values()].filter((r) => {
          if (where?.ngoProfileId && r.ngoProfileId !== where.ngoProfileId) return false;
          if (where?.donationId && r.donationId !== where.donationId) return false;
          if (where?.status && r.status !== where.status) return false;
          return true;
        });
      },
      async create({ data }) {
        const id = crypto.randomUUID();
        const row = { id, ...data, respondedAt: null, createdAt: new Date(), updatedAt: new Date() };
        donationRequests.set(id, row);
        return {
          ...row,
          ngoProfile: hydrateNgo(ngoProfiles.get(row.ngoProfileId)),
          donation: hydrateDonation(donations.get(row.donationId)),
        };
      },
      async updateMany({ where, data }) {
        let count = 0;
        for (const [id, r] of donationRequests.entries()) {
          if (where.id?.not && r.id === where.id.not) continue;
          if (where.id && typeof where.id === "string" && r.id !== where.id) continue;
          if (where.donationId && r.donationId !== where.donationId) continue;
          if (where.status && r.status !== where.status) continue;
          donationRequests.set(id, { ...r, ...data, updatedAt: new Date() });
          count += 1;
        }
        return { count };
      },
    },
    matchRecommendation: {
      async upsert({ where, update, create }) {
        const key = `${where.donationId_ngoProfileId.donationId}:${where.donationId_ngoProfileId.ngoProfileId}`;
        const existing = matchRecommendations.get(key);
        const now = new Date();
        const next = existing
          ? { ...existing, ...update, updatedAt: now }
          : { id: crypto.randomUUID(), ...create, createdAt: now, updatedAt: now };
        matchRecommendations.set(key, next);
        return hydrateRec(next);
      },
      async findMany({ where } = {}) {
        return [...matchRecommendations.values()]
          .map(hydrateRec)
          .filter((r) => {
            if (where?.donationId && r.donationId !== where.donationId) return false;
            if (where?.ngoProfileId && r.ngoProfileId !== where.ngoProfileId) return false;
            if (where?.donorStatus?.not && r.donorStatus === where.donorStatus.not) return false;
            if (where?.ngoStatus?.not && r.ngoStatus === where.ngoStatus.not) return false;
            if (where?.score?.gte !== undefined && r.score < where.score.gte) return false;
            if (where?.urgencyLevel && r.urgencyLevel !== where.urgencyLevel) return false;
            if (where?.ngoProfile?.verificationStatus && r.ngoProfile?.verificationStatus !== where.ngoProfile.verificationStatus)
              return false;
            if (where?.donation?.category && r.donation?.category !== where.donation.category)
              return false;
            return true;
          })
          .sort((a, b) => b.score - a.score);
      },
      async findUnique({ where }) {
        const found = [...matchRecommendations.values()].find((r) => r.id === where.id);
        return found ? hydrateRec(found) : null;
      },
      async update({ where, data }) {
        for (const [key, r] of matchRecommendations.entries()) {
          if (r.id === where.id) {
            const next = { ...r, ...data, updatedAt: new Date() };
            matchRecommendations.set(key, next);
            return hydrateRec(next);
          }
        }
        return null;
      },
      async deleteMany({ where } = {}) {
        let count = 0;
        for (const [key, r] of matchRecommendations.entries()) {
          if (where?.donationId && r.donationId !== where.donationId) continue;
          if (where?.ngoProfileId && r.ngoProfileId !== where.ngoProfileId) continue;
          matchRecommendations.delete(key);
          count += 1;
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

test("Configurable heuristic weights normalize cleanly to 1.0", () => {
  assert.deepEqual(normalizeWeights(DEFAULT_MATCHING_WEIGHTS), {
    distance: 0.3,
    category: 0.2,
    quantity: 0.2,
    urgency: 0.15,
    capacity: 0.15,
  });

  const custom = normalizeWeights({
    distance: 6,
    category: 2,
    quantity: 2,
    urgency: 0,
    capacity: 0,
  });
  assert.equal(custom.distance, 0.6);
  assert.equal(custom.category, 0.2);
  assert.equal(custom.quantity, 0.2);
});

test("Transparent scoring ranks NGOs, handles missing coordinates, and excludes rejected/inactive NGOs", () => {
  const now = new Date(); // wall-clock so expiresAt stays in the future
  const donation = {
    id: "don-sample",
    status: "AVAILABLE",
    category: "COOKED_MEALS",
    quantity: 60,
    quantityUnit: "portions",
    storageType: "HOT_INSULATED",
    pickupAddress: "12th Main Road, Indiranagar",
    neighborhood: "Indiranagar",
    latitude: 12.9784,
    longitude: 77.6408,
    expiresAt: new Date(now.getTime() + 90 * 60 * 1000), // 1.5h -> URGENT urgency
    donorProfile: { neighborhood: "Indiranagar", city: "Bengaluru" },
  };

  const ngo1 = {
    id: "ngo-1",
    organizationName: "Hope Kitchen Shelter",
    verificationStatus: "VERIFIED",
    dailyMealCapacity: 120,
    hasColdStorage: true,
    preferredCategories: ["COOKED_MEALS", "BAKERY_PRODUCE"],
    currentFoodRequirement: "Cooked lunch meals",
    requiredQuantity: 60,
    serviceArea: "Indiranagar & Domlur",
    neighborhood: "Indiranagar",
    city: "Bengaluru",
    latitude: 12.9716,
    longitude: 77.6412, // ~0.76 km away
    user: { isActive: true, accountStatus: "ACTIVE" },
  };

  const ngo2MissingCoords = {
    id: "ngo-2",
    organizationName: "Eastside Community Pantry",
    verificationStatus: "PENDING",
    dailyMealCapacity: 100,
    hasColdStorage: false,
    preferredCategories: ["COOKED_MEALS"],
    requiredQuantity: 30,
    serviceArea: "Indiranagar East",
    neighborhood: "Indiranagar",
    city: "Bengaluru",
    latitude: null,
    longitude: null, // missing coordinates
    user: { isActive: true, accountStatus: "ACTIVE" },
  };

  const ngo3FarMismatch = {
    id: "ngo-3",
    organizationName: "West Zone Dry Ration Trust",
    verificationStatus: "VERIFIED",
    dailyMealCapacity: 50,
    hasColdStorage: false,
    preferredCategories: ["PACKAGED_STAPLES"],
    requiredQuantity: 100,
    serviceArea: "Yelahanka North",
    neighborhood: "Yelahanka",
    city: "Bengaluru",
    latitude: 13.1007,
    longitude: 77.5963, // ~14.4 km away
    user: { isActive: true, accountStatus: "ACTIVE" },
  };

  const rejectedNgo = {
    ...ngo1,
    id: "ngo-rejected",
    verificationStatus: "REJECTED",
  };

  const s1 = matchingService.scoreDonationNgoMatch(donation, ngo1, {
    now,
    committedTodayQty: 20, // 100 remaining >= 60
  });
  const s2 = matchingService.scoreDonationNgoMatch(donation, ngo2MissingCoords, {
    now,
    committedTodayQty: 0,
  });
  const s3 = matchingService.scoreDonationNgoMatch(donation, ngo3FarMismatch, {
    now,
    committedTodayQty: 40, // only 10 remaining < 60
  });
  const sRejected = matchingService.scoreDonationNgoMatch(donation, rejectedNgo, {
    now,
  });

  assert.equal(s1.eligible, true);
  assert.equal(s2.eligible, true);
  assert.equal(s3.eligible, true);
  assert.equal(sRejected.eligible, false);

  assert.ok(s1.score > s2.score, `Expected verified nearby NGO (${s1.score}) > pending missing-coords NGO (${s2.score})`);
  assert.ok(s2.score > s3.score, `Expected matching-area NGO (${s2.score}) > far mismatched NGO (${s3.score})`);

  assert.equal(s2.coordinatesAvailable, false);
  assert.equal(s2.distanceKm, null);
  assert.ok(s2.reasons.some((r) => /Coordinates missing/i.test(r)));
  assert.equal(s1.urgencyLevel, "URGENT");
});

test("Recommendations filter, ignore/restore, do not auto-accept, and recalculate when donation or NGO data changes", async () => {
  const db = createMatchingTestPrismaDouble();
  const donor = db.seedDonor("Donor A", "da@example.org", "Greenleaf", {
    latitude: 12.9784,
    longitude: 77.6408,
  });
  const ngoA = db.seedNgo("NGO A", "na@example.org", {
    organizationName: "Hope Shelter",
    verificationStatus: "VERIFIED",
    preferredCategories: ["COOKED_MEALS"],
    dailyMealCapacity: 150,
    requiredQuantity: 50,
    serviceArea: "Indiranagar",
    latitude: 12.975,
    longitude: 77.64,
  });
  const ngoB = db.seedNgo("NGO B", "nb@example.org", {
    organizationName: "Distant Pantry",
    verificationStatus: "PENDING",
    preferredCategories: ["PACKAGED_STAPLES"],
    dailyMealCapacity: 40,
    requiredQuantity: 10,
    serviceArea: "Whitefield",
    latitude: 12.9698,
    longitude: 77.75,
  });

  const donation = await donationService.createDonation(
    donor,
    {
      title: "Hot Vegetable Rice Trays",
      category: "COOKED_MEALS",
      quantity: 50,
      quantityUnit: "portions",
      storageType: "HOT_INSULATED",
      dietaryTags: ["Vegetarian"],
      packagingNotes: "Sealed pans",
      pickupAddress: "12th Main, Indiranagar",
      neighborhood: "Indiranagar",
      latitude: 12.9784,
      longitude: 77.6408,
      preparedAt: new Date(Date.now() - 1800_000),
      expiresAt: new Date(Date.now() + 2 * 3600_000),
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

  // Donor gets ranked NGO recommendations (ngoA > ngoB)
  const donorRecs = await matchingService.getRecommendationsForDonation(
    donor,
    donation.id,
    {},
    db
  );
  assert.equal(donorRecs.length, 2);
  assert.equal(donorRecs[0].ngoProfileId, ngoA.ngoProfile.id);

  // Filter verifiedOnly=true hides PENDING ngoB
  const verifiedOnly = await matchingService.getRecommendationsForDonation(
    donor,
    donation.id,
    { verifiedOnly: true },
    db
  );
  assert.equal(verifiedOnly.length, 1);
  assert.equal(verifiedOnly[0].ngoProfileId, ngoA.ngoProfile.id);

  // NGO B ignores recommendation -> hidden by default, shown when includeIgnored=true, and restored cleanly
  const ngoBRecs = await matchingService.getRecommendationsForNgo(ngoB, {}, db);
  assert.equal(ngoBRecs.length, 1);
  await matchingService.updateRecommendationStatus(
    ngoB,
    ngoBRecs[0].id,
    "IGNORED",
    db
  );
  const ngoBAfterIgnore = await matchingService.getRecommendationsForNgo(ngoB, {}, db);
  assert.equal(ngoBAfterIgnore.length, 0);
  const ngoBWithIgnored = await matchingService.getRecommendationsForNgo(
    ngoB,
    { includeIgnored: true },
    db
  );
  assert.equal(ngoBWithIgnored.length, 1);
  await matchingService.updateRecommendationStatus(
    ngoB,
    ngoBRecs[0].id,
    "SUGGESTED",
    db
  );

  // Recalculate when NGO B updates profile to match COOKED_MEALS & 50 portions -> score increases!
  const beforeScore = ngoBRecs[0].score;
  await userService.updateOwnProfile(
    ngoB,
    {
      ngoProfile: {
        preferredCategories: ["COOKED_MEALS"],
        requiredQuantity: 50,
        dailyMealCapacity: 120,
      },
    },
    db
  );
  const ngoBAfterUpdate = await matchingService.getRecommendationsForNgo(ngoB, {}, db);
  assert.ok(
    ngoBAfterUpdate[0].score > beforeScore,
    `Expected NGO B score to increase after preference update (${beforeScore} -> ${ngoBAfterUpdate[0].score})`
  );

  // Accepting recommendation as Donor WITHOUT an NGO request sends an invite notification (does NOT auto-accept donation!)
  const donorInvite = await matchingService.acceptRecommendation(
    donor,
    donorRecs[0].id,
    {},
    db
  );
  assert.equal(donorInvite.outcome, "INVITED_NGO");
  const donationCheck1 = await db.donation.findUnique({ where: { id: donation.id } });
  assert.equal(donationCheck1.status, "AVAILABLE");

  // Accepting recommendation as NGO A submits an explicit PENDING DonationRequest (does NOT auto-accept donation!)
  const ngoARecs = await matchingService.getRecommendationsForNgo(ngoA, {}, db);
  const ngoAccept = await matchingService.acceptRecommendation(
    ngoA,
    ngoARecs[0].id,
    { requestedQuantity: 50 },
    db
  );
  assert.equal(ngoAccept.outcome, "REQUEST_SUBMITTED");
  const donationCheck2 = await db.donation.findUnique({ where: { id: donation.id } });
  assert.equal(donationCheck2.status, "REQUESTED");

  // Now Donor accepting the recommendation explicitly accepts the pending request -> ACCEPTED!
  const donorAccept = await matchingService.acceptRecommendation(
    donor,
    donorRecs[0].id,
    {},
    db
  );
  assert.equal(donorAccept.outcome, "REQUEST_ACCEPTED");
  assert.equal(donorAccept.donation.status, "ACCEPTED");
});
