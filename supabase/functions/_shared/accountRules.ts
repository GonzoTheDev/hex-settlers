// Rules for moderating accounts, shared by the edge functions and covered by tests.

export const SUSPENSION_DAYS = [1, 7, 30] as const;

/** When a suspension of `days` days that starts `now` comes to an end. */
export function suspensionEnd(days: number, now: Date): string {
  return new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
}

/** A ban has no end date. A suspension stops applying once its end date passes. */
export function isRestrictionActive(expiresAt: string | null, now: Date): boolean {
  return expiresAt === null || new Date(expiresAt).getTime() > now.getTime();
}

/** Only other people's non-admin accounts can be banned, suspended or deleted. */
export function canModerate(target: { id: string; isAdmin: boolean }, callerId: string | null): boolean {
  return !target.isAdmin && target.id !== callerId;
}
