import crypto from "node:crypto";
import QRCode from "qrcode";
import env from "../config/env.js";
import { AppError } from "./AppError.js";

const QR_PREFIX = "SFQR1";
const VALID_PURPOSES = new Set(["PICKUP", "DELIVERY"]);

function deriveAesKey(customSecret) {
  const secret =
    customSecret ||
    env.qrTokenSecret ||
    process.env.QR_TOKEN_SECRET ||
    env.jwtSecret ||
    process.env.JWT_SECRET;

  if (!secret) {
    throw new AppError(
      "QR token service misconfigured: JWT_SECRET or QR_TOKEN_SECRET must be set",
      500,
      "SERVER_CONFIG_ERROR"
    );
  }

  return crypto.createHash("sha256").update(secret).digest();
}

export function hashQrToken(rawToken) {
  return crypto.createHash("sha256").update(String(rawToken)).digest("hex");
}

export function formatQrPayload({ purpose, deliveryId, token }) {
  return `${QR_PREFIX}:${purpose}:${deliveryId}:${token}`;
}

export function encryptQrToken(rawToken, secretOverride) {
  const key = deriveAesKey(secretOverride);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(String(rawToken), "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64url")}:${tag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

export function decryptQrToken(ciphertext, secretOverride) {
  if (!ciphertext || typeof ciphertext !== "string") {
    return null;
  }

  const parts = ciphertext.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") {
    return null;
  }

  try {
    const key = deriveAesKey(secretOverride);
    const iv = Buffer.from(parts[1], "base64url");
    const tag = Buffer.from(parts[2], "base64url");
    const encrypted = Buffer.from(parts[3], "base64url");

    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString(
      "utf8"
    );
  } catch {
    return null;
  }
}

/**
 * Generate a 256-bit cryptographically random single-use QR token bundle
 * (SHA-256 hash for replay-safe DB checks + AES-256-GCM ciphertext for authorized holder display).
 */
export function generateQrTokenBundle({
  deliveryId,
  purpose,
  secretOverride,
}) {
  if (!VALID_PURPOSES.has(purpose)) {
    throw new AppError(
      `Invalid QR token purpose: ${purpose}`,
      400,
      "INVALID_QR_PURPOSE"
    );
  }

  const rawToken = crypto.randomBytes(32).toString("base64url");
  return {
    purpose,
    deliveryId,
    rawToken,
    payload: formatQrPayload({ purpose, deliveryId, token: rawToken }),
    tokenHash: hashQrToken(rawToken),
    tokenCiphertext: encryptQrToken(rawToken, secretOverride),
  };
}

/**
 * Build scannable PNG data URL + signed string payload for the authorized QR holder.
 */
export async function buildQrDisplayObject({
  deliveryId,
  purpose,
  tokenCiphertext,
  issuedAt,
  secretOverride,
}) {
  const rawToken = decryptQrToken(tokenCiphertext, secretOverride);
  if (!rawToken) {
    return null;
  }

  const payload = formatQrPayload({ purpose, deliveryId, token: rawToken });
  const dataUrl = await QRCode.toDataURL(payload, {
    width: 240,
    margin: 2,
    errorCorrectionLevel: "M",
  });

  return {
    purpose,
    deliveryId,
    payload,
    dataUrl,
    issuedAt: issuedAt ?? null,
    singleUse: true,
  };
}

/**
 * Parse a scanned or submitted QR payload strictly.
 * Rejects donation IDs or delivery IDs submitted without the cryptographic token.
 */
export function parseQrSubmission(rawInput) {
  if (!rawInput) {
    throw AppError.badRequest(
      "A signed single-use QR payload is required",
      [],
      "INVALID_QR_PAYLOAD"
    );
  }

  if (typeof rawInput === "object" && !Array.isArray(rawInput)) {
    const purpose = String(rawInput.purpose || "").toUpperCase();
    const deliveryId = String(rawInput.deliveryId || "").trim();
    const token = String(rawInput.token || "").trim();

    if (!token) {
      throw AppError.badRequest(
        "QR code does not contain a verifiable single-use cryptographic token; donation or delivery IDs alone are never accepted",
        [],
        "INVALID_QR_TOKEN"
      );
    }
    return { purpose, deliveryId, token };
  }

  const trimmed = String(rawInput).trim();
  if (!trimmed) {
    throw AppError.badRequest(
      "QR payload cannot be blank",
      [],
      "INVALID_QR_PAYLOAD"
    );
  }

  if (trimmed.startsWith("{")) {
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw AppError.badRequest(
        "Malformed JSON QR payload",
        [],
        "INVALID_QR_PAYLOAD"
      );
    }
    return parseQrSubmission(parsed);
  }

  const parts = trimmed.split(":");
  if (parts.length !== 4 || parts[0] !== QR_PREFIX) {
    throw AppError.badRequest(
      "Invalid QR token format; a verifiable single-use confirmation QR code is required (donation IDs alone are rejected)",
      [],
      "INVALID_QR_TOKEN"
    );
  }

  const [, purposeRaw, deliveryId, token] = parts;
  const purpose = String(purposeRaw || "").toUpperCase();

  if (!VALID_PURPOSES.has(purpose) || !deliveryId || !token || token.length < 16) {
    throw AppError.badRequest(
      "Invalid or incomplete QR confirmation token",
      [],
      "INVALID_QR_TOKEN"
    );
  }

  return { purpose, deliveryId, token };
}

/**
 * Verify purpose, delivery binding, and timing-safe SHA-256 token equality.
 */
export function verifyQrSubmission({
  qrPayload,
  expectedDeliveryId,
  expectedPurpose,
  expectedTokenHash,
}) {
  if (!expectedTokenHash) {
    throw AppError.conflict(
      `${expectedPurpose === "PICKUP" ? "Pickup" : "Delivery"} QR token is not active or has already been consumed`
    );
  }

  const parsed = parseQrSubmission(qrPayload);

  if (parsed.purpose !== expectedPurpose) {
    throw AppError.badRequest(
      `QR purpose mismatch: expected ${expectedPurpose} confirmation QR code`,
      [],
      "QR_PURPOSE_MISMATCH"
    );
  }

  if (parsed.deliveryId && parsed.deliveryId !== expectedDeliveryId) {
    throw AppError.forbidden(
      "QR token belongs to a different delivery assignment"
    );
  }

  const actualHashHex = hashQrToken(parsed.token);
  const actualBuf = Buffer.from(actualHashHex, "hex");
  const expectedBuf = Buffer.from(expectedTokenHash, "hex");

  if (
    actualBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(actualBuf, expectedBuf)
  ) {
    throw new AppError(
      "Invalid QR verification token; forged or expired QR codes cannot confirm handoff",
      403,
      "INVALID_QR_TOKEN"
    );
  }

  return parsed;
}
