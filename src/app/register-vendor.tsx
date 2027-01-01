import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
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
  EMPTY_VENDOR_FORM,
  VendorFormFields,
  formStateToVendorPayload,
  type VendorFormState,
} from '../components/VendorFormFields';
import {
  saveVendorToken,
  sendVendorRegistrationOtp,
  submitVendorApplication,
  verifyVendorRegistrationOtp,
} from '../lib/vendor-service';

interface RegisterVendorScreenProps {
  onBack?: () => void;
  onShowLogin?: () => void;
  onSuccess?: (token: string) => void;
}

export default function RegisterVendorScreen({
  onBack,
  onShowLogin,
  onSuccess,
}: RegisterVendorScreenProps) {
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<1 | 2>(1);

  // Step 1: Email OTP + password
  const [email, setEmail] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState('');
  const [verifiedToken, setVerifiedToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);

  // Step 2: Business details
  const [form, setForm] = useState<VendorFormState>(EMPTY_VENDOR_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);

  const handleSendOtp = async () => {
    const clean = email.trim().toLowerCase();
    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      Alert.alert('Invalid Email', 'Please enter a valid business email address.');
      return;
    }
    setOtpBusy(true);
    const res = await sendVendorRegistrationOtp(clean);
    setOtpBusy(false);
    if (!res.success) {
      Alert.alert(
        res.data?.isAlreadyRegistered ? 'Account Exists' : 'Error',
        res.error || 'Failed to send verification code.',
        res.data?.isAlreadyRegistered && onShowLogin
          ? [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Sign In', onPress: () => onShowLogin() },
            ]
          : undefined,
      );
      return;
    }
    setEmail(clean);
    setOtpSent(true);
    Alert.alert('Code Sent', `We sent a 6-digit verification code to ${clean}.`);
  };

  const handleVerifyOtp = async () => {
    if (!/^\d{6}$/.test(otp.trim())) {
      Alert.alert('Invalid Code', 'Enter the 6-digit code sent to your email.');
      return;
    }
    setOtpBusy(true);
    const res = await verifyVendorRegistrationOtp(email, otp);
    setOtpBusy(false);
    if (!res.success || !res.data?.verifiedToken) {
      Alert.alert('Verification Failed', res.error || 'Invalid or expired code.');
      return;
    }
    setVerifiedToken(res.data.verifiedToken);
    Alert.alert('Email Verified ✓', 'Now set your vendor portal password and continue.');
  };

  const handleContinueToDetails = () => {
    if (!verifiedToken) {
      Alert.alert('Verify Email First', 'Please verify your email with the 6-digit OTP.');
      return;
    }
    if (password.length < 6) {
      Alert.alert('Weak Password', 'Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      Alert.alert('Passwords Do Not Match', 'Please confirm the same password.');
      return;
    }
    setForm((prev) => ({ ...prev, email: email.trim().toLowerCase() }));
    setStep(2);
  };

  const handleSubmit = async () => {
    if (form.business_name.trim().length < 2) {
      Alert.alert('Required', 'Please enter your business or studio name.');
      return;
    }
    if (form.owner_name.trim().length < 2) {
      Alert.alert('Required', 'Please enter the owner or contact person name.');
      return;
    }
    if (form.phone.replace(/\D/g, '').length < 6) {
      Alert.alert('Required', 'Please enter a valid contact phone number.');
      return;
    }
    if (form.city.trim().length < 2) {
      Alert.alert('Required', 'Please enter your primary city.');
      return;
    }

    setSubmitting(true);
    const payload = formStateToVendorPayload(form);
    const res = await submitVendorApplication({
      ...payload,
      email: email.trim().toLowerCase(),
      password,
      verifiedToken,
    });
    setSubmitting(false);

    if (!res.success || !res.data?.vendorSessionToken) {
      Alert.alert('Registration Failed', res.error || 'Could not submit application.');
      return;
    }

    await saveVendorToken(res.data.vendorSessionToken).catch(() => {});
    const sessionToken = res.data.vendorSessionToken;
    Alert.alert(
      'Application Submitted!',
      'Your wedding service is now under review by ManaPelli. You can manage your listing and upload more photos in the Vendor Portal.',
      [
        {
          text: 'Open Vendor Portal',
          onPress: () => onSuccess?.(sessionToken),
        },
      ],
      { cancelable: false },
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={step === 2 ? () => setStep(1) : onBack}
          style={styles.backBtn}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Text style={styles.backBtnText}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>List Wedding Service</Text>
        <View style={styles.headerSpacer} />
      </View>

      <View style={styles.progressBar}>
        <View style={[styles.progressDot, step >= 1 && styles.progressDotActive]}>
          <Text style={[styles.progressDotText, step >= 1 && { color: '#FFFFFF' }]}>1</Text>
        </View>
        <View style={[styles.progressLine, step >= 2 && styles.progressLineActive]} />
        <View style={[styles.progressDot, step >= 2 && styles.progressDotActive]}>
          <Text style={[styles.progressDotText, step >= 2 && { color: '#FFFFFF' }]}>2</Text>
        </View>
      </View>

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
          {step === 1 ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Step 1: Verify Email & Password</Text>
              <Text style={styles.cardSub}>
                Vendor accounts are separate from member profiles, so you can register even if you already have a matrimony account.
              </Text>

              <Text style={styles.label}>Business Email *</Text>
              <View style={styles.inlineRow}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  placeholder="studio@example.com"
                  placeholderTextColor="#998E90"
                  value={email}
                  onChangeText={(t) => {
                    setEmail(t);
                    setVerifiedToken('');
                    setOtpSent(false);
                    setOtp('');
                  }}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  editable={!verifiedToken}
                />
                {!verifiedToken && (
                  <TouchableOpacity
                    style={[styles.sendBtn, otpBusy && { opacity: 0.6 }]}
                    onPress={handleSendOtp}
                    disabled={otpBusy}
                  >
                    {otpBusy ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.sendBtnText}>{otpSent ? 'Resend' : 'Send OTP'}</Text>
                    )}
                  </TouchableOpacity>
                )}
              </View>

              {otpSent && !verifiedToken && (
                <>
                  <Text style={styles.label}>6-Digit Verification Code *</Text>
                  <View style={styles.inlineRow}>
                    <TextInput
                      style={[styles.input, { flex: 1 }]}
                      placeholder="123456"
                      placeholderTextColor="#998E90"
                      value={otp}
                      onChangeText={(t) => setOtp(t.replace(/[^0-9]/g, '').slice(0, 6))}
                      keyboardType="number-pad"
                      maxLength={6}
                    />
                    <TouchableOpacity
                      style={[styles.sendBtn, otpBusy && { opacity: 0.6 }]}
                      onPress={handleVerifyOtp}
                      disabled={otpBusy}
                    >
                      <Text style={styles.sendBtnText}>Verify</Text>
                    </TouchableOpacity>
                  </View>
                </>
              )}

              {verifiedToken ? (
                <View style={styles.verifiedBanner}>
                  <Text style={styles.verifiedBannerText}>✓ Email verified: {email}</Text>
                </View>
              ) : null}

              <Text style={styles.label}>Vendor Portal Password * (min 6 chars)</Text>
              <TextInput
                style={styles.input}
                placeholder="Choose a password"
                placeholderTextColor="#998E90"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
              />

              <Text style={styles.label}>Confirm Password *</Text>
              <TextInput
                style={styles.input}
                placeholder="Re-enter password"
                placeholderTextColor="#998E90"
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry
                autoCapitalize="none"
              />

              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={handleContinueToDetails}
                activeOpacity={0.85}
              >
                <Text style={styles.primaryBtnText}>Continue to Business Details →</Text>
              </TouchableOpacity>

              {onShowLogin && (
                <TouchableOpacity style={styles.linkBtn} onPress={onShowLogin}>
                  <Text style={styles.linkBtnText}>
                    Already registered? <Text style={styles.linkBold}>Sign In</Text>
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Step 2: Business & Portfolio</Text>
              <Text style={styles.cardSub}>
                Share your services, pricing packages, and best wedding photos.
              </Text>

              <VendorFormFields
                value={form}
                onChange={setForm}
                showCategoryPicker
                onUploadingChange={setUploadingPhotos}
                uploadAuth={{
                  mode: 'registration',
                  email: email.trim().toLowerCase(),
                  verifiedToken,
                }}
              />

              <TouchableOpacity
                style={[styles.primaryBtn, (submitting || uploadingPhotos) && { opacity: 0.7 }]}
                onPress={handleSubmit}
                disabled={submitting || uploadingPhotos}
                activeOpacity={0.85}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>
                    {uploadingPhotos ? 'Uploading Photos...' : 'Submit Vendor Application'}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>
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
  progressBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    gap: 8,
  },
  progressDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#E5DDD3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressDotActive: { backgroundColor: '#8B1E3F' },
  progressDotText: { fontSize: 13, fontWeight: '700', color: '#5E4F52' },
  progressLine: { width: 56, height: 3, backgroundColor: '#E5DDD3', borderRadius: 2 },
  progressLineActive: { backgroundColor: '#8B1E3F' },
  scrollContent: { padding: 16, gap: 12 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#EFEAE2',
    gap: 8,
  },
  cardTitle: { fontSize: 19, fontWeight: '800', color: '#2D1A1E' },
  cardSub: { fontSize: 13, color: '#6F6164', lineHeight: 19, marginBottom: 4 },
  label: { fontSize: 12, fontWeight: '700', color: '#5E4F52', marginTop: 6 },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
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
  sendBtn: {
    backgroundColor: '#8B1E3F',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 10,
    minWidth: 92,
    alignItems: 'center',
  },
  sendBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  verifiedBanner: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 10,
    padding: 10,
    marginTop: 4,
  },
  verifiedBannerText: { color: '#047857', fontWeight: '700', fontSize: 13 },
  primaryBtn: {
    marginTop: 12,
    backgroundColor: '#8B1E3F',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  linkBtn: { marginTop: 10, alignItems: 'center', paddingVertical: 6 },
  linkBtnText: { fontSize: 13, color: '#6F6164' },
  linkBold: { fontWeight: '700', color: '#8B1E3F' },
});
