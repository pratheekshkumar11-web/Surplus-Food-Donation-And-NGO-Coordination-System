import { useCallback, useEffect, useState } from "react";
import DonationCard from "../components/donations/DonationCard.jsx";
import Button from "../components/ui/Button.jsx";
import { Card } from "../components/ui/Card.jsx";
import { Input, Select } from "../components/ui/Input.jsx";
import { PageContainer, PageHeader } from "../components/ui/PageContainer.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import PublicLayout from "../layouts/PublicLayout.jsx";
import { fetchDonations } from "../services/api.js";

export default function DonationListingPage() {
  const { user, isAuthenticated } = useAuth();
  const [donations, setDonations] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [minQuantity, setMinQuantity] = useState("");
  const [locationFilter, setLocationFilter] = useState("");
  const [urgencyFilter, setUrgencyFilter] = useState("ALL");

  const loadDonations = useCallback(
    async (signal) => {
      setIsLoading(true);
      setError("");
      try {
        const res = await fetchDonations(
          {
            search: searchQuery.trim() || undefined,
            category: categoryFilter,
            minQuantity: minQuantity.trim() || undefined,
            location: locationFilter.trim() || undefined,
            urgency: urgencyFilter,
          },
          signal
        );
        setDonations(res?.data?.donations || []);
      } catch (err) {
        if (err.name !== "AbortError") {
          setError(err.message || "Unable to fetch available donations.");
        }
      } finally {
        setIsLoading(false);
      }
    },
    [searchQuery, categoryFilter, minQuantity, locationFilter, urgencyFilter]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadDonations(controller.signal);
    return () => controller.abort();
  }, [loadDonations]);

  const resetFilters = () => {
    setSearchQuery("");
    setCategoryFilter("ALL");
    setMinQuantity("");
    setLocationFilter("");
    setUrgencyFilter("ALL");
  };

  const hasActiveFilters =
    Boolean(searchQuery) ||
    categoryFilter !== "ALL" ||
    Boolean(minQuantity) ||
    Boolean(locationFilter) ||
    urgencyFilter !== "ALL";

  return (
    <PublicLayout>
      <PageContainer size="lg">
        <PageHeader
          eyebrow="Surplus Board"
          title="Available Surplus Food Donations"
          subtitle="Browse active, non-expired food batches from PostgreSQL. Filter by food category, minimum quantity, location, or urgency."
          actions={
            isAuthenticated && user?.role === "DONOR" ? (
              <Button variant="primary" size="sm" to="/dashboard/donor">
                Manage My Donations
              </Button>
            ) : (
              <Button variant="outline" size="sm" to="/dashboard/ngo">
                NGO Dashboard
              </Button>
            )
          }
        />

        <div className="stack-lg">
          <Card>
            <div className="form-stack">
              <div className="grid-4" style={{ gap: "1rem" }}>
                <Input
                  label="Search food or notes"
                  placeholder="e.g., rice, bread, dairy..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />

                <Select
                  label="Food Category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  options={[
                    { value: "ALL", label: "All Categories" },
                    { value: "COOKED_MEALS", label: "Cooked Meals" },
                    { value: "BAKERY_PRODUCE", label: "Bakery & Produce" },
                    { value: "PACKAGED_STAPLES", label: "Packaged Staples" },
                    { value: "DAIRY_BEVERAGES", label: "Dairy & Beverages" },
                    { value: "OTHER", label: "Other Surplus" },
                  ]}
                />

                <Input
                  label="Minimum Quantity"
                  type="number"
                  min="1"
                  placeholder="e.g., 25"
                  value={minQuantity}
                  onChange={(e) => setMinQuantity(e.target.value)}
                />

                <Select
                  label="Urgency"
                  value={urgencyFilter}
                  onChange={(e) => setUrgencyFilter(e.target.value)}
                  options={[
                    { value: "ALL", label: "All Deadlines" },
                    { value: "URGENT", label: "Urgent (< 3h left)" },
                    { value: "TODAY", label: "Within 12 Hours" },
                    { value: "STANDARD", label: "Standard (> 3h left)" },
                  ]}
                />
              </div>

              <div className="form-grid-2" style={{ alignItems: "end" }}>
                <Input
                  label="Location / Neighborhood / City"
                  placeholder="e.g., Indiranagar, MG Road..."
                  value={locationFilter}
                  onChange={(e) => setLocationFilter(e.target.value)}
                />

                <div className="row-between">
                  <span className="text-sm text-secondary">
                    {isLoading
                      ? "Loading..."
                      : `Showing ${donations.length} open donation${
                          donations.length === 1 ? "" : "s"
                        }`}
                  </span>
                  {hasActiveFilters && (
                    <Button variant="ghost" size="sm" onClick={resetFilters}>
                      Reset Filters
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </Card>

          {isLoading ? (
            <Card style={{ padding: "2.5rem", textAlign: "center" }}>
              <p className="text-secondary">
                Fetching available surplus food donations...
              </p>
            </Card>
          ) : error ? (
            <Card
              className="stack-md"
              style={{ padding: "2.5rem", textAlign: "center" }}
            >
              <h2 style={{ fontSize: "1.3rem" }}>Unable to load donations</h2>
              <p className="text-sm text-secondary">{error}</p>
              <div style={{ display: "flex", justifyContent: "center" }}>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => loadDonations()}
                >
                  Retry
                </Button>
              </div>
            </Card>
          ) : donations.length > 0 ? (
            <div className="grid-3">
              {donations.map((donation) => (
                <DonationCard key={donation.id} donation={donation} />
              ))}
            </div>
          ) : (
            <Card
              className="stack-md"
              style={{ textAlign: "center", padding: "3rem 1.5rem" }}
            >
              <h2 style={{ fontSize: "1.35rem" }}>
                {hasActiveFilters
                  ? "No donations match your filters"
                  : "No active surplus donations available"}
              </h2>
              <p className="text-sm text-secondary">
                {hasActiveFilters
                  ? "Try clearing or broadening your filter selections."
                  : "Donors can log surplus batches from the Donor Dashboard."}
              </p>
              <div
                className="row-wrap"
                style={{ justifyContent: "center" }}
              >
                {hasActiveFilters && (
                  <Button variant="primary" size="sm" onClick={resetFilters}>
                    Reset All Filters
                  </Button>
                )}
                <Button variant="outline" size="sm" to="/dashboard/donor">
                  Go to Donor Dashboard
                </Button>
              </div>
            </Card>
          )}
        </div>
      </PageContainer>
    </PublicLayout>
  );
}
