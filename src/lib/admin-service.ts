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
  return invokeAdminAction<{ success: true; authSyncWarning?: string }>({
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

export function updateBureauSettingsViaEdge(
  bureauId: string,
  fields: {
    location?: string | null;
    about_us?: string | null;
    contact_phone?: string | null;
    logo_url?: string | null;
    serves_all_communities?: boolean;
    auto_approve_profiles?: boolean;
  },
) {
  return invokeAdminAction({
    action: 'update_bureau_settings',
    bureauId,
    fields,
  });
}

export function updateBureauAutoApproveViaEdge(
  bureauId: string,
  autoApproveProfiles: boolean,
) {
  return invokeAdminAction<{ success: true; autoApproveProfiles: boolean }>({
    action: 'update_bureau_auto_approve',
    bureauId,
    autoApproveProfiles,
  });
}

export function addAdminProfileImageViaEdge(profileId: string, storagePath: string) {
  return invokeAdminAction<{
    success: true;
    image: { id: string; storage_path: string; is_cover: boolean; sort_order: number };
  }>({
    action: 'add_admin_profile_image',
    profileId,
    storagePath,
  });
}

export function deleteAdminProfileImageViaEdge(params: {
  imageId?: string;
  profileId?: string;
  storagePath?: string;
}) {
  return invokeAdminAction({
    action: 'delete_admin_profile_image',
    ...params,
  });
}

export function setAdminCoverImageViaEdge(imageId: string) {
  return invokeAdminAction({
    action: 'set_admin_cover_image',
    imageId,
  });
}

export function updateCommunityViaEdge(
  communityId: string,
  fields: { name?: string; sortOrder?: number; isActive?: boolean },
) {
  return invokeAdminAction({
    action: 'update_community',
    communityId,
    ...fields,
  });
}

export function deleteCommunityViaEdge(communityId: string) {
  return invokeAdminAction<{ success: true; deactivatedOnly?: boolean }>({
    action: 'delete_community',
    communityId,
  });
}

export function approveCommunityRequestViaEdge(requestId: string) {
  return invokeAdminAction({
    action: 'approve_community_request',
    requestId,
  });
}

export function rejectCommunityRequestViaEdge(requestId: string) {
  return invokeAdminAction({
    action: 'reject_community_request',
    requestId,
  });
}
