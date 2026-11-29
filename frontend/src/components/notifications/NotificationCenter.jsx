import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext.jsx";
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "../../services/api.js";
import { subscribeToUserNotifications } from "../../services/socket.js";
import { formatDateTime } from "../../utils/donationFormatters.js";
import { Badge } from "../ui/Badge.jsx";
import Button from "../ui/Button.jsx";
import { BellIcon } from "../ui/Icons.jsx";

const TYPE_META = {
  REQUEST_UPDATE: { label: "Request", variant: "sage" },
  DONATION_MATCH: { label: "Match", variant: "mint" },
  DELIVERY_STATUS: { label: "Delivery", variant: "forest" },
  EXPIRY_ALERT: { label: "Expiry Alert", variant: "terracotta" },
  VERIFICATION_UPDATE: { label: "Verification", variant: "sage" },
  SYSTEM: { label: "System", variant: "neutral" },
};

export default function NotificationCenter() {
  const { isAuthenticated, user } = useAuth();
  const [open, setOpen] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const wrapRef = useRef(null);

  const loadNotifications = useCallback(
    async (signal) => {
      if (!isAuthenticated || !user) {
        setNotifications([]);
        setUnreadCount(0);
        return;
      }

      setIsLoading(true);
      setError("");
      try {
        const res = await fetchNotifications(
          { limit: 20, ...(unreadOnly ? { unreadOnly: true } : {}) },
          signal
        );
        setNotifications(res?.data?.notifications || []);
        setUnreadCount(Number(res?.data?.unreadCount || 0));
      } catch (err) {
        if (err.name !== "AbortError") {
          setError(err.message || "Unable to load notifications.");
        }
      } finally {
        setIsLoading(false);
      }
    },
    [isAuthenticated, user, unreadOnly]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadNotifications(controller.signal);
    return () => controller.abort();
  }, [loadNotifications]);

  useEffect(() => {
    if (!isAuthenticated || !user) return undefined;

    const unsubscribe = subscribeToUserNotifications({
      onNewNotification: (payload) => {
        if (payload?.notification) {
          setNotifications((prev) => {
            const exists = prev.some((n) => n.id === payload.notification.id);
            if (exists) return prev;
            return [payload.notification, ...prev].slice(0, 25);
          });
        }
        if (typeof payload?.unreadCount === "number") {
          setUnreadCount(payload.unreadCount);
        } else {
          setUnreadCount((c) => c + 1);
        }
      },
      onUnreadUpdated: (payload) => {
        if (typeof payload?.unreadCount === "number") {
          setUnreadCount(payload.unreadCount);
        }
      },
    });

    return () => unsubscribe();
  }, [isAuthenticated, user]);

  useEffect(() => {
    const onOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onEscape = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onEscape);
    };
  }, []);

  if (!isAuthenticated || !user) {
    return null;
  }

  const handleMarkRead = async (id) => {
    setIsBusy(true);
    try {
      const res = await markNotificationRead(id);
      setNotifications((prev) =>
        unreadOnly
          ? prev.filter((n) => n.id !== id)
          : prev.map((n) => (n.id === id ? res.data.notification : n))
      );
      setUnreadCount(Number(res.data.unreadCount ?? 0));
    } catch (err) {
      setError(err.message || "Unable to mark notification as read.");
    } finally {
      setIsBusy(false);
    }
  };

  const handleMarkAllRead = async () => {
    setIsBusy(true);
    try {
      await markAllNotificationsRead();
      setNotifications((prev) =>
        unreadOnly ? [] : prev.map((n) => ({ ...n, isRead: true }))
      );
      setUnreadCount(0);
    } catch (err) {
      setError(err.message || "Unable to mark all notifications as read.");
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="notif-wrap" ref={wrapRef}>
      <button
        type="button"
        className="notif-bell"
        aria-label={`Notifications (${unreadCount} unread)`}
        aria-expanded={open}
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) loadNotifications();
        }}
      >
        <BellIcon size={17} />
        {unreadCount > 0 && (
          <span className="notif-bell__badge" aria-hidden="true">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className="notif-popover"
          role="dialog"
          aria-label="Notifications panel"
        >
          <div className="row-between notif-popover__head">
            <div>
              <strong className="text-sm">Notifications</strong>
              <p className="text-xs text-muted">
                {unreadCount} unread &middot; persisted in PostgreSQL
              </p>
            </div>
            <div className="row-wrap">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setUnreadOnly((v) => !v)}
              >
                {unreadOnly ? "Show All" : "Unread Only"}
              </Button>
              {unreadCount > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isBusy}
                  onClick={handleMarkAllRead}
                >
                  Mark All Read
                </Button>
              )}
            </div>
          </div>

          <div className="notif-popover__list">
            {isLoading && notifications.length === 0 ? (
              <p className="text-xs text-muted" style={{ padding: "1rem" }}>
                Loading notifications...
              </p>
            ) : error ? (
              <div style={{ padding: "0.75rem" }} className="stack-sm">
                <p className="text-xs text-secondary">{error}</p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => loadNotifications()}
                >
                  Retry
                </Button>
              </div>
            ) : notifications.length === 0 ? (
              <p className="text-xs text-muted" style={{ padding: "1rem" }}>
                {unreadOnly
                  ? "All caught up — no unread notifications."
                  : "No notifications yet. Activity updates appear here in real time."}
              </p>
            ) : (
              notifications.map((item) => {
                const tMeta = TYPE_META[item.type] || TYPE_META.SYSTEM;
                return (
                  <div
                    key={item.id}
                    className={`notif-item ${
                      !item.isRead ? "notif-item--unread" : ""
                    }`}
                  >
                    <div className="row-between">
                      <Badge variant={tMeta.variant}>{tMeta.label}</Badge>
                      <span className="text-xs text-muted">
                        {formatDateTime(item.createdAt)}
                      </span>
                    </div>
                    <strong className="text-xs">{item.title}</strong>
                    <p className="text-xs text-secondary">{item.message}</p>
                    {!item.isRead && (
                      <div style={{ marginTop: "0.2rem" }}>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => handleMarkRead(item.id)}
                        >
                          Mark as read
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="notif-popover__foot">
            <Link
              to="/settings"
              className="text-xs"
              style={{ fontWeight: 600 }}
              onClick={() => setOpen(false)}
            >
              Manage Notification Preferences &rarr;
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
