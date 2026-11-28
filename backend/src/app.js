import cookieParser from "cookie-parser";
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

// Allow credentials so HttpOnly authentication cookies work across Vite <-> Express.
app.use(
  cors({
    origin: env.clientOrigin,
    credentials: true,
  })
);

// Parse cookies, JSON, and form-encoded payloads.
app.use(cookieParser());
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

// Serve validated uploaded food images safely.
app.use(
  "/uploads",
  express.static(env.uploadsDir, {
    setHeaders(res) {
      res.setHeader("X-Content-Type-Options", "nosniff");
    },
  })
);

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
