import { resolveAssetUrl } from "../../services/api.js";
import {
  CATEGORY_LABELS,
  DONATION_STATUS_META,
  STORAGE_LABELS,
  formatDateTime,
} from "../../utils/donationFormatters.js";
import { Badge } from "../ui/Badge.jsx";
import Button from "../ui/Button.jsx";
import { Card, CardBody, CardFooter } from "../ui/Card.jsx";
import {
  ArrowRightIcon,
  ClockIcon,
  MapPinIcon,
  PackageIcon,
} from "../ui/Icons.jsx";

export default function DonationCard({ donation }) {
  const statusMeta = DONATION_STATUS_META[donation.status] || {
    label: donation.status,
    variant: "neutral",
  };
  const categoryLabel =
    CATEGORY_LABELS[donation.category] || donation.category;
  const storageLabel =
    STORAGE_LABELS[donation.storageType] || donation.storageType;
  const imageSrc = resolveAssetUrl(donation.imageUrl);
  const isUrgent =
    donation.urgencyLevel === "URGENT" &&
    (donation.status === "AVAILABLE" || donation.status === "REQUESTED");

  return (
    <Card
      as="article"
      interactive
      padded={false}
      style={{ display: "flex", flexDirection: "column", height: "100%" }}
    >
      {imageSrc && (
        <div
          style={{
            height: "155px",
            overflow: "hidden",
            borderTopLeftRadius: "var(--radius-lg)",
            borderTopRightRadius: "var(--radius-lg)",
            borderBottom: "1px solid var(--border-subtle)",
            backgroundColor: "var(--bg-surface-subtle)",
          }}
        >
          <img
            src={imageSrc}
            alt={`Visual packaging reference for ${donation.title}`}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              display: "block",
            }}
          />
        </div>
      )}

      <CardBody className="stack-sm" style={{ flex: 1 }}>
        <div className="row-between">
          <div className="row-wrap">
            <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
            {isUrgent && <Badge variant="terracotta">Expiring Soon</Badge>}
          </div>
          <span className="text-xs text-muted">{categoryLabel}</span>
        </div>

        <h3 style={{ fontSize: "1.08rem", lineHeight: 1.3 }}>
          {donation.title}
        </h3>

        <p className="text-sm text-secondary">
          {donation.donorProfile?.organizationName || "Verified Donor"}
        </p>

        <div className="stack-sm text-sm text-secondary" style={{ marginTop: "0.35rem" }}>
          <div className="row-wrap">
            <PackageIcon size={15} />
            <span>
              <strong>{donation.quantity}</strong> {donation.quantityUnit} &middot;{" "}
              {storageLabel}
            </span>
          </div>
          <div className="row-wrap">
            <MapPinIcon size={15} />
            <span>
              {donation.neighborhood || donation.pickupAddress}
              {donation.distanceKm !== undefined && donation.distanceKm !== null
                ? ` (${donation.distanceKm} km)`
                : ""}
            </span>
          </div>
          <div className="row-wrap">
            <ClockIcon size={15} />
            <span>Consume before {formatDateTime(donation.expiresAt)}</span>
          </div>
        </div>

        {Array.isArray(donation.dietaryTags) &&
          donation.dietaryTags.length > 0 && (
            <div className="row-wrap" style={{ marginTop: "0.4rem" }}>
              {donation.dietaryTags.map((tag) => (
                <Badge key={tag} variant="neutral">
                  {tag}
                </Badge>
              ))}
            </div>
          )}
      </CardBody>

      <CardFooter>
        <span className="text-xs text-muted">
          {donation.remainingHours > 0
            ? `~${donation.remainingHours}h remaining`
            : "Deadline passed"}
        </span>
        <Button variant="outline" size="sm" to={`/donations/${donation.id}`}>
          View Details
          <ArrowRightIcon size={14} />
        </Button>
      </CardFooter>
    </Card>
  );
}
