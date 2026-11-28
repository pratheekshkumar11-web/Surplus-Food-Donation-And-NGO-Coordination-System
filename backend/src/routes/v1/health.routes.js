import { Router } from "express";
import { z } from "zod";
import { checkHealth } from "../../controllers/health.controller.js";
import { validateRequest } from "../../middleware/validate.middleware.js";

const router = Router();

const healthQuerySchema = z.object({
  details: z
    .enum(["true", "false"])
    .optional(),
});

router.get("/", validateRequest({ query: healthQuerySchema }), checkHealth);

export default router;
