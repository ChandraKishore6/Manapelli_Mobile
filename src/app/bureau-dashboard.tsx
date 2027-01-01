import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  FlatList,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useAuth } from '../hooks/useAuth';
import { supabase } from '../lib/supabase';
import {
  addAdminProfileImageViaEdge,
  adminUpdateProfileViaEdge,
  approveProfileViaEdge,
  deleteAdminProfileImageViaEdge,
  deleteProfileViaEdge,
  rejectProfileViaEdge,
  setAdminCoverImageViaEdge,
  updateBureauAutoApproveViaEdge,
  updateBureauSettingsViaEdge,
} from '../lib/admin-service';
import { AdminErrorBoundary } from '../components/AdminErrorBoundary';
import { CityAutocompleteInput } from '../components/CityAutocompleteInput';
import { ExtendedBiodataEditor, RichSiblingsEditor } from '../components/BiodataFormComponents';
import { resolveBureauLogoUrl, uploadImageToBucket } from '../lib/image-upload';
import {
  EMPTY_EXTENDED_BIODATA,
  extendedBiodataToDbPayload,
  extractExtendedBiodata,
  formatDisplayTime,
  formatSiblingDisplay,
  normalizeSiblings,
  type ExtendedBiodataValues,
  type SiblingItem,
} from '../lib/profile-constants';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

interface Profile {
  id: string;
  full_name: string;
  dob: string;
  gender: string;
  height?: string | null;
  email: string | null;
  phone: string | null;
  occupation: string | null;
  education?: string | null;
  college?: string | null;
  employer?: string | null;
  salary: number | null;
  salary_currency: string;
  current_place: string | null;
  native_place: string | null;
  community: string | null;
  allow_cross_bureau?: boolean | null;
  partner_preferences: string | null;
  father_name?: string | null;
  father_occupation?: string | null;
  mother_name?: string | null;
  mother_occupation?: string | null;
  siblings_count?: number | null;
  siblings?: SiblingItem[] | null;
  time_of_birth?: string | null;
  place_of_birth?: string | null;
  marital_status?: string | null;
  complexion?: string | null;
  blood_group?: string | null;
  diet?: string | null;
  languages?: string | null;
  about_me?: string | null;
  religion?: string | null;
  gotra?: string | null;
  rashi?: string | null;
  nakshatra?: string | null;
  manglik?: string | null;
  brothers?: string | null;
  sisters?: string | null;
  family_values?: string | null;
  family_status?: string | null;
  contact_person?: string | null;
  address?: string | null;
  status: 'pending' | 'approved' | 'rejected';
  rejection_reason: string | null;
  last_password: string | null;
  cover_image_path: string | null;
}

interface ProfileImage {
  id?: string;
  storage_path: string;
  is_cover: boolean;
  sort_order: number;
  signedUrl?: string;
}

interface Community {
  id: string;
  name: string;
}

const StatusBadge = ({ status }: { status: string }) => {
  const color = status === 'approved' ? '#2E7D32' : status === 'rejected' ? '#B23B3B' : '#A07020';
  const bg = status === 'approved' ? '#E8F5E9' : status === 'rejected' ? '#FDECEA' : '#FFF8E1';
  return (
    <View style={{ backgroundColor: bg, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 }}>
      <Text style={{ color, fontSize: 11, fontWeight: '700', textTransform: 'uppercase' }}>{status}</Text>
    </View>
  );
};

const InlinePhotoStrip = ({ profileId }: { profileId: string }) => {
  const [thumbUrls, setThumbUrls] = useState<string[]>([]);
  const [loadingThumbs, setLoadingThumbs] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const fetchThumbs = async () => {
      try {
        const { data, error } = await supabase.rpc('get_profile_image_urls', {
          p_profile_id: profileId,
        });
        if (cancelled || error || !data || data.length === 0) {
          setLoadingThumbs(false);
          return;
        }
        const paths = data.map((img: any) => img.storage_path);
        const { data: signedData } = await supabase.storage
          .from('profile-images')
          .createSignedUrls(paths, 3600);
        if (!cancelled && signedData) {
          setThumbUrls(signedData.filter((s: any) => s.signedUrl).map((s: any) => s.signedUrl));
        }
      } catch (err) {
        console.error(err);
      } finally {
        if (!cancelled) setLoadingThumbs(false);
      }
    };
    fetchThumbs();
    return () => { cancelled = true; };
  }, [profileId]);

  if (loadingThumbs) {
    return (
      <View style={{ flexDirection: 'row', gap: 6, marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#F5F0EA' }}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={{ width: 48, height: 48, borderRadius: 8, backgroundColor: '#F5F0EA' }} />
        ))}
      </View>
    );
  }

  if (thumbUrls.length === 0) return null;

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#F5F0EA' }}>
      {thumbUrls.map((url, idx) => (
        <Image key={idx} source={{ uri: url }} style={{ width: 48, height: 48, borderRadius: 8, marginRight: 6, borderWidth: 1, borderColor: '#EFEAE2' }} contentFit="cover" />
      ))}
      <View style={{ backgroundColor: '#FAF5EE', width: 48, height: 48, borderRadius: 8, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#EFEAE2' }}>
        <Text style={{ fontSize: 10, color: '#998E90', fontWeight: '600' }}>{thumbUrls.length} 📷</Text>
      </View>
    </ScrollView>
  );
};

export default function BureauDashboard() {
  return (
    <AdminErrorBoundary title="Bureau Dashboard Error">
      <BureauDashboardInner />
    </AdminErrorBoundary>
  );
}

const BUREAU_TAB_STORAGE_KEY = '@manapelli_bureau_tab';

function BureauDashboardInner() {
  const insets = useSafeAreaInsets();
  const { role, signOut } = useAuth();
  const bureauId = role?.bureau_id;
  const [bureauName, setBureauName] = useState('My Bureau');
  const [loading, setLoading] = useState(true);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [activeTab, setActiveTab] = useState<'pending' | 'approved' | 'rejected' | 'add_member'>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [genderFilter, setGenderFilter] = useState<'all' | 'male' | 'female'>('all');
  const [autoApproveProfiles, setAutoApproveProfiles] = useState(false);
  const [togglingAutoApprove, setTogglingAutoApprove] = useState(false);
  const [uploadingAdminPhoto, setUploadingAdminPhoto] = useState(false);

  // Profile Detail Modal
  const [selectedProfile, setSelectedProfile] = useState<Profile | null>(null);
  const [profileImages, setProfileImages] = useState<ProfileImage[]>([]);
  const [loadingImages, setLoadingImages] = useState(false);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);

  const touchStartX = useRef(0);
  const handleTouchStart = (e: any) => {
    touchStartX.current = e.nativeEvent.locationX;
  };
  const handleTouchEnd = (e: any) => {
    const touchEndX = e.nativeEvent.locationX;
    const diff = touchStartX.current - touchEndX;
    if (diff > 50) {
      if (currentImageIndex < profileImages.length - 1) {
        setCurrentImageIndex(currentImageIndex + 1);
      }
    } else if (diff < -50) {
      if (currentImageIndex > 0) {
        setCurrentImageIndex(currentImageIndex - 1);
      }
    }
  };

  // Approve/Reject modal states
  const [isApproveVisible, setIsApproveVisible] = useState(false);
  const [isRejectVisible, setIsRejectVisible] = useState(false);
  const [memberPassword, setMemberPassword] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [showMemberPassword, setShowMemberPassword] = useState(false);
  const [showNewMemPassword, setShowNewMemPassword] = useState(false);
  const [showEditPassword, setShowEditPassword] = useState(false);

  // Profile Edit States
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editFullName, setEditFullName] = useState('');
  const [editDob, setEditDob] = useState('');
  const [editGender, setEditGender] = useState('');
  const [editCommunity, setEditCommunity] = useState('');
  const [editOccupation, setEditOccupation] = useState('');
  const [editSalary, setEditSalary] = useState('');
  const [editSalaryCurrency, setEditSalaryCurrency] = useState('');
  const [editCurrentPlace, setEditCurrentPlace] = useState('');
  const [editNativePlace, setEditNativePlace] = useState('');
  const [editPartnerPref, setEditPartnerPref] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [editHeight, setEditHeight] = useState('');
  const [editFatherName, setEditFatherName] = useState('');
  const [editFatherOccupation, setEditFatherOccupation] = useState('');
  const [editMotherName, setEditMotherName] = useState('');
  const [editMotherOccupation, setEditMotherOccupation] = useState('');
  const [editSiblings, setEditSiblings] = useState<SiblingItem[]>([]);
  const [editExtended, setEditExtended] = useState<ExtendedBiodataValues>(EMPTY_EXTENDED_BIODATA);
  const [savingProfile, setSavingProfile] = useState(false);

  // Walk-in Member Creation
  const [bureauCommunities, setBureauCommunities] = useState<Community[]>([]);
  const [loadingComms, setLoadingComms] = useState(false);
  const [newMemName, setNewMemName] = useState('');
  const [newMemGender, setNewMemGender] = useState<'male' | 'female'>('male');
  const [newMemCommunityId, setNewMemCommunityId] = useState('');
  const [newMemCommunityName, setNewMemCommunityName] = useState('');
  const [newMemOcc, setNewMemOcc] = useState('');
  const [newMemHeight, setNewMemHeight] = useState('');
  const [newMemSalary, setNewMemSalary] = useState('');
  const [newMemPhone, setNewMemPhone] = useState('');
  const [newMemEmail, setNewMemEmail] = useState('');
  const [newMemPassword, setNewMemPassword] = useState('');
  const [newMemStatus, setNewMemStatus] = useState<'pending' | 'approved'>('approved');
  const [newMemCurrent, setNewMemCurrent] = useState('');
  const [newMemNative, setNewMemNative] = useState('');
  const [newMemPref, setNewMemPref] = useState('');
  const [newMemFatherName, setNewMemFatherName] = useState('');
  const [newMemFatherOcc, setNewMemFatherOcc] = useState('');
  const [newMemMotherName, setNewMemMotherName] = useState('');
  const [newMemMotherOcc, setNewMemMotherOcc] = useState('');
  const [newMemSiblings, setNewMemSiblings] = useState<SiblingItem[]>([]);
  const [newMemExtended, setNewMemExtended] = useState<ExtendedBiodataValues>(EMPTY_EXTENDED_BIODATA);
  const [creatingMember, setCreatingMember] = useState(false);
  // DOB date picker
  const [newMemDobDate, setNewMemDobDate] = useState(new Date(2000, 0, 1));
  const [showDobPicker, setShowDobPicker] = useState(false);
  // Photo upload
  const [newMemPhotos, setNewMemPhotos] = useState<string[]>([]);

  // Bureau Edit Settings
  const [isEditingBureau, setIsEditingBureau] = useState(false);
  const [bureauLocation, setBureauLocation] = useState('');
  const [bureauAbout, setBureauAbout] = useState('');
  const [bureauPhone, setBureauPhone] = useState('');
  const [bureauLogoPath, setBureauLogoPath] = useState<string | null>(null);
  const [bureauLogoUrl, setBureauLogoUrl] = useState<string | null>(null);
  const [servesAllCommunities, setServesAllCommunities] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [updatingBureau, setUpdatingBureau] = useState(false);

  // Restore last active tab on mount
  useEffect(() => {
    AsyncStorage.getItem(BUREAU_TAB_STORAGE_KEY)
      .then((saved) => {
        if (saved && ['pending', 'approved', 'rejected', 'add_member'].includes(saved)) {
          setActiveTab(saved as any);
        }
      })
      .catch(() => {});
  }, []);

  const changeActiveTab = (tab: 'pending' | 'approved' | 'rejected' | 'add_member') => {
    setActiveTab(tab);
    AsyncStorage.setItem(BUREAU_TAB_STORAGE_KEY, tab).catch(() => {});
  };

  const fetchBureauData = async () => {
    if (!bureauId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { data: bureauData } = await supabase
        .from('bureaus')
        .select('*')
        .eq('id', bureauId)
        .single();
      if (bureauData) {
        setBureauName(bureauData.name);
        setBureauLocation(bureauData.location || '');
        setBureauAbout(bureauData.about_us || '');
        setBureauPhone(bureauData.contact_phone || '');
        setBureauLogoPath(bureauData.logo_url || null);
        const resolvedLogo = await resolveBureauLogoUrl(bureauData.logo_url);
        setBureauLogoUrl(resolvedLogo);
        setServesAllCommunities(!!bureauData.serves_all_communities);
        setAutoApproveProfiles(!!bureauData.auto_approve_profiles);
      }

      const { data: profilesData, error: profilesError } = await supabase
        .from('profiles')
        .select('*')
        .eq('bureau_id', bureauId)
        .order('created_at', { ascending: false });

      if (profilesError) {
        console.error(profilesError.message);
      } else if (profilesData) {
        setProfiles(profilesData as Profile[]);
      }

      setLoadingComms(true);
      const { data: commsData } = await supabase
        .from('bureau_communities')
        .select('community_id, communities (id, name)')
        .eq('bureau_id', bureauId);

      if (commsData) {
        const comms = commsData
          .map((item: any) => item.communities)
          .filter((c) => !!c) as Community[];
        setBureauCommunities(comms);
        if (comms.length > 0) {
          setNewMemCommunityId(comms[0].id);
          setNewMemCommunityName(comms[0].name);
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
      setLoadingComms(false);
    }
  };

  useEffect(() => {
    fetchBureauData();
  }, [bureauId]);

  const loadProfileImages = async (profileId: string) => {
    setLoadingImages(true);
    setProfileImages([]);
    setCurrentImageIndex(0);
    try {
      const { data, error } = await supabase
        .from('profile_images')
        .select('id, storage_path, is_cover, sort_order')
        .eq('profile_id', profileId)
        .order('sort_order', { ascending: true });

      if (error || !data || data.length === 0) return;

      const paths = data.map((img: ProfileImage) => img.storage_path);
      const { data: signedData } = await supabase.storage
        .from('profile-images')
        .createSignedUrls(paths, 3600);

      const urlMap = new Map<string, string>();
      if (signedData) {
        signedData.forEach((item: any) => {
          if (item.signedUrl && item.path) urlMap.set(item.path, item.signedUrl);
        });
      }

      const images: ProfileImage[] = data.map((img: ProfileImage) => ({
        ...img,
        signedUrl: urlMap.get(img.storage_path) || undefined,
      }));

      setProfileImages(images);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingImages(false);
    }
  };

  const handleAdminAddPhoto = async () => {
    if (!selectedProfile || !bureauId) return;
    if (profileImages.length >= 5) {
      Alert.alert('Limit Reached', 'Maximum 5 photos allowed per profile.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.8,
    });
    if (result.canceled || !result.assets?.length) return;
    setUploadingAdminPhoto(true);
    try {
      const asset = result.assets[0];
      const { path: storagePath, error: upErr } = await uploadImageToBucket(
        'profile-images',
        `${bureauId}/${selectedProfile.id}`,
        asset.uri,
        asset.mimeType,
      );
      if (upErr || !storagePath) {
        Alert.alert('Upload Failed', upErr || 'Could not upload photo.');
        return;
      }
      const res = await addAdminProfileImageViaEdge(selectedProfile.id, storagePath);
      if (!res.success) {
        Alert.alert('Failed', res.error || 'Could not attach photo.');
        return;
      }
      await loadProfileImages(selectedProfile.id);
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to upload photo.');
    } finally {
      setUploadingAdminPhoto(false);
    }
  };

  const handleAdminSetCover = async (img: ProfileImage) => {
    if (!selectedProfile || !img.id) return;
    const res = await setAdminCoverImageViaEdge(img.id);
    if (!res.success) {
      Alert.alert('Failed', res.error || 'Could not set cover photo.');
      return;
    }
    await loadProfileImages(selectedProfile.id);
  };

  const handleAdminDeletePhoto = async (img: ProfileImage) => {
    if (!selectedProfile) return;
    Alert.alert('Delete Photo', 'Remove this photo from the candidate profile?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const res = await deleteAdminProfileImageViaEdge({
            imageId: img.id,
            profileId: selectedProfile.id,
            storagePath: img.storage_path,
          });
          if (!res.success) {
            Alert.alert('Failed', res.error || 'Could not delete photo.');
            return;
          }
          await loadProfileImages(selectedProfile.id);
        },
      },
    ]);
  };

  const handleToggleAutoApprove = async (nextValue: boolean) => {
    if (!bureauId) return;
    setTogglingAutoApprove(true);
    try {
      const res = await updateBureauAutoApproveViaEdge(bureauId, nextValue);
      if (!res.success) {
        Alert.alert('Update Failed', res.error || 'Could not update auto-approve setting.');
        return;
      }
      setAutoApproveProfiles(nextValue);
      Alert.alert(
        nextValue ? 'Auto-Approve Enabled' : 'Manual Review Enabled',
        nextValue
          ? 'New profiles under your bureau will be automatically marked as approved.'
          : 'New profiles will wait for manual review in Pending.',
      );
    } finally {
      setTogglingAutoApprove(false);
    }
  };

  const handleSelectProfile = (profile: Profile) => {
    setSelectedProfile(profile);
    setIsEditingProfile(false);
    setEditFullName(profile.full_name || '');
    setEditDob(profile.dob || '');
    setEditGender(profile.gender || 'male');
    setEditCommunity(profile.community || '');
    setEditOccupation(profile.occupation || '');
    setEditSalary(profile.salary ? String(profile.salary) : '');
    setEditSalaryCurrency(profile.salary_currency || 'INR');
    setEditCurrentPlace(profile.current_place || '');
    setEditNativePlace(profile.native_place || '');
    setEditPartnerPref(profile.partner_preferences || '');
    setEditPhone(profile.phone || '');
    setEditEmail(profile.email || '');
    setEditPassword(profile.last_password || '');
    setEditHeight(profile.height || '');
    setEditFatherName(profile.father_name || '');
    setEditFatherOccupation(profile.father_occupation || '');
    setEditMotherName(profile.mother_name || '');
    setEditMotherOccupation(profile.mother_occupation || '');
    setEditSiblings(normalizeSiblings(profile.siblings));
    setEditExtended(extractExtendedBiodata(profile));
    loadProfileImages(profile.id);
  };

  // Format local date as YYYY-MM-DD without UTC shift
  const formatLocalDate = (date: Date) => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  const handlePickMemberPhotos = async () => {
    if (newMemPhotos.length >= 5) {
      Alert.alert('Limit Reached', 'Maximum 5 photos allowed');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      quality: 0.8,
      selectionLimit: 5 - newMemPhotos.length,
    });
    if (!result.canceled && result.assets) {
      const uris = result.assets.map((a) => a.uri);
      setNewMemPhotos((prev) => [...prev, ...uris].slice(0, 5));
    }
  };

  const handleCreateMember = async () => {
    if (!newMemName || !newMemEmail || !newMemPassword) {
      Alert.alert('Error', 'Full Name, Email, and Password are required');
      return;
    }

    setCreatingMember(true);
    try {
      const profileId = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = Math.random() * 16 | 0;
        const v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
      });

      // Upload photos first with accurate MIME type
      const uploadedPaths: string[] = [];
      for (const photoUri of newMemPhotos) {
        const { path: storagePath, error: uploadError } = await uploadImageToBucket(
          'profile-images',
          profileId,
          photoUri,
        );
        if (uploadError) {
          console.error('Photo upload failed:', uploadError);
          Alert.alert('Upload Error', `Failed to upload photo: ${uploadError}`);
        } else if (storagePath) {
          uploadedPaths.push(storagePath);
        }
      }

      // Create profile + save image paths atomically via RPC
      const dobString = formatLocalDate(newMemDobDate);
      const { error } = await supabase.rpc('submit_profile_registration', {
        p_id: profileId,
        p_bureau_id: bureauId,
        p_community_id: newMemCommunityId || null,
        p_full_name: newMemName.trim(),
        p_dob: dobString,
        p_gender: newMemGender,
        p_email: newMemEmail.trim().toLowerCase(),
        p_phone: newMemPhone.trim() || null,
        p_last_password: newMemPassword,
        p_community: newMemCommunityName || null,
        p_current_place: newMemCurrent || 'Not specified',
        p_native_place: newMemNative || null,
        p_occupation: newMemOcc || null,
        p_salary: newMemSalary ? Number(newMemSalary) : null,
        p_partner_preferences: newMemPref || null,
        p_image_paths: uploadedPaths.length > 0 ? uploadedPaths : null,
        p_allow_cross_bureau: true,
      });

      // Persist extended biodata + family fields securely via Edge Function (works for pending & approved)
      if (!error) {
        const cleanSiblings = newMemSiblings.filter(
          (s) => s.name?.trim() || s.occupation?.trim() || s.gender || s.relation,
        );
        const extRes = await adminUpdateProfileViaEdge(profileId, {
          height: newMemHeight.trim() || null,
          father_name: newMemFatherName.trim() || null,
          father_occupation: newMemFatherOcc.trim() || null,
          mother_name: newMemMotherName.trim() || null,
          mother_occupation: newMemMotherOcc.trim() || null,
          siblings_count: cleanSiblings.length,
          siblings: cleanSiblings,
          ...extendedBiodataToDbPayload(newMemExtended),
        });
        if (!extRes.success) {
          console.warn('Bureau add_member extended update warning:', extRes.error);
        }
      }

      // After RPC (which defaults to pending), activate login account via Edge Function if approved
      if (!error && newMemStatus === 'approved') {
        const approveRes = await approveProfileViaEdge(profileId, newMemPassword || undefined);
        if (!approveRes.success) {
          Alert.alert(
            'Profile Created (Activation Pending)',
            approveRes.error || 'Member was saved, but activating login credentials failed.',
          );
        }
      }

      if (error) {
        Alert.alert('Failed to Add Member', error.message);
      } else {
        Alert.alert('Success', 'Member profile added successfully!');
        // Reset form
        setNewMemName('');
        setNewMemDobDate(new Date(2000, 0, 1));
        setNewMemEmail('');
        setNewMemPhone('');
        setNewMemPassword('');
        setNewMemOcc('');
        setNewMemHeight('');
        setNewMemSalary('');
        setNewMemCurrent('');
        setNewMemNative('');
        setNewMemPref('');
        setNewMemFatherName('');
        setNewMemFatherOcc('');
        setNewMemMotherName('');
        setNewMemMotherOcc('');
        setNewMemSiblings([]);
        setNewMemExtended(EMPTY_EXTENDED_BIODATA);
        setNewMemPhotos([]);
        setNewMemCommunityId(bureauCommunities[0]?.id || '');
        setNewMemCommunityName(bureauCommunities[0]?.name || '');
        changeActiveTab(newMemStatus);
        await fetchBureauData();
      }
    } catch (err) {
      console.error(err);
      Alert.alert('Error', 'An unexpected error occurred');
    } finally {
      setCreatingMember(false);
    }
  };


  const handleSaveProfile = async () => {
    if (!selectedProfile) return;
    if (editDob && !/^\d{4}-\d{2}-\d{2}$/.test(editDob.trim())) {
      Alert.alert('Invalid Date Format', 'Date of Birth must be in YYYY-MM-DD format.');
      return;
    }
    setSavingProfile(true);
    try {
      const cleanSiblings = editSiblings.filter(
        (s) => s.name?.trim() || s.occupation?.trim() || s.gender || s.relation,
      );
      const res = await adminUpdateProfileViaEdge(selectedProfile.id, {
        full_name: editFullName,
        dob: editDob,
        gender: editGender,
        community: editCommunity,
        height: editHeight.trim() || null,
        occupation: editOccupation || null,
        salary: editSalary ? Number(editSalary) : null,
        salary_currency: editSalaryCurrency,
        current_place: editCurrentPlace || null,
        native_place: editNativePlace || null,
        partner_preferences: editPartnerPref || null,
        phone: editPhone || null,
        email: editEmail || null,
        last_password: editPassword || null,
        father_name: editFatherName.trim() || null,
        father_occupation: editFatherOccupation.trim() || null,
        mother_name: editMotherName.trim() || null,
        mother_occupation: editMotherOccupation.trim() || null,
        siblings_count: cleanSiblings.length,
        siblings: cleanSiblings,
        ...extendedBiodataToDbPayload(editExtended),
      });

      if (!res.success) {
        Alert.alert('Update Failed', res.error || 'Could not update profile.');
      } else {
        Alert.alert(
          res.data?.authSyncWarning ? 'Saved with Warning' : 'Success',
          res.data?.authSyncWarning
            ? `Profile details saved, but login credentials were not synced: ${res.data.authSyncWarning}`
            : 'Profile updated & synced with login credentials.',
        );
        setIsEditingProfile(false);
        setSelectedProfile(null);
        await fetchBureauData();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleDeleteProfile = async () => {
    if (!selectedProfile) return;
    Alert.alert('Delete Profile', 'Are you sure you want to permanently delete this profile?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            setLoading(true);
            const res = await deleteProfileViaEdge(selectedProfile.id);

            if (!res.success) {
              Alert.alert('Deletion Failed', res.error || 'Could not delete profile.');
            } else {
              Alert.alert('Success', 'Profile, photos, and login account deleted successfully.');
              setSelectedProfile(null);
              await fetchBureauData();
            }
          } catch (err) {
            console.error(err);
          } finally {
            setLoading(false);
          }
        },
      },
    ]);
  };

  const handleApprove = async () => {
    if (!selectedProfile) return;

    const cleanEmail = selectedProfile.email?.trim() || '';
    const cleanPhone = selectedProfile.phone?.trim() || '';
    if (!cleanEmail && !cleanPhone) {
      Alert.alert(
        'Missing Contact Info',
        'This profile has neither an email nor a phone number. Please edit the profile to add one before approving.',
      );
      return;
    }
    if (cleanEmail) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(cleanEmail)) {
        Alert.alert('Invalid Email Format', 'The email is not valid. Please correct it before approving.');
        return;
      }
    }

    if (!memberPassword || memberPassword.trim().length < 6) {
      Alert.alert('Error', 'Password must be at least 6 characters long');
      return;
    }

    try {
      setLoading(true);
      const res = await approveProfileViaEdge(selectedProfile.id, memberPassword.trim());

      if (!res.success) {
        Alert.alert('Approval Failed', res.error || 'Could not approve member.');
      } else {
        Alert.alert('Approved ✓', `Login account activated & welcome email queued. Password: ${memberPassword.trim()}`);
        setIsApproveVisible(false);
        setSelectedProfile(null);
        setMemberPassword('');
        await fetchBureauData();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleReject = async () => {
    if (!selectedProfile) return;

    try {
      setLoading(true);
      const res = await rejectProfileViaEdge(selectedProfile.id, rejectionReason || '');

      if (!res.success) {
        Alert.alert('Rejection Failed', res.error || 'Could not reject profile.');
      } else {
        Alert.alert('Rejected', 'Matrimony profile has been rejected and member notified.');
        setIsRejectVisible(false);
        setSelectedProfile(null);
        setRejectionReason('');
        await fetchBureauData();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveBureauSettings = async () => {
    if (!bureauId) return;
    setUpdatingBureau(true);
    try {
      const res = await updateBureauSettingsViaEdge(bureauId, {
        location: bureauLocation || null,
        about_us: bureauAbout || null,
        contact_phone: bureauPhone || null,
        serves_all_communities: servesAllCommunities,
        logo_url: bureauLogoPath,
        auto_approve_profiles: autoApproveProfiles,
      });

      if (!res.success) {
        Alert.alert('Update Failed', res.error || 'Could not update bureau settings.');
      } else {
        Alert.alert('Success', 'Bureau settings updated successfully!');
        await fetchBureauData();
      }
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'An error occurred');
    } finally {
      setUpdatingBureau(false);
    }
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete Account',
      'Are you sure you want to permanently delete your admin account? This action is irreversible and you will be signed out immediately.',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Delete Account', 
          style: 'destructive', 
          onPress: async () => {
            try {
              const { error } = await supabase.rpc('delete_user_account');
              if (error) {
                Alert.alert('Error', error.message);
              } else {
                Alert.alert('Account Deleted', 'Your admin account has been deleted.');
                await signOut();
              }
            } catch (err: any) {
              Alert.alert('Error', err.message || 'An error occurred during deletion.');
            }
          }
        }
      ]
    );
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredProfiles = profiles.filter((p) => {
    if (p.status !== (activeTab === 'add_member' ? 'pending' : activeTab)) return false;
    if (genderFilter !== 'all' && p.gender !== genderFilter) return false;
    if (normalizedQuery) {
      const haystack = [p.full_name, p.email, p.phone, p.community, p.current_place, p.occupation]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(normalizedQuery)) return false;
    }
    return true;
  });

  if (!bureauId) {
    return (
      <SafeAreaView style={styles.centerContainer}>
        <Text style={{ fontSize: 17, fontWeight: '700', color: '#2D1A1E', marginBottom: 8, textAlign: 'center', paddingHorizontal: 24 }}>
          Bureau assignment not found
        </Text>
        <Text style={{ fontSize: 13, color: '#6F6164', marginBottom: 18, textAlign: 'center', paddingHorizontal: 28 }}>
          Your account is not linked to an active marriage bureau. Please contact Master Admin or sign out and try again.
        </Text>
        <TouchableOpacity
          style={{ backgroundColor: '#8B1E3F', paddingHorizontal: 24, paddingVertical: 12, borderRadius: 10 }}
          onPress={() => signOut()}
        >
          <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Sign Out</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  if (loading && profiles.length === 0) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#8B1E3F" />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      {/* Header */}
      <View style={styles.header}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {bureauLogoUrl ? (
            <Image source={{ uri: bureauLogoUrl }} style={{ width: 38, height: 38, borderRadius: 8 }} contentFit="cover" />
          ) : (
            <View style={{ width: 38, height: 38, borderRadius: 8, backgroundColor: '#8B1E3F', alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#fff', fontSize: 16, fontWeight: '700' }}>{bureauName?.[0] || 'B'}</Text>
            </View>
          )}
          <View>
            <Text style={styles.logoText}>ManaPelli</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text style={styles.bureauNameSub}>{bureauName} Admin</Text>
              {servesAllCommunities && (
                <Text style={{ fontSize: 10, color: '#8B1E3F', fontWeight: '700', backgroundColor: '#FDF2F5', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4 }}>
                  Universal
                </Text>
              )}
            </View>
          </View>
        </View>
        <TouchableOpacity style={styles.signOutBtn} onPress={signOut}>
          <Text style={styles.signOutBtnText}>Sign Out</Text>
        </TouchableOpacity>
      </View>

      {/* Tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabContainer} contentContainerStyle={styles.tabScrollContent}>
        {([
          { key: 'pending', label: `Pending (${profiles.filter((p) => p.status === 'pending').length})` },
          { key: 'approved', label: 'Approved' },
          { key: 'rejected', label: 'Rejected' },
          { key: 'add_member', label: '+ Add Member' },
          { key: 'settings', label: '⚙ Settings' },
        ] as const).map(({ key, label }) => {
          const isActive = key === 'settings' ? isEditingBureau : (activeTab === key && !isEditingBureau);
          return (
            <TouchableOpacity
              key={key}
              style={[styles.tabButton, isActive && styles.tabButtonActive]}
              onPress={() => {
                if (key === 'settings') {
                  setIsEditingBureau(true);
                } else {
                  changeActiveTab(key as any);
                  setIsEditingBureau(false);
                }
              }}
            >
              <Text style={[styles.tabButtonText, isActive && styles.tabButtonTextActive]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {isEditingBureau ? (
        <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom + 30, 60) }]}>
          <View style={styles.editCard}>
            <Text style={styles.label}>Bureau Logo</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 }}>
              {bureauLogoUrl ? (
                <Image source={{ uri: bureauLogoUrl }} style={{ width: 64, height: 64, borderRadius: 12 }} contentFit="cover" />
              ) : (
                <View style={{ width: 64, height: 64, borderRadius: 12, backgroundColor: '#FAF5EE', borderWidth: 1, borderColor: '#EFE3D3', alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontSize: 24, color: '#8B1E3F' }}>🏛️</Text>
                </View>
              )}
              <TouchableOpacity
                style={{ backgroundColor: '#8B1E3F', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8 }}
                onPress={async () => {
                  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, allowsEditing: true, aspect: [1, 1], quality: 0.8 });
                  if (!res.canceled && res.assets && res.assets.length > 0) {
                    const asset = res.assets[0];
                    setUploadingLogo(true);
                    try {
                      const { path: storagePath, error: upErr } = await uploadImageToBucket(
                        'bureau-logos',
                        'admin',
                        asset.uri,
                        asset.mimeType,
                      );
                      if (upErr || !storagePath) {
                        Alert.alert('Error', upErr || 'Failed to upload logo.');
                      } else {
                        // Persist normalized storage path securely via Edge Function
                        // (bureau_admin has no direct UPDATE RLS policy on public.bureaus)
                        const saveRes = await updateBureauSettingsViaEdge(bureauId!, { logo_url: storagePath });
                        if (!saveRes.success) {
                          Alert.alert('Error', saveRes.error || 'Failed to save logo.');
                        } else {
                          setBureauLogoPath(storagePath);
                          const signedLogo = await resolveBureauLogoUrl(storagePath);
                          setBureauLogoUrl(signedLogo || asset.uri);
                          Alert.alert('Logo Updated', 'Bureau logo saved successfully!');
                        }
                      }
                    } catch (e: any) {
                      Alert.alert('Error', e.message || 'Failed to upload logo.');
                    } finally {
                      setUploadingLogo(false);
                    }
                  }
                }}
                disabled={uploadingLogo}
              >
                {uploadingLogo ? <ActivityIndicator color="#fff" size="small" /> : <Text style={{ color: '#fff', fontSize: 13, fontWeight: '600' }}>Change Logo</Text>}
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#FAF5EE', padding: 14, borderRadius: 12, borderWidth: 1, borderColor: '#EFE3D3', marginBottom: 16 }}
              onPress={() => setServesAllCommunities(!servesAllCommunities)}
              activeOpacity={0.8}
            >
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: '#2C1B1F' }}>🌐 Serves All Communities</Text>
                <Text style={{ fontSize: 11, color: '#706064', marginTop: 2 }}>Automatically serves all existing and new communities.</Text>
              </View>
              <View style={{ width: 22, height: 22, borderRadius: 4, borderWidth: 2, borderColor: '#8B1E3F', backgroundColor: servesAllCommunities ? '#8B1E3F' : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                {servesAllCommunities && <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>✓</Text>}
              </View>
            </TouchableOpacity>

            <Text style={styles.label}>Location</Text>
            <TextInput style={styles.input} value={bureauLocation} onChangeText={setBureauLocation} placeholder="e.g. Hyderabad, TS" placeholderTextColor="#999" />

            <Text style={styles.label}>Contact Phone</Text>
            <TextInput style={styles.input} value={bureauPhone} onChangeText={setBureauPhone} placeholder="Contact phone" placeholderTextColor="#999" keyboardType="phone-pad" />

            <Text style={styles.label}>About Us</Text>
            <TextInput style={[styles.input, styles.textArea]} value={bureauAbout} onChangeText={setBureauAbout} placeholder="About our marriage bureau..." placeholderTextColor="#999" multiline numberOfLines={5} />

            <TouchableOpacity
              style={styles.saveBureauBtn}
              onPress={handleSaveBureauSettings}
              disabled={updatingBureau}
            >
              {updatingBureau ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveBureauBtnText}>Save Bureau Profile</Text>}
            </TouchableOpacity>

            <TouchableOpacity style={styles.deleteAccountBtn} onPress={handleDeleteAccount}>
              <Text style={styles.deleteAccountBtnText}>Delete Admin Account</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      ) : activeTab === 'add_member' ? (
        <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom + 30, 60) }]}>
          <View style={styles.editCard}>
            <Text style={styles.cardTitle}>Create New Member Profile</Text>

            {/* Photos */}
            <Text style={styles.label}>Profile Photos (up to 5)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
              {newMemPhotos.map((uri, idx) => (
                <View key={idx} style={{ marginRight: 8, position: 'relative' }}>
                  <Image source={{ uri }} style={{ width: 80, height: 80, borderRadius: 8 }} contentFit="cover" />
                  <TouchableOpacity
                    onPress={() => setNewMemPhotos((prev) => prev.filter((_, i) => i !== idx))}
                    style={{ position: 'absolute', top: -6, right: -6, backgroundColor: '#B23B3B', borderRadius: 10, width: 20, height: 20, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>✕</Text>
                  </TouchableOpacity>
                </View>
              ))}
              {newMemPhotos.length < 5 && (
                <TouchableOpacity
                  onPress={handlePickMemberPhotos}
                  style={{ width: 80, height: 80, borderRadius: 8, borderWidth: 1.5, borderColor: '#8B1E3F', borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' }}
                >
                  <Text style={{ fontSize: 28, color: '#8B1E3F' }}>+</Text>
                </TouchableOpacity>
              )}
            </ScrollView>

            <Text style={styles.label}>Full Name *</Text>
            <TextInput style={styles.input} value={newMemName} onChangeText={setNewMemName} placeholder="Enter full name" placeholderTextColor="#999" />

            <Text style={styles.label}>Date of Birth *</Text>
            <TouchableOpacity
              style={[styles.input, { justifyContent: 'center' }]}
              onPress={() => setShowDobPicker(true)}
            >
              <Text style={{ color: '#1a1a1a', fontSize: 15 }}>{formatLocalDate(newMemDobDate)}</Text>
            </TouchableOpacity>
            {showDobPicker && (
              <DateTimePicker
                value={newMemDobDate}
                mode="date"
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                maximumDate={new Date()}
                onChange={(_, selectedDate) => {
                  setShowDobPicker(Platform.OS === 'ios');
                  if (selectedDate) setNewMemDobDate(selectedDate);
                }}
              />
            )}
            {Platform.OS === 'ios' && showDobPicker && (
              <TouchableOpacity
                onPress={() => setShowDobPicker(false)}
                style={{ alignSelf: 'flex-end', marginBottom: 8, paddingHorizontal: 16, paddingVertical: 6, backgroundColor: '#8B1E3F', borderRadius: 8 }}
              >
                <Text style={{ color: '#fff', fontWeight: '700' }}>Done</Text>
              </TouchableOpacity>
            )}

            <Text style={styles.label}>Gender *</Text>
            <View style={styles.genderContainer}>
              {(['male', 'female'] as const).map((g) => (
                <TouchableOpacity key={g} style={[styles.genderBtn, newMemGender === g && styles.genderBtnActive]} onPress={() => setNewMemGender(g)}>
                  <Text style={[styles.genderBtnText, newMemGender === g && styles.genderBtnTextActive]}>{g === 'male' ? 'Groom' : 'Bride'}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Caste / Community *</Text>
            {loadingComms ? (
              <ActivityIndicator size="small" color="#8B1E3F" style={{ marginVertical: 10 }} />
            ) : bureauCommunities.length === 0 ? (
              <Text style={styles.errorText}>No communities assigned. Update Settings.</Text>
            ) : (
              <View style={styles.commGrid}>
                {bureauCommunities.map((c) => (
                  <TouchableOpacity
                    key={c.id}
                    style={[styles.commChip, newMemCommunityId === c.id && styles.commChipActive]}
                    onPress={() => { setNewMemCommunityId(c.id); setNewMemCommunityName(c.name); }}
                  >
                    <Text style={[styles.commChipText, newMemCommunityId === c.id && styles.commChipTextActive]}>{c.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            <CityAutocompleteInput
              label="Current Location *"
              placeholder="Search city e.g. Hyderabad..."
              value={newMemCurrent}
              onChangeText={setNewMemCurrent}
            />

            <CityAutocompleteInput
              label="Native Location"
              placeholder="Hometown..."
              value={newMemNative}
              onChangeText={setNewMemNative}
            />

            <Text style={styles.label}>Occupation</Text>
            <TextInput style={styles.input} value={newMemOcc} onChangeText={setNewMemOcc} placeholder="e.g. Doctor" placeholderTextColor="#999" />

            <Text style={styles.label}>Height</Text>
            <TextInput style={styles.input} value={newMemHeight} onChangeText={setNewMemHeight} placeholder={"e.g. 5'7\""} placeholderTextColor="#999" />

            <Text style={styles.label}>Salary</Text>
            <TextInput style={styles.input} value={newMemSalary} onChangeText={setNewMemSalary} placeholder="Income per year" placeholderTextColor="#999" keyboardType="numeric" />

            <Text style={styles.label}>Member Contact Phone</Text>
            <TextInput style={styles.input} value={newMemPhone} onChangeText={setNewMemPhone} placeholder="Phone number" placeholderTextColor="#999" keyboardType="phone-pad" />

            <Text style={styles.label}>Member Email Address *</Text>
            <TextInput style={styles.input} value={newMemEmail} onChangeText={setNewMemEmail} placeholder="Email" placeholderTextColor="#999" keyboardType="email-address" autoCapitalize="none" />

            <Text style={styles.label}>Issue Sign-in Password *</Text>
            <View style={styles.passwordInputContainer}>
              <TextInput
                style={styles.passwordInput}
                value={newMemPassword}
                onChangeText={setNewMemPassword}
                placeholder="Enter plain password"
                placeholderTextColor="#999"
                secureTextEntry={!showNewMemPassword}
                autoCapitalize="none"
              />
              <TouchableOpacity onPress={() => setShowNewMemPassword(!showNewMemPassword)} style={styles.eyeBtn}>
                <Text style={styles.eyeText}>{showNewMemPassword ? '🙈' : '👁️'}</Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.label}>Initial Profile Status</Text>
            <View style={styles.genderContainer}>
              {(['approved', 'pending'] as const).map((s) => (
                <TouchableOpacity key={s} style={[styles.genderBtn, newMemStatus === s && styles.genderBtnActive]} onPress={() => setNewMemStatus(s)}>
                  <Text style={[styles.genderBtnText, newMemStatus === s && styles.genderBtnTextActive]}>{s.toUpperCase()}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={[styles.label, { marginTop: 8 }]}>Father's Name</Text>
            <TextInput style={styles.input} value={newMemFatherName} onChangeText={setNewMemFatherName} placeholder="Father's full name" placeholderTextColor="#999" />
            <Text style={styles.label}>Father's Occupation</Text>
            <TextInput style={styles.input} value={newMemFatherOcc} onChangeText={setNewMemFatherOcc} placeholder="e.g. Business / Retired" placeholderTextColor="#999" />
            <Text style={styles.label}>Mother's Name</Text>
            <TextInput style={styles.input} value={newMemMotherName} onChangeText={setNewMemMotherName} placeholder="Mother's full name" placeholderTextColor="#999" />
            <Text style={styles.label}>Mother's Occupation</Text>
            <TextInput style={styles.input} value={newMemMotherOcc} onChangeText={setNewMemMotherOcc} placeholder="e.g. Homemaker" placeholderTextColor="#999" />

            <RichSiblingsEditor siblings={newMemSiblings} onChange={setNewMemSiblings} />

            <ExtendedBiodataEditor
              values={newMemExtended}
              onChange={(patch) => setNewMemExtended((prev) => ({ ...prev, ...patch }))}
            />

            <Text style={[styles.label, { marginTop: 10 }]}>Partner Preferences</Text>
            <TextInput style={[styles.input, styles.textArea]} value={newMemPref} onChangeText={setNewMemPref} placeholder="Preferred criteria..." placeholderTextColor="#999" multiline />

            <TouchableOpacity style={styles.saveBureauBtn} onPress={handleCreateMember} disabled={creatingMember}>
              {creatingMember ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveBureauBtnText}>Add and Register Member</Text>}
            </TouchableOpacity>
          </View>
        </ScrollView>
      ) : (
        <FlatList
          data={filteredProfiles}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.listContent, { paddingBottom: Math.max(insets.bottom + 30, 60) }]}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchBureauData} colors={['#8B1E3F']} />}
          ListHeaderComponent={
            <View style={{ marginBottom: 12 }}>
              {/* Auto-Approve Toggle Card */}
              <View style={{ backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: '#EFEAE2', marginBottom: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: '#2C1B1F' }}>
                    Auto-Approve New Profiles
                  </Text>
                  <Text style={{ fontSize: 11, color: '#706064', marginTop: 2 }}>
                    {autoApproveProfiles
                      ? 'ENABLED: New profiles go live automatically.'
                      : 'DISABLED: New profiles require manual review.'}
                  </Text>
                </View>
                <Switch
                  value={autoApproveProfiles}
                  onValueChange={handleToggleAutoApprove}
                  disabled={togglingAutoApprove}
                  trackColor={{ false: '#DFD6CE', true: '#86EFAC' }}
                  thumbColor={autoApproveProfiles ? '#15803D' : '#F4F3F4'}
                />
              </View>

              {/* Search & Gender Filter */}
              <TextInput
                style={{ height: 42, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5DCD0', borderRadius: 10, paddingHorizontal: 12, fontSize: 13, color: '#2C1B1F', marginBottom: 8 }}
                placeholder="Search by name, phone, email, city, community..."
                placeholderTextColor="#999"
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {([
                  { key: 'all', label: 'All' },
                  { key: 'male', label: 'Grooms' },
                  { key: 'female', label: 'Brides' },
                ] as const).map((g) => (
                  <TouchableOpacity
                    key={g.key}
                    onPress={() => setGenderFilter(g.key)}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 16,
                      borderWidth: 1,
                      borderColor: genderFilter === g.key ? '#8B1E3F' : '#E0D5C8',
                      backgroundColor: genderFilter === g.key ? '#8B1E3F' : '#FFFFFF',
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '600', color: genderFilter === g.key ? '#FFFFFF' : '#5E4F52' }}>
                      {g.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyText}>No profiles found in this category.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.profileItem} onPress={() => handleSelectProfile(item)} activeOpacity={0.8}>
              <View style={styles.profileRow}>
                <View style={styles.profileAvatarCircle}>
                  <Text style={styles.profileAvatarText}>{item.full_name?.charAt(0) || '?'}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.profileNameText}>
                    {item.full_name} <Text style={styles.genderBadge}>({item.gender === 'male' ? 'Groom' : 'Bride'})</Text>
                  </Text>
                  <Text style={styles.profileSubText}>
                    🌿 {item.community || 'Community'} · 📍 {item.current_place || 'Location'}
                  </Text>
                </View>
                <StatusBadge status={item.status} />
              </View>

              {item.status === 'approved' && (
                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#F5F0EA' }}>
                  <Text style={{ fontSize: 11, color: '#2E7D32', fontWeight: '600' }}>🔒 Account Active — tap to reset password</Text>
                </View>
              )}

              {item.status === 'pending' && (
                <InlinePhotoStrip profileId={item.id} />
              )}

              {item.status === 'pending' && (
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#F5F0EA' }}>
                  <TouchableOpacity
                    style={{ flex: 1, height: 38, backgroundColor: '#2E7D32', borderRadius: 10, alignItems: 'center', justifyContent: 'center' }}
                    onPress={(e) => {
                      e.stopPropagation();
                      setSelectedProfile(item);
                      setMemberPassword(item.last_password || '');
                      setIsApproveVisible(true);
                    }}
                  >
                    <Text style={{ color: '#ffffff', fontSize: 13, fontWeight: '700' }}>✓ Approve</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={{ flex: 1, height: 38, backgroundColor: '#FDECEA', borderWidth: 1, borderColor: '#F5C6C6', borderRadius: 10, alignItems: 'center', justifyContent: 'center' }}
                    onPress={(e) => {
                      e.stopPropagation();
                      setSelectedProfile(item);
                      setIsRejectVisible(true);
                    }}
                  >
                    <Text style={{ color: '#B23B3B', fontSize: 13, fontWeight: '700' }}>✕ Reject</Text>
                  </TouchableOpacity>
                </View>
              )}
            </TouchableOpacity>
          )}
        />
      )}

      {/* Profile Detail Modal */}
      {selectedProfile && !isApproveVisible && !isRejectVisible && (
        <Modal animationType="slide" transparent={true} visible={!!selectedProfile && !isApproveVisible && !isRejectVisible} onRequestClose={() => setSelectedProfile(null)}>
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>{isEditingProfile ? 'Edit Member details' : 'Member Details'}</Text>
                <TouchableOpacity onPress={() => setSelectedProfile(null)}>
                  <Text style={styles.closeBtn}>✕</Text>
                </TouchableOpacity>
              </View>

              <ScrollView style={styles.modalScroll} contentContainerStyle={{ paddingBottom: 30 }}>
                {isEditingProfile ? (
                  <View style={styles.editForm}>
                    <Text style={styles.label}>Full Name *</Text>
                    <TextInput style={styles.input} value={editFullName} onChangeText={setEditFullName} />
                    <Text style={styles.label}>Date of Birth * (YYYY-MM-DD)</Text>
                    <TextInput style={styles.input} value={editDob} onChangeText={setEditDob} />
                    <Text style={styles.label}>Gender * (male / female)</Text>
                    <TextInput style={styles.input} value={editGender} onChangeText={setEditGender} />
                    <Text style={styles.label}>Community / Caste</Text>
                    <TextInput style={styles.input} value={editCommunity} onChangeText={setEditCommunity} />
                    <Text style={styles.label}>Occupation</Text>
                    <TextInput style={styles.input} value={editOccupation} onChangeText={setEditOccupation} />
                    <Text style={styles.label}>Height</Text>
                    <TextInput style={styles.input} value={editHeight} onChangeText={setEditHeight} placeholder={"e.g. 5'7\""} placeholderTextColor="#999" />
                    <Text style={styles.label}>Salary</Text>
                    <TextInput style={styles.input} value={editSalary} onChangeText={setEditSalary} keyboardType="numeric" />
                    <CityAutocompleteInput
                      label="Current Location"
                      placeholder="Search city..."
                      value={editCurrentPlace}
                      onChangeText={setEditCurrentPlace}
                    />

                    <CityAutocompleteInput
                      label="Native Location"
                      placeholder="Search native location..."
                      value={editNativePlace}
                      onChangeText={setEditNativePlace}
                    />
                    <Text style={styles.label}>Contact Phone</Text>
                    <TextInput style={styles.input} value={editPhone} onChangeText={setEditPhone} keyboardType="phone-pad" />
                    <Text style={styles.label}>Contact Email</Text>
                    <TextInput style={styles.input} value={editEmail} onChangeText={setEditEmail} keyboardType="email-address" />
                    <Text style={styles.label}>Password Issued</Text>
                    <View style={styles.passwordInputContainer}>
                      <TextInput
                        style={styles.passwordInput}
                        value={editPassword}
                        onChangeText={setEditPassword}
                        secureTextEntry={!showEditPassword}
                        autoCapitalize="none"
                      />
                      <TouchableOpacity onPress={() => setShowEditPassword(!showEditPassword)} style={styles.eyeBtn}>
                        <Text style={styles.eyeText}>{showEditPassword ? '🙈' : '👁️'}</Text>
                      </TouchableOpacity>
                    </View>
                    <Text style={styles.label}>Father's Name</Text>
                    <TextInput style={styles.input} value={editFatherName} onChangeText={setEditFatherName} />
                    <Text style={styles.label}>Father's Occupation</Text>
                    <TextInput style={styles.input} value={editFatherOccupation} onChangeText={setEditFatherOccupation} />
                    <Text style={styles.label}>Mother's Name</Text>
                    <TextInput style={styles.input} value={editMotherName} onChangeText={setEditMotherName} />
                    <Text style={styles.label}>Mother's Occupation</Text>
                    <TextInput style={styles.input} value={editMotherOccupation} onChangeText={setEditMotherOccupation} />
                    <RichSiblingsEditor siblings={editSiblings} onChange={setEditSiblings} />
                    <ExtendedBiodataEditor
                      values={editExtended}
                      onChange={(patch) => setEditExtended((prev) => ({ ...prev, ...patch }))}
                    />
                    <Text style={[styles.label, { marginTop: 10 }]}>Partner Preferences</Text>
                    <TextInput style={[styles.input, styles.textArea]} value={editPartnerPref} onChangeText={setEditPartnerPref} multiline />
                  </View>
                ) : (
                  <View>
                    {/* Profile Photos */}
                    {loadingImages ? (
                      <View style={styles.photosLoadingContainer}>
                        <ActivityIndicator size="large" color="#8B1E3F" />
                        <Text style={styles.photosLoadingText}>Loading photos...</Text>
                      </View>
                    ) : profileImages.length > 0 ? (
                      <View style={{ position: 'relative', width: '100%', marginBottom: 20 }}>
                        <View
                          style={styles.photosContainer}
                          onTouchStart={handleTouchStart}
                          onTouchEnd={handleTouchEnd}
                        >
                          <Image
                            source={{ uri: profileImages[currentImageIndex]?.signedUrl }}
                            style={styles.mainPhoto}
                            contentFit="cover"
                          />
                        </View>

                        {/* Prev / Next Arrow Overlays */}
                        {profileImages.length > 1 && (
                          <>
                            {currentImageIndex > 0 && (
                              <TouchableOpacity
                                style={[styles.arrowOverlay, styles.leftArrow]}
                                onPress={() => setCurrentImageIndex(currentImageIndex - 1)}
                                activeOpacity={0.7}
                              >
                                <Text style={styles.arrowText}>‹</Text>
                              </TouchableOpacity>
                            )}
                            {currentImageIndex < profileImages.length - 1 && (
                              <TouchableOpacity
                                style={[styles.arrowOverlay, styles.rightArrow]}
                                onPress={() => setCurrentImageIndex(currentImageIndex + 1)}
                                activeOpacity={0.7}
                              >
                                <Text style={styles.arrowText}>›</Text>
                              </TouchableOpacity>
                            )}
                          </>
                        )}

                        {profileImages.length > 1 && (
                          <View>
                            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.thumbnailRow}>
                              {profileImages.map((img, idx) => (
                                <TouchableOpacity key={idx} onPress={() => setCurrentImageIndex(idx)} style={[styles.thumbnailWrapper, currentImageIndex === idx && styles.thumbnailWrapperActive]}>
                                  <Image source={{ uri: img.signedUrl }} style={styles.thumbnail} contentFit="cover" />
                                </TouchableOpacity>
                              ))}
                            </ScrollView>
                            <Text style={styles.photoCountText}>{currentImageIndex + 1} / {profileImages.length}</Text>
                          </View>
                        )}
                      </View>
                    ) : (
                      <View style={styles.noPhotoPlaceholder}>
                        <Text style={styles.noPhotoText}>👤</Text>
                        <Text style={styles.noPhotoSubText}>No photos uploaded</Text>
                      </View>
                    )}

                    {/* Admin Photo Management Controls */}
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
                      <TouchableOpacity
                        style={{ backgroundColor: '#8B1E3F', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 }}
                        onPress={handleAdminAddPhoto}
                        disabled={uploadingAdminPhoto || profileImages.length >= 5}
                      >
                        <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>
                          {uploadingAdminPhoto ? 'Uploading...' : `+ Add Photo (${profileImages.length}/5)`}
                        </Text>
                      </TouchableOpacity>
                      {profileImages[currentImageIndex] && !profileImages[currentImageIndex].is_cover && profileImages[currentImageIndex].id && (
                        <TouchableOpacity
                          style={{ backgroundColor: '#FEF3C7', borderWidth: 1, borderColor: '#F59E0B', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 }}
                          onPress={() => handleAdminSetCover(profileImages[currentImageIndex])}
                        >
                          <Text style={{ color: '#92400E', fontSize: 12, fontWeight: '700' }}>⭐ Set Cover</Text>
                        </TouchableOpacity>
                      )}
                      {profileImages[currentImageIndex] && (
                        <TouchableOpacity
                          style={{ backgroundColor: '#FDECEA', borderWidth: 1, borderColor: '#F5C6C6', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 }}
                          onPress={() => handleAdminDeletePhoto(profileImages[currentImageIndex])}
                        >
                          <Text style={{ color: '#B23B3B', fontSize: 12, fontWeight: '700' }}>🗑 Delete Photo</Text>
                        </TouchableOpacity>
                      )}
                    </View>

                    {/* Status badge */}
                    <View style={styles.statusRow}>
                      <Text style={styles.detailLabel}>Status</Text>
                      <StatusBadge status={selectedProfile.status} />
                    </View>

                    <View style={styles.detailRow}><Text style={styles.detailLabel}>Full Name</Text><Text style={styles.detailValue}>{selectedProfile.full_name}</Text></View>
                    <View style={styles.detailRow}><Text style={styles.detailLabel}>Gender</Text><Text style={styles.detailValue}>{selectedProfile.gender}</Text></View>
                    <View style={styles.detailRow}><Text style={styles.detailLabel}>Date of Birth</Text><Text style={styles.detailValue}>{selectedProfile.dob}</Text></View>
                    {!!selectedProfile.time_of_birth && <View style={styles.detailRow}><Text style={styles.detailLabel}>Time of Birth</Text><Text style={styles.detailValue}>{formatDisplayTime(selectedProfile.time_of_birth)}</Text></View>}
                    {!!selectedProfile.place_of_birth && <View style={styles.detailRow}><Text style={styles.detailLabel}>Place of Birth</Text><Text style={styles.detailValue}>{selectedProfile.place_of_birth}</Text></View>}
                    {!!selectedProfile.marital_status && <View style={styles.detailRow}><Text style={styles.detailLabel}>Marital Status</Text><Text style={styles.detailValue}>{selectedProfile.marital_status}</Text></View>}
                    {!!selectedProfile.height && <View style={styles.detailRow}><Text style={styles.detailLabel}>Height</Text><Text style={styles.detailValue}>{selectedProfile.height}</Text></View>}
                    {!!selectedProfile.complexion && <View style={styles.detailRow}><Text style={styles.detailLabel}>Complexion</Text><Text style={styles.detailValue}>{selectedProfile.complexion}</Text></View>}
                    {!!selectedProfile.blood_group && <View style={styles.detailRow}><Text style={styles.detailLabel}>Blood Group</Text><Text style={styles.detailValue}>{selectedProfile.blood_group}</Text></View>}
                    {!!selectedProfile.diet && <View style={styles.detailRow}><Text style={styles.detailLabel}>Diet</Text><Text style={styles.detailValue}>{selectedProfile.diet}</Text></View>}
                    {!!selectedProfile.languages && <View style={styles.detailRow}><Text style={styles.detailLabel}>Languages</Text><Text style={styles.detailValue}>{selectedProfile.languages}</Text></View>}
                    <View style={styles.detailRow}><Text style={styles.detailLabel}>Caste / Community</Text><Text style={styles.detailValue}>{selectedProfile.community || 'Not specified'}</Text></View>
                    <View style={styles.detailRow}><Text style={styles.detailLabel}>Location</Text><Text style={styles.detailValue}>{selectedProfile.current_place || 'Not specified'}</Text></View>
                    <View style={styles.detailRow}><Text style={styles.detailLabel}>Native Place</Text><Text style={styles.detailValue}>{selectedProfile.native_place || 'Not specified'}</Text></View>
                    {!!selectedProfile.education && <View style={styles.detailRow}><Text style={styles.detailLabel}>Education</Text><Text style={styles.detailValue}>{selectedProfile.education}</Text></View>}
                    {!!selectedProfile.college && <View style={styles.detailRow}><Text style={styles.detailLabel}>College</Text><Text style={styles.detailValue}>{selectedProfile.college}</Text></View>}
                    <View style={styles.detailRow}><Text style={styles.detailLabel}>Occupation</Text><Text style={styles.detailValue}>{selectedProfile.occupation || 'Not specified'}</Text></View>
                    {!!selectedProfile.employer && <View style={styles.detailRow}><Text style={styles.detailLabel}>Employer</Text><Text style={styles.detailValue}>{selectedProfile.employer}</Text></View>}
                    {Boolean(selectedProfile.religion || selectedProfile.gotra || selectedProfile.rashi || selectedProfile.nakshatra || selectedProfile.manglik) && (
                      <View style={{ marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#F5F0EA' }}>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: '#8B1E3F', marginBottom: 4 }}>HOROSCOPE & ASTROLOGY</Text>
                        {!!selectedProfile.religion && <View style={styles.detailRow}><Text style={styles.detailLabel}>Religion</Text><Text style={styles.detailValue}>{selectedProfile.religion}</Text></View>}
                        {!!selectedProfile.gotra && <View style={styles.detailRow}><Text style={styles.detailLabel}>Gotra</Text><Text style={styles.detailValue}>{selectedProfile.gotra}</Text></View>}
                        {!!selectedProfile.rashi && <View style={styles.detailRow}><Text style={styles.detailLabel}>Rashi</Text><Text style={styles.detailValue}>{selectedProfile.rashi}</Text></View>}
                        {!!selectedProfile.nakshatra && <View style={styles.detailRow}><Text style={styles.detailLabel}>Nakshatra</Text><Text style={styles.detailValue}>{selectedProfile.nakshatra}</Text></View>}
                        {!!selectedProfile.manglik && <View style={styles.detailRow}><Text style={styles.detailLabel}>Manglik</Text><Text style={styles.detailValue}>{selectedProfile.manglik}</Text></View>}
                      </View>
                    )}
                    {Boolean(selectedProfile.father_name || selectedProfile.mother_name || selectedProfile.brothers || selectedProfile.sisters || selectedProfile.family_values || selectedProfile.family_status || (selectedProfile.siblings && selectedProfile.siblings.length > 0)) && (
                      <View style={{ marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#F5F0EA' }}>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: '#8B1E3F', marginBottom: 4 }}>FAMILY DETAILS</Text>
                        {!!selectedProfile.family_values && <View style={styles.detailRow}><Text style={styles.detailLabel}>Family Values</Text><Text style={styles.detailValue}>{selectedProfile.family_values}</Text></View>}
                        {!!selectedProfile.family_status && <View style={styles.detailRow}><Text style={styles.detailLabel}>Family Status</Text><Text style={styles.detailValue}>{selectedProfile.family_status}</Text></View>}
                        {!!selectedProfile.father_name && <View style={styles.detailRow}><Text style={styles.detailLabel}>Father</Text><Text style={styles.detailValue}>{selectedProfile.father_name}{selectedProfile.father_occupation ? ` (${selectedProfile.father_occupation})` : ''}</Text></View>}
                        {!!selectedProfile.mother_name && <View style={styles.detailRow}><Text style={styles.detailLabel}>Mother</Text><Text style={styles.detailValue}>{selectedProfile.mother_name}{selectedProfile.mother_occupation ? ` (${selectedProfile.mother_occupation})` : ''}</Text></View>}
                        {!!selectedProfile.brothers && <View style={styles.detailRow}><Text style={styles.detailLabel}>Brothers</Text><Text style={styles.detailValue}>{selectedProfile.brothers}</Text></View>}
                        {!!selectedProfile.sisters && <View style={styles.detailRow}><Text style={styles.detailLabel}>Sisters</Text><Text style={styles.detailValue}>{selectedProfile.sisters}</Text></View>}
                        {Array.isArray(selectedProfile.siblings) && selectedProfile.siblings.length > 0 && (
                          <View style={{ marginTop: 6 }}>
                            {normalizeSiblings(selectedProfile.siblings).map((sib, i) => (
                              <Text key={i} style={{ fontSize: 12, color: '#4A3E3D', marginTop: 3 }}>• {formatSiblingDisplay(sib)}</Text>
                            ))}
                          </View>
                        )}
                      </View>
                    )}
                    <View style={styles.detailRow}><Text style={styles.detailLabel}>Contact Email</Text><Text style={styles.detailValue}>{selectedProfile.email || 'Not specified'}</Text></View>
                    <View style={styles.detailRow}><Text style={styles.detailLabel}>Contact Phone</Text><Text style={styles.detailValue}>{selectedProfile.phone || 'Not specified'}</Text></View>
                    {!!selectedProfile.contact_person && <View style={styles.detailRow}><Text style={styles.detailLabel}>Contact Person</Text><Text style={styles.detailValue}>{selectedProfile.contact_person}</Text></View>}
                    {!!selectedProfile.address && <View style={styles.detailRow}><Text style={styles.detailLabel}>Address</Text><Text style={styles.detailValue}>{selectedProfile.address}</Text></View>}
                    {!!selectedProfile.about_me && <View style={styles.detailRow}><Text style={styles.detailLabel}>About Me</Text><Text style={styles.detailValue}>{selectedProfile.about_me}</Text></View>}
                    {selectedProfile.partner_preferences && (
                      <View style={styles.detailRow}><Text style={styles.detailLabel}>Partner Preferences</Text><Text style={styles.detailValue}>{selectedProfile.partner_preferences}</Text></View>
                    )}

                    {selectedProfile.status === 'approved' && (
                      <View style={styles.credentialBox}>
                        <Text style={styles.credentialTitle}>🔑 Account Login</Text>
                        <Text style={styles.credentialText}>Password: •••••••• (use Edit Details to reset)</Text>
                      </View>
                    )}

                    {selectedProfile.status === 'rejected' && selectedProfile.rejection_reason && (
                      <View style={styles.rejectionBox}>
                        <Text style={styles.rejectionTitle}>❌ Rejection Reason</Text>
                        <Text style={styles.rejectionText}>{selectedProfile.rejection_reason}</Text>
                      </View>
                    )}
                  </View>
                )}
              </ScrollView>

              {/* Action Buttons */}
              {isEditingProfile ? (
                <View style={styles.actionColumn}>
                  <View style={styles.actionRow}>
                    <TouchableOpacity style={styles.cancelEditBtn} onPress={() => setIsEditingProfile(false)}>
                      <Text style={styles.cancelEditBtnText}>Cancel</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.saveProfileBtn} onPress={handleSaveProfile} disabled={savingProfile}>
                      {savingProfile ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveProfileBtnText}>Save Profile</Text>}
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <View style={styles.actionColumn}>
                  {selectedProfile.status === 'pending' && (
                    <View style={[styles.actionRow, { marginBottom: 12 }]}>
                      <TouchableOpacity style={styles.rejectBtn} onPress={() => setIsRejectVisible(true)}>
                        <Text style={styles.rejectBtnText}>Reject</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.approveBtn}
                        onPress={() => {
                          setMemberPassword(selectedProfile.last_password || '');
                          setIsApproveVisible(true);
                        }}
                      >
                        <Text style={styles.approveBtnText}>✓ Approve</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                  <View style={styles.actionRow}>
                    <TouchableOpacity style={styles.deleteProfileBtn} onPress={handleDeleteProfile}>
                      <Text style={styles.deleteProfileBtnText}>Delete</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.editProfileBtn} onPress={() => setIsEditingProfile(true)}>
                      <Text style={styles.editProfileBtnText}>Edit Details</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>
          </View>
        </Modal>
      )}

      {/* Approve Password Prompt Modal */}
      <Modal animationType="fade" transparent={true} visible={isApproveVisible} onRequestClose={() => setIsApproveVisible(false)}>
        <View style={styles.alertOverlay}>
          <View style={styles.alertCard}>
            <Text style={styles.alertTitle}>Approve Member Profile</Text>
            <Text style={styles.alertDesc}>Enter or verify the sign-in password for this member. Communicate it to them directly.</Text>
            
            <View style={styles.passwordInputContainer}>
              <TextInput
                style={styles.passwordInput}
                placeholder="Enter sign-in password"
                placeholderTextColor="#999"
                secureTextEntry={!showMemberPassword}
                value={memberPassword}
                onChangeText={setMemberPassword}
                autoCapitalize="none"
              />
              <TouchableOpacity onPress={() => setShowMemberPassword(!showMemberPassword)} style={styles.eyeBtn}>
                <Text style={styles.eyeText}>{showMemberPassword ? '🙈' : '👁️'}</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.alertBtnRow}>
              <TouchableOpacity style={styles.alertCancelBtn} onPress={() => { setIsApproveVisible(false); setMemberPassword(''); setShowMemberPassword(false); }}>
                <Text style={styles.alertCancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.alertConfirmBtn} onPress={handleApprove}>
                <Text style={styles.alertConfirmBtnText}>Approve ✓</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Reject Reason Prompt Modal */}
      <Modal animationType="fade" transparent={true} visible={isRejectVisible} onRequestClose={() => setIsRejectVisible(false)}>
        <View style={styles.alertOverlay}>
          <View style={styles.alertCard}>
            <Text style={styles.alertTitle}>Reject This Profile?</Text>
            <Text style={styles.alertDesc}>Optionally provide a rejection reason:</Text>
            <TextInput
              style={[styles.alertInput, { height: 80, textAlignVertical: 'top' }]}
              placeholder="Reason (optional)"
              placeholderTextColor="#999"
              value={rejectionReason}
              onChangeText={setRejectionReason}
              multiline
            />
            <View style={styles.alertBtnRow}>
              <TouchableOpacity style={styles.alertCancelBtn} onPress={() => { setIsRejectVisible(false); setRejectionReason(''); }}>
                <Text style={styles.alertCancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.alertConfirmBtn, { backgroundColor: '#B23B3B' }]} onPress={handleReject}>
                <Text style={styles.alertConfirmBtnText}>Reject</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FAF7F2' },
  centerContainer: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EFEAE2',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },
  logoText: {
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontSize: 20,
    fontWeight: '700',
    color: '#8B1E3F',
  },
  bureauNameSub: { fontSize: 11, color: '#998E90', marginTop: 2 },
  signOutBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#EFEAE2',
    borderRadius: 20,
    backgroundColor: '#FCFAF6',
  },
  signOutBtnText: { fontSize: 13, color: '#706064', fontWeight: '600' },
  tabContainer: {
    maxHeight: 48,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EFEAE2',
  },
  tabScrollContent: { paddingHorizontal: 12, alignItems: 'center', gap: 4 },
  tabButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    marginHorizontal: 2,
  },
  tabButtonActive: { backgroundColor: '#8B1E3F' },
  tabButtonText: { fontSize: 13, fontWeight: '600', color: '#706064' },
  tabButtonTextActive: { color: '#FFFFFF' },
  scrollContent: { padding: 20, paddingBottom: 20, flexGrow: 1 },
  listContent: { padding: 16, paddingBottom: 20, gap: 12 },
  emptyContainer: { alignItems: 'center', paddingVertical: 60 },
  emptyText: { fontSize: 14, color: '#998E90' },
  profileItem: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#EFEAE2',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 6,
    elevation: 1,
  },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  profileAvatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F4E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileAvatarText: { fontSize: 18, fontWeight: '700', color: '#8B1E3F' },
  profileNameText: { fontSize: 15, fontWeight: '700', color: '#2C1B1F' },
  genderBadge: { fontWeight: '400', fontSize: 13, color: '#706064' },
  profileSubText: { fontSize: 12, color: '#998E90', marginTop: 3 },
  viewDetailLink: { fontSize: 13, fontWeight: '600', color: '#8B1E3F' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '92%',
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 18,
    borderBottomWidth: 1,
    borderBottomColor: '#EFEAE2',
    backgroundColor: '#FFFFFF',
  },
  modalTitle: {
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontSize: 18,
    fontWeight: '700',
    color: '#2C1B1F',
  },
  closeBtn: { fontSize: 20, color: '#706064', padding: 4 },
  modalScroll: { paddingHorizontal: 24, paddingTop: 12 },
  // Photos section
  photosContainer: { marginBottom: 20 },
  arrowOverlay: {
    position: 'absolute',
    top: '35%',
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  leftArrow: {
    left: 12,
  },
  rightArrow: {
    right: 12,
  },
  arrowText: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: 'bold',
    lineHeight: 28,
  },
  photosLoadingContainer: { height: 200, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: '#FAF7F2', borderRadius: 16, marginBottom: 20 },
  photosLoadingText: { fontSize: 13, color: '#998E90' },
  mainPhoto: {
    width: '100%',
    height: 260,
    borderRadius: 16,
    backgroundColor: '#F0EAE5',
  },
  thumbnailRow: { marginTop: 10 },
  thumbnailWrapper: {
    width: 60,
    height: 60,
    borderRadius: 10,
    overflow: 'hidden',
    marginRight: 8,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  thumbnailWrapperActive: { borderColor: '#8B1E3F' },
  thumbnail: { width: '100%', height: '100%' },
  photoCountText: { fontSize: 11, color: '#998E90', marginTop: 6, textAlign: 'center' },
  noPhotoPlaceholder: {
    height: 160,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FAF5EE',
    borderRadius: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#EFEAE2',
    borderStyle: 'dashed',
  },
  noPhotoText: { fontSize: 48 },
  noPhotoSubText: { fontSize: 13, color: '#998E90', marginTop: 8 },
  // Detail rows
  statusRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#F5F0EA' },
  detailRow: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#F5F0EA' },
  detailLabel: { fontSize: 11, fontWeight: '700', color: '#998E90', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 },
  detailValue: { fontSize: 15, color: '#2C1B1F', flexShrink: 1, textAlign: 'right', paddingLeft: 12 },
  credentialBox: { backgroundColor: '#E8F5E9', borderRadius: 12, padding: 14, marginTop: 16 },
  credentialTitle: { fontSize: 13, fontWeight: '700', color: '#2E7D32', marginBottom: 6 },
  credentialText: { fontSize: 14, color: '#2E7D32' },
  rejectionBox: { backgroundColor: '#FDECEA', borderRadius: 12, padding: 14, marginTop: 16 },
  rejectionTitle: { fontSize: 13, fontWeight: '700', color: '#B23B3B', marginBottom: 6 },
  rejectionText: { fontSize: 14, color: '#B23B3B' },
  // Actions
  actionColumn: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: Platform.OS === 'ios' ? 34 : 20,
    borderTopWidth: 1,
    borderTopColor: '#EFEAE2',
    backgroundColor: '#FFFFFF',
  },
  actionRow: { flexDirection: 'row', gap: 12 },
  approveBtn: {
    flex: 1,
    height: 48,
    backgroundColor: '#2E7D32',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#2E7D32',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  approveBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  rejectBtn: {
    flex: 1,
    height: 48,
    backgroundColor: '#FDECEA',
    borderWidth: 1,
    borderColor: '#F5C6C6',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rejectBtnText: { color: '#B23B3B', fontWeight: '700', fontSize: 15 },
  editProfileBtn: {
    flex: 1,
    height: 44,
    backgroundColor: '#F3F5FE',
    borderWidth: 1,
    borderColor: '#D0D8F7',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editProfileBtnText: { color: '#3B4BBB', fontWeight: '600', fontSize: 14 },
  deleteProfileBtn: {
    flex: 1,
    height: 44,
    backgroundColor: '#FDF7F7',
    borderWidth: 1,
    borderColor: '#EFEAE2',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteProfileBtnText: { color: '#B23B3B', fontWeight: '600', fontSize: 14 },
  cancelEditBtn: {
    flex: 1,
    height: 48,
    borderWidth: 1,
    borderColor: '#E6E0D5',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelEditBtnText: { color: '#706064', fontWeight: '600', fontSize: 15 },
  saveProfileBtn: {
    flex: 2,
    height: 48,
    backgroundColor: '#8B1E3F',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveProfileBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  editCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 22,
    borderWidth: 1,
    borderColor: '#EFEAE2',
  },
  editForm: {},
  cardTitle: {
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontSize: 20,
    fontWeight: '700',
    color: '#2C1B1F',
    marginBottom: 20,
    textAlign: 'center',
  },
  label: { fontSize: 11, fontWeight: '700', color: '#706064', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: {
    height: 48,
    borderWidth: 1,
    borderColor: '#E6E0D5',
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: 15,
    color: '#2C1B1F',
    backgroundColor: '#FCFAF6',
    marginBottom: 16,
  },
  textArea: { height: 100, textAlignVertical: 'top', paddingTop: 12 },
  saveBureauBtn: {
    height: 50,
    backgroundColor: '#8B1E3F',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  saveBureauBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 16 },
  deleteAccountBtn: {
    height: 50,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E3CFCF',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  deleteAccountBtnText: { color: '#B23B3B', fontWeight: '700', fontSize: 16 },
  genderContainer: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  genderBtn: {
    flex: 1,
    height: 44,
    borderWidth: 1,
    borderColor: '#E6E0D5',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FCFAF6',
  },
  genderBtnActive: { borderColor: '#8B1E3F', backgroundColor: '#FDF7F8' },
  genderBtnText: { fontSize: 14, color: '#706064', fontWeight: '600' },
  genderBtnTextActive: { color: '#8B1E3F' },
  commGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  commChip: {
    backgroundColor: '#FCFAF6',
    borderWidth: 1,
    borderColor: '#EFEAE2',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
  },
  commChipActive: { backgroundColor: '#8B1E3F', borderColor: '#8B1E3F' },
  commChipText: { fontSize: 14, color: '#706064', fontWeight: '500' },
  commChipTextActive: { color: '#FFFFFF', fontWeight: '600' },
  errorText: { fontSize: 13, color: '#B23B3B', marginBottom: 12 },
  // Alert Modals
  alertOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  alertCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 24, width: '100%' },
  alertTitle: {
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontSize: 18,
    fontWeight: '700',
    color: '#2C1B1F',
    marginBottom: 8,
  },
  alertDesc: { fontSize: 13, color: '#706064', lineHeight: 18, marginBottom: 16 },
  alertInput: {
    height: 48,
    borderWidth: 1,
    borderColor: '#E6E0D5',
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: 15,
    color: '#2C1B1F',
    backgroundColor: '#FCFAF6',
    marginBottom: 20,
  },
  alertBtnRow: { flexDirection: 'row', gap: 12 },
  alertCancelBtn: {
    flex: 1,
    height: 48,
    borderWidth: 1,
    borderColor: '#E6E0D5',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertCancelBtnText: { color: '#706064', fontWeight: '600', fontSize: 15 },
  alertConfirmBtn: {
    flex: 2,
    height: 48,
    backgroundColor: '#2E7D32',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertConfirmBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  passwordInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E6E0D5',
    borderRadius: 12,
    backgroundColor: '#FCFAF6',
    paddingRight: 10,
    marginBottom: 16,
  },
  passwordInput: {
    flex: 1,
    height: 48,
    paddingHorizontal: 14,
    color: '#2C1B1F',
    fontSize: 14,
  },
  eyeBtn: {
    padding: 8,
  },
  eyeText: {
    fontSize: 18,
  },
});
