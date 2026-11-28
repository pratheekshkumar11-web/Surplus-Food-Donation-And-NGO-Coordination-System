import { useCallback, useEffect, useMemo, useState } from "react";
import ImpactAnalyticsPanel from "../components/analytics/ImpactAnalyticsPanel.jsx";
import {
  MetricGrid,
  SectionPanel,
} from "../components/dashboard/DashboardWidgets.jsx";
import DeliveryTrackerPanel from "../components/delivery/DeliveryTrackerPanel.jsx";
import DonationCard from "../components/donations/DonationCard.jsx";
import RecommendationCard from "../components/matching/RecommendationCard.jsx";
import { Badge } from "../components/ui/Badge.jsx";
import Button from "../components/ui/Button.jsx";
import { Card } from "../components/ui/Card.jsx";
import { Checkbox, Input, Select, Textarea } from "../components/ui/Input.jsx";
import Modal from "../components/ui/Modal.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import DashboardLayout from "../layouts/DashboardLayout.jsx";
import {
  acceptRecommendation,
  fetchDonations,
  fetchMyDeliveries,
  fetchMyNgoRequests,
  fetchNgoRecommendations,
  ignoreRecommendation,
  requestDonation,
  requestVolunteerDelivery,
  restoreRecommendation,
} from "../services/api.js";
import {
  DELIVERY_STATUS_META,
  REQUEST_STATUS_META,
  formatDateTime,
} from "../utils/donationFormatters.js";

const NAV_ITEMS = [
  { label: "Overview", href: "#ngo-overview" },
  { label: "Impact Analytics", href: "#ngo-impact" },
  { label: "Recommended Donations", href: "#recommended-donations" },
  { label: "Accepted & Requests", href: "#incoming-queue" },
  { label: "Incoming Deliveries", href: "#delivery-tracking" },
  { label: "Browse All Donations", href: "#nearby-matches" },
];

export default function NGODashboardPage() {
  const { user, isAuthenticated } = useAuth();
  const isNgoSession = isAuthenticated && user?.role === "NGO";

  const [donations, setDonations] = useState([]);
  const [myRequests, setMyRequests] = useState([]);
  const [deliveries, setDeliveries] = useState([]);
  const [requestStatusTab, setRequestStatusTab] = useState("ALL");
  const [recommendations, setRecommendations] = useState([]);
  const [busyDispatchId, setBusyDispatchId] = useState("");

  const [filters, setFilters] = useState({
    category: "ALL",
    minQuantity: "",
    location: "",
    urgency: "ALL",
  });

  const [recFilters, setRecFilters] = useState({
    minScore: "",
    maxDistanceKm: "",
    category: "ALL",
    urgency: "ALL",
    includeIgnored: false,
  });

  const [isLoading, setIsLoading] = useState(false);
  const [recLoading, setRecLoading] = useState(false);
  const [error, setError] = useState("");
  const [recError, setRecError] = useState("");
  const [actionNotice, setActionNotice] = useState("");
  const [busyRecId, setBusyRecId] = useState("");

  const [selectedDonation, setSelectedDonation] = useState(null);
  const [reqQuantity, setReqQuantity] = useState("");
  const [reqNotes, setReqNotes] = useState("");
  const [reqError, setReqError] = useState("");
  const [isRequesting, setIsRequesting] = useState(false);

  const loadData = useCallback(
    async (signal) => {
      setIsLoading(true);
      setError("");
      try {
        const [donationsRes, requestsRes, deliveriesRes] = await Promise.all([
          fetchDonations(filters, signal),
          isNgoSession ? fetchMyNgoRequests(signal) : Promise.resolve(null),
          isNgoSession ? fetchMyDeliveries(signal) : Promise.resolve(null),
        ]);
        setDonations(donationsRes?.data?.donations || []);
        if (requestsRes) {
          setMyRequests(requestsRes?.data?.requests || []);
        } else {
          setMyRequests([]);
        }
        if (deliveriesRes) {
          setDeliveries(deliveriesRes?.data?.deliveries || []);
        } else {
          setDeliveries([]);
        }
      } catch (err) {
        if (err.name !== "AbortError") {
          setError(err.message || "Unable to load NGO workspace data.");
        }
      } finally {
        setIsLoading(false);
      }
    },
    [filters, isNgoSession]
  );

  const loadRecommendations = useCallback(
    async (signal) => {
      if (!isNgoSession) {
        setRecommendations([]);
        return;
      }
      setRecLoading(true);
      setRecError("");
      try {
        const res = await fetchNgoRecommendations(
          {
            minScore: recFilters.minScore || undefined,
            maxDistanceKm: recFilters.maxDistanceKm || undefined,
            category: recFilters.category,
            urgency: recFilters.urgency,
            includeIgnored: recFilters.includeIgnored ? "true" : undefined,
          },
          signal
        );
        setRecommendations(res?.data?.recommendations || []);
      } catch (err) {
        if (err.name !== "AbortError") {
          setRecError(
            err.message || "Unable to load donation recommendations."
          );
        }
      } finally {
        setRecLoading(false);
      }
    },
    [isNgoSession, recFilters]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadData(controller.signal);
    return () => controller.abort();
  }, [loadData]);

  useEffect(() => {
    const controller = new AbortController();
    loadRecommendations(controller.signal);
    return () => controller.abort();
  }, [loadRecommendations]);

  const metrics = useMemo(() => {
    const urgentCount = donations.filter(
      (d) => d.urgencyLevel === "URGENT"
    ).length;
    const pendingCount = myRequests.filter(
      (r) => r.status === "PENDING"
    ).length;
    const approvedCount = myRequests.filter(
      (r) => r.status === "APPROVED"
    ).length;

    return [
      {
        label: "Recommended Matches",
        value: isNgoSession ? String(recommendations.length) : "—",
        meta: isNgoSession ? "Ranked by suitability score" : "Sign in as NGO",
      },
      {
        label: "Open Surplus Batches",
        value: String(donations.length),
        meta: `${urgentCount} urgent (< 3h)`,
      },
      {
        label: "Pending Requests",
        value: String(pendingCount),
        meta: isNgoSession ? "Awaiting donor acceptance" : "Sign in as NGO",
      },
      {
        label: "Approved Claims",
        value: String(approvedCount),
        meta: isNgoSession ? "Ready for pickup coordination" : "Sign in as NGO",
      },
    ];
  }, [donations, myRequests, recommendations, isNgoSession]);

  const requestedDonationIds = useMemo(
    () => new Set(myRequests.map((r) => r.donationId)),
    [myRequests]
  );

  const openRequestModal = (donation) => {
    setSelectedDonation(donation);
    setReqQuantity(String(donation.quantity));
    setReqNotes("");
    setReqError("");
  };

  const handleSubmitRequest = async (event) => {
    event.preventDefault();
    if (!selectedDonation) return;

    const qty = Number(reqQuantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      setReqError("Requested quantity must be greater than 0.");
      return;
    }
    if (qty > selectedDonation.quantity) {
      setReqError(
        `Cannot exceed available quantity (${selectedDonation.quantity} ${selectedDonation.quantityUnit}).`
      );
      return;
    }

    setIsRequesting(true);
    setReqError("");
    try {
      await requestDonation(selectedDonation.id, {
        requestedQuantity: qty,
        notes: reqNotes.trim() || undefined,
      });
      setSelectedDonation(null);
      await Promise.all([loadData(), loadRecommendations()]);
    } catch (err) {
      setReqError(err.message || "Unable to submit request.");
    } finally {
      setIsRequesting(false);
    }
  };

  const handleAcceptRecommendation = async (rec) => {
    setBusyRecId(rec.id);
    setRecError("");
    setActionNotice("");
    try {
      await acceptRecommendation(rec.id, {});
      setActionNotice(
        `Submitted an explicit donation request for "${rec.donation?.title}". Donor approval is required before pickup.`
      );
      await Promise.all([loadData(), loadRecommendations()]);
    } catch (err) {
      setRecError(err.message || "Unable to submit request from recommendation.");
    } finally {
      setBusyRecId("");
    }
  };

  const handleIgnoreRecommendation = async (rec) => {
    setBusyRecId(rec.id);
    setRecError("");
    try {
      await ignoreRecommendation(rec.id);
      await loadRecommendations();
    } catch (err) {
      setRecError(err.message || "Unable to ignore recommendation.");
    } finally {
      setBusyRecId("");
    }
  };

  const handleRestoreRecommendation = async (rec) => {
    setBusyRecId(rec.id);
    setRecError("");
    try {
      await restoreRecommendation(rec.id);
      await loadRecommendations();
    } catch (err) {
      setRecError(err.message || "Unable to restore recommendation.");
    } finally {
      setBusyRecId("");
    }
  };

  const handleRequestVolunteer = async (req) => {
    setBusyDispatchId(req.id);
    setError("");
    setActionNotice("");
    try {
      await requestVolunteerDelivery({ donationId: req.donationId });
      setActionNotice(
        `Volunteer pickup requested for "${req.donation?.title}". Nearby volunteers can now claim this delivery run.`
      );
      await loadData();
    } catch (err) {
      setError(err.message || "Unable to request a volunteer for this batch.");
    } finally {
      setBusyDispatchId("");
    }
  };

  const filteredRequests = useMemo(() => {
    if (requestStatusTab === "APPROVED") {
      return myRequests.filter((r) => r.status === "APPROVED");
    }
    if (requestStatusTab === "PENDING") {
      return myRequests.filter((r) => r.status === "PENDING");
    }
    return myRequests;
  }, [myRequests, requestStatusTab]);

  return (
    <DashboardLayout
      role="ngo"
      roleLabel="NGO Coordinator"
      userName={user?.fullName || "NGO Coordinator Workspace"}
      organization={
        user?.ngoProfile?.organizationName || "Registered NGO Organization"
      }
      navItems={NAV_ITEMS}
      isLiveData
      actions={
        <div className="row-wrap">
          {isNgoSession && (
            <Button variant="outline" size="sm" to="/settings">
              Update Food Requirements
            </Button>
          )}
          <Button variant="outline" size="sm" to="/donations">
            Public Surplus Board
          </Button>
        </div>
      }
    >
      <div id="ngo-overview">
        <MetricGrid metrics={metrics} />
      </div>

      {actionNotice && (
        <div className="alert-banner" role="status">
          <strong className="text-sm">Request Submitted</strong>
          <p className="text-sm text-secondary">{actionNotice}</p>
        </div>
      )}

      <section id="recommended-donations">
        <SectionPanel
          title="Recommended Donations for Your NGO"
          subtitle="Ranked using actual NGO service area, preferred categories, required quantity, capacity, distance, and donation urgency."
          action={
            isNgoSession && (
              <Button variant="ghost" size="sm" to="/settings">
                Configure Preferences
              </Button>
            )
          }
        >
          {!isNgoSession ? (
            <Card variant="subtle" className="stack-sm">
              <p className="text-sm text-secondary">
                Sign in with an <strong>NGO</strong> account to view
                personalized transparent donation recommendations.
              </p>
              <div className="row-wrap">
                <Button variant="primary" size="sm" to="/login">
                  Sign In
                </Button>
                <Button variant="outline" size="sm" to="/signup">
                  Register as NGO
                </Button>
              </div>
            </Card>
          ) : (
            <div className="stack-md">
              <div className="grid-4" style={{ alignItems: "end" }}>
                <Input
                  label="Min Score (0-100)"
                  type="number"
                  min="0"
                  max="100"
                  placeholder="e.g., 50"
                  value={recFilters.minScore}
                  onChange={(e) =>
                    setRecFilters((p) => ({ ...p, minScore: e.target.value }))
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
                <Select
                  label="Category"
                  value={recFilters.category}
                  onChange={(e) =>
                    setRecFilters((p) => ({ ...p, category: e.target.value }))
                  }
                  options={[
                    { value: "ALL", label: "All Categories" },
                    { value: "COOKED_MEALS", label: "Cooked Meals" },
                    { value: "BAKERY_PRODUCE", label: "Bakery & Produce" },
                    { value: "PACKAGED_STAPLES", label: "Packaged Staples" },
                    { value: "DAIRY_BEVERAGES", label: "Dairy & Beverages" },
                    { value: "OTHER", label: "Other" },
                  ]}
                />
                <div className="stack-sm">
                  <Select
                    label="Urgency"
                    value={recFilters.urgency}
                    onChange={(e) =>
                      setRecFilters((p) => ({ ...p, urgency: e.target.value }))
                    }
                    options={[
                      { value: "ALL", label: "All Urgencies" },
                      { value: "URGENT", label: "Urgent (< 3h)" },
                      { value: "TODAY", label: "Today (< 12h)" },
                      { value: "STANDARD", label: "Standard" },
                    ]}
                  />
                  <Checkbox
                    label="Show ignored recommendations"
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
                  Calculating recommended donations...
                </p>
              ) : recError ? (
                <div className="alert-banner alert-banner--terracotta" role="alert">
                  <p className="text-sm text-secondary">{recError}</p>
                </div>
              ) : recommendations.length === 0 ? (
                <p className="text-sm text-secondary">
                  No open donation recommendations match your current filters.
                </p>
              ) : (
                <div className="grid-2">
                  {recommendations.map((rec) => (
                    <RecommendationCard
                      key={rec.id}
                      recommendation={rec}
                      perspective="ngo"
                      isBusy={busyRecId === rec.id}
                      onAccept={handleAcceptRecommendation}
                      onIgnore={handleIgnoreRecommendation}
                      onRestore={handleRestoreRecommendation}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </SectionPanel>
      </section>

      <section id="nearby-matches">
        <SectionPanel
          title="Browse All Available Surplus Donations"
          subtitle="Filter active donor batches by category, quantity, location, and urgency."
        >
          <div className="stack-md">
            <div className="grid-4">
              <Select
                label="Category"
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
                  { value: "OTHER", label: "Other" },
                ]}
              />
              <Input
                label="Min Quantity"
                type="number"
                min="1"
                placeholder="e.g., 20"
                value={filters.minQuantity}
                onChange={(e) =>
                  setFilters((p) => ({ ...p, minQuantity: e.target.value }))
                }
              />
              <Input
                label="Location / Neighborhood"
                placeholder="e.g., Indiranagar"
                value={filters.location}
                onChange={(e) =>
                  setFilters((p) => ({ ...p, location: e.target.value }))
                }
              />
              <Select
                label="Urgency"
                value={filters.urgency}
                onChange={(e) =>
                  setFilters((p) => ({ ...p, urgency: e.target.value }))
                }
                options={[
                  { value: "ALL", label: "All Deadlines" },
                  { value: "URGENT", label: "Urgent (< 3h left)" },
                  { value: "TODAY", label: "Within 12 Hours" },
                  { value: "STANDARD", label: "Standard (> 3h left)" },
                ]}
              />
            </div>

            {isLoading ? (
              <p className="text-sm text-muted">Loading available donations...</p>
            ) : error ? (
              <div className="alert-banner alert-banner--terracotta" role="alert">
                <strong className="text-sm">Could not load donations</strong>
                <p className="text-sm text-secondary">{error}</p>
                <div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => loadData()}
                  >
                    Retry
                  </Button>
                </div>
              </div>
            ) : donations.length === 0 ? (
              <p className="text-sm text-secondary">
                No open donations match the current filters.
              </p>
            ) : (
              <div className="grid-2">
                {donations.map((item) => {
                  const alreadyRequested = requestedDonationIds.has(item.id);
                  return (
                    <div key={item.id} className="stack-sm">
                      <DonationCard donation={item} />
                      {isNgoSession && (
                        <Button
                          variant={alreadyRequested ? "secondary" : "primary"}
                          size="sm"
                          fullWidth
                          disabled={alreadyRequested}
                          onClick={() => openRequestModal(item)}
                        >
                          {alreadyRequested
                            ? "Request Already Submitted"
                            : "Request This Donation"}
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </SectionPanel>
      </section>

      <section id="incoming-queue">
        <SectionPanel
          title="Accepted Donations &amp; Pending Requests"
          subtitle="Filter accepted batches awaiting volunteer dispatch alongside your pending and past requests."
          action={
            <div className="row-wrap">
              {[
                { key: "ALL", label: `All (${myRequests.length})` },
                {
                  key: "APPROVED",
                  label: `Accepted (${
                    myRequests.filter((r) => r.status === "APPROVED").length
                  })`,
                },
                {
                  key: "PENDING",
                  label: `Pending (${
                    myRequests.filter((r) => r.status === "PENDING").length
                  })`,
                },
              ].map((tab) => (
                <Button
                  key={tab.key}
                  variant={requestStatusTab === tab.key ? "primary" : "outline"}
                  size="sm"
                  onClick={() => setRequestStatusTab(tab.key)}
                >
                  {tab.label}
                </Button>
              ))}
            </div>
          }
        >
          {!isNgoSession ? (
            <Card variant="subtle" className="stack-sm">
              <p className="text-sm text-secondary">
                Sign in with an <strong>NGO</strong> account to request
                donations and track your request outcomes.
              </p>
            </Card>
          ) : filteredRequests.length === 0 ? (
            <p className="text-sm text-secondary">
              No donation requests found in this view.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Batch</th>
                    <th>Donor</th>
                    <th>Requested Qty</th>
                    <th>Expires At</th>
                    <th>Status</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRequests.map((req) => {
                    const reqMeta = REQUEST_STATUS_META[req.status] || {
                      label: req.status,
                      variant: "neutral",
                    };
                    const existingDelivery =
                      req.donation?.deliverySummary ||
                      deliveries.find((d) => d.donationId === req.donationId);
                    const canRequestVolunteer =
                      req.status === "APPROVED" &&
                      req.donation?.status === "ACCEPTED" &&
                      !existingDelivery;
                    const deliveryMeta = existingDelivery
                      ? DELIVERY_STATUS_META[existingDelivery.status] || {
                          label: existingDelivery.status,
                          variant: "neutral",
                        }
                      : null;

                    return (
                      <tr key={req.id}>
                        <td>
                          <strong>{req.donation?.title || req.donationId}</strong>
                        </td>
                        <td>
                          {req.donation?.donorProfile?.organizationName || "Donor"}
                        </td>
                        <td>
                          {req.requestedQuantity}{" "}
                          {req.donation?.quantityUnit || ""}
                        </td>
                        <td>{formatDateTime(req.donation?.expiresAt)}</td>
                        <td>
                          <div className="row-wrap">
                            <Badge variant={reqMeta.variant}>
                              {reqMeta.label}
                            </Badge>
                            {deliveryMeta && (
                              <Badge variant={deliveryMeta.variant}>
                                {deliveryMeta.label}
                              </Badge>
                            )}
                          </div>
                        </td>
                        <td>
                          <div className="row-wrap">
                            <Button
                              variant="ghost"
                              size="sm"
                              to={`/donations/${req.donationId}`}
                            >
                              View
                            </Button>
                            {canRequestVolunteer && (
                              <Button
                                variant="primary"
                                size="sm"
                                disabled={busyDispatchId === req.id}
                                onClick={() => handleRequestVolunteer(req)}
                              >
                                {busyDispatchId === req.id
                                  ? "Dispatching..."
                                  : "Request Volunteer"}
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

      <section id="delivery-tracking">
        <SectionPanel
          title="Incoming Deliveries &amp; Delivery QR"
          subtitle="Monitor assigned volunteer routes in real time via Socket.IO and display your single-use Delivery QR at drop-off."
        >
          {!isNgoSession ? (
            <Card variant="subtle" className="stack-sm">
              <p className="text-sm text-secondary">
                Sign in with an <strong>NGO</strong> account to monitor live
                deliveries and reveal your single-use Delivery Confirmation QR.
              </p>
            </Card>
          ) : deliveries.length === 0 ? (
            <p className="text-sm text-secondary">
              No volunteer deliveries yet. Once a donor accepts your request,
              click <strong>Request Volunteer</strong> in Accepted &amp; Pending above.
            </p>
          ) : (
            <div className="stack-md">
              {deliveries.map((delivery) => (
                <DeliveryTrackerPanel
                  key={delivery.id}
                  delivery={delivery}
                  viewerRole="NGO"
                  onReload={() => loadData()}
                />
              ))}
            </div>
          )}
        </SectionPanel>
      </section>

      <section id="ngo-impact">
        <ImpactAnalyticsPanel title="NGO &amp; Platform Impact Analytics" />
      </section>

      <Modal
        isOpen={Boolean(selectedDonation)}
        onClose={() => setSelectedDonation(null)}
        title="Request Surplus Food Donation"
        subtitle={selectedDonation?.title}
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => setSelectedDonation(null)}
              disabled={isRequesting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="ngo-request-form"
              variant="primary"
              disabled={isRequesting}
            >
              {isRequesting ? "Submitting Request..." : "Submit Request"}
            </Button>
          </>
        }
      >
        {selectedDonation && (
          <form
            id="ngo-request-form"
            onSubmit={handleSubmitRequest}
            noValidate
            className="form-stack"
          >
            {reqError && (
              <div className="alert-banner alert-banner--terracotta" role="alert">
                <p className="text-sm text-secondary">{reqError}</p>
              </div>
            )}

            <p className="text-sm text-secondary">
              Available:{" "}
              <strong>
                {selectedDonation.quantity} {selectedDonation.quantityUnit}
              </strong>{" "}
              &middot; Consume before{" "}
              <strong>{formatDateTime(selectedDonation.expiresAt)}</strong>
            </p>

            <Input
              label={`Requested Quantity (${selectedDonation.quantityUnit})`}
              type="number"
              step="any"
              min="0.1"
              max={selectedDonation.quantity}
              required
              value={reqQuantity}
              onChange={(e) => setReqQuantity(e.target.value)}
            />

            <Textarea
              label="Pickup & Distribution Notes (Optional)"
              placeholder="e.g., Ready for insulated pickup at 16:00."
              value={reqNotes}
              onChange={(e) => setReqNotes(e.target.value)}
            />
          </form>
        )}
      </Modal>
    </DashboardLayout>
  );
}
