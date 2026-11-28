import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";

// Configure test-only JWT_SECRET in process.env before importing env.js
// (never hardcoded in application source files).
process.env.NODE_ENV = "test";
process.env.JWT_SECRET =
  process.env.JWT_SECRET || "test-only-ephemeral-jwt-signing-key-32chars";

const { validateRequest } = await import("../src/middleware/validate.middleware.js");
const { errorHandler } = await import("../src/middleware/error.middleware.js");
const {
  createAuthenticateMiddleware,
  authorizeOwnerOrAdmin,
  authorizeRoles,
} = await import("../src/middleware/auth.middleware.js");
const {
  loginSchema,
  registerSchema,
} = await import("../src/validators/auth.validator.js");
const { updateProfileSchema } = await import(
  "../src/validators/user.validator.js"
);
const authService = await import("../src/services/auth.service.js");
const userService = await import("../src/services/user.service.js");
const { hashPassword } = await import("../src/utils/password.js");
const { signAccessToken } = await import("../src/utils/jwt.js");

/**
 * Minimal Prisma client test double backed by local Maps strictly for offline
 * unit/integration tests when live PostgreSQL credentials are absent.
 */
function createTestPrismaDouble() {
  const users = new Map();
  const donorProfiles = new Map();
  const ngoProfiles = new Map();
  const volunteerProfiles = new Map();
  const revokedTokens = new Map();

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

  const db = {
    user: {
      async findUnique({ where }) {
        let found = null;
        if (where.id) found = users.get(where.id) || null;
        if (where.email) {
          found =
            [...users.values()].find((u) => u.email === where.email) || null;
        }
        return attachProfiles(found);
      },
      async findMany() {
        return [...users.values()].map(attachProfiles);
      },
      async create({ data }) {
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
          tokenVersion: 0,
          lastLoginAt: null,
          createdAt: now,
          updatedAt: now,
        };
        users.set(userId, userRecord);

        if (data.donorProfile?.create) {
          const p = {
            id: crypto.randomUUID(),
            userId,
            ...data.donorProfile.create,
            createdAt: now,
            updatedAt: now,
          };
          donorProfiles.set(p.id, p);
        }
        if (data.ngoProfile?.create) {
          const p = {
            id: crypto.randomUUID(),
            userId,
            ...data.ngoProfile.create,
            verifiedAt: null,
            createdAt: now,
            updatedAt: now,
          };
          ngoProfiles.set(p.id, p);
        }
        if (data.volunteerProfile?.create) {
          const p = {
            id: crypto.randomUUID(),
            userId,
            ...data.volunteerProfile.create,
            createdAt: now,
            updatedAt: now,
          };
          volunteerProfiles.set(p.id, p);
        }

        return attachProfiles(userRecord);
      },
      async update({ where, data }) {
        const existing = users.get(where.id);
        if (!existing) throw new Error("User not found");

        const next = { ...existing, updatedAt: new Date() };
        if (data.fullName !== undefined) next.fullName = data.fullName;
        if (data.phone !== undefined) next.phone = data.phone;
        if (data.lastLoginAt !== undefined) next.lastLoginAt = data.lastLoginAt;
        if (data.isActive !== undefined) next.isActive = data.isActive;
        if (data.accountStatus !== undefined)
          next.accountStatus = data.accountStatus;
        if (data.tokenVersion?.increment) {
          next.tokenVersion += data.tokenVersion.increment;
        }
        users.set(where.id, next);

        if (data.donorProfile?.update) {
          const prof = [...donorProfiles.values()].find(
            (p) => p.userId === where.id
          );
          if (prof) {
            donorProfiles.set(prof.id, { ...prof, ...data.donorProfile.update });
          }
        }
        if (data.ngoProfile?.update) {
          const prof = [...ngoProfiles.values()].find(
            (p) => p.userId === where.id
          );
          if (prof) {
            ngoProfiles.set(prof.id, { ...prof, ...data.ngoProfile.update });
          }
        }
        if (data.volunteerProfile?.update) {
          const prof = [...volunteerProfiles.values()].find(
            (p) => p.userId === where.id
          );
          if (prof) {
            volunteerProfiles.set(prof.id, {
              ...prof,
              ...data.volunteerProfile.update,
            });
          }
        }

        return attachProfiles(next);
      },
    },
    nGOProfile: {
      async findUnique({ where }) {
        return ngoProfiles.get(where.id) || null;
      },
      async update({ where, data }) {
        const prof = ngoProfiles.get(where.id);
        const updated = { ...prof, ...data, updatedAt: new Date() };
        ngoProfiles.set(where.id, updated);
        return {
          ...updated,
          user: attachProfiles(users.get(prof.userId)),
        };
      },
    },
    revokedToken: {
      async findUnique({ where }) {
        return revokedTokens.get(where.jti) || null;
      },
      async upsert({ where, create }) {
        if (!revokedTokens.has(where.jti)) {
          revokedTokens.set(where.jti, { id: crypto.randomUUID(), ...create });
        }
        return revokedTokens.get(where.jti);
      },
    },
    async $transaction(fn) {
      return fn(db);
    },
    async seedAdmin({ fullName, email, password }) {
      const passwordHash = await hashPassword(password);
      const id = crypto.randomUUID();
      const now = new Date();
      const admin = {
        id,
        fullName,
        email: email.toLowerCase(),
        passwordHash,
        phone: null,
        role: "ADMIN",
        accountStatus: "ACTIVE",
        isActive: true,
        tokenVersion: 0,
        lastLoginAt: null,
        createdAt: now,
        updatedAt: now,
      };
      users.set(id, admin);
      return attachProfiles(admin);
    },
  };

  return db;
}

function runMiddleware(mw, req) {
  return new Promise((resolve) => {
    mw(req, {}, (err) => resolve(err || null));
  });
}

test("Signup and login succeed for DONOR, NGO, VOLUNTEER, and seeded ADMIN without exposing passwordHash", async () => {
  const db = createTestPrismaDouble();

  // 1. DONOR signup (with coordinates) + login
  const donorPayload = registerSchema.parse({
    role: "DONOR",
    fullName: "Ananya Rao",
    email: "donor@example.org",
    phone: "+91 98450 11111",
    password: "DonorPassword123",
    organizationName: "Greenleaf Dining Hall",
    address: "12th Main, Indiranagar",
    latitude: 12.9784,
    longitude: 77.6408,
  });
  const donorReg = await authService.registerUser(donorPayload, db);
  assert.equal(donorReg.user.role, "DONOR");
  assert.equal(donorReg.user.donorProfile.organizationName, "Greenleaf Dining Hall");
  assert.equal(donorReg.user.donorProfile.latitude, 12.9784);
  assert.equal("passwordHash" in donorReg.user, false);

  const donorLogin = await authService.loginUser(
    loginSchema.parse({
      email: "donor@example.org",
      password: "DonorPassword123",
    }),
    db
  );
  assert.equal(donorLogin.user.id, donorReg.user.id);
  assert.ok(donorLogin.token);

  // 2. NGO signup (verificationStatus defaults to PENDING) + login
  const ngoPayload = registerSchema.parse({
    role: "NGO",
    organizationName: "Hope Kitchen Shelter",
    contactPerson: "Farah Siddiqui",
    email: "ngo@example.org",
    phone: "+91 98450 22222",
    password: "NgoPassword123",
    address: "100ft Rd, Indiranagar",
    serviceArea: "East Bengaluru",
  });
  const ngoReg = await authService.registerUser(ngoPayload, db);
  assert.equal(ngoReg.user.role, "NGO");
  assert.equal(ngoReg.user.ngoProfile.verificationStatus, "PENDING");
  assert.equal(ngoReg.user.ngoProfile.serviceArea, "East Bengaluru");
  assert.equal("passwordHash" in ngoReg.user, false);

  const ngoLogin = await authService.loginUser(
    { email: "ngo@example.org", password: "NgoPassword123" },
    db
  );
  assert.equal(ngoLogin.user.role, "NGO");

  // 3. VOLUNTEER signup + login
  const volPayload = registerSchema.parse({
    role: "VOLUNTEER",
    fullName: "Karthik Menon",
    email: "volunteer@example.org",
    phone: "+91 98450 33333",
    password: "VolPassword123",
    serviceArea: "Domlur & Indiranagar",
    isAvailable: true,
  });
  const volReg = await authService.registerUser(volPayload, db);
  assert.equal(volReg.user.role, "VOLUNTEER");
  assert.equal(volReg.user.volunteerProfile.isAvailable, true);

  const volLogin = await authService.loginUser(
    { email: "volunteer@example.org", password: "VolPassword123" },
    db
  );
  assert.equal(volLogin.user.role, "VOLUNTEER");

  // 4. ADMIN cannot register publicly; seeded admin can log in
  assert.equal(
    registerSchema.safeParse({
      role: "ADMIN",
      fullName: "Attacker",
      email: "badadmin@example.org",
      phone: "12345678",
      password: "Password1234",
    }).success,
    false
  );
  await assert.rejects(
    () =>
      authService.registerUser(
        {
          role: "ADMIN",
          fullName: "Attacker",
          email: "badadmin@example.org",
          password: "Password1234",
        },
        db
      ),
    (err) => err.statusCode === 403
  );

  await db.seedAdmin({
    fullName: "Platform Admin",
    email: "admin@example.org",
    password: "AdminStrongPassword!99",
  });
  const adminLogin = await authService.loginUser(
    { email: "admin@example.org", password: "AdminStrongPassword!99" },
    db
  );
  assert.equal(adminLogin.user.role, "ADMIN");
  assert.equal("passwordHash" in adminLogin.user, false);
});

test("Rejects invalid passwords and duplicate email registrations", async () => {
  const db = createTestPrismaDouble();

  const donorInput = registerSchema.parse({
    role: "DONOR",
    fullName: "Cafe Owner",
    email: "cafe@example.org",
    phone: "+91 98450 44444",
    password: "CorrectPassword1",
    organizationName: "Cafe Earth",
    address: "MG Road Central",
  });
  await authService.registerUser(donorInput, db);

  await assert.rejects(
    () => authService.registerUser(donorInput, db),
    (err) => err.statusCode === 409 && err.code === "CONFLICT"
  );

  await assert.rejects(
    () =>
      authService.loginUser(
        { email: "cafe@example.org", password: "WrongPassword99" },
        db
      ),
    (err) => err.statusCode === 401 && err.code === "UNAUTHORIZED"
  );
});

test("Protected routes block missing/invalid/revoked tokens, enforce RBAC, and isolate user data", async () => {
  const db = createTestPrismaDouble();
  const authenticate = createAuthenticateMiddleware(db);

  const donor = await authService.registerUser(
    registerSchema.parse({
      role: "DONOR",
      fullName: "Donor One",
      email: "d1@example.org",
      phone: "9999900001",
      password: "Password123!",
      organizationName: "Kitchen 1",
      address: "1st Avenue, City",
    }),
    db
  );
  const ngo = await authService.registerUser(
    registerSchema.parse({
      role: "NGO",
      organizationName: "Shelter 1",
      contactPerson: "NGO Lead",
      email: "n1@example.org",
      phone: "9999900002",
      password: "Password123!",
      address: "2nd Avenue, City",
      serviceArea: "Central Zone",
    }),
    db
  );
  const adminUser = await db.seedAdmin({
    fullName: "Admin One",
    email: "a1@example.org",
    password: "AdminPassword123!",
  });
  const adminToken = signAccessToken(adminUser).token;

  // Missing token -> 401
  const noAuthReq = { cookies: {}, headers: {} };
  const noAuthErr = await runMiddleware(authenticate, noAuthReq);
  assert.equal(noAuthErr.statusCode, 401);

  // Valid Bearer token authenticates DONOR
  const donorReq = {
    cookies: {},
    headers: { authorization: `Bearer ${donor.token}` },
  };
  assert.equal(await runMiddleware(authenticate, donorReq), null);
  assert.equal(donorReq.user.id, donor.user.id);

  // Role restriction: DONOR cannot access ADMIN or NGO routes
  const adminOnlyErr = await runMiddleware(authorizeRoles("ADMIN"), donorReq);
  assert.equal(adminOnlyErr.statusCode, 403);
  const ngoOnlyErr = await runMiddleware(authorizeRoles("NGO"), donorReq);
  assert.equal(ngoOnlyErr.statusCode, 403);

  // User data isolation: DONOR cannot read NGO user's private profile
  const crossUserReq = {
    ...donorReq,
    params: { id: ngo.user.id },
  };
  const ownerCheckErr = await runMiddleware(
    authorizeOwnerOrAdmin((r) => r.params.id),
    crossUserReq
  );
  assert.equal(ownerCheckErr.statusCode, 403);

  // Same user OR ADMIN can access user profile
  const selfReq = { ...donorReq, params: { id: donor.user.id } };
  assert.equal(
    await runMiddleware(authorizeOwnerOrAdmin((r) => r.params.id), selfReq),
    null
  );
  const adminReq = {
    cookies: {},
    headers: { authorization: `Bearer ${adminToken}` },
    params: { id: ngo.user.id },
  };
  assert.equal(await runMiddleware(authenticate, adminReq), null);
  assert.equal(
    await runMiddleware(authorizeOwnerOrAdmin((r) => r.params.id), adminReq),
    null
  );

  // Logout revokes token immediately
  await authService.revokeTokenIfPresent(donor.token, db);
  const postLogoutErr = await runMiddleware(authenticate, {
    cookies: {},
    headers: { authorization: `Bearer ${donor.token}` },
  });
  assert.equal(postLogoutErr.statusCode, 401);
  assert.equal(postLogoutErr.code, "TOKEN_REVOKED");
});

test("Profile update and account status suspension/deactivation work safely", async () => {
  const db = createTestPrismaDouble();
  const authenticate = createAuthenticateMiddleware(db);

  const vol = await authService.registerUser(
    registerSchema.parse({
      role: "VOLUNTEER",
      fullName: "Vol User",
      email: "vol@example.org",
      phone: "9999900003",
      password: "Password123!",
      serviceArea: "South Zone",
      isAvailable: true,
    }),
    db
  );

  // Update own volunteer profile
  const updated = await userService.updateOwnProfile(
    vol.user,
    updateProfileSchema.parse({
      fullName: "Vol Updated",
      volunteerProfile: { isAvailable: false, serviceArea: "North Zone" },
    }),
    db
  );
  assert.equal(updated.fullName, "Vol Updated");
  assert.equal(updated.volunteerProfile.isAvailable, false);
  assert.equal(updated.volunteerProfile.serviceArea, "North Zone");

  // Deactivate own account invalidates existing JWT and blocks subsequent login
  await userService.deactivateOwnAccount(
    vol.user,
    { jti: "jti-test", exp: Math.floor(Date.now() / 1000) + 3600 },
    db
  );

  const authAfterDeactivate = await runMiddleware(authenticate, {
    cookies: {},
    headers: { authorization: `Bearer ${vol.token}` },
  });
  assert.equal(authAfterDeactivate.statusCode, 401);

  await assert.rejects(
    () =>
      authService.loginUser(
        { email: "vol@example.org", password: "Password123!" },
        db
      ),
    (err) => err.statusCode === 403 && err.code === "ACCOUNT_INACTIVE"
  );
});

test("validateRequest and errorHandler enforce clean validation errors without crashing", () => {
  const req = {
    body: { role: "DONOR", email: "bad-email" },
    query: {},
    params: {},
    requestId: "test-req",
    method: "POST",
    originalUrl: "/api/v1/auth/register",
  };
  let capturedErr = null;
  validateRequest({ body: registerSchema })(req, {}, (err) => {
    capturedErr = err;
  });
  assert.equal(capturedErr.statusCode, 400);
  assert.equal(capturedErr.code, "VALIDATION_ERROR");

  let statusOut = 0;
  let bodyOut = null;
  errorHandler(
    capturedErr,
    req,
    {
      status(c) {
        statusOut = c;
        return this;
      },
      json(p) {
        bodyOut = p;
      },
    },
    () => {}
  );
  assert.equal(statusOut, 400);
  assert.equal(bodyOut.success, false);
  assert.equal(bodyOut.error.code, "VALIDATION_ERROR");
});
