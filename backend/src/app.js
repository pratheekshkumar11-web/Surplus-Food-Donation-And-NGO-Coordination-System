import cors from "cors";
import express from "express";
import env from "./config/env.js";
import { errorHandler, notFoundHandler } from "./middleware/error.middleware.js";
import apiRoutes from "./routes/index.js";

const app = express();

// Allow requests from the React frontend origin.
app.use(
  cors({
    origin: env.clientOrigin,
  })
);

// Parse JSON and form-encoded request payloads.
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Root API status response.
app.get("/", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Surplus Food Donation & NGO Coordination System API",
    healthCheck: "/api/health",
  });
});

// Mount API routes under /api.
app.use("/api", apiRoutes);

// 404 and centralized error handling.
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
