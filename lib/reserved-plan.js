import { createHash } from "node:crypto";

export const reservedPlanPrefix = "reserved-plan#";
export const reservedPlans = ["basic", "yearly", "lifetime"];

export function reservationKey(value) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return reservedPlanPrefix + createHash("sha256").update(email).digest("hex");
}
