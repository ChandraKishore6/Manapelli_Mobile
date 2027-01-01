/**
 * Normalizes phone numbers for both domestic (Indian) and international (NRI) candidates.
 * Examples:
 * "+91 98765 43210"   -> "9876543210"
 * "09876543210"       -> "9876543210"
 * "+1 (415) 555-2671" -> "14155552671"
 * "+61 412 345 678"   -> "61412345678"
 * "+971 50 123 4567"  -> "971501234567"
 */
export function normalizePhoneNumber(rawPhone?: string | null): string {
  if (!rawPhone) return '';
  const digits = rawPhone.replace(/[^0-9]/g, '');

  // Indian local 10-digit
  if (digits.length === 10) {
    return digits;
  }

  // Indian number with country code +91 followed by trunk 0 (+91 09876543210)
  if (digits.length === 13 && digits.startsWith('910')) {
    return digits.slice(3);
  }

  // Indian number with country code +91
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }

  // Indian number with leading 0
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }

  // International / NRI numbers (+1, +44, +61, +971, etc.)
  return digits;
}
