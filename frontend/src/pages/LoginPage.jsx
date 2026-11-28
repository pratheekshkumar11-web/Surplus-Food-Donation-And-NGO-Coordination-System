import { useState } from "react";
import { Link } from "react-router-dom";
import { Badge, MockNotice } from "../components/ui/Badge.jsx";
import Button from "../components/ui/Button.jsx";
import { Card } from "../components/ui/Card.jsx";
import { EyeIcon, EyeOffIcon } from "../components/ui/Icons.jsx";
import { Checkbox, Input } from "../components/ui/Input.jsx";
import { PageContainer, PageHeader } from "../components/ui/PageContainer.jsx";
import PublicLayout from "../layouts/PublicLayout.jsx";

const ROLE_DASHBOARD_LINKS = [
  { label: "Food Donor Workspace", to: "/dashboard/donor", tag: "Donor" },
  { label: "NGO Coordinator Workspace", to: "/dashboard/ngo", tag: "NGO" },
  { label: "Volunteer Courier Workspace", to: "/dashboard/volunteer", tag: "Volunteer" },
  { label: "Administrator Workspace", to: "/dashboard/admin", tag: "Admin" },
];

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberDevice, setRememberDevice] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [previewSubmitted, setPreviewSubmitted] = useState(false);

  const handleSubmit = (event) => {
    event.preventDefault();
    const nextErrors = {};
    if (!email.trim() || !email.includes("@")) {
      nextErrors.email = "Enter a valid email address.";
    }
    if (!password) {
      nextErrors.password = "Enter your password.";
    }
    setErrors(nextErrors);
    setPreviewSubmitted(Object.keys(nextErrors).length === 0);
  };

  return (
    <PublicLayout>
      <PageContainer size="sm">
        <PageHeader
          eyebrow="Authentication"
          title="Sign In"
          subtitle="Access your Surplus Food Donation & NGO Coordination workspace."
        />

        <div className="stack-lg">
          <Card>
            <form onSubmit={handleSubmit} noValidate className="form-stack">
              {previewSubmitted && (
                <div className="alert-banner" role="status">
                  <div className="row-wrap">
                    <Badge variant="mint">Validation Passed (UI Preview)</Badge>
                  </div>
                  <p className="text-sm text-secondary">
                    JWT authentication is not connected in Phase 2. Use the
                    direct role links below to inspect the static dashboards.
                  </p>
                </div>
              )}

              <Input
                label="Email Address"
                type="email"
                required
                autoComplete="email"
                placeholder="you@organization.org"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setPreviewSubmitted(false);
                  if (errors.email) setErrors((p) => ({ ...p, email: "" }));
                }}
                error={errors.email}
              />

              <Input
                label="Password"
                type={showPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setPreviewSubmitted(false);
                  if (errors.password) setErrors((p) => ({ ...p, password: "" }));
                }}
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

              <div className="row-between">
                <Checkbox
                  label="Remember this device"
                  checked={rememberDevice}
                  onChange={(e) => setRememberDevice(e.target.checked)}
                />
                <span
                  className="text-xs text-muted"
                  title="Password recovery requires backend email service"
                >
                  Password reset pending backend
                </span>
              </div>

              <Button type="submit" variant="primary" size="md" fullWidth>
                Validate Sign-In Preview
              </Button>

              <p className="text-sm text-secondary" style={{ textAlign: "center" }}>
                New organization or volunteer?{" "}
                <Link
                  to="/signup"
                  style={{ fontWeight: 700, textDecoration: "underline" }}
                >
                  Create an account
                </Link>
              </p>
            </form>
          </Card>

          <Card variant="subtle" className="stack-md">
            <MockNotice
              label="Role Dashboard Previews"
              message="Authentication is mocked in Phase 2. Select any role below to inspect its layout."
            />
            <div className="grid-2" style={{ gap: "0.65rem" }}>
              {ROLE_DASHBOARD_LINKS.map((item) => (
                <Button key={item.to} variant="outline" size="sm" to={item.to}>
                  {item.tag}: Open Preview
                </Button>
              ))}
            </div>
          </Card>
        </div>
      </PageContainer>
    </PublicLayout>
  );
}
