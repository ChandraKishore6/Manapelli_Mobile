import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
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
import {
  loginVendor,
  resetVendorPasswordWithOtp,
  saveVendorToken,
  sendVendorPasswordResetOtp,
} from '../lib/vendor-service';

interface VendorLoginScreenProps {
  onBack?: () => void;
  onSuccess?: (token: string) => void;
  onShowRegister?: () => void;
}

export default function VendorLoginScreen({
  onBack,
  onSuccess,
  onShowRegister,
}: VendorLoginScreenProps) {
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Forgot password modal
  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetStage, setResetStage] = useState<1 | 2>(1);
  const [resetEmail, setResetEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetBusy, setResetBusy] = useState(false);

  const handleLogin = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      Alert.alert('Invalid Email', 'Please enter your registered vendor email address.');
      return;
    }
    if (!password) {
      Alert.alert('Password Required', 'Please enter your password.');
      return;
    }

    setSubmitting(true);
    const res = await loginVendor(cleanEmail, password);
    setSubmitting(false);

    if (!res.success || !res.data?.token) {
      Alert.alert('Sign In Failed', res.error || 'Invalid email or password.');
      return;
    }

    await saveVendorToken(res.data.token);
    onSuccess?.(res.data.token);
  };

  const openForgotModal = () => {
    setResetEmail(email.includes('@') ? email.trim().toLowerCase() : '');
    setOtp('');
    setNewPassword('');
    setResetStage(1);
    setForgotOpen(true);
  };

  const handleSendResetOtp = async () => {
    const clean = resetEmail.trim().toLowerCase();
    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      Alert.alert('Invalid Email', 'Enter a valid vendor email address.');
      return;
    }
    setResetBusy(true);
    const res = await sendVendorPasswordResetOtp(clean);
    setResetBusy(false);
    if (!res.success) {
      Alert.alert('Error', res.error || 'Could not send reset code.');
      return;
    }
    Alert.alert('Check Your Email', res.data?.message || 'If a vendor account exists, a code has been sent.');
    setResetStage(2);
  };

  const handleResetPassword = async () => {
    if (!/^\d{6}$/.test(otp.trim())) {
      Alert.alert('Invalid Code', 'Enter the 6-digit code sent to your email.');
      return;
    }
    if (newPassword.length < 6) {
      Alert.alert('Weak Password', 'Password must be at least 6 characters.');
      return;
    }
    setResetBusy(true);
    const res = await resetVendorPasswordWithOtp(resetEmail, otp, newPassword);
    setResetBusy(false);
    if (!res.success) {
      Alert.alert('Reset Failed', res.error || 'Could not reset password.');
      return;
    }
    setForgotOpen(false);
    setEmail(resetEmail.trim().toLowerCase());
    setPassword('');
    Alert.alert('Password Updated', 'Sign in using your new vendor password.');
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Text style={styles.backBtnText}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Vendor Login</Text>
        <View style={styles.headerSpacer} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom + 28, 40) },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.heroBox}>
            <Text style={styles.heroIcon}>📸</Text>
            <Text style={styles.heroTitle}>Wedding Vendor Portal</Text>
            <Text style={styles.heroSub}>
              Manage your portfolio, pricing packages, and direct wedding inquiries.
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.label}>Vendor Email</Text>
            <TextInput
              style={styles.input}
              placeholder="studio@example.com"
              placeholderTextColor="#998E90"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
            />

            <Text style={styles.label}>Password</Text>
            <View style={styles.passwordRow}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                placeholder="Enter your password"
                placeholderTextColor="#998E90"
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
              />
              <TouchableOpacity
                style={styles.eyeBtn}
                onPress={() => setShowPassword((prev) => !prev)}
              >
                <Text style={styles.eyeBtnText}>{showPassword ? 'Hide' : 'Show'}</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity style={styles.forgotBtn} onPress={openForgotModal}>
              <Text style={styles.forgotText}>Forgot Password?</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.primaryBtn, submitting && { opacity: 0.7 }]}
              onPress={handleLogin}
              disabled={submitting}
              activeOpacity={0.85}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={styles.primaryBtnText}>Sign In to Vendor Portal</Text>
              )}
            </TouchableOpacity>

            {onShowRegister && (
              <TouchableOpacity style={styles.registerLinkBtn} onPress={onShowRegister}>
                <Text style={styles.registerLinkText}>
                  New vendor? <Text style={styles.registerLinkBold}>List Your Service →</Text>
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Forgot Password Modal */}
      <Modal
        visible={forgotOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setForgotOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Reset Vendor Password</Text>
              <TouchableOpacity onPress={() => setForgotOpen(false)}>
                <Text style={styles.modalClose}>✕</Text>
              </TouchableOpacity>
            </View>

            {resetStage === 1 ? (
              <>
                <Text style={styles.label}>Registered Vendor Email</Text>
                <TextInput
                  style={styles.input}
                  placeholder="studio@example.com"
                  placeholderTextColor="#998E90"
                  value={resetEmail}
                  onChangeText={setResetEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
                <TouchableOpacity
                  style={[styles.primaryBtn, resetBusy && { opacity: 0.7 }]}
                  onPress={handleSendResetOtp}
                  disabled={resetBusy}
                >
                  {resetBusy ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Send 6-Digit Code</Text>
                  )}
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Text style={styles.label}>6-Digit Code</Text>
                <TextInput
                  style={styles.input}
                  placeholder="123456"
                  placeholderTextColor="#998E90"
                  value={otp}
                  onChangeText={(t) => setOtp(t.replace(/[^0-9]/g, '').slice(0, 6))}
                  keyboardType="number-pad"
                  maxLength={6}
                />
                <Text style={styles.label}>New Password (min 6 chars)</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Enter new password"
                  placeholderTextColor="#998E90"
                  value={newPassword}
                  onChangeText={setNewPassword}
                  secureTextEntry
                  autoCapitalize="none"
                />
                <TouchableOpacity
                  style={[styles.primaryBtn, resetBusy && { opacity: 0.7 }]}
                  onPress={handleResetPassword}
                  disabled={resetBusy}
                >
                  {resetBusy ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Update Password</Text>
                  )}
                </TouchableOpacity>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
  scrollContent: { padding: 20, gap: 16 },
  heroBox: { alignItems: 'center', paddingVertical: 16, gap: 6 },
  heroIcon: { fontSize: 40 },
  heroTitle: { fontSize: 24, fontWeight: '800', color: '#2D1A1E' },
  heroSub: { fontSize: 13, color: '#6F6164', textAlign: 'center', lineHeight: 19 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#EFEAE2',
    gap: 8,
  },
  label: { fontSize: 12, fontWeight: '700', color: '#5E4F52', marginTop: 6 },
  input: {
    backgroundColor: '#FAF7F2',
    borderWidth: 1,
    borderColor: '#E5DDD3',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 14,
    color: '#2D1A1E',
  },
  passwordRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  eyeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#FAF7F2',
    borderWidth: 1,
    borderColor: '#E5DDD3',
  },
  eyeBtnText: { fontSize: 12, fontWeight: '700', color: '#8B1E3F' },
  forgotBtn: { alignSelf: 'flex-end', paddingVertical: 4 },
  forgotText: { fontSize: 12, fontWeight: '700', color: '#8B1E3F' },
  primaryBtn: {
    marginTop: 8,
    backgroundColor: '#8B1E3F',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  registerLinkBtn: { marginTop: 12, alignItems: 'center', paddingVertical: 6 },
  registerLinkText: { fontSize: 13, color: '#6F6164' },
  registerLinkBold: { fontWeight: '700', color: '#8B1E3F' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    gap: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  modalTitle: { fontSize: 17, fontWeight: '700', color: '#2D1A1E' },
  modalClose: { fontSize: 18, fontWeight: '700', color: '#6F6164', paddingHorizontal: 4 },
});
