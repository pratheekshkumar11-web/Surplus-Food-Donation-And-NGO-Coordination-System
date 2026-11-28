import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import DeliveryTrackerPanel from "../components/delivery/DeliveryTrackerPanel.jsx";
import DeliveryMap from "../components/maps/DeliveryMap.jsx";
import { Badge } from "../components/ui/Badge.jsx";
import Button from "../components/ui/Button.jsx";
import { Card } from "../components/ui/Card.jsx";
import {
  ArrowLeftIcon,
  ClockIcon,
  MapPinIcon,
  PackageIcon,
} from "../components/ui/Icons.jsx";
import { Input, Select, Textarea } from "../components/ui/Input.jsx";
import Modal from "../components/ui/Modal.jsx";
import { PageContainer, PageHeader } from "../components/ui/PageContainer.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import PublicLayout from "../layouts/PublicLayout.jsx";
import {
  fetchDeliveryById,
  fetchDonationById,
  reportDonation,
  requestDonation,
  resolveAssetUrl,
  respondToDonationRequest,
} from "../services/api.js";
import {
  CATEGORY_LABELS,
  DONATION_STATUS_META,
  REPORT_REASON_LABELS,
  REQUEST_STATUS_META,
  SAFETY_CHECKLIST_LABELS,
  STORAGE_LABELS,
  VERIFICATION_STATUS_META,
  formatDateTime,
} from "../utils/donationFormatters.js";

export default function DonationDetailsPage() {
  const { id } = useParams();
  const { user, isAuthenticated } = useAuth();

  const [donation, setDonation] = useState(null);
  const [authorizedDelivery, setAuthorizedDelivery] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const [reqQuantity, setReqQuantity] = useState("");
  const [reqNotes, setReqNotes] = useState("");
  const [reqError, setReqError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [busyRequestId, setBusyRequestId] = useState("");

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("FOOD_SAFETY_CONCERN");
  const [reportDetails, setReportDetails] = useState("");
  const [reportError, setReportError] = useState("");
  const [reportNotice, setReportNotice] = useState("");
  const [isReporting, setIsReporting] = useState(false);

  const loadDetails = useCallback(
    async (signal) => {
      setIsLoading(true);
      setError("");
      try {
        const res = await fetchDonationById(id, signal);
        const loaded = res?.data?.donation || null;
        setDonation(loaded);
        if (loaded) {
          setReqQuantity(String(loaded.quantity));
        }
        if (isAuthenticated && loaded?.deliverySummary?.id) {
          try {
            const delivRes = await fetchDeliveryById(
              loaded.deliverySummary.id,
              signal
            );
            setAuthorizedDelivery(delivRes?.data?.delivery || null);
          } catch {
            setAuthorizedDelivery(null);
          }
        } else {
          setAuthorizedDelivery(null);
        }
      } catch (err) {
        if (err.name !== "AbortError") {
          setError(err.message || "Unable to load donation details.");
        }
      } finally {
        setIsLoading(false);
      }
    },
    [id, isAuthenticated]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadDetails(controller.signal);
    return () => controller.abort();
  }, [loadDetails]);

  const handleRequestSubmit = async (event) => {
    event.preventDefault();
    if (!donation) return;

    const qty = Number(reqQuantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      setReqError("Requested quantity must be greater than 0.");
      return;
    }
    if (qty > donation.quantity) {
      setReqError(
        `Cannot exceed available quantity (${donation.quantity} ${donation.quantityUnit}).`
      );
      return;
    }

    setIsSubmitting(true);
    setReqError("");
    try {
      await requestDonation(donation.id, {
        requestedQuantity: qty,
        notes: reqNotes.trim() || undefined,
      });
      await loadDetails();
    } catch (err) {
      setReqError(err.message || "Unable to submit request.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDonorDecision = async (requestId, action) => {
    if (!donation) return;
    setBusyRequestId(requestId);
    setReqError("");
    try {
      const res = await respondToDonationRequest(donation.id, requestId, action);
      setDonation(res.data.donation);
    } catch (err) {
      setReqError(err.message || "Unable to record request decision.");
      loadDetails();
    } finally {
      setBusyRequestId("");
    }
  };

  const handleSubmitReport = async (event) => {
    event.preventDefault();
    if (!donation) return;
    if (reportDetails.trim().length < 5) {
      setReportError("Please provide at least 5 characters describing the concern.");
      return;
    }

    setIsReporting(true);
    setReportError("");
    try {
      await reportDonation(donation.id, {
        reason: reportReason,
        details: reportDetails.trim(),
      });
      setReportNotice(
        "Safety or compliance report submitted for administrator review."
      );
      setReportDetails("");
      setReportOpen(false);
      await loadDetails();
    } catch (err) {
      setReportError(err.message || "Unable to submit donation report.");
    } finally {
      setIsReporting(false);
    }
  };

  if (isLoading) {
    return (
      <PublicLayout>
        <PageContainer size="md">
          <Card className="stack-sm" style={{ padding: "3rem", textAlign: "center" }}>
            <h1 style={{ fontSize: "1.4rem" }}>Loading Donation Details</h1>
            <p className="text-secondary">
              Fetching batch specifications and safety checklist...
            </p>
          </Card>
        </PageContainer>
      </PublicLayout>
    );
  }

  if (error || !donation) {
    return (
      <PublicLayout>
        <PageContainer size="md">
          <Card
            className="stack-md"
            style={{ textAlign: "center", padding: "3rem 1.5rem" }}
          >
            <h1>Donation listing unavailable</h1>
            <p className="text-secondary">
              {error || `Donation ${id} could not be found.`}
            </p>
            <div className="row-wrap" style={{ justifyContent: "center" }}>
              <Button variant="primary" to="/donations">
                <ArrowLeftIcon size={16} />
                Back to Donation Listings
              </Button>
              {error && (
                <Button
                  variant="outline"
                  onClick={() => loadDetails()}
                >
                  Retry
                </Button>
              )}
            </div>
          </Card>
        </PageContainer>
      </PublicLayout>
    );
  }

  const statusMeta = DONATION_STATUS_META[donation.status] || {
    label: donation.status,
    variant: "neutral",
  };
  const imageSrc = resolveAssetUrl(donation.imageUrl);
  const isOpen =
    donation.status === "AVAILABLE" || donation.status === "REQUESTED";
  const isOwningDonor =
    isAuthenticated &&
    user?.role === "DONOR" &&
    user?.donorProfile?.id === donation.donorProfileId;
  const isNgo = isAuthenticated && user?.role === "NGO";

  const donorVerif =
    VERIFICATION_STATUS_META[donation.donorProfile?.verificationStatus] ||
    VERIFICATION_STATUS_META.PENDING;

  return (
    <PublicLayout>
      <PageContainer size="lg">
        <div className="row-between" style={{ marginBottom: "1rem" }}>
          <Button variant="ghost" size="sm" to="/donations">
            <ArrowLeftIcon size={15} />
            Back to Listings
          </Button>
          {isAuthenticated && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setReportError("");
                setReportOpen(true);
              }}
            >
              Report Safety / Listing Concern
            </Button>
          )}
        </div>

        {reportNotice && (
          <div className="alert-banner" role="status" style={{ marginBottom: "1rem" }}>
            <strong className="text-sm">Report Logged</strong>
            <p className="text-sm text-secondary">{reportNotice}</p>
          </div>
        )}

        <PageHeader
          eyebrow={`${CATEGORY_LABELS[donation.category] || donation.category} • ID ${donation.id}`}
          title={donation.title}
          subtitle={`Donor: ${
            donation.donorProfile?.organizationName || "Food Donor"
          } (Donor ID: ${donation.donorProfileId})`}
          actions={
            <div className="row-wrap">
              <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
              <Badge variant={donorVerif.variant}>
                Donor: {donorVerif.label}
              </Badge>
              {donation.urgencyLevel === "URGENT" && isOpen && (
                <Badge variant="terracotta">Expiring Soon</Badge>
              )}
              {donation.openReportCount > 0 && (
                <Badge variant="terracotta">
                  {donation.openReportCount} Report Under Review
                </Badge>
              )}
            </div>
          }
        />

        <div className="grid-asymmetric">
          <div className="stack-md">
            {imageSrc && (
              <Card padded={false}>
                <img
                  src={imageSrc}
                  alt={`Food packaging reference for ${donation.title}`}
                  style={{
                    width: "100%",
                    maxHeight: "320px",
                    objectFit: "cover",
                    display: "block",
                    borderTopLeftRadius: "var(--radius-lg)",
                    borderTopRightRadius: "var(--radius-lg)",
                  }}
                />
                <div
                  style={{
                    padding: "0.75rem 1.25rem",
                    borderTop: "1px solid var(--border-subtle)",
                    backgroundColor: "var(--bg-surface-subtle)",
                  }}
                >
                  <p className="text-xs text-muted">
                    {donation.safetyDisclaimer}
                  </p>
                </div>
              </Card>
            )}

            <Card className="stack-md">
              <h2 style={{ fontSize: "1.25rem" }}>Batch Specifications</h2>

              {donation.description && (
                <p className="text-sm text-secondary">{donation.description}</p>
              )}

              <div className="grid-2">
                <div className="stack-sm">
                  <span className="text-xs text-muted">Quantity</span>
                  <div className="row-wrap text-sm">
                    <PackageIcon size={16} />
                    <strong>
                      {donation.quantity} {donation.quantityUnit}
                    </strong>
                  </div>
                </div>

                <div className="stack-sm">
                  <span className="text-xs text-muted">
                    Expiry / Safe-Consumption Deadline
                  </span>
                  <div className="row-wrap text-sm">
                    <ClockIcon size={16} />
                    <strong>{formatDateTime(donation.expiresAt)}</strong>
                  </div>
                </div>

                <div className="stack-sm">
                  <span className="text-xs text-muted">
                    Prepared / Available At
                  </span>
                  <p className="text-sm" style={{ fontWeight: 600 }}>
                    {formatDateTime(donation.preparedAt)}
                  </p>
                </div>

                <div className="stack-sm">
                  <span className="text-xs text-muted">Storage Requirements</span>
                  <p className="text-sm" style={{ fontWeight: 600 }}>
                    {STORAGE_LABELS[donation.storageType] || donation.storageType}
                  </p>
                </div>
              </div>

              {Array.isArray(donation.dietaryTags) &&
                donation.dietaryTags.length > 0 && (
                  <div
                    className="stack-sm"
                    style={{
                      paddingTop: "1rem",
                      borderTop: "1px solid var(--border-subtle)",
                    }}
                  >
                    <span className="text-xs text-muted">Dietary Tags</span>
                    <div className="row-wrap">
                      {donation.dietaryTags.map((tag) => (
                        <Badge key={tag} variant="mint">
                          {tag}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
            </Card>

            <Card className="stack-md">
              <h2 style={{ fontSize: "1.25rem" }}>
                Packaging, Allergens &amp; Food Safety Checklist
              </h2>

              <div className="stack-sm text-sm">
                <div>
                  <span className="text-xs text-muted">Packaging Information</span>
                  <p style={{ fontWeight: 600 }}>
                    {donation.packagingNotes || "Not specified"}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-muted">
                    Allergen Information (If Known)
                  </span>
                  <p style={{ fontWeight: 600 }}>
                    {donation.allergens || "None declared / Unknown"}
                  </p>
                </div>
                {donation.pickupInstructions && (
                  <div>
                    <span className="text-xs text-muted">
                      Pickup Instructions
                    </span>
                    <p className="text-secondary">
                      {donation.pickupInstructions}
                    </p>
                  </div>
                )}
              </div>

              <div
                className="stack-sm"
                style={{
                  paddingTop: "1rem",
                  borderTop: "1px solid var(--border-subtle)",
                }}
              >
                <span className="text-xs text-muted">
                  Donor Safety Attestations
                </span>
                {SAFETY_CHECKLIST_LABELS.map((item) => {
                  const checked = Boolean(donation.safetyChecklist?.[item.key]);
                  return (
                    <div key={item.key} className="row-between text-sm">
                      <span>{item.label}</span>
                      <Badge variant={checked ? "mint" : "neutral"}>
                        {checked ? "Confirmed" : "Not Confirmed"}
                      </Badge>
                    </div>
                  );
                })}
                {Array.isArray(donation.foodSafetyWarnings) &&
                  donation.foodSafetyWarnings.length > 0 && (
                    <div className="stack-sm" style={{ marginTop: "0.5rem" }}>
                      <span className="text-xs text-muted">
                        Food Safety Notices &amp; Handling Warnings
                      </span>
                      {donation.foodSafetyWarnings.map((warning) => (
                        <div
                          key={warning.code}
                          className={
                            warning.severity === "danger" ||
                            warning.severity === "warning"
                              ? "alert-banner alert-banner--terracotta"
                              : "alert-banner"
                          }
                        >
                          <p className="text-xs text-secondary">
                            {warning.message}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                <p className="text-xs text-muted" style={{ marginTop: "0.25rem" }}>
                  {donation.safetyDisclaimer}
                </p>
              </div>
            </Card>

            {isOwningDonor && Array.isArray(donation.requests) && (
              <Card className="stack-md">
                <h2 style={{ fontSize: "1.2rem" }}>
                  Incoming NGO Requests ({donation.requests.length})
                </h2>

                {reqError && (
                  <div
                    className="alert-banner alert-banner--terracotta"
                    role="alert"
                  >
                    <p className="text-sm text-secondary">{reqError}</p>
                  </div>
                )}

                {donation.requests.length === 0 ? (
                  <p className="text-sm text-secondary">
                    No NGO requests have been submitted for this batch yet.
                  </p>
                ) : (
                  <div className="stack-sm">
                    {donation.requests.map((req) => {
                      const rMeta = REQUEST_STATUS_META[req.status] || {
                        label: req.status,
                        variant: "neutral",
                      };
                      const canAct = req.status === "PENDING" && isOpen;
                      return (
                        <Card key={req.id} variant="subtle" className="stack-sm">
                          <div className="row-between">
                            <strong>
                              {req.ngoProfile?.organizationName || "NGO"}
                            </strong>
                            <Badge variant={rMeta.variant}>{rMeta.label}</Badge>
                          </div>
                          <p className="text-sm text-secondary">
                            Requested: {req.requestedQuantity}{" "}
                            {donation.quantityUnit} &middot;{" "}
                            {req.ngoProfile?.serviceArea}
                          </p>
                          {req.notes && (
                            <p className="text-xs text-muted">Note: {req.notes}</p>
                          )}
                          {canAct && (
                            <div className="row-wrap">
                              <Button
                                variant="primary"
                                size="sm"
                                disabled={busyRequestId === req.id}
                                onClick={() =>
                                  handleDonorDecision(req.id, "ACCEPT")
                                }
                              >
                                Accept Request
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={busyRequestId === req.id}
                                onClick={() =>
                                  handleDonorDecision(req.id, "REJECT")
                                }
                              >
                                Reject
                              </Button>
                            </div>
                          )}
                        </Card>
                      );
                    })}
                  </div>
                )}
              </Card>
            )}
          </div>

          <aside className="stack-md">
            <Card variant="elevated" className="stack-md">
              <h2 style={{ fontSize: "1.2rem" }}>Pickup &amp; Request Action</h2>

              <div className="stack-sm text-sm">
                <div className="row-wrap">
                  <MapPinIcon size={16} />
                  <span>{donation.pickupAddress}</span>
                </div>
                {donation.neighborhood && (
                  <p className="text-xs text-muted">{donation.neighborhood}</p>
                )}
              </div>

              {isNgo ? (
                donation.myRequest ? (
                  <div className="alert-banner">
                    <div className="row-between">
                      <strong className="text-sm">Your NGO Request</strong>
                      <Badge
                        variant={
                          REQUEST_STATUS_META[donation.myRequest.status]
                            ?.variant || "neutral"
                        }
                      >
                        {REQUEST_STATUS_META[donation.myRequest.status]
                          ?.label || donation.myRequest.status}
                      </Badge>
                    </div>
                    <p className="text-sm text-secondary">
                      Requested {donation.myRequest.requestedQuantity}{" "}
                      {donation.quantityUnit} on{" "}
                      {formatDateTime(donation.myRequest.createdAt)}.
                    </p>
                  </div>
                ) : isOpen ? (
                  <form
                    onSubmit={handleRequestSubmit}
                    noValidate
                    className="form-stack"
                  >
                    {reqError && (
                      <div
                        className="alert-banner alert-banner--terracotta"
                        role="alert"
                      >
                        <p className="text-sm text-secondary">{reqError}</p>
                      </div>
                    )}
                    <Input
                      label={`Requested Quantity (${donation.quantityUnit})`}
                      type="number"
                      step="any"
                      min="0.1"
                      max={donation.quantity}
                      required
                      value={reqQuantity}
                      onChange={(e) => setReqQuantity(e.target.value)}
                    />
                    <Textarea
                      label="Notes for Donor (Optional)"
                      rows={2}
                      placeholder="Arrival window or transport notes"
                      value={reqNotes}
                      onChange={(e) => setReqNotes(e.target.value)}
                    />
                    <Button
                      type="submit"
                      variant="primary"
                      size="md"
                      fullWidth
                      disabled={isSubmitting}
                    >
                      {isSubmitting ? "Submitting Request..." : "Request Donation"}
                    </Button>
                  </form>
                ) : (
                  <p className="text-sm text-secondary">
                    This donation is currently <strong>{donation.status}</strong>{" "}
                    and no longer accepts NGO requests.
                  </p>
                )
              ) : isOwningDonor ? (
                <Button variant="primary" fullWidth to="/dashboard/donor">
                  Manage in Donor Dashboard
                </Button>
              ) : !isAuthenticated ? (
                <div className="stack-sm">
                  <p className="text-sm text-secondary">
                    Sign in with an <strong>NGO</strong> account to request this
                    donation batch.
                  </p>
                  <Button variant="primary" fullWidth to="/login">
                    Sign In to Request
                  </Button>
                </div>
              ) : (
                <p className="text-sm text-secondary">
                  Requesting donations is restricted to <strong>NGO</strong>{" "}
                  accounts.
                </p>
              )}
            </Card>

            <Card className="stack-sm">
              <DeliveryMap
                title={
                  authorizedDelivery
                    ? "Live Delivery Route Map"
                    : "Pickup Location Map"
                }
                pickup={
                  authorizedDelivery?.pickup || {
                    organizationName: donation.donorProfile?.organizationName,
                    address: donation.pickupAddress,
                    latitude: donation.latitude,
                    longitude: donation.longitude,
                  }
                }
                dropoff={authorizedDelivery?.dropoff || null}
                liveLocation={authorizedDelivery?.liveLocation || null}
                isSharingLocation={Boolean(
                  authorizedDelivery?.isSharingLocation
                )}
                routeGeometry={authorizedDelivery?.routeGeometry || null}
                routeProvider={authorizedDelivery?.routeProvider || null}
                estimatedDistanceKm={
                  authorizedDelivery?.estimatedDistanceKm ?? null
                }
                estimatedDurationSec={
                  authorizedDelivery?.estimatedDurationSec ?? null
                }
                estimatedArrivalAt={
                  authorizedDelivery?.estimatedArrivalAt ?? null
                }
                etaProvided={Boolean(authorizedDelivery?.etaProvided)}
                height="260px"
              />
            </Card>
          </aside>
        </div>

        {authorizedDelivery && (
          <div style={{ marginTop: "var(--space-6)" }}>
            <DeliveryTrackerPanel
              delivery={authorizedDelivery}
              viewerRole={user?.role}
              onReload={loadDetails}
            />
          </div>
        )}

        <Modal
          isOpen={reportOpen}
          onClose={() => setReportOpen(false)}
          title="Report Food Safety or Listing Concern"
          subtitle={donation.title}
          footer={
            <>
              <Button variant="outline" onClick={() => setReportOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                form="report-donation-form"
                variant="terracotta"
                disabled={isReporting}
              >
                {isReporting ? "Submitting Report..." : "Submit Report"}
              </Button>
            </>
          }
        >
          <form
            id="report-donation-form"
            onSubmit={handleSubmitReport}
            className="form-stack"
          >
            {reportError && (
              <div className="alert-banner alert-banner--terracotta" role="alert">
                <p className="text-sm text-secondary">{reportError}</p>
              </div>
            )}
            <Select
              label="Concern Category"
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              options={Object.entries(REPORT_REASON_LABELS).map(
                ([value, label]) => ({ value, label })
              )}
            />
            <Textarea
              label="Details for Administrator Review"
              required
              rows={3}
              placeholder="Describe temperature issue, packaging concern, expired batch, or inaccurate description."
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
            />
          </form>
        </Modal>
      </PageContainer>
    </PublicLayout>
  );
}
