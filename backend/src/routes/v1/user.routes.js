import { Router } from "express";
import {
  deactivateMyAccount,
  getMyProfile,
  getUserProfileById,
  updateMyProfile,
} from "../../controllers/user.controller.js";
import {
  authenticate,
  authorizeOwnerOrAdmin,
} from "../../middleware/auth.middleware.js";
import { validateRequest } from "../../middleware/validate.middleware.js";
import {
  deactivateOwnAccountSchema,
  updateProfileSchema,
  userIdParamSchema,
} from "../../validators/user.validator.js";

const router = Router();

router.use(authenticate);

router.get("/me", getMyProfile);
router.patch("/me", validateRequest({ body: updateProfileSchema }), updateMyProfile);
router.patch(
  "/me/status",
  validateRequest({ body: deactivateOwnAccountSchema }),
  deactivateMyAccount
);

router.get(
  "/:id",
  validateRequest({ params: userIdParamSchema }),
  authorizeOwnerOrAdmin((req) => req.validated.params.id),
  getUserProfileById
);

export default router;
