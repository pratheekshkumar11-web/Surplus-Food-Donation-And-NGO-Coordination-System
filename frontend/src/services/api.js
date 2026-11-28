const API_BASE_URL =
  import.meta.env?.VITE_API_BASE_URL || "http://localhost:5000/api/v1";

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
 * in browser localStorage.
 */
export async function apiRequest(path, options = {}) {
  const { headers = {}, body, ...rest } = options;

  const response = await fetch(`${API_BASE_URL}${path}`, {
    credentials: "include",
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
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

/**
 * Fetch backend and PostgreSQL health status from GET /api/v1/health.
 */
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
