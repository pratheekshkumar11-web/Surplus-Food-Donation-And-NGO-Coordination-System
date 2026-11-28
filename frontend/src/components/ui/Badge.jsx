import { InfoIcon } from "./Icons.jsx";

export function Badge({
  children,
  variant = "neutral",
  className = "",
  ...rest
}) {
  return (
    <span className={`badge badge--${variant} ${className}`.trim()} {...rest}>
      {children}
    </span>
  );
}

export function MockNotice({
  label = "Mock Data Preview",
  message = "Sample records are displayed for Phase 2 UI verification. Backend APIs are not connected yet.",
}) {
  return (
    <div className="mock-notice" role="status" aria-live="polite">
      <Badge variant="neutral">
        <InfoIcon size={13} />
        {label}
      </Badge>
      <span>{message}</span>
    </div>
  );
}
