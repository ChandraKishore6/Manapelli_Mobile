import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const jsonResponse = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ success: false, error: "Method not allowed" }, 405);
  }

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!jwt) {
      return jsonResponse({ success: false, error: "Unauthorized" }, 401);
    }

    const url = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const supabaseAdmin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(jwt);
    if (userErr || !userData?.user) {
      return jsonResponse({ success: false, error: "Invalid session" }, 401);
    }

    const body = await req.json();
    const receiverProfileId = String(body?.receiverProfileId ?? "").trim();
    const title = String(body?.title ?? "").trim().slice(0, 120);
    const messageBody = String(body?.body ?? "").trim().slice(0, 240);
    const dataPayload =
      body?.data && typeof body.data === "object" && !Array.isArray(body.data)
        ? body.data
        : {};

    if (!receiverProfileId || !title || !messageBody) {
      return jsonResponse(
        { success: false, error: "Missing receiverProfileId, title, or body" },
        400,
      );
    }

    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(receiverProfileId)) {
      return jsonResponse({ success: false, error: "Invalid receiverProfileId" }, 400);
    }

    // Verify caller owns an approved profile
    const { data: senderProfile } = await supabaseAdmin
      .from("profiles")
      .select("id, bureau_id, status")
      .eq("user_id", userData.user.id)
      .eq("status", "approved")
      .limit(1)
      .maybeSingle();

    if (!senderProfile) {
      return jsonResponse({ success: false, error: "Forbidden" }, 403);
    }

    // Avoid self-notifications
    if (senderProfile.id === receiverProfileId) {
      return jsonResponse({ success: true, sent: false });
    }

    // Ensure neither side has blocked the other
    const { data: blockRow } = await supabaseAdmin
      .from("user_blocks")
      .select("id")
      .or(
        `and(blocker_profile_id.eq.${senderProfile.id},blocked_profile_id.eq.${receiverProfileId}),and(blocker_profile_id.eq.${receiverProfileId},blocked_profile_id.eq.${senderProfile.id})`,
      )
      .limit(1)
      .maybeSingle();

    if (blockRow) {
      return jsonResponse({ success: true, sent: false });
    }

    // Ensure a real interaction exists between sender and receiver (prevents arbitrary push spam)
    const [{ data: interestRow }, { data: messageRow }] = await Promise.all([
      supabaseAdmin
        .from("interests")
        .select("id")
        .in("status", ["pending", "accepted"])
        .or(
          `and(sender_profile_id.eq.${senderProfile.id},receiver_profile_id.eq.${receiverProfileId}),and(sender_profile_id.eq.${receiverProfileId},receiver_profile_id.eq.${senderProfile.id})`,
        )
        .limit(1)
        .maybeSingle(),
      supabaseAdmin
        .from("messages")
        .select("id")
        .or(
          `and(sender_profile_id.eq.${senderProfile.id},receiver_profile_id.eq.${receiverProfileId}),and(sender_profile_id.eq.${receiverProfileId},receiver_profile_id.eq.${senderProfile.id})`,
        )
        .limit(1)
        .maybeSingle(),
    ]);

    if (!interestRow && !messageRow) {
      return jsonResponse({ success: false, error: "No active interaction with recipient." }, 403);
    }

    // Fetch receiver push_token server-side (never returned to caller)
    const { data: receiverProfile } = await supabaseAdmin
      .from("profiles")
      .select("push_token")
      .eq("id", receiverProfileId)
      .eq("status", "approved")
      .maybeSingle();

    const pushToken = (receiverProfile as { push_token?: string | null } | null)?.push_token;
    if (!pushToken || !pushToken.startsWith("ExponentPushToken")) {
      return jsonResponse({ success: true, sent: false });
    }

    const pushRes = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Accept-encoding": "gzip, deflate",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        to: pushToken,
        sound: "default",
        title,
        body: messageBody,
        data: dataPayload,
      }),
    });

    const resData = await pushRes.json().catch(() => null);
    const sent = resData?.data?.status === "ok";
    return jsonResponse({ success: true, sent });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unexpected server error";
    console.error("[send-push] Error:", message);
    return jsonResponse({ success: false, error: "Unexpected server error" }, 500);
  }
});
