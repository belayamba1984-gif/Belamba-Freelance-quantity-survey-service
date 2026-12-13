// GET  /api/admin  -> leads + days off        (Authorization: Bearer <ADMIN_TOKEN>)
// POST /api/admin  -> {id,status,notes} | {action:"dayoff",date} | {action:"dayoff_remove",date} | {action:"today_off"}
import { schedule, EAT } from "../_lib/schedule.js";
import { tg, fmtEat } from "../_lib/notify.js";
import { STAGES, amounts } from "../_lib/project.js";
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const STATUS = ["new", "contacted", "quoted", "won", "lost"];
function authed(req, env) {
  const h = req.headers.get("authorization") || "";
  const t = h.startsWith("Bearer ") ? h.slice(7) : "";
  const a = env.ADMIN_TOKEN || "";
  if (!a || t.length !== a.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ t.charCodeAt(i);
  return x === 0;
}
const validDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
const todayEat = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);

async function daysOff(env) {
  const r = await env.DB.prepare("SELECT date FROM days_off WHERE date >= ? ORDER BY date").bind(todayEat()).all();
  return r.results.map(x => x.date);
}
// Re-plans ONLY the leads that a change really affects (a slot that now falls on a day off or a Sunday,
// or that collides with a lead that had to move). Every other lead keeps the exact time already promised.
async function reschedule(env) {
  const now = Date.now(), iso = ms => new Date(ms).toISOString(), eatDay = ms => new Date(ms + EAT).toISOString().slice(0, 10);
  const off = new Set((await env.DB.prepare("SELECT date FROM days_off").all()).results.map(r => r.date));
  const { results } = await env.DB.prepare(
    "SELECT id,name,weight,review_start AS s,review_end AS e FROM leads WHERE status = 'new' AND review_end > ? ORDER BY id"
  ).bind(iso(now)).all();
  const busy = [], changed = [];
  for (const r of results) {
    let st = Date.parse(r.s), en = Date.parse(r.e);
    const invalid = new Date(st + EAT).getUTCDay() === 0 || off.has(eatDay(st)) || off.has(eatDay(en)) ||
      busy.some(b => st < b.end && en > b.start);
    if (invalid) {
      const n = schedule({ nowUtc: now, weight: r.weight || "medium", busy, daysOff: off });
      st = n.startUtc; en = n.endUtc;
      await env.DB.prepare("UPDATE leads SET review_start=?, review_end=?, reply_by=? WHERE id=?")
        .bind(iso(st), iso(en), iso(n.promiseUtc), r.id).run();
      changed.push({ id: r.id, name: r.name, promiseUtc: n.promiseUtc });
    }
    busy.push({ start: st, end: en });
  }
  if (changed.length)
    await tg(env, "Schedule updated. Email these clients about the new reply time:\n" +
      changed.slice(0, 15).map(p => `#${p.id} ${p.name}: ${fmtEat(p.promiseUtc)}`).join("\n"));
  return changed.length;
}

export async function onRequestGet({ request, env }) {
  if (!authed(request, env)) return J({ ok: false }, 401);
  const { results } = await env.DB.prepare(
    "SELECT id,created_at,name,email,phone,scope,estimate,status,notes,sheets,tz,weight,reply_by FROM leads ORDER BY id DESC LIMIT 200"
  ).all();
  const pr = await env.DB.prepare("SELECT * FROM projects ORDER BY id DESC LIMIT 100").all();
  const projects = pr.results.map(p => ({ ...p, amounts: amounts(p.total_cents) }));
  return J({ ok: true, leads: results, daysOff: await daysOff(env), projects });
}

const httpsUrl = v => { v = String(v ?? "").trim(); return v === "" || (/^https:\/\/[^\s]{3,480}$/.test(v)) ? v : null; };
function newToken() { const b = new Uint8Array(24); crypto.getRandomValues(b); return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, ""); }

async function projectAction(d, env) {
  const J2 = (o, s = 200) => J(o, s);
  if (d.action === "project_create") {
    const lead = await env.DB.prepare("SELECT id,name,email FROM leads WHERE id = ?").bind(Number(d.lead_id)).first();
    const cents = Math.round(Number(d.total) * 100), title = String(d.title || "").trim().slice(0, 140);
    if (!lead || !title || !Number.isFinite(cents) || cents <= 0 || cents > 5e7) return J2({ ok: false, error: "invalid" }, 400);
    const token = newToken();
    const r = await env.DB.prepare("INSERT INTO projects (lead_id,token,title,client_name,client_email,total_cents) VALUES (?,?,?,?,?,?)")
      .bind(lead.id, token, title, lead.name, lead.email, cents).run();
    await env.DB.prepare("UPDATE leads SET status = 'won' WHERE id = ?").bind(lead.id).run();
    return J2({ ok: true, id: r.meta.last_row_id, portalPath: "/portal.html?t=" + token });
  }
  const id = Number(d.id);
  const p = await env.DB.prepare("SELECT * FROM projects WHERE id = ?").bind(id).first();
  if (!p) return J2({ ok: false, error: "not_found" }, 404);

  if (d.action === "project_pay") {
    const n = Number(d.n);
    if (![1, 2, 3].includes(n)) return J2({ ok: false, error: "invalid" }, 400);
    const paid = [p.paid1, p.paid2, p.paid3];
    if (d.on) {
      if (paid[n - 1]) return J2({ ok: true });
      if (n > 1 && !paid[n - 2]) return J2({ ok: false, error: "previous_stage_unpaid" }, 400);
      paid[n - 1] = new Date().toISOString();
    } else {
      if (n < 3 && paid[n]) return J2({ ok: false, error: "later_stage_paid" }, 400);
      paid[n - 1] = null;
    }
    let stage = p.stage;
    if (paid[2]) stage = "delivered";
    else if (stage === "delivered") stage = "final_payment_due";
    else if (paid[0] && stage === "awaiting_deposit") stage = "in_progress";
    else if (!paid[0]) stage = "awaiting_deposit";
    await env.DB.prepare("UPDATE projects SET paid1=?, paid2=?, paid3=?, stage=? WHERE id=?").bind(paid[0], paid[1], paid[2], stage, id).run();
    return J2({ ok: true, stage });
  }

  if (d.action === "project_update") {
    const draft = httpsUrl(d.draft_url), del = httpsUrl(d.delivery_url);
    if (draft === null || del === null) return J2({ ok: false, error: "url_must_be_https" }, 400);
    let stage = p.stage;
    if (d.stage !== undefined) {
      if (!STAGES.includes(d.stage)) return J2({ ok: false, error: "invalid_stage" }, 400);
      if (d.stage === "delivered" && !p.paid3) return J2({ ok: false, error: "final_payment_not_received" }, 400);
      stage = d.stage;
    }
    await env.DB.prepare("UPDATE projects SET stage=?, draft_url=?, delivery_url=?, message=? WHERE id=?")
      .bind(stage, draft, del, String(d.message ?? "").slice(0, 1000), id).run();
    return J2({ ok: true });
  }
  return J2({ ok: false, error: "unknown_action" }, 400);
}

export async function onRequestPost({ request, env }) {
  if (!authed(request, env)) return J({ ok: false }, 401);
  let d; try { d = await request.json(); } catch { return J({ ok: false }, 400); }

  if (d.action === "dayoff" || d.action === "today_off" || d.action === "dayoff_remove") {
    const date = d.action === "today_off" ? todayEat() : String(d.date || "");
    if (!validDate(date)) return J({ ok: false, error: "invalid_date" }, 400);
    if (d.action === "dayoff_remove") await env.DB.prepare("DELETE FROM days_off WHERE date = ?").bind(date).run();
    else await env.DB.prepare("INSERT OR IGNORE INTO days_off (date) VALUES (?)").bind(date).run();
    const moved = await reschedule(env);
    return J({ ok: true, moved, daysOff: await daysOff(env) });
  }

  if (typeof d.action === "string" && d.action.startsWith("project_")) return projectAction(d, env);

  const id = Number(d.id);
  if (!Number.isInteger(id) || !STATUS.includes(d.status)) return J({ ok: false, error: "invalid" }, 400);
  await env.DB.prepare("UPDATE leads SET status = ?, notes = ? WHERE id = ?")
    .bind(d.status, String(d.notes ?? "").slice(0, 2000), id).run();
  return J({ ok: true });
}
