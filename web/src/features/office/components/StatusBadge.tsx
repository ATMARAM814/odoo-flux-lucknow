import React from "react";
import { formatLabel } from "../utils";

const MAP: Record<string, string> = {
  // Enquiries
  new: "info",
  contacted: "warn",
  trial_requested: "accent",
  trial_completed: "info",
  converted: "ok",
  closed: "muted",
  // Docs
  missing: "bad",
  partial: "warn",
  received: "info",
  verified: "ok",
  rejected: "bad",
  // Invoices / Enrollments
  unpaid: "bad",
  paid: "ok",
  void: "muted",
  active: "ok",
  completed: "info",
  cancelled: "bad",
  paused: "warn",
  // Lessons
  booked: "info",
  late_cancelled: "warn",
  needs_rebooking: "bad",
};

export function StatusBadge({ value }: { value: string }) {
  const tone = MAP[value.toLowerCase()] || "muted";
  return <span className={`fg-badge fg-badge-${tone}`}>{formatLabel(value)}</span>;
}
