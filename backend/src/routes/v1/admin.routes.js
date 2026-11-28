import { Router } from "express";
import {
  listUsers,
  updateUserStatus,
  verifyNgo,
} from "../../controllers/admin.controller.js";
import {
  authenticate,
  authorizeRoles,
} from "../../middleware/auth.middleware.js";
import { validateRequest } from "../../middleware/validate.middleware.js";
import {
  adminUpdateUserStatusSchema,
  adminVerifyNgoSchema,
  ngoProfileIdParamSchema,
  userIdParamSchema,
} from "../../validators/user.validator.js";

const router = Router();

// Strictly restrict all /api/v1/admin/* endpoints to ADMIN accounts.
router.use(authenticate, authorizeRoles("ADMIN"));

router.get("/users", listUsers);
router.patch(
  "/users/:id/status",
  validateRequest({
    params: userIdParamSchema,
    body: adminUpdateUserStatusSchema,
  }),
  updateUserStatus
);
router.patch(
  "/ngos/:ngoProfileId/verification",
  validateRequest({
    params: ngoProfileIdParamSchema,
    body: adminVerifyNgoSchema,
  }),
  verifyNgo
);

export default router;
