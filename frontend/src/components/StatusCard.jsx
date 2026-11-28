import { useHealthCheck } from "../hooks/useHealthCheck.js";

const STATUS_LABELS = {
  loading: "Checking backend...",
  online: "Backend Online",
  offline: "Backend Offline",
};

export default function StatusCard() {
  const { status, healthData, error, retry } = useHealthCheck();

  return (
    <section className="card status-card" aria-label="Backend health status">
      <div className="status-header">
        <h2>Backend Health Check</h2>
        <span className={`status-pill ${status}`}>{STATUS_LABELS[status]}</span>
      </div>

      {status === "online" && healthData && (
        <div className="status-details">
          <div>
            <strong>Service:</strong> {healthData.service}
          </div>
          <div>
            <strong>Environment:</strong> {healthData.environment}
          </div>
          <div>
            <strong>Uptime:</strong> {healthData.uptimeSeconds}s
          </div>
          <div>
            <strong>Checked:</strong>{" "}
            {new Date(healthData.timestamp).toLocaleTimeString()}
          </div>
        </div>
      )}

      {status === "offline" && (
        <p>
          Could not connect to the backend API ({error}). Make sure the Express
          server is running and accessible at{" "}
          <code>/api/health</code>.
        </p>
      )}

      {status === "loading" && (
        <p>Contacting the Express API health endpoint...</p>
      )}

      <button type="button" className="btn" onClick={retry}>
        Re-check Connection
      </button>
    </section>
  );
}
