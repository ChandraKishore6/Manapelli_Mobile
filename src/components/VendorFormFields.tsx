import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { CityAutocompleteInput } from './CityAutocompleteInput';
import {
  ACTIVE_VENDOR_CATEGORIES,
  MAX_VENDOR_IMAGES,
  VENDOR_CATEGORIES,
  resolveVendorImageUrl,
  type VendorCategoryKey,
  type VendorDetails,
  type VendorImageItem,
  type VendorPackage,
} from '../lib/vendor-constants';
import { uploadVendorImageViaEdge, type VendorFormPayload } from '../lib/vendor-service';

export interface VendorFormState {
  category: VendorCategoryKey;
  business_name: string;
  owner_name: string;
  email: string;
  phone: string;
  whatsapp: string;
  city: string;
  service_cities_text: string;
  travels_outstation: boolean;
  experience_years: string;
  starting_price: string;
  about: string;
  instagram_url: string;
  youtube_url: string;
  website_url: string;
  specialties: string[];
  details: VendorDetails;
  packages: VendorPackage[];
  images: VendorImageItem[];
}

export const EMPTY_VENDOR_FORM: VendorFormState = {
  category: 'photographer',
  business_name: '',
  owner_name: '',
  email: '',
  phone: '',
  whatsapp: '',
  city: '',
  service_cities_text: '',
  travels_outstation: false,
  experience_years: '',
  starting_price: '',
  about: '',
  instagram_url: '',
  youtube_url: '',
  website_url: '',
  specialties: [],
  details: {
    delivery_timeline: '',
    team_size: '',
    brands_used: '',
    paid_trial: false,
    travels_to_venue: true,
  },
  packages: [],
  images: [],
};

export function vendorRecordToFormState(v: {
  category?: VendorCategoryKey;
  business_name?: string;
  owner_name?: string;
  email?: string | null;
  phone?: string;
  whatsapp?: string | null;
  city?: string;
  service_cities?: string[];
  travels_outstation?: boolean;
  experience_years?: number | null;
  starting_price?: number | null;
  about?: string | null;
  instagram_url?: string | null;
  youtube_url?: string | null;
  website_url?: string | null;
  specialties?: string[];
  details?: VendorDetails;
  packages?: VendorPackage[];
  images?: VendorImageItem[];
}): VendorFormState {
  return {
    category: v.category || 'photographer',
    business_name: v.business_name || '',
    owner_name: v.owner_name || '',
    email: v.email || '',
    phone: v.phone || '',
    whatsapp: v.whatsapp || '',
    city: v.city || '',
    service_cities_text: Array.isArray(v.service_cities) ? v.service_cities.join(', ') : '',
    travels_outstation: Boolean(v.travels_outstation),
    experience_years: v.experience_years != null ? String(v.experience_years) : '',
    starting_price: v.starting_price != null ? String(v.starting_price) : '',
    about: v.about || '',
    instagram_url: v.instagram_url || '',
    youtube_url: v.youtube_url || '',
    website_url: v.website_url || '',
    specialties: Array.isArray(v.specialties) ? v.specialties : [],
    details: {
      delivery_timeline: v.details?.delivery_timeline || '',
      team_size: v.details?.team_size || '',
      brands_used: v.details?.brands_used || '',
      paid_trial: Boolean(v.details?.paid_trial),
      travels_to_venue: v.details?.travels_to_venue !== false,
    },
    packages: Array.isArray(v.packages) ? v.packages : [],
    images: Array.isArray(v.images) ? v.images : [],
  };
}

export function formStateToVendorPayload(state: VendorFormState): VendorFormPayload {
  const serviceCities = state.service_cities_text
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const expRaw = state.experience_years.trim();
  const expNum = expRaw ? Math.max(0, Math.min(80, Math.round(Number(expRaw) || 0))) : null;
  const priceRaw = state.starting_price.replace(/[^0-9]/g, '').trim();
  const priceNum = priceRaw ? Math.max(0, Math.round(Number(priceRaw) || 0)) : null;

  return {
    category: state.category,
    business_name: state.business_name.trim(),
    owner_name: state.owner_name.trim(),
    email: state.email.trim().toLowerCase() || undefined,
    phone: state.phone.trim(),
    whatsapp: state.whatsapp.trim() || undefined,
    city: state.city.trim(),
    service_cities: serviceCities,
    travels_outstation: state.travels_outstation,
    experience_years: expNum,
    starting_price: priceNum,
    about: state.about.trim(),
    instagram_url: state.instagram_url.trim(),
    youtube_url: state.youtube_url.trim(),
    website_url: state.website_url.trim(),
    specialties: state.specialties,
    details: {
      delivery_timeline: state.details.delivery_timeline?.trim() || undefined,
      team_size: state.details.team_size?.trim() || undefined,
      brands_used: state.details.brands_used?.trim() || undefined,
      paid_trial: Boolean(state.details.paid_trial),
      travels_to_venue: state.details.travels_to_venue !== false,
    },
    packages: state.packages
      .map((p) => ({
        title: p.title.trim(),
        price: Math.max(0, Math.round(Number(p.price) || 0)),
        duration: p.duration?.trim() || undefined,
        description: p.description?.trim() || undefined,
      }))
      .filter((p) => p.title.length > 0),
    images: state.images
      .filter((img) => img.storage_path && img.public_url)
      .map((img) => ({
        storage_path: img.storage_path,
        public_url: img.public_url || '',
        caption: img.caption || null,
        is_cover: Boolean(img.is_cover),
      })),
  };
}

interface VendorFormFieldsProps {
  value: VendorFormState;
  onChange: (next: VendorFormState) => void;
  showCategoryPicker?: boolean;
  showEmailInput?: boolean;
  onUploadingChange?: (uploading: boolean) => void;
  uploadAuth:
    | { mode: 'registration'; email: string; verifiedToken: string }
    | { mode: 'session'; token: string }
    | { mode: 'admin' };
}

export function VendorFormFields({
  value,
  onChange,
  showCategoryPicker = true,
  showEmailInput = false,
  onUploadingChange,
  uploadAuth,
}: VendorFormFieldsProps) {
  const [uploading, setUploading] = useState(false);
  const latestValueRef = useRef<VendorFormState>(value);
  useEffect(() => {
    latestValueRef.current = value;
  }, [value]);

  const setUploadingState = (flag: boolean) => {
    setUploading(flag);
    onUploadingChange?.(flag);
  };

  const patch = (partial: Partial<VendorFormState>) => {
    const next = { ...latestValueRef.current, ...partial };
    latestValueRef.current = next;
    onChange(next);
  };

  const catConfig = VENDOR_CATEGORIES[value.category] || VENDOR_CATEGORIES.photographer;

  const toggleSpecialty = (spec: string) => {
    const exists = value.specialties.includes(spec);
    patch({
      specialties: exists
        ? value.specialties.filter((s) => s !== spec)
        : [...value.specialties, spec],
    });
  };

  const handleAddPackage = (presetTitle = '') => {
    if (value.packages.length >= 12) {
      Alert.alert('Limit Reached', 'You can add up to 12 packages.');
      return;
    }
    patch({
      packages: [
        ...value.packages,
        { title: presetTitle, price: 0, duration: '', description: '' },
      ],
    });
  };

  const updatePackage = (idx: number, field: keyof VendorPackage, val: string) => {
    const next = value.packages.map((p, i) => {
      if (i !== idx) return p;
      if (field === 'price') {
        const num = Number(val.replace(/[^0-9]/g, '')) || 0;
        return { ...p, price: num };
      }
      return { ...p, [field]: val };
    });
    patch({ packages: next });
  };

  const removePackage = (idx: number) => {
    patch({ packages: value.packages.filter((_, i) => i !== idx) });
  };

  const handlePickPhotos = async () => {
    const remaining = MAX_VENDOR_IMAGES - latestValueRef.current.images.length;
    if (remaining <= 0) {
      Alert.alert('Limit Reached', `You can upload up to ${MAX_VENDOR_IMAGES} portfolio photos.`);
      return;
    }

    let result: ImagePicker.ImagePickerResult;
    try {
      if (Platform.OS === 'ios') {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          Alert.alert(
            'Permission Needed',
            'Please allow photo library access to upload portfolio images.',
            perm.canAskAgain
              ? [{ text: 'OK' }]
              : [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Open Settings', onPress: () => Linking.openSettings().catch(() => {}) },
                ],
          );
          return;
        }
      }

      result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: Math.min(remaining, 5),
        quality: 0.72,
      });
    } catch {
      Alert.alert('Picker Error', 'Could not open photo library. Please try again.');
      return;
    }

    if (result.canceled || !result.assets?.length) return;

    setUploadingState(true);
    const uploaded: VendorImageItem[] = [];
    let failedCount = 0;
    let lastError = '';

    try {
      for (const asset of result.assets.slice(0, remaining)) {
        const up = await uploadVendorImageViaEdge(asset.uri, uploadAuth);
        if (up.success && up.image) {
          uploaded.push(up.image);
        } else {
          failedCount += 1;
          lastError = up.error || '';
          console.warn('Vendor image upload error:', up.error);
        }
      }

      if (uploaded.length > 0) {
        const currentImages = latestValueRef.current.images;
        const merged = [...currentImages];
        for (const img of uploaded) {
          if (merged.length >= MAX_VENDOR_IMAGES) break;
          merged.push({
            ...img,
            is_cover: merged.length === 0,
            sort_order: merged.length,
          });
        }
        patch({ images: merged });
      }
    } finally {
      setUploadingState(false);
    }

    if (failedCount > 0) {
      Alert.alert(
        'Upload Notice',
        lastError
          ? `${failedCount} photo(s) failed: ${lastError}`
          : `${failedCount} photo(s) could not be uploaded. Please ensure each photo is JPEG/PNG/WebP under 6MB.`,
      );
    }
  };

  const setCoverImage = (idx: number) => {
    patch({
      images: value.images.map((img, i) => ({ ...img, is_cover: i === idx })),
    });
  };

  const removeImage = (idx: number) => {
    const next = value.images.filter((_, i) => i !== idx);
    if (next.length > 0 && !next.some((img) => img.is_cover)) {
      next[0] = { ...next[0], is_cover: true };
    }
    patch({ images: next });
  };

  return (
    <View style={styles.root}>
      {showCategoryPicker && (
        <View style={styles.fieldGroup}>
          <Text style={styles.label}>Service Category *</Text>
          <View style={styles.chipRow}>
            {ACTIVE_VENDOR_CATEGORIES.map((cat) => {
              const active = value.category === cat.key;
              return (
                <TouchableOpacity
                  key={cat.key}
                  style={[styles.catChip, active && styles.catChipActive]}
                  onPress={() => {
                    if (value.category !== cat.key) {
                      const prevDetails = { ...latestValueRef.current.details };
                      if (cat.key !== 'makeup_artist') {
                        delete prevDetails.brands_used;
                        delete prevDetails.paid_trial;
                        delete prevDetails.travels_to_venue;
                      }
                      patch({ category: cat.key, specialties: [], details: prevDetails });
                    }
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.catChipText, active && styles.catChipTextActive]}>
                    {cat.icon} {cat.singularLabel}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Business / Studio Name *</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g. Royal Wedding Photography"
          placeholderTextColor="#998E90"
          value={value.business_name}
          onChangeText={(text) => patch({ business_name: text })}
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Owner / Contact Person *</Text>
        <TextInput
          style={styles.input}
          placeholder="Full name"
          placeholderTextColor="#998E90"
          value={value.owner_name}
          onChangeText={(text) => patch({ owner_name: text })}
        />
      </View>

      {showEmailInput && (
        <View style={styles.fieldGroup}>
          <Text style={styles.label}>Email Address</Text>
          <TextInput
            style={styles.input}
            placeholder="studio@example.com"
            placeholderTextColor="#998E90"
            value={value.email}
            onChangeText={(text) => patch({ email: text })}
            keyboardType="email-address"
            autoCapitalize="none"
          />
        </View>
      )}

      <View style={styles.twoCol}>
        <View style={[styles.fieldGroup, { flex: 1 }]}>
          <Text style={styles.label}>Phone Number *</Text>
          <TextInput
            style={styles.input}
            placeholder="10-digit mobile"
            placeholderTextColor="#998E90"
            value={value.phone}
            onChangeText={(text) => patch({ phone: text })}
            keyboardType="phone-pad"
          />
        </View>
        <View style={[styles.fieldGroup, { flex: 1 }]}>
          <Text style={styles.label}>WhatsApp (optional)</Text>
          <TextInput
            style={styles.input}
            placeholder="Same as phone"
            placeholderTextColor="#998E90"
            value={value.whatsapp}
            onChangeText={(text) => patch({ whatsapp: text })}
            keyboardType="phone-pad"
          />
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Primary City *</Text>
        <CityAutocompleteInput
          value={value.city}
          onChangeText={(text) => patch({ city: text })}
          placeholder="Search city (e.g. Hyderabad)"
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Other Service Cities (comma-separated)</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g. Warangal, Vijayawada, Visakhapatnam"
          placeholderTextColor="#998E90"
          value={value.service_cities_text}
          onChangeText={(text) => patch({ service_cities_text: text })}
        />
      </View>

      <View style={styles.switchRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.switchLabel}>Travels for Outstation Weddings</Text>
          <Text style={styles.switchSub}>Appear in searches from other cities</Text>
        </View>
        <Switch
          value={value.travels_outstation}
          onValueChange={(v) => patch({ travels_outstation: v })}
          trackColor={{ false: '#DDD3C8', true: '#D67B93' }}
          thumbColor={value.travels_outstation ? '#8B1E3F' : '#FFFFFF'}
        />
      </View>

      <View style={styles.twoCol}>
        <View style={[styles.fieldGroup, { flex: 1 }]}>
          <Text style={styles.label}>Experience (Years)</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. 5"
            placeholderTextColor="#998E90"
            value={value.experience_years}
            onChangeText={(text) => patch({ experience_years: text.replace(/[^0-9]/g, '') })}
            keyboardType="number-pad"
          />
        </View>
        <View style={[styles.fieldGroup, { flex: 1 }]}>
          <Text style={styles.label}>Starting Price (₹)</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. 35000"
            placeholderTextColor="#998E90"
            value={value.starting_price}
            onChangeText={(text) => patch({ starting_price: text.replace(/[^0-9]/g, '') })}
            keyboardType="number-pad"
          />
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>About Your Service</Text>
        <TextInput
          style={[styles.input, styles.textArea]}
          placeholder="Tell families about your style, wedding experience, and approach..."
          placeholderTextColor="#998E90"
          value={value.about}
          onChangeText={(text) => patch({ about: text })}
          multiline
          numberOfLines={4}
          textAlignVertical="top"
        />
      </View>

      {/* Specialties */}
      {catConfig.specialties.length > 0 && (
        <View style={styles.fieldGroup}>
          <Text style={styles.label}>Specialties</Text>
          <View style={styles.chipRow}>
            {catConfig.specialties.map((spec) => {
              const selected = value.specialties.includes(spec);
              return (
                <TouchableOpacity
                  key={spec}
                  style={[styles.specChip, selected && styles.specChipActive]}
                  onPress={() => toggleSpecialty(spec)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.specChipText, selected && styles.specChipTextActive]}>
                    {selected ? `✓ ${spec}` : `+ ${spec}`}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}

      {/* Extra Details */}
      <View style={styles.twoCol}>
        <View style={[styles.fieldGroup, { flex: 1 }]}>
          <Text style={styles.label}>Delivery Timeline</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. 3-4 weeks"
            placeholderTextColor="#998E90"
            value={value.details.delivery_timeline || ''}
            onChangeText={(text) =>
              patch({ details: { ...value.details, delivery_timeline: text } })
            }
          />
        </View>
        <View style={[styles.fieldGroup, { flex: 1 }]}>
          <Text style={styles.label}>Team Size</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. 4-6 members"
            placeholderTextColor="#998E90"
            value={value.details.team_size || ''}
            onChangeText={(text) => patch({ details: { ...value.details, team_size: text } })}
          />
        </View>
      </View>

      {value.category === 'makeup_artist' && (
        <>
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Makeup Products & Brands</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. MAC, Huda Beauty, Kryolan"
              placeholderTextColor="#998E90"
              value={value.details.brands_used || ''}
              onChangeText={(text) =>
                patch({ details: { ...value.details, brands_used: text } })
              }
            />
          </View>
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Travels to Wedding Venue</Text>
            <Switch
              value={value.details.travels_to_venue !== false}
              onValueChange={(v) => patch({ details: { ...value.details, travels_to_venue: v } })}
              trackColor={{ false: '#DDD3C8', true: '#D67B93' }}
              thumbColor={value.details.travels_to_venue !== false ? '#8B1E3F' : '#FFFFFF'}
            />
          </View>
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Paid Makeup Trial Available</Text>
            <Switch
              value={Boolean(value.details.paid_trial)}
              onValueChange={(v) => patch({ details: { ...value.details, paid_trial: v } })}
              trackColor={{ false: '#DDD3C8', true: '#D67B93' }}
              thumbColor={value.details.paid_trial ? '#8B1E3F' : '#FFFFFF'}
            />
          </View>
        </>
      )}

      {/* Packages */}
      <View style={styles.fieldGroup}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.label}>Packages & Pricing</Text>
          <TouchableOpacity style={styles.addSmallBtn} onPress={() => handleAddPackage('')}>
            <Text style={styles.addSmallBtnText}>+ Add Package</Text>
          </TouchableOpacity>
        </View>
        {catConfig.packageSuggestions.length > 0 && value.packages.length === 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginBottom: 6 }}>
            {catConfig.packageSuggestions.map((sug) => (
              <TouchableOpacity
                key={sug}
                style={styles.suggestChip}
                onPress={() => handleAddPackage(sug)}
              >
                <Text style={styles.suggestChipText}>+ {sug}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}
        {value.packages.map((pkg, idx) => (
          <View key={idx} style={styles.packageCard}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.pkgTitleLabel}>Package #{idx + 1}</Text>
              <TouchableOpacity onPress={() => removePackage(idx)}>
                <Text style={styles.removeText}>Remove</Text>
              </TouchableOpacity>
            </View>
            <TextInput
              style={styles.input}
              placeholder="Package title"
              placeholderTextColor="#998E90"
              value={pkg.title}
              onChangeText={(t) => updatePackage(idx, 'title', t)}
            />
            <View style={styles.twoCol}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                placeholder="Price (₹)"
                placeholderTextColor="#998E90"
                value={pkg.price ? String(pkg.price) : ''}
                onChangeText={(t) => updatePackage(idx, 'price', t)}
                keyboardType="number-pad"
              />
              <TextInput
                style={[styles.input, { flex: 1 }]}
                placeholder="Duration (e.g. 1 Day)"
                placeholderTextColor="#998E90"
                value={pkg.duration || ''}
                onChangeText={(t) => updatePackage(idx, 'duration', t)}
              />
            </View>
            <TextInput
              style={styles.input}
              placeholder="Short description / deliverables"
              placeholderTextColor="#998E90"
              value={pkg.description || ''}
              onChangeText={(t) => updatePackage(idx, 'description', t)}
            />
          </View>
        ))}
      </View>

      {/* Social Links */}
      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Instagram URL or @handle</Text>
        <TextInput
          style={styles.input}
          placeholder="@yourstudio or https://instagram.com/..."
          placeholderTextColor="#998E90"
          value={value.instagram_url}
          onChangeText={(text) => patch({ instagram_url: text })}
          autoCapitalize="none"
        />
      </View>
      <View style={styles.fieldGroup}>
        <Text style={styles.label}>YouTube Channel / Video URL</Text>
        <TextInput
          style={styles.input}
          placeholder="https://youtube.com/..."
          placeholderTextColor="#998E90"
          value={value.youtube_url}
          onChangeText={(text) => patch({ youtube_url: text })}
          autoCapitalize="none"
        />
      </View>
      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Website URL</Text>
        <TextInput
          style={styles.input}
          placeholder="https://yourstudio.in"
          placeholderTextColor="#998E90"
          value={value.website_url}
          onChangeText={(text) => patch({ website_url: text })}
          autoCapitalize="none"
        />
      </View>

      {/* Portfolio Photos */}
      <View style={styles.fieldGroup}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.label}>
            Portfolio Photos ({value.images.length}/{MAX_VENDOR_IMAGES})
          </Text>
          <TouchableOpacity
            style={[styles.addSmallBtn, uploading && { opacity: 0.6 }]}
            onPress={handlePickPhotos}
            disabled={uploading}
          >
            {uploading ? (
              <ActivityIndicator size="small" color="#8B1E3F" />
            ) : (
              <Text style={styles.addSmallBtnText}>+ Upload Photos</Text>
            )}
          </TouchableOpacity>
        </View>
        {value.images.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
            {value.images.map((img, idx) => {
              const uri = resolveVendorImageUrl(img.public_url, img.storage_path);
              return (
                <View key={`${img.storage_path}-${idx}`} style={styles.photoCard}>
                  {uri ? (
                    <Image source={{ uri }} style={styles.photoThumb} contentFit="cover" />
                  ) : (
                    <View style={[styles.photoThumb, { backgroundColor: '#EFEAE2' }]} />
                  )}
                  <View style={styles.photoActions}>
                    <TouchableOpacity
                      style={[styles.coverTag, img.is_cover && styles.coverTagActive]}
                      onPress={() => setCoverImage(idx)}
                    >
                      <Text style={[styles.coverTagText, img.is_cover && { color: '#FFFFFF' }]}>
                        {img.is_cover ? '★ Cover' : 'Set Cover'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => removeImage(idx)}>
                      <Text style={styles.removePhotoText}>✕</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </ScrollView>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 12 },
  fieldGroup: { gap: 5 },
  label: { fontSize: 12, fontWeight: '700', color: '#5E4F52' },
  input: {
    backgroundColor: '#FAF7F2',
    borderWidth: 1,
    borderColor: '#E5DDD3',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    color: '#2D1A1E',
  },
  textArea: { minHeight: 92, paddingTop: 10 },
  twoCol: { flexDirection: 'row', gap: 10 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  catChip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5DDD3',
    backgroundColor: '#FAF7F2',
  },
  catChipActive: { backgroundColor: '#8B1E3F', borderColor: '#8B1E3F' },
  catChipText: { fontSize: 13, fontWeight: '700', color: '#5E4F52' },
  catChipTextActive: { color: '#FFFFFF' },
  specChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5DDD3',
    backgroundColor: '#FAF7F2',
  },
  specChipActive: { backgroundColor: '#FFF0F3', borderColor: '#8B1E3F' },
  specChipText: { fontSize: 12, fontWeight: '600', color: '#5E4F52' },
  specChipTextActive: { color: '#8B1E3F' },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FAF7F2',
    borderWidth: 1,
    borderColor: '#EFEAE2',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  switchLabel: { fontSize: 13, fontWeight: '600', color: '#2D1A1E' },
  switchSub: { fontSize: 11, color: '#6F6164', marginTop: 1 },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  addSmallBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#FFF0F3',
    borderWidth: 1,
    borderColor: '#F3D5DC',
  },
  addSmallBtnText: { fontSize: 12, fontWeight: '700', color: '#8B1E3F' },
  suggestChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#FAF7F2',
    borderWidth: 1,
    borderColor: '#E5DDD3',
  },
  suggestChipText: { fontSize: 11, fontWeight: '600', color: '#5E4F52' },
  packageCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5DDD3',
    borderRadius: 12,
    padding: 10,
    gap: 8,
    marginTop: 6,
  },
  pkgTitleLabel: { fontSize: 12, fontWeight: '700', color: '#2D1A1E' },
  removeText: { fontSize: 12, fontWeight: '700', color: '#DC2626' },
  photoCard: {
    width: 110,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5DDD3',
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
  },
  photoThumb: { width: 110, height: 84 },
  photoActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 6,
  },
  coverTag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: '#F3ECE4',
  },
  coverTagActive: { backgroundColor: '#8B1E3F' },
  coverTagText: { fontSize: 10, fontWeight: '700', color: '#5E4F52' },
  removePhotoText: { fontSize: 14, fontWeight: '800', color: '#DC2626', paddingHorizontal: 4 },
});
