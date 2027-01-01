import { supabase } from './supabase';
import { validateEmailForBounceProtection } from './email-validator';
import { normalizePhoneNumber } from './phone-utils';

async function invokePublicAction<T = any>(
  payload: Record<string, unknown>,
): Promise<{ data: T | null; error: string | null }> {
  try {
    const { data, error } = await supabase.functions.invoke('public-auth-actions', {
      body: payload,
    });
    if (error) {
      let msg = error.message || 'Server request failed.';
      // Attempt to read JSON error body returned by Edge Function
      const ctx = (error as any)?.context;
      if (ctx && typeof ctx.json === 'function') {
        try {
          const parsed = await ctx.json();
          if (parsed?.error) msg = parsed.error;
        } catch {
          // ignore body parse failure
        }
      }
      return { data: null, error: msg };
    }
    return { data: (data as T) ?? null, error: null };
  } catch (err: any) {
    return { data: null, error: err?.message || 'Network error occurred.' };
  }
}

export async function sendRegistrationOtp(rawEmail: string): Promise<{
  success: boolean;
  isAlreadyRegistered?: boolean;
  email?: string;
  error?: string;
}> {
  const validation = validateEmailForBounceProtection(rawEmail);
  if (!validation.isValid) {
    return { success: false, error: validation.error };
  }
  const cleanEmail = validation.cleanEmail;

  const { data, error } = await invokePublicAction<any>({
    action: 'send_registration_otp',
    email: cleanEmail,
  });

  if (error || !data) {
    return {
      success: false,
      error: error || 'Failed to generate verification code. Please try again.',
    };
  }

  if (data.isAlreadyRegistered) {
    return {
      success: false,
      isAlreadyRegistered: true,
      email: cleanEmail,
      error:
        data.error ||
        'An account with this email already exists in ManaPelli! Please log in.',
    };
  }

  if (!data.success) {
    return {
      success: false,
      error: data.error || 'Failed to deliver verification email.',
    };
  }

  return { success: true, email: data.email || cleanEmail };
}

export async function verifyRegistrationOtp(
  rawEmail: string,
  otp: string,
): Promise<{ success: boolean; error?: string }> {
  const cleanEmail = rawEmail.trim().toLowerCase();
  const cleanOtp = otp.trim();

  if (!cleanOtp || !/^\d{6}$/.test(cleanOtp)) {
    return {
      success: false,
      error: 'Please enter the 6-digit OTP code sent to your email.',
    };
  }

  const { data, error } = await invokePublicAction<any>({
    action: 'verify_registration_otp',
    email: cleanEmail,
    otp: cleanOtp,
  });

  if (error || !data) {
    return { success: false, error: error || 'Verification failed. Please try again.' };
  }
  if (!data.success) {
    return {
      success: false,
      error: data.error || 'Invalid or expired OTP code. Please check and try again.',
    };
  }
  return { success: true };
}

export async function sendForgotPasswordOtp(rawEmail: string): Promise<{
  success: boolean;
  email?: string;
  error?: string;
}> {
  const validation = validateEmailForBounceProtection(rawEmail);
  if (!validation.isValid) {
    return { success: false, error: validation.error };
  }
  const cleanEmail = validation.cleanEmail;

  const { data, error } = await invokePublicAction<any>({
    action: 'send_password_reset_otp',
    email: cleanEmail,
  });

  if (error || !data) {
    return {
      success: false,
      error: error || 'Failed to request password reset code. Please try again.',
    };
  }
  if (!data.success) {
    return {
      success: false,
      error:
        data.error ||
        'This email is not registered in our database. Please check your email or create a profile.',
    };
  }

  return { success: true, email: data.email || cleanEmail };
}

export async function resetPasswordWithOtp(
  rawEmail: string,
  otp: string,
  newPassword: string,
): Promise<{ success: boolean; error?: string }> {
  const cleanEmail = rawEmail.trim().toLowerCase();
  const cleanOtp = otp.trim();

  if (!cleanOtp || !/^\d{6}$/.test(cleanOtp)) {
    return { success: false, error: 'OTP code must be 6 digits.' };
  }
  if (!newPassword || newPassword.length < 6) {
    return { success: false, error: 'Password must be at least 6 characters.' };
  }
  if (newPassword.length > 72) {
    return { success: false, error: 'Password must be 72 characters or fewer.' };
  }

  const { data, error } = await invokePublicAction<any>({
    action: 'reset_password_with_otp',
    email: cleanEmail,
    otp: cleanOtp,
    newPassword,
  });

  if (error || !data) {
    return {
      success: false,
      error: error || 'Failed to reset password. Please try again.',
    };
  }
  if (!data.success) {
    return {
      success: false,
      error: data.error || 'Failed to reset password. Please check your OTP code.',
    };
  }
  return { success: true };
}

export async function checkDuplicatePhone(rawPhone: string): Promise<boolean> {
  const normalized = normalizePhoneNumber(rawPhone);
  if (!normalized || normalized.length < 7) return false;
  const { data } = await invokePublicAction<{ success: boolean; exists?: boolean }>({
    action: 'check_duplicate_phone',
    phone: normalized,
  });
  return Boolean(data?.exists);
}

export async function resolveLoginIdentifier(identifier: string): Promise<string> {
  const raw = (identifier || '').trim();
  if (!raw) return '';
  const { data } = await invokePublicAction<{ success: boolean; resolvedEmail?: string }>({
    action: 'resolve_login_identifier',
    identifier: raw,
  });
  return data?.resolvedEmail || (raw.includes('@') ? raw.toLowerCase() : raw);
}

export type LoginAccountNotice = {
  status: 'pending' | 'rejected';
  title: string;
  message: string;
};

export async function checkLoginAccountStatus(
  identifier: string,
  portal: 'user' | 'bureau_admin' | 'master_admin',
): Promise<LoginAccountNotice | null> {
  const raw = (identifier || '').trim();
  if (!raw || portal === 'master_admin') return null;
  const { data } = await invokePublicAction<{
    success: boolean;
    notice?: LoginAccountNotice | null;
  }>({
    action: 'check_login_account_status',
    identifier: raw,
    portal,
  });
  return data?.notice || null;
}

export async function updatePendingProfileExtended(
  profileId: string,
  email: string,
  fields: Record<string, unknown>,
): Promise<{ success: boolean; autoApproved?: boolean; error?: string }> {
  const { data, error } = await invokePublicAction<{
    success: boolean;
    autoApproved?: boolean;
    error?: string;
  }>({
    action: 'update_pending_profile_extended',
    profileId,
    email: email.trim().toLowerCase(),
    fields,
  });
  if (error || !data?.success) {
    return { success: false, error: error || data?.error || 'Failed to save extended fields' };
  }
  return { success: true, autoApproved: Boolean(data.autoApproved) };
}

export async function setPendingBureauAllCommunities(
  bureauId: string,
  email: string,
): Promise<{ success: boolean; error?: string }> {
  const { data, error } = await invokePublicAction<{ success: boolean; error?: string }>({
    action: 'set_pending_bureau_all_communities',
    bureauId,
    email: email.trim().toLowerCase(),
  });
  if (error || !data?.success) {
    return { success: false, error: error || data?.error || 'Failed to set communities flag' };
  }
  return { success: true };
}

export type PublicProposalData = {
  id: string;
  full_name: string;
  age: number | null;
  gender: string;
  occupation: string | null;
  current_place: string | null;
  community: string | null;
  education?: string | null;
  college?: string | null;
  employer?: string | null;
  height?: string | null;
  marital_status?: string | null;
  diet?: string | null;
  religion?: string | null;
  about_me?: string | null;
  bureau_name: string;
  signed_cover_url: string | null;
};

export async function getPublicProposal(profileId: string): Promise<PublicProposalData | null> {
  const { data } = await invokePublicAction<{
    success: boolean;
    proposal?: PublicProposalData | null;
  }>({
    action: 'get_public_proposal',
    profileId,
  });
  return data?.proposal || null;
}

export function notifyNewProfileAlert(profileId: string): void {
  invokePublicAction({
    action: 'notify_new_profile',
    profileId,
  }).catch(() => {});
}

export function notifyCommunityRequestAlert(details: {
  communityName: string;
  contactEmail?: string | null;
  contactPhone?: string | null;
  notes?: string | null;
}): void {
  invokePublicAction({
    action: 'notify_community_request',
    ...details,
  }).catch(() => {});
}

export function notifySupportTicketAlert(details: {
  name: string;
  email: string;
  phone?: string | null;
  subject: string;
  message: string;
}): void {
  invokePublicAction({
    action: 'notify_support_ticket',
    ...details,
  }).catch(() => {});
}
