/**
 * Pure error mapper and geolocation watcher wrapper so GPS permission denial,
 * unavailable signals, and unsupported environments are handled consistently
 * and tested without silently failing.
 */

export function mapGeolocationError(error) {
  const code = error?.code;

  if (code === 1) {
    return {
      code: "PERMISSION_DENIED",
      denied: true,
      message:
        "Location permission was denied by your browser. You can re-enable GPS permissions in site settings or continue updating pickup/delivery statuses and QR confirmations without live tracking.",
    };
  }

  if (code === 2) {
    return {
      code: "POSITION_UNAVAILABLE",
      denied: false,
      message:
        "GPS position is currently unavailable from your device. Delivery milestones and QR confirmation continue to work normally.",
    };
  }

  if (code === 3) {
    return {
      code: "TIMEOUT",
      denied: false,
      message:
        "GPS location fix timed out. Waiting for next position reading or try again.",
    };
  }

  return {
    code: "GEOLOCATION_ERROR",
    denied: false,
    message:
      error?.message ||
      "Unable to access device location. Continue using manual status updates and QR handoffs.",
  };
}

export function startGeolocationWatch(
  onPosition,
  onError,
  navigatorObj = typeof navigator !== "undefined" ? navigator : null
) {
  if (!navigatorObj || !navigatorObj.geolocation) {
    const unsupported = {
      code: "GEOLOCATION_UNSUPPORTED",
      denied: false,
      message:
        "Browser geolocation is not available in this context. Live GPS sharing requires HTTPS or localhost with browser location support.",
    };
    onError?.(unsupported);
    return () => {};
  }

  const watchId = navigatorObj.geolocation.watchPosition(
    (pos) => {
      const coords = pos?.coords;
      if (
        !coords ||
        typeof coords.latitude !== "number" ||
        typeof coords.longitude !== "number"
      ) {
        return;
      }

      onPosition?.({
        latitude: Number(coords.latitude.toFixed(6)),
        longitude: Number(coords.longitude.toFixed(6)),
        heading:
          typeof coords.heading === "number" && Number.isFinite(coords.heading)
            ? Number(coords.heading.toFixed(1))
            : undefined,
        speedKmh:
          typeof coords.speed === "number" && Number.isFinite(coords.speed)
            ? Number((coords.speed * 3.6).toFixed(1))
            : undefined,
      });
    },
    (err) => {
      onError?.(mapGeolocationError(err));
    },
    {
      enableHighAccuracy: true,
      maximumAge: 5000,
      timeout: 12000,
    }
  );

  return () => {
    navigatorObj.geolocation.clearWatch(watchId);
  };
}
