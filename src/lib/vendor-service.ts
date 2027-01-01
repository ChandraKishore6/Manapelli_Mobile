import { supabase } from './supabase';
import type { VendorRecord } from './vendor-constants';

export interface VendorFilterParams {
  category?: string;
  city?: string;
  q?: string;
  maxPrice?: number;
  limit?: number;
}

async function extractFunctionError(error: any, fallback: string): Promise<string> {
  let msg = error?.message || fallback;
  const ctx = error?.context;
  if (ctx && typeof ctx.json === 'function') {
    try {
      const parsed = await ctx.json();
      if (parsed?.error) msg = parsed.error;
    } catch {
      // ignore parse error
    }
  }
  return msg;
}

export async function listPublicVendors(
  params?: VendorFilterParams,
): Promise<{ vendors: VendorRecord[]; error: string | null }> {
  try {
    const { data, error } = await supabase.functions.invoke('public-auth-actions', {
      body: {
        action: 'list_public_vendors',
        category: params?.category || 'all',
        city: params?.city || '',
        q: params?.q || '',
        maxPrice: params?.maxPrice,
        limit: params?.limit,
      },
    });

    if (error) {
      return {
        vendors: [],
        error: await extractFunctionError(error, 'Failed to load wedding services.'),
      };
    }

    const res = data as { success?: boolean; vendors?: VendorRecord[]; error?: string } | null;
    if (!res?.success) {
      return { vendors: [], error: res?.error || 'Failed to load wedding services.' };
    }

    return { vendors: Array.isArray(res.vendors) ? res.vendors : [], error: null };
  } catch (err: any) {
    return { vendors: [], error: err?.message || 'Failed to load wedding services.' };
  }
}

export async function getPublicVendorBySlug(
  slug: string,
): Promise<{ vendor: VendorRecord | null; error: string | null }> {
  const cleanSlug = (slug || '').trim();
  if (!cleanSlug) return { vendor: null, error: 'Missing vendor identifier.' };

  try {
    const { data, error } = await supabase.functions.invoke('public-auth-actions', {
      body: {
        action: 'get_public_vendor_by_slug',
        slug: cleanSlug,
      },
    });

    if (error) {
      return {
        vendor: null,
        error: await extractFunctionError(error, 'Failed to load vendor details.'),
      };
    }

    const res = data as { success?: boolean; vendor?: VendorRecord | null; error?: string } | null;
    if (!res?.success) {
      return { vendor: null, error: res?.error || 'Failed to load vendor details.' };
    }

    return { vendor: res.vendor ?? null, error: null };
  } catch (err: any) {
    return { vendor: null, error: err?.message || 'Failed to load vendor details.' };
  }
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
  try {
    const { data, error } = await supabase.functions.invoke('public-auth-actions', {
      body: {
        action: 'submit_vendor_inquiry',
        ...payload,
      },
    });

    if (error) {
      return {
        success: false,
        error: await extractFunctionError(error, 'Could not send inquiry. Please try again.'),
      };
    }

    const res = data as { success?: boolean; inquiryId?: string; error?: string } | null;
    if (!res?.success) {
      return {
        success: false,
        error: res?.error || 'Could not send inquiry. Please try again.',
      };
    }

    return { success: true, inquiryId: res.inquiryId };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Network error occurred while sending inquiry.',
    };
  }
}
