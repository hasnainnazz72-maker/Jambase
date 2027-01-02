export const UTC_DISPLAY_FORMAT = 'YYYY-MM-DD HH:mm:ss UTC';

let serverClockOffsetMs = 0;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * Synchronize client UTC display clock with the authoritative server UTC timestamp.
 * Only applies valid finite timestamps; safe to call on both client and server.
 */
export function syncServerClock(serverUtc?: number | string | null): void {
  if (serverUtc === null || serverUtc === undefined || serverUtc === '') return;
  let serverMs = NaN;
  if (typeof serverUtc === 'number') {
    serverMs = serverUtc;
  } else {
    const parsed = parseUtcDate(serverUtc);
    serverMs = parsed ? parsed.getTime() : NaN;
  }
  if (Number.isFinite(serverMs)) {
    serverClockOffsetMs = serverMs - Date.now();
  }
}

export function getServerClockOffsetMs(): number {
  return serverClockOffsetMs;
}

export function getSyncedUtcNowMs(): number {
  return Date.now() + serverClockOffsetMs;
}

export function getSyncedUtcNow(): Date {
  return new Date(getSyncedUtcNowMs());
}

/**
 * Returns the current UTC timestamp as a canonical ISO-8601 string (ending in "Z").
 */
export function nowUtcIso(): string {
  return new Date().toISOString();
}

/**
 * Parses timestamps consistently as UTC regardless of device/OS timezone.
 * - Date-only "YYYY-MM-DD" strings parse to 00:00:00 UTC without local shifting.
 * - Space-separated "YYYY-MM-DD HH:mm:ss" (with optional fractional seconds / "UTC")
 *   strings are explicitly treated as UTC.
 */
export function parseUtcDate(input?: Date | string | number | null): Date | null {
  if (input === null || input === undefined || input === '') return null;
  if (input instanceof Date) {
    return Number.isFinite(input.getTime()) ? input : null;
  }
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null;
    const d = new Date(input);
    return Number.isFinite(d.getTime()) ? d : null;
  }
  const raw = String(input).trim();
  if (!raw) return null;

  // Date-only "YYYY-MM-DD" or "YYYY-MM-DD UTC"
  const dateOnlyMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:\s+UTC)?$/i);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    const d = new Date(Date.UTC(year, month - 1, day, 0, 0, 0));
    if (
      d.getUTCFullYear() !== year ||
      d.getUTCMonth() !== month - 1 ||
      d.getUTCDate() !== day
    ) {
      return null;
    }
    return d;
  }

  // Space-separated "YYYY-MM-DD HH:mm:ss(.sss)? (UTC)?" -> force UTC ISO
  const spaceDateTimeMatch = raw.match(
    /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(?:\s*UTC)?$/i
  );
  if (spaceDateTimeMatch) {
    const timePart = spaceDateTimeMatch[2].length === 5
      ? `${spaceDateTimeMatch[2]}:00`
      : spaceDateTimeMatch[2];
    const d = new Date(`${spaceDateTimeMatch[1]}T${timePart}Z`);
    return Number.isFinite(d.getTime()) ? d : null;
  }

  // ISO-8601 or other standard timestamp string
  const d = new Date(raw);
  return Number.isFinite(d.getTime()) ? d : null;
}

/**
 * Formats any timestamp in the universal MNG Music standard:
 * "YYYY-MM-DD HH:mm:ss UTC"
 */
export function formatUtcDateTime(
  input?: Date | string | number | null,
  fallback = 'N/A'
): string {
  const d = parseUtcDate(input);
  if (!d) return fallback;
  const year = d.getUTCFullYear();
  const month = pad2(d.getUTCMonth() + 1);
  const day = pad2(d.getUTCDate());
  const hours = pad2(d.getUTCHours());
  const mins = pad2(d.getUTCMinutes());
  const secs = pad2(d.getUTCSeconds());
  return `${year}-${month}-${day} ${hours}:${mins}:${secs} UTC`;
}

/**
 * Formats a date-only value as "YYYY-MM-DD UTC" (used for values that have no time-of-day,
 * such as bank deposit dates, APK release dates, or system notice dates).
 */
export function formatUtcDate(
  input?: Date | string | number | null,
  fallback = 'N/A'
): string {
  const d = parseUtcDate(input);
  if (!d) return fallback;
  const year = d.getUTCFullYear();
  const month = pad2(d.getUTCMonth() + 1);
  const day = pad2(d.getUTCDate());
  return `${year}-${month}-${day} UTC`;
}

/**
 * Returns the canonical UTC date key "YYYY-MM-DD" (for date inputs, cycle keys, filenames).
 */
export function getUtcDateKey(input?: Date | string | number | null): string {
  const d = input === undefined ? getSyncedUtcNow() : parseUtcDate(input);
  if (!d) return getUtcDateKey(getSyncedUtcNow());
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/**
 * Returns current synced UTC timestamp formatted as "YYYY-MM-DD HH:mm:ss UTC".
 */
export function formatUtcNow(): string {
  return formatUtcDateTime(getSyncedUtcNow());
}

/**
 * Returns "HH:mm:ss" remaining until the next 00:00:00 UTC cycle reset,
 * synced to authoritative server UTC when available.
 */
export function getUtcCountdownToNextDay(nowInput?: Date | string | number): string {
  const now = nowInput === undefined ? getSyncedUtcNow() : (parseUtcDate(nowInput) || getSyncedUtcNow());
  const nextUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0);
  const diffMs = Math.max(0, nextUtc - now.getTime());
  const hours = Math.floor(diffMs / 3600000);
  const mins = Math.floor((diffMs % 3600000) / 60000);
  const secs = Math.floor((diffMs % 60000) / 1000);
  return `${pad2(hours)}:${pad2(mins)}:${pad2(secs)}`;
}
