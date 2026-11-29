import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MockNotice } from "../components/ui/Badge.jsx";
import Button from "../components/ui/Button.jsx";
import { Card } from "../components/ui/Card.jsx";
import { EyeIcon, EyeOffIcon } from "../components/ui/Icons.jsx";
import { Input } from "../components/ui/Input.jsx";
import { PageContainer, PageHeader } from "../components/ui/PageContainer.jsx";
import { getDashboardPathForRole, useAuth } from "../context/AuthContext.jsx";
import PublicLayout from "../layouts/PublicLayout.jsx";

const ROLE_DASHBOARD_LINKS = [
  { label: "Food Donor Workspace", to: "/dashboard/donor", tag: "Donor" },
  { label: "NGO Coordinator Workspace", to: "/dashboard/ngo", tag: "NGO" },
  {
    label: "Volunteer Courier Workspace",
    to: "/dashboard/volunteer",
    tag: "Volunteer",
  },
  { label: "Administrator Workspace", to: "/dashboard/admin", tag: "Admin" },
];

export default function LoginPage() {
  const { login, user, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = {};
    if (!email.trim() || !email.includes("@")) {
      nextErrors.email = "Enter a valid email address.";
    }
    if (!password) {
      nextErrors.password = "Enter your password.";
    }
    setErrors(nextErrors);
    setServerError("");

    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setIsSubmitting(true);
    try {
      const authenticatedUser = await login({
        email: email.trim(),
        password,
      });
      navigate(getDashboardPathForRole(authenticatedUser?.role));
    } catch (err) {
      setServerError(err.message || "Unable to sign in.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <PublicLayout>
      <PageContainer size="sm">
        <PageHeader
          eyebrow="Authentication"
          title="Sign In"
          subtitle="Sign in with your Surplus Food Donation & NGO Coordination account."
        />

        <div className="stack-lg">
          {isAuthenticated && user && (
            <div className="alert-banner" role="status">
              <strong className="text-sm">
                Currently signed in as {user.fullName} ({user.role})
              </strong>
              <div className="row-wrap" style={{ marginTop: "0.35rem" }}>
                <Button
                  variant="primary"
                  size="sm"
                  to={getDashboardPathForRole(user.role)}
                >
                  Open My Dashboard
                </Button>
                <Button variant="outline" size="sm" to="/settings">
                  Profile &amp; Settings
                </Button>
              </div>
            </div>
          )}

          <Card>
            <form onSubmit={handleSubmit} noValidate className="form-stack">
              {serverError && (
                <div
                  className="alert-banner alert-banner--terracotta"
                  role="alert"
                >
                  <strong className="text-sm">Sign-In Failed</strong>
                  <p className="text-sm text-secondary">{serverError}</p>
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
                  setServerError("");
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
                  setServerError("");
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

              <Button
                type="submit"
                variant="primary"
                size="md"
                fullWidth
                disabled={isSubmitting}
              >
                {isSubmitting ? "Signing In..." : "Sign In"}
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
              label="Role Workspace Shortcuts"
              message="Open any role dashboard directly. Live actions and records require signing in with that role."
            />
            <div className="grid-2" style={{ gap: "0.65rem" }}>
              {ROLE_DASHBOARD_LINKS.map((item) => (
                <Button key={item.to} variant="outline" size="sm" to={item.to}>
                  {item.tag} Workspace
                </Button>
              ))}
            </div>
          </Card>
        </div>
      </PageContainer>
    </PublicLayout>
  );
}
