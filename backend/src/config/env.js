import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";
import { logger } from "../utils/logger.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load backend/.env if present without overriding explicitly injected env vars.
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const postgresUrlPattern = /^postgres(ql)?:\/\/.+/i;

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    PORT: z.coerce
      .number()
      .int("PORT must be an integer")
      .min(1, "PORT must be between 1 and 65535")
      .max(65535, "PORT must be between 1 and 65535")
      .default(5000),
    CLIENT_ORIGIN: z
      .string()
      .trim()
      .url("CLIENT_ORIGIN must be a valid URL")
      .default("http://localhost:5173"),
    DATABASE_URL: z
      .string()
      .trim()
      .optional()
      .default("")
      .refine(
        (value) => value === "" || postgresUrlPattern.test(value),
        "DATABASE_URL must start with postgresql:// or postgres://"
      ),
    JWT_SECRET: z
      .string()
      .trim()
      .optional()
      .default("")
      .refine(
        (value) => value === "" || value.length >= 16,
        "JWT_SECRET must be at least 16 characters when configured"
      ),
    JWT_EXPIRES_IN: z.string().trim().optional().default("7d"),
    AUTH_COOKIE_NAME: z
      .string()
      .trim()
      .min(1)
      .optional()
      .default("sf_auth_token"),
    EXPIRY_SWEEP_INTERVAL_MS: z.coerce
      .number()
      .int()
      .min(5000)
      .optional()
      .default(60000),
    EXPIRY_WARNING_MINUTES: z.coerce
      .number()
      .int()
      .min(15)
      .max(1440)
      .optional()
      .default(120),
    ADMIN_SEED_NAME: z
      .string()
      .trim()
      .optional()
      .default("Platform Administrator"),
    ADMIN_SEED_EMAIL: z.string().trim().optional().default(""),
    ADMIN_SEED_PASSWORD: z.string().optional().default(""),
    QR_TOKEN_SECRET: z
      .string()
      .trim()
      .optional()
      .default("")
      .refine(
        (value) => value === "" || value.length >= 16,
        "QR_TOKEN_SECRET must be at least 16 characters when configured"
      ),
    ROUTING_PROVIDER: z
      .enum(["osrm", "disabled"])
      .optional()
      .default("osrm"),
    ROUTING_BASE_URL: z
      .string()
      .trim()
      .url("ROUTING_BASE_URL must be a valid URL")
      .optional()
      .default("https://router.project-osrm.org"),
    ROUTING_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(500)
      .max(20000)
      .optional()
      .default(5000),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production" && !data.DATABASE_URL) {
      ctx.addIssue({
        code: "custom",
        path: ["DATABASE_URL"],
        message: "DATABASE_URL is required in production mode",
      });
    }
    if (data.NODE_ENV === "production" && !data.JWT_SECRET) {
      ctx.addIssue({
        code: "custom",
        path: ["JWT_SECRET"],
        message: "JWT_SECRET is required in production mode",
      });
    }
  });

/**
 * Validate raw environment variables and return normalized configuration.
 * Never logs or hardcodes secret values.
 */
export function validateEnv(rawEnv = process.env) {
  const parsed = envSchema.safeParse({
    NODE_ENV: rawEnv.NODE_ENV || undefined,
    PORT: rawEnv.PORT || undefined,
    CLIENT_ORIGIN: rawEnv.CLIENT_ORIGIN || undefined,
    DATABASE_URL: rawEnv.DATABASE_URL ?? "",
    JWT_SECRET: rawEnv.JWT_SECRET ?? "",
    JWT_EXPIRES_IN: rawEnv.JWT_EXPIRES_IN || undefined,
    AUTH_COOKIE_NAME: rawEnv.AUTH_COOKIE_NAME || undefined,
    EXPIRY_SWEEP_INTERVAL_MS: rawEnv.EXPIRY_SWEEP_INTERVAL_MS || undefined,
    EXPIRY_WARNING_MINUTES: rawEnv.EXPIRY_WARNING_MINUTES || undefined,
    ADMIN_SEED_NAME: rawEnv.ADMIN_SEED_NAME || undefined,
    ADMIN_SEED_EMAIL: rawEnv.ADMIN_SEED_EMAIL ?? "",
    ADMIN_SEED_PASSWORD: rawEnv.ADMIN_SEED_PASSWORD ?? "",
    QR_TOKEN_SECRET: rawEnv.QR_TOKEN_SECRET ?? "",
    ROUTING_PROVIDER: rawEnv.ROUTING_PROVIDER || undefined,
    ROUTING_BASE_URL: rawEnv.ROUTING_BASE_URL || undefined,
    ROUTING_TIMEOUT_MS: rawEnv.ROUTING_TIMEOUT_MS || undefined,
  });

  if (!parsed.success) {
    const issues = parsed.error.issues.map(
      (issue) => `${issue.path.join(".") || "ENV"}: ${issue.message}`
    );
    throw new Error(`Invalid environment configuration:\n- ${issues.join("\n- ")}`);
  }

  const data = parsed.data;

  return {
    nodeEnv: data.NODE_ENV,
    port: data.PORT,
    clientOrigin: data.CLIENT_ORIGIN,
    databaseUrl: data.DATABASE_URL,
    isDatabaseConfigured: Boolean(data.DATABASE_URL),
    jwtSecret: data.JWT_SECRET,
    jwtSecretConfigured: Boolean(data.JWT_SECRET),
    jwtExpiresIn: data.JWT_EXPIRES_IN,
    authCookieName: data.AUTH_COOKIE_NAME,
    expirySweepIntervalMs: data.EXPIRY_SWEEP_INTERVAL_MS,
    expiryWarningMinutes: data.EXPIRY_WARNING_MINUTES,
    uploadsDir: path.resolve(__dirname, "../../uploads"),
    adminSeedName: data.ADMIN_SEED_NAME,
    adminSeedEmail: data.ADMIN_SEED_EMAIL,
    adminSeedPassword: data.ADMIN_SEED_PASSWORD,
    qrTokenSecret: data.QR_TOKEN_SECRET,
    routingProvider: data.ROUTING_PROVIDER,
    routingBaseUrl: data.ROUTING_BASE_URL,
    routingTimeoutMs: data.ROUTING_TIMEOUT_MS,
  };
}

let env;

try {
  env = validateEnv(process.env);
  if (!env.isDatabaseConfigured && env.nodeEnv !== "test") {
    logger.warn(
      "DATABASE_URL is not set. Set it in backend/.env to enable PostgreSQL connectivity."
    );
  }
  if (!env.jwtSecretConfigured && env.nodeEnv !== "test") {
    logger.warn(
      "JWT_SECRET is not set. Authentication routes require JWT_SECRET in backend/.env."
    );
  }
} catch (error) {
  logger.error(error.message);
  process.exit(1);
}

export default env;
