import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useAuth } from '../../hooks/useAuth';
import {
  buildWhatsappUrl,
  formatInrPrice,
  getVendorCategoryMeta,
  normalizeExternalUrl,
  normalizeInstagramUrl,
  resolveVendorImageUrl,
  type VendorRecord,
} from '../../lib/vendor-constants';
import { getPublicVendorBySlug, submitVendorInquiry } from '../../lib/vendor-service';

interface VendorDetailScreenProps {
  vendorSlug?: string;
  onBack?: () => void;
}

function formatIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function VendorDetailScreen({
  vendorSlug,
  onBack,
}: VendorDetailScreenProps) {
  const insets = useSafeAreaInsets();
  const { profile } = useAuth();

  const [vendor, setVendor] = useState<VendorRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [fullscreenVisible, setFullscreenVisible] = useState(false);

  // Inquiry state
  const [customerName, setCustomerName] = useState(profile?.full_name || '');
  const [customerPhone, setCustomerPhone] = useState(profile?.phone || '');
  const [customerEmail, setCustomerEmail] = useState(profile?.email || '');
  const [eventDate, setEventDate] = useState('');
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [selectedDateObj, setSelectedDateObj] = useState(new Date());
  const [eventCity, setEventCity] = useState('');
  const [eventType, setEventType] = useState('Wedding / Muhurtham');
  const [budget, setBudget] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [inquirySent, setInquirySent] = useState(false);

  // Prefill contact details if profile loads asynchronously after mount
  useEffect(() => {
    if (!profile) return;
    setCustomerName((prev) => prev || profile.full_name || '');
    setCustomerPhone((prev) => prev || profile.phone || '');
    setCustomerEmail((prev) => prev || profile.email || '');
  }, [profile?.id]);

  useEffect(() => {
    let active = true;
    setActivePhotoIdx(0);
    setFullscreenVisible(false);
    setInquirySent(false);
    setEventCity('');
    setEventDate('');
    setShowDatePicker(false);
    setSelectedDateObj(new Date());
    setEventType('');
    setBudget('');
    setMessage('');

    const load = async () => {
      if (!vendorSlug) {
        setErrorMsg('Vendor not found.');
        setLoading(false);
        return;
      }
      setLoading(true);
      setErrorMsg(null);
      const { vendor: data, error } = await getPublicVendorBySlug(vendorSlug);
      if (!active) return;
      if (error) {
        setErrorMsg(error);
        setVendor(null);
      } else if (!data) {
        setErrorMsg('This listing may be pending review or is no longer available.');
        setVendor(null);
      } else {
        setVendor(data);
        setEventCity(data.city || '');
      }
      setLoading(false);
    };
    load();
    return () => {
      active = false;
    };
  }, [vendorSlug]);

  const openExternal = (rawUrl: string | null | undefined, isInstagram = false) => {
    const url = isInstagram ? normalizeInstagramUrl(rawUrl) : normalizeExternalUrl(rawUrl);
    if (!url) return;
    Linking.openURL(url).catch(() =>
      Alert.alert('Unable to Open Link', 'Could not open this link on your device.'),
    );
  };

  const handleCall = () => {
    if (!vendor?.phone) return;
    const cleanTel = vendor.phone.replace(/[^0-9+]/g, '');
    if (!cleanTel) return;
    Linking.openURL(`tel:${cleanTel}`).catch(() =>
      Alert.alert('Unable to Call', 'Phone calling is not supported on this device.'),
    );
  };

  const handleWhatsapp = () => {
    if (!vendor) return;
    const url = buildWhatsappUrl(vendor.whatsapp || vendor.phone, vendor.business_name);
    if (!url) return;
    Linking.openURL(url).catch(() =>
      Alert.alert('WhatsApp Not Available', 'Could not open WhatsApp on this device.'),
    );
  };

  const handleSubmitInquiry = async () => {
    if (!vendor) return;
    const cleanName = customerName.trim();
    const cleanPhone = customerPhone.trim();
    const cleanEmail = customerEmail.trim();

    if (cleanName.length < 2) {
      Alert.alert('Name Required', 'Please enter your full name.');
      return;
    }
    if (cleanPhone.replace(/\D/g, '').length < 6) {
      Alert.alert('Phone Required', 'Please enter a valid phone / WhatsApp number.');
      return;
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      Alert.alert('Invalid Email', 'Please enter a valid email address or leave it blank.');
      return;
    }

    setSubmitting(true);
    const res = await submitVendorInquiry({
      vendorId: vendor.id,
      customerName: cleanName,
      customerPhone: cleanPhone,
      customerEmail: cleanEmail || undefined,
      eventDate: eventDate.trim() || undefined,
      eventCity: eventCity.trim() || undefined,
      eventType: eventType.trim() || undefined,
      budget: budget.trim() || undefined,
      message: message.trim() || undefined,
    });
    setSubmitting(false);

    if (!res.success) {
      Alert.alert('Could Not Send Inquiry', res.error || 'Please try again.');
      return;
    }
    setInquirySent(true);
    setMessage('');
  };

  const images = (vendor?.images ?? [])
    .map((img) => ({
      ...img,
      resolvedUrl: resolveVendorImageUrl(img.public_url, img.storage_path),
    }))
    .filter((img) => Boolean(img.resolvedUrl));
  const currentHeroUrl =
    images.length > 0
      ? images[Math.min(activePhotoIdx, images.length - 1)]?.resolvedUrl || null
      : resolveVendorImageUrl(vendor?.cover_image_url, vendor?.cover_image_path);
  const catMeta = vendor ? getVendorCategoryMeta(vendor.category) : null;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={onBack}
          style={styles.backBtn}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Text style={styles.backBtnText}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {vendor?.business_name || 'Vendor Details'}
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#8B1E3F" />
          <Text style={styles.mutedText}>Loading portfolio...</Text>
        </View>
      ) : !vendor || !catMeta ? (
        <View style={styles.centerBox}>
          <Text style={styles.notFoundIcon}>🔍</Text>
          <Text style={styles.notFoundTitle}>Vendor Not Found</Text>
          <Text style={styles.mutedText}>
            {errorMsg || 'This listing may be pending review or is no longer available.'}
          </Text>
          {onBack && (
            <TouchableOpacity style={styles.primaryBtn} onPress={onBack}>
              <Text style={styles.primaryBtnText}>Back to Wedding Services</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: Math.max(insets.bottom + 32, 44) },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Hero Gallery */}
            <View style={styles.galleryCard}>
              <TouchableOpacity
                activeOpacity={currentHeroUrl ? 0.92 : 1}
                onPress={() => currentHeroUrl && setFullscreenVisible(true)}
                style={styles.heroImageWrap}
              >
                {currentHeroUrl ? (
                  <Image
                    source={{ uri: currentHeroUrl }}
                    style={styles.heroImage}
                    contentFit="cover"
                    transition={200}
                  />
                ) : (
                  <View style={styles.heroPlaceholder}>
                    <Text style={styles.heroPlaceholderIcon}>{catMeta.icon}</Text>
                    <Text style={styles.heroPlaceholderLabel}>{catMeta.singularLabel}</Text>
                  </View>
                )}
                {currentHeroUrl && (
                  <View style={styles.zoomHint}>
                    <Text style={styles.zoomHintText}>Tap to zoom</Text>
                  </View>
                )}
              </TouchableOpacity>

              {images.length > 1 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.thumbRow}
                >
                  {images.map((img, i) => (
                    <TouchableOpacity
                      key={img.id}
                      onPress={() => setActivePhotoIdx(i)}
                      style={[
                        styles.thumbWrap,
                        i === activePhotoIdx && styles.thumbWrapActive,
                      ]}
                      activeOpacity={0.85}
                    >
                      <Image
                        source={{ uri: img.resolvedUrl || '' }}
                        style={styles.thumbImg}
                        contentFit="cover"
                      />
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}
            </View>

            {/* Quick Summary Card */}
            <View style={styles.sectionCard}>
              <View style={styles.badgeRow}>
                <View style={styles.catBadge}>
                  <Text style={styles.catBadgeText}>
                    {catMeta.icon} {catMeta.singularLabel}
                  </Text>
                </View>
                {vendor.is_verified && (
                  <View style={styles.verifiedBadge}>
                    <Text style={styles.verifiedBadgeText}>✓ Verified</Text>
                  </View>
                )}
                {vendor.is_featured && (
                  <View style={styles.featuredBadge}>
                    <Text style={styles.featuredBadgeText}>★ Featured</Text>
                  </View>
                )}
              </View>

              <Text style={styles.businessName}>{vendor.business_name}</Text>
              <Text style={styles.ownerText}>
                Managed by <Text style={styles.boldText}>{vendor.owner_name}</Text>
                {vendor.experience_years != null && vendor.experience_years > 0
                  ? ` • ${vendor.experience_years}+ yrs experience`
                  : ''}
              </Text>

              <View style={styles.infoRow}>
                <Text style={styles.infoText}>
                  📍 Based in <Text style={styles.boldText}>{vendor.city}</Text>
                </Text>
              </View>
              {vendor.travels_outstation && (
                <View style={styles.outstationPill}>
                  <Text style={styles.outstationText}>✈ Travels for Outstation Weddings</Text>
                </View>
              )}
              {vendor.service_cities.length > 0 && (
                <Text style={styles.alsoServes}>
                  <Text style={styles.boldText}>Also serves:</Text>{' '}
                  {vendor.service_cities.join(', ')}
                </Text>
              )}

              <View style={styles.priceBox}>
                <Text style={styles.priceBoxLabel}>Starting Package</Text>
                <Text style={styles.priceBoxValue}>{formatInrPrice(vendor.starting_price)}</Text>
              </View>

              {/* Call & WhatsApp Buttons */}
              <View style={styles.actionRow}>
                {vendor.phone ? (
                  <TouchableOpacity
                    style={styles.callBtn}
                    onPress={handleCall}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.callBtnText}>📞 Call Now</Text>
                  </TouchableOpacity>
                ) : null}
                {(vendor.whatsapp || vendor.phone) ? (
                  <TouchableOpacity
                    style={styles.whatsappBtn}
                    onPress={handleWhatsapp}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.whatsappBtnText}>💬 WhatsApp</Text>
                  </TouchableOpacity>
                ) : null}
              </View>

              {vendor.about ? (
                <View style={styles.aboutBlock}>
                  <Text style={styles.sectionTitle}>About</Text>
                  <Text style={styles.aboutText}>{vendor.about}</Text>
                </View>
              ) : null}

              {(vendor.instagram_url || vendor.youtube_url || vendor.website_url) && (
                <View style={styles.socialRow}>
                  {vendor.instagram_url ? (
                    <TouchableOpacity
                      style={styles.socialBtn}
                      onPress={() => openExternal(vendor.instagram_url, true)}
                    >
                      <Text style={styles.socialBtnText}>📸 Instagram</Text>
                    </TouchableOpacity>
                  ) : null}
                  {vendor.youtube_url ? (
                    <TouchableOpacity
                      style={styles.socialBtn}
                      onPress={() => openExternal(vendor.youtube_url)}
                    >
                      <Text style={styles.socialBtnText}>▶️ YouTube</Text>
                    </TouchableOpacity>
                  ) : null}
                  {vendor.website_url ? (
                    <TouchableOpacity
                      style={styles.socialBtn}
                      onPress={() => openExternal(vendor.website_url)}
                    >
                      <Text style={styles.socialBtnText}>🌐 Website</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              )}
            </View>

            {/* Services & Specialties */}
            {(vendor.specialties.length > 0 ||
              vendor.details?.delivery_timeline ||
              vendor.details?.team_size ||
              vendor.details?.brands_used ||
              vendor.category === 'makeup_artist') && (
              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>Services & Specialties</Text>
                {vendor.specialties.length > 0 && (
                  <View style={styles.specWrap}>
                    {vendor.specialties.map((spec) => (
                      <View key={spec} style={styles.specChip}>
                        <Text style={styles.specChipText}>✓ {spec}</Text>
                      </View>
                    ))}
                  </View>
                )}

                <View style={styles.detailGrid}>
                  {vendor.details?.delivery_timeline ? (
                    <View style={styles.detailBox}>
                      <Text style={styles.detailLabel}>Delivery Timeline</Text>
                      <Text style={styles.detailValue}>{vendor.details.delivery_timeline}</Text>
                    </View>
                  ) : null}
                  {vendor.details?.team_size ? (
                    <View style={styles.detailBox}>
                      <Text style={styles.detailLabel}>Team Size</Text>
                      <Text style={styles.detailValue}>{vendor.details.team_size}</Text>
                    </View>
                  ) : null}
                  {vendor.details?.brands_used ? (
                    <View style={styles.detailBox}>
                      <Text style={styles.detailLabel}>Makeup Products & Brands</Text>
                      <Text style={styles.detailValue}>{vendor.details.brands_used}</Text>
                    </View>
                  ) : null}
                  {vendor.category === 'makeup_artist' && (
                    <>
                      <View style={styles.detailBox}>
                        <Text style={styles.detailLabel}>Venue Travel</Text>
                        <Text style={styles.detailValue}>
                          {vendor.details?.travels_to_venue !== false
                            ? 'Travels to wedding venue'
                            : 'Studio service only'}
                        </Text>
                      </View>
                      <View style={styles.detailBox}>
                        <Text style={styles.detailLabel}>Makeup Trial</Text>
                        <Text style={styles.detailValue}>
                          {vendor.details?.paid_trial ? 'Paid trial available' : 'On request'}
                        </Text>
                      </View>
                    </>
                  )}
                </View>
              </View>
            )}

            {/* Packages */}
            {vendor.packages.length > 0 && (
              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>Packages & Pricing</Text>
                <View style={styles.packagesList}>
                  {vendor.packages.map((pkg, idx) => (
                    <View key={`${pkg.title}-${idx}`} style={styles.packageCard}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.packageTitle}>{pkg.title}</Text>
                        {pkg.duration ? (
                          <Text style={styles.packageDuration}>{pkg.duration}</Text>
                        ) : null}
                        {pkg.description ? (
                          <Text style={styles.packageDesc}>{pkg.description}</Text>
                        ) : null}
                      </View>
                      <Text style={styles.packagePrice}>{formatInrPrice(pkg.price)}</Text>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {/* Inquiry Form */}
            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>Check Availability & Get Quote</Text>

              {inquirySent ? (
                <View style={styles.successBox}>
                  <Text style={styles.successIcon}>✅</Text>
                  <Text style={styles.successTitle}>Inquiry Sent!</Text>
                  <Text style={styles.successSubtitle}>
                    {vendor.business_name} and the ManaPelli team have been notified and will get back to you soon.
                  </Text>
                  <TouchableOpacity
                    style={styles.outlineBtn}
                    onPress={() => setInquirySent(false)}
                  >
                    <Text style={styles.outlineBtnText}>Send Another Inquiry</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={styles.form}>
                  <Text style={styles.fieldLabel}>Your Name *</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Full name"
                    placeholderTextColor="#998E90"
                    value={customerName}
                    onChangeText={setCustomerName}
                    autoComplete="name"
                  />

                  <Text style={styles.fieldLabel}>Phone / WhatsApp *</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="10-digit mobile number"
                    placeholderTextColor="#998E90"
                    value={customerPhone}
                    onChangeText={setCustomerPhone}
                    keyboardType="phone-pad"
                  />

                  <Text style={styles.fieldLabel}>Email (optional)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="you@example.com"
                    placeholderTextColor="#998E90"
                    value={customerEmail}
                    onChangeText={setCustomerEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />

                  <View style={styles.twoCol}>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Text style={styles.fieldLabel}>Event Date</Text>
                        {eventDate ? (
                          <TouchableOpacity onPress={() => setEventDate('')} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                            <Text style={{ fontSize: 11, fontWeight: '700', color: '#8B1E3F', marginTop: 6 }}>Clear</Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>
                      <TouchableOpacity
                        style={styles.input}
                        onPress={() => setShowDatePicker(true)}
                        activeOpacity={0.8}
                      >
                        <Text style={eventDate ? styles.inputValueText : styles.placeholderText}>
                          {eventDate || 'Select date'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.fieldLabel}>Event City</Text>
                      <TextInput
                        style={styles.input}
                        placeholder="City"
                        placeholderTextColor="#998E90"
                        value={eventCity}
                        onChangeText={setEventCity}
                      />
                    </View>
                  </View>

                  {showDatePicker && (
                    <View style={styles.datePickerWrap}>
                      <DateTimePicker
                        value={selectedDateObj}
                        mode="date"
                        display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                        minimumDate={new Date()}
                        onChange={(event, date) => {
                          if (Platform.OS === 'android') {
                            setShowDatePicker(false);
                          }
                          if (event.type === 'set' && date) {
                            setSelectedDateObj(date);
                            setEventDate(formatIsoDate(date));
                          }
                        }}
                      />
                      {Platform.OS === 'ios' && (
                        <TouchableOpacity
                          style={styles.dateDoneBtn}
                          onPress={() => {
                            if (!eventDate) setEventDate(formatIsoDate(selectedDateObj));
                            setShowDatePicker(false);
                          }}
                        >
                          <Text style={styles.dateDoneBtnText}>Done</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  )}

                  <View style={styles.twoCol}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.fieldLabel}>Event Type</Text>
                      <TextInput
                        style={styles.input}
                        placeholder="Wedding / Reception"
                        placeholderTextColor="#998E90"
                        value={eventType}
                        onChangeText={setEventType}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.fieldLabel}>Approx. Budget</Text>
                      <TextInput
                        style={styles.input}
                        placeholder="e.g. ₹50,000"
                        placeholderTextColor="#998E90"
                        value={budget}
                        onChangeText={setBudget}
                      />
                    </View>
                  </View>

                  <Text style={styles.fieldLabel}>Message / Requirements</Text>
                  <TextInput
                    style={[styles.input, styles.textArea]}
                    placeholder="Share venue, number of events/looks, or any questions..."
                    placeholderTextColor="#998E90"
                    value={message}
                    onChangeText={setMessage}
                    multiline
                    numberOfLines={4}
                    textAlignVertical="top"
                  />

                  <TouchableOpacity
                    style={[styles.primaryBtn, submitting && styles.btnDisabled]}
                    onPress={handleSubmitInquiry}
                    disabled={submitting}
                    activeOpacity={0.85}
                  >
                    {submitting ? (
                      <ActivityIndicator color="#FFFFFF" size="small" />
                    ) : (
                      <Text style={styles.primaryBtnText}>Request Quote / Callback</Text>
                    )}
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      {/* Fullscreen Image Viewer */}
      <Modal
        visible={fullscreenVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setFullscreenVisible(false)}
      >
        <View style={styles.fullscreenOverlay}>
          <SafeAreaView style={styles.fullscreenSafe}>
            <TouchableOpacity
              style={styles.fullscreenClose}
              onPress={() => setFullscreenVisible(false)}
            >
              <Text style={styles.fullscreenCloseText}>✕ Close</Text>
            </TouchableOpacity>
            {currentHeroUrl && (
              <Image
                source={{ uri: currentHeroUrl }}
                style={styles.fullscreenImage}
                contentFit="contain"
              />
            )}
          </SafeAreaView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FAF7F2',
  },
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
  backBtn: {
    paddingVertical: 4,
    paddingRight: 8,
    minWidth: 64,
  },
  backBtnText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#8B1E3F',
  },
  headerTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    color: '#2D1A1E',
    textAlign: 'center',
  },
  headerSpacer: {
    minWidth: 64,
  },
  centerBox: {
    flex: 1,
    padding: 28,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  notFoundIcon: {
    fontSize: 40,
  },
  notFoundTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#2D1A1E',
  },
  mutedText: {
    fontSize: 14,
    color: '#6F6164',
    textAlign: 'center',
    lineHeight: 20,
  },
  scrollContent: {
    padding: 16,
    gap: 14,
  },
  galleryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#EFEAE2',
  },
  heroImageWrap: {
    width: '100%',
    height: 240,
    backgroundColor: '#F3ECE4',
    position: 'relative',
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  heroPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFF5F6',
    gap: 6,
  },
  heroPlaceholderIcon: {
    fontSize: 48,
  },
  heroPlaceholderLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#8B1E3F',
  },
  zoomHint: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  zoomHintText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  thumbRow: {
    padding: 10,
    gap: 8,
    backgroundColor: '#FFFFFF',
  },
  thumbWrap: {
    width: 68,
    height: 54,
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
    opacity: 0.72,
  },
  thumbWrapActive: {
    borderColor: '#8B1E3F',
    opacity: 1,
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#EFEAE2',
    gap: 10,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  catBadge: {
    backgroundColor: '#FFF0F3',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  catBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#8B1E3F',
  },
  verifiedBadge: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  verifiedBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#047857',
  },
  featuredBadge: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  featuredBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#B45309',
  },
  businessName: {
    fontSize: 24,
    fontWeight: '800',
    color: '#2D1A1E',
  },
  ownerText: {
    fontSize: 13,
    color: '#6F6164',
  },
  boldText: {
    fontWeight: '700',
    color: '#2D1A1E',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  infoText: {
    fontSize: 13,
    color: '#5E4F52',
  },
  outstationPill: {
    alignSelf: 'flex-start',
    backgroundColor: '#FAF7F2',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: '#E5DDD3',
  },
  outstationText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#2D1A1E',
  },
  alsoServes: {
    fontSize: 12,
    color: '#6F6164',
    lineHeight: 18,
  },
  priceBox: {
    backgroundColor: '#FFF5F6',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#F3D5DC',
    marginTop: 4,
  },
  priceBoxLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#6F6164',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  priceBoxValue: {
    fontSize: 22,
    fontWeight: '800',
    color: '#8B1E3F',
    marginTop: 2,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  callBtn: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#8B1E3F',
    paddingVertical: 12,
    alignItems: 'center',
  },
  callBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#8B1E3F',
  },
  whatsappBtn: {
    flex: 1,
    borderRadius: 10,
    backgroundColor: '#16A34A',
    paddingVertical: 12,
    alignItems: 'center',
  },
  whatsappBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  aboutBlock: {
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F3ECE4',
    gap: 6,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#2D1A1E',
  },
  aboutText: {
    fontSize: 14,
    color: '#5E4F52',
    lineHeight: 21,
  },
  socialRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  socialBtn: {
    borderWidth: 1,
    borderColor: '#E5DDD3',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#FAF7F2',
  },
  socialBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#2D1A1E',
  },
  specWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  specChip: {
    backgroundColor: '#FFF0F3',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  specChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#8B1E3F',
  },
  detailGrid: {
    gap: 8,
    marginTop: 4,
  },
  detailBox: {
    backgroundColor: '#FAF7F2',
    borderRadius: 10,
    padding: 12,
  },
  detailLabel: {
    fontSize: 11,
    color: '#6F6164',
    fontWeight: '600',
  },
  detailValue: {
    fontSize: 14,
    color: '#2D1A1E',
    fontWeight: '700',
    marginTop: 2,
  },
  packagesList: {
    gap: 10,
  },
  packageCard: {
    backgroundColor: '#FAF7F2',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#EFEAE2',
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  packageTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#2D1A1E',
  },
  packageDuration: {
    fontSize: 12,
    color: '#6F6164',
    marginTop: 2,
  },
  packageDesc: {
    fontSize: 13,
    color: '#5E4F52',
    marginTop: 4,
    lineHeight: 19,
  },
  packagePrice: {
    fontSize: 15,
    fontWeight: '800',
    color: '#8B1E3F',
  },
  form: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#5E4F52',
    marginTop: 6,
  },
  input: {
    backgroundColor: '#FAF7F2',
    borderWidth: 1,
    borderColor: '#E5DDD3',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    color: '#2D1A1E',
    justifyContent: 'center',
  },
  inputValueText: {
    fontSize: 14,
    color: '#2D1A1E',
  },
  placeholderText: {
    fontSize: 14,
    color: '#998E90',
  },
  textArea: {
    minHeight: 92,
    paddingTop: 10,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
  datePickerWrap: {
    backgroundColor: '#FAF7F2',
    borderRadius: 12,
    padding: 8,
    marginTop: 4,
    borderWidth: 1,
    borderColor: '#E5DDD3',
  },
  dateDoneBtn: {
    alignSelf: 'flex-end',
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: '#8B1E3F',
    borderRadius: 8,
    marginTop: 4,
  },
  dateDoneBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  primaryBtn: {
    marginTop: 12,
    backgroundColor: '#8B1E3F',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  btnDisabled: {
    opacity: 0.7,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  outlineBtn: {
    marginTop: 8,
    borderWidth: 1.5,
    borderColor: '#047857',
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  outlineBtnText: {
    color: '#047857',
    fontSize: 13,
    fontWeight: '700',
  },
  successBox: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 14,
    padding: 18,
    alignItems: 'center',
    gap: 6,
  },
  successIcon: {
    fontSize: 30,
  },
  successTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#065F46',
  },
  successSubtitle: {
    fontSize: 13,
    color: '#047857',
    textAlign: 'center',
    lineHeight: 19,
  },
  fullscreenOverlay: {
    flex: 1,
    backgroundColor: '#000000',
  },
  fullscreenSafe: {
    flex: 1,
  },
  fullscreenClose: {
    alignSelf: 'flex-end',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  fullscreenCloseText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  fullscreenImage: {
    flex: 1,
    width: '100%',
  },
});
