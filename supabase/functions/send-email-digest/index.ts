import { corsHeaders, jsonHeaders } from "../_shared/cors.ts";
import { getAuthedUser } from "../_shared/authUser.ts";

// Sends a task digest email to the signed-in user (or a verified recipient).
// Requires RESEND_API_KEY (and optional EMAIL_FROM) in Supabase function secrets.
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405, headers: jsonHeaders() });
  }

  try {
    const { user } = await getAuthedUser(req);
    if (!user) {
      return Response.json({ error: "Sign in required" }, { status: 401, headers: jsonHeaders() });
    }

    const payload = await req.json().catch(() => ({}));
    const to = typeof payload?.to === "string" && payload.to.trim() ? payload.to.trim() : user.email;
    const subject = typeof payload?.subject === "string" ? payload.subject.trim() : "";
    const html = typeof payload?.html === "string" ? payload.html : "";
    const text = typeof payload?.text === "string" ? payload.text : "";

    if (!to) {
      return Response.json({ error: "No recipient email address" }, { status: 400, headers: jsonHeaders() });
    }
    if (!subject || (!html && !text)) {
      return Response.json({ error: "Missing subject or content" }, { status: 400, headers: jsonHeaders() });
    }

    const apiKey = Deno.env.get("RESEND_API_KEY");
    if (!apiKey) {
      return Response.json(
        { error: "Email sending is not configured. Add RESEND_API_KEY to Supabase function secrets." },
        { status: 501, headers: jsonHeaders() },
      );
    }

    const from = Deno.env.get("EMAIL_FROM") ?? "FlowDesk <onboarding@resend.dev>";

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        html: html || undefined,
        text: text || undefined,
      }),
    });

    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      return Response.json(
        { error: body?.message ?? `Email provider error (${res.status})` },
        { status: 502, headers: jsonHeaders() },
      );
    }

    return Response.json({ ok: true, id: body?.id ?? null }, { headers: jsonHeaders() });
  } catch (err) {
    console.error("send-email-digest failed:", err);
    return Response.json(
      { error: err instanceof Error ? err.message : "Email send failed" },
      { status: 500, headers: jsonHeaders() },
    );
  }
});