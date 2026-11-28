import { Router } from "express";
import adminRoutes from "./admin.routes.js";
import analyticsRoutes from "./analytics.routes.js";
import authRoutes from "./auth.routes.js";
import deliveryRoutes from "./delivery.routes.js";
import donationRoutes from "./donation.routes.js";
import healthRoutes from "./health.routes.js";
import notificationRoutes from "./notification.routes.js";
import recommendationRoutes from "./recommendation.routes.js";
import roleRoutes from "./role.routes.js";
import userRoutes from "./user.routes.js";

const router = Router();

// Version 1 API routes (/api/v1/*)
router.use("/health", healthRoutes);
router.use("/auth", authRoutes);
router.use("/users", userRoutes);
router.use("/donations", donationRoutes);
router.use("/deliveries", deliveryRoutes);
router.use("/recommendations", recommendationRoutes);
router.use("/notifications", notificationRoutes);
router.use("/analytics", analyticsRoutes);
router.use("/admin", adminRoutes);
router.use("/", roleRoutes);

export default router;
