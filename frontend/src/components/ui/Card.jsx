export function Card({
  children,
  variant = "default",
  interactive = false,
  padded = true,
  className = "",
  as: Component = "div",
  ...rest
}) {
  const classes = [
    "ui-card",
    variant === "elevated" ? "ui-card--elevated" : "",
    variant === "mint" ? "ui-card--mint" : "",
    variant === "subtle" ? "ui-card--subtle" : "",
    interactive ? "ui-card--interactive" : "",
    padded ? "ui-card__pad" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <Component className={classes} {...rest}>
      {children}
    </Component>
  );
}

export function CardHeader({ children, className = "" }) {
  return <div className={`ui-card__header ${className}`}>{children}</div>;
}

export function CardBody({ children, className = "" }) {
  return <div className={`ui-card__body ${className}`}>{children}</div>;
}

export function CardFooter({ children, className = "" }) {
  return <div className={`ui-card__footer ${className}`}>{children}</div>;
}

export function StatCard({ label, value, meta }) {
  return (
    <Card className="stat-card" padded={false}>
      <span className="stat-card__label">{label}</span>
      <strong className="stat-card__value">{value}</strong>
      {meta && <span className="stat-card__meta">{meta}</span>}
    </Card>
  );
}
