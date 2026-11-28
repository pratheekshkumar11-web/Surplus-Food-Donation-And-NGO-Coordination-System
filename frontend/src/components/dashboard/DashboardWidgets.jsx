import { Card, CardBody, CardHeader, StatCard } from "../ui/Card.jsx";

export function MetricGrid({ metrics = [] }) {
  return (
    <section className="grid-metrics" aria-label="Role summary metrics">
      {metrics.map((metric) => (
        <StatCard
          key={metric.label}
          label={metric.label}
          value={metric.value}
          meta={metric.meta}
        />
      ))}
    </section>
  );
}

export function SectionPanel({ title, subtitle, action = null, children }) {
  return (
    <Card padded={false}>
      <CardHeader>
        <div className="row-between">
          <div>
            <h2 style={{ fontSize: "1.22rem" }}>{title}</h2>
            {subtitle && (
              <p className="text-sm text-secondary" style={{ marginTop: "0.2rem" }}>
                {subtitle}
              </p>
            )}
          </div>
          {action}
        </div>
      </CardHeader>
      <CardBody>{children}</CardBody>
    </Card>
  );
}
