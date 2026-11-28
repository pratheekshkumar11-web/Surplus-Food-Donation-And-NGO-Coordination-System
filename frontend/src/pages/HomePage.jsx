import StatusCard from "../components/StatusCard.jsx";

const PARTICIPANT_ROLES = [
  {
    title: "Food Donors",
    description:
      "Restaurants, hostels, events, and households listing safe surplus food with pickup windows.",
  },
  {
    title: "NGOs",
    description:
      "Verified organizations claiming available donations and coordinating shelter distribution.",
  },
  {
    title: "Volunteers",
    description:
      "Community couriers handling pickup and delivery tasks using live status and map routes.",
  },
  {
    title: "Administrators",
    description:
      "System moderators overseeing NGO verification, safety compliance, and coordination logs.",
  },
];

export default function HomePage() {
  return (
    <>
      <section className="hero">
        <h1>Surplus Food Donation &amp; NGO Coordination System</h1>
        <p>
          Welcome to the initial project workspace. This platform is designed to
          connect food donors, NGOs, volunteers, and administrators to reduce
          food waste and coordinate surplus food collection and delivery.
        </p>
      </section>

      <section aria-label="Planned system roles">
        <h2>Core System Roles</h2>
        <div className="card-grid">
          {PARTICIPANT_ROLES.map((role) => (
            <article key={role.title} className="card">
              <h3>{role.title}</h3>
              <p>{role.description}</p>
            </article>
          ))}
        </div>
      </section>

      <StatusCard />
    </>
  );
}
