import { useMemo, useState } from "react";
import DonationCard from "../components/donations/DonationCard.jsx";
import Button from "../components/ui/Button.jsx";
import { Card } from "../components/ui/Card.jsx";
import { Input, Select } from "../components/ui/Input.jsx";
import { PageContainer, PageHeader } from "../components/ui/PageContainer.jsx";
import { MOCK_DONATIONS } from "../data/mockData.js";
import PublicLayout from "../layouts/PublicLayout.jsx";

export default function DonationListingPage() {
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const filteredDonations = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return MOCK_DONATIONS.filter((item) => {
      const matchesSearch =
        !query ||
        item.title.toLowerCase().includes(query) ||
        item.donorName.toLowerCase().includes(query) ||
        item.neighborhood.toLowerCase().includes(query);

      const matchesCategory =
        categoryFilter === "all" || item.category === categoryFilter;

      const matchesStatus =
        statusFilter === "all" || item.status === statusFilter;

      return matchesSearch && matchesCategory && matchesStatus;
    });
  }, [searchQuery, categoryFilter, statusFilter]);

  const resetFilters = () => {
    setSearchQuery("");
    setCategoryFilter("all");
    setStatusFilter("all");
  };

  return (
    <PublicLayout>
      <PageContainer size="lg">
        <PageHeader
          eyebrow="Surplus Board"
          title="Available Surplus Food Donations"
          subtitle="Browse active food batches, inspect safe storage requirements, and open individual records for pickup instructions."
          mockNotice="Filter and search run client-side on static sample records. Live database synchronization is pending."
          actions={
            <Button variant="outline" size="sm" to="/dashboard/ngo">
              NGO Dashboard
            </Button>
          }
        />

        <div className="stack-lg">
          <Card>
            <div className="form-stack">
              <div className="grid-3" style={{ gap: "1rem" }}>
                <Input
                  label="Search food, donor, or neighborhood"
                  placeholder="e.g., sourdough, Indiranagar, millet..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />

                <Select
                  label="Food Category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  options={[
                    { value: "all", label: "All Categories" },
                    { value: "Cooked Meals", label: "Cooked Meals" },
                    { value: "Bakery & Produce", label: "Bakery & Produce" },
                    { value: "Packaged Staples", label: "Packaged Staples" },
                  ]}
                />

                <Select
                  label="Pickup Status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  options={[
                    { value: "all", label: "All Statuses" },
                    { value: "available", label: "Available" },
                    { value: "urgent", label: "Expiring Soon" },
                    { value: "claimed", label: "Claimed by NGO" },
                  ]}
                />
              </div>

              <div className="row-between">
                <span className="text-sm text-secondary">
                  Showing <strong>{filteredDonations.length}</strong> of{" "}
                  {MOCK_DONATIONS.length} sample donations
                </span>
                {(searchQuery ||
                  categoryFilter !== "all" ||
                  statusFilter !== "all") && (
                  <Button variant="ghost" size="sm" onClick={resetFilters}>
                    Reset Filters
                  </Button>
                )}
              </div>
            </div>
          </Card>

          {filteredDonations.length > 0 ? (
            <div className="grid-3">
              {filteredDonations.map((donation) => (
                <DonationCard key={donation.id} donation={donation} />
              ))}
            </div>
          ) : (
            <Card className="stack-md" style={{ textAlign: "center", padding: "3rem 1.5rem" }}>
              <h2 style={{ fontSize: "1.35rem" }}>No matching sample donations</h2>
              <p className="text-sm text-secondary">
                Try clearing or broadening your search term and filter selections.
              </p>
              <div style={{ display: "flex", justifyContent: "center" }}>
                <Button variant="primary" size="sm" onClick={resetFilters}>
                  Reset All Filters
                </Button>
              </div>
            </Card>
          )}
        </div>
      </PageContainer>
    </PublicLayout>
  );
}
