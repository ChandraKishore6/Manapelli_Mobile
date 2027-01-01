import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";
import { Buffer } from "node:buffer";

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

function normalizePhoneNumber(rawPhone?: string | null): string {
  if (!rawPhone) return "";
  const digits = rawPhone.replace(/[^0-9]/g, "");
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  return digits;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function generateRandomPassword(length = 10): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const arr = new Uint32Array(length);
  crypto.getRandomValues(arr);
  return Array.from(arr, (n) => chars[n % chars.length]).join("");
}

function getSupabaseAdmin() {
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function getCallerRoles(
  supabaseAdmin: ReturnType<typeof createClient>,
  userId: string,
) {
  const { data } = await supabaseAdmin
    .from("user_roles")
    .select("role, bureau_id")
    .eq("user_id", userId);
  return data ?? [];
}

function isMasterAdmin(roles: { role: string; bureau_id: string | null }[]): boolean {
  return roles.some((r) => r.role === "master_admin");
}

function canModerateBureau(
  roles: { role: string; bureau_id: string | null }[],
  bureauId: string,
): boolean {
  return (
    isMasterAdmin(roles) ||
    roles.some((r) => r.role === "bureau_admin" && r.bureau_id === bureauId)
  );
}

async function findAuthUserByEmail(
  supabaseAdmin: ReturnType<typeof createClient>,
  email: string,
) {
  const target = email.trim().toLowerCase();
  let page = 1;
  while (page <= 10) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({
      page,
      perPage: 1000,
    });
    if (error || !data?.users?.length) break;
    const match = data.users.find((u) => u.email?.toLowerCase() === target);
    if (match) return match;
    if (data.users.length < 1000) break;
    page += 1;
  }
  return null;
}

let zeptoExhaustedUntil = 0;

async function sendEmail(to: string, subject: string, html: string): Promise<boolean> {
  if (!to || to.endsWith("@phone.manapelli.in")) return false;
  const zeptoKey = Deno.env.get("ZEPTOMAIL_API_KEY") ?? "";
  const senderEmail = Deno.env.get("ZEPTOMAIL_SENDER_EMAIL") || "hello@manapelli.in";

  if (zeptoKey && Date.now() >= zeptoExhaustedUntil) {
    try {
      const res = await fetch("https://cpaas.zoho.in/v1.1/email", {
        method: "POST",
        headers: { Authorization: zeptoKey, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: { address: senderEmail, name: "ManaPelli" },
          to: [{ email_address: { address: to } }],
          subject,
          htmlbody: html,
        }),
      });
      if (res.ok) return true;
      const errText = await res.text();
      console.error("[ZeptoMail] API error:", res.status, errText);
      if (
        res.status === 429 ||
        errText.includes("TM_5001") ||
        errText.includes("Credit exhausted")
      ) {
        zeptoExhaustedUntil = Date.now() + 60 * 60 * 1000;
      }
    } catch (err) {
      console.error("[ZeptoMail] Exception:", err);
    }
  }

  const smtpUser = Deno.env.get("ZOHO_SMTP_USER") || senderEmail;
  const smtpPass = Deno.env.get("ZOHO_SMTP_PASS") ?? "";
  if (!smtpPass) return false;

  try {
    const transporter = nodemailer.createTransport({
      host: "smtp.zoho.in",
      port: 465,
      secure: true,
      auth: { user: smtpUser, pass: smtpPass },
    });
    await transporter.sendMail({
      from: `"ManaPelli" <${smtpUser}>`,
      to,
      subject,
      html,
    });
    return true;
  } catch (err) {
    console.error("[ZohoSMTP] Error:", err);
    return false;
  }
}

function welcomeMemberHtml(toEmail: string, fullName: string) {
  const firstName = escapeHtml(fullName.split(" ")[0] || fullName);
  return `<!DOCTYPE html>
<html><body style="margin:0;padding:0;background-color:#f8f6f3;font-family:'Segoe UI',Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f8f6f3;padding:40px 16px;">
    <tr><td align="center">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background-color:#ffffff;border-radius:16px;overflow:hidden;">
        <tr><td style="background:linear-gradient(135deg,#7c2d12,#b91c1c,#991b1b);padding:32px;text-align:center;">
          <h1 style="margin:0;font-size:28px;font-weight:700;color:#ffffff;">ManaPelli</h1>
          <p style="margin:8px 0 0;font-size:13px;color:rgba(255,255,255,0.85);letter-spacing:1px;text-transform:uppercase;">Matrimony Bureau Platform</p>
        </td></tr>
        <tr><td style="padding:32px;">
          <h2 style="margin:0 0 8px;font-size:22px;color:#1a1a1a;">Welcome, ${firstName}! 🎉</h2>
          <p style="margin:0 0 20px;font-size:15px;color:#555;line-height:1.6;">
            Great news! Your profile has been <strong style="color:#16a34a;">approved</strong> by your bureau and your account is now active on ManaPelli.
          </p>
          <div style="background-color:#fef7f0;border:1px solid #fed7aa;border-radius:12px;padding:18px 20px;margin:20px 0;">
            <p style="margin:0 0 6px;font-size:12px;color:#9a3412;font-weight:600;text-transform:uppercase;">Your Account Login</p>
            <p style="margin:4px 0;font-size:14px;color:#1a1a1a;"><strong>Email:</strong> ${escapeHtml(toEmail)}</p>
            <p style="margin:4px 0;font-size:14px;color:#555;"><strong>Password:</strong> The password you set during registration (or issued by your bureau)</p>
          </div>
          <div style="text-align:center;margin:24px 0;">
            <a href="https://manapelli.in/login" style="display:inline-block;background:#8B1E3F;color:#ffffff;text-decoration:none;padding:14px 36px;border-radius:10px;font-size:15px;font-weight:600;">Log In to ManaPelli →</a>
          </div>
          <p style="margin:0;font-size:12px;color:#94a3b8;">If you ever forget your password, you can reset it anytime using email OTP.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

function rejectedMemberHtml(fullName: string, reason: string) {
  const firstName = escapeHtml(fullName.split(" ")[0] || fullName);
  return `<!DOCTYPE html>
<html><body style="margin:0;padding:0;background-color:#f8f6f3;font-family:'Segoe UI',Arial,sans-serif;">
  <div style="max-width:540px;margin:24px auto;background:#ffffff;border-radius:14px;border:1px solid #e5e7eb;overflow:hidden;">
    <div style="background:#8B1E3F;padding:24px;text-align:center;color:#fff;">
      <h1 style="margin:0;font-size:24px;">ManaPelli</h1>
    </div>
    <div style="padding:28px;">
      <h2 style="margin:0 0 10px;font-size:20px;color:#1f2937;">Profile Review Update</h2>
      <p style="color:#4b5563;font-size:14px;line-height:1.6;">Hi ${firstName},</p>
      <p style="color:#4b5563;font-size:14px;line-height:1.6;">
        Your profile could not be approved at this time.
      </p>
      ${reason ? `<div style="background:#fef2f2;border-left:3px solid #dc2626;padding:12px 14px;margin:16px 0;color:#991b1b;font-size:13px;"><strong>Reason:</strong> ${escapeHtml(reason)}</div>` : ""}
      <p style="color:#6b7280;font-size:13px;line-height:1.5;">
        Please reach out to your marriage bureau or contact support@manapelli.in for assistance.
      </p>
    </div>
  </div>
</body></html>`;
}

function bureauApprovedHtml(bureauName: string, loginEmail: string) {
  return `<!DOCTYPE html>
<html><body style="margin:0;padding:0;background-color:#f8f6f3;font-family:'Segoe UI',Arial,sans-serif;">
  <div style="max-width:540px;margin:24px auto;background:#ffffff;border-radius:14px;border:1px solid #e5e7eb;overflow:hidden;">
    <div style="background:#8B1E3F;padding:24px;text-align:center;color:#fff;">
      <h1 style="margin:0;font-size:24px;">ManaPelli</h1>
      <p style="margin:6px 0 0;font-size:12px;opacity:0.85;">BUREAU PARTNER PORTAL</p>
    </div>
    <div style="padding:28px;">
      <h2 style="margin:0 0 10px;font-size:20px;color:#1f2937;">Congratulations! ${escapeHtml(bureauName)} is Approved 🎉</h2>
      <p style="color:#4b5563;font-size:14px;line-height:1.6;">
        Your marriage bureau account has been activated on ManaPelli.
      </p>
      <p style="color:#1f2937;font-size:14px;"><strong>Login Email:</strong> ${escapeHtml(loginEmail)}</p>
      <p style="color:#4b5563;font-size:13px;">Use the admin password shared by ManaPelli Master Admin to access your Bureau Dashboard.</p>
      <div style="text-align:center;margin:22px 0;">
        <a href="https://manapelli.in/bureau-login" style="display:inline-block;background:#8B1E3F;color:#fff;text-decoration:none;padding:12px 28px;border-radius:10px;font-weight:600;">Open Bureau Portal →</a>
      </div>
    </div>
  </div>
</body></html>`;
}

function bureauRejectedHtml(bureauName: string) {
  return `<!DOCTYPE html>
<html><body style="margin:0;padding:0;background-color:#f8f6f3;font-family:'Segoe UI',Arial,sans-serif;">
  <div style="max-width:540px;margin:24px auto;background:#ffffff;border-radius:14px;border:1px solid #e5e7eb;overflow:hidden;">
    <div style="background:#8B1E3F;padding:24px;text-align:center;color:#fff;">
      <h1 style="margin:0;font-size:24px;">ManaPelli</h1>
    </div>
    <div style="padding:28px;">
      <h2 style="margin:0 0 10px;font-size:20px;color:#1f2937;">Bureau Application Update</h2>
      <p style="color:#4b5563;font-size:14px;line-height:1.6;">
        Your bureau application for <strong>${escapeHtml(bureauName)}</strong> was not approved at this time.
      </p>
      <p style="color:#6b7280;font-size:13px;">If you have questions, please contact support@manapelli.in.</p>
    </div>
  </div>
</body></html>`;
}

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

    const supabaseAdmin = getSupabaseAdmin();
    const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(jwt);
    if (userErr || !userData?.user) {
      return jsonResponse({ success: false, error: "Invalid session" }, 401);
    }

    const callerId = userData.user.id;
    const roles = await getCallerRoles(supabaseAdmin, callerId);
    const body = await req.json();
    const action = String(body?.action ?? "");

    switch (action) {
      case "approve_profile": {
        const profileId = String(body?.profileId ?? "");
        const newPassword = body?.newPassword ? String(body.newPassword).trim() : "";
        if (!profileId) {
          return jsonResponse({ success: false, error: "Missing profileId" }, 400);
        }
        if (newPassword && (newPassword.length < 6 || newPassword.length > 72)) {
          return jsonResponse({
            success: false,
            error: "Password must be between 6 and 72 characters.",
          }, 400);
        }

        const { data: profile, error: pErr } = await supabaseAdmin
          .from("profiles")
          .select("id, bureau_id, full_name, email, phone, user_id, last_password")
          .eq("id", profileId)
          .maybeSingle();

        if (pErr || !profile) {
          return jsonResponse({ success: false, error: "Profile not found" }, 404);
        }
        if (!canModerateBureau(roles, profile.bureau_id)) {
          return jsonResponse({ success: false, error: "Forbidden" }, 403);
        }

        const targetEmail = profile.email?.trim()
          ? profile.email.trim().toLowerCase()
          : profile.phone
          ? `${normalizePhoneNumber(profile.phone)}@phone.manapelli.in`
          : null;

        if (!targetEmail) {
          return jsonResponse({
            success: false,
            error: "Profile has no email or mobile phone number on file",
          }, 400);
        }

        const effectivePassword =
          newPassword || profile.last_password || generateRandomPassword(10);

        let authUserId = (profile.user_id as string | null) ?? null;
        if (!authUserId) {
          const { data: created, error: cErr } = await supabaseAdmin.auth.admin.createUser({
            email: targetEmail,
            password: effectivePassword,
            email_confirm: true,
          });
          if (cErr) {
            // Security: never adopt or overwrite an existing Auth user's password by email
            // (prevents cross-bureau or bureau_admin -> master_admin account takeover).
            return jsonResponse(
              {
                success: false,
                error:
                  "An Auth account with this email already exists. Ask Master Admin to resolve the email conflict before approving.",
              },
              409,
            );
          }
          authUserId = created.user.id;
        } else {
          // Verify caller isn't mutating a master_admin or another bureau's admin account
          const { data: targetRoles } = await supabaseAdmin
            .from("user_roles")
            .select("role, bureau_id")
            .eq("user_id", authUserId);
          const touchesPrivileged = (targetRoles ?? []).some(
            (r) =>
              r.role === "master_admin" ||
              (r.role === "bureau_admin" && r.bureau_id !== profile.bureau_id),
          );
          if (touchesPrivileged && !isMasterAdmin(roles)) {
            return jsonResponse(
              { success: false, error: "Forbidden: cannot modify a privileged account." },
              403,
            );
          }
          const { error: uErr } = await supabaseAdmin.auth.admin.updateUserById(
            authUserId,
            { email: targetEmail, password: effectivePassword, email_confirm: true },
          );
          if (uErr) return jsonResponse({ success: false, error: uErr.message });
        }

        // Ensure 'user' role exists (avoid duplicate rows when bureau_id is NULL)
        const { data: existingUserRole } = await supabaseAdmin
          .from("user_roles")
          .select("id")
          .eq("user_id", authUserId)
          .eq("role", "user")
          .is("bureau_id", null)
          .limit(1)
          .maybeSingle();
        if (!existingUserRole) {
          await supabaseAdmin
            .from("user_roles")
            .insert({ user_id: authUserId, role: "user", bureau_id: null });
        }

        const { error: upErr } = await supabaseAdmin
          .from("profiles")
          .update({
            status: "approved",
            approved_at: new Date().toISOString(),
            approved_by: callerId,
            rejection_reason: null,
            user_id: authUserId,
            last_password: effectivePassword,
            updated_at: new Date().toISOString(),
          })
          .eq("id", profileId);

        if (upErr) return jsonResponse({ success: false, error: upErr.message });

        if (profile.email?.trim()) {
          sendEmail(
            profile.email.trim().toLowerCase(),
            "Welcome to ManaPelli — Your Account is Active!",
            welcomeMemberHtml(profile.email.trim().toLowerCase(), profile.full_name || "Member"),
          ).catch(() => {});
        }

        return jsonResponse({ success: true, userId: authUserId });
      }

      case "reject_profile": {
        const profileId = String(body?.profileId ?? "");
        const reason = String(body?.reason ?? "").trim();
        if (!profileId) {
          return jsonResponse({ success: false, error: "Missing profileId" }, 400);
        }

        const { data: profile } = await supabaseAdmin
          .from("profiles")
          .select("id, bureau_id, full_name, email")
          .eq("id", profileId)
          .maybeSingle();

        if (!profile) {
          return jsonResponse({ success: false, error: "Profile not found" }, 404);
        }
        if (!canModerateBureau(roles, profile.bureau_id)) {
          return jsonResponse({ success: false, error: "Forbidden" }, 403);
        }

        const { error } = await supabaseAdmin
          .from("profiles")
          .update({
            status: "rejected",
            rejection_reason: reason || null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", profileId);

        if (error) return jsonResponse({ success: false, error: error.message });

        if (profile.email?.trim()) {
          sendEmail(
            profile.email.trim().toLowerCase(),
            "ManaPelli Profile Review Update",
            rejectedMemberHtml(profile.full_name || "Member", reason),
          ).catch(() => {});
        }

        return jsonResponse({ success: true });
      }

      case "admin_update_profile": {
        const profileId = String(body?.profileId ?? "");
        const fields = (body?.fields ?? {}) as Record<string, unknown>;
        if (!profileId) {
          return jsonResponse({ success: false, error: "Missing profileId" }, 400);
        }

        const { data: profile } = await supabaseAdmin
          .from("profiles")
          .select("id, bureau_id, user_id, email, phone")
          .eq("id", profileId)
          .maybeSingle();

        if (!profile) {
          return jsonResponse({ success: false, error: "Profile not found" }, 404);
        }
        if (!canModerateBureau(roles, profile.bureau_id)) {
          return jsonResponse({ success: false, error: "Forbidden" }, 403);
        }

        const allowedKeys = new Set([
          "full_name",
          "dob",
          "gender",
          "community",
          "occupation",
          "education",
          "height",
          "salary",
          "salary_currency",
          "current_place",
          "native_place",
          "phone",
          "email",
          "last_password",
          "status",
          "rejection_reason",
          "partner_preferences",
          "allow_cross_bureau",
          "father_name",
          "father_occupation",
          "mother_name",
          "mother_occupation",
          "siblings_count",
          "siblings",
          "time_of_birth",
          "place_of_birth",
          "marital_status",
          "complexion",
          "blood_group",
          "diet",
          "languages",
          "about_me",
          "religion",
          "gotra",
          "rashi",
          "nakshatra",
          "manglik",
          "college",
          "employer",
          "brothers",
          "sisters",
          "family_values",
          "family_status",
          "contact_person",
          "address",
        ]);

        const updatePayload: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(fields)) {
          if (allowedKeys.has(k)) {
            if (k === "status" && !isMasterAdmin(roles)) continue;
            if (k === "email" && typeof v === "string") {
              updatePayload[k] = v.trim() ? v.trim().toLowerCase() : null;
            } else {
              updatePayload[k] = v;
            }
          }
        }
        updatePayload.updated_at = new Date().toISOString();

        const { error: uErr } = await supabaseAdmin
          .from("profiles")
          .update(updatePayload)
          .eq("id", profileId);

        if (uErr) return jsonResponse({ success: false, error: uErr.message });

        // Sync email and/or password to auth.users if linked
        let authSyncWarning: string | undefined;
        if (profile.user_id) {
          const { data: targetRoles } = await supabaseAdmin
            .from("user_roles")
            .select("role, bureau_id")
            .eq("user_id", profile.user_id);
          const touchesPrivileged = (targetRoles ?? []).some(
            (r) =>
              r.role === "master_admin" ||
              (r.role === "bureau_admin" && r.bureau_id !== profile.bureau_id),
          );
          if (touchesPrivileged && !isMasterAdmin(roles)) {
            authSyncWarning = "Login credentials were not updated (privileged account).";
          } else {
            const authUpdate: { email?: string; password?: string; email_confirm?: boolean } = {};
            if (updatePayload.email !== undefined || updatePayload.phone !== undefined) {
              const effectiveEmail =
                typeof updatePayload.email === "string"
                  ? updatePayload.email
                  : profile.email?.trim().toLowerCase() || null;
              const effectivePhone =
                typeof updatePayload.phone === "string"
                  ? updatePayload.phone
                  : profile.phone || null;
              const targetAuthEmail =
                effectiveEmail ||
                (effectivePhone ? `${normalizePhoneNumber(effectivePhone)}@phone.manapelli.in` : null);
              if (targetAuthEmail) {
                authUpdate.email = targetAuthEmail;
                authUpdate.email_confirm = true;
              }
            }
            if (
              typeof updatePayload.last_password === "string" &&
              updatePayload.last_password.trim().length >= 6
            ) {
              authUpdate.password = updatePayload.last_password.trim();
            }

            if (Object.keys(authUpdate).length > 0) {
              const { error: authErr } = await supabaseAdmin.auth.admin.updateUserById(
                profile.user_id,
                authUpdate,
              );
              if (authErr) {
                console.warn("[admin_update_profile] Auth sync warning:", authErr.message);
                authSyncWarning = authErr.message;
              }
            }
          }
        }

        return jsonResponse(authSyncWarning ? { success: true, authSyncWarning } : { success: true });
      }

      case "delete_profile": {
        const profileId = String(body?.profileId ?? "");
        if (!profileId) {
          return jsonResponse({ success: false, error: "Missing profileId" }, 400);
        }

        const { data: profile } = await supabaseAdmin
          .from("profiles")
          .select("id, bureau_id, user_id, email")
          .eq("id", profileId)
          .maybeSingle();

        if (!profile) {
          return jsonResponse({ success: false, error: "Profile not found" }, 404);
        }
        if (!canModerateBureau(roles, profile.bureau_id)) {
          return jsonResponse({ success: false, error: "Forbidden" }, 403);
        }

        // Remove storage images + image rows
        const { data: imgs } = await supabaseAdmin
          .from("profile_images")
          .select("storage_path")
          .eq("profile_id", profileId);
        if (imgs?.length) {
          await supabaseAdmin.storage
            .from("profile-images")
            .remove(imgs.map((i) => i.storage_path));
        }
        await supabaseAdmin.from("profile_images").delete().eq("profile_id", profileId);

        const { error: delErr } = await supabaseAdmin
          .from("profiles")
          .delete()
          .eq("id", profileId);
        if (delErr) return jsonResponse({ success: false, error: delErr.message });

        // Delete linked auth user ONLY when explicitly linked and holds no privileged/other-bureau role
        if (profile.user_id) {
          const { data: targetRoles } = await supabaseAdmin
            .from("user_roles")
            .select("role, bureau_id")
            .eq("user_id", profile.user_id);
          const hasOtherRole = (targetRoles ?? []).some(
            (r) => r.role === "master_admin" || r.role === "bureau_admin",
          );
          const { count: otherProfiles } = await supabaseAdmin
            .from("profiles")
            .select("id", { count: "exact", head: true })
            .eq("user_id", profile.user_id);
          if (!hasOtherRole && (otherProfiles ?? 0) === 0) {
            await supabaseAdmin.auth.admin.deleteUser(profile.user_id).catch((e) => {
              console.warn("[delete_profile] deleteUser warning:", e);
            });
          }
        }

        return jsonResponse({ success: true });
      }

      case "approve_bureau": {
        if (!isMasterAdmin(roles)) {
          return jsonResponse({ success: false, error: "Forbidden" }, 403);
        }
        const bureauId = String(body?.bureauId ?? "");
        const adminPassword = String(body?.adminPassword ?? "").trim();
        if (!bureauId || adminPassword.length < 6 || adminPassword.length > 72) {
          return jsonResponse({
            success: false,
            error: "Valid bureauId and password (min 6 chars) are required.",
          }, 400);
        }

        const { data: bureau } = await supabaseAdmin
          .from("bureaus")
          .select(
            "id, name, pending_admin_email, contact_email, contact_phone, admin_user_id, community_id",
          )
          .eq("id", bureauId)
          .maybeSingle();

        if (!bureau) {
          return jsonResponse({ success: false, error: "Bureau not found" }, 404);
        }

        const targetEmail = bureau.pending_admin_email?.trim()
          ? bureau.pending_admin_email.trim().toLowerCase()
          : bureau.contact_email?.trim()
          ? bureau.contact_email.trim().toLowerCase()
          : bureau.contact_phone
          ? `${normalizePhoneNumber(bureau.contact_phone)}@phone.manapelli.in`
          : null;

        if (!targetEmail) {
          return jsonResponse({
            success: false,
            error: "Bureau missing admin email or contact phone number",
          }, 400);
        }

        let adminUserId = (bureau.admin_user_id as string | null) ?? null;
        if (adminUserId) {
          const { error: uErr } = await supabaseAdmin.auth.admin.updateUserById(
            adminUserId,
            { email: targetEmail, password: adminPassword, email_confirm: true },
          );
          if (uErr) return jsonResponse({ success: false, error: uErr.message });
        } else {
          const { data: created, error: cErr } = await supabaseAdmin.auth.admin.createUser({
            email: targetEmail,
            password: adminPassword,
            email_confirm: true,
          });
          if (cErr) {
            const matchUser = await findAuthUserByEmail(supabaseAdmin, targetEmail);
            if (matchUser) {
              adminUserId = matchUser.id;
              const { error: uErr } = await supabaseAdmin.auth.admin.updateUserById(
                adminUserId,
                { password: adminPassword, email_confirm: true },
              );
              if (uErr) return jsonResponse({ success: false, error: uErr.message });
            } else {
              return jsonResponse({ success: false, error: cErr.message });
            }
          } else {
            adminUserId = created.user.id;
          }
        }

        await supabaseAdmin
          .from("user_roles")
          .upsert(
            { user_id: adminUserId, role: "bureau_admin", bureau_id: bureau.id },
            { onConflict: "user_id,role,bureau_id" },
          );

        const { error: upErr } = await supabaseAdmin
          .from("bureaus")
          .update({
            status: "approved",
            admin_user_id: adminUserId,
            admin_password: adminPassword,
          })
          .eq("id", bureau.id);

        if (upErr) return jsonResponse({ success: false, error: upErr.message });

        if (bureau.community_id) {
          await supabaseAdmin
            .from("bureau_communities")
            .upsert(
              { bureau_id: bureau.id, community_id: bureau.community_id },
              { onConflict: "bureau_id,community_id" },
            );
        }

        sendEmail(
          targetEmail,
          `Your Bureau "${bureau.name}" is Approved on ManaPelli!`,
          bureauApprovedHtml(bureau.name, targetEmail),
        ).catch(() => {});

        return jsonResponse({ success: true, adminUserId });
      }

      case "reject_bureau": {
        if (!isMasterAdmin(roles)) {
          return jsonResponse({ success: false, error: "Forbidden" }, 403);
        }
        const bureauId = String(body?.bureauId ?? "");
        if (!bureauId) {
          return jsonResponse({ success: false, error: "Missing bureauId" }, 400);
        }
        const { data: bureau } = await supabaseAdmin
          .from("bureaus")
          .select("id, name, pending_admin_email, contact_email")
          .eq("id", bureauId)
          .maybeSingle();

        if (!bureau) {
          return jsonResponse({ success: false, error: "Bureau not found" }, 404);
        }

        const { error } = await supabaseAdmin
          .from("bureaus")
          .update({ status: "rejected" })
          .eq("id", bureauId);
        if (error) return jsonResponse({ success: false, error: error.message });

        const notifyEmail = bureau.pending_admin_email?.trim() || bureau.contact_email?.trim();
        if (notifyEmail) {
          sendEmail(
            notifyEmail.toLowerCase(),
            `ManaPelli Bureau Application Update`,
            bureauRejectedHtml(bureau.name),
          ).catch(() => {});
        }

        return jsonResponse({ success: true });
      }

      case "reset_bureau_admin_password": {
        if (!isMasterAdmin(roles)) {
          return jsonResponse({ success: false, error: "Forbidden" }, 403);
        }
        const bureauId = String(body?.bureauId ?? "");
        const newPassword = String(body?.newPassword ?? "").trim();
        if (!bureauId || newPassword.length < 6 || newPassword.length > 72) {
          return jsonResponse({
            success: false,
            error: "Valid bureauId and password (min 6 chars) are required.",
          }, 400);
        }
        const { data: bureau } = await supabaseAdmin
          .from("bureaus")
          .select("id, admin_user_id")
          .eq("id", bureauId)
          .maybeSingle();

        if (!bureau) {
          return jsonResponse({ success: false, error: "Bureau not found" }, 404);
        }
        if (bureau.admin_user_id) {
          const { error: uErr } = await supabaseAdmin.auth.admin.updateUserById(
            bureau.admin_user_id,
            { password: newPassword },
          );
          if (uErr) return jsonResponse({ success: false, error: uErr.message });
        }
        await supabaseAdmin
          .from("bureaus")
          .update({ admin_password: newPassword })
          .eq("id", bureauId);
        return jsonResponse({ success: true });
      }

      case "delete_bureau": {
        if (!isMasterAdmin(roles)) {
          return jsonResponse({ success: false, error: "Forbidden" }, 403);
        }
        const bureauId = String(body?.bureauId ?? "");
        if (!bureauId) {
          return jsonResponse({ success: false, error: "Missing bureauId" }, 400);
        }

        const { data: profiles } = await supabaseAdmin
          .from("profiles")
          .select("id, user_id")
          .eq("bureau_id", bureauId);

        const profileIds = (profiles ?? []).map((p) => p.id);
        const profileUserIds = (profiles ?? [])
          .map((p) => p.user_id)
          .filter(Boolean) as string[];

        if (profileIds.length) {
          const { data: imgs } = await supabaseAdmin
            .from("profile_images")
            .select("storage_path")
            .in("profile_id", profileIds);
          if (imgs?.length) {
            await supabaseAdmin.storage
              .from("profile-images")
              .remove(imgs.map((i) => i.storage_path));
          }
          await supabaseAdmin.from("profile_images").delete().in("profile_id", profileIds);
          await supabaseAdmin.from("profiles").delete().in("id", profileIds);
        }

        const { data: adminRoles } = await supabaseAdmin
          .from("user_roles")
          .select("user_id")
          .eq("bureau_id", bureauId)
          .eq("role", "bureau_admin");
        const adminUserIds = (adminRoles ?? []).map((r) => r.user_id);

        await supabaseAdmin.from("user_roles").delete().eq("bureau_id", bureauId);

        const { error: bErr } = await supabaseAdmin
          .from("bureaus")
          .delete()
          .eq("id", bureauId);
        if (bErr) return jsonResponse({ success: false, error: bErr.message });

        for (const uid of [...new Set([...adminUserIds, ...profileUserIds])]) {
          const { data: remRoles } = await supabaseAdmin
            .from("user_roles")
            .select("role")
            .eq("user_id", uid);
          const hasPrivileged = (remRoles ?? []).some(
            (r) => r.role === "master_admin" || r.role === "bureau_admin",
          );
          const { count: remProfiles } = await supabaseAdmin
            .from("profiles")
            .select("id", { count: "exact", head: true })
            .eq("user_id", uid);
          if (!hasPrivileged && (remProfiles ?? 0) === 0) {
            await supabaseAdmin.auth.admin.deleteUser(uid).catch(() => {});
          }
        }

        return jsonResponse({ success: true });
      }

      case "update_bureau_settings": {
        const bureauId = String(body?.bureauId ?? "").trim();
        if (!bureauId) {
          return jsonResponse({ success: false, error: "Missing bureauId" }, 400);
        }
        if (!canModerateBureau(roles, bureauId)) {
          return jsonResponse({ success: false, error: "Forbidden" }, 403);
        }

        const fields = (body?.fields ?? {}) as Record<string, unknown>;
        const allowedKeys = new Set([
          "location",
          "about_us",
          "contact_phone",
          "logo_url",
          "serves_all_communities",
          "auto_approve_profiles",
        ]);
        const updatePayload: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(fields)) {
          if (allowedKeys.has(k)) {
            updatePayload[k] = v;
          }
        }
        if (Object.keys(updatePayload).length === 0) {
          return jsonResponse({ success: true });
        }
        updatePayload.updated_at = new Date().toISOString();

        const { error: uErr } = await supabaseAdmin
          .from("bureaus")
          .update(updatePayload)
          .eq("id", bureauId);
        if (uErr) return jsonResponse({ success: false, error: uErr.message });

        if (updatePayload.serves_all_communities === true) {
          const { data: allActiveComms } = await supabaseAdmin
            .from("communities")
            .select("id")
            .eq("is_active", true);
          if (allActiveComms?.length) {
            const rows = allActiveComms.map((c) => ({
              bureau_id: bureauId,
              community_id: c.id,
            }));
            await supabaseAdmin
              .from("bureau_communities")
              .upsert(rows, { onConflict: "bureau_id,community_id" });
          }
        }

        return jsonResponse({ success: true });
      }

      case "update_bureau_auto_approve": {
        const bureauId = String(body?.bureauId ?? "").trim();
        const autoApproveProfiles = Boolean(body?.autoApproveProfiles);
        if (!bureauId) {
          return jsonResponse({ success: false, error: "Missing bureauId" }, 400);
        }
        if (!canModerateBureau(roles, bureauId)) {
          return jsonResponse({ success: false, error: "Forbidden" }, 403);
        }

        const { error: uErr } = await supabaseAdmin
          .from("bureaus")
          .update({
            auto_approve_profiles: autoApproveProfiles,
            updated_at: new Date().toISOString(),
          })
          .eq("id", bureauId);
        if (uErr) return jsonResponse({ success: false, error: uErr.message });
        return jsonResponse({ success: true, autoApproveProfiles });
      }

      case "add_admin_profile_image": {
        const profileId = String(body?.profileId ?? "").trim();
        const storagePath = String(body?.storagePath ?? "").trim();
        if (!profileId || !storagePath) {
          return jsonResponse({ success: false, error: "Missing profileId or storagePath" }, 400);
        }

        const { data: profile } = await supabaseAdmin
          .from("profiles")
          .select("id, bureau_id, cover_image_path")
          .eq("id", profileId)
          .maybeSingle();
        if (!profile) {
          return jsonResponse({ success: false, error: "Profile not found" }, 404);
        }
        if (!canModerateBureau(roles, profile.bureau_id)) {
          return jsonResponse({ success: false, error: "Forbidden" }, 403);
        }
        // Prevent path traversal or cross-bureau attachment
        const validPrefix1 = `${profile.bureau_id}/${profile.id}/`;
        const validPrefix2 = `${profile.id}/`;
        if (
          storagePath.includes("..") ||
          (!storagePath.startsWith(validPrefix1) && !storagePath.startsWith(validPrefix2))
        ) {
          return jsonResponse({ success: false, error: "Invalid storage path for this profile." }, 400);
        }

        const { count } = await supabaseAdmin
          .from("profile_images")
          .select("id", { count: "exact", head: true })
          .eq("profile_id", profileId);
        if ((count ?? 0) >= 5) {
          await supabaseAdmin.storage.from("profile-images").remove([storagePath]).catch(() => {});
          return jsonResponse({ success: false, error: "Maximum of 5 photos per profile." }, 400);
        }

        const isFirst = (count ?? 0) === 0;
        const { data: inserted, error: iErr } = await supabaseAdmin
          .from("profile_images")
          .insert({
            profile_id: profile.id,
            bureau_id: profile.bureau_id,
            storage_path: storagePath,
            sort_order: count ?? 0,
            is_cover: isFirst,
          })
          .select("id, storage_path, is_cover, sort_order")
          .single();

        if (iErr) {
          await supabaseAdmin.storage.from("profile-images").remove([storagePath]).catch(() => {});
          return jsonResponse({ success: false, error: iErr.message });
        }

        if (isFirst || !profile.cover_image_path) {
          await supabaseAdmin
            .from("profiles")
            .update({ cover_image_path: storagePath, updated_at: new Date().toISOString() })
            .eq("id", profile.id);
        }

        return jsonResponse({ success: true, image: inserted });
      }

      case "delete_admin_profile_image": {
        const imageId = String(body?.imageId ?? "").trim();
        const profileId = String(body?.profileId ?? "").trim();
        const storagePath = String(body?.storagePath ?? "").trim();

        let imgRow: { id: string; profile_id: string; bureau_id: string; storage_path: string; is_cover: boolean } | null = null;
        if (imageId) {
          const { data } = await supabaseAdmin
            .from("profile_images")
            .select("id, profile_id, bureau_id, storage_path, is_cover")
            .eq("id", imageId)
            .maybeSingle();
          imgRow = data;
        } else if (profileId && storagePath) {
          const { data } = await supabaseAdmin
            .from("profile_images")
            .select("id, profile_id, bureau_id, storage_path, is_cover")
            .eq("profile_id", profileId)
            .eq("storage_path", storagePath)
            .maybeSingle();
          imgRow = data;
        }

        if (!imgRow) {
          return jsonResponse({ success: false, error: "Image not found" }, 404);
        }
        if (!canModerateBureau(roles, imgRow.bureau_id)) {
          return jsonResponse({ success: false, error: "Forbidden" }, 403);
        }

        await supabaseAdmin.storage.from("profile-images").remove([imgRow.storage_path]).catch(() => {});
        const { error: dErr } = await supabaseAdmin
          .from("profile_images")
          .delete()
          .eq("id", imgRow.id);
        if (dErr) return jsonResponse({ success: false, error: dErr.message });

        if (imgRow.is_cover) {
          const { data: nextImg } = await supabaseAdmin
            .from("profile_images")
            .select("id, storage_path")
            .eq("profile_id", imgRow.profile_id)
            .order("sort_order", { ascending: true })
            .limit(1)
            .maybeSingle();

          if (nextImg) {
            await supabaseAdmin
              .from("profile_images")
              .update({ is_cover: true })
              .eq("id", nextImg.id);
            await supabaseAdmin
              .from("profiles")
              .update({ cover_image_path: nextImg.storage_path, updated_at: new Date().toISOString() })
              .eq("id", imgRow.profile_id);
          } else {
            await supabaseAdmin
              .from("profiles")
              .update({ cover_image_path: null, updated_at: new Date().toISOString() })
              .eq("id", imgRow.profile_id);
          }
        }

        return jsonResponse({ success: true });
      }

      case "set_admin_cover_image": {
        const imageId = String(body?.imageId ?? "").trim();
        if (!imageId) {
          return jsonResponse({ success: false, error: "Missing imageId" }, 400);
        }
        const { data: imgRow } = await supabaseAdmin
          .from("profile_images")
          .select("id, profile_id, bureau_id, storage_path")
          .eq("id", imageId)
          .maybeSingle();
        if (!imgRow) {
          return jsonResponse({ success: false, error: "Image not found" }, 404);
        }
        if (!canModerateBureau(roles, imgRow.bureau_id)) {
          return jsonResponse({ success: false, error: "Forbidden" }, 403);
        }

        await supabaseAdmin
          .from("profile_images")
          .update({ is_cover: false })
          .eq("profile_id", imgRow.profile_id);
        await supabaseAdmin
          .from("profile_images")
          .update({ is_cover: true })
          .eq("id", imgRow.id);
        await supabaseAdmin
          .from("profiles")
          .update({ cover_image_path: imgRow.storage_path, updated_at: new Date().toISOString() })
          .eq("id", imgRow.profile_id);

        return jsonResponse({ success: true });
      }

      case "update_community": {
        if (!isMasterAdmin(roles)) {
          return jsonResponse({ success: false, error: "Forbidden" }, 403);
        }
        const communityId = String(body?.communityId ?? "").trim();
        if (!communityId) {
          return jsonResponse({ success: false, error: "Missing communityId" }, 400);
        }
        const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (typeof body?.name === "string" && body.name.trim().length >= 2) {
          const cleanName = body.name.trim();
          updates.name = cleanName;
          updates.slug = cleanName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "");
        }
        if (typeof body?.sortOrder === "number" && Number.isFinite(body.sortOrder)) {
          updates.sort_order = Math.trunc(body.sortOrder);
        }
        if (typeof body?.isActive === "boolean") {
          updates.is_active = body.isActive;
        }

        const { error: cErr } = await supabaseAdmin
          .from("communities")
          .update(updates)
          .eq("id", communityId);
        if (cErr) return jsonResponse({ success: false, error: cErr.message });

        if (typeof updates.name === "string") {
          await supabaseAdmin
            .from("bureaus")
            .update({ name: `${updates.name} ManaPelli Matrimony` })
            .eq("community_id", communityId)
            .eq("is_official", true);
        }

        return jsonResponse({ success: true });
      }

      case "delete_community": {
        if (!isMasterAdmin(roles)) {
          return jsonResponse({ success: false, error: "Forbidden" }, 403);
        }
        const communityId = String(body?.communityId ?? "").trim();
        if (!communityId) {
          return jsonResponse({ success: false, error: "Missing communityId" }, 400);
        }

        // Check if any profiles reference this community BEFORE deleting bureaus/mappings
        const { count: refProfiles } = await supabaseAdmin
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("community_id", communityId);

        if ((refProfiles ?? 0) > 0) {
          await supabaseAdmin
            .from("communities")
            .update({ is_active: false, updated_at: new Date().toISOString() })
            .eq("id", communityId);
          return jsonResponse({
            success: true,
            deactivatedOnly: true,
          });
        }

        const { data: officialBureaus } = await supabaseAdmin
          .from("bureaus")
          .select("id")
          .eq("community_id", communityId)
          .eq("is_official", true);

        if (officialBureaus?.length) {
          const officialIds = officialBureaus.map((b) => b.id);
          const { count: officialProfiles } = await supabaseAdmin
            .from("profiles")
            .select("id", { count: "exact", head: true })
            .in("bureau_id", officialIds);
          if ((officialProfiles ?? 0) > 0) {
            await supabaseAdmin
              .from("communities")
              .update({ is_active: false, updated_at: new Date().toISOString() })
              .eq("id", communityId);
            return jsonResponse({ success: true, deactivatedOnly: true });
          }
          await supabaseAdmin.from("bureau_communities").delete().in("bureau_id", officialIds);
          await supabaseAdmin.from("bureaus").delete().in("id", officialIds);
        }

        await supabaseAdmin.from("bureau_communities").delete().eq("community_id", communityId);

        const { error: dErr } = await supabaseAdmin
          .from("communities")
          .delete()
          .eq("id", communityId);

        if (dErr) {
          await supabaseAdmin
            .from("communities")
            .update({ is_active: false, updated_at: new Date().toISOString() })
            .eq("id", communityId);
          return jsonResponse({ success: true, deactivatedOnly: true });
        }

        return jsonResponse({ success: true, deactivatedOnly: false });
      }

      case "approve_community_request": {
        if (!isMasterAdmin(roles)) {
          return jsonResponse({ success: false, error: "Forbidden" }, 403);
        }
        const requestId = String(body?.requestId ?? "").trim();
        if (!requestId) {
          return jsonResponse({ success: false, error: "Missing requestId" }, 400);
        }
        const { data: reqRow } = await supabaseAdmin
          .from("community_requests")
          .select("id, community_name")
          .eq("id", requestId)
          .maybeSingle();
        if (!reqRow) {
          return jsonResponse({ success: false, error: "Request not found" }, 404);
        }

        const cleanName = reqRow.community_name.trim();
        const slug = cleanName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "");

        const { data: existing } = await supabaseAdmin
          .from("communities")
          .select("id")
          .ilike("name", cleanName)
          .maybeSingle();

        if (!existing) {
          const { error: insErr } = await supabaseAdmin
            .from("communities")
            .insert({ name: cleanName, slug, is_active: true });
          if (insErr) return jsonResponse({ success: false, error: insErr.message });
        }

        await supabaseAdmin
          .from("community_requests")
          .update({ status: "approved" })
          .eq("id", requestId);

        return jsonResponse({ success: true });
      }

      case "reject_community_request": {
        if (!isMasterAdmin(roles)) {
          return jsonResponse({ success: false, error: "Forbidden" }, 403);
        }
        const requestId = String(body?.requestId ?? "").trim();
        if (!requestId) {
          return jsonResponse({ success: false, error: "Missing requestId" }, 400);
        }
        const { error: uErr } = await supabaseAdmin
          .from("community_requests")
          .update({ status: "rejected" })
          .eq("id", requestId);
        if (uErr) return jsonResponse({ success: false, error: uErr.message });
        return jsonResponse({ success: true });
      }

      case "list_admin_vendors": {
        if (!isMasterAdmin(roles)) {
          return jsonResponse({ success: false, error: "Forbidden" }, 403);
        }
        const { data: vendors, error: vErr } = await supabaseAdmin
          .from("vendors")
          .select(
            "id, category, business_name, slug, owner_name, email, phone, whatsapp, city, service_cities, travels_outstation, experience_years, starting_price, about, instagram_url, youtube_url, website_url, cover_image_url, cover_image_path, specialties, details, packages, status, rejection_reason, is_verified, is_featured, created_at, approved_at, vendor_images(id, storage_path, public_url, caption, is_cover, sort_order)",
          )
          .order("created_at", { ascending: false });

        if (vErr) return jsonResponse({ success: false, error: vErr.message }, 500);

        const { data: inquiries } = await supabaseAdmin
          .from("vendor_inquiries")
          .select(
            "id, vendor_id, customer_name, customer_phone, customer_email, event_date, event_city, event_type, budget, message, status, created_at",
          )
          .order("created_at", { ascending: false })
          .limit(200);

        const countByVendor = new Map<string, number>();
        for (const inq of inquiries ?? []) {
          const vid = String((inq as Record<string, unknown>).vendor_id ?? "");
          countByVendor.set(vid, (countByVendor.get(vid) ?? 0) + 1);
        }

        const mapped = (vendors ?? []).map((v: Record<string, unknown>) => {
          const rawImgs = Array.isArray(v.vendor_images)
            ? (v.vendor_images as Array<Record<string, unknown>>)
            : [];
          const sorted = rawImgs.sort(
            (a, b) =>
              (b.is_cover ? 1 : 0) - (a.is_cover ? 1 : 0) ||
              Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0),
          );
          const { vendor_images: _omit, ...rest } = v;
          return {
            ...rest,
            service_cities: Array.isArray(rest.service_cities) ? rest.service_cities : [],
            specialties: Array.isArray(rest.specialties) ? rest.specialties : [],
            packages: Array.isArray(rest.packages) ? rest.packages : [],
            details: rest.details && typeof rest.details === "object" ? rest.details : {},
            images: sorted,
            inquiry_count: countByVendor.get(String(rest.id)) ?? 0,
          };
        });

        return jsonResponse({ success: true, vendors: mapped, inquiries: inquiries ?? [] });
      }

      case "upload_admin_vendor_image": {
        if (!isMasterAdmin(roles)) {
          return jsonResponse({ success: false, error: "Forbidden" }, 403);
        }
        const dataBase64 = String(body?.dataBase64 ?? "");
        if (!dataBase64 || dataBase64.length < 20 || dataBase64.length > 8_000_000) {
          return jsonResponse({ success: false, error: "Invalid image size (max ~6MB)." }, 400);
        }
        const bytes = new Uint8Array(Buffer.from(dataBase64, "base64"));
        let ext = "";
        let contentType = "";
        if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
          ext = "jpg";
          contentType = "image/jpeg";
        } else if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
          ext = "png";
          contentType = "image/png";
        } else if (bytes.length >= 4 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
          ext = "gif";
          contentType = "image/gif";
        } else if (
          bytes.length >= 12 &&
          bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
          bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
        ) {
          ext = "webp";
          contentType = "image/webp";
        } else {
          return jsonResponse({ success: false, error: "Image must be JPEG, PNG, WebP, or GIF." }, 400);
        }
        const storagePath = `vendors/${crypto.randomUUID()}.${ext}`;
        const { error: upErr } = await supabaseAdmin.storage
          .from("vendor-images")
          .upload(storagePath, bytes, { contentType, upsert: false });
        if (upErr) return jsonResponse({ success: false, error: upErr.message }, 500);
        const { data: pub } = supabaseAdmin.storage.from("vendor-images").getPublicUrl(storagePath);
        return jsonResponse({ success: true, storagePath, publicUrl: pub.publicUrl });
      }

      case "create_admin_vendor":
      case "update_admin_vendor": {
        if (!isMasterAdmin(roles)) {
          return jsonResponse({ success: false, error: "Forbidden" }, 403);
        }
        const isUpdate = action === "update_admin_vendor";
        const vendorId = isUpdate ? String(body?.id ?? "").trim() : "";
        const uuidRx = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (isUpdate && !uuidRx.test(vendorId)) {
          return jsonResponse({ success: false, error: "Invalid vendor id." }, 400);
        }
        const validCats = new Set([
          "photographer", "makeup_artist", "decorator", "venue",
          "catering", "purohit", "mehndi", "invitations", "other",
        ]);
        const category = String(body?.category ?? "").trim();
        const businessName = String(body?.business_name ?? "").trim().slice(0, 120);
        const ownerName = String(body?.owner_name ?? "").trim().slice(0, 100);
        const rawPhone = String(body?.phone ?? "").trim().slice(0, 30);
        const rawWhatsapp = String(body?.whatsapp ?? "").trim().slice(0, 30);
        const city = String(body?.city ?? "").trim().slice(0, 100);
        const emailVal = String(body?.email ?? "").trim().toLowerCase().slice(0, 160);

        if (!validCats.has(category)) {
          return jsonResponse({ success: false, error: "Invalid vendor category." }, 400);
        }
        if (businessName.length < 2 || ownerName.length < 2 || city.length < 2) {
          return jsonResponse({ success: false, error: "Business name, owner name, and city are required." }, 400);
        }
        if (rawPhone.replace(/\D/g, "").length < 6) {
          return jsonResponse({ success: false, error: "Valid phone number is required." }, 400);
        }

        const baseSlug = (String(body?.slug ?? "").trim() || businessName)
          .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 36) || "vendor";
        let slug = baseSlug;
        for (let i = 0; i < 6; i++) {
          let sq = supabaseAdmin.from("vendors").select("id").eq("slug", slug);
          if (isUpdate) sq = sq.neq("id", vendorId);
          const { data: exists } = await sq.maybeSingle();
          if (!exists) break;
          slug = `${baseSlug.slice(0, 31)}-${Math.random().toString(36).slice(2, 6)}`;
        }

        const phone = normalizePhoneNumber(rawPhone) || rawPhone;
        const whatsapp = rawWhatsapp ? normalizePhoneNumber(rawWhatsapp) || rawWhatsapp : phone;
        const packages = Array.isArray(body?.packages)
          ? body.packages.slice(0, 12).map((p: Record<string, unknown>) => ({
              title: String(p?.title ?? "").trim().slice(0, 120),
              price: Math.max(0, Math.min(Math.round(Number(p?.price ?? 0) || 0), 50_000_000)),
              ...(String(p?.duration ?? "").trim() ? { duration: String(p.duration).trim().slice(0, 80) } : {}),
              ...(String(p?.description ?? "").trim() ? { description: String(p.description).trim().slice(0, 500) } : {}),
            })).filter((p: { title: string }) => p.title.length > 0)
          : [];
        const rawPrice = body?.starting_price != null && String(body.starting_price).trim() !== ""
          ? Math.round(Number(body.starting_price) || 0)
          : 0;
        const posPkgPrices = packages.map((p: { price: number }) => p.price).filter((p: number) => p > 0);
        const startingPrice = rawPrice > 0 ? rawPrice : (posPkgPrices.length > 0 ? Math.min(...posPkgPrices) : null);

        const safeUrl = (v: unknown) => {
          const s = String(v ?? "").trim().slice(0, 250);
          if (!s || /^(javascript|data|vbscript|file):/i.test(s)) return null;
          return s;
        };
        const safePath = (p: string) =>
          p.length > 0 && p.length <= 400 && !p.includes("..") && !p.startsWith("/") &&
          /^(submissions|vendors)\/[a-zA-Z0-9._\/-]+$/.test(p);

        const hasImages = Array.isArray(body?.images);
        const images = hasImages
          ? body.images.slice(0, 12).map((img: Record<string, unknown>) => ({
              storage_path: String(img?.storage_path ?? "").trim(),
              public_url: String(img?.public_url ?? "").trim(),
              caption: String(img?.caption ?? "").trim().slice(0, 140) || null,
              is_cover: Boolean(img?.is_cover),
            })).filter((i: { storage_path: string; public_url: string }) =>
              safePath(i.storage_path) && /^https?:\/\//i.test(i.public_url),
            )
          : undefined;
        const coverImg = images?.find((i: { is_cover: boolean }) => i.is_cover) ?? images?.[0];

        const expNum = body?.experience_years != null && String(body.experience_years).trim() !== ""
          ? Math.min(Math.max(Math.round(Number(body.experience_years) || 0), 0), 80)
          : null;

        const payload: Record<string, unknown> = {
          category,
          business_name: businessName,
          slug,
          owner_name: ownerName,
          email: emailVal || null,
          phone,
          whatsapp,
          city,
          service_cities: Array.isArray(body?.service_cities)
            ? body.service_cities.slice(0, 20).map((s: unknown) => String(s ?? "").trim().slice(0, 80)).filter(Boolean)
            : [],
          travels_outstation: Boolean(body?.travels_outstation),
          experience_years: expNum,
          starting_price: startingPrice,
          about: String(body?.about ?? "").trim().slice(0, 2000) || null,
          instagram_url: safeUrl(body?.instagram_url),
          youtube_url: safeUrl(body?.youtube_url),
          website_url: safeUrl(body?.website_url),
          specialties: Array.isArray(body?.specialties)
            ? body.specialties.slice(0, 20).map((s: unknown) => String(s ?? "").trim().slice(0, 80)).filter(Boolean)
            : [],
          details: body?.details && typeof body.details === "object" && !Array.isArray(body.details) ? body.details : {},
          packages,
          updated_at: new Date().toISOString(),
        };
        if (typeof body?.is_verified === "boolean") payload.is_verified = body.is_verified;
        if (typeof body?.is_featured === "boolean") payload.is_featured = body.is_featured;
        if (hasImages) {
          payload.cover_image_url = coverImg?.public_url ?? null;
          payload.cover_image_path = coverImg?.storage_path ?? null;
        }

        let targetId = vendorId;
        if (isUpdate) {
          const { error: uErr } = await supabaseAdmin.from("vendors").update(payload).eq("id", vendorId);
          if (uErr) return jsonResponse({ success: false, error: uErr.message }, 500);
        } else {
          payload.status = "approved";
          payload.approved_at = new Date().toISOString();
          payload.is_verified = typeof body?.is_verified === "boolean" ? body.is_verified : true;
          const { data: ins, error: iErr } = await supabaseAdmin
            .from("vendors")
            .insert(payload)
            .select("id")
            .single();
          if (iErr || !ins) return jsonResponse({ success: false, error: iErr?.message || "Insert failed" }, 500);
          targetId = ins.id;
        }

        if (images) {
          let removedPaths: string[] = [];
          if (isUpdate) {
            const { data: oldImgs } = await supabaseAdmin
              .from("vendor_images")
              .select("storage_path")
              .eq("vendor_id", targetId);
            const newPathSet = new Set(images.map((i: { storage_path: string }) => i.storage_path));
            removedPaths = (oldImgs ?? [])
              .map((r: { storage_path: string }) => r.storage_path)
              .filter((p) => p && !newPathSet.has(p));
          }
          if (isUpdate) {
            const { error: delImgErr } = await supabaseAdmin
              .from("vendor_images")
              .delete()
              .eq("vendor_id", targetId);
            if (delImgErr) {
              console.error("[admin_update_vendor] delete vendor_images error:", delImgErr.message);
            }
          }
          if (images.length > 0) {
            const { error: insImgErr } = await supabaseAdmin.from("vendor_images").insert(
              images.map((img: { storage_path: string; public_url: string; caption: string | null; is_cover: boolean }, idx: number) => ({
                vendor_id: targetId,
                storage_path: img.storage_path,
                public_url: img.public_url,
                caption: img.caption,
                is_cover: coverImg ? img.storage_path === coverImg.storage_path : idx === 0,
                sort_order: idx,
              })),
            );
            if (insImgErr) {
              console.error("[admin_update_vendor] insert vendor_images error:", insImgErr.message);
              return jsonResponse({ success: false, error: insImgErr.message }, 500);
            }
          }
          if (removedPaths.length > 0) {
            await supabaseAdmin.storage.from("vendor-images").remove(removedPaths).catch(() => {});
          }
        }

        return jsonResponse({ success: true, vendorId: targetId, slug });
      }

      case "update_vendor_status": {
        if (!isMasterAdmin(roles)) {
          return jsonResponse({ success: false, error: "Forbidden" }, 403);
        }
        const vendorId = String(body?.id ?? "").trim();
        const status = String(body?.status ?? "").trim();
        const rejectionReason = String(body?.rejectionReason ?? "").trim().slice(0, 500);
        if (!vendorId || !["pending", "approved", "rejected"].includes(status)) {
          return jsonResponse({ success: false, error: "Invalid vendor or status." }, 400);
        }

        const { data: existing } = await supabaseAdmin
          .from("vendors")
          .select("id, business_name, email, slug")
          .eq("id", vendorId)
          .maybeSingle();
        if (!existing) {
          return jsonResponse({ success: false, error: "Vendor not found." }, 404);
        }

        const patch: Record<string, unknown> = { status, updated_at: new Date().toISOString() };
        if (status === "approved") {
          patch.approved_at = new Date().toISOString();
          patch.is_verified = true;
          patch.rejection_reason = null;
        } else if (status === "rejected") {
          patch.rejection_reason = rejectionReason || "Rejected by admin";
        }

        const { error: uErr } = await supabaseAdmin.from("vendors").update(patch).eq("id", vendorId);
        if (uErr) return jsonResponse({ success: false, error: uErr.message }, 500);

        if (existing.email && status === "approved") {
          sendEmail(
            existing.email,
            `${existing.business_name} is now live on ManaPelli Wedding Services!`,
            `<div style="font-family:'Segoe UI',Arial,sans-serif;max-width:560px;margin:0 auto;">
              <h2 style="color:#8B1E3F;">Your Vendor Profile is Live!</h2>
              <p>Congratulations! <strong>${escapeHtml(existing.business_name)}</strong> has been verified and approved on ManaPelli.</p>
              <p>
                <a href="https://manapelli.in/vendors/${escapeHtml(existing.slug)}" style="display:inline-block;padding:10px 18px;background:#8B1E3F;color:#fff;text-decoration:none;border-radius:8px;font-weight:600;">View Your Live Listing</a>
                <a href="https://manapelli.in/vendor-login" style="display:inline-block;padding:10px 18px;background:#f3f4f6;color:#111827;text-decoration:none;border-radius:8px;font-weight:600;margin-left:8px;">Open Vendor Portal</a>
              </p>
            </div>`,
          ).catch(() => {});
        }
        return jsonResponse({ success: true });
      }

      case "toggle_vendor_flag": {
        if (!isMasterAdmin(roles)) {
          return jsonResponse({ success: false, error: "Forbidden" }, 403);
        }
        const vendorId = String(body?.id ?? "").trim();
        const field = String(body?.field ?? "").trim();
        if (!vendorId || !["is_featured", "is_verified"].includes(field)) {
          return jsonResponse({ success: false, error: "Invalid vendor or flag." }, 400);
        }
        const value = Boolean(body?.value);
        const { error: uErr } = await supabaseAdmin
          .from("vendors")
          .update({ [field]: value, updated_at: new Date().toISOString() })
          .eq("id", vendorId);
        if (uErr) return jsonResponse({ success: false, error: uErr.message }, 500);
        return jsonResponse({ success: true });
      }

      case "delete_admin_vendor": {
        if (!isMasterAdmin(roles)) {
          return jsonResponse({ success: false, error: "Forbidden" }, 403);
        }
        const vendorId = String(body?.id ?? "").trim();
        if (!vendorId) {
          return jsonResponse({ success: false, error: "Missing vendor id." }, 400);
        }
        const { data: imgs } = await supabaseAdmin
          .from("vendor_images")
          .select("storage_path")
          .eq("vendor_id", vendorId);
        const paths = (imgs ?? []).map((i: Record<string, unknown>) => String(i.storage_path ?? "")).filter(Boolean);
        if (paths.length > 0) {
          await supabaseAdmin.storage.from("vendor-images").remove(paths);
        }
        const { error: dErr } = await supabaseAdmin.from("vendors").delete().eq("id", vendorId);
        if (dErr) return jsonResponse({ success: false, error: dErr.message }, 500);
        return jsonResponse({ success: true });
      }

      case "update_admin_inquiry_status": {
        if (!isMasterAdmin(roles)) {
          return jsonResponse({ success: false, error: "Forbidden" }, 403);
        }
        const inquiryId = String(body?.id ?? "").trim();
        const status = String(body?.status ?? "").trim();
        if (!inquiryId || !["new", "contacted", "booked", "closed"].includes(status)) {
          return jsonResponse({ success: false, error: "Invalid inquiry or status." }, 400);
        }
        const { error: uErr } = await supabaseAdmin
          .from("vendor_inquiries")
          .update({ status })
          .eq("id", inquiryId);
        if (uErr) return jsonResponse({ success: false, error: uErr.message }, 500);
        return jsonResponse({ success: true });
      }

      default:
        return jsonResponse({ success: false, error: `Unknown action: ${action}` }, 400);
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unexpected server error";
    console.error("[admin-actions] Error:", message);
    return jsonResponse({ success: false, error: "Unexpected server error" }, 500);
  }
});
