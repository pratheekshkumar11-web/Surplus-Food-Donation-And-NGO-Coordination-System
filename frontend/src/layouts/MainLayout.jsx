export default function MainLayout({ children }) {
  return (
    <div className="layout">
      <header className="header">
        <div className="header-inner">
          <span className="brand-title">
            Surplus Food Donation &amp; NGO Coordination System
          </span>
          <span className="phase-badge">Foundation Setup</span>
        </div>
      </header>

      <main className="main-content">{children}</main>

      <footer className="footer">
        Surplus Food Donation &amp; NGO Coordination System &mdash; React + Vite
        &amp; Express Starter
      </footer>
    </div>
  );
}
