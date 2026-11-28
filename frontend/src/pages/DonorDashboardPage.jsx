import { useState } from "react";
import {
  MetricGrid,
  SectionPanel,
} from "../components/dashboard/DashboardWidgets.jsx";
import { Badge, MockNotice } from "../components/ui/Badge.jsx";
import Button from "../components/ui/Button.jsx";
import { Input, Select, Textarea } from "../components/ui/Input.jsx";
import Modal from "../components/ui/Modal.jsx";
import {
  MOCK_DONATIONS,
  MOCK_DONOR_DASHBOARD,
} from "../data/mockData.js";
import DashboardLayout from "../layouts/DashboardLayout.jsx";

const NAV_ITEMS = [
  { label: "Overview", href: "#overview" },
  { label: "Active Listings", href: "#active-listings", count: 3 },
  { label: "Recent Handoffs", href: "#recent-handoffs", count: 2 },
];

export default function DonorDashboardPage() {
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftPortions, setDraftPortions] = useState("40");
  const [draftStorage, setDraftStorage] = useState("hot");
  const [draftWindow, setDraftWindow] = useState("17:00 - 18:30");
  const [draftNotes, setDraftNotes] = useState("");
  const [previewSaved, setPreviewSaved] = useState(false);

  const donorListings = MOCK_DONATIONS.slice(0, 3);

  return (
    <DashboardLayout
      role="donor"
      roleLabel="Food Donor"
      userName={MOCK_DONOR_DASHBOARD.profile.userName}
      organization={MOCK_DONOR_DASHBOARD.profile.organization}
      navItems={NAV_ITEMS}
      actions={
        <Button
          variant="primary"
          size="sm"
          onClick={() => {
            setPreviewSaved(false);
            setCreateModalOpen(true);
          }}
        >
          + Log Surplus Food (Preview)
        </Button>
      }
    >
      <div id="overview">
        <MetricGrid metrics={MOCK_DONOR_DASHBOARD.metrics} />
      </div>

      <section id="active-listings">
        <SectionPanel
          title="Active Surplus Batches"
          subtitle="Sample listings posted by your kitchen for verified NGO pickup."
          action={
            <Button variant="outline" size="sm" to="/donations">
              Open Public Board
            </Button>
          }
        >
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Food Batch</th>
                  <th>Portions</th>
                  <th>Pickup Window</th>
                  <th>Status</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {donorListings.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.title}</strong>
                      <div className="text-xs text-muted">{item.storageType}</div>
                    </td>
                    <td>
                      {item.portions} ({item.weightKg} kg)
                    </td>
                    <td>{item.pickupWindow}</td>
                    <td>
                      <Badge
                        variant={
                          item.status === "urgent" ? "terracotta" : "mint"
                        }
                      >
                        {item.statusLabel}
                      </Badge>
                    </td>
                    <td>
                      <Button
                        variant="ghost"
                        size="sm"
                        to={`/donations/${item.id}`}
                      >
                        Inspect
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionPanel>
      </section>

      <section id="recent-handoffs">
        <SectionPanel
          title="Recent Completed Handoffs"
          subtitle="Historical pickup confirmation records (mock archive)."
        >
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Donation Batch</th>
                  <th>Receiving NGO</th>
                  <th>Volunteer</th>
                  <th>Completed</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {MOCK_DONOR_DASHBOARD.recentHandoffs.map((row) => (
                  <tr key={row.id}>
                    <td>{row.item}</td>
                    <td>{row.ngo}</td>
                    <td>{row.volunteer}</td>
                    <td>{row.completedAt}</td>
                    <td>
                      <Badge variant="sage">{row.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionPanel>
      </section>

      <Modal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        title="Log Surplus Food Batch (UI Preview)"
        subtitle="Preview the donor intake workflow. Submissions are not saved to a server in Phase 2."
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateModalOpen(false)}>
              Close
            </Button>
            <Button
              variant="primary"
              onClick={() => setPreviewSaved(true)}
            >
              Test Form Preview
            </Button>
          </>
        }
      >
        <div className="form-stack">
          {previewSaved && (
            <MockNotice
              label="Preview Checked"
              message="Form layout verified. Persisting new donations will be wired to POST /api/donations in the backend integration phase."
            />
          )}

          <Input
            label="Food Batch Title"
            placeholder="e.g., Cooked Vegetable Biryani Trays"
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
          />

          <div className="form-grid-2">
            <Input
              label="Estimated Portions"
              type="number"
              min="1"
              value={draftPortions}
              onChange={(e) => setDraftPortions(e.target.value)}
            />
            <Select
              label="Storage Condition"
              value={draftStorage}
              onChange={(e) => setDraftStorage(e.target.value)}
              options={[
                { value: "hot", label: "Hot Insulated (> 60 C)" },
                { value: "chilled", label: "Refrigerated (4 C)" },
                { value: "ambient", label: "Ambient / Dry" },
              ]}
            />
          </div>

          <Input
            label="Pickup Window"
            value={draftWindow}
            onChange={(e) => setDraftWindow(e.target.value)}
          />

          <Textarea
            label="Allergens & Gate Instructions"
            placeholder="Specify packaging, allergens, and loading dock access."
            value={draftNotes}
            onChange={(e) => setDraftNotes(e.target.value)}
          />
        </div>
      </Modal>
    </DashboardLayout>
  );
}
