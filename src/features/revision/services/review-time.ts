/** Midnight on a future learner-local calendar day, including offset/DST changes. */
export function nextReviewDay(now: Date, days: number, timezone: string) {
  let zone = timezone;
  try { new Intl.DateTimeFormat("en-US", { timeZone: zone }).format(now); } catch { zone = "UTC"; }
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const get = (type: string) => Number(parts.find(p => p.type === type)!.value);
  const target = Date.UTC(get("year"), get("month") - 1, get("day") + days);
  let utc = target;
  for (let i = 0; i < 4; i++) {
    const local = new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(new Date(utc));
    const n = (t: string) => Number(local.find(p => p.type === t)!.value);
    const wall = Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second"));
    const delta = target - wall;
    utc += delta;
    if (!delta) break;
  }
  return new Date(utc);
}
