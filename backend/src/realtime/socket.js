import { Server } from "socket.io";
import { prisma } from "../config/database.js";
import env from "../config/env.js";
import { isUserAuthorizedForDelivery } from "../utils/deliverySerializer.js";
import { verifyAccessToken } from "../utils/jwt.js";
import { logger } from "../utils/logger.js";
import { locationUpdateSchema } from "../validators/delivery.validator.js";

let ioInstance = null;

function parseCookies(cookieHeader = "") {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== "string") {
    return cookies;
  }

  for (const pair of cookieHeader.split(";")) {
    const idx = pair.indexOf("=");
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

function extractSocketToken(socket) {
  const authHeader = socket.handshake.headers?.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }

  if (typeof socket.handshake.auth?.token === "string" && socket.handshake.auth.token) {
    return socket.handshake.auth.token.trim();
  }

  const cookies = parseCookies(socket.handshake.headers?.cookie);
  return cookies[env.authCookieName] || null;
}

/**
 * Initialize Socket.IO server on the existing Node HTTP server with authenticated
 * cookie/JWT handshake and per-delivery participant room authorization.
 */
export function initSocketServer(httpServer, { db = prisma, onLocationUpdate, onLocationStop } = {}) {
  const io = new Server(httpServer, {
    cors: {
      origin: env.clientOrigin,
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    try {
      const token = extractSocketToken(socket);
      if (!token) {
        return next(new Error("UNAUTHORIZED"));
      }

      const payload = verifyAccessToken(token);
      if (!payload?.sub || !payload?.jti) {
        return next(new Error("INVALID_TOKEN"));
      }

      const [revoked, user] = await Promise.all([
        db.revokedToken.findUnique({ where: { jti: payload.jti } }),
        db.user.findUnique({
          where: { id: payload.sub },
          include: {
            donorProfile: true,
            ngoProfile: true,
            volunteerProfile: true,
          },
        }),
      ]);

      if (
        revoked ||
        !user ||
        !user.isActive ||
        user.accountStatus !== "ACTIVE" ||
        user.tokenVersion !== (payload.tokenVersion ?? 0)
      ) {
        return next(new Error("UNAUTHORIZED"));
      }

      socket.data.user = user;
      socket.join(`user:${user.id}`);
      return next();
    } catch {
      return next(new Error("UNAUTHORIZED"));
    }
  });

  io.on("connection", (socket) => {
    const user = socket.data.user;

    socket.on("delivery:join", async (payload, ack) => {
      try {
        const deliveryId = String(payload?.deliveryId || "").trim();
        if (!deliveryId) {
          ack?.({ ok: false, error: "deliveryId is required" });
          return;
        }

        const delivery = await db.delivery.findUnique({
          where: { id: deliveryId },
          include: {
            donation: { select: { donorProfileId: true } },
            donationRequest: { select: { ngoProfileId: true } },
          },
        });

        if (!delivery) {
          ack?.({ ok: false, error: "Delivery not found" });
          return;
        }

        if (!isUserAuthorizedForDelivery(user, delivery)) {
          ack?.({
            ok: false,
            error: "Forbidden: you are not an authorized participant for this delivery",
          });
          return;
        }

        const room = `delivery:${deliveryId}`;
        await socket.join(room);
        ack?.({ ok: true, room, deliveryId });
      } catch (error) {
        ack?.({ ok: false, error: error.message || "Unable to join delivery room" });
      }
    });

    socket.on("delivery:leave", async (payload, ack) => {
      const deliveryId = String(payload?.deliveryId || "").trim();
      if (deliveryId) {
        await socket.leave(`delivery:${deliveryId}`);
      }
      ack?.({ ok: true });
    });

    socket.on("delivery:location_update", async (payload, ack) => {
      try {
        const deliveryId = String(payload?.deliveryId || "").trim();
        if (!deliveryId) {
          ack?.({ ok: false, error: "deliveryId is required" });
          return;
        }

        const parsed = locationUpdateSchema.safeParse({
          latitude: payload?.latitude,
          longitude: payload?.longitude,
          heading: payload?.heading,
          speedKmh: payload?.speedKmh,
          consent: payload?.consent,
        });

        if (!parsed.success) {
          ack?.({
            ok: false,
            error: parsed.error.issues[0]?.message || "Invalid location coordinates",
          });
          return;
        }

        if (typeof onLocationUpdate === "function") {
          const result = await onLocationUpdate(user, deliveryId, parsed.data);
          ack?.({ ok: true, delivery: result });
          return;
        }

        ack?.({ ok: false, error: "Location handler unavailable" });
      } catch (error) {
        ack?.({ ok: false, error: error.message || "Unable to update live location" });
      }
    });

    socket.on("delivery:location_stop", async (payload, ack) => {
      try {
        const deliveryId = String(payload?.deliveryId || "").trim();
        if (!deliveryId) {
          ack?.({ ok: false, error: "deliveryId is required" });
          return;
        }

        if (typeof onLocationStop === "function") {
          const result = await onLocationStop(user, deliveryId);
          ack?.({ ok: true, delivery: result });
          return;
        }

        ack?.({ ok: false, error: "Stop handler unavailable" });
      } catch (error) {
        ack?.({ ok: false, error: error.message || "Unable to stop location sharing" });
      }
    });
  });

  ioInstance = io;
  logger.info("Socket.IO real-time delivery gateway initialized");
  return io;
}

export function setSocketServer(io) {
  ioInstance = io;
}

export function getSocketServer() {
  return ioInstance;
}

export function emitDeliveryEvent(deliveryId, eventName, payload) {
  if (!ioInstance || !deliveryId) return;
  ioInstance.to(`delivery:${deliveryId}`).emit(eventName, payload);
}

export function emitUserEvent(userId, eventName, payload) {
  if (!ioInstance || !userId) return;
  ioInstance.to(`user:${userId}`).emit(eventName, payload);
}

export async function closeSocketServer() {
  if (!ioInstance) return;
  const instance = ioInstance;
  ioInstance = null;
  await new Promise((resolve) => {
    instance.close(() => resolve());
  });
}
