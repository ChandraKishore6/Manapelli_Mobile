import { supabase } from './supabase';

export type PreparedImageMeta = {
  extension: string;
  contentType: string;
};

/**
 * Infers proper extension & MIME type from a picked image URI and optional mimeType.
 */
export function getImageMeta(uri: string, mimeType?: string | null): PreparedImageMeta {
  const mime = (mimeType || '').toLowerCase();
  if (mime.includes('png')) return { extension: 'png', contentType: 'image/png' };
  if (mime.includes('webp')) return { extension: 'webp', contentType: 'image/webp' };
  if (mime.includes('heic')) return { extension: 'heic', contentType: 'image/heic' };
  if (mime.includes('heif')) return { extension: 'heif', contentType: 'image/heif' };
  if (mime.includes('jpeg') || mime.includes('jpg')) {
    return { extension: 'jpg', contentType: 'image/jpeg' };
  }

  const cleanUri = uri.split('?')[0];
  const ext = cleanUri.split('.').pop()?.toLowerCase() || 'jpg';
  switch (ext) {
    case 'png':
      return { extension: 'png', contentType: 'image/png' };
    case 'webp':
      return { extension: 'webp', contentType: 'image/webp' };
    case 'heic':
      return { extension: 'heic', contentType: 'image/heic' };
    case 'heif':
      return { extension: 'heif', contentType: 'image/heif' };
    case 'jpeg':
    case 'jpg':
    default:
      return { extension: 'jpg', contentType: 'image/jpeg' };
  }
}

/**
 * Reads a local device image URI into an ArrayBuffer suitable for Supabase Storage upload.
 */
export function readUriAsArrayBuffer(uri: string): Promise<ArrayBuffer> {
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.onload = function () {
      if (xhr.status !== 0 && (xhr.status < 200 || xhr.status >= 300)) {
        reject(new Error(`Failed to read local image (status ${xhr.status})`));
        return;
      }
      if (!xhr.response) {
        reject(new Error('Image file appears empty.'));
        return;
      }
      const reader = new FileReader();
      reader.onloadend = function () {
        try {
          const result = reader.result;
          if (typeof result !== 'string' || !result.includes(',')) {
            reject(new Error('Could not decode selected image.'));
            return;
          }
          const base64Data = result.split(',')[1];
          if (!base64Data) {
            reject(new Error('Selected image data is empty.'));
            return;
          }
          const binaryString = atob(base64Data);
          const bytes = new Uint8Array(binaryString.length);
          for (let j = 0; j < binaryString.length; j++) {
            bytes[j] = binaryString.charCodeAt(j);
          }
          resolve(bytes.buffer);
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = reject;
      reader.readAsDataURL(xhr.response);
    };
    xhr.onerror = reject;
    xhr.responseType = 'blob';
    xhr.open('GET', uri, true);
    xhr.send(null);
  });
}

/**
 * Uploads an image URI to a Supabase Storage bucket with accurate Content-Type.
 */
export async function uploadImageToBucket(
  bucket: 'profile-images' | 'bureau-logos',
  storagePathPrefix: string,
  uri: string,
  mimeType?: string | null,
): Promise<{ path: string; error: string | null }> {
  try {
    const meta = getImageMeta(uri, mimeType);
    const buffer = await readUriAsArrayBuffer(uri);
    const uniqueName = `${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${meta.extension}`;
    const fullPath = `${storagePathPrefix}/${uniqueName}`;

    const { error } = await supabase.storage
      .from(bucket)
      .upload(fullPath, buffer, {
        contentType: meta.contentType,
        cacheControl: '3600',
      });

    if (error) {
      return { path: '', error: error.message };
    }
    return { path: fullPath, error: null };
  } catch (err: any) {
    return { path: '', error: err?.message || 'Failed to read image' };
  }
}

/**
 * Resolves a bureau logo value whether it is a legacy full URL or a normalized storage path.
 */
export async function resolveBureauLogoUrl(logoValue?: string | null): Promise<string | null> {
  if (!logoValue) return null;
  if (logoValue.startsWith('http://') || logoValue.startsWith('https://')) {
    return logoValue;
  }
  try {
    const { data } = await supabase.storage
      .from('bureau-logos')
      .createSignedUrl(logoValue, 3600);
    if (data?.signedUrl) return data.signedUrl;
  } catch {
    // Fallback to public URL below
  }
  const { data: pub } = supabase.storage.from('bureau-logos').getPublicUrl(logoValue);
  return pub?.publicUrl || null;
}
