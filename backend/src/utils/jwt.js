import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import env from "../config/env.js";
import { AppError } from "./AppError.js";

function getJwtSecret() {
  if (!env.jwtSecret) {
    throw new AppError(
      "Authentication service misconfigured: JWT_SECRET is not set",
      500,
      "SERVER_CONFIG_ERROR"
    );
  }
  return env.jwtSecret;
}

/**
 * Convert duration strings like "7d", "24h", "30m", "60s" to milliseconds
 * so cookie maxAge matches JWT expiration.
 */
export function parseDurationToMs(durationStr = "7d") {
  const match = String(durationStr)
    .trim()
    .match(/^(\d+)(s|m|h|d)?$/i);
  if (!match) {
    return 7 * 24 * 60 * 60 * 1000;
  }

  const amount = Number(match[1]);
  const unit = (match[2] || "s").toLowerCase();
  const multipliers = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };

  return amount * (multipliers[unit] || 1000);
}

/**
 * Issue a signed JWT containing user ID, role, tokenVersion, and unique jti.
 */
export function signAccessToken(user) {
  const secret = getJwtSecret();
  const jti = crypto.randomUUID();

  const token = jwt.sign(
    {
      sub: user.id,
      role: user.role,
      tokenVersion: user.tokenVersion ?? 0,
      jti,
    },
    secret,
    {
      expiresIn: env.jwtExpiresIn,
      issuer: "surplus-food-coordination-api",
    }
  );

  return { token, jti };
}

/**
 * Verify a JWT signature, issuer, and expiration.
 */
export function verifyAccessToken(token) {
  const secret = getJwtSecret();

  try {
    return jwt.verify(token, secret, {
      issuer: "surplus-food-coordination-api",
    });
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      throw new AppError("Session expired; please log in again", 401, "TOKEN_EXPIRED");
    }
    throw new AppError("Invalid authentication token", 401, "INVALID_TOKEN");
  }
}

export function getAuthCookieOptions() {
  return {
    httpOnly: true,
    secure: env.nodeEnv === "production",
    sameSite: "lax",
    path: "/",
    maxAge: parseDurationToMs(env.jwtExpiresIn),
  };
}

export function getClearAuthCookieOptions() {
  return {
    httpOnly: true,
    secure: env.nodeEnv === "production",
    sameSite: "lax",
    path: "/",
  };
}

/**
 * Extract JWT from HttpOnly cookie first, or Authorization: Bearer fallback.
 */
export function extractTokenFromRequest(req) {
  const cookieToken = req.cookies?.[env.authCookieName];
  if (cookieToken && typeof cookieToken === "string") {
    return cookieToken;
  }

  const authHeader = req.headers?.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const bearerToken = authHeader.slice(7).trim();
    return bearerToken || null;
  }

  return null;
}
