import env from "../config/env.js";
import * as userService from "../services/user.service.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { getClearAuthCookieOptions } from "../utils/jwt.js";
import { serializeUser } from "../utils/userSerializer.js";

/**
 * GET /api/v1/users/me
 */
export const getMyProfile = asyncHandler(async (req, res) => {
  return sendSuccess(res, {
    statusCode: 200,
    message: "Profile retrieved successfully",
    data: {
      user: serializeUser(req.user),
    },
  });
});

/**
 * GET /api/v1/users/:id
 * Protected by authorizeOwnerOrAdmin so users cannot read other users' private profiles.
 */
export const getUserProfileById = asyncHandler(async (req, res) => {
  const user = await userService.getUserProfileById(req.validated.params.id);

  return sendSuccess(res, {
    statusCode: 200,
    message: "User profile retrieved successfully",
    data: { user },
  });
});

/**
 * PATCH /api/v1/users/me
 */
export const updateMyProfile = asyncHandler(async (req, res) => {
  const user = await userService.updateOwnProfile(
    req.user,
    req.validated.body
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Profile updated successfully",
    data: { user },
  });
});

/**
 * PATCH /api/v1/users/me/status
 */
export const deactivateMyAccount = asyncHandler(async (req, res) => {
  const user = await userService.deactivateOwnAccount(req.user, req.auth);
  res.clearCookie(env.authCookieName, getClearAuthCookieOptions());

  return sendSuccess(res, {
    statusCode: 200,
    message: "Account deactivated successfully",
    data: { user },
  });
});
