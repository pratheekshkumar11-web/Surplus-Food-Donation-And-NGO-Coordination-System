import env from "../config/env.js";

/**
 * Gather basic runtime health metrics for the Express API server.
 */
export function getHealthStatus() {
  return {
    service: "surplus-food-donation-api",
    status: "ok",
    environment: env.nodeEnv,
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  };
}
