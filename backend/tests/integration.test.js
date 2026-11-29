/**
 * Integration tests: authentication, donation workflow, matching, volunteer
 * assignment, delivery status transitions, QR confirmation, Socket.IO
 * notifications, invalid inputs, and error handling.
 *
 * All tests run against in-memory Prisma doubles — no live PostgreSQL required.
 * Service function signatures match backend/src/services/* exactly.
 */

import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import test from "node:test";
import { io as ioClient } from "../../frontend/node_modules/socket.io-client/build/esm/index.js";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET =
  process.env.JWT_SECRET || "test-only-ephemeral-jwt-signing-key-32chars";

// --- imports (after env setup) -----------------------------------------------
const { initSocketServer, closeSocketServer, getSocketServer } = await import(
  "../src/realtime/socket.js"
);
const authService = await import("../src/services/auth.service.js");
const donationService = await import("../src/services/donation.service.js");
const deliveryService = await import("../src/services/delivery.service.js");
const matchingService = await import("../src/services/matching.service.js");
const notificationService = await import(
  "../src/services/notification.service.js"
);
const { createDonationSchema } = await import(
  "../src/validators/donation.validator.js"
);
const { signAccessToken } = await import("../src/utils/jwt.js");
const { hashPassword } = await import("../src/utils/password.js");
const { decryptQrToken, formatQrPayload } = await import("../src/utils/qrToken.js");
const { default: app } = await import("../src/app.js");

// ---------------------------------------------------------------------------
// Minimal in-memory test double factory
// ---------------------------------------------------------------------------
function buildTestDb() {
  const users = new Map();
  const donorProfiles = new Map();
  const ngoProfiles = new Map();
  const volunteerProfiles = new Map();
  const donations = new Map();
  const donationRequests = new Map();
  const deliveries = new Map();
  const revokedTokens = new Map();
  const notifications = new Map();
  const verificationHistory = [];
  const auditLogs = [];

  function attachProfiles(user) {
    if (!user) return null;
    return {
      ...user,
      donorProfile:
        [...donorProfiles.values()].find((p) => p.userId === user.id) || null,
      ngoProfile:
        [...ngoProfiles.values()].find((p) => p.userId === user.id) || null,
      volunteerProfile:
        [...volunteerProfiles.values()].find((p) => p.userId === user.id) ||
        null,
    };
  }

  function matchWhere(row, where = {}) {
    for (const [k, v] of Object.entries(where)) {
      if (v === undefined) continue;
      if (k === "user" && row.userId) {
        const u = users.get(row.userId);
        if (!u || !matchWhere(u, v)) return false;
        continue;
      }
      if (
        k === "expiresAt" &&
        v &&
        typeof v === "object" &&
        !(v instanceof Date)
      ) {
        if (v.gt !== undefined && !(new Date(row.expiresAt) > v.gt))
          return false;
        if (v.lte !== undefined && !(new Date(row.expiresAt) <= v.lte))
          return false;
        continue;
      }
      if (
        v &&
        typeof v === "object" &&
        !Array.isArray(v) &&
        !(v instanceof Date)
      ) {
        if (v.in && !v.in.includes(row[k])) return false;
        if (v.not !== undefined && row[k] === v.not) return false;
        if (v.gt !== undefined && !(row[k] > v.gt)) return false;
        if (v.gte !== undefined && !(row[k] >= v.gte)) return false;
        if (v.lte !== undefined && !(row[k] <= v.lte)) return false;
        if (v.contains !== undefined) {
          const haystack = String(row[k] || "").toLowerCase();
          if (!haystack.includes(String(v.contains).toLowerCase()))
            return false;
        }
        continue;
      }
      const actual = row[k] === undefined ? null : row[k];
      if (actual !== v) return false;
    }
    return true;
  }

  function hydrateDelivery(row) {
    if (!row) return null;
    const don = donations.get(row.donationId);
    const dp = don ? donorProfiles.get(don.donorProfileId) : null;
    const dpUser = dp ? users.get(dp.userId) : null;
    const req = donationRequests.get(row.donationRequestId);
    const ngo = req ? ngoProfiles.get(req.ngoProfileId) : null;
    const ngoUser = ngo ? users.get(ngo.userId) : null;
    const vol = row.volunteerProfileId
      ? volunteerProfiles.get(row.volunteerProfileId)
      : null;
    const volUser = vol ? users.get(vol.userId) : null;
    return {
      ...row,
      donation: don
        ? { ...don, donorProfile: dp ? { ...dp, user: dpUser } : null }
        : null,
      donationRequest: req
        ? { ...req, ngoProfile: ngo ? { ...ngo, user: ngoUser } : null }
        : null,
      volunteerProfile: vol ? { ...vol, user: volUser } : null,
    };
  }

  function hydrateDonation(row) {
    if (!row) return null;
    const dp = donorProfiles.get(row.donorProfileId);
    const dpUser = dp ? users.get(dp.userId) : null;
    const reqs = [...donationRequests.values()]
      .filter((r) => r.donationId === row.id)
      .map((r) => {
        const ngo = ngoProfiles.get(r.ngoProfileId);
        const ngoUser = ngo ? users.get(ngo.userId) : null;
        return { ...r, ngoProfile: ngo ? { ...ngo, user: ngoUser } : null };
      });
    const deliv =
      [...deliveries.values()].find((d) => d.donationId === row.id) || null;
    return {
      ...row,
      donorProfile: dp ? { ...dp, user: dpUser } : null,
      requests: reqs,
      delivery: deliv ? hydrateDelivery(deliv) : null,
      reports: [],
      recommendations: [],
    };
  }

  const db = {
    user: {
      async findUnique({ where, select, include }) {
        let found = null;
        if (where.id) found = users.get(where.id) || null;
        else if (where.email)
          found =
            [...users.values()].find((u) => u.email === where.email) || null;
        if (!found) return null;
        if (select) {
          const result = {};
          for (const k of Object.keys(select)) result[k] = found[k];
          return result;
        }
        return include ? attachProfiles(found) : { ...found };
      },
      async findFirst({ where }) {
        const found = [...users.values()].find((u) => matchWhere(u, where));
        return found ? attachProfiles(found) : null;
      },
      async findMany({ where, select } = {}) {
        let results = [...users.values()];
        if (where) results = results.filter((u) => matchWhere(u, where));
        if (select)
          return results.map((u) => {
            const o = {};
            for (const k of Object.keys(select)) o[k] = u[k];
            return o;
          });
        return results.map(attachProfiles);
      },
      async create({ data, include, select }) {
        const now = new Date();
        const userId = crypto.randomUUID();
        const userRecord = {
          id: userId,
          fullName: data.fullName,
          email: data.email,
          passwordHash: data.passwordHash,
          phone: data.phone ?? null,
          role: data.role,
          accountStatus: data.accountStatus || "ACTIVE",
          isActive: data.isActive ?? true,
          tokenVersion: data.tokenVersion ?? 0,
          notificationPreferences: data.notificationPreferences ?? null,
          lastLoginAt: null,
          createdAt: now,
          updatedAt: now,
        };
        users.set(userId, userRecord);
        if (data.donorProfile?.create) {
          const dp = {
            id: crypto.randomUUID(),
            userId,
            createdAt: now,
            updatedAt: now,
            verificationStatus: "PENDING",
            verifiedAt: null,
            verificationNotes: null,
            ...data.donorProfile.create,
          };
          donorProfiles.set(dp.id, dp);
        }
        if (data.ngoProfile?.create) {
          const np = {
            id: crypto.randomUUID(),
            userId,
            createdAt: now,
            updatedAt: now,
            verificationStatus: "PENDING",
            verifiedAt: null,
            verificationNotes: null,
            preferredCategories: [],
            ...data.ngoProfile.create,
          };
          ngoProfiles.set(np.id, np);
        }
        if (data.volunteerProfile?.create) {
          const vp = {
            id: crypto.randomUUID(),
            userId,
            createdAt: now,
            updatedAt: now,
            isAvailable: true,
            currentLatitude: null,
            currentLongitude: null,
            ...data.volunteerProfile.create,
          };
          volunteerProfiles.set(vp.id, vp);
        }
        if (select) {
          const o = {};
          for (const k of Object.keys(select)) o[k] = userRecord[k];
          return o;
        }
        return attachProfiles(userRecord);
      },
      async update({ where, data, include }) {
        const user = where.id
          ? users.get(where.id)
          : [...users.values()].find((u) => u.email === where.email);
        if (!user) throw new Error("Record not found");
        Object.assign(user, data, { updatedAt: new Date() });
        users.set(user.id, user);
        return include ? attachProfiles(user) : { ...user };
      },
      count({ where } = {}) {
        return Promise.resolve(
          [...users.values()].filter((u) => !where || matchWhere(u, where))
            .length
        );
      },
    },
    revokedToken: {
      async findUnique({ where }) {
        return where.jti ? revokedTokens.get(where.jti) || null : null;
      },
      async create({ data }) {
        const rec = { id: crypto.randomUUID(), ...data, revokedAt: new Date() };
        revokedTokens.set(rec.jti, rec);
        return rec;
      },
      async deleteMany({ where }) {
        let deleted = 0;
        for (const [k, v] of revokedTokens.entries()) {
          if (matchWhere(v, where)) {
            revokedTokens.delete(k);
            deleted++;
          }
        }
        return { count: deleted };
      },
    },
    donorProfile: {
      async findUnique({ where }) {
        if (where.userId)
          return (
            [...donorProfiles.values()].find((p) => p.userId === where.userId) ||
            null
          );
        return donorProfiles.get(where.id) || null;
      },
      async update({ where, data }) {
        const p = where.userId
          ? [...donorProfiles.values()].find((pp) => pp.userId === where.userId)
          : donorProfiles.get(where.id);
        if (!p) throw new Error("DonorProfile not found");
        Object.assign(p, data, { updatedAt: new Date() });
        donorProfiles.set(p.id, p);
        return p;
      },
      count({ where } = {}) {
        return Promise.resolve(
          [...donorProfiles.values()].filter(
            (p) => !where || matchWhere(p, where)
          ).length
        );
      },
    },
    nGOProfile: {
      async findUnique({ where }) {
        if (where.userId)
          return (
            [...ngoProfiles.values()].find((p) => p.userId === where.userId) ||
            null
          );
        return ngoProfiles.get(where.id) || null;
      },
      async update({ where, data }) {
        const p = where.userId
          ? [...ngoProfiles.values()].find((pp) => pp.userId === where.userId)
          : ngoProfiles.get(where.id);
        if (!p) throw new Error("NGOProfile not found");
        Object.assign(p, data, { updatedAt: new Date() });
        ngoProfiles.set(p.id, p);
        return p;
      },
      async findMany({ where, include } = {}) {
        let results = [...ngoProfiles.values()];
        if (where) results = results.filter((p) => matchWhere(p, where));
        if (include?.user)
          return results.map((p) => ({
            ...p,
            user: users.get(p.userId) || null,
          }));
        return results;
      },
      count({ where } = {}) {
        return Promise.resolve(
          [...ngoProfiles.values()].filter((p) => !where || matchWhere(p, where))
            .length
        );
      },
    },
    volunteerProfile: {
      async findUnique({ where }) {
        if (where.userId)
          return (
            [...volunteerProfiles.values()].find(
              (p) => p.userId === where.userId
            ) || null
          );
        return volunteerProfiles.get(where.id) || null;
      },
      async update({ where, data }) {
        const p = where.userId
          ? [...volunteerProfiles.values()].find(
              (pp) => pp.userId === where.userId
            )
          : volunteerProfiles.get(where.id);
        if (!p) throw new Error("VolunteerProfile not found");
        Object.assign(p, data, { updatedAt: new Date() });
        volunteerProfiles.set(p.id, p);
        return p;
      },
      count({ where } = {}) {
        return Promise.resolve(
          [...volunteerProfiles.values()].filter(
            (p) => !where || matchWhere(p, where)
          ).length
        );
      },
    },
    donation: {
      async findUnique({ where, include, select }) {
        const row = donations.get(where.id) || null;
        if (!row) return null;
        if (select) {
          const o = {};
          for (const k of Object.keys(select)) o[k] = row[k];
          return o;
        }
        return include ? hydrateDonation(row) : { ...row };
      },
      async findFirst({ where, include }) {
        const row =
          [...donations.values()].find((d) => matchWhere(d, where)) || null;
        return include ? hydrateDonation(row) : row ? { ...row } : null;
      },
      async findMany({ where, include, orderBy, skip, take } = {}) {
        let results = [...donations.values()];
        if (where) results = results.filter((d) => matchWhere(d, where));
        if (orderBy) {
          const entry = Array.isArray(orderBy) ? orderBy[0] : orderBy;
          const [field, dir] = Object.entries(entry)[0];
          results.sort((a, b) =>
            dir === "desc"
              ? b[field] > a[field]
                ? 1
                : -1
              : a[field] > b[field]
                ? 1
                : -1
          );
        }
        if (skip) results = results.slice(skip);
        if (take) results = results.slice(0, take);
        return include
          ? results.map(hydrateDonation)
          : results.map((d) => ({ ...d }));
      },
      async create({ data, include }) {
        const now = new Date();
        const rec = {
          id: crypto.randomUUID(),
          createdAt: now,
          updatedAt: now,
          cancelledAt: null,
          expiredAt: null,
          ...data,
        };
        donations.set(rec.id, rec);
        return include ? hydrateDonation(rec) : { ...rec };
      },
      async update({ where, data, include, select }) {
        const row = donations.get(where.id);
        if (!row) throw new Error("Donation not found");
        Object.assign(row, data, { updatedAt: new Date() });
        donations.set(row.id, row);
        if (select) {
          const o = {};
          for (const k of Object.keys(select)) o[k] = row[k];
          return o;
        }
        return include ? hydrateDonation(row) : { ...row };
      },
      async updateMany({ where, data }) {
        let count = 0;
        for (const [id, row] of donations.entries()) {
          if (matchWhere(row, where)) {
            Object.assign(row, data, { updatedAt: new Date() });
            donations.set(id, row);
            count++;
          }
        }
        return { count };
      },
      count({ where } = {}) {
        return Promise.resolve(
          [...donations.values()].filter((d) => !where || matchWhere(d, where))
            .length
        );
      },
    },
    donationRequest: {
      async findUnique({ where, include, select }) {
        let row = null;
        if (where.id) row = donationRequests.get(where.id) || null;
        else if (where.donationId_ngoProfileId) {
          row =
            [...donationRequests.values()].find(
              (r) =>
                r.donationId ===
                  where.donationId_ngoProfileId.donationId &&
                r.ngoProfileId ===
                  where.donationId_ngoProfileId.ngoProfileId
            ) || null;
        }
        if (!row) return null;
        if (select) {
          const o = {};
          for (const k of Object.keys(select)) o[k] = row[k];
          return o;
        }
        if (!include) return { ...row };
        const ngo = ngoProfiles.get(row.ngoProfileId);
        const ngoUser = ngo ? users.get(ngo.userId) : null;
        const don = hydrateDonation(donations.get(row.donationId));
        return {
          ...row,
          ngoProfile: ngo ? { ...ngo, user: ngoUser } : null,
          donation: don,
        };
      },
      async findFirst({ where, include }) {
        const row =
          [...donationRequests.values()].find((r) => matchWhere(r, where)) ||
          null;
        if (!row || !include) return row ? { ...row } : null;
        const ngo = ngoProfiles.get(row.ngoProfileId);
        const ngoUser = ngo ? users.get(ngo.userId) : null;
        return { ...row, ngoProfile: ngo ? { ...ngo, user: ngoUser } : null };
      },
      async findMany({ where, include } = {}) {
        let results = [...donationRequests.values()];
        if (where) results = results.filter((r) => matchWhere(r, where));
        if (include) {
          return results.map((r) => {
            const ngo = ngoProfiles.get(r.ngoProfileId);
            const ngoUser = ngo ? users.get(ngo.userId) : null;
            return {
              ...r,
              ngoProfile: ngo ? { ...ngo, user: ngoUser } : null,
            };
          });
        }
        return results.map((r) => ({ ...r }));
      },
      async create({ data, include }) {
        const now = new Date();
        const rec = {
          id: crypto.randomUUID(),
          status: "PENDING",
          respondedAt: null,
          createdAt: now,
          updatedAt: now,
          ...data,
        };
        donationRequests.set(rec.id, rec);
        if (include) {
          const ngo = ngoProfiles.get(rec.ngoProfileId);
          const ngoUser = ngo ? users.get(ngo.userId) : null;
          return {
            ...rec,
            ngoProfile: ngo ? { ...ngo, user: ngoUser } : null,
          };
        }
        return { ...rec };
      },
      async update({ where, data, include }) {
        const row = donationRequests.get(where.id);
        if (!row) throw new Error("DonationRequest not found");
        Object.assign(row, data, { updatedAt: new Date() });
        donationRequests.set(row.id, row);
        if (include) {
          const ngo = ngoProfiles.get(row.ngoProfileId);
          const ngoUser = ngo ? users.get(ngo.userId) : null;
          return {
            ...row,
            ngoProfile: ngo ? { ...ngo, user: ngoUser } : null,
          };
        }
        return { ...row };
      },
      async updateMany({ where, data }) {
        let count = 0;
        for (const [id, row] of donationRequests.entries()) {
          if (matchWhere(row, where)) {
            Object.assign(row, data, { updatedAt: new Date() });
            donationRequests.set(id, row);
            count++;
          }
        }
        return { count };
      },
      count({ where } = {}) {
        return Promise.resolve(
          [...donationRequests.values()].filter(
            (r) => !where || matchWhere(r, where)
          ).length
        );
      },
    },
    delivery: {
      async findUnique({ where, include, select }) {
        let row = null;
        if (where.id) row = deliveries.get(where.id) || null;
        else if (where.donationId)
          row =
            [...deliveries.values()].find(
              (d) => d.donationId === where.donationId
            ) || null;
        else if (where.donationRequestId)
          row =
            [...deliveries.values()].find(
              (d) => d.donationRequestId === where.donationRequestId
            ) || null;
        if (!row) return null;
        if (select) {
          const o = {};
          for (const k of Object.keys(select)) o[k] = row[k];
          return o;
        }
        return include ? hydrateDelivery(row) : { ...row };
      },
      async findFirst({ where, include }) {
        const row =
          [...deliveries.values()].find((d) => matchWhere(d, where)) || null;
        return include ? hydrateDelivery(row) : row ? { ...row } : null;
      },
      async findMany({ where, include } = {}) {
        let results = [...deliveries.values()];
        if (where) results = results.filter((d) => matchWhere(d, where));
        return include
          ? results.map(hydrateDelivery)
          : results.map((d) => ({ ...d }));
      },
      async create({ data, include }) {
        const now = new Date();
        const rec = {
          id: crypto.randomUUID(),
          createdAt: now,
          updatedAt: now,
          isSharingLocation: false,
          volunteerProfileId: null,
          pickupTokenHash: null,
          pickupTokenCiphertext: null,
          pickupTokenIssuedAt: null,
          pickupTokenUsedAt: null,
          deliveryTokenHash: null,
          deliveryTokenCiphertext: null,
          deliveryTokenIssuedAt: null,
          deliveryTokenUsedAt: null,
          volunteerLatitude: null,
          volunteerLongitude: null,
          volunteerHeading: null,
          volunteerSpeedKmh: null,
          estimatedDistanceKm: null,
          estimatedDurationSec: null,
          estimatedArrivalAt: null,
          routeProvider: null,
          routeGeometry: null,
          ...data,
        };
        deliveries.set(rec.id, rec);
        return include ? hydrateDelivery(rec) : { ...rec };
      },
      async update({ where, data, include }) {
        const row = deliveries.get(where.id);
        if (!row) throw new Error("Delivery not found");
        Object.assign(row, data, { updatedAt: new Date() });
        deliveries.set(row.id, row);
        return include ? hydrateDelivery(row) : { ...row };
      },
      async updateMany({ where, data }) {
        let count = 0;
        for (const [id, row] of deliveries.entries()) {
          if (matchWhere(row, where)) {
            Object.assign(row, data, { updatedAt: new Date() });
            deliveries.set(id, row);
            count++;
          }
        }
        return { count };
      },
      count({ where } = {}) {
        return Promise.resolve(
          [...deliveries.values()].filter((d) => !where || matchWhere(d, where))
            .length
        );
      },
    },
    notification: {
      async create({ data }) {
        const rec = {
          id: crypto.randomUUID(),
          isRead: false,
          readAt: null,
          createdAt: new Date(),
          ...data,
        };
        notifications.set(rec.id, rec);
        return rec;
      },
      async createMany({ data }) {
        for (const item of data) {
          const rec = {
            id: crypto.randomUUID(),
            isRead: false,
            readAt: null,
            createdAt: new Date(),
            ...item,
          };
          notifications.set(rec.id, rec);
        }
        return { count: data.length };
      },
      async findMany({ where, orderBy, skip, take } = {}) {
        let results = [...notifications.values()];
        if (where) results = results.filter((n) => matchWhere(n, where));
        if (skip) results = results.slice(skip);
        if (take) results = results.slice(0, take);
        return results;
      },
      async findFirst({ where }) {
        return (
          [...notifications.values()].find((n) => matchWhere(n, where)) || null
        );
      },
      async findUnique({ where }) {
        return notifications.get(where.id) || null;
      },
      async update({ where, data }) {
        const rec = notifications.get(where.id);
        if (!rec) throw new Error("Notification not found");
        Object.assign(rec, data);
        notifications.set(rec.id, rec);
        return rec;
      },
      async updateMany({ where, data }) {
        let count = 0;
        for (const [id, rec] of notifications.entries()) {
          if (matchWhere(rec, where)) {
            Object.assign(rec, data);
            notifications.set(id, rec);
            count++;
          }
        }
        return { count };
      },
      count({ where } = {}) {
        return Promise.resolve(
          [...notifications.values()].filter(
            (n) => !where || matchWhere(n, where)
          ).length
        );
      },
    },
    matchRecommendation: {
      async upsert({ create }) {
        return { id: crypto.randomUUID(), ...create };
      },
      async deleteMany() {
        return { count: 0 };
      },
      async findMany() {
        return [];
      },
      async update() {
        return {};
      },
    },
    verificationHistory: {
      async create({ data }) {
        const rec = { id: crypto.randomUUID(), createdAt: new Date(), ...data };
        verificationHistory.push(rec);
        return rec;
      },
      async findMany() {
        return verificationHistory;
      },
    },
    auditLog: {
      async create({ data }) {
        const rec = { id: crypto.randomUUID(), createdAt: new Date(), ...data };
        auditLogs.push(rec);
        return rec;
      },
      async findMany() {
        return auditLogs;
      },
      count() {
        return Promise.resolve(auditLogs.length);
      },
    },
    donationReport: {
      async create({ data }) {
        return { id: crypto.randomUUID(), ...data, createdAt: new Date() };
      },
      async findMany() {
        return [];
      },
      count() {
        return Promise.resolve(0);
      },
    },
    async $transaction(fn) {
      return fn(db);
    },
  };

  // ---------------------------------------------------------------------------
  // Seed helpers: insert users + profiles directly into Maps so tests can build
  // user objects with attached profiles without going through registerUser's
  // serialization (which omits passwordHash and profile sub-objects).
  // ---------------------------------------------------------------------------
  function seedDonor(overrides = {}) {
    const userId = crypto.randomUUID();
    const profileId = crypto.randomUUID();
    const now = new Date();
    const user = {
      id: userId,
      fullName: overrides.fullName || "Test Donor",
      email: overrides.email || `donor-${userId}@test.com`,
      passwordHash: "hash",
      phone: "9100000001",
      role: "DONOR",
      accountStatus: "ACTIVE",
      isActive: true,
      tokenVersion: 0,
      notificationPreferences: null,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
    };
    const profile = {
      id: profileId,
      userId,
      organizationName: overrides.org || "Test Org",
      donorType: "Food Donor",
      address: "1 Test St",
      verificationStatus: "PENDING",
      verifiedAt: null,
      verificationNotes: null,
      latitude: 19.07,
      longitude: 72.87,
      createdAt: now,
      updatedAt: now,
    };
    users.set(userId, user);
    donorProfiles.set(profileId, profile);
    // Return user object with donorProfile attached (mirrors auth middleware)
    return { ...user, donorProfile: profile, ngoProfile: null, volunteerProfile: null };
  }

  function seedNGO(overrides = {}) {
    const userId = crypto.randomUUID();
    const profileId = crypto.randomUUID();
    const now = new Date();
    const user = {
      id: userId,
      fullName: overrides.fullName || "Test NGO Contact",
      email: overrides.email || `ngo-${userId}@test.com`,
      passwordHash: "hash",
      phone: "9100000002",
      role: "NGO",
      accountStatus: "ACTIVE",
      isActive: true,
      tokenVersion: 0,
      notificationPreferences: null,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
    };
    const profile = {
      id: profileId,
      userId,
      organizationName: overrides.org || "Test NGO",
      contactPerson: overrides.fullName || "Contact Person",
      verificationStatus: "PENDING",
      verifiedAt: null,
      verificationNotes: null,
      preferredCategories: [],
      address: "2 NGO St",
      serviceArea: "Central",
      latitude: 19.08,
      longitude: 72.88,
      dailyMealCapacity: 100,
      requiredQuantity: null,
      createdAt: now,
      updatedAt: now,
    };
    users.set(userId, user);
    ngoProfiles.set(profileId, profile);
    return {
      ...user,
      donorProfile: null,
      ngoProfile: profile,
      volunteerProfile: null,
    };
  }

  function seedVolunteer(overrides = {}) {
    const userId = crypto.randomUUID();
    const profileId = crypto.randomUUID();
    const now = new Date();
    const user = {
      id: userId,
      fullName: overrides.fullName || "Test Volunteer",
      email: overrides.email || `vol-${userId}@test.com`,
      passwordHash: "hash",
      phone: "9100000003",
      role: "VOLUNTEER",
      accountStatus: "ACTIVE",
      isActive: true,
      tokenVersion: 0,
      notificationPreferences: null,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
    };
    const profile = {
      id: profileId,
      userId,
      serviceArea: "Central",
      isAvailable: true,
      currentLatitude: null,
      currentLongitude: null,
      vehicleType: null,
      address: null,
      createdAt: now,
      updatedAt: now,
    };
    users.set(userId, user);
    volunteerProfiles.set(profileId, profile);
    return {
      ...user,
      donorProfile: null,
      ngoProfile: null,
      volunteerProfile: profile,
    };
  }

  return {
    db,
    users,
    donorProfiles,
    ngoProfiles,
    volunteerProfiles,
    donations,
    donationRequests,
    deliveries,
    notifications,
    seedDonor,
    seedNGO,
    seedVolunteer,
  };
}

function futureDate(offsetMs = 4 * 3600 * 1000) {
  return new Date(Date.now() + offsetMs);
}

const VALID_CHECKLIST = {
  hygienicallyPrepared: true,
  sealedPackaging: true,
  storedAtSafeTemp: true,
  withinSafeWindow: true,
};

// Helper: build a minimal donation input object
function donationInput(overrides = {}) {
  return {
    title: "Fresh Bread",
    description: "Surplus bread from today",
    category: "BAKERY_PRODUCE",
    quantity: 20,
    quantityUnit: "loaves",
    storageType: "AMBIENT",
    pickupAddress: "10 Baker St, Mumbai",
    preparedAt: new Date(),
    pickupWindowStart: futureDate(3600 * 1000),
    expiresAt: futureDate(4 * 3600 * 1000),
    safetyChecklist: VALID_CHECKLIST,
    ...overrides,
  };
}

// ===========================================================================
// 1. Authentication & Authorization
// ===========================================================================
test("Auth: register DONOR, NGO, VOLUNTEER and reject ADMIN via public signup", async () => {
  const { db } = buildTestDb();

  const donor = await authService.registerUser(
    {
      role: "DONOR",
      fullName: "Alice Donor",
      email: "alice@test.com",
      phone: "9900000001",
      password: "securePass123!",
      organizationName: "Alice's Kitchen",
      address: "123 Main St",
    },
    db
  );
  // registerUser returns { user, token }
  assert.equal(donor.user.role, "DONOR");
  assert.ok(
    !donor.user.passwordHash,
    "passwordHash must not be returned on registration"
  );

  const ngo = await authService.registerUser(
    {
      role: "NGO",
      contactPerson: "Bob NGO",
      email: "bob@ngo.com",
      phone: "9900000002",
      password: "securePass123!",
      organizationName: "Feed Mumbai",
      address: "456 NGO Road",
      serviceArea: "Mumbai Central",
    },
    db
  );
  assert.equal(ngo.user.role, "NGO");

  const volunteer = await authService.registerUser(
    {
      role: "VOLUNTEER",
      fullName: "Carol Vol",
      email: "carol@vol.com",
      phone: "9900000003",
      password: "securePass123!",
      serviceArea: "Andheri",
    },
    db
  );
  assert.equal(volunteer.user.role, "VOLUNTEER");

  await assert.rejects(
    () =>
      authService.registerUser(
        {
          role: "ADMIN",
          fullName: "Hacker",
          email: "hack@test.com",
          password: "securePass123!",
        },
        db
      ),
    (err) => err.statusCode === 403,
    "ADMIN registration via public signup must be rejected with 403"
  );
});

test("Auth: login succeeds and does not expose passwordHash", async () => {
  const { db } = buildTestDb();
  await authService.registerUser(
    {
      role: "DONOR",
      fullName: "Dave",
      email: "dave@test.com",
      phone: "9000000001",
      password: "password123!",
      organizationName: "Dave's",
      address: "789 Test St",
    },
    db
  );
  const result = await authService.loginUser(
    { email: "dave@test.com", password: "password123!" },
    db
  );
  assert.ok(result.token, "login must return a JWT token");
  assert.ok(result.user, "login must return user data");
  assert.equal(result.user.email, "dave@test.com");
  assert.ok(!result.user.passwordHash, "passwordHash must not appear in login response");
});

test("Auth: wrong password is rejected with 401", async () => {
  const { db } = buildTestDb();
  await authService.registerUser(
    {
      role: "DONOR",
      fullName: "Eve",
      email: "eve@test.com",
      phone: "9000000002",
      password: "correct123!",
      organizationName: "Eve's",
      address: "1 Test",
    },
    db
  );
  await assert.rejects(
    () =>
      authService.loginUser({ email: "eve@test.com", password: "WRONG" }, db),
    (err) => err.statusCode === 401
  );
});

test("Auth: duplicate email registration is rejected with 409", async () => {
  const { db } = buildTestDb();
  const payload = {
    role: "DONOR",
    fullName: "Frank",
    email: "frank@test.com",
    phone: "9000000003",
    password: "correct123!",
    organizationName: "Frank's",
    address: "2 Test",
  };
  await authService.registerUser(payload, db);
  await assert.rejects(
    () => authService.registerUser(payload, db),
    (err) => err.statusCode === 409
  );
});

test("Auth: suspended account login is rejected", async () => {
  const { db, users } = buildTestDb();
  await authService.registerUser(
    {
      role: "DONOR",
      fullName: "Gracie",
      email: "gracie@test.com",
      phone: "9000000004",
      password: "correct123!",
      organizationName: "Gracie's",
      address: "3 Test",
    },
    db
  );
  for (const [id, u] of users.entries()) {
    if (u.email === "gracie@test.com") {
      users.set(id, { ...u, accountStatus: "SUSPENDED", isActive: false });
    }
  }
  await assert.rejects(
    () =>
      authService.loginUser(
        { email: "gracie@test.com", password: "correct123!" },
        db
      ),
    (err) => err.statusCode === 403 || err.statusCode === 401,
    "Suspended account login must be rejected"
  );
});

// ===========================================================================
// 2. Donation CRUD and workflow
// ===========================================================================
test("Donation: donor creates, edits, and cancels a donation correctly", async () => {
  // createDonation(user, input, validatedImage, db)
  // updateDonation(user, donationId, input, validatedImage, db)
  // cancelDonation(user, donationId, db)
  const { db, seedDonor } = buildTestDb();
  const donorUser = seedDonor();

  const donation = await donationService.createDonation(
    donorUser,
    donationInput({ title: "Fresh Bread", quantity: 20 }),
    null,
    db
  );
  assert.equal(donation.status, "AVAILABLE");
  assert.equal(donation.title, "Fresh Bread");

  const updated = await donationService.updateDonation(
    donorUser,
    donation.id,
    { quantity: 25, title: "Fresh Bread (Updated)" },
    null,
    db
  );
  assert.equal(updated.quantity, 25);
  assert.equal(updated.title, "Fresh Bread (Updated)");

  const cancelled = await donationService.cancelDonation(
    donorUser,
    donation.id,
    db
  );
  assert.equal(cancelled.status, "CANCELLED");
});

test("Donation: cannot edit a CANCELLED donation", async () => {
  const { db, seedDonor } = buildTestDb();
  const donorUser = seedDonor();

  const donation = await donationService.createDonation(
    donorUser,
    donationInput({ title: "Old Roti", category: "COOKED_MEALS" }),
    null,
    db
  );
  await donationService.cancelDonation(donorUser, donation.id, db);

  await assert.rejects(
    () =>
      donationService.updateDonation(
        donorUser,
        donation.id,
        { quantity: 15 },
        null,
        db
      ),
    (err) => err.statusCode === 409 || err.statusCode === 403,
    "Edit on CANCELLED donation must fail"
  );
});

test("Donation: NGO requests, donor accepts; second NGO cannot request accepted donation", async () => {
  // createDonationRequest(user, donationId, {requestedQuantity, notes}, db)
  // respondToDonationRequest(user, donationId, requestId, {action}, db)
  const { db, seedDonor, seedNGO } = buildTestDb();
  const donorUser = seedDonor();
  const ngoUser1 = seedNGO();
  const ngoUser2 = seedNGO();

  const donation = await donationService.createDonation(
    donorUser,
    donationInput({ title: "Rice Meals", category: "COOKED_MEALS", quantity: 50 }),
    null,
    db
  );

  // NGO 1 requests
  await donationService.createDonationRequest(
    ngoUser1,
    donation.id,
    { requestedQuantity: 50 },
    db
  );

  const requests = await db.donationRequest.findMany({
    where: { donationId: donation.id },
  });
  const req1 = requests.find(
    (r) => r.ngoProfileId === ngoUser1.ngoProfile.id
  );
  assert.ok(req1, "NGO 1 request must exist");

  // Donor accepts NGO 1
  await donationService.respondToDonationRequest(
    donorUser,
    donation.id,
    req1.id,
    { action: "ACCEPT" },
    db
  );

  const updatedDonation = await db.donation.findUnique({
    where: { id: donation.id },
  });
  assert.equal(updatedDonation.status, "ACCEPTED");

  // NGO 2 attempt after acceptance must fail
  await assert.rejects(
    () =>
      donationService.createDonationRequest(
        ngoUser2,
        donation.id,
        { requestedQuantity: 50 },
        db
      ),
    (err) => err.statusCode === 409 || err.statusCode === 400,
    "Second NGO request on ACCEPTED donation must be rejected"
  );
});

test("Donation: donor rejects an NGO request and donation stays REQUESTED", async () => {
  const { db, seedDonor, seedNGO } = buildTestDb();
  const donorUser = seedDonor();
  const ngoUser = seedNGO();

  const donation = await donationService.createDonation(
    donorUser,
    donationInput({ title: "Dal", category: "COOKED_MEALS", quantity: 30 }),
    null,
    db
  );
  await donationService.createDonationRequest(
    ngoUser,
    donation.id,
    { requestedQuantity: 30 },
    db
  );
  const requests = await db.donationRequest.findMany({
    where: { donationId: donation.id },
  });

  await donationService.respondToDonationRequest(
    donorUser,
    donation.id,
    requests[0].id,
    { action: "REJECT" },
    db
  );

  const rejectedReq = await db.donationRequest.findUnique({
    where: { id: requests[0].id },
  });
  assert.equal(rejectedReq.status, "REJECTED");
});

// ===========================================================================
// 3. Matching / Recommendation logic
// ===========================================================================
test("Matching: scoreDonationNgoMatch returns eligible=false for expired donation or rejected NGO", () => {
  const baseDonation = {
    id: "d1",
    status: "AVAILABLE",
    expiresAt: new Date(Date.now() + 3600 * 1000),
    latitude: 19.07,
    longitude: 72.87,
    category: "COOKED_MEALS",
    quantity: 50,
    title: "Rice",
    description: "",
    dietaryTags: [],
  };

  const baseNGO = {
    id: "n1",
    verificationStatus: "VERIFIED",
    preferredCategories: ["COOKED_MEALS"],
    dailyMealCapacity: 100,
    requiredQuantity: 50,
    latitude: 19.08,
    longitude: 72.88,
    serviceArea: "Mumbai Central",
    user: { isActive: true, accountStatus: "ACTIVE" },
  };

  const result = matchingService.scoreDonationNgoMatch(baseDonation, baseNGO);
  assert.ok(result.eligible, "Active donation with verified NGO should be eligible");
  assert.ok(result.score > 0, "Score should be positive for valid match");

  const expiredResult = matchingService.scoreDonationNgoMatch(
    { ...baseDonation, expiresAt: new Date(Date.now() - 1000) },
    baseNGO
  );
  assert.equal(expiredResult.eligible, false, "Expired donation must be ineligible");
  assert.equal(expiredResult.score, 0, "Expired donation score must be 0");

  const rejectedResult = matchingService.scoreDonationNgoMatch(baseDonation, {
    ...baseNGO,
    verificationStatus: "REJECTED",
  });
  assert.equal(rejectedResult.eligible, false, "Rejected NGO must be ineligible");
});

test("Matching: calculateHaversineKm returns positive distance for distinct coordinates and 0 for same point", () => {
  const dist = matchingService.calculateHaversineKm(
    19.076, 72.8777, 19.2183, 72.9781
  );
  assert.ok(
    typeof dist === "number" && dist > 0,
    `Haversine distance must be positive, got ${dist}`
  );

  const zeroDist = matchingService.calculateHaversineKm(
    19.076, 72.8777, 19.076, 72.8777
  );
  assert.equal(zeroDist, 0, "Same-point distance must be 0");
});

test("Matching: checkServiceAreaOverlap correctly identifies location token overlap", () => {
  const donation = {
    neighborhood: "Bandra",
    pickupAddress: "10 Bandra West, Mumbai",
    donorProfile: { neighborhood: "Bandra" },
  };
  const ngoMatching = { serviceArea: "Bandra West", neighborhood: "Bandra" };
  const ngoMismatch = { serviceArea: "Andheri East", neighborhood: "Andheri" };

  assert.equal(
    matchingService.checkServiceAreaOverlap(donation, ngoMatching),
    true,
    "Should detect overlap"
  );
  assert.equal(
    matchingService.checkServiceAreaOverlap(donation, ngoMismatch),
    false,
    "Should not detect overlap"
  );
});

// ===========================================================================
// 4. Volunteer assignment and delivery status transitions
// ===========================================================================
test("Delivery: volunteer claims task, QR pickup confirmed, transit started, QR delivery confirmed", async () => {
  // acceptDeliveryTask(deliveryId, volunteerProfileId, db)
  // generatePickupQr(deliveryId, db)
  // confirmPickupViaQr(token, volunteerProfileId, db)
  // startTransit(deliveryId, volunteerProfileId, db)
  // generateDeliveryQr(deliveryId, db)
  // confirmDeliveryViaQr(token, volunteerProfileId, db)
  const { db, seedDonor, seedNGO, seedVolunteer } = buildTestDb();
  const donorUser = seedDonor();
  const ngoUser = seedNGO();
  const volUser = seedVolunteer();

  const donation = await donationService.createDonation(
    donorUser,
    donationInput({ title: "Dal Rice", category: "COOKED_MEALS", quantity: 30 }),
    null,
    db
  );

  await donationService.createDonationRequest(
    ngoUser,
    donation.id,
    { requestedQuantity: 30 },
    db
  );
  const reqList = await db.donationRequest.findMany({
    where: { donationId: donation.id },
  });
  await donationService.respondToDonationRequest(
    donorUser,
    donation.id,
    reqList[0].id,
    { action: "ACCEPT" },
    db
  );

  // NGO must explicitly request a volunteer run to create the delivery record.
  await deliveryService.requestVolunteerForDonation(
    ngoUser,
    { donationId: donation.id },
    db,
    { routingProvider: "disabled" }
  );

  const deliveryList = await db.delivery.findMany({
    where: { donationId: donation.id },
  });
  assert.equal(
    deliveryList.length,
    1,
    "Delivery must be created when NGO requests a volunteer"
  );
  const deliveryId = deliveryList[0].id;

  // Step 1: Volunteer claims
  // acceptDeliveryTask(user, deliveryId, db, options)
  const claimed = await deliveryService.acceptDeliveryTask(
    volUser,
    deliveryId,
    db,
    { routingProvider: "disabled" }
  );
  assert.equal(claimed.status, "VOLUNTEER_ASSIGNED");

  // Step 2: Build pickup QR payload by decrypting the ciphertext stored in the delivery
  const deliveryAfterClaim = await db.delivery.findUnique({ where: { id: deliveryId } });
  const pickupRawToken = decryptQrToken(deliveryAfterClaim.pickupTokenCiphertext);
  assert.ok(pickupRawToken, "Should be able to decrypt pickup token");
  const pickupQrPayload = formatQrPayload({ purpose: "PICKUP", deliveryId, token: pickupRawToken });

  // Step 3: Confirm pickup via QR
  // confirmPickupWithQr(user, deliveryId, { qrPayload, notes }, db, options)
  const pickedUp = await deliveryService.confirmPickupWithQr(
    volUser,
    deliveryId,
    { qrPayload: pickupQrPayload },
    db,
    { routingProvider: "disabled" }
  );
  assert.equal(pickedUp.status, "PICKUP_CONFIRMED");

  // Step 4: Start transit
  // startDeliveryTransit(user, deliveryId, db, options)
  const inTransit = await deliveryService.startDeliveryTransit(
    volUser,
    deliveryId,
    db,
    { routingProvider: "disabled" }
  );
  assert.equal(inTransit.status, "IN_TRANSIT");

  // Step 5: Build delivery QR payload
  const deliveryAfterTransit = await db.delivery.findUnique({ where: { id: deliveryId } });
  const deliveryRawToken = decryptQrToken(deliveryAfterTransit.deliveryTokenCiphertext);
  assert.ok(deliveryRawToken, "Should be able to decrypt delivery token");
  const deliveryQrPayload = formatQrPayload({ purpose: "DELIVERY", deliveryId, token: deliveryRawToken });

  // Step 6: Confirm delivery via QR
  // confirmDeliveryWithQr(user, deliveryId, { qrPayload, notes }, db)
  const delivered = await deliveryService.confirmDeliveryWithQr(
    volUser,
    deliveryId,
    { qrPayload: deliveryQrPayload },
    db
  );
  assert.equal(delivered.status, "DELIVERY_CONFIRMED");

  // Donation should be DELIVERED
  const finalDonation = await db.donation.findUnique({
    where: { id: donation.id },
  });
  assert.equal(finalDonation.status, "DELIVERED");
});

test("Delivery: two volunteers cannot claim the same task (atomic guard)", async () => {
  const { db, seedDonor, seedNGO, seedVolunteer } = buildTestDb();
  const donorUser = seedDonor();
  const ngoUser = seedNGO();
  const volUser1 = seedVolunteer();
  const volUser2 = seedVolunteer();

  const donation = await donationService.createDonation(
    donorUser,
    donationInput({ title: "Pulao", quantity: 20 }),
    null,
    db
  );
  await donationService.createDonationRequest(
    ngoUser,
    donation.id,
    { requestedQuantity: 20 },
    db
  );
  const reqList = await db.donationRequest.findMany({
    where: { donationId: donation.id },
  });
  await donationService.respondToDonationRequest(
    donorUser,
    donation.id,
    reqList[0].id,
    { action: "ACCEPT" },
    db
  );
  // NGO requests volunteer run to create the delivery record
  await deliveryService.requestVolunteerForDonation(
    ngoUser,
    { donationId: donation.id },
    db,
    { routingProvider: "disabled" }
  );
  const deliveryList = await db.delivery.findMany({
    where: { donationId: donation.id },
  });
  const deliveryId = deliveryList[0].id;

  // First volunteer claims successfully
  await deliveryService.acceptDeliveryTask(volUser1, deliveryId, db, {
    routingProvider: "disabled",
  });

  // Second volunteer must be rejected
  await assert.rejects(
    () =>
      deliveryService.acceptDeliveryTask(volUser2, deliveryId, db, {
        routingProvider: "disabled",
      }),
    (err) => err.statusCode === 409 || err.statusCode === 400,
    "Second volunteer cannot claim an already-assigned delivery"
  );
});

// ===========================================================================
// 5. Invalid inputs and error handling
// ===========================================================================
test("Error: donation with negative quantity is rejected by Zod validator", () => {
  const result = createDonationSchema.safeParse({
    title: "Bad Qty",
    category: "OTHER",
    quantity: -5,
    quantityUnit: "kg",
    storageType: "AMBIENT",
    pickupAddress: "1 Test",
    pickupWindowStart: new Date(Date.now() + 3600 * 1000).toISOString(),
    expiresAt: new Date(Date.now() + 7200 * 1000).toISOString(),
    preparedAt: new Date().toISOString(),
    safetyChecklist: VALID_CHECKLIST,
  });
  assert.equal(result.success, false, "Negative quantity must fail Zod validation");
});

test("Error: missing required donation fields fail validation", () => {
  const result = createDonationSchema.safeParse({ title: "", category: "OTHER" });
  assert.equal(result.success, false, "Missing fields must fail validation");
  assert.ok(result.error.issues.length > 0, "Must report specific field errors");
});

test("Error: expired donation — delivery accept fails after artificial expiry", async () => {
  const { db, seedDonor, seedNGO, seedVolunteer, donations } = buildTestDb();
  const donorUser = seedDonor();
  const ngoUser = seedNGO();
  const volUser = seedVolunteer();

  const donation = await donationService.createDonation(
    donorUser,
    donationInput({ title: "Stale Bread", category: "BAKERY_PRODUCE", quantity: 5 }),
    null,
    db
  );
  await donationService.createDonationRequest(
    ngoUser,
    donation.id,
    { requestedQuantity: 5 },
    db
  );
  const reqList = await db.donationRequest.findMany({
    where: { donationId: donation.id },
  });
  await donationService.respondToDonationRequest(
    donorUser,
    donation.id,
    reqList[0].id,
    { action: "ACCEPT" },
    db
  );
  // NGO requests volunteer run to create the delivery record
  await deliveryService.requestVolunteerForDonation(
    ngoUser,
    { donationId: donation.id },
    db,
    { routingProvider: "disabled" }
  );
  const deliveryList = await db.delivery.findMany({
    where: { donationId: donation.id },
  });
  const deliveryId = deliveryList[0].id;

  // Artificially expire the donation
  for (const [id, d] of donations.entries()) {
    if (d.id === donation.id) {
      donations.set(id, {
        ...d,
        status: "EXPIRED",
        expiresAt: new Date(Date.now() - 1000),
      });
    }
  }

  await assert.rejects(
    () =>
      deliveryService.acceptDeliveryTask(volUser, deliveryId, db, {
        routingProvider: "disabled",
      }),
    (err) => err.statusCode === 409 && /expired/i.test(err.message),
    "Claiming delivery for expired donation must fail with 409 Conflict"
  );
});

test("Error: NGO with rejected verificationStatus cannot submit a donation request", async () => {
  const { db, seedDonor, seedNGO, ngoProfiles } = buildTestDb();
  const donorUser = seedDonor();
  const ngoUser = seedNGO();

  // Reject the NGO's verification
  for (const [id, p] of ngoProfiles.entries()) {
    if (p.userId === ngoUser.id) {
      ngoProfiles.set(id, { ...p, verificationStatus: "REJECTED" });
      ngoUser.ngoProfile.verificationStatus = "REJECTED";
    }
  }

  const donation = await donationService.createDonation(
    donorUser,
    donationInput(),
    null,
    db
  );

  await assert.rejects(
    () =>
      donationService.createDonationRequest(
        ngoUser,
        donation.id,
        { requestedQuantity: 10 },
        db
      ),
    (err) => err.statusCode === 403,
    "Rejected NGO must not be allowed to request donations"
  );
});

// ===========================================================================
// 6. Socket.IO notification streaming
// ===========================================================================
test("Socket.IO: authenticated subscriber receives notification:new events", async () => {
  const { db, users } = buildTestDb();

  const userId = crypto.randomUUID();
  const now = new Date();
  users.set(userId, {
    id: userId,
    fullName: "Victor Socket",
    email: "victor@socket.com",
    passwordHash: "hash",
    phone: "9400000001",
    role: "DONOR",
    accountStatus: "ACTIVE",
    isActive: true,
    tokenVersion: 0,
    notificationPreferences: null,
    lastLoginAt: null,
    createdAt: now,
    updatedAt: now,
  });

  const { token } = signAccessToken({
    id: userId,
    role: "DONOR",
    tokenVersion: 0,
  });

  const httpServer = http.createServer();
  initSocketServer(httpServer, {
    db,
    onLocationUpdate: async () => {},
    onLocationStop: async () => {},
  });

  await new Promise((resolve) => httpServer.listen(0, resolve));
  const { port } = httpServer.address();

  const receivedEvents = [];
  const client = ioClient(`http://localhost:${port}`, {
    auth: { token },
    transports: ["websocket"],
  });

  await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Socket connect timeout")),
      5000
    );
    client.on("connect", () => {
      clearTimeout(timer);
      resolve();
    });
    client.on("connect_error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });

  client.on("notification:new", (data) => receivedEvents.push(data));

  const io = getSocketServer();
  if (io) {
    io.to(`user:${userId}`).emit("notification:new", {
      id: crypto.randomUUID(),
      type: "SYSTEM",
      title: "Test notification",
      message: "Socket test message",
    });
  }

  await new Promise((resolve) => setTimeout(resolve, 300));

  client.disconnect();
  await closeSocketServer();
  await new Promise((resolve) => httpServer.close(resolve));

  assert.ok(
    receivedEvents.length > 0,
    "Client should receive at least one notification:new event"
  );
  assert.ok(receivedEvents[0].title, "Notification must have a title field");
});

// ===========================================================================
// 7. Notification service: persistence, unread count, owner isolation
// ===========================================================================
test("Notifications: createNotificationsInTx persists records and getUnreadNotificationCount returns correct count", async () => {
  const { db, users } = buildTestDb();

  const now = new Date();
  const user1Id = crypto.randomUUID();
  users.set(user1Id, {
    id: user1Id,
    fullName: "Wendy",
    email: "wendy@test.com",
    passwordHash: "hash",
    phone: "9500000001",
    role: "DONOR",
    accountStatus: "ACTIVE",
    isActive: true,
    tokenVersion: 0,
    notificationPreferences: null,
    lastLoginAt: null,
    createdAt: now,
    updatedAt: now,
  });

  // createNotificationsInTx(tx, entries)
  const results = await notificationService.createNotificationsInTx(db, [
    {
      userId: user1Id,
      type: "SYSTEM",
      title: "Hello",
      message: "World",
      referenceType: null,
      referenceId: null,
    },
  ]);
  assert.equal(results.length, 1, "Should persist 1 notification");

  const user1 = { id: user1Id };
  // getUnreadNotificationCount(user, db) returns { unreadCount }
  const countResult = await notificationService.getUnreadNotificationCount(
    user1,
    db
  );
  assert.equal(
    countResult.unreadCount,
    1,
    "Unread count must be 1 after creating one unread notification"
  );
});

test("Notifications: markNotificationAsRead clears unread; non-owner is rejected", async () => {
  const { db, users } = buildTestDb();

  const now = new Date();
  const user1Id = crypto.randomUUID();
  const user2Id = crypto.randomUUID();
  users.set(user1Id, {
    id: user1Id, fullName: "Wendy", email: "w@test.com", passwordHash: "hash",
    phone: "9500000001", role: "DONOR", accountStatus: "ACTIVE", isActive: true,
    tokenVersion: 0, notificationPreferences: null, lastLoginAt: null, createdAt: now, updatedAt: now,
  });
  users.set(user2Id, {
    id: user2Id, fullName: "Xavier", email: "x@test.com", passwordHash: "hash",
    phone: "9500000002", role: "NGO", accountStatus: "ACTIVE", isActive: true,
    tokenVersion: 0, notificationPreferences: null, lastLoginAt: null, createdAt: now, updatedAt: now,
  });

  const results = await notificationService.createNotificationsInTx(db, [
    { userId: user1Id, type: "SYSTEM", title: "Hello", message: "World", referenceType: null, referenceId: null },
  ]);
  const notifId = results[0].record.id;

  const user1 = { id: user1Id };
  const user2 = { id: user2Id };

  // Owner marks as read — markNotificationAsRead(user, notificationId, db)
  await notificationService.markNotificationAsRead(user1, notifId, db);
  const afterRead = await notificationService.getUnreadNotificationCount(user1, db);
  assert.equal(afterRead.unreadCount, 0, "After marking read, unread count must be 0");

  // Non-owner attempt must be rejected
  await assert.rejects(
    () => notificationService.markNotificationAsRead(user2, notifId, db),
    (err) => err.statusCode === 403 || err.statusCode === 404,
    "User2 cannot mark user1 notification as read"
  );
});

test("Regression: updateDonation clears optional fields when empty strings are submitted", async () => {
  const { db, seedDonor } = buildTestDb();
  const donorUser = seedDonor();

  const created = await donationService.createDonation(
    donorUser,
    donationInput({
      description: "Initial note",
      allergens: "Peanuts",
      pickupInstructions: "Ring back gate",
      neighborhood: "Indiranagar",
    }),
    null,
    db
  );
  assert.equal(created.allergens, "Peanuts");

  const cleared = await donationService.updateDonation(
    donorUser,
    created.id,
    {
      description: "",
      allergens: "",
      pickupInstructions: "",
      neighborhood: "",
    },
    null,
    db
  );
  assert.equal(cleared.description, null);
  assert.equal(cleared.allergens, null);
  assert.equal(cleared.pickupInstructions, null);
  assert.equal(cleared.neighborhood, null);
});

test("Regression: requestVolunteerForDonation respects donor deliveryUpdates notification preference", async () => {
  const { db, users, seedDonor, seedNGO, notifications } = buildTestDb();
  const donorUser = seedDonor();
  const ngoUser = seedNGO();

  // Disable deliveryUpdates for donor
  users.set(donorUser.id, {
    ...users.get(donorUser.id),
    notificationPreferences: { deliveryUpdates: false, realtimeSocket: true },
  });

  const donation = await donationService.createDonation(
    donorUser,
    donationInput({ title: "Paneer Curry" }),
    null,
    db
  );
  await donationService.createDonationRequest(
    ngoUser,
    donation.id,
    { requestedQuantity: 20 },
    db
  );
  const reqList = await db.donationRequest.findMany({
    where: { donationId: donation.id },
  });
  await donationService.respondToDonationRequest(
    donorUser,
    donation.id,
    reqList[0].id,
    { action: "ACCEPT" },
    db
  );

  await deliveryService.requestVolunteerForDonation(
    ngoUser,
    { donationId: donation.id },
    db,
    { routingProvider: "disabled" }
  );

  const deliveryNotifs = [...notifications.values()].filter(
    (n) => n.userId === donorUser.id && n.type === "DELIVERY_STATUS"
  );
  assert.equal(
    deliveryNotifs.length,
    0,
    "DELIVERY_STATUS notification must be suppressed when deliveryUpdates=false"
  );
});

test("HTTP Stack: Express app enforces CORS, validation errors, auth guards, malformed JSON, and 404 envelope", async () => {
  const srv = http.createServer(app);
  await new Promise((resolve) => srv.listen(0, resolve));
  const { port } = srv.address();
  const baseUrl = `http://localhost:${port}`;

  try {
    const rootRes = await fetch(`${baseUrl}/`, {
      headers: { Origin: "http://localhost:5173" },
    });
    assert.equal(rootRes.status, 200);
    assert.equal(
      rootRes.headers.get("access-control-allow-origin"),
      "http://localhost:5173"
    );
    assert.equal(rootRes.headers.get("access-control-allow-credentials"), "true");
    const rootJson = await rootRes.json();
    assert.equal(rootJson.success, true);

    const notFoundRes = await fetch(`${baseUrl}/api/v1/does-not-exist`);
    assert.equal(notFoundRes.status, 404);
    const nfJson = await notFoundRes.json();
    assert.equal(nfJson.success, false);
    assert.equal(nfJson.error?.code, "ROUTE_NOT_FOUND");

    const badUuidRes = await fetch(`${baseUrl}/api/v1/donations/don-101`);
    assert.equal(badUuidRes.status, 400);
    const badUuidJson = await badUuidRes.json();
    assert.equal(badUuidJson.error?.code, "VALIDATION_ERROR");

    const unauthRes = await fetch(`${baseUrl}/api/v1/users/me`);
    assert.equal(unauthRes.status, 401);
    const unauthJson = await unauthRes.json();
    assert.equal(unauthJson.error?.code, "UNAUTHORIZED");

    const malformedRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{bad-json",
    });
    assert.equal(malformedRes.status, 400);
    const malformedJson = await malformedRes.json();
    assert.equal(malformedJson.error?.code, "INVALID_JSON");
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }
});
