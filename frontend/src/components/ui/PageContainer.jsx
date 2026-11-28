import { MockNotice } from "./Badge.jsx";

export function PageContainer({ children, size = "lg", className = "" }) {
  return (
    <div className={`page-container page-container--${size} ${className}`.trim()}>
      {children}
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions = null,
  mockNotice = false,
}) {
  return (
    <header className="stack-md" style={{ marginBottom: "1.75rem" }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          {eyebrow && <span className="page-header__eyebrow">{eyebrow}</span>}
          <h1 className="page-header__title">{title}</h1>
          {subtitle && <p className="page-header__subtitle">{subtitle}</p>}
        </div>
        {actions && <div className="page-header__actions">{actions}</div>}
      </div>
      {mockNotice && (
        <MockNotice
          message={
            typeof mockNotice === "string"
              ? mockNotice
              : undefined
          }
        />
      )}
    </header>
  );
}
