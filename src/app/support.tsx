import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SupportPortalContent } from '../components/support-modal';
import { useAuth } from '../hooks/useAuth';

interface SupportScreenProps {
  onBack?: () => void;
}

export default function SupportScreen({ onBack }: SupportScreenProps) {
  const { profile } = useAuth();

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.header}>
        {onBack ? (
          <TouchableOpacity
            onPress={onBack}
            style={styles.backBtn}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Text style={styles.backBtnText}>‹ Back</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.headerSpacer} />
        )}
        <Text style={styles.headerTitle}>Help & Support</Text>
        <View style={styles.headerSpacer} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1, paddingHorizontal: 16, paddingTop: 14 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <SupportPortalContent
          prefilledName={profile?.full_name || ''}
          prefilledEmail={profile?.email || ''}
          prefilledPhone={profile?.phone || ''}
        />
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
});
