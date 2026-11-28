import * as adminService from "../services/admin.service.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";

/**
 * GET /api/v1/admin/dashboard
 */
export const getDashboardMetrics = asyncHandler(async (req, res) => {
  const metrics = await adminService.getAdminDashboardMetrics(req.user);

  return sendSuccess(res, {
    statusCode: 200,
    message: "Admin dashboard metrics retrieved",
    data: { metrics },
  });
});

/**
 * GET /api/v1/admin/users
 */
export const listUsers = asyncHandler(async (req, res) => {
  const result = await adminService.listUsersForAdmin(
    req.user,
    req.validated.query
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Users retrieved successfully",
    data: { users: result.users },
    meta: { pagination: result.pagination },
  });
});

/**
 * PATCH /api/v1/admin/users/:id/status
 */
export const updateUserStatus = asyncHandler(async (req, res) => {
  const user = await adminService.updateUserStatusByAdmin(
    req.user,
    req.validated.params.id,
    req.validated.body,
    { ipAddress: req.ip }
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: `User account status updated to ${user.accountStatus}`,
    data: { user },
  });
});

/**
 * GET /api/v1/admin/verifications
 */
export const listVerifications = asyncHandler(async (req, res) => {
  const result = await adminService.listVerificationsForAdmin(
    req.user,
    req.validated.query
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Verification queue retrieved",
    data: { verifications: result.verifications },
    meta: { pagination: result.pagination },
  });
});

/**
 * GET /api/v1/admin/verifications/history
 */
export const listVerificationHistory = asyncHandler(async (req, res) => {
  const result = await adminService.listVerificationHistoryForAdmin(
    req.user,
    req.validated.query
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Verification history retrieved",
    data: { history: result.history },
    meta: { pagination: result.pagination },
  });
});

/**
 * PATCH /api/v1/admin/ngos/:ngoProfileId/verification
 */
export const verifyNgo = asyncHandler(async (req, res) => {
  const user = await adminService.verifyNgoByAdmin(
    req.user,
    req.validated.params.ngoProfileId,
    req.validated.body,
    { ipAddress: req.ip }
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: `NGO verification status updated to ${user.ngoProfile?.verificationStatus}`,
    data: { user },
  });
});

/**
 * PATCH /api/v1/admin/donors/:donorProfileId/verification
 */
export const verifyDonor = asyncHandler(async (req, res) => {
  const user = await adminService.verifyDonorByAdmin(
    req.user,
    req.validated.params.donorProfileId,
    req.validated.body,
    { ipAddress: req.ip }
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: `Donor verification status updated to ${user.donorProfile?.verificationStatus}`,
    data: { user },
  });
});

/**
 * GET /api/v1/admin/donations
 */
export const listDonations = asyncHandler(async (req, res) => {
  const result = await adminService.listDonationsForAdmin(
    req.user,
    req.validated.query
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Donations retrieved for admin oversight",
    data: { donations: result.donations },
    meta: { pagination: result.pagination },
  });
});

/**
 * GET /api/v1/admin/deliveries
 */
export const listDeliveries = asyncHandler(async (req, res) => {
  const result = await adminService.listDeliveriesForAdmin(
    req.user,
    req.validated.query
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Deliveries retrieved for admin oversight",
    data: { deliveries: result.deliveries },
    meta: { pagination: result.pagination },
  });
});

/**
 * GET /api/v1/admin/reports
 */
export const listReports = asyncHandler(async (req, res) => {
  const result = await adminService.listReportsForAdmin(
    req.user,
    req.validated.query
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Reported donations retrieved",
    data: { reports: result.reports },
    meta: { pagination: result.pagination },
  });
});

/**
 * PATCH /api/v1/admin/reports/:reportId/review
 */
export const reviewReport = asyncHandler(async (req, res) => {
  const report = await adminService.reviewReportByAdmin(
    req.user,
    req.validated.params.reportId,
    req.validated.body,
    { ipAddress: req.ip }
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: `Report updated to ${report.status}`,
    data: { report },
  });
});

/**
 * GET /api/v1/admin/audit-logs
 */
export const listAuditLogs = asyncHandler(async (req, res) => {
  const result = await adminService.listAuditLogsForAdmin(
    req.user,
    req.validated.query
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Admin audit logs retrieved",
    data: { auditLogs: result.auditLogs },
    meta: { pagination: result.pagination },
  });
});
