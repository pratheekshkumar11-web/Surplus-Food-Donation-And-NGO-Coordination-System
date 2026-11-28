import { useState } from "react";
import { Link } from "react-router-dom";
import { Badge, MockNotice } from "../components/ui/Badge.jsx";
import Button from "../components/ui/Button.jsx";
import { Card } from "../components/ui/Card.jsx";
import { EyeIcon, EyeOffIcon } from "../components/ui/Icons.jsx";
import { Checkbox, Input, Select } from "../components/ui/Input.jsx";
import Modal from "../components/ui/Modal.jsx";
import { PageContainer, PageHeader } from "../components/ui/PageContainer.jsx";
import PublicLayout from "../layouts/PublicLayout.jsx";

const ROLE_OPTIONS = [
  {
    value: "donor",
    title: "Food Donor",
    description: "Kitchen, restaurant, hostel, or event listing surplus food.",
  },
  {
    value: "ngo",
    title: "NGO / Shelter",
    description: "Verified nonprofit claiming batches for meal distribution.",
  },
  {
    value: "volunteer",
    title: "Volunteer",
    description: "Community courier assisting with pickup and drop-off runs.",
  },
];

export default function SignupPage() {
  const [role, setRole] = useState("donor");
  const [showPassword, setShowPassword] = useState(false);
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    organization: "",
    registrationId: "",
    vehicleType: "hatchback",
    neighborhood: "",
    password: "",
    confirmPassword: "",
    acceptedGuidelines: false,
  });
  const [errors, setErrors] = useState({});
  const [previewModalOpen, setPreviewModalOpen] = useState(false);

  const updateField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: "" }));
    }
  };

  const validate = () => {
    const nextErrors = {};
    if (!form.fullName.trim()) nextErrors.fullName = "Full name is required.";
    if (!form.email.trim() || !form.email.includes("@")) {
      nextErrors.email = "Enter a valid email address.";
    }
    if (!form.phone.trim()) nextErrors.phone = "Contact phone is required.";
    if ((role === "donor" || role === "ngo") && !form.organization.trim()) {
      nextErrors.organization = "Organization or kitchen name is required.";
    }
    if (role === "ngo" && !form.registrationId.trim()) {
      nextErrors.registrationId = "NGO registration ID is required for verification.";
    }
    if (!form.neighborhood.trim()) {
      nextErrors.neighborhood = "Neighborhood or primary service zone is required.";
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

  const handleSubmit = (event) => {
    event.preventDefault();
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length === 0) {
      setPreviewModalOpen(true);
    }
  };

  return (
    <PublicLayout>
      <PageContainer size="md">
        <PageHeader
          eyebrow="Onboarding"
          title="Create a Coordination Account"
          subtitle="Register as a food donor, verified NGO, or volunteer courier. Role-specific verification keeps food handoffs safe and traceable."
          mockNotice="Form validation works locally; submitting opens a UI preview modal without sending data to a backend."
        />

        <div className="grid-asymmetric">
          <Card>
            <form onSubmit={handleSubmit} noValidate className="form-stack">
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
                            onChange={() => setRole(option.value)}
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

              <Input
                label="Email Address"
                type="email"
                required
                placeholder="coordinator@organization.org"
                value={form.email}
                onChange={(e) => updateField("email", e.target.value)}
                error={errors.email}
              />

              {(role === "donor" || role === "ngo") && (
                <Input
                  label={
                    role === "donor"
                      ? "Kitchen / Organization Name"
                      : "Registered NGO / Shelter Name"
                  }
                  required
                  placeholder={
                    role === "donor"
                      ? "e.g., Greenleaf University Dining Hall"
                      : "e.g., Hope Kitchen Shelter"
                  }
                  value={form.organization}
                  onChange={(e) => updateField("organization", e.target.value)}
                  error={errors.organization}
                />
              )}

              {role === "ngo" && (
                <Input
                  label="Nonprofit Registration Number"
                  required
                  placeholder="e.g., NGO-BLR-2021-449"
                  hint="Reviewed by system administrators before claim access is enabled."
                  value={form.registrationId}
                  onChange={(e) => updateField("registrationId", e.target.value)}
                  error={errors.registrationId}
                />
              )}

              {role === "volunteer" && (
                <Select
                  label="Primary Transport Mode"
                  value={form.vehicleType}
                  onChange={(e) => updateField("vehicleType", e.target.value)}
                  options={[
                    { value: "bicycle", label: "Cargo Bicycle / Two-Wheeler" },
                    { value: "hatchback", label: "Hatchback / Sedan" },
                    { value: "van", label: "Insulated Van / Mini-Truck" },
                  ]}
                />
              )}

              <Input
                label="Primary Neighborhood / Zone"
                required
                placeholder="e.g., Indiranagar East"
                value={form.neighborhood}
                onChange={(e) => updateField("neighborhood", e.target.value)}
                error={errors.neighborhood}
              />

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
                  onChange={(e) => updateField("confirmPassword", e.target.value)}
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
                <Button type="submit" variant="primary" size="md">
                  Preview Registration
                </Button>
              </div>
            </form>
          </Card>

          <aside className="stack-md">
            <Card variant="mint" className="stack-sm">
              <Badge variant="forest">Verification Workflow</Badge>
              <h2 style={{ fontSize: "1.2rem" }}>How onboarding works</h2>
              <p className="text-sm text-secondary">
                To ensure safe food distribution, NGOs undergo manual document
                review by administrators before claiming meals. Donors and
                volunteers verify contact numbers and local service zones.
              </p>
            </Card>

            <Card className="stack-sm">
              <h3 style={{ fontSize: "1rem" }}>Want to explore dashboards first?</h3>
              <p className="text-sm text-secondary">
                Inspect static role layouts directly without creating an account:
              </p>
              <div className="stack-sm">
                <Button variant="outline" size="sm" to="/dashboard/donor">
                  Donor Dashboard Preview
                </Button>
                <Button variant="outline" size="sm" to="/dashboard/ngo">
                  NGO Dashboard Preview
                </Button>
                <Button variant="outline" size="sm" to="/dashboard/volunteer">
                  Volunteer Dashboard Preview
                </Button>
              </div>
            </Card>
          </aside>
        </div>

        <Modal
          isOpen={previewModalOpen}
          onClose={() => setPreviewModalOpen(false)}
          title="Registration Payload Preview"
          subtitle="Client-side validation passed. No account was created because backend integration is pending."
          footer={
            <>
              <Button variant="outline" onClick={() => setPreviewModalOpen(false)}>
                Edit Form
              </Button>
              <Button variant="primary" to={`/dashboard/${role}`}>
                Open {role.toUpperCase()} Dashboard Preview
              </Button>
            </>
          }
        >
          <div className="stack-md">
            <MockNotice
              label="Backend Not Connected"
              message="In the authentication phase, this form will submit to Express + Prisma and issue a JWT."
            />
            <div
              className="stack-sm text-sm"
              style={{
                padding: "1rem",
                borderRadius: "var(--radius-md)",
                backgroundColor: "var(--bg-surface-subtle)",
              }}
            >
              <div>
                <strong>Role:</strong> {role}
              </div>
              <div>
                <strong>Name:</strong> {form.fullName}
              </div>
              <div>
                <strong>Email:</strong> {form.email}
              </div>
              <div>
                <strong>Zone:</strong> {form.neighborhood}
              </div>
              {form.organization && (
                <div>
                  <strong>Organization:</strong> {form.organization}
                </div>
              )}
            </div>
          </div>
        </Modal>
      </PageContainer>
    </PublicLayout>
  );
}
