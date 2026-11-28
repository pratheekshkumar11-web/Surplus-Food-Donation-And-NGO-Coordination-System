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
    JWT_SECRET: z.string().trim().optional().default(""),
    JWT_EXPIRES_IN: z.string().trim().optional().default("7d"),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production" && !data.DATABASE_URL) {
      ctx.addIssue({
        code: "custom",
        path: ["DATABASE_URL"],
        message: "DATABASE_URL is required in production mode",
      });
    }
    if (
      data.NODE_ENV === "production" &&
      data.JWT_SECRET &&
      data.JWT_SECRET.length < 16
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["JWT_SECRET"],
        message: "JWT_SECRET must be at least 16 characters in production",
      });
    }
  });

/**
 * Validate raw environment variables and return normalized configuration.
 * Never logs raw secret values on validation failure.
 */
export function validateEnv(rawEnv = process.env) {
  const parsed = envSchema.safeParse({
    NODE_ENV: rawEnv.NODE_ENV || undefined,
    PORT: rawEnv.PORT || undefined,
    CLIENT_ORIGIN: rawEnv.CLIENT_ORIGIN || undefined,
    DATABASE_URL: rawEnv.DATABASE_URL ?? "",
    JWT_SECRET: rawEnv.JWT_SECRET ?? "",
    JWT_EXPIRES_IN: rawEnv.JWT_EXPIRES_IN || undefined,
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
    jwtSecretConfigured: Boolean(data.JWT_SECRET),
    jwtExpiresIn: data.JWT_EXPIRES_IN,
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
} catch (error) {
  logger.error(error.message);
  process.exit(1);
}

export default env;
