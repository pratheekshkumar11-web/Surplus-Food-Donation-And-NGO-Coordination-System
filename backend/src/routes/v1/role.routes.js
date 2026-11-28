import { Router } from "express";
import {
  authenticate,
  authorizeRoles,
} from "../../middleware/auth.middleware.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { serializeUser } from "../../utils/userSerializer.js";

const router = Router();

router.get(
  "/donor/workspace",
  authenticate,
  authorizeRoles("DONOR", "ADMIN"),
  (req, res) => {
    return sendSuccess(res, {
      statusCode: 200,
      message: "Donor workspace access granted",
      data: {
        user: serializeUser(req.user),
      },
    });
  }
);

router.get(
  "/ngo/workspace",
  authenticate,
  authorizeRoles("NGO", "ADMIN"),
  (req, res) => {
    return sendSuccess(res, {
      statusCode: 200,
      message: "NGO workspace access granted",
      data: {
        user: serializeUser(req.user),
      },
    });
  }
);

router.get(
  "/volunteer/workspace",
  authenticate,
  authorizeRoles("VOLUNTEER", "ADMIN"),
  (req, res) => {
    return sendSuccess(res, {
      statusCode: 200,
      message: "Volunteer workspace access granted",
      data: {
        user: serializeUser(req.user),
      },
    });
  }
);

export default router;
