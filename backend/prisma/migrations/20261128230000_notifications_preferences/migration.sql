-- Persist per-user notification preferences in PostgreSQL
ALTER TABLE "User"
ADD COLUMN "notificationPreferences" JSONB;
