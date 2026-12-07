// GET /api/portal?t=<token>  - what the client sees. The token is the secret link.
import { portalView } from "../_lib/project.js";
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export async function onRequestGet({ request, env }) {
  const t = new URL(request.url).searchParams.get("t") || "";
  if (!/^[A-Za-z0-9_-]{24,64}$/.test(t) || !env.DB) return J({ ok: false }, 404);
  const p = await env.DB.prepare("SELECT * FROM projects WHERE token = ?").bind(t).first();
  if (!p) return J({ ok: false }, 404);
  return J({ ok: true, project: portalView(p) });
}
