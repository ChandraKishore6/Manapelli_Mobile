import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import { AdminVendorsTab } from '../components/AdminVendorsTab';
import { useAuth } from '../hooks/useAuth';
import { supabase } from '../lib/supabase';
import {
  addAdminProfileImageViaEdge,
  adminUpdateProfileViaEdge,
  approveBureauViaEdge,
  approveCommunityRequestViaEdge,
  approveProfileViaEdge,
  deleteAdminProfileImageViaEdge,
  deleteBureauViaEdge,
  deleteCommunityViaEdge,
  deleteProfileViaEdge,
  rejectBureauViaEdge,
  rejectCommunityRequestViaEdge,
  resetBureauAdminPasswordViaEdge,
  setAdminCoverImageViaEdge,
  updateBureauAutoApproveViaEdge,
  updateCommunityViaEdge,
} from '../lib/admin-service';
import { AdminErrorBoundary } from '../components/AdminErrorBoundary';
import { uploadImageToBucket } from '../lib/image-upload';
import { CityAutocompleteInput } from '../components/CityAutocompleteInput';
import { ExtendedBiodataEditor, RichSiblingsEditor } from '../components/BiodataFormComponents';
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

interface Bureau {
  id: string;
  name: string;
  contact_email: string | null;
  pending_admin_email: string | null;
  contact_phone: string | null;
  location: string | null;
  about_us: string | null;
  status: 'pending' | 'approved' | 'rejected';
  admin_password: string | null;
  logo_url: string | null;
  serves_all_communities?: boolean | null;
  auto_approve_profiles?: boolean | null;
}

interface Profile {
  id: string;
  bureau_id: string;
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
}

interface Community {
  id: string;
  name: string;
  slug: string;
  sort_order?: number | null;
  is_active: boolean;
}

interface CommunityRequest {
  id: string;
  community_name: string;
  contact_email: string | null;
  contact_phone: string | null;
  notes: string | null;
  status: string;
  created_at: string;
}

interface BiodataSubmission {
  id: string;
  full_name: string;
  gender: string | null;
  dob: string | null;
  caste: string | null;
  phone: string | null;
  email: string | null;
  working_city: string | null;
  native_place: string | null;
  qualification: string | null;
  occupation: string | null;
  annual_income: string | null;
  father_name: string | null;
  mother_name: string | null;
  template_id: string;
  download_count: number | null;
  created_at: string;
  last_downloaded_at: string | null;
}

interface SupportTicket {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  subject: string;
  message: string;
  status: string;
  created_at: string;
}

const MASTER_TAB_STORAGE_KEY = '@manapelli_master_tab';

type MasterTab =
  | 'pending_bureaus'
  | 'all_bureaus'
  | 'auto_approve'
  | 'profiles'
  | 'communities'
  | 'requested_communities'
  | 'biodata_downloads'
  | 'vendors'
  | 'add_bureau'
  | 'add_member'
  | 'support_tickets';

export default function MasterDashboard() {
  return (
    <AdminErrorBoundary title="Master Dashboard Error">
      <MasterDashboardInner />
    </AdminErrorBoundary>
  );
}

function MasterDashboardInner() {
  const insets = useSafeAreaInsets();
  const { signOut } = useAuth();
  const [loading, setLoading] = useState(true);
  const [bureaus, setBureaus] = useState<Bureau[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [communityRequests, setCommunityRequests] = useState<CommunityRequest[]>([]);
  const [biodataSubmissions, setBiodataSubmissions] = useState<BiodataSubmission[]>([]);
  const [selectedBiodata, setSelectedBiodata] = useState<BiodataSubmission | null>(null);
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [activeTab, setActiveTab] = useState<MasterTab>('pending_bureaus');

  // Search & Filter states
  const [bureauSearch, setBureauSearch] = useState('');
  const [bureauStatusFilter, setBureauStatusFilter] = useState<'all' | 'approved' | 'pending' | 'rejected'>('all');
  const [profileSearch, setProfileSearch] = useState('');
  const [profileStatusFilter, setProfileStatusFilter] = useState<'all' | 'approved' | 'pending' | 'rejected'>('all');
  const [profileGenderFilter, setProfileGenderFilter] = useState<'all' | 'male' | 'female'>('all');
  const [autoApproveSearch, setAutoApproveSearch] = useState('');
  const [biodataSearch, setBiodataSearch] = useState('');
  const [togglingBureauId, setTogglingBureauId] = useState<string | null>(null);

  // Community Edit Modal states
  const [editingCommunity, setEditingCommunity] = useState<Community | null>(null);
  const [editCommName, setEditCommName] = useState('');
  const [editCommSortOrder, setEditCommSortOrder] = useState('0');
  const [editCommActive, setEditCommActive] = useState(true);
  const [savingCommunity, setSavingCommunity] = useState(false);

  // Add Member Date Picker
  const [newMemDobDate, setNewMemDobDate] = useState(new Date(1998, 0, 1));
  const [showNewMemDobPicker, setShowNewMemDobPicker] = useState(false);
  const [uploadingAdminPhoto, setUploadingAdminPhoto] = useState(false);

  const changeActiveTab = (tab: MasterTab) => {
    setActiveTab(tab);
    AsyncStorage.setItem(MASTER_TAB_STORAGE_KEY, tab).catch(() => {});
  };

  useEffect(() => {
    AsyncStorage.getItem(MASTER_TAB_STORAGE_KEY)
      .then((saved) => {
        const valid: MasterTab[] = [
          'pending_bureaus',
          'all_bureaus',
          'auto_approve',
          'profiles',
          'communities',
          'requested_communities',
          'biodata_downloads',
          'vendors',
          'add_bureau',
          'add_member',
          'support_tickets',
        ];
        if (saved && valid.includes(saved as MasterTab)) {
          setActiveTab(saved as MasterTab);
        }
      })
      .catch(() => {});
  }, []);

  // Bureau Edit States
  const [selectedBureau, setSelectedBureau] = useState<Bureau | null>(null);
  const [isEditingBureau, setIsEditingBureau] = useState(false);
  const [editBurName, setEditBurName] = useState('');
  const [editBurEmail, setEditBurEmail] = useState('');
  const [editBurPhone, setEditBurPhone] = useState('');
  const [editBurLoc, setEditBurLoc] = useState('');
  const [editBurAbout, setEditBurAbout] = useState('');
  const [editBurStatus, setEditBurStatus] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [editBurPassword, setEditBurPassword] = useState('');
  const [savingBureau, setSavingBureau] = useState(false);

  // Profile Edit States
  const [selectedProfile, setSelectedProfile] = useState<Profile | null>(null);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editProfName, setEditProfName] = useState('');
  const [editProfDob, setEditProfDob] = useState('');
  const [editProfGender, setEditProfGender] = useState('');
  const [editProfComm, setEditProfComm] = useState('');
  const [editProfOcc, setEditProfOcc] = useState('');
  const [editProfSalary, setEditProfSalary] = useState('');
  const [editProfSalaryCurr, setEditProfSalaryCurr] = useState('');
  const [editProfCurrPlace, setEditProfCurrPlace] = useState('');
  const [editProfNatPlace, setEditProfNatPlace] = useState('');
  const [editProfPhone, setEditProfPhone] = useState('');
  const [editProfEmail, setEditProfEmail] = useState('');
  const [editProfPassword, setEditProfPassword] = useState('');
  const [editProfStatus, setEditProfStatus] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [editProfRejection, setEditProfRejection] = useState('');
  const [editProfPartnerPref, setEditProfPartnerPref] = useState('');
  const [editProfHeight, setEditProfHeight] = useState('');
  const [editProfFatherName, setEditProfFatherName] = useState('');
  const [editProfFatherOcc, setEditProfFatherOcc] = useState('');
  const [editProfMotherName, setEditProfMotherName] = useState('');
  const [editProfMotherOcc, setEditProfMotherOcc] = useState('');
  const [editProfSiblings, setEditProfSiblings] = useState<SiblingItem[]>([]);
  const [editProfExtended, setEditProfExtended] = useState<ExtendedBiodataValues>(EMPTY_EXTENDED_BIODATA);
  const [savingProfile, setSavingProfile] = useState(false);

  // Bureau Approval Prompt (from Pending tab)
  const [isApproveVisible, setIsApproveVisible] = useState(false);
  const [bureauAdminPassword, setBureauAdminPassword] = useState('');

  // Profile Images + Approval
  const [profileImages, setProfileImages] = useState<{ id?: string; storage_path: string; is_cover: boolean; sort_order: number; signedUrl?: string }[]>([]);
  const [loadingImages, setLoadingImages] = useState(false);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [isApproveProfVisible, setIsApproveProfVisible] = useState(false);
  const [memberPassword, setMemberPassword] = useState('');

  // Password visibility states
  const [showBurPassword, setShowBurPassword] = useState(false);
  const [showNewMemPassword, setShowNewMemPassword] = useState(false);
  const [showEditBurPassword, setShowEditBurPassword] = useState(false);
  const [showEditProfPassword, setShowEditProfPassword] = useState(false);
  const [showApproveBurPassword, setShowApproveBurPassword] = useState(false);
  const [showApproveProfPassword, setShowApproveProfPassword] = useState(false);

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

  // Add Community States
  const [newCommName, setNewCommName] = useState('');
  const [newCommSlug, setNewCommSlug] = useState('');
  const [addingCommunity, setAddingCommunity] = useState(false);

  // Create Bureau States
  const [newBurName, setNewBurName] = useState('');
  const [newBurEmail, setNewBurEmail] = useState('');
  const [newBurPhone, setNewBurPhone] = useState('');
  const [newBurLoc, setNewBurLoc] = useState('');
  const [newBurStatus, setNewBurStatus] = useState<'pending' | 'approved'>('approved');
  const [newBurPassword, setNewBurPassword] = useState('');
  const [newBurAbout, setNewBurAbout] = useState('');
  const [newBurComms, setNewBurComms] = useState<string[]>([]);
  const [creatingBureau, setCreatingBureau] = useState(false);

  // Create Member States
  const [newMemBurId, setNewMemBurId] = useState('');
  const [newMemCommId, setNewMemCommId] = useState('');
  const [newMemCommName, setNewMemCommName] = useState('');
  const [bureauCommunities, setBureauCommunities] = useState<Community[]>([]);
  const [loadingMemComms, setLoadingMemComms] = useState(false);

  const [newMemName, setNewMemName] = useState('');
  const [newMemDob, setNewMemDob] = useState('');
  const [newMemGender, setNewMemGender] = useState<'male' | 'female'>('male');
  const [newMemPhone, setNewMemPhone] = useState('');
  const [newMemEmail, setNewMemEmail] = useState('');
  const [newMemPassword, setNewMemPassword] = useState('');
  const [newMemStatus, setNewMemStatus] = useState<'pending' | 'approved'>('approved');
  const [newMemCurrent, setNewMemCurrent] = useState('');
  const [newMemNative, setNewMemNative] = useState('');
  const [newMemOcc, setNewMemOcc] = useState('');
  const [newMemHeight, setNewMemHeight] = useState('');
  const [newMemSalary, setNewMemSalary] = useState('');
  const [newMemPref, setNewMemPref] = useState('');
  const [newMemFatherName, setNewMemFatherName] = useState('');
  const [newMemFatherOcc, setNewMemFatherOcc] = useState('');
  const [newMemMotherName, setNewMemMotherName] = useState('');
  const [newMemMotherOcc, setNewMemMotherOcc] = useState('');
  const [newMemSiblings, setNewMemSiblings] = useState<SiblingItem[]>([]);
  const [newMemExtended, setNewMemExtended] = useState<ExtendedBiodataValues>(EMPTY_EXTENDED_BIODATA);
  const [creatingMember, setCreatingMember] = useState(false);

  const fetchMasterData = async () => {
    setLoading(true);
    try {
      // 1. Fetch Bureaus
      const { data: bureausData } = await supabase
        .from('bureaus')
        .select('*')
        .order('created_at', { ascending: false });
      if (bureausData) {
        setBureaus(bureausData as Bureau[]);
        if (bureausData.length > 0) {
          // Initialize direct member creation bureau selection
          const approvedBurs = bureausData.filter((b) => b.status === 'approved');
          if (approvedBurs.length > 0) {
            setNewMemBurId(approvedBurs[0].id);
          }
        }
      }

      // 2. Fetch Profiles
      const { data: profilesData } = await supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false });
      if (profilesData) {
        setProfiles(profilesData as Profile[]);
      }

      // 3. Fetch Communities
      const { data: commsData } = await supabase
        .from('communities')
        .select('*')
        .order('sort_order', { ascending: true });
      if (commsData) {
        setCommunities(commsData as Community[]);
      }

      // 4. Fetch Support Tickets
      const { data: ticketsData } = await supabase
        .from('support_tickets')
        .select('*')
        .order('created_at', { ascending: false });
      if (ticketsData) {
        setSupportTickets(ticketsData as SupportTicket[]);
      }

      // 5. Fetch Community Requests
      const { data: reqData } = await supabase
        .from('community_requests')
        .select('*')
        .order('created_at', { ascending: false });
      if (reqData) {
        setCommunityRequests(reqData as CommunityRequest[]);
      }

      // 6. Fetch Biodata Downloads / Submissions (latest 100)
      const { data: biodataData } = await supabase
        .from('biodata_submissions')
        .select(
          'id, full_name, gender, dob, caste, phone, email, working_city, native_place, qualification, occupation, annual_income, father_name, mother_name, template_id, download_count, created_at, last_downloaded_at',
        )
        .order('created_at', { ascending: false })
        .limit(100);
      if (biodataData) {
        setBiodataSubmissions(biodataData as BiodataSubmission[]);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMasterData();
  }, []);

  // Fetch Bureau-specific communities for Direct Member Add
  useEffect(() => {
    const fetchBureauComms = async () => {
      if (!newMemBurId) {
        setBureauCommunities([]);
        return;
      }
      setLoadingMemComms(true);
      try {
        const { data } = await supabase
          .from('bureau_communities')
          .select('community_id, communities (id, name, slug, is_active)')
          .eq('bureau_id', newMemBurId);
        if (data) {
          const comms = data
            .map((item: any) => item.communities)
            .filter((c) => !!c) as Community[];
          setBureauCommunities(comms);
          if (comms.length > 0) {
            setNewMemCommId(comms[0].id);
            setNewMemCommName(comms[0].name);
          } else {
            setNewMemCommId('');
            setNewMemCommName('');
          }
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoadingMemComms(false);
      }
    };
    fetchBureauComms();
  }, [newMemBurId]);

  const handleSelectBureau = (bureau: Bureau) => {
    setSelectedBureau(bureau);
    setIsEditingBureau(false);
    setEditBurName(bureau.name || '');
    setEditBurEmail(bureau.contact_email || '');
    setEditBurPhone(bureau.contact_phone || '');
    setEditBurLoc(bureau.location || '');
    setEditBurAbout(bureau.about_us || '');
    setEditBurStatus(bureau.status || 'pending');
    setEditBurPassword(bureau.admin_password || '');
  };

  const handleSelectProfile = (profile: Profile) => {
    setSelectedProfile(profile);
    setIsEditingProfile(false);
    setEditProfName(profile.full_name || '');
    setEditProfDob(profile.dob || '');
    setEditProfGender(profile.gender || 'male');
    setEditProfComm(profile.community || '');
    setEditProfOcc(profile.occupation || '');
    setEditProfSalary(profile.salary ? String(profile.salary) : '');
    setEditProfSalaryCurr(profile.salary_currency || 'INR');
    setEditProfCurrPlace(profile.current_place || '');
    setEditProfNatPlace(profile.native_place || '');
    setEditProfPhone(profile.phone || '');
    setEditProfEmail(profile.email || '');
    setEditProfPassword(profile.last_password || '');
    setEditProfStatus(profile.status || 'pending');
    setEditProfRejection(profile.rejection_reason || '');
    setEditProfPartnerPref(profile.partner_preferences || '');
    setEditProfHeight(profile.height || '');
    setEditProfFatherName(profile.father_name || '');
    setEditProfFatherOcc(profile.father_occupation || '');
    setEditProfMotherName(profile.mother_name || '');
    setEditProfMotherOcc(profile.mother_occupation || '');
    setEditProfSiblings(normalizeSiblings(profile.siblings));
    setEditProfExtended(extractExtendedBiodata(profile));
    // Load images
    loadProfileImages(profile.id);
  };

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

      const paths = data.map((img: any) => img.storage_path);
      const { data: signedData } = await supabase.storage.from('profile-images').createSignedUrls(paths, 3600);
      const urlMap = new Map<string, string>();
      if (signedData) signedData.forEach((item: any) => { if (item.signedUrl && item.path) urlMap.set(item.path, item.signedUrl); });

      setProfileImages(data.map((img: any) => ({ ...img, signedUrl: urlMap.get(img.storage_path) })));
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingImages(false);
    }
  };

  const handleAdminAddPhoto = async () => {
    if (!selectedProfile) return;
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
        `${selectedProfile.bureau_id}/${selectedProfile.id}`,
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

  const handleAdminSetCover = async (img: { id?: string; storage_path: string }) => {
    if (!selectedProfile || !img.id) return;
    const res = await setAdminCoverImageViaEdge(img.id);
    if (!res.success) {
      Alert.alert('Failed', res.error || 'Could not set cover photo.');
      return;
    }
    await loadProfileImages(selectedProfile.id);
  };

  const handleAdminDeletePhoto = async (img: { id?: string; storage_path: string }) => {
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

  const handleToggleBureauAutoApprove = async (bureauId: string, nextValue: boolean) => {
    setTogglingBureauId(bureauId);
    try {
      const res = await updateBureauAutoApproveViaEdge(bureauId, nextValue);
      if (!res.success) {
        Alert.alert('Update Failed', res.error || 'Could not update auto-approve setting.');
        return;
      }
      setBureaus((prev) =>
        prev.map((b) => (b.id === bureauId ? { ...b, auto_approve_profiles: nextValue } : b)),
      );
      if (selectedBureau?.id === bureauId) {
        setSelectedBureau((prev) => (prev ? { ...prev, auto_approve_profiles: nextValue } : null));
      }
    } finally {
      setTogglingBureauId(null);
    }
  };

  const handleApproveCommRequest = async (reqRow: CommunityRequest) => {
    const res = await approveCommunityRequestViaEdge(reqRow.id);
    if (!res.success) {
      Alert.alert('Approval Failed', res.error || 'Could not approve request.');
      return;
    }
    Alert.alert('Approved', `"${reqRow.community_name}" has been added to Communities.`);
    await fetchMasterData();
  };

  const handleRejectCommRequest = async (reqRow: CommunityRequest) => {
    const res = await rejectCommunityRequestViaEdge(reqRow.id);
    if (!res.success) {
      Alert.alert('Reject Failed', res.error || 'Could not reject request.');
      return;
    }
    await fetchMasterData();
  };

  const handleOpenEditCommunity = (comm: Community) => {
    setEditingCommunity(comm);
    setEditCommName(comm.name);
    setEditCommSortOrder(String(comm.sort_order ?? 0));
    setEditCommActive(comm.is_active);
  };

  const handleSaveCommunityEdit = async () => {
    if (!editingCommunity || editCommName.trim().length < 2) {
      Alert.alert('Invalid Name', 'Community name must be at least 2 characters.');
      return;
    }
    setSavingCommunity(true);
    try {
      const res = await updateCommunityViaEdge(editingCommunity.id, {
        name: editCommName.trim(),
        sortOrder: parseInt(editCommSortOrder, 10) || 0,
        isActive: editCommActive,
      });
      if (!res.success) {
        Alert.alert('Update Failed', res.error || 'Could not update community.');
        return;
      }
      setEditingCommunity(null);
      await fetchMasterData();
    } finally {
      setSavingCommunity(false);
    }
  };

  const handleDeleteCommunity = (comm: Community) => {
    Alert.alert(
      'Delete Community',
      `Delete "${comm.name}"? If profiles still use it, it will be deactivated instead.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            const res = await deleteCommunityViaEdge(comm.id);
            if (!res.success) {
              Alert.alert('Delete Failed', res.error || 'Could not delete community.');
              return;
            }
            if (res.data?.deactivatedOnly) {
              Alert.alert('Deactivated', `"${comm.name}" is in use by existing profiles, so it was deactivated.`);
            } else {
              Alert.alert('Deleted', `"${comm.name}" was removed.`);
            }
            await fetchMasterData();
          },
        },
      ],
    );
  };

  const handleCreateBureau = async () => {
    if (!newBurName || !newBurName.trim()) {
      Alert.alert('Error', 'Bureau Name is required');
      return;
    }
    if (!newBurEmail || !newBurEmail.trim()) {
      Alert.alert('Error', 'Contact Email is required');
      return;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(newBurEmail.trim())) {
      Alert.alert('Invalid Email Format', 'Please enter a valid email address');
      return;
    }
    if (newBurStatus === 'approved') {
      if (!newBurPassword || newBurPassword.trim().length < 6) {
        Alert.alert('Error', 'Password must be at least 6 characters long for approved bureaus');
        return;
      }
    }
    if (newBurComms.length === 0) {
      Alert.alert('Error', 'Please select at least one community served by this bureau');
      return;
    }

    setCreatingBureau(true);
    try {
      // 1. Generate valid unique slug matching DB CHECK: ^[a-z0-9][a-z0-9-]{1,40}[a-z0-9]$
      const baseSlug = newBurName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 32) || 'bureau';
      const suffix = Math.random().toString(36).slice(2, 6);
      const uniqueSlug = `${baseSlug}-${suffix}`.replace(/^-+|-+$/g, '');

      // 2. Insert bureau
      const { data: bureauData, error: bureauError } = await supabase
        .from('bureaus')
        .insert({
          name: newBurName.trim(),
          slug: uniqueSlug,
          contact_email: newBurEmail.trim().toLowerCase(),
          contact_phone: newBurPhone || null,
          location: newBurLoc || null,
          about_us: newBurAbout || null,
          status: newBurStatus,
          admin_password: newBurPassword || null,
        })
        .select('id')
        .single();

      if (bureauError) {
        Alert.alert('Failed to Create Bureau', bureauError.message);
        setCreatingBureau(false);
        return;
      }

      const bureauId = bureauData?.id;

      // 2. Link communities served
      const links = newBurComms.map((cid) => ({
        bureau_id: bureauId,
        community_id: cid,
      }));

      const { error: linksError } = await supabase
        .from('bureau_communities')
        .insert(links);

      if (linksError) {
        console.error('Failed to link communities:', linksError.message);
      }

      // If created as approved with a password, activate the bureau admin Auth account & send approval email
      if (bureauId && newBurStatus === 'approved' && newBurPassword && newBurPassword.trim().length >= 6) {
        const approveRes = await approveBureauViaEdge(bureauId, newBurPassword.trim());
        if (!approveRes.success) {
          Alert.alert(
            'Bureau Created (Auth Warning)',
            approveRes.error || 'Bureau saved, but admin login activation failed.',
          );
        }
      }

      Alert.alert('Success', 'Bureau created successfully');
      // Reset Fields
      setNewBurName('');
      setNewBurEmail('');
      setNewBurPhone('');
      setNewBurLoc('');
      setNewBurPassword('');
      setNewBurAbout('');
      setNewBurComms([]);
      changeActiveTab('all_bureaus');
      await fetchMasterData();
    } catch (err) {
      console.error(err);
    } finally {
      setCreatingBureau(false);
    }
  };

  const handleCreateMember = async () => {
    if (!newMemBurId || !newMemName || !newMemDob || !newMemEmail || !newMemPassword) {
      Alert.alert('Error', 'Bureau, Full Name, DOB, Email, and Password are required');
      return;
    }
    const dobRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dobRegex.test(newMemDob)) {
      Alert.alert('Invalid Date Format', 'Date of Birth must be YYYY-MM-DD');
      return;
    }

    setCreatingMember(true);
    try {
      const profileId = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = Math.random() * 16 | 0;
        const v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
      });

      const cleanSiblings = newMemSiblings.filter(
        (s) => s.name?.trim() || s.occupation?.trim() || s.gender || s.relation,
      );

      // Use SECURITY DEFINER RPC (public.profiles has RLS enabled with no direct INSERT policy)
      const { error } = await supabase.rpc('submit_profile_registration', {
        p_id: profileId,
        p_bureau_id: newMemBurId,
        p_community_id: newMemCommId || null,
        p_full_name: newMemName.trim(),
        p_dob: newMemDob,
        p_gender: newMemGender,
        p_email: newMemEmail.trim().toLowerCase(),
        p_phone: newMemPhone.trim() || null,
        p_last_password: newMemPassword,
        p_community: newMemCommName || null,
        p_current_place: newMemCurrent || 'Not specified',
        p_native_place: newMemNative || null,
        p_occupation: newMemOcc || null,
        p_salary: newMemSalary ? Number(newMemSalary) : null,
        p_partner_preferences: newMemPref || null,
        p_image_paths: null,
        p_allow_cross_bureau: true,
      });

      if (error) {
        Alert.alert('Failed to Create Profile', error.message);
      } else {
        // Persist all extended biodata, height & family fields via admin Edge Function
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
          console.warn('Master add_member extended update warning:', extRes.error);
        }

        if (newMemStatus === 'approved') {
          const approveRes = await approveProfileViaEdge(profileId, newMemPassword.trim());
          if (!approveRes.success) {
            Alert.alert(
              'Profile Created (Activation Pending)',
              approveRes.error || 'Member was saved, but activating login credentials failed.',
            );
          }
        }
        Alert.alert('Success', 'Member profile created successfully');
        // Reset Fields
        setNewMemName('');
        setNewMemDob('');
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
        changeActiveTab('profiles');
        await fetchMasterData();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setCreatingMember(false);
    }
  };

  const handleSaveBureau = async () => {
    if (!selectedBureau) return;

    if (!editBurName || !editBurName.trim()) {
      Alert.alert('Error', 'Bureau Name is required');
      return;
    }

    if (!editBurEmail || !editBurEmail.trim()) {
      Alert.alert('Error', 'Contact Email is required');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(editBurEmail.trim())) {
      Alert.alert('Invalid Email Format', 'Please enter a valid email address');
      return;
    }

    if (!['pending', 'approved', 'rejected'].includes(editBurStatus)) {
      Alert.alert('Invalid Status', 'Status must be pending, approved, or rejected.');
      return;
    }

    setSavingBureau(true);
    try {
      const { error } = await supabase
        .from('bureaus')
        .update({
          name: editBurName,
          contact_email: editBurEmail,
          contact_phone: editBurPhone || null,
          location: editBurLoc || null,
          about_us: editBurAbout || null,
          status: editBurStatus,
          admin_password: editBurPassword || null,
        })
        .eq('id', selectedBureau.id);

      if (error) {
        Alert.alert('Update Failed', error.message);
      } else {
        // Sync updated admin password to Supabase Auth if bureau admin already exists
        if (
          editBurPassword &&
          editBurPassword.trim().length >= 6 &&
          editBurPassword.trim() !== (selectedBureau.admin_password || '').trim()
        ) {
          const pwRes = await resetBureauAdminPasswordViaEdge(
            selectedBureau.id,
            editBurPassword.trim(),
          );
          if (!pwRes.success) {
            Alert.alert('Password Sync Warning', pwRes.error || 'Bureau saved, but auth password could not be updated.');
          }
        }
        Alert.alert('Success', 'Bureau updated successfully');
        
        // Sync bureau_communities junction table after save
        try {
          const { data: freshBureau } = await supabase
            .from('bureaus')
            .select('serves_all_communities')
            .eq('id', selectedBureau.id)
            .single();

          if (freshBureau?.serves_all_communities) {
            // Bureau serves all communities - ensure all active communities are linked
            const { data: allActiveComms } = await supabase
              .from('communities')
              .select('id')
              .eq('is_active', true);

            if (allActiveComms && allActiveComms.length > 0) {
              const rows = allActiveComms.map((c: any) => ({
                bureau_id: selectedBureau.id,
                community_id: c.id,
              }));
              await supabase
                .from('bureau_communities')
                .upsert(rows, { onConflict: 'bureau_id,community_id' });
            }
          }
        } catch (syncErr) {
          console.error('Bureau communities sync error:', syncErr);
        }

        setIsEditingBureau(false);
        setSelectedBureau(null);
        await fetchMasterData();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSavingBureau(false);
    }
  };

  const handleDeleteBureau = async () => {
    if (!selectedBureau) return;
    Alert.alert('Delete Bureau', 'Are you sure you want to permanently delete this bureau and all associated profiles?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            setLoading(true);
            const res = await deleteBureauViaEdge(selectedBureau.id);

            if (!res.success) {
              Alert.alert('Deletion Failed', res.error || 'Could not delete bureau.');
            } else {
              Alert.alert('Success', 'Bureau and associated accounts deleted successfully.');
              setSelectedBureau(null);
              await fetchMasterData();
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

  const handleSaveProfile = async () => {
    if (!selectedProfile) return;
    if (editProfDob && !/^\d{4}-\d{2}-\d{2}$/.test(editProfDob.trim())) {
      Alert.alert('Invalid Date Format', 'Date of Birth must be in YYYY-MM-DD format.');
      return;
    }
    if (!['pending', 'approved', 'rejected'].includes(editProfStatus)) {
      Alert.alert('Invalid Status', 'Status must be pending, approved, or rejected.');
      return;
    }
    setSavingProfile(true);
    try {
      const cleanSiblings = editProfSiblings.filter(
        (s) => s.name?.trim() || s.occupation?.trim() || s.gender || s.relation,
      );
      const res = await adminUpdateProfileViaEdge(selectedProfile.id, {
        full_name: editProfName,
        dob: editProfDob,
        gender: editProfGender,
        community: editProfComm,
        height: editProfHeight.trim() || null,
        occupation: editProfOcc || null,
        salary: editProfSalary ? Number(editProfSalary) : null,
        salary_currency: editProfSalaryCurr,
        current_place: editProfCurrPlace || null,
        native_place: editProfNatPlace || null,
        phone: editProfPhone || null,
        email: editProfEmail || null,
        last_password: editProfPassword || null,
        status: editProfStatus,
        rejection_reason: editProfRejection || null,
        partner_preferences: editProfPartnerPref || null,
        father_name: editProfFatherName.trim() || null,
        father_occupation: editProfFatherOcc.trim() || null,
        mother_name: editProfMotherName.trim() || null,
        mother_occupation: editProfMotherOcc.trim() || null,
        siblings_count: cleanSiblings.length,
        siblings: cleanSiblings,
        ...extendedBiodataToDbPayload(editProfExtended),
      });

      if (!res.success) {
        Alert.alert('Update Failed', res.error || 'Could not update profile.');
      } else {
        Alert.alert('Success', 'Profile updated & synced with login credentials.');
        setIsEditingProfile(false);
        setSelectedProfile(null);
        await fetchMasterData();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleDeleteProfile = async () => {
    if (!selectedProfile) return;
    Alert.alert('Delete Profile', 'Are you sure you want to permanently delete this member profile?', [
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
              await fetchMasterData();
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

  const handleApproveBureau = async () => {
    if (!selectedBureau) return;

    // Use either pending_admin_email (website registered) or contact_email (mobile registered)
    const adminEmail = selectedBureau.pending_admin_email || selectedBureau.contact_email;

    if (!adminEmail || !adminEmail.trim()) {
      Alert.alert(
        'Missing Admin Email',
        'This bureau application does not have an admin email. Please edit the bureau details to add an admin email before approving.'
      );
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(adminEmail.trim())) {
      Alert.alert('Invalid Email Format', 'The admin email is not valid. Please correct it before approving.');
      return;
    }

    if (!bureauAdminPassword || bureauAdminPassword.trim().length < 6) {
      Alert.alert('Error', 'Password must be at least 6 characters long');
      return;
    }

    try {
      setLoading(true);
      const res = await approveBureauViaEdge(selectedBureau.id, bureauAdminPassword.trim());

      if (!res.success) {
        Alert.alert('Approval Failed', res.error || 'Could not approve bureau.');
      } else {
        Alert.alert('Bureau Approved ✓', `Admin account activated! Password issued: ${bureauAdminPassword.trim()}`);
        setIsApproveVisible(false);
        setSelectedBureau(null);
        setBureauAdminPassword('');
        await fetchMasterData();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleApproveProfile = async () => {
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
        Alert.alert('Approval Failed', res.error || 'Could not approve profile.');
      } else {
        Alert.alert('Member Approved ✓', `Login account activated & welcome email queued. Password: ${memberPassword.trim()}`);
        setIsApproveProfVisible(false);
        setSelectedProfile(null);
        setMemberPassword('');
        await fetchMasterData();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleRejectBureau = async () => {
    if (!selectedBureau) return;

    Alert.alert('Reject Bureau', 'Are you sure you want to reject this bureau application?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Reject',
        style: 'destructive',
        onPress: async () => {
          try {
            setLoading(true);
            const res = await rejectBureauViaEdge(selectedBureau.id);

            if (!res.success) {
              Alert.alert('Rejection Failed', res.error || 'Could not reject bureau.');
            } else {
              Alert.alert('Success', 'Bureau application rejected.');
              setSelectedBureau(null);
              await fetchMasterData();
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

  const handleToggleCommunity = async (comm: Community) => {
    try {
      const { error } = await supabase
        .from('communities')
        .update({ is_active: !comm.is_active })
        .eq('id', comm.id);

      if (error) {
        Alert.alert('Toggle Failed', error.message);
      } else {
        await fetchMasterData();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleAddCommunity = async () => {
    if (!newCommName || !newCommSlug) {
      Alert.alert('Error', 'Name and Slug are required');
      return;
    }
    setAddingCommunity(true);
    try {
      const { error } = await supabase
        .from('communities')
        .insert({
          name: newCommName,
          slug: newCommSlug,
          is_active: true,
        });

      if (error) {
        Alert.alert('Failed to Add', error.message);
      } else {
        setNewCommName('');
        setNewCommSlug('');
        await fetchMasterData();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setAddingCommunity(false);
    }
  };

  const handleToggleNewBurComm = (cid: string) => {
    setNewBurComms((prev) =>
      prev.includes(cid) ? prev.filter((id) => id !== cid) : [...prev, cid]
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.logoText}>ManaPelli</Text>
          <Text style={styles.subtitle}>Master Admin Panel</Text>
        </View>
        <TouchableOpacity style={styles.signOutBtn} onPress={signOut}>
          <Text style={styles.signOutBtnText}>Sign Out</Text>
        </TouchableOpacity>
      </View>

      {/* Tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabContainer} contentContainerStyle={styles.tabScrollContent}>
        {([
          { key: 'pending_bureaus' as MasterTab, label: `Pending Bureaus (${bureaus.filter((b) => b.status === 'pending').length})` },
          { key: 'all_bureaus' as MasterTab, label: `All Bureaus (${bureaus.length})` },
          { key: 'auto_approve' as MasterTab, label: `Auto-Approve (${bureaus.filter((b) => b.auto_approve_profiles).length})` },
          { key: 'profiles' as MasterTab, label: `All Members (${profiles.length})` },
          { key: 'communities' as MasterTab, label: 'Communities' },
          { key: 'requested_communities' as MasterTab, label: `Requests (${communityRequests.filter((r) => r.status === 'pending').length})` },
          { key: 'biodata_downloads' as MasterTab, label: `Biodata (${biodataSubmissions.length})` },
          { key: 'vendors' as MasterTab, label: 'Vendors' },
          { key: 'add_bureau' as MasterTab, label: '+ Add Bureau' },
          { key: 'add_member' as MasterTab, label: '+ Add Member' },
          { key: 'support_tickets' as MasterTab, label: `Support (${supportTickets.filter((t) => t.status === 'pending').length})` },
        ]).map((tab) => (
          <TouchableOpacity
            key={tab.key}
            style={[styles.tabButton, activeTab === tab.key && styles.tabButtonActive]}
            onPress={() => changeActiveTab(tab.key)}
          >
            <Text style={[styles.tabButtonText, activeTab === tab.key && styles.tabButtonTextActive]}>
              {tab.label}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {loading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color="#8B1E3F" />
        </View>
      ) : activeTab === 'add_bureau' ? (
        <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom + 30, 60) }]}>
          <View style={styles.createCard}>
            <Text style={styles.cardTitle}>Create New Bureau Account</Text>

            <Text style={styles.label}>Bureau Name *</Text>
            <TextInput style={styles.input} value={newBurName} onChangeText={setNewBurName} placeholder="Bureau Name" placeholderTextColor="#999" />

            <Text style={styles.label}>Contact Email Address *</Text>
            <TextInput style={styles.input} value={newBurEmail} onChangeText={setNewBurEmail} placeholder="admin@bureau.com" placeholderTextColor="#999" keyboardType="email-address" autoCapitalize="none" />

            <Text style={styles.label}>Contact Phone Number</Text>
            <TextInput style={styles.input} value={newBurPhone} onChangeText={setNewBurPhone} placeholder="Phone number" placeholderTextColor="#999" keyboardType="phone-pad" />

            <Text style={styles.label}>Location / Region</Text>
            <TextInput style={styles.input} value={newBurLoc} onChangeText={setNewBurLoc} placeholder="e.g. Chennai, TN" placeholderTextColor="#999" />

            <Text style={styles.label}>Initial Approval Status</Text>
            <View style={styles.genderContainer}>
              {(['approved', 'pending'] as const).map((s) => (
                <TouchableOpacity
                  key={s}
                  style={[styles.genderBtn, newBurStatus === s && styles.genderBtnActive]}
                  onPress={() => setNewBurStatus(s)}
                >
                  <Text style={[styles.genderBtnText, newBurStatus === s && styles.genderBtnTextActive]}>
                    {s.toUpperCase()}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {newBurStatus === 'approved' && (
              <View>
                <Text style={styles.label}>Admin Account Password *</Text>
                <View style={styles.passwordInputContainer}>
                  <TextInput
                    style={styles.passwordInput}
                    value={newBurPassword}
                    onChangeText={setNewBurPassword}
                    placeholder="Enter sign-in password"
                    placeholderTextColor="#999"
                    secureTextEntry={!showBurPassword}
                    autoCapitalize="none"
                  />
                  <TouchableOpacity onPress={() => setShowBurPassword(!showBurPassword)} style={styles.eyeBtn}>
                    <Text style={styles.eyeText}>{showBurPassword ? '🙈' : '👁️'}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            <Text style={styles.label}>Communities Served *</Text>
            <Text style={styles.secDesc}>Select community castes this bureau will match.</Text>
            <View style={styles.commGrid}>
              {communities.map((c) => (
                <TouchableOpacity
                  key={c.id}
                  style={[
                    styles.commChip,
                    newBurComms.includes(c.id) && styles.commChipActive,
                  ]}
                  onPress={() => handleToggleNewBurComm(c.id)}
                >
                  <Text
                    style={[
                      styles.commChipText,
                      newBurComms.includes(c.id) && styles.commChipTextActive,
                    ]}
                  >
                    {c.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={[styles.label, { marginTop: 20 }]}>About Bureau</Text>
            <TextInput style={[styles.input, styles.textArea]} value={newBurAbout} onChangeText={setNewBurAbout} placeholder="History / Info" placeholderTextColor="#999" multiline />

            <TouchableOpacity style={styles.submitBtn} onPress={handleCreateBureau} disabled={creatingBureau}>
              {creatingBureau ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.submitBtnText}>Create Bureau Portal</Text>
              )}
            </TouchableOpacity>
          </View>
        </ScrollView>
      ) : activeTab === 'add_member' ? (
        <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom + 30, 60) }]}>
          <View style={styles.createCard}>
            <Text style={styles.cardTitle}>Register Member under Bureau</Text>

            <Text style={styles.label}>Target Marriage Bureau *</Text>
            <View style={styles.burGrid}>
              {bureaus.filter(b => b.status === 'approved').map((b) => (
                <TouchableOpacity
                  key={b.id}
                  style={[
                    styles.burChip,
                    newMemBurId === b.id && styles.burChipActive,
                  ]}
                  onPress={() => setNewMemBurId(b.id)}
                >
                  <Text
                    style={[
                      styles.burChipText,
                      newMemBurId === b.id && styles.burChipTextActive,
                    ]}
                  >
                    {b.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={[styles.label, { marginTop: 16 }]}>Member Caste / Community *</Text>
            {loadingMemComms ? (
              <ActivityIndicator size="small" color="#8B1E3F" style={{ marginVertical: 10 }} />
            ) : bureauCommunities.length === 0 ? (
              <Text style={styles.errorText}>No communities assigned to this bureau.</Text>
            ) : (
              <View style={styles.commGrid}>
                {bureauCommunities.map((c) => (
                  <TouchableOpacity
                    key={c.id}
                    style={[
                      styles.commChip,
                      newMemCommId === c.id && styles.commChipActive,
                    ]}
                    onPress={() => {
                      setNewMemCommId(c.id);
                      setNewMemCommName(c.name);
                    }}
                  >
                    <Text
                      style={[
                        styles.commChipText,
                        newMemCommId === c.id && styles.commChipTextActive,
                      ]}
                    >
                      {c.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            <Text style={[styles.label, { marginTop: 20 }]}>Full Name *</Text>
            <TextInput style={styles.input} value={newMemName} onChangeText={setNewMemName} placeholder="Enter full name" placeholderTextColor="#999" />

            <Text style={styles.label}>Date of Birth *</Text>
            <TouchableOpacity
              style={[styles.input, { justifyContent: 'center' }]}
              onPress={() => setShowNewMemDobPicker(true)}
            >
              <Text style={{ fontSize: 15, color: newMemDob ? '#2C1B1F' : '#999' }}>
                {newMemDob || 'Tap to select Date of Birth'}
              </Text>
            </TouchableOpacity>
            {showNewMemDobPicker && (
              <DateTimePicker
                value={newMemDobDate}
                mode="date"
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                maximumDate={new Date()}
                onChange={(_, selectedDate) => {
                  setShowNewMemDobPicker(Platform.OS === 'ios');
                  if (selectedDate) {
                    setNewMemDobDate(selectedDate);
                    const y = selectedDate.getFullYear();
                    const m = String(selectedDate.getMonth() + 1).padStart(2, '0');
                    const d = String(selectedDate.getDate()).padStart(2, '0');
                    setNewMemDob(`${y}-${m}-${d}`);
                  }
                }}
              />
            )}
            {Platform.OS === 'ios' && showNewMemDobPicker && (
              <TouchableOpacity
                onPress={() => setShowNewMemDobPicker(false)}
                style={{ alignSelf: 'flex-end', marginBottom: 8, paddingHorizontal: 16, paddingVertical: 6, backgroundColor: '#8B1E3F', borderRadius: 8 }}
              >
                <Text style={{ color: '#fff', fontWeight: '700' }}>Done</Text>
              </TouchableOpacity>
            )}

            <Text style={styles.label}>Gender *</Text>
            <View style={styles.genderContainer}>
              {(['male', 'female'] as const).map((g) => (
                <TouchableOpacity
                  key={g}
                  style={[styles.genderBtn, newMemGender === g && styles.genderBtnActive]}
                  onPress={() => setNewMemGender(g)}
                >
                  <Text style={[styles.genderBtnText, newMemGender === g && styles.genderBtnTextActive]}>
                    {g === 'male' ? 'Groom' : 'Bride'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <CityAutocompleteInput
              label="Current City Location *"
              placeholder="Search city e.g. Hyderabad, Bengaluru..."
              value={newMemCurrent}
              onChangeText={setNewMemCurrent}
            />

            <CityAutocompleteInput
              label="Native Location"
              placeholder="Search hometown..."
              value={newMemNative}
              onChangeText={setNewMemNative}
            />

            <Text style={styles.label}>Occupation</Text>
            <TextInput style={styles.input} value={newMemOcc} onChangeText={setNewMemOcc} placeholder="e.g. Engineer" placeholderTextColor="#999" />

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
                placeholder="Plain password"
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
                <TouchableOpacity
                  key={s}
                  style={[styles.genderBtn, newMemStatus === s && styles.genderBtnActive]}
                  onPress={() => setNewMemStatus(s)}
                >
                  <Text style={[styles.genderBtnText, newMemStatus === s && styles.genderBtnTextActive]}>
                    {s.toUpperCase()}
                  </Text>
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

            <TouchableOpacity style={styles.submitBtn} onPress={handleCreateMember} disabled={creatingMember}>
              {creatingMember ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.submitBtnText}>Add and Register Member</Text>
              )}
            </TouchableOpacity>
          </View>
        </ScrollView>
      ) : activeTab === 'communities' ? (
        <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom + 30, 60) }]}>
          {/* Add Community Form */}
          <View style={styles.addCommCard}>
            <Text style={styles.cardTitle}>Add Community Caste</Text>
            <Text style={styles.label}>Caste Name *</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Reddy"
              placeholderTextColor="#999"
              value={newCommName}
              onChangeText={(text) => {
                setNewCommName(text);
                setNewCommSlug(text.toLowerCase().replace(/[^a-z0-9]+/g, '-'));
              }}
            />
            <Text style={styles.label}>Slug (Auto-generated)</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. reddy"
              placeholderTextColor="#999"
              value={newCommSlug}
              onChangeText={setNewCommSlug}
              autoCapitalize="none"
            />
            <TouchableOpacity
              style={styles.addCommBtn}
              onPress={handleAddCommunity}
              disabled={addingCommunity}
            >
              {addingCommunity ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.addCommBtnText}>Create Community</Text>
              )}
            </TouchableOpacity>
          </View>

          {/* Communities List */}
          <View style={styles.commListCard}>
            <Text style={styles.cardTitle}>Community Castes</Text>
            {communities.map((item) => (
              <View key={item.id} style={styles.commListItem}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.commNameText}>{item.name}</Text>
                  <Text style={styles.commSlugText}>
                    Slug: {item.slug} · Order: {item.sort_order ?? 0}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                  <TouchableOpacity
                    style={[styles.toggleBtn, { backgroundColor: '#F3F5FE', borderWidth: 1, borderColor: '#D0D8F7' }]}
                    onPress={() => handleOpenEditCommunity(item)}
                  >
                    <Text style={[styles.toggleBtnText, { color: '#3B4BBB' }]}>Edit</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.toggleBtn, item.is_active ? styles.toggleBtnActive : styles.toggleBtnInactive]}
                    onPress={() => handleToggleCommunity(item)}
                  >
                    <Text style={styles.toggleBtnText}>{item.is_active ? 'Active' : 'Off'}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.toggleBtn, { backgroundColor: '#FDECEA', borderWidth: 1, borderColor: '#F5C6C6' }]}
                    onPress={() => handleDeleteCommunity(item)}
                  >
                    <Text style={[styles.toggleBtnText, { color: '#B23B3B' }]}>Del</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </View>
        </ScrollView>
      ) : activeTab === 'auto_approve' ? (
        <FlatList
          data={bureaus.filter((b) =>
            !autoApproveSearch.trim() ||
            [b.name, b.location, b.contact_email].filter(Boolean).join(' ').toLowerCase().includes(autoApproveSearch.trim().toLowerCase()),
          )}
          keyExtractor={(item) => item.id}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchMasterData} colors={['#8B1E3F']} />}
          contentContainerStyle={[styles.listContent, { paddingBottom: Math.max(insets.bottom + 30, 60) }]}
          ListHeaderComponent={
            <View style={{ marginBottom: 12 }}>
              <View style={{ backgroundColor: '#FFFFFF', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: '#EFEAE2', marginBottom: 10 }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: '#2C1B1F' }}>
                  Auto-Approve Settings
                </Text>
                <Text style={{ fontSize: 12, color: '#706064', marginTop: 2 }}>
                  {bureaus.filter((b) => b.auto_approve_profiles).length} of {bureaus.length} bureaus have automatic profile approval enabled.
                </Text>
              </View>
              <TextInput
                style={{ height: 42, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5DCD0', borderRadius: 10, paddingHorizontal: 12, fontSize: 13, color: '#2C1B1F' }}
                placeholder="Search bureaus..."
                placeholderTextColor="#999"
                value={autoApproveSearch}
                onChangeText={setAutoApproveSearch}
              />
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.listItem}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.nameText}>{item.name}</Text>
                  <Text style={styles.subText}>
                    {item.status.toUpperCase()} {item.location ? `· 📍 ${item.location}` : ''}
                  </Text>
                  <Text style={styles.subText}>
                    👥 {profiles.filter((p) => p.bureau_id === item.id).length} profiles
                  </Text>
                </View>
                <View style={{ alignItems: 'center' }}>
                  <Switch
                    value={!!item.auto_approve_profiles}
                    onValueChange={(val) => handleToggleBureauAutoApprove(item.id, val)}
                    disabled={togglingBureauId === item.id}
                    trackColor={{ false: '#DFD6CE', true: '#86EFAC' }}
                    thumbColor={item.auto_approve_profiles ? '#15803D' : '#F4F3F4'}
                  />
                  <Text style={{ fontSize: 10, fontWeight: '700', color: item.auto_approve_profiles ? '#15803D' : '#998E90' }}>
                    {item.auto_approve_profiles ? 'AUTO ON' : 'MANUAL'}
                  </Text>
                </View>
              </View>
            </View>
          )}
        />
      ) : activeTab === 'requested_communities' ? (
        <FlatList
          data={communityRequests}
          keyExtractor={(item) => item.id}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchMasterData} colors={['#8B1E3F']} />}
          contentContainerStyle={[styles.listContent, { paddingBottom: Math.max(insets.bottom + 30, 60) }]}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyText}>No community requests found.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.listItem}>
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.nameText}>{item.community_name}</Text>
                  {!!item.contact_email && <Text style={styles.subText}>✉️ {item.contact_email}</Text>}
                  {!!item.contact_phone && <Text style={styles.subText}>📞 {item.contact_phone}</Text>}
                  {!!item.notes && <Text style={[styles.subText, { marginTop: 4 }]}>{item.notes}</Text>}
                  <Text style={[styles.subText, { fontSize: 10, marginTop: 4 }]}>
                    Requested: {new Date(item.created_at).toLocaleString()}
                  </Text>
                </View>
                <View
                  style={[
                    styles.statusBadge,
                    item.status === 'approved' && styles.statusApproved,
                    item.status === 'rejected' && styles.statusRejected,
                  ]}
                >
                  <Text style={styles.statusText}>{item.status.toUpperCase()}</Text>
                </View>
              </View>
              {item.status === 'pending' && (
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#F5F0EA' }}>
                  <TouchableOpacity
                    style={{ flex: 1, height: 38, backgroundColor: '#2E7D32', borderRadius: 10, alignItems: 'center', justifyContent: 'center' }}
                    onPress={() => handleApproveCommRequest(item)}
                  >
                    <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '700' }}>✓ Approve & Add</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={{ flex: 1, height: 38, backgroundColor: '#FDECEA', borderWidth: 1, borderColor: '#F5C6C6', borderRadius: 10, alignItems: 'center', justifyContent: 'center' }}
                    onPress={() => handleRejectCommRequest(item)}
                  >
                    <Text style={{ color: '#B23B3B', fontSize: 13, fontWeight: '700' }}>✕ Reject</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}
        />
      ) : activeTab === 'biodata_downloads' ? (
        <FlatList
          data={biodataSubmissions.filter((b) =>
            !biodataSearch.trim() ||
            [b.full_name, b.phone, b.caste, b.working_city, b.native_place, b.email]
              .filter(Boolean)
              .join(' ')
              .toLowerCase()
              .includes(biodataSearch.trim().toLowerCase()),
          )}
          keyExtractor={(item) => item.id}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchMasterData} colors={['#8B1E3F']} />}
          contentContainerStyle={[styles.listContent, { paddingBottom: Math.max(insets.bottom + 30, 60) }]}
          ListHeaderComponent={
            <View style={{ marginBottom: 12 }}>
              <TextInput
                style={{ height: 42, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5DCD0', borderRadius: 10, paddingHorizontal: 12, fontSize: 13, color: '#2C1B1F' }}
                placeholder="Search biodata downloads by name, phone, caste, city..."
                placeholderTextColor="#999"
                value={biodataSearch}
                onChangeText={setBiodataSearch}
              />
            </View>
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyText}>No biodata downloads recorded yet.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.listItem}
              onPress={() => setSelectedBiodata(item)}
              activeOpacity={0.8}
            >
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.nameText}>{item.full_name}</Text>
                  <Text style={styles.subText}>
                    {[item.gender, item.caste, item.working_city || item.native_place].filter(Boolean).join(' · ') || 'No details'}
                  </Text>
                  {!!item.phone && <Text style={styles.subText}>📞 {item.phone}</Text>}
                  <Text style={[styles.subText, { fontSize: 10, marginTop: 4 }]}>
                    Template: {item.template_id} · {new Date(item.created_at).toLocaleString()}
                  </Text>
                </View>
                <View style={styles.rightInfo}>
                  <View style={[styles.statusBadge, { backgroundColor: '#FDF2F5' }]}>
                    <Text style={[styles.statusText, { color: '#8B1E3F' }]}>
                      {item.download_count ?? 1} DL
                    </Text>
                  </View>
                  <Text style={styles.viewLink}>View →</Text>
                </View>
              </View>
            </TouchableOpacity>
          )}
        />
      ) : activeTab === 'profiles' ? (
        <FlatList
          data={profiles.filter((item) => {
            if (profileStatusFilter !== 'all' && item.status !== profileStatusFilter) return false;
            if (profileGenderFilter !== 'all' && item.gender !== profileGenderFilter) return false;
            if (profileSearch.trim()) {
              const q = profileSearch.trim().toLowerCase();
              const hay = [item.full_name, item.email, item.phone, item.community, item.current_place, item.occupation]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
              if (!hay.includes(q)) return false;
            }
            return true;
          })}
          keyExtractor={(item) => item.id}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchMasterData} colors={['#8B1E3F']} />}
          contentContainerStyle={[styles.listContent, { paddingBottom: Math.max(insets.bottom + 30, 60) }]}
          ListHeaderComponent={
            <View style={{ marginBottom: 12 }}>
              <TextInput
                style={{ height: 42, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5DCD0', borderRadius: 10, paddingHorizontal: 12, fontSize: 13, color: '#2C1B1F', marginBottom: 8 }}
                placeholder="Search members by name, email, phone, community, city..."
                placeholderTextColor="#999"
                value={profileSearch}
                onChangeText={setProfileSearch}
              />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {(['all', 'pending', 'approved', 'rejected'] as const).map((st) => (
                  <TouchableOpacity
                    key={st}
                    onPress={() => setProfileStatusFilter(st)}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: 14,
                      borderWidth: 1,
                      borderColor: profileStatusFilter === st ? '#8B1E3F' : '#E0D5C8',
                      backgroundColor: profileStatusFilter === st ? '#8B1E3F' : '#FFFFFF',
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '600', color: profileStatusFilter === st ? '#FFFFFF' : '#5E4F52' }}>
                      {st.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                ))}
                {(['all', 'male', 'female'] as const).map((g) => (
                  <TouchableOpacity
                    key={g}
                    onPress={() => setProfileGenderFilter(g)}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: 14,
                      borderWidth: 1,
                      borderColor: profileGenderFilter === g ? '#3B4BBB' : '#E0D5C8',
                      backgroundColor: profileGenderFilter === g ? '#3B4BBB' : '#FFFFFF',
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '600', color: profileGenderFilter === g ? '#FFFFFF' : '#5E4F52' }}>
                      {g === 'all' ? 'ALL GENDERS' : g === 'male' ? 'GROOM' : 'BRIDE'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyText}>No registered members found.</Text>
            </View>
          }
          renderItem={({ item }) => {
            const bureau = bureaus.find((b) => b.id === item.bureau_id);
            return (
              <TouchableOpacity
                style={styles.listItem}
                onPress={() => handleSelectProfile(item)}
                activeOpacity={0.8}
              >
                <View style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.nameText}>
                      {item.full_name} ({item.gender === 'male' ? 'Groom' : 'Bride'})
                    </Text>
                    <Text style={styles.subText}>
                      🌿 {item.community || 'Community'} · {item.current_place || 'Location'}
                    </Text>
                    <Text style={styles.bureauBadgeText}>
                      🏢 {bureau ? bureau.name : 'Unknown Bureau'}
                    </Text>
                    {item.status === 'approved' && item.last_password && (
                      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
                        <Text style={{ fontSize: 10, color: '#2E7D32', fontWeight: '600' }}>🔑 </Text>
                        <View style={{ backgroundColor: '#E8F5E9', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                          <Text style={{ fontSize: 11, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', color: '#1B5E20', fontWeight: '600' }}>{item.last_password}</Text>
                        </View>
                      </View>
                    )}
                  </View>
                  <View style={styles.rightInfo}>
                    <View
                      style={[
                        styles.statusBadge,
                        item.status === 'approved' && styles.statusApproved,
                        item.status === 'rejected' && styles.statusRejected,
                      ]}
                    >
                      <Text style={styles.statusText}>{item.status.toUpperCase()}</Text>
                    </View>
                    <Text style={styles.viewLink}>View →</Text>
                  </View>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      ) : activeTab === 'vendors' ? (
        <AdminVendorsTab bottomInset={Math.max(insets.bottom + 30, 60)} />
      ) : activeTab === 'support_tickets' ? (
        <FlatList
          data={supportTickets}
          keyExtractor={(item) => item.id}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchMasterData} colors={['#8B1E3F']} />}
          contentContainerStyle={[styles.listContent, { paddingBottom: Math.max(insets.bottom + 30, 60) }]}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyText}>No support tickets found.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.listItem}
              onPress={() => setSelectedTicket(item)}
              activeOpacity={0.8}
            >
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.nameText}>{item.subject}</Text>
                  <Text style={styles.subText}>
                    From: {item.name} ({item.email}) {item.phone ? `· 📞 ${item.phone}` : ''}
                  </Text>
                  <Text style={[styles.subText, { marginTop: 4 }]} numberOfLines={1}>
                    {item.message}
                  </Text>
                  <Text style={[styles.subText, { fontSize: 10, marginTop: 4 }]}>
                    Submitted: {new Date(item.created_at).toLocaleString()}
                  </Text>
                </View>
                <View style={styles.rightInfo}>
                  <View
                    style={[
                      styles.statusBadge,
                      item.status === 'resolved' && styles.statusApproved,
                    ]}
                  >
                    <Text style={styles.statusText}>{item.status.toUpperCase()}</Text>
                  </View>
                  <Text style={styles.viewLink}>View →</Text>
                </View>
              </View>
            </TouchableOpacity>
          )}
        />
      ) : (
        <FlatList
          data={bureaus.filter((b) => {
            if (activeTab === 'pending_bureaus' && b.status !== 'pending') return false;
            if (activeTab === 'all_bureaus' && bureauStatusFilter !== 'all' && b.status !== bureauStatusFilter) return false;
            if (activeTab === 'all_bureaus' && bureauSearch.trim()) {
              const q = bureauSearch.trim().toLowerCase();
              const hay = [b.name, b.contact_email, b.contact_phone, b.location]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
              if (!hay.includes(q)) return false;
            }
            return true;
          })}
          keyExtractor={(item) => item.id}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchMasterData} colors={['#8B1E3F']} />}
          contentContainerStyle={[styles.listContent, { paddingBottom: Math.max(insets.bottom + 30, 60) }]}
          ListHeaderComponent={
            activeTab === 'all_bureaus' ? (
              <View style={{ marginBottom: 12 }}>
                <TextInput
                  style={{ height: 42, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5DCD0', borderRadius: 10, paddingHorizontal: 12, fontSize: 13, color: '#2C1B1F', marginBottom: 8 }}
                  placeholder="Search bureaus by name, email, phone, location..."
                  placeholderTextColor="#999"
                  value={bureauSearch}
                  onChangeText={setBureauSearch}
                />
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {(['all', 'approved', 'pending', 'rejected'] as const).map((st) => (
                    <TouchableOpacity
                      key={st}
                      onPress={() => setBureauStatusFilter(st)}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 14,
                        borderWidth: 1,
                        borderColor: bureauStatusFilter === st ? '#8B1E3F' : '#E0D5C8',
                        backgroundColor: bureauStatusFilter === st ? '#8B1E3F' : '#FFFFFF',
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '600', color: bureauStatusFilter === st ? '#FFFFFF' : '#5E4F52' }}>
                        {st.toUpperCase()}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ) : null
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyText}>No marriage bureaus found in this category.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.listItem}
              onPress={() => handleSelectBureau(item)}
              activeOpacity={0.8}
            >
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.nameText}>{item.name}</Text>
                  <Text style={styles.subText}>✉️ {item.contact_email} {item.contact_phone ? `· 📞 ${item.contact_phone}` : ''}</Text>
                  {item.location && <Text style={styles.subText}>📍 {item.location}</Text>}
                </View>
                <View style={styles.rightInfo}>
                  <View
                    style={[
                      styles.statusBadge,
                      item.status === 'approved' && styles.statusApproved,
                      item.status === 'rejected' && styles.statusRejected,
                    ]}
                  >
                    <Text style={styles.statusText}>{item.status.toUpperCase()}</Text>
                  </View>
                  <Text style={styles.viewLink}>View →</Text>
                </View>
              </View>
            </TouchableOpacity>
          )}
        />
      )}

      {/* Bureau Detail / Edit Modal */}
      {selectedBureau && (
        <Modal
          animationType="slide"
          transparent={true}
          visible={!!selectedBureau}
          onRequestClose={() => setSelectedBureau(null)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>
                  {isEditingBureau ? 'Edit Bureau Details' : 'Bureau Application Details'}
                </Text>
                <TouchableOpacity onPress={() => setSelectedBureau(null)}>
                  <Text style={styles.closeBtn}>✕</Text>
                </TouchableOpacity>
              </View>

              <ScrollView style={styles.modalScroll} contentContainerStyle={{ paddingBottom: 30 }}>
                {isEditingBureau ? (
                  <View style={styles.editForm}>
                    <Text style={styles.label}>Bureau Name *</Text>
                    <TextInput style={styles.input} value={editBurName} onChangeText={setEditBurName} />

                    <Text style={styles.label}>Contact Email *</Text>
                    <TextInput style={styles.input} value={editBurEmail} onChangeText={setEditBurEmail} keyboardType="email-address" />

                    <Text style={styles.label}>Contact Phone</Text>
                    <TextInput style={styles.input} value={editBurPhone} onChangeText={setEditBurPhone} keyboardType="phone-pad" />

                    <Text style={styles.label}>Location</Text>
                    <TextInput style={styles.input} value={editBurLoc} onChangeText={setEditBurLoc} />

                    <Text style={styles.label}>Admin Password</Text>
                    <View style={styles.passwordInputContainer}>
                      <TextInput
                        style={styles.passwordInput}
                        value={editBurPassword}
                        onChangeText={setEditBurPassword}
                        secureTextEntry={!showEditBurPassword}
                        autoCapitalize="none"
                      />
                      <TouchableOpacity onPress={() => setShowEditBurPassword(!showEditBurPassword)} style={styles.eyeBtn}>
                        <Text style={styles.eyeText}>{showEditBurPassword ? '🙈' : '👁️'}</Text>
                      </TouchableOpacity>
                    </View>

                    <Text style={styles.label}>Status</Text>
                    <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
                      {(['pending', 'approved', 'rejected'] as const).map((st) => (
                        <TouchableOpacity
                          key={st}
                          onPress={() => setEditBurStatus(st)}
                          style={{
                            flex: 1,
                            paddingVertical: 10,
                            borderRadius: 10,
                            borderWidth: 1,
                            borderColor: editBurStatus === st ? '#8B1E3F' : '#E0D5C8',
                            backgroundColor: editBurStatus === st ? '#8B1E3F' : '#FAF7F2',
                            alignItems: 'center',
                          }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: '700', color: editBurStatus === st ? '#FFFFFF' : '#5E4F52' }}>
                            {st.toUpperCase()}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>

                    <Text style={styles.label}>About Us</Text>
                    <TextInput
                      style={[styles.input, styles.textArea]}
                      value={editBurAbout}
                      onChangeText={setEditBurAbout}
                      multiline
                    />
                  </View>
                ) : (
                  <View>
                    {/* Bureau Logo */}
                    {selectedBureau.logo_url && (() => {
                      const logoUrl = selectedBureau.logo_url.startsWith('http')
                        ? selectedBureau.logo_url
                        : `https://npvmvqminzgbuxibonta.supabase.co/storage/v1/object/public/bureau-logos/${selectedBureau.logo_url}`;
                      return (
                        <View style={{ alignItems: 'center', marginBottom: 16 }}>
                          <Image
                            source={{ uri: logoUrl }}
                            style={{ width: 100, height: 100, borderRadius: 12 }}
                            contentFit="cover"
                          />
                        </View>
                      );
                    })()}
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Bureau Name</Text>
                      <Text style={styles.detailValue}>{selectedBureau.name}</Text>
                    </View>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Contact Email</Text>
                      <Text style={styles.detailValue}>{selectedBureau.contact_email}</Text>
                    </View>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Contact Phone</Text>
                      <Text style={styles.detailValue}>{selectedBureau.contact_phone || 'Not specified'}</Text>
                    </View>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Location / Region</Text>
                      <Text style={styles.detailValue}>{selectedBureau.location || 'Not specified'}</Text>
                    </View>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Status</Text>
                      <Text style={styles.detailValue}>{selectedBureau.status.toUpperCase()}</Text>
                    </View>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>About Us</Text>
                      <Text style={[styles.detailValue, { fontWeight: 'normal', textAlign: 'right', flex: 1, marginLeft: 20 }]}>
                        {selectedBureau.about_us || 'No details provided.'}
                      </Text>
                    </View>

                    {selectedBureau.status === 'approved' && selectedBureau.admin_password && (
                      <View style={styles.credentialBox}>
                        <Text style={styles.credentialTitle}>🔑 Admin Login Credentials</Text>
                        <Text style={styles.credentialText}>Username: {selectedBureau.contact_email}</Text>
                        <Text style={styles.credentialText}>Password: {selectedBureau.admin_password}</Text>
                      </View>
                    )}

                    {/* Auto-Approve Toggle */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#FAF5EE', borderRadius: 12, padding: 12, marginTop: 14, borderWidth: 1, borderColor: '#EFEAE2' }}>
                      <View style={{ flex: 1, paddingRight: 10 }}>
                        <Text style={{ fontSize: 13, fontWeight: '700', color: '#2C1B1F' }}>Auto-Approve Profiles</Text>
                        <Text style={{ fontSize: 11, color: '#706064' }}>
                          {selectedBureau.auto_approve_profiles ? 'ENABLED for this bureau' : 'MANUAL review required'}
                        </Text>
                      </View>
                      <Switch
                        value={!!selectedBureau.auto_approve_profiles}
                        onValueChange={(val) => handleToggleBureauAutoApprove(selectedBureau.id, val)}
                        disabled={togglingBureauId === selectedBureau.id}
                        trackColor={{ false: '#DFD6CE', true: '#86EFAC' }}
                        thumbColor={selectedBureau.auto_approve_profiles ? '#15803D' : '#F4F3F4'}
                      />
                    </View>

                    {/* Bureau Detail Drill-Down: Stats & Members */}
                    {(() => {
                      const bureauMembers = profiles.filter((p) => p.bureau_id === selectedBureau.id);
                      const pendingCount = bureauMembers.filter((p) => p.status === 'pending').length;
                      const approvedCount = bureauMembers.filter((p) => p.status === 'approved').length;
                      const rejectedCount = bureauMembers.filter((p) => p.status === 'rejected').length;
                      return (
                        <View style={{ marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: '#EFEAE2' }}>
                          <Text style={{ fontSize: 13, fontWeight: '700', color: '#8B1E3F', marginBottom: 8 }}>
                            BUREAU MEMBERS ({bureauMembers.length})
                          </Text>
                          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                            <View style={{ flex: 1, backgroundColor: '#FFF8E1', padding: 8, borderRadius: 8, alignItems: 'center' }}>
                              <Text style={{ fontSize: 15, fontWeight: '700', color: '#A07020' }}>{pendingCount}</Text>
                              <Text style={{ fontSize: 10, color: '#A07020', fontWeight: '600' }}>Pending</Text>
                            </View>
                            <View style={{ flex: 1, backgroundColor: '#E8F5E9', padding: 8, borderRadius: 8, alignItems: 'center' }}>
                              <Text style={{ fontSize: 15, fontWeight: '700', color: '#2E7D32' }}>{approvedCount}</Text>
                              <Text style={{ fontSize: 10, color: '#2E7D32', fontWeight: '600' }}>Approved</Text>
                            </View>
                            <View style={{ flex: 1, backgroundColor: '#FDECEA', padding: 8, borderRadius: 8, alignItems: 'center' }}>
                              <Text style={{ fontSize: 15, fontWeight: '700', color: '#B23B3B' }}>{rejectedCount}</Text>
                              <Text style={{ fontSize: 10, color: '#B23B3B', fontWeight: '600' }}>Rejected</Text>
                            </View>
                          </View>
                          {bureauMembers.length === 0 ? (
                            <Text style={{ fontSize: 12, color: '#998E90' }}>No member profiles registered under this bureau yet.</Text>
                          ) : (
                            bureauMembers.slice(0, 25).map((m) => (
                              <TouchableOpacity
                                key={m.id}
                                onPress={() => {
                                  setSelectedBureau(null);
                                  handleSelectProfile(m);
                                }}
                                style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#F5F0EA' }}
                              >
                                <View style={{ flex: 1 }}>
                                  <Text style={{ fontSize: 13, fontWeight: '600', color: '#2C1B1F' }}>
                                    {m.full_name} ({m.gender === 'male' ? 'Groom' : 'Bride'})
                                  </Text>
                                  <Text style={{ fontSize: 11, color: '#706064' }}>
                                    {m.community || 'Community'} · {m.current_place || 'City'}
                                  </Text>
                                </View>
                                <Text style={{ fontSize: 10, fontWeight: '700', color: m.status === 'approved' ? '#2E7D32' : m.status === 'rejected' ? '#B23B3B' : '#A07020' }}>
                                  {m.status.toUpperCase()} →
                                </Text>
                              </TouchableOpacity>
                            ))
                          )}
                        </View>
                      );
                    })()}
                  </View>
                )}
              </ScrollView>

              {/* Action Buttons */}
              {isEditingBureau ? (
                <View style={styles.actionColumn}>
                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={styles.cancelEditBtn}
                      onPress={() => setIsEditingBureau(false)}
                    >
                      <Text style={styles.cancelEditBtnText}>Cancel</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.saveProfileBtn}
                      onPress={handleSaveBureau}
                      disabled={savingBureau}
                    >
                      {savingBureau ? (
                        <ActivityIndicator color="#fff" />
                      ) : (
                        <Text style={styles.saveProfileBtnText}>Save Bureau</Text>
                      )}
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <View style={styles.actionColumn}>
                  {selectedBureau.status === 'pending' && (
                    <View style={[styles.actionRow, { marginBottom: 12 }]}>
                      <TouchableOpacity
                        style={styles.rejectBtn}
                        onPress={handleRejectBureau}
                      >
                        <Text style={styles.rejectBtnText}>Reject</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.approveBtn}
                        onPress={() => {
                          setBureauAdminPassword(selectedBureau.admin_password || '');
                          setIsApproveVisible(true);
                        }}
                      >
                        <Text style={styles.approveBtnText}>Approve Bureau</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={styles.deleteProfileBtn}
                      onPress={handleDeleteBureau}
                    >
                      <Text style={styles.deleteProfileBtnText}>Delete Bureau</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.editProfileBtn}
                      onPress={() => setIsEditingBureau(true)}
                    >
                      <Text style={styles.editProfileBtnText}>Edit Details</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>
          </View>
        </Modal>
      )}

      {/* Approve Bureau Modal */}
      <Modal animationType="fade" transparent={true} visible={isApproveVisible} onRequestClose={() => setIsApproveVisible(false)}>
        <View style={styles.alertOverlay}>
          <View style={styles.alertCard}>
            <Text style={styles.alertTitle}>Approve Bureau Application</Text>
            <Text style={styles.alertDesc}>Enter an access password for their administrator dashboard.</Text>
            <View style={styles.passwordInputContainer}>
              <TextInput
                style={styles.passwordInput}
                placeholder="Enter admin password"
                placeholderTextColor="#999"
                secureTextEntry={!showApproveBurPassword}
                value={bureauAdminPassword}
                onChangeText={setBureauAdminPassword}
                autoCapitalize="none"
              />
              <TouchableOpacity onPress={() => setShowApproveBurPassword(!showApproveBurPassword)} style={styles.eyeBtn}>
                <Text style={styles.eyeText}>{showApproveBurPassword ? '🙈' : '👁️'}</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.alertButtons}>
              <TouchableOpacity style={styles.alertCancel} onPress={() => { setIsApproveVisible(false); setShowApproveBurPassword(false); }}>
                <Text style={styles.alertCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.alertConfirm} onPress={handleApproveBureau}>
                <Text style={styles.alertConfirmText}>Approve Bureau ✓</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Profile Detail / Edit Modal (Global Member Management) */}
      {selectedProfile && (
        <Modal
          animationType="slide"
          transparent={true}
          visible={!!selectedProfile}
          onRequestClose={() => setSelectedProfile(null)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>
                  {isEditingProfile ? 'Edit Member Details' : 'Member Details'}
                </Text>
                <TouchableOpacity onPress={() => setSelectedProfile(null)}>
                  <Text style={styles.closeBtn}>✕</Text>
                </TouchableOpacity>
              </View>

              <ScrollView style={styles.modalScroll}>
                {isEditingProfile ? (
                  <View style={styles.editForm}>
                    <Text style={styles.label}>Full Name *</Text>
                    <TextInput style={styles.input} value={editProfName} onChangeText={setEditProfName} />

                    <Text style={styles.label}>Date of Birth * (YYYY-MM-DD)</Text>
                    <TextInput style={styles.input} value={editProfDob} onChangeText={setEditProfDob} />

                    <Text style={styles.label}>Gender * (male / female)</Text>
                    <TextInput style={styles.input} value={editProfGender} onChangeText={setEditProfGender} />

                    <Text style={styles.label}>Caste / Community</Text>
                    <TextInput style={styles.input} value={editProfComm} onChangeText={setEditProfComm} />

                    <Text style={styles.label}>Occupation</Text>
                    <TextInput style={styles.input} value={editProfOcc} onChangeText={setEditProfOcc} />

                    <Text style={styles.label}>Height</Text>
                    <TextInput style={styles.input} value={editProfHeight} onChangeText={setEditProfHeight} placeholder={"e.g. 5'7\""} placeholderTextColor="#999" />

                    <Text style={styles.label}>Salary</Text>
                    <TextInput style={styles.input} value={editProfSalary} onChangeText={setEditProfSalary} keyboardType="numeric" />

                    <Text style={styles.label}>Salary Currency</Text>
                    <TextInput style={styles.input} value={editProfSalaryCurr} onChangeText={setEditProfSalaryCurr} />

                    <CityAutocompleteInput
                      label="Current City Location"
                      placeholder="Search city..."
                      value={editProfCurrPlace}
                      onChangeText={setEditProfCurrPlace}
                    />

                    <CityAutocompleteInput
                      label="Native Location"
                      placeholder="Search native location..."
                      value={editProfNatPlace}
                      onChangeText={setEditProfNatPlace}
                    />

                    <Text style={styles.label}>Contact Phone</Text>
                    <TextInput style={styles.input} value={editProfPhone} onChangeText={setEditProfPhone} keyboardType="phone-pad" />

                    <Text style={styles.label}>Contact Email</Text>
                    <TextInput style={styles.input} value={editProfEmail} onChangeText={setEditProfEmail} keyboardType="email-address" />

                    <Text style={styles.label}>Password</Text>
                    <View style={styles.passwordInputContainer}>
                      <TextInput
                        style={styles.passwordInput}
                        value={editProfPassword}
                        onChangeText={setEditProfPassword}
                        secureTextEntry={!showEditProfPassword}
                        autoCapitalize="none"
                      />
                      <TouchableOpacity onPress={() => setShowEditProfPassword(!showEditProfPassword)} style={styles.eyeBtn}>
                        <Text style={styles.eyeText}>{showEditProfPassword ? '🙈' : '👁️'}</Text>
                      </TouchableOpacity>
                    </View>

                    <Text style={styles.label}>Status</Text>
                    <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
                      {(['pending', 'approved', 'rejected'] as const).map((st) => (
                        <TouchableOpacity
                          key={st}
                          onPress={() => setEditProfStatus(st)}
                          style={{
                            flex: 1,
                            paddingVertical: 10,
                            borderRadius: 10,
                            borderWidth: 1,
                            borderColor: editProfStatus === st ? '#8B1E3F' : '#E0D5C8',
                            backgroundColor: editProfStatus === st ? '#8B1E3F' : '#FAF7F2',
                            alignItems: 'center',
                          }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: '700', color: editProfStatus === st ? '#FFFFFF' : '#5E4F52' }}>
                            {st.toUpperCase()}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>

                    <Text style={styles.label}>Rejection Reason</Text>
                    <TextInput style={styles.input} value={editProfRejection} onChangeText={setEditProfRejection} />

                    <Text style={styles.label}>Father's Name</Text>
                    <TextInput style={styles.input} value={editProfFatherName} onChangeText={setEditProfFatherName} />
                    <Text style={styles.label}>Father's Occupation</Text>
                    <TextInput style={styles.input} value={editProfFatherOcc} onChangeText={setEditProfFatherOcc} />
                    <Text style={styles.label}>Mother's Name</Text>
                    <TextInput style={styles.input} value={editProfMotherName} onChangeText={setEditProfMotherName} />
                    <Text style={styles.label}>Mother's Occupation</Text>
                    <TextInput style={styles.input} value={editProfMotherOcc} onChangeText={setEditProfMotherOcc} />
                    <RichSiblingsEditor siblings={editProfSiblings} onChange={setEditProfSiblings} />
                    <ExtendedBiodataEditor
                      values={editProfExtended}
                      onChange={(patch) => setEditProfExtended((prev) => ({ ...prev, ...patch }))}
                    />

                    <Text style={[styles.label, { marginTop: 10 }]}>Partner Preferences</Text>
                    <TextInput
                      style={[styles.input, styles.textArea]}
                      value={editProfPartnerPref}
                      onChangeText={setEditProfPartnerPref}
                      multiline
                    />
                  </View>
                ) : (
                  <View>
                    {/* Photos Section */}
                    {loadingImages ? (
                      <View style={styles.photosLoadingBox}>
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
                          <Image source={{ uri: profileImages[currentImageIndex]?.signedUrl }} style={styles.mainPhoto} contentFit="cover" />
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
                          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.thumbnailRow}>
                            {profileImages.map((img, idx) => (
                              <TouchableOpacity key={idx} onPress={() => setCurrentImageIndex(idx)} style={[styles.thumbnailWrapper, currentImageIndex === idx && styles.thumbnailWrapperActive]}>
                                <Image source={{ uri: img.signedUrl }} style={styles.thumbnail} contentFit="cover" />
                              </TouchableOpacity>
                            ))}
                          </ScrollView>
                        )}
                        <Text style={styles.photoCountText}>{currentImageIndex + 1} / {profileImages.length}</Text>
                      </View>
                    ) : (
                      <View style={styles.noPhotoBox}>
                        <Text style={{ fontSize: 40 }}>👤</Text>
                        <Text style={styles.photosLoadingText}>No photos uploaded</Text>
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

                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Full Name</Text>
                      <Text style={styles.detailValue}>{selectedProfile.full_name}</Text>
                    </View>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Gender</Text>
                      <Text style={styles.detailValue}>{selectedProfile.gender}</Text>
                    </View>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Date of Birth</Text>
                      <Text style={styles.detailValue}>{selectedProfile.dob}</Text>
                    </View>
                    {!!selectedProfile.time_of_birth && (
                      <View style={styles.detailRow}>
                        <Text style={styles.detailLabel}>Time of Birth</Text>
                        <Text style={styles.detailValue}>{formatDisplayTime(selectedProfile.time_of_birth)}</Text>
                      </View>
                    )}
                    {!!selectedProfile.place_of_birth && (
                      <View style={styles.detailRow}>
                        <Text style={styles.detailLabel}>Place of Birth</Text>
                        <Text style={styles.detailValue}>{selectedProfile.place_of_birth}</Text>
                      </View>
                    )}
                    {!!selectedProfile.marital_status && (
                      <View style={styles.detailRow}>
                        <Text style={styles.detailLabel}>Marital Status</Text>
                        <Text style={styles.detailValue}>{selectedProfile.marital_status}</Text>
                      </View>
                    )}
                    {!!selectedProfile.height && (
                      <View style={styles.detailRow}>
                        <Text style={styles.detailLabel}>Height</Text>
                        <Text style={styles.detailValue}>{selectedProfile.height}</Text>
                      </View>
                    )}
                    {!!selectedProfile.complexion && (
                      <View style={styles.detailRow}>
                        <Text style={styles.detailLabel}>Complexion</Text>
                        <Text style={styles.detailValue}>{selectedProfile.complexion}</Text>
                      </View>
                    )}
                    {!!selectedProfile.blood_group && (
                      <View style={styles.detailRow}>
                        <Text style={styles.detailLabel}>Blood Group</Text>
                        <Text style={styles.detailValue}>{selectedProfile.blood_group}</Text>
                      </View>
                    )}
                    {!!selectedProfile.diet && (
                      <View style={styles.detailRow}>
                        <Text style={styles.detailLabel}>Diet</Text>
                        <Text style={styles.detailValue}>{selectedProfile.diet}</Text>
                      </View>
                    )}
                    {!!selectedProfile.languages && (
                      <View style={styles.detailRow}>
                        <Text style={styles.detailLabel}>Languages</Text>
                        <Text style={styles.detailValue}>{selectedProfile.languages}</Text>
                      </View>
                    )}
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Caste / Community</Text>
                      <Text style={styles.detailValue}>{selectedProfile.community || 'Not specified'}</Text>
                    </View>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Location</Text>
                      <Text style={styles.detailValue}>{selectedProfile.current_place || 'Not specified'}</Text>
                    </View>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Native Place</Text>
                      <Text style={styles.detailValue}>{selectedProfile.native_place || 'Not specified'}</Text>
                    </View>
                    {!!selectedProfile.education && (
                      <View style={styles.detailRow}>
                        <Text style={styles.detailLabel}>Education</Text>
                        <Text style={styles.detailValue}>{selectedProfile.education}</Text>
                      </View>
                    )}
                    {!!selectedProfile.college && (
                      <View style={styles.detailRow}>
                        <Text style={styles.detailLabel}>College</Text>
                        <Text style={styles.detailValue}>{selectedProfile.college}</Text>
                      </View>
                    )}
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Occupation</Text>
                      <Text style={styles.detailValue}>{selectedProfile.occupation || 'Not specified'}</Text>
                    </View>
                    {!!selectedProfile.employer && (
                      <View style={styles.detailRow}>
                        <Text style={styles.detailLabel}>Employer</Text>
                        <Text style={styles.detailValue}>{selectedProfile.employer}</Text>
                      </View>
                    )}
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
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Email</Text>
                      <Text style={styles.detailValue}>{selectedProfile.email || 'Not specified'}</Text>
                    </View>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Phone</Text>
                      <Text style={styles.detailValue}>{selectedProfile.phone || 'Not specified'}</Text>
                    </View>
                    {!!selectedProfile.contact_person && (
                      <View style={styles.detailRow}>
                        <Text style={styles.detailLabel}>Contact Person</Text>
                        <Text style={styles.detailValue}>{selectedProfile.contact_person}</Text>
                      </View>
                    )}
                    {!!selectedProfile.address && (
                      <View style={styles.detailRow}>
                        <Text style={styles.detailLabel}>Address</Text>
                        <Text style={styles.detailValue}>{selectedProfile.address}</Text>
                      </View>
                    )}
                    {!!selectedProfile.about_me && (
                      <View style={styles.detailRow}>
                        <Text style={styles.detailLabel}>About Me</Text>
                        <Text style={styles.detailValue}>{selectedProfile.about_me}</Text>
                      </View>
                    )}
                    {!!selectedProfile.partner_preferences && (
                      <View style={styles.detailRow}>
                        <Text style={styles.detailLabel}>Partner Preferences</Text>
                        <Text style={styles.detailValue}>{selectedProfile.partner_preferences}</Text>
                      </View>
                    )}
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Status</Text>
                      <View style={[styles.statusBadge, selectedProfile.status === 'approved' && styles.statusApproved, selectedProfile.status === 'rejected' && styles.statusRejected]}>
                        <Text style={styles.statusText}>{selectedProfile.status.toUpperCase()}</Text>
                      </View>
                    </View>

                    {selectedProfile.last_password && (
                      <View style={styles.credentialBox}>
                        <Text style={styles.credentialTitle}>🔑 Account Password</Text>
                        <Text style={styles.credentialText}>Plain Password: {selectedProfile.last_password}</Text>
                      </View>
                    )}

                    {selectedProfile.rejection_reason && (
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
                    <View style={[styles.actionRow, { marginBottom: 10 }]}>
                      <TouchableOpacity
                        style={styles.approveBtn}
                        onPress={() => {
                          setMemberPassword(selectedProfile.last_password || '');
                          setIsApproveProfVisible(true);
                        }}
                      >
                        <Text style={styles.approveBtnText}>✓ Approve Member</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                  <View style={styles.actionRow}>
                    <TouchableOpacity style={styles.deleteProfileBtn} onPress={handleDeleteProfile}>
                      <Text style={styles.deleteProfileBtnText}>Delete Member</Text>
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

      {/* Approve Profile Modal */}
      <Modal animationType="fade" transparent={true} visible={isApproveProfVisible} onRequestClose={() => setIsApproveProfVisible(false)}>
        <View style={styles.alertOverlay}>
          <View style={styles.alertCard}>
            <Text style={styles.alertTitle}>Approve Member Profile</Text>
            <Text style={styles.alertDesc}>Enter or verify the access password to issue to this member.</Text>
            <View style={styles.passwordInputContainer}>
              <TextInput
                style={styles.passwordInput}
                placeholder="Enter member password"
                placeholderTextColor="#999"
                secureTextEntry={!showApproveProfPassword}
                value={memberPassword}
                onChangeText={setMemberPassword}
                autoCapitalize="none"
              />
              <TouchableOpacity onPress={() => setShowApproveProfPassword(!showApproveProfPassword)} style={styles.eyeBtn}>
                <Text style={styles.eyeText}>{showApproveProfPassword ? '🙈' : '👁️'}</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.alertButtons}>
              <TouchableOpacity style={styles.alertCancel} onPress={() => { setIsApproveProfVisible(false); setMemberPassword(''); setShowApproveProfPassword(false); }}>
                <Text style={styles.alertCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.alertConfirm} onPress={handleApproveProfile}>
                <Text style={styles.alertConfirmText}>Approve Member ✓</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Support Ticket Detail Modal */}
      {selectedTicket && (
        <Modal
          animationType="slide"
          transparent={true}
          visible={!!selectedTicket}
          onRequestClose={() => setSelectedTicket(null)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Support Ticket Details</Text>
                <TouchableOpacity onPress={() => setSelectedTicket(null)}>
                  <Text style={styles.closeBtn}>✕</Text>
                </TouchableOpacity>
              </View>

              <ScrollView style={styles.modalScroll}>
                <View style={styles.detailBox}>
                  <Text style={styles.detailLabel}>Subject</Text>
                  <Text style={styles.detailValueText}>{selectedTicket.subject}</Text>

                  <Text style={styles.detailLabel}>From (Name)</Text>
                  <Text style={styles.detailValueText}>{selectedTicket.name}</Text>

                  <Text style={styles.detailLabel}>Email Address</Text>
                  <Text style={styles.detailValueText}>{selectedTicket.email}</Text>

                  {selectedTicket.phone && (
                    <>
                      <Text style={styles.detailLabel}>Phone Number</Text>
                      <Text style={styles.detailValueText}>{selectedTicket.phone}</Text>
                    </>
                  )}

                  <Text style={styles.detailLabel}>Date Submitted</Text>
                  <Text style={styles.detailValueText}>
                    {new Date(selectedTicket.created_at).toLocaleString()}
                  </Text>

                  <Text style={styles.detailLabel}>Message</Text>
                  <View style={styles.messageBox}>
                    <Text style={styles.messageText}>{selectedTicket.message}</Text>
                  </View>

                  <Text style={styles.detailLabel}>Ticket Status</Text>
                  <View
                    style={[
                      styles.statusBadgeDetail,
                      selectedTicket.status === 'resolved' ? styles.statusApproved : styles.statusPendingText,
                    ]}
                  >
                    <Text style={styles.statusText}>{selectedTicket.status.toUpperCase()}</Text>
                  </View>

                  <View style={styles.modalActionRow}>
                    {selectedTicket.status === 'pending' ? (
                      <TouchableOpacity
                        style={styles.approveBtn}
                        onPress={async () => {
                          const { error } = await supabase
                            .from('support_tickets')
                            .update({ status: 'resolved' })
                            .eq('id', selectedTicket.id);
                          if (error) {
                            Alert.alert('Error', error.message);
                          } else {
                            Alert.alert('Success', 'Ticket marked as resolved.');
                            setSelectedTicket(null);
                            fetchMasterData();
                          }
                        }}
                      >
                        <Text style={styles.approveBtnText}>Mark as Resolved</Text>
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity
                        style={[styles.approveBtn, { backgroundColor: '#808080' }]}
                        onPress={async () => {
                          const { error } = await supabase
                            .from('support_tickets')
                            .update({ status: 'pending' })
                            .eq('id', selectedTicket.id);
                          if (error) {
                            Alert.alert('Error', error.message);
                          } else {
                            Alert.alert('Success', 'Ticket marked as pending (Re-opened).');
                            setSelectedTicket(null);
                            fetchMasterData();
                          }
                        }}
                      >
                        <Text style={styles.approveBtnText}>Mark as Pending</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              </ScrollView>
            </View>
          </View>
        </Modal>
      )}

      {/* Community Edit Modal */}
      {editingCommunity && (
        <Modal
          animationType="fade"
          transparent={true}
          visible={!!editingCommunity}
          onRequestClose={() => setEditingCommunity(null)}
        >
          <View style={styles.alertOverlay}>
            <View style={styles.alertCard}>
              <Text style={styles.alertTitle}>Edit Community</Text>
              <Text style={styles.label}>Community Name</Text>
              <TextInput
                style={styles.input}
                value={editCommName}
                onChangeText={setEditCommName}
                placeholder="Community name"
                placeholderTextColor="#999"
              />
              <Text style={styles.label}>Sort Order</Text>
              <TextInput
                style={styles.input}
                value={editCommSortOrder}
                onChangeText={setEditCommSortOrder}
                keyboardType="numeric"
              />
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <Text style={{ fontSize: 14, fontWeight: '600', color: '#2C1B1F' }}>Active</Text>
                <Switch
                  value={editCommActive}
                  onValueChange={setEditCommActive}
                  trackColor={{ false: '#DFD6CE', true: '#86EFAC' }}
                  thumbColor={editCommActive ? '#15803D' : '#F4F3F4'}
                />
              </View>
              <View style={styles.alertButtons}>
                <TouchableOpacity style={styles.alertCancel} onPress={() => setEditingCommunity(null)}>
                  <Text style={styles.alertCancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.alertConfirm} onPress={handleSaveCommunityEdit} disabled={savingCommunity}>
                  <Text style={styles.alertConfirmText}>{savingCommunity ? 'Saving...' : 'Save'}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}

      {/* Biodata Download Detail Modal */}
      {selectedBiodata && (
        <Modal
          animationType="slide"
          transparent={true}
          visible={!!selectedBiodata}
          onRequestClose={() => setSelectedBiodata(null)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Biodata Submission</Text>
                <TouchableOpacity onPress={() => setSelectedBiodata(null)}>
                  <Text style={styles.closeBtn}>✕</Text>
                </TouchableOpacity>
              </View>
              <ScrollView style={styles.modalScroll} contentContainerStyle={{ paddingBottom: 30 }}>
                <View style={styles.detailRow}><Text style={styles.detailLabel}>Full Name</Text><Text style={styles.detailValue}>{selectedBiodata.full_name}</Text></View>
                {!!selectedBiodata.gender && <View style={styles.detailRow}><Text style={styles.detailLabel}>Gender</Text><Text style={styles.detailValue}>{selectedBiodata.gender}</Text></View>}
                {!!selectedBiodata.dob && <View style={styles.detailRow}><Text style={styles.detailLabel}>DOB</Text><Text style={styles.detailValue}>{selectedBiodata.dob}</Text></View>}
                {!!selectedBiodata.caste && <View style={styles.detailRow}><Text style={styles.detailLabel}>Caste / Community</Text><Text style={styles.detailValue}>{selectedBiodata.caste}</Text></View>}
                {!!selectedBiodata.phone && <View style={styles.detailRow}><Text style={styles.detailLabel}>Phone</Text><Text style={styles.detailValue}>{selectedBiodata.phone}</Text></View>}
                {!!selectedBiodata.email && <View style={styles.detailRow}><Text style={styles.detailLabel}>Email</Text><Text style={styles.detailValue}>{selectedBiodata.email}</Text></View>}
                {!!selectedBiodata.working_city && <View style={styles.detailRow}><Text style={styles.detailLabel}>Working City</Text><Text style={styles.detailValue}>{selectedBiodata.working_city}</Text></View>}
                {!!selectedBiodata.native_place && <View style={styles.detailRow}><Text style={styles.detailLabel}>Native Place</Text><Text style={styles.detailValue}>{selectedBiodata.native_place}</Text></View>}
                {!!selectedBiodata.qualification && <View style={styles.detailRow}><Text style={styles.detailLabel}>Qualification</Text><Text style={styles.detailValue}>{selectedBiodata.qualification}</Text></View>}
                {!!selectedBiodata.occupation && <View style={styles.detailRow}><Text style={styles.detailLabel}>Occupation</Text><Text style={styles.detailValue}>{selectedBiodata.occupation}</Text></View>}
                {!!selectedBiodata.annual_income && <View style={styles.detailRow}><Text style={styles.detailLabel}>Annual Income</Text><Text style={styles.detailValue}>{selectedBiodata.annual_income}</Text></View>}
                {!!selectedBiodata.father_name && <View style={styles.detailRow}><Text style={styles.detailLabel}>Father</Text><Text style={styles.detailValue}>{selectedBiodata.father_name}</Text></View>}
                {!!selectedBiodata.mother_name && <View style={styles.detailRow}><Text style={styles.detailLabel}>Mother</Text><Text style={styles.detailValue}>{selectedBiodata.mother_name}</Text></View>}
                <View style={styles.detailRow}><Text style={styles.detailLabel}>Template</Text><Text style={styles.detailValue}>{selectedBiodata.template_id}</Text></View>
                <View style={styles.detailRow}><Text style={styles.detailLabel}>Downloads</Text><Text style={styles.detailValue}>{selectedBiodata.download_count ?? 1}</Text></View>
                <View style={styles.detailRow}><Text style={styles.detailLabel}>Created</Text><Text style={styles.detailValue}>{new Date(selectedBiodata.created_at).toLocaleString()}</Text></View>
              </ScrollView>
            </View>
          </View>
        </Modal>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FAF7F2',
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FAF7F2',
  },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#EFEAE2',
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  logoText: {
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontSize: 22,
    fontWeight: 'bold',
    color: '#2C1B1F',
  },
  subtitle: {
    fontSize: 12,
    color: '#8B1E3F',
    fontWeight: '600',
    marginTop: 2,
  },
  signOutBtn: {
    borderWidth: 1,
    borderColor: '#E3CFCF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  signOutBtnText: {
    color: '#B23B3B',
    fontSize: 12,
    fontWeight: '600',
  },
  tabContainer: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EFEAE2',
    maxHeight: 48,
  },
  tabScrollContent: {
    paddingHorizontal: 10,
    height: 48,
  },
  tabButton: {
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabButtonActive: {
    borderBottomColor: '#8B1E3F',
  },
  tabButtonText: {
    fontSize: 12,
    color: '#998E90',
    fontWeight: '600',
  },
  tabButtonTextActive: {
    color: '#8B1E3F',
  },
  listContent: {
    padding: 16,
    paddingBottom: 20,
  },
  listItem: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#EFEAE2',
    padding: 16,
    marginBottom: 12,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  nameText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#2C1B1F',
  },
  subText: {
    fontSize: 12,
    color: '#706064',
    marginTop: 4,
  },
  bureauBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#8B1E3F',
    marginTop: 6,
  },
  rightInfo: {
    alignItems: 'flex-end',
    gap: 8,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: '#FFF2E0',
  },
  statusApproved: {
    backgroundColor: '#E8F5E9',
  },
  statusRejected: {
    backgroundColor: '#FFEBEE',
  },
  statusText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#E65100',
  },
  viewLink: {
    fontSize: 13,
    color: '#8B1E3F',
    fontWeight: '600',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },
  emptyText: {
    fontSize: 14,
    color: '#998E90',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 24,
    maxHeight: '90%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  modalTitle: {
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontSize: 20,
    fontWeight: '700',
    color: '#2C1B1F',
  },
  closeBtn: {
    fontSize: 18,
    color: '#706064',
    padding: 4,
  },
  modalScroll: {
    marginBottom: 24,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#FAF8F5',
  },
  detailLabel: {
    fontSize: 13,
    color: '#998E90',
  },
  detailValue: {
    fontSize: 14,
    color: '#2C1B1F',
    fontWeight: '600',
    flexShrink: 1,
    textAlign: 'right',
    paddingLeft: 12,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 12,
  },
  actionColumn: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: Platform.OS === 'ios' ? 34 : 20,
    borderTopWidth: 1,
    borderTopColor: '#EFEAE2',
    backgroundColor: '#FFFFFF',
  },
  rejectBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E3CFCF',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  rejectBtnText: {
    color: '#B23B3B',
    fontWeight: '600',
    fontSize: 14,
  },
  approveBtn: {
    flex: 2,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#2E7D32',
    alignItems: 'center',
    justifyContent: 'center',
  },
  approveBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 14,
  },
  deleteProfileBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E3CFCF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteProfileBtnText: {
    color: '#B23B3B',
    fontWeight: '600',
    fontSize: 14,
  },
  editProfileBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#8B1E3F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  editProfileBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 14,
  },
  cancelEditBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E6E0D5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelEditBtnText: {
    color: '#706064',
    fontSize: 14,
    fontWeight: '600',
  },
  saveProfileBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#2E7D32',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveProfileBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  editForm: {
    paddingBottom: 20,
  },
  credentialBox: {
    backgroundColor: '#F4F9F4',
    borderColor: '#C8E6C9',
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginTop: 16,
  },
  credentialTitle: {
    color: '#2E7D32',
    fontWeight: '700',
    fontSize: 13,
  },
  credentialText: {
    color: '#1B5E20',
    fontSize: 13,
    marginTop: 4,
  },
  rejectionBox: {
    backgroundColor: '#FDF5F5',
    borderColor: '#FFCDD2',
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginTop: 16,
  },
  rejectionTitle: {
    color: '#D32F2F',
    fontWeight: '700',
    fontSize: 13,
  },
  rejectionText: {
    color: '#B71C1C',
    fontSize: 13,
    marginTop: 4,
  },
  alertOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  alertCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    width: '100%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 5,
  },
  alertTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#2C1B1F',
    marginBottom: 8,
  },
  alertDesc: {
    fontSize: 13,
    color: '#706064',
    lineHeight: 18,
    marginBottom: 16,
  },
  alertInput: {
    height: 46,
    borderWidth: 1,
    borderColor: '#E6E0D5',
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 15,
    backgroundColor: '#FCFAF6',
    marginBottom: 20,
  },
  alertButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
  },
  alertCancel: {
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  alertCancelText: {
    color: '#998E90',
    fontSize: 14,
    fontWeight: '600',
  },
  alertConfirm: {
    backgroundColor: '#2E7D32',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
  },
  alertConfirmText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  // Photo styles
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
  photosLoadingBox: { height: 160, alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: '#FAF7F2', borderRadius: 16, marginBottom: 16 },
  photosLoadingText: { fontSize: 13, color: '#998E90' },
  mainPhoto: { width: '100%', height: 240, borderRadius: 16, backgroundColor: '#F0EAE5' },
  thumbnailRow: { marginTop: 10 },
  thumbnailWrapper: { width: 56, height: 56, borderRadius: 8, overflow: 'hidden', marginRight: 8, borderWidth: 2, borderColor: 'transparent' },
  thumbnailWrapperActive: { borderColor: '#8B1E3F' },
  thumbnail: { width: '100%', height: '100%' },
  photoCountText: { fontSize: 11, color: '#998E90', marginTop: 6, textAlign: 'center' },
  noPhotoBox: { height: 120, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FAF5EE', borderRadius: 16, marginBottom: 16, borderWidth: 1, borderColor: '#EFEAE2' },
  scrollContent: {
    padding: 20,
  },
  addCommCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: '#EFEAE2',
    marginBottom: 20,
  },
  addCommBtn: {
    height: 46,
    backgroundColor: '#8B1E3F',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  addCommBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  commListCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: '#EFEAE2',
  },
  commListItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#FAF8F5',
  },
  commNameText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#2C1B1F',
  },
  commSlugText: {
    fontSize: 11,
    color: '#998E90',
    marginTop: 2,
  },
  toggleBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  toggleBtnActive: {
    backgroundColor: '#E8F5E9',
  },
  toggleBtnInactive: {
    backgroundColor: '#FFEBEE',
  },
  toggleBtnText: {
    fontSize: 11,
    fontWeight: '600',
  },
  createCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: '#EFEAE2',
  },
  cardTitle: {
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontSize: 18,
    fontWeight: '700',
    color: '#2C1B1F',
    marginBottom: 20,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: '#706064',
    marginBottom: 6,
    textTransform: 'uppercase',
  },
  secDesc: {
    fontSize: 12,
    color: '#998E90',
    marginBottom: 12,
  },
  input: {
    height: 46,
    borderWidth: 1,
    borderColor: '#E6E0D5',
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 14,
    backgroundColor: '#FCFAF6',
    marginBottom: 16,
    color: '#2C1B1F',
  },
  textArea: {
    height: 100,
    paddingTop: 10,
    textAlignVertical: 'top',
  },
  submitBtn: {
    height: 48,
    backgroundColor: '#8B1E3F',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  genderContainer: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  genderBtn: {
    flex: 1,
    height: 44,
    borderWidth: 1,
    borderColor: '#E6E0D5',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FCFAF6',
  },
  genderBtnActive: {
    borderColor: '#8B1E3F',
    backgroundColor: '#FDF7F8',
  },
  genderBtnText: {
    fontSize: 13,
    color: '#706064',
    fontWeight: '600',
  },
  genderBtnTextActive: {
    color: '#8B1E3F',
  },
  commGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  commChip: {
    backgroundColor: '#FCFAF6',
    borderWidth: 1,
    borderColor: '#EFEAE2',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
  },
  commChipActive: {
    backgroundColor: '#8B1E3F',
    borderColor: '#8B1E3F',
  },
  commChipText: {
    fontSize: 12,
    color: '#706064',
    fontWeight: '500',
  },
  commChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  burGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  burChip: {
    backgroundColor: '#FCFAF6',
    borderWidth: 1,
    borderColor: '#EFEAE2',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  burChipActive: {
    backgroundColor: '#8B1E3F',
    borderColor: '#8B1E3F',
  },
  burChipText: {
    fontSize: 13,
    color: '#706064',
    fontWeight: '600',
  },
  burChipTextActive: {
    color: '#FFFFFF',
  },
  errorText: {
    color: '#B23B3B',
    fontSize: 12,
  },
  labelApproved: {
    color: '#2E7D32',
  },
  labelRejected: {
    color: '#B23B3B',
  },
  labelPending: {
    color: '#E65100',
  },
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
  detailBox: {
    paddingBottom: 40,
  },
  detailValueText: {
    fontSize: 15,
    color: '#2C1B1F',
    fontWeight: '600',
  },
  messageBox: {
    backgroundColor: '#FAF5EE',
    borderWidth: 1,
    borderColor: '#EFEAE2',
    borderRadius: 12,
    padding: 16,
    marginTop: 6,
    marginBottom: 12,
  },
  messageText: {
    fontSize: 14,
    color: '#706064',
    lineHeight: 20,
  },
  statusBadgeDetail: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    alignSelf: 'flex-start',
    marginTop: 6,
    marginBottom: 16,
  },
  modalActionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  statusPendingText: {
    backgroundColor: '#FFF2E0',
  },
});
