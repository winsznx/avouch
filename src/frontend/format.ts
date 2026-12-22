import { longDate, shortDate, zonedDate, zonedTime } from "../core/dates";
import type { EvidenceRef } from "../core/types";

export function hours(seconds: number): string {
  const value = Math.round((seconds / 3600) * 100) / 100;
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0$/, "");
}

export function weekRange(weekStart: string, weekEnd: string): string {
  return `${shortDate(weekStart)} to ${shortDate(weekEnd)}`;
}

export function longRange(weekStart: string, weekEnd: string): string {
  return `${longDate(weekStart)} to ${longDate(weekEnd)}`;
}

export function dateTime(instant: string, timeZone: string): string {
  const date = zonedDate(instant, timeZone);
  return `${shortDate(date)} ${date.slice(0, 4)}, ${zonedTime(instant, timeZone)}`;
}

export function dateOnly(instant: string, timeZone: string): string {
  const date = zonedDate(instant, timeZone);
  return `${shortDate(date)} ${date.slice(0, 4)}`;
}

export function evidenceLabel(ref: EvidenceRef, timeZone: string): string {
  return `${ref.title}, ${zonedTime(ref.at, timeZone)}`;
}

export function percent(share: number): string {
  return `${Math.round(share * 100)}%`;
}

export function daysSince(instant: string, now: number = Date.now()): number {
  return Math.floor((now - new Date(instant).getTime()) / 86_400_000);
}

export function parseHours(input: string): number | null | "invalid" {
  const trimmed = input.trim().replace(",", ".");
  if (trimmed === "") return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0 || value > 24) return "invalid";
  return Math.round(value * 3600);
}

export function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}
