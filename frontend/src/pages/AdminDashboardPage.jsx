import { useState } from "react";
import {
  MetricGrid,
  SectionPanel,
} from "../components/dashboard/DashboardWidgets.jsx";
import { Badge, MockNotice } from "../components/ui/Badge.jsx";
import Button from "../components/ui/Button.jsx";
import { Card } from "../components/ui/Card.jsx";
import Modal from "../components/ui/Modal.jsx";
import { MOCK_ADMIN_DASHBOARD } from "../data/mockData.js";
import DashboardLayout from "../layouts/DashboardLayout.jsx";

const NAV_ITEMS = [
  { label: "Overview", href: "#admin-overview" },
  { label: "NGO Verification", href: "#ngo-verification", count: 3 },
  { label: "Safety Alerts", href: "#safety-alerts", count: 2 },
];

export default function AdminDashboardPage() {
  const { profile, metrics, verificationQueue, safetyAlerts } =
    MOCK_ADMIN_DASHBOARD;
  const [selectedApplication, setSelectedApplication] = useState(null);

  return (
    <DashboardLayout
      role="admin"
      roleLabel="System Administrator"
      userName={profile.userName}
      organization={profile.organization}
      navItems={NAV_ITEMS}
      actions={
        <Button variant="outline" size="sm" to="/donations">
          Audit Listings
        </Button>
      }
    >
      <div id="admin-overview">
        <MetricGrid metrics={metrics} />
      </div>

      <section id="ngo-verification">
        <SectionPanel
          title="NGO Verification Queue"
          subtitle="Organizations awaiting hygiene & registration compliance sign-off."
        >
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Organization</th>
                  <th>Registration ID</th>
                  <th>Capacity &amp; Storage</th>
                  <th>Status</th>
                  <th>Review</th>
                </tr>
              </thead>
              <tbody>
                {verificationQueue.map((org) => (
                  <tr key={org.id}>
                    <td>
                      <strong>{org.name}</strong>
                      <div className="text-xs text-muted">
                        Submitted {org.submittedOn}
                      </div>
                    </td>
                    <td>{org.regNumber}</td>
                    <td>{org.capacity}</td>
                    <td>
                      <Badge
                        variant={
                          org.status === "Clarification Needed"
                            ? "terracotta"
                            : "neutral"
                        }
                      >
                        {org.status}
                      </Badge>
                    </td>
                    <td>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setSelectedApplication(org)}
                      >
                        Inspect Dossier
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionPanel>
      </section>

      <section id="safety-alerts">
        <SectionPanel
          title="Food Safety & Coordination Alerts"
          subtitle="Time-sensitive monitoring items flagged for administrative visibility."
        >
          <div className="grid-2">
            {safetyAlerts.map((alert) => (
              <Card
                key={alert.id}
                className={
                  alert.severity === "terracotta"
                    ? "alert-banner alert-banner--terracotta"
                    : "alert-banner"
                }
              >
                <div className="row-between">
                  <Badge variant={alert.severity}>
                    {alert.severity === "terracotta"
                      ? "Urgent Window"
                      : "Coordination Note"}
                  </Badge>
                </div>
                <h3 style={{ fontSize: "1.02rem" }}>{alert.title}</h3>
                <p className="text-sm text-secondary">{alert.detail}</p>
              </Card>
            ))}
          </div>
        </SectionPanel>
      </section>

      <Modal
        isOpen={Boolean(selectedApplication)}
        onClose={() => setSelectedApplication(null)}
        title="NGO Verification Dossier (Preview)"
        subtitle={selectedApplication?.name}
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => setSelectedApplication(null)}
            >
              Close
            </Button>
            <Button
              variant="primary"
              disabled
              title="Approving NGOs requires backend admin endpoint"
            >
              Approve Verification (Backend Pending)
            </Button>
          </>
        }
      >
        {selectedApplication && (
          <div className="stack-md">
            <MockNotice
              label="Verification Preview"
              message="Document inspection is mocked. Persisting approval decisions requires backend integration."
            />
            <div className="stack-sm text-sm">
              <div>
                <strong>Registration No:</strong> {selectedApplication.regNumber}
              </div>
              <div>
                <strong>Capacity:</strong> {selectedApplication.capacity}
              </div>
              <div>
                <strong>Submitted Documents:</strong>{" "}
                {selectedApplication.documents}
              </div>
              <div>
                <strong>Current Queue Status:</strong>{" "}
                {selectedApplication.status}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </DashboardLayout>
  );
}
