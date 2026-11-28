import { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import ThemeToggle from "../components/navigation/ThemeToggle.jsx";
import { Badge, MockNotice } from "../components/ui/Badge.jsx";
import Button from "../components/ui/Button.jsx";
import {
  ArrowLeftIcon,
  CloseIcon,
  LeafMarkIcon,
  MenuIcon,
} from "../components/ui/Icons.jsx";
import { getDashboardPathForRole, useAuth } from "../context/AuthContext.jsx";

const ROLE_VIEWS = [
  { key: "donor", label: "Donor", to: "/dashboard/donor" },
  { key: "ngo", label: "NGO", to: "/dashboard/ngo" },
  { key: "volunteer", label: "Volunteer", to: "/dashboard/volunteer" },
  { key: "admin", label: "Admin", to: "/dashboard/admin" },
];

export default function DashboardLayout({
  role,
  roleLabel,
  userName,
  organization,
  navItems = [],
  actions = null,
  isLiveData = false,
  children,
}) {
  const { user, isAuthenticated, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const expectedRole = role.toUpperCase();
  const isMatchingRole =
    isAuthenticated &&
    (user?.role === expectedRole || user?.role === "ADMIN");

  const displayName = isMatchingRole ? user.fullName : userName;
  const displayOrg = isMatchingRole
    ? user.donorProfile?.organizationName ||
      user.ngoProfile?.organizationName ||
      user.volunteerProfile?.serviceArea ||
      user.email
    : organization;

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!sidebarOpen) return undefined;
    const onEscape = (e) => {
      if (e.key === "Escape") setSidebarOpen(false);
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [sidebarOpen]);

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  return (
    <div className="dashboard-shell">
      <a href="#dashboard-main" className="skip-link">
        Skip to dashboard content
      </a>

      {sidebarOpen && (
        <div
          className="dashboard-mobile-backdrop"
          aria-hidden="true"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`dashboard-sidebar ${
          sidebarOpen ? "dashboard-sidebar--mobile-open" : ""
        }`.trim()}
        aria-label={`${roleLabel} navigation sidebar`}
      >
        <div className="stack-lg">
          <div className="row-between">
            <Link to="/" className="navbar__brand">
              <span className="navbar__brand-mark">
                <LeafMarkIcon size={18} />
              </span>
              <span>
                HarvestBridge
                <span className="navbar__brand-sub">{roleLabel} Workspace</span>
              </span>
            </Link>

            {sidebarOpen && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSidebarOpen(false)}
                aria-label="Close sidebar"
              >
                <CloseIcon size={18} />
              </Button>
            )}
          </div>

          <div
            style={{
              padding: "0.85rem",
              borderRadius: "var(--radius-md)",
              backgroundColor: "var(--bg-surface-subtle)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <div className="row-between" style={{ marginBottom: "0.35rem" }}>
              <Badge variant="mint">{roleLabel}</Badge>
              {isMatchingRole ? (
                <Badge variant="forest">Authenticated</Badge>
              ) : (
                <Badge variant="neutral">Preview User</Badge>
              )}
            </div>
            <p className="text-sm" style={{ fontWeight: 700 }}>
              {displayName}
            </p>
            <p className="text-xs text-muted">{displayOrg}</p>
            {isMatchingRole && user.ngoProfile && (
              <div style={{ marginTop: "0.45rem" }}>
                <Badge
                  variant={
                    user.ngoProfile.verificationStatus === "VERIFIED"
                      ? "mint"
                      : "terracotta"
                  }
                >
                  NGO: {user.ngoProfile.verificationStatus}
                </Badge>
              </div>
            )}
            {isMatchingRole && user.volunteerProfile && (
              <div style={{ marginTop: "0.45rem" }}>
                <Badge
                  variant={
                    user.volunteerProfile.isAvailable ? "mint" : "neutral"
                  }
                >
                  {user.volunteerProfile.isAvailable
                    ? "Available for Runs"
                    : "Unavailable"}
                </Badge>
              </div>
            )}
          </div>

          {navItems.length > 0 && (
            <div className="stack-sm">
              <span className="mobile-drawer__label">Workspace Sections</span>
              <nav className="sidebar-nav" aria-label="Workspace sections">
                {navItems.map((item, idx) => (
                  <a
                    key={item.href}
                    href={item.href}
                    onClick={() => setSidebarOpen(false)}
                    className={`sidebar-nav__link ${
                      idx === 0 ? "sidebar-nav__link--active" : ""
                    }`.trim()}
                  >
                    <span>{item.label}</span>
                    {item.count !== undefined && (
                      <Badge variant="neutral">{item.count}</Badge>
                    )}
                  </a>
                ))}
              </nav>
            </div>
          )}

          <div className="stack-sm">
            <span className="mobile-drawer__label">Role Workspaces</span>
            <nav className="sidebar-nav" aria-label="Switch dashboard role">
              {ROLE_VIEWS.map((view) => (
                <NavLink
                  key={view.key}
                  to={view.to}
                  className={({ isActive }) =>
                    `sidebar-nav__link ${
                      isActive || view.key === role
                        ? "sidebar-nav__link--active"
                        : ""
                    }`.trim()
                  }
                >
                  <span>{view.label} Dashboard</span>
                </NavLink>
              ))}
            </nav>
          </div>
        </div>

        <div className="stack-sm" style={{ paddingTop: "1rem", borderTop: "1px solid var(--border-subtle)" }}>
          <Link to="/donations" className="sidebar-nav__link">
            Browse Donations
          </Link>
          <Link to="/settings" className="sidebar-nav__link">
            Profile &amp; Settings
          </Link>
          <Link to="/" className="sidebar-nav__link">
            <span className="row-wrap">
              <ArrowLeftIcon size={14} />
              Back to Landing Page
            </span>
          </Link>
        </div>
      </aside>

      <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
        <header className="dashboard-topbar">
          <div className="dashboard-topbar__left">
            <button
              type="button"
              className="dashboard-sidebar-toggle"
              aria-label="Open workspace menu"
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen(true)}
            >
              <MenuIcon size={18} />
            </button>
            <div>
              <span className="text-xs text-muted">
                Surplus Food Donation &amp; NGO Coordination
              </span>
              <p className="text-sm" style={{ fontWeight: 700 }}>
                {roleLabel} Dashboard
              </p>
            </div>
          </div>

          <div className="row-wrap">
            {actions}
            <Button variant="ghost" size="sm" to="/settings">
              Settings
            </Button>
            {isAuthenticated ? (
              <Button variant="outline" size="sm" onClick={handleLogout}>
                Log Out
              </Button>
            ) : (
              <Button variant="outline" size="sm" to="/login">
                Log In
              </Button>
            )}
            <ThemeToggle />
          </div>
        </header>

        <main id="dashboard-main" className="dashboard-main">
          <div className="row-between">
            <div>
              <span className="page-header__eyebrow">Role Workspace</span>
              <h1
                style={{
                  fontSize: "clamp(1.6rem, 2.5vw, 2.05rem)",
                  lineHeight: 1.15,
                }}
              >
                {roleLabel} Dashboard
              </h1>
            </div>
          </div>

          {isAuthenticated && !isMatchingRole && (
            <div className="alert-banner alert-banner--terracotta" role="status">
              <div className="row-between">
                <strong className="text-sm">
                  Role Restriction Notice (Signed in as {user.role})
                </strong>
                <Button
                  variant="outline"
                  size="sm"
                  to={getDashboardPathForRole(user.role)}
                >
                  Go to My {user.role} Dashboard
                </Button>
              </div>
              <p className="text-sm text-secondary">
                Protected backend APIs for this workspace require{" "}
                <strong>{expectedRole}</strong> or <strong>ADMIN</strong>{" "}
                authorization. Sample UI layout shown below.
              </p>
            </div>
          )}

          <MockNotice
            label={
              isMatchingRole
                ? `Signed in as ${user.email} (${user.role})`
                : `${roleLabel} UI Layout Preview`
            }
            message={
              isMatchingRole && isLiveData
                ? "Your authentication session is active via HttpOnly cookie and connected to live PostgreSQL donation endpoints."
                : isMatchingRole
                  ? "Your authentication session is active via HttpOnly cookie. Data tables in this workspace remain static preview fixtures for upcoming volunteer/admin coordination phases."
                  : "Sign in with this role to interact with live PostgreSQL workflows."
            }
          />
          {children}
        </main>
      </div>
    </div>
  );
}
