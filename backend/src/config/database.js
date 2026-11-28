import { PrismaClient } from "@prisma/client";
import { logger, redactSecrets } from "../utils/logger.js";
import env from "./env.js";

const globalForPrisma = globalThis;

function createPrismaClient() {
  return new PrismaClient({
    log: env.nodeEnv === "development" ? ["warn", "error"] : ["error"],
  });
}

export const prisma = globalForPrisma.__prismaClient || createPrismaClient();

if (env.nodeEnv !== "production") {
  globalForPrisma.__prismaClient = prisma;
}

/**
 * Verify PostgreSQL connectivity on startup without crashing the process if
 * the database is temporarily offline or unconfigured.
 */
export async function connectDatabase() {
  if (!env.isDatabaseConfigured) {
    return {
      connected: false,
      configured: false,
      message: "DATABASE_URL is not configured",
    };
  }

  try {
    await prisma.$connect();
    await prisma.$queryRaw`SELECT 1`;
    logger.info("Connected to PostgreSQL via Prisma");
    return {
      connected: true,
      configured: true,
    };
  } catch (error) {
    const safeError = redactSecrets(error.message || "Unknown database error");
    logger.error("Initial PostgreSQL connection failed", {
      reason: safeError,
    });
    return {
      connected: false,
      configured: true,
      message: "Unable to connect to PostgreSQL",
    };
  }
}

/**
 * Run a lightweight SELECT 1 probe for the /api/v1/health endpoint.
 */
export async function checkDatabaseHealth() {
  if (!env.isDatabaseConfigured) {
    return {
      status: "disconnected",
      configured: false,
      message: "DATABASE_URL environment variable is not set",
    };
  }

  const startedAt = process.hrtime.bigint();

  try {
    await prisma.$queryRaw`SELECT 1`;
    const durationNs = Number(process.hrtime.bigint() - startedAt);
    const latencyMs = Number((durationNs / 1_000_000).toFixed(2));

    return {
      status: "connected",
      configured: true,
      latencyMs,
    };
  } catch (error) {
    const safeError = redactSecrets(error.message || "Database probe failed");
    logger.warn("Database health check failed", { reason: safeError });

    return {
      status: "disconnected",
      configured: true,
      message: "Database connection unavailable",
    };
  }
}

/**
 * Close Prisma's connection pool during graceful server shutdown.
 */
export async function disconnectDatabase() {
  try {
    await prisma.$disconnect();
    logger.info("Disconnected from PostgreSQL");
  } catch (error) {
    logger.warn("Error while disconnecting Prisma", {
      reason: redactSecrets(error.message || "Unknown error"),
    });
  }
}
