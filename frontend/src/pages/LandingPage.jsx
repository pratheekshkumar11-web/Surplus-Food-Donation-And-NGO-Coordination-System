import { useEffect, useState } from "react";
import ImpactAnalyticsPanel from "../components/analytics/ImpactAnalyticsPanel.jsx";
import DonationCard from "../components/donations/DonationCard.jsx";
import { Badge } from "../components/ui/Badge.jsx";
import Button from "../components/ui/Button.jsx";
import { Card } from "../components/ui/Card.jsx";
import { ArrowRightIcon } from "../components/ui/Icons.jsx";
import { PageContainer } from "../components/ui/PageContainer.jsx";
import PublicLayout from "../layouts/PublicLayout.jsx";
import { fetchDonations, fetchImpactAnalytics } from "../services/api.js";

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Publish Surplus Batch",
    description:
      "Kitchens, cafeterias, and grocers log safe surplus quantities, storage conditions, allergens, and mandatory safety checks.",
  },
  {
    step: "02",
    title: "Verified NGO Request & Donor Match",
    description:
      "NGOs filter available batches and submit requests; donors accept one NGO atomically to prevent double-claims.",
  },
  {
    step: "03",
    title: "Coordinated Pickup & Delivery",
    description:
      "Accepted batches transition through dispatch, pickup, and shelter handoff while overdue items auto-expire.",
  },
];

const ROLE_PREVIEWS = [
  {
    role: "Food Donor",
    to: "/dashboard/donor",
    badge: "Restaurants & Hostels",
    summary:
      "Create, edit, or cancel eligible surplus batches and accept or reject NGO requests.",
  },
  {
    role: "NGO Coordinator",
    to: "/dashboard/ngo",
    badge: "Verified Shelters",
    summary:
      "Filter available donations by category, quantity, location, and urgency and request batches.",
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
      "Review NGO verification dossiers, monitor expiry alerts, and manage account status.",
  },
];

export default function LandingPage() {
  const [liveDonations, setLiveDonations] = useState([]);
  const [loadingDonations, setLoadingDonations] = useState(true);
  const [donationsError, setDonationsError] = useState("");
  const [impact, setImpact] = useState(null);
  const [loadingImpact, setLoadingImpact] = useState(true);
  const [impactError, setImpactError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    Promise.allSettled([
      fetchDonations({}, controller.signal),
      fetchImpactAnalytics(controller.signal),
    ]).then(([donResult, impactResult]) => {
      if (donResult.status === "fulfilled") {
        setLiveDonations((donResult.value?.data?.donations || []).slice(0, 3));
        setDonationsError("");
      } else if (donResult.reason?.name !== "AbortError") {
        setDonationsError(
          donResult.reason?.message || "Backend live donation feed unavailable."
        );
      }
      setLoadingDonations(false);

      if (impactResult.status === "fulfilled") {
        setImpact(impactResult.value?.data?.analytics?.platform || null);
        setImpactError("");
      } else if (impactResult.reason?.name !== "AbortError") {
        setImpactError(
          impactResult.reason?.message || "Backend impact metrics unavailable."
        );
      }
      setLoadingImpact(false);
    });

    return () => controller.abort();
  }, []);

  return (
    <PublicLayout>
      <PageContainer size="lg">
        <section className="hero-editorial">
          <div className="hero-editorial__grid">
            <div className="stack-md">
              <div className="row-wrap">
                <Badge variant="mint">Food Rescue Coordination</Badge>
                <Badge variant="neutral">PostgreSQL + Express + React</Badge>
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
                <h2 style={{ fontSize: "1.2rem" }}>Rescue Overview</h2>
                <Badge variant="mint">Live Database Metrics</Badge>
              </div>

              {loadingImpact ? (
                <p className="text-sm text-muted">
                  Calculating live statistics from PostgreSQL...
                </p>
              ) : impactError ? (
                <div className="alert-banner alert-banner--terracotta">
                  <strong className="text-sm">Backend Metrics Offline</strong>
                  <p className="text-xs text-secondary">{impactError}</p>
                </div>
              ) : !impact ? (
                <p className="text-sm text-secondary">
                  No rescue statistics recorded yet.
                </p>
              ) : (
                <div className="grid-2" style={{ gap: "0.75rem" }}>
                  {[
                    {
                      label: "Total Food Donated",
                      value: String(impact.totalFoodDonated),
                      detail: "Portions/units listed",
                    },
                    {
                      label: "Total Food Delivered",
                      value: String(impact.totalFoodDelivered),
                      detail: `${impact.completedDonations} completed rescues`,
                    },
                    {
                      label: "Participating NGOs",
                      value: String(impact.participatingNgos),
                      detail: `${impact.verifiedNgos} verified active NGOs`,
                    },
                    {
                      label: "Active Volunteers",
                      value: String(impact.activeVolunteers),
                      detail: `${impact.totalVolunteers} registered couriers`,
                    },
                  ].map((item) => (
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
                      <div
                        className="text-xs"
                        style={{ fontWeight: 700, marginTop: "0.2rem" }}
                      >
                        {item.label}
                      </div>
                      <div className="text-xs text-muted">{item.detail}</div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </section>

        <section className="section-band">
          <ImpactAnalyticsPanel />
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
              <h2 id="roles-heading">
                Dedicated dashboards for every participant
              </h2>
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
                style={{
                  justifyContent: "space-between",
                  display: "flex",
                  flexDirection: "column",
                }}
              >
                <div className="stack-sm">
                  <Badge variant="mint">{item.badge}</Badge>
                  <h3 style={{ fontSize: "1.08rem" }}>{item.role}</h3>
                  <p className="text-sm text-secondary">{item.summary}</p>
                </div>
                <div style={{ paddingTop: "0.5rem" }}>
                  <Button variant="outline" size="sm" to={item.to} fullWidth>
                    Open Dashboard
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </section>

        <section
          className="section-band"
          aria-labelledby="listings-preview-heading"
        >
          <div className="section-head">
            <div>
              <span className="page-header__eyebrow">Live Surplus Board</span>
              <h2 id="listings-preview-heading">
                Available surplus food donations
              </h2>
            </div>
            <Button variant="secondary" size="sm" to="/donations">
              Browse All Donations
              <ArrowRightIcon size={14} />
            </Button>
          </div>

          {loadingDonations ? (
            <Card>
              <p className="text-sm text-muted">
                Loading live donations from backend...
              </p>
            </Card>
          ) : donationsError ? (
            <Card variant="subtle" className="stack-sm">
              <p className="text-sm text-secondary">
                Live donation feed unavailable ({donationsError}). Start the
                backend server and PostgreSQL to browse live records.
              </p>
            </Card>
          ) : liveDonations.length === 0 ? (
            <Card variant="subtle" className="stack-sm">
              <p className="text-sm text-secondary">
                No active surplus donations are currently listed in PostgreSQL.
                Sign in as a Donor to publish the first batch.
              </p>
            </Card>
          ) : (
            <div className="grid-3">
              {liveDonations.map((donation) => (
                <DonationCard key={donation.id} donation={donation} />
              ))}
            </div>
          )}
        </section>
      </PageContainer>
    </PublicLayout>
  );
}
