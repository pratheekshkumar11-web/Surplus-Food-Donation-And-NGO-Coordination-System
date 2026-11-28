const API_BASE_URL =
  import.meta.env?.VITE_API_BASE_URL || "http://localhost:5000/api/v1";

export const API_ORIGIN = API_BASE_URL.replace(/\/api\/v\d+\/?$/, "");

export function resolveAssetUrl(assetPath) {
  if (!assetPath) return null;
  if (/^https?:\/\//i.test(assetPath)) return assetPath;
  return `${API_ORIGIN}${assetPath.startsWith("/") ? "" : "/"}${assetPath}`;
}

export class ApiError extends Error {
  constructor(message, { status = 500, code = "API_ERROR", details = [] } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/**
 * Shared fetch wrapper configured with credentials: "include" so HttpOnly
 * authentication cookies are automatically transmitted without storing JWTs
 * in browser localStorage. Supports both JSON and FormData payloads.
 */
export async function apiRequest(path, options = {}) {
  const { headers = {}, body, ...rest } = options;
  const isFormData =
    typeof FormData !== "undefined" && body instanceof FormData;

  const response = await fetch(`${API_BASE_URL}${path}`, {
    credentials: "include",
    headers: {
      ...(!isFormData && body !== undefined
        ? { "Content-Type": "application/json" }
        : {}),
      ...headers,
    },
    ...(body !== undefined
      ? { body: isFormData ? body : JSON.stringify(body) }
      : {}),
    ...rest,
  });

  let payload = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    payload = await response.json();
  }

  if (!response.ok) {
    throw new ApiError(
      payload?.message || `Request failed with HTTP ${response.status}`,
      {
        status: response.status,
        code: payload?.error?.code || "API_ERROR",
        details: payload?.error?.details || [],
      }
    );
  }

  return payload;
}

export async function fetchHealthStatus(signal) {
  return apiRequest("/health", { signal });
}

export async function registerUser(formPayload) {
  return apiRequest("/auth/register", {
    method: "POST",
    body: formPayload,
  });
}

export async function loginUser(credentials) {
  return apiRequest("/auth/login", {
    method: "POST",
    body: credentials,
  });
}

export async function logoutUser() {
  return apiRequest("/auth/logout", {
    method: "POST",
  });
}

export async function fetchCurrentUser(signal) {
  return apiRequest("/auth/me", { signal });
}

export async function updateMyProfile(profilePayload) {
  return apiRequest("/users/me", {
    method: "PATCH",
    body: profilePayload,
  });
}

export async function deactivateMyAccount() {
  return apiRequest("/users/me/status", {
    method: "PATCH",
    body: { accountStatus: "INACTIVE" },
  });
}

function buildQueryString(params = {}) {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "" && value !== "ALL") {
      sp.set(key, String(value));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

export async function fetchDonations(filters = {}, signal) {
  const qs = buildQueryString(filters);
  return apiRequest(`/donations${qs}`, { signal });
}

export async function fetchDonationById(donationId, signal) {
  return apiRequest(`/donations/${donationId}`, { signal });
}

export async function fetchDonorDonations(status = "ALL", signal) {
  const qs = buildQueryString({ status });
  return apiRequest(`/donations/my${qs}`, { signal });
}

export async function createDonation(payload) {
  return apiRequest("/donations", {
    method: "POST",
    body: payload,
  });
}

export async function updateDonation(donationId, payload) {
  return apiRequest(`/donations/${donationId}`, {
    method: "PATCH",
    body: payload,
  });
}

export async function cancelDonation(donationId) {
  return apiRequest(`/donations/${donationId}/cancel`, {
    method: "POST",
  });
}

export async function requestDonation(donationId, payload) {
  return apiRequest(`/donations/${donationId}/requests`, {
    method: "POST",
    body: payload,
  });
}

export async function fetchMyNgoRequests(signal) {
  return apiRequest("/donations/requests/my", { signal });
}

export async function respondToDonationRequest(donationId, requestId, action) {
  return apiRequest(`/donations/${donationId}/requests/${requestId}/respond`, {
    method: "PATCH",
    body: { action },
  });
}

export async function fetchDonationRecommendations(
  donationId,
  filters = {},
  signal
) {
  const qs = buildQueryString(filters);
  return apiRequest(`/recommendations/donations/${donationId}${qs}`, {
    signal,
  });
}

export async function fetchNgoRecommendations(filters = {}, signal) {
  const qs = buildQueryString(filters);
  return apiRequest(`/recommendations/ngo${qs}`, { signal });
}

export async function ignoreRecommendation(recommendationId) {
  return apiRequest(`/recommendations/${recommendationId}/ignore`, {
    method: "POST",
  });
}

export async function restoreRecommendation(recommendationId) {
  return apiRequest(`/recommendations/${recommendationId}/restore`, {
    method: "POST",
  });
}

export async function acceptRecommendation(recommendationId, payload = {}) {
  return apiRequest(`/recommendations/${recommendationId}/accept`, {
    method: "POST",
    body: payload,
  });
}

export async function requestVolunteerDelivery(payload) {
  return apiRequest("/deliveries/request-volunteer", {
    method: "POST",
    body: payload,
  });
}

export async function fetchDeliveryQueue(filters = {}, signal) {
  const qs = buildQueryString(filters);
  return apiRequest(`/deliveries/queue${qs}`, { signal });
}

export async function fetchMyDeliveries(signal) {
  return apiRequest("/deliveries/my", { signal });
}

export async function fetchDeliveryById(deliveryId, signal) {
  return apiRequest(`/deliveries/${deliveryId}`, { signal });
}

export async function acceptDeliveryTask(deliveryId) {
  return apiRequest(`/deliveries/${deliveryId}/accept`, {
    method: "POST",
  });
}

export async function fetchDeliveryRoute(deliveryId, signal) {
  return apiRequest(`/deliveries/${deliveryId}/route`, { signal });
}

export async function startDeliveryLocationSharing(deliveryId, payload) {
  return apiRequest(`/deliveries/${deliveryId}/location/start`, {
    method: "POST",
    body: payload,
  });
}

export async function sendDeliveryLocationUpdate(deliveryId, payload) {
  return apiRequest(`/deliveries/${deliveryId}/location`, {
    method: "POST",
    body: payload,
  });
}

export async function stopDeliveryLocationSharing(deliveryId) {
  return apiRequest(`/deliveries/${deliveryId}/location/stop`, {
    method: "POST",
  });
}

export async function confirmDeliveryPickupQr(deliveryId, payload) {
  return apiRequest(`/deliveries/${deliveryId}/confirm-pickup`, {
    method: "POST",
    body: payload,
  });
}

export async function startDeliveryTransit(deliveryId) {
  return apiRequest(`/deliveries/${deliveryId}/start-transit`, {
    method: "POST",
  });
}

export async function confirmDeliveryDropoffQr(deliveryId, payload) {
  return apiRequest(`/deliveries/${deliveryId}/confirm-delivery`, {
    method: "POST",
    body: payload,
  });
}

export async function reportDonation(donationId, payload) {
  return apiRequest(`/donations/${donationId}/report`, {
    method: "POST",
    body: payload,
  });
}

export async function fetchAdminDashboard(signal) {
  return apiRequest("/admin/dashboard", { signal });
}

export async function fetchAdminUsers(filters = {}, signal) {
  const qs = buildQueryString(filters);
  return apiRequest(`/admin/users${qs}`, { signal });
}

export async function updateAdminUserStatus(userId, payload) {
  return apiRequest(`/admin/users/${userId}/status`, {
    method: "PATCH",
    body: payload,
  });
}

export async function fetchAdminVerifications(filters = {}, signal) {
  const qs = buildQueryString(filters);
  return apiRequest(`/admin/verifications${qs}`, { signal });
}

export async function fetchAdminVerificationHistory(filters = {}, signal) {
  const qs = buildQueryString(filters);
  return apiRequest(`/admin/verifications/history${qs}`, { signal });
}

export async function verifyAdminNgo(ngoProfileId, payload) {
  return apiRequest(`/admin/ngos/${ngoProfileId}/verification`, {
    method: "PATCH",
    body: payload,
  });
}

export async function verifyAdminDonor(donorProfileId, payload) {
  return apiRequest(`/admin/donors/${donorProfileId}/verification`, {
    method: "PATCH",
    body: payload,
  });
}

export async function fetchAdminDonations(filters = {}, signal) {
  const qs = buildQueryString(filters);
  return apiRequest(`/admin/donations${qs}`, { signal });
}

export async function fetchAdminDeliveries(filters = {}, signal) {
  const qs = buildQueryString(filters);
  return apiRequest(`/admin/deliveries${qs}`, { signal });
}

export async function fetchAdminReports(filters = {}, signal) {
  const qs = buildQueryString(filters);
  return apiRequest(`/admin/reports${qs}`, { signal });
}

export async function reviewAdminReport(reportId, payload) {
  return apiRequest(`/admin/reports/${reportId}/review`, {
    method: "PATCH",
    body: payload,
  });
}

export async function fetchAdminAuditLogs(filters = {}, signal) {
  const qs = buildQueryString(filters);
  return apiRequest(`/admin/audit-logs${qs}`, { signal });
}

export async function fetchNotifications(filters = {}, signal) {
  const qs = buildQueryString(filters);
  return apiRequest(`/notifications${qs}`, { signal });
}

export async function fetchUnreadNotificationCount(signal) {
  return apiRequest("/notifications/unread-count", { signal });
}

export async function markNotificationRead(notificationId) {
  return apiRequest(`/notifications/${notificationId}/read`, {
    method: "PATCH",
  });
}

export async function markAllNotificationsRead() {
  return apiRequest("/notifications/read-all", {
    method: "POST",
  });
}

export async function fetchNotificationPreferences(signal) {
  return apiRequest("/notifications/preferences", { signal });
}

export async function updateNotificationPreferences(preferences) {
  return apiRequest("/notifications/preferences", {
    method: "PATCH",
    body: preferences,
  });
}

export async function fetchImpactAnalytics(signal) {
  return apiRequest("/analytics/impact", { signal });
}
