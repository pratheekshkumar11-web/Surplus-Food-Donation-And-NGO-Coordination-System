import { Router } from "express";
import healthRoutes from "./v1/health.routes.js";
import v1Routes from "./v1/index.js";

const router = Router();

// Canonical versioned API routes
router.use("/v1", v1Routes);

// Backward-compatible unversioned health alias
router.use("/health", healthRoutes);

export default router;
