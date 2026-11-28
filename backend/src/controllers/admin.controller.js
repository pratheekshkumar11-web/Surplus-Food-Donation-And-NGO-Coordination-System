import * as userService from "../services/user.service.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";

/**
 * GET /api/v1/admin/users
 */
export const listUsers = asyncHandler(async (_req, res) => {
  const users = await userService.listUsersForAdmin();

  return sendSuccess(res, {
    statusCode: 200,
    message: "Users retrieved successfully",
    data: { users },
    meta: { count: users.length },
  });
});

/**
 * PATCH /api/v1/admin/users/:id/status
 */
export const updateUserStatus = asyncHandler(async (req, res) => {
  const user = await userService.updateUserStatusByAdmin(
    req.user,
    req.validated.params.id,
    req.validated.body.accountStatus
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: `User account status updated to ${user.accountStatus}`,
    data: { user },
  });
});

/**
 * PATCH /api/v1/admin/ngos/:ngoProfileId/verification
 */
export const verifyNgo = asyncHandler(async (req, res) => {
  const user = await userService.updateNgoVerificationByAdmin(
    req.validated.params.ngoProfileId,
    req.validated.body.verificationStatus
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: `NGO verification status updated to ${user.ngoProfile?.verificationStatus}`,
    data: { user },
  });
});
