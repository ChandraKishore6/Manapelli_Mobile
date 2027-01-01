export type VendorCategoryKey =
  | 'photographer'
  | 'makeup_artist'
  | 'decorator'
  | 'venue'
  | 'catering'
  | 'purohit'
  | 'mehndi'
  | 'invitations'
  | 'other';

export type VendorStatus = 'pending' | 'approved' | 'rejected';

export type VendorPackage = {
  title: string;
  price: number;
  duration?: string;
  description?: string;
};

export type VendorImageItem = {
  id: string;
  storage_path: string;
  public_url: string | null;
  caption?: string | null;
  is_cover: boolean;
  sort_order: number;
};

export type VendorDetails = {
  delivery_timeline?: string;
  team_size?: string;
  brands_used?: string;
  paid_trial?: boolean;
  travels_to_venue?: boolean;
};

export type VendorRecord = {
  id: string;
  category: VendorCategoryKey;
  business_name: string;
  slug: string;
  owner_name: string;
  email?: string | null;
  phone: string;
  whatsapp: string | null;
  city: string;
  service_cities: string[];
  travels_outstation: boolean;
  experience_years: number | null;
  starting_price: number | null;
  about: string | null;
  instagram_url: string | null;
  youtube_url: string | null;
  website_url: string | null;
  cover_image_url: string | null;
  cover_image_path: string | null;
  specialties: string[];
  details: VendorDetails;
  packages: VendorPackage[];
  status: VendorStatus;
  is_verified: boolean;
  is_featured: boolean;
  created_at: string;
  approved_at: string | null;
  images?: VendorImageItem[];
};

export type VendorCategoryConfig = {
  key: VendorCategoryKey;
  label: string;
  singularLabel: string;
  tagline: string;
  icon: string;
  enabledForRegistration: boolean;
  specialties: string[];
  packageSuggestions: string[];
};

export const VENDOR_CATEGORIES: Record<VendorCategoryKey, VendorCategoryConfig> = {
  photographer: {
    key: 'photographer',
    label: 'Photographers',
    singularLabel: 'Photographer',
    tagline: 'Candid, traditional, pre-wedding & cinematic wedding filmmakers',
    icon: '📸',
    enabledForRegistration: true,
    specialties: [
      'Candid Photography',
      'Traditional Photography',
      'Pre-Wedding Shoot',
      'Cinematic Videography',
      'Drone Coverage',
      'Haldi & Sangeet',
      'Wedding Albums & Prints',
      'Live Streaming',
    ],
    packageSuggestions: [
      '1-Day Candid + Traditional',
      'Full Wedding (2 Days) Photo & Video',
      'Pre-Wedding Shoot Package',
    ],
  },
  makeup_artist: {
    key: 'makeup_artist',
    label: 'Makeup Artists',
    singularLabel: 'Makeup Artist',
    tagline: 'Bridal HD, airbrush, hair styling & traditional saree draping artists',
    icon: '💄',
    enabledForRegistration: true,
    specialties: [
      'Bridal HD Makeup',
      'Airbrush Bridal Makeup',
      'Engagement / Reception Look',
      'Saree & Dupatta Draping',
      'Bridal Hair Styling',
      'Groom Styling & Makeup',
      'Family / Guest Makeup',
      'Haldi & Mehendi Look',
    ],
    packageSuggestions: [
      'Bridal HD Makeup + Hair + Draping',
      'Airbrush Bridal Package',
      'Engagement / Reception Look',
    ],
  },
  decorator: {
    key: 'decorator',
    label: 'Decorators',
    singularLabel: 'Decorator',
    tagline: 'Mandapam decor, floral stages & haldi setups',
    icon: '🌸',
    enabledForRegistration: false,
    specialties: ['Mandapam Decor', 'Floral Stage', 'Haldi Decor', 'Lighting'],
    packageSuggestions: [],
  },
  venue: {
    key: 'venue',
    label: 'Function Halls & Venues',
    singularLabel: 'Venue',
    tagline: 'Convention centers, function halls & destination resorts',
    icon: '🏛️',
    enabledForRegistration: false,
    specialties: ['AC Function Hall', 'Open Lawn', 'Guest Rooms'],
    packageSuggestions: [],
  },
  catering: {
    key: 'catering',
    label: 'Catering',
    singularLabel: 'Caterer',
    tagline: 'Authentic South & North Indian wedding feasts',
    icon: '🍽️',
    enabledForRegistration: false,
    specialties: ['Traditional Vegetarian', 'Non-Veg Feast', 'Live Counters'],
    packageSuggestions: [],
  },
  purohit: {
    key: 'purohit',
    label: 'Purohits & Priests',
    singularLabel: 'Purohit',
    tagline: 'Experienced Vedic & community wedding priests',
    icon: '🪔',
    enabledForRegistration: false,
    specialties: ['Telugu Muhurtham', 'Engagement Puja', 'Vedic Chanting'],
    packageSuggestions: [],
  },
  mehndi: {
    key: 'mehndi',
    label: 'Mehndi Artists',
    singularLabel: 'Mehndi Artist',
    tagline: 'Bridal henna & family mehndi specialists',
    icon: '🌿',
    enabledForRegistration: false,
    specialties: ['Bridal Portrait Mehndi', 'Arabic Design', 'Guest Mehndi'],
    packageSuggestions: [],
  },
  invitations: {
    key: 'invitations',
    label: 'Wedding Invitations',
    singularLabel: 'Invitation Designer',
    tagline: 'Custom print cards & WhatsApp video invites',
    icon: '💌',
    enabledForRegistration: false,
    specialties: ['Video Invites', 'Print Cards', 'Digital E-Cards'],
    packageSuggestions: [],
  },
  other: {
    key: 'other',
    label: 'Other Services',
    singularLabel: 'Wedding Vendor',
    tagline: 'Wedding planners & specialty services',
    icon: '✨',
    enabledForRegistration: false,
    specialties: [],
    packageSuggestions: [],
  },
};

export const ACTIVE_VENDOR_CATEGORIES: VendorCategoryConfig[] = Object.values(
  VENDOR_CATEGORIES,
).filter((c) => c.enabledForRegistration);

export const MAX_VENDOR_IMAGES = 12;

export const VENDOR_BUDGET_OPTIONS: { label: string; value: string }[] = [
  { label: 'Any Budget', value: 'all' },
  { label: 'Under ₹25k', value: '25000' },
  { label: 'Under ₹50k', value: '50000' },
  { label: 'Under ₹1L', value: '100000' },
  { label: 'Under ₹2L', value: '200000' },
];

export function slugifyVendorName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
}

export function formatInrPrice(amount: number | null | undefined): string {
  if (amount == null || Number.isNaN(amount) || amount <= 0) return 'Price on request';
  return `₹${amount.toLocaleString('en-IN')}`;
}

export const VENDOR_STORAGE_PUBLIC_BASE =
  'https://npvmvqminzgbuxibonta.supabase.co/storage/v1/object/public/vendor-images/';

export function resolveVendorImageUrl(
  publicUrl: string | null | undefined,
  storagePath: string | null | undefined,
): string | null {
  const pub = (publicUrl ?? '').trim();
  if (pub && /^https?:\/\//i.test(pub)) return pub;
  const path = (storagePath ?? '').trim().replace(/^\/+/, '');
  if (!path || path.includes('..')) return null;
  return `${VENDOR_STORAGE_PUBLIC_BASE}${path}`;
}

export function normalizeExternalUrl(raw: string | null | undefined): string {
  const val = (raw ?? '').trim();
  if (!val) return '';
  if (/^(javascript|data|vbscript|file|intent|tel|sms):/i.test(val)) return '';
  if (/^https?:\/\//i.test(val)) return val;
  if (val.startsWith('@')) return `https://instagram.com/${val.slice(1)}`;
  return `https://${val}`;
}

export function normalizeInstagramUrl(raw: string | null | undefined): string {
  const val = (raw ?? '').trim();
  if (!val) return '';
  if (/^(javascript|data|vbscript|file|intent|tel|sms):/i.test(val)) return '';
  if (/^https?:\/\//i.test(val)) return val;
  if (val.startsWith('@')) return `https://instagram.com/${val.slice(1)}`;
  if (!val.includes('.') && !val.includes('/')) {
    return `https://instagram.com/${val}`;
  }
  return `https://${val}`;
}

export function buildWhatsappUrl(
  rawPhone: string | null | undefined,
  businessName: string,
): string | null {
  let digits = (rawPhone || '').replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10) digits = `91${digits}`;
  const msg = encodeURIComponent(
    `Hi ${businessName}, I found your profile on ManaPelli and would like to know your availability & packages.`,
  );
  return `https://wa.me/${digits}?text=${msg}`;
}

export function getVendorCategoryMeta(category: string): VendorCategoryConfig {
  return (
    VENDOR_CATEGORIES[category as VendorCategoryKey] ?? VENDOR_CATEGORIES.other
  );
}
