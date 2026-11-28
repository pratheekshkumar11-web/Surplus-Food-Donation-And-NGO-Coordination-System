import { Router } from "express";
import healthRoutes from "./health.routes.js";

const router = Router();

// Register route modules under /api
router.use("/health", healthRoutes);

export default router;
