import { prisma } from "../config/database.js";
import { emitUserEvent } from "../realtime/socket.js";
import { AppError } from "../utils/AppError.js";

export const DEFAULT_NOTIFICATION_PREFERENCES = {
  requestUpdates: true,
  deliveryUpdates: true,
  expiryAlerts: true,
  verificationUpdates: true,
  realtimeSocket: true,
};

export function normalizeNotificationPreferences(raw) {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_NOTIFICATION_PREFERENCES };
  }
  return {
    requestUpdates:
      raw.requestUpdates !== undefined
        ? Boolean(raw.requestUpdates)
        : DEFAULT_NOTIFICATION_PREFERENCES.requestUpdates,
    deliveryUpdates:
      raw.deliveryUpdates !== undefined
        ? Boolean(raw.deliveryUpdates)
        : DEFAULT_NOTIFICATION_PREFERENCES.deliveryUpdates,
    expiryAlerts:
      raw.expiryAlerts !== undefined
        ? Boolean(raw.expiryAlerts)
        : DEFAULT_NOTIFICATION_PREFERENCES.expiryAlerts,
    verificationUpdates:
      raw.verificationUpdates !== undefined
        ? Boolean(raw.verificationUpdates)
        : DEFAULT_NOTIFICATION_PREFERENCES.verificationUpdates,
    realtimeSocket:
      raw.realtimeSocket !== undefined
        ? Boolean(raw.realtimeSocket)
        : DEFAULT_NOTIFICATION_PREFERENCES.realtimeSocket,
  };
}

export function shouldSendNotificationType(prefs, type) {
  const normalized = normalizeNotificationPreferences(prefs);
  if (type === "REQUEST_UPDATE" || type === "DONATION_MATCH") {
    return normalized.requestUpdates;
  }
  if (type === "DELIVERY_STATUS") {
    return normalized.deliveryUpdates;
  }
  if (type === "EXPIRY_ALERT") {
    return normalized.expiryAlerts;
  }
  if (type === "VERIFICATION_UPDATE") {
    return normalized.verificationUpdates;
  }
  return true;
}

export function serializeNotification(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.userId,
    type: row.type,
    title: row.title,
    message: row.message,
    referenceType: row.referenceType ?? null,
    referenceId: row.referenceId ?? null,
    isRead: Boolean(row.isRead),
    readAt: row.readAt ?? null,
    createdAt: row.createdAt,
  };
}

/**
 * Persist notification records inside an active transaction or DB handle while
 * respecting recipient notification preferences. Returns created records with
 * user preferences attached so callers can broadcast over Socket.IO right after commit.
 */
export async function createNotificationsInTx(tx, entries = []) {
  const cleanEntries = entries.filter((e) => e && e.userId);
  if (cleanEntries.length === 0 || !tx.notification) {
    return [];
  }

  const prefByUserId = new Map();
  if (typeof tx.user?.findMany === "function") {
    const uniqueUserIds = [...new Set(cleanEntries.map((e) => e.userId))];
    try {
      const users = await tx.user.findMany({
        where: { id: { in: uniqueUserIds } },
        select: { id: true, notificationPreferences: true },
      });
      for (const u of users) {
        prefByUserId.set(
          u.id,
          normalizeNotificationPreferences(u.notificationPreferences)
        );
      }
    } catch {
      // Narrow test doubles may not support notificationPreferences select/findMany
    }
  }

  const allowedEntries = cleanEntries.filter((entry) => {
    const prefs = prefByUserId.get(entry.userId);
    return !prefs || shouldSendNotificationType(prefs, entry.type);
  });

  if (allowedEntries.length === 0) {
    return [];
  }

  const createdRecords = [];
  if (typeof tx.notification.create === "function") {
    for (const item of allowedEntries) {
      const created = await tx.notification.create({
        data: {
          userId: item.userId,
          type: item.type || "SYSTEM",
          title: item.title,
          message: item.message,
          referenceType: item.referenceType ?? null,
          referenceId: item.referenceId ?? null,
        },
      });
      createdRecords.push({
        record: serializeNotification(created) || {
          ...item,
          id: created?.id ?? undefined,
          isRead: false,
          readAt: null,
          createdAt: created?.createdAt ?? new Date(),
        },
        prefs:
          prefByUserId.get(item.userId) ||
          normalizeNotificationPreferences(null),
      });
    }
  } else if (typeof tx.notification.createMany === "function") {
    await tx.notification.createMany({ data: allowedEntries });
    for (const item of allowedEntries) {
      createdRecords.push({
        record: {
          ...item,
          isRead: false,
          readAt: null,
          createdAt: new Date(),
        },
        prefs:
          prefByUserId.get(item.userId) ||
          normalizeNotificationPreferences(null),
      });
    }
  }

  return createdRecords;
}

/**
 * Broadcast persisted notifications to authenticated users' Socket.IO rooms
 * together with accurate unread notification counts.
 */
export async function broadcastPersistedNotifications(createdRecords = [], db = prisma) {
  if (!Array.isArray(createdRecords) || createdRecords.length === 0) {
    return;
  }

  const unreadCache = new Map();

  for (const item of createdRecords) {
    const notif = item.record || item;
    const prefs = item.prefs || DEFAULT_NOTIFICATION_PREFERENCES;
    if (!notif?.userId || prefs.realtimeSocket === false) {
      continue;
    }

    let unreadCount = unreadCache.get(notif.userId);
    if (unreadCount === undefined && typeof db.notification?.count === "function") {
      try {
        unreadCount = await db.notification.count({
          where: { userId: notif.userId, isRead: false },
        });
        unreadCache.set(notif.userId, unreadCount);
      } catch {
        unreadCount = undefined;
      }
    }

    emitUserEvent(notif.userId, "notification:new", {
      notification: notif,
      ...(unreadCount !== undefined ? { unreadCount } : {}),
    });
  }
}

function buildPaginationMeta(total, page, limit) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    total,
    page,
    limit,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1,
  };
}

export async function listUserNotifications(user, query = {}, db = prisma) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 20);

  const where = {
    userId: user.id,
    ...(query.unreadOnly ? { isRead: false } : {}),
    ...(query.type && query.type !== "ALL" ? { type: query.type } : {}),
  };

  const [rows, total, unreadCount] = await Promise.all([
    db.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    db.notification.count({ where }),
    db.notification.count({ where: { userId: user.id, isRead: false } }),
  ]);

  return {
    notifications: rows.map(serializeNotification),
    unreadCount,
    pagination: buildPaginationMeta(total, page, limit),
  };
}

export async function getUnreadNotificationCount(user, db = prisma) {
  const unreadCount = await db.notification.count({
    where: { userId: user.id, isRead: false },
  });
  return { unreadCount };
}

export async function markNotificationAsRead(user, notificationId, db = prisma) {
  const existing = await db.notification.findUnique({
    where: { id: notificationId },
  });

  if (!existing) {
    throw AppError.notFound("Notification not found");
  }

  if (existing.userId !== user.id) {
    throw AppError.forbidden(
      "You cannot modify another user's notifications"
    );
  }

  const now = new Date();
  const updated = existing.isRead
    ? existing
    : await db.notification.update({
        where: { id: notificationId },
        data: { isRead: true, readAt: now },
      });

  const unreadCount = await db.notification.count({
    where: { userId: user.id, isRead: false },
  });

  emitUserEvent(user.id, "notification:unread_updated", { unreadCount });

  return {
    notification: serializeNotification(updated),
    unreadCount,
  };
}

export async function markAllNotificationsAsRead(user, db = prisma) {
  const now = new Date();
  const res = await db.notification.updateMany({
    where: { userId: user.id, isRead: false },
    data: { isRead: true, readAt: now },
  });

  emitUserEvent(user.id, "notification:unread_updated", { unreadCount: 0 });

  return {
    updatedCount: res.count ?? 0,
    unreadCount: 0,
  };
}

export async function getNotificationPreferences(user, db = prisma) {
  const record = await db.user.findUnique({
    where: { id: user.id },
    select: { id: true, notificationPreferences: true },
  });

  if (!record) {
    throw AppError.notFound("User not found");
  }

  return normalizeNotificationPreferences(record.notificationPreferences);
}

export async function updateNotificationPreferences(user, input, db = prisma) {
  const current = await getNotificationPreferences(user, db);
  const nextPrefs = normalizeNotificationPreferences({
    ...current,
    ...input,
  });

  const updated = await db.user.update({
    where: { id: user.id },
    data: { notificationPreferences: nextPrefs },
    select: { id: true, notificationPreferences: true },
  });

  return normalizeNotificationPreferences(updated.notificationPreferences);
}
