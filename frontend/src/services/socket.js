import { io } from "socket.io-client";
import { API_ORIGIN } from "./api.js";

const SOCKET_URL = import.meta.env?.VITE_SOCKET_URL || API_ORIGIN;

let socketInstance = null;

export function getRealtimeSocket() {
  if (typeof window === "undefined") {
    return null;
  }

  if (!socketInstance) {
    socketInstance = io(SOCKET_URL, {
      withCredentials: true,
      autoConnect: true,
      reconnectionAttempts: 8,
      reconnectionDelay: 1500,
    });
  } else if (socketInstance.disconnected) {
    socketInstance.connect();
  }

  return socketInstance;
}

export function disconnectRealtimeSocket() {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}

export function subscribeToDeliveryUpdates(deliveryId, handlers = {}) {
  const socket = getRealtimeSocket();
  if (!socket || !deliveryId) {
    return () => {};
  }

  const handleJoin = () => {
    socket.emit("delivery:join", { deliveryId }, (ack) => {
      if (ack?.ok) {
        handlers.onJoined?.(ack);
      } else if (ack?.error) {
        handlers.onError?.(ack.error);
      }
    });
  };

  const onLocationUpdated = (payload) => {
    if (payload?.deliveryId === deliveryId) {
      handlers.onLocationUpdated?.(payload);
    }
  };

  const onLocationStopped = (payload) => {
    if (payload?.deliveryId === deliveryId) {
      handlers.onLocationStopped?.(payload);
    }
  };

  const onStatusUpdated = (payload) => {
    if (payload?.deliveryId === deliveryId) {
      handlers.onStatusUpdated?.(payload);
    }
  };

  const onRouteUpdated = (payload) => {
    if (payload?.deliveryId === deliveryId) {
      handlers.onRouteUpdated?.(payload);
    }
  };

  const onConnect = () => {
    handlers.onConnectionChange?.(true);
    handleJoin();
  };

  const onDisconnect = () => {
    handlers.onConnectionChange?.(false);
  };

  const onConnectError = (err) => {
    handlers.onConnectionChange?.(false);
    handlers.onError?.(err?.message || "Real-time connection unavailable");
  };

  socket.on("connect", onConnect);
  socket.on("disconnect", onDisconnect);
  socket.on("connect_error", onConnectError);
  socket.on("delivery:location_updated", onLocationUpdated);
  socket.on("delivery:location_stopped", onLocationStopped);
  socket.on("delivery:status_updated", onStatusUpdated);
  socket.on("delivery:route_updated", onRouteUpdated);

  if (socket.connected) {
    handlers.onConnectionChange?.(true);
    handleJoin();
  }

  return () => {
    socket.emit("delivery:leave", { deliveryId });
    socket.off("connect", onConnect);
    socket.off("disconnect", onDisconnect);
    socket.off("connect_error", onConnectError);
    socket.off("delivery:location_updated", onLocationUpdated);
    socket.off("delivery:location_stopped", onLocationStopped);
    socket.off("delivery:status_updated", onStatusUpdated);
    socket.off("delivery:route_updated", onRouteUpdated);
  };
}

export function subscribeToUserNotifications(handlers = {}) {
  const socket = getRealtimeSocket();
  if (!socket) {
    return () => {};
  }

  const onNew = (payload) => {
    handlers.onNewNotification?.(payload);
  };

  const onUnread = (payload) => {
    handlers.onUnreadUpdated?.(payload);
  };

  const onConnect = () => handlers.onConnectionChange?.(true);
  const onDisconnect = () => handlers.onConnectionChange?.(false);

  socket.on("connect", onConnect);
  socket.on("disconnect", onDisconnect);
  socket.on("notification:new", onNew);
  socket.on("notification:unread_updated", onUnread);

  if (socket.connected) {
    handlers.onConnectionChange?.(true);
  }

  return () => {
    socket.off("connect", onConnect);
    socket.off("disconnect", onDisconnect);
    socket.off("notification:new", onNew);
    socket.off("notification:unread_updated", onUnread);
  };
}
