import { useState } from "react";
import {
  MetricGrid,
  SectionPanel,
} from "../components/dashboard/DashboardWidgets.jsx";
import MapPlaceholder from "../components/donations/MapPlaceholder.jsx";
import { Badge, MockNotice } from "../components/ui/Badge.jsx";
import Button from "../components/ui/Button.jsx";
import { Card } from "../components/ui/Card.jsx";
import { Checkbox } from "../components/ui/Input.jsx";
import Modal from "../components/ui/Modal.jsx";
import { MOCK_VOLUNTEER_DASHBOARD } from "../data/mockData.js";
import DashboardLayout from "../layouts/DashboardLayout.jsx";

const NAV_ITEMS = [
  { label: "Overview", href: "#vol-overview" },
  { label: "Active Route", href: "#active-route", count: 1 },
  { label: "Open Runs", href: "#open-runs", count: 2 },
];

export default function VolunteerDashboardPage() {
  const { activeRun, openRuns, metrics, profile } = MOCK_VOLUNTEER_DASHBOARD;
  const [checklistModalOpen, setChecklistModalOpen] = useState(false);
  const [checkedSteps, setCheckedSteps] = useState([false, false, false]);

  const toggleStep = (index) => {
    setCheckedSteps((prev) =>
      prev.map((val, idx) => (idx === index ? !val : val))
    );
  };

  return (
    <DashboardLayout
      role="volunteer"
      roleLabel="Volunteer Courier"
      userName={profile.userName}
      organization={profile.organization}
      navItems={NAV_ITEMS}
      actions={
        <Button
          variant="primary"
          size="sm"
          onClick={() => setChecklistModalOpen(true)}
        >
          Inspect Handoff Checklist
        </Button>
      }
    >
      <div id="vol-overview">
        <MetricGrid metrics={metrics} />
      </div>

      <section id="active-route" className="grid-asymmetric">
        <SectionPanel
          title="Active Assigned Pickup Run"
          subtitle={`Run reference: ${activeRun.runCode}`}
          action={<Badge variant="sage">In Progress (Mock)</Badge>}
        >
          <div className="stack-md">
            <div>
              <h3 style={{ fontSize: "1.08rem" }}>{activeRun.foodTitle}</h3>
              <p className="text-sm text-secondary" style={{ marginTop: "0.25rem" }}>
                Pickup Window: <strong>{activeRun.pickupWindow}</strong>
              </p>
            </div>

            <div className="grid-2">
              <Card variant="subtle" className="stack-sm">
                <span className="text-xs text-muted">1. Pickup Donor</span>
                <p className="text-sm" style={{ fontWeight: 600 }}>
                  {activeRun.pickupLocation}
                </p>
              </Card>
              <Card variant="mint" className="stack-sm">
                <span className="text-xs text-muted">2. Drop-Off NGO</span>
                <p className="text-sm" style={{ fontWeight: 600 }}>
                  {activeRun.dropoffLocation}
                </p>
              </Card>
            </div>

            <div className="alert-banner">
              <strong className="text-sm">Handling Requirement</strong>
              <p className="text-sm text-secondary">{activeRun.handlingNote}</p>
            </div>

            <div className="row-wrap">
              <Button
                variant="outline"
                size="sm"
                to={`/donations/${activeRun.donationId}`}
              >
                View Batch Details
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => setChecklistModalOpen(true)}
              >
                Open Pickup Checklist
              </Button>
            </div>
          </div>
        </SectionPanel>

        <MapPlaceholder
          title="Active Route Map Preview"
          locationLabel="Domlur Layout -> Indiranagar 100ft Rd"
          coordinates="12.9609 N -> 12.9784 N"
          routeNote="Leaflet + OpenStreetMap polyline routing between donor and NGO will render here."
        />
      </section>

      <section id="open-runs">
        <SectionPanel
          title="Open Community Pickup Queue"
          subtitle="Unassigned deliveries needing volunteer transport."
        >
          <div className="grid-2">
            {openRuns.map((run) => (
              <Card key={run.id} className="stack-sm">
                <div className="row-between">
                  <Badge variant="terracotta">{run.priorityLabel}</Badge>
                  <span className="text-xs text-muted">{run.window}</span>
                </div>
                <h3 style={{ fontSize: "1.03rem" }}>{run.title}</h3>
                <p className="text-sm text-secondary">{run.route}</p>
                <div className="row-between" style={{ paddingTop: "0.4rem" }}>
                  <Button variant="outline" size="sm" to={`/donations/${run.id}`}>
                    Inspect Batch
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled
                    title="Accepting delivery runs requires backend coordination API"
                  >
                    Accept Run (Backend Pending)
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </SectionPanel>
      </section>

      <Modal
        isOpen={checklistModalOpen}
        onClose={() => setChecklistModalOpen(false)}
        title="Volunteer Pickup & Handoff Checklist"
        subtitle={activeRun.runCode}
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => setChecklistModalOpen(false)}
            >
              Close
            </Button>
            <Button
              variant="primary"
              disabled
              title="Delivery confirmation requires backend endpoint"
            >
              Submit Handoff (Backend Pending)
            </Button>
          </>
        }
      >
        <div className="stack-md">
          <MockNotice
            label="Local Checklist Preview"
            message="You can test checking items locally; submitting final delivery confirmation awaits backend APIs."
          />
          <div className="stack-sm">
            {activeRun.checklist.map((step, index) => (
              <Checkbox
                key={step}
                label={step}
                checked={checkedSteps[index]}
                onChange={() => toggleStep(index)}
              />
            ))}
          </div>
        </div>
      </Modal>
    </DashboardLayout>
  );
}
