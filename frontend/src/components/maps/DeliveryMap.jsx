import { useEffect, useMemo, useRef, useState } from "react";
import {
  formatDateTime,
  formatDurationSec,
} from "../../utils/donationFormatters.js";
import { Badge } from "../ui/Badge.jsx";
import { ClockIcon, MapPinIcon } from "../ui/Icons.jsx";

function isValidLatLng(lat, lng) {
  return (
    typeof lat === "number" &&
    Number.isFinite(lat) &&
    typeof lng === "number" &&
    Number.isFinite(lng)
  );
}

function createPopupElement(heading, primaryText, secondaryText = "") {
  const wrapper = document.createElement("div");
  const strong = document.createElement("strong");
  strong.textContent = heading;
  wrapper.appendChild(strong);
  if (primaryText) {
    wrapper.appendChild(document.createTextNode(` ${primaryText}`));
  }
  if (secondaryText) {
    wrapper.appendChild(document.createElement("br"));
    wrapper.appendChild(document.createTextNode(secondaryText));
  }
  return wrapper;
}

function createPinHtml(letter, bgColor, label, pulse = false) {
  return `
    <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
      <div style="
        width:28px;height:28px;border-radius:999px;
        background:${bgColor};color:#F6F2E8;
        font-weight:700;font-size:12px;
        display:flex;align-items:center;justify-content:center;
        border:2px solid #FFFFFF;
        box-shadow:0 3px 10px rgba(0,0,0,0.28);
        ${pulse ? "outline:4px solid rgba(111,155,138,0.45);" : ""}
      ">${letter}</div>
      <span style="
        margin-top:2px;padding:1px 6px;border-radius:6px;
        background:rgba(32,60,50,0.92);color:#F6F2E8;
        font-size:10px;font-weight:600;white-space:nowrap;
      ">${label}</span>
    </div>
  `;
}

export default function DeliveryMap({
  title = "Delivery Route & Live Tracking Map",
  pickup,
  dropoff = null,
  liveLocation = null,
  isSharingLocation = false,
  routeGeometry = null,
  routeProvider = null,
  estimatedDistanceKm = null,
  estimatedDurationSec = null,
  estimatedArrivalAt = null,
  etaProvided = false,
  fallbackReason = null,
  height = "300px",
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);
  const hasFittedRef = useRef(false);
  const [tileError, setTileError] = useState(false);

  const hasPickup = isValidLatLng(pickup?.latitude, pickup?.longitude);
  const hasDropoff = isValidLatLng(dropoff?.latitude, dropoff?.longitude);
  const hasLive =
    Boolean(isSharingLocation) &&
    isValidLatLng(liveLocation?.latitude, liveLocation?.longitude);

  const hasAnyCoords = hasPickup || hasDropoff || hasLive;
  const isFallbackRoute =
    routeProvider && routeProvider !== "OSRM" && routeProvider !== "COORDINATES_MISSING";

  const statusPoints = useMemo(() => {
    const pts = [];
    if (hasPickup) pts.push([pickup.latitude, pickup.longitude]);
    if (hasDropoff) pts.push([dropoff.latitude, dropoff.longitude]);
    if (hasLive) pts.push([liveLocation.latitude, liveLocation.longitude]);
    return pts;
  }, [
    hasPickup,
    hasDropoff,
    hasLive,
    pickup?.latitude,
    pickup?.longitude,
    dropoff?.latitude,
    dropoff?.longitude,
    liveLocation?.latitude,
    liveLocation?.longitude,
  ]);

  useEffect(() => {
    if (typeof window === "undefined" || !hasAnyCoords || !containerRef.current) {
      return undefined;
    }

    let cancelled = false;

    async function renderLeaflet() {
      const [leafletMod] = await Promise.all([
        import("leaflet"),
        import("leaflet/dist/leaflet.css"),
      ]);
      if (cancelled || !containerRef.current) return;

      const L = leafletMod.default || leafletMod;

      if (!mapRef.current) {
        const initialCenter = statusPoints[0] || [12.9716, 77.5946];
        const map = L.map(containerRef.current, {
          center: initialCenter,
          zoom: 13,
          scrollWheelZoom: false,
        });

        const tileLayer = L.tileLayer(
          "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
          {
            attribution: "&copy; OpenStreetMap contributors",
            maxZoom: 19,
          }
        );

        tileLayer.on("tileerror", () => {
          if (!cancelled) setTileError(true);
        });

        tileLayer.addTo(map);
        layerGroupRef.current = L.layerGroup().addTo(map);
        mapRef.current = map;
      }

      const map = mapRef.current;
      const group = layerGroupRef.current;
      group.clearLayers();

      const boundsPoints = [];

      if (hasPickup) {
        const icon = L.divIcon({
          className: "",
          html: createPinHtml("P", "#203C32", "Pickup"),
          iconSize: [0, 0],
        });
        L.marker([pickup.latitude, pickup.longitude], { icon })
          .bindPopup(
            createPopupElement(
              "Pickup:",
              pickup.organizationName || "Donor",
              pickup.address || ""
            )
          )
          .addTo(group);
        boundsPoints.push([pickup.latitude, pickup.longitude]);
      }

      if (hasDropoff) {
        const icon = L.divIcon({
          className: "",
          html: createPinHtml("D", "#C8794A", "NGO Drop-off"),
          iconSize: [0, 0],
        });
        L.marker([dropoff.latitude, dropoff.longitude], { icon })
          .bindPopup(
            createPopupElement(
              "Drop-off:",
              dropoff.organizationName || "NGO",
              dropoff.address || ""
            )
          )
          .addTo(group);
        boundsPoints.push([dropoff.latitude, dropoff.longitude]);
      }

      if (Array.isArray(routeGeometry) && routeGeometry.length >= 2) {
        L.polyline(routeGeometry, {
          color: isFallbackRoute ? "#C8794A" : "#203C32",
          weight: isFallbackRoute ? 3 : 4,
          opacity: 0.85,
          dashArray: isFallbackRoute ? "8 6" : null,
        }).addTo(group);
      }

      if (hasLive) {
        const icon = L.divIcon({
          className: "",
          html: createPinHtml("V", "#4B7968", "Volunteer Live", true),
          iconSize: [0, 0],
        });
        L.marker([liveLocation.latitude, liveLocation.longitude], { icon })
          .bindPopup(
            `<strong>Volunteer Courier (Live)</strong><br/>Updated ${formatDateTime(
              liveLocation.updatedAt
            )}`
          )
          .addTo(group);
        boundsPoints.push([liveLocation.latitude, liveLocation.longitude]);
      }

      if (boundsPoints.length > 1) {
        map.fitBounds(L.latLngBounds(boundsPoints), {
          padding: [36, 36],
          maxZoom: 15,
        });
        hasFittedRef.current = true;
      } else if (boundsPoints.length === 1 && !hasFittedRef.current) {
        map.setView(boundsPoints[0], 14);
        hasFittedRef.current = true;
      }
    }

    renderLeaflet();

    return () => {
      cancelled = true;
    };
  }, [
    hasAnyCoords,
    hasPickup,
    hasDropoff,
    hasLive,
    pickup?.latitude,
    pickup?.longitude,
    pickup?.organizationName,
    pickup?.address,
    dropoff?.latitude,
    dropoff?.longitude,
    dropoff?.organizationName,
    dropoff?.address,
    liveLocation?.latitude,
    liveLocation?.longitude,
    liveLocation?.updatedAt,
    routeGeometry,
    isFallbackRoute,
    statusPoints,
  ]);

  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        layerGroupRef.current = null;
        hasFittedRef.current = false;
      }
    };
  }, []);

  return (
    <div className="stack-sm">
      <div className="row-between">
        <div className="row-wrap">
          <MapPinIcon size={16} />
          <strong className="text-sm">{title}</strong>
        </div>
        <div className="row-wrap">
          {estimatedDistanceKm !== null && estimatedDistanceKm !== undefined && (
            <Badge variant="mint">{estimatedDistanceKm} km</Badge>
          )}
          {etaProvided && estimatedArrivalAt ? (
            <Badge variant="forest">
              <ClockIcon size={12} /> ETA {formatDateTime(estimatedArrivalAt)} (
              {formatDurationSec(estimatedDurationSec)})
            </Badge>
          ) : isFallbackRoute ? (
            <Badge variant="terracotta">Fallback Corridor (No ETA)</Badge>
          ) : (
            <Badge variant="neutral">Leaflet + OpenStreetMap</Badge>
          )}
        </div>
      </div>

      {!hasAnyCoords ? (
        <div className="map-placeholder">
          <div className="map-placeholder__grid">
            <div>
              <span className="text-xs text-muted">Pickup Address</span>
              <p className="text-sm" style={{ fontWeight: 600 }}>
                {pickup?.address || "Not provided"}
              </p>
            </div>
            {dropoff && (
              <div>
                <span className="text-xs text-muted">Drop-off NGO</span>
                <p className="text-sm" style={{ fontWeight: 600 }}>
                  {dropoff?.address || dropoff?.serviceArea || "Not provided"}
                </p>
              </div>
            )}
          </div>
          <p className="text-xs text-muted">
            Map coordinates are unavailable for pickup/drop-off addresses. Delivery workflow and QR verification continue normally.
          </p>
        </div>
      ) : (
        <div className="leaflet-map-wrap">
          <div
            ref={containerRef}
            className="leaflet-map-box"
            style={{ height }}
            aria-label={title}
          />
          {tileError && (
            <p className="text-xs text-muted" style={{ padding: "0.45rem 0.75rem" }}>
              OpenStreetMap tile imagery could not be loaded (offline or blocked); coordinate markers and route vectors remain active.
            </p>
          )}
        </div>
      )}

      {(isFallbackRoute || fallbackReason) && (
        <div className="alert-banner alert-banner--terracotta">
          <p className="text-xs text-secondary">
            {fallbackReason ||
              "External routing service unavailable; showing straight-line corridor without travel-time ETA."}
          </p>
        </div>
      )}
    </div>
  );
}
