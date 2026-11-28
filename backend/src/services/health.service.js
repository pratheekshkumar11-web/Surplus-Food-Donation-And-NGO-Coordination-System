import { checkDatabaseHealth } from "../config/database.js";
import env from "../config/env.js";

/**
 * Gather runtime and PostgreSQL connectivity status for the health endpoint.
 */
export async function getHealthStatus({ includeDetails = true } = {}) {
  const database = await checkDatabaseHealth();
  const isHealthy = database.status === "connected";

  const payload = {
    service: "surplus-food-donation-api",
    apiVersion: "v1",
    status: isHealthy ? "ok" : "degraded",
    database,
    timestamp: new Date().toISOString(),
  };

  if (includeDetails) {
    payload.environment = env.nodeEnv;
    payload.uptimeSeconds = Math.floor(process.uptime());
  }

  return { isHealthy, payload };
}
