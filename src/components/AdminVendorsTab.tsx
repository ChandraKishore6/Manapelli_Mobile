import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  EMPTY_VENDOR_FORM,
  VendorFormFields,
  formStateToVendorPayload,
  vendorRecordToFormState,
  type VendorFormState,
} from './VendorFormFields';
import {
  buildWhatsappUrl,
  formatInrPrice,
  getVendorCategoryMeta,
} from '../lib/vendor-constants';
import {
  createAdminVendorViaEdge,
  deleteAdminVendorViaEdge,
  listAdminVendorsViaEdge,
  toggleVendorFlagViaEdge,
  updateAdminInquiryStatusViaEdge,
  updateAdminVendorViaEdge,
  updateVendorStatusViaEdge,
  type AdminVendorRecord,
  type VendorInquiryRecord,
} from '../lib/vendor-service';

export function AdminVendorsTab({ bottomInset = 32 }: { bottomInset?: number }) {
  const [subTab, setSubTab] = useState<'vendors' | 'inquiries'>('vendors');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [vendors, setVendors] = useState<AdminVendorRecord[]>([]);
  const [inquiries, setInquiries] = useState<VendorInquiryRecord[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');

  // Create / Edit modal
  const [editorVisible, setEditorVisible] = useState(false);
  const [editingVendorId, setEditingVendorId] = useState<string | null>(null);
  const [form, setForm] = useState<VendorFormState>(EMPTY_VENDOR_FORM);
  const [saving, setSaving] = useState(false);

  // Reject reason modal
  const [rejectTarget, setRejectTarget] = useState<AdminVendorRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    const res = await listAdminVendorsViaEdge();
    if (!res.success) {
      Alert.alert('Load Failed', res.error || 'Could not load vendors.');
    } else {
      setVendors(Array.isArray(res.data?.vendors) ? res.data!.vendors! : []);
      setInquiries(Array.isArray(res.data?.inquiries) ? res.data!.inquiries! : []);
    }
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const openCreate = () => {
    setEditingVendorId(null);
    setForm(EMPTY_VENDOR_FORM);
    setEditorVisible(true);
  };

  const openEdit = (v: AdminVendorRecord) => {
    setEditingVendorId(v.id);
    setForm(vendorRecordToFormState(v));
    setEditorVisible(true);
  };

  const handleSaveEditor = async () => {
    if (form.business_name.trim().length < 2 || form.owner_name.trim().length < 2 || form.city.trim().length < 2) {
      Alert.alert('Required', 'Business name, owner name, and city are required.');
      return;
    }
    if (form.phone.replace(/\D/g, '').length < 6) {
      Alert.alert('Required', 'Enter a valid phone number.');
      return;
    }

    setSaving(true);
    const payload = formStateToVendorPayload(form);
    const res = editingVendorId
      ? await updateAdminVendorViaEdge(editingVendorId, payload)
      : await createAdminVendorViaEdge(payload);
    setSaving(false);

    if (!res.success) {
      Alert.alert('Save Failed', res.error || 'Could not save vendor.');
      return;
    }
    setEditorVisible(false);
    await loadData(true);
  };

  const handleApprove = async (v: AdminVendorRecord) => {
    const res = await updateVendorStatusViaEdge(v.id, 'approved');
    if (!res.success) {
      Alert.alert('Approve Failed', res.error || 'Could not approve vendor.');
      return;
    }
    await loadData(true);
  };

  const handleConfirmReject = async () => {
    if (!rejectTarget) return;
    const res = await updateVendorStatusViaEdge(
      rejectTarget.id,
      'rejected',
      rejectReason.trim() || 'Rejected by admin',
    );
    setRejectTarget(null);
    setRejectReason('');
    if (!res.success) {
      Alert.alert('Reject Failed', res.error || 'Could not reject vendor.');
      return;
    }
    await loadData(true);
  };

  const handleToggle = async (v: AdminVendorRecord, field: 'is_verified' | 'is_featured') => {
    const nextVal = !v[field];
    const res = await toggleVendorFlagViaEdge(v.id, field, nextVal);
    if (!res.success) {
      Alert.alert('Update Failed', res.error || 'Could not update flag.');
      return;
    }
    setVendors((prev) => prev.map((row) => (row.id === v.id ? { ...row, [field]: nextVal } : row)));
  };

  const handleDelete = (v: AdminVendorRecord) => {
    Alert.alert(
      'Delete Vendor?',
      `Delete "${v.business_name}" and all its photos & inquiries permanently?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            const res = await deleteAdminVendorViaEdge(v.id);
            if (!res.success) {
              Alert.alert('Delete Failed', res.error || 'Could not delete vendor.');
              return;
            }
            await loadData(true);
          },
        },
      ],
    );
  };

  const handleInquiryStatus = async (id: string, status: 'new' | 'contacted' | 'booked' | 'closed') => {
    const res = await updateAdminInquiryStatusViaEdge(id, status);
    if (!res.success) {
      Alert.alert('Update Failed', res.error || 'Could not update inquiry status.');
      return;
    }
    setInquiries((prev) => prev.map((i) => (i.id === id ? { ...i, status } : i)));
  };

  const vendorNameById = new Map(vendors.map((v) => [v.id, v.business_name]));

  const filteredVendors = vendors.filter((v) => {
    if (statusFilter !== 'all' && v.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        v.business_name.toLowerCase().includes(q) ||
        v.owner_name.toLowerCase().includes(q) ||
        v.city.toLowerCase().includes(q) ||
        (v.phone || '').includes(q)
      );
    }
    return true;
  });

  if (loading) {
    return (
      <View style={styles.centerBox}>
        <ActivityIndicator size="large" color="#8B1E3F" />
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <View style={styles.subTabRow}>
        <TouchableOpacity
          style={[styles.subTabBtn, subTab === 'vendors' && styles.subTabActive]}
          onPress={() => setSubTab('vendors')}
        >
          <Text style={[styles.subTabText, subTab === 'vendors' && { color: '#FFFFFF' }]}>
            Vendors ({vendors.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.subTabBtn, subTab === 'inquiries' && styles.subTabActive]}
          onPress={() => setSubTab('inquiries')}
        >
          <Text style={[styles.subTabText, subTab === 'inquiries' && { color: '#FFFFFF' }]}>
            Inquiries ({inquiries.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.addBtn} onPress={openCreate}>
          <Text style={styles.addBtnText}>+ Add</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(bottomInset, 36) }]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => loadData(true)} tintColor="#8B1E3F" />
        }
        keyboardShouldPersistTaps="handled"
      >
        {subTab === 'vendors' ? (
          <>
            <TextInput
              style={styles.searchInput}
              placeholder="Search vendors by name, owner, city, phone..."
              placeholderTextColor="#998E90"
              value={search}
              onChangeText={setSearch}
            />
            <View style={styles.filterRow}>
              {(['all', 'pending', 'approved', 'rejected'] as const).map((st) => (
                <TouchableOpacity
                  key={st}
                  style={[styles.filterChip, statusFilter === st && styles.filterChipActive]}
                  onPress={() => setStatusFilter(st)}
                >
                  <Text style={[styles.filterChipText, statusFilter === st && { color: '#FFFFFF' }]}>
                    {st.toUpperCase()}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {filteredVendors.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyText}>No vendors match your filter.</Text>
              </View>
            ) : (
              filteredVendors.map((v) => {
                const cat = getVendorCategoryMeta(v.category);
                const waUrl = buildWhatsappUrl(v.whatsapp || v.phone, v.business_name);
                return (
                  <View key={v.id} style={styles.card}>
                    <View style={styles.cardTop}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.cardTitle}>{v.business_name}</Text>
                        <Text style={styles.cardSub}>
                          {cat.icon} {cat.singularLabel} • {v.city}
                        </Text>
                        <Text style={styles.cardSub}>
                          👤 {v.owner_name} • 📞 {v.phone}
                        </Text>
                        <Text style={styles.cardSub}>
                          {formatInrPrice(v.starting_price)} • {v.inquiry_count ?? 0} leads •{' '}
                          {v.images?.length ?? 0} photos
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.statusBadge,
                          v.status === 'approved'
                            ? { backgroundColor: '#ECFDF5' }
                            : v.status === 'rejected'
                              ? { backgroundColor: '#FEF2F2' }
                              : { backgroundColor: '#FFFBEB' },
                        ]}
                      >
                        <Text style={styles.statusBadgeText}>{v.status.toUpperCase()}</Text>
                      </View>
                    </View>

                    <View style={styles.actionsWrap}>
                      {v.status !== 'approved' && (
                        <TouchableOpacity style={styles.approveBtn} onPress={() => handleApprove(v)}>
                          <Text style={styles.approveBtnText}>Approve</Text>
                        </TouchableOpacity>
                      )}
                      {v.status !== 'rejected' && (
                        <TouchableOpacity
                          style={styles.rejectBtn}
                          onPress={() => {
                            setRejectTarget(v);
                            setRejectReason('');
                          }}
                        >
                          <Text style={styles.rejectBtnText}>Reject</Text>
                        </TouchableOpacity>
                      )}
                      <TouchableOpacity
                        style={[styles.flagBtn, v.is_verified && styles.flagBtnOn]}
                        onPress={() => handleToggle(v, 'is_verified')}
                      >
                        <Text style={[styles.flagBtnText, v.is_verified && { color: '#FFFFFF' }]}>
                          {v.is_verified ? '✓ Verified' : 'Verify'}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.flagBtn, v.is_featured && styles.flagBtnFeat]}
                        onPress={() => handleToggle(v, 'is_featured')}
                      >
                        <Text style={[styles.flagBtnText, v.is_featured && { color: '#FFFFFF' }]}>
                          {v.is_featured ? '★ Featured' : 'Feature'}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.smallBtn} onPress={() => openEdit(v)}>
                        <Text style={styles.smallBtnText}>Edit</Text>
                      </TouchableOpacity>
                      {waUrl && (
                        <TouchableOpacity
                          style={styles.smallBtn}
                          onPress={() => Linking.openURL(waUrl).catch(() => {})}
                        >
                          <Text style={styles.smallBtnText}>WhatsApp</Text>
                        </TouchableOpacity>
                      )}
                      <TouchableOpacity style={styles.deleteBtn} onPress={() => handleDelete(v)}>
                        <Text style={styles.deleteBtnText}>Delete</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })
            )}
          </>
        ) : inquiries.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>No vendor inquiries yet.</Text>
          </View>
        ) : (
          inquiries.map((inq) => (
            <View key={inq.id} style={styles.card}>
              <Text style={styles.cardTitle}>
                {inq.customer_name} → {vendorNameById.get(inq.vendor_id || '') || 'Vendor'}
              </Text>
              <Text style={styles.cardSub}>📞 {inq.customer_phone}</Text>
              {(inq.event_type || inq.event_date || inq.event_city || inq.budget) && (
                <Text style={styles.cardSub}>
                  {[inq.event_type, inq.event_date, inq.event_city, inq.budget]
                    .filter(Boolean)
                    .join(' • ')}
                </Text>
              )}
              {inq.message ? <Text style={styles.inqMsg}>{inq.message}</Text> : null}
              <View style={styles.filterRow}>
                {(['new', 'contacted', 'booked', 'closed'] as const).map((st) => (
                  <TouchableOpacity
                    key={st}
                    style={[styles.filterChip, inq.status === st && styles.filterChipActive]}
                    onPress={() => handleInquiryStatus(inq.id, st)}
                  >
                    <Text style={[styles.filterChipText, inq.status === st && { color: '#FFFFFF' }]}>
                      {st.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          ))
        )}
      </ScrollView>

      {/* Create / Edit Vendor Modal */}
      <Modal visible={editorVisible} animationType="slide" onRequestClose={() => setEditorVisible(false)}>
        <KeyboardAvoidingView
          style={{ flex: 1, backgroundColor: '#FAF7F2' }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modalHeader}>
            <TouchableOpacity onPress={() => setEditorVisible(false)}>
              <Text style={styles.modalCancel}>Cancel</Text>
            </TouchableOpacity>
            <Text style={styles.modalTitle}>
              {editingVendorId ? 'Edit Vendor' : 'Add Vendor'}
            </Text>
            <TouchableOpacity onPress={handleSaveEditor} disabled={saving}>
              <Text style={[styles.modalSave, saving && { opacity: 0.5 }]}>
                {saving ? 'Saving...' : 'Save'}
              </Text>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
            <VendorFormFields
              value={form}
              onChange={setForm}
              showCategoryPicker
              showEmailInput
              uploadAuth={{ mode: 'admin' }}
            />
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      {/* Reject Reason Modal */}
      <Modal visible={Boolean(rejectTarget)} transparent animationType="fade" onRequestClose={() => setRejectTarget(null)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.rejectOverlay}
        >
          <View style={styles.rejectCard}>
            <Text style={styles.cardTitle}>Reject "{rejectTarget?.business_name}"</Text>
            <TextInput
              style={styles.searchInput}
              placeholder="Reason for rejection (optional)"
              placeholderTextColor="#998E90"
              value={rejectReason}
              onChangeText={setRejectReason}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity
                style={[styles.smallBtn, { flex: 1, alignItems: 'center', paddingVertical: 10 }]}
                onPress={() => setRejectTarget(null)}
              >
                <Text style={styles.smallBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.deleteBtn, { flex: 1, alignItems: 'center', paddingVertical: 10 }]}
                onPress={handleConfirmReject}
              >
                <Text style={styles.deleteBtnText}>Reject Vendor</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  subTabRow: {
    flexDirection: 'row',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EFEAE2',
  },
  subTabBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#FAF7F2',
    borderWidth: 1,
    borderColor: '#E5DDD3',
    alignItems: 'center',
  },
  subTabActive: { backgroundColor: '#8B1E3F', borderColor: '#8B1E3F' },
  subTabText: { fontSize: 12, fontWeight: '700', color: '#5E4F52' },
  addBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#2D1A1E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  scrollContent: { padding: 14, gap: 10 },
  searchInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5DDD3',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#2D1A1E',
  },
  filterRow: { flexDirection: 'row', gap: 6 },
  filterChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5DDD3',
    alignItems: 'center',
  },
  filterChipActive: { backgroundColor: '#2D1A1E', borderColor: '#2D1A1E' },
  filterChipText: { fontSize: 10, fontWeight: '700', color: '#5E4F52' },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 24,
    alignItems: 'center',
  },
  emptyText: { fontSize: 13, color: '#6F6164' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#EFEAE2',
    gap: 8,
  },
  cardTop: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  cardTitle: { fontSize: 15, fontWeight: '700', color: '#2D1A1E' },
  cardSub: { fontSize: 12, color: '#6F6164', marginTop: 2 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  statusBadgeText: { fontSize: 10, fontWeight: '800', color: '#2D1A1E' },
  actionsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  approveBtn: { backgroundColor: '#16A34A', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  approveBtnText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  rejectBtn: { backgroundColor: '#DC2626', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  rejectBtnText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  flagBtn: { backgroundColor: '#FAF7F2', borderWidth: 1, borderColor: '#E5DDD3', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  flagBtnOn: { backgroundColor: '#047857', borderColor: '#047857' },
  flagBtnFeat: { backgroundColor: '#D97706', borderColor: '#D97706' },
  flagBtnText: { fontSize: 11, fontWeight: '700', color: '#5E4F52' },
  smallBtn: { backgroundColor: '#FAF7F2', borderWidth: 1, borderColor: '#E5DDD3', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  smallBtnText: { fontSize: 11, fontWeight: '700', color: '#2D1A1E' },
  deleteBtn: { backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FECACA', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  deleteBtnText: { fontSize: 11, fontWeight: '700', color: '#DC2626' },
  inqMsg: { fontSize: 13, color: '#2D1A1E', backgroundColor: '#FAF7F2', padding: 8, borderRadius: 8 },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'ios' ? 54 : 16,
    paddingBottom: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EFEAE2',
  },
  modalCancel: { fontSize: 15, fontWeight: '600', color: '#6F6164' },
  modalTitle: { fontSize: 17, fontWeight: '700', color: '#2D1A1E' },
  modalSave: { fontSize: 15, fontWeight: '700', color: '#8B1E3F' },
  rejectOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  rejectCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    gap: 10,
  },
});
