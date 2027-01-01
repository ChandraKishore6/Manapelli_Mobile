import { supabase } from './supabase';

type AdminActionResult<T = any> = {
  success: boolean;
  data?: T;
  error?: string;
};

async function invokeAdminAction<T = any>(
  payload: Record<string, unknown>,
): Promise<AdminActionResult<T>> {
  try {
    const { data, error } = await supabase.functions.invoke('admin-actions', {
      body: payload,
    });

    if (error) {
      let msg = error.message || 'Admin action failed.';
      const ctx = (error as any)?.context;
      if (ctx && typeof ctx.json === 'function') {
        try {
          const parsed = await ctx.json();
          if (parsed?.error) msg = parsed.error;
        } catch {
          // ignore parse error
        }
      }
      return { success: false, error: msg };
    }

    const res = data as any;
    if (!res?.success) {
      return { success: false, error: res?.error || 'Admin action failed.' };
    }

    return { success: true, data: res as T };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error occurred.' };
  }
}

export function approveProfileViaEdge(profileId: string, newPassword?: string) {
  return invokeAdminAction<{ success: true; userId: string }>({
    action: 'approve_profile',
    profileId,
    newPassword: newPassword || undefined,
  });
}

export function rejectProfileViaEdge(profileId: string, reason: string) {
  return invokeAdminAction({
    action: 'reject_profile',
    profileId,
    reason,
  });
}

export function adminUpdateProfileViaEdge(
  profileId: string,
  fields: Record<string, unknown>,
) {
  return invokeAdminAction({
    action: 'admin_update_profile',
    profileId,
    fields,
  });
}

export function deleteProfileViaEdge(profileId: string) {
  return invokeAdminAction({
    action: 'delete_profile',
    profileId,
  });
}

export function approveBureauViaEdge(bureauId: string, adminPassword: string) {
  return invokeAdminAction<{ success: true; adminUserId: string }>({
    action: 'approve_bureau',
    bureauId,
    adminPassword,
  });
}

export function rejectBureauViaEdge(bureauId: string) {
  return invokeAdminAction({
    action: 'reject_bureau',
    bureauId,
  });
}

export function resetBureauAdminPasswordViaEdge(bureauId: string, newPassword: string) {
  return invokeAdminAction({
    action: 'reset_bureau_admin_password',
    bureauId,
    newPassword,
  });
}

export function deleteBureauViaEdge(bureauId: string) {
  return invokeAdminAction({
    action: 'delete_bureau',
    bureauId,
  });
}
