import { Router } from "express";
import healthRoutes from "./health.routes.js";

const router = Router();

// Version 1 API routes (/api/v1/*)
router.use("/health", healthRoutes);

export default router;
