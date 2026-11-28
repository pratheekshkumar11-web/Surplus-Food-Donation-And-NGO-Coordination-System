import cors from "cors";
import express from "express";
import env from "./config/env.js";
import { errorHandler, notFoundHandler } from "./middleware/error.middleware.js";
import { requestLogger } from "./middleware/logger.middleware.js";
import apiRoutes from "./routes/index.js";
import { sendSuccess } from "./utils/apiResponse.js";

const app = express();

// Attach request IDs and log all incoming requests and durations.
app.use(requestLogger);

// Enable Cross-Origin Resource Sharing for the Vite frontend.
app.use(
  cors({
    origin: env.clientOrigin,
  })
);

// Parse incoming JSON and form-encoded request bodies.
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

// Root endpoint announcing the current API version and health endpoint.
app.get("/", (_req, res) => {
  return sendSuccess(res, {
    statusCode: 200,
    message: "Surplus Food Donation & NGO Coordination System API",
    data: {
      apiVersion: "v1",
      healthCheck: "/api/v1/health",
    },
  });
});

// Mount API routes (/api/v1/* and legacy /api/health).
app.use("/api", apiRoutes);

// Centralized 404 and error handling.
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
