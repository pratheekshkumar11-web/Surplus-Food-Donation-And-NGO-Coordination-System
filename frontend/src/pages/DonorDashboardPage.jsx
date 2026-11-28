import { useCallback, useEffect, useMemo, useState } from "react";
import {
  MetricGrid,
  SectionPanel,
} from "../components/dashboard/DashboardWidgets.jsx";
import DonationFormModal from "../components/donations/DonationFormModal.jsx";
import { Badge } from "../components/ui/Badge.jsx";
import Button from "../components/ui/Button.jsx";
import { Card } from "../components/ui/Card.jsx";
import Modal from "../components/ui/Modal.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { MOCK_DONOR_DASHBOARD } from "../data/mockData.js";
import DashboardLayout from "../layouts/DashboardLayout.jsx";
import {
  cancelDonation,
  fetchDonorDonations,
  respondToDonationRequest,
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
  { label: "My Donations", href: "#my-donations" },
  { label: "NGO Requests", href: "#incoming-requests" },
];

export default function DonorDashboardPage() {
  const { user, isAuthenticated } = useAuth();
  const isDonorSession = isAuthenticated && user?.role === "DONOR";

  const [donations, setDonations] = useState([]);
  const [statusTab, setStatusTab] = useState("ALL");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busyKey, setBusyKey] = useState("");

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingDonation, setEditingDonation] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);

  const loadDonations = useCallback(
    async (signal) => {
      if (!isDonorSession) {
        setDonations([]);
        return;
      }

      setIsLoading(true);
      setError("");
      try {
        const res = await fetchDonorDonations("ALL", signal);
        setDonations(res?.data?.donations || []);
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

  const metrics = useMemo(() => {
    const availableCount = donations.filter(
      (d) => d.status === "AVAILABLE" || d.status === "REQUESTED"
    ).length;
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
      { label: "Open Donations", value: String(availableCount), meta: "AVAILABLE / REQUESTED" },
      { label: "Pending NGO Requests", value: String(pendingRequestsCount), meta: "Awaiting your decision" },
      { label: "Accepted / In Progress", value: String(acceptedOrActive), meta: "Committed to NGOs" },
      { label: "Completed / Past", value: String(historyCount), meta: "Delivered, cancelled or expired" },
    ];
  }, [donations]);

  const filteredDonations = useMemo(() => {
    if (statusTab === "ACTIVE") {
      return donations.filter((d) =>
        ["AVAILABLE", "REQUESTED", "ACCEPTED", "ASSIGNED", "PICKED_UP", "IN_TRANSIT"].includes(
          d.status
        )
      );
    }
    if (statusTab === "HISTORY") {
      return donations.filter((d) =>
        ["DELIVERED", "CANCELLED", "EXPIRED"].includes(d.status)
      );
    }
    return donations;
  }, [donations, statusTab]);

  const allIncomingRequests = useMemo(() => {
    return donations.flatMap((donation) =>
      (donation.requests || []).map((req) => ({ ...req, parentDonation: donation }))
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

  return (
    <DashboardLayout
      role="donor"
      roleLabel="Food Donor"
      userName={MOCK_DONOR_DASHBOARD.profile.userName}
      organization={MOCK_DONOR_DASHBOARD.profile.organization}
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
            donations, edit or cancel eligible listings, review incoming NGO
            requests, and inspect your donation history.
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

          <section id="my-donations">
            <SectionPanel
              title="Donation Listings & History"
              subtitle="Create, edit, or cancel eligible donations. Completed, accepted, cancelled, or expired donations are locked."
              action={
                <div className="row-wrap">
                  {[
                    { key: "ALL", label: "All" },
                    { key: "ACTIVE", label: "Active" },
                    { key: "HISTORY", label: "History" },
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
