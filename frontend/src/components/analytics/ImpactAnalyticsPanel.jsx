import { useCallback, useEffect, useState } from "react";
import { fetchImpactAnalytics } from "../../services/api.js";
import { CATEGORY_LABELS } from "../../utils/donationFormatters.js";
import { MetricGrid, SectionPanel } from "../dashboard/DashboardWidgets.jsx";
import { Badge } from "../ui/Badge.jsx";
import Button from "../ui/Button.jsx";
import { Card } from "../ui/Card.jsx";

export default function ImpactAnalyticsPanel({
  title = "Live Food Rescue Impact Analytics",
  subtitle = "Calculated directly from actual PostgreSQL donation, NGO, volunteer, and delivery records.",
}) {
  const [analytics, setAnalytics] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const loadAnalytics = useCallback(async (signal) => {
    setIsLoading(true);
    setError("");
    try {
      const res = await fetchImpactAnalytics(signal);
      setAnalytics(res?.data?.analytics || null);
    } catch (err) {
      if (err.name !== "AbortError") {
        setError(err.message || "Unable to load impact analytics.");
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadAnalytics(controller.signal);
    return () => controller.abort();
  }, [loadAnalytics]);

  const platform = analytics?.platform;
  const roleStats = analytics?.roleAnalytics;

  const metricCards = platform
    ? [
        {
          label: "Total Food Donated",
          value: String(platform.totalFoodDonated),
          meta: "Units across active & completed batches",
        },
        {
          label: "Total Food Delivered",
          value: String(platform.totalFoodDelivered),
          meta: `${platform.completedDonations} completed rescues`,
        },
        {
          label: "Participating NGOs",
          value: String(platform.participatingNgos),
          meta: `${platform.verifiedNgos} verified active NGOs`,
        },
        {
          label: "Active Volunteers",
          value: String(platform.activeVolunteers),
          meta: `${platform.totalVolunteers} total active couriers`,
        },
      ]
    : [];

  const maxCategoryQty = Math.max(
    1,
    ...(platform?.byCategory || []).map((c) => c.totalQuantity)
  );
  const totalStatusCount = platform
    ? platform.statusBuckets.active +
      platform.statusBuckets.acceptedAndTransit +
      platform.statusBuckets.completed +
      platform.statusBuckets.cancelledAndExpired
    : 0;
  const maxTimelineQty = Math.max(
    1,
    ...(platform?.timeline || []).map((t) =>
      Math.max(t.donatedQuantity, t.deliveredQuantity)
    )
  );

  return (
    <SectionPanel
      title={title}
      subtitle={subtitle}
      action={
        <div className="row-wrap">
          <Badge variant="mint">Live Database Metrics</Badge>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => loadAnalytics()}
          >
            Refresh
          </Button>
        </div>
      }
    >
      {isLoading ? (
        <p className="text-sm text-muted">
          Calculating real-time analytics from database records...
        </p>
      ) : error ? (
        <div className="alert-banner alert-banner--terracotta" role="alert">
          <div className="row-between">
            <strong className="text-sm">Analytics Unavailable</strong>
            <Button variant="outline" size="sm" onClick={() => loadAnalytics()}>
              Retry
            </Button>
          </div>
          <p className="text-sm text-secondary">{error}</p>
        </div>
      ) : !platform ? (
        <p className="text-sm text-secondary">
          No analytics payload available yet.
        </p>
      ) : (
        <div className="stack-md">
          <MetricGrid metrics={metricCards} />

          {roleStats && (
            <Card variant="mint" className="stack-sm">
              <div className="row-between">
                <strong className="text-sm">
                  Your Role Impact Summary ({roleStats.role})
                </strong>
                <Badge variant="forest">Scoped to Your Permissions</Badge>
              </div>
              <div className="grid-4 text-sm">
                {roleStats.role === "DONOR" && (
                  <>
                    <div>
                      <span className="text-xs text-muted">Active Listings</span>
                      <p>
                        <strong>{roleStats.activeDonations}</strong>
                      </p>
                    </div>
                    <div>
                      <span className="text-xs text-muted">Accepted / Transit</span>
                      <p>
                        <strong>{roleStats.acceptedDonations}</strong>
                      </p>
                    </div>
                    <div>
                      <span className="text-xs text-muted">Completed</span>
                      <p>
                        <strong>{roleStats.completedDonations}</strong>
                      </p>
                    </div>
                    <div>
                      <span className="text-xs text-muted">Units Delivered</span>
                      <p>
                        <strong>
                          {roleStats.totalFoodDelivered} /{" "}
                          {roleStats.totalFoodDonated}
                        </strong>
                      </p>
                    </div>
                  </>
                )}

                {roleStats.role === "NGO" && (
                  <>
                    <div>
                      <span className="text-xs text-muted">Pending Requests</span>
                      <p>
                        <strong>{roleStats.pendingRequests}</strong>
                      </p>
                    </div>
                    <div>
                      <span className="text-xs text-muted">Accepted Batches</span>
                      <p>
                        <strong>{roleStats.acceptedDonations}</strong>
                      </p>
                    </div>
                    <div>
                      <span className="text-xs text-muted">Incoming Deliveries</span>
                      <p>
                        <strong>{roleStats.incomingDeliveries}</strong>
                      </p>
                    </div>
                    <div>
                      <span className="text-xs text-muted">Food Received</span>
                      <p>
                        <strong>
                          {roleStats.totalFoodDelivered} units ({roleStats.completedDonations} completed)
                        </strong>
                      </p>
                    </div>
                  </>
                )}

                {roleStats.role === "VOLUNTEER" && (
                  <>
                    <div>
                      <span className="text-xs text-muted">Open Tasks</span>
                      <p>
                        <strong>{roleStats.availableTasks}</strong>
                      </p>
                    </div>
                    <div>
                      <span className="text-xs text-muted">Assigned Runs</span>
                      <p>
                        <strong>{roleStats.assignedTasks}</strong>
                      </p>
                    </div>
                    <div>
                      <span className="text-xs text-muted">Completed Deliveries</span>
                      <p>
                        <strong>{roleStats.completedDeliveries}</strong>
                      </p>
                    </div>
                    <div>
                      <span className="text-xs text-muted">Rescued &amp; Distance</span>
                      <p>
                        <strong>
                          {roleStats.totalFoodDelivered} units ({roleStats.totalDistanceKm} km)
                        </strong>
                      </p>
                    </div>
                  </>
                )}

                {roleStats.role === "ADMIN" && (
                  <>
                    <div>
                      <span className="text-xs text-muted">Total Users</span>
                      <p>
                        <strong>{roleStats.totalUsers}</strong>
                      </p>
                    </div>
                    <div>
                      <span className="text-xs text-muted">Pending Verifications</span>
                      <p>
                        <strong>{roleStats.pendingVerifications}</strong>
                      </p>
                    </div>
                    <div>
                      <span className="text-xs text-muted">Active Deliveries</span>
                      <p>
                        <strong>{roleStats.activeDeliveries}</strong>
                      </p>
                    </div>
                    <div>
                      <span className="text-xs text-muted">Open Safety Reports</span>
                      <p>
                        <strong>{roleStats.openReports}</strong>
                      </p>
                    </div>
                  </>
                )}
              </div>
            </Card>
          )}

          {platform.totalListingsCount === 0 ? (
            <Card variant="subtle">
              <p className="text-sm text-secondary">
                No donations have been recorded in PostgreSQL yet. Charts will
                populate automatically once Donors create batches and Volunteers
                complete deliveries.
              </p>
            </Card>
          ) : (
            <div className="grid-2">
              {/* Chart 1: Category Volume SVG Bar Chart */}
              <Card variant="subtle" className="stack-sm">
                <strong className="text-sm">
                  Food Volume by Category (Donated vs. Delivered)
                </strong>
                <div className="chart-bar-list">
                  {platform.byCategory.map((item) => {
                    const donatedPct = Math.round(
                      (item.totalQuantity / maxCategoryQty) * 100
                    );
                    const deliveredPct = Math.round(
                      (item.deliveredQuantity / maxCategoryQty) * 100
                    );
                    return (
                      <div key={item.category} className="chart-bar-row">
                        <div className="row-between text-xs">
                          <span>
                            {CATEGORY_LABELS[item.category] || item.category} (
                            {item.count})
                          </span>
                          <span className="text-muted">
                            {item.deliveredQuantity} delivered /{" "}
                            {item.totalQuantity} donated
                          </span>
                        </div>
                        <svg
                          viewBox="0 0 100 8"
                          preserveAspectRatio="none"
                          className="chart-bar-svg"
                          aria-label={`${item.category}: ${item.deliveredQuantity} delivered of ${item.totalQuantity} donated`}
                        >
                          <rect
                            x="0"
                            y="0"
                            width="100"
                            height="8"
                            rx="2"
                            fill="var(--bg-surface)"
                          />
                          <rect
                            x="0"
                            y="0"
                            width={donatedPct}
                            height="8"
                            rx="2"
                            fill="var(--color-sage)"
                            opacity="0.45"
                          />
                          <rect
                            x="0"
                            y="0"
                            width={deliveredPct}
                            height="8"
                            rx="2"
                            fill="var(--color-forest)"
                          />
                        </svg>
                      </div>
                    );
                  })}
                </div>
              </Card>

              {/* Chart 2: Rescue Outcomes + Daily Rescue Trend */}
              <Card variant="subtle" className="stack-md">
                <div className="stack-sm">
                  <strong className="text-sm">
                    Donation Outcome Pipeline ({totalStatusCount} total)
                  </strong>
                  <div className="chart-stack-bar" role="img" aria-label="Donation outcomes breakdown">
                    {totalStatusCount > 0 && (
                      <>
                        <div
                          style={{
                            width: `${(platform.statusBuckets.completed / totalStatusCount) * 100}%`,
                            backgroundColor: "var(--color-forest)",
                          }}
                          title={`Completed: ${platform.statusBuckets.completed}`}
                        />
                        <div
                          style={{
                            width: `${(platform.statusBuckets.acceptedAndTransit / totalStatusCount) * 100}%`,
                            backgroundColor: "var(--color-sage)",
                          }}
                          title={`Accepted / In Transit: ${platform.statusBuckets.acceptedAndTransit}`}
                        />
                        <div
                          style={{
                            width: `${(platform.statusBuckets.active / totalStatusCount) * 100}%`,
                            backgroundColor: "var(--color-mint)",
                          }}
                          title={`Active Open: ${platform.statusBuckets.active}`}
                        />
                        <div
                          style={{
                            width: `${(platform.statusBuckets.cancelledAndExpired / totalStatusCount) * 100}%`,
                            backgroundColor: "var(--color-terracotta)",
                          }}
                          title={`Cancelled / Expired: ${platform.statusBuckets.cancelledAndExpired}`}
                        />
                      </>
                    )}
                  </div>
                  <div className="row-wrap text-xs text-secondary">
                    <Badge variant="forest">
                      Completed: {platform.statusBuckets.completed}
                    </Badge>
                    <Badge variant="sage">
                      Accepted/Transit: {platform.statusBuckets.acceptedAndTransit}
                    </Badge>
                    <Badge variant="mint">
                      Active: {platform.statusBuckets.active}
                    </Badge>
                    <Badge variant="terracotta">
                      Cancelled/Expired: {platform.statusBuckets.cancelledAndExpired}
                    </Badge>
                  </div>
                </div>

                <div className="stack-sm">
                  <strong className="text-sm">Recent Daily Trend (Real Records)</strong>
                  {platform.timeline.length === 0 ? (
                    <p className="text-xs text-muted">No daily trend entries recorded.</p>
                  ) : (
                    <svg
                      viewBox={`0 0 ${Math.max(120, platform.timeline.length * 28)} 56`}
                      style={{ width: "100%", height: "96px", overflow: "visible" }}
                      aria-label="Daily donated versus delivered volume chart"
                    >
                      {platform.timeline.map((day, idx) => {
                        const x = idx * 28 + 4;
                        const hDonated = Math.max(
                          2,
                          Math.round((day.donatedQuantity / maxTimelineQty) * 38)
                        );
                        const hDelivered = Math.round(
                          (day.deliveredQuantity / maxTimelineQty) * 38
                        );
                        return (
                          <g key={day.date}>
                            <rect
                              x={x}
                              y={42 - hDonated}
                              width="9"
                              height={hDonated}
                              rx="2"
                              fill="var(--color-sage)"
                              opacity="0.6"
                            >
                              <title>{`${day.date}: Donated ${day.donatedQuantity}`}</title>
                            </rect>
                            <rect
                              x={x + 11}
                              y={42 - hDelivered}
                              width="9"
                              height={hDelivered}
                              rx="2"
                              fill="var(--color-forest)"
                            >
                              <title>{`${day.date}: Delivered ${day.deliveredQuantity}`}</title>
                            </rect>
                            <text
                              x={x + 10}
                              y="53"
                              textAnchor="middle"
                              fontSize="6"
                              fill="currentColor"
                              opacity="0.65"
                            >
                              {day.date.slice(5)}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  )}
                </div>
              </Card>
            </div>
          )}
        </div>
      )}
    </SectionPanel>
  );
}
