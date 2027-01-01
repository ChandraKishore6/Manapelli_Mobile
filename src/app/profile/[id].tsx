import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Linking,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import { getCachedSignedUrl, getCachedSignedUrls } from '../../lib/photoCache';
import { ProfileGalleryModal } from '../../components/profile-gallery-modal';
import { maskPhoneNumber, maskEmail } from '../../lib/contactMask';
import { triggerInterestNotification, triggerInterestAcceptedNotification } from '../../lib/notifications';
import { formatSalary } from '../../lib/formatters';
import { formatDisplayTime, formatSiblingDisplay, type SiblingItem } from '../../lib/profile-constants';

interface ProfileDetail {
  id: string;
  full_name: string;
  dob: string;
  gender: string;
  height: string | null;
  education?: string | null;
  college?: string | null;
  occupation: string | null;
  employer?: string | null;
  current_place: string | null;
  native_place: string | null;
  community: string | null;
  community_other?: string | null;
  salary: number | null;
  salary_currency: string;
  father_name: string | null;
  father_occupation: string | null;
  mother_name: string | null;
  mother_occupation: string | null;
  siblings_count: number | null;
  siblings: SiblingItem[] | null;
  brothers?: string | null;
  sisters?: string | null;
  family_values?: string | null;
  family_status?: string | null;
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
  contact_person?: string | null;
  address?: string | null;
  partner_preferences: string | null;
  email: string | null;
  phone: string | null;
  cover_image_path: string | null;
}

interface ProfileImage {
  id: string;
  storage_path: string;
  is_cover: boolean;
  sort_order: number;
  signed_url?: string | null;
}

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const STORAGE_URL = 'https://npvmvqminzgbuxibonta.supabase.co/storage/v1/object/public/profile-images/';

interface ProfileDetailScreenProps {
  id?: string;
  onBack?: () => void;
  onOpenChat?: (peerProfileId: string) => void;
}

export default function ProfileDetailScreen({ id: propId, onBack: propOnBack, onOpenChat }: ProfileDetailScreenProps) {
  const insets = useSafeAreaInsets();
  const { profile: myProfile } = useAuth();
  const params = useLocalSearchParams();
  const id = propId || (params.id as string);
  const router = useRouter();
  const handleBack = propOnBack || (() => router.back());
  const handleOpenChat = (peerId: string) =>
    onOpenChat ? onOpenChat(peerId) : router.push(`/chat/${peerId}` as any);
  
  const scrollViewRef = useRef<ScrollView>(null);
  const [profile, setProfile] = useState<ProfileDetail | null>(null);
  const [images, setImages] = useState<ProfileImage[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [signedCoverUrl, setSignedCoverUrl] = useState<string | null>(null);
  const [isFavorite, setIsFavorite] = useState(false);
  const [favoriteLoading, setFavoriteLoading] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [galleryVisible, setGalleryVisible] = useState(false);
  const [interestStatus, setInterestStatus] = useState<'pending' | 'accepted' | 'declined' | null>(null);
  const [interestId, setInterestId] = useState<string | null>(null);
  const [isInterestSender, setIsInterestSender] = useState(false);
  const [interestLoading, setInterestLoading] = useState(false);

  const fetchProfileDetails = async () => {
    if (!id) return;
    setLoading(true);
    setProfile(null);
    setImages([]);
    setSignedCoverUrl(null);
    setActiveImageIndex(0);
    setInterestStatus(null);
    setInterestId(null);
    setIsInterestSender(false);
    setGalleryVisible(false);
    try {
      // 1. Fetch full profile details via SECURITY DEFINER RPC (respects bureau/block/community RLS)
      const { data: profileData, error: profileError } = await supabase
        .rpc('get_peer_profile_full', { _id: id })
        .maybeSingle();

      let fetchedCoverPath: string | null = null;
      if (profileError) {
        console.error('Error fetching profile detail:', profileError.message);
      } else if (profileData) {
        const pData = profileData as ProfileDetail;
        setProfile(pData);
        fetchedCoverPath = pData.cover_image_path || null;
        
        // Fetch 24h cached signed URL for cover image
        if (pData.cover_image_path) {
          const coverUrl = await getCachedSignedUrl(pData.cover_image_path);
          setSignedCoverUrl(coverUrl);
        }
      }

      // 2. Fetch all profile images from profile_images table (note: profiles has no image_paths column)
      const { data: imagesData } = await supabase
        .from('profile_images')
        .select('*')
        .eq('profile_id', id)
        .order('sort_order', { ascending: true });

      const allPaths: string[] = [];

      // Add cover_image_path if present
      if (fetchedCoverPath) {
        allPaths.push(fetchedCoverPath);
      }

      // Add profile_images table paths if present
      if (imagesData && Array.isArray(imagesData)) {
        imagesData.forEach((img: ProfileImage) => {
          if (img.storage_path && !allPaths.includes(img.storage_path)) {
            allPaths.push(img.storage_path);
          }
        });
      }

      if (allPaths.length > 0) {
        const urlMap = await getCachedSignedUrls(allPaths);
        const imagesWithUrls: ProfileImage[] = allPaths.map((path, idx) => ({
          id: `img-${idx}`,
          storage_path: path,
          is_cover: idx === 0 || path === fetchedCoverPath,
          sort_order: idx,
          signed_url: urlMap[path] || null,
        }));
        setImages(imagesWithUrls);
      } else {
        setImages([]);
      }

      // 3. Log profile view into profile_views table automatically
      const { data: meUser } = await supabase.auth.getUser();
      if (meUser?.user) {
        const { data: myProf } = await supabase
          .from('profiles')
          .select('id')
          .eq('user_id', meUser.user.id)
          .maybeSingle();

        if (myProf) {
          if (myProf.id !== id) {
            try {
              await supabase.from('profile_views').insert({
                viewer_profile_id: myProf.id,
                viewed_profile_id: id,
              });
            } catch {}
          }

          // Fetch interest status
          const { data: intRow } = await supabase
            .from('interests')
            .select('id, status, sender_profile_id')
            .or(`and(sender_profile_id.eq.${myProf.id},receiver_profile_id.eq.${id}),and(sender_profile_id.eq.${id},receiver_profile_id.eq.${myProf.id})`)
            .maybeSingle();

          if (intRow) {
            setInterestStatus(intRow.status);
            setInterestId(intRow.id);
            setIsInterestSender(intRow.sender_profile_id === myProf.id);
          }
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleExpressInterest = async () => {
    if (!id || interestLoading) return;
    setInterestLoading(true);
    try {
      const { data: meUser } = await supabase.auth.getUser();
      if (!meUser?.user) return;
      const { data: myProf } = await supabase.from('profiles').select('id, full_name').eq('user_id', meUser.user.id).maybeSingle();
      if (!myProf?.id) return;

      if (interestStatus === 'pending' && !isInterestSender && interestId) {
        // Accept interest
        const { error } = await supabase
          .from('interests')
          .update({ status: 'accepted', updated_at: new Date().toISOString() })
          .eq('id', interestId);

        if (error) throw error;
        setInterestStatus('accepted');
        Alert.alert('Interest Accepted 🎉', 'You can now start chatting with this candidate!');
        triggerInterestAcceptedNotification(id as string, (myProf as any)?.full_name || 'Someone', myProf.id);
      } else if (!interestStatus) {
        // Send interest
        const { data: inserted, error } = await supabase
          .from('interests')
          .insert({
            sender_profile_id: myProf.id,
            receiver_profile_id: id,
            status: 'pending',
          })
          .select()
          .single();

        if (error) throw error;
        setInterestStatus('pending');
        setIsInterestSender(true);
        setInterestId(inserted.id);
        Alert.alert('Success 🎉', 'Interest expressed successfully!');
        triggerInterestNotification(id as string, (myProf as any)?.full_name || 'Someone', myProf.id);
      }
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not express interest.');
    } finally {
      setInterestLoading(false);
    }
  };

  const checkFavoriteStatus = async () => {
    if (!id) return;
    try {
      const { data: meUser } = await supabase.auth.getUser();
      if (!meUser?.user) return;
      const { data } = await supabase
        .from('favorites')
        .select('id')
        .eq('user_id', meUser.user.id)
        .eq('profile_id', id)
        .limit(1);
      if (data && data.length > 0) {
        setIsFavorite(true);
      } else {
        setIsFavorite(false);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const toggleFavorite = async () => {
    if (!id || favoriteLoading) return;
    setFavoriteLoading(true);
    try {
      const { data: meUser } = await supabase.auth.getUser();
      if (!meUser?.user) return;
      if (isFavorite) {
        const { error } = await supabase
          .from('favorites')
          .delete()
          .eq('user_id', meUser.user.id)
          .eq('profile_id', id);
        if (!error) {
          setIsFavorite(false);
        } else {
          Alert.alert('Error', error.message);
        }
      } else {
        const { error } = await supabase
          .from('favorites')
          .insert({
            user_id: meUser.user.id,
            profile_id: id,
          });
        if (!error) {
          setIsFavorite(true);
        } else {
          Alert.alert('Error', error.message);
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setFavoriteLoading(false);
    }
  };

  const handleBlockUser = async () => {
    Alert.alert(
      'Block User',
      'Are you sure you want to block this user? They will be permanently removed from your feed and matches, and you will not see their profile again.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Block User',
          style: 'destructive',
          onPress: async () => {
            setBlocking(true);
            try {
              if (!myProfile?.id) {
                Alert.alert('Error', 'Unable to verify your profile. Please try again.');
                return;
              }
              const { error } = await supabase
                .from('user_blocks')
                .upsert(
                  { blocker_profile_id: myProfile.id, blocked_profile_id: id },
                  { onConflict: 'blocker_profile_id,blocked_profile_id' },
                );

              if (error) {
                Alert.alert('Error', error.message);
                return;
              }

              Alert.alert('Blocked', 'This user has been blocked and will no longer appear in your matches or messages.');
              handleBack();
            } catch (err: any) {
              Alert.alert('Error', err.message || 'An error occurred.');
            } finally {
              setBlocking(false);
            }
          }
        }
      ]
    );
  };

  const handleReportUser = () => {
    Alert.alert(
      'Report Profile',
      'Choose a reason for reporting this profile:',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Inappropriate Photos', onPress: () => submitReport('Inappropriate Photos') },
        { text: 'Fake Profile / Spam', onPress: () => submitReport('Fake Profile / Spam') },
        { text: 'Abusive Language / Behavior', onPress: () => submitReport('Abusive Language / Behavior') },
        { text: 'Other', onPress: () => submitReport('Other / Unspecified') },
      ]
    );
  };

  const submitReport = async (reason: string) => {
    setReporting(true);
    try {
      if (!myProfile?.id) {
        Alert.alert('Error', 'Unable to verify your profile. Please try again.');
        return;
      }

      const { error: reportError } = await supabase
        .from('user_reports')
        .insert({
          reporter_profile_id: myProfile.id,
          reported_profile_id: id,
          reason,
          status: 'pending',
        });

      if (reportError) {
        Alert.alert('Error', reportError.message);
        return;
      }

      const { error: blockError } = await supabase
        .from('user_blocks')
        .upsert(
          { blocker_profile_id: myProfile.id, blocked_profile_id: id },
          { onConflict: 'blocker_profile_id,blocked_profile_id' },
        );

      Alert.alert(
        'Report Submitted',
        blockError
          ? 'Your report was submitted for review. Please also tap Block User to hide this profile immediately.'
          : 'Thank you. This profile has been reported and blocked. Our moderation team will review this report and take action within 24 hours.',
      );
      handleBack();
    } catch (err: any) {
      Alert.alert('Error', err.message || 'An error occurred.');
    } finally {
      setReporting(false);
    }
  };

  const handleShareProposal = async () => {
    if (!profile) return;
    const ageStr = profile.dob ? calculateAge(profile.dob) : null;
    const proposalUrl = `https://manapelli.in/p/${id}`;
    
    const shareText = `💍 *ManaPelli Matrimonial Proposal*\n\n👤 *Candidate*: ${profile.full_name}${ageStr ? `, ${ageStr} Yrs` : ''}\n${profile.occupation ? `💼 *Profession*: ${profile.occupation}\n` : ''}${profile.current_place ? `📍 *Location*: ${profile.current_place}\n` : ''}${profile.community ? `🕌 *Community*: ${profile.community}\n` : ''}\n🔗 Click to view proposal & photos:\n${proposalUrl}`;

    try {
      await Share.share({
        message: shareText,
        url: proposalUrl,
        title: `ManaPelli Proposal - ${profile.full_name}`,
      });
    } catch {
      Linking.openURL(`https://wa.me/?text=${encodeURIComponent(shareText)}`);
    }
  };

  useEffect(() => {
    fetchProfileDetails();
    checkFavoriteStatus();
  }, [id]);

  const calculateAge = (dobString: string) => {
    if (!dobString) return '';
    const today = new Date();
    const birthDate = new Date(dobString);
    let age = today.getFullYear() - birthDate.getFullYear();
    const m = today.getMonth() - birthDate.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
      age--;
    }
    return age;
  };

  const formatDate = (dateString: string) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  };

  if (loading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#8B1E3F" />
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={styles.centerContainer}>
        <Text style={styles.errorText}>Profile not found or access denied.</Text>
        <TouchableOpacity style={styles.backButtonText} onPress={handleBack}>
          <Text style={styles.backLinkText}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const age = calculateAge(profile.dob);

  const displayedImages = images.length > 0
    ? images
    : (profile.cover_image_path
        ? [{ id: 'cover', storage_path: profile.cover_image_path, is_cover: true, sort_order: 0, signed_url: signedCoverUrl }]
        : []
      );

  const handleNextPhoto = () => {
    if (activeImageIndex < displayedImages.length - 1) {
      const nextIdx = activeImageIndex + 1;
      setActiveImageIndex(nextIdx);
      scrollViewRef.current?.scrollTo({ x: nextIdx * SCREEN_WIDTH, animated: true });
    }
  };

  const handlePrevPhoto = () => {
    if (activeImageIndex > 0) {
      const prevIdx = activeImageIndex - 1;
      setActiveImageIndex(prevIdx);
      scrollViewRef.current?.scrollTo({ x: prevIdx * SCREEN_WIDTH, animated: true });
    }
  };

  const handleSignOut = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out of ManaPelli?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: async () => {
          await supabase.auth.signOut();
          if (propOnBack) propOnBack();
        } 
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={handleBack} style={styles.backButton}>
          <Text style={styles.backArrow}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {profile.full_name}'s Biodata
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <TouchableOpacity onPress={toggleFavorite} style={styles.favoriteHeaderBtn} disabled={favoriteLoading}>
            <Text style={styles.favoriteHeaderBtnText}>{isFavorite ? '❤️' : '🤍'}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={handleSignOut} style={styles.signOutHeaderBtn}>
            <Text style={styles.signOutHeaderText}>Log Out</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom + 30, 60) }]}>
        {/* Images Carousel */}
        <View style={styles.carouselContainer}>
          {displayedImages.length > 0 ? (
            <View style={{ position: 'relative', width: '100%', height: 420 }}>
              <ScrollView
                ref={scrollViewRef}
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                onScroll={(event) => {
                  const slideSize = event.nativeEvent.layoutMeasurement.width;
                  if (slideSize > 0) {
                    const index = event.nativeEvent.contentOffset.x / slideSize;
                    setActiveImageIndex(Math.round(index));
                  }
                }}
                scrollEventThrottle={200}
              >
                {displayedImages.map((img) => (
                  <Image
                    key={img.id}
                    source={{ uri: img.signed_url || '' }}
                    style={styles.carouselImage}
                    contentFit="cover"
                    contentPosition="top center"
                  />
                ))}
              </ScrollView>

              {/* Prev / Next Arrow Overlays */}
              {displayedImages.length > 1 && (
                <>
                  {activeImageIndex > 0 && (
                    <TouchableOpacity
                      style={[styles.arrowOverlay, styles.leftArrow]}
                      onPress={handlePrevPhoto}
                      activeOpacity={0.7}
                    >
                      <Text style={styles.arrowText}>‹</Text>
                    </TouchableOpacity>
                  )}
                  {activeImageIndex < displayedImages.length - 1 && (
                    <TouchableOpacity
                      style={[styles.arrowOverlay, styles.rightArrow]}
                      onPress={handleNextPhoto}
                      activeOpacity={0.7}
                    >
                      <Text style={styles.arrowText}>›</Text>
                    </TouchableOpacity>
                  )}
                </>
              )}
              
              {/* Pagination Dots */}
              {displayedImages.length > 1 && (
                <View style={styles.paginationContainer}>
                  {displayedImages.map((_, i) => (
                    <View
                      key={i}
                      style={[
                        styles.paginationDot,
                        i === activeImageIndex ? styles.activeDot : styles.inactiveDot,
                      ]}
                    />
                  ))}
                </View>
              )}

              {/* Protective Watermark Overlay */}
              <View style={{ position: 'absolute', bottom: 12, right: 12, backgroundColor: 'rgba(0, 0, 0, 0.65)', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10 }}>
                <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: 'bold' }}>ManaPelli ❤️ Official</Text>
              </View>

              {/* Expand Gallery Button */}
              <TouchableOpacity
                style={{ position: 'absolute', top: 12, right: 12, backgroundColor: 'rgba(0, 0, 0, 0.6)', width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' }}
                onPress={() => setGalleryVisible(true)}
              >
                <Text style={{ color: '#fff', fontSize: 14 }}>🔍</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={[styles.carouselImage, styles.placeholderImage]}>
              <Text style={styles.placeholderIcon}>❦</Text>
              <Text style={styles.placeholderText}>No Photos Available</Text>
            </View>
          )}

          <View style={styles.verifiedBadge}>
            <Text style={styles.verifiedText}>✓ Human Verified</Text>
          </View>
        </View>

        {/* Content Card */}
        <View style={styles.detailsCard}>
          <View style={styles.profileHeading}>
            <Text style={styles.fullName}>
              {profile.full_name}, <Text style={styles.age}>{age}</Text>
            </Text>
            <Text style={styles.occupationText}>
              {profile.occupation || 'Not specified'}
            </Text>
            <Text style={styles.communityText}>
              🌿 {profile.community || 'Community Not Specified'}
            </Text>
          </View>

          {/* Primary Social Actions: Send Message & Express Interest */}
          <View style={styles.primaryActionsRow}>
            <TouchableOpacity
              style={[
                styles.primaryActionBtn,
                interestStatus === 'accepted'
                  ? styles.primaryAcceptedBtn
                  : interestStatus === 'pending'
                  ? styles.primaryPendingBtn
                  : styles.primaryInterestBtn,
              ]}
              onPress={handleExpressInterest}
              disabled={interestLoading || (interestStatus === 'pending' && isInterestSender)}
            >
              <Text
                style={[
                  styles.primaryActionBtnText,
                  interestStatus === 'accepted'
                    ? styles.primaryAcceptedBtnText
                    : interestStatus === 'pending'
                    ? styles.primaryPendingBtnText
                    : styles.primaryInterestBtnText,
                ]}
              >
                {interestStatus === 'accepted'
                  ? '🎉 Connected'
                  : interestStatus === 'pending' && isInterestSender
                  ? '⏳ Interest Pending'
                  : interestStatus === 'pending' && !isInterestSender
                  ? '✓ Accept Interest'
                  : '💖 Express Interest'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.primaryActionBtn, styles.primaryChatBtn]}
              onPress={() => handleOpenChat(id)}
            >
              <Text style={styles.primaryChatBtnText}>💬 Send Message</Text>
            </TouchableOpacity>
          </View>

          {/* Section: About Me */}
          {profile.about_me ? (
            <View style={styles.section}>
              <Text style={styles.sectionHeader}>About Me</Text>
              <Text style={styles.preferencesText}>{profile.about_me}</Text>
            </View>
          ) : null}

          {/* Section: Personal & Birth Details */}
          <View style={styles.section}>
            <Text style={styles.sectionHeader}>Personal & Birth Details</Text>
            <View style={styles.grid}>
              <View style={styles.gridItem}>
                <Text style={styles.infoLabel}>Date of Birth</Text>
                <Text style={styles.infoValue}>{formatDate(profile.dob)}</Text>
              </View>
              <View style={styles.gridItem}>
                <Text style={styles.infoLabel}>Gender</Text>
                <Text style={styles.infoValue}>{profile.gender}</Text>
              </View>
              {profile.height ? (
                <View style={styles.gridItem}>
                  <Text style={styles.infoLabel}>Height</Text>
                  <Text style={styles.infoValue}>{profile.height}</Text>
                </View>
              ) : null}
              {profile.marital_status ? (
                <View style={styles.gridItem}>
                  <Text style={styles.infoLabel}>Marital Status</Text>
                  <Text style={styles.infoValue}>{profile.marital_status}</Text>
                </View>
              ) : null}
              {profile.complexion ? (
                <View style={styles.gridItem}>
                  <Text style={styles.infoLabel}>Complexion</Text>
                  <Text style={styles.infoValue}>{profile.complexion}</Text>
                </View>
              ) : null}
              {profile.blood_group ? (
                <View style={styles.gridItem}>
                  <Text style={styles.infoLabel}>Blood Group</Text>
                  <Text style={styles.infoValue}>{profile.blood_group}</Text>
                </View>
              ) : null}
              {profile.diet ? (
                <View style={styles.gridItem}>
                  <Text style={styles.infoLabel}>Diet</Text>
                  <Text style={styles.infoValue}>{profile.diet}</Text>
                </View>
              ) : null}
              {profile.languages ? (
                <View style={styles.gridItem}>
                  <Text style={styles.infoLabel}>Languages</Text>
                  <Text style={styles.infoValue}>{profile.languages}</Text>
                </View>
              ) : null}
              {profile.time_of_birth ? (
                <View style={styles.gridItem}>
                  <Text style={styles.infoLabel}>Time of Birth</Text>
                  <Text style={styles.infoValue}>{formatDisplayTime(profile.time_of_birth)}</Text>
                </View>
              ) : null}
              {profile.place_of_birth ? (
                <View style={styles.gridItem}>
                  <Text style={styles.infoLabel}>Place of Birth</Text>
                  <Text style={styles.infoValue}>{profile.place_of_birth}</Text>
                </View>
              ) : null}
              <View style={styles.gridItem}>
                <Text style={styles.infoLabel}>Lives In</Text>
                <Text style={styles.infoValue}>{profile.current_place || 'Not Specified'}</Text>
              </View>
              <View style={styles.gridItem}>
                <Text style={styles.infoLabel}>Native Place</Text>
                <Text style={styles.infoValue}>{profile.native_place || 'Not Specified'}</Text>
              </View>
            </View>
          </View>

          {/* Section: Education & Career */}
          <View style={styles.section}>
            <Text style={styles.sectionHeader}>Education & Career</Text>
            <View style={styles.grid}>
              {profile.education ? (
                <View style={styles.gridItem}>
                  <Text style={styles.infoLabel}>Highest Education</Text>
                  <Text style={styles.infoValue}>{profile.education}</Text>
                </View>
              ) : null}
              {profile.college ? (
                <View style={styles.gridItem}>
                  <Text style={styles.infoLabel}>College / University</Text>
                  <Text style={styles.infoValue}>{profile.college}</Text>
                </View>
              ) : null}
              <View style={styles.gridItem}>
                <Text style={styles.infoLabel}>Profession</Text>
                <Text style={styles.infoValue}>{profile.occupation || 'Not Specified'}</Text>
              </View>
              {profile.employer ? (
                <View style={styles.gridItem}>
                  <Text style={styles.infoLabel}>Employer / Company</Text>
                  <Text style={styles.infoValue}>{profile.employer}</Text>
                </View>
              ) : null}
              <View style={styles.gridItem}>
                <Text style={styles.infoLabel}>Annual Income</Text>
                <Text style={styles.infoValue}>
                  {formatSalary(profile.salary, profile.salary_currency) || 'Not Specified'}
                </Text>
              </View>
            </View>
          </View>

          {/* Section: Horoscope & Astrology (only if any field is filled) */}
          {(profile.religion || profile.gotra || profile.rashi || profile.nakshatra || profile.manglik) ? (
            <View style={styles.section}>
              <Text style={styles.sectionHeader}>Horoscope & Astrology</Text>
              <View style={styles.grid}>
                {profile.religion ? (
                  <View style={styles.gridItem}>
                    <Text style={styles.infoLabel}>Religion</Text>
                    <Text style={styles.infoValue}>{profile.religion}</Text>
                  </View>
                ) : null}
                {profile.gotra ? (
                  <View style={styles.gridItem}>
                    <Text style={styles.infoLabel}>Gotra / Gotram</Text>
                    <Text style={styles.infoValue}>{profile.gotra}</Text>
                  </View>
                ) : null}
                {profile.rashi ? (
                  <View style={styles.gridItem}>
                    <Text style={styles.infoLabel}>Rashi (Zodiac)</Text>
                    <Text style={styles.infoValue}>{profile.rashi}</Text>
                  </View>
                ) : null}
                {profile.nakshatra ? (
                  <View style={styles.gridItem}>
                    <Text style={styles.infoLabel}>Nakshatra</Text>
                    <Text style={styles.infoValue}>{profile.nakshatra}</Text>
                  </View>
                ) : null}
                {profile.manglik ? (
                  <View style={styles.gridItem}>
                    <Text style={styles.infoLabel}>Manglik Status</Text>
                    <Text style={styles.infoValue}>{profile.manglik}</Text>
                  </View>
                ) : null}
              </View>
            </View>
          ) : null}

          {/* Section: Family Details */}
          <View style={styles.section}>
            <Text style={styles.sectionHeader}>Family Details</Text>
            <View style={styles.grid}>
              <View style={styles.gridItem}>
                <Text style={styles.infoLabel}>Father's Name</Text>
                <Text style={styles.infoValue}>{profile.father_name || '—'}</Text>
              </View>
              <View style={styles.gridItem}>
                <Text style={styles.infoLabel}>Father's Occupation</Text>
                <Text style={styles.infoValue}>{profile.father_occupation || '—'}</Text>
              </View>
              <View style={styles.gridItem}>
                <Text style={styles.infoLabel}>Mother's Name</Text>
                <Text style={styles.infoValue}>{profile.mother_name || '—'}</Text>
              </View>
              <View style={styles.gridItem}>
                <Text style={styles.infoLabel}>Mother's Occupation</Text>
                <Text style={styles.infoValue}>{profile.mother_occupation || '—'}</Text>
              </View>
              {profile.brothers ? (
                <View style={styles.gridItem}>
                  <Text style={styles.infoLabel}>Brothers</Text>
                  <Text style={styles.infoValue}>{profile.brothers}</Text>
                </View>
              ) : null}
              {profile.sisters ? (
                <View style={styles.gridItem}>
                  <Text style={styles.infoLabel}>Sisters</Text>
                  <Text style={styles.infoValue}>{profile.sisters}</Text>
                </View>
              ) : null}
              {profile.family_values ? (
                <View style={styles.gridItem}>
                  <Text style={styles.infoLabel}>Family Values</Text>
                  <Text style={styles.infoValue}>{profile.family_values}</Text>
                </View>
              ) : null}
              {profile.family_status ? (
                <View style={styles.gridItem}>
                  <Text style={styles.infoLabel}>Family Status</Text>
                  <Text style={styles.infoValue}>{profile.family_status}</Text>
                </View>
              ) : null}
              {profile.siblings_count != null && profile.siblings_count > 0 ? (
                <View style={styles.gridItem}>
                  <Text style={styles.infoLabel}>Siblings Count</Text>
                  <Text style={styles.infoValue}>{profile.siblings_count}</Text>
                </View>
              ) : null}
            </View>

            {Array.isArray(profile.siblings) && profile.siblings.length > 0 && (
              <View style={{ marginTop: 10, backgroundColor: '#FCFAF6', padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#EFEAE2' }}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: '#8B1E3F', textTransform: 'uppercase', marginBottom: 6 }}>Sibling Details</Text>
                {profile.siblings.map((sib, idx) => (
                  <Text key={idx} style={{ fontSize: 13, color: '#2C1B1F', marginTop: 4 }}>
                    • {formatSiblingDisplay(sib)}
                  </Text>
                ))}
              </View>
            )}
          </View>

          {/* Section: Preferences */}
          {profile.partner_preferences && (
            <View style={styles.section}>
              <Text style={styles.sectionHeader}>Partner Preferences</Text>
              <Text style={styles.preferencesText}>
                {profile.partner_preferences}
              </Text>
            </View>
          )}

          {/* Section: Contact Information */}
          <View style={styles.section}>
            <Text style={styles.sectionHeader}>Contact Information</Text>
            <View style={styles.contactContainer}>
              <Text style={styles.contactDisclaimer}>
                {interestStatus === 'accepted'
                  ? 'Interest accepted — contact details are now visible:'
                  : 'Contact details are revealed after your interest is accepted.'}
              </Text>
              {interestStatus === 'accepted' && profile.contact_person ? (
                <View style={styles.contactRow}>
                  <Text style={styles.contactRowLabel}>Contact:</Text>
                  <Text style={styles.contactRowValue}>{profile.contact_person}</Text>
                </View>
              ) : null}
              <View style={styles.contactRow}>
                <Text style={styles.contactRowLabel}>Phone:</Text>
                <Text style={styles.contactRowValue}>
                  {interestStatus === 'accepted' && profile.phone
                    ? profile.phone
                    : maskPhoneNumber(profile.phone)}
                </Text>
              </View>
              <View style={styles.contactRow}>
                <Text style={styles.contactRowLabel}>Email:</Text>
                <Text style={styles.contactRowValue}>
                  {interestStatus === 'accepted' && profile.email
                    ? profile.email
                    : maskEmail(profile.email)}
                </Text>
              </View>
              {interestStatus === 'accepted' && profile.address ? (
                <View style={[styles.contactRow, { alignItems: 'flex-start' }]}>
                  <Text style={styles.contactRowLabel}>Address:</Text>
                  <Text style={[styles.contactRowValue, { flex: 1 }]}>{profile.address}</Text>
                </View>
              ) : null}
            </View>
          </View>

          {/* Share Proposal & UGC Moderation Action Container */}
          <TouchableOpacity style={{ backgroundColor: '#25D366', height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, marginTop: 16, marginBottom: 8 }} onPress={handleShareProposal}>
            <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: 'bold' }}>💬 Share Proposal on WhatsApp</Text>
          </TouchableOpacity>

          <View style={styles.moderationContainer}>
            <TouchableOpacity style={styles.blockBtn} onPress={handleBlockUser} disabled={blocking}>
              <Text style={styles.blockBtnText}>🚫 Block User</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.reportBtn} onPress={handleReportUser} disabled={reporting}>
              <Text style={styles.reportBtnText}>⚠️ Report Profile</Text>
            </TouchableOpacity>
          </View>

          {/* Bottom Back Navigation */}
          <TouchableOpacity style={styles.bottomBackButton} onPress={handleBack}>
            <Text style={styles.bottomBackButtonText}>← Back to Matches</Text>
          </TouchableOpacity>
        </View>

        {/* Fullscreen Photo Lightbox Modal */}
        <ProfileGalleryModal
          visible={galleryVisible}
          images={displayedImages}
          initialIndex={activeImageIndex}
          candidateName={profile.full_name}
          onClose={() => setGalleryVisible(false)}
        />
      </ScrollView>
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
    height: 56,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EFEAE2',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backArrow: {
    fontSize: 24,
    color: '#8B1E3F',
    fontWeight: 'bold',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#2C1B1F',
    flex: 1,
    textAlign: 'center',
    marginHorizontal: 8,
  },
  signOutHeaderBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E3CFCF',
    backgroundColor: '#FFFFFF',
  },
  signOutHeaderText: {
    color: '#B23B3B',
    fontSize: 12,
    fontWeight: '600',
  },
  favoriteHeaderBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#EFEAE2',
    backgroundColor: '#FFFFFF',
    marginRight: 8,
  },
  favoriteHeaderBtnText: {
    fontSize: 14,
  },
  bottomBackButton: {
    backgroundColor: '#8B1E3F',
    borderRadius: 12,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
    shadowColor: '#8B1E3F',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 5,
    elevation: 3,
  },
  bottomBackButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  scrollContent: {
    flexGrow: 1,
  },
  carouselContainer: {
    height: 420,
    backgroundColor: '#EFEAE2',
    position: 'relative',
  },
  arrowOverlay: {
    position: 'absolute',
    top: '40%',
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  leftArrow: {
    left: 16,
  },
  rightArrow: {
    right: 16,
  },
  arrowText: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: 'bold',
    lineHeight: 34,
  },
  carouselImage: {
    width: SCREEN_WIDTH,
    height: 420,
  },
  placeholderImage: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F3ECE0',
  },
  placeholderIcon: {
    fontSize: 72,
    color: '#D4C5B3',
  },
  placeholderText: {
    fontSize: 16,
    color: '#998E90',
    marginTop: 12,
    fontWeight: '500',
  },
  paginationContainer: {
    position: 'absolute',
    bottom: 20,
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  paginationDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginHorizontal: 4,
  },
  activeDot: {
    backgroundColor: '#8B1E3F',
    width: 20,
  },
  inactiveDot: {
    backgroundColor: 'rgba(255, 255, 255, 0.7)',
  },
  verifiedBadge: {
    position: 'absolute',
    top: 16,
    left: 16,
    backgroundColor: 'rgba(46, 125, 50, 0.9)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  verifiedText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  detailsCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    marginTop: -20,
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 20,
    minHeight: 500,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 5,
  },
  profileHeading: {
    borderBottomWidth: 1,
    borderBottomColor: '#F5ECE2',
    paddingBottom: 20,
    marginBottom: 24,
  },
  fullName: {
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontSize: 26,
    fontWeight: 'bold',
    color: '#2C1B1F',
  },
  age: {
    fontWeight: 'normal',
    color: '#706064',
  },
  occupationText: {
    fontSize: 16,
    color: '#706064',
    marginTop: 6,
  },
  communityText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#8B1E3F',
    marginTop: 8,
    textTransform: 'uppercase',
  },
  section: {
    marginBottom: 28,
  },
  sectionHeader: {
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontSize: 18,
    fontWeight: '600',
    color: '#2C1B1F',
    marginBottom: 16,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -8,
  },
  gridItem: {
    width: '50%',
    paddingHorizontal: 8,
    marginBottom: 16,
  },
  infoLabel: {
    fontSize: 11,
    color: '#998E90',
    textTransform: 'uppercase',
    fontWeight: '600',
  },
  infoValue: {
    fontSize: 14,
    color: '#2C1B1F',
    fontWeight: '500',
    marginTop: 4,
  },
  preferencesText: {
    fontSize: 14,
    color: '#706064',
    lineHeight: 22,
    backgroundColor: '#FCFAF6',
    borderWidth: 1,
    borderColor: '#EFEAE2',
    borderRadius: 16,
    padding: 16,
  },
  contactContainer: {
    backgroundColor: '#FCFAF6',
    borderWidth: 1,
    borderColor: '#EFEAE2',
    borderRadius: 16,
    padding: 16,
  },
  contactDisclaimer: {
    fontSize: 12,
    color: '#706064',
    lineHeight: 18,
    marginBottom: 16,
    textAlign: 'center',
    fontWeight: '500',
  },
  contactRow: {
    flexDirection: 'row',
    marginBottom: 10,
    alignItems: 'center',
  },
  contactRowLabel: {
    width: 60,
    fontSize: 13,
    fontWeight: '600',
    color: '#998E90',
  },
  contactRowValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#2C1B1F',
  },
  errorText: {
    fontSize: 16,
    color: '#706064',
    marginBottom: 16,
  },
  backButtonText: {
    backgroundColor: '#8B1E3F',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  backLinkText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  moderationContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 24,
    marginBottom: 12,
  },
  blockBtn: {
    flex: 1,
    height: 48,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#EFEAE2',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  blockBtnText: {
    color: '#706064',
    fontSize: 14,
    fontWeight: '600',
  },
  reportBtn: {
    flex: 1,
    height: 48,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#FFD2D2',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reportBtnText: {
    color: '#B23B3B',
    fontSize: 14,
    fontWeight: '600',
  },
  primaryActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
    marginBottom: 8,
  },
  primaryActionBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryInterestBtn: {
    backgroundColor: '#8B1E3F',
  },
  primaryInterestBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  primaryPendingBtn: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#F59E0B',
  },
  primaryPendingBtnText: {
    color: '#B45309',
    fontWeight: '700',
    fontSize: 14,
  },
  primaryAcceptedBtn: {
    backgroundColor: '#D1FAE5',
    borderWidth: 1,
    borderColor: '#10B981',
  },
  primaryAcceptedBtnText: {
    color: '#047857',
    fontWeight: '700',
    fontSize: 14,
  },
  primaryChatBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#8B1E3F',
  },
  primaryChatBtnText: {
    color: '#8B1E3F',
    fontWeight: '700',
    fontSize: 14,
  },
  primaryActionBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
