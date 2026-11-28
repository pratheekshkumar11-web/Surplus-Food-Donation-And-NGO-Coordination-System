import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import {
  deactivateMyAccount,
  fetchCurrentUser,
  loginUser,
  logoutUser,
  registerUser,
  updateMyProfile,
} from "../services/api.js";
import { disconnectRealtimeSocket } from "../services/socket.js";

const AuthContext = createContext(null);

export function getDashboardPathForRole(role) {
  const normalized = String(role || "").toUpperCase();
  if (normalized === "DONOR") return "/dashboard/donor";
  if (normalized === "NGO") return "/dashboard/ngo";
  if (normalized === "VOLUNTEER") return "/dashboard/volunteer";
  if (normalized === "ADMIN") return "/dashboard/admin";
  return "/";
}

/**
 * AuthProvider stores ONLY the sanitized user object in React memory.
 * JWT authentication tokens remain exclusively in HttpOnly cookies managed by
 * the backend API, preventing XSS scripts from reading tokens via localStorage.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshUser = useCallback(async (signal) => {
    try {
      const response = await fetchCurrentUser(signal);
      setUser(response?.data?.user ?? null);
    } catch {
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    refreshUser(controller.signal);
    return () => controller.abort();
  }, [refreshUser]);

  const register = useCallback(async (payload) => {
    const response = await registerUser(payload);
    const createdUser = response?.data?.user ?? null;
    setUser(createdUser);
    return createdUser;
  }, []);

  const login = useCallback(async (credentials) => {
    const response = await loginUser(credentials);
    const loggedInUser = response?.data?.user ?? null;
    setUser(loggedInUser);
    return loggedInUser;
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutUser();
    } finally {
      disconnectRealtimeSocket();
      setUser(null);
    }
  }, []);

  const updateProfile = useCallback(async (payload) => {
    const response = await updateMyProfile(payload);
    const updatedUser = response?.data?.user ?? null;
    setUser(updatedUser);
    return updatedUser;
  }, []);

  const deactivateAccount = useCallback(async () => {
    await deactivateMyAccount();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: Boolean(user),
        register,
        login,
        logout,
        updateProfile,
        deactivateAccount,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an AuthProvider");
  }
  return ctx;
}
