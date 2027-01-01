export const MARITAL_STATUS_OPTIONS = [
  'Never Married',
  'Divorced',
  'Widowed',
  'Awaiting Divorce',
] as const;

export const COMPLEXION_OPTIONS = [
  'Fair',
  'Wheatish',
  'Wheatish Brown',
  'Dark',
  'Very Fair',
] as const;

export const BLOOD_GROUP_OPTIONS = [
  'A+',
  'A-',
  'B+',
  'B-',
  'O+',
  'O-',
  'AB+',
  'AB-',
] as const;

export const DIET_OPTIONS = [
  'Vegetarian',
  'Non-Vegetarian',
  'Eggetarian',
  'Jain',
  'Vegan',
] as const;

export const RELIGION_OPTIONS = [
  'Hindu',
  'Muslim',
  'Christian',
  'Sikh',
  'Jain',
  'Buddhist',
  'Other',
] as const;

export const MANGLIK_OPTIONS = [
  'No',
  'Yes',
  'Anshik / Partial',
  "Don't Know",
] as const;

export const FAMILY_VALUES_OPTIONS = [
  'Orthodox',
  'Moderate',
  'Modern',
] as const;

export const FAMILY_STATUS_OPTIONS = [
  'Middle Class',
  'Upper Middle Class',
  'Affluent',
  'High Net Worth',
] as const;

export const SIBLING_COUNT_CHOICES = [
  '0',
  '1',
  '2',
  '3',
  '4',
  '5+',
] as const;

export const SIBLING_GENDER_OPTIONS = [
  { value: 'brother', label: 'Brother' },
  { value: 'sister', label: 'Sister' },
] as const;

export const SIBLING_RELATION_OPTIONS = [
  { value: 'elder', label: 'Elder' },
  { value: 'younger', label: 'Younger' },
] as const;

export const SIBLING_MARITAL_STATUS_OPTIONS = [
  { value: 'unmarried', label: 'Unmarried' },
  { value: 'married', label: 'Married' },
] as const;

export type SiblingItem = {
  name?: string;
  gender?: 'brother' | 'sister' | string;
  relation?: 'elder' | 'younger' | string;
  marital_status?: 'unmarried' | 'married' | string;
  occupation?: string;
};

export function createEmptySibling(): SiblingItem {
  return {
    name: '',
    gender: 'brother',
    relation: 'elder',
    marital_status: 'unmarried',
    occupation: '',
  };
}

export function normalizeSiblings(raw: unknown): SiblingItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((s: any) => ({
    name: typeof s?.name === 'string' ? s.name : '',
    gender: typeof s?.gender === 'string' && s.gender ? s.gender : 'brother',
    relation: typeof s?.relation === 'string' && s.relation ? s.relation : 'elder',
    marital_status: s?.marital_status === 'married' ? 'married' : 'unmarried',
    occupation: typeof s?.occupation === 'string' ? s.occupation : '',
  }));
}

export function formatSiblingDisplay(sib: SiblingItem): string {
  const parts: string[] = [];
  const rel = sib.relation
    ? sib.relation.toLowerCase() === 'elder'
      ? 'Elder'
      : 'Younger'
    : '';
  const gen = sib.gender
    ? sib.gender.toLowerCase() === 'brother' || sib.gender.toLowerCase() === 'male'
      ? 'Brother'
      : 'Sister'
    : '';
  const combinedRelGen = [rel, gen].filter(Boolean).join(' ');
  if (combinedRelGen) parts.push(combinedRelGen);

  if (sib.marital_status) {
    const ms = sib.marital_status.toLowerCase();
    parts.push(ms === 'married' ? 'Married' : 'Unmarried');
  }
  if (sib.occupation?.trim()) {
    parts.push(sib.occupation.trim());
  }
  const meta = parts.length > 0 ? ` (${parts.join(', ')})` : '';
  return `${sib.name?.trim() || combinedRelGen || 'Sibling'}${meta}`;
}

export function formatDisplayTime(timeStr?: string | null): string {
  if (!timeStr) return '';
  const trimmed = timeStr.trim();
  if (/^\d{1,2}:\d{2}$/.test(trimmed)) {
    const [h, m] = trimmed.split(':').map(Number);
    const period = h >= 12 ? 'PM' : 'AM';
    const hour12 = h % 12 === 0 ? 12 : h % 12;
    const minStr = m < 10 ? `0${m}` : `${m}`;
    return `${hour12}:${minStr} ${period}`;
  }
  return trimmed;
}

export function formatDateToDisplayTime(date: Date): string {
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const period = hours >= 12 ? 'PM' : 'AM';
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  const minStr = minutes < 10 ? `0${minutes}` : `${minutes}`;
  return `${hour12}:${minStr} ${period}`;
}

export function parseTimeStringToDate(timeStr?: string | null): Date {
  const d = new Date();
  if (!timeStr) {
    d.setHours(9, 0, 0, 0);
    return d;
  }
  const trimmed = timeStr.trim();
  const match = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (match) {
    let h = parseInt(match[1], 10);
    const m = parseInt(match[2], 10);
    const ampm = match[3];
    if (ampm) {
      if (ampm.toUpperCase() === 'PM' && h < 12) h += 12;
      if (ampm.toUpperCase() === 'AM' && h === 12) h = 0;
    }
    d.setHours(h, m, 0, 0);
  }
  return d;
}

export interface ExtendedBiodataValues {
  education: string;
  college: string;
  employer: string;
  time_of_birth: string;
  place_of_birth: string;
  marital_status: string;
  complexion: string;
  blood_group: string;
  diet: string;
  languages: string;
  about_me: string;
  religion: string;
  gotra: string;
  rashi: string;
  nakshatra: string;
  manglik: string;
  brothers: string;
  sisters: string;
  family_values: string;
  family_status: string;
  contact_person: string;
  address: string;
}

export const EMPTY_EXTENDED_BIODATA: ExtendedBiodataValues = {
  education: '',
  college: '',
  employer: '',
  time_of_birth: '',
  place_of_birth: '',
  marital_status: '',
  complexion: '',
  blood_group: '',
  diet: '',
  languages: '',
  about_me: '',
  religion: '',
  gotra: '',
  rashi: '',
  nakshatra: '',
  manglik: '',
  brothers: '',
  sisters: '',
  family_values: '',
  family_status: '',
  contact_person: '',
  address: '',
};

export function extractExtendedBiodata(row: Record<string, any> | null | undefined): ExtendedBiodataValues {
  return {
    education: row?.education || '',
    college: row?.college || '',
    employer: row?.employer || '',
    time_of_birth: row?.time_of_birth || '',
    place_of_birth: row?.place_of_birth || '',
    marital_status: row?.marital_status || '',
    complexion: row?.complexion || '',
    blood_group: row?.blood_group || '',
    diet: row?.diet || '',
    languages: row?.languages || '',
    about_me: row?.about_me || '',
    religion: row?.religion || '',
    gotra: row?.gotra || '',
    rashi: row?.rashi || '',
    nakshatra: row?.nakshatra || '',
    manglik: row?.manglik || '',
    brothers: row?.brothers || '',
    sisters: row?.sisters || '',
    family_values: row?.family_values || '',
    family_status: row?.family_status || '',
    contact_person: row?.contact_person || '',
    address: row?.address || '',
  };
}

export function extendedBiodataToDbPayload(values: ExtendedBiodataValues): Record<string, string | null> {
  return {
    education: values.education.trim() || null,
    college: values.college.trim() || null,
    employer: values.employer.trim() || null,
    time_of_birth: values.time_of_birth.trim() || null,
    place_of_birth: values.place_of_birth.trim() || null,
    marital_status: values.marital_status.trim() || null,
    complexion: values.complexion.trim() || null,
    blood_group: values.blood_group.trim() || null,
    diet: values.diet.trim() || null,
    languages: values.languages.trim() || null,
    about_me: values.about_me.trim() || null,
    religion: values.religion.trim() || null,
    gotra: values.gotra.trim() || null,
    rashi: values.rashi.trim() || null,
    nakshatra: values.nakshatra.trim() || null,
    manglik: values.manglik.trim() || null,
    brothers: values.brothers.trim() || null,
    sisters: values.sisters.trim() || null,
    family_values: values.family_values.trim() || null,
    family_status: values.family_status.trim() || null,
    contact_person: values.contact_person.trim() || null,
    address: values.address.trim() || null,
  };
}
