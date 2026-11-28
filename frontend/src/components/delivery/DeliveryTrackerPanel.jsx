import { useEffect, useRef, useState } from "react";
import {
  confirmDeliveryDropoffQr,
  confirmDeliveryPickupQr,
  fetchDeliveryRoute,
  sendDeliveryLocationUpdate,
  startDeliveryLocationSharing,
  startDeliveryTransit,
  stopDeliveryLocationSharing,
} from "../../services/api.js";
import { subscribeToDeliveryUpdates } from "../../services/socket.js";
import {
  DELIVERY_STATUS_META,
  DELIVERY_WORKFLOW_STEPS,
  formatDateTime,
} from "../../utils/donationFormatters.js";
import { startGeolocationWatch } from "../../utils/geolocation.js";
import DeliveryMap from "../maps/DeliveryMap.jsx";
import { Badge } from "../ui/Badge.jsx";
import Button from "../ui/Button.jsx";
import { Card } from "../ui/Card.jsx";
import { MapPinIcon, PackageIcon } from "../ui/Icons.jsx";
import QrCodePanel from "./QrCodePanel.jsx";
import QrScannerControl from "./QrScannerControl.jsx";

const ACTIVE_TRANSIT_SET = new Set([
  "VOLUNTEER_ASSIGNED",
  "PICKUP_CONFIRMED",
  "IN_TRANSIT",
]);

function getStepIndex(status) {
  return DELIVERY_WORKFLOW_STEPS.findIndex((s) => s.key === status);
}

export default function DeliveryTrackerPanel({
  delivery: initialDelivery,
  viewerRole, // "DONOR" | "NGO" | "VOLUNTEER" | "ADMIN"
  onDeliveryChange,
  onReload,
}) {
  const [delivery, setDelivery] = useState(initialDelivery);
  const [routeMeta, setRouteMeta] = useState(null);
  const [socketConnected, setSocketConnected] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const [actionError, setActionError] = useState("");
  const [gpsError, setGpsError] = useState("");
  const [isTrackingGps, setIsTrackingGps] = useState(false);
  const stopWatchRef = useRef(null);
  const onReloadRef = useRef(onReload);
  onReloadRef.current = onReload;

  useEffect(() => {
    setDelivery(initialDelivery);
  }, [initialDelivery]);

  // Subscribe to Socket.IO real-time updates for this delivery room
  useEffect(() => {
    if (!delivery?.id) return undefined;

    const unsubscribe = subscribeToDeliveryUpdates(delivery.id, {
      onConnectionChange: setSocketConnected,
      onLocationUpdated: (payload) => {
        setDelivery((prev) =>
          prev
            ? {
                ...prev,
                isSharingLocation: true,
                liveLocation: payload.liveLocation,
              }
            : prev
        );
      },
      onLocationStopped: (payload) => {
        setDelivery((prev) =>
          prev
            ? {
                ...prev,
                isSharingLocation: false,
                liveLocation: null,
                locationSharingStoppedAt: payload.stoppedAt,
              }
            : prev
        );
        if (stopWatchRef.current) {
          stopWatchRef.current();
          stopWatchRef.current = null;
          setIsTrackingGps(false);
        }
      },
      onStatusUpdated: (payload) => {
        setDelivery((prev) =>
          prev
            ? {
                ...prev,
                status: payload.status ?? prev.status,
                isSharingLocation:
                  payload.isSharingLocation ?? prev.isSharingLocation,
                estimatedDistanceKm:
                  payload.estimatedDistanceKm ?? prev.estimatedDistanceKm,
                estimatedArrivalAt:
                  payload.estimatedArrivalAt ?? prev.estimatedArrivalAt,
              }
            : prev
        );
        onReloadRef.current?.();
      },
      onRouteUpdated: (payload) => {
        if (payload?.route) {
          setRouteMeta(payload.route);
          setDelivery((prev) =>
            prev
              ? {
                  ...prev,
                  estimatedDistanceKm: payload.route.estimatedDistanceKm,
                  estimatedDurationSec: payload.route.estimatedDurationSec,
                  estimatedArrivalAt: payload.route.estimatedArrivalAt,
                  etaProvided: payload.route.etaProvided,
                  routeProvider: payload.route.routeSource,
                  routeGeometry: payload.route.polyline,
                }
              : prev
          );
        }
      },
    });

    return () => {
      unsubscribe();
    };
  }, [delivery?.id]);

  // Ensure GPS watch stops automatically when unmounting or delivery ends
  useEffect(() => {
    if (!ACTIVE_TRANSIT_SET.has(delivery?.status) && stopWatchRef.current) {
      stopWatchRef.current();
      stopWatchRef.current = null;
      setIsTrackingGps(false);
    }
  }, [delivery?.status]);

  useEffect(() => {
    return () => {
      if (stopWatchRef.current) {
        stopWatchRef.current();
        stopWatchRef.current = null;
      }
    };
  }, []);

  if (!delivery) return null;

  const isVolunteer = viewerRole === "VOLUNTEER";
  const isDonor = viewerRole === "DONOR";
  const isNgo = viewerRole === "NGO";
  const statusMeta = DELIVERY_STATUS_META[delivery.status] || {
    label: delivery.status,
    variant: "neutral",
  };
  const currentStepIdx = getStepIndex(delivery.status);
  const canTrackTransit = ACTIVE_TRANSIT_SET.has(delivery.status);

  const syncUpdated = (updated) => {
    setDelivery(updated);
    onDeliveryChange?.(updated);
    onReload?.();
  };

  const handleRefreshRoute = async () => {
    setBusyAction("route");
    setActionError("");
    try {
      const res = await fetchDeliveryRoute(delivery.id);
      if (res?.data?.route) {
        setRouteMeta(res.data.route);
      }
      if (res?.data?.delivery) {
        syncUpdated(res.data.delivery);
      }
    } catch (err) {
      setActionError(err.message || "Unable to refresh route.");
    } finally {
      setBusyAction("");
    }
  };

  const handleGrantConsentAndShare = async () => {
    setBusyAction("share-start");
    setActionError("");
    setGpsError("");

    try {
      const res = await startDeliveryLocationSharing(delivery.id, {
        consent: true,
      });
      syncUpdated(res.data.delivery);

      if (stopWatchRef.current) {
        stopWatchRef.current();
      }
      setIsTrackingGps(true);
      stopWatchRef.current = startGeolocationWatch(
        async (coords) => {
          try {
            const locRes = await sendDeliveryLocationUpdate(delivery.id, coords);
            setDelivery(locRes.data.delivery);
          } catch (err) {
            setGpsError(err.message || "Unable to send live GPS update.");
          }
        },
        (geoErr) => {
          setGpsError(geoErr.message);
          if (geoErr.denied && stopWatchRef.current) {
            stopWatchRef.current();
            stopWatchRef.current = null;
            setIsTrackingGps(false);
          }
        }
      );
    } catch (err) {
      setActionError(err.message || "Unable to enable location sharing.");
      setIsTrackingGps(false);
    } finally {
      setBusyAction("");
    }
  };

  const handleStopLocationSharing = async () => {
    setBusyAction("share-stop");
    setActionError("");
    if (stopWatchRef.current) {
      stopWatchRef.current();
      stopWatchRef.current = null;
    }
    setIsTrackingGps(false);

    try {
      const res = await stopDeliveryLocationSharing(delivery.id);
      syncUpdated(res.data.delivery);
    } catch (err) {
      setActionError(err.message || "Unable to stop location sharing.");
    } finally {
      setBusyAction("");
    }
  };

  const handleConfirmPickup = async (payload) => {
    setBusyAction("confirm-pickup");
    setActionError("");
    try {
      const res = await confirmDeliveryPickupQr(delivery.id, payload);
      syncUpdated(res.data.delivery);
    } finally {
      setBusyAction("");
    }
  };

  const handleStartTransit = async () => {
    setBusyAction("start-transit");
    setActionError("");
    try {
      const res = await startDeliveryTransit(delivery.id);
      syncUpdated(res.data.delivery);
    } catch (err) {
      setActionError(err.message || "Unable to mark delivery as IN_TRANSIT.");
    } finally {
      setBusyAction("");
    }
  };

  const handleConfirmDelivery = async (payload) => {
    setBusyAction("confirm-delivery");
    setActionError("");
    try {
      const res = await confirmDeliveryDropoffQr(delivery.id, payload);
      if (stopWatchRef.current) {
        stopWatchRef.current();
        stopWatchRef.current = null;
        setIsTrackingGps(false);
      }
      syncUpdated(res.data.delivery);
    } finally {
      setBusyAction("");
    }
  };

  return (
    <Card className="stack-md">
      <div className="row-between">
        <div className="stack-sm">
          <div className="row-wrap">
            <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
            <Badge variant={socketConnected ? "mint" : "neutral"}>
              {socketConnected ? "Socket.IO Live" : "Connecting Realtime"}
            </Badge>
            {delivery.isSharingLocation && (
              <Badge variant="sage">GPS Sharing Active</Badge>
            )}
          </div>
          <h3 style={{ fontSize: "1.15rem" }}>
            {delivery.donation?.title || "Surplus Food Delivery"}
          </h3>
          <p className="text-xs text-muted">
            Delivery ID: <code>{delivery.id}</code>
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          disabled={busyAction === "route"}
          onClick={handleRefreshRoute}
        >
          {busyAction === "route" ? "Updating Route..." : "Refresh Route / ETA"}
        </Button>
      </div>

      {/* 5-Stage Workflow Stepper */}
      <div className="delivery-stepper" role="list" aria-label="Delivery workflow steps">
        {DELIVERY_WORKFLOW_STEPS.map((step, idx) => {
          const isCancelled = delivery.status === "CANCELLED" || delivery.status === "FAILED";
          const completed = !isCancelled && currentStepIdx >= idx;
          const active = !isCancelled && currentStepIdx === idx;
          return (
            <div
              key={step.key}
              role="listitem"
              className={`delivery-step ${
                completed ? "delivery-step--done" : ""
              } ${active ? "delivery-step--active" : ""}`}
            >
              <span className="delivery-step__num">{idx + 1}</span>
              <span className="delivery-step__label">{step.label}</span>
            </div>
          );
        })}
      </div>

      {actionError && (
        <div className="alert-banner alert-banner--terracotta" role="alert">
          <p className="text-sm text-secondary">{actionError}</p>
        </div>
      )}

      <div className="grid-asymmetric">
        <div className="stack-md">
          <div className="grid-2">
            <Card variant="subtle" className="stack-sm">
              <span className="text-xs text-muted">1. Donor Pickup</span>
              <strong className="text-sm">
                {delivery.pickup?.organizationName || "Donor"}
              </strong>
              <p className="text-xs text-secondary">{delivery.pickup?.address}</p>
              {delivery.pickup?.contactPhone && (
                <span className="text-xs text-muted">
                  Contact: {delivery.pickup.contactName} ({delivery.pickup.contactPhone})
                </span>
              )}
            </Card>

            <Card variant="mint" className="stack-sm">
              <span className="text-xs text-muted">2. NGO Drop-Off</span>
              <strong className="text-sm">
                {delivery.dropoff?.organizationName || "Receiving NGO"}
              </strong>
              <p className="text-xs text-secondary">{delivery.dropoff?.address}</p>
              {delivery.dropoff?.contactPhone && (
                <span className="text-xs text-muted">
                  Contact: {delivery.dropoff.contactPerson} ({delivery.dropoff.contactPhone})
                </span>
              )}
            </Card>
          </div>

          <div className="row-between text-xs text-secondary">
            <div className="row-wrap">
              <PackageIcon size={14} />
              <span>
                Quantity:{" "}
                <strong>
                  {delivery.donation?.requestedQuantity}{" "}
                  {delivery.donation?.quantityUnit}
                </strong>
              </span>
            </div>
            <div className="row-wrap">
              <MapPinIcon size={14} />
              <span>
                Volunteer:{" "}
                <strong>
                  {delivery.volunteer?.fullName
                    ? `${delivery.volunteer.fullName} (${delivery.volunteer.vehicleType || "Courier"})`
                    : "Pending Volunteer Acceptance"}
                </strong>
              </span>
            </div>
          </div>

          {/* Live Location Privacy & Consent Controls */}
          {canTrackTransit && (
            <Card variant="subtle" className="stack-sm">
              <div className="row-between">
                <strong className="text-sm">Live Volunteer Location</strong>
                <Badge variant={delivery.isSharingLocation ? "sage" : "neutral"}>
                  {delivery.isSharingLocation ? "Consented & Sharing" : "Sharing Off"}
                </Badge>
              </div>

              {delivery.liveLocation ? (
                <p className="text-xs text-secondary">
                  Current GPS: {delivery.liveLocation.latitude.toFixed(4)},{" "}
                  {delivery.liveLocation.longitude.toFixed(4)} &middot; Updated{" "}
                  {formatDateTime(delivery.liveLocation.updatedAt)}
                </p>
              ) : (
                <p className="text-xs text-muted">
                  {isVolunteer
                    ? "Your GPS coordinates are hidden until you explicitly grant consent below."
                    : "Volunteer has not enabled live location sharing yet or stopped sharing."}
                </p>
              )}

              {gpsError && (
                <div className="alert-banner alert-banner--terracotta" role="alert">
                  <p className="text-xs text-secondary">{gpsError}</p>
                </div>
              )}

              {isVolunteer && (
                <div className="row-wrap">
                  {!delivery.isSharingLocation && !isTrackingGps ? (
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={busyAction === "share-start"}
                      onClick={handleGrantConsentAndShare}
                    >
                      {busyAction === "share-start"
                        ? "Enabling GPS..."
                        : "Share Live Location (Grant Consent)"}
                    </Button>
                  ) : (
                    <Button
                      variant="terracotta"
                      size="sm"
                      disabled={busyAction === "share-stop"}
                      onClick={handleStopLocationSharing}
                    >
                      {busyAction === "share-stop"
                        ? "Stopping..."
                        : "Stop Location Sharing"}
                    </Button>
                  )}
                </div>
              )}
            </Card>
          )}

          {/* Role-Scoped Cryptographic QR Verification Sections */}
          {isDonor && delivery.status !== "ACCEPTED" && (
            <QrCodePanel
              title="Donor Pickup Confirmation QR"
              description="Show this QR code to the assigned volunteer at pickup. It is single-use and proves physical handoff."
              qr={delivery.pickupQr}
              confirmed={delivery.pickupQrStatus?.confirmed}
              usedAt={delivery.pickupQrStatus?.usedAt}
            />
          )}

          {isNgo && delivery.status !== "ACCEPTED" && (
            <QrCodePanel
              title="NGO Delivery Confirmation QR"
              description="Show this QR code to the courier when food arrives at your NGO drop-off. Confirming ends live GPS sharing."
              qr={delivery.deliveryQr}
              confirmed={delivery.deliveryQrStatus?.confirmed}
              usedAt={delivery.deliveryQrStatus?.usedAt}
            />
          )}

          {isVolunteer && delivery.status === "VOLUNTEER_ASSIGNED" && (
            <Card variant="subtle" className="stack-sm">
              <strong className="text-sm">Step 3: Scan Donor Pickup QR</strong>
              <p className="text-xs text-secondary">
                Ask the donor to present their single-use Pickup QR at collection. Raw donation IDs are never accepted.
              </p>
              <QrScannerControl
                purposeLabel="Pickup"
                submitLabel="Verify Pickup QR"
                isBusy={busyAction === "confirm-pickup"}
                onSubmitQr={handleConfirmPickup}
              />
            </Card>
          )}

          {isVolunteer && delivery.status === "PICKUP_CONFIRMED" && (
            <Card variant="mint" className="stack-sm">
              <strong className="text-sm">Step 4: Depart for NGO Drop-Off</strong>
              <p className="text-xs text-secondary">
                Pickup QR has been verified. Mark transit started when heading to {delivery.dropoff?.organizationName}.
              </p>
              <Button
                variant="primary"
                size="sm"
                disabled={busyAction === "start-transit"}
                onClick={handleStartTransit}
              >
                {busyAction === "start-transit"
                  ? "Updating Status..."
                  : "Start Transit (IN_TRANSIT)"}
              </Button>
            </Card>
          )}

          {isVolunteer && delivery.status === "IN_TRANSIT" && (
            <Card variant="subtle" className="stack-sm">
              <strong className="text-sm">Step 5: Scan NGO Delivery QR</strong>
              <p className="text-xs text-secondary">
                Ask the NGO coordinator for their single-use Delivery QR code upon drop-off.
              </p>
              <QrScannerControl
                purposeLabel="Delivery"
                submitLabel="Confirm Delivery QR"
                isBusy={busyAction === "confirm-delivery"}
                onSubmitQr={handleConfirmDelivery}
              />
            </Card>
          )}

          {delivery.status === "DELIVERY_CONFIRMED" && (
            <div className="alert-banner">
              <strong className="text-sm">Delivery Confirmed &amp; Completed</strong>
              <p className="text-xs text-secondary">
                Delivered on {formatDateTime(delivery.deliveredAt)}. Live volunteer location sharing automatically ended upon completion.
              </p>
            </div>
          )}
        </div>

        <DeliveryMap
          title="Live Delivery Route (Leaflet + OpenStreetMap)"
          pickup={delivery.pickup}
          dropoff={delivery.dropoff}
          liveLocation={delivery.liveLocation}
          isSharingLocation={delivery.isSharingLocation}
          routeGeometry={delivery.routeGeometry}
          routeProvider={delivery.routeProvider}
          estimatedDistanceKm={delivery.estimatedDistanceKm}
          estimatedDurationSec={delivery.estimatedDurationSec}
          estimatedArrivalAt={delivery.estimatedArrivalAt}
          etaProvided={delivery.etaProvided}
          fallbackReason={routeMeta?.fallbackReason}
          height="320px"
        />
      </div>
    </Card>
  );
}
