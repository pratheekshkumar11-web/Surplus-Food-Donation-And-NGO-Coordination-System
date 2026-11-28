import {
  CATEGORY_LABELS,
  formatDateTime,
} from "../../utils/donationFormatters.js";
import { Badge } from "../ui/Badge.jsx";
import Button from "../ui/Button.jsx";
import { Card } from "../ui/Card.jsx";
import { ClockIcon, MapPinIcon, PackageIcon } from "../ui/Icons.jsx";

function getUrgencyBadgeVariant(urgencyLevel) {
  if (urgencyLevel === "URGENT") return "terracotta";
  if (urgencyLevel === "TODAY") return "sage";
  return "mint";
}

export default function RecommendationCard({
  recommendation,
  perspective = "ngo", // "ngo" | "donor"
  isBusy = false,
  onAccept,
  onIgnore,
  onRestore,
}) {
  const isDonorView = perspective === "donor";
  const statusForActor = isDonorView
    ? recommendation.donorStatus
    : recommendation.ngoStatus;
  const isIgnored = statusForActor === "IGNORED";
  const isInvited = statusForActor === "INVITED";
  const hasExistingRequest = Boolean(recommendation.existingRequest);
  const existingReqStatus = recommendation.existingRequest?.status;

  const title = isDonorView
    ? recommendation.ngoProfile?.organizationName || "NGO Partner"
    : recommendation.donation?.title || "Surplus Donation";

  const subtitle = isDonorView
    ? `${recommendation.ngoProfile?.contactPerson || "Coordinator"} • Service area: ${
        recommendation.ngoProfile?.serviceArea || "Not specified"
      }`
    : `${recommendation.donation?.donorOrganization || "Verified Donor"} • ${
        CATEGORY_LABELS[recommendation.donation?.category] ||
        recommendation.donation?.category
      }`;

  const breakdown = recommendation.breakdown || {};

  return (
    <Card
      variant={isIgnored ? "subtle" : "default"}
      className="stack-md"
      style={{ height: "100%", justifyContent: "space-between", display: "flex", flexDirection: "column" }}
    >
      <div className="stack-sm">
        <div className="row-between">
          <div className="row-wrap">
            <Badge variant="forest">Match {recommendation.score} / 100</Badge>
            <Badge variant={getUrgencyBadgeVariant(recommendation.urgencyLevel)}>
              {recommendation.urgencyLevel}
            </Badge>
            {isDonorView && recommendation.ngoProfile && (
              <Badge
                variant={
                  recommendation.ngoProfile.verificationStatus === "VERIFIED"
                    ? "mint"
                    : "terracotta"
                }
              >
                {recommendation.ngoProfile.verificationStatus}
              </Badge>
            )}
            {isIgnored && <Badge variant="neutral">Ignored</Badge>}
            {isInvited && <Badge variant="sage">Invite Sent</Badge>}
          </div>
          <span className="text-xs text-muted">
            {recommendation.distanceKm !== null &&
            recommendation.distanceKm !== undefined
              ? `${recommendation.distanceKm} km`
              : "No coordinates"}
          </span>
        </div>

        <h3 style={{ fontSize: "1.08rem", lineHeight: 1.3 }}>{title}</h3>
        <p className="text-sm text-secondary">{subtitle}</p>

        {!isDonorView && recommendation.donation && (
          <div className="stack-sm text-xs text-secondary">
            <div className="row-wrap">
              <PackageIcon size={14} />
              <span>
                <strong>{recommendation.donation.quantity}</strong>{" "}
                {recommendation.donation.quantityUnit}
              </span>
            </div>
            <div className="row-wrap">
              <MapPinIcon size={14} />
              <span>{recommendation.donation.pickupAddress}</span>
            </div>
            <div className="row-wrap">
              <ClockIcon size={14} />
              <span>
                Consume before {formatDateTime(recommendation.donation.expiresAt)}
              </span>
            </div>
          </div>
        )}

        {isDonorView && recommendation.ngoProfile?.currentFoodRequirement && (
          <p className="text-xs text-secondary">
            <strong>Stated Requirement:</strong>{" "}
            {recommendation.ngoProfile.currentFoodRequirement}
          </p>
        )}

        <div
          style={{
            padding: "0.75rem",
            borderRadius: "var(--radius-md)",
            backgroundColor: "var(--bg-surface-subtle)",
          }}
        >
          <p className="text-xs" style={{ fontWeight: 700, marginBottom: "0.35rem" }}>
            Why this match was recommended
          </p>
          <ul
            className="text-xs text-secondary"
            style={{ paddingLeft: "1.1rem", display: "flex", flexDirection: "column", gap: "0.2rem" }}
          >
            {(recommendation.reasons || []).map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>

          <div className="row-wrap" style={{ marginTop: "0.55rem" }}>
            {["distance", "category", "quantity", "urgency", "capacity"].map(
              (key) => {
                const factor = breakdown[key];
                if (!factor) return null;
                return (
                  <Badge key={key} variant="neutral">
                    {key}: {factor.weightedPoints}/{Math.round(factor.weight * 100)}
                  </Badge>
                );
              }
            )}
          </div>
        </div>
      </div>

      <div className="stack-sm" style={{ paddingTop: "0.35rem", borderTop: "1px solid var(--border-subtle)" }}>
        {hasExistingRequest && (
          <div className="text-xs text-secondary">
            <strong>Existing Request:</strong> {existingReqStatus} (
            {recommendation.existingRequest.requestedQuantity} units)
          </div>
        )}

        <div className="row-between">
          <div className="row-wrap">
            {!isDonorView && recommendation.donation && (
              <Button
                variant="ghost"
                size="sm"
                to={`/donations/${recommendation.donation.id}`}
              >
                View Details
              </Button>
            )}

            {isIgnored ? (
              <Button
                variant="outline"
                size="sm"
                disabled={isBusy}
                onClick={() => onRestore?.(recommendation)}
              >
                Restore
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                disabled={isBusy}
                onClick={() => onIgnore?.(recommendation)}
              >
                Ignore
              </Button>
            )}
          </div>

          {!isIgnored && (
            <>
              {isDonorView ? (
                <Button
                  variant={existingReqStatus === "PENDING" ? "primary" : "secondary"}
                  size="sm"
                  disabled={isBusy || (isInvited && !hasExistingRequest)}
                  onClick={() => onAccept?.(recommendation)}
                >
                  {isBusy
                    ? "Processing..."
                    : existingReqStatus === "PENDING"
                      ? "Accept NGO Request"
                      : isInvited
                        ? "Invitation Sent"
                        : "Send Match Invite"}
                </Button>
              ) : (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={isBusy || hasExistingRequest}
                  onClick={() => onAccept?.(recommendation)}
                >
                  {isBusy
                    ? "Submitting..."
                    : hasExistingRequest
                      ? `Requested (${existingReqStatus})`
                      : "Request Recommended Batch"}
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    </Card>
  );
}
