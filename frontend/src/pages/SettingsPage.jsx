import { useState } from "react";
import { Badge, MockNotice } from "../components/ui/Badge.jsx";
import Button from "../components/ui/Button.jsx";
import { Card } from "../components/ui/Card.jsx";
import { Input, Switch } from "../components/ui/Input.jsx";
import { PageContainer, PageHeader } from "../components/ui/PageContainer.jsx";
import { useTheme } from "../context/ThemeContext.jsx";
import { MOCK_USER_PROFILE } from "../data/mockData.js";
import PublicLayout from "../layouts/PublicLayout.jsx";

export default function SettingsPage() {
  const { theme, toggleTheme } = useTheme();
  const [profile, setProfile] = useState({
    fullName: MOCK_USER_PROFILE.fullName,
    email: MOCK_USER_PROFILE.email,
    phone: MOCK_USER_PROFILE.phone,
    organization: MOCK_USER_PROFILE.organization,
    neighborhood: MOCK_USER_PROFILE.neighborhood,
  });
  const [prefs, setPrefs] = useState(MOCK_USER_PROFILE.preferences);
  const [errors, setErrors] = useState({});
  const [savedLocally, setSavedLocally] = useState(false);

  const handleProfileChange = (field, value) => {
    setProfile((prev) => ({ ...prev, [field]: value }));
    setSavedLocally(false);
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: "" }));
    }
  };

  const handleSave = (event) => {
    event.preventDefault();
    const nextErrors = {};
    if (!profile.fullName.trim()) nextErrors.fullName = "Full name is required.";
    if (!profile.email.trim() || !profile.email.includes("@")) {
      nextErrors.email = "Enter a valid email address.";
    }
    setErrors(nextErrors);
    setSavedLocally(Object.keys(nextErrors).length === 0);
  };

  return (
    <PublicLayout>
      <PageContainer size="md">
        <PageHeader
          eyebrow="Preferences"
          title="Profile & Settings"
          subtitle="Manage coordinator profile details, light/dark display theme, and rescue alert preferences."
          mockNotice="Theme selection persists in your browser via localStorage. Profile and notification edits are local UI previews until backend APIs are connected."
        />

        <div className="stack-lg">
          <Card className="stack-md">
            <div className="row-between">
              <div>
                <h2 style={{ fontSize: "1.25rem" }}>Display Theme</h2>
                <p className="text-sm text-secondary">
                  Switch between the Warm Ivory editorial theme and Deep Forest
                  dark theme.
                </p>
              </div>
              <Badge variant="mint">
                Active: {theme === "dark" ? "Dark" : "Light"}
              </Badge>
            </div>

            <Switch
              label="Enable Dark Theme"
              description="Applies high-contrast warm ivory typography over deep forest green surfaces."
              checked={theme === "dark"}
              onChange={toggleTheme}
            />
          </Card>

          <Card className="stack-md">
            <div className="row-between">
              <div>
                <h2 style={{ fontSize: "1.25rem" }}>Account Identity</h2>
                <p className="text-sm text-secondary">
                  Sample coordinator details for {MOCK_USER_PROFILE.role}.
                </p>
              </div>
              <Badge variant="neutral">Mock Profile</Badge>
            </div>

            <form onSubmit={handleSave} noValidate className="form-stack">
              {savedLocally && (
                <MockNotice
                  label="Updated Locally"
                  message="Profile changes validated in browser state only. Refreshing resets to mock defaults until backend persistence is wired."
                />
              )}

              <div className="form-grid-2">
                <Input
                  label="Full Name"
                  required
                  value={profile.fullName}
                  onChange={(e) => handleProfileChange("fullName", e.target.value)}
                  error={errors.fullName}
                />
                <Input
                  label="Email Address"
                  type="email"
                  required
                  value={profile.email}
                  onChange={(e) => handleProfileChange("email", e.target.value)}
                  error={errors.email}
                />
              </div>

              <div className="form-grid-2">
                <Input
                  label="Phone Number"
                  type="tel"
                  value={profile.phone}
                  onChange={(e) => handleProfileChange("phone", e.target.value)}
                />
                <Input
                  label="Primary Neighborhood / Zone"
                  value={profile.neighborhood}
                  onChange={(e) =>
                    handleProfileChange("neighborhood", e.target.value)
                  }
                />
              </div>

              <Input
                label="Organization / Kitchen"
                value={profile.organization}
                onChange={(e) =>
                  handleProfileChange("organization", e.target.value)
                }
              />

              <div className="row-between" style={{ paddingTop: "0.4rem" }}>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setProfile({
                      fullName: MOCK_USER_PROFILE.fullName,
                      email: MOCK_USER_PROFILE.email,
                      phone: MOCK_USER_PROFILE.phone,
                      organization: MOCK_USER_PROFILE.organization,
                      neighborhood: MOCK_USER_PROFILE.neighborhood,
                    });
                    setSavedLocally(false);
                    setErrors({});
                  }}
                >
                  Reset Mock Defaults
                </Button>
                <Button type="submit" variant="primary" size="md">
                  Save Local Preview
                </Button>
              </div>
            </form>
          </Card>

          <Card className="stack-md">
            <div className="row-between">
              <div>
                <h2 style={{ fontSize: "1.25rem" }}>Notification Preferences</h2>
                <p className="text-sm text-secondary">
                  Control how surplus match and expiry notifications will route.
                </p>
              </div>
              <Badge variant="neutral">Local State Only</Badge>
            </div>

            <div>
              <Switch
                label="Nearby Surplus Match Emails"
                description="Notify when an NGO claims or requests a listed donation batch."
                checked={prefs.emailMatches}
                onChange={(checked) =>
                  setPrefs((p) => ({ ...p, emailMatches: checked }))
                }
              />
              <Switch
                label="Urgent Expiry Window Alerts"
                description="Highlight batches with less than 2 hours remaining before cutoff."
                checked={prefs.urgentExpiryAlerts}
                onChange={(checked) =>
                  setPrefs((p) => ({ ...p, urgentExpiryAlerts: checked }))
                }
              />
              <Switch
                label="Volunteer Dispatch & Arrival Updates"
                description="Real-time pickup status transitions (Socket.IO planned)."
                checked={prefs.volunteerArrivalUpdates}
                onChange={(checked) =>
                  setPrefs((p) => ({ ...p, volunteerArrivalUpdates: checked }))
                }
              />
              <Switch
                label="Weekly Impact Digest"
                description="Summary of portions rescued and handoff timelines."
                checked={prefs.weeklyImpactDigest}
                onChange={(checked) =>
                  setPrefs((p) => ({ ...p, weeklyImpactDigest: checked }))
                }
              />
            </div>
          </Card>
        </div>
      </PageContainer>
    </PublicLayout>
  );
}
