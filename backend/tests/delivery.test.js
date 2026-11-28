import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import test from "node:test";
import { io as ioClient } from "../../frontend/node_modules/socket.io-client/build/esm/index.js";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET =
  process.env.JWT_SECRET || "test-only-ephemeral-jwt-signing-key-32chars";

const { initSocketServer, closeSocketServer } = await import(
  "../src/realtime/socket.js"
);
const deliveryService = await import("../src/services/delivery.service.js");
const donationService = await import("../src/services/donation.service.js");
const { calculateDeliveryRoute } = await import(
  "../src/services/routing.service.js"
);
const { signAccessToken } = await import("../src/utils/jwt.js");

function createDeliveryTestPrismaDouble() {
  const users = new Map();
  const donorProfiles = new Map();
  const ngoProfiles = new Map();
  const volunteerProfiles = new Map();
  const donations = new Map();
  const donationRequests = new Map();
  const deliveries = new Map();
  const revokedTokens = new Map();
  const notifications = [];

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
        ? {
            ...don,
            donorProfile: dp ? { ...dp, user: dpUser } : null,
          }
        : null,
      donationRequest: req
        ? {
            ...req,
            ngoProfile: ngo ? { ...ngo, user: ngoUser } : null,
          }
        : null,
      volunteerProfile: vol
        ? {
            ...vol,
            user: volUser,
          }
        : null,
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
    const deliv = [...deliveries.values()].find((d) => d.donationId === row.id) || null;
    return {
      ...row,
      donorProfile: dp ? { ...dp, user: dpUser } : null,
      requests: reqs,
      delivery: deliv,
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
        phone: "9999911111",
        role: "DONOR",
        accountStatus: "ACTIVE",
        isActive: true,
        tokenVersion: 0,
      };
      const dp = {
        id: donorProfileId,
        userId,
        organizationName: orgName,
        donorType: "Kitchen",
        address: "12th Main Road, Indiranagar",
        neighborhood: "Indiranagar",
        city: "Bengaluru",
        latitude: coords.latitude ?? 12.9784,
        longitude: coords.longitude ?? 77.6408,
      };
      users.set(userId, user);
      donorProfiles.set(donorProfileId, dp);
      return { ...user, donorProfile: dp };
    },
    seedNgo(fullName, email, orgName, coords = {}) {
      const userId = crypto.randomUUID();
      const ngoProfileId = crypto.randomUUID();
      const user = {
        id: userId,
        fullName,
        email,
        phone: "9999922222",
        role: "NGO",
        accountStatus: "ACTIVE",
        isActive: true,
        tokenVersion: 0,
      };
      const np = {
        id: ngoProfileId,
        userId,
        organizationName: orgName,
        contactPerson: fullName,
        verificationStatus: "VERIFIED",
        serviceArea: "Indiranagar & Domlur",
        address: "100ft Road, Domlur",
        neighborhood: "Domlur",
        city: "Bengaluru",
        latitude: coords.latitude ?? 12.9609,
        longitude: coords.longitude ?? 77.6387,
      };
      users.set(userId, user);
      ngoProfiles.set(ngoProfileId, np);
      return { ...user, ngoProfile: np };
    },
    seedVolunteer(fullName, email, overrides = {}) {
      const userId = crypto.randomUUID();
      const volunteerProfileId = crypto.randomUUID();
      const user = {
        id: userId,
        fullName,
        email,
        phone: "9999933333",
        role: "VOLUNTEER",
        accountStatus: "ACTIVE",
        isActive: true,
        tokenVersion: 0,
      };
      const vp = {
        id: volunteerProfileId,
        userId,
        vehicleType: overrides.vehicleType || "Electric Cargo Bike",
        address: "HAL 2nd Stage",
        serviceArea: "East Bengaluru",
        isAvailable: overrides.isAvailable ?? true,
        currentLatitude: null,
        currentLongitude: null,
      };
      users.set(userId, user);
      volunteerProfiles.set(volunteerProfileId, vp);
      return { ...user, volunteerProfile: vp };
    },
    seedAcceptedDonation(donorUser, ngoUser) {
      const donationId = crypto.randomUUID();
      const requestId = crypto.randomUUID();
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 4 * 3600 * 1000);
      const donation = {
        id: donationId,
        donorProfileId: donorUser.donorProfile.id,
        title: "Steamed Basmati Rice & Dal",
        category: "COOKED_MEALS",
        quantity: 60,
        quantityUnit: "portions",
        storageType: "HOT_INSULATED",
        pickupAddress: "12th Main Road, Indiranagar",
        neighborhood: "Indiranagar",
        latitude: donorUser.donorProfile.latitude,
        longitude: donorUser.donorProfile.longitude,
        preparedAt: now,
        pickupWindowStart: now,
        pickupWindowEnd: expiresAt,
        expiresAt,
        safetyChecklist: {
          hygienicallyPrepared: true,
          sealedPackaging: true,
          storedAtSafeTemp: true,
          withinSafeWindow: true,
        },
        status: "ACCEPTED",
        createdAt: now,
        updatedAt: now,
      };
      const request = {
        id: requestId,
        donationId,
        ngoProfileId: ngoUser.ngoProfile.id,
        requestedQuantity: 60,
        status: "APPROVED",
        respondedAt: now,
        createdAt: now,
        updatedAt: now,
      };
      donations.set(donationId, donation);
      donationRequests.set(requestId, request);
      return { donation, request };
    },
    revokedToken: {
      async findUnique({ where }) {
        return revokedTokens.get(where.jti) || null;
      },
    },
    user: {
      async findUnique({ where }) {
        const u = users.get(where.id);
        if (!u) return null;
        const dp = [...donorProfiles.values()].find((p) => p.userId === u.id) || null;
        const np = [...ngoProfiles.values()].find((p) => p.userId === u.id) || null;
        const vp = [...volunteerProfiles.values()].find((p) => p.userId === u.id) || null;
        return { ...u, donorProfile: dp, ngoProfile: np, volunteerProfile: vp };
      },
    },
    volunteerProfile: {
      async update({ where, data }) {
        const vp = volunteerProfiles.get(where.id);
        if (!vp) return null;
        const next = { ...vp, ...data, updatedAt: new Date() };
        volunteerProfiles.set(where.id, next);
        return next;
      },
    },
    donation: {
      async findUnique({ where }) {
        return hydrateDonation(donations.get(where.id));
      },
      async updateMany({ where, data }) {
        let count = 0;
        for (const [id, row] of donations.entries()) {
          if (where.id && row.id !== where.id) continue;
          if (where.donorProfileId && row.donorProfileId !== where.donorProfileId) continue;
          if (typeof where.status === "string" && row.status !== where.status) continue;
          if (where.status?.in && !where.status.in.includes(row.status)) continue;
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
          if (where.id && row.id !== where.id) continue;
          if (where.donationId && row.donationId !== where.donationId) continue;
          if (where.status?.in && !where.status.in.includes(row.status)) continue;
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
          deliveryNotes: null,
          pickupChecklistNotes: null,
          volunteerRequestedAt: now,
          assignedAt: null,
          pickedUpAt: null,
          inTransitAt: null,
          deliveredAt: null,
          cancelledAt: null,
          estimatedDistanceKm: null,
          estimatedDurationSec: null,
          estimatedArrivalAt: null,
          routeProvider: null,
          routeGeometry: null,
          isSharingLocation: false,
          locationConsentGrantedAt: null,
          locationSharingStoppedAt: null,
          volunteerLatitude: null,
          volunteerLongitude: null,
          volunteerHeading: null,
          volunteerSpeedKmh: null,
          lastLocationAt: null,
          pickupTokenHash: null,
          pickupTokenCiphertext: null,
          pickupTokenIssuedAt: null,
          pickupTokenUsedAt: null,
          deliveryTokenHash: null,
          deliveryTokenCiphertext: null,
          deliveryTokenIssuedAt: null,
          deliveryTokenUsedAt: null,
          createdAt: now,
          updatedAt: now,
          ...data,
        };
        deliveries.set(row.id, row);
        return hydrateDelivery(row);
      },
      async findUnique({ where }) {
        let row = null;
        if (where.id) row = deliveries.get(where.id);
        else if (where.donationId) {
          row = [...deliveries.values()].find((d) => d.donationId === where.donationId);
        }
        return hydrateDelivery(row);
      },
      async findMany({ where } = {}) {
        return [...deliveries.values()]
          .filter((row) => {
            if (!where) return true;
            if (where.status && row.status !== where.status) return false;
            if (where.volunteerProfileId !== undefined && row.volunteerProfileId !== where.volunteerProfileId) {
              return false;
            }
            const don = donations.get(row.donationId);
            if (where.donation?.status && don?.status !== where.donation.status) return false;
            if (where.donation?.expiresAt?.gt && !(don?.expiresAt > where.donation.expiresAt.gt)) return false;
            if (where.donation?.donorProfileId && don?.donorProfileId !== where.donation.donorProfileId) return false;
            const req = donationRequests.get(row.donationRequestId);
            if (where.donationRequest?.ngoProfileId && req?.ngoProfileId !== where.donationRequest.ngoProfileId) {
              return false;
            }
            return true;
          })
          .map(hydrateDelivery);
      },
      async update({ where, data }) {
        const existing = deliveries.get(where.id);
        if (!existing) throw new Error("Delivery not found");
        const next = { ...existing, ...data, updatedAt: new Date() };
        deliveries.set(where.id, next);
        return hydrateDelivery(next);
      },
      async updateMany({ where, data }) {
        let count = 0;
        for (const [id, row] of deliveries.entries()) {
          if (where.id && row.id !== where.id) continue;
          if (where.volunteerProfileId !== undefined && row.volunteerProfileId !== where.volunteerProfileId) continue;
          if (typeof where.status === "string" && row.status !== where.status) continue;
          if (where.status?.in && !where.status.in.includes(row.status)) continue;
          if (where.pickupTokenHash !== undefined && row.pickupTokenHash !== where.pickupTokenHash) continue;
          if (where.pickupTokenUsedAt === null && row.pickupTokenUsedAt !== null) continue;
          if (where.deliveryTokenHash !== undefined && row.deliveryTokenHash !== where.deliveryTokenHash) continue;
          if (where.deliveryTokenUsedAt === null && row.deliveryTokenUsedAt !== null) continue;
          deliveries.set(id, { ...row, ...data, updatedAt: new Date() });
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

function mockOkRoutingFetch() {
  return async () => ({
    ok: true,
    status: 200,
    async json() {
      return {
        code: "Ok",
        routes: [
          {
            distance: 2850,
            duration: 540,
            geometry: {
              type: "LineString",
              coordinates: [
                [77.6408, 12.9784],
                [77.64, 12.97],
                [77.6387, 12.9609],
              ],
            },
          },
        ],
      };
    },
  });
}

test("Volunteer assignment and complete QR-verified workflow transition cleanly with role-scoped QR secrets", async () => {
  const db = createDeliveryTestPrismaDouble();
  const donor = db.seedDonor("Arjun", "donor@test.org", "Greenleaf Kitchen");
  const ngo = db.seedNgo("Meera", "ngo@test.org", "Hope Kitchen");
  const unrelatedNgo = db.seedNgo("Other", "other@test.org", "Other Pantry");
  const volunteer = db.seedVolunteer("Karthik", "vol@test.org");
  const { donation } = db.seedAcceptedDonation(donor, ngo);

  // Unrelated NGO cannot request a volunteer for someone else's accepted donation
  await assert.rejects(
    () =>
      deliveryService.requestVolunteerForDonation(
        unrelatedNgo,
        { donationId: donation.id },
        db,
        { fetchImpl: mockOkRoutingFetch() }
      ),
    (err) => err.statusCode === 403
  );

  // Receiving NGO requests volunteer
  const created = await deliveryService.requestVolunteerForDonation(
    ngo,
    { donationId: donation.id, deliveryNotes: "Ask security at Gate 2" },
    db,
    { fetchImpl: mockOkRoutingFetch() }
  );
  assert.equal(created.status, "ACCEPTED");
  assert.equal(created.pickupQr, undefined);

  // Duplicate request is blocked
  await assert.rejects(
    () =>
      deliveryService.requestVolunteerForDonation(
        ngo,
        { donationId: donation.id },
        db
      ),
    (err) => err.statusCode === 409
  );

  // Volunteer sees task in open queue (no QR secrets leaked)
  const queue = await deliveryService.listAvailableDeliveryTasks(volunteer, {}, db);
  assert.equal(queue.length, 1);
  assert.equal(queue[0].id, created.id);
  assert.equal(queue[0].pickupQr, undefined);

  // Volunteer accepts delivery task
  const assigned = await deliveryService.acceptDeliveryTask(
    volunteer,
    created.id,
    db,
    { fetchImpl: mockOkRoutingFetch() }
  );
  assert.equal(assigned.status, "VOLUNTEER_ASSIGNED");
  assert.equal(assigned.pickupQr, undefined); // Volunteer must NOT receive pickup secret
  assert.equal(assigned.deliveryQr, undefined); // Volunteer must NOT receive delivery secret
  assert.equal(assigned.etaProvided, true);
  assert.equal(assigned.estimatedDistanceKm, 2.85);
  assert.equal(assigned.routeGeometry.length, 3);

  // Donor receives Pickup QR (NOT Delivery QR); NGO receives Delivery QR (NOT Pickup QR)
  const donorView = await deliveryService.getDeliveryById(donor, created.id, db);
  const ngoView = await deliveryService.getDeliveryById(ngo, created.id, db);
  assert.ok(donorView.pickupQr?.payload);
  assert.ok(donorView.pickupQr?.dataUrl?.startsWith("data:image/png;base64,"));
  assert.equal(donorView.deliveryQr, undefined);
  assert.ok(ngoView.deliveryQr?.payload);
  assert.equal(ngoView.pickupQr, undefined);

  // Volunteer cannot skip straight to delivery or use raw donation ID as forged QR
  await assert.rejects(
    () =>
      deliveryService.confirmPickupWithQr(
        volunteer,
        created.id,
        { qrPayload: donation.id },
        db
      ),
    (err) => err.statusCode === 400
  );
  await assert.rejects(
    () =>
      deliveryService.confirmPickupWithQr(
        volunteer,
        created.id,
        { qrPayload: JSON.stringify({ donationId: donation.id }) },
        db
      ),
    (err) => err.statusCode === 400
  );
  // Cannot use delivery QR to confirm pickup
  await assert.rejects(
    () =>
      deliveryService.confirmPickupWithQr(
        volunteer,
        created.id,
        { qrPayload: ngoView.deliveryQr.payload },
        db
      ),
    (err) => err.statusCode === 400
  );

  // Confirm pickup with Donor's real single-use QR
  const pickedUp = await deliveryService.confirmPickupWithQr(
    volunteer,
    created.id,
    { qrPayload: donorView.pickupQr.payload, notes: "Cambro sealed at 64C" },
    db,
    { fetchImpl: mockOkRoutingFetch() }
  );
  assert.equal(pickedUp.status, "PICKUP_CONFIRMED");
  assert.equal(pickedUp.pickupQrStatus.confirmed, true);

  // Replay of pickup QR is rejected
  await assert.rejects(
    () =>
      deliveryService.confirmPickupWithQr(
        volunteer,
        created.id,
        { qrPayload: donorView.pickupQr.payload },
        db
      ),
    (err) => err.statusCode === 409
  );

  // Cannot confirm delivery before starting transit
  await assert.rejects(
    () =>
      deliveryService.confirmDeliveryWithQr(
        volunteer,
        created.id,
        { qrPayload: ngoView.deliveryQr.payload },
        db
      ),
    (err) => err.statusCode === 409
  );

  // Start transit (PICKUP_CONFIRMED -> IN_TRANSIT)
  const inTransit = await deliveryService.startDeliveryTransit(
    volunteer,
    created.id,
    db,
    { fetchImpl: mockOkRoutingFetch() }
  );
  assert.equal(inTransit.status, "IN_TRANSIT");

  // Confirm delivery with NGO's real single-use QR
  const completed = await deliveryService.confirmDeliveryWithQr(
    volunteer,
    created.id,
    { qrPayload: ngoView.deliveryQr.payload },
    db
  );
  assert.equal(completed.status, "DELIVERY_CONFIRMED");
  assert.equal(completed.deliveryQrStatus.confirmed, true);

  const finalDonation = await db.donation.findUnique({ where: { id: donation.id } });
  assert.equal(finalDonation.status, "DELIVERED");
  assert.equal(finalDonation.requests[0].status, "COMPLETED");

  // Replay of delivery QR is rejected
  await assert.rejects(
    () =>
      deliveryService.confirmDeliveryWithQr(
        volunteer,
        created.id,
        { qrPayload: ngoView.deliveryQr.payload },
        db
      ),
    (err) => err.statusCode === 409
  );
});

test("Prevents two volunteers from accepting the same delivery task concurrently", async () => {
  const db = createDeliveryTestPrismaDouble();
  const donor = db.seedDonor("Donor", "d2@test.org", "Bistro");
  const ngo = db.seedNgo("NGO", "n2@test.org", "Shelter");
  const vol1 = db.seedVolunteer("Volunteer One", "v1@test.org");
  const vol2 = db.seedVolunteer("Volunteer Two", "v2@test.org");
  const { donation } = db.seedAcceptedDonation(donor, ngo);

  const delivery = await deliveryService.requestVolunteerForDonation(
    ngo,
    { donationId: donation.id },
    db,
    { routingProvider: "disabled" }
  );

  const results = await Promise.allSettled([
    deliveryService.acceptDeliveryTask(vol1, delivery.id, db, {
      routingProvider: "disabled",
    }),
    deliveryService.acceptDeliveryTask(vol2, delivery.id, db, {
      routingProvider: "disabled",
    }),
  ]);

  const fulfilled = results.filter((r) => r.status === "fulfilled");
  const rejected = results.filter((r) => r.status === "rejected");

  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason.statusCode, 409);

  const winnerId = fulfilled[0].value.volunteerProfileId;
  const persisted = await db.delivery.findUnique({ where: { id: delivery.id } });
  assert.equal(persisted.volunteerProfileId, winnerId);
  assert.equal(persisted.status, "VOLUNTEER_ASSIGNED");
});

test("Real-time Socket.IO live location updates respect consent, authorization, stop-sharing, and completion cleanup", async () => {
  const db = createDeliveryTestPrismaDouble();
  const donor = db.seedDonor("Donor", "d3@test.org", "Cafe");
  const ngo = db.seedNgo("NGO", "n3@test.org", "Pantry");
  const intruder = db.seedNgo("Intruder NGO", "intruder@test.org", "Snooper NGO");
  const volunteer = db.seedVolunteer("Courier", "v3@test.org");
  const { donation } = db.seedAcceptedDonation(donor, ngo);

  const created = await deliveryService.requestVolunteerForDonation(
    ngo,
    { donationId: donation.id },
    db,
    { routingProvider: "disabled" }
  );
  await deliveryService.acceptDeliveryTask(volunteer, created.id, db, {
    routingProvider: "disabled",
  });

  // Location update without explicit consent fails
  await assert.rejects(
    () =>
      deliveryService.updateVolunteerLocation(
        volunteer,
        created.id,
        { latitude: 12.97, longitude: 77.64 },
        db
      ),
    (err) => err.statusCode === 403
  );

  // Spin up real HTTP + Socket.IO server bound to localhost ephemeral port
  const httpServer = http.createServer();
  initSocketServer(httpServer, {
    db,
    onLocationUpdate: (u, id, coords) =>
      deliveryService.updateVolunteerLocation(u, id, coords, db),
    onLocationStop: (u, id) =>
      deliveryService.stopLocationSharing(u, id, db),
  });
  await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  const port = httpServer.address().port;
  const serverUrl = `http://127.0.0.1:${port}`;

  const donorToken = signAccessToken(donor).token;
  const volunteerToken = signAccessToken(volunteer).token;
  const intruderToken = signAccessToken(intruder).token;

  const donorSocket = ioClient(serverUrl, {
    auth: { token: donorToken },
    transports: ["websocket"],
  });
  const volunteerSocket = ioClient(serverUrl, {
    auth: { token: volunteerToken },
    transports: ["websocket"],
  });
  const intruderSocket = ioClient(serverUrl, {
    auth: { token: intruderToken },
    transports: ["websocket"],
  });

  try {
    await Promise.all([
      new Promise((resolve) => donorSocket.on("connect", resolve)),
      new Promise((resolve) => volunteerSocket.on("connect", resolve)),
      new Promise((resolve) => intruderSocket.on("connect", resolve)),
    ]);

    // Unauthorized user is blocked from joining delivery room and from REST access
    const intruderJoin = await new Promise((resolve) => {
      intruderSocket.emit("delivery:join", { deliveryId: created.id }, resolve);
    });
    assert.equal(intruderJoin.ok, false);
    await assert.rejects(
      () => deliveryService.getDeliveryById(intruder, created.id, db),
      (err) => err.statusCode === 403
    );

    const donorJoin = await new Promise((resolve) => {
      donorSocket.emit("delivery:join", { deliveryId: created.id }, resolve);
    });
    assert.equal(donorJoin.ok, true);

    // Volunteer grants explicit consent and streams location via Socket.IO
    await deliveryService.startLocationSharing(
      volunteer,
      created.id,
      { consent: true },
      db
    );

    const locationEventPromise = new Promise((resolve) => {
      donorSocket.once("delivery:location_updated", resolve);
    });

    const updateAck = await new Promise((resolve) => {
      volunteerSocket.emit(
        "delivery:location_update",
        {
          deliveryId: created.id,
          latitude: 12.9742,
          longitude: 77.6401,
          speedKmh: 24,
        },
        resolve
      );
    });
    assert.equal(updateAck.ok, true);

    const locationEvent = await locationEventPromise;
    assert.equal(locationEvent.deliveryId, created.id);
    assert.equal(locationEvent.liveLocation.latitude, 12.9742);
    assert.equal(locationEvent.liveLocation.longitude, 77.6401);

    // Volunteer stops sharing location -> donor receives stop event and DB purges live coords
    const stopEventPromise = new Promise((resolve) => {
      donorSocket.once("delivery:location_stopped", resolve);
    });
    const stopAck = await new Promise((resolve) => {
      volunteerSocket.emit(
        "delivery:location_stop",
        { deliveryId: created.id },
        resolve
      );
    });
    assert.equal(stopAck.ok, true);
    const stopEvent = await stopEventPromise;
    assert.equal(stopEvent.deliveryId, created.id);

    const donorViewAfterStop = await deliveryService.getDeliveryById(
      donor,
      created.id,
      db
    );
    assert.equal(donorViewAfterStop.isSharingLocation, false);
    assert.equal(donorViewAfterStop.liveLocation, null);

    // Confirm delivery also stops active sharing if re-enabled
    await deliveryService.startLocationSharing(
      volunteer,
      created.id,
      { consent: true, latitude: 12.961, longitude: 77.639 },
      db
    );
    const donorView2 = await deliveryService.getDeliveryById(donor, created.id, db);
    const ngoView2 = await deliveryService.getDeliveryById(ngo, created.id, db);
    await deliveryService.confirmPickupWithQr(
      volunteer,
      created.id,
      { qrPayload: donorView2.pickupQr.payload },
      db,
      { routingProvider: "disabled" }
    );
    await deliveryService.startDeliveryTransit(volunteer, created.id, db, {
      routingProvider: "disabled",
    });

    const stopOnCompletePromise = new Promise((resolve) => {
      donorSocket.once("delivery:location_stopped", resolve);
    });
    const finalDelivery = await deliveryService.confirmDeliveryWithQr(
      volunteer,
      created.id,
      { qrPayload: ngoView2.deliveryQr.payload },
      db
    );
    await stopOnCompletePromise;
    assert.equal(finalDelivery.isSharingLocation, false);
    assert.equal(finalDelivery.liveLocation, null);

    // Cancelling an assigned donation also clears sharing
    const { donation: donCancel } = db.seedAcceptedDonation(donor, ngo);
    const dCancel = await deliveryService.requestVolunteerForDonation(
      ngo,
      { donationId: donCancel.id },
      db,
      { routingProvider: "disabled" }
    );
    await deliveryService.acceptDeliveryTask(volunteer, dCancel.id, db, {
      routingProvider: "disabled",
    });
    await deliveryService.startLocationSharing(
      volunteer,
      dCancel.id,
      { consent: true, latitude: 12.97, longitude: 77.64 },
      db
    );
    await donationService.cancelDonation(donor, donCancel.id, db);
    const cancelledState = await db.delivery.findUnique({
      where: { id: dCancel.id },
    });
    assert.equal(cancelledState.status, "CANCELLED");
    assert.equal(cancelledState.isSharingLocation, false);
    assert.equal(cancelledState.volunteerLatitude, null);
  } finally {
    donorSocket.disconnect();
    volunteerSocket.disconnect();
    intruderSocket.disconnect();
    await closeSocketServer();
    await new Promise((resolve) => httpServer.close(resolve));
  }
});

test("Routing service handles OSRM success, service outage fallback, and missing coordinates cleanly", async () => {
  const pickup = { latitude: 12.9784, longitude: 77.6408 };
  const dropoff = { latitude: 12.9609, longitude: 77.6387 };
  const fixedNow = new Date("2026-11-28T16:00:00.000Z");

  // 1. Healthy OSRM response
  const okRoute = await calculateDeliveryRoute(
    { pickup, dropoff },
    { now: fixedNow, fetchImpl: mockOkRoutingFetch() }
  );
  assert.equal(okRoute.routeSource, "OSRM");
  assert.equal(okRoute.etaProvided, true);
  assert.equal(okRoute.fallbackUsed, false);
  assert.equal(okRoute.estimatedDistanceKm, 2.85);
  assert.equal(okRoute.estimatedDurationSec, 540);
  assert.equal(okRoute.estimatedArrivalAt, "2026-11-28T16:09:00.000Z");
  assert.deepEqual(okRoute.polyline[0], [12.9784, 77.6408]);

  // 2. OSRM network timeout / outage fallback (NO fake ETA fabricated)
  const outageRoute = await calculateDeliveryRoute(
    { pickup, dropoff },
    {
      now: fixedNow,
      fetchImpl: async () => {
        throw new Error("ECONNREFUSED OSRM unreachable");
      },
    }
  );
  assert.equal(outageRoute.routeAvailable, true);
  assert.equal(outageRoute.routeSource, "FALLBACK_STRAIGHT_LINE");
  assert.equal(outageRoute.fallbackUsed, true);
  assert.equal(outageRoute.etaProvided, false);
  assert.equal(outageRoute.estimatedArrivalAt, null);
  assert.equal(outageRoute.estimatedDurationSec, null);
  assert.ok(outageRoute.estimatedDistanceKm > 0);
  assert.equal(outageRoute.polyline.length, 2);

  // 3. HTTP 503 failure fallback
  const httpErrRoute = await calculateDeliveryRoute(
    { pickup, dropoff },
    {
      now: fixedNow,
      fetchImpl: async () => ({ ok: false, status: 503 }),
    }
  );
  assert.equal(httpErrRoute.fallbackUsed, true);
  assert.equal(httpErrRoute.etaProvided, false);
  assert.equal(httpErrRoute.estimatedArrivalAt, null);

  // 4. Missing coordinates fallback
  const missingCoordsRoute = await calculateDeliveryRoute(
    { pickup, dropoff: null },
    { now: fixedNow, fetchImpl: mockOkRoutingFetch() }
  );
  assert.equal(missingCoordsRoute.routeAvailable, false);
  assert.equal(missingCoordsRoute.routeSource, "COORDINATES_MISSING");
  assert.equal(missingCoordsRoute.etaProvided, false);
  assert.deepEqual(missingCoordsRoute.polyline, []);
});
