// Email delivery has been moved server-side to the `public-auth-actions` and
// `admin-actions` Supabase Edge Functions (ZeptoMail primary + Zoho SMTP fallback)
// so no API keys or SMTP credentials are ever bundled in the mobile client.

export {
  validateEmailForBounceProtection,
  type EmailValidationResult,
} from './email-validator';
