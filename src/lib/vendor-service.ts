import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { readUriAsArrayBuffer } from './image-upload';
import type {
  VendorCategoryKey,
  VendorDetails,
  VendorImageItem,
  VendorPackage,
  VendorRecord,
  VendorStatus,
} from './vendor-constants';

const VENDOR_SESSION_STORAGE_KEY = '@manapelli_vendor_session_token';

export async function getSavedVendorToken(): Promise<string | null> {
  try {
    const token = await AsyncStorage.getItem(VENDOR_SESSION_STORAGE_KEY);
    return token && token.trim().length >= 20 ? token.trim() : null;
  } catch {
    return null;
  }
}

export async function saveVendorToken(token: string): Promise<void> {
  await AsyncStorage.setItem(VENDOR_SESSION_STORAGE_KEY, token.trim());
}

export async function clearVendorToken(): Promise<void> {
  try {
    await AsyncStorage.removeItem(VENDOR_SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export type VendorInquiryRecord = {
  id: string;
  vendor_id?: string;
  customer_name: string;
  customer_phone: string;
  customer_email: string | null;
  event_date: string | null;
  event_city: string | null;
  event_type: string | null;
  budget: string | null;
  message: string | null;
  status: 'new' | 'contacted' | 'booked' | 'closed';
  created_at: string;
};

export interface VendorFormPayload {
  category: VendorCategoryKey;
  business_name: string;
  slug?: string;
  owner_name: string;
  email?: string;
  phone: string;
  whatsapp?: string;
  city: string;
  service_cities: string[];
  travels_outstation: boolean;
  experience_years: number | null;
  starting_price: number | null;
  about: string;
  instagram_url: string;
  youtube_url: string;
  website_url: string;
  specialties: string[];
  details: VendorDetails;
  packages: VendorPackage[];
  images?: Array<{
    storage_path: string;
    public_url: string;
    caption?: string | null;
    is_cover: boolean;
  }>;
}

export interface VendorFilterParams {
  category?: string;
  city?: string;
  q?: string;
  maxPrice?: number;
  limit?: number;
}

async function extractFunctionError(
  error: any,
  fallback: string,
): Promise<{ message: string; parsed?: any; status?: number }> {
  let msg = error?.message || fallback;
  let parsed: any = undefined;
  const ctx = error?.context;
  const status = typeof ctx?.status === 'number' ? ctx.status : undefined;
  if (ctx && typeof ctx.json === 'function') {
    try {
      parsed = await ctx.json();
      if (parsed?.error) msg = parsed.error;
    } catch {
      // ignore parse error
    }
  }
  return { message: msg, parsed, status };
}

async function invokeFn<T = any>(
  fnName: 'public-auth-actions' | 'vendor-actions' | 'admin-actions',
  body: Record<string, unknown>,
  fallbackError: string,
): Promise<{ success: boolean; data?: T; error?: string; status?: number }> {
  try {
    const { data, error } = await supabase.functions.invoke(fnName, { body });
    if (error) {
      const extracted = await extractFunctionError(error, fallbackError);
      return {
        success: false,
        error: extracted.message,
        data: extracted.parsed as T | undefined,
        status: extracted.status,
      };
    }
    const res = data as any;
    if (!res?.success) {
      return { success: false, error: res?.error || fallbackError, data: res as T | undefined };
    }
    return { success: true, data: res as T };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error occurred.' };
  }
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...Array.from(sub));
  }
  return btoa(binary);
}

// ============ PUBLIC DISCOVERY & INQUIRIES (Phase 5) ============

export async function listPublicVendors(
  params?: VendorFilterParams,
): Promise<{ vendors: VendorRecord[]; error: string | null }> {
  const res = await invokeFn<{ vendors?: VendorRecord[] }>(
    'public-auth-actions',
    {
      action: 'list_public_vendors',
      category: params?.category || 'all',
      city: params?.city || '',
      q: params?.q || '',
      maxPrice: params?.maxPrice,
      limit: params?.limit,
    },
    'Failed to load wedding services.',
  );
  if (!res.success) return { vendors: [], error: res.error || 'Failed to load wedding services.' };
  return { vendors: Array.isArray(res.data?.vendors) ? res.data!.vendors! : [], error: null };
}

export async function getPublicVendorBySlug(
  slug: string,
): Promise<{ vendor: VendorRecord | null; error: string | null }> {
  const cleanSlug = (slug || '').trim();
  if (!cleanSlug) return { vendor: null, error: 'Missing vendor identifier.' };

  const res = await invokeFn<{ vendor?: VendorRecord | null }>(
    'public-auth-actions',
    { action: 'get_public_vendor_by_slug', slug: cleanSlug },
    'Failed to load vendor details.',
  );
  if (!res.success) return { vendor: null, error: res.error || 'Failed to load vendor details.' };
  return { vendor: res.data?.vendor ?? null, error: null };
}

export interface SubmitVendorInquiryInput {
  vendorId: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  eventDate?: string;
  eventCity?: string;
  eventType?: string;
  budget?: string;
  message?: string;
}

export async function submitVendorInquiry(
  payload: SubmitVendorInquiryInput,
): Promise<{ success: boolean; inquiryId?: string; error?: string }> {
  const res = await invokeFn<{ inquiryId?: string }>(
    'public-auth-actions',
    { action: 'submit_vendor_inquiry', ...payload },
    'Could not send inquiry. Please try again.',
  );
  if (!res.success) return { success: false, error: res.error };
  return { success: true, inquiryId: res.data?.inquiryId };
}

// ============ VENDOR REGISTRATION, AUTH & PORTAL (Phase 6) ============

export async function sendVendorRegistrationOtp(email: string) {
  return invokeFn<{ email: string; isAlreadyRegistered?: boolean }>(
    'vendor-actions',
    { action: 'send_vendor_registration_otp', email: email.trim().toLowerCase() },
    'Failed to send OTP.',
  );
}

export async function verifyVendorRegistrationOtp(email: string, otp: string) {
  return invokeFn<{ email: string; verifiedToken: string }>(
    'vendor-actions',
    {
      action: 'verify_vendor_registration_otp',
      email: email.trim().toLowerCase(),
      otp: otp.trim(),
    },
    'Invalid verification code.',
  );
}

export async function uploadVendorImageViaEdge(
  localUri: string,
  auth:
    | { mode: 'registration'; email: string; verifiedToken: string }
    | { mode: 'session'; token: string }
    | { mode: 'admin' },
): Promise<{ success: boolean; image?: VendorImageItem; error?: string }> {
  try {
    const buffer = await readUriAsArrayBuffer(localUri);
    const dataBase64 = arrayBufferToBase64(buffer);
    if (!dataBase64 || dataBase64.length > 8_000_000) {
      return { success: false, error: 'Image is too large (max ~6MB). Choose a smaller photo.' };
    }

    const res =
      auth.mode === 'admin'
        ? await invokeFn<{ storagePath: string; publicUrl: string }>(
            'admin-actions',
            { action: 'upload_admin_vendor_image', dataBase64 },
            'Failed to upload image.',
          )
        : await invokeFn<{ storagePath: string; publicUrl: string }>(
            'vendor-actions',
            {
              action: 'upload_vendor_image',
              dataBase64,
              ...(auth.mode === 'registration'
                ? { email: auth.email.trim().toLowerCase(), verifiedToken: auth.verifiedToken }
                : { token: auth.token }),
            },
            'Failed to upload image.',
          );

    if (!res.success || !res.data?.storagePath || !res.data?.publicUrl) {
      return { success: false, error: res.error || 'Failed to upload image.' };
    }

    return {
      success: true,
      image: {
        id: res.data.storagePath,
        storage_path: res.data.storagePath,
        public_url: res.data.publicUrl,
        caption: null,
        is_cover: false,
        sort_order: 0,
      },
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Could not read image file.' };
  }
}

export async function submitVendorApplication(
  payload: VendorFormPayload & {
    email: string;
    password: string;
    verifiedToken: string;
  },
) {
  return invokeFn<{ vendorId: string; slug: string; vendorSessionToken: string }>(
    'vendor-actions',
    {
      action: 'submit_vendor_application',
      ...payload,
      email: payload.email.trim().toLowerCase(),
    },
    'Failed to submit vendor application.',
  );
}

export async function loginVendor(email: string, password: string) {
  return invokeFn<{ token: string; vendorId: string }>(
    'vendor-actions',
    {
      action: 'login_vendor',
      email: email.trim().toLowerCase(),
      password,
    },
    'Invalid email or password.',
  );
}

export async function logoutVendor(token: string) {
  return invokeFn(
    'vendor-actions',
    { action: 'logout_vendor', token },
    'Failed to sign out.',
  );
}

export async function getVendorSessionProfile(token: string) {
  return invokeFn<{
    vendor: VendorRecord & { rejection_reason?: string | null };
    inquiries: VendorInquiryRecord[];
  }>(
    'vendor-actions',
    { action: 'get_vendor_session_profile', token },
    'Failed to load vendor portal.',
  );
}

export async function updateMyVendorProfile(token: string, payload: VendorFormPayload) {
  return invokeFn<{ slug: string }>(
    'vendor-actions',
    { action: 'update_my_vendor_profile', token, ...payload },
    'Failed to update vendor listing.',
  );
}

export async function updateMyVendorInquiryStatus(
  token: string,
  inquiryId: string,
  status: 'new' | 'contacted' | 'booked' | 'closed',
) {
  return invokeFn(
    'vendor-actions',
    { action: 'update_my_vendor_inquiry_status', token, inquiryId, status },
    'Failed to update inquiry status.',
  );
}

export async function sendVendorPasswordResetOtp(email: string) {
  return invokeFn<{ message?: string }>(
    'vendor-actions',
    { action: 'send_vendor_password_reset_otp', email: email.trim().toLowerCase() },
    'Failed to send reset code.',
  );
}

export async function resetVendorPasswordWithOtp(
  email: string,
  otp: string,
  newPassword: string,
) {
  return invokeFn(
    'vendor-actions',
    {
      action: 'reset_vendor_password_with_otp',
      email: email.trim().toLowerCase(),
      otp: otp.trim(),
      newPassword,
    },
    'Failed to reset password.',
  );
}

// ============ MASTER ADMIN VENDOR MANAGEMENT (Phase 6) ============

export type AdminVendorRecord = VendorRecord & {
  rejection_reason?: string | null;
  inquiry_count?: number;
};

export async function listAdminVendorsViaEdge() {
  return invokeFn<{
    vendors: AdminVendorRecord[];
    inquiries: VendorInquiryRecord[];
  }>(
    'admin-actions',
    { action: 'list_admin_vendors' },
    'Failed to load vendors.',
  );
}

export async function createAdminVendorViaEdge(
  payload: VendorFormPayload & { is_verified?: boolean; is_featured?: boolean },
) {
  return invokeFn<{ vendorId: string; slug: string }>(
    'admin-actions',
    { action: 'create_admin_vendor', ...payload },
    'Failed to create vendor.',
  );
}

export async function updateAdminVendorViaEdge(
  id: string,
  payload: VendorFormPayload & { is_verified?: boolean; is_featured?: boolean },
) {
  return invokeFn<{ vendorId: string; slug: string }>(
    'admin-actions',
    { action: 'update_admin_vendor', id, ...payload },
    'Failed to update vendor.',
  );
}

export async function updateVendorStatusViaEdge(
  id: string,
  status: VendorStatus,
  rejectionReason?: string,
) {
  return invokeFn(
    'admin-actions',
    { action: 'update_vendor_status', id, status, rejectionReason },
    'Failed to update vendor status.',
  );
}

export async function toggleVendorFlagViaEdge(
  id: string,
  field: 'is_featured' | 'is_verified',
  value: boolean,
) {
  return invokeFn(
    'admin-actions',
    { action: 'toggle_vendor_flag', id, field, value },
    'Failed to update vendor flag.',
  );
}

export async function deleteAdminVendorViaEdge(id: string) {
  return invokeFn(
    'admin-actions',
    { action: 'delete_admin_vendor', id },
    'Failed to delete vendor.',
  );
}

export async function updateAdminInquiryStatusViaEdge(
  id: string,
  status: 'new' | 'contacted' | 'booked' | 'closed',
) {
  return invokeFn(
    'admin-actions',
    { action: 'update_admin_inquiry_status', id, status },
    'Failed to update inquiry status.',
  );
}
