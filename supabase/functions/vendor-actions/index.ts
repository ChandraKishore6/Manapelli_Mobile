import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";
import { Buffer } from "node:buffer";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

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

const VALID_CATEGORIES = new Set([
  "photographer",
  "makeup_artist",
  "decorator",
  "venue",
  "catering",
  "purohit",
  "mehndi",
  "invitations",
  "other",
]);

const VALID_INQUIRY_STATUSES = new Set(["new", "contacted", "booked", "closed"]);

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DOMAIN_TYPOS: Record<string, string> = {
  "gamil.com": "gmail.com",
  "gmal.com": "gmail.com",
  "gmaill.com": "gmail.com",
  "gamil.co": "gmail.com",
  "gmai.com": "gmail.com",
  "yaho.com": "yahoo.com",
  "yahooo.com": "yahoo.com",
  "yaho.co.in": "yahoo.co.in",
  "hotmial.com": "hotmail.com",
  "outlok.com": "outlook.com",
  "iclaud.com": "icloud.com",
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

function validateVendorEmail(rawEmail: string): {
  isValid: boolean;
  cleanEmail: string;
  error?: string;
} {
  const cleanEmail = (rawEmail || "").trim().toLowerCase();
  if (!cleanEmail) return { isValid: false, cleanEmail, error: "Email address is required" };
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(cleanEmail)) {
    return { isValid: false, cleanEmail, error: "Please enter a valid email address" };
  }
  const [localPart, domain] = cleanEmail.split("@");
  if (DISPOSABLE_DOMAINS.has(domain)) {
    return {
      isValid: false,
      cleanEmail,
      error: "Temporary or disposable email addresses are not allowed.",
    };
  }
  if (DOMAIN_TYPOS[domain]) {
    return {
      isValid: false,
      cleanEmail,
      error: `Did you mean ${localPart}@${DOMAIN_TYPOS[domain]}?`,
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

function slugifyVendorName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 42);
}

function getSupabaseAdmin() {
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function hashVendorPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyVendorPassword(password: string, stored: string): boolean {
  const parts = String(stored || "").split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const actualBuf = scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(actualBuf, expectedBuf);
}

function generateOtp(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(100000 + (arr[0] % 900000));
}

function sniffImageExt(bytes: Uint8Array): { ext: string; contentType: string } | null {
  if (bytes.length < 4) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: "jpg", contentType: "image/jpeg" };
  }
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return { ext: "png", contentType: "image/png" };
  }
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
    return { ext: "gif", contentType: "image/gif" };
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ext: "webp", contentType: "image/webp" };
  }
  return null;
}

function isSafeStoragePath(path: string): boolean {
  const clean = (path || "").trim();
  if (!clean || clean.length > 400) return false;
  if (clean.includes("..") || clean.startsWith("/") || clean.includes("\\")) return false;
  return /^(submissions|vendors)\/[a-zA-Z0-9._\/-]+$/.test(clean);
}

function sanitizePackages(raw: unknown): Array<{
  title: string;
  price: number;
  duration?: string;
  description?: string;
}> {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 12)
    .map((p: Record<string, unknown>) => {
      const title = String(p?.title ?? "").trim().slice(0, 120);
      const priceNum = Number(p?.price ?? 0);
      const price = Number.isFinite(priceNum) && priceNum >= 0 ? Math.min(Math.round(priceNum), 50_000_000) : 0;
      const duration = String(p?.duration ?? "").trim().slice(0, 80);
      const description = String(p?.description ?? "").trim().slice(0, 500);
      return {
        title,
        price,
        ...(duration ? { duration } : {}),
        ...(description ? { description } : {}),
      };
    })
    .filter((p) => p.title.length > 0);
}

function sanitizeStringArray(raw: unknown, maxItems = 20, maxLen = 80): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, maxItems)
    .map((x) => String(x ?? "").trim().slice(0, maxLen))
    .filter(Boolean);
}

function sanitizeDetails(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const d = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if (typeof d.delivery_timeline === "string" && d.delivery_timeline.trim()) {
    out.delivery_timeline = d.delivery_timeline.trim().slice(0, 100);
  }
  if (typeof d.team_size === "string" && d.team_size.trim()) {
    out.team_size = d.team_size.trim().slice(0, 60);
  }
  if (typeof d.brands_used === "string" && d.brands_used.trim()) {
    out.brands_used = d.brands_used.trim().slice(0, 250);
  }
  if (typeof d.paid_trial === "boolean") out.paid_trial = d.paid_trial;
  if (typeof d.travels_to_venue === "boolean") out.travels_to_venue = d.travels_to_venue;
  return out;
}

function sanitizeImages(raw: unknown): Array<{
  storage_path: string;
  public_url: string;
  caption?: string;
  is_cover: boolean;
}> {
  if (!Array.isArray(raw)) return [];
  const baseUrl = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/+$/, "");
  const seen = new Set<string>();
  const out: Array<{
    storage_path: string;
    public_url: string;
    caption?: string;
    is_cover: boolean;
  }> = [];
  for (const img of raw.slice(0, 12) as Record<string, unknown>[]) {
    const storagePath = String(img?.storage_path ?? "").trim();
    if (!isSafeStoragePath(storagePath) || seen.has(storagePath)) continue;
    seen.add(storagePath);
    const caption = String(img?.caption ?? "").trim().slice(0, 140);
    // Security: always derive public_url server-side from validated storage_path
    // (prevents injecting arbitrary external tracking/defacement URLs).
    const derivedUrl = baseUrl
      ? `${baseUrl}/storage/v1/object/public/vendor-images/${storagePath}`
      : String(img?.public_url ?? "").trim();
    if (!/^https?:\/\//i.test(derivedUrl)) continue;
    out.push({
      storage_path: storagePath,
      public_url: derivedUrl,
      ...(caption ? { caption } : {}),
      is_cover: Boolean(img?.is_cover),
    });
  }
  return out;
}

function computeStartingPrice(
  explicitPrice: unknown,
  packages: Array<{ price: number }>,
): number | null {
  const num = explicitPrice != null && String(explicitPrice).trim() !== "" ? Number(explicitPrice) : 0;
  if (Number.isFinite(num) && num > 0) return Math.min(Math.round(num), 50_000_000);
  const pos = packages.map((p) => p.price).filter((p) => p > 0);
  return pos.length > 0 ? Math.min(...pos) : null;
}

function sanitizeSocialUrl(raw: unknown): string | null {
  const val = String(raw ?? "").trim().slice(0, 250);
  if (!val) return null;
  if (/^(javascript|data|vbscript|file|intent|tel|sms):/i.test(val)) return null;
  return val;
}

async function resolveUniqueVendorSlug(
  supabaseAdmin: ReturnType<typeof createClient>,
  rawSlug: string,
  excludeId?: string,
): Promise<string> {
  const base = slugifyVendorName(rawSlug) || `vendor-${Math.random().toString(36).slice(2, 7)}`;
  let candidate = base;
  for (let i = 0; i < 6; i++) {
    let q = supabaseAdmin.from("vendors").select("id").eq("slug", candidate);
    if (excludeId) q = q.neq("id", excludeId);
    const { data } = await q.maybeSingle();
    if (!data) return candidate;
    candidate = `${base.slice(0, 36)}-${Math.random().toString(36).slice(2, 6)}`;
  }
  return `${base.slice(0, 36)}-${Date.now().toString(36).slice(-4)}`;
}

async function createVendorSession(
  supabaseAdmin: ReturnType<typeof createClient>,
  vendorId: string,
): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const { error } = await supabaseAdmin.from("vendor_sessions").insert({
    vendor_id: vendorId,
    token,
    expires_at: expiresAt,
  });
  if (error) throw new Error(error.message);
  return token;
}

async function requireVendorSession(
  supabaseAdmin: ReturnType<typeof createClient>,
  token: string,
): Promise<string | null> {
  const clean = String(token ?? "").trim();
  if (clean.length < 20) return null;
  const { data: session, error } = await supabaseAdmin
    .from("vendor_sessions")
    .select("vendor_id, expires_at")
    .eq("token", clean)
    .maybeSingle();
  if (error || !session) return null;
  if (new Date(session.expires_at) < new Date()) {
    await supabaseAdmin.from("vendor_sessions").delete().eq("token", clean);
    return null;
  }
  return session.vendor_id;
}

let zeptoExhaustedUntil = 0;

async function sendEmail(to: string, subject: string, html: string): Promise<boolean> {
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

async function postTelegramMessage(message: string): Promise<boolean> {
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";
  const chatId = Deno.env.get("TELEGRAM_CHAT_ID") ?? "";
  if (!token || !chatId) return false;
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
  } catch {
    return false;
  }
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

    if (body?.honeypot && String(body.honeypot).trim() !== "") {
      return jsonResponse({ success: false, error: "Automated submission detected." }, 400);
    }

    switch (action) {
      case "send_vendor_registration_otp": {
        const check = validateVendorEmail(String(body?.email ?? ""));
        if (!check.isValid) {
          return jsonResponse({ success: false, error: check.error }, 400);
        }
        const cleanEmail = check.cleanEmail;

        const { data: existingAcc } = await supabaseAdmin
          .from("vendor_accounts")
          .select("id")
          .ilike("email", cleanEmail)
          .maybeSingle();

        if (existingAcc) {
          return jsonResponse({
            success: false,
            isAlreadyRegistered: true,
            error: "A vendor account with this email already exists. Please sign in via Vendor Login.",
          }, 409);
        }

        const otpCode = generateOtp();
        const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

        const { error: uErr } = await supabaseAdmin.from("vendor_email_otps").upsert(
          {
            email: cleanEmail,
            otp_code: otpCode,
            otp_expires_at: otpExpiresAt,
            verified_token: null,
            verified_expires_at: null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "email" },
        );
        if (uErr) {
          return jsonResponse({ success: false, error: "Could not generate OTP. Please try again." }, 500);
        }

        const sent = await sendEmail(
          cleanEmail,
          "Your ManaPelli Wedding Vendor Verification Code",
          `<div style="font-family:'Segoe UI',Arial,sans-serif;max-width:500px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
            <h1 style="color:#8B1E3F;margin:0 0 8px;font-size:22px;text-align:center;">ManaPelli Wedding Services</h1>
            <p style="color:#334155;font-size:14px;">Use this 6-digit code to verify your vendor email address:</p>
            <div style="background:#FFF0F3;border:2px dashed #F8C8D2;padding:18px;text-align:center;border-radius:10px;margin:20px 0;">
              <span style="font-size:32px;font-weight:800;letter-spacing:8px;color:#8B1E3F;font-family:monospace;">${otpCode}</span>
            </div>
            <p style="color:#64748b;font-size:13px;">Valid for 10 minutes.</p>
          </div>`,
        );

        if (!sent) {
          return jsonResponse({ success: false, error: "Failed to deliver OTP email. Please try again." }, 500);
        }

        return jsonResponse({ success: true, email: cleanEmail });
      }

      case "verify_vendor_registration_otp": {
        const cleanEmail = String(body?.email ?? "").trim().toLowerCase();
        const cleanOtp = String(body?.otp ?? "").trim();
        if (!cleanEmail || !/^\d{6}$/.test(cleanOtp)) {
          return jsonResponse({ success: false, error: "Please enter the 6-digit OTP code." }, 400);
        }

        const { data: row, error } = await supabaseAdmin
          .from("vendor_email_otps")
          .select("email, otp_code, otp_expires_at")
          .eq("email", cleanEmail)
          .maybeSingle();

        if (error || !row || !row.otp_code || row.otp_code !== cleanOtp) {
          return jsonResponse({ success: false, error: "Invalid 6-digit code. Please check and try again." }, 400);
        }
        if (row.otp_expires_at && new Date(row.otp_expires_at) < new Date()) {
          return jsonResponse({ success: false, error: "Verification code expired. Request a new code." }, 400);
        }

        const verifiedToken = crypto.randomUUID();
        const verifiedExpiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();

        await supabaseAdmin
          .from("vendor_email_otps")
          .update({
            otp_code: null,
            otp_expires_at: null,
            verified_token: verifiedToken,
            verified_expires_at: verifiedExpiresAt,
            updated_at: new Date().toISOString(),
          })
          .eq("email", cleanEmail);

        return jsonResponse({ success: true, email: cleanEmail, verifiedToken });
      }

      case "upload_vendor_image": {
        const dataBase64 = String(body?.dataBase64 ?? "");
        const verifiedToken = String(body?.verifiedToken ?? "").trim();
        const sessionToken = String(body?.token ?? "").trim();
        const email = String(body?.email ?? "").trim().toLowerCase();

        // Require either a valid vendor session OR a valid OTP verifiedToken (prevents unauth bucket spam)
        let authorized = false;
        if (sessionToken) {
          const vid = await requireVendorSession(supabaseAdmin, sessionToken);
          if (vid) authorized = true;
        }
        if (!authorized && verifiedToken && email) {
          const { data: otpRow } = await supabaseAdmin
            .from("vendor_email_otps")
            .select("verified_token, verified_expires_at")
            .eq("email", email)
            .maybeSingle();
          if (
            otpRow?.verified_token &&
            otpRow.verified_token === verifiedToken &&
            (!otpRow.verified_expires_at || new Date(otpRow.verified_expires_at) > new Date())
          ) {
            authorized = true;
          }
        }
        if (!authorized) {
          return jsonResponse({ success: false, error: "Unauthorized image upload." }, 401);
        }

        if (!dataBase64 || dataBase64.length < 20 || dataBase64.length > 8_000_000) {
          return jsonResponse({ success: false, error: "Invalid image size (max ~6MB)." }, 400);
        }
        const bytes = new Uint8Array(Buffer.from(dataBase64, "base64"));
        const sniff = sniffImageExt(bytes);
        if (!sniff) {
          return jsonResponse({ success: false, error: "Image must be JPEG, PNG, WebP, or GIF." }, 400);
        }

        const storagePath = `submissions/${crypto.randomUUID()}.${sniff.ext}`;
        const { error: upErr } = await supabaseAdmin.storage
          .from("vendor-images")
          .upload(storagePath, bytes, { contentType: sniff.contentType, upsert: false });

        if (upErr) {
          return jsonResponse({ success: false, error: upErr.message }, 500);
        }
        const { data: pub } = supabaseAdmin.storage.from("vendor-images").getPublicUrl(storagePath);
        return jsonResponse({
          success: true,
          storagePath,
          publicUrl: pub.publicUrl,
        });
      }

      case "submit_vendor_application": {
        const cleanEmail = String(body?.email ?? "").trim().toLowerCase();
        const password = String(body?.password ?? "");
        const verifiedToken = String(body?.verifiedToken ?? "").trim();
        const category = String(body?.category ?? "").trim();
        const businessName = String(body?.business_name ?? "").trim().slice(0, 120);
        const ownerName = String(body?.owner_name ?? "").trim().slice(0, 100);
        const rawPhone = String(body?.phone ?? "").trim().slice(0, 30);
        const rawWhatsapp = String(body?.whatsapp ?? "").trim().slice(0, 30);
        const city = String(body?.city ?? "").trim().slice(0, 100);

        if (!cleanEmail || verifiedToken.length < 10) {
          return jsonResponse({ success: false, error: "Email OTP verification is required." }, 400);
        }
        if (password.length < 6 || password.length > 100) {
          return jsonResponse({ success: false, error: "Password must be at least 6 characters." }, 400);
        }
        if (!VALID_CATEGORIES.has(category)) {
          return jsonResponse({ success: false, error: "Please select a valid vendor category." }, 400);
        }
        if (businessName.length < 2) {
          return jsonResponse({ success: false, error: "Business name is required." }, 400);
        }
        if (ownerName.length < 2) {
          return jsonResponse({ success: false, error: "Owner / contact name is required." }, 400);
        }
        if (rawPhone.replace(/\D/g, "").length < 6) {
          return jsonResponse({ success: false, error: "Valid phone number is required." }, 400);
        }
        if (city.length < 2) {
          return jsonResponse({ success: false, error: "Primary city is required." }, 400);
        }

        const { data: otpRow } = await supabaseAdmin
          .from("vendor_email_otps")
          .select("verified_token, verified_expires_at")
          .eq("email", cleanEmail)
          .maybeSingle();

        if (!otpRow || !otpRow.verified_token || otpRow.verified_token !== verifiedToken) {
          return jsonResponse({ success: false, error: "Please verify your email with OTP first." }, 403);
        }
        if (otpRow.verified_expires_at && new Date(otpRow.verified_expires_at) < new Date()) {
          return jsonResponse({ success: false, error: "Email verification expired. Verify again." }, 403);
        }

        const { data: existingAcc } = await supabaseAdmin
          .from("vendor_accounts")
          .select("id")
          .ilike("email", cleanEmail)
          .maybeSingle();
        if (existingAcc) {
          return jsonResponse({
            success: false,
            error: "A vendor account with this email already exists. Please sign in.",
          }, 409);
        }

        const slug = await resolveUniqueVendorSlug(
          supabaseAdmin,
          String(body?.slug ?? "").trim() || businessName,
        );
        const phone = normalizePhoneNumber(rawPhone) || rawPhone;
        const whatsapp = rawWhatsapp ? normalizePhoneNumber(rawWhatsapp) || rawWhatsapp : phone;
        const packages = sanitizePackages(body?.packages);
        const startingPrice = computeStartingPrice(body?.starting_price, packages);
        const images = sanitizeImages(body?.images);
        const coverImg = images.find((i) => i.is_cover) ?? images[0];
        const expYears =
          body?.experience_years != null && String(body.experience_years).trim() !== ""
            ? Math.min(Math.max(Math.round(Number(body.experience_years)), 0), 80)
            : null;

        const { data: inserted, error: insErr } = await supabaseAdmin
          .from("vendors")
          .insert({
            category,
            business_name: businessName,
            slug,
            owner_name: ownerName,
            email: cleanEmail,
            email_verified: true,
            phone,
            whatsapp,
            city,
            service_cities: sanitizeStringArray(body?.service_cities, 20, 80),
            travels_outstation: Boolean(body?.travels_outstation),
            experience_years: Number.isFinite(expYears) ? expYears : null,
            starting_price: startingPrice,
            about: String(body?.about ?? "").trim().slice(0, 2000) || null,
            instagram_url: sanitizeSocialUrl(body?.instagram_url),
            youtube_url: sanitizeSocialUrl(body?.youtube_url),
            website_url: sanitizeSocialUrl(body?.website_url),
            cover_image_url: coverImg?.public_url ?? null,
            cover_image_path: coverImg?.storage_path ?? null,
            specialties: sanitizeStringArray(body?.specialties, 20, 80),
            details: sanitizeDetails(body?.details),
            packages,
            status: "pending",
          })
          .select("id, slug")
          .single();

        if (insErr) {
          return jsonResponse({ success: false, error: insErr.message }, 500);
        }

        const passwordHash = hashVendorPassword(password);
        const { error: accErr } = await supabaseAdmin.from("vendor_accounts").insert({
          vendor_id: inserted.id,
          email: cleanEmail,
          password_hash: passwordHash,
          email_verified: true,
        });
        if (accErr) {
          await supabaseAdmin.from("vendors").delete().eq("id", inserted.id);
          return jsonResponse({ success: false, error: accErr.message }, 500);
        }

        await supabaseAdmin.from("vendor_email_otps").delete().eq("email", cleanEmail);

        if (images.length > 0) {
          await supabaseAdmin.from("vendor_images").insert(
            images.map((img, idx) => ({
              vendor_id: inserted.id,
              storage_path: img.storage_path,
              public_url: img.public_url,
              caption: img.caption || null,
              is_cover: coverImg ? img.storage_path === coverImg.storage_path : idx === 0,
              sort_order: idx,
            })),
          );
        }

        const vendorSessionToken = await createVendorSession(supabaseAdmin, inserted.id);

        postTelegramMessage(
          `🏢 <b>New Wedding Vendor Registered (Mobile)!</b>\n\n` +
            `📸 <b>Business:</b> ${escapeHtml(businessName)}\n` +
            `🏷 <b>Category:</b> ${escapeHtml(category)}\n` +
            `👤 <b>Owner:</b> ${escapeHtml(ownerName)}\n` +
            `📍 <b>City:</b> ${escapeHtml(city)}\n` +
            `📱 <b>Phone:</b> ${escapeHtml(phone)}\n` +
            `📧 <b>Email:</b> ${escapeHtml(cleanEmail)}\n\n` +
            `🔗 <a href="https://manapelli.in/master">Review in Master Admin</a>`,
        ).catch(() => {});

        return jsonResponse({
          success: true,
          vendorId: inserted.id,
          slug: inserted.slug,
          vendorSessionToken,
        });
      }

      case "login_vendor": {
        const cleanEmail = String(body?.email ?? "").trim().toLowerCase();
        const password = String(body?.password ?? "");
        if (!cleanEmail || !password) {
          return jsonResponse({ success: false, error: "Email and password are required." }, 400);
        }

        const { data: account, error } = await supabaseAdmin
          .from("vendor_accounts")
          .select("id, vendor_id, email, password_hash")
          .ilike("email", cleanEmail)
          .maybeSingle();

        if (error || !account || !verifyVendorPassword(password, account.password_hash)) {
          return jsonResponse({ success: false, error: "Invalid email or password." }, 401);
        }

        const token = await createVendorSession(supabaseAdmin, account.vendor_id);
        return jsonResponse({ success: true, token, vendorId: account.vendor_id });
      }

      case "logout_vendor": {
        const token = String(body?.token ?? "").trim();
        if (token) {
          await supabaseAdmin.from("vendor_sessions").delete().eq("token", token);
        }
        return jsonResponse({ success: true });
      }

      case "get_vendor_session_profile": {
        const token = String(body?.token ?? "").trim();
        const vendorId = await requireVendorSession(supabaseAdmin, token);
        if (!vendorId) {
          return jsonResponse({ success: false, error: "Session expired. Please sign in again." }, 401);
        }

        const { data: vendor, error } = await supabaseAdmin
          .from("vendors")
          .select(
            "id, category, business_name, slug, owner_name, email, phone, whatsapp, city, service_cities, travels_outstation, experience_years, starting_price, about, instagram_url, youtube_url, website_url, cover_image_url, cover_image_path, specialties, details, packages, status, rejection_reason, is_verified, is_featured, created_at, approved_at, vendor_images(id, storage_path, public_url, caption, is_cover, sort_order)",
          )
          .eq("id", vendorId)
          .maybeSingle();

        if (error || !vendor) {
          return jsonResponse({ success: false, error: "Vendor profile not found." }, 404);
        }

        const { data: inquiries } = await supabaseAdmin
          .from("vendor_inquiries")
          .select(
            "id, customer_name, customer_phone, customer_email, event_date, event_city, event_type, budget, message, status, created_at",
          )
          .eq("vendor_id", vendorId)
          .order("created_at", { ascending: false })
          .limit(100);

        const rawImages = Array.isArray((vendor as Record<string, unknown>).vendor_images)
          ? ((vendor as Record<string, unknown>).vendor_images as Array<Record<string, unknown>>)
          : [];
        const sortedImages = rawImages.sort(
          (a, b) =>
            (b.is_cover ? 1 : 0) - (a.is_cover ? 1 : 0) ||
            Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0),
        );

        const { vendor_images: _omit, ...vendorFields } = vendor as Record<string, unknown>;
        return jsonResponse({
          success: true,
          vendor: {
            ...vendorFields,
            service_cities: Array.isArray(vendorFields.service_cities)
              ? vendorFields.service_cities
              : [],
            specialties: Array.isArray(vendorFields.specialties) ? vendorFields.specialties : [],
            packages: Array.isArray(vendorFields.packages) ? vendorFields.packages : [],
            details:
              vendorFields.details && typeof vendorFields.details === "object"
                ? vendorFields.details
                : {},
            images: sortedImages,
          },
          inquiries: inquiries ?? [],
        });
      }

      case "update_my_vendor_profile": {
        const token = String(body?.token ?? "").trim();
        const vendorId = await requireVendorSession(supabaseAdmin, token);
        if (!vendorId) {
          return jsonResponse({ success: false, error: "Session expired. Please sign in again." }, 401);
        }

        const businessName = String(body?.business_name ?? "").trim().slice(0, 120);
        const ownerName = String(body?.owner_name ?? "").trim().slice(0, 100);
        const rawPhone = String(body?.phone ?? "").trim().slice(0, 30);
        const rawWhatsapp = String(body?.whatsapp ?? "").trim().slice(0, 30);
        const city = String(body?.city ?? "").trim().slice(0, 100);

        if (businessName.length < 2 || ownerName.length < 2 || city.length < 2) {
          return jsonResponse(
            { success: false, error: "Business name, owner name, and city are required." },
            400,
          );
        }
        if (rawPhone.replace(/\D/g, "").length < 6) {
          return jsonResponse({ success: false, error: "Valid phone number is required." }, 400);
        }

        const slug = await resolveUniqueVendorSlug(
          supabaseAdmin,
          String(body?.slug ?? "").trim() || businessName,
          vendorId,
        );
        const phone = normalizePhoneNumber(rawPhone) || rawPhone;
        const whatsapp = rawWhatsapp ? normalizePhoneNumber(rawWhatsapp) || rawWhatsapp : phone;
        const packages = sanitizePackages(body?.packages);
        const startingPrice = computeStartingPrice(body?.starting_price, packages);
        const hasImages = Array.isArray(body?.images);
        const images = hasImages ? sanitizeImages(body?.images) : undefined;
        const coverImg = images?.find((i) => i.is_cover) ?? images?.[0];
        const expYears =
          body?.experience_years != null && String(body.experience_years).trim() !== ""
            ? Math.min(Math.max(Math.round(Number(body.experience_years)), 0), 80)
            : null;

        // Strictly forbid self-modifying status, is_verified, is_featured, email, rejection_reason
        const patch: Record<string, unknown> = {
          business_name: businessName,
          slug,
          owner_name: ownerName,
          phone,
          whatsapp,
          city,
          service_cities: sanitizeStringArray(body?.service_cities, 20, 80),
          travels_outstation: Boolean(body?.travels_outstation),
          experience_years: Number.isFinite(expYears) ? expYears : null,
          starting_price: startingPrice,
          about: String(body?.about ?? "").trim().slice(0, 2000) || null,
          instagram_url: sanitizeSocialUrl(body?.instagram_url),
          youtube_url: sanitizeSocialUrl(body?.youtube_url),
          website_url: sanitizeSocialUrl(body?.website_url),
          specialties: sanitizeStringArray(body?.specialties, 20, 80),
          details: sanitizeDetails(body?.details),
          packages,
          updated_at: new Date().toISOString(),
        };
        if (hasImages) {
          patch.cover_image_url = coverImg?.public_url ?? null;
          patch.cover_image_path = coverImg?.storage_path ?? null;
        }

        const { error: uErr } = await supabaseAdmin.from("vendors").update(patch).eq("id", vendorId);
        if (uErr) return jsonResponse({ success: false, error: uErr.message }, 500);

        if (images) {
          const { data: oldImgs } = await supabaseAdmin
            .from("vendor_images")
            .select("storage_path")
            .eq("vendor_id", vendorId);
          const oldPaths = (oldImgs ?? []).map((r: { storage_path: string }) => r.storage_path);
          const newPathSet = new Set(images.map((i) => i.storage_path));
          const removedPaths = oldPaths.filter((p) => p && !newPathSet.has(p));

          const { error: delImgErr } = await supabaseAdmin
            .from("vendor_images")
            .delete()
            .eq("vendor_id", vendorId);
          if (!delImgErr && images.length > 0) {
            await supabaseAdmin.from("vendor_images").insert(
              images.map((img, idx) => ({
                vendor_id: vendorId,
                storage_path: img.storage_path,
                public_url: img.public_url,
                caption: img.caption || null,
                is_cover: coverImg ? img.storage_path === coverImg.storage_path : idx === 0,
                sort_order: idx,
              })),
            );
          }
          if (!delImgErr && removedPaths.length > 0) {
            // Only remove objects scoped to this vendor's folder (never touch another vendor's file)
            const ownRemoved = removedPaths.filter((p) => p.startsWith(`vendors/${vendorId}/`));
            if (ownRemoved.length > 0) {
              await supabaseAdmin.storage.from("vendor-images").remove(ownRemoved).catch(() => {});
            }
          }
        }

        return jsonResponse({ success: true, slug });
      }

      case "update_my_vendor_inquiry_status": {
        const token = String(body?.token ?? "").trim();
        const vendorId = await requireVendorSession(supabaseAdmin, token);
        if (!vendorId) {
          return jsonResponse({ success: false, error: "Session expired. Please sign in again." }, 401);
        }
        const inquiryId = String(body?.inquiryId ?? "").trim();
        const status = String(body?.status ?? "").trim();
        if (!UUID_REGEX.test(inquiryId) || !VALID_INQUIRY_STATUSES.has(status)) {
          return jsonResponse({ success: false, error: "Invalid inquiry or status." }, 400);
        }

        const { error } = await supabaseAdmin
          .from("vendor_inquiries")
          .update({ status })
          .eq("id", inquiryId)
          .eq("vendor_id", vendorId);
        if (error) return jsonResponse({ success: false, error: error.message }, 500);
        return jsonResponse({ success: true });
      }

      case "send_vendor_password_reset_otp": {
        const cleanEmail = String(body?.email ?? "").trim().toLowerCase();
        if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
          return jsonResponse({ success: false, error: "Please enter a valid email address." }, 400);
        }

        const { data: acc } = await supabaseAdmin
          .from("vendor_accounts")
          .select("id")
          .ilike("email", cleanEmail)
          .maybeSingle();

        // Non-enumerating response
        if (!acc) {
          return jsonResponse({
            success: true,
            message: "If a vendor account exists for this email, a code has been sent.",
          });
        }

        const otpCode = generateOtp();
        const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

        await supabaseAdmin.from("vendor_email_otps").upsert(
          {
            email: cleanEmail,
            otp_code: otpCode,
            otp_expires_at: otpExpiresAt,
            verified_token: null,
            verified_expires_at: null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "email" },
        );

        await sendEmail(
          cleanEmail,
          "Reset Your ManaPelli Vendor Password",
          `<div style="font-family:'Segoe UI',Arial,sans-serif;max-width:500px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
            <h2 style="color:#8B1E3F;margin:0 0 8px;">Reset Vendor Password</h2>
            <p style="color:#334155;font-size:14px;">Use this 6-digit code to reset your ManaPelli Wedding Vendor password:</p>
            <div style="background:#FFF0F3;border:2px dashed #F8C8D2;padding:16px;text-align:center;border-radius:8px;margin:20px 0;">
              <span style="font-size:30px;font-weight:800;letter-spacing:8px;color:#8B1E3F;font-family:monospace;">${otpCode}</span>
            </div>
            <p style="font-size:13px;color:#64748b;">Valid for 10 minutes.</p>
          </div>`,
        );

        return jsonResponse({
          success: true,
          message: "If a vendor account exists for this email, a code has been sent.",
        });
      }

      case "reset_vendor_password_with_otp": {
        const cleanEmail = String(body?.email ?? "").trim().toLowerCase();
        const cleanOtp = String(body?.otp ?? "").trim();
        const newPassword = String(body?.newPassword ?? "");
        if (!cleanEmail || !/^\d{6}$/.test(cleanOtp)) {
          return jsonResponse({ success: false, error: "Invalid 6-digit code." }, 400);
        }
        if (newPassword.length < 6 || newPassword.length > 100) {
          return jsonResponse({ success: false, error: "Password must be at least 6 characters." }, 400);
        }

        const { data: row } = await supabaseAdmin
          .from("vendor_email_otps")
          .select("otp_code, otp_expires_at")
          .eq("email", cleanEmail)
          .maybeSingle();

        if (!row || !row.otp_code || row.otp_code !== cleanOtp) {
          return jsonResponse({ success: false, error: "Invalid 6-digit verification code." }, 400);
        }
        if (row.otp_expires_at && new Date(row.otp_expires_at) < new Date()) {
          return jsonResponse({ success: false, error: "Verification code has expired." }, 400);
        }

        const passwordHash = hashVendorPassword(newPassword);
        const { data: accRow, error: accErr } = await supabaseAdmin
          .from("vendor_accounts")
          .update({ password_hash: passwordHash, updated_at: new Date().toISOString() })
          .ilike("email", cleanEmail)
          .select("vendor_id")
          .maybeSingle();

        if (accErr || !accRow) {
          return jsonResponse({ success: false, error: "Could not reset password." }, 400);
        }

        // Delete used OTP & invalidate old vendor sessions
        await supabaseAdmin.from("vendor_email_otps").delete().eq("email", cleanEmail);
        await supabaseAdmin.from("vendor_sessions").delete().eq("vendor_id", accRow.vendor_id);

        return jsonResponse({ success: true });
      }

      default:
        return jsonResponse({ success: false, error: `Unknown action: ${action}` }, 400);
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unexpected server error";
    console.error("[vendor-actions] Error:", message);
    return jsonResponse({ success: false, error: "Unexpected server error" }, 500);
  }
});
