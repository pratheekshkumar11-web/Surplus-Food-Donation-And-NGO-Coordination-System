import { useState } from "react";
import { useParams } from "react-router-dom";
import MapPlaceholder from "../components/donations/MapPlaceholder.jsx";
import { Badge, MockNotice } from "../components/ui/Badge.jsx";
import Button from "../components/ui/Button.jsx";
import { Card } from "../components/ui/Card.jsx";
import {
  ArrowLeftIcon,
  ClockIcon,
  MapPinIcon,
  PackageIcon,
} from "../components/ui/Icons.jsx";
import Modal from "../components/ui/Modal.jsx";
import { PageContainer, PageHeader } from "../components/ui/PageContainer.jsx";
import { MOCK_DONATIONS } from "../data/mockData.js";
import PublicLayout from "../layouts/PublicLayout.jsx";

function getBadgeVariant(status) {
  if (status === "urgent") return "terracotta";
  if (status === "claimed") return "sage";
  return "mint";
}

export default function DonationDetailsPage() {
  const { id } = useParams();
  const [claimModalOpen, setClaimModalOpen] = useState(false);

  const donation = MOCK_DONATIONS.find((item) => item.id === id);

  if (!donation) {
    return (
      <PublicLayout>
        <PageContainer size="md">
          <Card className="stack-md" style={{ textAlign: "center", padding: "3rem 1.5rem" }}>
            <Badge variant="neutral" style={{ alignSelf: "center" }}>
              Sample Record Not Found
            </Badge>
            <h1>Donation listing not found</h1>
            <p className="text-secondary">
              The sample donation ID <code>{id}</code> does not exist in the
              Phase 2 mock dataset.
            </p>
            <div style={{ display: "flex", justifyContent: "center" }}>
              <Button variant="primary" to="/donations">
                <ArrowLeftIcon size={16} />
                Back to Donation Listings
              </Button>
            </div>
          </Card>
        </PageContainer>
      </PublicLayout>
    );
  }

  return (
    <PublicLayout>
      <PageContainer size="lg">
        <div style={{ marginBottom: "1rem" }}>
          <Button variant="ghost" size="sm" to="/donations">
            <ArrowLeftIcon size={15} />
            Back to Listings
          </Button>
        </div>

        <PageHeader
          eyebrow={`${donation.category} • Batch ${donation.id.toUpperCase()}`}
          title={donation.title}
          subtitle={`Offered by ${donation.donorName} (${donation.donorType})`}
          mockNotice="Displaying sample batch specifications and mock address data."
          actions={
            <Badge variant={getBadgeVariant(donation.status)}>
              {donation.statusLabel}
            </Badge>
          }
        />

        <div className="grid-asymmetric">
          <div className="stack-md">
            <Card className="stack-md">
              <h2 style={{ fontSize: "1.25rem" }}>Batch Specifications</h2>

              <div className="grid-2">
                <div className="stack-sm">
                  <span className="text-xs text-muted">Quantity &amp; Weight</span>
                  <div className="row-wrap text-sm">
                    <PackageIcon size={16} />
                    <strong>
                      {donation.portions} portions ({donation.weightKg} kg)
                    </strong>
                  </div>
                </div>

                <div className="stack-sm">
                  <span className="text-xs text-muted">Pickup Window</span>
                  <div className="row-wrap text-sm">
                    <ClockIcon size={16} />
                    <strong>
                      {donation.pickupWindow} (~{donation.expiresInHours}h safe window)
                    </strong>
                  </div>
                </div>

                <div className="stack-sm">
                  <span className="text-xs text-muted">Prepared At</span>
                  <p className="text-sm" style={{ fontWeight: 600 }}>
                    {donation.preparedAt}
                  </p>
                </div>

                <div className="stack-sm">
                  <span className="text-xs text-muted">Storage Condition</span>
                  <p className="text-sm" style={{ fontWeight: 600 }}>
                    {donation.storageType}
                  </p>
                </div>
              </div>

              <div
                className="stack-sm"
                style={{
                  paddingTop: "1rem",
                  borderTop: "1px solid var(--border-subtle)",
                }}
              >
                <span className="text-xs text-muted">Dietary Compatibility</span>
                <div className="row-wrap">
                  {donation.dietaryTags.map((tag) => (
                    <Badge key={tag} variant="mint">
                      {tag}
                    </Badge>
                  ))}
                </div>
              </div>
            </Card>

            <Card className="stack-md">
              <h2 style={{ fontSize: "1.25rem" }}>
                Safety, Packaging &amp; Pickup Instructions
              </h2>

              <div className="stack-sm text-sm">
                <div>
                  <span className="text-xs text-muted">Packaging Format</span>
                  <p style={{ fontWeight: 600 }}>{donation.packaging}</p>
                </div>
                <div>
                  <span className="text-xs text-muted">Declared Allergens</span>
                  <p style={{ fontWeight: 600 }}>{donation.allergens}</p>
                </div>
                <div>
                  <span className="text-xs text-muted">Site Access Instructions</span>
                  <p className="text-secondary">{donation.instructions}</p>
                </div>
              </div>
            </Card>
          </div>

          <aside className="stack-md">
            <Card variant="elevated" className="stack-md">
              <h2 style={{ fontSize: "1.2rem" }}>Coordination Actions</h2>

              <div className="stack-sm text-sm">
                <div className="row-wrap">
                  <MapPinIcon size={16} />
                  <span>
                    {donation.neighborhood} ({donation.distanceKm} km away)
                  </span>
                </div>
                <p className="text-xs text-muted">{donation.address}</p>
              </div>

              <div className="stack-sm">
                <Button
                  variant="primary"
                  size="md"
                  fullWidth
                  onClick={() => setClaimModalOpen(true)}
                >
                  Preview Claim Workflow
                </Button>
                <Button
                  variant="outline"
                  size="md"
                  fullWidth
                  to="/dashboard/ngo"
                >
                  Open NGO Dashboard
                </Button>
              </div>
            </Card>

            <MapPlaceholder
              locationLabel={`${donation.neighborhood} — ${donation.address}`}
              coordinates={donation.mockCoordinates}
            />
          </aside>
        </div>

        <Modal
          isOpen={claimModalOpen}
          onClose={() => setClaimModalOpen(false)}
          title="Donation Claim & Dispatch Preview"
          subtitle={donation.title}
          footer={
            <>
              <Button
                variant="outline"
                onClick={() => setClaimModalOpen(false)}
              >
                Close
              </Button>
              <Button
                variant="primary"
                disabled
                title="Claiming requires authenticated NGO backend endpoint"
              >
                Submit Claim (Backend Pending)
              </Button>
            </>
          }
        >
          <div className="stack-md">
            <MockNotice
              label="Backend Required"
              message="Once Express + Prisma + Socket.IO are connected, claiming this batch will lock it to your NGO and notify nearby volunteers."
            />
            <p className="text-sm text-secondary">
              Batch <strong>{donation.id.toUpperCase()}</strong> requires{" "}
              <strong>{donation.storageType}</strong> transport during{" "}
              <strong>{donation.pickupWindow}</strong>.
            </p>
          </div>
        </Modal>
      </PageContainer>
    </PublicLayout>
  );
}
