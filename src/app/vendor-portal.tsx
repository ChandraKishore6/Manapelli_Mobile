import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  EMPTY_VENDOR_FORM,
  VendorFormFields,
  formStateToVendorPayload,
  vendorRecordToFormState,
  type VendorFormState,
} from '../components/VendorFormFields';
import { buildWhatsappUrl, getVendorCategoryMeta, type VendorRecord } from '../lib/vendor-constants';
import {
  clearVendorToken,
  getVendorSessionProfile,
  logoutVendor,
  updateMyVendorInquiryStatus,
  updateMyVendorProfile,
  type VendorInquiryRecord,
} from '../lib/vendor-service';

interface VendorPortalScreenProps {
  token?: string;
  onSignedOut?: () => void;
}

const INQUIRY_STATUSES: Array<{ key: 'new' | 'contacted' | 'booked' | 'closed'; label: string }> = [
  { key: 'new', label: 'New' },
  { key: 'contacted', label: 'Contacted' },
  { key: 'booked', label: 'Booked' },
  { key: 'closed', label: 'Closed' },
];

export default function VendorPortalScreen({ token = '', onSignedOut }: VendorPortalScreenProps) {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<'leads' | 'edit'>('leads');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [vendor, setVendor] = useState<(VendorRecord & { rejection_reason?: string | null }) | null>(null);
  const [inquiries, setInquiries] = useState<VendorInquiryRecord[]>([]);
  const [form, setForm] = useState<VendorFormState>(EMPTY_VENDOR_FORM);

  const loadPortal = useCallback(
    async (isRefresh = false) => {
      if (!token) {
        setLoading(false);
        onSignedOut?.();
        return;
      }
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setLoadError(null);
      const res = await getVendorSessionProfile(token);
      if (!res.success || !res.data?.vendor) {
        setLoading(false);
        setRefreshing(false);
        if (res.status === 401) {
          await clearVendorToken();
          Alert.alert('Session Expired', res.error || 'Please sign in again.');
          onSignedOut?.();
          return;
        }
        setLoadError(res.error || 'Could not load vendor portal. Please check your connection and try again.');
        return;
      }
      setVendor(res.data.vendor);
      setInquiries(Array.isArray(res.data.inquiries) ? res.data.inquiries : []);
      setForm(vendorRecordToFormState(res.data.vendor));
      setLoading(false);
      setRefreshing(false);
    },
    [token, onSignedOut],
  );

  useEffect(() => {
    loadPortal(false);
  }, [loadPortal]);

  const handleSave = async () => {
    if (uploadingPhotos) {
      Alert.alert('Upload in Progress', 'Please wait for portfolio photos to finish uploading.');
      return;
    }
    if (form.business_name.trim().length < 2 || form.owner_name.trim().length < 2 || form.city.trim().length < 2) {
      Alert.alert('Required Fields', 'Business name, owner name, and primary city are required.');
      return;
    }
    if (form.phone.replace(/\D/g, '').length < 6) {
      Alert.alert('Invalid Phone', 'Please enter a valid contact phone number.');
      return;
    }

    setSaving(true);
    const res = await updateMyVendorProfile(token, formStateToVendorPayload(form));
    setSaving(false);
    if (!res.success) {
      if (res.status === 401) {
        await clearVendorToken();
        Alert.alert('Session Expired', res.error || 'Please sign in again.');
        onSignedOut?.();
        return;
      }
      Alert.alert('Save Failed', res.error || 'Could not save listing changes.');
      return;
    }
    Alert.alert('Saved ✓', 'Your vendor listing has been updated.');
    await loadPortal(true);
  };

  const handleInquiryStatus = async (
    inquiryId: string,
    status: 'new' | 'contacted' | 'booked' | 'closed',
  ) => {
    const res = await updateMyVendorInquiryStatus(token, inquiryId, status);
    if (!res.success) {
      if (res.status === 401) {
        await clearVendorToken();
        Alert.alert('Session Expired', res.error || 'Please sign in again.');
        onSignedOut?.();
        return;
      }
      Alert.alert('Update Failed', res.error || 'Could not update status.');
      return;
    }
    setInquiries((prev) => prev.map((inq) => (inq.id === inquiryId ? { ...inq, status } : inq)));
  };

  const handleSignOut = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out of the Vendor Portal?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          await logoutVendor(token).catch(() => {});
          await clearVendorToken().catch(() => {});
          onSignedOut?.();
        },
      },
    ]);
  };

  const catMeta = vendor ? getVendorCategoryMeta(vendor.category) : null;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.logoText} numberOfLines={1}>
            {vendor?.business_name || 'Vendor Portal'}
          </Text>
          <Text style={styles.subText}>
            {catMeta ? `${catMeta.icon} ${catMeta.singularLabel}` : 'Wedding Services'}
          </Text>
        </View>
        <TouchableOpacity style={styles.signOutBtn} onPress={handleSignOut}>
          <Text style={styles.signOutText}>Sign Out</Text>
        </TouchableOpacity>
      </View>

      {vendor && (
        <View
          style={[
            styles.statusBanner,
            vendor.status === 'approved'
              ? styles.statusApproved
              : vendor.status === 'rejected'
                ? styles.statusRejected
                : styles.statusPending,
          ]}
        >
          <Text style={styles.statusBannerText}>
            {vendor.status === 'approved'
              ? '✓ Live & Approved on ManaPelli'
              : vendor.status === 'rejected'
                ? `✕ Not Approved${vendor.rejection_reason ? `: ${vendor.rejection_reason}` : ''}`
                : '⏳ Pending Review — Master Admin will verify your listing shortly'}
          </Text>
        </View>
      )}

      <View style={styles.tabRow}>
        <TouchableOpacity
          style={[styles.tabBtn, tab === 'leads' && styles.tabBtnActive]}
          onPress={() => setTab('leads')}
        >
          <Text style={[styles.tabText, tab === 'leads' && styles.tabTextActive]}>
            Leads ({inquiries.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabBtn, tab === 'edit' && styles.tabBtnActive]}
          onPress={() => setTab('edit')}
        >
          <Text style={[styles.tabText, tab === 'edit' && styles.tabTextActive]}>
            Edit Listing
          </Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#8B1E3F" />
        </View>
      ) : loadError && !vendor ? (
        <View style={[styles.centerBox, { padding: 24, gap: 12 }]}>
          <Text style={{ fontSize: 15, color: '#2D1A1E', fontWeight: '700', textAlign: 'center' }}>
            {loadError}
          </Text>
          <TouchableOpacity style={[styles.primaryBtn, { paddingHorizontal: 24 }]} onPress={() => loadPortal(false)}>
            <Text style={styles.primaryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : tab === 'leads' ? (
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom + 28, 40) },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadPortal(true)}
              tintColor="#8B1E3F"
              colors={['#8B1E3F']}
            />
          }
        >
          {inquiries.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyIcon}>📬</Text>
              <Text style={styles.emptyTitle}>No inquiries yet</Text>
              <Text style={styles.emptySub}>
                Direct wedding leads from families on ManaPelli will appear here.
              </Text>
            </View>
          ) : (
            inquiries.map((inq) => {
              const waUrl = buildWhatsappUrl(inq.customer_phone, vendor?.business_name || 'ManaPelli');
              const cleanTel = (inq.customer_phone || '').replace(/[^0-9+]/g, '');
              return (
                <View key={inq.id} style={styles.leadCard}>
                  <View style={styles.leadHeader}>
                    <Text style={styles.leadName}>{inq.customer_name}</Text>
                    <Text style={styles.leadDate}>
                      {new Date(inq.created_at).toLocaleDateString()}
                    </Text>
                  </View>
                  <Text style={styles.leadMeta}>📞 {inq.customer_phone}</Text>
                  {inq.customer_email ? (
                    <Text style={styles.leadMeta}>✉️ {inq.customer_email}</Text>
                  ) : null}
                  {(inq.event_type || inq.event_date || inq.event_city || inq.budget) && (
                    <Text style={styles.leadMeta}>
                      {[inq.event_type, inq.event_date, inq.event_city, inq.budget]
                        .filter(Boolean)
                        .join(' • ')}
                    </Text>
                  )}
                  {inq.message ? <Text style={styles.leadMsg}>{inq.message}</Text> : null}

                  <View style={styles.leadActions}>
                    {cleanTel ? (
                      <TouchableOpacity
                        style={styles.callBtn}
                        onPress={() => Linking.openURL(`tel:${cleanTel}`).catch(() => {})}
                      >
                        <Text style={styles.callBtnText}>Call</Text>
                      </TouchableOpacity>
                    ) : null}
                    {waUrl ? (
                      <TouchableOpacity
                        style={styles.waBtn}
                        onPress={() => Linking.openURL(waUrl).catch(() => {})}
                      >
                        <Text style={styles.waBtnText}>WhatsApp</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>

                  <View style={styles.statusChipsRow}>
                    {INQUIRY_STATUSES.map((st) => {
                      const active = inq.status === st.key;
                      return (
                        <TouchableOpacity
                          key={st.key}
                          style={[styles.statusChip, active && styles.statusChipActive]}
                          onPress={() => handleInquiryStatus(inq.id, st.key)}
                        >
                          <Text style={[styles.statusChipText, active && { color: '#FFFFFF' }]}>
                            {st.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>
      ) : (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: Math.max(insets.bottom + 36, 48) },
            ]}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.editCard}>
              <VendorFormFields
                value={form}
                onChange={setForm}
                showCategoryPicker={false}
                onUploadingChange={setUploadingPhotos}
                uploadAuth={{ mode: 'session', token }}
              />
              <TouchableOpacity
                style={[styles.primaryBtn, (saving || uploadingPhotos) && { opacity: 0.7 }]}
                onPress={handleSave}
                disabled={saving || uploadingPhotos}
              >
                {saving ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>
                    {uploadingPhotos ? 'Uploading Photos...' : 'Save Changes'}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      )}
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
    gap: 10,
  },
  logoText: { fontSize: 18, fontWeight: '800', color: '#8B1E3F' },
  subText: { fontSize: 12, color: '#6F6164', fontWeight: '600' },
  signOutBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#FFF0F3',
    borderWidth: 1,
    borderColor: '#F3D5DC',
  },
  signOutText: { fontSize: 12, fontWeight: '700', color: '#8B1E3F' },
  statusBanner: { paddingHorizontal: 16, paddingVertical: 10 },
  statusApproved: { backgroundColor: '#ECFDF5' },
  statusPending: { backgroundColor: '#FFFBEB' },
  statusRejected: { backgroundColor: '#FEF2F2' },
  statusBannerText: { fontSize: 12, fontWeight: '700', color: '#2D1A1E' },
  tabRow: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EFEAE2',
    paddingHorizontal: 16,
    gap: 8,
    paddingVertical: 8,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: '#FAF7F2',
    alignItems: 'center',
  },
  tabBtnActive: { backgroundColor: '#8B1E3F' },
  tabText: { fontSize: 13, fontWeight: '700', color: '#5E4F52' },
  tabTextActive: { color: '#FFFFFF' },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrollContent: { padding: 16, gap: 12 },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#DCCFC2',
  },
  emptyIcon: { fontSize: 36 },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: '#2D1A1E' },
  emptySub: { fontSize: 13, color: '#6F6164', textAlign: 'center' },
  leadCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#EFEAE2',
    gap: 6,
  },
  leadHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  leadName: { fontSize: 16, fontWeight: '700', color: '#2D1A1E' },
  leadDate: { fontSize: 11, color: '#8E8083' },
  leadMeta: { fontSize: 13, color: '#5E4F52' },
  leadMsg: {
    fontSize: 13,
    color: '#2D1A1E',
    backgroundColor: '#FAF7F2',
    padding: 10,
    borderRadius: 8,
    marginTop: 2,
  },
  leadActions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  callBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#8B1E3F',
    borderRadius: 8,
    paddingVertical: 8,
    alignItems: 'center',
  },
  callBtnText: { fontSize: 13, fontWeight: '700', color: '#8B1E3F' },
  waBtn: {
    flex: 1,
    backgroundColor: '#16A34A',
    borderRadius: 8,
    paddingVertical: 8,
    alignItems: 'center',
  },
  waBtnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  statusChipsRow: { flexDirection: 'row', gap: 6, marginTop: 6 },
  statusChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#FAF7F2',
    borderWidth: 1,
    borderColor: '#E5DDD3',
    alignItems: 'center',
  },
  statusChipActive: { backgroundColor: '#2D1A1E', borderColor: '#2D1A1E' },
  statusChipText: { fontSize: 11, fontWeight: '700', color: '#5E4F52' },
  editCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#EFEAE2',
  },
  primaryBtn: {
    marginTop: 14,
    backgroundColor: '#8B1E3F',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});
