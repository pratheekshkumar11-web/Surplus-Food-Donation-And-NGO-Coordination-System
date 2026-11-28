import { useCallback, useEffect, useState } from "react";
import { fetchHealthStatus } from "../services/api.js";

/**
 * Poll/fetch backend health status on mount and provide a manual retry helper.
 */
export function useHealthCheck() {
  const [status, setStatus] = useState("loading");
  const [healthData, setHealthData] = useState(null);
  const [error, setError] = useState("");

  const checkBackend = useCallback(async (signal) => {
    setStatus("loading");
    setError("");

    try {
      const result = await fetchHealthStatus(signal);
      setHealthData(result.data ?? null);
      setStatus("online");
    } catch (err) {
      if (err.name === "AbortError") {
        return;
      }
      setHealthData(null);
      setError(err.message || "Unable to reach backend API");
      setStatus("offline");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    checkBackend(controller.signal);

    return () => {
      controller.abort();
    };
  }, [checkBackend]);

  return {
    status,
    healthData,
    error,
    retry: () => checkBackend(),
  };
}
