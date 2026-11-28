import http from "node:http";
import app from "./app.js";
import env from "./config/env.js";

// Create an HTTP server explicitly so Socket.IO can attach to it in a later phase.
const server = http.createServer(app);

server.listen(env.port, () => {
  console.log(
    `[Backend] Server running in ${env.nodeEnv} mode at http://localhost:${env.port}`
  );
  console.log(
    `[Backend] Health check endpoint: http://localhost:${env.port}/api/health`
  );
});

function shutdown(signal) {
  console.log(`[Backend] Received ${signal}. Closing server...`);
  server.close(() => {
    process.exit(0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
