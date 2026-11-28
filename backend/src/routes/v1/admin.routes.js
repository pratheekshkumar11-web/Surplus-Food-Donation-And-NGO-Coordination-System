import { Router } from "express";
import {
  getDashboardMetrics,
  listAuditLogs,
  listDeliveries,
  listDonations,
  listReports,
  listUsers,
  listVerificationHistory,
  listVerifications,
  reviewReport,
  updateUserStatus,
  verifyDonor,
  verifyNgo,
} from "../../controllers/admin.controller.js";
import {
  authenticate,
  authorizeRoles,
} from "../../middleware/auth.middleware.js";
import { validateRequest } from "../../middleware/validate.middleware.js";
import {
  adminAuditLogsQuerySchema,
  adminDeliveriesQuerySchema,
  adminDonationsQuerySchema,
  adminReportsQuerySchema,
  adminReviewReportSchema,
  adminUpdateUserStatusSchema,
  adminUsersQuerySchema,
  adminVerificationHistoryQuerySchema,
  adminVerificationsQuerySchema,
  adminVerifyDecisionSchema,
  donorProfileIdParamSchema,
  ngoProfileIdParamSchema,
  reportIdParamSchema,
  userIdParamSchema,
} from "../../validators/admin.validator.js";

const router = Router();

// Strictly restrict all /api/v1/admin/* endpoints to authenticated ADMIN accounts.
router.use(authenticate, authorizeRoles("ADMIN"));

router.get("/dashboard", getDashboardMetrics);

router.get(
  "/users",
  validateRequest({ query: adminUsersQuerySchema }),
  listUsers
);

router.patch(
  "/users/:id/status",
  validateRequest({
    params: userIdParamSchema,
    body: adminUpdateUserStatusSchema,
  }),
  updateUserStatus
);

router.get(
  "/verifications",
  validateRequest({ query: adminVerificationsQuerySchema }),
  listVerifications
);

router.get(
  "/verifications/history",
  validateRequest({ query: adminVerificationHistoryQuerySchema }),
  listVerificationHistory
);

router.patch(
  "/ngos/:ngoProfileId/verification",
  validateRequest({
    params: ngoProfileIdParamSchema,
    body: adminVerifyDecisionSchema,
  }),
  verifyNgo
);

router.patch(
  "/donors/:donorProfileId/verification",
  validateRequest({
    params: donorProfileIdParamSchema,
    body: adminVerifyDecisionSchema,
  }),
  verifyDonor
);

router.get(
  "/donations",
  validateRequest({ query: adminDonationsQuerySchema }),
  listDonations
);

router.get(
  "/deliveries",
  validateRequest({ query: adminDeliveriesQuerySchema }),
  listDeliveries
);

router.get(
  "/reports",
  validateRequest({ query: adminReportsQuerySchema }),
  listReports
);

router.patch(
  "/reports/:reportId/review",
  validateRequest({
    params: reportIdParamSchema,
    body: adminReviewReportSchema,
  }),
  reviewReport
);

router.get(
  "/audit-logs",
  validateRequest({ query: adminAuditLogsQuerySchema }),
  listAuditLogs
);

export default router;
