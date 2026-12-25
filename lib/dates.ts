export function today(timeZone = "Africa/Casablanca") {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
function iso(d: Date) {
  return d.toISOString().slice(0, 10);
}
export function shift(s: string, n: number) {
  return iso(new Date(Date.parse(s) + 86400000 * n));
}
export function weekStart(s: string) {
  return shift(s, -((new Date(s).getUTCDay() + 1) % 7));
}
function boundary(year: number, month: number, day: number) {
  return iso(
    new Date(
      Date.UTC(year, month, Math.min(day, new Date(Date.UTC(year, month + 1, 0)).getUTCDate())),
    ),
  );
}
export function cycle(s: string, day: number) {
  const [y, m] = s.split("-").map(Number);
  const month = s < boundary(y, m - 1, day) ? m - 2 : m - 1;
  return { start: boundary(y, month, day), end: shift(boundary(y, month + 1, day), -1) };
}
export function fmt(
  s: string,
  opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" },
) {
  return new Date(s).toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });
}
export function between(d: string, start: string, end: string) {
  return d >= start && d <= end;
}
