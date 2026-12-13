// Reply-time scheduler. All "local" times are Addis Ababa (UTC+3, no daylight saving).
export const MIN = 60e3, DAY = 864e5, EAT = 3 * 3600e3;
export const CFG = {
  open: 8 * 60,          // 08:00 work starts
  close: 20 * 60,        // 20:00 work ends
  bufferMin: 60,         // safety margin added to the time promised to the client
  writeMin: 30,          // time to write the reply email after the review
  capMin: 8 * 60,        // max scheduled minutes per day (after the first slot of the day)
  reviewHours: { light: 3, medium: 5, heavy: 7 }
};
const toLocal = u => u + EAT, toUtc = l => l - EAT;
const dayStart = t => t - (((t % DAY) + DAY) % DAY);
const key = t => new Date(t).toISOString().slice(0, 10);
const minOfDay = t => Math.floor((t - dayStart(t)) / MIN);

export function weightOf({ sheets, estimate }) {
  if (sheets === "60+" || /G\+(?:9|[1-9]\d)\b/.test(String(estimate || ""))) return "heavy";
  if (sheets === "1-20") return "light";
  return "medium"; // 21-60 or "not sure"
}

export function schedule({ nowUtc, weight, busy = [], daysOff = new Set() }) {
  const dur = (CFG.reviewHours[weight] || CFG.reviewHours.medium) * 60 * MIN + CFG.writeMin * MIN;
  const latestEnd = (CFG.close - CFG.bufferMin) * MIN;
  const load = k => busy.reduce((s, b) => (key(toLocal(b.start)) === k ? s + (b.end - b.start) : s), 0);
  let t = toLocal(Math.max(nowUtc, ...busy.map(b => b.end)));
  t = Math.ceil(t / (15 * MIN)) * 15 * MIN;
  for (let i = 0; i < 400; i++) {
    const ds = dayStart(t), k = key(t), m = minOfDay(t), nextDay = ds + DAY + CFG.open * MIN;
    if (new Date(t).getUTCDay() === 0 || daysOff.has(k) || m >= CFG.close) { t = nextDay; continue; }
    if (m < CFG.open) t = ds + CFG.open * MIN;
    const l = load(k);
    if (t + dur > ds + latestEnd || (l > 0 && l + dur > CFG.capMin * MIN)) { t = nextDay; continue; }
    return { startUtc: toUtc(t), endUtc: toUtc(t + dur), promiseUtc: toUtc(t + dur + CFG.bufferMin * MIN) };
  }
  throw new Error("no slot found");
}

export function rescheduleAll({ nowUtc, leads, daysOff }) {
  const busy = [], out = [];
  for (const l of leads) {
    const s = schedule({ nowUtc, weight: l.weight, busy, daysOff });
    busy.push({ start: s.startUtc, end: s.endUtc });
    out.push({ id: l.id, ...s });
  }
  return out;
}
