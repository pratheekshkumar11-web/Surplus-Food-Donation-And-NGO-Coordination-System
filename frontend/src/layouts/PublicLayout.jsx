import { Link } from "react-router-dom";
import Navbar from "../components/navigation/Navbar.jsx";
import { LeafMarkIcon } from "../components/ui/Icons.jsx";

export default function PublicLayout({ children }) {
  return (
    <div className="public-shell">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <Navbar />

      <main id="main-content" className="public-shell__main">
        {children}
      </main>

      <footer className="site-footer">
        <div className="site-footer__inner">
          <div className="stack-sm">
            <div className="row-wrap" style={{ fontWeight: 700 }}>
              <span className="navbar__brand-mark">
                <LeafMarkIcon size={16} />
              </span>
              <span>Surplus Food Donation &amp; NGO Coordination System</span>
            </div>
            <p className="text-sm text-secondary" style={{ maxWidth: "42ch" }}>
              Connecting kitchens, verified NGOs, community volunteers, and
              administrators to rescue edible surplus food before expiry.
            </p>
          </div>

          <div>
            <p className="site-footer__heading">Public Views</p>
            <ul className="site-footer__links">
              <li>
                <Link to="/">Landing Page</Link>
              </li>
              <li>
                <Link to="/donations">Donation Listings</Link>
              </li>
              <li>
                <Link to="/donations/don-101">Sample Donation Details</Link>
              </li>
              <li>
                <Link to="/signup">Create Account</Link>
              </li>
              <li>
                <Link to="/login">Sign In</Link>
              </li>
              <li>
                <Link to="/settings">Profile &amp; Settings</Link>
              </li>
            </ul>
          </div>

          <div>
            <p className="site-footer__heading">Role Dashboards (Mock)</p>
            <ul className="site-footer__links">
              <li>
                <Link to="/dashboard/donor">Donor Dashboard</Link>
              </li>
              <li>
                <Link to="/dashboard/ngo">NGO Dashboard</Link>
              </li>
              <li>
                <Link to="/dashboard/volunteer">Volunteer Dashboard</Link>
              </li>
              <li>
                <Link to="/dashboard/admin">Administrator Dashboard</Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="site-footer__bottom">
          <span>Phase 2 Frontend Design System &amp; Static Page Layouts</span>
          <span>Sample data shown for UI preview; backend APIs not connected yet.</span>
        </div>
      </footer>
    </div>
  );
}
