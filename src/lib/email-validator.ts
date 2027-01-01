// Common email domain typos map -> correct domain (parity with website)
const DOMAIN_TYPOS: Record<string, string> = {
  'gamil.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gmaill.com': 'gmail.com',
  'gamil.co': 'gmail.com',
  'gmai.com': 'gmail.com',
  'gmai.co': 'gmail.com',
  'yaho.com': 'yahoo.com',
  'yahooo.com': 'yahoo.com',
  'yahoo.co': 'yahoo.com',
  'yaho.co.in': 'yahoo.co.in',
  'hotmial.com': 'hotmail.com',
  'hotmai.com': 'hotmail.com',
  'outlok.com': 'outlook.com',
  'outloo.com': 'outlook.com',
  'iclaud.com': 'icloud.com',
  'iclou.com': 'icloud.com',
};

// Known temporary / disposable fake email providers (parity with website)
const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com',
  'tempmail.com',
  '10minutemail.com',
  'guerrillamail.com',
  'trashmail.com',
  'yopmail.com',
  'dispostable.com',
  'getnada.com',
  'temp-mail.org',
  'fakemailgenerator.com',
  'maildrop.cc',
  'throwawaymail.com',
  'boun.cr',
  'sharklasers.com',
]);

// Basic RFC 5322 regex check
const EMAIL_REGEX =
  /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

export type EmailValidationResult = {
  isValid: boolean;
  cleanEmail: string;
  error?: string;
  suggestedCorrection?: string;
};

/**
 * Validates an email address against syntax errors, domain typos,
 * synthetic phone emails, and disposable email providers.
 */
export function validateEmailForBounceProtection(rawEmail: string): EmailValidationResult {
  const cleanEmail = (rawEmail || '').trim().toLowerCase();

  if (!cleanEmail) {
    return { isValid: false, cleanEmail, error: 'Email address is required.' };
  }

  if (cleanEmail.endsWith('@phone.manapelli.in')) {
    return {
      isValid: false,
      cleanEmail,
      error: 'Cannot send email to synthetic phone address.',
    };
  }

  if (!EMAIL_REGEX.test(cleanEmail)) {
    return {
      isValid: false,
      cleanEmail,
      error: 'Please enter a valid email format (e.g. name@gmail.com).',
    };
  }

  const parts = cleanEmail.split('@');
  if (parts.length !== 2) {
    return { isValid: false, cleanEmail, error: 'Invalid email format.' };
  }

  const [localPart, domain] = parts;

  if (DISPOSABLE_DOMAINS.has(domain)) {
    return {
      isValid: false,
      cleanEmail,
      error: 'Temporary or disposable email addresses are not allowed. Please use your real email.',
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
