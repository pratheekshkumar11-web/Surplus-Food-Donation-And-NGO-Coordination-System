import { useCallback, useEffect, useMemo, useState } from "react";
import ImpactAnalyticsPanel from "../components/analytics/ImpactAnalyticsPanel.jsx";
import {
  MetricGrid,
  SectionPanel,
} from "../components/dashboard/DashboardWidgets.jsx";
import DeliveryTrackerPanel from "../components/delivery/DeliveryTrackerPanel.jsx";
import DonationFormModal from "../components/donations/DonationFormModal.jsx";
import RecommendationCard from "../components/matching/RecommendationCard.jsx";
import { Badge } from "../components/ui/Badge.jsx";
import Button from "../components/ui/Button.jsx";
import { Card } from "../components/ui/Card.jsx";
import { Checkbox, Input, Select } from "../components/ui/Input.jsx";
import Modal from "../components/ui/Modal.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import DashboardLayout from "../layouts/DashboardLayout.jsx";
import {
  acceptRecommendation,
  cancelDonation,
  fetchDonationRecommendations,
  fetchDonorDonations,
  fetchMyDeliveries,
  ignoreRecommendation,
  respondToDonationRequest,
  restoreRecommendation,
} from "../services/api.js";
import {
  CATEGORY_LABELS,
  DONATION_STATUS_META,
  REQUEST_STATUS_META,
  formatDateTime,
} from "../utils/donationFormatters.js";

const EDITABLE_STATUSES = new Set(["AVAILABLE", "REQUESTED"]);
const CANCELLABLE_STATUSES = new Set([
  "AVAILABLE",
  "REQUESTED",
  "ACCEPTED",
  "ASSIGNED",
]);

const NAV_ITEMS = [
  { label: "Overview", href: "#overview" },
  { label: "Impact Analytics", href: "#donor-impact" },
  { label: "Recommended NGOs", href: "#recommended-ngos" },
  { label: "My Donations", href: "#my-donations" },
  { label: "NGO Requests", href: "#incoming-requests" },
  { label: "Live Deliveries", href: "#delivery-tracking" },
  { label: "Recent Activity", href: "#recent-activity" },
];

export default function DonorDashboardPage() {
  const { user, isAuthenticated } = useAuth();
  const isDonorSession = isAuthenticated && user?.role === "DONOR";

  const [donations, setDonations] = useState([]);
  const [deliveries, setDeliveries] = useState([]);
  const [statusTab, setStatusTab] = useState("ALL");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionNotice, setActionNotice] = useState("");
  const [busyKey, setBusyKey] = useState("");

  const [selectedRecDonationId, setSelectedRecDonationId] = useState("");
  const [recommendations, setRecommendations] = useState([]);
  const [recLoading, setRecLoading] = useState(false);
  const [recError, setRecError] = useState("");
  const [recFilters, setRecFilters] = useState({
    minScore: "",
    maxDistanceKm: "",
    verifiedOnly: false,
    includeIgnored: false,
  });

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingDonation, setEditingDonation] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);

  const loadDonations = useCallback(
    async (signal) => {
      if (!isDonorSession) {
        setDonations([]);
        setDeliveries([]);
        return;
      }

      setIsLoading(true);
      setError("");
      try {
        const [donRes, delivRes] = await Promise.all([
          fetchDonorDonations("ALL", signal),
          fetchMyDeliveries(signal),
        ]);
        const list = donRes?.data?.donations || [];
        setDonations(list);
        setDeliveries(delivRes?.data?.deliveries || []);
      } catch (err) {
        if (err.name !== "AbortError") {
          setError(err.message || "Unable to load donor donations.");
        }
      } finally {
        setIsLoading(false);
      }
    },
    [isDonorSession]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadDonations(controller.signal);
    return () => controller.abort();
  }, [loadDonations]);

  const openDonations = useMemo(
    () =>
      donations.filter(
        (d) => d.status === "AVAILABLE" || d.status === "REQUESTED"
      ),
    [donations]
  );

  useEffect(() => {
    if (openDonations.length === 0) {
      setSelectedRecDonationId("");
      setRecommendations([]);
      return;
    }
    const stillOpen = openDonations.some(
      (d) => d.id === selectedRecDonationId
    );
    if (!stillOpen) {
      setSelectedRecDonationId(openDonations[0].id);
    }
  }, [openDonations, selectedRecDonationId]);

  const loadRecommendations = useCallback(
    async (signal) => {
      if (!isDonorSession || !selectedRecDonationId) {
        setRecommendations([]);
        return;
      }
      setRecLoading(true);
      setRecError("");
      try {
        const res = await fetchDonationRecommendations(
          selectedRecDonationId,
          {
            minScore: recFilters.minScore || undefined,
            maxDistanceKm: recFilters.maxDistanceKm || undefined,
            verifiedOnly: recFilters.verifiedOnly ? "true" : undefined,
            includeIgnored: recFilters.includeIgnored ? "true" : undefined,
          },
          signal
        );
        setRecommendations(res?.data?.recommendations || []);
      } catch (err) {
        if (err.name !== "AbortError") {
          setRecError(err.message || "Unable to load NGO recommendations.");
        }
      } finally {
        setRecLoading(false);
      }
    },
    [isDonorSession, selectedRecDonationId, recFilters]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadRecommendations(controller.signal);
    return () => controller.abort();
  }, [loadRecommendations]);

  const metrics = useMemo(() => {
    const availableCount = openDonations.length;
    const pendingRequestsCount = donations.reduce(
      (acc, d) =>
        acc + (d.requests || []).filter((r) => r.status === "PENDING").length,
      0
    );
    const acceptedOrActive = donations.filter((d) =>
      ["ACCEPTED", "ASSIGNED", "PICKED_UP", "IN_TRANSIT"].includes(d.status)
    ).length;
    const historyCount = donations.filter((d) =>
      ["DELIVERED", "CANCELLED", "EXPIRED"].includes(d.status)
    ).length;

    return [
      {
        label: "Open Donations",
        value: String(availableCount),
        meta: "AVAILABLE / REQUESTED",
      },
      {
        label: "Pending NGO Requests",
        value: String(pendingRequestsCount),
        meta: "Awaiting your decision",
      },
      {
        label: "Accepted / In Progress",
        value: String(acceptedOrActive),
        meta: "Committed to NGOs",
      },
      {
        label: "Completed / Past",
        value: String(historyCount),
        meta: "Delivered, cancelled or expired",
      },
    ];
  }, [donations, openDonations]);

  const filteredDonations = useMemo(() => {
    if (statusTab === "ACTIVE") {
      return donations.filter((d) =>
        ["AVAILABLE", "REQUESTED"].includes(d.status)
      );
    }
    if (statusTab === "ACCEPTED") {
      return donations.filter((d) =>
        ["ACCEPTED", "ASSIGNED", "PICKED_UP", "IN_TRANSIT"].includes(d.status)
      );
    }
    if (statusTab === "COMPLETED") {
      return donations.filter((d) => d.status === "DELIVERED");
    }
    if (statusTab === "HISTORY") {
      return donations.filter((d) =>
        ["DELIVERED", "CANCELLED", "EXPIRED"].includes(d.status)
      );
    }
    return donations;
  }, [donations, statusTab]);

  const recentActivity = useMemo(() => {
    const events = [];
    for (const d of donations) {
      events.push({
        id: `don-${d.id}`,
        at: d.updatedAt || d.createdAt,
        title: `Donation "${d.title}" (${d.status})`,
        detail: `${d.quantity} ${d.quantityUnit} • Expires ${formatDateTime(
          d.expiresAt
        )}`,
        variant: DONATION_STATUS_META[d.status]?.variant || "neutral",
      });
      for (const req of d.requests || []) {
        events.push({
          id: `req-${req.id}`,
          at: req.respondedAt || req.createdAt,
          title: `NGO Request: ${req.ngoProfile?.organizationName || "NGO"} (${
            req.status
          })`,
          detail: `${req.requestedQuantity} ${d.quantityUnit} of "${d.title}"`,
          variant: REQUEST_STATUS_META[req.status]?.variant || "neutral",
        });
      }
    }
    for (const deliv of deliveries) {
      events.push({
        id: `deliv-${deliv.id}`,
        at: deliv.updatedAt || deliv.createdAt,
        title: `Delivery "${deliv.donation?.title || "Batch"}" (${deliv.status})`,
        detail: deliv.volunteer?.fullName
          ? `Courier: ${deliv.volunteer.fullName}`
          : "Awaiting volunteer assignment",
        variant: deliv.status === "DELIVERY_CONFIRMED" ? "forest" : "sage",
      });
    }
    return events
      .sort((a, b) => new Date(b.at) - new Date(a.at))
      .slice(0, 10);
  }, [donations, deliveries]);

  const allIncomingRequests = useMemo(() => {
    return donations.flatMap((donation) =>
      (donation.requests || []).map((req) => ({
        ...req,
        parentDonation: donation,
      }))
    );
  }, [donations]);

  const handleSavedDonation = (saved) => {
    setDonations((prev) => {
      const exists = prev.some((item) => item.id === saved.id);
      if (exists) {
        return prev.map((item) => (item.id === saved.id ? saved : item));
      }
      return [saved, ...prev];
    });
    if (EDITABLE_STATUSES.has(saved.status)) {
      setSelectedRecDonationId(saved.id);
    }
    loadRecommendations();
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setBusyKey(`cancel:${cancelTarget.id}`);
    setActionError("");
    try {
      const res = await cancelDonation(cancelTarget.id);
      handleSavedDonation(res.data.donation);
      setCancelTarget(null);
    } catch (err) {
      setActionError(err.message || "Unable to cancel donation.");
      setCancelTarget(null);
    } finally {
      setBusyKey("");
    }
  };

  const handleRespondToRequest = async (donationId, requestId, action) => {
    setBusyKey(`req:${requestId}`);
    setActionError("");
    try {
      const res = await respondToDonationRequest(donationId, requestId, action);
      handleSavedDonation(res.data.donation);
    } catch (err) {
      setActionError(err.message || "Unable to process request decision.");
      loadDonations();
    } finally {
      setBusyKey("");
    }
  };

  const handleAcceptOrInviteRecommendation = async (rec) => {
    setBusyKey(`rec:${rec.id}`);
    setActionError("");
    setActionNotice("");
    try {
      const res = await acceptRecommendation(rec.id, {});
      if (res.data.outcome === "REQUEST_ACCEPTED") {
        setActionNotice(
          `Accepted ${rec.ngoProfile?.organizationName || "NGO"} request for this donation.`
        );
        await loadDonations();
      } else if (res.data.outcome === "INVITED_NGO") {
        setActionNotice(
          `Sent match notification to ${rec.ngoProfile?.organizationName || "NGO"}. They must explicitly submit a request before the donation is accepted.`
        );
        await loadRecommendations();
      }
    } catch (err) {
      setActionError(err.message || "Unable to process recommendation.");
    } finally {
      setBusyKey("");
    }
  };

  const handleIgnoreRec = async (rec) => {
    setBusyKey(`rec:${rec.id}`);
    setActionError("");
    try {
      await ignoreRecommendation(rec.id);
      await loadRecommendations();
    } catch (err) {
      setActionError(err.message || "Unable to ignore recommendation.");
    } finally {
      setBusyKey("");
    }
  };

  const handleRestoreRec = async (rec) => {
    setBusyKey(`rec:${rec.id}`);
    setActionError("");
    try {
      await restoreRecommendation(rec.id);
      await loadRecommendations();
    } catch (err) {
      setActionError(err.message || "Unable to restore recommendation.");
    } finally {
      setBusyKey("");
    }
  };

  return (
    <DashboardLayout
      role="donor"
      roleLabel="Food Donor"
      userName={user?.fullName || "Donor Workspace"}
      organization={user?.donorProfile?.organizationName || "Food Donor Organization"}
      navItems={NAV_ITEMS}
      isLiveData={isDonorSession}
      actions={
        isDonorSession ? (
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setEditingDonation(null);
              setFormModalOpen(true);
            }}
          >
            + Create Donation
          </Button>
        ) : (
          <Button variant="primary" size="sm" to="/login">
            Sign In as Donor
          </Button>
        )
      }
    >
      {!isDonorSession ? (
        <Card className="stack-md">
          <h2 style={{ fontSize: "1.25rem" }}>Donor Sign-In Required</h2>
          <p className="text-sm text-secondary">
            Sign in with a <strong>DONOR</strong> account to create surplus food
            donations, inspect transparent NGO match recommendations, and manage
            requests.
          </p>
          <div className="row-wrap">
            <Button variant="primary" size="sm" to="/login">
              Sign In
            </Button>
            <Button variant="outline" size="sm" to="/signup">
              Register as Donor
            </Button>
            <Button variant="ghost" size="sm" to="/donations">
              Browse Open Listings
            </Button>
          </div>
        </Card>
      ) : (
        <>
          <div id="overview">
            <MetricGrid metrics={metrics} />
          </div>

          {actionError && (
            <div className="alert-banner alert-banner--terracotta" role="alert">
              <strong className="text-sm">Action Error</strong>
              <p className="text-sm text-secondary">{actionError}</p>
            </div>
          )}

          {actionNotice && (
            <div className="alert-banner" role="status">
              <strong className="text-sm">Recommendation Update</strong>
              <p className="text-sm text-secondary">{actionNotice}</p>
            </div>
          )}

          <section id="recommended-ngos">
            <SectionPanel
              title="Recommended NGOs for Active Donations"
              subtitle="Advisory suitability ranking (Distance 30%, Category 20%, Quantity 20%, Urgency 15%, Capacity 15%). Donations are never auto-accepted by score."
            >
              {openDonations.length === 0 ? (
                <p className="text-sm text-secondary">
                  Publish an active surplus donation to see ranked NGO matches.
                </p>
              ) : (
                <div className="stack-md">
                  <div className="grid-4" style={{ alignItems: "end" }}>
                    <Select
                      label="Select Open Donation"
                      value={selectedRecDonationId}
                      onChange={(e) => setSelectedRecDonationId(e.target.value)}
                      options={openDonations.map((d) => ({
                        value: d.id,
                        label: `${d.title} (${d.quantity} ${d.quantityUnit})`,
                      }))}
                    />
                    <Input
                      label="Minimum Match Score"
                      type="number"
                      min="0"
                      max="100"
                      placeholder="e.g., 50"
                      value={recFilters.minScore}
                      onChange={(e) =>
                        setRecFilters((p) => ({
                          ...p,
                          minScore: e.target.value,
                        }))
                      }
                    />
                    <Input
                      label="Max Distance (km)"
                      type="number"
                      min="1"
                      placeholder="e.g., 15"
                      value={recFilters.maxDistanceKm}
                      onChange={(e) =>
                        setRecFilters((p) => ({
                          ...p,
                          maxDistanceKm: e.target.value,
                        }))
                      }
                    />
                    <div className="stack-sm">
                      <Checkbox
                        label="Verified NGOs only"
                        checked={recFilters.verifiedOnly}
                        onChange={(e) =>
                          setRecFilters((p) => ({
                            ...p,
                            verifiedOnly: e.target.checked,
                          }))
                        }
                      />
                      <Checkbox
                        label="Show ignored matches"
                        checked={recFilters.includeIgnored}
                        onChange={(e) =>
                          setRecFilters((p) => ({
                            ...p,
                            includeIgnored: e.target.checked,
                          }))
                        }
                      />
                    </div>
                  </div>

                  {recLoading ? (
                    <p className="text-sm text-muted">
                      Calculating NGO match scores...
                    </p>
                  ) : recError ? (
                    <p className="text-sm text-secondary">{recError}</p>
                  ) : recommendations.length === 0 ? (
                    <p className="text-sm text-secondary">
                      No eligible NGO recommendations match the current filters.
                    </p>
                  ) : (
                    <div className="grid-2">
                      {recommendations.map((rec) => (
                        <RecommendationCard
                          key={rec.id}
                          recommendation={rec}
                          perspective="donor"
                          isBusy={busyKey === `rec:${rec.id}`}
                          onAccept={handleAcceptOrInviteRecommendation}
                          onIgnore={handleIgnoreRec}
                          onRestore={handleRestoreRec}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </SectionPanel>
          </section>

          <section id="my-donations">
            <SectionPanel
              title="Donation Listings & History"
              subtitle="Create, edit, or cancel eligible donations. Completed, accepted, cancelled, or expired donations are locked."
              action={
                <div className="row-wrap">
                  {[
                    { key: "ALL", label: "All" },
                    { key: "ACTIVE", label: "Active Open" },
                    { key: "ACCEPTED", label: "Accepted / Transit" },
                    { key: "COMPLETED", label: "Completed" },
                    { key: "HISTORY", label: "All Past" },
                  ].map((tab) => (
                    <Button
                      key={tab.key}
                      variant={statusTab === tab.key ? "primary" : "outline"}
                      size="sm"
                      onClick={() => setStatusTab(tab.key)}
                    >
                      {tab.label}
                    </Button>
                  ))}
                </div>
              }
            >
              {isLoading ? (
                <p className="text-sm text-muted">Loading your donations...</p>
              ) : error ? (
                <div className="stack-sm">
                  <p className="text-sm text-secondary">{error}</p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => loadDonations()}
                  >
                    Retry
                  </Button>
                </div>
              ) : filteredDonations.length === 0 ? (
                <div className="stack-sm">
                  <p className="text-sm text-secondary">
                    No donations found in this view.
                  </p>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setEditingDonation(null);
                      setFormModalOpen(true);
                    }}
                  >
                    Publish Your First Donation
                  </Button>
                </div>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Food Batch</th>
                        <th>Quantity</th>
                        <th>Consume Before</th>
                        <th>Status</th>
                        <th>Requests</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredDonations.map((item) => {
                        const statusMeta = DONATION_STATUS_META[item.status] || {
                          label: item.status,
                          variant: "neutral",
                        };
                        const canEdit = EDITABLE_STATUSES.has(item.status);
                        const canCancel = CANCELLABLE_STATUSES.has(item.status);
                        const pendingReqCount = (item.requests || []).filter(
                          (r) => r.status === "PENDING"
                        ).length;

                        return (
                          <tr key={item.id}>
                            <td>
                              <strong>{item.title}</strong>
                              <div className="text-xs text-muted">
                                {CATEGORY_LABELS[item.category] || item.category}
                              </div>
                            </td>
                            <td>
                              {item.quantity} {item.quantityUnit}
                            </td>
                            <td>{formatDateTime(item.expiresAt)}</td>
                            <td>
                              <Badge variant={statusMeta.variant}>
                                {statusMeta.label}
                              </Badge>
                            </td>
                            <td>
                              {pendingReqCount > 0 ? (
                                <Badge variant="sage">
                                  {pendingReqCount} pending
                                </Badge>
                              ) : (
                                <span className="text-xs text-muted">
                                  {(item.requests || []).length} total
                                </span>
                              )}
                            </td>
                            <td>
                              <div className="row-wrap">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  to={`/donations/${item.id}`}
                                >
                                  Details
                                </Button>
                                {canEdit && (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => {
                                      setEditingDonation(item);
                                      setFormModalOpen(true);
                                    }}
                                  >
                                    Edit
                                  </Button>
                                )}
                                {canCancel && (
                                  <Button
                                    variant="terracotta"
                                    size="sm"
                                    disabled={busyKey === `cancel:${item.id}`}
                                    onClick={() => setCancelTarget(item)}
                                  >
                                    Cancel
                                  </Button>
                                )}
                              </div>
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

          <section id="incoming-requests">
            <SectionPanel
              title="NGO Donation Requests"
              subtitle="Accepting one NGO request atomically locks the donation and declines competing pending requests."
            >
              {allIncomingRequests.length === 0 ? (
                <p className="text-sm text-secondary">
                  No NGO requests received yet.
                </p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Donation Batch</th>
                        <th>Requesting NGO</th>
                        <th>Requested Qty</th>
                        <th>Status</th>
                        <th>Decision</th>
                      </tr>
                    </thead>
                    <tbody>
                      {allIncomingRequests.map((req) => {
                        const reqMeta = REQUEST_STATUS_META[req.status] || {
                          label: req.status,
                          variant: "neutral",
                        };
                        const isPending = req.status === "PENDING";
                        const canRespond =
                          isPending &&
                          EDITABLE_STATUSES.has(req.parentDonation.status);

                        return (
                          <tr key={req.id}>
                            <td>
                              <strong>{req.parentDonation.title}</strong>
                              {req.notes && (
                                <div className="text-xs text-muted">
                                  Note: {req.notes}
                                </div>
                              )}
                            </td>
                            <td>
                              <strong>
                                {req.ngoProfile?.organizationName || "NGO"}
                              </strong>
                              <div className="text-xs text-muted">
                                {req.ngoProfile?.serviceArea} &middot;{" "}
                                {req.ngoProfile?.verificationStatus}
                              </div>
                            </td>
                            <td>
                              {req.requestedQuantity}{" "}
                              {req.parentDonation.quantityUnit}
                            </td>
                            <td>
                              <Badge variant={reqMeta.variant}>
                                {reqMeta.label}
                              </Badge>
                            </td>
                            <td>
                              {canRespond ? (
                                <div className="row-wrap">
                                  <Button
                                    variant="primary"
                                    size="sm"
                                    disabled={busyKey === `req:${req.id}`}
                                    onClick={() =>
                                      handleRespondToRequest(
                                        req.donationId,
                                        req.id,
                                        "ACCEPT"
                                      )
                                    }
                                  >
                                    {busyKey === `req:${req.id}`
                                      ? "Working..."
                                      : "Accept"}
                                  </Button>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={busyKey === `req:${req.id}`}
                                    onClick={() =>
                                      handleRespondToRequest(
                                        req.donationId,
                                        req.id,
                                        "REJECT"
                                      )
                                    }
                                  >
                                    Reject
                                  </Button>
                                </div>
                              ) : (
                                <span className="text-xs text-muted">
                                  Decision recorded
                                </span>
                              )}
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

          <section id="delivery-tracking">
            <SectionPanel
              title="Active Delivery Tracking &amp; Pickup QR"
              subtitle="Track volunteer pickup &amp; transit via Socket.IO and show your single-use Pickup QR code to the assigned courier."
            >
              {deliveries.length === 0 ? (
                <p className="text-sm text-secondary">
                  No volunteer deliveries scheduled yet. After accepting an NGO
                  request, the NGO can request a volunteer courier.
                </p>
              ) : (
                <div className="stack-md">
                  {deliveries.map((delivery) => (
                    <DeliveryTrackerPanel
                      key={delivery.id}
                      delivery={delivery}
                      viewerRole="DONOR"
                      onReload={() => loadDonations()}
                    />
                  ))}
                </div>
              )}
            </SectionPanel>
          </section>

          <section id="recent-activity">
            <SectionPanel
              title="Recent Activity"
              subtitle="Chronological log of your surplus donations, incoming NGO requests, acceptances, and delivery updates."
            >
              {recentActivity.length === 0 ? (
                <p className="text-sm text-secondary">
                  No donor activity recorded yet. Publish a surplus batch to get started.
                </p>
              ) : (
                <div className="activity-list">
                  {recentActivity.map((act) => (
                    <div key={act.id} className="activity-item">
                      <div className="row-between">
                        <strong className="text-sm">{act.title}</strong>
                        <span className="text-xs text-muted">
                          {formatDateTime(act.at)}
                        </span>
                      </div>
                      <div className="row-between">
                        <span className="text-xs text-secondary">
                          {act.detail}
                        </span>
                        <Badge variant={act.variant}>Logged</Badge>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SectionPanel>
          </section>

          <section id="donor-impact">
            <ImpactAnalyticsPanel title="Donor &amp; Platform Impact Analytics" />
          </section>

          <DonationFormModal
            isOpen={formModalOpen}
            onClose={() => {
              setFormModalOpen(false);
              setEditingDonation(null);
            }}
            editingDonation={editingDonation}
            donorProfile={user?.donorProfile}
            onSaved={handleSavedDonation}
          />

          <Modal
            isOpen={Boolean(cancelTarget)}
            onClose={() => setCancelTarget(null)}
            title="Cancel Surplus Donation"
            subtitle={cancelTarget?.title}
            footer={
              <>
                <Button
                  variant="outline"
                  onClick={() => setCancelTarget(null)}
                >
                  Keep Active
                </Button>
                <Button
                  variant="terracotta"
                  disabled={busyKey === `cancel:${cancelTarget?.id}`}
                  onClick={handleConfirmCancel}
                >
                  {busyKey === `cancel:${cancelTarget?.id}`
                    ? "Cancelling..."
                    : "Confirm Cancellation"}
                </Button>
              </>
            }
          >
            <p className="text-sm text-secondary">
              Cancelling marks this donation as <strong>CANCELLED</strong> and
              cancels any pending or approved NGO requests attached to it.
            </p>
          </Modal>
        </>
      )}
    </DashboardLayout>
  );
}
