import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useAuth } from '../hooks/useAuth';
import { supabase } from '../lib/supabase';
import { formatSalary } from '../lib/formatters';

interface BiodataMakerScreenProps {
  onBack?: () => void;
}

const TEMPLATES = [
  { id: 'royal-crimson', name: 'Royal Crimson', bg: '#FFF7F7', border: '#8B1E3F', accent: '#8B1E3F', text: '#2D1A1E', label: '#6B4249' },
  { id: 'pearl-minimalist', name: 'Pearl Minimalist', bg: '#FFFFFF', border: '#D4D4D8', accent: '#334155', text: '#0F172A', label: '#64748B' },
  { id: 'emerald-garden', name: 'Emerald Garden', bg: '#F2FBF7', border: '#047857', accent: '#047857', text: '#064E3B', label: '#0F766E' },
  { id: 'sapphire-elite', name: 'Sapphire Elite', bg: '#F0F6FF', border: '#1D4ED8', accent: '#1E3A8A', text: '#172554', label: '#3B5EA8' },
  { id: 'saffron-heritage', name: 'Saffron Heritage', bg: '#FFF8EE', border: '#C2410C', accent: '#C2410C', text: '#431407', label: '#9A3412' },
  { id: 'ivory-parchment', name: 'Ivory Parchment', bg: '#FBF6EC', border: '#92400E', accent: '#78350F', text: '#451A03', label: '#7C4D1E' },
  { id: 'midnight-velvet', name: 'Midnight Velvet', bg: '#18181B', border: '#D4AF37', accent: '#D4AF37', text: '#FAF7F2', label: '#D4C59B' },
] as const;

type TemplateId = (typeof TEMPLATES)[number]['id'];

const SYMBOLS = [
  { key: 'none', label: 'None', glyph: '' },
  { key: 'ganesh', label: 'Ganesh', glyph: '॥ శ్రీ గణేశాయ నమః ॥' },
  { key: 'om', label: 'Om', glyph: 'ॐ' },
  { key: 'bismillah', label: 'Bismillah', glyph: 'بِسْمِ اللهِ الرَّحْمٰنِ الرَّحِيْمِ' },
  { key: 'cross', label: 'Cross', glyph: '✝' },
] as const;

type SymbolKey = (typeof SYMBOLS)[number]['key'];

interface BiodataState {
  symbol: SymbolKey;
  photoUri?: string;
  fullName: string;
  dob: string;
  timeOfBirth: string;
  placeOfBirth: string;
  height: string;
  complexion: string;
  bloodGroup: string;
  maritalStatus: string;
  diet: string;
  languages: string;
  aboutMe: string;
  showAstrology: boolean;
  religion: string;
  caste: string;
  gotra: string;
  rashi: string;
  nakshatra: string;
  manglik: string;
  qualification: string;
  college: string;
  occupation: string;
  employer: string;
  annualIncome: string;
  workingCity: string;
  fatherName: string;
  fatherOccupation: string;
  motherName: string;
  motherOccupation: string;
  brothers: string;
  sisters: string;
  nativePlace: string;
  familyValues: string;
  familyStatus: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
}

const EMPTY_DATA: BiodataState = {
  symbol: 'none',
  fullName: '',
  dob: '',
  timeOfBirth: '',
  placeOfBirth: '',
  height: '',
  complexion: '',
  bloodGroup: '',
  maritalStatus: '',
  diet: '',
  languages: '',
  aboutMe: '',
  showAstrology: true,
  religion: '',
  caste: '',
  gotra: '',
  rashi: '',
  nakshatra: '',
  manglik: '',
  qualification: '',
  college: '',
  occupation: '',
  employer: '',
  annualIncome: '',
  workingCity: '',
  fatherName: '',
  fatherOccupation: '',
  motherName: '',
  motherOccupation: '',
  brothers: '',
  sisters: '',
  nativePlace: '',
  familyValues: '',
  familyStatus: '',
  contactPerson: '',
  phone: '',
  email: '',
  address: '',
};

const SAMPLE_DATA: BiodataState = {
  ...EMPTY_DATA,
  symbol: 'ganesh',
  fullName: 'Lakshmi Devi Reddy',
  dob: '1998-06-15',
  timeOfBirth: '10:30 AM',
  placeOfBirth: 'Hyderabad, Telangana',
  height: `5'4"`,
  maritalStatus: 'Never Married',
  diet: 'Vegetarian',
  languages: 'Telugu, Hindi, English',
  religion: 'Hindu',
  caste: 'Reddy',
  gotra: 'Kasyapa',
  rashi: 'Karka (Cancer)',
  nakshatra: 'Punarvasu',
  manglik: 'No',
  qualification: 'M.Sc. Biotechnology',
  occupation: 'Research Scientist',
  annualIncome: '₹12,00,000 / year',
  workingCity: 'Hyderabad',
  fatherName: 'Sri Venkat Reddy',
  motherName: 'Smt. Sarada Devi',
  nativePlace: 'Nalgonda, Telangana',
  contactPerson: 'Sri Venkat Reddy',
  phone: '+91 98765 43210',
};

function normalizePhoneDigits(raw: string): string {
  const d = raw.replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('0')) return d.slice(1);
  if (d.length === 12 && d.startsWith('91')) return d.slice(2);
  return d;
}

function buildBiodataText(d: BiodataState): string {
  const lines: string[] = [];
  const sym = SYMBOLS.find((s) => s.key === d.symbol)?.glyph;
  if (sym) lines.push(sym);
  lines.push(`MARRIAGE BIODATA — ${d.fullName || 'Candidate'}`);
  lines.push('────────────────────────');

  const add = (label: string, val?: string) => {
    if (val && val.trim()) lines.push(`${label}: ${val.trim()}`);
  };

  lines.push('\nPERSONAL DETAILS');
  add('Name', d.fullName);
  add('Date of Birth', d.dob);
  add('Time of Birth', d.timeOfBirth);
  add('Place of Birth', d.placeOfBirth);
  add('Height', d.height);
  add('Complexion', d.complexion);
  add('Blood Group', d.bloodGroup);
  add('Marital Status', d.maritalStatus);
  add('Diet', d.diet);
  add('Languages', d.languages);
  add('About', d.aboutMe);

  if (d.showAstrology && (d.religion || d.caste || d.gotra || d.rashi || d.nakshatra || d.manglik)) {
    lines.push('\nASTROLOGY DETAILS');
    add('Religion', d.religion);
    add('Caste / Community', d.caste);
    add('Gotra', d.gotra);
    add('Rashi', d.rashi);
    add('Nakshatra', d.nakshatra);
    add('Manglik', d.manglik);
  }

  if (d.qualification || d.college || d.occupation || d.employer || d.annualIncome || d.workingCity) {
    lines.push('\nEDUCATION & CAREER');
    add('Qualification', d.qualification);
    add('College', d.college);
    add('Occupation', d.occupation);
    add('Employer', d.employer);
    add('Annual Income', d.annualIncome);
    add('Working City', d.workingCity);
  }

  if (d.fatherName || d.motherName || d.nativePlace || d.brothers || d.sisters) {
    lines.push('\nFAMILY DETAILS');
    add('Father', [d.fatherName, d.fatherOccupation].filter(Boolean).join(' — '));
    add('Mother', [d.motherName, d.motherOccupation].filter(Boolean).join(' — '));
    add('Brothers', d.brothers);
    add('Sisters', d.sisters);
    add('Native Place', d.nativePlace);
    add('Family Values', d.familyValues);
    add('Family Status', d.familyStatus);
  }

  if (d.contactPerson || d.phone || d.email || d.address) {
    lines.push('\nCONTACT DETAILS');
    add('Contact Person', d.contactPerson);
    add('Phone', d.phone);
    add('Email', d.email);
    add('Address', d.address);
  }

  lines.push('\nCreated free on ManaPelli (manapelli.in/biodata-maker)');
  return lines.join('\n');
}

export default function BiodataMakerScreen({ onBack }: BiodataMakerScreenProps) {
  const insets = useSafeAreaInsets();
  const { profile } = useAuth();
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateId>('royal-crimson');
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [form, setForm] = useState<BiodataState>(EMPTY_DATA);
  const [saving, setSaving] = useState(false);

  const patch = (partial: Partial<BiodataState>) => setForm((prev) => ({ ...prev, ...partial }));

  const hasEnteredAnyData = useMemo(() => {
    if (form.photoUri) return true;
    return Object.entries(form).some(([k, v]) => {
      if (k === 'symbol' || k === 'showAstrology') return false;
      return typeof v === 'string' && v.trim() !== '';
    });
  }, [form]);

  const previewData = hasEnteredAnyData ? form : SAMPLE_DATA;
  const tpl = TEMPLATES.find((t) => t.id === selectedTemplate) ?? TEMPLATES[0];

  const handlePrefillFromProfile = () => {
    if (!profile) return;
    const p = profile as Record<string, any>;
    setForm((prev) => ({
      ...prev,
      fullName: p.full_name || prev.fullName,
      dob: p.dob || prev.dob,
      timeOfBirth: p.time_of_birth || prev.timeOfBirth,
      placeOfBirth: p.place_of_birth || prev.placeOfBirth,
      height: p.height || prev.height,
      complexion: p.complexion || prev.complexion,
      bloodGroup: p.blood_group || prev.bloodGroup,
      maritalStatus: p.marital_status || prev.maritalStatus,
      diet: p.diet || prev.diet,
      languages: p.languages || prev.languages,
      aboutMe: p.about_me || prev.aboutMe,
      religion: p.religion || prev.religion,
      caste: p.community || prev.caste,
      gotra: p.gotra || prev.gotra,
      rashi: p.rashi || prev.rashi,
      nakshatra: p.nakshatra || prev.nakshatra,
      manglik: p.manglik || prev.manglik,
      qualification: p.education || prev.qualification,
      college: p.college || prev.college,
      occupation: p.occupation || prev.occupation,
      employer: p.employer || prev.employer,
      annualIncome:
        p.salary !== null && p.salary !== undefined && Number(p.salary) > 0
          ? formatSalary(Number(p.salary), p.salary_currency || 'INR')
          : prev.annualIncome,
      workingCity: p.current_place || prev.workingCity,
      fatherName: p.father_name || prev.fatherName,
      fatherOccupation: p.father_occupation || prev.fatherOccupation,
      motherName: p.mother_name || prev.motherName,
      motherOccupation: p.mother_occupation || prev.motherOccupation,
      brothers: p.brothers || prev.brothers,
      sisters: p.sisters || prev.sisters,
      nativePlace: p.native_place || prev.nativePlace,
      familyValues: p.family_values || prev.familyValues,
      familyStatus: p.family_status || prev.familyStatus,
      contactPerson: p.contact_person || prev.contactPerson,
      phone: p.phone || prev.phone,
      email: p.email || prev.email,
      address: p.address || prev.address,
    }));
    Alert.alert('Filled from Profile', 'Your saved profile details have been loaded into the biodata maker.');
  };

  const handlePickPhoto = async () => {
    if (Platform.OS === 'ios') {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission Needed', 'Please allow photo access to add a biodata picture.');
        return;
      }
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [3, 4],
      quality: 0.7,
    });
    if (!res.canceled && res.assets?.[0]?.uri) {
      patch({ photoUri: res.assets[0].uri });
    }
  };

  const recordSubmission = async () => {
    try {
      const payload = { ...form, photoUri: form.photoUri ? '[PHOTO_INCLUDED]' : undefined };
      await supabase.from('biodata_submissions').insert({
        template_id: selectedTemplate,
        full_name: form.fullName.trim() || 'Anonymous',
        dob: form.dob.trim() || null,
        time_of_birth: form.timeOfBirth.trim() || null,
        place_of_birth: form.placeOfBirth.trim() || null,
        height: form.height.trim() || null,
        complexion: form.complexion.trim() || null,
        blood_group: form.bloodGroup.trim() || null,
        marital_status: form.maritalStatus.trim() || null,
        diet: form.diet.trim() || null,
        languages: form.languages.trim() || null,
        about_me: form.aboutMe.trim() || null,
        show_astrology: form.showAstrology,
        religion: form.religion.trim() || null,
        caste: form.caste.trim() || null,
        gotra: form.gotra.trim() || null,
        rashi: form.rashi.trim() || null,
        nakshatra: form.nakshatra.trim() || null,
        manglik: form.manglik.trim() || null,
        qualification: form.qualification.trim() || null,
        college: form.college.trim() || null,
        occupation: form.occupation.trim() || null,
        employer: form.employer.trim() || null,
        annual_income: form.annualIncome.trim() || null,
        working_city: form.workingCity.trim() || null,
        father_name: form.fatherName.trim() || null,
        father_occupation: form.fatherOccupation.trim() || null,
        mother_name: form.motherName.trim() || null,
        mother_occupation: form.motherOccupation.trim() || null,
        brothers: form.brothers.trim() || null,
        sisters: form.sisters.trim() || null,
        native_place: form.nativePlace.trim() || null,
        family_values: form.familyValues.trim() || null,
        family_status: form.familyStatus.trim() || null,
        contact_person: form.contactPerson.trim() || null,
        phone: form.phone.trim() ? normalizePhoneDigits(form.phone) : null,
        email: form.email.trim() ? form.email.trim().toLowerCase() : null,
        address: form.address.trim() || null,
        has_photo: Boolean(form.photoUri),
        raw_payload: payload,
      });
    } catch {
      // non-fatal telemetry record
    }
  };

  const handleShareBiodata = async () => {
    if (!form.fullName.trim()) {
      Alert.alert('Name Required', 'Please enter Candidate Full Name before sharing your biodata.');
      return;
    }
    // Non-blocking telemetry so Share Sheet opens immediately even on slow/offline networks
    recordSubmission().catch(() => {});
    try {
      await Share.share({ message: buildBiodataText(form) });
    } catch {
      Alert.alert('Share Cancelled', 'Could not open share sheet.');
    }
  };

  const handleOpenWebPdf = () => {
    Linking.openURL('https://manapelli.in/biodata-maker').catch(() =>
      Alert.alert('Unable to Open', 'Please visit manapelli.in/biodata-maker in your browser.'),
    );
  };

  const renderPreviewRow = (label: string, val?: string) => {
    if (!val || !val.trim()) return null;
    return (
      <View style={styles.previewRow}>
        <Text style={[styles.previewLabel, { color: tpl.label }]}>{label}</Text>
        <Text style={[styles.previewVal, { color: tpl.text }]}>{val.trim()}</Text>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        {onBack ? (
          <TouchableOpacity onPress={onBack} style={styles.backBtn} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Text style={styles.backBtnText}>‹ Back</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.headerSpacer} />
        )}
        <Text style={styles.headerTitle}>Free Biodata Maker</Text>
        <View style={styles.headerSpacer} />
      </View>

      {/* Template Picker */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tplStrip} contentContainerStyle={{ paddingHorizontal: 14, gap: 8 }}>
        {TEMPLATES.map((t) => {
          const active = t.id === selectedTemplate;
          return (
            <TouchableOpacity
              key={t.id}
              style={[
                styles.tplChip,
                { borderColor: active ? t.accent : '#E5DDD3', backgroundColor: active ? t.bg : '#FFFFFF' },
              ]}
              onPress={() => setSelectedTemplate(t.id)}
            >
              <View style={[styles.tplSwatch, { backgroundColor: t.accent }]} />
              <Text
                style={[
                  styles.tplText,
                  active && { fontWeight: '800', color: t.id === 'midnight-velvet' ? t.text : '#2D1A1E' },
                ]}
              >
                {t.name}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Mode Switch */}
      <View style={styles.modeRow}>
        <TouchableOpacity
          style={[styles.modeBtn, mode === 'edit' && styles.modeBtnActive]}
          onPress={() => setMode('edit')}
        >
          <Text style={[styles.modeText, mode === 'edit' && { color: '#FFFFFF' }]}>Edit Details</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.modeBtn, mode === 'preview' && styles.modeBtnActive]}
          onPress={() => setMode('preview')}
        >
          <Text style={[styles.modeText, mode === 'preview' && { color: '#FFFFFF' }]}>Live Preview</Text>
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom + 36, 48) }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {mode === 'preview' ? (
            <View style={{ gap: 12 }}>
              {!hasEnteredAnyData && (
                <Text style={styles.sampleBanner}>
                  Showing sample biodata for preview. Enter your details in Edit Details to replace.
                </Text>
              )}
              <View style={[styles.previewCard, { backgroundColor: tpl.bg, borderColor: tpl.border }]}>
                {SYMBOLS.find((s) => s.key === previewData.symbol)?.glyph ? (
                  <Text style={[styles.previewGlyph, { color: tpl.accent }]}>
                    {SYMBOLS.find((s) => s.key === previewData.symbol)?.glyph}
                  </Text>
                ) : null}
                <Text style={[styles.previewHeading, { color: tpl.accent }]}>
                  MARRIAGE BIODATA
                </Text>
                {previewData.photoUri ? (
                  <Image source={{ uri: previewData.photoUri }} style={[styles.previewPhoto, { borderColor: tpl.border }]} contentFit="cover" />
                ) : null}
                <Text style={[styles.previewName, { color: tpl.text }]}>
                  {previewData.fullName}
                </Text>

                <Text style={[styles.previewSection, { color: tpl.accent, borderBottomColor: tpl.border }]}>
                  Personal Details
                </Text>
                {renderPreviewRow('Date of Birth', previewData.dob)}
                {renderPreviewRow('Time of Birth', previewData.timeOfBirth)}
                {renderPreviewRow('Place of Birth', previewData.placeOfBirth)}
                {renderPreviewRow('Height', previewData.height)}
                {renderPreviewRow('Complexion', previewData.complexion)}
                {renderPreviewRow('Blood Group', previewData.bloodGroup)}
                {renderPreviewRow('Marital Status', previewData.maritalStatus)}
                {renderPreviewRow('Diet', previewData.diet)}
                {renderPreviewRow('Languages', previewData.languages)}
                {renderPreviewRow('About', previewData.aboutMe)}

                {previewData.showAstrology && (previewData.religion || previewData.caste || previewData.gotra || previewData.rashi || previewData.nakshatra || previewData.manglik) && (
                  <>
                    <Text style={[styles.previewSection, { color: tpl.accent, borderBottomColor: tpl.border }]}>
                      Astrology
                    </Text>
                    {renderPreviewRow('Religion', previewData.religion)}
                    {renderPreviewRow('Community', previewData.caste)}
                    {renderPreviewRow('Gotra', previewData.gotra)}
                    {renderPreviewRow('Rashi', previewData.rashi)}
                    {renderPreviewRow('Nakshatra', previewData.nakshatra)}
                    {renderPreviewRow('Manglik', previewData.manglik)}
                  </>
                )}

                {(previewData.qualification ||
                  previewData.college ||
                  previewData.occupation ||
                  previewData.employer ||
                  previewData.annualIncome ||
                  previewData.workingCity) && (
                  <>
                    <Text style={[styles.previewSection, { color: tpl.accent, borderBottomColor: tpl.border }]}>
                      Education & Career
                    </Text>
                    {renderPreviewRow('Education', previewData.qualification)}
                    {renderPreviewRow('College', previewData.college)}
                    {renderPreviewRow('Occupation', previewData.occupation)}
                    {renderPreviewRow('Employer', previewData.employer)}
                    {renderPreviewRow('Income', previewData.annualIncome)}
                    {renderPreviewRow('City', previewData.workingCity)}
                  </>
                )}

                {(previewData.fatherName ||
                  previewData.fatherOccupation ||
                  previewData.motherName ||
                  previewData.motherOccupation ||
                  previewData.brothers ||
                  previewData.sisters ||
                  previewData.nativePlace ||
                  previewData.familyValues ||
                  previewData.familyStatus) && (
                  <>
                    <Text style={[styles.previewSection, { color: tpl.accent, borderBottomColor: tpl.border }]}>
                      Family Background
                    </Text>
                    {renderPreviewRow('Father', [previewData.fatherName, previewData.fatherOccupation].filter(Boolean).join(' — '))}
                    {renderPreviewRow('Mother', [previewData.motherName, previewData.motherOccupation].filter(Boolean).join(' — '))}
                    {renderPreviewRow('Brothers', previewData.brothers)}
                    {renderPreviewRow('Sisters', previewData.sisters)}
                    {renderPreviewRow('Native Place', previewData.nativePlace)}
                    {renderPreviewRow('Family Values', previewData.familyValues)}
                    {renderPreviewRow('Family Status', previewData.familyStatus)}
                  </>
                )}

                {(previewData.contactPerson || previewData.phone || previewData.email || previewData.address) && (
                  <>
                    <Text style={[styles.previewSection, { color: tpl.accent, borderBottomColor: tpl.border }]}>
                      Contact
                    </Text>
                    {renderPreviewRow('Contact', previewData.contactPerson)}
                    {renderPreviewRow('Phone', previewData.phone)}
                    {renderPreviewRow('Email', previewData.email)}
                    {renderPreviewRow('Address', previewData.address)}
                  </>
                )}
              </View>

              <TouchableOpacity
                style={[styles.primaryBtn, saving && { opacity: 0.7 }]}
                onPress={handleShareBiodata}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>Share Formatted Biodata</Text>
                )}
              </TouchableOpacity>
              <TouchableOpacity style={styles.outlineBtn} onPress={handleOpenWebPdf}>
                <Text style={styles.outlineBtnText}>Download Print-Ready A4 PDF (Web) →</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={{ gap: 12 }}>
              {profile && (
                <TouchableOpacity style={styles.prefillBtn} onPress={handlePrefillFromProfile}>
                  <Text style={styles.prefillBtnText}>✨ Fill from My ManaPelli Profile</Text>
                </TouchableOpacity>
              )}

              <View style={styles.sectionCard}>
                <Text style={styles.cardTitle}>Header & Photo</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {SYMBOLS.map((s) => (
                    <TouchableOpacity
                      key={s.key}
                      style={[styles.smallChip, form.symbol === s.key && styles.smallChipActive]}
                      onPress={() => patch({ symbol: s.key })}
                    >
                      <Text style={[styles.smallChipText, form.symbol === s.key && { color: '#FFFFFF' }]}>
                        {s.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
                <View style={styles.photoRow}>
                  {form.photoUri ? (
                    <Image source={{ uri: form.photoUri }} style={styles.thumbPhoto} contentFit="cover" />
                  ) : null}
                  <TouchableOpacity style={styles.outlineBtnSmall} onPress={handlePickPhoto}>
                    <Text style={styles.outlineBtnSmallText}>{form.photoUri ? 'Change Photo' : '+ Add Photo (Optional)'}</Text>
                  </TouchableOpacity>
                  {form.photoUri ? (
                    <TouchableOpacity onPress={() => patch({ photoUri: undefined })}>
                      <Text style={styles.removeText}>Remove</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>

              <View style={styles.sectionCard}>
                <Text style={styles.cardTitle}>Personal Details</Text>
                <TextInput style={styles.input} placeholder="Full Name *" placeholderTextColor="#998E90" value={form.fullName} onChangeText={(v) => patch({ fullName: v })} />
                <TextInput style={styles.input} placeholder="Date of Birth (e.g. 15 June 1998)" placeholderTextColor="#998E90" value={form.dob} onChangeText={(v) => patch({ dob: v })} />
                <TextInput style={styles.input} placeholder="Time of Birth (e.g. 10:30 AM)" placeholderTextColor="#998E90" value={form.timeOfBirth} onChangeText={(v) => patch({ timeOfBirth: v })} />
                <TextInput style={styles.input} placeholder="Place of Birth" placeholderTextColor="#998E90" value={form.placeOfBirth} onChangeText={(v) => patch({ placeOfBirth: v })} />
                <TextInput style={styles.input} placeholder={`Height (e.g. 5'6")`} placeholderTextColor="#998E90" value={form.height} onChangeText={(v) => patch({ height: v })} />
                <TextInput style={styles.input} placeholder="Complexion (Optional)" placeholderTextColor="#998E90" value={form.complexion} onChangeText={(v) => patch({ complexion: v })} />
                <TextInput style={styles.input} placeholder="Blood Group (Optional, e.g. O+)" placeholderTextColor="#998E90" value={form.bloodGroup} onChangeText={(v) => patch({ bloodGroup: v })} />
                <TextInput style={styles.input} placeholder="Marital Status" placeholderTextColor="#998E90" value={form.maritalStatus} onChangeText={(v) => patch({ maritalStatus: v })} />
                <TextInput style={styles.input} placeholder="Diet (Vegetarian / Non-Veg)" placeholderTextColor="#998E90" value={form.diet} onChangeText={(v) => patch({ diet: v })} />
                <TextInput style={styles.input} placeholder="Languages Known" placeholderTextColor="#998E90" value={form.languages} onChangeText={(v) => patch({ languages: v })} />
                <TextInput style={[styles.input, styles.textArea]} placeholder="About Candidate" placeholderTextColor="#998E90" value={form.aboutMe} onChangeText={(v) => patch({ aboutMe: v })} multiline />
              </View>

              <View style={styles.sectionCard}>
                <View style={styles.switchRow}>
                  <Text style={styles.cardTitle}>Astrological Details</Text>
                  <Switch
                    value={form.showAstrology}
                    onValueChange={(v) => patch({ showAstrology: v })}
                    trackColor={{ false: '#DDD3C8', true: '#D67B93' }}
                    thumbColor={form.showAstrology ? '#8B1E3F' : '#FFFFFF'}
                  />
                </View>
                {form.showAstrology && (
                  <>
                    <TextInput style={styles.input} placeholder="Religion" placeholderTextColor="#998E90" value={form.religion} onChangeText={(v) => patch({ religion: v })} />
                    <TextInput style={styles.input} placeholder="Caste / Community" placeholderTextColor="#998E90" value={form.caste} onChangeText={(v) => patch({ caste: v })} />
                    <TextInput style={styles.input} placeholder="Gotra" placeholderTextColor="#998E90" value={form.gotra} onChangeText={(v) => patch({ gotra: v })} />
                    <TextInput style={styles.input} placeholder="Rashi" placeholderTextColor="#998E90" value={form.rashi} onChangeText={(v) => patch({ rashi: v })} />
                    <TextInput style={styles.input} placeholder="Nakshatra" placeholderTextColor="#998E90" value={form.nakshatra} onChangeText={(v) => patch({ nakshatra: v })} />
                    <TextInput style={styles.input} placeholder="Manglik (Yes / No)" placeholderTextColor="#998E90" value={form.manglik} onChangeText={(v) => patch({ manglik: v })} />
                  </>
                )}
              </View>

              <View style={styles.sectionCard}>
                <Text style={styles.cardTitle}>Education & Career</Text>
                <TextInput style={styles.input} placeholder="Highest Qualification" placeholderTextColor="#998E90" value={form.qualification} onChangeText={(v) => patch({ qualification: v })} />
                <TextInput style={styles.input} placeholder="College / University" placeholderTextColor="#998E90" value={form.college} onChangeText={(v) => patch({ college: v })} />
                <TextInput style={styles.input} placeholder="Occupation / Role" placeholderTextColor="#998E90" value={form.occupation} onChangeText={(v) => patch({ occupation: v })} />
                <TextInput style={styles.input} placeholder="Company / Employer" placeholderTextColor="#998E90" value={form.employer} onChangeText={(v) => patch({ employer: v })} />
                <TextInput style={styles.input} placeholder="Annual Income" placeholderTextColor="#998E90" value={form.annualIncome} onChangeText={(v) => patch({ annualIncome: v })} />
                <TextInput style={styles.input} placeholder="Working City" placeholderTextColor="#998E90" value={form.workingCity} onChangeText={(v) => patch({ workingCity: v })} />
              </View>

              <View style={styles.sectionCard}>
                <Text style={styles.cardTitle}>Family Background</Text>
                <TextInput style={styles.input} placeholder="Father's Name" placeholderTextColor="#998E90" value={form.fatherName} onChangeText={(v) => patch({ fatherName: v })} />
                <TextInput style={styles.input} placeholder="Father's Occupation" placeholderTextColor="#998E90" value={form.fatherOccupation} onChangeText={(v) => patch({ fatherOccupation: v })} />
                <TextInput style={styles.input} placeholder="Mother's Name" placeholderTextColor="#998E90" value={form.motherName} onChangeText={(v) => patch({ motherName: v })} />
                <TextInput style={styles.input} placeholder="Mother's Occupation" placeholderTextColor="#998E90" value={form.motherOccupation} onChangeText={(v) => patch({ motherOccupation: v })} />
                <TextInput style={styles.input} placeholder="Brothers" placeholderTextColor="#998E90" value={form.brothers} onChangeText={(v) => patch({ brothers: v })} />
                <TextInput style={styles.input} placeholder="Sisters" placeholderTextColor="#998E90" value={form.sisters} onChangeText={(v) => patch({ sisters: v })} />
                <TextInput style={styles.input} placeholder="Native Place" placeholderTextColor="#998E90" value={form.nativePlace} onChangeText={(v) => patch({ nativePlace: v })} />
                <TextInput style={styles.input} placeholder="Family Values (e.g. Traditional / Moderate)" placeholderTextColor="#998E90" value={form.familyValues} onChangeText={(v) => patch({ familyValues: v })} />
                <TextInput style={styles.input} placeholder="Family Status (e.g. Upper Middle Class)" placeholderTextColor="#998E90" value={form.familyStatus} onChangeText={(v) => patch({ familyStatus: v })} />
              </View>

              <View style={styles.sectionCard}>
                <Text style={styles.cardTitle}>Contact Details</Text>
                <TextInput style={styles.input} placeholder="Contact Person" placeholderTextColor="#998E90" value={form.contactPerson} onChangeText={(v) => patch({ contactPerson: v })} />
                <TextInput style={styles.input} placeholder="Phone Number" placeholderTextColor="#998E90" value={form.phone} onChangeText={(v) => patch({ phone: v })} keyboardType="phone-pad" />
                <TextInput style={styles.input} placeholder="Email Address" placeholderTextColor="#998E90" value={form.email} onChangeText={(v) => patch({ email: v })} keyboardType="email-address" autoCapitalize="none" />
                <TextInput style={[styles.input, styles.textArea]} placeholder="Address" placeholderTextColor="#998E90" value={form.address} onChangeText={(v) => patch({ address: v })} multiline />
              </View>

              <TouchableOpacity style={styles.primaryBtn} onPress={() => setMode('preview')}>
                <Text style={styles.primaryBtnText}>Preview & Share Biodata →</Text>
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FAF7F2' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EFEAE2',
  },
  backBtn: { paddingVertical: 4, minWidth: 64 },
  backBtnText: { fontSize: 16, fontWeight: '600', color: '#8B1E3F' },
  headerTitle: { fontSize: 17, fontWeight: '700', color: '#2D1A1E' },
  headerSpacer: { minWidth: 64 },
  tplStrip: { flexGrow: 0, backgroundColor: '#FFFFFF', paddingVertical: 8 },
  tplChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1.5,
  },
  tplSwatch: { width: 10, height: 10, borderRadius: 5 },
  tplText: { fontSize: 12, fontWeight: '600', color: '#5E4F52' },
  modeRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EFEAE2',
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: '#FAF7F2',
    alignItems: 'center',
  },
  modeBtnActive: { backgroundColor: '#8B1E3F' },
  modeText: { fontSize: 13, fontWeight: '700', color: '#5E4F52' },
  scrollContent: { padding: 16, gap: 12 },
  prefillBtn: {
    backgroundColor: '#FFF0F3',
    borderWidth: 1,
    borderColor: '#F3D5DC',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  prefillBtnText: { fontSize: 13, fontWeight: '700', color: '#8B1E3F' },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#EFEAE2',
    gap: 8,
  },
  cardTitle: { fontSize: 15, fontWeight: '700', color: '#2D1A1E' },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  input: {
    backgroundColor: '#FAF7F2',
    borderWidth: 1,
    borderColor: '#E5DDD3',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#2D1A1E',
  },
  textArea: { minHeight: 72, textAlignVertical: 'top' },
  smallChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: '#FAF7F2',
    borderWidth: 1,
    borderColor: '#E5DDD3',
  },
  smallChipActive: { backgroundColor: '#8B1E3F', borderColor: '#8B1E3F' },
  smallChipText: { fontSize: 12, fontWeight: '600', color: '#5E4F52' },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  thumbPhoto: { width: 52, height: 68, borderRadius: 8 },
  outlineBtnSmall: {
    borderWidth: 1,
    borderColor: '#8B1E3F',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  outlineBtnSmallText: { fontSize: 12, fontWeight: '700', color: '#8B1E3F' },
  removeText: { fontSize: 12, fontWeight: '700', color: '#DC2626' },
  sampleBanner: {
    fontSize: 12,
    color: '#8B1E3F',
    textAlign: 'center',
    fontWeight: '600',
  },
  previewCard: {
    borderRadius: 16,
    borderWidth: 2,
    padding: 18,
    gap: 6,
  },
  previewGlyph: { textAlign: 'center', fontSize: 14, fontWeight: '700' },
  previewHeading: {
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 2,
    marginBottom: 4,
  },
  previewPhoto: {
    width: 96,
    height: 124,
    borderRadius: 10,
    borderWidth: 2,
    alignSelf: 'center',
    marginVertical: 6,
  },
  previewName: {
    textAlign: 'center',
    fontSize: 22,
    fontWeight: '800',
    marginBottom: 6,
  },
  previewSection: {
    fontSize: 13,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    borderBottomWidth: 1,
    paddingBottom: 3,
    marginTop: 10,
    marginBottom: 4,
  },
  previewRow: { flexDirection: 'row', gap: 10, paddingVertical: 2 },
  previewLabel: { width: 110, fontSize: 12, fontWeight: '700' },
  previewVal: { flex: 1, fontSize: 12, fontWeight: '500' },
  primaryBtn: {
    backgroundColor: '#8B1E3F',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    minHeight: 48,
    justifyContent: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  outlineBtn: {
    borderWidth: 1.5,
    borderColor: '#8B1E3F',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  outlineBtnText: { color: '#8B1E3F', fontSize: 13, fontWeight: '700' },
});
