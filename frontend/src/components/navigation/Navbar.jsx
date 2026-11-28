import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { getDashboardPathForRole, useAuth } from "../../context/AuthContext.jsx";
import { Badge } from "../ui/Badge.jsx";
import Button from "../ui/Button.jsx";
import {
  ChevronDownIcon,
  CloseIcon,
  LeafMarkIcon,
  MenuIcon,
} from "../ui/Icons.jsx";
import ThemeToggle from "./ThemeToggle.jsx";
import NotificationCenter from "../notifications/NotificationCenter.jsx";

const DASHBOARD_LINKS = [
  {
    to: "/dashboard/donor",
    label: "Donor Dashboard",
    description: "Surplus listings & handoffs",
  },
  {
    to: "/dashboard/ngo",
    label: "NGO Dashboard",
    description: "Shelter claims & deliveries",
  },
  {
    to: "/dashboard/volunteer",
    label: "Volunteer Dashboard",
    description: "Pickup routes & checklists",
  },
  {
    to: "/dashboard/admin",
    label: "Admin Dashboard",
    description: "NGO verification & alerts",
  },
];

export default function Navbar() {
  const { user, isAuthenticated, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setMobileOpen(false);
    setDropdownOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleOutside = (event) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target)
      ) {
        setDropdownOpen(false);
      }
    };

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setDropdownOpen(false);
        setMobileOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleEscape);
    };
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const isDashboardActive = location.pathname.startsWith("/dashboard");

  return (
    <header className="navbar">
      <div className="navbar__inner">
        <Link to="/" className="navbar__brand">
          <span className="navbar__brand-mark">
            <LeafMarkIcon size={18} />
          </span>
          <span>
            HarvestBridge
            <span className="navbar__brand-sub">
              Surplus Food &amp; NGO Coordination
            </span>
          </span>
        </Link>

        <nav className="navbar__nav" aria-label="Primary navigation">
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              `navbar__link ${isActive ? "navbar__link--active" : ""}`.trim()
            }
          >
            Home
          </NavLink>

          <NavLink
            to="/donations"
            className={({ isActive }) =>
              `navbar__link ${isActive ? "navbar__link--active" : ""}`.trim()
            }
          >
            Browse Donations
          </NavLink>

          <div className="nav-dropdown" ref={dropdownRef}>
            <button
              type="button"
              className={`navbar__link nav-dropdown__trigger ${
                isDashboardActive ? "navbar__link--active" : ""
              }`.trim()}
              aria-expanded={dropdownOpen}
              aria-haspopup="menu"
              onClick={() => setDropdownOpen((prev) => !prev)}
            >
              Dashboards
              <ChevronDownIcon size={14} />
            </button>

            {dropdownOpen && (
              <div className="nav-dropdown__menu" role="menu">
                {DASHBOARD_LINKS.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    role="menuitem"
                    className={({ isActive }) =>
                      `nav-dropdown__item ${
                        isActive ? "nav-dropdown__item--active" : ""
                      }`.trim()
                    }
                  >
                    {item.label}
                    <span>{item.description}</span>
                  </NavLink>
                ))}
              </div>
            )}
          </div>

          <NavLink
            to="/settings"
            className={({ isActive }) =>
              `navbar__link ${isActive ? "navbar__link--active" : ""}`.trim()
            }
          >
            Settings
          </NavLink>
        </nav>

        <div className="navbar__controls">
          <NotificationCenter />
          <ThemeToggle />

          <div className="navbar__auth-actions">
            {isAuthenticated && user ? (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  to={getDashboardPathForRole(user.role)}
                >
                  <span>{user.fullName}</span>
                  <Badge variant="forest">{user.role}</Badge>
                </Button>
                <Button variant="ghost" size="sm" onClick={handleLogout}>
                  Log Out
                </Button>
              </>
            ) : (
              <>
                <Button variant="ghost" size="sm" to="/login">
                  Log In
                </Button>
                <Button variant="primary" size="sm" to="/signup">
                  Get Started
                </Button>
              </>
            )}
          </div>

          <button
            type="button"
            className="navbar__menu-btn"
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-drawer"
            onClick={() => setMobileOpen((prev) => !prev)}
          >
            {mobileOpen ? <CloseIcon size={18} /> : <MenuIcon size={18} />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <nav
          id="mobile-nav-drawer"
          className="mobile-drawer"
          aria-label="Mobile navigation"
        >
          <div className="mobile-drawer__group">
            <span className="mobile-drawer__label">Explore</span>
            <NavLink to="/" end className="navbar__link">
              Home
            </NavLink>
            <NavLink to="/donations" className="navbar__link">
              Browse Donations
            </NavLink>
            <NavLink to="/settings" className="navbar__link">
              Profile &amp; Settings
            </NavLink>
          </div>

          <div className="mobile-drawer__group">
            <span className="mobile-drawer__label">Role Dashboards</span>
            {DASHBOARD_LINKS.map((item) => (
              <NavLink key={item.to} to={item.to} className="navbar__link">
                {item.label}
              </NavLink>
            ))}
          </div>

          <div className="mobile-drawer__actions">
            {isAuthenticated && user ? (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  to={getDashboardPathForRole(user.role)}
                  fullWidth
                >
                  My Dashboard ({user.role})
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleLogout}
                  fullWidth
                >
                  Log Out
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" size="sm" to="/login" fullWidth>
                  Log In
                </Button>
                <Button variant="primary" size="sm" to="/signup" fullWidth>
                  Sign Up
                </Button>
              </>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
