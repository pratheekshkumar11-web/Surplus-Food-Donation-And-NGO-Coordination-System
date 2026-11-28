import { useCallback, useEffect, useMemo, useState } from "react";
import {
  MetricGrid,
  SectionPanel,
} from "../components/dashboard/DashboardWidgets.jsx";
import DonationCard from "../components/donations/DonationCard.jsx";
import { Badge } from "../components/ui/Badge.jsx";
import Button from "../components/ui/Button.jsx";
import { Card } from "../components/ui/Card.jsx";
import { Input, Select, Textarea } from "../components/ui/Input.jsx";
import Modal from "../components/ui/Modal.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { MOCK_NGO_DASHBOARD } from "../data/mockData.js";
import DashboardLayout from "../layouts/DashboardLayout.jsx";
import {
  fetchDonations,
  fetchMyNgoRequests,
  requestDonation,
} from "../services/api.js";
import {
  REQUEST_STATUS_META,
  formatDateTime,
} from "../utils/donationFormatters.js";

const NAV_ITEMS = [
  { label: "Overview", href: "#ngo-overview" },
  { label: "Available Donations", href: "#nearby-matches" },
  { label: "My Requests", href: "#incoming-queue" },
];

export default function NGODashboardPage() {
  const { user, isAuthenticated } = useAuth();
  const isNgoSession = isAuthenticated && user?.role === "NGO";

  const [donations, setDonations] = useState([]);
  const [myRequests, setMyRequests] = useState([]);
  const [filters, setFilters] = useState({
    category: "ALL",
    minQuantity: "",
    location: "",
    urgency: "ALL",
  });

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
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
        const [donationsRes, requestsRes] = await Promise.all([
          fetchDonations(filters, signal),
          isNgoSession ? fetchMyNgoRequests(signal) : Promise.resolve(null),
        ]);
        setDonations(donationsRes?.data?.donations || []);
        if (requestsRes) {
          setMyRequests(requestsRes?.data?.requests || []);
        } else {
          setMyRequests([]);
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

  useEffect(() => {
    const controller = new AbortController();
    loadData(controller.signal);
    return () => controller.abort();
  }, [loadData]);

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
        label: "Open Surplus Batches",
        value: String(donations.length),
        meta: "Matching current filters",
      },
      {
        label: "Urgent Batches (< 3h)",
        value: String(urgentCount),
        meta: "Prioritize immediate pickup",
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
  }, [donations, myRequests, isNgoSession]);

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
      await loadData();
    } catch (err) {
      setReqError(err.message || "Unable to submit request.");
    } finally {
      setIsRequesting(false);
    }
  };

  return (
    <DashboardLayout
      role="ngo"
      roleLabel="NGO Coordinator"
      userName={MOCK_NGO_DASHBOARD.profile.userName}
      organization={MOCK_NGO_DASHBOARD.profile.organization}
      navItems={NAV_ITEMS}
      isLiveData
      actions={
        <Button variant="outline" size="sm" to="/donations">
          Public Surplus Board
        </Button>
      }
    >
      <div id="ngo-overview">
        <MetricGrid metrics={metrics} />
      </div>

      <section id="nearby-matches">
        <SectionPanel
          title="Available Surplus Donations"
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
          title="My NGO Request History"
          subtitle="Track pending, accepted, rejected, or cancelled requests."
        >
          {!isNgoSession ? (
            <Card variant="subtle" className="stack-sm">
              <p className="text-sm text-secondary">
                Sign in with an <strong>NGO</strong> account to request
                donations and track your request outcomes.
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
          ) : myRequests.length === 0 ? (
            <p className="text-sm text-secondary">
              You have not submitted any donation requests yet.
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
                  {myRequests.map((req) => {
                    const reqMeta = REQUEST_STATUS_META[req.status] || {
                      label: req.status,
                      variant: "neutral",
                    };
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
                          <Badge variant={reqMeta.variant}>
                            {reqMeta.label}
                          </Badge>
                        </td>
                        <td>
                          <Button
                            variant="ghost"
                            size="sm"
                            to={`/donations/${req.donationId}`}
                          >
                            View
                          </Button>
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
