import env from "../config/env.js";
import * as authService from "../services/auth.service.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  extractTokenFromRequest,
  getAuthCookieOptions,
  getClearAuthCookieOptions,
} from "../utils/jwt.js";
import { serializeUser } from "../utils/userSerializer.js";

/**
 * POST /api/v1/auth/register
 */
export const register = asyncHandler(async (req, res) => {
  const { user, token } = await authService.registerUser(req.validated.body);

  res.cookie(env.authCookieName, token, getAuthCookieOptions());

  return sendSuccess(res, {
    statusCode: 201,
    message: "Account registered successfully",
    data: {
      user,
      authMethod: "httpOnly_cookie",
    },
  });
});

/**
 * POST /api/v1/auth/login
 */
export const login = asyncHandler(async (req, res) => {
  const { user, token } = await authService.loginUser(req.validated.body);

  res.cookie(env.authCookieName, token, getAuthCookieOptions());

  return sendSuccess(res, {
    statusCode: 200,
    message: "Logged in successfully",
    data: {
      user,
      authMethod: "httpOnly_cookie",
    },
  });
});

/**
 * POST /api/v1/auth/logout
 */
export const logout = asyncHandler(async (req, res) => {
  const rawToken = extractTokenFromRequest(req);
  await authService.revokeTokenIfPresent(rawToken);

  res.clearCookie(env.authCookieName, getClearAuthCookieOptions());

  return sendSuccess(res, {
    statusCode: 200,
    message: "Logged out successfully",
  });
});

/**
 * GET /api/v1/auth/me
 */
export const getMe = asyncHandler(async (req, res) => {
  return sendSuccess(res, {
    statusCode: 200,
    message: "Authenticated user profile retrieved",
    data: {
      user: serializeUser(req.user),
    },
  });
});
