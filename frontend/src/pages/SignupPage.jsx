import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Badge } from "../components/ui/Badge.jsx";
import Button from "../components/ui/Button.jsx";
import { Card } from "../components/ui/Card.jsx";
import { EyeIcon, EyeOffIcon } from "../components/ui/Icons.jsx";
import { Checkbox, Input, Select } from "../components/ui/Input.jsx";
import { PageContainer, PageHeader } from "../components/ui/PageContainer.jsx";
import { getDashboardPathForRole, useAuth } from "../context/AuthContext.jsx";
import PublicLayout from "../layouts/PublicLayout.jsx";

const ROLE_OPTIONS = [
  {
    value: "DONOR",
    title: "Food Donor",
    description: "Kitchen, restaurant, hostel, or business listing surplus food.",
  },
  {
    value: "NGO",
    title: "NGO / Shelter",
    description: "Verified nonprofit claiming surplus meals for distribution.",
  },
  {
    value: "VOLUNTEER",
    title: "Volunteer",
    description: "Community courier assisting with pickup and drop-off runs.",
  },
];

export default function SignupPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [role, setRole] = useState("DONOR");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [serverError, setServerError] = useState("");
  const [form, setForm] = useState({
    fullName: "",
    contactPerson: "",
    email: "",
    phone: "",
    organizationName: "",
    address: "",
    serviceArea: "",
    latitude: "",
    longitude: "",
    registrationNumber: "",
    dailyMealCapacity: "",
    hasColdStorage: false,
    vehicleType: "Hatchback / Sedan",
    isAvailable: true,
    password: "",
    confirmPassword: "",
    acceptedGuidelines: false,
  });
  const [errors, setErrors] = useState({});

  const updateField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    setServerError("");
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: "" }));
    }
  };

  const validate = () => {
    const nextErrors = {};

    if (!form.email.trim() || !form.email.includes("@")) {
      nextErrors.email = "Enter a valid email address.";
    }
    if (!form.phone.trim() || form.phone.trim().length < 7) {
      nextErrors.phone = "Enter a valid phone number (min 7 characters).";
    }

    if (role === "DONOR") {
      if (!form.fullName.trim() || form.fullName.trim().length < 2) {
        nextErrors.fullName = "Your name is required.";
      }
      if (
        !form.organizationName.trim() ||
        form.organizationName.trim().length < 2
      ) {
        nextErrors.organizationName =
          "Organization or business name is required.";
      }
      if (!form.address.trim() || form.address.trim().length < 4) {
        nextErrors.address = "Pickup address is required.";
      }
      const hasLat = form.latitude.trim() !== "";
      const hasLng = form.longitude.trim() !== "";
      if (hasLat !== hasLng) {
        nextErrors[hasLat ? "longitude" : "latitude"] =
          "Provide both latitude and longitude together.";
      }
    }

    if (role === "NGO") {
      if (
        !form.organizationName.trim() ||
        form.organizationName.trim().length < 2
      ) {
        nextErrors.organizationName = "Organization name is required.";
      }
      if (!form.contactPerson.trim() || form.contactPerson.trim().length < 2) {
        nextErrors.contactPerson = "Contact person name is required.";
      }
      if (!form.address.trim() || form.address.trim().length < 4) {
        nextErrors.address = "Organization address is required.";
      }
      if (!form.serviceArea.trim() || form.serviceArea.trim().length < 2) {
        nextErrors.serviceArea = "Service area is required.";
      }
    }

    if (role === "VOLUNTEER") {
      if (!form.fullName.trim() || form.fullName.trim().length < 2) {
        nextErrors.fullName = "Full name is required.";
      }
      if (!form.address.trim() && !form.serviceArea.trim()) {
        nextErrors.serviceArea =
          "Provide either a street address or a service area.";
      }
    }

    if (form.password.length < 8) {
      nextErrors.password = "Password must be at least 8 characters.";
    }
    if (form.confirmPassword !== form.password) {
      nextErrors.confirmPassword = "Passwords do not match.";
    }
    if (!form.acceptedGuidelines) {
      nextErrors.acceptedGuidelines =
        "Please confirm adherence to food handling safety guidelines.";
    }

    return nextErrors;
  };

  const buildPayload = () => {
    const base = {
      role,
      email: form.email.trim(),
      phone: form.phone.trim(),
      password: form.password,
    };

    if (role === "DONOR") {
      return {
        ...base,
        fullName: form.fullName.trim(),
        organizationName: form.organizationName.trim(),
        address: form.address.trim(),
        ...(form.latitude.trim() !== ""
          ? { latitude: Number(form.latitude) }
          : {}),
        ...(form.longitude.trim() !== ""
          ? { longitude: Number(form.longitude) }
          : {}),
      };
    }

    if (role === "NGO") {
      return {
        ...base,
        organizationName: form.organizationName.trim(),
        contactPerson: form.contactPerson.trim(),
        address: form.address.trim(),
        serviceArea: form.serviceArea.trim(),
        hasColdStorage: form.hasColdStorage,
        ...(form.registrationNumber.trim()
          ? { registrationNumber: form.registrationNumber.trim() }
          : {}),
        ...(form.dailyMealCapacity.trim()
          ? { dailyMealCapacity: Number(form.dailyMealCapacity) }
          : {}),
      };
    }

    return {
      ...base,
      fullName: form.fullName.trim(),
      ...(form.address.trim() ? { address: form.address.trim() } : {}),
      ...(form.serviceArea.trim()
        ? { serviceArea: form.serviceArea.trim() }
        : {}),
      vehicleType: form.vehicleType,
      isAvailable: form.isAvailable,
    };
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = validate();
    setErrors(nextErrors);
    setServerError("");

    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setIsSubmitting(true);
    try {
      const user = await register(buildPayload());
      navigate(getDashboardPathForRole(user?.role));
    } catch (err) {
      if (Array.isArray(err.details) && err.details.length > 0) {
        const mapped = {};
        for (const issue of err.details) {
          if (issue.field && !mapped[issue.field]) {
            mapped[issue.field] = issue.message;
          }
        }
        setErrors((prev) => ({ ...prev, ...mapped }));
      }
      setServerError(err.message || "Unable to complete registration.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <PublicLayout>
      <PageContainer size="md">
        <PageHeader
          eyebrow="Onboarding"
          title="Create a Coordination Account"
          subtitle="Register as a food donor, verified NGO, or volunteer courier. Role-specific registration connects directly to the authentication API."
        />

        <div className="grid-asymmetric">
          <Card>
            <form onSubmit={handleSubmit} noValidate className="form-stack">
              {serverError && (
                <div
                  className="alert-banner alert-banner--terracotta"
                  role="alert"
                >
                  <strong className="text-sm">Registration Error</strong>
                  <p className="text-sm text-secondary">{serverError}</p>
                </div>
              )}

              <fieldset style={{ border: "none" }}>
                <legend className="field__label" style={{ marginBottom: "0.5rem" }}>
                  Select Account Role
                </legend>
                <div className="role-picker" role="radiogroup" aria-label="Account role">
                  {ROLE_OPTIONS.map((option) => {
                    const selected = role === option.value;
                    return (
                      <label
                        key={option.value}
                        className={`role-option ${
                          selected ? "role-option--selected" : ""
                        }`.trim()}
                      >
                        <div className="row-between">
                          <strong className="text-sm">{option.title}</strong>
                          <input
                            type="radio"
                            name="accountRole"
                            value={option.value}
                            checked={selected}
                            onChange={() => {
                              setRole(option.value);
                              setErrors({});
                              setServerError("");
                            }}
                          />
                        </div>
                        <span className="text-xs text-secondary">
                          {option.description}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              {role === "NGO" ? (
                <div className="form-grid-2">
                  <Input
                    label="Organization Name"
                    required
                    placeholder="e.g., Hope Kitchen Shelter"
                    value={form.organizationName}
                    onChange={(e) =>
                      updateField("organizationName", e.target.value)
                    }
                    error={errors.organizationName}
                  />
                  <Input
                    label="Contact Person"
                    required
                    placeholder="e.g., Farah Siddiqui"
                    value={form.contactPerson}
                    onChange={(e) =>
                      updateField("contactPerson", e.target.value)
                    }
                    error={errors.contactPerson}
                  />
                </div>
              ) : (
                <div className="form-grid-2">
                  <Input
                    label="Full Name"
                    required
                    placeholder="e.g., Ananya Rao"
                    value={form.fullName}
                    onChange={(e) => updateField("fullName", e.target.value)}
                    error={errors.fullName}
                  />
                  <Input
                    label="Phone Number"
                    type="tel"
                    required
                    placeholder="e.g., +91 98450 00000"
                    value={form.phone}
                    onChange={(e) => updateField("phone", e.target.value)}
                    error={errors.phone}
                  />
                </div>
              )}

              {role === "NGO" && (
                <div className="form-grid-2">
                  <Input
                    label="Email Address"
                    type="email"
                    required
                    placeholder="coordinator@ngo.org"
                    value={form.email}
                    onChange={(e) => updateField("email", e.target.value)}
                    error={errors.email}
                  />
                  <Input
                    label="Phone Number"
                    type="tel"
                    required
                    placeholder="e.g., +91 98450 00000"
                    value={form.phone}
                    onChange={(e) => updateField("phone", e.target.value)}
                    error={errors.phone}
                  />
                </div>
              )}

              {role !== "NGO" && (
                <Input
                  label="Email Address"
                  type="email"
                  required
                  placeholder="coordinator@organization.org"
                  value={form.email}
                  onChange={(e) => updateField("email", e.target.value)}
                  error={errors.email}
                />
              )}

              {role === "DONOR" && (
                <>
                  <Input
                    label="Organization or Business Name"
                    required
                    placeholder="e.g., Greenleaf University Dining Hall"
                    value={form.organizationName}
                    onChange={(e) =>
                      updateField("organizationName", e.target.value)
                    }
                    error={errors.organizationName}
                  />
                  <Input
                    label="Pickup Address"
                    required
                    placeholder="e.g., 12th Main Road, Indiranagar East"
                    value={form.address}
                    onChange={(e) => updateField("address", e.target.value)}
                    error={errors.address}
                  />
                  <div className="form-grid-2">
                    <Input
                      label="Latitude (Optional)"
                      type="number"
                      step="any"
                      placeholder="e.g., 12.9784"
                      value={form.latitude}
                      onChange={(e) => updateField("latitude", e.target.value)}
                      error={errors.latitude}
                    />
                    <Input
                      label="Longitude (Optional)"
                      type="number"
                      step="any"
                      placeholder="e.g., 77.6408"
                      value={form.longitude}
                      onChange={(e) => updateField("longitude", e.target.value)}
                      error={errors.longitude}
                    />
                  </div>
                </>
              )}

              {role === "NGO" && (
                <>
                  <Input
                    label="Organization Address"
                    required
                    placeholder="e.g., 100ft Road, Indiranagar"
                    value={form.address}
                    onChange={(e) => updateField("address", e.target.value)}
                    error={errors.address}
                  />
                  <div className="form-grid-2">
                    <Input
                      label="Service Area"
                      required
                      placeholder="e.g., East Bengaluru / Indiranagar"
                      value={form.serviceArea}
                      onChange={(e) =>
                        updateField("serviceArea", e.target.value)
                      }
                      error={errors.serviceArea}
                    />
                    <Input
                      label="Registration Number (Optional)"
                      placeholder="e.g., NGO-BLR-2021-449"
                      value={form.registrationNumber}
                      onChange={(e) =>
                        updateField("registrationNumber", e.target.value)
                      }
                      error={errors.registrationNumber}
                    />
                  </div>
                  <div className="form-grid-2">
                    <Input
                      label="Daily Meal Capacity (Optional)"
                      type="number"
                      min="1"
                      placeholder="e.g., 200"
                      value={form.dailyMealCapacity}
                      onChange={(e) =>
                        updateField("dailyMealCapacity", e.target.value)
                      }
                      error={errors.dailyMealCapacity}
                    />
                    <div style={{ display: "flex", alignItems: "center", paddingTop: "1.3rem" }}>
                      <Checkbox
                        label="Facility has cold storage"
                        checked={form.hasColdStorage}
                        onChange={(e) =>
                          updateField("hasColdStorage", e.target.checked)
                        }
                      />
                    </div>
                  </div>
                </>
              )}

              {role === "VOLUNTEER" && (
                <>
                  <div className="form-grid-2">
                    <Input
                      label="Service Area"
                      placeholder="e.g., Indiranagar & Domlur"
                      hint="Provide service area or address below"
                      value={form.serviceArea}
                      onChange={(e) =>
                        updateField("serviceArea", e.target.value)
                      }
                      error={errors.serviceArea}
                    />
                    <Input
                      label="Address (Optional if Service Area set)"
                      placeholder="e.g., 4th Cross, Domlur"
                      value={form.address}
                      onChange={(e) => updateField("address", e.target.value)}
                      error={errors.address}
                    />
                  </div>
                  <div className="form-grid-2">
                    <Select
                      label="Primary Transport Mode"
                      value={form.vehicleType}
                      onChange={(e) =>
                        updateField("vehicleType", e.target.value)
                      }
                      options={[
                        {
                          value: "Cargo Bicycle / Two-Wheeler",
                          label: "Cargo Bicycle / Two-Wheeler",
                        },
                        {
                          value: "Hatchback / Sedan",
                          label: "Hatchback / Sedan",
                        },
                        {
                          value: "Insulated Van / Mini-Truck",
                          label: "Insulated Van / Mini-Truck",
                        },
                      ]}
                    />
                    <div style={{ display: "flex", alignItems: "center", paddingTop: "1.3rem" }}>
                      <Checkbox
                        label="Currently available for pickup runs"
                        checked={form.isAvailable}
                        onChange={(e) =>
                          updateField("isAvailable", e.target.checked)
                        }
                      />
                    </div>
                  </div>
                </>
              )}

              <div className="form-grid-2">
                <Input
                  label="Password"
                  type={showPassword ? "text" : "password"}
                  required
                  hint="Minimum 8 characters"
                  value={form.password}
                  onChange={(e) => updateField("password", e.target.value)}
                  error={errors.password}
                  endAdornment={
                    <button
                      type="button"
                      className="field__adornment"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      onClick={() => setShowPassword((prev) => !prev)}
                    >
                      {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                    </button>
                  }
                />
                <Input
                  label="Confirm Password"
                  type={showPassword ? "text" : "password"}
                  required
                  value={form.confirmPassword}
                  onChange={(e) =>
                    updateField("confirmPassword", e.target.value)
                  }
                  error={errors.confirmPassword}
                />
              </div>

              <Checkbox
                label="I confirm all food donations and pickups follow safe hygiene, temperature, and packaging guidelines."
                checked={form.acceptedGuidelines}
                onChange={(e) =>
                  updateField("acceptedGuidelines", e.target.checked)
                }
                error={errors.acceptedGuidelines}
              />

              <div className="row-between" style={{ paddingTop: "0.5rem" }}>
                <span className="text-sm text-secondary">
                  Already registered?{" "}
                  <Link
                    to="/login"
                    style={{ fontWeight: 700, textDecoration: "underline" }}
                  >
                    Sign in
                  </Link>
                </span>
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? "Creating Account..." : "Create Account"}
                </Button>
              </div>
            </form>
          </Card>

          <aside className="stack-md">
            <Card variant="mint" className="stack-sm">
              <Badge variant="forest">Role Security &amp; Verification</Badge>
              <h2 style={{ fontSize: "1.2rem" }}>Onboarding Policy</h2>
              <p className="text-sm text-secondary">
                NGO accounts are registered with <strong>PENDING</strong>{" "}
                verification status until reviewed by an administrator.
                Administrator accounts cannot be created via public signup.
              </p>
            </Card>

            <Card className="stack-sm">
              <h3 style={{ fontSize: "1rem" }}>Session Security</h3>
              <p className="text-sm text-secondary">
                Authentication uses signed JWTs stored in an{" "}
                <strong>HttpOnly cookie</strong> rather than browser{" "}
                <code>localStorage</code> to mitigate token theft via XSS.
              </p>
            </Card>
          </aside>
        </div>
      </PageContainer>
    </PublicLayout>
  );
}
