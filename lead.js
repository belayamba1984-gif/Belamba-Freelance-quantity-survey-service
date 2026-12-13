// POST /api/lead - saves a quote request, schedules the reply time, notifies you on Telegram.
import { schedule, weightOf } from "../_lib/schedule.js";
import { tg, fmtEat } from "../_lib/notify.js";
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json" } });
const clip = (v, n) => String(v ?? "").trim().slice(0, n);
async function sha(t) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

const iso = ms => new Date(ms).toISOString();

// Race guard. Two clients who submit at the same moment can both read the same "free" slot.
// After every insert we walk the pending queue in id order; if a lead overlaps an earlier one,
// only that lead is moved to the next free slot. Leads that are already consistent never move.
async function settle(env, nowUtc, off) {
  const { results } = await env.DB.prepare(
    "SELECT id, weight, review_start AS s, review_end AS e FROM leads WHERE status = 'new' AND review_end > ? ORDER BY id"
  ).bind(iso(nowUtc)).all();
  const busy = [], moved = [];
  for (const r of results) {
    let st = Date.parse(r.s), en = Date.parse(r.e);
    if (busy.some(b => st < b.end && en > b.start)) {
      const n = schedule({ nowUtc, weight: r.weight || "medium", busy, daysOff: off });
      st = n.startUtc; en = n.endUtc;
      await env.DB.prepare("UPDATE leads SET review_start=?, review_end=?, reply_by=? WHERE id=?")
        .bind(iso(st), iso(en), iso(n.promiseUtc), r.id).run();
      moved.push({ id: r.id, promiseUtc: n.promiseUtc });
    }
    busy.push({ start: st, end: en });
  }
  return moved;
}

export async function onRequestPost({ request, env }) {
  let d;
  try { d = await request.json(); } catch { return J({ ok: false, error: "bad_json" }, 400); }
  if (d.website) return J({ ok: true }); // honeypot

  const name = clip(d.name, 120), email = clip(d.email, 160), phone = clip(d.phone, 40);
  const scope = clip(d.scope, 4000), estimate = clip(d.estimate, 300), tz = clip(d.tz, 60);
  const sheets = ["1-20", "21-60", "60+", "unsure"].includes(d.sheets) ? d.sheets : "unsure";
  if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !phone || scope.length < 5)
    return J({ ok: false, error: "invalid" }, 400);
  if (!env.DB) return J({ ok: false, error: "no_db" }, 500);

  const iph = await sha((request.headers.get("CF-Connecting-IP") || "") + (env.IP_SALT || "bz"));
  const recent = await env.DB.prepare(
    "SELECT COUNT(*) AS c FROM leads WHERE ip_hash = ? AND created_at > datetime('now','-10 minutes')"
  ).bind(iph).first();
  if (recent && recent.c >= 3) return J({ ok: false, error: "too_many" }, 429);

  // --- reply scheduling ---
  const nowUtc = Date.now();
  const pend = await env.DB.prepare(
    "SELECT review_start AS s, review_end AS e FROM leads WHERE status = 'new' AND review_end > ?"
  ).bind(new Date(nowUtc).toISOString()).all();
  const busy = pend.results.map(r => ({ start: Date.parse(r.s), end: Date.parse(r.e) }));
  const off = await env.DB.prepare("SELECT date FROM days_off").all();
  const weight = weightOf({ sheets, estimate });
  const offDays = new Set(off.results.map(r => r.date));
  let s = schedule({ nowUtc, weight, busy, daysOff: offDays });

  const r = await env.DB.prepare(
    "INSERT INTO leads (name,email,phone,scope,estimate,ip_hash,sheets,tz,weight,review_start,review_end,reply_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)"
  ).bind(name, email, phone, scope, estimate, iph, sheets, tz, weight, iso(s.startUtc), iso(s.endUtc), iso(s.promiseUtc)).run();
  const id = r.meta.last_row_id;

  // Resolve any simultaneous-request collision, then read back this lead's FINAL stored times
  // (another request may have moved it a moment ago), so the client is told exactly what is stored.
  const moved = await settle(env, nowUtc, offDays);
  const row = await env.DB.prepare("SELECT review_start AS a, review_end AS b, reply_by AS p FROM leads WHERE id = ?").bind(id).first();
  s = { startUtc: Date.parse(row.a), endUtc: Date.parse(row.b), promiseUtc: Date.parse(row.p) };
  const others = moved.filter(m => m.id !== id);
  if (others.length)
    await tg(env, "Two requests arrived at the same moment and the schedule was corrected. If these clients already saw a different time, email them the new one:\n" +
      others.map(m => `#${m.id}: ${fmtEat(m.promiseUtc)} (Addis Ababa)`).join("\n"));

  await tg(env, `New lead #${id} (${weight})\n${name}\n${email} | ${phone}\n` +
    (tz ? `Client time zone: ${tz}\n` : "") + (estimate ? `${estimate}\n` : "") +
    `Reply due by: ${fmtEat(s.promiseUtc)} (Addis Ababa)\nReview slot: ${fmtEat(s.startUtc)} to ${fmtEat(s.endUtc)}\n\n${scope.slice(0, 1200)}`);

  return J({ ok: true, id, replyBy: iso(s.promiseUtc) });
}
