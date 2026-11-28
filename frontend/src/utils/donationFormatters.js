export const CATEGORY_LABELS = {
  COOKED_MEALS: "Cooked Meals",
  BAKERY_PRODUCE: "Bakery & Produce",
  PACKAGED_STAPLES: "Packaged Staples",
  DAIRY_BEVERAGES: "Dairy & Beverages",
  OTHER: "Other Surplus",
};

export const STORAGE_LABELS = {
  HOT_INSULATED: "Hot Insulated (> 60°C)",
  REFRIGERATED: "Refrigerated (4°C)",
  FROZEN: "Frozen (-18°C)",
  AMBIENT: "Ambient / Dry",
};

export const DONATION_STATUS_META = {
  AVAILABLE: { label: "Available", variant: "mint" },
  REQUESTED: { label: "Requested", variant: "sage" },
  ACCEPTED: { label: "Accepted", variant: "forest" },
  ASSIGNED: { label: "Assigned", variant: "sage" },
  PICKED_UP: { label: "Picked Up", variant: "sage" },
  IN_TRANSIT: { label: "In Transit", variant: "sage" },
  DELIVERED: { label: "Delivered", variant: "mint" },
  CANCELLED: { label: "Cancelled", variant: "neutral" },
  EXPIRED: { label: "Expired", variant: "terracotta" },
};

export const REQUEST_STATUS_META = {
  PENDING: { label: "Pending Donor Review", variant: "sage" },
  APPROVED: { label: "Accepted", variant: "mint" },
  REJECTED: { label: "Rejected", variant: "neutral" },
  CANCELLED: { label: "Cancelled", variant: "neutral" },
  COMPLETED: { label: "Completed", variant: "forest" },
};

export const VERIFICATION_STATUS_META = {
  PENDING: { label: "Pending Review", variant: "sage" },
  VERIFIED: { label: "Verified", variant: "mint" },
  REJECTED: { label: "Rejected", variant: "terracotta" },
};

export const REPORT_REASON_LABELS = {
  FOOD_SAFETY_CONCERN: "Food Safety / Temperature Concern",
  MISLEADING_DESCRIPTION: "Misleading Description or Quantity",
  EXPIRED_OR_SPOILED: "Expired or Spoiled Items",
  SUSPECTED_FRAUD: "Suspected Fraud / Misuse",
  HYGIENE_ISSUE: "Packaging or Hygiene Issue",
  OTHER: "Other Compliance Issue",
};

export const REPORT_STATUS_META = {
  OPEN: { label: "Open", variant: "terracotta" },
  UNDER_REVIEW: { label: "Under Review", variant: "sage" },
  RESOLVED_VALID: { label: "Resolved (Valid)", variant: "forest" },
  DISMISSED: { label: "Dismissed", variant: "neutral" },
};

export const DELIVERY_STATUS_META = {
  ACCEPTED: { label: "Accepted (Awaiting Volunteer)", variant: "mint" },
  VOLUNTEER_ASSIGNED: { label: "Volunteer Assigned", variant: "sage" },
  PICKUP_CONFIRMED: { label: "Pickup Confirmed (QR)", variant: "sage" },
  IN_TRANSIT: { label: "In Transit", variant: "forest" },
  DELIVERY_CONFIRMED: { label: "Delivery Confirmed (QR)", variant: "forest" },
  FAILED: { label: "Delivery Failed", variant: "terracotta" },
  CANCELLED: { label: "Cancelled", variant: "neutral" },
};

export const DELIVERY_WORKFLOW_STEPS = [
  { key: "ACCEPTED", label: "Accepted" },
  { key: "VOLUNTEER_ASSIGNED", label: "Volunteer Assigned" },
  { key: "PICKUP_CONFIRMED", label: "Pickup Confirmed" },
  { key: "IN_TRANSIT", label: "In Transit" },
  { key: "DELIVERY_CONFIRMED", label: "Delivery Confirmed" },
];

export function formatDurationSec(seconds) {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) {
    return "—";
  }
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) {
    return `${mins} min`;
  }
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

export const SAFETY_CHECKLIST_LABELS = [
  {
    key: "hygienicallyPrepared",
    label: "Food was prepared and handled in clean, hygienic conditions",
  },
  {
    key: "sealedPackaging",
    label: "Items are packed in clean, food-grade sealed containers",
  },
  {
    key: "storedAtSafeTemp",
    label: "Batch has been maintained at the declared storage temperature",
  },
  {
    key: "withinSafeWindow",
    label: "Safe-consumption deadline accurately reflects freshness window",
  },
];

export function formatDateTime(isoString) {
  if (!isoString) return "—";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function toDateTimeLocalValue(dateInput) {
  const date = dateInput ? new Date(dateInput) : new Date();
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
