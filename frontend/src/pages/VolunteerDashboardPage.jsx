import { useCallback, useEffect, useMemo, useState } from "react";
import ImpactAnalyticsPanel from "../components/analytics/ImpactAnalyticsPanel.jsx";
import {
  MetricGrid,
  SectionPanel,
} from "../components/dashboard/DashboardWidgets.jsx";
import DeliveryTrackerPanel from "../components/delivery/DeliveryTrackerPanel.jsx";
import { Badge } from "../components/ui/Badge.jsx";
import Button from "../components/ui/Button.jsx";
import { Card } from "../components/ui/Card.jsx";
import { Input, Select } from "../components/ui/Input.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import DashboardLayout from "../layouts/DashboardLayout.jsx";
import {
  acceptDeliveryTask,
  fetchDeliveryQueue,
  fetchMyDeliveries,
} from "../services/api.js";
import {
  CATEGORY_LABELS,
  DELIVERY_STATUS_META,
  formatDateTime,
  formatDurationSec,
} from "../utils/donationFormatters.js";

const NAV_ITEMS = [
  { label: "Overview", href: "#vol-overview" },
  { label: "Impact Analytics", href: "#vol-impact" },
  { label: "Assigned Tasks", href: "#my-deliveries" },
  { label: "Available Tasks", href: "#open-runs" },
  { label: "Delivery History", href: "#delivery-history" },
];

export default function VolunteerDashboardPage() {
  const { user, isAuthenticated } = useAuth();
  const isVolunteerSession = isAuthenticated && user?.role === "VOLUNTEER";

  const [queue, setQueue] = useState([]);
  const [myDeliveries, setMyDeliveries] = useState([]);
  const [filters, setFilters] = useState({
    category: "ALL",
    urgency: "ALL",
    search: "",
  });

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionNotice, setActionNotice] = useState("");
  const [busyTaskId, setBusyTaskId] = useState("");

  const loadWorkspace = useCallback(
    async (signal) => {
      if (!isVolunteerSession) {
        setQueue([]);
        setMyDeliveries([]);
        return;
      }

      setIsLoading(true);
      setError("");
      try {
        const [queueRes, myRes] = await Promise.all([
          fetchDeliveryQueue(filters, signal),
          fetchMyDeliveries(signal),
        ]);
        setQueue(queueRes?.data?.tasks || []);
        setMyDeliveries(myRes?.data?.deliveries || []);
      } catch (err) {
        if (err.name !== "AbortError") {
          setError(err.message || "Unable to load volunteer delivery workspace.");
        }
      } finally {
        setIsLoading(false);
      }
    },
    [isVolunteerSession, filters]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadWorkspace(controller.signal);
    return () => controller.abort();
  }, [loadWorkspace]);

  const activeRuns = useMemo(
    () =>
      myDeliveries.filter((d) =>
        ["VOLUNTEER_ASSIGNED", "PICKUP_CONFIRMED", "IN_TRANSIT"].includes(
          d.status
        )
      ),
    [myDeliveries]
  );

  const completedRuns = useMemo(
    () => myDeliveries.filter((d) => d.status === "DELIVERY_CONFIRMED"),
    [myDeliveries]
  );

  const metrics = useMemo(
    () => [
      {
        label: "Open Delivery Queue",
        value: isVolunteerSession ? String(queue.length) : "—",
        meta: "Accepted batches awaiting courier",
      },
      {
        label: "Active Assigned Runs",
        value: isVolunteerSession ? String(activeRuns.length) : "—",
        meta: "Ready for pickup or in transit",
      },
      {
        label: "Completed Handoffs",
        value: isVolunteerSession ? String(completedRuns.length) : "—",
        meta: "QR-verified drop-offs",
      },
      {
        label: "Courier Status",
        value:
          user?.volunteerProfile?.isAvailable === false ? "Paused" : "Available",
        meta: user?.volunteerProfile?.vehicleType || "Volunteer Courier",
      },
    ],
    [
      isVolunteerSession,
      queue.length,
      activeRuns.length,
      completedRuns.length,
      user,
    ]
  );

  const handleAcceptTask = async (task) => {
    setBusyTaskId(task.id);
    setActionError("");
    setActionNotice("");
    try {
      await acceptDeliveryTask(task.id);
      setActionNotice(
        `Assigned "${task.donation?.title}" to you. Your Pickup QR verification step is now active.`
      );
      await loadWorkspace();
    } catch (err) {
      setActionError(err.message || "Unable to accept this delivery task.");
      await loadWorkspace();
    } finally {
      setBusyTaskId("");
    }
  };

  return (
    <DashboardLayout
      role="volunteer"
      roleLabel="Volunteer Courier"
      userName={user?.fullName || "Volunteer Portal"}
      organization={
        user?.volunteerProfile?.serviceArea || "Community Food Transport"
      }
      navItems={NAV_ITEMS}
      actions={
        <Button variant="outline" size="sm" onClick={() => loadWorkspace()}>
          Refresh Tasks
        </Button>
      }
    >
      <div id="vol-overview">
        <MetricGrid metrics={metrics} />
      </div>

      {!isVolunteerSession ? (
        <Card className="stack-md">
          <h2 style={{ fontSize: "1.25rem" }}>Sign In as a Volunteer Courier</h2>
          <p className="text-sm text-secondary">
            Live task claiming, consented GPS broadcasting over Socket.IO, and QR
            pickup/delivery verification require an authenticated{" "}
            <strong>VOLUNTEER</strong> account.
          </p>
          <div className="row-wrap">
            <Button variant="primary" size="sm" to="/login">
              Sign In
            </Button>
            <Button variant="outline" size="sm" to="/signup">
              Register as Volunteer
            </Button>
          </div>
        </Card>
      ) : (
        <>
          {error && (
            <div className="alert-banner alert-banner--terracotta" role="alert">
              <strong className="text-sm">Workspace Error</strong>
              <p className="text-sm text-secondary">{error}</p>
            </div>
          )}

          {actionError && (
            <div className="alert-banner alert-banner--terracotta" role="alert">
              <strong className="text-sm">Delivery Action Notice</strong>
              <p className="text-sm text-secondary">{actionError}</p>
            </div>
          )}

          {actionNotice && (
            <div className="alert-banner" role="status">
              <strong className="text-sm">Task Updated</strong>
              <p className="text-sm text-secondary">{actionNotice}</p>
            </div>
          )}

          <section id="my-deliveries" className="stack-md">
            <SectionPanel
              title="Assigned Active Tasks"
              subtitle="Grant explicit consent to share live location over Socket.IO and verify Donor Pickup / NGO Delivery via single-use QR codes."
            >
              {isLoading && activeRuns.length === 0 ? (
                <p className="text-sm text-muted">
                  Loading assigned deliveries...
                </p>
              ) : activeRuns.length === 0 ? (
                <p className="text-sm text-secondary">
                  You have no active assigned delivery tasks right now. Claim an
                  available task below to start.
                </p>
              ) : (
                <div className="stack-md">
                  {activeRuns.map((deliv) => (
                    <DeliveryTrackerPanel
                      key={deliv.id}
                      delivery={deliv}
                      viewerRole="VOLUNTEER"
                      onReload={() => loadWorkspace()}
                    />
                  ))}
                </div>
              )}
            </SectionPanel>
          </section>

          <section id="open-runs">
            <SectionPanel
              title="Available Delivery Tasks"
              subtitle="Accepted food donations waiting for an available volunteer. Only one volunteer can claim each task."
            >
              <div className="stack-md">
                <div className="grid-3">
                  <Input
                    label="Search Pickup or NGO"
                    placeholder="Neighborhood, food title, or NGO"
                    value={filters.search}
                    onChange={(e) =>
                      setFilters((p) => ({ ...p, search: e.target.value }))
                    }
                  />
                  <Select
                    label="Food Category"
                    value={filters.category}
                    onChange={(e) =>
                      setFilters((p) => ({ ...p, category: e.target.value }))
                    }
                    options={[
                      { value: "ALL", label: "All Categories" },
                      { value: "COOKED_MEALS", label: "Cooked Meals" },
                      { value: "BAKERY_PRODUCE", label: "Bakery & Produce" },
                      { value: "PACKAGED_STAPLES", label: "Packaged Staples" },
                      { value: "DAIRY_BEVERAGES", label: "Dairy & Beverages" },
                      { value: "OTHER", label: "Other Surplus" },
                    ]}
                  />
                  <Select
                    label="Urgency"
                    value={filters.urgency}
                    onChange={(e) =>
                      setFilters((p) => ({ ...p, urgency: e.target.value }))
                    }
                    options={[
                      { value: "ALL", label: "All Urgencies" },
                      { value: "URGENT", label: "Urgent (< 3h)" },
                      { value: "TODAY", label: "Today (< 12h)" },
                      { value: "STANDARD", label: "Standard" },
                    ]}
                  />
                </div>

                {queue.length === 0 ? (
                  <p className="text-sm text-secondary">
                    No open delivery requests match your filters right now.
                  </p>
                ) : (
                  <div className="grid-2">
                    {queue.map((task) => (
                      <Card key={task.id} className="stack-sm">
                        <div className="row-between">
                          <Badge variant="mint">
                            {CATEGORY_LABELS[task.donation?.category] ||
                              task.donation?.category}
                          </Badge>
                          <div className="row-wrap">
                            {task.estimatedDistanceKm !== null && (
                              <Badge variant="neutral">
                                {task.estimatedDistanceKm} km
                              </Badge>
                            )}
                            {task.estimatedDurationSec !== null && (
                              <Badge variant="sage">
                                ~{formatDurationSec(task.estimatedDurationSec)}
                              </Badge>
                            )}
                          </div>
                        </div>

                        <h3 style={{ fontSize: "1.05rem" }}>
                          {task.donation?.title}
                        </h3>

                        <p className="text-xs text-secondary">
                          <strong>Pickup:</strong>{" "}
                          {task.pickup?.organizationName} &mdash;{" "}
                          {task.pickup?.address}
                        </p>
                        <p className="text-xs text-secondary">
                          <strong>Drop-off NGO:</strong>{" "}
                          {task.dropoff?.organizationName} &mdash;{" "}
                          {task.dropoff?.address}
                        </p>
                        <p className="text-xs text-muted">
                          {task.donation?.requestedQuantity}{" "}
                          {task.donation?.quantityUnit} &middot; Consume before{" "}
                          {formatDateTime(task.donation?.expiresAt)}
                        </p>

                        {task.deliveryNotes && (
                          <p className="text-xs text-muted">
                            Note: {task.deliveryNotes}
                          </p>
                        )}

                        <div
                          className="row-between"
                          style={{ paddingTop: "0.4rem" }}
                        >
                          <Button
                            variant="outline"
                            size="sm"
                            to={`/donations/${task.donationId}`}
                          >
                            Batch Details
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={busyTaskId === task.id}
                            onClick={() => handleAcceptTask(task)}
                          >
                            {busyTaskId === task.id
                              ? "Claiming..."
                              : "Accept Delivery Task"}
                          </Button>
                        </div>
                      </Card>
                    ))}
                  </div>
                )}
              </div>
            </SectionPanel>
          </section>

          <section id="delivery-history">
            <SectionPanel
              title="Completed Deliveries &amp; Delivery History"
              subtitle="Verified drop-offs and past courier runs recorded in PostgreSQL."
            >
              {myDeliveries.filter(
                (d) =>
                  d.status === "DELIVERY_CONFIRMED" ||
                  d.status === "CANCELLED" ||
                  d.status === "FAILED"
              ).length === 0 ? (
                <p className="text-sm text-secondary">
                  No completed or past deliveries yet.
                </p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Donation Batch</th>
                        <th>Route</th>
                        <th>Distance</th>
                        <th>Completed / Updated</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {myDeliveries
                        .filter(
                          (d) =>
                            d.status === "DELIVERY_CONFIRMED" ||
                            d.status === "CANCELLED" ||
                            d.status === "FAILED"
                        )
                        .map((hist) => {
                          const dm = DELIVERY_STATUS_META[hist.status] || {
                            label: hist.status,
                            variant: "neutral",
                          };
                          return (
                            <tr key={hist.id}>
                              <td>
                                <strong>{hist.donation?.title}</strong>
                                <div className="text-xs text-muted">
                                  {hist.donation?.requestedQuantity}{" "}
                                  {hist.donation?.quantityUnit}
                                </div>
                              </td>
                              <td className="text-xs">
                                {hist.pickup?.organizationName} &rarr;{" "}
                                {hist.dropoff?.organizationName}
                              </td>
                              <td className="text-xs">
                                {hist.estimatedDistanceKm !== null
                                  ? `${hist.estimatedDistanceKm} km`
                                  : "—"}
                              </td>
                              <td className="text-xs">
                                {formatDateTime(
                                  hist.deliveredAt ||
                                    hist.cancelledAt ||
                                    hist.updatedAt
                                )}
                              </td>
                              <td>
                                <Badge variant={dm.variant}>{dm.label}</Badge>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionPanel>
          </section>

          <section id="vol-impact">
            <ImpactAnalyticsPanel title="Volunteer &amp; Platform Impact Analytics" />
          </section>
        </>
      )}
    </DashboardLayout>
  );
}
