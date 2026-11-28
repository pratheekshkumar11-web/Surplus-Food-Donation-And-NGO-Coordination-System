import http from "node:http";
import app from "./app.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import env from "./config/env.js";
import {
  startExpiryScheduler,
  stopExpiryScheduler,
} from "./jobs/expiry.job.js";
import { closeSocketServer, initSocketServer } from "./realtime/socket.js";
import {
  stopLocationSharing,
  updateVolunteerLocation,
} from "./services/delivery.service.js";
import { logger } from "./utils/logger.js";

const server = http.createServer(app);
initSocketServer(server, {
  onLocationUpdate: updateVolunteerLocation,
  onLocationStop: stopLocationSharing,
});

async function startServer() {
  // Attempt initial DB connection; if offline, server starts in degraded mode
  // so /api/v1/health can report 503 gracefully instead of crashing.
  const dbStatus = await connectDatabase();

  if (dbStatus.connected) {
    startExpiryScheduler();
  }

  server.listen(env.port, () => {
    logger.info(
      `Server running in ${env.nodeEnv} mode at http://localhost:${env.port}`
    );
    logger.info(
      `Health check endpoint: http://localhost:${env.port}/api/v1/health`
    );
  });
}

async function shutdown(signal) {
  logger.info(`Received ${signal}. Closing HTTP server, Socket.IO, and database pool...`);
  stopExpiryScheduler();
  await closeSocketServer();
  server.close(async () => {
    await disconnectDatabase();
    process.exit(0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

startServer();
