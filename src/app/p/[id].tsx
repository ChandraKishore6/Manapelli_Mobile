import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { getPublicProposal, type PublicProposalData } from '../../lib/otp-service';

type PublicProposal = PublicProposalData;

interface PublicProposalScreenProps {
  proposalId?: string;
  onBack?: () => void;
  onSignIn?: () => void;
  onViewFullProfile?: (profileId: string) => void;
}

export default function PublicProposalScreen({
  proposalId: propId,
  onBack,
  onSignIn,
  onViewFullProfile,
}: PublicProposalScreenProps = {}) {
  const params = useLocalSearchParams<{ id: string }>();
  const id = propId || params.id;
  const router = useRouter();
  const [proposal, setProposal] = useState<PublicProposal | null>(null);
  const [loading, setLoading] = useState(true);

  const handleBack = onBack || (() => router.back());
  const handleSignIn = onSignIn || (() => router.push('/login'));
  const handleViewFull = (pid: string) =>
    onViewFullProfile ? onViewFullProfile(pid) : router.push(`/profile/${pid}`);

  useEffect(() => {
    const fetchProposal = async () => {
      if (!id) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        // Fetch safely via Edge Function so logged-out deep links work despite profiles RLS
        const data = await getPublicProposal(id);
        setProposal(data);
      } catch (err) {
        console.error(err);
        setProposal(null);
      } finally {
        setLoading(false);
      }
    };
    fetchProposal();
  }, [id]);

  if (loading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#8B1E3F" />
      </View>
    );
  }

  if (!proposal) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centerContainer}>
          <Text style={styles.notFoundTitle}>Proposal Not Found</Text>
          <Text style={styles.notFoundSub}>This matrimonial proposal link may have expired or is no longer active.</Text>
          <TouchableOpacity style={styles.primaryBtn} onPress={handleBack}>
            <Text style={styles.primaryBtnText}>Go to Home</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Top Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={handleBack}>
            <Text style={styles.backText}>← Back</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Matrimonial Proposal</Text>
          <TouchableOpacity onPress={handleSignIn}>
            <Text style={styles.loginText}>Sign In</Text>
          </TouchableOpacity>
        </View>

        {/* Card */}
        <View style={styles.card}>
          {/* Photo & Watermark */}
          <View style={styles.photoContainer}>
            {proposal.signed_cover_url ? (
              <Image source={{ uri: proposal.signed_cover_url }} style={styles.photo} contentFit="cover" />
            ) : (
              <View style={styles.photoPlaceholder}>
                <Text style={{ fontSize: 36, color: '#8B1E3F' }}>💍</Text>
              </View>
            )}

            {/* Protective Watermark Badge */}
            <View style={styles.watermarkBadge}>
              <Text style={styles.watermarkText}>ManaPelli ❤️ Official</Text>
            </View>
          </View>

          {/* Details */}
          <View style={styles.detailsBody}>
            <Text style={styles.bureauTag}>🏛️ {proposal.bureau_name}</Text>
            <Text style={styles.candidateName}>
              {proposal.full_name}{proposal.age ? `, ${proposal.age} Yrs` : ''}
            </Text>

            <View style={styles.infoGrid}>
              {!!proposal.education && (
                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>Education</Text>
                  <Text style={styles.infoValue}>{proposal.education}</Text>
                </View>
              )}
              {!!proposal.college && (
                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>College</Text>
                  <Text style={styles.infoValue}>{proposal.college}</Text>
                </View>
              )}
              {!!proposal.occupation && (
                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>Profession</Text>
                  <Text style={styles.infoValue}>{proposal.occupation}</Text>
                </View>
              )}
              {!!proposal.employer && (
                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>Employer</Text>
                  <Text style={styles.infoValue}>{proposal.employer}</Text>
                </View>
              )}
              {!!proposal.height && (
                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>Height</Text>
                  <Text style={styles.infoValue}>{proposal.height}</Text>
                </View>
              )}
              {!!proposal.marital_status && (
                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>Marital Status</Text>
                  <Text style={styles.infoValue}>{proposal.marital_status}</Text>
                </View>
              )}
              {!!proposal.diet && (
                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>Diet</Text>
                  <Text style={styles.infoValue}>{proposal.diet}</Text>
                </View>
              )}
              {!!proposal.religion && (
                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>Religion</Text>
                  <Text style={styles.infoValue}>{proposal.religion}</Text>
                </View>
              )}
              {!!proposal.community && (
                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>Community</Text>
                  <Text style={styles.infoValue}>{proposal.community}</Text>
                </View>
              )}
              {!!proposal.current_place && (
                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>Location</Text>
                  <Text style={styles.infoValue}>{proposal.current_place}</Text>
                </View>
              )}
            </View>

            {!!proposal.about_me && (
              <View style={{ backgroundColor: '#FAF5EE', borderRadius: 14, padding: 12, marginBottom: 16 }}>
                <Text style={[styles.infoLabel, { marginBottom: 4 }]}>About</Text>
                <Text style={{ fontSize: 13, color: '#2C1B1F', lineHeight: 19 }}>{proposal.about_me}</Text>
              </View>
            )}

            <TouchableOpacity style={styles.viewFullBtn} onPress={() => handleViewFull(proposal.id)}>
              <Text style={styles.viewFullBtnText}>View Full Profile & Photos →</Text>
            </TouchableOpacity>
          </View>
        </View>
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
    padding: 24,
  },
  scrollContent: {
    padding: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  backText: {
    color: '#8B1E3F',
    fontSize: 15,
    fontWeight: '600',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#2C1B1F',
  },
  loginText: {
    color: '#8B1E3F',
    fontSize: 14,
    fontWeight: '600',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#EFEAE2',
  },
  photoContainer: {
    width: '100%',
    aspectRatio: 1,
    backgroundColor: '#FAF5EE',
    position: 'relative',
  },
  photo: {
    width: '100%',
    height: '100%',
  },
  photoPlaceholder: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  watermarkBadge: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  watermarkText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: 'bold',
  },
  detailsBody: {
    padding: 20,
  },
  bureauTag: {
    fontSize: 12,
    color: '#8B1E3F',
    fontWeight: '700',
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  candidateName: {
    fontSize: 26,
    fontWeight: 'bold',
    color: '#2C1B1F',
    marginBottom: 16,
  },
  infoGrid: {
    backgroundColor: '#FAF5EE',
    borderRadius: 16,
    padding: 14,
    gap: 10,
    marginBottom: 16,
  },
  infoItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  infoLabel: {
    fontSize: 12,
    color: '#706064',
    fontWeight: '500',
  },
  infoValue: {
    fontSize: 13,
    color: '#2C1B1F',
    fontWeight: '700',
    flexShrink: 1,
    textAlign: 'right',
    paddingLeft: 12,
  },
  viewFullBtn: {
    backgroundColor: '#8B1E3F',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  viewFullBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: 'bold',
  },
  notFoundTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#2C1B1F',
    marginBottom: 8,
  },
  notFoundSub: {
    fontSize: 14,
    color: '#706064',
    textAlign: 'center',
    marginBottom: 16,
  },
  primaryBtn: {
    backgroundColor: '#8B1E3F',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
  },
});
