import { Badge } from "../ui/Badge.jsx";
import Button from "../ui/Button.jsx";
import { Card, CardBody, CardFooter } from "../ui/Card.jsx";
import {
  ArrowRightIcon,
  ClockIcon,
  MapPinIcon,
  PackageIcon,
} from "../ui/Icons.jsx";

function getStatusVariant(status) {
  if (status === "urgent") return "terracotta";
  if (status === "claimed") return "sage";
  return "mint";
}

export default function DonationCard({ donation }) {
  return (
    <Card
      as="article"
      interactive
      padded={false}
      style={{ display: "flex", flexDirection: "column", height: "100%" }}
    >
      <CardBody className="stack-sm" style={{ flex: 1 }}>
        <div className="row-between">
          <Badge variant={getStatusVariant(donation.status)}>
            {donation.statusLabel}
          </Badge>
          <span className="text-xs text-muted">{donation.category}</span>
        </div>

        <h3 style={{ fontSize: "1.08rem", lineHeight: 1.3 }}>
          {donation.title}
        </h3>

        <p className="text-sm text-secondary">
          {donation.donorName} &middot; {donation.donorType}
        </p>

        <div className="stack-sm text-sm text-secondary" style={{ marginTop: "0.4rem" }}>
          <div className="row-wrap">
            <PackageIcon size={15} />
            <span>
              <strong>{donation.portions}</strong> portions ({donation.weightKg}{" "}
              kg) &middot; {donation.storageType}
            </span>
          </div>
          <div className="row-wrap">
            <MapPinIcon size={15} />
            <span>
              {donation.neighborhood} ({donation.distanceKm} km)
            </span>
          </div>
          <div className="row-wrap">
            <ClockIcon size={15} />
            <span>Pickup {donation.pickupWindow}</span>
          </div>
        </div>

        <div className="row-wrap" style={{ marginTop: "0.5rem" }}>
          {donation.dietaryTags.map((tag) => (
            <Badge key={tag} variant="neutral">
              {tag}
            </Badge>
          ))}
        </div>
      </CardBody>

      <CardFooter>
        <span className="text-xs text-muted">
          Safe window: ~{donation.expiresInHours}h
        </span>
        <Button variant="outline" size="sm" to={`/donations/${donation.id}`}>
          View Details
          <ArrowRightIcon size={14} />
        </Button>
      </CardFooter>
    </Card>
  );
}
