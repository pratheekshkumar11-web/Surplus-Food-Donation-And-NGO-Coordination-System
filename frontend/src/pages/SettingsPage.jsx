import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Badge } from "../components/ui/Badge.jsx";
import Button from "../components/ui/Button.jsx";
import { Card } from "../components/ui/Card.jsx";
import { Checkbox, Input, Switch } from "../components/ui/Input.jsx";
import Modal from "../components/ui/Modal.jsx";
import { PageContainer, PageHeader } from "../components/ui/PageContainer.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useTheme } from "../context/ThemeContext.jsx";
import PublicLayout from "../layouts/PublicLayout.jsx";
import {
  fetchNotificationPreferences,
  updateNotificationPreferences,
} from "../services/api.js";
import { CATEGORY_LABELS } from "../utils/donationFormatters.js";

const DEFAULT_PREFS = {
  requestUpdates: true,
  deliveryUpdates: true,
  expiryAlerts: true,
  verificationUpdates: true,
  realtimeSocket: true,
};

const ALL_CATEGORIES = Object.keys(CATEGORY_LABELS);

function buildProfileFormState(user) {
  if (!user) {
    return {
      fullName: "",
      email: "",
      phone: "",
      organizationName: "",
      contactPerson: "",
      address: "",
      serviceArea: "",
      vehicleType: "",
      isAvailable: true,
      dailyMealCapacity: "",
      hasColdStorage: false,
      preferredCategories: [],
      currentFoodRequirement: "",
      requiredQuantity: "",
      latitude: "",
      longitude: "",
    };
  }

  const lat =
    user.donorProfile?.latitude ?? user.ngoProfile?.latitude ?? null;
  const lng =
    user.donorProfile?.longitude ?? user.ngoProfile?.longitude ?? null;

  return {
    fullName: user.fullName || "",
    email: user.email || "",
    phone: user.phone || "",
    organizationName:
      user.donorProfile?.organizationName ||
      user.ngoProfile?.organizationName ||
      "",
    contactPerson: user.ngoProfile?.contactPerson || "",
    address:
      user.donorProfile?.address ||
      user.ngoProfile?.address ||
      user.volunteerProfile?.address ||
      "",
    serviceArea:
      user.ngoProfile?.serviceArea ||
      user.volunteerProfile?.serviceArea ||
      "",
    vehicleType: user.volunteerProfile?.vehicleType || "",
    isAvailable: user.volunteerProfile?.isAvailable ?? true,
    dailyMealCapacity:
      user.ngoProfile?.dailyMealCapacity !== null &&
      user.ngoProfile?.dailyMealCapacity !== undefined
        ? String(user.ngoProfile.dailyMealCapacity)
        : "",
    hasColdStorage: user.ngoProfile?.hasColdStorage ?? false,
    preferredCategories: user.ngoProfile?.preferredCategories || [],
    currentFoodRequirement: user.ngoProfile?.currentFoodRequirement || "",
    requiredQuantity:
      user.ngoProfile?.requiredQuantity !== null &&
      user.ngoProfile?.requiredQuantity !== undefined
        ? String(user.ngoProfile.requiredQuantity)
        : "",
    latitude: lat !== null ? String(lat) : "",
    longitude: lng !== null ? String(lng) : "",
  };
}

export default function SettingsPage() {
  const { theme, toggleTheme } = useTheme();
  const {
    user,
    isAuthenticated,
    isLoading,
    updateProfile,
    deactivateAccount,
  } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState(() => buildProfileFormState(user));
  const [prefs, setPrefs] = useState(
    () => user?.notificationPreferences || DEFAULT_PREFS
  );
  const [prefsNotice, setPrefsNotice] = useState("");
  const [prefsError, setPrefsError] = useState("");
  const [prefsBusy, setPrefsBusy] = useState(false);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [deactivateModalOpen, setDeactivateModalOpen] = useState(false);
  const [isDeactivating, setIsDeactivating] = useState(false);

  useEffect(() => {
    setForm(buildProfileFormState(user));
    setSaveSuccess(false);
    setServerError("");
    if (user?.notificationPreferences) {
      setPrefs(user.notificationPreferences);
    }
  }, [user]);

  useEffect(() => {
    if (!isAuthenticated) return undefined;
    const controller = new AbortController();
    fetchNotificationPreferences(controller.signal)
      .then((res) => {
        if (res?.data?.preferences) {
          setPrefs(res.data.preferences);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [isAuthenticated]);

  const handleTogglePref = async (key, checked) => {
    if (!isAuthenticated) return;
    const nextPrefs = { ...prefs, [key]: checked };
    setPrefs(nextPrefs);
    setPrefsBusy(true);
    setPrefsError("");
    setPrefsNotice("");
    try {
      const res = await updateNotificationPreferences({ [key]: checked });
      setPrefs(res?.data?.preferences || nextPrefs);
      setPrefsNotice("Notification preference saved to PostgreSQL.");
    } catch (err) {
      setPrefs(prefs);
      setPrefsError(err.message || "Unable to save notification preference.");
    } finally {
      setPrefsBusy(false);
    }
  };

  const handleFieldChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setSaveSuccess(false);
    setServerError("");
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: "" }));
    }
  };

  const toggleCategory = (cat) => {
    setForm((prev) => {
      const exists = prev.preferredCategories.includes(cat);
      return {
        ...prev,
        preferredCategories: exists
          ? prev.preferredCategories.filter((c) => c !== cat)
          : [...prev.preferredCategories, cat],
      };
    });
    setSaveSuccess(false);
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (!isAuthenticated || !user) return;

    const nextErrors = {};
    if (!form.fullName.trim() || form.fullName.trim().length < 2) {
      nextErrors.fullName = "Full name must be at least 2 characters.";
    }
    if (form.phone.trim() && form.phone.trim().length < 7) {
      nextErrors.phone = "Phone number must be at least 7 characters.";
    }
    if (
      (user.role === "DONOR" || user.role === "NGO") &&
      form.organizationName.trim().length < 2
    ) {
      nextErrors.organizationName =
        "Organization name must be at least 2 characters.";
    }
    if (
      (user.role === "DONOR" || user.role === "NGO") &&
      form.address.trim().length < 4
    ) {
      nextErrors.address = "Address must be at least 4 characters.";
    }
    if (user.role === "NGO" && form.contactPerson.trim().length < 2) {
      nextErrors.contactPerson = "Contact person must be at least 2 characters.";
    }
    if (
      (user.role === "NGO" || user.role === "VOLUNTEER") &&
      form.serviceArea.trim().length < 2
    ) {
      nextErrors.serviceArea = "Service area must be at least 2 characters.";
    }
    const hasLat = form.latitude.trim() !== "";
    const hasLng = form.longitude.trim() !== "";
    if (hasLat !== hasLng) {
      nextErrors[hasLat ? "longitude" : "latitude"] =
        "Provide both latitude and longitude together.";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const payload = {
      fullName: form.fullName.trim(),
      ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
    };

    if (user.role === "DONOR") {
      payload.donorProfile = {
        organizationName: form.organizationName.trim(),
        address: form.address.trim(),
        latitude: hasLat ? Number(form.latitude) : null,
        longitude: hasLng ? Number(form.longitude) : null,
      };
    } else if (user.role === "NGO") {
      payload.ngoProfile = {
        organizationName: form.organizationName.trim(),
        contactPerson: form.contactPerson.trim(),
        address: form.address.trim(),
        serviceArea: form.serviceArea.trim(),
        dailyMealCapacity: form.dailyMealCapacity.trim()
          ? Number(form.dailyMealCapacity)
          : null,
        hasColdStorage: form.hasColdStorage,
        preferredCategories: form.preferredCategories,
        currentFoodRequirement: form.currentFoodRequirement.trim() || null,
        requiredQuantity: form.requiredQuantity.trim()
          ? Number(form.requiredQuantity)
          : null,
        latitude: hasLat ? Number(form.latitude) : null,
        longitude: hasLng ? Number(form.longitude) : null,
      };
    } else if (user.role === "VOLUNTEER") {
      payload.volunteerProfile = {
        address: form.address.trim(),
        serviceArea: form.serviceArea.trim(),
        vehicleType: form.vehicleType.trim(),
        isAvailable: form.isAvailable,
      };
    }

    setIsSaving(true);
    setServerError("");
    try {
      await updateProfile(payload);
      setSaveSuccess(true);
    } catch (err) {
      if (Array.isArray(err.details) && err.details.length > 0) {
        const mapped = {};
        for (const issue of err.details) {
          const leaf = String(issue.field || "").split(".").pop();
          if (leaf && !mapped[leaf]) {
            mapped[leaf] = issue.message;
          }
        }
        setErrors((prev) => ({ ...prev, ...mapped }));
      }
      setServerError(err.message || "Failed to update profile.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDeactivate = async () => {
    setIsDeactivating(true);
    try {
      await deactivateAccount();
      setDeactivateModalOpen(false);
      navigate("/login");
    } catch (err) {
      setServerError(err.message || "Unable to deactivate account.");
      setDeactivateModalOpen(false);
    } finally {
      setIsDeactivating(false);
    }
  };

  return (
    <PublicLayout>
      <PageContainer size="md">
        <PageHeader
          eyebrow="Preferences"
          title="Profile & Settings"
          subtitle="Manage light/dark display theme, authenticated profile details, NGO food requirements, and account status."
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
                <h2 style={{ fontSize: "1.25rem" }}>Account Profile</h2>
                <p className="text-sm text-secondary">
                  {isAuthenticated && user
                    ? `Signed in as ${user.email} (${user.role})`
                    : "Sign in to retrieve and update your persisted PostgreSQL profile."}
                </p>
              </div>
              {isAuthenticated && user ? (
                <Badge variant="mint">{user.accountStatus}</Badge>
              ) : (
                <Badge variant="neutral">Not Signed In</Badge>
              )}
            </div>

            {isLoading ? (
              <p className="text-sm text-muted">Checking active session...</p>
            ) : !isAuthenticated || !user ? (
              <div className="alert-banner">
                <strong className="text-sm">Authentication Required</strong>
                <p className="text-sm text-secondary">
                  Sign in or register an account to load and update your live
                  profile via <code>GET /api/v1/users/me</code> and{" "}
                  <code>PATCH /api/v1/users/me</code>.
                </p>
                <div className="row-wrap" style={{ marginTop: "0.4rem" }}>
                  <Button variant="primary" size="sm" to="/login">
                    Sign In
                  </Button>
                  <Button variant="outline" size="sm" to="/signup">
                    Create Account
                  </Button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSave} noValidate className="form-stack">
                {serverError && (
                  <div
                    className="alert-banner alert-banner--terracotta"
                    role="alert"
                  >
                    <strong className="text-sm">Update Failed</strong>
                    <p className="text-sm text-secondary">{serverError}</p>
                  </div>
                )}

                {saveSuccess && (
                  <div className="alert-banner" role="status">
                    <strong className="text-sm">Profile Saved</strong>
                    <p className="text-sm text-secondary">
                      Profile updates saved to PostgreSQL and matching
                      recommendations recalculated.
                    </p>
                  </div>
                )}

                <div className="form-grid-2">
                  <Input
                    label="Full Name"
                    required
                    value={form.fullName}
                    onChange={(e) =>
                      handleFieldChange("fullName", e.target.value)
                    }
                    error={errors.fullName}
                  />
                  <Input
                    label="Email Address"
                    type="email"
                    value={form.email}
                    disabled
                    hint="Email address is your unique account identifier"
                  />
                </div>

                <div className="form-grid-2">
                  <Input
                    label="Phone Number"
                    type="tel"
                    value={form.phone}
                    onChange={(e) => handleFieldChange("phone", e.target.value)}
                    error={errors.phone}
                  />
                  {(user.role === "DONOR" || user.role === "NGO") && (
                    <Input
                      label="Organization Name"
                      required
                      value={form.organizationName}
                      onChange={(e) =>
                        handleFieldChange("organizationName", e.target.value)
                      }
                      error={errors.organizationName}
                    />
                  )}
                  {user.role === "VOLUNTEER" && (
                    <Input
                      label="Transport Mode"
                      value={form.vehicleType}
                      onChange={(e) =>
                        handleFieldChange("vehicleType", e.target.value)
                      }
                      error={errors.vehicleType}
                    />
                  )}
                </div>

                {user.role === "DONOR" && user.donorProfile && (
                  <div className="alert-banner">
                    <div className="row-between">
                      <strong className="text-sm">Donor Verification Status</strong>
                      <Badge
                        variant={
                          user.donorProfile.verificationStatus === "VERIFIED"
                            ? "mint"
                            : user.donorProfile.verificationStatus === "REJECTED"
                              ? "terracotta"
                              : "sage"
                        }
                      >
                        {user.donorProfile.verificationStatus || "PENDING"}
                      </Badge>
                    </div>
                    <p className="text-xs text-secondary">
                      {user.donorProfile.verificationNotes
                        ? `Admin note: ${user.donorProfile.verificationNotes}`
                        : "Verification status is managed exclusively by platform administrators."}
                    </p>
                  </div>
                )}

                {user.role === "NGO" && (
                  <>
                    <div className="alert-banner">
                      <div className="row-between">
                        <strong className="text-sm">NGO Verification Status</strong>
                        <Badge
                          variant={
                            user.ngoProfile?.verificationStatus === "VERIFIED"
                              ? "mint"
                              : user.ngoProfile?.verificationStatus === "REJECTED"
                                ? "terracotta"
                                : "sage"
                          }
                        >
                          {user.ngoProfile?.verificationStatus || "PENDING"}
                        </Badge>
                      </div>
                      <p className="text-xs text-secondary">
                        {user.ngoProfile?.verificationNotes
                          ? `Admin note: ${user.ngoProfile.verificationNotes}`
                          : "Only platform administrators can approve or update NGO verification status."}
                      </p>
                    </div>

                    <div className="form-grid-2">
                      <Input
                        label="Contact Person"
                        required
                        value={form.contactPerson}
                        onChange={(e) =>
                          handleFieldChange("contactPerson", e.target.value)
                        }
                        error={errors.contactPerson}
                      />
                      <Input
                        label="Service Area"
                        required
                        value={form.serviceArea}
                        onChange={(e) =>
                          handleFieldChange("serviceArea", e.target.value)
                        }
                        error={errors.serviceArea}
                      />
                    </div>

                    <div className="form-grid-2">
                      <Input
                        label="Daily Meal Capacity"
                        type="number"
                        min="1"
                        placeholder="e.g., 150"
                        value={form.dailyMealCapacity}
                        onChange={(e) =>
                          handleFieldChange("dailyMealCapacity", e.target.value)
                        }
                        error={errors.dailyMealCapacity}
                      />
                      <Input
                        label="Current Required Quantity"
                        type="number"
                        min="1"
                        placeholder="e.g., 50"
                        value={form.requiredQuantity}
                        onChange={(e) =>
                          handleFieldChange("requiredQuantity", e.target.value)
                        }
                        error={errors.requiredQuantity}
                      />
                    </div>

                    <Input
                      label="Current Food Requirement Note"
                      placeholder="e.g., Cooked rice/curry meals or fresh vegetables for dinner"
                      value={form.currentFoodRequirement}
                      onChange={(e) =>
                        handleFieldChange(
                          "currentFoodRequirement",
                          e.target.value
                        )
                      }
                    />

                    <fieldset
                      style={{
                        border: "1px solid var(--border-subtle)",
                        borderRadius: "var(--radius-md)",
                        padding: "0.85rem",
                      }}
                    >
                      <legend className="field__label" style={{ padding: "0 0.35rem" }}>
                        Requested Food Categories (Used for Match Scoring)
                      </legend>
                      <div className="grid-2" style={{ gap: "0.45rem" }}>
                        {ALL_CATEGORIES.map((cat) => (
                          <Checkbox
                            key={cat}
                            label={CATEGORY_LABELS[cat]}
                            checked={form.preferredCategories.includes(cat)}
                            onChange={() => toggleCategory(cat)}
                          />
                        ))}
                      </div>
                    </fieldset>

                    <Checkbox
                      label="Facility has cold storage (refrigerated / frozen)"
                      checked={form.hasColdStorage}
                      onChange={(e) =>
                        handleFieldChange("hasColdStorage", e.target.checked)
                      }
                    />
                  </>
                )}

                {user.role === "VOLUNTEER" && (
                  <>
                    <Input
                      label="Service Area"
                      required
                      value={form.serviceArea}
                      onChange={(e) =>
                        handleFieldChange("serviceArea", e.target.value)
                      }
                      error={errors.serviceArea}
                    />
                    <Checkbox
                      label="Available for volunteer pickup runs"
                      checked={form.isAvailable}
                      onChange={(e) =>
                        handleFieldChange("isAvailable", e.target.checked)
                      }
                    />
                  </>
                )}

                {user.role !== "ADMIN" && (
                  <Input
                    label="Address"
                    required={user.role === "DONOR" || user.role === "NGO"}
                    value={form.address}
                    onChange={(e) =>
                      handleFieldChange("address", e.target.value)
                    }
                    error={errors.address}
                  />
                )}

                {(user.role === "DONOR" || user.role === "NGO") && (
                  <div className="form-grid-2">
                    <Input
                      label="Latitude (Optional, for distance scoring)"
                      type="number"
                      step="any"
                      value={form.latitude}
                      onChange={(e) =>
                        handleFieldChange("latitude", e.target.value)
                      }
                      error={errors.latitude}
                    />
                    <Input
                      label="Longitude (Optional, for distance scoring)"
                      type="number"
                      step="any"
                      value={form.longitude}
                      onChange={(e) =>
                        handleFieldChange("longitude", e.target.value)
                      }
                      error={errors.longitude}
                    />
                  </div>
                )}

                <div className="row-between" style={{ paddingTop: "0.5rem" }}>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setDeactivateModalOpen(true)}
                  >
                    Deactivate Account
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    disabled={isSaving}
                  >
                    {isSaving ? "Saving..." : "Save Profile Changes"}
                  </Button>
                </div>
              </form>
            )}
          </Card>

          <Card id="notifications" className="stack-md">
            <div className="row-between">
              <div>
                <h2 style={{ fontSize: "1.25rem" }}>Notification Preferences</h2>
                <p className="text-sm text-secondary">
                  Control which persistent alerts and real-time Socket.IO pushes
                  you receive.
                </p>
              </div>
              <Badge variant={isAuthenticated ? "mint" : "neutral"}>
                {isAuthenticated ? "Synced with PostgreSQL" : "Sign In Required"}
              </Badge>
            </div>

            {prefsError && (
              <div className="alert-banner alert-banner--terracotta" role="alert">
                <p className="text-xs text-secondary">{prefsError}</p>
              </div>
            )}
            {prefsNotice && (
              <div className="alert-banner" role="status">
                <p className="text-xs text-secondary">{prefsNotice}</p>
              </div>
            )}

            {!isAuthenticated ? (
              <p className="text-sm text-secondary">
                Sign in to customize your notification preferences.
              </p>
            ) : (
              <div>
                <Switch
                  label="Donation Request &amp; Decision Alerts"
                  description="Notify when NGOs submit requests or donors accept/reject requests."
                  checked={Boolean(prefs.requestUpdates)}
                  disabled={prefsBusy}
                  onChange={(checked) => handleTogglePref("requestUpdates", checked)}
                />
                <Switch
                  label="Volunteer &amp; Delivery Milestone Updates"
                  description="Notify when volunteers are assigned, confirm pickup QR, start transit, or confirm delivery."
                  checked={Boolean(prefs.deliveryUpdates)}
                  disabled={prefsBusy}
                  onChange={(checked) => handleTogglePref("deliveryUpdates", checked)}
                />
                <Switch
                  label="Approaching Expiry Alerts"
                  description="Warn ahead of safe-consumption cutoff windows."
                  checked={Boolean(prefs.expiryAlerts)}
                  disabled={prefsBusy}
                  onChange={(checked) => handleTogglePref("expiryAlerts", checked)}
                />
                <Switch
                  label="Account Verification Updates"
                  description="Notify when administrators approve or reject your verification dossier."
                  checked={Boolean(prefs.verificationUpdates)}
                  disabled={prefsBusy}
                  onChange={(checked) => handleTogglePref("verificationUpdates", checked)}
                />
                <Switch
                  label="Real-Time Socket.IO Push Delivery"
                  description="Push live alerts immediately to open dashboard sessions."
                  checked={Boolean(prefs.realtimeSocket)}
                  disabled={prefsBusy}
                  onChange={(checked) => handleTogglePref("realtimeSocket", checked)}
                />
              </div>
            )}
          </Card>
        </div>

        <Modal
          isOpen={deactivateModalOpen}
          onClose={() => setDeactivateModalOpen(false)}
          title="Deactivate Account"
          subtitle="Deactivating sets accountStatus to INACTIVE and logs out your current session."
          footer={
            <>
              <Button
                variant="outline"
                onClick={() => setDeactivateModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                variant="terracotta"
                disabled={isDeactivating}
                onClick={handleConfirmDeactivate}
              >
                {isDeactivating ? "Deactivating..." : "Confirm Deactivation"}
              </Button>
            </>
          }
        >
          <p className="text-sm text-secondary">
            Once deactivated, sign-in and protected endpoints will return{" "}
            <code>403 ACCOUNT_INACTIVE</code> until an administrator reactivates
            the account.
          </p>
        </Modal>
      </PageContainer>
    </PublicLayout>
  );
}
