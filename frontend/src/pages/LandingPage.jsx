import DonationCard from "../components/donations/DonationCard.jsx";
import { Badge, MockNotice } from "../components/ui/Badge.jsx";
import Button from "../components/ui/Button.jsx";
import { Card } from "../components/ui/Card.jsx";
import { ArrowRightIcon } from "../components/ui/Icons.jsx";
import { PageContainer } from "../components/ui/PageContainer.jsx";
import { MOCK_DONATIONS, MOCK_IMPACT_SUMMARY } from "../data/mockData.js";
import PublicLayout from "../layouts/PublicLayout.jsx";

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Publish Surplus Batch",
    description:
      "Kitchens, cafeterias, and grocers log safe surplus portions, storage conditions, allergens, and pickup windows.",
  },
  {
    step: "02",
    title: "Verified NGO Claim",
    description:
      "Nearby vetted NGOs review dietary compatibility and storage readiness before claiming a batch for distribution.",
  },
  {
    step: "03",
    title: "Coordinated Pickup & Delivery",
    description:
      "Volunteers accept time-sensitive runs, follow cold/hot handling notes, and complete handoff verification.",
  },
];

const ROLE_PREVIEWS = [
  {
    role: "Food Donor",
    to: "/dashboard/donor",
    badge: "Restaurants & Hostels",
    summary:
      "Track active surplus batches, pickup windows, and completed shelter handoffs.",
  },
  {
    role: "NGO Coordinator",
    to: "/dashboard/ngo",
    badge: "Verified Shelters",
    summary:
      "Browse nearby surplus food matches, reserve portions, and track incoming ETAs.",
  },
  {
    role: "Volunteer Courier",
    to: "/dashboard/volunteer",
    badge: "Pickup Fleet",
    summary:
      "Follow active route checklists, handling instructions, and urgent pickup runs.",
  },
  {
    role: "Administrator",
    to: "/dashboard/admin",
    badge: "Governance & Safety",
    summary:
      "Review NGO verification dossiers, monitor short expiry alerts, and oversee compliance.",
  },
];

export default function LandingPage() {
  const featuredDonations = MOCK_DONATIONS.slice(0, 3);

  return (
    <PublicLayout>
      <PageContainer size="lg">
        <section className="hero-editorial">
          <div className="hero-editorial__grid">
            <div className="stack-md">
              <div className="row-wrap">
                <Badge variant="mint">Food Rescue Coordination</Badge>
                <Badge variant="neutral">Phase 2 UI Prototype</Badge>
              </div>

              <h1 className="hero-editorial__title">
                Coordinate surplus food rescue before safe windows close.
              </h1>

              <p className="hero-editorial__lead">
                Surplus Food Donation &amp; NGO Coordination System connects
                food donors, verified NGOs, volunteer couriers, and platform
                administrators on a single structured rescue workflow.
              </p>

              <div className="row-wrap" style={{ gap: "0.75rem" }}>
                <Button variant="primary" size="lg" to="/donations">
                  Browse Surplus Listings
                  <ArrowRightIcon size={16} />
                </Button>
                <Button variant="outline" size="lg" to="/signup">
                  Register as Donor, NGO, or Volunteer
                </Button>
              </div>
            </div>

            <Card variant="elevated" className="stack-md">
              <div className="row-between">
                <h2 style={{ fontSize: "1.2rem" }}>Rescue Snapshot</h2>
                <Badge variant="neutral">Mock Data</Badge>
              </div>

              <div className="grid-2" style={{ gap: "0.75rem" }}>
                {MOCK_IMPACT_SUMMARY.map((item) => (
                  <div
                    key={item.label}
                    style={{
                      padding: "0.85rem",
                      borderRadius: "var(--radius-md)",
                      backgroundColor: "var(--bg-surface-subtle)",
                    }}
                  >
                    <div
                      className="font-editorial"
                      style={{ fontSize: "1.55rem", lineHeight: 1.15 }}
                    >
                      {item.value}
                    </div>
                    <div className="text-xs" style={{ fontWeight: 700, marginTop: "0.2rem" }}>
                      {item.label}
                    </div>
                    <div className="text-xs text-muted">{item.detail}</div>
                  </div>
                ))}
              </div>

              <p className="text-xs text-muted">
                Metrics shown above represent sample prototype figures prior to
                PostgreSQL + Prisma backend integration.
              </p>
            </Card>
          </div>
        </section>

        <section className="section-band" aria-labelledby="workflow-heading">
          <div className="section-head">
            <div>
              <span className="page-header__eyebrow">Coordination Model</span>
              <h2 id="workflow-heading">Three steps from surplus to shelter</h2>
            </div>
          </div>

          <div className="grid-3">
            {WORKFLOW_STEPS.map((item) => (
              <Card key={item.step} className="stack-sm">
                <Badge variant="sage">Step {item.step}</Badge>
                <h3 style={{ fontSize: "1.08rem" }}>{item.title}</h3>
                <p className="text-sm text-secondary">{item.description}</p>
              </Card>
            ))}
          </div>
        </section>

        <section className="section-band" aria-labelledby="roles-heading">
          <div className="section-head">
            <div>
              <span className="page-header__eyebrow">Role Workspaces</span>
              <h2 id="roles-heading">Dedicated dashboards for every participant</h2>
            </div>
            <Button variant="ghost" size="sm" to="/login">
              Go to Sign In
              <ArrowRightIcon size={14} />
            </Button>
          </div>

          <div className="grid-4">
            {ROLE_PREVIEWS.map((item) => (
              <Card
                key={item.role}
                interactive
                className="stack-sm"
                style={{ justifyContent: "space-between", display: "flex", flexDirection: "column" }}
              >
                <div className="stack-sm">
                  <Badge variant="mint">{item.badge}</Badge>
                  <h3 style={{ fontSize: "1.08rem" }}>{item.role}</h3>
                  <p className="text-sm text-secondary">{item.summary}</p>
                </div>
                <div style={{ paddingTop: "0.5rem" }}>
                  <Button variant="outline" size="sm" to={item.to} fullWidth>
                    Preview Dashboard
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </section>

        <section className="section-band" aria-labelledby="listings-preview-heading">
          <div className="section-head">
            <div>
              <span className="page-header__eyebrow">Active Board Preview</span>
              <h2 id="listings-preview-heading">Sample surplus food donations</h2>
            </div>
            <Button variant="secondary" size="sm" to="/donations">
              View All {MOCK_DONATIONS.length} Mock Listings
              <ArrowRightIcon size={14} />
            </Button>
          </div>

          <div className="stack-md">
            <MockNotice message="Featured cards below are static sample listings for layout and workflow preview." />
            <div className="grid-3">
              {featuredDonations.map((donation) => (
                <DonationCard key={donation.id} donation={donation} />
              ))}
            </div>
          </div>
        </section>
      </PageContainer>
    </PublicLayout>
  );
}
