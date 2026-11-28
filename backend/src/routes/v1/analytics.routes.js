import { Router } from "express";
import { getImpactSummary } from "../../controllers/analytics.controller.js";
import { optionalAuthenticate } from "../../middleware/auth.middleware.js";

const router = Router();

router.get("/impact", optionalAuthenticate, getImpactSummary);

export default router;
