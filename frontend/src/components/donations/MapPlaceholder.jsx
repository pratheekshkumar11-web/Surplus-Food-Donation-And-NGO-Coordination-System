import { Badge } from "../ui/Badge.jsx";
import { MapPinIcon } from "../ui/Icons.jsx";

export default function MapPlaceholder({
  title = "Pickup Location Map Preview",
  locationLabel,
  coordinates,
  routeNote,
}) {
  return (
    <div
      className="map-placeholder"
      role="region"
      aria-label="OpenStreetMap integration placeholder"
    >
      <div className="row-between">
        <div className="row-wrap">
          <MapPinIcon size={17} />
          <strong className="text-sm">{title}</strong>
        </div>
        <Badge variant="neutral">Leaflet + OSM Planned</Badge>
      </div>

      <div className="map-placeholder__grid">
        <div>
          <span className="text-xs text-muted">Zone / Address</span>
          <p className="text-sm" style={{ fontWeight: 600 }}>
            {locationLabel}
          </p>
        </div>
        <div>
          <span className="text-xs text-muted">Sample Coordinates</span>
          <p className="text-sm" style={{ fontWeight: 600 }}>
            {coordinates || "12.9716 N, 77.5946 E"}
          </p>
        </div>
      </div>

      <p className="text-xs text-muted">
        {routeNote ||
          "Interactive Leaflet map tiles and live OpenStreetMap volunteer routing will render here in the Maps & Real-Time phase."}
      </p>
    </div>
  );
}
