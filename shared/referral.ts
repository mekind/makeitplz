/** Launch-channel tags for `?ref=`. Only these are counted. */
export const REFERRAL_CHANNELS = [
  { id: "x", label: "X" },
  { id: "th", label: "Threads" },
  { id: "dq", label: "Disquiet" },
  { id: "dc", label: "DCInside" },
  { id: "cl", label: "Clien" },
  { id: "gn", label: "GeekNews" },
] as const;

export type ReferralChannelId = (typeof REFERRAL_CHANNELS)[number]["id"];
/** Known launch tags plus visits with no allowed ?ref=. */
export type VisitChannelId = ReferralChannelId | "direct";

const CHANNEL_IDS = new Set<string>(REFERRAL_CHANNELS.map((item) => item.id));

export function isReferralChannel(value: unknown): value is ReferralChannelId {
  return typeof value === "string" && CHANNEL_IDS.has(value);
}

export function isAdminPath(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

/** One public visit per tab. Admin screens are not counted. */
export function visitChannelToCount(
  pathname: string,
  search: string,
  alreadyCounted: boolean,
): VisitChannelId | null {
  if (alreadyCounted || isAdminPath(pathname)) return null;
  return parseReferralChannel(new URLSearchParams(search).get("ref")) ?? "direct";
}

export function parseReferralChannel(raw: string | null | undefined): ReferralChannelId | null {
  if (!raw) return null;
  const tag = raw.trim().toLowerCase();
  return isReferralChannel(tag) ? tag : null;
}

export function referralLabel(id: ReferralChannelId): string {
  return REFERRAL_CHANNELS.find((item) => item.id === id)?.label ?? id;
}

export interface ReferralDayCount {
  day: string;
  count: number;
}

export interface ReferralChannelStats {
  id: ReferralChannelId;
  label: string;
  /** Sum across every stored KST day (not just the compact window). */
  total: number;
  days: ReferralDayCount[];
}

export interface ReferralStatsResponse {
  /** Compact recent KST days for the breakdown columns (newest first). */
  days: string[];
  channels: ReferralChannelStats[];
}
