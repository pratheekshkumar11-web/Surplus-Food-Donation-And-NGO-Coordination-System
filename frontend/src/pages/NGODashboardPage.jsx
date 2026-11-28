import { useState } from "react";
import {
  MetricGrid,
  SectionPanel,
} from "../components/dashboard/DashboardWidgets.jsx";
import { Badge, MockNotice } from "../components/ui/Badge.jsx";
import Button from "../components/ui/Button.jsx";
import { Card } from "../components/ui/Card.jsx";
import { ClockIcon, MapPinIcon } from "../components/ui/Icons.jsx";
import Modal from "../components/ui/Modal.jsx";
import { MOCK_DONATIONS, MOCK_NGO_DASHBOARD } from "../data/mockData.js";
import DashboardLayout from "../layouts/DashboardLayout.jsx";

const NAV_ITEMS = [
  { label: "Overview", href: "#ngo-overview" },
  { label: "Nearby Matches", href: "#nearby-matches", count: 4 },
  { label: "Incoming Queue", href: "#incoming-queue", count: 2 },
];

export default function NGODashboardPage() {
  const [selectedBatch, setSelectedBatch] = useState(null);

  const availableMatches = MOCK_DONATIONS.filter(
    (item) => item.status !== "claimed"
  );

  return (
    <DashboardLayout
      role="ngo"
      roleLabel="NGO Coordinator"
      userName={MOCK_NGO_DASHBOARD.profile.userName}
      organization={MOCK_NGO_DASHBOARD.profile.organization}
      navItems={NAV_ITEMS}
      actions={
        <Button variant="outline" size="sm" to="/donations">
          Browse All Donations
        </Button>
      }
    >
      <div id="ngo-overview">
        <MetricGrid metrics={MOCK_NGO_DASHBOARD.metrics} />
      </div>

      <section id="nearby-matches">
        <SectionPanel
          title="Nearby Available Surplus Matches"
          subtitle="Batches compatible with shelter distribution capacity (sample preview)."
        >
          <div className="grid-2">
            {availableMatches.map((item) => (
              <Card key={item.id} className="stack-sm">
                <div className="row-between">
                  <Badge
                    variant={item.status === "urgent" ? "terracotta" : "mint"}
                  >
                    {item.statusLabel}
                  </Badge>
                  <span className="text-xs text-muted">
                    {item.portions} portions &middot; {item.distanceKm} km
                  </span>
                </div>

                <h3 style={{ fontSize: "1.05rem" }}>{item.title}</h3>
                <p className="text-sm text-secondary">{item.donorName}</p>

                <div className="stack-sm text-xs text-muted">
                  <div className="row-wrap">
                    <MapPinIcon size={14} />
                    <span>{item.neighborhood}</span>
                  </div>
                  <div className="row-wrap">
                    <ClockIcon size={14} />
                    <span>Pickup {item.pickupWindow}</span>
                  </div>
                </div>

                <div className="row-between" style={{ paddingTop: "0.4rem" }}>
                  <Button
                    variant="ghost"
                    size="sm"
                    to={`/donations/${item.id}`}
                  >
                    View Details
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setSelectedBatch(item)}
                  >
                    Preview Claim
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </SectionPanel>
      </section>

      <section id="incoming-queue">
        <SectionPanel
          title="Scheduled Shelter Deliveries"
          subtitle="Claimed batches currently assigned or awaiting volunteer pickup."
        >
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Batch</th>
                  <th>Donor</th>
                  <th>Volunteer</th>
                  <th>ETA / Window</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {MOCK_NGO_DASHBOARD.scheduledDeliveries.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{row.title}</strong>
                      <div className="text-xs text-muted">
                        {row.portions} portions
                      </div>
                    </td>
                    <td>{row.donor}</td>
                    <td>{row.volunteer}</td>
                    <td>{row.eta}</td>
                    <td>
                      <Badge variant={row.status}>{row.statusLabel}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionPanel>
      </section>

      <Modal
        isOpen={Boolean(selectedBatch)}
        onClose={() => setSelectedBatch(null)}
        title="Claim Surplus Batch (UI Preview)"
        subtitle={selectedBatch?.title}
        footer={
          <>
            <Button variant="outline" onClick={() => setSelectedBatch(null)}>
              Close
            </Button>
            <Button
              variant="primary"
              disabled
              title="Claim submission requires backend API integration"
            >
              Confirm Claim (Backend Pending)
            </Button>
          </>
        }
      >
        {selectedBatch && (
          <div className="stack-md">
            <MockNotice
              label="Read-Only Preview"
              message="Reserving food batches and triggering Socket.IO volunteer alerts will be implemented when backend APIs are connected."
            />
            <div className="stack-sm text-sm">
              <div>
                <strong>Donor:</strong> {selectedBatch.donorName}
              </div>
              <div>
                <strong>Quantity:</strong> {selectedBatch.portions} portions (
                {selectedBatch.weightKg} kg)
              </div>
              <div>
                <strong>Storage Requirement:</strong> {selectedBatch.storageType}
              </div>
              <div>
                <strong>Pickup Window:</strong> {selectedBatch.pickupWindow}
              </div>
              <div>
                <strong>Allergens:</strong> {selectedBatch.allergens}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </DashboardLayout>
  );
}
