import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";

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

const DOMAIN_TYPOS: Record<string, string> = {
  "gamil.com": "gmail.com",
  "gmal.com": "gmail.com",
  "gmaill.com": "gmail.com",
  "gamil.co": "gmail.com",
  "gmai.com": "gmail.com",
  "gmai.co": "gmail.com",
  "yaho.com": "yahoo.com",
  "yahooo.com": "yahoo.com",
  "yahoo.co": "yahoo.com",
  "yaho.co.in": "yahoo.co.in",
  "hotmial.com": "hotmail.com",
  "hotmai.com": "hotmail.com",
  "outlok.com": "outlook.com",
  "outloo.com": "outlook.com",
  "iclaud.com": "icloud.com",
  "iclou.com": "icloud.com",
};

const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com",
  "tempmail.com",
  "10minutemail.com",
  "guerrillamail.com",
  "trashmail.com",
  "yopmail.com",
  "dispostable.com",
  "getnada.com",
  "temp-mail.org",
  "fakemailgenerator.com",
  "maildrop.cc",
  "throwawaymail.com",
  "boun.cr",
  "sharklasers.com",
]);

function validateEmailForBouncePrevention(rawEmail: string): {
  isValid: boolean;
  cleanEmail: string;
  error?: string;
  suggestedCorrection?: string;
} {
  const cleanEmail = (rawEmail || "").trim().toLowerCase();
  if (!cleanEmail) {
    return { isValid: false, cleanEmail, error: "Email address is required" };
  }
  if (cleanEmail.endsWith("@phone.manapelli.in")) {
    return {
      isValid: false,
      cleanEmail,
      error: "Cannot send email to synthetic phone address.",
    };
  }
  const emailRegex =
    /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
  if (!emailRegex.test(cleanEmail)) {
    return {
      isValid: false,
      cleanEmail,
      error: "Please enter a valid email format (e.g. name@gmail.com)",
    };
  }
  const [localPart, domain] = cleanEmail.split("@");
  if (DISPOSABLE_DOMAINS.has(domain)) {
    return {
      isValid: false,
      cleanEmail,
      error:
        "Temporary or disposable email addresses are not allowed. Please use your real email.",
    };
  }
  if (DOMAIN_TYPOS[domain]) {
    const suggestedCorrection = `${localPart}@${DOMAIN_TYPOS[domain]}`;
    return {
      isValid: false,
      cleanEmail,
      error: `Did you mean ${suggestedCorrection}? Please double-check your email domain.`,
      suggestedCorrection,
    };
  }
  return { isValid: true, cleanEmail };
}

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

function getSupabaseAdmin() {
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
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

async function sendEmail(
  to: string,
  subject: string,
  html: string,
): Promise<{ success: boolean; error?: string; provider?: string }> {
  if (to.endsWith("@phone.manapelli.in")) {
    return { success: false, error: "Skipping synthetic phone email" };
  }

  const zeptoKey = Deno.env.get("ZEPTOMAIL_API_KEY") ?? "";
  const senderEmail = Deno.env.get("ZEPTOMAIL_SENDER_EMAIL") || "hello@manapelli.in";

  if (zeptoKey && Date.now() >= zeptoExhaustedUntil) {
    try {
      const res = await fetch("https://cpaas.zoho.in/v1.1/email", {
        method: "POST",
        headers: {
          Authorization: zeptoKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: { address: senderEmail, name: "ManaPelli" },
          to: [{ email_address: { address: to } }],
          subject,
          htmlbody: html,
        }),
      });
      if (res.ok) {
        return { success: true, provider: "zeptomail" };
      }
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

  // Zoho SMTP fallback
  const smtpUser = Deno.env.get("ZOHO_SMTP_USER") || senderEmail;
  const smtpPass = Deno.env.get("ZOHO_SMTP_PASS") ?? "";
  if (!smtpPass) {
    return {
      success: false,
      error: "Email service is temporarily unavailable. Please try again later.",
    };
  }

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
    return { success: true, provider: "zoho_smtp" };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to send email";
    console.error("[ZohoSMTP] Error:", message);
    return { success: false, error: message };
  }
}

async function postTelegramMessage(message: string): Promise<boolean> {
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";
  const chatId = Deno.env.get("TELEGRAM_CHAT_ID") ?? "";
  if (!token || !chatId) {
    console.warn("[Telegram] Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID");
    return false;
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
    });
    return res.ok;
  } catch (err) {
    console.error("[Telegram] Error:", err);
    return false;
  }
}

function generateOtp(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(100000 + (arr[0] % 900000));
}

function otpEmailHtml(title: string, intro: string, otpCode: string, validityMinutes: number) {
  return `
    <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:500px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;background-color:#ffffff;">
      <div style="text-align:center;margin-bottom:20px;">
        <h1 style="color:#8B1E3F;margin:0;font-size:24px;font-weight:700;">ManaPelli</h1>
        <p style="color:#64748b;font-size:13px;margin:4px 0 0;text-transform:uppercase;letter-spacing:1px;">${escapeHtml(title)}</p>
      </div>
      <p style="color:#334155;font-size:15px;line-height:1.5;margin-bottom:20px;">${escapeHtml(intro)}</p>
      <div style="background-color:#FFF0F3;border:2px dashed #F8C8D2;padding:18px;text-align:center;border-radius:10px;margin:24px 0;">
        <span style="font-size:32px;font-weight:800;letter-spacing:8px;color:#8B1E3F;font-family:monospace;">${otpCode}</span>
      </div>
      <p style="color:#64748b;font-size:13px;line-height:1.5;">
        This verification code will expire in ${validityMinutes} minutes. If you did not request this code, please ignore this email.
      </p>
    </div>`;
}

function passwordResetSuccessHtml(cleanEmail: string) {
  return `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background-color:#f8fafc;font-family:'Segoe UI',Arial,sans-serif;">
  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;padding:32px 16px;">
    <tr><td align="center">
      <table width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#ffffff;border-radius:16px;border:1px solid #e2e8f0;overflow:hidden;">
        <tr><td style="padding:28px 24px 20px;text-align:center;border-bottom:1px solid #f1f5f9;">
          <h1 style="color:#8B1E3F;font-size:26px;font-weight:700;margin:0;font-family:Georgia,serif;">ManaPelli</h1>
          <p style="color:#64748b;font-size:12px;margin:4px 0 0;text-transform:uppercase;letter-spacing:1px;font-weight:600;">Security Notification</p>
        </td></tr>
        <tr><td style="padding:24px;">
          <div style="background-color:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px;padding:20px;text-align:center;margin-bottom:20px;">
            <h2 style="color:#166534;font-size:17px;font-weight:700;margin:0 0 4px;">Password Updated</h2>
            <p style="color:#15803d;font-size:13px;margin:0;">Your ManaPelli account password has been changed successfully.</p>
          </div>
          <p style="color:#334155;font-size:14px;line-height:1.6;margin:0 0 16px;">
            This email confirms that the password for your ManaPelli account (<strong>${escapeHtml(cleanEmail)}</strong>) was changed successfully. You can now sign in using your new password.
          </p>
          <p style="color:#475569;font-size:12px;line-height:1.5;margin:0;">
            If you did not request this change, please reset your password immediately or contact support@manapelli.in.
          </p>
        </td></tr>
        <tr><td style="background-color:#f8fafc;padding:16px 24px;text-align:center;border-top:1px solid #e2e8f0;">
          <p style="margin:0;font-size:12px;color:#94a3b8;">© ${new Date().getFullYear()} ManaPelli · manapelli.in</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ success: false, error: "Method not allowed" }, 405);
  }

  try {
    const body = await req.json();
    const action = String(body?.action ?? "");
    const supabaseAdmin = getSupabaseAdmin();

    // Lightweight honeypot check for public submission actions
    if (body?.honeypot && String(body.honeypot).trim() !== "") {
      return jsonResponse({ success: false, error: "Automated submission detected." }, 400);
    }

    switch (action) {
      case "send_registration_otp": {
        const validation = validateEmailForBouncePrevention(String(body?.email ?? ""));
        if (!validation.isValid) {
          return jsonResponse({
            success: false,
            error: validation.error,
            suggestedCorrection: validation.suggestedCorrection,
          });
        }
        const cleanEmail = validation.cleanEmail;

        const { data: manaProfile } = await supabaseAdmin
          .from("profiles")
          .select("id")
          .ilike("email", cleanEmail)
          .limit(1)
          .maybeSingle();

        const authUser = manaProfile ? null : await findAuthUserByEmail(supabaseAdmin, cleanEmail);

        if (manaProfile || authUser) {
          return jsonResponse({
            success: false,
            isAlreadyRegistered: true,
            email: cleanEmail,
            error: "An account with this email already exists in ManaPelli! Please log in.",
          });
        }

        const otpCode = generateOtp();
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

        const { error: upsertErr } = await supabaseAdmin
          .from("email_otps")
          .upsert(
            {
              email: cleanEmail,
              otp_code: otpCode,
              otp_expires_at: expiresAt,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "email" },
          );

        if (upsertErr) {
          console.error("[send_registration_otp] DB error:", upsertErr.message);
          return jsonResponse({
            success: false,
            error: "Failed to generate verification code. Please try again.",
          });
        }

        const emailRes = await sendEmail(
          cleanEmail,
          "Your ManaPelli Email Verification OTP",
          otpEmailHtml(
            "Email Verification Code",
            "Welcome to ManaPelli Matrimony! Use the 6-digit verification code below to verify your email address and continue creating your profile:",
            otpCode,
            10,
          ),
        );

        if (!emailRes.success) {
          return jsonResponse({
            success: false,
            error: emailRes.error || "Failed to deliver verification email.",
          });
        }

        return jsonResponse({ success: true, email: cleanEmail });
      }

      case "verify_registration_otp": {
        const cleanEmail = String(body?.email ?? "").trim().toLowerCase();
        const cleanOtp = String(body?.otp ?? "").trim();
        if (!cleanEmail || !/^\d{6}$/.test(cleanOtp)) {
          return jsonResponse({
            success: false,
            error: "Please enter the 6-digit OTP code sent to your email.",
          });
        }

        const { data: entry, error: fetchErr } = await supabaseAdmin
          .from("email_otps")
          .select("otp_code, otp_expires_at")
          .eq("email", cleanEmail)
          .maybeSingle();

        if (fetchErr || !entry || !entry.otp_code || entry.otp_code !== cleanOtp) {
          return jsonResponse({
            success: false,
            error: "Invalid 6-digit OTP code. Please check and try again.",
          });
        }
        if (entry.otp_expires_at && new Date(entry.otp_expires_at) < new Date()) {
          return jsonResponse({
            success: false,
            error: "OTP code has expired. Please request a new verification code.",
          });
        }
        return jsonResponse({ success: true, email: cleanEmail });
      }

      case "send_password_reset_otp": {
        const validation = validateEmailForBouncePrevention(String(body?.email ?? ""));
        if (!validation.isValid) {
          return jsonResponse({
            success: false,
            error: validation.error,
            suggestedCorrection: validation.suggestedCorrection,
          });
        }
        const cleanEmail = validation.cleanEmail;

        const { data: manaProfile } = await supabaseAdmin
          .from("profiles")
          .select("id")
          .ilike("email", cleanEmail)
          .limit(1)
          .maybeSingle();
        const { data: bureauRow } = !manaProfile
          ? await supabaseAdmin
              .from("bureaus")
              .select("id")
              .or(`contact_email.ilike.${cleanEmail},pending_admin_email.ilike.${cleanEmail}`)
              .limit(1)
              .maybeSingle()
          : { data: null };
        const authUser =
          !manaProfile && !bureauRow
            ? await findAuthUserByEmail(supabaseAdmin, cleanEmail)
            : null;

        if (!manaProfile && !bureauRow && !authUser) {
          return jsonResponse({
            success: false,
            error:
              "This email is not registered in our database. Please check your email or create a profile.",
          });
        }

        const otpCode = generateOtp();
        const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

        const { error: upsertErr } = await supabaseAdmin
          .from("email_otps")
          .upsert(
            {
              email: cleanEmail,
              otp_code: otpCode,
              otp_expires_at: expiresAt,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "email" },
          );

        if (upsertErr) {
          console.error("[send_password_reset_otp] DB error:", upsertErr.message);
          return jsonResponse({
            success: false,
            error: "Failed to generate password reset code. Please try again.",
          });
        }

        const emailRes = await sendEmail(
          cleanEmail,
          "Your ManaPelli Password Reset Code",
          otpEmailHtml(
            "Password Reset Request",
            "You requested to reset your ManaPelli account password. Use the 6-digit OTP code below to verify your request:",
            otpCode,
            15,
          ),
        );

        if (!emailRes.success) {
          return jsonResponse({
            success: false,
            error: emailRes.error || "Failed to deliver password reset email.",
          });
        }

        return jsonResponse({ success: true, email: cleanEmail });
      }

      case "reset_password_with_otp": {
        const cleanEmail = String(body?.email ?? "").trim().toLowerCase();
        const cleanOtp = String(body?.otp ?? "").trim();
        const newPassword = String(body?.newPassword ?? "");

        if (!cleanEmail || !/^\d{6}$/.test(cleanOtp)) {
          return jsonResponse({
            success: false,
            error: "OTP code must be 6 digits.",
          });
        }
        if (newPassword.length < 6 || newPassword.length > 72) {
          return jsonResponse({
            success: false,
            error: "Password must be at least 6 characters.",
          });
        }

        const { data: entry, error: fetchErr } = await supabaseAdmin
          .from("email_otps")
          .select("otp_code, otp_expires_at")
          .eq("email", cleanEmail)
          .maybeSingle();

        if (fetchErr || !entry || !entry.otp_code || entry.otp_code !== cleanOtp) {
          return jsonResponse({
            success: false,
            error: "Invalid or missing 6-digit OTP code. Please check and try again.",
          });
        }
        if (entry.otp_expires_at && new Date(entry.otp_expires_at) < new Date()) {
          return jsonResponse({
            success: false,
            error: "OTP code has expired. Please request a new reset code.",
          });
        }

        // Delete used OTP immediately
        await supabaseAdmin.from("email_otps").delete().eq("email", cleanEmail);

        // Locate auth user (via profile.user_id first, then admin list)
        const { data: profileRow } = await supabaseAdmin
          .from("profiles")
          .select("id, user_id")
          .ilike("email", cleanEmail)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        let authUserId = (profileRow?.user_id as string | null) ?? null;
        if (!authUserId) {
          const matchUser = await findAuthUserByEmail(supabaseAdmin, cleanEmail);
          authUserId = matchUser?.id ?? null;
        }

        if (authUserId) {
          const { error: updateErr } = await supabaseAdmin.auth.admin.updateUserById(
            authUserId,
            { password: newPassword, email_confirm: true },
          );
          if (updateErr) {
            return jsonResponse({ success: false, error: updateErr.message });
          }
        } else {
          const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
            email: cleanEmail,
            password: newPassword,
            email_confirm: true,
          });
          if (createErr) {
            return jsonResponse({ success: false, error: createErr.message });
          }
          authUserId = created.user?.id ?? null;
        }

        // Keep profiles.last_password in sync (and link user_id if missing)
        if (profileRow) {
          const profileUpdate: Record<string, unknown> = {
            last_password: newPassword,
            updated_at: new Date().toISOString(),
          };
          if (authUserId && !profileRow.user_id) {
            profileUpdate.user_id = authUserId;
          }
          await supabaseAdmin.from("profiles").update(profileUpdate).eq("id", profileRow.id);
        }

        // Also update bureau admin_password if this email belongs to a bureau admin
        await supabaseAdmin
          .from("bureaus")
          .update({ admin_password: newPassword })
          .or(`contact_email.ilike.${cleanEmail},pending_admin_email.ilike.${cleanEmail}`);

        // Send confirmation email asynchronously (do not fail reset if email fails)
        sendEmail(
          cleanEmail,
          "Password Changed Successfully - ManaPelli",
          passwordResetSuccessHtml(cleanEmail),
        ).catch((err) => console.error("[reset_password_with_otp] Email error:", err));

        return jsonResponse({
          success: true,
          message: "Password updated successfully! You can now sign in with your new password.",
        });
      }

      case "resolve_login_identifier": {
        const raw = String(body?.identifier ?? "").trim();
        if (!raw) return jsonResponse({ success: true, resolvedEmail: "" });

        if (raw.includes("@")) {
          const emailLower = raw.toLowerCase();
          try {
            const { data: matchedProfile } = await supabaseAdmin
              .from("profiles")
              .select("user_id, email")
              .ilike("email", emailLower)
              .not("user_id", "is", null)
              .limit(1)
              .maybeSingle();
            if (matchedProfile?.user_id) {
              const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(
                matchedProfile.user_id,
              );
              if (authUser?.user?.email && authUser.user.email.toLowerCase() !== emailLower) {
                await supabaseAdmin.auth.admin.updateUserById(matchedProfile.user_id, {
                  email: emailLower,
                  email_confirm: true,
                });
              }
            }
          } catch (e) {
            console.warn("[resolve_login_identifier] Email sync warning:", e);
          }
          return jsonResponse({ success: true, resolvedEmail: emailLower });
        }

        const normalizedPhone = normalizePhoneNumber(raw);
        if (!normalizedPhone) return jsonResponse({ success: true, resolvedEmail: raw });

        const { data: profile } = await supabaseAdmin
          .from("profiles")
          .select("email, user_id")
          .not("user_id", "is", null)
          .filter("phone", "ilike", `%${normalizedPhone}%`)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (profile?.user_id) {
          const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(profile.user_id);
          if (authUser?.user?.email) {
            if (profile.email && authUser.user.email.toLowerCase() !== profile.email.toLowerCase()) {
              try {
                await supabaseAdmin.auth.admin.updateUserById(profile.user_id, {
                  email: profile.email.toLowerCase(),
                  email_confirm: true,
                });
                return jsonResponse({ success: true, resolvedEmail: profile.email.toLowerCase() });
              } catch {
                return jsonResponse({ success: true, resolvedEmail: authUser.user.email });
              }
            }
            return jsonResponse({ success: true, resolvedEmail: authUser.user.email });
          }
          if (profile.email) {
            return jsonResponse({ success: true, resolvedEmail: profile.email.toLowerCase() });
          }
        }

        const { data: bureau } = await supabaseAdmin
          .from("bureaus")
          .select("id, contact_email, pending_admin_email, admin_user_id")
          .filter("contact_phone", "ilike", `%${normalizedPhone}%`)
          .limit(1)
          .maybeSingle();

        if (bureau) {
          if (bureau.admin_user_id) {
            const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(
              bureau.admin_user_id,
            );
            if (authUser?.user?.email) {
              return jsonResponse({ success: true, resolvedEmail: authUser.user.email });
            }
          }
          const fallbackEmail =
            bureau.pending_admin_email?.trim().toLowerCase() ||
            bureau.contact_email?.trim().toLowerCase() ||
            `${normalizedPhone}@phone.manapelli.in`;
          return jsonResponse({ success: true, resolvedEmail: fallbackEmail });
        }

        return jsonResponse({
          success: true,
          resolvedEmail: `${normalizedPhone}@phone.manapelli.in`,
        });
      }

      case "check_login_account_status": {
        const raw = String(body?.identifier ?? "").trim();
        const portal = String(body?.portal ?? "user");
        if (!raw) return jsonResponse({ success: true, notice: null });

        if (portal === "user") {
          let query = supabaseAdmin
            .from("profiles")
            .select("id, status, full_name, rejection_reason, bureaus(name)")
            .order("created_at", { ascending: false })
            .limit(1);

          if (raw.includes("@")) {
            query = query.ilike("email", raw);
          } else {
            const normalizedPhone = normalizePhoneNumber(raw);
            if (!normalizedPhone) return jsonResponse({ success: true, notice: null });
            query = query.filter("phone", "ilike", `%${normalizedPhone}%`);
          }

          const { data: profile } = await query.maybeSingle();
          if (profile) {
            const bureauName =
              (profile.bureaus as { name?: string } | null)?.name || "your marriage bureau";
            if (profile.status === "pending") {
              return jsonResponse({
                success: true,
                notice: {
                  status: "pending",
                  title: "Profile Awaiting Approval",
                  message: `Your profile for ${profile.full_name} has been submitted and is currently awaiting approval from ${bureauName}. Once approved by the bureau, your login account will be activated.`,
                },
              });
            }
            if (profile.status === "rejected") {
              const reason = profile.rejection_reason
                ? ` Reason: ${profile.rejection_reason}.`
                : "";
              return jsonResponse({
                success: true,
                notice: {
                  status: "rejected",
                  title: "Profile Not Approved",
                  message: `Your profile for ${profile.full_name} was not approved by ${bureauName}.${reason} Please contact the bureau for assistance.`,
                },
              });
            }
          }
        }

        if (portal === "bureau_admin" || portal === "bureau") {
          let bQuery = supabaseAdmin.from("bureaus").select("id, name, status").limit(1);
          if (raw.includes("@")) {
            const safeEmail = raw.toLowerCase().replace(/[,()"']/g, "");
            if (!safeEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(safeEmail)) {
              return jsonResponse({ success: true, notice: null });
            }
            bQuery = bQuery.or(`contact_email.ilike.${safeEmail},pending_admin_email.ilike.${safeEmail}`);
          } else {
            const normalizedPhone = normalizePhoneNumber(raw);
            if (!normalizedPhone) return jsonResponse({ success: true, notice: null });
            bQuery = bQuery.filter("contact_phone", "ilike", `%${normalizedPhone}%`);
          }
          const { data: bureau } = await bQuery.maybeSingle();
          if (bureau) {
            if (bureau.status === "pending") {
              return jsonResponse({
                success: true,
                notice: {
                  status: "pending",
                  title: "Bureau Application Under Review",
                  message: `Your bureau application for "${bureau.name}" is currently under review by ManaPelli Master Admin. You will receive an activation email once approved.`,
                },
              });
            }
            if (bureau.status === "rejected") {
              return jsonResponse({
                success: true,
                notice: {
                  status: "rejected",
                  title: "Bureau Application Not Approved",
                  message: `Your bureau application for "${bureau.name}" was not approved. Please contact support@manapelli.in for more details.`,
                },
              });
            }
          }
        }

        return jsonResponse({ success: true, notice: null });
      }

      case "update_pending_profile_extended": {
        const profileId = String(body?.profileId ?? "").trim();
        const email = String(body?.email ?? "").trim().toLowerCase();
        const fields = (body?.fields ?? {}) as Record<string, unknown>;
        if (!profileId) {
          return jsonResponse({ success: false, error: "Missing profileId" }, 400);
        }

        const { data: existing } = await supabaseAdmin
          .from("profiles")
          .select("id, bureau_id, full_name, status, user_id, email, last_password, created_at")
          .eq("id", profileId)
          .maybeSingle();

        if (!existing) {
          return jsonResponse({ success: false, error: "Profile not found" }, 404);
        }
        // Strict guard: only newly created, unlinked, pending registrations can update extended fields
        const ageMs = Date.now() - new Date(existing.created_at).getTime();
        const emailMatches =
          !existing.email || (email && existing.email.trim().toLowerCase() === email);
        if (existing.status !== "pending" || existing.user_id || ageMs > 15 * 60 * 1000 || !emailMatches) {
          return jsonResponse({ success: false, error: "Not permitted for this profile" }, 403);
        }

        const allowedKeys = new Set([
          "allow_cross_bureau",
          "community_other",
          "height",
          "salary_currency",
          "father_name",
          "father_occupation",
          "mother_name",
          "mother_occupation",
          "siblings_count",
          "siblings",
          "education",
          "college",
          "employer",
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
          "brothers",
          "sisters",
          "family_values",
          "family_status",
          "contact_person",
          "address",
        ]);

        const updatePayload: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(fields)) {
          if (allowedKeys.has(k)) updatePayload[k] = v;
        }
        if (Object.keys(updatePayload).length > 0) {
          updatePayload.updated_at = new Date().toISOString();
          const { error: uErr } = await supabaseAdmin
            .from("profiles")
            .update(updatePayload)
            .eq("id", profileId);

          if (uErr) return jsonResponse({ success: false, error: uErr.message });
        }

        // Honor bureau auto_approve_profiles setting for new self-registrations
        let autoApproved = false;
        const { data: bureauRow } = await supabaseAdmin
          .from("bureaus")
          .select("auto_approve_profiles")
          .eq("id", existing.bureau_id)
          .maybeSingle();

        const targetEmail = existing.email?.trim().toLowerCase() || "";
        const regPassword = existing.last_password?.trim() || "";
        if (bureauRow?.auto_approve_profiles && targetEmail && regPassword.length >= 6) {
          let authUserId: string | null = null;
          const { data: created, error: cErr } = await supabaseAdmin.auth.admin.createUser({
            email: targetEmail,
            password: regPassword,
            email_confirm: true,
          });
          if (cErr) {
            // Security: never overwrite password or hijack an existing Auth user during unauthenticated auto-approve.
            // Leave profile pending for manual bureau review if the email already exists in auth.users.
            console.warn(
              "[auto-approve] Skipping auto-approve for existing/conflicting auth email:",
              cErr.message,
            );
            authUserId = null;
          } else {
            authUserId = created.user?.id ?? null;
          }

          if (authUserId) {
            const { data: existingRole } = await supabaseAdmin
              .from("user_roles")
              .select("id")
              .eq("user_id", authUserId)
              .eq("role", "user")
              .is("bureau_id", null)
              .limit(1)
              .maybeSingle();
            if (!existingRole) {
              await supabaseAdmin
                .from("user_roles")
                .insert({ user_id: authUserId, role: "user", bureau_id: null });
            }

            const { error: apErr } = await supabaseAdmin
              .from("profiles")
              .update({
                status: "approved",
                approved_at: new Date().toISOString(),
                user_id: authUserId,
                updated_at: new Date().toISOString(),
              })
              .eq("id", profileId);

            if (!apErr) {
              autoApproved = true;
              const firstName = escapeHtml((existing.full_name || "Member").split(" ")[0]);
              sendEmail(
                targetEmail,
                "Welcome to ManaPelli — Your Account is Active!",
                `<div style="font-family:'Segoe UI',Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
                  <h1 style="color:#8B1E3F;margin:0 0 12px;">Welcome, ${firstName}! 🎉</h1>
                  <p style="color:#334155;font-size:15px;line-height:1.5;">Your profile has been automatically approved and your account is now active on ManaPelli.</p>
                  <p style="color:#334155;font-size:14px;"><strong>Login Email:</strong> ${escapeHtml(targetEmail)}</p>
                  <p style="color:#64748b;font-size:13px;">Sign in using the password you chose during registration.</p>
                </div>`,
              ).catch(() => {});
            }
          }
        }

        return jsonResponse({ success: true, autoApproved });
      }

      case "set_pending_bureau_all_communities": {
        const bureauId = String(body?.bureauId ?? "").trim();
        const email = String(body?.email ?? "").trim().toLowerCase();
        if (!bureauId) {
          return jsonResponse({ success: false, error: "Missing bureauId" }, 400);
        }

        const { data: existing } = await supabaseAdmin
          .from("bureaus")
          .select("id, status, admin_user_id, contact_email, pending_admin_email, created_at")
          .eq("id", bureauId)
          .maybeSingle();

        if (!existing) {
          return jsonResponse({ success: false, error: "Bureau not found" }, 404);
        }
        const ageMs = Date.now() - new Date(existing.created_at).getTime();
        const storedEmail = (existing.pending_admin_email || existing.contact_email || "")
          .trim()
          .toLowerCase();
        const emailMatches = !storedEmail || (email && storedEmail === email);
        if (existing.status !== "pending" || existing.admin_user_id || ageMs > 15 * 60 * 1000 || !emailMatches) {
          return jsonResponse({ success: false, error: "Not permitted for this bureau" }, 403);
        }

        const { error: uErr } = await supabaseAdmin
          .from("bureaus")
          .update({ serves_all_communities: true })
          .eq("id", bureauId);
        if (uErr) return jsonResponse({ success: false, error: uErr.message });
        return jsonResponse({ success: true });
      }

      case "get_public_proposal": {
        const profileId = String(body?.profileId ?? "").trim();
        if (!profileId) {
          return jsonResponse({ success: false, error: "Missing profileId" }, 400);
        }
        const { data: profile } = await supabaseAdmin
          .from("profiles")
          .select(
            "id, full_name, dob, gender, community, occupation, current_place, native_place, cover_image_path, status, education, college, employer, height, marital_status, diet, religion, about_me, bureaus(name)",
          )
          .eq("id", profileId)
          .eq("status", "approved")
          .maybeSingle();

        if (!profile) {
          return jsonResponse({ success: true, proposal: null });
        }

        const age = profile.dob
          ? Math.floor((Date.now() - new Date(profile.dob).getTime()) / (365.25 * 24 * 3600 * 1000))
          : null;
        let signedCoverUrl: string | null = null;
        if (profile.cover_image_path) {
          const { data: signed } = await supabaseAdmin.storage
            .from("profile-images")
            .createSignedUrl(profile.cover_image_path, 3600);
          signedCoverUrl = signed?.signedUrl ?? null;
        }

        // Safe non-PII public preview only (never expose phone, email, address, or contact_person)
        return jsonResponse({
          success: true,
          proposal: {
            id: profile.id,
            full_name: profile.full_name,
            age,
            gender: profile.gender,
            community: profile.community,
            occupation: profile.occupation,
            current_place: profile.current_place || profile.native_place,
            education: profile.education ?? null,
            college: profile.college ?? null,
            employer: profile.employer ?? null,
            height: profile.height ?? null,
            marital_status: profile.marital_status ?? null,
            diet: profile.diet ?? null,
            religion: profile.religion ?? null,
            about_me: profile.about_me ?? null,
            bureau_name: (profile.bureaus as { name?: string } | null)?.name || "ManaPelli Bureau",
            signed_cover_url: signedCoverUrl,
          },
        });
      }

      case "check_duplicate_phone": {
        const normalized = normalizePhoneNumber(String(body?.phone ?? ""));
        if (!normalized || normalized.length < 7) {
          return jsonResponse({ success: true, exists: false });
        }

        // Paginate in chunks of 1,000 so duplicate detection never silently misses older profiles past 500 rows
        const pageSize = 1000;
        let exists = false;
        for (let page = 0; page < 10; page++) {
          const from = page * pageSize;
          const to = from + pageSize - 1;
          const { data: matches, error: qErr } = await supabaseAdmin
            .from("profiles")
            .select("id, phone")
            .not("phone", "is", null)
            .range(from, to);

          if (qErr || !matches?.length) break;
          if (matches.some((row) => normalizePhoneNumber(row.phone) === normalized)) {
            exists = true;
            break;
          }
          if (matches.length < pageSize) break;
        }

        return jsonResponse({ success: true, exists });
      }

      case "notify_new_profile": {
        const profileId = String(body?.profileId ?? "");
        if (!profileId) {
          return jsonResponse({ success: false, error: "Missing profileId" }, 400);
        }
        const { data: profile } = await supabaseAdmin
          .from("profiles")
          .select("full_name, gender, community, email, phone, bureau_id, bureaus(name)")
          .eq("id", profileId)
          .maybeSingle();

        if (!profile) {
          return jsonResponse({ success: false, error: "Profile not found" }, 404);
        }

        const bureauName = (profile.bureaus as { name?: string } | null)?.name || "Default";
        const msg = `🔔 <b>New Profile Submitted on ManaPelli (Mobile)!</b>

👤 <b>Candidate:</b> ${escapeHtml(profile.full_name || "N/A")}
⚧ <b>Gender:</b> ${escapeHtml(profile.gender || "N/A")}
🏰 <b>Bureau:</b> ${escapeHtml(bureauName)}
👥 <b>Community:</b> ${escapeHtml(profile.community || "General")}
📱 <b>Phone:</b> ${escapeHtml(profile.phone || "N/A")}
📧 <b>Email:</b> ${escapeHtml(profile.email || "N/A")}

🔗 <a href="https://manapelli.in/master">Open Master Admin Dashboard</a>`;

        const sent = await postTelegramMessage(msg);
        return jsonResponse({ success: true, sent });
      }

      case "notify_community_request": {
        const communityName = String(body?.communityName ?? "").trim();
        if (!communityName) {
          return jsonResponse({ success: false, error: "Missing communityName" }, 400);
        }
        const contactEmail = body?.contactEmail ? String(body.contactEmail).trim() : null;
        const contactPhone = body?.contactPhone ? String(body.contactPhone).trim() : null;
        const notes = body?.notes ? String(body.notes).trim() : null;

        const msg = `🏷️ <b>New Community Requested on ManaPelli (Mobile)!</b>

🏰 <b>Community:</b> ${escapeHtml(communityName)}
📱 <b>Phone:</b> ${escapeHtml(contactPhone || "N/A")}
📧 <b>Email:</b> ${escapeHtml(contactEmail || "N/A")}
${notes ? `📝 <b>Notes:</b> ${escapeHtml(notes)}\n` : ""}
🔗 <a href="https://manapelli.in/master">Review in Master Admin</a>`;

        const sent = await postTelegramMessage(msg);
        return jsonResponse({ success: true, sent });
      }

      case "notify_support_ticket": {
        const name = String(body?.name ?? "").trim();
        const email = String(body?.email ?? "").trim();
        const phone = body?.phone ? String(body.phone).trim() : null;
        const subject = String(body?.subject ?? "General Inquiry").trim();
        const message = String(body?.message ?? "").trim();
        if (!name || !email || !message) {
          return jsonResponse({ success: false, error: "Missing ticket details" }, 400);
        }
        const safeMsg = message.length > 500 ? `${message.slice(0, 500)}…` : message;

        const msg = `🆘 <b>New Support Ticket on ManaPelli (Mobile)!</b>

👤 <b>User:</b> ${escapeHtml(name)}
📌 <b>Subject:</b> ${escapeHtml(subject)}
📱 <b>Phone:</b> ${escapeHtml(phone || "N/A")}
📧 <b>Email:</b> ${escapeHtml(email)}

💬 <b>Message:</b>
<i>${escapeHtml(safeMsg)}</i>

🔗 <a href="https://manapelli.in/master">Open Support Inbox</a>`;

        const sent = await postTelegramMessage(msg);
        return jsonResponse({ success: true, sent });
      }

      case "list_public_vendors": {
        const category = String(body?.category ?? "all").trim();
        const cityFilter = String(body?.city ?? "").trim().toLowerCase();
        const search = String(body?.q ?? "").trim().toLowerCase();
        const maxPriceNum = body?.maxPrice != null ? Number(body.maxPrice) : 0;
        const limitNum = body?.limit != null ? Math.min(Math.max(Number(body.limit), 1), 100) : 0;

        let query = supabaseAdmin
          .from("vendors")
          .select(
            "id, category, business_name, slug, owner_name, phone, whatsapp, city, service_cities, travels_outstation, experience_years, starting_price, about, instagram_url, youtube_url, website_url, cover_image_url, cover_image_path, specialties, details, packages, status, is_verified, is_featured, created_at, approved_at",
          )
          .eq("status", "approved")
          .order("is_featured", { ascending: false })
          .order("is_verified", { ascending: false })
          .order("created_at", { ascending: false });

        if (category && category !== "all") {
          query = query.eq("category", category);
        }

        const { data: rows, error: vErr } = await query;
        if (vErr) {
          console.error("[list_public_vendors] DB error:", vErr.message);
          return jsonResponse({ success: false, error: vErr.message }, 500);
        }

        let list = (rows ?? []).map((v: Record<string, unknown>) => ({
          ...v,
          service_cities: Array.isArray(v.service_cities) ? v.service_cities : [],
          specialties: Array.isArray(v.specialties) ? v.specialties : [],
          packages: Array.isArray(v.packages) ? v.packages : [],
          details: v.details && typeof v.details === "object" ? v.details : {},
        }));

        if (cityFilter) {
          list = list.filter((v: Record<string, unknown>) => {
            if (v.travels_outstation) return true;
            if (String(v.city ?? "").toLowerCase().includes(cityFilter)) return true;
            const scs = v.service_cities as string[];
            return scs.some((sc) => String(sc).toLowerCase().includes(cityFilter));
          });
        }

        if (search) {
          list = list.filter((v: Record<string, unknown>) => {
            const hay = [
              String(v.business_name ?? ""),
              String(v.owner_name ?? ""),
              String(v.city ?? ""),
              ...(v.service_cities as string[]),
              ...(v.specialties as string[]),
              String(v.about ?? ""),
            ]
              .join(" ")
              .toLowerCase();
            return hay.includes(search);
          });
        }

        if (Number.isFinite(maxPriceNum) && maxPriceNum > 0) {
          list = list.filter(
            (v: Record<string, unknown>) =>
              v.starting_price != null && Number(v.starting_price) <= maxPriceNum,
          );
        }

        if (Number.isFinite(limitNum) && limitNum > 0) {
          list = list.slice(0, limitNum);
        }

        return jsonResponse({ success: true, vendors: list });
      }

      case "get_public_vendor_by_slug": {
        const slug = String(body?.slug ?? "").trim();
        if (!slug) {
          return jsonResponse({ success: false, error: "Missing vendor slug." }, 400);
        }

        const { data: vendor, error: vErr } = await supabaseAdmin
          .from("vendors")
          .select(
            "id, category, business_name, slug, owner_name, phone, whatsapp, city, service_cities, travels_outstation, experience_years, starting_price, about, instagram_url, youtube_url, website_url, cover_image_url, cover_image_path, specialties, details, packages, status, is_verified, is_featured, created_at, approved_at",
          )
          .eq("slug", slug)
          .eq("status", "approved")
          .maybeSingle();

        if (vErr) {
          console.error("[get_public_vendor_by_slug] DB error:", vErr.message);
          return jsonResponse({ success: false, error: vErr.message }, 500);
        }
        if (!vendor) {
          return jsonResponse({ success: true, vendor: null });
        }

        const { data: images } = await supabaseAdmin
          .from("vendor_images")
          .select("id, storage_path, public_url, caption, is_cover, sort_order")
          .eq("vendor_id", vendor.id)
          .order("is_cover", { ascending: false })
          .order("sort_order", { ascending: true });

        return jsonResponse({
          success: true,
          vendor: {
            ...vendor,
            service_cities: Array.isArray(vendor.service_cities) ? vendor.service_cities : [],
            specialties: Array.isArray(vendor.specialties) ? vendor.specialties : [],
            packages: Array.isArray(vendor.packages) ? vendor.packages : [],
            details: vendor.details && typeof vendor.details === "object" ? vendor.details : {},
            images: images ?? [],
          },
        });
      }

      case "submit_vendor_inquiry": {
        const vendorId = String(body?.vendorId ?? "").trim();
        const customerName = String(body?.customerName ?? "").trim().slice(0, 100);
        const customerPhoneRaw = String(body?.customerPhone ?? "").trim().slice(0, 30);
        const customerEmail = String(body?.customerEmail ?? "").trim().toLowerCase().slice(0, 160);
        const eventDate = String(body?.eventDate ?? "").trim().slice(0, 40);
        const eventCity = String(body?.eventCity ?? "").trim().slice(0, 100);
        const eventType = String(body?.eventType ?? "").trim().slice(0, 80);
        const budget = String(body?.budget ?? "").trim().slice(0, 60);
        const message = String(body?.message ?? "").trim().slice(0, 1000);

        const uuidRegex =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (!uuidRegex.test(vendorId)) {
          return jsonResponse({ success: false, error: "Invalid vendor selected." }, 400);
        }
        if (customerName.length < 2) {
          return jsonResponse({ success: false, error: "Please enter your name." }, 400);
        }
        if (customerPhoneRaw.replace(/\D/g, "").length < 6) {
          return jsonResponse({ success: false, error: "Please enter a valid phone number." }, 400);
        }
        if (customerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
          return jsonResponse({ success: false, error: "Please enter a valid email address." }, 400);
        }

        const { data: vendor, error: vErr } = await supabaseAdmin
          .from("vendors")
          .select("id, business_name, category, email, status, slug")
          .eq("id", vendorId)
          .eq("status", "approved")
          .maybeSingle();

        if (vErr || !vendor) {
          return jsonResponse({ success: false, error: "Vendor not found or unavailable." }, 404);
        }

        const phone = normalizePhoneNumber(customerPhoneRaw) || customerPhoneRaw;

        const { data: inserted, error: iErr } = await supabaseAdmin
          .from("vendor_inquiries")
          .insert({
            vendor_id: vendor.id,
            customer_name: customerName,
            customer_phone: phone,
            customer_email: customerEmail || null,
            event_date: eventDate || null,
            event_city: eventCity || null,
            event_type: eventType || null,
            budget: budget || null,
            message: message || null,
            status: "new",
          })
          .select("id")
          .single();

        if (iErr) {
          console.error("[submit_vendor_inquiry] DB error:", iErr.message);
          return jsonResponse({ success: false, error: iErr.message }, 500);
        }

        const catLabel =
          vendor.category === "photographer"
            ? "Photographer"
            : vendor.category === "makeup_artist"
              ? "Makeup Artist"
              : "Wedding Vendor";

        const tgMsg = `🎉 <b>New Wedding Vendor Inquiry (Mobile)!</b>

🏢 <b>Vendor:</b> ${escapeHtml(vendor.business_name)} (${escapeHtml(catLabel)})
👤 <b>Customer:</b> ${escapeHtml(customerName)}
📱 <b>Phone:</b> ${escapeHtml(phone)}
${eventType ? `💍 <b>Event:</b> ${escapeHtml(eventType)}\n` : ""}${eventDate ? `📅 <b>Date:</b> ${escapeHtml(eventDate)}\n` : ""}${eventCity ? `📍 <b>City:</b> ${escapeHtml(eventCity)}\n` : ""}${budget ? `💰 <b>Budget:</b> ${escapeHtml(budget)}\n` : ""}
🔗 <a href="https://manapelli.in/master">Open Master Admin</a>`;

        postTelegramMessage(tgMsg).catch(() => {});

        if (vendor.email) {
          sendEmail(
            vendor.email,
            `New Wedding Inquiry on ManaPelli from ${customerName}`,
            `<div style="font-family:'Segoe UI',Arial,sans-serif;max-width:560px;margin:0 auto;color:#1f2937;">
              <h2 style="color:#8B1E3F;">New Inquiry for ${escapeHtml(vendor.business_name)}</h2>
              <p>A family on <strong>ManaPelli</strong> is interested in your services:</p>
              <table style="width:100%;border-collapse:collapse;margin:16px 0;">
                <tr><td style="padding:6px 0;color:#6b7280;">Name</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(customerName)}</td></tr>
                <tr><td style="padding:6px 0;color:#6b7280;">Phone</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(phone)}</td></tr>
                ${customerEmail ? `<tr><td style="padding:6px 0;color:#6b7280;">Email</td><td style="padding:6px 0;">${escapeHtml(customerEmail)}</td></tr>` : ""}
                ${eventType ? `<tr><td style="padding:6px 0;color:#6b7280;">Event</td><td style="padding:6px 0;">${escapeHtml(eventType)}</td></tr>` : ""}
                ${eventDate ? `<tr><td style="padding:6px 0;color:#6b7280;">Event Date</td><td style="padding:6px 0;">${escapeHtml(eventDate)}</td></tr>` : ""}
                ${eventCity ? `<tr><td style="padding:6px 0;color:#6b7280;">Event City</td><td style="padding:6px 0;">${escapeHtml(eventCity)}</td></tr>` : ""}
                ${budget ? `<tr><td style="padding:6px 0;color:#6b7280;">Budget</td><td style="padding:6px 0;">${escapeHtml(budget)}</td></tr>` : ""}
              </table>
              ${message ? `<p style="background:#f9fafb;padding:12px;border-radius:8px;">${escapeHtml(message)}</p>` : ""}
              <p style="margin-top:20px;">
                <a href="https://manapelli.in/vendor-login" style="display:inline-block;padding:10px 18px;background:#8B1E3F;color:#fff;text-decoration:none;border-radius:8px;font-weight:600;">Open Vendor Portal to Manage Lead</a>
              </p>
              <p style="font-size:12px;color:#6b7280;margin-top:12px;">Listed on <a href="https://manapelli.in/vendors/${escapeHtml(vendor.slug)}">manapelli.in</a></p>
            </div>`,
          ).catch(() => {});
        }

        return jsonResponse({ success: true, inquiryId: inserted.id });
      }

      default:
        return jsonResponse({ success: false, error: `Unknown action: ${action}` }, 400);
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unexpected server error";
    console.error("[public-auth-actions] Error:", message);
    return jsonResponse({ success: false, error: message }, 500);
  }
});
